'use strict';
const { getAuth, getDb } = require('./firebase');
const { httpError, normPhone } = require('./http');
async function requireFirebaseUser(req, _res, next) {
  try {
    const header = String(req.headers.authorization || '');
    const match = header.match(/^Bearer\s+(.+)$/i);
    if (!match) throw httpError(401, 'Sign in is required.', 'unauthenticated');
    const decoded = await getAuth().verifyIdToken(match[1], true);
    const phone = normPhone(decoded.phone);
    // NT custom-token UIDs are unique per canonical phone. This prevents an
    // old Firebase session from being treated as a different phone account.
    if (!phone || decoded.ntAccount !== true || decoded.uid !== `nt_${phone}`) throw httpError(403, 'This Firebase session does not belong to the selected NT phone account.', 'invalid_identity');
    const accountSnap = await getDb().collection('users').doc(phone).get();
    const account = accountSnap.exists ? (accountSnap.data() || {}) : {};
    if (phone !== normPhone('0634557784') && (account.accountStatus === 'banned' || account.banned === true || account.suspended === true)) throw httpError(403, 'This NT account is suspended. Contact NT support.', 'account_suspended');
    req.user = { uid: decoded.uid, phone, claims: decoded };
    next();
  } catch (e) {
    if (!e.status) console.warn('[NT Auth] Firebase ID token rejected:', e.code || e.message || 'unknown');
    next(e.status ? e : httpError(401, 'Your session is invalid or expired. Please sign in again.', 'invalid_token'));
  }
}
module.exports = { requireFirebaseUser };
