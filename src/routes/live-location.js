'use strict';
const express = require('express');
const { getDb, admin } = require('../lib/firebase');
const { httpError, asyncRoute, normPhone } = require('../lib/http');
const router = express.Router();
const OWNER_PHONE = normPhone('0634557784');
const DURATIONS = new Set([15, 60, 480]);
const db = () => getDb();
const nowMs = () => Date.now();
const ts = () => admin.firestore.Timestamp.now();
const serverTime = () => admin.firestore.FieldValue.serverTimestamp();
const variants = value => {
  const p = normPhone(value);
  if (!p) return [];
  const local = p.startsWith('27') ? '0' + p.slice(2) : p;
  return [...new Set([p, local, '+' + p])];
};
async function findContactEdge(owner, other) {
  for (const id of variants(other)) {
    const snap = await db().collection('users').doc(owner).collection('contacts').doc(id).get();
    if (snap.exists) return { id, data: snap.data() || {} };
  }
  return null;
}
async function requireMutualContact(a, b) {
  const [ab, ba] = await Promise.all([findContactEdge(a, b), findContactEdge(b, a)]);
  if (!ab || !ba) throw httpError(403, 'Live Location can only be shared with a mutually saved NT contact. Both people must have each other in their NT contacts.', 'contact_not_approved');
  return { senderEdge: ab, recipientEdge: ba };
}
async function requireEntitlement(phone) {
  if (phone === OWNER_PHONE) return;
  const snap = await db().collection('users').doc(phone).get();
  if (snap.data()?.premium?.liveLocation !== true) throw httpError(403, 'Live Location is locked. Unlock the existing R49 / $2.82 Live Location Selar product and wait for Owner approval.', 'premium_required');
}
function publicSession(id, data, viewerPhone) {
  const isSender = data.senderPhone === viewerPhone;
  const otherPhone = isSender ? data.recipientPhone : data.senderPhone;
  const otherName = isSender ? data.recipientName : data.senderName;
  const expiresAt = data.expiresAt?.toDate ? data.expiresAt.toDate().toISOString() : null;
  const updatedAt = data.updatedAt?.toDate ? data.updatedAt.toDate().toISOString() : null;
  return { id, status: data.status, senderPhone: data.senderPhone, recipientPhone: data.recipientPhone, otherPhone, otherName, senderName: data.senderName, recipientName: data.recipientName, durationMinutes: data.durationMinutes, expiresAt, updatedAt, latitude: data.latitude ?? null, longitude: data.longitude ?? null, accuracy: data.accuracy ?? null, heading: data.heading ?? null, speed: data.speed ?? null };
}
async function stopExpired(ref, data, status = 'expired') {
  const pointer = db().collection('liveLocationActive').doc(data.senderPhone);
  await db().runTransaction(async tx => {
    const fresh = await tx.get(ref);
    if (!fresh.exists || fresh.data()?.status !== 'active') return;
    const p = await tx.get(pointer);
    tx.update(ref, { status, latitude: admin.firestore.FieldValue.delete(), longitude: admin.firestore.FieldValue.delete(), accuracy: admin.firestore.FieldValue.delete(), heading: admin.firestore.FieldValue.delete(), speed: admin.firestore.FieldValue.delete(), endedAt: serverTime(), updatedAt: serverTime() });
    if (p.exists && p.data()?.sessionId === ref.id) tx.set(pointer, { status, sessionId: ref.id, updatedAt: serverTime() }, { merge: true });
  });
}
router.get('/contacts', asyncRoute(async (req, res) => {
  const owner = req.user.phone;
  const snap = await db().collection('users').doc(owner).collection('contacts').limit(500).get();
  const items = [];
  for (const doc of snap.docs) {
    const phone = normPhone(doc.id || doc.data()?.phone);
    if (!phone || phone === owner) continue;
    const reverse = await findContactEdge(phone, owner);
    if (!reverse) continue;
    const profile = await db().collection('users').doc(phone).get();
    const u = profile.data() || {};
    items.push({ phone, name: String(doc.data()?.name || u.name || u.username || phone), photo: String(u.photo || u.photoURL || '') });
  }
  res.set('Cache-Control', 'no-store');
  res.json({ items });
}));
router.get('/mine', asyncRoute(async (req, res) => {
  const snap = await db().collection('liveLocationSessions').where('senderPhone', '==', req.user.phone).limit(20).get();
  const items = [];
  for (const doc of snap.docs) {
    const d = doc.data();
    if (d.status !== 'active') continue;
    try { await requireMutualContact(d.senderPhone, d.recipientPhone); } catch (_) { await stopExpired(doc.ref, d, 'revoked'); continue; }
    if (!d.expiresAt || d.expiresAt.toMillis() <= nowMs()) { await stopExpired(doc.ref, d); continue; }
    items.push(publicSession(doc.id, d, req.user.phone));
  }
  res.set('Cache-Control', 'no-store'); res.json({ items });
}));
router.get('/incoming', asyncRoute(async (req, res) => {
  const snap = await db().collection('liveLocationSessions').where('recipientPhone', '==', req.user.phone).limit(50).get();
  const items = [];
  for (const doc of snap.docs) {
    const d = doc.data();
    if (d.status !== 'active') continue;
    try { await requireMutualContact(d.senderPhone, d.recipientPhone); } catch (_) { await stopExpired(doc.ref, d, 'revoked'); continue; }
    if (!d.expiresAt || d.expiresAt.toMillis() <= nowMs()) { await stopExpired(doc.ref, d); continue; }
    items.push(publicSession(doc.id, d, req.user.phone));
  }
  res.set('Cache-Control', 'no-store'); res.json({ items });
}));
router.post('/', asyncRoute(async (req, res) => {
  const senderPhone = req.user.phone;
  const recipientPhone = normPhone(req.body.recipientPhone);
  const durationMinutes = Number(req.body.durationMinutes);
  if (!recipientPhone || recipientPhone === senderPhone) throw httpError(400, 'Choose one other NT contact.');
  if (!DURATIONS.has(durationMinutes)) throw httpError(400, 'Choose 15 minutes, 1 hour or 8 hours.');
  await requireEntitlement(senderPhone);
  const edges = await requireMutualContact(senderPhone, recipientPhone);
  const [senderSnap, recipientSnap] = await Promise.all([db().collection('users').doc(senderPhone).get(), db().collection('users').doc(recipientPhone).get()]);
  if (!recipientSnap.exists) throw httpError(404, 'The selected NT contact does not have an active NT account.');
  const sender = senderSnap.data() || {}, recipient = recipientSnap.data() || {};
  const start = nowMs(), expiresAt = admin.firestore.Timestamp.fromMillis(start + durationMinutes * 60000);
  const ref = db().collection('liveLocationSessions').doc();
  const pointer = db().collection('liveLocationActive').doc(senderPhone);
  await db().runTransaction(async tx => {
    const current = await tx.get(pointer);
    if (current.exists && current.data()?.status === 'active' && current.data()?.expiresAt?.toMillis?.() > start) throw httpError(409, 'You already have an active Live Location session. Stop it before starting another.');
    tx.create(ref, { senderPhone, recipientPhone, senderName: String(sender.name || sender.username || senderPhone).slice(0, 100), recipientName: String(edges.senderEdge.data.name || recipient.name || recipient.username || recipientPhone).slice(0, 100), status: 'active', durationMinutes, createdAt: serverTime(), expiresAt, updatedAt: serverTime(), latitude: null, longitude: null, accuracy: null, heading: null, speed: null });
    tx.set(pointer, { sessionId: ref.id, status: 'active', expiresAt, updatedAt: serverTime() });
  });
  res.status(201).json({ ok: true, session: { id: ref.id, recipientPhone, recipientName: String(edges.senderEdge.data.name || recipient.name || recipient.username || recipientPhone), durationMinutes, expiresAt: expiresAt.toDate().toISOString(), status: 'active' } });
}));
router.get('/:id', asyncRoute(async (req, res) => {
  const ref = db().collection('liveLocationSessions').doc(String(req.params.id).slice(0, 150));
  const snap = await ref.get();
  if (!snap.exists) throw httpError(404, 'Live Location session not found.');
  const d = snap.data() || {}, viewer = req.user.phone;
  if (d.senderPhone !== viewer && d.recipientPhone !== viewer) throw httpError(404, 'Live Location session not found.');
  if (d.recipientPhone === viewer) { try { await requireMutualContact(d.senderPhone, d.recipientPhone); } catch (_) { await stopExpired(ref, d, 'revoked'); throw httpError(404, 'Live Location session not found.'); } }
  if (d.status === 'active' && (!d.expiresAt || d.expiresAt.toMillis() <= nowMs())) { await stopExpired(ref, d); const ended = await ref.get(); return res.json(publicSession(ref.id, ended.data() || {}, viewer)); }
  res.set('Cache-Control', 'no-store'); res.json(publicSession(ref.id, d, viewer));
}));
router.get('/:id/events', async (req, res, next) => {
  let unsubscribe = null, heartbeat = null, authCheck = null, closed = false;
  const finish = () => {
    if (closed) return;
    closed = true;
    if (unsubscribe) { try { unsubscribe(); } catch (_) {} }
    if (heartbeat) clearInterval(heartbeat);
    if (authCheck) clearInterval(authCheck);
    if (!res.writableEnded) res.end();
  };
  const send = (event, payload) => {
    if (!closed && !res.writableEnded) res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
  };
  try {
    const ref = db().collection('liveLocationSessions').doc(String(req.params.id).slice(0, 150));
    let snap = await ref.get();
    if (!snap.exists) throw httpError(404, 'Live Location session not found.');
    let data = snap.data() || {};
    const viewer = req.user.phone;
    if (data.senderPhone !== viewer && data.recipientPhone !== viewer) throw httpError(404, 'Live Location session not found.');
    if (data.recipientPhone === viewer) {
      try { await requireMutualContact(data.senderPhone, data.recipientPhone); }
      catch (_) { await stopExpired(ref, data, 'revoked'); throw httpError(404, 'Live Location session not found.'); }
    }
    if (data.status === 'active' && (!data.expiresAt || data.expiresAt.toMillis() <= nowMs())) {
      await stopExpired(ref, data); snap = await ref.get(); data = snap.data() || {};
    }
    res.status(200).set({ 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', 'Connection': 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.flushHeaders?.();
    send(data.status === 'active' ? 'session' : 'ended', { session: publicSession(ref.id, data, viewer) });
    if (data.status !== 'active') return finish();
    unsubscribe = ref.onSnapshot(async liveSnap => {
      if (closed) return;
      if (!liveSnap.exists) { send('ended', { message: 'This Live Location session is no longer available.' }); return finish(); }
      const live = liveSnap.data() || {};
      if (live.status === 'active' && (!live.expiresAt || live.expiresAt.toMillis() <= nowMs())) {
        await stopExpired(ref, live); return;
      }
      if (viewer === live.recipientPhone && live.status === 'active') {
        try { await requireMutualContact(live.senderPhone, live.recipientPhone); }
        catch (_) { await stopExpired(ref, live, 'revoked'); return; }
      }
      if (live.status !== 'active') {
        send('ended', { session: publicSession(ref.id, live, viewer), message: live.status === 'revoked' ? 'The approved contact relationship ended. Sharing was revoked.' : 'Sharing stopped. The location has been removed.' });
        return finish();
      }
      send('session', { session: publicSession(ref.id, live, viewer) });
    }, error => { send('error', { message: 'Live updates disconnected.' }); finish(); });
    heartbeat = setInterval(() => send('ping', { at: new Date().toISOString() }), 20000);
    authCheck = setInterval(async () => {
      if (closed || viewer !== data.recipientPhone) return;
      try { await requireMutualContact(data.senderPhone, data.recipientPhone); }
      catch (_) { await stopExpired(ref, data, 'revoked'); }
    }, 5000);
    req.on('aborted', finish);
    res.on('close', finish);
  } catch (error) {
    if (res.headersSent) { finish(); return; }
    next(error);
  }
});

router.post('/:id/location', asyncRoute(async (req, res) => {
  const ref = db().collection('liveLocationSessions').doc(String(req.params.id).slice(0, 150));
  const snap = await ref.get();
  if (!snap.exists) throw httpError(404, 'Live Location session not found.');
  const d = snap.data() || {};
  if (d.senderPhone !== req.user.phone) throw httpError(403, 'Only the person sharing can update this location.');
  if (d.status !== 'active') throw httpError(410, 'This Live Location session has ended.');
  try { await requireMutualContact(d.senderPhone, d.recipientPhone); } catch (_) { await stopExpired(ref, d, 'revoked'); throw httpError(403, 'The approved contact relationship has ended. Sharing was revoked.', 'contact_revoked'); }
  try { await requireEntitlement(d.senderPhone); } catch (_) { await stopExpired(ref, d, 'revoked'); throw httpError(403, 'Live Location entitlement is no longer active. Sharing was stopped.', 'premium_required'); }
  if (!d.expiresAt || d.expiresAt.toMillis() <= nowMs()) { await stopExpired(ref, d); throw httpError(410, 'Your Live Location time has ended.'); }
  const latitude = Number(req.body.latitude), longitude = Number(req.body.longitude), accuracy = Number(req.body.accuracy);
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) throw httpError(400, 'A valid GPS location is required.');
  const patch = { latitude, longitude, accuracy: Number.isFinite(accuracy) ? Math.max(0, Math.min(100000, accuracy)) : null, heading: Number.isFinite(Number(req.body.heading)) ? Number(req.body.heading) : null, speed: Number.isFinite(Number(req.body.speed)) ? Number(req.body.speed) : null, updatedAt: serverTime() };
  await ref.update(patch);
  res.json({ ok: true, updatedAt: new Date().toISOString() });
}));
router.post('/:id/stop', asyncRoute(async (req, res) => {
  const ref = db().collection('liveLocationSessions').doc(String(req.params.id).slice(0, 150));
  const snap = await ref.get();
  if (!snap.exists) throw httpError(404, 'Live Location session not found.');
  const d = snap.data() || {};
  if (d.senderPhone !== req.user.phone) throw httpError(403, 'Only the person who started sharing can stop this session.');
  if (d.status === 'active') {
    const pointer = db().collection('liveLocationActive').doc(d.senderPhone);
    await db().runTransaction(async tx => {
      const fresh = await tx.get(ref);
      if (!fresh.exists || fresh.data()?.status !== 'active') return;
      const p = await tx.get(pointer);
      tx.update(ref, { status: 'stopped', latitude: admin.firestore.FieldValue.delete(), longitude: admin.firestore.FieldValue.delete(), accuracy: admin.firestore.FieldValue.delete(), heading: admin.firestore.FieldValue.delete(), speed: admin.firestore.FieldValue.delete(), endedAt: serverTime(), updatedAt: serverTime() });
      if (p.exists && p.data()?.sessionId === ref.id) tx.set(pointer, { status: 'stopped', sessionId: ref.id, updatedAt: serverTime() }, { merge: true });
    });
  }
  res.json({ ok: true, stopped: true });
}));
async function expireLiveLocationSessions(limit = 50) {
  const snap = await db().collection('liveLocationSessions')
    .where('expiresAt', '<=', ts())
    .limit(Math.min(50, Math.max(1, Number(limit) || 50)))
    .get();
  if (snap.empty) return 0;
  const expiredDocs = snap.docs.filter(doc => (doc.data() || {}).status === 'active');
  if (!expiredDocs.length) return 0;
  // One bounded query + one batch write. The active pointer is deliberately not
  // overwritten here: a newer session may already own that sender's pointer.
  const batch = db().batch();
  for (const doc of expiredDocs) {
    batch.update(doc.ref, {
      status: 'expired',
      latitude: admin.firestore.FieldValue.delete(),
      longitude: admin.firestore.FieldValue.delete(),
      accuracy: admin.firestore.FieldValue.delete(),
      heading: admin.firestore.FieldValue.delete(),
      speed: admin.firestore.FieldValue.delete(),
      endedAt: serverTime(),
      updatedAt: serverTime()
    });
  }
  await batch.commit();
  return expiredDocs.length;
}
module.exports = router;
module.exports.expireLiveLocationSessions = expireLiveLocationSessions;
