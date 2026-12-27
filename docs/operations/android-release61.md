# SautiLink Android 1.1.16 (61)

Release source is an exact copy of the tested Preview native tree, with version identity changed to 61 / 1.1.16. Production package and upload signing certificate remain the same as release 60.

Includes verification categories/countries, contact fields, evidence guidance, required five-second front-camera selfie with resumable uploads and recording progress frame, profile cover gradient, announcement read/consent presentation and visit reporting fixes staged since release 60.

Validation before release signing: 11 verification unit tests; 8 verification/recording-frame tests on physical Samsung; user-confirmed actual selfie upload completed without timeout. Staff Console and verification policy/Newsroom updates are already live. The release build runs the full native unit suite, production lint, R8/resource optimization and signed AAB identity/native-library alignment checks.

## What's new (existing approved wording)

We've fixed bugs and improved perfomance to ensure SautiLink App runs smoothly. To experience the newest features and improvements, download the latest version of the app.

Release packaging audit: camera/front-camera/autofocus hardware is explicitly optional so the permission does not reduce app availability. The selfie flow still checks for and requires a front camera when selected. Final native source tree: `a6ff1d20cb1e621c6fd7ea257516f39545a15338`.
