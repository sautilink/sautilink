# Web density and current Preview alignment

Reference: Android release 61 and the connected Samsung Preview. This patch follows the subsequent web-specific requests; in particular, Profile activity is removed from web even though it remains in the installed Preview.

- Compact profile details and captions; owner and visitor action rows follow the details, without an extra separator. Context-sized badges and a smaller profile name.
- Detached navigation tiles use exact white/black surfaces and opposite monochrome ink. Notifications use the same ink tokens; obsolete dark notification styles are removed.
- Chats has one page scroll for its inbox, a real search icon with reserved input space, a left-aligned flat title, and a contained chat header. Entering a list resets its scroll without discarding Home's retained anchor or player.
- Shared action icons include the filled heart path in Home, Profile and Shorts; the existing optimistic transport, rollback and motion preferences remain.
- Verification applications are not imported into the web entry bundle. Menu and Settings lead to an app-only notice and https://app.sautilink.com/. Existing status/removal functions and Android RPCs remain. Marketplace and Live show the same app-only destination.
- Public verification guidance and rules document the 28 December 2026 app-only channel and the 14-day response period. A matching newsroom update is included.

## Sticker remediation

The reported antivirus classification of stickers.sautilink.com has not been independently cleared. No exception or bypass is installed. The web no longer contacts or permits that host in its CSP. It reads a versioned, first-party static catalog and the approved images/shape animations packaged in this release. There is no proxy to the blocked service. Original artwork, asset hashes, WebP signatures, SVG active-content exclusion and shape-only animation constraints were checked before packaging. The release integrity manifest is tested against every packaged asset. Attribution is retained. Large WebP assets are staged at build time from pinned SautiLink artwork commit 0accfa6e9b149ad09587dcab95ff8b2e2720cea5 and checked against the audited SHA-256 manifest; clients receive them from this release’s same-origin static assets. Catalog reads are cached per page and do not change chat transport or stored sticker IDs.

## Validation record

The final release gate requires a fresh build, artifact/hash checks, full repository tests, signed-in checks in both themes and desktop/mobile layouts, and live asset verification after deployment. No posts, messages, invitations, verification applications or announcements are sent as part of visual QA.
