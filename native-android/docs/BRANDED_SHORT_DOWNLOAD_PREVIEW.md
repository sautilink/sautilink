# Branded Short downloads — Preview

Downloads from Shorts now save an MP4 with the SautiLink logo, white wordmark and creator's @username. The stack fades between top-left and bottom-right, with a subtle breathing motion. The supplied 3.138-second outro follows the source video and retains its own sound.

The selected output policy preserves the source aspect ratio. It does not force 9:16 or crop the source. Encoding uses even dimensions, no upscaling, and a longest-edge limit of 1920 pixels. For ordinary portrait, square and landscape frames, the outro fills the frame by cropping spare background around its central branding. Extreme aspect ratios fit the complete outro instead.

Attached music uses the post's selected clip and music/original volume settings. It repeats only for the source video's duration and stops before the outro. A failed soundtrack/export does not publish an unbranded or incomplete fallback.

The existing user-started foreground service reports download, branding and saving progress. Source, soundtrack and rendered intermediate files stay in a private ticket folder. Gallery receives only the completed verified result. Cancellation/account changes abort publication and remove intermediates. Existing private offline watching follows its original path and receives no watermark/outro.

## Verification on Samsung SM-A057F

- 340 JVM tests: zero failures/errors, including source ratio and watermark animation policies.
- Device exports: 360×640, 480×600, 480×480 and 640×360. Output ratios retained; duration includes one outro. Original silent video supported. Frames at both watermark positions and the outro inspected visually.
- Selected soundtrack over silent video: tone/silence intervals checked through decoded audio. Cancellation leaves no rendered output.
- Real public Short saved through the actual service while its activity was closed: creator `benlinker`, 720×1280, 27.989 seconds including outro, attached music, final MediaStore row published. No social writes.
- Home and My Profile taps retain the prepared Shorts player and playback position; zero new descriptor requests. Inline transport controls remain absent and Shorts controls remain present. No social writes.

## Startup logo correction

The transparent Android launch icon left an empty background until Compose drew the animation. Android 12+ now starts a breathing AnimationDrawable immediately using the unchanged original logo. Its cached frame resources repeat across a cold process start. Compose continues the same 1.7-second breath, aligned to the system icon's actual animation start time at handoff; there is no static-logo waiting phase. The animation duration does not hold the splash open: the launch view is removed as soon as the first app frame is ready. Fractional icon insets preserve the full logo inside Samsung's system mask and match the animated mark's size.

Cold launch recordings were compared at 750, 1250, 2000, 2750 and 3500 milliseconds. Before the fix, the first four sampled frames had no logo. After the fix, all sampled frames show the complete logo. The first three measured average red values are 137.3, 242.5 and 98.2: the system icon is visibly animating before Compose appears. At 360-pixel inspection width, the system mark measures approximately 132×62 and the Compose mark 131×63, with no size jump or clipping. The on-device startup check asserts both complete geometry and changing brightness during the initial system splash.

## Delivery

Preview only. No backend, Play Store listing, production release, reaction logic or feed playback behavior changed for this feature. Source outro: `InShot_20261204_061322179.mp4`, used as supplied.
