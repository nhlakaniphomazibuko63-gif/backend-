NT Reel delete endpoint

The authenticated DELETE /api/reels/:reelId endpoint deletes the Reel document and its Cloudinary media when configured.
Ownership is checked against the signed-in phone account; Firebase UID is only a fallback for legacy records with no phone identity. A shared Firebase UID cannot authorize deletion across distinct phone accounts.

Deploy the complete backend folder to the Render-connected production branch. Verify /api/version returns notifications-v1+reel-delete-v1.
