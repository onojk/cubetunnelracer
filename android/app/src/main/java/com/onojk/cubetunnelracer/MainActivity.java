package com.onojk.cubetunnelracer;

import android.app.Activity;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.widget.FrameLayout;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.annotation.NonNull;

import com.google.android.gms.ads.AdError;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.AdSize;
import com.google.android.gms.ads.AdView;
import com.google.android.gms.ads.FullScreenContentCallback;
import com.google.android.gms.ads.LoadAdError;
import com.google.android.gms.ads.MobileAds;
import com.google.android.gms.ads.interstitial.InterstitialAd;
import com.google.android.gms.ads.interstitial.InterstitialAdLoadCallback;
import com.google.android.gms.ads.rewarded.RewardedAd;
import com.google.android.gms.ads.rewarded.RewardedAdLoadCallback;
import com.android.billingclient.api.AcknowledgePurchaseParams;
import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryPurchasesParams;
import com.google.android.ump.ConsentInformation;
import com.google.android.ump.ConsentRequestParameters;
import com.google.android.ump.UserMessagingPlatform;

import java.io.IOException;
import java.io.InputStream;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;

/** Cube Tunnel Racer: the HTML5 game in a full-screen WebView, served from the app's own assets, plus AdMob ads. */
public class MainActivity extends Activity {
    // A real https origin (Android's reserved asset host) so ES modules, fetch() and localStorage all behave
    private static final String HOST = "appassets.androidplatform.net";
    private static final String START = "https://" + HOST + "/www/index.html?app";
    private WebView web;
    private final Handler ui = new Handler(Looper.getMainLooper());

    // ---- ads: consent first (Google's UMP form where the law needs it), then an interstitial and a rewarded ad kept loaded
    private ConsentInformation consent;
    private final AtomicBoolean adsStarted = new AtomicBoolean(false);
    private volatile InterstitialAd interstitial;
    private volatile RewardedAd rewarded;
    private AdView banner;                    // small banner: title menu + pause screen only

    // ---- "Remove Ads": one-time in-app product, id remove_ads ($3.99 in Play Console). Owning it switches off the
    //      banner and the between-race ads for good (the optional bonus-ship rewarded ad stays, it's the player's choice).
    private static final String REMOVE_ADS = "remove_ads";
    private BillingClient billing;
    private volatile boolean adsRemoved;
    private volatile ProductDetails removeAdsProduct;
    private volatile String removeAdsPrice = "";

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        web = new WebView(this);
        web.setBackgroundColor(0xff05040b);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);                    // saves: progress, trophies, ghosts, options
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        web.addJavascriptInterface(new AdsBridge(), "CTRAds");
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (!HOST.equals(u.getHost())) return null;
                String path = u.getPath();
                if (path == null || path.contains("..")) return null;
                try {
                    InputStream in = getAssets().open(path.substring(1));
                    Map<String, String> h = new HashMap<>();
                    h.put("Cache-Control", "no-cache");
                    h.put("Access-Control-Allow-Origin", "*");
                    String m = mime(path);
                    return new WebResourceResponse(m, m.startsWith("text") || m.endsWith("json") ? "utf-8" : null, 200, "OK", h, in);
                } catch (IOException e) {
                    return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null, null);
                }
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return !HOST.equals(r.getUrl().getHost());   // never leave the game
            }
        });
        FrameLayout root = new FrameLayout(this);
        root.addView(web, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        banner = new AdView(this);
        banner.setAdSize(AdSize.BANNER);
        banner.setAdUnitId(getString(R.string.ad_banner));
        banner.setVisibility(View.GONE);
        root.addView(banner, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.WRAP_CONTENT, FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL));
        setContentView(root);
        hideBars();
        if (b != null) web.restoreState(b); else web.loadUrl(START);
        adsRemoved = getSharedPreferences("ctr", MODE_PRIVATE).getBoolean("adsRemoved", false);
        setupBilling();
        startConsent();
    }

    private void setupBilling() {
        billing = BillingClient.newBuilder(this)
            .setListener((r, purchases) -> { if (r.getResponseCode() == BillingClient.BillingResponseCode.OK && purchases != null) for (Purchase pu : purchases) handlePurchase(pu); })
            .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
            .enableAutoServiceReconnection()
            .build();
        billing.startConnection(new BillingClientStateListener() {
            @Override public void onBillingSetupFinished(@NonNull BillingResult r) {
                if (r.getResponseCode() != BillingClient.BillingResponseCode.OK) return;
                // restore: owned purchases come back on every launch and every reinstall
                billing.queryPurchasesAsync(QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.INAPP).build(), (r2, list) -> {
                    if (r2.getResponseCode() != BillingClient.BillingResponseCode.OK) return;
                    boolean owned = false;
                    for (Purchase pu : list) if (pu.getProducts().contains(REMOVE_ADS) && pu.getPurchaseState() == Purchase.PurchaseState.PURCHASED) { owned = true; handlePurchase(pu); }
                    if (!owned && adsRemoved) setAdsRemoved(false);     // refunded
                });
                QueryProductDetailsParams q = QueryProductDetailsParams.newBuilder().setProductList(Collections.singletonList(
                    QueryProductDetailsParams.Product.newBuilder().setProductId(REMOVE_ADS).setProductType(BillingClient.ProductType.INAPP).build())).build();
                billing.queryProductDetailsAsync(q, (r3, res) -> {
                    List<ProductDetails> l = res.getProductDetailsList();
                    if (l == null || l.isEmpty()) return;
                    removeAdsProduct = l.get(0);
                    ProductDetails.OneTimePurchaseOfferDetails o = removeAdsProduct.getOneTimePurchaseOfferDetails();
                    if (o != null) removeAdsPrice = o.getFormattedPrice();
                    js("onStoreReady");
                });
            }
            @Override public void onBillingServiceDisconnected() { }
        });
    }

    private void handlePurchase(Purchase pu) {
        if (!pu.getProducts().contains(REMOVE_ADS) || pu.getPurchaseState() != Purchase.PurchaseState.PURCHASED) return;
        if (!pu.isAcknowledged())          // unacknowledged purchases are refunded by Google after 3 days
            billing.acknowledgePurchase(AcknowledgePurchaseParams.newBuilder().setPurchaseToken(pu.getPurchaseToken()).build(), r -> { });
        if (!adsRemoved) { setAdsRemoved(true); js("onAdsRemoved"); }
    }

    private void setAdsRemoved(boolean b) {
        adsRemoved = b;
        getSharedPreferences("ctr", MODE_PRIVATE).edit().putBoolean("adsRemoved", b).apply();
        if (b) { interstitial = null; ui.post(() -> banner.setVisibility(View.GONE)); }
    }

    private void startConsent() {
        consent = UserMessagingPlatform.getConsentInformation(this);
        consent.requestConsentInfoUpdate(this, new ConsentRequestParameters.Builder().build(),
            () -> UserMessagingPlatform.loadAndShowConsentFormIfRequired(this, err -> { if (consent.canRequestAds()) startAds(); }),
            err -> { if (consent.canRequestAds()) startAds(); });
        if (consent.canRequestAds()) startAds();
    }

    private void startAds() {
        if (adsStarted.getAndSet(true)) return;
        new Thread(() -> MobileAds.initialize(this, st -> ui.post(() -> { loadInterstitial(); loadRewarded(); banner.loadAd(new AdRequest.Builder().build()); }))).start();
    }

    private void js(String fn) { ui.post(() -> web.evaluateJavascript("window." + fn + "&&window." + fn + "()", null)); }

    private FullScreenContentCallback fullScreen(Runnable reload) {
        return new FullScreenContentCallback() {
            @Override public void onAdShowedFullScreenContent() { js("onAdOpen"); }
            @Override public void onAdDismissedFullScreenContent() { js("onAdClosed"); reload.run(); hideBars(); }
            @Override public void onAdFailedToShowFullScreenContent(@NonNull AdError e) { js("onAdClosed"); reload.run(); }
        };
    }

    private void loadInterstitial() {
        InterstitialAd.load(this, getString(R.string.ad_interstitial), new AdRequest.Builder().build(), new InterstitialAdLoadCallback() {
            @Override public void onAdLoaded(@NonNull InterstitialAd ad) {
                ad.setFullScreenContentCallback(fullScreen(() -> { interstitial = null; loadInterstitial(); }));
                interstitial = ad;
            }
            @Override public void onAdFailedToLoad(@NonNull LoadAdError e) { interstitial = null; ui.postDelayed(MainActivity.this::loadInterstitial, 60000); }
        });
    }

    private void loadRewarded() {
        RewardedAd.load(this, getString(R.string.ad_rewarded), new AdRequest.Builder().build(), new RewardedAdLoadCallback() {
            @Override public void onAdLoaded(@NonNull RewardedAd ad) {
                ad.setFullScreenContentCallback(fullScreen(() -> { rewarded = null; loadRewarded(); }));
                rewarded = ad;
            }
            @Override public void onAdFailedToLoad(@NonNull LoadAdError e) { rewarded = null; ui.postDelayed(MainActivity.this::loadRewarded, 60000); }
        });
    }

    /** What the game (game.js) can call as window.CTRAds.* */
    private class AdsBridge {
        @JavascriptInterface public boolean showInterstitial() {
            InterstitialAd ad = interstitial; if (ad == null || adsRemoved) return false;
            interstitial = null; ui.post(() -> ad.show(MainActivity.this)); return true;
        }
        @JavascriptInterface public boolean rewardedReady() { return rewarded != null; }
        @JavascriptInterface public boolean adsRemoved() { return adsRemoved; }
        @JavascriptInterface public String removeAdsPrice() { return removeAdsPrice; }
        @JavascriptInterface public void buyRemoveAds() {
            ProductDetails pd = removeAdsProduct;
            if (pd == null) { ui.post(() -> web.evaluateJavascript("window.say&&say('The store is not available right now.')", null)); return; }
            ui.post(() -> billing.launchBillingFlow(MainActivity.this, BillingFlowParams.newBuilder().setProductDetailsParamsList(Collections.singletonList(
                BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(pd).build())).build()));
        }
        @JavascriptInterface public void banner(boolean show) { ui.post(() -> banner.setVisibility(show && !adsRemoved && adsStarted.get() ? View.VISIBLE : View.GONE)); }
        @JavascriptInterface public boolean isTestBuild() { return (getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0; }
        @JavascriptInterface public void showRewarded() {
            RewardedAd ad = rewarded; if (ad == null) return;
            rewarded = null; ui.post(() -> ad.show(MainActivity.this, item -> js("onAdReward")));
        }
        @JavascriptInterface public boolean privacyRequired() {
            return consent != null && consent.getPrivacyOptionsRequirementStatus() == ConsentInformation.PrivacyOptionsRequirementStatus.REQUIRED;
        }
        @JavascriptInterface public void privacyOptions() {
            ui.post(() -> UserMessagingPlatform.showPrivacyOptionsForm(MainActivity.this, err -> {}));
        }
    }

    private static String mime(String p) {
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".js") || p.endsWith(".mjs")) return "text/javascript";
        if (p.endsWith(".json")) return "application/json";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".ogg")) return "audio/ogg";
        if (p.endsWith(".wav")) return "audio/wav";
        return "application/octet-stream";
    }

    private void hideBars() {
        WindowInsetsController c = getWindow().getInsetsController();
        if (c != null) {
            c.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
            c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        }
    }

    @Override public void onWindowFocusChanged(boolean f) { super.onWindowFocusChanged(f); if (f) hideBars(); }

    // Android Back = the game's Esc: pauses a race, backs out of menus
    @Override public boolean onKeyDown(int code, KeyEvent e) {
        if (code == KeyEvent.KEYCODE_BACK) {
            web.evaluateJavascript("window.dispatchEvent(new KeyboardEvent('keydown',{code:'Escape',key:'Escape'}));"
                + "window.dispatchEvent(new KeyboardEvent('keyup',{code:'Escape',key:'Escape'}));", null);
            return true;
        }
        return super.onKeyDown(code, e);
    }

    @Override protected void onPause() { super.onPause(); web.onPause(); if (banner != null) banner.pause(); }      // the game pauses itself when hidden
    @Override protected void onResume() { super.onResume(); web.onResume(); if (banner != null) banner.resume(); hideBars(); }
    @Override protected void onSaveInstanceState(Bundle o) { super.onSaveInstanceState(o); web.saveState(o); }
    @Override protected void onDestroy() { if (banner != null) banner.destroy(); if (billing != null) billing.endConnection(); web.destroy(); super.onDestroy(); }
}
