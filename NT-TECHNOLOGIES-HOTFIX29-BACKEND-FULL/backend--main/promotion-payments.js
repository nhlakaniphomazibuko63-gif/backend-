'use strict';
const express=require('express');
const {getDb,admin}=require('../lib/firebase');
const {httpError,asyncRoute}=require('../lib/http');
const {baseUrl,signature}=require('../lib/payfast');
const router=express.Router();
router.post('/checkout',asyncRoute(async(req,res)=>{
 const packId=String(req.body.packId||'');
 const packs={starter:{subtotalCents:6300,followersLow:189,followersHigh:850,hours:12},growth:{subtotalCents:11100,followersLow:331,followersHigh:993,hours:12},scale:{subtotalCents:58500,followersLow:1990,followersHigh:2660,hours:12}};
 const custom=req.body.custom&&typeof req.body.custom==='object'?req.body.custom:null;let spec=packs[packId];
 if(custom){const cents=Math.round(Number(custom.subtotalRand)*100);if(!Number.isFinite(cents)||cents<5000||cents>500000)throw httpError(400,'Custom promotion budget must be between R50 and R5,000.');spec={subtotalCents:cents,followersLow:null,followersHigh:null,hours:Math.min(168,Math.max(1,Number(custom.hours)||24))};}
 if(!spec)throw httpError(400,'Choose a valid promotion package.');
 const reelId=String(req.body.reelId||''),goal=String(req.body.goal||'Boost account'),objective=String(req.body.objective||'More video views');
 if(!['Boost account','Get sales','Boost LIVE','Get leads'].includes(goal)||!['More likes & comments','More video views','More followers','More profile views'].includes(objective))throw httpError(400,'Invalid promotion goal.');
 const db=getDb(),reelSnap=await db.collection('reels').doc(reelId).get();if(!reelSnap.exists)throw httpError(404,'Selected video was not found.');
 const reel=reelSnap.data()||{},owner=String(reel.userId||reel.userPhone||reel.ownerPhone||'').replace(/\D/g,'');if(owner!==req.user.phone)throw httpError(403,'You can only promote your own content.');
 const isOwner=String(req.user.phone).replace(/\D/g,'')==='27634557784';if(isOwner){const promoRef=db.collection('promotions').doc(),now=admin.firestore.FieldValue.serverTimestamp();await promoRef.create({ownerPhone:req.user.phone,reelId,creativeType:(String(reel.type||'').toLowerCase()==='live'||reel.isLive===true)?'LIVE':'VIDEO',goal,objective,packId:custom?'custom':packId,subtotalCents:0,vatCents:0,totalCents:0,hours:spec.hours,estimatedFollowersLow:spec.followersLow,estimatedFollowersHigh:spec.followersHigh,status:'active',ownerFree:true,paidAt:now,activatedAt:now,metrics:{impressions:0,videoViews:0,newFollowers:0,profileViews:0,likes:0,comments:0},createdAt:now,updatedAt:now});return res.status(201).json({ok:true,owner:true,unlocked:true,activated:true,promotionId:promoRef.id,message:'Unlocked - Owner. Your promotion was activated without payment.'});}
 const merchantId=String(process.env.PAYFAST_MERCHANT_ID||'').trim(),merchantKey=String(process.env.PAYFAST_MERCHANT_KEY||'').trim(),passphrase=String(process.env.PAYFAST_PASSPHRASE||'').trim();
 const missing=[['PAYFAST_MERCHANT_ID',merchantId],['PAYFAST_MERCHANT_KEY',merchantKey],['PAYFAST_PASSPHRASE',passphrase]].filter(x=>!x[1]).map(x=>x[0]);if(missing.length)throw httpError(503,`PayFast is not configured. Missing: ${missing.join(', ')}`,'payfast_not_configured');
 const vatCents=Math.round(spec.subtotalCents*.15),totalCents=spec.subtotalCents+vatCents,promoRef=db.collection('promotions').doc(),payRef=db.collection('promotionPayments').doc();
 const api=String(process.env.PUBLIC_API_URL||'').replace(/\/$/,'');if(!api.startsWith('https://'))throw httpError(503,'Set PUBLIC_API_URL to your HTTPS Render URL.');
 const fields={merchant_id:merchantId,return_url:`${api}/payment-return?payment=${payRef.id}&kind=promotion`,cancel_url:`${api}/payment-cancel?payment=${payRef.id}&kind=promotion`,notify_url:`${api}/api/payments/payfast/itn`,name_first:'NT',name_last:'Promote',email_address:String(req.user.claims?.email||'customer@n-technologies.co.za'),m_payment_id:payRef.id,amount:(totalCents/100).toFixed(2),item_name:`NT Promote ${promoRef.id}`,custom_str1:'nt_promotion',custom_str2:req.user.phone,custom_str3:promoRef.id};
 fields.signature=signature(fields,passphrase);const now=admin.firestore.FieldValue.serverTimestamp();
 await db.runTransaction(async tx=>{tx.create(promoRef,{ownerPhone:req.user.phone,reelId,creativeType:(String(reel.type||'').toLowerCase()==='live'||reel.isLive===true)?'LIVE':'VIDEO',goal,objective,packId:custom?'custom':packId,subtotalCents:spec.subtotalCents,vatCents,totalCents,hours:spec.hours,estimatedFollowersLow:spec.followersLow,estimatedFollowersHigh:spec.followersHigh,status:'awaiting_payment',metrics:{impressions:0,videoViews:0,newFollowers:0,profileViews:0,likes:0,comments:0},createdAt:now,updatedAt:now});tx.create(payRef,{type:'promotion',promotionId:promoRef.id,phone:req.user.phone,amountCents:totalCents,subtotalCents:spec.subtotalCents,vatCents,status:'pending',provider:'payfast',sandbox:process.env.PAYFAST_SANDBOX!=='false',createdAt:now});});
 res.status(201).json({checkoutUrl:`${baseUrl()}/eng/process`,fields,paymentId:payRef.id,promotionId:promoRef.id,subtotalCents:spec.subtotalCents,vatCents,totalCents});
}));
module.exports=router;
