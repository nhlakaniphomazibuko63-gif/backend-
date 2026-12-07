# NT Technologies — deployment guide (not deployed)

This package is a full working-project ZIP. No deployment has been performed. Keep your existing Render service and existing frontend hosting destination; do not create a new merchant or a second Business Page.

## Before deployment

1. Extract the ZIP and inspect the full project.
2. In `backend/`, run `npm ci`, `npm run check`, and `npm run test:business-trial`.
3. Confirm the existing `PAYFAST_MERCHANT_ID`, `PAYFAST_MERCHANT_KEY`, `PAYFAST_PASSPHRASE`, `PAYFAST_SANDBOX`, `PUBLIC_API_URL`, Firebase and Cloudinary environment values are already configured in your existing services. Do not paste secrets into source files or this ZIP.
4. Keep `backend/render.yaml` and the existing Render environment variables unchanged. No new Render secret is required for the trial. The backend creates `businessBillingAccounts` through Firebase Admin; the existing Firestore catch-all deny rule blocks client access, so no Firestore rules change is needed.

## Backend on the existing Render service

1. Commit the complete extracted project to the same repository/branch used by your existing NT backend. Preserve the existing repository history.
2. In Render, open the existing NT backend service (do not create another service).
3. Confirm its Root Directory is `backend` (or keep the exact current working directory if your service uses a different arrangement).
4. Confirm Build Command is `npm ci` and Start Command is `npm start`, matching the existing package.
5. Confirm `PAYFAST_MERCHANT_ID`, `PAYFAST_MERCHANT_KEY`, `PAYFAST_PASSPHRASE`, `PUBLIC_API_URL`, `PAYFAST_SANDBOX` and Firebase settings are present and unchanged. Previously verified R199 unlocks are migrated only from completed matching `businessPayments` records; user-editable profile flags are not trusted. Never reveal their values in screenshots or chat.
6. Because this project has `autoDeploy: false`, use **Manual Deploy → Deploy latest commit** only when you are ready. Review the commit before confirming.
7. Watch Render logs for startup errors and verify the existing health/root endpoint and authenticated API reachability.

## Frontend

1. Publish the updated `index.html` and `live-location.js` to the same frontend hosting destination and path you currently use for NT. Do not create a second app or change the login route.
2. Keep the API base URL pointed at your existing backend.
3. Test in a private browser session after the host confirms the new frontend version is served.

## After deployment — staged verification

1. Run the free-trial tests in `BUSINESS-FREE-TRIAL-TEST-CHECKLIST.md` with test accounts.
2. Run the existing Business billing tests in `BUSINESS-PAGE-BILLING-TEST-CHECKLIST.md`.
3. Run Live Location tests A–F in `LIVE-LOCATION-TEST-CHECKLIST.md`.
4. Use PayFast sandbox first and confirm valid ITNs in server logs before any production payment.
5. Confirm the Owner account has no Business Page unlock/rent exemption.
6. Confirm other app screens and Phone + PIN / Owner Login still work.

Do not change merchant variables, bank settings, Firestore rules, Owner Login, Phone + PIN login, or protected payment files as part of this deployment. If the existing Render service's root directory or frontend host differs from the above, preserve its current configuration rather than guessing.
