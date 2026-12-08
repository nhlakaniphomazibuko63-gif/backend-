# NT TECHNOLOGIES — Hotfix 27 Reels Screen Only

Base: Hotfix 26 full project. This hotfix is local only and has not been deployed.

## Changes

- Following feed now sends `mode=following`; the authenticated backend filters by the current account's actual `users/{phone}/following` graph before returning results. The creator's own posts are not included unless the account follows itself (normally impossible).
- For You remains the privacy-filtered public/discoverable feed and includes followed and unfollowed creators.
- Business discovery filters now rank by the requested metric: nearest distance for Near Me, highest rating first for Top Rated, newest publication first for Newest. Recommended retains paid/listing ranking.
- Stories now have an authenticated backend listing endpoint, 24-hour expiry, and a distinct `story` type; stories are excluded from the standard Reels feed. The browser no longer reads the stories collection directly.
- Add Yours prompts are stored as text Reels with an explicit prompt marker.
- Search overlay keeps the search field and blue Search button visible and hides feed reaction/scroll controls while the search screen is open.
- Mobile reaction rail is constrained to a narrow safe-area column; existing one-action lock, emoji long-press/context-menu picker, save/share/report/not-interested actions and full-screen control are preserved.
- Guest invite acceptance now disconnects the preliminary viewer LiveKit participant before connecting with the publishing guest token. This avoids connecting the same account identity twice to the same room.
- LIVE accent controls remain light blue.

## Preserved from Hotfix 26

- `backend/src/routes/live.js` unchanged: FREE/VIP/SUPER FAN Fan Club, manual 30-day renewal, PayFast ITN handling, 80/20 settlement, guest invitation endpoints, SUPER FAN priority, guest publishing token, and host removal.
- `backend/server.js`, PayFast helpers/routes, gift settlement, wallet/withdraw code, Firestore rules, API_BASE, and Chats are unchanged.

## Validation

- Backend `npm run check`: PASS.
- Backend `npm test`: PASS, 50/50 tests.
- Frontend inline JavaScript syntax: PASS, 29/29 blocks.
- Hotfix 26 baseline comparison: server.js, live.js, PayFast files, gifts settlement and Firestore rules unchanged.

## Not certified yet

No real device/browser tests, Firestore production data checks, LiveKit room test, PayFast payment/ITN, wallet cash-out, geolocation permission, camera/microphone, or two-account tests were run. Template video rendering is not a completed production workflow yet; the current Template option still accepts a video upload and stores a template label, but does not render a visual template into the video. Reels is not declared complete.
