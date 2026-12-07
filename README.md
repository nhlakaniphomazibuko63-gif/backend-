# NT TECHNOLOGIES — Merged Working Project + Business Billing Hotfix

This is the single merged, non-deployed full project assembled from the confirmed Hotfix-9 base, Hotfix-10 Moments, Hotfix-10 Groups/Header, Hotfix-11 Groups completion, the available Phase-1 frontend/backend layer, separately preserved NT Boost/Promote, and the Continuous Live Location hotfix. The existing Business Page after Calls is updated with a one-time 30-day R0 free trial, PayFast unlock, monthly rent and separate Boost billing.

## Project layout
- `index.html` — one active frontend file. Phase 1 is the newest supplied Reels/Stories source; existing Phone + PIN login and Business Page screen remain.
- `live-location.js` — continuous Live Location frontend hotfix.
- `backend/` — complete backend project, including the new isolated `src/routes/business-payments.js` route.
- `backend/firestore.rules` — retained unchanged. Live Location and Business billing writes are handled by authenticated backend / verified PayFast ITN.
- `BUSINESS-PAGE-BILLING-CHANGES.md` — Business Page billing design and changed-file list.
- `BUSINESS-PAGE-BILLING-TEST-CHECKLIST.md` — local / sandbox billing acceptance checklist.
- `BUSINESS-FREE-TRIAL-CHANGES.md` and `BUSINESS-FREE-TRIAL-TEST-CHECKLIST.md` — one-time 30-day trial policy and acceptance tests.
- `RENT-EXPIRY-ENFORCEMENT-AUDIT.md` — shared automatic trial/rent enforcement details.
- `DEPLOYMENT-GUIDE-NO-DEPLOY.md` — manual deployment steps; no deployment has been performed.
- `LIVE-LOCATION-HOTFIX-CHANGES.md` and `LIVE-LOCATION-TEST-CHECKLIST.md` — Live Location implementation and tests.
- `MERGE-NOTES.md` and `PROJECT-MANIFEST.txt` — source order, protected items, limitations and verification.

## Existing Business Page billing
- New Business Pages receive one 30-day R0 trial, automatically timestamped at page creation. The Owner account receives the same trial and has no free rent/unlock exemption. The account-level trial record prevents deleting/recreating the page to restart the trial.
- R199 one-time unlock via the existing PayFast merchant environment; trial users do not need to pay to start their first page.
- After trial expiry, the page pauses unless R199 unlock (if not previously paid) and R99 rent are confirmed. R99 rent sets `rentExpiresAt` to PayFast confirmation time + 30 days via a manual PayFast renewal. It is not an automatic recurring debit.
- Separate R50 / R100 / R200 boost. Boost is 24 hours with ranking weights 1 / 2 / 3 and never replaces rent.
- Trial/rent expiry is evaluated on every Business API request. Expired pages remain visible at the bottom of the unfiltered Business list, are excluded from search and top placement, retain old products, show visitors “Temporarily not taking new orders”, and hide chat / order contact actions. Owners see “Page Paused - Renew R99 to go live again”.
- Successful rent renewal returns the page to the rent-paid group on the next discovery request. Boost cannot keep a trial/rent-expired page live.
- New Business Page billing uses the existing PayFast merchant environment and a separate `business-payments.js` module. It does not use Selar. Owner accounts receive no unlock/rent bypass.
- The existing Business Page POST endpoint reuses an owner's existing page rather than creating another one.

## Payment / login protections
Do not change Render `PAYFAST_MERCHANT_ID`, `PAYFAST_MERCHANT_KEY`, `PAYFAST_PASSPHRASE`, PayFast merchant settings, or payment recipient. Existing `payments.js`, `payfast.js`, and `wallet-ledger.js` are unchanged. Phone + PIN and Owner Login are retained. Firestore rules are unchanged. Business unlock/trial state is held in the server-only `businessBillingAccounts` collection, which the existing catch-all deny rule protects from client reads/writes. No `.env` or service-account secrets are included.

## Local checks and limitations
From `backend/`, run `npm ci` and `npm run check`. Serve `index.html` from localhost and run the backend with your own private local `.env` for integration tests. Do not place credentials in the ZIP. No live Firebase, GPS, two-account, PayFast sandbox/production or payment settlement test is claimed. A PayFast ITN must reach the configured HTTPS `PUBLIC_API_URL`; a plain localhost callback is not reachable by PayFast, so an end-to-end sandbox payment needs a reachable HTTPS test endpoint. This does not require deploying this ZIP to production. Rent renewal is manual (30 days); no automatic recurring debit mandate is implemented. Trial and rent expiry are computed from timestamps on each API request; there is no scheduled Firestore status write at the exact expiry second. Boost is 24 hours by implementation default.

## Phase 3 status
Phase 3 Reels/Stories remains MISSING. It was not invented or substituted.

## Deployment status
This ZIP is for local testing only. No deployment, push, or Render action was performed.
