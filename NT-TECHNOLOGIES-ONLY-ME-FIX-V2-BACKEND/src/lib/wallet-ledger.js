'use strict';
const crypto=require('crypto');
const {admin}=require('./firebase');
const {normPhone,httpError}=require('./http');
function ledgerIdFor(sourceType,sourceId){
 const type=String(sourceType||'earning').toLowerCase().replace(/[^a-z0-9_-]/g,'_').slice(0,40)||'earning';
 const hash=crypto.createHash('sha256').update(String(sourceId||'')).digest('hex');
 return `${type}_${hash}`;
}
// Shared creator settlement helper. Call only inside a trusted server-side Firestore transaction.
// The caller must check ledgerIdFor(...) does not already exist before invoking this helper.
function applyCreatorEarningInTransaction(tx,db,input){
 const creatorPhone=normPhone(input.creatorPhone),grossCents=Math.floor(Number(input.grossCents));
 if(!creatorPhone||!Number.isSafeInteger(grossCents)||grossCents<=0)throw httpError(400,'Invalid creator earning.');
 const sourceType=String(input.sourceType||'earning').slice(0,40),sourceId=String(input.sourceId||'').slice(0,240);
 if(!sourceId)throw httpError(400,'A unique settlement reference is required.');
 const ledgerId=ledgerIdFor(sourceType,sourceId),ledgerRef=db.collection('walletLedger').doc(ledgerId),creatorRef=db.collection('users').doc(creatorPhone),platformRef=db.collection('platformAccounts').doc('nt_owner');
 const creatorCents=Math.floor(grossCents*.75),platformCents=grossCents-creatorCents;
 tx.set(creatorRef,{creatorEarningsCents:admin.firestore.FieldValue.increment(creatorCents)},{merge:true});
 tx.set(platformRef,{platformEarningsCents:admin.firestore.FieldValue.increment(platformCents),updatedAt:admin.firestore.FieldValue.serverTimestamp()},{merge:true});
 tx.create(ledgerRef,{type:'creator_earning',sourceType,sourceId,creatorPhone,whoPhone:normPhone(input.whoPhone)||'',what:String(input.what||sourceType).slice(0,120),grossCents,feeCents:platformCents,netCents:creatorCents,creatorEarningsCents:creatorCents,platformEarningsCents:platformCents,status:'paid',createdAt:admin.firestore.FieldValue.serverTimestamp(),...(input.metadata&&typeof input.metadata==='object'?{metadata:input.metadata}:{})});
 return {ledgerId,creatorCents,platformCents};
}
module.exports={applyCreatorEarningInTransaction,ledgerIdFor};
