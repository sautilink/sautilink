# Preview 57: Christmas wordmarks, publishing, chart eligibility and Shorts entry

Workflow remains Preview on Samsung first. No Play Store release or web deployment was performed in this batch.

## App changes

- Both user-provided Christmas wordmark PNGs are retained byte for byte in `res/raw`. Decode only their visible 986 × 202 region, avoiding the large transparent canvas allocation. Map the visible text to the old wordmark's ink bounds so the Home 98 × 21dp slot, size and placement stay unchanged. Select white text on dark surfaces and dark text on light surfaces. Remove the old separately drawn hat to avoid duplication. The artwork remains active until the user asks to revert; no seasonal date cutoff.
- Android 12+ launch window uses a transparent splash icon and the same charcoal as the animated Compose frame. It no longer introduces a small static logo before the existing single animated logo. Launcher artwork is unchanged by this change.
- Light Home feed tabs use a restrained grey/blue glass gradient, a defined rim and white selected pill, following the dark layout. Existing dark colours, Google Sans typography, animation, dimensions and touch targets remain intact.
- Remove Alt Text entry controls from Home and Room compose. Stored alt metadata and server rendering support remain intact.
- Home prepares one page of Shorts metadata after its own feed settles. It does not download video/audio bytes or create another player. Account-scoped first-page caching and a shared cancellable read prevent duplicate warm-up/tab requests. Explicit retry invalidates cache generation.
- Feed pointer/detail reads now share a cancellable OkHttp connection pool instead of opening a separate URLConnection path. Current account checks and RLS are retained.
- Home Trending, Explore Trending and Shorts chart badges read the same exact all-time chart RPC. Remove outdated seven-day UI copy. Existing Home/Profile-to-Shorts prepared player handoff, captions, timestamp/music identity and playback behaviour are preserved.

## Production database corrections

Database changes are saved separately on `feat/app-search-music-api-20261125`, commit `bf8acaf82342588ae6ff2ad2525862302962038a` in the `sautilink-features-api` worktree.

- `20261203130258_align_home_media_hold_limit`: shared Room-held-media lookup previously rejected six or more Home attachments while Home/worker/DB attachment limits allow ten. Reproduced the exact error before the fix. The guard now accepts ten, retains owner filtering/authentication and held media protection; separate Room submission limits are unchanged. Post/media CHECK constraints and attachment-limit trigger also verified to allow ten.
- `20261203130819_all_time_competitive_trending`: no seven-day expiry. Rank by likes + twice comments (including replies) + reposts, retaining older entries first on equal scores. Private/Room/reply/deleted/hidden/unpublished/undiscoverable posts remain excluded. The SECURITY INVOKER RPC honors RLS, blocks in either direction and mutes. Achievement notifications retain existing deduplication/preferences and now use age-independent ranking.
- Live chart returned twenty posts, fourteen older than a week. Measured DB call 26.237ms. No public fixture post or message was sent. Supabase security/performance/health coverage completed before/after with identical existing warning categories/counts.

## Verification

- Full Debug, AndroidTest and nondebuggable Performance APKs built; 333 JVM tests passed, zero failures/errors/skips. Lint zero errors, 145 warnings and two hints (includes one nonblocking resource-context suggestion for the shared wordmark).
- Samsung: 60 regression checks passed, including Rooms interactions, Home chrome/media layout, preloading, audio sync/loop transport, background uploads, Shorts actions, profile layout, gateway fallback and two read-only playback/navigation probes.
- Additional read-only Shorts entry probe passed: fifteen posts cached before the tap; first video frame at 3,283ms on the measured connection. This is a single observed run, not a guarantee for every network. No public writes.
- Profile-to-Shorts probe retained the same player, progressed 1,501 → 2,756ms with zero descriptor requests and restored the exact profile scroll position. The previously reported Mariam video reached playing frames beyond two seconds with no gateway failures in this run.
- 27 server tests passed, including actual migration execution in PGlite, RLS/eligibility/tie/notification-dedup checks, six/ten-media worker publishing and rejection of a held sixth attachment. Live guard accepts 0/1/5/6/10 IDs, rejects eleven and anonymous access.
- Physical cold-start samples show one fixed-size logo at different animation opacities, followed by Home. Final Performance manual review confirms new light tabs and a two-week-old post at chart rank one, exact wordmark bounds, empty composer controls, and no current-process crash.

Evidence and APK are under `outputs/SautiLink-Preview-57` in the task workspace. `validation-chart-entry.json` records the final source/APK hashes and test scope; previous validation receipts remain separate.
