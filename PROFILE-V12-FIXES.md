# NT Technologies Profile v12 backend changes

This release updates the active backend entry point (`server.js` -> `src/routes/profile.js`).

## Changes
- Added authenticated `PUT /api/profile/me` for name, bio, link and profile photo updates. Unicode/emoji text is preserved.
- Profile-view recording now increments the total unique-view count only for a first-time visitor.
- Added authenticated `POST /api/profile/users/:id/profile-views/seen` to acknowledge the current visitor list.
- `GET /api/profile/users/:id/profile-views` now returns `unreadCount` based on the last acknowledged time.
- Added authenticated `POST /api/profile/suggestions/seen`.
- Suggestions now return an unseen count based on users created after the signed-in user's last-seen timestamp. The first read establishes a baseline so old accounts do not create a fake badge.

## Validation
- All backend JavaScript files in this package passed `node --check`.
- Live Firebase/Render account tests were not possible in this environment. Deploy this backend before testing the frontend against production.
