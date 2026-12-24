# NT Profile Redesign v8 — Backend Changes

This is a source update for the existing `backend--main` project. No production deployment was performed.

## Added authenticated API routes

- `GET /api/users/suggestions` — returns eligible user suggestions for the signed-in account, excluding self, already-followed and blocked accounts. Returns a real `suggestionsCount`.
- `POST /api/users/:id/profile-view` — records a profile visit for the authenticated viewer, excluding self and respecting `profileViewHistoryEnabled` on both accounts.
- `GET /api/users/:id/profile-views` — owner-only visitor history with name, username, photo, last viewed time and view count.
- `GET /api/profile/users/:id/reposts` — public-profile repost list, filtered through original post visibility.
- `GET /api/profile/reel-state/:reelId` — returns the signed-in user's real liked/saved/reposted state for a post.
- `PUT /api/profile/collections/:id` — renames an owned collection.
- `PATCH /api/reels/:reelId/profile-settings` — owner-only pin and privacy changes.

## Existing endpoints strengthened

- Like/unlike now updates the post's real likes count and the creator's `users/{phone}.likesCount` in the same Firestore transaction, avoiding double increments on repeated taps.
- Permanent Reel deletion removes saved/liked/reposted user references and collection-item references, recursively deletes Reel subcollections, and adjusts the creator's total likes count. Cloudinary deletion still must succeed before the post is deleted from Firestore.

## Deployment notes

1. Replace the backend repository files with the contents of this project archive.
2. Keep existing Render environment variables and Firebase credentials unchanged.
3. Deploy the backend to Render.
4. Verify the new routes with two authenticated accounts before treating profile views, suggestions and cross-account counts as production-verified.

No live backend credentials or user data are included in this archive.
- `GET /api/profile/users/:id/interactions/likedReels` — exposes a user's liked posts only when their `likedVideosVisibility` setting is explicitly `Everyone`; the default is `Only Me`.
