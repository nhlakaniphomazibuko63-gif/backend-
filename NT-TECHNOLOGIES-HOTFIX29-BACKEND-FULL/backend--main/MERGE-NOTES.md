# NT TECHNOLOGIES — Merge Notes and Verification

## Source order used

1. Confirmed base: `NT-TECHNOLOGIES-HOTFIX-9-OWNER-LOGIN-BACKEND.zip` and matching deployed frontend `NT-TECHNOLOGIES-HOTFIX-9-OWNER-LOGIN-FINAL.html`.
2. Hotfix-10 Moments backend route and server integration.
3. Hotfix-10 Groups/Header backend layer.
4. Hotfix-11 Groups completion, including the disappearing-message cleanup worker.
5. Available `NT-TECHNOLOGIES-HOTFIX-12-13-14-PHASE-1.html` plus its Businesses, Premium, and Presence backend modules. This is used as the current single frontend because it is the newest supplied frontend file.
6. NT Boost/Promote feature routes from the supplied Vault/Promote backend, integrated without replacing the protected payment files.
7. Continuous Live Location hotfix: one mutually saved recipient, authenticated GPS updates, recipient-only live map, 15-minute / 1-hour / 8-hour expiry, and immediate stop.

## Phase 3 status — MISSING

No separate Phase-3 Reels/Stories source file was supplied or found in the available project files. Phase 3 has **not** been fabricated, reconstructed, or represented as included. The newest available Reels/Stories implementation is the Phase-1 HTML file. Phase 3 remains missing and must be supplied separately if it is needed later.

## Preserved items

- Phone + PIN login and Owner Login remain in the selected frontend/base backend.
- Existing `payments.js`, `payfast.js`, and `wallet-ledger.js` are retained byte-for-byte from the Hotfix-9 base.
- `firestore.rules` is retained byte-for-byte from the preceding merged project / Hotfix-9 base. No Firestore rules change was needed: live session data is delivered through an authenticated backend event stream, not direct client reads.
- `render.yaml` is retained from the Hotfix-9 base.
- No Render environment variable values or merchant identifiers were changed or added to the ZIP. No `.env` file or secret value is included.
- PayFast promotion checkout is isolated in `promotion-payments.js`; its ITN is dispatched through the existing public ITN URL while preserving the existing coin-payment transaction path and accounting. It uses the same Render PayFast credentials/environment already configured by the owner.
- NT Boost/Promote remains separate from Vault/Wallet and does not overwrite the existing coin payment route.
- Business discovery now returns only pages whose status is `published` and whose `publishedToReels` flag is not false, so unpublishing removes the page from public Reels discovery.
- Selar products remain separate: Hide Live Forever R20 / $1 and Live Location R49 / $2.82. Business Page is no longer sold through Selar; its R199 one-time unlock, R99 monthly rent and separate R50 / R100 / R200 Boost use the existing PayFast merchant environment through an isolated route. Hide Live and Live Location Selar verification remain pending Owner approval.

## Continuous Live Location hotfix

- Implemented separately in `live-location.js` and `backend/src/routes/live-location.js`; details and changed-file list are in `LIVE-LOCATION-HOTFIX-CHANGES.md`.
- Sender must have the existing `liveLocation` entitlement (R49 / $2.82 Selar product; Owner bypass remains as before).
- The selected recipient must be a mutual NT contact (each person has the other in their NT contacts). The reciprocal relationship is rechecked; removing either edge revokes the session and the recipient event stream closes. Exactly one recipient is permitted per session.
- Recipient live map uses an authenticated Server-Sent Events stream backed by the backend's Firestore real-time listener; coordinates are removed on stop/expiry. Firestore rules are unchanged.
- Browser location updates are reliable only while the app page is active. Locking the phone, browser suspension, or OS power management may pause GPS callbacks; the recipient sees the age of the last update. Foregrounding requests a fresh position. Native background tracking is not included.
- Phase 3 Reels/Stories is still MISSING (see above).
- No claim is made that live incoming calls, TURN relay, push notifications, or other external services were tested or completed by this merge.

## Verification performed on this ZIP

- Backend `npm run check`: passed (Node syntax checks for server and backend modules, including Live Location and Business billing routes).
- New `live-location.js`: Node syntax check passed.
- Individual syntax checks for the added Phase-1 routes, promotion routes, and Live Location route: passed.
- Inline JavaScript in the merged `index.html`: 11 inline scripts extracted and syntax-checked with Node; passed.
- ZIP integrity: checked after creation.
- Protected-file SHA-256 comparisons against the immediately preceding merged ZIP: `payments.js`, `payfast.js`, `wallet-ledger.js`, `auth.js`, `render.yaml`, and `firestore.rules` unchanged.
- Source HTML checks: Reels remains first in the six-item main navigation; visible Reels section tabs are `For You / Reels` and `Businesses`; phone + PIN login UI is present.

## Not performed

- No deployment, push, or Render action.
- No authenticated live API test against Firebase/Firestore. Two-account GPS, authenticated event-stream, and recipient-isolation tests must be completed using `LIVE-LOCATION-TEST-CHECKLIST.md`.
- No live PayFast checkout or settlement test. The owner's PayFast dashboard/bank setup was not accessed or modified.
- No Selar dashboard verification or entitlement approval.

## Existing Business Page billing hotfix

- Updated the existing Business Page screen after Calls; no second Business Page screen or navigation entry was created.
- R199 one-time unlock is recorded in the server-only `businessBillingAccounts/{normalizedPhone}.unlocked` after a verified PayFast ITN. Previous unlocks migrate only from a completed R199 PayFast payment record; client-editable user profile fields are not trusted.
- R99 rent buys 30 days. A verified PayFast ITN sets `rentExpiresAt` to confirmation time + 30 days. Manual renewal is required; automatic recurring debit is not implemented.
- Optional R50 / R100 / R200 Boost is separate from rent, lasts 24 hours and uses ranking weights 1 / 2 / 3. Boost cannot override expired trial or rent.
- When trial and rent both expire, the page remains stored and its products/media are retained. It appears at the bottom of the unfiltered Business list, is excluded from search, and cannot rank above rent-paid pages. Visitors see “Temporarily not taking new orders”; products remain visible and WhatsApp/chat/order contact actions are hidden. The owner sees “Page Paused - Renew R99 to go live again”.
- A successful rent ITN makes the page active again and it returns to the rent-paid group on the next discovery request.
- The existing POST `/api/businesses` upserts the owner's existing Business Page after matching normalized phone numbers; it does not create a second page when an existing page is found. Existing documents are not deleted.
- Owner NT Admin dashboard includes who paid unlock, rent and boost, active free trials and days remaining, ended trials, current live / paused / down status and rent expiry.
- New isolated route: `backend/src/routes/business-payments.js`. It uses existing PayFast signature / ITN validation and the same merchant environment. `payments.js`, `payfast.js`, wallet ledger helper and records, Render merchant settings, payment recipient and Firestore rules remain unchanged. Business payments are recorded in their own collection.
- New Business Page unlock does not use Selar. Legacy `premium.businessPage` flags and Owner status do not bypass Business Page unlock or rent. New Selar verification requests for Business Page are rejected.

## Business Page changed files
- Modified: `index.html`, `backend/server.js`, `backend/package.json`, `backend/src/routes/businesses.js`, `backend/src/routes/premium.js`, `README.md`, `MERGE-NOTES.md`, `PROJECT-MANIFEST.txt`.
- Added: `backend/src/routes/business-payments.js`, `BUSINESS-PAGE-BILLING-CHANGES.md`, `BUSINESS-PAGE-BILLING-TEST-CHECKLIST.md`.

## Verification after Business Page hotfix
- Backend `npm run check`: passed.
- All 11 inline scripts in `index.html`: syntax checks passed.
- `live-location.js`: syntax check passed.
- Protected payment, login, Render, Firestore rules and existing Live Location files were compared with the immediately preceding merged ZIP; see the final verification notes.
- No live PayFast checkout, ITN, Firestore integration, GPS, or two-account test was performed.
- No deployment or push was performed.


## Rent expiry enforcement hardening (pre-deployment)

Added `RENT-EXPIRY-ENFORCEMENT-AUDIT.md`. The existing Business Page discovery and detail API calculate combined rent/trial activity from `rentExpiresAt` and `trialExpiresAt` at request time. Expired pages remain in the unfiltered list below rent-paid pages, are excluded from search, retain products, and have contact fields removed from visitor detail responses. Boost sorting only applies among rent-active or trial-active pages; Boost cannot affect expiry. Owner accounts no longer bypass the rent expiry check. Verified rent ITNs set expiry to the PayFast confirmation time + 30 days. This remains un-deployed and requires PayFast/Firebase integration testing.


## One-time 30-day Business Page free trial hotfix

- New Business Page creation starts one 30-day R0 trial at the server-side creation time. The backend writes `trialStartedAt` and `trialExpiresAt` to the business document and the server-only `businessBillingAccounts/{normalizedPhone}` document, which is protected by the existing Firestore catch-all deny rule. Deleting and recreating the page cannot restart the trial; an active trial resumes with its original expiry, and an ended trial requires unlock before a new page can be created.
- The Owner account receives the same trial and has no free Business Page unlock or rent exemption. Owner/admin privileges remain for the admin dashboard only.
- Shared policy: `backend/src/lib/business-billing-policy.js`. On each owner list, discovery, search, visitor detail and billing/admin status request, it compares the current server time with `rentExpiresAt` and `trialExpiresAt`. Rent-paid pages rank first, active trial pages remain live/searchable after them, and pages with neither active rent nor trial are down at the bottom of the unfiltered list. Search/category requests exclude expired pages.
- Visitor detail preserves products/media but removes phone, WhatsApp, email, website and contact actions after both trial and rent expire. The visitor notice is “Temporarily not taking new orders”. The owner sees the paused renewal state.
- Verified R99 rent ITN sets `rentExpiresAt` to confirmation time + exactly 30 days. A valid rent payment restores the page to the rent-paid group on the next discovery request.
- Boost is separate, 24 hours, and never affects `businessLive` calculation. It cannot keep an expired trial/rent page live or searchable. Boost can be purchased during an active trial or paid rent.
- Owner dashboard lists active trials, days left, ended trials, rent expiry and payment history.
- Added unit tests: `backend/tests/business-billing-policy.test.js`; run with `npm run test:business-trial`. Ten tests pass.
- This enforcement is request-time, not a scheduled Firestore status update at the exact expiry second. Already-open pages update on their next API refresh/request.
- No deployment or live Firebase/PayFast integration test was performed.
