'use strict';
const express = require('express');
const { getDb, admin } = require('../lib/firebase');
const { httpError, asyncRoute, safeEqual } = require('../lib/http');
const { baseUrl, signature, validateItn } = require('../lib/payfast');
const router = express.Router();
router.post('/payfast/checkout', asyncRoute(async (req,res) => {
  const amount = Number(req.body.amountRand); if (!Number.isFinite(amount) || amount < 10 || amount > 5000) throw httpError(400, 'Top-up must be between R10 and R5,000.');
  const merchantId = process.env.PAYFAST_MERCHANT_ID, merchantKey = process.env.PAYFAST_MERCHANT_KEY;
  if (!merchantId || !merchantKey || !process.env.PAYFAST_PASSPHRASE) throw httpError(503, 'Payments not connected yet.');
  const cents = Math.round(amount * 100); const coinsPerRand = Math.max(1, Number(process.env.COINS_PER_RAND || 10)); const coins = Math.floor(cents / 100 * coinsPerRand);
  const paymentRef = getDb().collection('coinPayments').doc(); const api = String(process.env.PUBLIC_API_URL || '').replace(/\/$/,'');
  if (!api.startsWith('https://')) throw httpError(503, 'Set PUBLIC_API_URL to your HTTPS Render URL.');
  const fields = {
    merchant_id: merchantId,
    return_url: `${api}/payment-return?payment=${paymentRef.id}`, cancel_url: `${api}/payment-cancel?payment=${paymentRef.id}`,
    notify_url: `${api}/api/payments/payfast/itn`, name_first: 'NT', name_last: 'User',
    email_address: String(req.user.claims.email || 'customer@n-technologies.co.za'), m_payment_id: paymentRef.id,
    amount: (cents/100).toFixed(2), item_name: `NT Technologies ${coins} coins`, custom_str1: req.user.phone, custom_str2: String(coins)
  };
  fields.signature = signature(fields, process.env.PAYFAST_PASSPHRASE);
  await paymentRef.create({ phone:req.user.phone, amountCents:cents, coins, status:'pending', provider:'payfast', sandbox:process.env.PAYFAST_SANDBOX !== 'false', createdAt:admin.firestore.FieldValue.serverTimestamp() });
  res.json({ checkoutUrl:`${baseUrl()}/eng/process`, fields, paymentId:paymentRef.id, coins });
}));
module.exports = router;
