# NT v15.6 deployment

Deploy this backend before the v15.6 frontend. The profile cleanup request is now awaited for the profile refresh path and the frontend refreshes the active profile list after cleanup completes. Profile viewer interactions update locally first and reconcile with authenticated backend requests.

No Firestore manual script is required. Cleanup runs through POST /api/profile/maintenance/cleanup-profile when the signed-in user's own profile opens.
