'use strict';
const express=require('express');
const {getDb,admin}=require('../lib/firebase');
const {httpError,asyncRoute,normPhone}=require('../lib/http');
const {applyCreatorEarningInTransaction,ledgerIdFor}=require('../lib/wallet-ledger');
const router=express.Router();
function isAdmin(phone){return String(process.env.ADMIN_PHONES||'').split(',').map(normPhone).filter(Boolean).includes(normPhone(phone));}
function requireAdmin(req){if(!isAdmin(req.user.phone))throw httpError(403,'Admin access required.','admin_required');}
function route(path,sourceType,label){router.post(path,asyncRoute(async(req,res)=>{
 requireAdmin(req);
 const creatorPhone=normPhone(req.body.creatorPhone),grossCents=Math.floor(Number(req.body.grossCents)),sourceId=String(req.body.sourceId||'').trim().slice(0,240),whoPhone=normPhone(req.body.whoPhone||''),what=String(req.body.what||label).trim().slice(0,120);
 if(!creatorPhone)throw httpError(400,'Creator phone is required.');
 if(!Number.isSafeInteger(grossCents)||grossCents<=0)throw httpError(400,'Gross settlement amount in cents must be greater than zero.');
 if(!sourceId)throw httpError(400,'A unique payment / settlement reference is required.');
 const db=getDb(),userRef=db.collection('users').doc(creatorPhone),ledgerRef=db.collection('walletLedger').doc(ledgerIdFor(sourceType,sourceId));
 let result;
 await db.runTransaction(async tx=>{
  const [userSnap,ledgerSnap]=await Promise.all([tx.get(userRef),tx.get(ledgerRef)]);
  if(!userSnap.exists)throw httpError(404,'Creator account was not found.');
  if(ledgerSnap.exists){const x=ledgerSnap.data()||{};if(x.creatorPhone!==creatorPhone||Number(x.grossCents)!==grossCents)throw httpError(409,'This settlement reference was already used with different details.');result={ok:true,duplicate:true,ledgerId:ledgerRef.id,creatorNetCents:Number(x.netCents||0),ntFeeCents:Number(x.feeCents||0)};return;}
  const split=applyCreatorEarningInTransaction(tx,db,{creatorPhone,grossCents,sourceType,sourceId,whoPhone,what,metadata:{settledBy:req.user.phone,settlementMethod:'admin_confirmed',...(req.body.metadata&&typeof req.body.metadata==='object'?req.body.metadata:{})}});
  result={ok:true,duplicate:false,ledgerId:split.ledgerId,creatorNetCents:split.creatorCents,ntFeeCents:split.platformCents};
 });
 res.status(result.duplicate?200:201).json(result);
}));}
// These endpoints are manual reconciliation endpoints. An ADMIN_PHONES user must only submit a
// source reference after confirming that the corresponding Artists/subscription/LIVE payment settled.
route('/artists/settle','artists','Work with Artists');
route('/subscriptions/settle','subscription','Subscription');
route('/live/reward/settle','live_reward','LIVE reward');
module.exports=router;
