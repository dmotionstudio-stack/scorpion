plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val appVersion = (project.findProperty("appVersion") as String?) ?: "0.1.0"
val appCode = (project.findProperty("appCode") as String?)?.toIntOrNull() ?: 1

android {
    namespace = "tech.scorpionai.phone"
    compileSdk = 35

    defaultConfig {
        applicationId = "tech.scorpionai.phone"
        minSdk = 26
        targetSdk = 35
        versionCode = appCode
        versionName = appVersion
        // The phones this is for (Snapdragon and the like) are all 64-bit ARM; the model engine ships one library per kind.
        ndk { abiFilters += listOf("arm64-v8a") }
    }

    buildTypes {
        release { isMinifyEnabled = false }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    packaging {
        // The engine's native libraries are loaded by name, so they must be unpacked on the phone.
        jniLibs.useLegacyPackaging = true
    }
}

dependencies {
    // llama.cpp for Android (Kotlin bindings): runs GGUF models on the phone itself.
    implementation("com.llamatik:core:2.5.2")
}
