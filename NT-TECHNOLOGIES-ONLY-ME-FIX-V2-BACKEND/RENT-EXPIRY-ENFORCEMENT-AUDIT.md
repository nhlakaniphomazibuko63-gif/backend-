# Business free-trial and rent enforcement audit

## Automatic policy

- The shared policy module `backend/src/lib/business-billing-policy.js` is the single source of truth for `rentActive`, `trialActive`, `businessLive`, day counts and listing rank. It compares Firestore expiry timestamps with the current server time on every request.
- A first Business Page creation starts a one-time 30-day R0 trial. The backend writes `trialStartedAt` and `trialExpiresAt` to the business document and to the server-only `businessBillingAccounts/{normalizedPhone}` document. The protected account-level record prevents deleting and recreating the page from granting another trial.
- The Owner account receives no free-rent or free-unlock bypass. Billing/trial entitlements are held in the server-only `businessBillingAccounts` collection, denied to clients by the existing Firestore catch-all rule. Existing unlocks migrate only from a completed R199 PayFast record; user-editable profile flags are not accepted as payment proof. It receives the same one-time trial as any other account and must pay the R199 unlock and R99 rent after the trial if it wants to keep its page live. Owner/admin privileges only control the administrative dashboard.
- `backend/src/routes/businesses.js` applies the shared policy when returning owner pages, discovery results and visitor details. A rent-paid page ranks first; an active trial page remains live/searchable after rent-paid pages; a page with neither active rent nor active trial is down at the bottom of the main unfiltered Business list (`includePaused=1`). Search and category-filter requests never include paused pages. Search and category filtering exclude paused/expired pages.
- Visitor detail keeps old products/media visible but removes phone, WhatsApp, email and website contact fields when both trial and rent are expired. The response supplies the paused visitor message. Owner status supplies the paused renewal message.
- `backend/src/routes/business-payments.js` returns trial days left and trial-ended status for the owner and admin dashboard. The admin overview lists trial-active, trial-ended, rent-active and paused pages.
- A verified PayFast rent ITN sets `rentExpiresAt` to exactly 30 days after the successful ITN confirmation time. Rent is required after trial expiry; a rent payment returns the page to the paid-rent rank on the next discovery request.
- Boost is an independent 24-hour add-on. Boost can be purchased while a page is live on trial or paid rent, but the shared policy never consults `boostUntil` to determine whether the page is live. Therefore Boost cannot extend trial, rent, search eligibility or live status.
- No manual owner action or pause button is required. Expiry is evaluated at request time, and API responses use `Cache-Control: no-store`. A visitor with an already-open page sees the new state on the next API refresh/request; this is not a scheduled background write to Firestore.

## Relevant files

- `backend/src/lib/business-billing-policy.js` — shared expiry and ranking logic.
- `backend/src/routes/businesses.js` — one-time trial creation, account-level anti-repeat record, discovery/search ordering, visitor detail and editor/publish entitlement checks.
- `backend/src/routes/business-payments.js` — PayFast checkout/ITN, exact 30-day rent expiry, owner status and admin trial dashboard.
- `backend/src/routes/premium.js` — removes the Owner and legacy Selar Business Page entitlement bypass; other Hide Live and Live Location owner behavior is unchanged.
- `index.html` — existing Business Page screen displays free trial, days left, trial ended, unlock/rent actions and independent Boost.

## Verification performed

- `npm run check`: passed.
- `npm run test:business-trial`: 10 policy tests passed, covering active trial, exact expiry, rent precedence, Boost not overriding expiry, and remaining-day calculation.
- All 11 inline scripts in `index.html`: syntax checks passed.
- Protected files were compared against the previous complete ZIP and remained unchanged.
- No live Firebase, PayFast, or Render integration test was performed.

## Limitation

This is request-time automatic enforcement. It does not run a scheduler that writes `status: 'paused'` into every Firestore business document at the exact expiry second. The API computes and enforces the down/search/visitor behavior from `trialExpiresAt` and `rentExpiresAt` on each request, so no manual action is needed. An already-open UI updates on its next API refresh/request.
