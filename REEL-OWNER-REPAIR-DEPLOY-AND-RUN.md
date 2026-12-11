# NT Technologies — Old Reel Owner Repair

## What this update adds

- `GET /api/owner/reel-owner-repair/preview` lists existing Reels and shows the current owner plus any reliable historical creator metadata.
- `POST /api/owner/reel-owner-repair/apply` repairs ownership fields only. It never deletes Reel documents or Cloudinary media.
- Only the verified owner account `27634557784` with the Firebase `owner` claim can use these endpoints.
- Account A is `27634557784` (national format `0634557784`). Account B is `27640439169` (national format `0640439169`). These are two separate accounts.
- A Reel whose title/text contains `uMQONDO` is classified as Account B, based on the owner's explicit identification. Other Reels are classified automatically only when immutable creator metadata identifies exactly one of these accounts. Conflicting/unknown records require a manual selection in the HTML repair screen.

## Deploy

1. Replace the backend repository contents with this complete ZIP's `backend--main` project contents (preserve the existing Render service and environment variables).
2. Push to the production backend GitHub repository/branch connected to Render.
3. Wait for Render to finish deploying.
4. Verify `GET https://backend-jhyd.onrender.com/api/version` returns `notifications-v1+reel-owner-repair-v1`.

## Run the one-time repair

1. Open the supplied complete HTML file in VS Code Live Server and sign in as the owner account `0634557784`.
2. Open **Settings → Security & permissions**.
3. In the owner-only **Repair old Reel owners** panel, click **Preview old Reels**.
4. Review each row. `uMQONDO` posts are suggested for Account B. For every row marked Unknown or Conflict, choose the original account using the dropdown. Leave no row selected unless you know who originally posted it.
5. Click **Apply owner repairs** and confirm. The backend applies high-confidence creator metadata plus the manual choices.
6. The result reports moved, already-correct, and unresolved counts. Unknown/conflicting items without a selection remain unchanged; no videos or media are deleted.
7. Refresh Account A and Account B profiles and confirm ownership.

The repair is safe to run again: records already assigned to the selected owner are counted as unchanged. Each repaired Reel receives an `ownerRepairV1` audit record.

## Important data limitation

If the earlier faulty release overwrote every creator field on a Reel, the original owner cannot be reconstructed from the current owner field alone. The preview deliberately does not guess. Use the manual dropdown for those records, based on your knowledge of which account posted each video.
