# Chats Repair Verification Checklist

## Implemented in the current working copy
- Unread filter is computed from incoming messages newer than the account-scoped Firestore `chatReadAt[peerPhone]` marker.
- Favourite filter is computed from the account-scoped Firestore `chatFavourites[peerPhone]` map.
- Both preference maps are loaded from the signed-in user's Firestore profile and watched with an `onSnapshot` listener, so changes propagate to other signed-in devices.
- Opening a conversation marks it read; if an incoming message arrives while the conversation is open, the read marker is advanced and synced.
- Long-press and right-click open a contextual menu (Open, Mark read/unread, Favourite/unfavourite, Delete). They no longer call `deleteChat()` directly. Delete remains a separate, confirmation-protected menu action.
- Chat-list avatars have a dedicated profile button and are handled by the capture-phase profile navigation listener.
- `NTChatListenerCount` reports the inbox listener plus the capped legacy listeners (maximum 25).
- Firestore chat reads are restricted to the participant array or the authenticated user's deterministic two-person room; missing legacy `participants` fields are guarded. The catch-all deny remains in place.

## Automated checks run
- `npm run check` in `backend`: PASS.
- `npm run test:business-trial`: PASS (10/10).
- All 17 inline JavaScript script blocks in `index.html`: syntax check PASS.

## Required live checks before Chats can be approved
1. Sign in as account A, favourite a chat, log out, sign back in as A, and verify the Favourite filter still contains it.
2. Sign in as account A on device 1 and account B on device 2. Send B→A; verify A sees Unread. Open the conversation on device 1; verify device 2's view of account A loses the unread badge/filter entry after Firestore sync.
3. Leave the conversation open on device 1, send another B→A message, and verify the read marker updates and propagates.
4. Long-press and right-click a chat; verify the action menu appears and no deletion occurs until Delete is explicitly selected and confirmed.
5. Tap the chat avatar and verify the profile opens without opening the conversation.
6. Verify All, Unread, Favourite, and search filters combine correctly.
7. Verify participant A can read the room and an unrelated signed-in account cannot read or query it.

## Not yet validated
- Firebase Emulator is not installed/configured in this working environment, so Firestore rules have not been emulator-tested.
- Authenticated two-account/two-device tests have not been performed. No claim is made that cross-device propagation has passed a live test yet.
