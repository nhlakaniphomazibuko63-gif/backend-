'use strict';
const crypto = require('crypto');
const https = require('https');
const { httpError, safeEqual } = require('./http');
const PAYFAST_BASE_URL = 'https://www.payfast.co.za';
function baseUrl() { return PAYFAST_BASE_URL; }
function signature(data, passphrase) {
  const pairs = Object.keys(data).filter(k => k !== 'signature' && data[k] !== undefined && data[k] !== null && String(data[k]) !== '')
    .map(k => `${k}=${encodeURIComponent(String(data[k]).trim()).replace(/%20/g, '+')}`);
  let input = pairs.join('&');
  if (passphrase) input += `${input ? '&' : ''}passphrase=${encodeURIComponent(passphrase.trim()).replace(/%20/g, '+')}`;
  return crypto.createHash('md5').update(input).digest('hex');
}
function postForm(url, data) {
  return new Promise((resolve, reject) => {
    const u = new URL(url); const body = new URLSearchParams(data).toString();
    const req = https.request({ hostname: u.hostname, path: u.pathname + u.search, method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) } }, res => {
      let text = ''; res.setEncoding('utf8'); res.on('data', c => text += c); res.on('end', () => resolve({ status: res.statusCode, text }));
    });
    req.setTimeout(15000, () => req.destroy(new Error('PayFast validation request timed out.')));
    req.on('error', reject); req.write(body); req.end();
  });
}
async function validateItn(data) {
  const supplied = String(data.signature || '');
  const passphrase = String(process.env.PAYFAST_PASSPHRASE || '').trim();
  if (!passphrase) throw httpError(503, 'PayFast passphrase is not configured on the backend.', 'payfast_not_configured');
  if (!supplied || !safeEqual(supplied, signature(data, passphrase))) throw httpError(400, 'Invalid PayFast ITN signature.', 'invalid_signature');
  const expectedMerchantId = String(process.env.PAYFAST_MERCHANT_ID || '').trim();
  if (!expectedMerchantId || String(data.merchant_id || '') !== expectedMerchantId) throw httpError(400, 'PayFast merchant ID does not match this account.', 'merchant_mismatch');
  const result = await postForm(`${PAYFAST_BASE_URL}/eng/query/validate`, data);
  if (result.status !== 200 || result.text.trim() !== 'VALID') throw httpError(400, 'PayFast server validation failed.', 'payfast_validation_failed');
  return true;
}
module.exports = { baseUrl, signature, postForm, validateItn };
