# NT Technologies — complete Render API backend

This is a Node.js/Express REST backend intended for deployment as a Render Web Service. It targets the existing Firebase project `n-technologies-d88d0` and the existing default Firestore database. It does not create another Firebase project or database, and it does not use Firebase Storage.

## Included source files

- `server.js` — Express server, middleware, route mounting and error handling.
- `package.json` — dependencies and npm scripts.
- `.env.example` — all environment variables (no real secrets).
- `src/lib/firebase.js` — Firebase Admin initialization.
- `src/lib/auth.js` — Firebase ID-token verification middleware.
- `src/lib/http.js` — common validation and error helpers.
- `src/lib/payfast.js` — PayFast signatures and ITN validation.
- `src/routes/auth.js` — phone/PIN login bridge, sign-up, recovery PIN reset and recovery-code rotation.
- `src/routes/payments.js` — PayFast production checkout creation.
- `src/routes/social.js` — For You/Following feed, privacy filtering, follow/unfollow, likes, saves, shares and comments.
- `src/routes/social-gifts.js` — server-side gift catalog, wallet, gift transfer and owner earnings.
- `src/routes/live.js` — LiveKit room creation/join tokens, privacy checks, viewers, comments and end-live.
- `src/routes/reels.js` — server-side Reel creation and owner-only deletion including Cloudinary asset destruction.
- `firestore.rules` — restrictive rules draft. Do not deploy until the frontend is migrated and tested.
- `render.yaml` — Render Blueprint definition.

## Install locally

Requires Node.js 20 or newer.

```bash
cp .env.example .env
npm install
npm run check
npm start
```

The API listens on `PORT` (default 3000). Health check: `GET /health`.

## Render deployment

1. Put this folder in a private GitHub repository (do not commit `.env` or service-account keys).
2. In Render, choose **New → Web Service**, connect the repository, and set root directory to this backend folder if it is inside a larger repository.
3. Build command: `npm install`. Start command: `npm start`. Health check path: `/health`.
4. Add every variable from `.env.example` in Render's Environment page. Use the Render-generated HTTPS URL for `PUBLIC_API_URL`.
5. Set `APP_ORIGIN` to the exact app origin(s), comma-separated. For local testing include `http://localhost:5500`.
6. Configure PayFast production credentials only after merchant verification and approval. This code always uses the production PayFast host.
7. Add Firebase service account JSON as a Render secret environment variable. Generate it only from Firebase Console → Project settings → Service accounts for project `n-technologies-d88d0`. Never put it in HTML or Git.
8. Add Cloudinary API key/secret only to Render. Browser uploads remain unsigned to cloud `lryyirgk` with preset `neatalk_upload`; server credentials are used only for asset deletion.
9. Add LiveKit Cloud URL, API key and API secret as Render secrets. Never place the LiveKit API secret in the HTML.

## API routes

All protected routes require `Authorization: Bearer <Firebase ID token>`, obtained by calling `signInWithCustomToken` in the browser using the `token` returned from `/api/auth/login` or `/api/auth/signup`.

### Authentication

- `POST /api/auth/login` — `{ phone, pin }` → `{ token, phone, name }`.
- `POST /api/auth/signup` — `{ phone, pin, name, email?, recoveryCode }` → custom token.
- `POST /api/auth/forgot-pin` — `{ phone, recoveryCode, newPin }`.
- `POST /api/auth/recovery-code` — authenticated; returns a new recovery code once.

Phone number remains the Firestore `users/{phone}` document ID. Existing SHA-256 `pinHash` is supported. Legacy plaintext `pin` is accepted once and migrated to `pinHash` after successful login. This compatibility mode should be phased out; SHA-256 is not a modern password hashing algorithm. Before public production launch, migrate to Argon2id/scrypt with per-account salt and add stronger abuse controls.

### Reels and social

- `GET /api/reels/feed?mode=for-you` — latest public and permitted posts, privacy filtered on server.
- `GET /api/reels/feed?mode=following` — only followed creators.
- `POST /api/reels` — `{ type, title, media, privacy, cloudinaryPublicId? }`. For image/video, `media` must be the returned Cloudinary `secure_url` from cloud `lryyirgk`.
- `DELETE /api/reels/:reelId` — owner-only; attempts Cloudinary deletion before Firestore deletion.
- `PUT /api/follows/:targetPhone` — follow/unfollow toggle.
- `POST /api/reels/:reelId/like` — like/unlike toggle.
- `POST /api/reels/:reelId/save` — save/unsave toggle.
- `POST /api/reels/:reelId/share` — `{ channel? }`.
- `GET /api/reels/:reelId/comments` and `POST /api/reels/:reelId/comments` — `{ text }`.

Privacy values accepted: `public`, `followers`, `friends`, `private` (aliases `only_me` and `only-me` map to `private`). For You fetches recent `reels` without a privacy/date composite index and filters each item server-side. Following fetches the same source and filters to following edges.

### Gifts and wallet

- `GET /api/gifts/catalog`
- `GET /api/gifts/wallet`
- `POST /api/gifts/send` — `{ reelId, giftId }`.
- `GET /api/gifts/admin/earnings` — phone must be listed in `ADMIN_PHONES`.

Gift coin debit, creator 75% credit, platform 25% credit, gift document and wallet ledger entry are committed in one Firestore transaction. The initial catalogue maps Rose/Heart/Star/Diamond/Crown/Fire to fixed Rand values. Confirm these values and coin conversion before public launch. This backend does not perform creator cash-outs.


### Gift revenue split (implemented in `src/routes/social-gifts.js`)

For each gift, integer cents are split as `creatorCents = Math.round(gift.valueCents * 0.75)` and `platformCents = gift.valueCents - creatorCents`. In one Firestore transaction, only `creatorCents` is added to `users/{creatorPhone}.creatorEarningsCents`; `platformCents` is added to `platformAccounts/nt_owner.platformEarningsCents`. Amounts are rounded to the nearest cent because South African Rand cannot represent fractions of a cent; the platform receives the remainder so the two amounts always equal the gift value. Both portions are also recorded on the reel gift document and in `walletLedger`. The creator-facing wallet endpoint does not return platform earnings; `/admin/earnings` is admin-only.

### PayFast

- `POST /api/payments/payfast/checkout` — `{ amountRand }` returns `checkoutUrl`, `fields`, `paymentId` and coins. Client must submit the returned fields as an HTML form POST to the returned checkout URL.
- `POST /api/payments/payfast/itn` — public PayFast ITN callback. Signature and PayFast server validation are checked; payment amount/status are compared; payment is idempotently credited once.

The production ITN callback must be reachable from the public internet. PayFast merchant settings must use the exact Render HTTPS notify URL: `https://YOUR-RENDER-SERVICE.onrender.com/api/payments/payfast/itn`.

### LiveKit

- `POST /api/live/start` — `{ title, privacy }` creates a Live record in `reels` and returns host token/room details.
- `POST /api/live/:liveId/token` — validates public/followers/friends privacy and returns viewer/host token.
- `DELETE /api/live/:liveId/viewer` — removes viewer presence.
- `POST /api/live/:liveId/end` — host-only end.
- `GET /api/live/:liveId/comments` and `POST /api/live/:liveId/comments` — live comments.

This backend issues LiveKit tokens; a LiveKit Cloud project must exist and the URL/key/secret must be configured. The browser still needs the LiveKit client SDK and must publish/subscribe tracks using these tokens.

## Firestore collections preserved / used

Existing `users`, `chats`, `moments` are not renamed or deleted. This API uses `users/{phone}` and `reels/{reelId}` plus subcollections `following`, `followers`, `contacts`, `likes`, `saves`, `shares`, `comments`, `gifts`, `viewers`, `liveComments`. It creates `coinPayments`, `walletLedger`, and `platformAccounts/nt_owner` for payments and accounting.

## IMPORTANT: frontend integration is a separate required step

The existing `NT-Technologies-PRODUCTION-INTEGRATED.html` from the prior iteration calls Firebase callable Functions (for example `httpsCallable('loginWithPhonePin')`, `sendGift`, `createLiveKitToken`). This Render backend exposes REST endpoints, not Firebase callable Functions. The HTML must be changed to call this Render API, then call Firebase `signInWithCustomToken` with the returned token and attach the Firebase ID token as a Bearer header to protected requests. Until that client migration is complete, this API is not a drop-in replacement for the callable-function integration.

Do not deploy the restrictive `firestore.rules` file until the HTML has been migrated away from direct client writes for reels, likes, saves, comments, gifts, following, viewers and wallets. This API uses Firebase Admin, which bypasses Firestore Rules. The rules are included as a reviewed starting point, not a deployed change.

## Production readiness limitations

This is a complete backend starter with real server-side operations, but it is not yet independently audited or verified against the live Firebase/PayFast/LiveKit accounts. Before handling real money: add distributed rate limiting, PIN hashing migration to Argon2id/scrypt, payment refund/chargeback handling, payout/KYC/tax workflow, owner admin authorization policy, monitoring/alerts, backups, and independent security review. Do not store real PayFast or LiveKit secrets in source code.


## Local production PayFast configuration (real payments)

This local code is production-only: it posts checkout forms to `https://www.payfast.co.za/eng/process` and validates ITNs against `https://www.payfast.co.za/eng/query/validate`. There is no sandbox environment switch.

Put the real credentials only in the backend `.env` file (never in HTML or source control): `PAYFAST_MERCHANT_ID`, `PAYFAST_MERCHANT_KEY`, and `PAYFAST_PASSPHRASE`. For local testing, `PUBLIC_API_URL` must be a temporary publicly reachable HTTPS tunnel URL pointing to this local backend, so PayFast can deliver ITNs. Set `APP_ORIGIN=http://127.0.0.1:5500,http://localhost:5500` for Live Server. Do not run a real-money payment until the merchant account and business model are approved.
