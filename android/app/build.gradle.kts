import java.util.Properties

plugins { id("com.android.application") }

// Release signing reads android/keystore.properties (kept out of git). Without it, only debug builds work.
val ksFile = rootProject.file("keystore.properties")
val ks = Properties().apply { if (ksFile.exists()) ksFile.inputStream().use { load(it) } }

android {
    namespace = "com.onojk.cubetunnelracer"
    compileSdk = 36
    defaultConfig {
        applicationId = "com.onojk.cubetunnelracer"
        minSdk = 29                 // Android 10+: WebGL 2, Web Audio and the Gamepad API all work in the system WebView
        targetSdk = 36              // Google Play requires API 36 for new apps
        versionCode = 1
        versionName = "1.0"
    }
    signingConfigs {
        if (ksFile.exists()) create("upload") {
            storeFile = rootProject.file(ks.getProperty("storeFile"))
            storePassword = ks.getProperty("storePassword")
            keyAlias = ks.getProperty("keyAlias")
            keyPassword = ks.getProperty("keyPassword")
        }
    }
    buildTypes {
        release {
            isMinifyEnabled = false
            if (ksFile.exists()) signingConfig = signingConfigs.getByName("upload")
        }
    }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    // the game itself: ../mobile/www (built by mobile/build_www.py) is packed into the app as assets/www
    sourceSets["main"].assets.srcDirs("../assetsroot")
    androidResources { noCompress += listOf("ogg", "jpg") }
}
