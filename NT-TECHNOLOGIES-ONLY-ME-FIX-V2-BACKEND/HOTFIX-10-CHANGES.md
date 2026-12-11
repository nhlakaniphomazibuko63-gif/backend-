# HOTFIX 10 — exact changes

## Frontend (`NT-TECHNOLOGIES-HOTFIX-10-FINAL.html`)
1. Replaced the Chats screen top navigation with exactly five tabs in order: Chats, Moments, Groups, Calls, Business.
2. Removed the More/overflow navigation button and top-header overflow dots; Business is last.
3. Renamed the visible Status tab to Moments and added a matching Moments header/navigation/search layout.
4. Added real Moments sections: My Moment, Recent Moments, Viewed Moments and Muted Moments, with clean empty states.
5. Added Moments search using backend query results and saved contact display names.
6. Added text Moment editor with background colours, emoji quick insert, caption and privacy selection.
7. Added photo/video picker with camera/gallery choice. Photo editing includes centre-square crop, finger drawing, text overlay and edited-photo upload; video selection retains the original video.
8. Added Moments full-screen viewer with one progress segment per Moment, five-second photo/text duration, video duration progress, press-and-hold pause, release-to-resume, tap navigation, person swipe and close controls.
9. Added Moment replies as ordinary Firestore Chat messages with Moment attachment metadata, and opens the target Chat after sending.
10. Added Moment reactions, owner viewers/reactions lists, privacy editing, delete, mute/unmute, report and profile actions.
11. Added light-blue `#4DA3FF` segmented avatar rings. Each segment reflects one Moment's viewed state; viewed segments are grey. Rings are shown in Moments and Chats only for active Moments, never for Reel-only posts. Muted accounts do not show a ring.
12. Added 7-second refresh while Chats/Moments are visible so new/expired Moments and rings update without a manual refresh.
13. Added real Firestore-backed Groups membership and Calls history list views with empty states.
14. Kept existing Owner Login, Chats, Business, Wallet, PayFast, Owner Withdraw and LIVE frontend features in the HOTFIX 9 base.

## Backend (`NT-TECHNOLOGIES-HOTFIX-10-FINAL-BACKEND.zip`)
1. Added authenticated `src/routes/moments.js` and mounted it at `/api/moments` behind Firebase ID-token verification.
2. Added create/list/search, 24-hour expiry filtering, ring-state, contact-sync, view receipt, owner-only viewers/reactions, reaction, delete, mute/unmute, report and privacy endpoints.
3. Server derives the Moment owner from the verified token; client-supplied owner IDs are not trusted.
4. Added contact sync/read endpoints so privacy checks use the owner's real saved contacts without making Firestore rules public.
5. Added `PATCH` to the existing CORS method allowlist for privacy updates.
6. Added the new route to the backend syntax-check script and documented the Firestore TTL policy.

## Preserved
- `src/routes/auth.js` (including `OWNER_MASTER_PIN` owner login): unchanged.
- `src/routes/payments.js`: unchanged.
- `src/lib/payfast.js`: unchanged.
- `firestore.rules`: unchanged; Firestore security remains enabled.
- No payment, Wallet, Owner Withdraw or LIVE backend route was edited.
- No demo users, demo chats, sample Moments or seeded test content were added.
