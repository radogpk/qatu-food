import java.util.Properties

plugins {
    id("com.android.application")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

// 025 · La versión de tienda solo se firma con la llave del fundador, leída de android/key.properties
// (fuera del repositorio). Sin ese archivo, la compilación release se detiene: nunca usa la llave de depuración.
val llaveTienda = rootProject.file("key.properties")
val propiedadesLlave = Properties().apply { if (llaveTienda.exists()) llaveTienda.inputStream().use { load(it) } }

android {
    namespace = "pe.qatu.food"
    compileSdk = flutter.compileSdkVersion
    ndkVersion = flutter.ndkVersion

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    defaultConfig {
        // TODO: Specify your own unique Application ID (https://developer.android.com/studio/build/application-id.html).
        applicationId = "pe.qatu.food"
        // You can update the following values to match your application needs.
        // For more information, see: https://flutter.dev/to/review-gradle-config.
        minSdk = flutter.minSdkVersion
        targetSdk = flutter.targetSdkVersion
        // Uses the version code from pubspec.yaml. When using split APKs, 1000 * ABI_VERSION
        // is added automatically by Flutter. (https://developer.android.com/studio/build/configure-apk-splits#configure-APK-versions)
        // You can force using the value of versionCode by specifying the `-P force-version-code-ignoring-abi=true`
        // flag during build.
        versionCode = flutter.versionCode
        versionName = flutter.versionName
    }

    signingConfigs {
        if (llaveTienda.exists()) {
            create("tienda") {
                keyAlias = propiedadesLlave.getProperty("keyAlias")
                keyPassword = propiedadesLlave.getProperty("keyPassword")
                storeFile = propiedadesLlave.getProperty("storeFile")?.let { file(it) }
                storePassword = propiedadesLlave.getProperty("storePassword")
            }
        }
    }

    buildTypes {
        release {
            if (llaveTienda.exists()) {
                signingConfig = signingConfigs.getByName("tienda")
            }
        }
    }
}

gradle.taskGraph.whenReady {
    if (!llaveTienda.exists() && allTasks.any { it.project == project && it.name.contains("Release") }) {
        throw GradleException("AYP: falta android/key.properties con la llave de firma del fundador. La versión de tienda no se firma con la llave de depuración.")
    }
}

kotlin {
    compilerOptions {
        jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17
    }
}

flutter {
    source = "../.."
}
