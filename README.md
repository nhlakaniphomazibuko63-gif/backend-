# NT Technologies — Complete Project Repair

This is the complete project based on the user's selected `NT-TECHNOLOGIES-MERGED-CONTINUOUS-LIVE-LOCATION-BUSINESS-BILLING-HOTFIX` ZIP. It includes the frontend, full backend, Firestore rules, Live Location module, and deployment/test documentation.

## Local checks

From `backend/`:

```bash
npm ci
npm run check
npm test
```

Open `index.html` using the existing frontend hosting/development workflow. Do not change the existing Firebase project configuration or phone + PIN login flow.

## Release status

- Chats: code-fixed; needs the user's live two-device test after deployment.
- Moments: authenticated API publishing, privacy, reactions, viewer records, mute/report, and Cloudinary media flow retained.
- Groups: authenticated backend routes for group creation, membership, messages, settings, read receipts, and live updates. Group-to-chat forwarding now writes the two chat participants.
- Calls: caller/callee participant-only Firestore rules, including isolated history clearing; real two-account call test still required.
- Business: 30-day one-time trial and separate R199 unlock / R99 rent / optional boost rules retained.
- Drawer: profile menu actions and existing account/payment tools retained.
- Reels: feed and publishing use authenticated backend routes; protected engagement writes use backend endpoints; visibility-aware automatic refresh added.

## Deployment

No deployment was performed. Follow `RENDER-DEPLOY-CHECKLIST.md` and `FIRESTORE-RULES-DEPLOY-CHECKLIST.md` separately. Then run `CHAT-POST-DEPLOY-TEST.md` and review `KNOWN-LIMITATIONS.md`.

## Protected components

Existing PayFast payment modules, PayFast merchant details, wallet ledger, Vault, Withdraw, and Owner Analytics were not modified. Firebase Storage was not reintroduced; media uploads use Cloudinary.
