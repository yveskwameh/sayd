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
        versionCode = 4
        versionName = "0.0.4"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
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
}
