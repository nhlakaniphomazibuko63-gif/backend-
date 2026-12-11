# HOTFIX 11 — Live acceptance tests

These require real NT accounts, the configured Firebase project, the Render backend and the Cloudinary unsigned preset. No test users or test records were created during code preparation.

## Groups

1. Create a group with two real NT contacts. Confirm the creator is Owner/Admin and all selected members see the group without refreshing.
2. Add a real member; confirm all open group lists and Group Info update. Remove a member; confirm their open group stream closes and they can no longer send/read via the authenticated API.
3. Promote a member to Admin and remove Admin rights. Confirm non-admin accounts do not see admin-only controls and the backend rejects unauthorized calls.
4. Change group name, description and photo. Take a photo, select a gallery photo, remove the photo, and verify the new image URL persists.
5. Send text, photo, video and a supported document from a real device. Confirm the second member sees each message and can open/play it.
6. Hold the voice button to record, release to send, and play the voice message from another account/device. Check microphone permissions and browser support.
7. Type from one account and confirm the other sees the typing indicator disappear after typing stops. Open Group Info and confirm online members update; close the chat and confirm the member goes offline.
8. Check Sent, Delivered and Seen ticks. Tap message info and confirm the correct member names and timestamps appear.
9. Forward a text and a media message to another group and to a one-to-one Chat contact. Confirm the destination receives the content.
10. Open Media, Files and Links tabs. Confirm real shared items appear and open.
11. Set each disappearing-message option. Verify messages disappear after the configured duration; the server cleanup worker runs every minute.
12. Block a group, confirm sending/live updates are paused for that account, then unblock and confirm live updates resume. Submit a report and verify the report record is saved.
13. Test Reply, React/unreact, Copy, Delete for Me, Delete for Everyone and Star/Save. Confirm reactions/counts and message state persist after reopening.
14. Test unread counts, mute, favourite, pin and archive with two accounts.

## Regression checks

- Owner Login with the Render `OWNER_MASTER_PIN` environment variable.
- Normal Phone + PIN login and logout.
- Chats send/receive and attachment handling.
- Moments segmented light-blue rings, press-and-hold pause, posting and 24-hour expiry.
- Calls, Business, Wallet, PayFast, Owner Withdraw and LIVE.
- Confirm exactly five top tabs: Chats, Moments, Groups, Calls, Business; header three-dots remain beside N TECHNOLOGIES.

## Test status

- Automated JavaScript syntax checks: passed.
- Backend `npm run check`: passed.
- Firestore security rules comparison: unchanged.
- Protected payment/auth file comparison: unchanged.
- Live Firebase, Cloudinary, camera, microphone, two-account and browser/device tests: not performed in this editing environment.
