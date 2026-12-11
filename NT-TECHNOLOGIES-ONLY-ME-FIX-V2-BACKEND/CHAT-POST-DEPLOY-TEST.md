# NT Technologies — Chats Post-Deploy Acceptance Test

**Status:** Code-fixed; live two-device test required after deployment.

Use two separate devices or browser profiles signed in to two real NT accounts. Do not use the same account in both sessions.

1. Sign in to Account A on Device A and Account B on Device B.
2. From Account B, send a new message to Account A.
3. On Account A, confirm the chat appears in the Unread filter and has an unread badge.
4. Keep Account A signed in on both devices, if the account can be opened in two sessions.
5. Open the conversation on Device A.
6. On Device B, confirm the Unread filter and unread badge clear after Firestore synchronizes the read timestamp.
7. On Account A, mark Account B as Favourite.
8. Log Account A out, sign back in, and confirm Account B remains in Favourite.
9. Long-press Account B's chat row and confirm the action menu opens without deleting the chat.
10. Tap Account B's profile picture and confirm the profile opens without opening the conversation.

Record the test date, account labels (not phone numbers), device/browser combination, and PASS/FAIL for each step. If the unread state does not clear on the second device, capture the browser console error and Firestore permission error; do not loosen the Firestore rules.
