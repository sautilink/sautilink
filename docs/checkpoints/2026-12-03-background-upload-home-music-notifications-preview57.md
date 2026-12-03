# Preview 57: background uploads, Home continuation, music and notifications

Build: `1.1.12-preview (57)`, package `com.sautilink.preview.nativeapp`.
Branch: `fix/native-room-crash-57`. Based on published `1.1.11 (56)`.
This cumulative Preview retains the Room crash fix and removal of the post-composer sticker button.
No Play Store release or production-package installation was performed.

## Result

- A user-started, non-exported `dataSync` foreground service owns post-media upload jobs. The composer observes an application-owned media queue instead of cancelling uploads and deleting export files on disposal. Reopening/recreating the composer sees its current progress/ready state.
- The existing production auth client is application-owned, so the service and recreated Activity observe the same account. Logout/account changes cancel old work. No credentials, media URLs or account IDs enter service intents or notifications.
- Upload notifications appear immediately, remain silent, show progress/waiting-for-connection, and finish with a success or retry result. Edited files remain available until removal/publication; uploads never publish posts automatically.
- A temporary network/radio suspension waits up to ten minutes, with cancellation/owner checks. Transfer retries retain the server-issued upload reference and existing finalization-before-resend behavior.
- Home requests another page six posts before the loaded end, deduplicates rows, rejects late responses after account/tab/refresh changes, and preserves existing rows on append failure. Each refresh has its own loading generation. Normal Home paging has no Load more button; failed paging has an explicit retry.
- The return-to-top action appears after ten actual posts while scrolling, fades away after 900 ms idle, and returns during further scrolling. Its center aligns with the existing compose FAB, whose position/size is preserved. It never refreshes the feed.
- Video soundtracks request no more than the video's actual duration (within the selected audio clip). Small clock differences use gentle speed correction rather than repeated seek/rebuffer cycles; real seeks/repeats and initial readiness re-align once.
- A bounded, transient Music playback buffer reuses a complete clip during repeat/seek. It supports chunked responses and WAV extractors that stop at RIFF's declared end without an HTTP EOF read. Partial/failed/oversized responses and other services are not cached. One clip, at most 8 MiB, with a 60-second lease; no persistent music library is created.
- New-post alerts apply only to followed accounts and readable, visible, published root posts outside Rooms. Mute, block, unfollow, removal and opt-out are rechecked before delivery. Tapping opens the post itself. Settings exposes New posts.
- Original vector Christmas hats decorate the wordmark and the second loop of the intro/startup logo. Existing raster brand assets remain intact. Decoration automatically ends after January 6.

## Live server changes

Explicitly authorized by the user's December 3 reply: “Ndiyo, weka server changes live”.

- Production Supabase project: `rggpyiterdbbugluejcs`.
- Applied migration: `20261202232736_following_post_notifications` (local timestamp matches remote history).
- `notify_following_posts` initially remains NULL for legacy clients. An updated client's owner-scoped initializer enables it once; a saved false remains false on later launches. The Preview test account was enrolled; legacy accounts were not bulk-enabled.
- Push dispatcher deployed as version 18, based on the live version 17 source, preserving its existing story/trending/notification routing behavior. Existing dispatcher authentication and `verify_jwt=false` setting were preserved; the function performs its existing explicit dispatch authentication.
- Web notification destination helper supports the new route, but no web deployment was performed.

## Validation

- Final Debug/Performance assembly and Performance lint succeeded. Lint: zero errors, 144 existing warnings, two hints.
- 329 JVM tests passed, no failures/errors/skips.
- 31 focused Samsung tests passed: Room interaction, Home chrome, feed media layout, soundtrack sync, bounded loop buffering, upload disposal/cancellation/account guards. The 13 Home/media tests were repeated successfully after the refresh-generation correction.
- Two explicitly enabled live Samsung probes passed. A deterministic test MP4 uploaded with the Activity stopped on Android Home, reached Ready/100%, showed the success notification, and returned to the composer. It was not published; its unattached media object was removed by the probe.
- The real Music probe requested a 10-second clip: 960,044 bytes initially, one HTTP request, three complete repeated reads plus a seek, zero additional downloaded bytes.
- Five push-copy/destination tests passed.
- The rollback-only SQL integration test passed: follow eligibility, self suppression, push queueing, duplicate prevention, comment exclusion, mute, block, opt-out persistence, one-time initialization, unfollow, deletion and server-only privileges. All fixture writes were rolled back. A subsequent query found zero fixture posts.

Successful logs are in the parent workspace `work/` directory:

- `preview57-final-verified-build.log`
- `preview57-final-focused-device.log`
- `preview57-final-home-device.log`
- `preview57-verified-live-device.log`
- `preview57-following-post-tests.log`

APK, screenshots and the cumulative validation receipt are in `outputs/SautiLink-Preview-57/` in the parent workspace.

## Practical limits

Android force-stop/reboot is not background execution. This queue is process-owned, not a reboot-restored WorkManager queue; already-ready uploads remain recoverable through the existing one-hour pending-media flow. The foreground service covers ordinary backgrounding, incoming-call interruptions and task removal while its process remains alive.

The Music catalog is not transcoded by this change. The first play still transfers the requested PCM window; limiting its duration and reusing the loaded clip removes unnecessary longer-window and per-loop transfers. Larger clips outside the memory bound stream normally, and an expired lease rechecks the server.
