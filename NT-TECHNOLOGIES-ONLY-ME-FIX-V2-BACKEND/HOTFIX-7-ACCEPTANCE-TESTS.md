# NT HOTFIX 7 — acceptance checklist

Run these against the deployed backend and the matching frontend. Static checks are not a substitute for the live authenticated tests below.

1. **Saved videos:** sign into account A, open a public video posted by account B, save it, open A's profile → Saved. Confirm the saved tile displays a video frame/thumbnail, opens the correct Reel, and remains after reload. Also confirm the request to `/api/profile/interactions/savedReels` returns A's saved items.
2. **Following / Followers back:** open profile → Following, then press the on-screen back arrow. Confirm the full-screen list closes directly to the profile and no secondary popup is visible. Repeat for Followers and use the device/browser Back action.
3. **Owner handle:** on the phone logged into `0634557784`, open the owner's own profile and confirm `@ntowner`. From another account, open the same profile and confirm `@ntuser`. Confirm another account's own profile remains `@ntuser`.
4. **Likes grid:** tap Likes in profile statistics and confirm the profile stays open, the Liked tab is selected, and liked Reels appear as a grid. Tap a tile and confirm it opens that Reel. Back returns to the profile grid.
5. **Laptop Posts grid:** open Posts on a laptop/desktop viewport (>=700px). Confirm the profile is full-width and the grid expands across the available width, not a phone-width column.
6. **NT Menu nested back:** open the NT Menu, enter Settings, Privacy, Vault, Withdraw, Studio, Boost and Business Page. For every option, press its Back arrow and confirm it returns to the NT Menu list. On the list, press Back or X and confirm the drawer closes.
7. **Menu actions:** test Edit Profile (name, bio, photo, save), Settings (Privacy, Notifications, Account), NT Insights, Settle Earnings, Wallet balance/history, Withdraw, Business Page/Selar flow, Creator/Artists, Subscriptions, LIVE, Help/Support, Log Out confirmation, NT Activity, Offline Videos, NT Code/QR, Studio, Boost and NT Admin. Confirm admin/owner APIs reject non-authorized accounts.
8. **Hide Live:** confirm the large Online Status purchase box is absent from the bottom of the drawer. Open Hide Live - R20 and confirm the unlock/restore controls are available there. For the owner account, confirm the owner entitlement is already unlocked and can toggle visibility.
9. **Reels action column:** on a short and a tall mobile viewport, confirm Like, Comment, Share, Repost, Gift, More and owner-only actions remain visible, compact, and do not overlap Search/top navigation.

## Automated checks

- `npm run check`
- `node --check` for each inline script extracted from the final HTML
- Verify Firestore rules are byte-identical to the HOTFIX 6 source.
- Verify `payments.js`, `payfast.js`, wallet, withdraw and owner-analytics backend files are byte-identical to HOTFIX 6.

A successful static check does not mean the live acceptance tests have passed. Mark READY TO DEPLOY only after all nine acceptance groups are verified in a real authenticated browser/device session.
