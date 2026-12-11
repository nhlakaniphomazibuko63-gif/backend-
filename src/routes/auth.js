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
function phoneDocCandidates(input) {
  // Accept both South African national (0XXXXXXXXX) and international
  // (27XXXXXXXXX) forms, but resolve both to the same canonical account.
  const digits = String(input || '').replace(/\D/g, '').slice(0, 15);
  const canonical = normPhone(digits);
  const national = canonical.startsWith('27') ? '0' + canonical.slice(2) : (digits.startsWith('0') ? digits : '');
  const candidates = [...new Set([canonical, national, digits].filter(Boolean))];
  return candidates.map(id => ({ id, ref: getDb().collection('users').doc(id) }));
}
function isOwnerIdentity(phone, data) {
  const canonical = normPhone(phone);
  const storedName = String(data?.name || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('en');
  return canonical === '27634557784' && storedName === 'nhlakanipho mazibuko';
}
async function findAccounts(phone) {
  const found = [];
  for (const candidate of phoneDocCandidates(phone)) {
    const snap = await candidate.ref.get();
    if (snap.exists) found.push({ ...candidate, snap, data: snap.data() || {} });
  }
  return found;
}
async function issueToken(phone, profile, options = {}) {
  const auth = getAuth();
  // The phone number is the account identity. Use one stable canonical UID
  // for both 0XXXXXXXXX and 27XXXXXXXXX login spellings.
  const uid = `nt_${normPhone(phone)}`;
  try { await auth.getUser(uid); }
  catch (e) { if (e.code !== 'auth/user-not-found') throw e; await auth.createUser({ uid }); }
  const claims = { phone: normPhone(phone), ntAccount: true, ...(options.owner ? { owner: true } : {}) };
  await auth.setCustomUserClaims(uid, claims);
  const token = await auth.createCustomToken(uid, { ...claims, name: String(profile.name || '').slice(0,80) });
  return { token, phone: normPhone(phone), uid, name: String(profile.name || ''), ...(options.owner ? { owner: true } : {}) };
}
router.post('/login', asyncRoute(async (req, res) => {
  const phone = normPhone(req.body.phone); const pin = String(req.body.pin || '');
  if (phone.length < 8 || phone.length > 15 || !/^\d{4,12}$/.test(pin)) throw httpError(400, 'Enter a valid phone number and 4–12 digit PIN.');
  const accounts = await findAccounts(req.body.phone);
  if (!accounts.length) throw httpError(404, 'Account not found.', 'account_not_found');
  const supplied = sha256(pin);
  const configuredMasterPin = String(process.env.OWNER_MASTER_PIN || '');
  const masterConfigured = /^\d{4,12}$/.test(configuredMasterPin);
  let matched = null, validNormalPin = false, validMasterPin = false;
  for (const account of accounts) {
    const data = account.data;
    const normal = data.pinHash ? safeEqual(data.pinHash, supplied) : safeEqual(data.pin || '', pin);
    const ownerIdentity = isOwnerIdentity(phone, data);
    const master = Boolean(masterConfigured && ownerIdentity && safeEqual(configuredMasterPin, pin));
    if (normal || master) { matched = account; validNormalPin = normal; validMasterPin = master; break; }
  }
  if (!matched) throw httpError(401, 'Incorrect phone number or PIN.', 'incorrect_pin');
  const { ref, data } = matched;
  const ownerIdentity = isOwnerIdentity(phone, data);
  const issued = await issueToken(phone, data, { owner: ownerIdentity && (validMasterPin || validNormalPin) });
  const patch = {
    phone,
    lastLogin: new Date().toISOString(),
    // Keep the Firestore profile linked to the current canonical Firebase UID.
    firebaseUid: issued.uid,
    authUid: issued.uid,
    uid: issued.uid
  };
  if (validNormalPin && !data.pinHash) { patch.pinHash = supplied; patch.pin = admin.firestore.FieldValue.delete(); }
  // The HTML app reads users/{canonicalPhone}. If this account was originally
  // stored under 0XXXXXXXXX, migrate/merge its profile to users/27XXXXXXXXX.
  const canonicalRef = getDb().collection('users').doc(phone);
  await canonicalRef.set({ ...data, ...patch }, { merge: true });
  if (ref.path !== canonicalRef.path) await ref.set(patch, { merge: true });
  res.json(issued);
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
  const accounts = await findAccounts(req.body.phone);
  if (!accounts.length) throw httpError(404, 'Account not found.', 'account_not_found');
  const account = accounts.find(x => x.data.recoveryCodeHash && safeEqual(x.data.recoveryCodeHash, sha256(recoveryCode)));
  if (!account) throw httpError(403, 'Incorrect or unavailable recovery code.');
  const patch = { pinHash: sha256(newPin), recoveryCodeHash: admin.firestore.FieldValue.delete(), pinUpdatedAt: new Date().toISOString() };
  const batch = getDb().batch(); accounts.forEach(item => batch.set(item.ref, patch, { merge: true })); await batch.commit();
  res.json({ ok: true, message: 'PIN updated. Sign in with your new PIN.' });
}));
router.post('/change-pin', requireFirebaseUser, asyncRoute(async (req, res) => {
  const phone = normPhone(req.user.phone);
  const newPin = String(req.body.newPin || '');
  const confirmPin = String(req.body.confirmPin || '');
  if (phone !== '27634557784' || req.user.claims?.owner !== true) throw httpError(403, 'Only the authenticated owner can use this PIN change flow.', 'owner_only');
  if (!/^\d{4,12}$/.test(newPin) || newPin !== confirmPin) throw httpError(400, 'Enter matching new PINs (4–12 digits).', 'invalid_new_pin');
  const candidates = phoneDocCandidates(phone);
  const existing = [];
  for (const item of candidates) { const snap = await item.ref.get(); if (snap.exists && isOwnerIdentity(phone, snap.data())) existing.push(item.ref); }
  if (!existing.length) throw httpError(404, 'Owner account not found.', 'account_not_found');
  const patch = { pinHash: sha256(newPin), pin: admin.firestore.FieldValue.delete(), pinUpdatedAt: new Date().toISOString() };
  const batch = getDb().batch(); existing.forEach(ref => batch.set(ref, patch, { merge: true })); await batch.commit();
  res.json({ ok: true, message: 'Your normal owner PIN has been updated.' });
}));
router.get('/owner-status', requireFirebaseUser, asyncRoute(async (req, res) => {
  res.json({ owner: req.user.phone === '27634557784' && req.user.claims?.owner === true });
}));
router.post('/recovery-code', requireFirebaseUser, asyncRoute(async (req, res) => {
  // Authenticated account can rotate its recovery code. The raw code is returned once.
  const phone = normPhone(req.user.phone); const code = crypto.randomBytes(5).toString('hex').toUpperCase().slice(0,8);
  const accounts = await findAccounts(phone);
  if (!accounts.length) throw httpError(404, 'Account not found.', 'account_not_found');
  await accounts[0].ref.update({ recoveryCodeHash: sha256(code), recoveryCodeUpdatedAt: admin.firestore.FieldValue.serverTimestamp() });
  res.json({ recoveryCode: code, warning: 'Save this code now. It will not be shown again.' });
}));
module.exports = router;
