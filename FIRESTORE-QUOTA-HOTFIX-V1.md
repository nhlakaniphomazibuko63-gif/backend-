# Firestore quota protection hotfix

Version marker remains: `notifications-v1+reel-delete-v1+sound-v1+push-v1+private-v1`.

## Changes
- Live auto-end sweep now runs at most once every 5 minutes (previously every 10 seconds) and queries at most 100 live reel documents (previously 500).
- Live Location expiry runs once per minute (previously every 10 seconds).
- Scheduled call reminders and stale-call cleanup run every 30 seconds (previously every 10 seconds).
- Expired group-message cleanup runs every 5 minutes (previously every minute) and reads at most 100 documents (previously 200).
- Maintenance jobs cannot overlap themselves.
- A Firestore `RESOURCE_EXHAUSTED` / code 8 response activates a shared maintenance circuit breaker: all scheduled maintenance Firestore jobs pause for 5 minutes, then back off exponentially up to 30 minutes. There is no tight retry loop.
- API requests encountering Firestore quota errors receive HTTP 503 with `{ "error": "Quota exceeded, try later", "code": "firestore_quota_exceeded" }` and `Retry-After: 300`.

No version marker, notification, FCM, private-account, follow-request, Reel-delete, sound, or payment route was intentionally changed.
