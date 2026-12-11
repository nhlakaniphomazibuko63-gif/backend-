# Profile CORS Hotfix 2

- CORS allows `Authorization`, `Content-Type`, `cache-control`, `pragma`, and `x-requested-with` (while retaining existing allowed headers).
- CORS middleware is applied before API routers and explicit OPTIONS handling is registered for `/api/*`.
- Existing origin allowlist and localhost/127.0.0.1 Live Server allowance are preserved.
- No Firestore rules, authentication checks, secrets, or backend endpoints were changed.
- Frontend profile refresh now requests `/api/profile/me?t=<timestamp>` and sends no-cache headers.

Deploy the backend ZIP to the existing Render service. Keep its existing environment variables unchanged.
