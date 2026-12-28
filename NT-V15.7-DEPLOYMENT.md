# NT v15.7 deployment notes

This release keeps the v15.6 backend data model and route contracts. The frontend viewer now uses the existing authenticated endpoints for profile settings, permanent Reel deletion, likes, saves, reposts, profile cleanup and search.

## Existing route contracts verified in this source tree
- `POST /api/profile/maintenance/cleanup-profile`
- `GET /api/profile/posts` and `GET /api/profile/private`
- `GET /api/profile/reposts` and `POST /api/profile/reposts/:reelId`
- `GET /api/profile/interactions/:kind`
- `POST /api/reels/:reelId/save` and `POST /api/reels/:reelId/like`
- `PATCH /api/reels/:reelId/profile-settings`
- `PATCH /api/reels/:reelId`
- `DELETE /api/reels/:reelId`

The cleanup call is awaited before the signed-in user's own profile post list is queried, avoiding a stale tile flash while cleanup is still running. No manual Firestore script is required.

Deploy backend before frontend. Runtime Firestore and media verification must be performed against the deployed service.
