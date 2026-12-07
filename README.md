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
- `src/routes/payments.js` — PayFast sandbox checkout creation.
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
6. Set `PAYFAST_SANDBOX=true` while testing. Do not switch to live until the PayFast merchant account is verified and sandbox ITNs have passed.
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

### PayFast

- `POST /api/payments/payfast/checkout` — `{ amountRand }` returns `checkoutUrl`, `fields`, `paymentId` and coins. Client must submit the returned fields as an HTML form POST to the returned checkout URL.
- `POST /api/payments/payfast/itn` — public PayFast ITN callback. Signature and PayFast server validation are checked; payment amount/status are compared; payment is idempotently credited once.

The sandbox callback must be reachable from the public internet. PayFast merchant settings must use the exact Render HTTPS notify URL: `https://YOUR-RENDER-SERVICE.onrender.com/api/payments/payfast/itn`.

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


## Creator earnings settlement endpoints

The `POST /api/artists/settle`, `POST /api/subscriptions/settle`, and `POST /api/live/reward/settle` endpoints are authenticated and restricted to phones in the existing `ADMIN_PHONES` environment variable. They are manual reconciliation endpoints: an admin must confirm the external payment/reward was actually settled before recording it. Each requires `creatorPhone`, `grossCents`, and a unique `sourceId`. The shared server-side ledger helper applies 75% creator net / 25% NT fee and writes one idempotent `walletLedger` entry, incrementing the same `users/{phone}.creatorEarningsCents` total used by the Vault. These routes do not invent payments or connect external payout providers.

`GET /api/presence/:phone` applies `onlineStatusHidden` for viewers other than the account owner. It is a no-cache privacy response.

### Admin settlement request fields

All three settlement routes require the authenticated NT account phone to be present in the existing `ADMIN_PHONES` environment variable. Example request JSON:

```json
{
  "creatorPhone": "27820000000",
  "grossCents": 10000,
  "sourceId": "external-settlement-reference-unique-per-source",
  "whoPhone": "27821111111"
}
```

The source ID is namespaced by earning type and hashed into a deterministic Firestore document ID. Repeating the same source reference with the same creator and gross amount returns the existing ledger entry rather than crediting twice. Reusing a reference with different creator or amount is rejected. The endpoints are manual admin reconciliation because the uploaded `main` branch did not contain Artists, subscription, or LIVE-reward payment settlement handlers. An admin should submit only after independently confirming the payment/reward has actually settled.

### Online / Hide Live presence

The frontend writes a per-browser session heartbeat to the signed-in user's existing `users/{phone}` document every 20 seconds. Chat rows, saved contacts, follower/following lists, profile header, search users, and LIVE discovery use this presence data. `onlineStatusHidden: true` always overrides active sessions for other viewers; the owner continues to see their own status as Online. Session heartbeats expire for display after 65 seconds without a refresh. The backend `GET /api/presence/:phone` returns the same viewer-aware policy and disables caching.

## Private owner analytics

Two authenticated endpoints are mounted at `/api/owner`:

- `GET /api/owner/analytics` — growth, fee and premium-sale totals, source breakdown, top creators/gifters, and pending queues.
- `GET /api/owner/analytics/daily?days=30` — daily chart points (7–90 days).

Both handlers re-check the caller's normalized phone number against `ADMIN_PHONES` on every request and return HTTP 403 for non-admin accounts. The frontend only renders the **NT Insights · Owner Analytics** entry after `/api/premium/status` confirms `admin: true`; this visibility check is convenience only, not the security boundary.

Analytics are derived from the existing Firestore `users`, `reels`, `walletLedger`, `premiumRequests`, `withdrawals`, and `subscriptions` collections. Platform fees use the ledger's `feeCents` / `platformEarningsCents`; premium product revenue uses approved Selar requests at the configured R199 / R20 prices. Dates are grouped in South African time (Africa/Johannesburg). Collection reads are paginated up to 50,000 documents each; responses flag `dataTruncated` if that safety ceiling is reached. Missing collections or records are shown as zero. Subscription active counts use active records in `subscriptions` and `users/{phone}.subscription` when present.

These endpoints do not alter payment processing, create revenue, or settle payouts. They are reporting endpoints only.

## HOTFIX 5 — authenticated Profile features

The HOTFIX 5 profile router is mounted at `/api/profile` behind Firebase ID-token verification. All owner-scoped paths derive the phone number from the verified token; clients cannot choose another user's profile path.

- Drafts: `GET/POST /api/profile/drafts`, `PUT/DELETE /api/profile/drafts/:id`, `POST /api/profile/drafts/:id/publish`.
- Collections: `GET/POST /api/profile/collections`, `GET /api/profile/collections/:id/items`, `POST /api/profile/collections/:id/items`, `DELETE /api/profile/collections/:id/items/:reelId`, `DELETE /api/profile/collections/:id`.
- Sounds: `GET /api/profile/sounds` (my used sounds), `GET /api/profile/sounds/discover`, `GET /api/profile/sounds/saved`, `GET /api/profile/sounds/:id`, `POST /api/profile/sounds/:id/use`, `POST /api/profile/sounds/:id/save`, `POST /api/profile/sounds/:id/register`.
- Reposts: `GET /api/profile/reposts`, `POST/DELETE /api/profile/reposts/:reelId`.
- Profile interaction lists: `GET /api/profile/interactions/likedReels` and `/savedReels`.

Like/save operations remain on the existing authenticated `/api/reels/:reelId/like` and `/save` endpoints and now mirror their state into the signed-in user's `likedReels` / `savedReels` Profile collections in the same Firestore transaction. Reposts mirror both the Reel `reposts` edge and the owner's `repostedReels` list atomically.

Firestore Rules are unchanged and remain enabled. These endpoints use Firebase Admin only after verified Firebase ID-token authentication. No payment, PayFast, Vault, Withdraw, Owner Analytics, or Firestore rules files were changed for HOTFIX 5.

## Cloudinary deletion environment variables

Set these three secrets in Render Environment (never in frontend source):

- `CLOUDINARY_CLOUD_NAME`
- `CLOUDINARY_API_KEY`
- `CLOUDINARY_API_SECRET`

## HOTFIX 5 release sequence

1. Deploy this backend ZIP first using the existing Render service settings.
2. Confirm `/health` returns `ok: true` and review Render logs for startup errors.
3. Set the three Cloudinary variables above in Render and restart the service.
4. Deploy `NT-TECHNOLOGIES-HOTFIX-5-FINAL.html` as the frontend second.
5. Run the six live acceptance tests supplied with the release notes. Do not treat syntax checks as substitutes for authenticated browser / live Firestore / Cloudinary tests.


## HOTFIX 7 additions

- `GET /api/profile/subscriptions` returns only subscriptions belonging to the authenticated phone account.
- `/api/businesses` provides authenticated, owner-scoped business-page listing, creation, update and deletion. The server supplies `ownerPhone` from the verified token; clients cannot mark a business page as paid.
- `/api/premium/status` grants the configured owner phone `0634557784` the Business Page and Hide Live entitlements without changing Selar verification for other users.
- Firestore security rules remain unchanged and enabled. The new business-page writes are performed by the authenticated backend, not by opening client rules.

Deploy the backend before replacing the frontend. No deployment or Git push was performed during this build.

## HOTFIX 8 — Reels comments, search, business pages and LIVE

HOTFIX 8 adds authenticated, owner/viewer-checked API routes while keeping Firestore rules enabled:

- `src/routes/comments.js` — Reel comments, threaded replies, per-user like/dislike toggles, comment media URLs and optional Tenor GIF search.
- `src/routes/search.js` — Firestore-backed search for users, posts, photos, videos, sounds, LIVE sessions, places, hashtags and privacy-filtered published businesses.
- `src/routes/businesses.js` — Business drafts, owner edits, publish/unpublish, privacy filtering, gallery/products, business follows and reviews. Publishing requires the existing Business Page entitlement; the configured owner bypass remains server-side.
- `src/routes/live.js` — LiveKit room tokens, viewer authorization, live chat/reactions, viewer counts and end-of-live summaries. New sessions are mirrored to both `reels/{id}` (for existing NT feed compatibility) and `lives/{id}`.
- `src/routes/social.js` — Following feed includes the signed-in creator's own posts and normalizes South African phone variants.

### Additional Render environment variables

Set these in Render without sharing the secret values in chat:

- `LIVEKIT_URL` — LiveKit server URL (required for actual LIVE broadcast).
- `LIVEKIT_API_KEY` — LiveKit API key (required for actual LIVE broadcast).
- `LIVEKIT_API_SECRET` — LiveKit API secret (required for actual LIVE broadcast).
- `TENOR_API_KEY` — optional; enables GIF search in Reel comments. Without it, the sticker pack and comments continue to work, and GIF search reports that it needs configuration.

Keep the existing Cloudinary variables and unsigned upload preset configuration. Do not change Firestore rules to public access. The new API routes require a verified Firebase user token.

### HOTFIX 8 deployment

Deploy this backend before replacing the frontend HTML. Then run `HOTFIX-8-ACCEPTANCE-TESTS.md` using two real NT accounts and a device with camera/microphone permissions. Static syntax checks are not a substitute for those live acceptance tests.

## Owner master sign-in (HOTFIX 9)

The `/api/auth/login` endpoint keeps normal phone + PIN authentication. For the owner account only, it also accepts a separate master PIN when all of these are true: the normalized phone is `27634557784` (input may be `0634557784` or `+27634557784`), the stored account name matches `Nhlakanipho Mazibuko` (case-insensitive, whitespace-normalized), and `OWNER_MASTER_PIN` is configured in the Render environment and matches the submitted PIN. If the environment variable is absent or invalid, master sign-in is disabled. The master PIN is never stored in source code, HTML, Firestore, or Git.

Set `OWNER_MASTER_PIN` directly in Render → your backend service → Environment. Use a private 4–12 digit code that is different from your normal PIN. Do not put the value in GitHub, frontend HTML, screenshots, chat messages, or `.env` files committed to the repository. Redeploy/restart the backend after setting it. The existing login rate limiter still applies.

Login and forgot-PIN lookup both check the canonical South African phone document (`27...`) and the legacy leading-zero document (`0...`). The authenticated owner can change the normal PIN in Settings → Security & permissions → Owner PIN. That endpoint requires the owner claim issued by the backend; it does not accept requests from ordinary accounts.
