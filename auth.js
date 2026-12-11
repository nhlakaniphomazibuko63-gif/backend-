'use strict';
const { getAuth } = require('./firebase');
const { httpError, normPhone } = require('./http');
async function requireFirebaseUser(req, _res, next) {
  try {
    const header = String(req.headers.authorization || '');
    const match = header.match(/^Bearer\s+(.+)$/i);
    if (!match) throw httpError(401, 'Sign in is required.', 'unauthenticated');
    const decoded = await getAuth().verifyIdToken(match[1], true);
    const phone = normPhone(decoded.phone);
    if (!phone || decoded.ntAccount !== true) throw httpError(403, 'This account has no verified NT phone identity.', 'invalid_identity');
    req.user = { uid: decoded.uid, phone, claims: decoded };
    next();
  } catch (e) { next(e.status ? e : httpError(401, 'Your session is invalid or expired. Please sign in again.', 'invalid_token')); }
}
module.exports = { requireFirebaseUser };
