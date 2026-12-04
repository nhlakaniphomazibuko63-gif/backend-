'use strict';
const express=require('express');
const {getDb,admin}=require('../lib/firebase');
const {httpError,asyncRoute,normPhone}=require('../lib/http');
const router=express.Router();
const GIFTS={rose:{coins:10,valueCents:100},heart:{coins:25,valueCents:250},star:{coins:50,valueCents:500},diamond:{coins:100,valueCents:1000},crown:{coins:500,valueCents:5000},fire:{coins:1000,valueCents:10000}};
router.get('/catalog',(_req,res)=>res.json({gifts:Object.entries(GIFTS).map(([id,g])=>({id,...g}))}));
router.post('/send',asyncRoute(async(req,res)=>{
 const reelId=String(req.body.reelId||'');const giftId=String(req.body.giftId||'');const gift=GIFTS[giftId];if(!reelId||!gift)throw httpError(400,'Choose a valid gift and post.');
 const reelRef=getDb().collection('reels').doc(reelId);const senderRef=getDb().collection('users').doc(req.user.phone);const giftRef=reelRef.collection('gifts').doc();let result;
 await getDb().runTransaction(async tx=>{
  const [reel,sender]=await Promise.all([tx.get(reelRef),tx.get(senderRef)]);if(!reel.exists)throw httpError(404,'Post or Live session not found.');const r=reel.data();const creator=normPhone(r.userId||r.userPhone);if(!creator||creator===req.user.phone)throw httpError(400,'You cannot gift your own post.');
  const balance=Number(sender.data()?.wallet?.coins||0);if(balance<gift.coins)throw httpError(409,'Not enough coins. Top up your wallet.');
  const creatorCents=Math.floor(gift.valueCents*0.75);const platformCents=gift.valueCents-creatorCents;const creatorRef=getDb().collection('users').doc(creator);const ownerRef=getDb().collection('platformAccounts').doc('nt_owner');
  tx.set(senderRef,{wallet:{coins:admin.firestore.FieldValue.increment(-gift.coins)}},{merge:true});tx.set(creatorRef,{creatorEarningsCents:admin.firestore.FieldValue.increment(creatorCents),wallet:{diamonds:admin.firestore.FieldValue.increment(gift.coins)}},{merge:true});tx.set(ownerRef,{platformEarningsCents:admin.firestore.FieldValue.increment(platformCents),updatedAt:admin.firestore.FieldValue.serverTimestamp()},{merge:true});
  tx.create(giftRef,{giftId,coins:gift.coins,valueCents:gift.valueCents,creatorEarningsCents:creatorCents,platformEarningsCents:platformCents,fromPhone:req.user.phone,toPhone:creator,createdAt:admin.firestore.FieldValue.serverTimestamp()});tx.set(reelRef,{giftsCount:admin.firestore.FieldValue.increment(1),giftCoins:admin.firestore.FieldValue.increment(gift.coins)},{merge:true});tx.create(getDb().collection('walletLedger').doc(),{type:'gift',senderPhone:req.user.phone,creatorPhone:creator,reelId,giftId,coins:gift.coins,creatorEarningsCents:creatorCents,platformEarningsCents:platformCents,createdAt:admin.firestore.FieldValue.serverTimestamp()});result={giftId,coins:gift.coins,creatorEarningsCents:creatorCents,platformEarningsCents:platformCents};
 });res.json({ok:true,...result});
}));
router.get('/wallet',asyncRoute(async(req,res)=>{const snap=await getDb().collection('users').doc(req.user.phone).get();const d=snap.data()||{};res.json({coins:Number(d.wallet?.coins||0),diamonds:Number(d.wallet?.diamonds||0),creatorEarningsCents:Number(d.creatorEarningsCents||0)});}));
router.get('/admin/earnings',asyncRoute(async(req,res)=>{const admins=String(process.env.ADMIN_PHONES||'').split(',').map(normPhone).filter(Boolean);if(!admins.includes(req.user.phone))throw httpError(403,'Admin access required.');const snap=await getDb().collection('platformAccounts').doc('nt_owner').get();res.json({platformEarningsCents:Number(snap.data()?.platformEarningsCents||0)});}));
module.exports=router;
