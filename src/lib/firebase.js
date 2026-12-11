'use strict';
const admin = require('firebase-admin');

function initFirebase() {
  if (admin.apps.length) return admin;
  const projectId = process.env.FIREBASE_PROJECT_ID || 'n-technologies-d88d0';
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (raw) {
    let serviceAccount;
    try { serviceAccount = JSON.parse(raw); }
    catch { throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON.'); }
    if (serviceAccount.private_key) serviceAccount.private_key = serviceAccount.private_key.replace(/\\n/g, '\n');
    admin.initializeApp({ credential: admin.credential.cert(serviceAccount), projectId });
  } else if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    admin.initializeApp({ credential: admin.credential.applicationDefault(), projectId });
  } else {
    throw new Error('Set FIREBASE_SERVICE_ACCOUNT_JSON in Render environment variables.');
  }
  return admin;
}

function getDb() { initFirebase(); return admin.firestore(); }
function getAuth() { initFirebase(); return admin.auth(); }
module.exports = { admin, initFirebase, getDb, getAuth };
