# NT TECHNOLOGIES — HOTFIX 11
## Groups completion: frontend + authenticated backend

**Mode:** Editing only. Not deployed.
**Starting point:** HOTFIX 10 Groups + Header build.
**Theme:** NT light blue `#4DA3FF` / `#38BDF8`.

### Frontend changes

- Replaced group-message polling with an authenticated Server-Sent Events stream backed by Firestore snapshots.
- Added a separate authenticated live group-list stream so group rows, last-message metadata, unread counts and member settings refresh without a manual reload.
- Added reconnect handling for group-list and open-group streams.
- Added group-photo camera and gallery selection during creation and editing, plus remove-photo action. Uploads use the existing unsigned Cloudinary helper and save the returned secure URL.
- Added group chat attachment picker for photos, videos and supported documents; media is rendered inline or opened as an attachment.
- Added press-and-hold voice recording using `MediaRecorder`, Cloudinary upload and audio playback.
- Added typing indicator, online member count and online labels in Group Info.
- Added per-message sent/delivered/seen ticks and message-info view with member names and receipt timestamps.
- Added forwarding to another group or a one-to-one Chat contact.
- Added Group Info Media, Files and Links tabs.
- Added disappearing-message timer controls for admins: Off, 24h, 7 days and 90 days.
- Added Block / Unblock Group controls and retained Report Group.
- Added message Copy, Delete for Me, Delete for Everyone, Star / Save, Reply and React actions. Reaction totals update from saved records.
- Admin-only controls are hidden from non-admin members rather than shown as unusable buttons.
- Existing header menu and five-tab navigation are retained. No top-tab overflow menu was added.

### Backend changes

- Added authenticated Firestore snapshot streams for group list and individual group chat state.
- Added server-backed typing and presence records with expiry timestamps.
- Added per-message receipt records and aggregate delivered/seen counts; message-info endpoint resolves member display names and timestamps.
- Added forwarding endpoint for group-to-group and group-to-chat delivery.
- Added media/files/links retrieval endpoint.
- Added transactional reaction toggling and real reaction summary counts.
- Added message star/unstar, delete-for-me and delete-for-everyone actions.
- Added per-member group block state; blocked members cannot send or subscribe to that group's live stream until they unblock.
- Added server-side disappearing-message cleanup every minute, with lazy expiry cleanup when message history is requested.
- Added group creation HTTPS photo validation and created-by display name in Group Info.
- New algorithm-ready event records use authenticated actor IDs and server timestamps. No ranking, recommendation or algorithm logic was added.

### Existing protected areas

- `firestore.rules` unchanged.
- `src/routes/auth.js` unchanged (Owner Login / `OWNER_MASTER_PIN` logic preserved).
- `src/routes/payments.js`, `src/lib/payfast.js` and `src/lib/wallet-ledger.js` unchanged.
- Wallet, PayFast, Owner Withdraw and LIVE routes were not modified.
- Moments and Chats application logic was not redesigned. The shared Cloudinary helper was extended to accept supported document files for group attachments; existing image/video/audio upload paths remain unsigned and do not add an API key.

### Important implementation notes

- Group media uploads depend on the existing Cloudinary unsigned preset allowing the selected resource types and formats.
- Disappearing messages are cleaned by a server worker that runs once per minute; expiration can therefore occur within approximately one minute after the configured time.
- Presence reflects active group-chat sessions, not a global app-wide online state.
- Forwarding to one-to-one Chats writes to the existing `chats` collection using the existing room/message shape.
- Media, Files and Links history is limited to the most recent 300 group messages per request.
