# Merge report — Hotfix 28 + backend- main

Status: local merge candidate only. No production systems or repositories were changed.

## Active project baseline
- The active frontend `index.html` is retained from Hotfix 28. The production `backend--main/index.html` is preserved separately at `backend/reference/backend-main-index.html` for a controlled frontend reconciliation; it was NOT copied over the active frontend.
- Active backend source remains under `backend/src/` and is based on Hotfix 28 for all nine differing active backend files.

## Nine active backend file decisions
1. `server.js`: retained Hotfix 28 version because it includes `liveRoutes.handleFanClubItn(data)` before normal subscription ITN handling. The production version removes this Fan Club payment callback.
2. `src/routes/businesses.js`: retained Hotfix 28 version; it contains the richer discovery sorting and retains the same billing/trial creation flow. The production version has older discovery ordering.
3. `src/routes/calls.js`: retained Hotfix 28 implementation; only the production copy adds a harmless explanatory comment about credential handling.
4. `src/routes/live.js`: retained Hotfix 28 version; production copy is substantially older and does not contain the approved Fan Club/Guest Invite implementation.
5. `src/routes/premium.js`: retained Hotfix 28 version; production copy is substantially older.
6. `src/routes/presence.js`: retained Hotfix 28 version because it preserves the owner Hide Live bypass. Production version removes that owner-specific logic.
7. `src/routes/promotion-payments.js`: retained Hotfix 28 version because it preserves the owner-free promotion path. Production version removes it.
8. `src/routes/reels.js`: retained Hotfix 28 version because it includes Following feed filtering, Stories endpoints, and template-render validation/metadata. Production version removes those features.
9. `src/routes/subscriptions.js`: retained Hotfix 28 version because it preserves owner bypass and compatibility subscription endpoints. Production version removes these.

## Offline route
- `server.js` imports `./src/routes/offline`.
- `backend/src/routes/offline.js` is present from Hotfix 28 and retained in the active source tree.
- Production ZIP's root-level `offline.js` is preserved under `backend/reference-root-duplicates/`; it is not used to overwrite the active route.

## Production-source material preserved
- Production-only Business free-trial, Business billing, Live Location, rent-expiry, Chat, Firestore rules, deployment and project documentation were copied into the merged project.
- Production root-level JavaScript route duplicates were preserved under `backend/reference-root-duplicates/` and are NOT runtime imports.
- Production `index.html` was preserved as a reference file, not made active.
- Hotfix 28 Firestore rules, package files, archives, frontend assets, tests, and all Hotfix 22B/25/26/27/28 documentation remain intact.

## Important limitations
- This is a source merge and static/test validation, not proof of live-device behavior.
- The production frontend HTML has not been semantically merged into Hotfix 28. The two full HTML files differ substantially; the production copy is preserved for a dedicated non-destructive frontend review.
- No `.env`, credentials, or private keys were added intentionally.
- No production GitHub, Render, Firebase, Firestore, PayFast, Vault, Withdraw, Owner Analytics, or Chats deployment/configuration was changed.
