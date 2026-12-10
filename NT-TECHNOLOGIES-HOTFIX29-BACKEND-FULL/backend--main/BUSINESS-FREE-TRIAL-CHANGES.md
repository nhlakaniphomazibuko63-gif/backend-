# NT Business Page — 30-day free trial hotfix

## User-approved policy

- New Business Page: R0 for one 30-day trial.
- Trial starts at first Business Page creation, not at account registration.
- The page is immediately published, live and searchable during the trial, subject to its selected privacy setting.
- `trialStartedAt` and `trialExpiresAt` are server-generated timestamps.
- After trial expiry, unless paid rent is active, the page is down, ranked at the bottom of the unfiltered Business list, excluded from search/category results, and cannot accept new orders. Products and media remain visible; visitor contact actions are hidden.
- To reactivate after trial expiry: pay the one-time R199 unlock if it has not already been paid, then R99 rent for 30 days. The unlock is one-time; later renewals require R99 rent.
- Every verified R99 PayFast rent payment sets `rentExpiresAt` to ITN confirmation time + 30 days.
- Boost remains a separate 24-hour R50 / R100 / R200 purchase. It does not extend trial or rent and is not considered by the live/paused policy. It can only be bought while the page is live on trial or rent.
- Owner account has no unlock or rent exemption. It receives the same first 30-day trial and then must pay the same fees. Owner/admin access only grants access to the admin dashboard.

## Anti-repeat trial protection

Trial timestamps are stored on both the Business Page document and the server-only `businessBillingAccounts/{normalizedPhone}` document. Deleting the Business Page or user profile document does not erase the account-level trial record. The collection is denied to clients by the existing Firestore catch-all rule. On first access, a previous unlock is migrated only when a matching completed R199 PayFast payment record exists; client-editable profile flags are not trusted. Recreating a page during an active trial uses the original expiry; recreating after expiry does not grant another trial and requires the R199 unlock before page creation, followed by R99 rent to go live.

## Automatic enforcement

`backend/src/lib/business-billing-policy.js` is the shared policy used by discovery and billing APIs. It evaluates `rentExpiresAt` and `trialExpiresAt` against current server time. Rent-paid pages rank first, trial pages rank after rent-paid pages, and expired pages rank last in the unfiltered list. Search/category requests only include pages with active rent or active trial. Boost does not participate in live status.

No manual pause button is involved. An API request computes the current state. An already-open client sees the change on its next API refresh/request; this implementation does not promise an instantaneous push update at the expiry second.

## Files changed or added for this trial update

- Modified `index.html`: trial creation/status UI, days remaining, trial-ended unlock/rent path, admin trial labels, editor wording.
- Modified `backend/src/routes/businesses.js`: create one 30-day trial, persist anti-repeat account record, permit trial editing, enforce combined trial/rent live state, include expired pages at bottom of unfiltered discovery and exclude them from search.
- Modified `backend/src/routes/business-payments.js`: report trial status, remove Owner entitlement bypass, require unlock for rent, allow separate Boost only while page is live, set rent expiry to ITN time + 30 days, show trial details in Owner dashboard.
- Modified `backend/src/routes/premium.js`: Business Page premium status reads the protected billing account; Owner or legacy Selar flags do not grant a bypass. Hide Live and Live Location owner behavior remains unchanged.
- Added `backend/src/lib/business-billing-policy.js`: shared time/trial/rent/ranking policy.
- Added `backend/src/lib/business-billing-account.js`: server-only account storage and migration from verified prior PayFast unlock records.
- Added `backend/tests/business-billing-policy.test.js`: ten unit tests.
- Modified `backend/package.json`: include shared policy syntax check and `test:business-trial` script.
- Updated project documentation and checklists.

## Not changed

`payments.js`, `payfast.js`, `wallet-ledger.js`, `auth.js`, `firebase.js`, `render.yaml`, `firestore.rules`, `server.js`, existing Live Location frontend/backend, merchant variables, payment recipient, Owner Login and Phone + PIN login are unchanged from the previous complete ZIP.

## Verification and limits

- Backend syntax check passed.
- Ten isolated policy tests passed.
- All 11 inline frontend scripts passed syntax checks.
- No live PayFast ITN, Firebase transaction, Render deployment or browser integration test was performed.
- Recurring automatic rent debit is not implemented; rent is renewed manually through PayFast.
- Phase 3 Reels/Stories remains MISSING.
