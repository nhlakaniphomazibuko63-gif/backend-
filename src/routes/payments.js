'use strict';
const express = require('express');
const { getDb, admin } = require('../lib/firebase');
const { httpError, asyncRoute } = require('../lib/http');
const { baseUrl, signature } = require('../lib/payfast');
const router = express.Router();
router.post('/payfast/checkout', asyncRoute(async (req,res) => {
  const amount = Number(req.body?.amountRand);
  if (!Number.isFinite(amount) || amount < 10 || amount > 5000) throw httpError(400, 'Top-up must be between R10 and R5,000.');
  const merchantId = String(process.env.PAYFAST_MERCHANT_ID || '').trim();
  const merchantKey = String(process.env.PAYFAST_MERCHANT_KEY || '').trim();
  const passphrase = String(process.env.PAYFAST_PASSPHRASE || '').trim();
  if (!/^\d{8}$/.test(merchantId) || !merchantKey || !passphrase) {
    throw httpError(503, 'Real PayFast is not configured. Add PAYFAST_MERCHANT_ID, PAYFAST_MERCHANT_KEY and PAYFAST_PASSPHRASE to the local backend .env file.', 'payfast_not_configured');
  }
  const api = String(process.env.PUBLIC_API_URL || '').replace(/\/$/,'');
  if (!api.startsWith('https://')) throw httpError(503, 'Set PUBLIC_API_URL to a publicly reachable HTTPS URL for this local backend (for example, your temporary secure tunnel URL).', 'public_api_url_required');
  const cents = Math.round(amount * 100);
  const coinsPerRand = Math.max(1, Number(process.env.COINS_PER_RAND || 10));
  const coins = Math.floor(cents / 100 * coinsPerRand);
  const paymentRef = getDb().collection('coinPayments').doc();
  const fields = {
    merchant_id: merchantId,
    merchant_key: merchantKey,
    return_url: `${api}/payment-return?payment=${paymentRef.id}`,
    cancel_url: `${api}/payment-cancel?payment=${paymentRef.id}`,
    notify_url: `${api}/api/payments/payfast/itn`,
    name_first: String(req.user.claims?.name || 'NT').trim().slice(0,50) || 'NT',
    name_last: 'Customer',
    email_address: String(req.user.claims?.email || 'customer@n-technologies.co.za').trim(),
    m_payment_id: paymentRef.id,
    amount: (cents/100).toFixed(2),
    item_name: `NT Technologies ${coins} coins`,
    custom_str1: req.user.phone,
    custom_str2: String(coins)
  };
  fields.signature = signature(fields, passphrase);
  try {
    await paymentRef.create({ phone:req.user.phone, amountCents:cents, coins, status:'pending', provider:'payfast', environment:'production', createdAt:admin.firestore.FieldValue.serverTimestamp() });
  } catch (err) {
    console.error('[PayFast] Could not create pending coinPayments record:', err);
    throw httpError(500, 'Could not create the payment record in Firestore. Check the local backend Firebase service-account configuration and Firestore access.', 'payment_record_failed');
  }
  res.json({ checkoutUrl:`${baseUrl()}/eng/process`, fields, paymentId:paymentRef.id, coins, currency:'ZAR', environment:'production' });
}));
module.exports = router;
