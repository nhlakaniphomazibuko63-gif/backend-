# NT Technologies Backend v15.18 — Reels interaction synchronization

## Scope
- Keeps the original Reel document as the single source of truth for likes, comments, shares, saves, reposts and views.
- `GET /api/profile/reel-state/:id` now returns the authenticated user's active states plus canonical counters from the Reel document.
- `POST /api/profile/reposts/:reelId` remains an idempotent per-user toggle and now returns the canonical `repostsCount` after the transaction.
- `POST /api/reels/:reelId/share` accepts an `eventId`, writes a deterministic per-user share event, and increments `sharesCount` only once for that event. It returns the canonical count.
- `GET /api/reels/feed-v2` includes bounded repost feed entries for the viewer and accounts they follow. Entries point to the original Reel ID, preserve the original author and counters, and identify the reposter.

## Deploy
Deploy the complete backend project from this ZIP to the existing Render backend service. No environment variable changes are required. Keep the existing Firebase, Cloudinary, and payment environment values unchanged.

## Notes
The feed includes up to 25 followed accounts and their 5 most recent reposts each, plus the viewer's own 5 most recent reposts. Private/deleted/hidden posts are filtered through the existing visibility check. Repost actions remain one edge per authenticated user and Reel, so repeated presses toggle rather than double-count.
