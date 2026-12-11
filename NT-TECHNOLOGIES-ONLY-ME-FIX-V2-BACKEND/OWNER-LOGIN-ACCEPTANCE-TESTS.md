# NT Owner Login — Acceptance Tests

Run these against a staging deployment first. Do not share the master PIN with anyone.

1. **Master PIN disabled by default:** remove `OWNER_MASTER_PIN` from Render and restart the backend. Owner phone + wrong normal PIN must return `401 incorrect_pin`; no master login must succeed.
2. **Owner master login:** set a private 4–12 digit `OWNER_MASTER_PIN` in Render. Sign in with `0634557784` and that PIN. It must succeed only if the matching Firestore account document has the name `Nhlakanipho Mazibuko` (case/extra whitespace tolerant). The response should include `owner: true` and the Firebase token should carry the owner claim.
3. **Wrong identity rejected:** test the same master PIN with another phone, or with an account document whose name does not match. It must return `401 incorrect_pin`.
4. **Normal login preserved:** an ordinary account must still sign in with its existing phone + PIN. The owner account must also still accept its normal PIN.
5. **Both phone document formats:** with an account stored only at `users/0634557784`, login using either `0634557784` or `27634557784` must find it. Repeat for an account stored at `users/27634557784`.
6. **Forgot PIN lookup:** use the account's valid recovery code while entering either phone format. The endpoint must find the `0...` or `27...` document, update the PIN, and update duplicate phone-format documents consistently.
7. **Change normal owner PIN:** after owner master login, open Settings → Security & permissions. Owner PIN controls should appear. Save matching new PINs; the authenticated backend endpoint must return success. Log out and sign in with the new normal PIN.
8. **Ordinary account cannot change owner PIN:** sign in as a normal account and call `/api/auth/change-pin`; it must return `403 owner_only`.
9. **Master PIN is not exposed:** inspect the frontend HTML, Git repository, backend response bodies and logs. The master PIN value must appear nowhere; only `process.env.OWNER_MASTER_PIN` is used by the backend.

The code can be syntax-checked locally, but these tests require the deployed Render service and the real Firebase project.
