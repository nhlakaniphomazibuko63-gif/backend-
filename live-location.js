/* NT Technologies — Continuous Live Location hotfix.
 * Uses the existing Firebase session + authenticated NT API. No payment or login code is modified.
 */
(() => {
  'use strict';
  const API = '/api/live-location';
  const $ = id => document.getElementById(id);
  const ctx = () => window.NTAYGetContext?.() || {};
  const phone = () => String(ctx().currentUser?.phone || ctx().currentUser?.phoneNumber || '').replace(/\D/g, '').replace(/^0/, '27');
  const api = (path, options) => window.NTApiRequest(path, options);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const dateMs = value => value?.toDate ? value.toDate().getTime() : (value ? new Date(value).getTime() : 0);
  let overlay = null, watchId = null, ownSession = null, ownExpiryTimer = null, incomingPoll = null, ageTimer = null, canShare = false;
  let map = null, marker = null, accuracyCircle = null, mapStreamController = null, mapReconnectTimer = null, mapSessionId = null, lastSentAt = 0, lastSentLat = null, lastSentLng = null;
  let leafLoading = null;

  function styles() {
    if ($('ntLiveLocationStyles')) return;
    const s = document.createElement('style'); s.id = 'ntLiveLocationStyles';
    s.textContent = `
      #ntLiveLocationRoot{position:fixed;inset:0;z-index:390000;background:#f3f8ff;color:#17212b;display:none;flex-direction:column;font-family:Arial,sans-serif}
      #ntLiveLocationRoot.open{display:flex}
      #ntLiveLocationRoot .ntl-head{height:58px;flex:0 0 58px;background:#fff;border-bottom:1px solid #e0e8f2;display:flex;align-items:center;gap:12px;padding:0 15px;box-sizing:border-box}
      #ntLiveLocationRoot .ntl-head button{border:0;background:transparent;font-size:25px;color:#17212b;padding:5px 9px}
      #ntLiveLocationRoot .ntl-head b{font-size:17px;flex:1}
      #ntLiveLocationRoot .ntl-body{padding:14px;overflow:auto;max-width:620px;width:100%;box-sizing:border-box;margin:0 auto}
      #ntLiveLocationRoot .ntl-card{background:#fff;border:1px solid #e0e8f2;border-radius:16px;padding:15px;margin-bottom:12px;box-shadow:0 3px 12px #16365b0b}
      #ntLiveLocationRoot .ntl-card h3{margin:0 0 8px;font-size:17px}
      #ntLiveLocationRoot .ntl-muted{color:#65758a;font-size:13px;line-height:1.45}
      #ntLiveLocationRoot label{display:block;font-size:13px;font-weight:700;margin:12px 0 5px}
      #ntLiveLocationRoot select{width:100%;box-sizing:border-box;border:1px solid #ccd8e7;border-radius:10px;padding:12px;background:#fff;color:#17212b;font-size:15px}
      #ntLiveLocationRoot .ntl-primary,#ntLiveLocationRoot .ntl-stop,#ntLiveLocationRoot .ntl-secondary{border:0;border-radius:12px;padding:12px 16px;font-size:15px;font-weight:800;cursor:pointer}
      #ntLiveLocationRoot .ntl-primary{background:#4da3ff;color:#082b4a;width:100%;margin-top:13px}
      #ntLiveLocationRoot .ntl-primary:disabled{opacity:.55;cursor:wait}
      #ntLiveLocationRoot .ntl-stop{background:#dc3545;color:#fff;width:100%;margin-top:12px}
      #ntLiveLocationRoot .ntl-secondary{background:#eaf3ff;color:#17436d}
      #ntLiveLocationRoot .ntl-live-pill{display:inline-flex;align-items:center;gap:6px;color:#087c43;font-weight:800;font-size:13px}
      #ntLiveLocationRoot .ntl-live-dot{width:8px;height:8px;border-radius:50%;background:#16a34a;display:inline-block}
      #ntLiveLocationRoot .ntl-person{display:flex;align-items:center;gap:11px;padding:10px 0;border-top:1px solid #edf1f6}
      #ntLiveLocationRoot .ntl-avatar{width:40px;height:40px;border-radius:50%;background:#e6f1ff;display:grid;place-items:center;color:#2468a8;font-weight:800;overflow:hidden;flex:0 0 40px}
      #ntLiveLocationRoot .ntl-avatar img{width:100%;height:100%;object-fit:cover}
      #ntLiveLocationRoot .ntl-person-main{flex:1;min-width:0}
      #ntLiveLocationRoot .ntl-person-main small{display:block;color:#65758a;margin-top:3px}
      #ntLiveLocationRoot .ntl-map-wrap{height:calc(100dvh - 150px);min-height:300px;border-radius:14px;overflow:hidden;background:#e5edf5}
      #ntLiveLocationRoot #ntLiveLocationMap{height:100%;width:100%}
      #ntLiveLocationRoot .ntl-map-status{padding:10px 12px;background:#fff;border-radius:10px;margin-bottom:10px;font-size:13px}
      #ntLiveLocationRoot .ntl-error{color:#b42318;font-size:13px;margin-top:9px;white-space:pre-wrap}
      @media(min-width:700px){#ntLiveLocationRoot .ntl-body{padding-top:22px}}
    `;
    document.head.appendChild(s);
  }
  function ensureOverlay() {
    styles();
    if (overlay) return overlay;
    overlay = document.createElement('section'); overlay.id = 'ntLiveLocationRoot';
    overlay.innerHTML = `<header class="ntl-head"><button type="button" id="ntlBack" aria-label="Back">←</button><b id="ntlTitle">Live Location</b><button type="button" id="ntlClose" aria-label="Close">×</button></header><div class="ntl-body" id="ntlBody"></div>`;
    document.body.appendChild(overlay);
    $('ntlClose').onclick = close;
    $('ntlBack').onclick = () => { if (mapSessionId) showHome(); else close(); };
    return overlay;
  }
  function show(title, html, back = false) {
    ensureOverlay(); $('ntlTitle').textContent = title; $('ntlBody').innerHTML = html; $('ntlBack').style.visibility = back ? 'visible' : 'hidden'; overlay.classList.add('open');
  }
  function close() {
    if (!overlay) return;
    overlay.classList.remove('open'); stopMapListener(); clearInterval(incomingPoll); incomingPoll = null; clearInterval(ageTimer); ageTimer = null;
    // Sharing is intentionally not stopped by closing this panel. The sender may reopen it; updates continue while this app page remains active.
  }
  function stopWatch() { if (watchId !== null && navigator.geolocation) navigator.geolocation.clearWatch(watchId); watchId = null; }
  function remaining(expiresAt) { return Math.max(0, dateMs(expiresAt) - Date.now()); }
  function formatLeft(ms) { const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60; return h ? `${h}h ${m}m left` : `${m}m ${sec}s left`; }
  function updatedAgo(value) { const ms = dateMs(value); if (!ms) return 'Waiting for first GPS update'; const sec = Math.max(0, Math.floor((Date.now() - ms) / 1000)); return `updated ${sec} second${sec === 1 ? '' : 's'} ago`; }
  async function loadLeaflet() {
    if (window.L) return;
    if (leafLoading) return leafLoading;
    leafLoading = new Promise((resolve, reject) => {
      if (!$('ntlLeafletCss')) { const css = document.createElement('link'); css.id = 'ntlLeafletCss'; css.rel = 'stylesheet'; css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'; document.head.appendChild(css); }
      const script = document.createElement('script'); script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'; script.onload = resolve; script.onerror = () => reject(new Error('The map library could not load. Check your internet connection.')); document.head.appendChild(script);
    });
    return leafLoading;
  }
  async function open() {
    ensureOverlay();
    try {
      const access = await api('/api/premium/status');
      canShare = !!(access.owner || access.liveLocation);
      if (!canShare) {
        const incoming = await api(API + '/incoming');
        if (!(incoming.items || []).length) { close(); window.NTVerifyPremium?.('liveLocation'); return; }
      }
      await showHome();
    } catch (e) { show('Live Location', `<div class="ntl-card"><h3>Could not verify Live Location access</h3><p class="ntl-error">${esc(e.message)}</p><p class="ntl-muted">Your existing R49 / $2.82 entitlement has not been changed.</p></div>`); }
  }
  async function showHome() {
    mapSessionId = null; stopMapListener();
    const startCard = canShare ? `<div class="ntl-card"><h3>Share your live location</h3><p class="ntl-muted">Choose exactly one mutually saved NT contact. Only that person can see this session. Sharing ends automatically when the selected time runs out.</p><label for="ntlContact">Share with one approved person</label><select id="ntlContact"><option value="">Loading approved contacts…</option></select><label for="ntlDuration">Share for</label><select id="ntlDuration"><option value="15">15 minutes</option><option value="60">1 hour</option><option value="480">8 hours</option></select><button type="button" class="ntl-primary" id="ntlStart">Start Live Location</button><div id="ntlStartStatus" class="ntl-error" aria-live="polite"></div></div>` : `<div class="ntl-card"><h3>View a shared live location</h3><p class="ntl-muted">You can view a live location shared directly with you without purchasing the sender's sharing entitlement. To start sharing your own location, unlock the existing R49 / $2.82 Live Location product.</p><button type="button" class="ntl-primary" id="ntlUnlock">Unlock Live Location · R49 / $2.82</button></div>`;
    show('Live Location', `${startCard}<div class="ntl-card" id="ntlOwnCard"><h3>Your sharing status</h3><p class="ntl-muted">Checking for an active session…</p></div><div class="ntl-card"><h3>Live locations shared with you</h3><div id="ntlIncoming"><p class="ntl-muted">Checking…</p></div></div><div class="ntl-card"><p class="ntl-muted">Live Location requires location permission and an internet connection. While NT is open and active, your position updates automatically. If your browser or phone suspends this page, updates may pause until you return.</p></div>`);
    if (canShare) { $('ntlStart').onclick = startSharing; } else { $('ntlUnlock').onclick = () => window.NTVerifyPremium?.('liveLocation'); }
    await Promise.all([canShare ? loadContacts() : Promise.resolve(), loadOwn(), loadIncoming()]);
    clearInterval(incomingPoll); incomingPoll = setInterval(loadIncoming, 8000);
    clearInterval(ownExpiryTimer); ownExpiryTimer = setInterval(updateOwnCountdown, 1000);
  }
  async function loadContacts() {
    const select = $('ntlContact'); if (!select) return;
    try {
      const result = await api(API + '/contacts'), rows = result.items || [];
      select.innerHTML = '<option value="">Choose one approved contact</option>' + rows.map(x => `<option value="${esc(x.phone)}">${esc(x.name)} · ${esc(x.phone)}</option>`).join('');
      if (!rows.length) select.innerHTML = '<option value="">No mutually approved NT contacts</option>';
    } catch (e) { select.innerHTML = '<option value="">Could not load approved contacts</option>'; $('ntlStartStatus').textContent = e.message; }
  }
  async function loadOwn() {
    const box = $('ntlOwnCard'); if (!box) return;
    try {
      const result = await api(API + '/mine'), row = (result.items || [])[0];
      ownSession = row || null;
      if (!row) { box.innerHTML = '<h3>Your sharing status</h3><p class="ntl-muted">You are not sharing your live location.</p>'; stopWatch(); return; }
      box.innerHTML = `<h3><span class="ntl-live-pill"><i class="ntl-live-dot"></i>You are sharing live location</span></h3><p id="ntlOwnRecipient">With ${esc(row.recipientName || row.recipientPhone)}</p><p class="ntl-muted" id="ntlOwnTime">${formatLeft(remaining(row.expiresAt))}</p><p class="ntl-muted">Your friend can see your moving location in real time while this app is active.</p><button type="button" class="ntl-stop" id="ntlStop">Stop Live Location</button>`;
      $('ntlStop').onclick = stopSharing;
      startWatch(row.id);
      updateOwnCountdown();
    } catch (e) { box.innerHTML = `<h3>Your sharing status</h3><p class="ntl-error">${esc(e.message)}</p>`; }
  }
  function updateOwnCountdown() {
    const time = $('ntlOwnTime');
    if (!ownSession || !time) return;
    const left = remaining(ownSession.expiresAt);
    time.textContent = left ? formatLeft(left) : 'Time ended — stopping session…';
    if (!left) stopSharing(true);
  }
  async function loadIncoming() {
    const box = $('ntlIncoming'); if (!box) return;
    try {
      const result = await api(API + '/incoming'), rows = result.items || [];
      if (!rows.length) { box.innerHTML = '<p class="ntl-muted">No one is sharing a live location with you.</p>'; return; }
      box.innerHTML = rows.map(x => `<div class="ntl-person"><div class="ntl-avatar">${esc((x.otherName || x.senderName || 'N').slice(0,1).toUpperCase())}</div><div class="ntl-person-main"><b>${esc(x.senderName || x.otherName || 'NT contact')}</b><small><span class="ntl-live-pill"><i class="ntl-live-dot"></i>Live</span> · <span data-ntl-age="${esc(x.id)}">${esc(updatedAgo(x.updatedAt))}</span></small><small>${esc(formatLeft(remaining(x.expiresAt)))}</small></div><button class="ntl-secondary" type="button" data-ntl-map="${esc(x.id)}">View live map</button></div>`).join('');
      box.querySelectorAll('[data-ntl-map]').forEach(b => b.onclick = () => openMap(b.dataset.ntlMap));
    } catch (e) { box.innerHTML = `<p class="ntl-error">${esc(e.message)}</p>`; }
  }
  function getPosition() {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) return reject(new Error('This browser does not support GPS location.'));
      navigator.geolocation.getCurrentPosition(resolve, err => reject(new Error(err.code === 1 ? 'Location permission was denied. Allow location access in your browser settings.' : err.code === 2 ? 'Your device could not determine its location.' : 'GPS request timed out. Try again outdoors or check location settings.')), { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
    });
  }
  async function startSharing() {
    const button = $('ntlStart'), status = $('ntlStartStatus'), recipientPhone = $('ntlContact')?.value, durationMinutes = Number($('ntlDuration')?.value);
    if (!recipientPhone) { status.textContent = 'Choose one mutually approved NT contact first.'; return; }
    button.disabled = true; button.textContent = 'Getting GPS location…'; status.textContent = '';
    let createdSession = null;
    try {
      const pos = await getPosition();
      button.textContent = 'Starting secure session…';
      const result = await api(API, { method: 'POST', body: JSON.stringify({ recipientPhone, durationMinutes }) });
      createdSession = result.session; ownSession = result.session;
      await sendLocation(result.session.id, pos);
      startWatch(result.session.id);
      await loadOwn();
      status.textContent = '';
    } catch (e) {
      if (createdSession?.id) { stopWatch(); try { await api(`${API}/${encodeURIComponent(createdSession.id)}/stop`, { method: 'POST', body: '{}' }); } catch (_) {} ownSession = null; }
      status.textContent = e.message;
    }
    finally { if ($('ntlStart')) { $('ntlStart').disabled = false; $('ntlStart').textContent = 'Start Live Location'; } }
  }
  async function sendLocation(id, pos) {
    const c = pos.coords, latitude = Number(c.latitude), longitude = Number(c.longitude);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) throw new Error('The device did not return valid GPS coordinates.');
    await api(`${API}/${encodeURIComponent(id)}/location`, { method: 'POST', body: JSON.stringify({ latitude, longitude, accuracy: c.accuracy, heading: c.heading, speed: c.speed }) });
    lastSentAt = Date.now(); lastSentLat = latitude; lastSentLng = longitude;
  }
  function startWatch(id) {
    stopWatch(); if (!navigator.geolocation) return;
    watchId = navigator.geolocation.watchPosition(pos => {
      const c = pos.coords, elapsed = Date.now() - lastSentAt, moved = lastSentLat === null || Math.abs(c.latitude - lastSentLat) + Math.abs(c.longitude - lastSentLng) > 0.00008;
      if (elapsed < 3000 || (!moved && elapsed < 8000)) return;
      sendLocation(id, pos).catch(e => { console.warn('[NT Live Location] Update failed:', e.message); if (/ended|time has ended/i.test(e.message)) { stopWatch(); ownSession = null; loadOwn(); } });
    }, err => { console.warn('[NT Live Location] GPS watch:', err.message); }, { enableHighAccuracy: true, maximumAge: 0, timeout: 25000 });
  }
  async function stopSharing(expired = false) {
    if (!ownSession?.id) return;
    const id = ownSession.id; stopWatch(); ownSession = null;
    const box = $('ntlOwnCard'); if (box) box.innerHTML = `<h3>${expired ? 'Live Location time ended' : 'Stopping Live Location…'}</h3><p class="ntl-muted">Removing your location from the recipient view.</p>`;
    try { await api(`${API}/${encodeURIComponent(id)}/stop`, { method: 'POST', body: '{}' }); }
    catch (e) { console.error('[NT Live Location] Stop request:', e.message); if (box) box.innerHTML = `<h3>Stop request needs a retry</h3><p class="ntl-error">${esc(e.message)}</p><button class="ntl-stop" id="ntlStopRetry">Retry Stop</button>`; $('ntlStopRetry')?.addEventListener('click', () => { ownSession = { id }; stopSharing(expired); }); return; }
    await loadOwn(); await loadIncoming();
  }
  function stopMapListener() {
    if (mapStreamController) { try { mapStreamController.abort(); } catch (_) {} }
    mapStreamController = null; clearTimeout(mapReconnectTimer); mapReconnectTimer = null; mapSessionId = null;
    if (map) { try { map.remove(); } catch (_) {} }
    map = marker = accuracyCircle = null;
  }
  async function openMap(id) {
    stopMapListener(); mapSessionId = id;
    show('Live Location Map', `<div class="ntl-map-status" id="ntlMapStatus">Connecting to live location…</div><div class="ntl-map-wrap"><div id="ntLiveLocationMap"></div></div><p class="ntl-muted" style="margin-top:10px">Only the selected recipient can view this map. When sharing stops or expires, the coordinates are removed.</p>`, true);
    try {
      const [initial] = await Promise.all([api(`${API}/${encodeURIComponent(id)}`), loadLeaflet()]);
      if (initial.status !== 'active') { $('ntlMapStatus').textContent = 'This Live Location session has ended.'; return; }
      map = window.L.map('ntLiveLocationMap', { zoomControl: true }).setView(initial.latitude != null ? [initial.latitude, initial.longitude] : [-29.0, 24.0], initial.latitude != null ? 16 : 5);
      window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(map);
      if (initial.latitude != null && initial.longitude != null) updateMap(initial);
      if (initial.updatedAt) $('ntlMapStatus').textContent = `Live · ${updatedAgo(initial.updatedAt)}`;
      startMapStream(id);
      clearInterval(ageTimer); ageTimer = setInterval(() => {
        const node = $('ntlMapStatus'); if (!node || !mapSessionId) return;
        if (node.dataset.updated) node.textContent = `Live · ${updatedAgo(node.dataset.updated)}`;
      }, 1000);
    } catch (e) { if ($('ntlMapStatus')) $('ntlMapStatus').textContent = e.message; }
  }
  async function startMapStream(id) {
    if (mapSessionId !== id) return;
    if (mapStreamController) mapStreamController.abort();
    const controller = new AbortController(); mapStreamController = controller;
    try {
      const token = await ctx().auth?.currentUser?.getIdToken?.();
      if (!token) throw new Error('Please sign in again to receive live updates.');
      const response = await fetch(`${window.NTApiBase || API_BASE}${API}/${encodeURIComponent(id)}/events`, { headers: { Authorization: `Bearer ${token}`, Accept: 'text/event-stream' }, cache: 'no-store', signal: controller.signal });
      if (!response.ok) { const raw = await response.text(); let message = raw; try { message = JSON.parse(raw).error || raw; } catch (_) {} throw new Error(message || `Live update connection failed (HTTP ${response.status}).`); }
      const reader = response.body.getReader(), decoder = new TextDecoder(); let buffer = '';
      while (!controller.signal.aborted) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const frames = buffer.split('\n\n'); buffer = frames.pop() || '';
        for (const frame of frames) {
          const event = frame.match(/^event:\s*(.+)$/m)?.[1] || 'message';
          const raw = frame.match(/^data:\s*(.+)$/m)?.[1];
          if (!raw || event === 'ping') continue;
          let payload = {}; try { payload = JSON.parse(raw); } catch (_) { continue; }
          if (event === 'session' && payload.session?.status === 'active') updateMap(payload.session);
          else if (event === 'ended') { endMap(payload.message || 'Sharing stopped. The location has been removed.'); return; }
          else if (event === 'error') throw new Error(payload.message || 'Live updates disconnected.');
        }
      }
      if (!controller.signal.aborted && mapSessionId === id) throw new Error('Live update connection closed. Reconnecting…');
    } catch (e) {
      if (e.name === 'AbortError' || mapSessionId !== id) return;
      const node = $('ntlMapStatus'); if (node) node.textContent = e.message;
      mapReconnectTimer = setTimeout(() => { if (mapSessionId === id) startMapStream(id); }, 3000);
    }
  }
  function updateMap(data) {
    if (!map || data.latitude == null || data.longitude == null) return;
    const latlng = [Number(data.latitude), Number(data.longitude)];
    if (!marker) marker = window.L.marker(latlng).addTo(map); else marker.setLatLng(latlng);
    const accuracy = Number(data.accuracy || 0);
    if (accuracy > 0) { if (!accuracyCircle) accuracyCircle = window.L.circle(latlng, { radius: accuracy, color: '#2689e8', fillOpacity: 0.10 }).addTo(map); else accuracyCircle.setLatLng(latlng).setRadius(accuracy); }
    map.panTo(latlng, { animate: true, duration: 0.5 });
    const node = $('ntlMapStatus'); if (node) { node.dataset.updated = data.updatedAt?.toDate ? data.updatedAt.toDate().toISOString() : data.updatedAt; node.textContent = `Live · ${updatedAgo(data.updatedAt)}`; }
  }
  function endMap(message) {
    if (marker && map) { map.removeLayer(marker); marker = null; }
    if (accuracyCircle && map) { map.removeLayer(accuracyCircle); accuracyCircle = null; }
    const node = $('ntlMapStatus'); if (node) { node.textContent = message; node.dataset.updated = ''; }
    stopMapListener();
  }
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible' || !ownSession?.id) return;
    try { const pos = await getPosition(); await sendLocation(ownSession.id, pos); } catch (e) { console.warn('[NT Live Location] Resume update:', e.message); }
  });
  window.NTLiveLocationOpen = open;
})();
