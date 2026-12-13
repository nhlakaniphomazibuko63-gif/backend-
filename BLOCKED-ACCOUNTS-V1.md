# NT Blocked Accounts V1

Version marker remains `notifications-v1+reel-delete-v1+sound-v1+push-v1+private-v1`.

## What changed
- `users/{phone}.blockedUsers` is the canonical array of normalized blocked phone identities (the block endpoint writes canonical, local, and +country-code variants to support existing account document formats).
- `POST /api/users/:id/block` blocks an account, removes both follow edges in either direction, and clears pending follow requests in either direction.
- `DELETE /api/users/:id/block` unblocks only; it never recreates follows.
- `GET /api/users/me/blocked` returns a one-time list with profile metadata for the Settings page.
- Backend privacy checks deny profile/Reel visibility, search results, follow actions, comments, and other Reel interactions if either account has blocked the other.
- Firestore rules also deny blocked profile/reel reads and direct-message access.
- Block state is cached in the backend process for 60 seconds to reduce repeated Firestore reads; it is invalidated after block/unblock. The blocked list is fetched once when the page opens; no realtime listener is used.

## Deployment
1. Deploy this complete backend ZIP to the existing Render service.
2. Separately publish the included `firestore.rules` to the existing Firebase project. Render does not deploy Firestore rules.
3. Replace the frontend HTML with the matching `NT-TECHNOLOGIES-FINAL-COMPLETE-APP-BLOCKED-ACCOUNTS-V1.html`.

No payment, notification, push, Reel deletion, or sound implementation was intentionally changed.
