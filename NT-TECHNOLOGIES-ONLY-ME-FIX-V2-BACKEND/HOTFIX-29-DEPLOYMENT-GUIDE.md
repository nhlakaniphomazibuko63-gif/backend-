# Hotfix 29 — staging deployment guide (do not deploy to production)

This guide is for the existing NT staging Render service only. No deployment has been performed by the assistant.

## 1. Keep the current production service untouched

- Do not select the production Render service `n-technologies-d88d0`.
- Use the staging service `nt-technologies-hotfix28-staging` and its staging repository/branch.
- Do not change Firebase project settings, Render environment variables, Cloudinary settings, PayFast credentials, LiveKit credentials, VAPID keys, or any other secrets.

## 2. Update the staging backend source

1. Download and extract `NT-TECHNOLOGIES-HOTFIX29-BACKEND-FULL.zip`.
2. Open the extracted `backend--main` folder.
3. Commit/push the complete folder contents to the existing staging repository's configured branch (not the production backend repository).
4. Keep the existing Render build command `npm install` and start command `npm start`.
5. Let the staging service build. If the build fails, stop and share the Render build log; do not deploy production as a workaround.

## 3. Update the frontend in Visual Studio

1. Download `NT-TECHNOLOGIES-HOTFIX29-FULL-HTML.html`.
2. Make a backup of the current HTML file in Visual Studio.
3. Replace the working HTML with this complete file (do not paste fragments into the old file).
4. Keep the existing `API_BASE` line pointing to `https://backend-jhyd.onrender.com` until the staging test configuration is intentionally changed. For a staging-only end-to-end test, the HTML must point at the staging API base; do not silently change the production API base in the delivered file.

## 4. Important staging API-base check

The delivered HTML deliberately preserves the existing production `API_BASE` value. Therefore it is **not yet pointed at staging**. Before testing against staging, make a staging-only copy and change only that API base constant to the staging Render URL. Do not overwrite the delivered production-base HTML or alter production settings.

## 5. Two-account acceptance test

Use two ordinary test accounts. Do not share PINs or passwords in chat.

1. Account 1 signs in and opens its own published Business Page.
2. Account 1 uploads two photos. Confirm the upload completes and the Photos tab shows both.
3. Account 2 signs in, opens the same published Business Page and confirms the same photos appear after a fresh load.
4. Account 2 likes the business and one photo. Reload Account 1 and confirm the like counts/state update.
5. Account 2 follows the business and posts a star review. Reload Account 1 and confirm follower count and review author/name/photo/date appear.
6. Account 2 must not see Edit, Upload Photos, or Delete Business.
7. Account 2 attempting a direct DELETE request must receive HTTP 403. Do not test this by deleting a real business; use a disposable staging business.
8. Account 1 sees Delete Business only inside Business Inside. Delete a disposable staging business and verify it disappears from discovery for both accounts after server confirmation.
9. Test Reels For You, Following, publish, like, save, comments, repost/share, search tabs and per-user search history with both accounts.
10. Leave Reels and confirm video and audio stop. Open Search and use its back arrow; it must return to Reels For You.
11. Tap LIVE and GO LIVE; both must show Coming Soon only.

## 6. Verification boundary

`npm run check`, static contract tests, and inline JavaScript syntax checks passed in the build workspace. The two-account Firestore/Cloudinary/Render integration test has not been run here. Complete the staging acceptance test above before merging or deploying to production.
