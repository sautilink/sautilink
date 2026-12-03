# Preview 57: compact headers, readable sticker previews and connection recovery

This continues the Samsung Preview workflow. No Play Store or web deployment was performed, and no server configuration was changed in this batch.

## Header balance

The shared circular navigation action previously painted a full 48dp disc. Its normal appearance now uses a 34dp disc and 20dp glyph, inside a retained 48dp touch target. Search, Back, More and companion header actions use the same treatment. Shorts explicitly retains the existing 48dp disc and 24dp glyph.

The audit also found unmatched refresh/close actions beside the new compact controls. Consolidated those in Settings, Post detail, Notifications, Stories/viewer, Dashboard, Menu and Messages, as well as Room landing/group info. Existing callbacks and enabled/ownership conditions are retained. Home navigation and post reaction icons retain their existing sizes.

Actual Samsung review covered Room listing, the user's WANAWAKE NA UREMBO discussion header, search typing/results, own profile, Menu, Settings, Messages and Shorts. The long Room name remains bounded before Search; Search and More now have equal visual weight and background. No header control extends into the system status bar.

## Sticker previews

Room lists previously passed raw post bodies directly to Text, exposing `[[sl-sticker:noto-1f60d]]`. They now use the common plain-text sticker summary, as do Room reply and pinned previews. Existing DM conversation/reply previews benefit from the same helper. Local notification bodies are summarized after the existing private-message push copy safeguard.

Recognized Noto IDs display their emoji and “Sticker”; other valid sticker/motion tokens use “Sticker”. Truncated list tokens receive a readable fallback. Unknown/invalid Unicode values cannot produce control characters or invalid surrogate strings. Stored bodies, editable caption transport and actual in-message sticker rendering are unchanged.

The real SautiLink Developers Room list now displays “😍 Sticker”, matching the user's example without fetching an extra image for the preview.

## Offline recovery

A shared connection state provides a Wi-Fi-off illustration, a small sad emoji, clear recovery text and Try again. Transient restore failure no longer suggests signing out or exposes a sign-out action. Saved credentials remain governed by the existing authentication client; invalid/revoked sessions still follow its normal rules.

The auth screen retries once when a disconnected network becomes available again. Home, Room list/discussion and inbox connection errors use full or compact variants while retaining recent content where available. Permission/server errors on a validated network keep their existing relevant handling.

Physical test: disable the originally active Wi-Fi temporarily, cold-start Preview, observe You're offline / Try again without Sign out, restore the original radio state, and observe automatic return to Home and the same profile without entering credentials. Original Wi-Fi=1 and mobile data=0 were restored. This was run on the first candidate; the connection/auth implementation remained byte-identical during the subsequent companion-header consolidation. The final build re-ran the connection UI and regression checks.

## Home photos and Trending

Home single-photo taps no longer open the floating photo preview. The gallery explicitly disables that action in Home feed context. Double-tap Like, carousel swiping, other gallery viewers, video playback and the prepared-player Shorts handoff remain available. The requested subtitle is exactly “Most popular on SautiLink right now”.

## Validation

- Final Debug, AndroidTest and nondebuggable Performance builds succeeded. JVM: 337 tests, zero failures/errors/skips. Lint: zero errors; existing 145 warnings and two hints.
- Samsung: 68 checks passed. This includes compact action geometry and touch targets, preserved Shorts dimensions, long Room header bounds, no raw sticker token in a list, Home photo single/double-tap/carousel behaviour, Stories navigation, Rooms interactions, profile layout, music synchronization/looping, upload lifecycle, gateway recovery and video preloading.
- Read-only live probes retained the same profile/Shorts player with zero descriptor requests and restored profile scroll; the previously reported video reached playing frames again.
- Physical Performance review confirmed the real Room sticker preview and search result, requested Trending text, same-account offline recovery, and compact headers. No public post, comment or message was sent during this QA.

Artifacts, screenshots, radio-recovery proof and the final APK hash are recorded in `outputs/SautiLink-Preview-57/validation-header-offline.json` in the task workspace. Earlier release-check receipts remain separate.
