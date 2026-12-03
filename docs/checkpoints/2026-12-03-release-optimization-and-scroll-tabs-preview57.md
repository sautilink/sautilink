# Release optimization and coordinated Home chrome — Preview 57

## Scope

Native Android Preview 1.1.12-preview (57), branch `fix/native-room-crash-57`.
No Play Store upload, rollout, web deployment, or backend changes.

## Release optimization

The previous release configuration explicitly disabled minification, explaining
the Play Console obfuscation warning against 1.1.11 (56). Release now enables R8
code shrinking, optimization, obfuscation, and resource shrinking with
`proguard-android-optimize.txt`. AGP 8.13.2 uses the optimized resource shrinking
pipeline and R8 8.13.19. The nondebuggable Performance Preview inherits those
same release settings. Debug remains unoptimized for diagnostics and fixtures.

Own code uses explicit JSON keys rather than reflective serialization. Generated
manifest rules retain Android entry points and dependencies supply consumer rules;
there are no blanket app keep rules, ignored warnings, or optimization opt-outs.
The notification tones' stable `raw` resource names remain resolvable even though
the packaged filenames are shortened. Both seasonal wordmarks and the buffering
animation also remain in the optimized APK.

The actual production AAB contains `BUNDLE-METADATA/com.android.tools/r8.json` and
the deobfuscation mapping. Every DEX SHA256 matches the compiler metadata. The
metadata's `no*Percentage` values, subtracted from 100, give:

| Category | Production percentage |
| --- | ---: |
| Obfuscation | 98.61% |
| Optimization | 98.08% |
| Shrinking | 98.59% |

All exceed the 25% threshold. These are local compiler metadata results, not a
claim that the existing release's Play Console warning has already changed.
That requires Play to process the next uploaded bundle.

Preview APK: 37,877,765 → 21,738,955 bytes (42.61% smaller).
Preview uncompressed DEX: 63,353,040 → 7,712,380 bytes (87.83% smaller), four
DEX files → one. Production uncompressed DEX: 7,743,968 bytes. APK measurements
are not Play's device-specific download size.

## Coordinated Home navigation

The Following / For You / Trending row now uses the existing Home navigation
scroll state. Downward user scrolling hides both the tab row and bottom bar;
upward scrolling restores both. Tabs collapse and fade over 240ms while the
logo, Stories, Rooms and menu remain fixed. There is no reserved empty tab strip.
Programmatic list restoration and horizontal gestures do not change visibility.
Returning to the top restores the controls. Selection stays in the screen state.
The bottom navigation still uses its stable slot; media width and media aspect
ratios, actions and the prepared video handoff are unchanged.

## Validation

- Final build: successful, including Debug + instrumentation packaging,
  optimized Performance APK, production AAB, unit tests and Performance lint.
- JVM: 337 tests, zero failures/errors/skips.
- Samsung SM-A057F: 70 instrumentation tests passed on Debug. Includes seven
  Home chrome tests (two new), Room typing/reactions, music loop/cache/sync,
  background upload, media geometry and preloading, profile/Shorts handoff,
  gateway recovery, compact headers, offline illustration and Stories chrome.
- Read-only live profile handoff: same prepared player, 1509ms → 2803ms,
  zero descriptor fetches, exact profile scroll restoration, zero writes.
- Reported Mariam video: playing at 2002ms, duration 19860ms, no gateway errors.
- Separate black-box checks on the optimized, nondebuggable Performance APK:
  signed-in cold startup; Home photos and wordmark; tabs and bottom bar hide /
  restore together with identical logo/action bounds; Room list sticker summary;
  actual Room typing without crash, draft cleared without sending; own profile;
  Shorts frame rendered and remaining time progressed from -2:54 to -2:40;
  offline cold restart, professional retry UI without sign-out, reconnect to Home
  without credentials, same @ester account confirmed. Wi-Fi/mobile data restored
  to their original states. No public posts, comments or messages sent.
- No current-process crash in the final Performance check.
- Lint: zero errors, 145 existing warnings and two hints.

The instrumentation suite is deliberately run against Debug because it accesses
internal fixture types; those types are optimized and renamed in Performance.
No extra keep rules were added merely to make fixture access possible.

## Artifacts

Workspace output directory: `outputs/SautiLink-Preview-57`.

- Final installed Performance APK:
  `SautiLink-1.1.12-r8-tabs-preview.apk` (also the default Preview APK)
  SHA256 `c3dad1604808aa3ef868ddb936ecfb51db77c50698978387bb49a203502b1070`.
- Production analysis bundle: `SautiLink-1.1.12-57-optimization-review-unsigned.aab`
  SHA256 `07594ddf9bc101fd4974c069f8fce6ba57d95e40142ea608fbf1d0351f8ff8f7`.
  Unsigned, for verification only; not submitted or ready for Play upload.
- `optimization-report.json`, raw `r8-production-metadata.json`,
  `r8-preview-metadata.json`, `release57-r8-diagnostics.zip` (mapping/configuration),
  `validation-r8-tabs.json`, `r8-offline-reconnect-proof.json`.
- `r8-home-top`, `r8-home-hidden`, `r8-home-restored`, `r8-rooms`,
  `r8-room-typing`, `r8-room-cleared`, `r8-shorts-playing`, `r8-shorts-progress`,
  `r8-offline-final`, `r8-reconnected-final`, `r8-account-restored`,
  `r8-final-home`: original Samsung PNG captures with accompanying UI XML.

Final phone state: Performance Preview, light theme, Home. User reviews this
Preview before authorizing the next Play Store release.
