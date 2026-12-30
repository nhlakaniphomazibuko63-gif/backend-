# NT Backend v15.19 — search, counts and repost sync

## Changes
- Search now checks text match before evaluating visibility, so non-matching posts do not trigger per-post relationship/blocked-account reads. Bounded search scans are reduced.
- Reel state is read from canonical per-Reel interaction subcollections (`likes`, `saves`, `reposts`) and counts are derived from canonical subcollections (`likes`, `comments`, `shares`, `saves`, `reposts`, `views`).
- Like/save/share/comment/view/repost mutation responses refresh their corresponding denormalized counters from canonical edge collections.
- `/api/reels/feed-v2` already emits repost feed entries; frontend must preserve `feedEntryId` instead of deduplicating by the original Reel ID.

## Deployment
Deploy this backend before replacing the frontend with v15.25. No new environment variables.
