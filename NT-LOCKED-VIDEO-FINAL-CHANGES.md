# NT Locked Video Purchases — Final Change Set

## Scope
- Removed the NT Studio and subscription route surfaces from the active backend.
- Added one-time, per-Reel locked video metadata (`lockedVideo`, price in cents, creator Selar email, owner phone) to the existing Reel create route.
- Locked Reel feed responses hide all media URLs until that exact buyer has a verified unlock. Creator Selar email is stored in a private user subcollection, not on the public Reel document.
- Firestore rules block direct reads of locked Reel documents by non-owners until their individual unlock is verified; buyer unlock history and creator email settings are private to the account.
- Added authenticated endpoints:
  - `POST /api/locked-video-payments/:reelId/checkout`
  - `GET /api/locked-video-payments/unlocked`
  - `GET /api/locked-video-payments/creator/locked-videos`
- Added public PayFast ITN endpoint `POST /api/locked-video-payments/payfast/itn`. It validates the PayFast ITN using the existing PayFast library, checks the amount and buyer/video reference, and creates a permanent unlock for only that video and buyer.
- Verified purchases are stored in `users/{buyerPhone}/reelVideoUnlocks/{reelId}` and `reelVideoUnlocks`, and creator earnings are recorded through the existing wallet-ledger helper.
- Existing `src/lib/payfast.js`, `src/routes/live.js`, and `src/routes/calls.js` were not edited.

## Payment routing note
The supplied Selar product codes are fixed-price products and cannot represent every possible R10–R500 video price or automatically route proceeds to an arbitrary creator based only on an email address. This implementation uses the existing PayFast merchant checkout when configured; the verified sale credits the creator's NT wallet ledger. The creator Selar email is stored privately with the Reel as requested, but it is not a Selar payout-routing mechanism. No Selar sale is treated as proof of payment.

## Required deployment steps\n- Deploy the updated backend ZIP to the intended Render service.\n- Deploy the updated `firestore.rules` to the same Firebase project; without the rules update, direct Firestore access will not enforce the new locked-video rule.\n\n## Required Render configuration
The locked-video checkout uses the existing PayFast configuration:
- `PAYFAST_MERCHANT_ID`
- `PAYFAST_MERCHANT_KEY`
- `PAYFAST_PASSPHRASE`
- `PUBLIC_API_URL`
- Existing `PAYFAST_SANDBOX` selection

If these are missing, checkout returns a clear 503 error and the Reel remains locked.

## Validation performed
- `npm run check` passed.
- `npm test` reports zero test files in the supplied project archive (therefore no automated behavior tests ran).
- No production deployment, real Firestore transaction, PayFast sandbox/live checkout, or Selar payment was performed in this workspace.
