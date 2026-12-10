# NT Technologies — Hotfix 29: Business Inside + Reels/Search integration

This package is based on the supplied production `backend-` source ZIP. It does not contain Render secrets and does not change the Render service configuration, Firebase project credentials, PayFast configuration, or payment routes.

## Backend changes

- `POST /api/businesses/:id/photos`: requires the authenticated owner, verifies the uploaded URL is from the configured NT Cloudinary image path, and persists the photo object in the business document's `photos` array in Firestore.
- `POST /api/businesses/:id/like`: toggles an authenticated user's Firestore like edge and updates the server-side like count.
- `POST /api/businesses/:id/photos/:photoId/like`: toggles a per-photo like edge and persistent count.
- `GET /api/businesses/:id`: returns the business record plus viewer-specific `liked`, `following`, `likesCount`, `followersCount`, owner profile, photos with per-viewer photo-like state, products/services, and reviews enriched with author name/photo/date.
- `GET /api/businesses/:id/reviews`: returns enriched review-author details.
- `GET/POST /api/search/history` and `DELETE /api/search/history/:id`: authenticated per-user Firestore search history; no browser-local history substitute.
- Search supports the `tab` query parameter aliases while preserving the existing `kind` contract.
- Restored `src/routes/offline.js` from the included existing offline route source because `server.js` and `npm run check` already referenced that missing path in the supplied ZIP.

## Frontend changes

- Full original 4,493-line app source retained as the starting source, with Reels/Business integration and a shared Business Inside page.
- Business Inside includes cover, logo, verified/category/rating/followers, Follow, Like, Message, Call, Photos/About/Reviews/Products tabs, owner photo upload, full-screen swipe photo viewer and per-photo likes.
- Edit/Upload/Delete controls render only for the server-confirmed owner. Business Delete exists only inside Business Inside. The server's `own()` check remains authoritative; the client does not remove the page until DELETE succeeds.
- Business cards in the Business discovery list and Reels/Search open the same `openBusinessDetails(id)` implementation.
- Search history uses authenticated backend endpoints rather than `localStorage`.
- Removed obsolete fake Business Inside overlays, localStorage business hearts/reviews, client-only delete controls, and competing old Reels/Business overrides.
- Reels media is paused and reset when leaving Reels or opening the Reels search surface. LIVE/GO LIVE entry points show Coming Soon only.

## Checks run

- `npm run check` — passed (Node syntax checks across server and route modules).
- `npm test` — static route/contract checks included with this hotfix; these do not replace a live Firestore integration test.
- All inline JavaScript in the delivered HTML — Node syntax checks passed.

## Important test limitation

No Render deployment, authenticated account session, Firestore emulator, or live Firestore credentials were available in this workspace. Therefore, cross-account persistence (Account 1 upload/like/review and Account 2 retrieval) has **not** been live-tested here. The package must be deployed to your staging service first and tested with both accounts before production use.
