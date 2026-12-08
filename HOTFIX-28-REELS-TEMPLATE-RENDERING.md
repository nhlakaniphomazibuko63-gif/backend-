# NT TECHNOLOGIES — Hotfix 28: Reels Template Video Rendering

## Scope

- Based on the local Hotfix 27 full project.
- Reels Template composer only, plus authenticated `/api/reels` validation/storage of rendered-template metadata.
- No deployment performed.
- Chats, PayFast merchant settings, Vault, Withdraw, Owner Analytics, Firestore rules, Fan Club, LIVE, guest invitation, and LiveKit backend files were not intentionally modified.

## What changed

1. Template composer now offers four actual visual treatments: Classic title, Cinematic bars, Neon headline, and Minimal lower-third.
2. The user can choose a video and enter optional overlay text.
3. Before upload, the browser plays the source video through a canvas renderer. The selected visual treatment and text are drawn into every video frame.
4. `canvas.captureStream()` supplies the rendered video track. The source video's captured audio track is carried into the same MediaStream when the browser exposes one. Silent source videos are supported too.
5. `MediaRecorder` records the complete rendered video; the resulting WebM file is uploaded to the existing Cloudinary unsigned preset. The published Reel points to the rendered file, not the original source file.
6. Backend accepts only the supported template names and rejects a template-labelled post unless the frontend says the video was rendered using the expected renderer version. It stores `template`, `templateRendered`, `templateRenderVersion`, and `templateAppliedAt`.
7. Progress text reports rendering percentage, then upload progress stage. Unsupported browsers fail with a clear error rather than silently publishing the unrendered source video.

## Browser requirements / known limitation

The browser must support `MediaRecorder`, `HTMLCanvasElement.captureStream()`, and `HTMLMediaElement.captureStream()` (or `mozCaptureStream()`) to preserve the source audio when available. A modern Chromium browser is the recommended first test. Some mobile browser engines may not expose media-element capture; those browsers show a clear error instead of pretending the template was applied. There is no server-side FFmpeg transcoding service in this project, so rendering is performed on the user's device before Cloudinary upload.

## Validation performed locally

- Backend `npm run check`: PASS.
- Backend `npm test`: 51/51 PASS, including a new contract test for rendered-template enforcement.
- Frontend inline JavaScript syntax: PASS (21 inline script blocks).
- Real browser playback/export, Cloudinary upload, and playback on a second account/device: NOT TESTED in this environment.

## Deployment status

NOT DEPLOYED. Keep the current live deployment unchanged until the user completes the local review and explicitly authorizes deployment.
