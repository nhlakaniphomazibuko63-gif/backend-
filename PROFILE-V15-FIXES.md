# NT Technologies Profile v15 changes

## Frontend
- Added a document-level delegated click route for profile grid cards. It resolves the post ID from the active tab's data, including cards rendered by saved, liked, reposted, and collection views.
- Viewer back clicks are consumed at the top layer; the viewer closes through the shared cleanup path and hides the profile header back control while open.
- Video viewer startup now sets muted inline playback, waits for metadata/canplay, and exposes a manual play retry if autoplay is rejected. Data Saver still uses explicit tap-to-play.
- Permanent deletion refreshes the currently selected profile tab after the backend confirms deletion, instead of replacing a non-Posts tab with the Posts grid.
- Unsave/unlike/unrepost removes the item immediately and uses the common viewer cleanup path.
- Collection cards show their cover media and live item count. Repost cards show original author identity and "Reposted by me".
- Added private post download action and a themed NT confirmation dialog for permanent deletion.
- Added dark-theme contrast overrides for profile tabs, collections, dialogs, drawers, inputs, and common app surfaces; main navigation icon backgrounds remain transparent.

## Backend
- Expanded phone normalization for South African legacy phone formats in Reel ownership checks.
- Profile post/private queries now include the authenticated Firebase UID for legacy records that stored UID ownership fields.
- Saved/liked/reposted lists exclude deleted, hidden, private, and no-longer-visible originals; stale interaction edges are cleaned while reading.
- Collection listing recalculates live counts and cover media from valid saved items, pruning stale collection references.
- Repost responses include original author name/handle and repost attribution, while preserving repost privacy settings.
- Permanent deletion cleanup now includes repost interaction edges as well as likes and saves.

## Validation
- `npm run check`: passed (Node syntax checks for the backend entrypoint and route modules).
- `npm test`: command completed; repository currently contains zero automated test cases.
- Frontend inline scripts: 31 checked with `node --check`; zero syntax errors.
- Live Firebase account, real Cloudinary playback, and live deletion were not available for automated verification in this environment.
