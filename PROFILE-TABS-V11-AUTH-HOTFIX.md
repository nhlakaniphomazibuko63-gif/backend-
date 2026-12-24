NT TECHNOLOGIES — PROFILE TABS V11 AUTH HOTFIX

Changes
1. Profile API requests now use the active Firebase Auth user only. They wait for Firebase session restoration and validate the NT phone/UID/custom claims.
2. On HTTP 401, the frontend forces Firebase ID-token refresh, updates the cached token, and retries the request once. It no longer falls back to a stale localStorage token when Firebase has no active user.
3. Successful custom-token login stores a force-refreshed Firebase ID token.
4. Backend auth logs the underlying Firebase token rejection reason server-side while keeping a safe client response and revocation checking.
5. Added authenticated GET /api/profile/posts and GET /api/profile/private endpoints, scoped to the verified account. They support canonical and legacy phone formats and common owner fields.
6. Collection and repost reads now fall back to unordered reads if Firestore ordering fails; results are sorted in memory and sent with no-store caching.
7. Added PUT /api/profile/collections/:id for the collection rename action already used by the frontend.

Verification performed locally
- Node syntax check passed for server.js, auth middleware, profile routes, and all backend src/*.js files.
- All 38 inline HTML script blocks passed node --check.
- Route mounting confirmed in server.js: app.use('/api/profile', requireFirebaseUser, profileRoutes).
- The following routes exist: GET /collections, GET /reposts, GET /interactions/:kind, GET /posts, GET /private, GET /users/:id/reposts, GET /users/:id/interactions/:kind.

Not performed
- No live Firebase credentials or authenticated account session were available in this environment.
- Network DNS was unavailable, so the deployed Render health/version endpoint could not be reached.
- Two-account interaction tests and real-account screenshots were not performed and are not claimed as passed.
