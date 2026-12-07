# NT Technologies — Continuous Live Location Hotfix

## Scope
This hotfix adds a private, continuous Live Location session to the previously merged full NT Technologies project. It does not include or invent Phase 3. The Phase 1 Reels/Stories frontend remains the newest supplied Reels/Stories source.

## Behaviour added
- A Live Location screen is opened from the existing profile drawer menu entry.
- The sender must have the existing `liveLocation` premium entitlement. The selected recipient can view a location shared directly with them without buying a separate entitlement. The existing Selar product remains R49 / $2.82 at `https://selar.com/799918z1j9`; this hotfix does not change the product, verification process, or entitlement approval logic.
- The sender chooses exactly one mutually saved NT contact and one duration: 15 minutes, 1 hour, or 8 hours.
- A backend-created session is limited to that sender and that one recipient. Public discovery and multi-recipient sharing are not implemented.
- GPS updates use the browser Geolocation API while the app page is active. Updates are written through authenticated backend endpoints.
- The recipient sees an incoming Live Location card and opens a Leaflet / OpenStreetMap map. An authenticated Server-Sent Events stream, backed by the server's Firestore real-time listener, updates the marker without manual refresh. The recipient's browser does not read the session document directly.
- The recipient sees a live update-age label. The sender sees “You are sharing live location”, the selected recipient, and a countdown.
- Stop clears the sender's geolocation watch and the backend deletes latitude, longitude, accuracy, heading, and speed from the session document. The recipient's authenticated event stream sends the stopped status immediately and the map removes the marker.
- The backend expires sessions on API access and with a server cleanup sweep every 10 seconds. Expiry clears the coordinate fields.
- Session data is delivered only through authenticated backend endpoints to the sender and selected recipient. Client writes are denied by the existing Firestore rules; session creation, location updates, stop, stream authorization and expiry are backend-only. Firestore rules are unchanged in this hotfix.

## Approved-contact rule
An approved recipient is a mutually saved NT contact: the sender has the recipient in `users/{senderPhone}/contacts`, and the recipient has the sender in `users/{recipientPhone}/contacts`. If either edge is missing, the backend rejects the session and does not create a visible session for that recipient.

## Files changed
1. `index.html` — changes the existing Live Location drawer action to open the new feature, loads `live-location.js`, exposes the existing API base for the stream client, and switches the API base to `http://localhost:3000` only when the frontend is served from localhost (hosted builds retain the existing Render API URL).
2. `live-location.js` — new frontend UI, GPS watch, sender controls, incoming-session list, countdown, and real-time map listener.
3. `backend/src/routes/live-location.js` — new authenticated API for mutual contacts, session creation, location updates, recipient reads, stop, and expiry.
4. `backend/server.js` — mounts the new authenticated route and adds the 10-second expiry worker.
5. `backend/firestore.rules` — unchanged. Session reads and writes are handled through the authenticated backend; client writes remain denied by the existing rules.
6. `backend/package.json` — adds syntax checking for the new route to the existing check script.
7. `README.md`, `MERGE-NOTES.md`, `PROJECT-MANIFEST.txt` — updated to document this hotfix and its limitations.
8. `LIVE-LOCATION-HOTFIX-CHANGES.md`, `LIVE-LOCATION-TEST-CHECKLIST.md` — added documentation.

## Protected files
The following were not edited by this hotfix: `backend/src/routes/payments.js`, `backend/src/lib/payfast.js`, `backend/src/lib/wallet-ledger.js`, `backend/src/routes/auth.js`, `backend/render.yaml`, Firebase configuration, PIN login logic, Owner Login logic, and all PayFast merchant settings/environment values. No bank details are requested or stored by this feature.

## Honest limitations
- Reliable updates require the NT app page to remain active. A locked phone, suspended browser tab, operating-system power management, lost GPS permission, or lost network can pause location updates. When the page becomes active again, the client requests a fresh position and sends it.
- If the app is closed or suspended, the friend may continue to see the last reported point until the session is stopped or expires. The map's “updated X seconds ago” label makes stale data visible. The server expiry sweep removes the location at expiry (normally within 10 seconds of the expiry time).
- This is a browser implementation, not a native background-location service. Reliable tracking while the phone is locked requires a native mobile application and platform background-location permissions.
- The map depends on internet access to load Leaflet and OpenStreetMap tiles. No map API key is used.
- A real two-account Firebase/Render test is required to verify contact edges, authenticated event-stream authorization, GPS permission, and live map updates. These cloud-connected tests were not run during ZIP creation.
- Phase 3 remains MISSING. No Phase 3 source or features were invented.
