# NT Hotfix 15 — Calls, Hide Live, subscriptions, offline downloads and Live expiry

This is a complete backend project based on the supplied NT backend source. It preserves the existing Firebase project, Firestore security rules, PayFast merchant configuration and deployed API origin.

## New authenticated routes

### Calls (`/api/calls`)
- `POST /` creates a call invitation and issues the caller's LiveKit room token.
- `POST /:id/invite` re-sends the invitation.
- `GET /incoming`, `GET /history`, `GET /:id` read the signed-in user's calls.
- `POST /:id/accept`, `POST /:id/reject`, `POST /:id/end`, `POST /:id/missed` update call state.
- `POST /schedule`, `GET /scheduled`, `DELETE /scheduled/:id` persist call reminders in Firestore.
- `GET /favorites`, `POST /favorites/:phone` persist favorites in Firestore.
- `GET /push/config`, `POST /devices/register` support browser FCM push notifications.
- Render background sweepers deliver scheduled reminders and mark unanswered ringing calls missed.

LiveKit uses the existing `LIVEKIT_URL`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET` variables. The browser app loads the official `livekit-client` UMD SDK. Media permission and device support are still browser/device dependent.

### Hide Live (`/api/premium`)
- `POST /hide-live/checkout` records a seven-day, email-to-account checkout intent and returns the R20 Selar quick-checkout link.
- `GET /hide-live/restore` reads the permanent entitlement from the authenticated account.
- `POST /hide-live/toggle` changes online visibility server-side.
- `POST /selar/webhook` accepts a private authenticated relay from Zapier's Selar **New Sale** trigger. It requires `X-NT-Selar-Hook-Token`, exact product slug `8go511x504`, a paid status, the mapped buyer email, unique order ID, and ZAR 20.00 or USD 1.00. It grants `hideLiveUnlocked=true` idempotently only when a live NT checkout intent matches the buyer email.
- Owner bypass is server-side for phone `0634557784`; no Selar checkout is started for the owner.

**Selar integration fact:** Selar's public help centre does not publish a native webhook signature header/protocol. Selar is available as a Zapier app with a **New Sale** trigger. Therefore this build does not invent `x-selar-signature`. Instead, Zapier's authenticated Selar connection forwards the sale to NT using a private token you create and store only in Render and Zapier. Do not configure a guessed HMAC secret.

### Subscriptions
- `GET /api/subscriptions/status`
- `POST /api/subscriptions/cancel`
- `POST /api/subscriptions/renew`

Renewal creates a PayFast checkout. The existing PayFast ITN verifies it and extends the existing 30-day period from the later of now or the current expiry. Cancellation sets `cancelAtPeriodEnd`; it does not erase already-paid access. Owner access is free and has no payment/cancellation requirement.

### Offline downloads (`/api/offline`)
- `GET /packs?count=N` returns real Cloudinary-backed video IDs, thumbnails and backend download paths.
- `GET /:id/file` proxies the real Cloudinary file and forwards HTTP Range requests for resumable downloads.
- The browser stores completed media blobs in IndexedDB for offline playback and partial chunks for pause/resume.
- Public posts and the user's own posts are eligible; non-public other-user media is rejected.
- Owner is unlocked without payment. Normal accounts require active NT Premium or NT Creator (offline downloads are included in those paid plans).

### Live auto-end
The host client sends `/api/live/:liveId/heartbeat` every 15 seconds while the LiveKit host session is connected. A Render-side sweep marks sessions ended when the last heartbeat is older than 60 seconds, and mirrors the ended state into `reels` and `lives`. The client stops heartbeats on pagehide and when the live stage closes. The sweep runs every 10 seconds, so disappearance is bounded by the sweep interval plus the app's live discovery refresh interval, not literally instantaneous.

## Required Render environment variables

Keep all existing values unchanged. Confirm these are present:

- `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` — already used by the Live feature and now reused for calls.
- `FIREBASE_WEB_PUSH_VAPID_KEY` — public Web Push certificate key from Firebase Console > Project Settings > Cloud Messaging > Web Push certificates. This enables browser FCM token registration.
- `SELAR_ZAPIER_WEBHOOK_TOKEN` — long random secret shared only between Render and the Zapier Webhooks POST action.
- Existing `FIREBASE_SERVICE_ACCOUNT_JSON`, `APP_ORIGIN`, `PUBLIC_API_URL`, PayFast variables and Firebase project variables remain unchanged.

## Frontend deployment asset required for closed-app notifications

Copy `frontend-assets/nt-messaging-sw.js` to the **root** of the NT web app origin so it is reachable as `/nt-messaging-sw.js`. The complete Hotfix 15 HTML registers that service worker and registers the browser's FCM token with `/api/calls/devices/register`. The user must grant notification permission. Without the VAPID key, service worker deployment and browser permission, server-side reminders remain stored but cannot display a push notification on a closed browser.

## Validation performed in this workspace

- `node --check` passed for the server and all modified/new route modules.
- Existing backend test suite: 26 tests passed.
- All 16 inline JavaScript blocks in the full HTML passed `node --check`.
- No live Render, Firebase, Selar, LiveKit two-device, browser-permission or Cloudinary range-download test was possible from this workspace. Do not treat source checks as proof of live integration.
