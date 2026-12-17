# Native media return continuity

This change addresses repeated metadata/timeline reads and loss of watched media on navigation. It does not change post actions, ranking, upload workflows, media framing rules or conversation layouts.

## Shared coverage

| Surface | Shared path |
| --- | --- |
| Home, profile posts/activity, post detail | `PublishedPostMedia` → `PostMediaGallery` → inline player |
| Room posts/review attachments | `PostMediaGallery`, retaining the Room-specific presentation and permissions |
| Shorts, including Home/Profile/Post handoff | `NativeShortsSession`, shared playback resources and preload engine |
| Stories opened from Chats, avatar, profile or reply | `rememberNativePlaybackSource`, shared authorized playback resources |

Local editor previews, exported downloads and offline video files retain their existing local-file playback. There is no new network cache for private message attachments or a change to their authorization.

## Bounded retention

- Account/session playback metadata window: twelve exact endpoint/source entries, up to 120 seconds, with existing bearer, grant-expiry and owner checks. A per-endpoint cancellable mutex coalesces speculative and visible reads. Explicit retry bypasses retained success; failed/denied reads are not cached.
- Descriptor bootstrap copies keep their original five-second deadline. This window is not an HTTP manifest cache and does not extend a manifest's deadline.
- HLS replay: one aggregate 64 MiB Media3 LRU rather than sixteen small fixed byte partitions. Logical media generations keep separate salted identities and leases. Expiring one idle entry removes only its own resource keys. Active readers are never closed to admit another entry. Account, credential, permission-expiry and memory invalidation still apply.
- Paused feed decoders: at most one on low-RAM devices or two otherwise, retained up to 180 seconds. Current/previous destination reading anchors have eviction priority. Memory pressure, session disposal and background lifecycle still release paused players. Home/Shorts transfer leases retain their original short deadline.
- Viewed feed rows and list anchors remain bounded in account/session presentation memory. Explicit refresh, content invalidation, memory pressure, LRU eviction and account changes can still invalidate them; ordinary back navigation does not discard the reading position on a timer.

## Media3 handoff

`PreloadMediaSource` needs preload ownership before a cold source is attached directly to the player. Without it, Media3 can clear the parsed HLS timeline on player release even when the source remains registered in the preload manager. The selected source is primed on the same playback looper before prepare. Incoming partial queues remain protected until the player claims them; history retains only prepared source information and does not speculate video samples.

A stale previous-item error cannot set the incoming item's error HUD. Actual current-item errors and denied metadata still produce their existing error/retry behavior.

Warm Auto playback begins with the last watched rendition and releases that startup cap after 1.5 seconds of actual current-item playback, rather than a decoded frame that can arrive while buffering. Manual quality takes effect immediately and does not replace the media item or reset pause, speed or position. Later pauses do not reapply the startup cap.

## Regression evidence

Device coverage includes rapid forward/back swipes, cold-source timeline retention, partial preload queues, five-source lookahead, failed future manifests, manual quality, repeat playback, aggregate byte-budget pressure, isolated expiry, authorization/credential/account invalidation and Home → Profile → Home retention. Live probes read existing authorized media only; they do not create social posts, messages or reactions.

The reported rotated MP4 was separately corrected at the source metadata inspector and its one inconsistent database attachment. New uploads persist display dimensions from the MP4 rotation matrix before rendering a post. The inspected post starts and stays in the same full-width portrait frame.

Retention is intentionally bounded. Cold content, expired permissions, process death, memory pressure and unstable networks can still require legitimate reads; this does not promise a fixed speed multiplier on all devices or networks.
