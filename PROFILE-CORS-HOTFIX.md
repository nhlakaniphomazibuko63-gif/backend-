# Profile API + Live Server CORS fix

## Changes
- CORS permits HTTP origins on `localhost` and `127.0.0.1` on any port (including VS Code Live Server), while retaining configured `APP_ORIGIN` values. Protected routes still require Firebase ID-token authentication.
- Profile API uses authenticated `GET /api/profile/me`, `PUT /api/profile/me`, and `POST /api/profile/photo`, mounted behind `requireFirebaseUser`.
- Profile photo upload uses canonical `avatar_url`; the endpoint checks Cloudinary configuration at request time, not startup. If missing, it returns HTTP 503 with `cloudinary_not_configured` and a clear message.
- No Firestore rules, payment modules, or Render environment secrets were changed.

## Required Render environment for profile photo uploads
Set `CLOUDINARY_CLOUD_NAME` and `CLOUDINARY_UPLOAD_PRESET` in the existing Render service Environment. Use the actual Cloudinary cloud name and an unsigned image upload preset configured for the `nt_profile_photos` folder. Do not put credentials in the ZIP or frontend. The API will still start if these variables are absent; only `POST /api/profile/photo` will return HTTP 503.

## Deploy
1. Push the contents of this complete backend ZIP to the same backend repository/branch and root directory used by the existing Render service.
2. Keep Build Command `npm install`, Start Command `npm start`, and the existing health check `/health`.
3. Set the two Cloudinary environment variables if photo uploads are required, then manually deploy the latest commit in Render if Auto-Deploy is off.
4. Confirm `https://backend-jhyd.onrender.com/health` returns `ok: true`.
5. Replace the frontend HTML with `NT-TECHNOLOGIES-PROFILE-CORS-FIX.html`.
6. Open the app from VS Code Live Server. In DevTools Console, profile reads use `/api/profile/me`; the API helper logs the exact URL and origin on network/CORS failures.

## Routes
- `GET /api/profile/me` — authenticated current-user profile read, no-cache response.
- `PUT /api/profile/me` — authenticated current-user profile update, accepts `name`, `bio`, optional `username`, `link`, and optional `avatar_url`.
- `POST /api/profile/photo` — authenticated image upload; accepts `{ "image_data": "data:image/jpeg;base64,..." }`, returns `{ "ok": true, "avatar_url": "https://..." }`.
