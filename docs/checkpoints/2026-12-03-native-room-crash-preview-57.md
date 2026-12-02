# Android Preview 57: Room interaction crash

Preview 1.1.12-preview (57), based on release 1.1.11 (56), commit `3519204`. Preview only: the user reviews fixes on Samsung before any later Play Store release. No backend, Room permissions, message persistence, typography or bubble design changes.

## Cause and fix

Samsung crash records from both `com.sautilink.app` and `com.sautilink.preview.nativeapp` show `IllegalStateException: Asking for intrinsic measurements of SubcomposeLayout layouts is not supported`. The crash was reproduced in the existing developer Room by focusing/typing into its composer. An isolated test rendering the actual Room bubbles/composer also failed on the unchanged release 56 with the same exception.

Text-only Room bubbles use intrinsic width to retain their compact size. Their body gesture surface contains the match-parent double-tap heart decoration. That decoration used `BoxWithConstraints`, a subcomposed layout which cannot answer the bubble's intrinsic measurement queries. Keyboard, menu and other layout changes could reach this path.

The decoration now uses a regular `Box` and observes its already-measured size. It does not subcompose during measurement. The existing heart proportions, 1050ms animation, tilt/rise/fade, four-heart cap, additive Like semantics and video seek gesture are unchanged. Room bubble sizing and all action/write paths remain unchanged.

## Verification

The regression fixture uses separate auth preferences, signed-out state and per-test Room IDs. It exercises the actual Room message cards and composer without sending messages or changing real reactions. Unique IDs isolate the app's intentionally retained draft memory. When IME bring-into-view clips an earlier row, the test verifies that its node remains composed and the editable draft/action stays usable.

Checks cover typing/replacing multiline drafts, own/other messages, reply/menu/attachment/tools changes, formatted/sticker messages, repeated Like hearts without a bubble size change, and portrait/landscape video heart feedback without viewport movement. Existing Home geometry, chrome and action-surface checks are included because the decoration is shared.

All 21 focused Samsung checks passed, including six Room/heart regressions. 321 JVM checks passed without failures/errors/skips. Android lint reported zero errors (144 existing warnings, two hints). Live Samsung verification opened the developer Room, typed then removed an unsent draft, opened message options and selected Reply without closing the app. Signed Preview hash and installation evidence are recorded in the workspace's `outputs/SautiLink-Preview-57/validation.json`.

The baseline exception and the successful fix use the same Room fixture. Evidence logs and screenshots remain local in that output directory; no private Room content is uploaded.

## Post composer follow-up

At the user's request, remove the sticker insertion button from Create a post. This is limited to the four-line button/callback block in `NativePostsScreens.kt`; the Audio control and the existing post/draft rendering paths are retained. The cumulative Preview is rebuilt and its composer checked directly on Samsung. The original Room-only validation is preserved as `validation-room-crash.json` alongside the updated Preview receipt.
