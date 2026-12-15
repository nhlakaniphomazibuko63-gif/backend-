# NT Studio repair — 15 December 2026

This is a source-level repair for the supplied production backend archive and the supplied NT Studio HTML file. It does not deploy to Render or modify production data.

## Frontend (`NT-TECHNOLOGIES-V1.5.9-NT-STUDIO-FIX.html`)
- Subscriptions displays R49 and opens the supplied Selar checkout (`https://selar.com/710x777d59`) in a new tab.
- Removed the Home-style Inspiration/For you/Posts/Creators/Searches section from NT Studio.
- Added a My Posts list backed by the authenticated `/api/creator/studio` response, including real views/likes/comments counts and Edit/Delete actions.
- Analytics now uses the authenticated Studio endpoint and shows a no-views state rather than fabricating zeroes when the endpoint is unavailable.
- Account Check, Promote, Benefits, NT Academy, Subscriptions, Earnings/Vault and NT Boost open in an internal full-page tool view with a Back button.
- Camera permission failure now leaves the camera screen usable for gallery upload instead of closing the camera or displaying a broken preview. HTTPS or localhost is required for camera access by the browser.
- Publishing from the camera returns to NT Studio so the newly created post list refreshes.
- Studio Back closes the overlay and reveals the screen/drawer underneath; the single delegated listener is retained to avoid adding duplicate listeners on repeated opens.

## Backend
- Added authenticated `GET /api/creator/studio`: returns only the signed-in user's active posts and engagement totals sourced from Firestore post documents and their likes/comments/views subcollections.
- Added 7-day view and like counts, and net follower change from newly recorded follow/unfollow events.
- Follow/unfollow routes now record `users/{owner}/followerEvents` entries for future net-follower analytics.
- Added owner-authorized `PATCH /api/reels/:reelId` for caption edits.
- Expanded `DELETE /api/reels/:reelId` to recursively remove nested engagement records and clean related user-level interaction/analytics references before confirming deletion. Cloudinary media removal remains before Firestore deletion so a failed media removal does not silently delete the post record.

## Selar limitation
The supplied Selar link is opened directly and the UI shows the requested R49 price. The provided backend archive does not contain a verified creator-subscription Selar webhook/settlement flow for this product. Therefore the NT Vault continues to show only confirmed existing NT wallet-ledger earnings; this change does not invent or credit a Selar payment. A Selar webhook product mapping and verified order confirmation must be configured separately before Selar subscriptions can automatically credit creator earnings.

## Checks
- All 29 inline JavaScript blocks in the HTML passed `node --check`.
- Backend `npm run check` passed.
- `npm test` completed with zero test files discovered; it did not exercise Firestore, Cloudinary, Selar or browser camera behavior.
- No live Firebase/Render account, Cloudinary upload, Selar payment or physical camera permission test was performed in this environment.
