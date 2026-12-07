# Existing NT Business Page — PayFast Unlock, Monthly Rent and Boost Hotfix

## Scope
This updates the existing Business Page already present after Calls. It does not create a second Business Page screen or replace the existing editor, logo, gallery, products, WhatsApp/chat details, privacy, reviews, followers, Reels → Businesses discovery, or Business Page navigation.

## Billing rules
- Unlock: R199 once through the existing PayFast merchant environment. This grants the account the server-only `businessBillingAccounts/{normalizedPhone}.unlocked` entitlement and allows the existing Business Page editor to be used.
- Free trial: one 30-day R0 trial begins when an account first creates its Business Page. `trialStartedAt` and `trialExpiresAt` are written to both the Business Page and the owner's `businessBilling` record. The account-level record prevents deleting/recreating a page from restarting the trial. The Owner account receives the same trial and has no rent or unlock exemption.
- Rent: R99 for each 30-day period. A verified PayFast rent payment sets `rentExpiresAt` to the exact ITN confirmation time plus 30 days. An early renewal starts a fresh 30-day period from that confirmed payment time.
- Boost: separate optional R50 / R100 / R200 PayFast purchases. Boost never pays or extends rent. A boost lasts 24 hours and gives the page a ranking weight of 1 / 2 / 3 respectively while the page is live on trial or paid rent. The 24-hour period is an implementation default because no duration was specified.
- Rent renewal is user-initiated/manual. This hotfix does not create a recurring debit mandate or automatically charge a card every month.

## Expired / unpaid rent behaviour
- The Business Page document and its products/media are retained. The page is not deleted.
- The page remains stored and is returned at the bottom of the unfiltered Business list. The API derives its live/paused state from the expiry timestamps on each request; it does not need an owner to press a pause button.
- Paused pages are excluded from search results and cannot be promoted above rent-paid pages. A paid boost cannot override expired rent.
- Visitors can still open the page and see its existing products and media, with the notice **“Temporarily not taking new orders”**. WhatsApp / chat and order-contact actions are hidden while rent is paused.
- The owner sees **“Page Paused - Renew R99 to go live again”** and can renew. A successful rent ITN updates the expiry; the page is immediately ranked with rent-paid pages again on the next discovery request.

## Payments and security
- New Business unlock, rent and boost checkouts use an isolated `backend/src/routes/business-payments.js` route.
- PayFast ITN is validated using the existing `backend/src/lib/payfast.js` helper and the existing `PAYFAST_MERCHANT_ID`, `PAYFAST_MERCHANT_KEY`, and `PAYFAST_PASSPHRASE` Render environment variables. The new route records its own `businessPayments` history and platform revenue totals; it does not add records to the existing Vault / Wallet ledger. It does not edit or replace the existing coin checkout, `payments.js`, `payfast.js`, PayFast merchant settings, or payment recipient.
- New Business Page unlocks are not submitted to Selar. The old Selar Business Page link was removed from the front-end checkout flow. Legacy `premium.businessPage` flags and the Owner account do not bypass the PayFast unlock requirement. New `/api/premium/verify` requests for `businessPage` are rejected with instructions to use PayFast. Hide Live and Live Location Selar products are unchanged.
- Firestore rules are unchanged. New billing writes are performed by the authenticated backend / verified PayFast ITN using Firebase Admin.
- The existing Business Page POST endpoint reuses the owner's existing page instead of creating another one. It scans existing business documents and matches normalized owner phone numbers before creating a new document. New pages are immediately published on a single 30-day free trial; the account-level trial record persists even if the Business Page document is deleted. Existing pages are not deleted by expiry.

## Owner dashboard
The existing NT Admin dashboard now includes a Business Unlock / Rent / Boost section showing Business Page owners, active trials and days remaining, ended trials, live/paused status, rent expiry, and payment history with payment type, amount, phone, status, and business reference.

## Files changed / added
1. `index.html` — updated the existing Business Page dashboard, PayFast unlock/rent/boost controls, paused visitor notice, and paused-page card behaviour; existing navigation and Business Page editor remain in place.
2. `backend/src/routes/businesses.js` — PayFast unlock entitlement check, normalized one-page-per-owner upsert, rent-aware discovery ordering, search exclusion for paused pages, and owner/visitor status fields.
3. `backend/src/routes/business-payments.js` — **new** isolated PayFast checkout, verified ITN, unlock/rent/boost ledger, and Owner admin overview API.
4. `backend/server.js` — mounts the new authenticated Business billing API and public ITN callback; existing payment callback and routes are retained.
5. `backend/src/routes/premium.js` — reports PayFast Business unlock entitlement and blocks new Selar Business Page verification; Hide Live and Live Location remain unchanged.
6. `backend/package.json` — adds a syntax check for the new isolated route; no dependency changes.
7. `README.md`, `MERGE-NOTES.md`, `PROJECT-MANIFEST.txt` — updated project documentation.
8. `BUSINESS-PAGE-BILLING-CHANGES.md`, `BUSINESS-PAGE-BILLING-TEST-CHECKLIST.md` — added implementation notes and test steps.

## Not verified yet
- No real PayFast sandbox or production checkout / ITN was run.
- No authenticated live Firestore integration test was run.
- Rent renewal is manual; recurring automatic debit is not. The 30-day trial and rent status are evaluated automatically from their timestamps whenever Business list/search/detail/status endpoints are requested.
- Boost duration is 24 hours for all three tiers; the tier changes ranking weight, not duration.
- This hotfix does not create a new Business Page design; it updates the existing Business Page screen and APIs.
- Phase 3 Reels/Stories remains MISSING.
- No deployment or Render action was performed.
