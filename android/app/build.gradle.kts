import java.util.Properties

plugins { id("com.android.application") }

// Release signing reads android/keystore.properties (kept out of git). Without it, only debug builds work.
val ksFile = rootProject.file("keystore.properties")
val ks = Properties().apply { if (ksFile.exists()) ksFile.inputStream().use { load(it) } }
// Real AdMob IDs live in android/admob.properties (appId=, interstitial=, rewarded=). Debug builds ALWAYS use
// Google's test ads (never tap your own live ads), and so does release until that file exists.
val adFile = rootProject.file("admob.properties")
val ad = Properties().apply { if (adFile.exists()) adFile.inputStream().use { load(it) } }
val TEST_APP = "ca-app-pub-3940256099942544~3347511713"
val TEST_INTERSTITIAL = "ca-app-pub-3940256099942544/1033173712"
val TEST_REWARDED = "ca-app-pub-3940256099942544/5224354917"
val TEST_BANNER = "ca-app-pub-3940256099942544/6300978111"

android {
    namespace = "com.onojk.cubetunnelracer"
    compileSdk = 36
    defaultConfig {
        applicationId = "com.onojk.cubetunnelracer"
        minSdk = 29                 // Android 10+: WebGL 2, Web Audio and the Gamepad API all work in the system WebView
        targetSdk = 36              // Google Play requires API 36 for new apps
        versionCode = 3
        versionName = "1.0"
    }
    buildFeatures { resValues = true }
    signingConfigs {
        if (ksFile.exists()) create("upload") {
            storeFile = rootProject.file(ks.getProperty("storeFile"))
            storePassword = ks.getProperty("storePassword")
            keyAlias = ks.getProperty("keyAlias")
            keyPassword = ks.getProperty("keyPassword")
        }
    }
    buildTypes {
        debug {
            resValue("string", "admob_app_id", TEST_APP)
            resValue("string", "ad_interstitial", TEST_INTERSTITIAL)
            resValue("string", "ad_rewarded", TEST_REWARDED)
            resValue("string", "ad_banner", TEST_BANNER)
        }
        release {
            isMinifyEnabled = false
            if (ksFile.exists()) signingConfig = signingConfigs.getByName("upload")
            resValue("string", "admob_app_id", ad.getProperty("appId", TEST_APP))
            resValue("string", "ad_interstitial", ad.getProperty("interstitial", TEST_INTERSTITIAL))
            resValue("string", "ad_rewarded", ad.getProperty("rewarded", TEST_REWARDED))
            resValue("string", "ad_banner", ad.getProperty("banner", TEST_BANNER))
        }
    }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    // the game itself: ../mobile/www (built by mobile/build_www.py) is packed into the app as assets/www
    sourceSets["main"].assets.srcDirs("../assetsroot")
    androidResources { noCompress += listOf("ogg", "jpg") }
}

dependencies {
    implementation("com.google.android.gms:play-services-ads:25.4.0")
    implementation("com.google.android.ump:user-messaging-platform:3.2.0")
    implementation("com.android.billingclient:billing:8.0.0")
}
