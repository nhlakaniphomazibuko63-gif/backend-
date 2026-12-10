# Continuous Live Location — Local Acceptance Checklist

Use two real NT accounts on two separate devices or browser profiles. Both accounts must be signed in, must have each other in their NT Contacts, and the sender must have the existing `liveLocation` entitlement approved. Use HTTPS or localhost; browser GPS generally does not work on an insecure origin.

## A. Access and privacy
1. Sign in as the sender using the existing Phone + PIN screen.
2. Open the profile drawer (⋮ beside N TECHNOLOGIES).
3. Tap **Live Location · R49 / $2.82**.
4. If the entitlement is approved, the Live Location panel should open. If it is not approved, the existing Selar unlock / Owner approval flow should open; no new payment provider should appear.
5. The contact selector should list only mutually saved NT contacts. It must not list arbitrary users or public users.
6. On an account with no reciprocal contact edge, attempt to start by selecting/forging a recipient via the API: the backend should reject it with `contact_not_approved`, and no recipient-visible session should be created.

## B. Start sharing
1. On sender device A, select exactly one approved contact (account B).
2. Choose **15 minutes** for the first test.
3. Tap **Start Live Location**.
4. Allow location permission when the browser asks.
5. Expected on A: a green Live indicator, **You are sharing live location**, recipient name, countdown, and a red **Stop Live Location** button.
6. Move device A several metres while keeping the NT page open and visible.

## C. Recipient live map
1. Sign in as account B on device/browser B.
2. Open the profile drawer → **Live Location**. (The recipient does not need to buy the sender's entitlement to view a location shared with them.)
3. Expected on B: an incoming card for account A with **Live · updated X seconds ago** and **View live map**.
4. Tap **View live map**.
5. Expected: an OpenStreetMap map appears with a location marker. As A moves and GPS updates arrive, the marker should move without refreshing the page.
6. Leave the map open for at least 20 seconds. The update-age text should keep refreshing and reset when a new GPS update arrives.

## D. Stop immediately
1. On A, return to the sender's Live Location panel.
2. Tap **Stop Live Location**.
3. Expected on A: the sharing status changes to not sharing.
4. Expected on B: the marker disappears and the map reports that sharing stopped / location removed. The incoming card disappears on the next inbox poll (up to about 8 seconds).
5. Reopen the session document in the Firebase console using an authorized admin account: status should be `stopped`; latitude, longitude, accuracy, heading and speed should be absent.

## E. Expiry
1. Start a new 15-minute session.
2. For a faster development-only test, create a test session through an authorized test account with an expiry in the past, or temporarily use a local test build with a shortened expiry. Do not alter production payment or login settings.
3. Expected: sender countdown reaches zero, the session becomes `expired`, coordinates are removed, and the recipient map removes the marker. The server cleanup runs every 10 seconds.
4. Repeat a normal-duration test if possible: 1 hour and 8 hours should be selectable and their displayed countdowns should match the chosen duration.

## F. Negative/security tests
1. A third account C must not see A's session in `/api/live-location/incoming` and must receive not-found / forbidden behaviour if it guesses the session ID.
2. A must not be able to update a session addressed to another sender.
3. B must not be able to update A's GPS location or stop A's session.
4. A signed-in client must not be able to create or edit `liveLocationSessions` directly through Firestore; rules should deny client writes.
5. An account without `premium.liveLocation` must be rejected by the API when attempting to create a session (except the existing Owner bypass).
6. A sender must not be able to start a second active session before stopping the first.

## G. Browser sleep / lock test
1. Start sharing with A and open the map on B.
2. Lock A's phone or background/suspend A's browser for 1–2 minutes.
3. Expected limitation: browser GPS callbacks may pause; B's “updated X seconds ago” should continue increasing and the marker may remain at the last known point. It must not pretend that stale coordinates are current.
4. Unlock / foreground A. Expected: on visibility resume, A requests a fresh position and sends an update; B's marker should move again.
5. Stop sharing or wait for expiry. The session coordinates must be removed.

## H. Regression checks
- Phone + PIN login still works.
- Owner Login still works.
- Reels opens as the default screen; six main tabs remain in their existing order.
- Moments and Groups still open and load.
- Existing one-time chat location attachment still works.
- PayFast coin checkout / ITN files and merchant environment values are unchanged. Do not run a real payment merely as a hotfix test.
- Business Page, Hide Live, Vault / Withdraw and NT Boost / Promote remain present.
- Firestore rules remain byte-for-byte unchanged.

## Test result recording
Mark each section PASS / FAIL / NOT TESTED. A local syntax check is not a substitute for the two-account cloud test. No deployment is included in this ZIP.
