'use strict';

/**
 * Business billing and trial state is stored in a server-only Firestore collection.
 * The global Firestore rules deny client access to this collection; only Firebase Admin
 * code in the backend can read or write it.
 */
async function ensureBusinessBillingAccount(db, normalizedPhone) {
  const phone = String(normalizedPhone || '').replace(/\D/g, '');
  if (!phone) throw new Error('A normalized phone number is required for Business billing.');
  const ref = db.collection('businessBillingAccounts').doc(phone);
  let snap = await ref.get();
  if (snap.exists) return { ref, data: snap.data() || {} };

  // Migrate only a previously verified, completed R199 PayFast unlock.
  // Client-editable user profile fields are never treated as proof of payment.
  const payments = await db.collection('businessPayments').where('phone', '==', phone).limit(1000).get();
  const paidUnlock = payments.docs
    .map(doc => ({ id: doc.id, ...doc.data() }))
    .filter(payment => payment.kind === 'unlock'
      && payment.status === 'complete'
      && payment.provider === 'payfast'
      && Number(payment.amountCents) === 19900)
    .sort((a, b) => toMillis(b.completedAt) - toMillis(a.completedAt))[0];

  const initial = paidUnlock
    ? {
        unlocked: true,
        unlockedAt: paidUnlock.completedAt || paidUnlock.createdAt || new Date(),
        unlockPaymentId: paidUnlock.id,
        provider: 'payfast',
        migratedFromVerifiedPayment: true,
        createdAt: new Date()
      }
    : { createdAt: new Date() };

  try { await ref.create(initial); }
  catch (error) {
    // Another request may have initialized the account at the same time.
    if (![6, '6', 'already-exists'].includes(error.code)) throw error;
  }
  snap = await ref.get();
  return { ref, data: snap.data() || {} };
}

function toMillis(value) {
  if (!value) return 0;
  if (value instanceof Date) return value.getTime();
  if (typeof value.toMillis === 'function') return value.toMillis();
  if (typeof value.toDate === 'function') return value.toDate().getTime();
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

module.exports = { ensureBusinessBillingAccount };
