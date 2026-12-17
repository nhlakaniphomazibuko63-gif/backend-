'use strict';
const express=require('express');
const crypto=require('crypto');
const {getDb,admin}=require('../lib/firebase');
const {httpError,asyncRoute}=require('../lib/http');
const {baseUrl,signature,validateItn}=require('../lib/payfast');
const {applyCreatorEarningInTransaction}=require('../lib/wallet-ledger');
const router=express.Router(),db=()=>getDb(),ts=()=>admin.firestore.FieldValue.serverTimestamp();
const sha=v=>crypto.createHash('sha256').update(String(v)).digest('hex');
const norm=v=>String(v||'').replace(/\D/g,'');
const ownerOf=x=>norm(x.userPhone||x.userId||x.ownerPhone||x.authorPhone||x.authorId);
function thumbnailOf(x){const direct=String(x.thumbnailUrl||x.thumbnail||x.coverImage||x.imageUrl||'');if(direct)return direct;const media=String(x.media||x.videoUrl||'');try{const u=new URL(media);if(u.hostname==='res.cloudinary.com'&&u.pathname.includes('/video/upload/')){u.pathname=u.pathname.replace('/video/upload/','/video/upload/so_0/').replace(/\.[A-Za-z0-9]+$/i,'.jpg');return u.toString();}}catch(_){}return '';}
router.post('/:reelId/checkout',asyncRoute(async(req,res)=>{
 const reelId=String(req.params.reelId||''),ref=db().collection('reels').doc(reelId),snap=await ref.get();
 if(!snap.exists)throw httpError(404,'Video not found.');
 const reel=snap.data()||{},creator=ownerOf(reel);
 if(reel.lockedVideo!==true)throw httpError(409,'This video is not locked.');
 if(creator===norm(req.user.phone))throw httpError(400,'You cannot buy your own video.');
 const unlockRef=db().collection('reelVideoUnlocks').doc(sha(`${reelId}:${norm(req.user.phone)}`)),existing=await unlockRef.get();
 if(existing.exists&&existing.data()?.status==='verified')return res.json({ok:true,unlocked:true});
 const amountCents=Number(reel.lockedVideoPriceCents||0);
 if(!Number.isInteger(amountCents)||amountCents<1000||amountCents>50000)throw httpError(400,'This video has an invalid unlock price.');
 const missing=['PAYFAST_MERCHANT_ID','PAYFAST_MERCHANT_KEY','PAYFAST_PASSPHRASE'].filter(k=>!String(process.env[k]||'').trim());
 if(missing.length)throw httpError(503,'PayFast checkout is not configured.');
 const api=String(process.env.PUBLIC_API_URL||'').replace(/\/$/,'');if(!api.startsWith('https://'))throw httpError(503,'The payment return URL is not configured.');
 const paymentRef=db().collection('lockedVideoPayments').doc(),amount=(amountCents/100).toFixed(2);
 const fields={merchant_id:String(process.env.PAYFAST_MERCHANT_ID).trim(),merchant_key:String(process.env.PAYFAST_MERCHANT_KEY).trim(),return_url:`${api}/payment-return?locked_video=${paymentRef.id}`,cancel_url:`${api}/payment-cancel?locked_video=${paymentRef.id}`,notify_url:`${api}/api/locked-video-payments/payfast/itn`,name_first:'NT',name_last:'User',email_address:String(req.user.claims?.email||'customer@n-technologies.co.za'),m_payment_id:paymentRef.id,amount,item_name:'NT locked video unlock',custom_str1:norm(req.user.phone),custom_str2:reelId,custom_str3:'nt_locked_video'};
 fields.signature=signature(fields,String(process.env.PAYFAST_PASSPHRASE).trim());
 await paymentRef.create({reelId,creatorPhone:creator,buyerPhone:norm(req.user.phone),amountCents,status:'pending',provider:'payfast',createdAt:ts()});
 res.status(201).json({ok:true,paymentId:paymentRef.id,checkoutUrl:`${baseUrl()}/eng/process`,fields,amountCents});
}));
router.get('/unlocked',asyncRoute(async(req,res)=>{
 const rows=await db().collection('users').doc(norm(req.user.phone)).collection('reelVideoUnlocks').orderBy('paidAt','desc').limit(200).get(),items=[];
 for(const doc of rows.docs){const x=doc.data()||{},r=await db().collection('reels').doc(doc.id).get();if(!r.exists)continue;const reel=r.data()||{};items.push({reelId:doc.id,creatorPhone:x.creatorPhone,creatorName:reel.user||x.creatorPhone,creatorPhoto:reel.userPhoto||'',thumbnail:thumbnailOf(reel),media:reel.media||reel.videoUrl||'',title:reel.title||reel.text||'',pricePaidCents:Number(x.amountCents||0),paidAt:x.paidAt?.toDate?.()?.toISOString?.()||x.paidAt||null});}
 res.set('Cache-Control','no-store').json({items});
}));
router.get('/creator/locked-videos',asyncRoute(async(req,res)=>{
 const snap=await db().collection('reels').where('lockedVideoOwnerPhone','==',norm(req.user.phone)).limit(200).get(),items=[];let totalEarnedCents=0;
 for(const d of snap.docs){const x=d.data()||{},unlocks=await db().collection('reelVideoUnlocks').where('reelId','==',d.id).get(),verified=unlocks.docs.filter(u=>u.data()?.status==='verified'),earned=verified.reduce((n,u)=>n+Number(u.data()?.amountCents||0),0);totalEarnedCents+=earned;items.push({reelId:d.id,title:x.title||x.text||'',thumbnail:thumbnailOf(x),priceRand:Number(x.lockedVideoPriceCents||0)/100,unlockCount:verified.length,earnedCents:earned});}
 res.set('Cache-Control','no-store').json({items,totalEarnedCents});
}));
async function handleItn(req,res){
 await validateItn(req.body||{});const data=req.body||{},id=String(data.m_payment_id||'');if(!id)throw httpError(400,'Missing locked-video payment reference.');
 const ref=db().collection('lockedVideoPayments').doc(id);await db().runTransaction(async tx=>{
  const p=await tx.get(ref);if(!p.exists)throw httpError(404,'Unknown locked-video payment.');
  const x=p.data()||{};if(x.status==='verified')return;
  const amount=Math.round(Number(data.amount_gross)*100);
  if(data.payment_status!=='COMPLETE'||amount!==Number(x.amountCents)||norm(data.custom_str1)!==norm(x.buyerPhone)||String(data.custom_str2||'')!==String(x.reelId)||String(data.custom_str3||'')!=='nt_locked_video')throw httpError(400,'Payment details do not match this video unlock.');
  const unlockId=sha(`${x.reelId}:${norm(x.buyerPhone)}`),unlockRef=db().collection('reelVideoUnlocks').doc(unlockId),buyerRef=db().collection('users').doc(norm(x.buyerPhone)).collection('reelVideoUnlocks').doc(String(x.reelId));
  const [old,reelSnap]=await Promise.all([tx.get(unlockRef),tx.get(db().collection('reels').doc(x.reelId))]);if(!reelSnap.exists)throw httpError(404,'The video no longer exists.');
  if(!old.exists){const unlock={reelId:x.reelId,creatorPhone:x.creatorPhone,buyerPhone:x.buyerPhone,status:'verified',provider:'payfast',paymentId:id,amountCents:x.amountCents,paidAt:ts()};tx.create(unlockRef,unlock);tx.set(buyerRef,unlock);applyCreatorEarningInTransaction(tx,db(),{creatorPhone:x.creatorPhone,grossCents:x.amountCents,sourceType:'locked_video_unlock',sourceId:id,whoPhone:x.buyerPhone,what:'Locked video unlock',metadata:{reelId:x.reelId}});}
  tx.update(ref,{status:'verified',pfPaymentId:String(data.pf_payment_id||''),verifiedAt:ts()});
 });
 return res.status(200).send('OK');
}
module.exports={router,handleItn};
