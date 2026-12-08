# NT TECHNOLOGIES — Hotfix 27 Full Complete Project

Full project based on Hotfix 26, with Reels-screen-only fixes in Hotfix 27. Frontend: `index.html`. Complete Render backend: `backend/`.

See `HOTFIX-27-REELS-SCREEN-ONLY.md` for exact changes, preservation checks and test limitations.

## Validation

From `backend/` run:

```bash
npm run check
npm test
```

No deployment has been performed. Chats, PayFast configuration, Vault, Withdraw, Owner Analytics and Hotfix 26 LIVE/Fan Club routes were not changed.

## Hotfix 28 — Reels Template rendering

Hotfix 28 adds real client-side video template rendering (Classic, Cinematic, Neon, Minimal) before Cloudinary upload, and authenticated backend validation/storage of rendered-template metadata. See `HOTFIX-28-REELS-TEMPLATE-RENDERING.md` for implementation details, browser support, validation results, and known limitations. This update is local and has NOT been deployed.
