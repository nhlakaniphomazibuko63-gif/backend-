# NT Technologies — Known Limitations and Required Live Checks

## Confirmed code/test status

- Chats: **Code-fixed; needs live two-device test after deployment.** The user will run `CHAT-POST-DEPLOY-TEST.md`.
- Backend JavaScript syntax check: passed.
- Frontend inline JavaScript syntax check: passed for all 17 inline scripts.
- Automated Node tests: passed (18/18 at the last recorded run).
- Firebase Storage references: none found in executable project files; uploads use Cloudinary.
- Firestore rules retain a default deny for unlisted documents.
- Existing PayFast payment modules and merchant configuration files were not modified.

## Not tested live in this environment

1. **Firebase Emulator:** not installed/configured, so Firestore rules have not been executed in the Emulator. Static review is not a substitute for Emulator validation.
2. **Chats multi-device:** no two authenticated user sessions/devices were available. Favourite persistence and cross-device Unread synchronisation still require the user-run acceptance test after deployment.
3. **WebRTC calls:** two-account voice/video call tests were not run. The current peer connection configuration uses public STUN servers and has no configured TURN relay; some carrier/NAT/firewall networks may prevent calls from connecting reliably.
4. **Cloudinary:** upload flows and endpoint code were syntax/static checked, but real authenticated image/video/document uploads were not performed. The existing unsigned upload preset and cloud configuration must remain valid.
5. **PayFast:** no live or sandbox transaction was initiated. Unlock, rent, boost, subscriptions, and wallet payments must be checked in the intended PayFast environment after deployment. Existing merchant details were deliberately preserved.
6. **Browser end-to-end testing:** Playwright, Puppeteer, and jsdom are not installed in this environment. No interactive browser/device UI test was run.
7. **Firebase Rules deployment:** the supplied rules are not automatically published by this ZIP. Follow `FIRESTORE-RULES-DEPLOY-CHECKLIST.md` separately.
8. **Deployment:** no GitHub push, Render deploy, Firebase publish, Vercel deploy, or external account change was performed.
9. **Phase 3 Reels/Stories source:** the previously identified Phase 3 source remains missing. This project retains and repairs the Reels implementation present in the selected base; it does not invent the missing Phase 3 Stories work.
10. **Live Location background behaviour:** continuous location updates require the NT page to remain open and active. Locking the phone, backgrounding the browser, or browser sleep may pause updates; this is not a native background-location service.
11. **Reels automatic refresh:** refresh runs only while the app is visible and Reels is the active screen. It avoids replacing a currently playing video or interrupting a scrolled feed; in those cases refresh is deferred.

## Deployment order

1. Deploy the backend through the existing GitHub → Render connection.
2. Publish the complete Firestore rules file separately.
3. Deploy the frontend through its existing hosting workflow, if the frontend is hosted separately from the Render backend.
4. Complete the live checks above before treating the release as fully production-verified.
