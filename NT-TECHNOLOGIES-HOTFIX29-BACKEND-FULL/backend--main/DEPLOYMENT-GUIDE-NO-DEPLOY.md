# Deployment Guide — No Deployment Performed

This repair package is code-only. It has not been pushed to GitHub, deployed to Render or Vercel, or published to Firebase.

1. Run the local checks in `README.md`.
2. Deploy the backend using `RENDER-DEPLOY-CHECKLIST.md`.
3. Publish `backend/firestore.rules` using `FIRESTORE-RULES-DEPLOY-CHECKLIST.md`.
4. If the frontend is hosted separately, deploy the included `index.html` through the existing frontend hosting workflow without changing the Firebase project configuration.
5. Run the Chats live two-device acceptance test in `CHAT-POST-DEPLOY-TEST.md`.
6. Review all remaining live checks and limitations in `KNOWN-LIMITATIONS.md`.

Do not change PayFast merchant settings or payment recipient details. Do not make Firestore public to bypass permission errors. No secrets belong in GitHub.
