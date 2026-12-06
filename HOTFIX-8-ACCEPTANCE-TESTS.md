# NT HOTFIX 8 — Live Acceptance Test Checklist

Run these tests after deploying the HOTFIX 8 backend first and replacing the frontend second. Use two real NT accounts (owner/test account and a separate friend/stranger account). Do not mark a test passed based only on static code checks.

## A. Reels comments
1. Open a real video and open Comments. Confirm the dark bottom sheet, video-search header, comment count and sort control appear.
2. Post a text comment. Confirm avatar, username, text, time and Reply appear, and the count updates without refreshing.
3. Like a comment twice. Confirm the first tap increments/fills and the second tap unlikes/decrements. Repeat with Dislike.
4. Reply to a comment, expand View replies, and confirm the reply remains under its parent after reload.
5. Attach a gallery image, post a sticker from the 16-item sticker pack, and verify image/sticker URLs and metadata persist in the matching `reels/{videoId}/comments` documents.
6. Search for a GIF after setting `TENOR_API_KEY`. If the key is not configured, confirm the UI displays the configuration message rather than crashing.
7. Tap the comment search header and a blue word in a comment. Confirm Search opens with the expected query and results.

## B. Search
8. Search a real caption, username, hashtag, sound, place and business. Test Top, Videos, Users, Photos, Sounds, LIVE, Places and Hashtags individually.
9. Confirm Users Follow/Following toggles actually change follow state; tapping a user opens their profile.
10. Confirm video cards open the video in Reels; Photos shows only image/carousel results; LIVE opens a currently live viewer.
11. Search a term with no matching records. Confirm the tabs remain usable and the page shows `No results for ...` without a blank screen or crash.
12. Search a photo post using Search this image. Confirm the Photos results are shown, and if none exist the UI shows the no-similar-images message plus regular caption results.

## C. Following feed
13. From account A, follow account B. Publish a new post from B. From A, open Following and confirm B's post appears immediately after refresh.
14. Confirm A's own posts also appear in Following, newest first.
15. Repeat using account phone records in both `0...` and `27...` formats. Test pull-to-refresh.
16. With no followed accounts and no own posts, confirm the empty state includes Find people to follow.

## D. Reels tabs and player
17. Confirm the tabs are LIVE | Businesses | Following | For You. Confirm the blue Post button appears only on For You.
18. On a video with a different aspect ratio, toggle Fit/Fill. Confirm it does not pause playback or hide tabs/actions and the toast changes between Fullscreen and Original size.
19. Confirm Search this image appears on photo/carousel posts only, never on videos.
20. Confirm no floating blue Download button appears on the video. Confirm Download/Save offline exists only in the ... actions and Share sheet for video posts.
21. Confirm the Story v pill remains small; tapping it opens real Firestore stories and a story viewer.
22. On a laptop/desktop viewport, open Profile > Posts and confirm the grid uses the full available width rather than the phone-width layout.

## E. Business Page and discovery
23. Create a Business Page draft with cover/logo, name, category, bio, contact details, location/hours, website, price range, gallery and a product/service. Save Draft. Confirm it is visible to its owner but not other accounts.
24. Set privacy to Friends and publish. Confirm a mutual friend can see it and a stranger cannot. Repeat Contacts, Friends except, Only me and Everyone.
25. Confirm publish asks for confirmation and requires the existing Business Page entitlement (owner bypass remains server-side). Unpublish and confirm it disappears from discovery/search.
26. Confirm the Reels Businesses tab has no Publish button, shows published business cards, and Follow/View Page/Call/WhatsApp work.
27. Test Recommended, Near me (with location permission and business coordinates), Top Rated and Newest sorting.
28. Search a known business such as KFC. Confirm the exact match and related businesses from the same category/location appear; each opens its own Business Page.
29. Submit a star rating and review comment. Confirm rating and review count update from Firestore.

## F. LIVE
30. Set `LIVEKIT_URL`, `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET` in Render. Grant camera/microphone permissions on the host device.
31. From a non-Reels screen, tap the centre + LIVE button. Test Camera, Create and LIVE.
32. Open Go LIVE setup. Test front camera preview, Flip, Beautify sliders, Effects, Settings, Boards, Service+, Fan Club, Interact, Share, Promote/Get leads, Rewards, Leaderboard and Home.
33. Set a title, goal, mode and privacy, then Go LIVE. Confirm a live document exists at `lives/{id}` and the compatible feed document exists at `reels/{id}`.
34. From account B, open Reels > LIVE. Confirm the broadcast appears only when B is allowed by privacy/who-can-join. Join it, comment, tap hearts, share and send a gift when gifts are enabled.
35. Confirm viewer count and likes update. Disable comments/gifts in setup and confirm the backend rejects those actions.
36. End the broadcast as host. Confirm status becomes ended and the summary includes duration, peak viewers, likes, gifts and new followers.

## G. Previous HOTFIX preservation and security
37. Confirm Saved videos still load, owner handle remains `@ntowner` only for the owner viewing their own profile, and other viewers see `@ntuser`.
38. Confirm Likes remains a grid inside Profile; Following/Followers Back returns to Profile; nested NT Menu Back returns to the drawer list; drawer Back/X closes only from the drawer list.
39. Confirm the Online Status purchase box is hidden in the drawer and appears only inside Hide Live - R20.
40. Confirm Owner Analytics and Admin remain owner-only. Confirm Wallet, Withdraw, payments and PayFast behavior remain unchanged.
41. Confirm Firestore rules remain enabled and unauthenticated API requests are rejected. Do not make Firestore public to fix a test.

## Current verification status

- Backend Node syntax checks: run during build.
- Frontend inline-script syntax checks: run during build.
- Live Firebase/Render/Cloudinary/LiveKit/GIF-provider tests: pending until deployed and exercised with real accounts/devices.
