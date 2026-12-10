# NT Business Page — free trial acceptance checklist

Use separate real test accounts and PayFast sandbox where available. Do not use production payments for tests. Use an authorized test/admin process to set expiry timestamps into the past rather than waiting 30 days.

## 1. New account / free trial

1. Sign in using Phone + PIN.
2. Open the existing Business Page icon after Calls.
3. Confirm the page offers **Start 30-day free trial · R0**.
4. Create a Business Page with name and category, plus optional logo/products.
5. Save or publish.
6. Confirm the page becomes published immediately without opening PayFast.
7. Inspect the business document: `trialStartedAt` should be server creation time and `trialExpiresAt` should be 30 days later.
8. Inspect `businessBillingAccounts/{normalizedPhone}` (server-only; inspect using an authorized backend/admin process): the same trial timestamps should be stored there.
9. Open Business discovery as another permitted account: the trial page should appear and be searchable.
10. Owner screen should show **FREE TRIAL · N day(s) left**.

## 2. Trial is one-time

1. During an active trial, delete the test Business Page using the authorized owner flow.
2. Reopen Business Page and create again.
3. Confirm the original `trialExpiresAt` is reused; it must not become 30 days from recreation.
4. After expiry, delete/recreate using an authorized test flow. Confirm the backend refuses a new trial until the R199 unlock is paid.

## 3. Trial expiry / automatic down-ranking

1. Set the test business `trialExpiresAt` to a past timestamp using an authorized admin/test process. Do not edit `businessBillingAccounts.unlocked` to grant access.
2. Open the Business list again.
3. Confirm the page is at the bottom of the unfiltered list, below rent-paid and trial-active pages.
4. Search for the business by exact name. Confirm it does not appear.
5. Filter by its category. Confirm it does not appear in filtered discovery.
6. Open its visitor detail using a second account. Confirm old products/media remain visible.
7. Confirm visitor notice: **Temporarily not taking new orders**.
8. Confirm phone, WhatsApp, email, website and chat/order actions are unavailable.
9. Owner sees **Page Paused - Renew R99 to go live again** and the correct unlock/rent action.

## 4. Unlock R199 once

1. For a trial-ended account without `businessBillingAccounts.unlocked`, select Pay R199 once.
2. Complete a PayFast sandbox payment.
3. Wait for a valid ITN.
4. Confirm `businessBillingAccounts.unlocked=true` only after verified ITN.
5. Confirm the page remains paused until rent is also paid.
6. Confirm a second R199 unlock checkout is rejected once unlocked.

## 5. Rent R99 and automatic return UP

1. Select Pay R99 rent.
2. Complete a PayFast sandbox payment and wait for valid ITN.
3. Confirm `rentExpiresAt` equals the PayFast ITN confirmation time + exactly 30 days.
4. Reopen discovery. Confirm the page immediately returns to the rent-paid group and search results.
5. Confirm visitor chat/contact actions return.
6. Confirm the Owner dashboard shows the new rent expiry.
7. Repeat with early renewal and confirm the new expiry is based on the new payment confirmation time + 30 days.

## 6. Rent expiry after trial

1. Set `rentExpiresAt` into the past and ensure `trialExpiresAt` is also in the past.
2. Reopen the Business list and search.
3. Confirm the page drops to the bottom of unfiltered list and disappears from search.
4. Confirm visitor products remain and contact actions are hidden.
5. Confirm Boost cannot restore search visibility or top ranking.

## 7. Boost is separate

1. While a trial or rent is active, purchase R50, R100 or R200 Boost in sandbox.
2. Confirm boost duration is 24 hours and amount/weight is recorded separately.
3. Confirm neither `trialExpiresAt` nor `rentExpiresAt` changes.
4. Expire both trial and rent while `boostUntil` remains in the future.
5. Confirm the business is still paused, at the bottom, and excluded from search.

## 8. Owner account must pay too

1. Test a newly created Owner Business Page: it receives the same one-time 30-day trial.
2. Expire the Owner trial.
3. Confirm Owner sees R199 unlock + R99 rent requirements if unlock has not been paid.
4. Confirm Owner/admin status does not make the business live without trial or paid rent.
5. Confirm Owner can still access the NT Admin dashboard.

## 9. Regression / protected scope

- Confirm Phone + PIN login and Owner Login still work.
- Confirm Reels, Chats, Moments, Groups, Calls, Business and Live Location still open.
- Confirm existing Business Page editor, logo, products, reviews, privacy and visitor details still work.
- Confirm PayFast merchant ID/key/passphrase are the existing Render values; do not replace them.
- Confirm `payments.js`, `payfast.js`, `wallet-ledger.js`, `auth.js`, `firebase.js`, `render.yaml`, `firestore.rules` and Live Location files remain unchanged.

## 10. Known test limits

Unit policy tests are included at `backend/tests/business-billing-policy.test.js` and run with `npm run test:business-trial`. The test suite does not simulate Firebase Admin transactions or PayFast callbacks. Those require sandbox/integration testing after deployment to a reachable HTTPS backend.
