# NT Technologies Backend v15.18 deployment

This is a complete backend project ZIP based on the supplied NT-Technologies-Backend-v15.17 project.

## Deploy order
1. Deploy this backend project to the existing Render backend service first.
2. Wait for the Render service to finish deploying and confirm its health endpoint is responding.
3. Replace the local frontend HTML with `NT-Technologies-App-v15.24.html` and open it through Live Server.

No new environment variables are required. Preserve all existing Render environment variables and the existing Firebase/Cloudinary/payment configuration.

## Changes
- The authenticated profile reel-state endpoint now returns real counters from the canonical `reels/{id}` document together with the viewer's like/save/repost state.
- Repost toggle returns the exact post-level `repostsCount` after the Firestore transaction.
- Share logging uses a per-user event ID so a retried request for the same share action does not increment twice; response includes the canonical `sharesCount`.
- Reels feed includes bounded repost entries from the signed-in user and followed accounts. Each entry retains the original Reel ID and original author, and carries the reposter's name for attribution.

## Validation
Run `npm run check` from the project root. This checks all active backend route modules for JavaScript syntax errors.
