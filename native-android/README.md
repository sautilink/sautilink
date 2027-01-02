# SautiLink native Android

Jetpack Compose client for the existing SautiLink production backend. Android package identities:

- `previewDebug`: `com.sautilink.preview.nativeapp` for functional/device tests.
- `previewPerformance`: the same Preview package and test certificate, with release runtime/compiler settings and shell profiling enabled. Use it for scroll/frame measurements; it is not debuggable.
- `productionRelease`: `com.sautilink.app` for the existing Play listing. A higher versionCode and the same registered upload key are required for an update.

The app includes native authentication, profiles, posting and media upload, short videos, search, rooms, messaging, notifications, settings, safety controls and deep links. Recent-session feed caching and offline handling are implemented. It uses the existing Supabase production project; do not place a service role key in this app.

## Local build

Use JDK 21, Android SDK 36 and Gradle 8.13. The project supports both Windows and Unix; generate wrapper scripts with `gradle wrapper --gradle-version 8.13` if they are absent. Then run:

```text
./gradlew :app:assemblePreviewDebug :app:lintPreviewDebug
```

Feed playback keeps metadata/posters warm while scrolling. A fresh autoplay decoder waits for 120 ms of scroll idle; an already-started visible video and explicit play taps are not delayed. Fully offscreen decoders stop before their surfaces leave the lazy list. Single attachments use a plain frame; multi-attachment posts retain their pager.

For scroll QA, build `./gradlew :app:assemblePreviewPerformance`. Compare identical warmed Home gestures and media on the same device/build mode; debug frame timing is not representative of release. This variant does not change the production release signing or minification settings. Install with the same Preview signing certificate to retain the account and data.

`app/google-services.json` must come from Firebase project `sautilink` and contain the exact Android package for the variant being built. The build is allowed without this file for source-level CI checks, but FCM is disabled. Keep the file out of Git; CI restores it from the existing `FIREBASE_GOOGLE_SERVICES_JSON_BASE64` repository secret.

For a signed Play bundle, set `SAUTILINK_KEYSTORE_PATH`, `SAUTILINK_KEYSTORE_PASSWORD`, `SAUTILINK_KEY_ALIAS` and `SAUTILINK_KEY_PASSWORD` in the build environment, then run `./gradlew :app:bundleProductionRelease`. The bundle is at `app/build/outputs/bundle/productionRelease/app-production-release.aab`. Never commit the keystore or passwords. The GitHub workflow restores the existing repository signing secrets only on `main` and verifies the signed bundle.

## Crash and API diagnostics

Production builds with the registered Firebase Android client enable Crashlytics (crashes, ANRs and bounded first-party API errors). Preview collection stays disabled by default. See [Android observability release checklist](docs/android-observability.md) before publishing a new Play bundle.

## Current verification

The preview build compiles and Android lint passes with zero errors. On Samsung SM-A057F (API 35), the production Home/Notifications screens opened, notification permission was granted, and token registration reported `Device alerts on`. Remote FCM delivery to this device, Android 26–27 media upload, broader compatibility/crash testing, Play data safety and store listing remain release gates. See the per-phase QA reports generated alongside the debug APK.

The launcher icon comes from the existing SautiLink brand asset; the old Capacitor Android workflow in the web repository is separate until the native release is approved.

Verification badges use the three SautiLink-owned PNGs in the repository's `verified-badge/` directory. Native reads the server-controlled `is_verified` and `verification_badge_type` fields; `standard` chooses the light/dark member artwork and `team` chooses the Team artwork. The native image loader downsamples and crops these large originals once in memory for feed rendering. Preview-only illustrative profiles use the same artwork but never claim server verification.
