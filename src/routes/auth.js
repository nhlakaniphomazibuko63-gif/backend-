'use strict';
const express = require('express');
const crypto = require('crypto');
const { getDb, getAuth, admin } = require('../lib/firebase');
const { httpError, normPhone, sha256, safeEqual, asyncRoute } = require('../lib/http');
const { requireFirebaseUser } = require('../lib/auth');
const router = express.Router();
const accountDefaults = (phone, name, email) => ({
  name, phone, email: email || '', about: '', photo: '', createdAt: new Date().toISOString(), lastLogin: new Date().toISOString(),
  hideOnline: false, onlineUnlocked: false, businessPaid: false, businessPaymentReference: '', businessPaymentStatus: '',
  business: { address:'', category:'', description:'', email:'', hours:'', logo:'', name:'', phone:'', posts:[], products:[], services:[], website:'', whatsapp:'' }
});
async function issueToken(phone, profile) {
  const auth = getAuth(); const uid = `nt_${phone}`;
  try { await auth.getUser(uid); } catch (e) { if (e.code !== 'auth/user-not-found') throw e; await auth.createUser({ uid }); }
  await auth.setCustomUserClaims(uid, { phone, ntAccount: true });
  const token = await auth.createCustomToken(uid, { phone, ntAccount: true, name: String(profile.name || '').slice(0,80) });
  return { token, phone, name: String(profile.name || '') };
}
router.post('/login', asyncRoute(async (req, res) => {
  const phone = normPhone(req.body.phone); const pin = String(req.body.pin || '');
  if (phone.length < 8 || phone.length > 15 || !/^\d{4,12}$/.test(pin)) throw httpError(400, 'Enter a valid phone number and 4–12 digit PIN.');
 let ref = getDb().collection('users').doc(phone);
let snap = await ref.get();
if (!snap.exists && phone.startsWith('27')) {
  const oldPhone = '0' + phone.slice(2);
  const oldRef = getDb().collection('users').doc(oldPhone);
  const oldSnap = await oldRef.get();
  if (oldSnap.exists) { ref = oldRef; snap = oldSnap; }
}
  const data = snap.data() || {}; const supplied = sha256(pin);
  const valid = data.pinHash ? safeEqual(data.pinHash, supplied) : safeEqual(data.pin || '', pin);
  if (!valid) throw httpError(401, 'Incorrect phone number or PIN.', 'incorrect_pin');
  const patch = { lastLogin: new Date().toISOString() };
  if (!data.pinHash) { patch.pinHash = supplied; patch.pin = admin.firestore.FieldValue.delete(); }
  await ref.set(patch, { merge: true });
  res.json(await issueToken(phone, data));
}));
router.post('/signup', asyncRoute(async (req, res) => {
  const phone = normPhone(req.body.phone); const pin = String(req.body.pin || ''); const name = String(req.body.name || '').trim().slice(0,80);
  const email = String(req.body.email || '').trim().slice(0,254); const recoveryCode = String(req.body.recoveryCode || '').toUpperCase().replace(/[^A-Z0-9]/g,'');
  if (phone.length < 8 || phone.length > 15 || !/^\d{4,12}$/.test(pin) || !name || recoveryCode.length !== 8) throw httpError(400, 'Provide name, valid phone, 4–12 digit PIN and an 8-character recovery code.');
  const ref = getDb().collection('users').doc(phone);
  await getDb().runTransaction(async tx => {
    const existing = await tx.get(ref); if (existing.exists) throw httpError(409, 'An account already exists for this phone number.');
    tx.create(ref, { ...accountDefaults(phone, name, email), pinHash: sha256(pin), recoveryCodeHash: sha256(recoveryCode) });
  });
  res.status(201).json(await issueToken(phone, { name }));
}));
router.post('/forgot-pin', asyncRoute(async (req, res) => {
  const phone = normPhone(req.body.phone); const recoveryCode = String(req.body.recoveryCode || '').toUpperCase().replace(/[^A-Z0-9]/g,''); const newPin = String(req.body.newPin || '');
  if (phone.length < 8 || recoveryCode.length !== 8 || !/^\d{4,12}$/.test(newPin)) throw httpError(400, 'Enter phone, 8-character recovery code and a valid new PIN.');
  let ref = getDb().collection('users').doc(phone); let snap = await ref.get(); if (!snap.exists && phone.startsWith('27')) { const oldPhone = '0' + phone.slice(2); const oldRef = getDb().collection('users').doc(oldPhone); const oldSnap = await oldRef.get(); if (oldSnap.exists) { ref = oldRef; snap = oldSnap; } } if (!snap.exists) throw httpError(404, 'Account not found.');
  const data = snap.data() || {}; if (!data.recoveryCodeHash || !safeEqual(data.recoveryCodeHash, sha256(recoveryCode))) throw httpError(403, 'Incorrect or unavailable recovery code.');
  await ref.update({ pinHash: sha256(newPin), recoveryCodeHash: admin.firestore.FieldValue.delete(), pinUpdatedAt: new Date().toISOString() });
  res.json({ ok: true, message: 'PIN updated. Sign in with your new PIN.' });
}));
router.post('/recovery-code', requireFirebaseUser, asyncRoute(async (req, res) => {
  // Authenticated account can rotate its recovery code. The raw code is returned once.
  const phone = normPhone(req.user.phone); const code = crypto.randomBytes(5).toString('hex').toUpperCase().slice(0,8);
  await getDb().collection('users').doc(phone).update({ recoveryCodeHash: sha256(code), recoveryCodeUpdatedAt: admin.firestore.FieldValue.serverTimestamp() });
  res.json({ recoveryCode: code, warning: 'Save this code now. It will not be shown again.' });
}));
module.exports = router;
