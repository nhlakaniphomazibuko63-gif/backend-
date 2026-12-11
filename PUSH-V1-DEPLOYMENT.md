# NT Technologies Push V1 — backend deployment notes

Build fingerprint: `notifications-v1+reel-delete-v1+sound-v1+push-v1`

## What changed
- `src/lib/notifications.js` now sends an FCM push after the existing in-app notification document is successfully written.
- Like, comment and follow notifications use the actor's display name and the existing event text.
- Push tokens are read from the existing `users/{phone}/deviceTokens` registration path used by `/api/calls/devices/register`, plus the legacy `fcmTokens` array.
- Invalid/unregistered device tokens are pruned from the deviceTokens subcollection.
- FCM delivery is best-effort: a push failure does not fail or undo the in-app notification or the original social action.
- Both existing follow endpoints are covered.
- `/api/version` now reports the push-v1 build fingerprint.

## Render configuration
Keep the existing Firebase Admin service-account configuration. The service account must have Firebase Cloud Messaging send permission.
The existing `/api/calls/push/config` endpoint continues to return `FIREBASE_WEB_PUSH_VAPID_KEY`; keep that Render variable configured for web token registration.
Optional:
- `NT_APP_ORIGIN`: public frontend origin used for notification click-through (defaults to the current NT frontend origin).
- `NT_NOTIFICATION_ICON_URL`: absolute URL to the blue circle/V notification logo. Defaults to `${NT_APP_ORIGIN}/nt-notification-logo.png`.

The logo file must also be hosted by the frontend at that URL. The backend ZIP does not host frontend static assets.

## Sound limitation
The backend sends the platform notification sound (`default`) for Android/iOS FCM payloads. A web/PWA push notification cannot force-play an arbitrary custom calm audio file while the browser is closed; the browser/OS controls its notification sound. The existing in-app calm sound implementation was not changed. A custom Android notification-channel sound requires a native Android app/channel configured with an audio resource.

## Validation
All 33 JavaScript files listed by the project's `npm run check` script passed `node --check`.
No live FCM delivery, Render deployment, signed-in end-to-end, or locked-device test was performed.

## Deployment
Upload this complete ZIP to the existing Render service and redeploy it. Do not change the service's existing environment variables or payment configuration.
