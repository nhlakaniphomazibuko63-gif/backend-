'use strict';
const express=require('express');
const {getDb,admin}=require('../lib/firebase');
const {httpError,asyncRoute,normPhone}=require('../lib/http');
const router=express.Router();
const db=()=>getDb();
const stamp=v=>v&&typeof v.toDate==='function'?v.toDate().toISOString():v||null;
function cleanPromotion(d){const x=d.data()||{};return {id:d.id,...x,createdAt:stamp(x.createdAt),paidAt:stamp(x.paidAt),updatedAt:stamp(x.updatedAt)};}
router.get('/mine',asyncRoute(async(req,res)=>{
 const snap=await db().collection('promotions').where('ownerPhone','==',req.user.phone).orderBy('createdAt','desc').limit(200).get();
 const items=snap.docs.map(cleanPromotion);const totals=items.reduce((a,x)=>{const m=x.metrics||{};a.adCostCents+=Number(x.totalCents||0);for(const k of ['impressions','videoViews','newFollowers','profileViews','likes','comments'])a[k]+=Number(m[k]||0);return a;},{adCostCents:0,impressions:0,videoViews:0,newFollowers:0,profileViews:0,likes:0,comments:0});
 res.json({items,totals});
}));
router.get('/dashboard',asyncRoute(async(req,res)=>{
 const days=Math.min(90,Math.max(1,Number(req.query.days)||28));const since=Date.now()-days*86400000;
 const snap=await db().collection('promotions').where('ownerPhone','==',req.user.phone).orderBy('createdAt','desc').limit(200).get();
 const items=snap.docs.map(cleanPromotion).filter(x=>!x.createdAt||Date.parse(x.createdAt)>=since);const totals=items.reduce((a,x)=>{const m=x.metrics||{};a.adCostCents+=Number(x.totalCents||0);for(const k of ['impressions','videoViews','newFollowers','profileViews','likes','comments'])a[k]+=Number(m[k]||0);return a;},{adCostCents:0,impressions:0,videoViews:0,newFollowers:0,profileViews:0,likes:0,comments:0});
 const video=items.filter(x=>(x.creativeType||'VIDEO')==='VIDEO');const live=items.filter(x=>x.creativeType==='LIVE');const sum=list=>list.reduce((a,x)=>{const m=x.metrics||{};for(const k of ['impressions','videoViews','newFollowers','profileViews','likes','comments'])a[k]+=Number(m[k]||0);a.adCostCents+=Number(x.totalCents||0);return a;},{adCostCents:0,impressions:0,videoViews:0,newFollowers:0,profileViews:0,likes:0,comments:0});res.json({periodDays:days,totals,video:sum(video),live:sum(live),items});
}));
router.get('/campaigns',asyncRoute(async(req,res)=>{const s=await db().collection('campaigns').where('ownerPhone','==',req.user.phone).orderBy('createdAt','desc').limit(100).get();res.json({items:s.docs.map(cleanPromotion)});}));
router.get('/mine-tools/:collection',asyncRoute(async(req,res)=>{const allowed=['coupons','successCenter','rewards','requests','invoices'];const col=String(req.params.collection);if(!allowed.includes(col))throw httpError(400,'Unknown account section.');const s=await db().collection('users').doc(req.user.phone).collection(col).orderBy('createdAt','desc').limit(100).get().catch(()=>({docs:[]}));res.json({items:s.docs.map(d=>({id:d.id,...d.data(),createdAt:stamp(d.data().createdAt)}))});}));
router.get('/creatives',asyncRoute(async(req,res)=>{
 const fields=['userId','userPhone','ownerPhone','creatorPhone','authorPhone','phone','phoneNumber','uid'];const seen=new Map();
 for(const f of fields){const s=await db().collection('reels').where(f,'==',req.user.phone).limit(150).get().catch(()=>({docs:[]}));for(const d of s.docs){const x=d.data()||{};if(!seen.has(d.id)&&(x.videoUrl||x.mediaUrl||x.url||x.video||x.contentUrl))seen.set(d.id,{id:d.id,title:x.title||x.text||x.caption||'My video',thumbnail:x.thumbnail||x.coverUrl||x.thumbnailUrl||'',videoUrl:x.videoUrl||x.mediaUrl||x.url||x.video||x.contentUrl,createdAt:stamp(x.createdAt)});}}
 res.json({items:[...seen.values()]});
}));
router.post('/:promotionId/events',asyncRoute(async(req,res)=>{
 const id=String(req.params.promotionId||'');const type=String(req.body.type||'');const allowed={impression:'impressions',video_view:'videoViews',follow:'newFollowers',profile_view:'profileViews',like:'likes',comment:'comments'};if(!allowed[type])throw httpError(400,'Unsupported promotion event.');
 const ref=db().collection('promotions').doc(id);const eventId=String(req.body.eventId||`${req.user.phone}_${type}_${Math.floor(Date.now()/60000)}`).replace(/[^a-zA-Z0-9_-]/g,'').slice(0,120);const ev=ref.collection('events').doc(eventId);
 await db().runTransaction(async tx=>{const [p,e]=await Promise.all([tx.get(ref),tx.get(ev)]);if(!p.exists)throw httpError(404,'Promotion not found.');const x=p.data()||{};if(!['active','pending_review','completed'].includes(x.status))throw httpError(409,'Promotion is not eligible for tracking.');if(e.exists)return;tx.create(ev,{type,phone:req.user.phone,createdAt:admin.firestore.FieldValue.serverTimestamp()});tx.set(ref,{metrics:{[allowed[type]]:admin.firestore.FieldValue.increment(1)},updatedAt:admin.firestore.FieldValue.serverTimestamp()},{merge:true});});res.json({ok:true,recorded:true});
}));
router.get('/transactions',asyncRoute(async(req,res)=>{const s=await db().collection('walletLedger').where('phone','==',req.user.phone).orderBy('createdAt','desc').limit(200).get();res.json({items:s.docs.map(d=>({id:d.id,...d.data(),createdAt:stamp(d.data().createdAt)}))});}));
router.get('/beneficiary',asyncRoute(async(req,res)=>{const s=await db().collection('users').doc(req.user.phone).get();res.json({beneficiary:(s.data()||{}).promoteBeneficiary||{},payer:(s.data()||{}).promotePayer||{}});}));
router.put('/beneficiary',asyncRoute(async(req,res)=>{const beneficiary={name:String(req.body.beneficiary?.name||'').trim().slice(0,100),email:String(req.body.beneficiary?.email||'').trim().slice(0,160),phone:String(req.body.beneficiary?.phone||'').replace(/[^0-9+]/g,'').slice(0,24)};const payer={name:String(req.body.payer?.name||'').trim().slice(0,100),email:String(req.body.payer?.email||'').trim().slice(0,160),phone:String(req.body.payer?.phone||'').replace(/[^0-9+]/g,'').slice(0,24)};await db().collection('users').doc(req.user.phone).set({promoteBeneficiary:beneficiary,promotePayer:payer,updatedAt:admin.firestore.FieldValue.serverTimestamp()},{merge:true});res.json({ok:true,beneficiary,payer});}));
router.get('/resolve/:username',asyncRoute(async(req,res)=>{const name=String(req.params.username||'').replace(/^@/,'');const snap=await db().collection('users').where('username','==',name).limit(2).get();if(!snap.size)throw httpError(404,'NT username not found.');if(snap.size>1)throw httpError(409,'This username is not unique. Update your username before sharing a QR code.');res.json({phone:snap.docs[0].id});}));
router.get('/qr-profile',asyncRoute(async(req,res)=>{const s=await db().collection('users').doc(req.user.phone).get();const u=s.data()||{};res.json({phone:req.user.phone,name:u.name||u.displayName||'NT User',username:String(u.username||req.user.phone).replace(/^@/,''),photo:u.photo||u.photoURL||u.avatar||''});}));
router.get('/:promotionId/invoice',asyncRoute(async(req,res)=>{const s=await db().collection('promotions').doc(req.params.promotionId).get();if(!s.exists)throw httpError(404,'Promotion not found.');const x=s.data()||{};if(x.ownerPhone!==req.user.phone)throw httpError(403,'Invoice access denied.');if(!x.paidAt)throw httpError(409,'Invoice is available after payment confirmation.');res.json({invoiceNumber:`NT-PROMO-${s.id}`,promotion:cleanPromotion(s),seller:'NT Technologies',buyerPhone:req.user.phone});}));
module.exports=router;
