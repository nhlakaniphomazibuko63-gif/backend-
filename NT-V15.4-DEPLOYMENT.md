# NT v15.4 deployment

## Render environment variables
Set these in the existing NT backend Render service → Environment:
- `CLOUDINARY_CLOUD_NAME` = `lryyirgk` (the current NT Cloudinary cloud name)
- `CLOUDINARY_API_KEY` = the API Key from Cloudinary Console → Settings → API Keys
- `CLOUDINARY_API_SECRET` = the API Secret from the same Cloudinary API Keys page

Do not put the API Secret in the frontend, source control, or ChatGPT. Save the variables in Render and redeploy.

The frontend obtains a short-lived signed upload payload from the authenticated `POST /api/reels/upload-signature` route. Uploads are sent to Cloudinary using that signature and retry up to three times. The reel document is created only after Cloudinary returns a secure URL.

`POST /api/profile/maintenance/cleanup-profile` is already mounted under the authenticated profile router; v15.4 strengthens it to remove missing media references and Cloudinary assets that definitively return 404/410. Transient network failures do not delete posts. The frontend calls it when a profile opens.

`POST /api/reels/:reelId/save` toggles the authenticated user's saved edge and user-level `savedReels` reference. Collections remain a separate feature.

## Deploy order
1. Set the three Cloudinary variables in Render Environment and save.
2. Deploy the backend ZIP. Confirm `/health` and `/api/version` return successfully.
3. Replace the frontend HTML and hard refresh.
