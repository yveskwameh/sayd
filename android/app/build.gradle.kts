plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.yveskwameh.sayd"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.yveskwameh.sayd"
        // Android 10 and up (Wispr Flow needs 13). Typing at the cursor needs 13; older phones use the other steps.
        minSdk = 29
        targetSdk = 36
        versionCode = 3
        versionName = "0.0.3"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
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

// No libraries on purpose: the bubble test uses only Android itself, so nothing else can be the cause of a problem.
