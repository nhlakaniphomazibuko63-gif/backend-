# NT HOTFIX 5 — six live acceptance tests

These tests must be run after backend deployment and frontend deployment. Passing syntax checks does not pass these runtime tests.

1. **Persistent drafts:** Sign in, open Profile → Drafts, create a draft, edit it, reload the browser, reopen Drafts, verify the same text remains, then publish and confirm one Reel exists and the draft shows as published. Delete a second test draft.
2. **Collections:** Open Profile → Collections, create a uniquely named collection, add an existing visible Reel ID, reopen the collection, verify the Reel appears, remove it, verify it disappears, then delete the collection and reopen Collections to verify it is gone.
3. **Sound:** Open the Reel composer → Add sound / Music. Preview an actual audio URL and confirm it plays. Select Use this sound, publish a test post using it, then confirm the sound appears in Profile → Sounds and can be selected again after reload.
4. **Cloudinary deletion:** Upload a disposable test video, publish it, delete it using the owner account, verify the backend returns success, verify the Reel disappears from the feed and Profile, and verify the Cloudinary asset is no longer retrievable. Do not use a valuable video for this test.
5. **Like / Unlike / Save / Repost:** On a visible Reel, like then unlike, save then unsave, and repost then remove repost. After each operation, reload the browser and verify the feed state and Profile → Liked / Saved / Repost lists agree. Verify the relevant counters return to their original values.
6. **Profile navigation / Back:** From Profile open the drawer, open an option, return to the drawer, return to Profile using the on-screen arrow, repeat and use the physical phone Back button at each step. Confirm it closes one layer at a time and never exits Profile unexpectedly.

Record the account used, Reel IDs, timestamps, screenshots, and observed backend responses for each test. Do not declare release readiness until all six pass on the live environment.
