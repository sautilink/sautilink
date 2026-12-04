# Web alignment with Android 1.1.12 (57)

This change builds on main `2f48ef4`, retaining the Business contact queue, privacy export gates, moderation notification copy and BIMI changes already on main. Hosting remains the existing Cloudflare production Worker. No database migration, permission change, or unrelated backend deployment is included.

## Member experience

- Home exposes Following, For You and Trending. Trending reads the existing authorized `social_trending_chart_v2` RPC and uses the copy “Most popular on SautiLink right now”. Older competitive posts remain eligible; visibility, blocks and mutes remain owned by the existing RPC/RLS.
- Tall single videos reserve a stable 2:3 frame and fill it centrally. Wider media retains its proportions. Mobile feed media reaches both edges, with captions above the media.
- Mobile feed tabs and bottom navigation hide together on downward input and return on upward input. The logo bar stays visible. A return-to-top control appears after ten posts while scrolling and disappears when idle. Pagination looks ahead 1,800px and retains its single-flight, authorization and retry guards.
- Profile keeps a full-width 16:9 cover, compact overlay Back/More controls, Copy/Share profile actions, blue Follow/Message buttons and no redundant profile title. Following no longer schedules a profile activity refresh.
- Shorts uses horizontal actions in Like, Comment, Repost, Share, Save order, a bottom player row, compact options sheet, speed controls, a separate Shorts quality preference, and truthful caption availability. Auto-advance remains off. Captions expand on touch, and double-tap likes use a shared floating-heart animation. Existing Stream readiness prepares four following descriptors without attaching four extra video decoders.
- Home/Profile to Shorts and back transfer the current playback position, volume and mute state. Existing authorization and source lifecycle remain intact.
- The supplied seasonal white/dark wordmark PNGs are reused unchanged, cropped through CSS at the existing wordmark position. The old CSS wordmark background is suppressed to prevent double rendering.
- New post text-style controls, Home compose sticker entry and media alt-text input are hidden. Existing formatted posts, alt metadata, and Room/DM stickers remain supported.
- Email entities are linked and use the brand accent. Noto sticker previews show emoji and no wire token. Offline presentation explains reconnection and offers Retry without signing the member out.
- Following-post notifications use the already-live initializer that fills NULL only, preserve explicit opt-outs, provide a setting, show useful notification copy and open the relevant post.

## Audio and platform boundaries

Public audio preview clips are bounded to the selected segment and the video duration, coalesced and retained in an 8 MiB reference-counted cache for 45 seconds. Looping does not issue a fresh request for the same clip. Small clock drift is corrected gently through playback rate; real scrubs/loop discontinuities seek. Music waits for a presented video frame and pauses with video buffering/seeking.

The existing web upload queue survives closing its composer and SPA navigation. Browser/OS suspension or closing the browser cannot guarantee Android foreground-service execution; this release does not claim that guarantee or add an unsupported iOS installation API. Existing mobile Android/PWA install guidance stays in place. Android R8 optimization and launcher/splash changes are native-only.

## Validation

- Full `npm run check`: 1,957 tests; 1,952 passed, 5 skipped, 0 failed. Production and staging artifact verification passed.
- A final focused run passed all 32 video, audio, Home-tab, reaction and Shorts lifecycle tests.
- `verify-dm-realtime-runtime.mjs` and production Wrangler dry-run passed, using the existing production routing and bindings.
- Read-only live schema verification confirmed the all-time chart RPC, following-post initializer and preference exist.
- Browser QA used actual app styles/modules with local test posts, a generated 5-second video and no production posts/messages. Checked 390px mobile and 1440px desktop, light/dark styling, wordmark background suppression, 42px feed tabs, full-width media, profile cover/actions, Shorts playback/looping, like/save state, caption expansion, speed selection, scroll chrome and smooth return to top. No browser console errors were observed.
- Signed-in live-account validation resumed after the browser session restored; findings are recorded below.

## Live validation follow-up

The browser session subsequently restored successfully. Actual Room opening, typing/clearing an empty draft without sending, 34px Back/Search/More controls, and rendered stickers without wire tokens were verified in the Developers Room with no console errors. Live Trending exposed a production-only integration issue: the bootstrap resilience transform replaced the source feed loader and discarded the new chart branch. The transform now routes Trending through the same authorized chart adapter. A regression executes both source and transformed loaders; it reproduced the production failure before the fix and passes afterward. No database change is required.

The release post-check also identified an existing broad Cloudflare redirect on `tz.sautilink.com` intercepting the association files. Only the existing Android/PWA association paths on that host were excluded from the redirect. Both return JSON without redirection; normal root and other paths still return the same 301 to `www.sautilink.com`.

The correction passed full `npm run check`: 1,960 tests; 1,955 passed, 5 skipped, 0 failed. Live Profile owner menu exposes Share/Copy profile link; its video opens in Shorts and plays. The options sheet confirms manual advance. Existing DM stickers render as images and conversation previews say Sticker instead of exposing tokens. No posts or messages were sent during these checks.
