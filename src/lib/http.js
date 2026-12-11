'use strict';
function httpError(status, message, code) { const e = new Error(message); e.status = status; e.code = code || 'request_failed'; return e; }
function normPhone(v) { let p=String(v || '').replace(/\D/g, '').slice(0, 15); if (p.startsWith('0')) p='27'+p.slice(1); return p; }
function sha256(v) { return require('crypto').createHash('sha256').update(String(v)).digest('hex'); }
function safeEqual(a, b) {
  const crypto = require('crypto'); const aa = Buffer.from(String(a || '')); const bb = Buffer.from(String(b || ''));
  return aa.length === bb.length && crypto.timingSafeEqual(aa, bb);
}
function asyncRoute(fn) { return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next); }
module.exports = { httpError, normPhone, sha256, safeEqual, asyncRoute };
