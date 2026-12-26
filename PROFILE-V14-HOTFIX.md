# NT Technologies Profile v14 Hotfix

## Changes
- Profile viewer opens from every profile grid tile using delegated card targeting and supports records whose media is stored in `mediaUrl` / `secure_url`.
- Video media is resolved from video-specific fields first, loaded with native controls, and starts muted for browser autoplay compatibility.
- Closing the viewer removes it immediately; watch-time logging runs asynchronously so the back arrow is one press and returns to the originating profile tab/scroll position.
- The global NT header/back control is hidden while the profile viewer is open, leaving only the viewer's back control.
- Reel ownership checks recognize legacy `creatorPhone` / `phoneNumber` and creator/createdBy identifiers, including South African 9-digit legacy phone values.
- Permanent Reel deletion cleans user-level like/save/repost edges and collection item references; collection counts are adjusted.
- Saved/liked/reposted and collection lists exclude deleted, hidden, or subsequently private posts.

## Checks run
- `npm run check` passed.
- All JavaScript files passed `node --check`.
- Frontend inline scripts: 38 script blocks checked; zero syntax errors.
- `npm test` completed; this repository currently contains zero automated test cases.

Live Firebase account actions and browser video playback still require verification in the deployed environment; no live-account test is claimed by this hotfix.
