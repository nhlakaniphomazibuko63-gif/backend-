# NT Profile v13 hotfix

## Frontend changes
- Profile grid click handling now runs in capture phase, stops competing handlers, validates the post ID, and opens the profile viewer without waiting for the interaction-state API.
- Profile viewer is mounted directly under `document.body` with a top-level z-index so profile/app overlays cannot intercept its controls.
- The profile header/back controls are hidden while the viewer is open; the viewer has one visible, working back arrow.
- Viewer back removes only the viewer and restores the originating profile tab and scroll position (including the Favourites sub-tab).
- Video media uses muted autoplay with native controls and preload, allowing immediate playback while respecting browser autoplay restrictions.
- Grid cards accept `id`, `reelId`, or `_id` identifiers.
- Suggestions badge is a red dot only. Opening suggestions acknowledges the current list; suggestions have Follow and persistent Remove (X) actions.

## Backend changes
- `GET /api/profile/suggestions` now returns only real accounts with a verifiable relationship: the account follows the signed-in user, or it is followed by someone the signed-in user follows.
- Each suggestion includes a reason (`Follows you`, `Followed by @username`, or `N mutual followers`).
- The first list load establishes an existing-account baseline without showing a notification dot.
- Per-user `seenSuggestions`, `activeSuggestions`, and `dismissedSuggestions` subcollections persist notification state and X removals.
- `POST /api/profile/suggestions/seen` marks all currently active suggestions as seen.
- `POST /api/profile/suggestions/:id/dismiss` permanently removes a suggestion for that signed-in user.
- All routes remain behind the existing Firebase authentication middleware mounted at `/api/profile`.

## Verification performed
- `node --check` passed for the complete extracted inline frontend scripts.
- `node --check` passed for `src/routes/profile.js`.
- Confirmed frontend calls match the backend routes and use the existing `NTApiRequest` authenticated request wrapper.
- Confirmed server mounts the profile router behind `requireFirebaseUser`.

## Live-test limitation
This package was not connected to the user's live Firebase account or browser session in this environment. Real-account post playback, return-scroll behaviour, and suggestion state persistence still require verification in the user's Visual Studio browser after deploying this backend.
