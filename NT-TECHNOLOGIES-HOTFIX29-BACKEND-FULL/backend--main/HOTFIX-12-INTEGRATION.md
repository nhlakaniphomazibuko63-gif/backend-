# NT Technologies Hotfix 12 — Frontend/API Integration

## Included changes

- Frontend Top Likes now calls the authenticated `GET /api/users/:id/received-likes` route and renders the total, celebration message, per-post like totals, and available liker profiles.
- Followers and Following now load through the authenticated social graph endpoints and use backend follow/unfollow mutations. Search and profile opening are retained in the list UI.
- Subscription plans are returned by the backend as FREE R0, NT Premium R49, and NT Creator R99. The frontend renders backend plan data and starts PayFast checkout through the authenticated checkout endpoint.
- Successful PayFast subscription ITN updates the user's subscription record. On return to the app, the frontend polls the authenticated subscription endpoint and refreshes entitlement state.
- Premium status now includes active Premium/Creator subscription entitlements. Owner phone receives the owner bypass.
- Creator Analytics is server-gated to an active Creator subscription or the owner and aggregates only the authenticated user's own reels and followers.
- NT Insights owner check and analytics endpoints now enforce the owner phone only; `ADMIN_PHONES` does not grant NT Insights access.
- Business billing status is best-effort in the frontend. If `/api/business-payments/status` fails, the Business page still renders and can create, discover, and manage pages. Existing Business editor, publish/privacy, and PayFast billing flows are preserved.
- Existing `API_BASE` remains exactly `https://backend-jhyd.onrender.com`.

## Verification

- `npm run check` — passed.
- `npm test` — 26 tests passed.
- All inline frontend scripts — syntax checked with Node; 12 scripts passed.

## Deployment note

This ZIP is a complete backend source package. It has not been deployed to Render from this workspace. Deploy this backend ZIP to the existing Render service to activate the new backend routes and entitlement checks. Do not change the Render service URL, Firebase project, Firestore security rules, or PayFast merchant credentials.
