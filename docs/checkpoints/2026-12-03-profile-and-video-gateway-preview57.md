# Preview 57: full-width profiles and video gateway recovery

Build: `1.1.12-preview (57)`, package `com.sautilink.preview.nativeapp`.
Branch: `fix/native-room-crash-57`, cumulative with the preceding background-upload/Home/music/notification batch.
This is a Samsung Preview for user review. No Play Store publication or web/server deployment was performed for this batch.

## Profile and navigation

- Profile cover is a full-width 16:9 frame with an overlapping avatar. Rounded profile/post enclosing cards and horizontal media margins have been removed.
- Shared 48 dp circular Back/More controls use a translucent dark fill, white 24 dp icons and press feedback. Core profile, Home subpages, Shorts, Rooms, Messages, Settings, menu, dashboard, auth and other primary headers use this presentation.
- Owner More menu offers Copy profile link, Share profile, Edit profile, Dashboard and Refresh profile. Viewer Share/Report/Block/Restrict/About options are preserved.
- Neither `My Profile` nor `Profile` is rendered as a header title, including the initial loading/signed-out states. Editing and connection-list titles remain useful labels.
- Profile uses one keyed LazyColumn instead of eagerly composing all loaded posts. Pull-to-refresh reuses Home's refresh container. Account/handle-scoped navigation snapshots retain the first visible item and its offset, after fresh activity authorization.
- Profile media uses Home's full-width image/video gallery and 2:3 maximum video framing. Shorter videos preserve their existing aspect; caption and username/time/music placement remain above media.
- Profile video taps use the same authorized prepared-player transfer to Shorts. Inline-video navigation separately retains the originating detail route and member identity, so both toolbar Back and system Back return to the correct profile/scroll position. Ordinary Shorts tab behavior is preserved.
- Light theme's application canvas is white. Dark theme and intentional control/artwork surfaces are preserved.
- Christmas decorations were removed from the sign-in intro and startup logo. The seasonal wordmark decoration elsewhere remains, as stated to the user.

## Reported Shorts playback failure

The device log at `2026-12-03 06:49:31` identifies an HLS source HTTP 502, followed by another failure with the same upstream request ID. Provider availability is external; this batch fixes client recovery and failed-source reuse.

- A current, owner-matched HLS read can switch once to its existing authenticated file endpoint after HTTP 500/502/503/504. This endpoint still performs normal server authorization. There is no provider-URL, token or cached-byte permission bypass.
- Authorization/not-found responses, changed account/media, stale read attempts and unsupported routes cannot initiate fallback. Explicit Retry clears the fallback preference and rechecks the Stream descriptor. Healthy playback and its transfer/cache behavior remain unchanged.
- Background descriptor refresh retains an already-selected file fallback for that mounted read. A source change can restart an errored decoder without losing its position. First-frame state resets before recovery, preserving music/video synchronization.
- A failed managed preload is removed, including its completion/history markers. A bounded eight-entry, five-second cooldown prevents immediately handing a cached fatal playlist error to the viewer or tightly retrying speculation. Retry can use a fresh direct source.

## Verification

- Final Debug/Performance assembly and Performance lint succeeded: zero errors, 144 existing warnings and two hints.
- 333 JVM tests passed with no failures/errors/skips.
- 56 Samsung checks passed in one final run. These include profile dimensions/theme/header/title/media ordering, story avatar, Home chrome/media framing, Rooms typing/menu/keyboard remeasurement, soundtrack synchronization, music loop bytes, background upload guards, and all 14 real decoder/preload tests.
- An intentional HTTP 502 through the real preload/player pipeline recovered into real MP4 frames on the same player. HTTP 403 did not request/decode the original. Failed future-manifest eviction and successful subsequent playback were verified.
- The read-only profile video probe retained the same prepared player, continued from 1,519 ms to 2,936 ms, made zero extra playback-descriptor requests, and restored the original profile viewport within 2 dp.
- The exact public Mariam video from the screenshot was located and played beyond two seconds (duration 19,860 ms). The live checks encountered no new gateway failure; deterministic failure tests verified recovery separately. No posts, reactions or messages were written by these probes.
- Final nondebuggable Performance Preview was installed and visually checked on the Samsung. Owner Copy/menu, viewer menu, pull-to-refresh, edge-to-edge cover and profile video navigation were exercised. Returning from Shorts restored identical video-progress bounds `[23,1614][1057,1699]`, including when My Profile was the underlying tab. PID 15593 stayed alive and its crash buffer was empty.

Successful logs in the parent workspace `work/` directory:

- `preview57-profile-gateway-final-build.log`
- `preview57-profile-gateway-final-device.log`
- `preview57-profile-gateway-performance-install.log`

APK, screenshots, device proofs and `validation-profile-gateway.json` are in the parent workspace `outputs/SautiLink-Preview-57/` directory.
Earlier upload/music live proofs and their practical limits remain in `validation-background-home-music.json` and the preceding checkpoint. In particular, the upload queue is not reboot/force-stop durable, and the music catalog's first-play encoding was not changed.
