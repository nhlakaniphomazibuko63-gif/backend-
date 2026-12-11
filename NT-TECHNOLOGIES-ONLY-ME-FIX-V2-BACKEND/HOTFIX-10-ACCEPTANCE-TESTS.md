# NT TECHNOLOGIES — HOTFIX 10 acceptance tests

Use two existing NT accounts and real contact relationships. Do not seed fake users, posts, chats or Moments. Delete any temporary real-account test Moments after the checks.

## 1. Top navigation
- [ ] Open Chats: exactly five tabs, in order Chats, Moments, Groups, Calls, Business.
- [ ] Open Moments: same five tabs and order; Moments is highlighted.
- [ ] Confirm Business is last and there is no More/overflow tab or top-header overflow menu.
- [ ] Confirm the five icons stay on one line on a narrow phone and a desktop-width browser.
- [ ] Confirm Status is presented as Moments in the navigation and page title.

## 2. Real Moments and contact privacy
- [ ] Add/save the second existing account as a contact on the posting account; wait for contact sync to finish.
- [ ] Post one text Moment with a selected background and emoji. Confirm it is stored under the authenticated owner and displays the server-created timestamp/24-hour expiry.
- [ ] Post two additional Moments. Confirm the profile ring is split into three segments on Moments and Chats.
- [ ] Confirm a Reel-only account with no active Moment has no ring.
- [ ] Set one Moment to My Contacts: the saved contact can see it; an account not in the owner's contacts cannot.
- [ ] Set one Moment to Contacts Except and exclude the second account: excluded account cannot see it.
- [ ] Set one Moment to Only Share With and select the second account: only that account can see it.
- [ ] Set one Moment to Only Me: only the owner can see it.

## 3. Moment viewer
- [ ] Tap the contact avatar and the contact row/name. Both open the full-screen viewer.
- [ ] Confirm one progress segment per Moment; photo/text progresses for five seconds; video progresses for its full duration.
- [ ] Press and hold the viewer: playback/progress pauses. Release: it resumes.
- [ ] Tap left/right to move between Moments; swipe left/right to change people; swipe down and X close the viewer.
- [ ] Send a reply. Confirm a real Chat message is created with Moment attachment metadata and the conversation opens.
- [ ] Send each reaction (❤️ 😂 😮 😢 🙏). Confirm the reaction is persisted once per user and the count updates.
- [ ] On an owned Moment, open options → Viewers and Reactions. Confirm the lists show real accounts and timestamps.
- [ ] Delete an owned Moment. Confirm it disappears from the list and the corresponding ring segment disappears.

## 4. Muting, search and expiry
- [ ] Mute another account's Moment. Confirm it moves to Muted and its ring is hidden.
- [ ] Unmute it. Confirm it returns to Recent and the ring returns.
- [ ] Search using a saved contact name, username and a word from the Moment. Confirm results filter real Moments.
- [ ] Confirm expired Moments are absent from list and ring API results when `expiresAt` is in the past.
- [ ] Confirm Firestore TTL is enabled for collection group `moments`, field `expiresAt`, for physical cleanup. TTL deletion is asynchronous.

## 5. Media editor
- [ ] Open the camera/gallery button and select a real photo. Confirm preview, square crop, drawing, add-text and Use edited photo work.
- [ ] Share the photo and confirm Cloudinary returns an HTTPS URL stored in Firestore.
- [ ] Select a real video and confirm upload and playback with sound.
- [ ] Cancel the picker and confirm no empty Moment is created.

## 6. Chats, Groups, Calls and preserved features
- [ ] Confirm Chats still load real Firestore chats and the Moment ring appears beside a contact with active Moments.
- [ ] Confirm Groups displays only groups where the signed-in account is a member.
- [ ] Confirm Calls history loads if records exist and existing audio/video calling still works.
- [ ] Confirm Business Page, Wallet, PayFast, Owner Withdraw, Owner Master PIN login and + LIVE remain operational.

## 7. Security and regression
- [ ] Confirm all `/api/moments` routes reject requests without a valid Firebase ID token.
- [ ] Confirm one account cannot delete or change privacy on another account's Moment.
- [ ] Confirm Firestore rules remain enabled and unchanged; no public read/write rule is introduced.
- [ ] Confirm payments and PayFast backend files are byte-for-byte unchanged.

**Release gate:** Mark an item complete only after running it against the deployed backend and real Firebase accounts. Static JavaScript syntax checks do not prove live Firestore permissions, media uploads, playback, or device camera behavior.
