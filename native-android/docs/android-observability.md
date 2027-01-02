# Native Android observability — next release

This is a development integration based on the released 1.1.16 (61) native source.
Do not modify the immutable release/61 workflow or reuse versionCode 61 for an upload.
Integrate into the current native source and use the normal, higher-version Play release process.

## What is enabled

- Firebase Crashlytics for productionRelease using the already registered Firebase project
  `sautilink` and package `com.sautilink.app`. It reports JVM crashes and supported Android ANRs.
  The existing Google Services JSON remains external to Git. No new Firebase account or credential.
- Preview defaults to disabled collection; the SDK must not become a dependency of normal app use.
- A Crashlytics Gradle plugin uploads production R8 mapping files through the standard Firebase
  task. Preserve Play AAB R8 mapping and available NDK debug symbols (existing release validation).
- Feed, profile, messages, rooms and auth have sanitized operational non-fatal network reporting:
  HTTP 408/429/5xx and categorized transport failures, excluding cancellations and ordinary 4xx.
  Fixed service/feature/category/method/phase, status and duration bucket only; do not attach URLs,
  headers, user IDs, message bodies, remote error text, original exceptions or credentials.
  Per-process rate cap: eight per rolling 30 min, one per same area/service/category per 10 min.
  These are signals, not counts of every failure. Other feature clients and failures after HTTP
  response parsing are not comprehensively instrumented.
- No Google Analytics, advertising tracking, automatic network URL tracing, or additional permissions
  are intentionally added. Crashlytics itself collects technical stack, app/device state,
  installation identifiers, and may include exception messages on actual fatal crashes.

## Required release gates

1. Run native Preview assembly, unit tests and lint using the existing workflow. Run production
   build/lint with the correct registered production Google Services JSON and verify the
   `uploadCrashlyticsMappingFileProductionRelease` task and packaged AAB.
2. Audit Play Data safety and privacy disclosure against Firebase's Android Crashlytics data
   disclosure table, including crash logs, diagnostics, installation IDs and device metadata.
   Review fatal exception paths for sensitive text; do not log credentials, message content or PII.
   Confirm applicable disclosure/consent requirements before enabling collection for real users.
3. In a controlled Preview-only test build, opt-in to collection explicitly for the tester,
   trigger and verify one synthetic test error/crash and restart to upload. Confirm the Firebase
   dashboard shows the expected test app and no personal data. Never ship a deliberate crash button.
   Test Feed/Profile/Messages/Rooms/Auth normal operations and one simulated network failure;
   verify rate limiting and sanitized event fields. Test Android 30+ ANR visibility in Firebase
   and separately Play Vitals. Do not deliberately crash the live app or real accounts.
4. Confirm Play Console > Monitor and improve > Android vitals > Crashes and ANRs and release
   diagnostics. The previous release may already have Play Vitals and bundled R8/native symbols;
   check the actual Play message rather than guessing its meaning.
5. Build a new signed production AAB from the latest native tree, with a higher versionCode,
   verify via internal testing, and only then promote through the established Play release process.
   Existing installed versions do not receive the SDK until the user updates.
