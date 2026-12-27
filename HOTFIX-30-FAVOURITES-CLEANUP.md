# Hotfix 30 — Favourites orphan cleanup and profile navigation

## Changes
- The authenticated `GET /api/profile/interactions/savedReels` route now scans every page of saved edges, verifies each referenced Reel, and deletes orphaned, deleted, hidden, private, or no-longer-visible edges automatically when Favourites > Posts is opened.
- During that same authenticated request, collection item references to missing/deleted/hidden Reels are removed and affected collection item counts are recalculated.
- Frontend Favourites unsave removes the tile immediately and refreshes the appropriate collection view; profile grid tiles and the viewer back button have explicit pointer/touch styling.
- Global bottom navigation button/icon surfaces are forced transparent in both light and dark themes.

## Deployment
Deploy this backend ZIP first, wait for Render to finish deploying, then replace the frontend HTML with `NT-Technologies-App-v15.2.html`. No manual Firestore script or console operation is required. Opening Favourites > Posts after backend deployment triggers the cleanup for the signed-in account.

## Verification
- `npm run check` passed.
- Frontend inline JavaScript syntax check passed (39 script blocks).
- `npm test` completed successfully but discovered zero test files; authenticated Firestore behaviour and real-user screenshot still require a live signed-in app session.
