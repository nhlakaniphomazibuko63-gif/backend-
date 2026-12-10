# Existing Business Page — PayFast Billing Acceptance Checklist

> This earlier checklist covers PayFast unlock/rent/Boost flows. The one-time 30-day free-trial and no-repeat tests are in `BUSINESS-FREE-TRIAL-TEST-CHECKLIST.md`, which supersedes the old unlock-first creation flow.

Use PayFast sandbox credentials for checkout tests. Do not run a real production payment just to test. Use two or more NT accounts and an Owner account for dashboard tests. The existing merchant environment must remain the same.

## A. Existing app regression checks
- Sign in with the existing Phone + PIN screen.
- Sign in with Owner Login.
- Confirm the six main navigation items remain Reels, Chats, Moments, Groups, Calls, Business.
- Confirm Business remains the existing page after Calls; there is no second Business Page tab or duplicate page entry.
- Open Reels → Businesses and open an existing Business Page.
- Check Moments, Groups, Chats, Calls, Profile, Vault / Withdraw, NT Boost / Promote, Hide Live and Live Location still open.
- Confirm the existing editor still handles logo, gallery, products, WhatsApp/chat, privacy and reviews.

## B. Unlock — R199 once
1. Sign in as a test account that has no `businessBillingAccounts.unlocked` entitlement and no previously verified PayFast unlock record.
2. Open the existing Business icon after Calls.
3. Expected: the Business Page screen shows **Pay R199 once with PayFast** and explains that rent is separate. It must not show Selar for Business Page.
4. Click the button. Expected: a PayFast checkout form is submitted to the existing PayFast host using the existing merchant environment.
5. Complete a sandbox payment.
6. After PayFast sends a valid ITN, reopen Business. Expected: `unlocked` is true and the existing Create Business Page editor becomes available.
7. Try to submit a second unlock payment after success. Expected: backend rejects duplicate unlock with an already-unlocked response.

## C. Create / activate the existing page
1. Use the existing editor to save the business name, category, logo, products/services, phone and WhatsApp details.
2. Save and publish.
3. Expected: the backend reuses the same existing Business Page document for that owner; it must not create a second page if one already exists.
4. Check the returned document ID remains the same after saving / publishing again.
5. If rent has not been paid, expected state is **Page Paused - Renew R99 to go live again**. The page remains published and is not deleted.

## D. Rent paid — R99 / 30 days
1. From the Business dashboard, click **Renew R99 to go live**.
2. Complete a PayFast sandbox payment.
3. After a valid ITN, reopen Business. Expected: rent status is active and an expiry approximately 30 days from payment is shown.
4. Open Reels → Businesses with no search query. Expected: this rent-paid page appears in the live/top group.
5. Open the page as another account. Expected: no paused notice; WhatsApp / chat action is available and products remain visible.
6. Renew early in a test environment if desired. Expected: expiry extends from the existing expiry, not from the early payment date.

## E. Rent expired / unpaid — page goes down, not deleted
1. Do not wait 30 days for this test. In a local test database only, set the test page's `rentExpiresAt` to a timestamp in the past using an authorized admin/server context. Do not change Firestore rules.
2. Open the Business list with no search. Expected: rent-paid pages appear first; the expired page appears at the bottom.
3. Search for the expired page by its exact business name. Expected: it does not appear in search results.
4. Sort by recommended / top-rated / newest / near. Expected: expired page stays below all rent-paid pages and cannot be lifted by a boost.
5. Open the expired page as a visitor. Expected: **Temporarily not taking new orders** is visible; old products, photos and videos remain visible; WhatsApp / chat / order contact actions are hidden.
6. Open the Business dashboard as the owner. Expected: **Page Paused - Renew R99 to go live again** with a Renew R99 button.
7. Confirm the Firestore business document and its products were not deleted.

## F. Renew after expiry — page returns up
1. As the owner, click **Renew R99 to go live**.
2. Complete a sandbox payment and wait for the valid PayFast ITN.
3. Reopen the Business list. Expected: the page is immediately treated as rent-active and returns to the live/top group on the next API request.
4. Search for the business. Expected: it is searchable again.
5. Open as a visitor. Expected: paused notice is gone and chat / WhatsApp action is available again.

## G. Boost is separate — R50 / R100 / R200
1. Make sure the test page has active rent.
2. Open the Business dashboard and choose **Boost R50**. Complete sandbox payment.
3. Repeat separately for R100 and R200 if desired.
4. Expected: each creates a distinct `business_boost` payment record and a 24-hour boost window. R50 / R100 / R200 use ranking weights 1 / 2 / 3.
5. Expected: no boost payment changes `rentExpiresAt`; no boost unlocks the page; no boost extends monthly rent.
6. Expire rent in the local test database while a boost is still active. Expected: the page remains paused at the bottom; boost cannot override expired rent.

## H. Owner dashboard
1. Sign in as the Owner account.
2. Open the profile drawer → NT Admin.
3. Expected: **Business Unlock / Rent / Boost Dashboard** appears.
4. Confirm Business Page rows show owner phone, page name, LIVE / RENT PAID, PAUSED / DOWN, or NOT PUBLISHED and rent expiry.
5. Confirm payment history shows UNLOCK / RENT / BOOST, amount, customer phone, payment status, and business reference.
6. Confirm the Owner can identify who paid unlock, who paid rent, and which pages are expired / paused / down.

## I. Security / payment integrity
- A user cannot edit, renew, or boost another user's Business Page ID.
- A user cannot bypass unlock by calling POST /api/businesses directly.
- A forged or invalid-signature PayFast ITN is rejected.
- Wrong merchant ID, amount, phone, payment reference, kind, or business ID is rejected.
- Duplicate valid ITN delivery is idempotent and does not extend rent twice.
- `payments.js`, `payfast.js`, wallet ledger helper, merchant environment values and existing coin checkout are unchanged.
- Firestore rules are unchanged.

## J. Existing Live Location regression — tests A to F
Use the existing `LIVE-LOCATION-TEST-CHECKLIST.md` and repeat its sections A–F: approved contact/access, start sharing, recipient live map, immediate stop, expiry, and negative/security tests. Confirm the Business Page update did not affect Live Location.

## K. Regression / project integrity
- Moments, Groups, Chats, Calls, Reels, Profile, Owner Login and Phone + PIN remain functional.
- NT Boost / Promote remains separate from Business Boost.
- Hide Live and Live Location Selar products remain unchanged.
- Phase 3 Reels/Stories is still MISSING and has not been fabricated.
- No deployment, push, or Render action is included.

## Test record
Mark each section PASS / FAIL / NOT TESTED. Syntax checks do not substitute for Firebase / PayFast sandbox tests.
