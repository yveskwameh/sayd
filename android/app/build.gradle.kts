plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

android {
    namespace = "com.yveskwameh.sayd"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.yveskwameh.sayd"
        // Android 10 and up (Wispr Flow needs 13). Typing at the cursor needs 13; older phones use the other steps.
        minSdk = 29
        targetSdk = 36
        // A release passes its own numbers (scripts/publish-android-update.sh): -PsaydVersionCode=5 -PsaydVersionName=0.0.5
        versionCode = providers.gradleProperty("saydVersionCode").orNull?.toInt() ?: 4
        versionName = providers.gradleProperty("saydVersionName").orNull ?: "0.0.4"
        // Google sign-in (GoogleSignIn.kt): the Web OAuth client ID from Google Cloud, the same project as the Mac and
        // Windows sign-in. Not a secret. Empty hides the Google button. The backend's GOOGLE_CLIENT_IDS must list it.
        // PostHog (Analytics.kt, build 22): the EU project's token, public (it can only send events). From
        // -PposthogToken=phc_… or POSTHOG_TOKEN in ~/.gradle/gradle.properties. Empty keeps analytics off.
        val posthogToken = providers.gradleProperty("posthogToken").orNull ?: providers.gradleProperty("POSTHOG_TOKEN").orNull ?: ""
        buildConfigField("String", "POSTHOG_TOKEN", "\"$posthogToken\"")
        buildConfigField("String", "GOOGLE_WEB_CLIENT_ID", "\"6285970191-2l6j96cms0gehn6dm64quurdipu26vo5.apps.googleusercontent.com\"")
    }

    // Release signing: the upload key stays on Yves's Mac, never in the repo. ~/.gradle/gradle.properties holds
    //   SAYD_KEYSTORE=/Users/…/sayd-upload.jks, SAYD_KEYSTORE_PASSWORD=…, SAYD_KEY_ALIAS=sayd, SAYD_KEY_PASSWORD=…
    // Without them a release build is left unsigned. Every update must be signed with the same key (Android refuses
    // an update signed by another key, and Updates.kt checks it too), so the key file needs a safe backup.
    val keystore = providers.gradleProperty("SAYD_KEYSTORE").orNull
    signingConfigs {
        if (keystore != null) create("release") {
            storeFile = file(keystore)
            storePassword = providers.gradleProperty("SAYD_KEYSTORE_PASSWORD").get()
            keyAlias = providers.gradleProperty("SAYD_KEY_ALIAS").get()
            keyPassword = providers.gradleProperty("SAYD_KEY_PASSWORD").get()
        }
    }

    buildTypes {
        release {
            // R8 (20 Nov 2026): shrinks and obfuscates the app and writes mapping.txt, which goes into the bundle, so
            // Play stops warning "no deobfuscation file" and its DEX optimisation check passes. proguard-rules.pro keeps
            // Sayd's own class names, so Sentry crash reports stay readable in Sayd's code.
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            // Native code comes only from libraries (androidx.graphics.path from Compose). The symbol table goes into
            // the bundle so Play stops warning "you've not uploaded debug symbols". Needs the NDK installed.
            ndk { debugSymbolLevel = "SYMBOL_TABLE" }
            if (keystore != null) signingConfig = signingConfigs.getByName("release")
        }
    }

    // Two ways Sayd reaches phones (12 Nov 2026):
    //   direct: the download from getsayd.xyz. It updates itself (Updates.kt), like the Mac and Windows apps.
    //   play:   the Play Store. Google Play updates it, and Play doesn't allow an app that installs apps.
    flavorDimensions += "store"
    productFlavors {
        create("direct") {
            dimension = "store"
            buildConfigField("boolean", "SELF_UPDATE", "true")
            buildConfigField("boolean", "WEB_CHECKOUT", "true")
            buildConfigField("boolean", "BATTERY_PROMPT", "true")
            buildConfigField("boolean", "PLAY_BILLING", "false")
        }
        create("play") {
            dimension = "store"
            buildConfigField("boolean", "SELF_UPDATE", "false")
            buildConfigField("boolean", "WEB_CHECKOUT", "false")
            buildConfigField("boolean", "BATTERY_PROMPT", "false")
            // Pro is sold through Google Play's billing in the Play build (Billing.kt, 20 Nov 2026).
            buildConfigField("boolean", "PLAY_BILLING", "true")
        }
    }

    buildFeatures {
        compose = true
        // For the version shown in Settings.
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
    }
}

// The app's own screens use Jetpack Compose (Yves picked it on 12 Nov 2026 for design D's motion).
// The bubble (BubbleService) still uses plain Android views only.
dependencies {
    // Compose April 2026 release (1.11). The August release (1.12) needs compileSdk 37 and AGP 9.1, so not yet.
    implementation(platform("androidx.compose:compose-bom:2026.04.01"))
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.animation:animation")
    implementation("androidx.activity:activity-compose:1.10.1")
    // Crash reports (CrashReports.kt): Sentry's core Android SDK only, no native crash handler, no Gradle plugin.
    implementation("io.sentry:sentry-android-core:8.13.2")
    // Google sign-in through Android's Credential Manager (GoogleSignIn.kt).
    implementation("androidx.credentials:credentials:1.5.0")
    implementation("androidx.credentials:credentials-play-services-auth:1.5.0")
    implementation("com.google.android.libraries.identity.googleid:googleid:1.1.1")
    // Pro bought in the app through Google Play (Billing.kt). Only the Play build turns it on (PLAY_BILLING).
    implementation("com.android.billingclient:billing:8.3.0")
    // Build 22: Google Play's in-app updates and review card (PlayUpdates.kt).
    implementation("com.google.android.play:app-update-ktx:2.1.0")
    implementation("com.google.android.play:review-ktx:2.0.2")
    // Build 22: product analytics and session replay with every word hidden (Analytics.kt). 3.x, not 4.0 (out 20 Nov).
    implementation("com.posthog:posthog-android:3.77.1")
}
