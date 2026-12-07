# NT Technologies — Render Backend Redeploy Checklist

This is a user-run deployment checklist. No deployment has been performed by this repair.

## Before pushing

1. Extract the complete final NT project ZIP into a clean folder.
2. Confirm `backend/server.js`, `backend/src/`, `backend/package.json`, and `backend/package-lock.json` are present.
3. In `backend/`, run:
   - `npm ci`
   - `npm run check`
   - `npm test`
4. Confirm the existing Render service is connected to the correct GitHub repository and branch.
5. Do not replace or disclose any existing environment-variable values.

## Push and redeploy

1. Commit and push the complete project to the same GitHub repository/branch used by the existing Render service.
2. In Render, open the existing NT backend service and confirm the new commit is being deployed.
3. Confirm the service build command uses `npm install` or `npm ci` in the `backend` directory (depending on the existing Render Root Directory configuration).
4. Confirm the start command is `node server.js` from the backend directory, or the existing equivalent `npm start`.
5. Wait for Render to report the deployment as live.
6. Open the existing `/health` endpoint and confirm it returns `ok: true` and the expected NT Firebase project.

## Environment checks — preserve existing values

Verify that the existing Render environment variables remain present and unchanged, including the Firebase Admin service-account configuration, `FIREBASE_PROJECT_ID`, `APP_ORIGIN`, Cloudinary settings, and PayFast settings. Do not paste secrets into GitHub or this checklist. Do not change PayFast merchant ID, merchant key, passphrase, payment recipient, or production/sandbox mode as part of this repair.

## After redeploy

1. Sign in with the existing phone + PIN flow and confirm Owner Login still works.
2. Test one text Moment and one Cloudinary photo/video Moment.
3. Create a group, send a message, and confirm another member receives it.
4. Test an audio call and video call between two accounts; see the Calls checklist in `KNOWN-LIMITATIONS.md`.
5. Publish a text Reel and a Cloudinary photo/video Reel; confirm feed privacy is respected.
6. Confirm Reels refreshes when the screen is visible without interrupting an actively playing Reel.
7. Test Business Page trial, unlock, rent, and boost separately in the appropriate PayFast environment.
8. Run the Chats two-device test listed in `CHAT-POST-DEPLOY-TEST.md`.

Do not interpret a successful Render deploy or `/health` response as proof that Firestore rules, PayFast, Cloudinary, WebRTC, or multi-device behaviour has passed end-to-end testing.
