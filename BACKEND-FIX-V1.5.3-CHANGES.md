# BACKEND-FIX-V1.5.3

## Reel interaction authorization
- Public Reels can be interacted with by any authenticated NT account unless either account has blocked the other.
- Followers-only Reels require the viewer to follow the author (the author can interact with their own Reel).
- Private/only-me Reels are owner-only.
- Missing Reel IDs return 404.
- Applied to save/like/reaction/share/interaction and Reel comment visibility checks.
- Block checks read both `users/{phone}.blockedContacts` and `users/{phone}/blockedUsers/{peer}`.

## Shared direct messages
- Added authenticated `POST /api/messages` and `GET /api/messages/:otherUserId`.
- Both directions use `conversationId = sorted([senderId, receiverId]).join('_')`.
- Messages are stored as documents in the existing top-level `chats` collection with `conversationId`, `senderId`, `receiverId`, `text`, `createdAt`, `room`, `chat`, and sorted participants.
- GET returns all messages in the conversation, not only messages sent by the current user.
- A recipient who blocked the sender receives HTTP 403 with `User blocked you`.

## Preserved
- Existing payment, Cloudinary, auth, quota protection, notifications, private account, and other backend modules were carried forward from `backend--main (4).zip`.
- No credentials or environment variables were changed.
