# Profile / Favourites cleanup — v15.1

- Saved, liked and reposted interaction list reads now remove stale references whose Reel no longer exists or is marked deleted.
- Saved-post cleanup also removes stale collection item references and recalculates each affected collection's itemCount.
- Collection item reads remove stale entries and repair itemCount.
- Permanent Reel deletion removes collection item references even for legacy item documents that only use the document ID (no `reelId` field), then recalculates affected collection counts.
- The profile post viewer back button is no longer swallowed by a capture-phase click listener; its own one-click handler closes the viewer.
- Saved-post failures use a clean NT toast rather than exposing raw technical details.

The stale-record cleanup is executed on the first authenticated saved-post / collection read after this backend version is deployed. No production Firestore data is changed by building this package.
