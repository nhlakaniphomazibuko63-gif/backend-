'use strict';
const express=require('express');
const {getDb,admin}=require('../lib/firebase');
const {httpError,asyncRoute,normPhone}=require('../lib/http');
const {baseUrl,signature,validateItn}=require('../lib/payfast');
const {toMillis:toMs,rentActive,trialActive,businessLive,daysLeft,rentExpiryFromPayment}=require('../lib/business-billing-policy');
const {ensureBusinessBillingAccount}=require('../lib/business-billing-account');
const router=express.Router();
const OWNER_PHONE=normPhone('0634557784');
const stamp=()=>admin.firestore.FieldValue.serverTimestamp();
const clean=(v,n=180)=>String(v??'').trim().slice(0,n);
const phone=req=>normPhone(req.user.phone);
const isOwner=p=>normPhone(p)===OWNER_PHONE;
const isAdmin=p=>isOwner(p)||String(process.env.ADMIN_PHONES||'').split(',').map(normPhone).filter(Boolean).includes(normPhone(p));
const amountFor=(kind,boost)=>kind==='unlock'?19900:kind==='rent'?9900:({50:5000,100:10000,200:20000}[Number(boost)]||0);
async function ownBusiness(req,id){const ref=getDb().collection('businesses').doc(clean(id,150)),s=await ref.get();if(!s.exists)throw httpError(404,'Business Page not found.');if(normPhone(s.data().ownerPhone)!==phone(req))throw httpError(403,'You cannot manage this Business Page.');return {ref,data:s.data()};}
function requireAdmin(req){if(!isAdmin(req.user.phone))throw httpError(403,'Admin access required.','admin_required');}
router.get('/status',asyncRoute(async(req,res)=>{
 const db=getDb(),p=phone(req),account=await ensureBusinessBillingAccount(db,p),billing=account.data;
 const local=p.startsWith('27')?'0'+p.slice(2):p,variants=[...new Set([p,local,'+'+p])];const qs=await Promise.all(variants.map(v=>db.collection('businesses').where('ownerPhone','==',v).limit(100).get()));const docs=[...new Map(qs.flatMap(x=>x.docs).map(d=>[d.id,d])).values()];
 const items=docs.filter(d=>normPhone(d.data().ownerPhone)===p).map(d=>{const b=d.data(),active=rentActive(b),trialExpiry=b.trialExpiresAt||billing.trialExpiresAt||null,trialStart=b.trialStartedAt||billing.trialStartedAt||null,trial=trialActive({trialExpiresAt:trialExpiry}),live=active||trial;return {id:d.id,name:b.name||b.businessName||'Business Page',status:b.status||'draft',unlocked:billing.unlocked===true,rentActive:active,trialActive:trial,trialDaysLeft:daysLeft(trialExpiry),trialStartedAt:trialStart,trialExpiresAt:trialExpiry,trialStatus:trial?'active':(trialExpiry?'ended':'not_started'),businessLive:live,rentStatus:active?'active':trial?'trial':(b.status==='published'?'paused':'not_paid'),rentExpiresAt:b.rentExpiresAt||null,boostUntil:b.boostUntil||null};});
 res.set('Cache-Control','no-store');const trialExpiry=toMs(billing.trialExpiresAt);res.json({unlocked:billing.unlocked===true,owner:isOwner(p),trialStartedAt:billing.trialStartedAt||null,trialExpiresAt:billing.trialExpiresAt||null,trialActive:trialExpiry>Date.now(),trialDaysLeft:daysLeft(billing.trialExpiresAt),trialEnded:!!billing.trialExpiresAt&&trialExpiry<=Date.now(),items});
}));
router.post('/checkout',asyncRoute(async(req,res)=>{
 const db=getDb(),p=phone(req),kind=String(req.body.kind||''),boost=Number(req.body.boost||0),amountCents=amountFor(kind,boost),account=await ensureBusinessBillingAccount(db,p),billing=account.data;
 if(!['unlock','rent','boost'].includes(kind)||!amountCents)throw httpError(400,'Choose a valid Business Page payment.');
 if(kind==='unlock'&&billing.unlocked===true)throw httpError(409,'Business Page is already unlocked.');
 let businessRef=null,business=null,businessId='';
 if(kind!=='unlock'){
  businessId=clean(req.body.businessId,150);if(!businessId)throw httpError(400,'Business Page is required.');
  const own=await ownBusiness(req,businessId);businessRef=own.ref;business=own.data;
  if(kind==='rent'&&billing.unlocked!==true)throw httpError(403,'Pay the one-time R199 Business Page unlock before renting.');
  if(kind==='boost'&&!businessLive(business))throw httpError(403,'Your free trial or paid rent has expired. Renew R99 before boosting this paused Business Page.');
 }
 const merchantId=clean(process.env.PAYFAST_MERCHANT_ID,120),merchantKey=clean(process.env.PAYFAST_MERCHANT_KEY,120),passphrase=clean(process.env.PAYFAST_PASSPHRASE,200);
 const missing=[['PAYFAST_MERCHANT_ID',merchantId],['PAYFAST_MERCHANT_KEY',merchantKey],['PAYFAST_PASSPHRASE',passphrase]].filter(x=>!x[1]).map(x=>x[0]);
 if(missing.length)throw httpError(503,`PayFast is not configured. Missing: ${missing.join(', ')}`,'payfast_not_configured');
 const api=String(process.env.PUBLIC_API_URL||'').replace(/\/$/,'');if(!api.startsWith('https://'))throw httpError(503,'Set PUBLIC_API_URL to your existing HTTPS API URL.');
 const payRef=db.collection('businessPayments').doc(),fields={merchant_id:merchantId,return_url:`${api}/payment-return?payment=${payRef.id}&kind=business`,cancel_url:`${api}/payment-cancel?payment=${payRef.id}&kind=business`,notify_url:`${api}/api/business-payments/itn`,m_payment_id:payRef.id,amount:(amountCents/100).toFixed(2),item_name:kind==='unlock'?'NT Business Page Unlock':kind==='rent'?'NT Business Page Monthly Rent':'NT Business Page Boost',custom_str1:'nt_business',custom_str2:p,custom_str3:payRef.id,custom_str4:kind,custom_str5:businessId};
 fields.signature=signature(fields,passphrase);
 await payRef.create({type:'business_'+kind,kind,boost:kind==='boost'?boost:null,businessId:businessId||null,phone:p,amountCents,status:'pending',provider:'payfast',sandbox:process.env.PAYFAST_SANDBOX!=='false',createdAt:stamp()});
 res.status(201).json({checkoutUrl:`${baseUrl()}/eng/process`,fields,paymentId:payRef.id,kind,amountCents});
}));
async function handleItn(req,res){
 const data=req.body||{};await validateItn(data);
 const id=clean(data.m_payment_id,150);if(!id)throw httpError(400,'Missing Business Page payment reference.');
 const db=getDb(),ref=db.collection('businessPayments').doc(id),snap=await ref.get();if(!snap.exists)throw httpError(404,'Unknown Business Page payment reference.');
 const p=snap.data();if(p.status==='complete')return res.status(200).send('OK');
 if(String(data.merchant_id||'')!==String(process.env.PAYFAST_MERCHANT_ID||'')||data.payment_status!=='COMPLETE'||Math.round(Number(data.amount_gross)*100)!==p.amountCents||String(data.custom_str1||'')!=='nt_business'||normPhone(data.custom_str2)!==normPhone(p.phone)||String(data.custom_str3||'')!==id||String(data.custom_str4||'')!==p.kind||String(data.custom_str5||'')!==String(p.businessId||''))throw httpError(400,'Business Page payment details do not match the pending checkout.');
 const now=Date.now(),nowTs=admin.firestore.Timestamp.fromMillis(now),billingRef=db.collection('businessBillingAccounts').doc(normPhone(p.phone));
 await db.runTransaction(async tx=>{
  const current=await tx.get(ref);if(!current.exists)throw httpError(404,'Payment record not found.');if(current.data().status==='complete')return;
  const payment=current.data();
  let br=null,bs=null;if(payment.kind!=='unlock'){br=db.collection('businesses').doc(payment.businessId);bs=await tx.get(br);if(!bs.exists||normPhone(bs.data().ownerPhone)!==normPhone(payment.phone))throw httpError(404,'Business Page no longer exists for this payment.');}
  tx.update(ref,{status:'complete',pfPaymentId:String(data.pf_payment_id||''),completedAt:stamp()});
  if(payment.kind==='unlock'){
   tx.set(billingRef,{unlocked:true,unlockedAt:nowTs,unlockPaymentId:id,provider:'payfast',updatedAt:stamp()},{merge:true});
  }else if(payment.kind==='rent'){
   const expires=admin.firestore.Timestamp.fromMillis(rentExpiryFromPayment(now));
   tx.update(br,{rentExpiresAt:expires,rentStatus:'active',lastRentPaidAt:nowTs,lastRentPaymentId:id,status:'published',publishedToReels:true,publishedAt:bs.data().publishedAt||nowTs,updatedAt:stamp()});
  }else if(payment.kind==='boost'){
   const prior=toMs(bs.data().boostUntil),base=Math.max(now,prior),weight=payment.boost===50?1:payment.boost===100?2:3;
   tx.update(br,{boostUntil:admin.firestore.Timestamp.fromMillis(base+24*60*60*1000),boostWeight:weight,boostAmountCents:payment.amountCents,lastBoostPaidAt:nowTs,lastBoostPaymentId:id,updatedAt:stamp()});
  }
  const field=payment.kind==='unlock'?'businessUnlockRevenueCents':payment.kind==='rent'?'businessRentRevenueCents':'businessBoostRevenueCents';
  tx.set(db.collection('platformAccounts').doc('nt_owner'),{[field]:admin.firestore.FieldValue.increment(payment.amountCents),updatedAt:stamp()},{merge:true});
 });
 return res.status(200).send('OK');
}
router.get('/admin/overview',asyncRoute(async(req,res)=>{
 requireAdmin(req);const db=getDb();
 const [businessSnap,paySnap,accountSnap]=await Promise.all([db.collection('businesses').limit(1000).get(),db.collection('businessPayments').limit(1000).get(),db.collection('businessBillingAccounts').limit(1000).get()]);
 const now=Date.now(),accountByPhone=new Map(accountSnap.docs.map(d=>[normPhone(d.id),d.data()||{}])),businesses=businessSnap.docs.map(d=>{const b=d.data(),active=rentActive(b),account=accountByPhone.get(normPhone(b.ownerPhone))||{},trialExpiry=b.trialExpiresAt||account.trialExpiresAt||null,trialStart=b.trialStartedAt||account.trialStartedAt||null,trial=trialActive({trialExpiresAt:trialExpiry});return {id:d.id,name:b.name||b.businessName||'Business Page',ownerPhone:b.ownerPhone,status:b.status||'draft',rentActive:active,trialActive:trial,trialDaysLeft:daysLeft(trialExpiry),trialStartedAt:trialStart,trialExpiresAt:trialExpiry,trialStatus:trial?'active':(trialExpiry?'ended':'not_started'),trialEnded:!!trialExpiry&&!trial,rentStatus:active?'active':trial?'trial':(b.status==='published'?'paused':'not_paid'),rentExpiresAt:b.rentExpiresAt||null,boostUntil:b.boostUntil||null};});
 const knownOwners=new Set(businesses.map(b=>normPhone(b.ownerPhone)));
 for(const doc of accountSnap.docs){const a=doc.data()||{},p=normPhone(doc.id);if(!p||knownOwners.has(p)||!a.trialExpiresAt)continue;const trial=trialActive(a);businesses.push({id:null,name:'No current Business Page',ownerPhone:p,status:'no_page',rentActive:false,trialActive:trial,trialDaysLeft:daysLeft(a.trialExpiresAt),trialStartedAt:a.trialStartedAt||null,trialExpiresAt:a.trialExpiresAt,trialStatus:trial?'active':'ended',trialEnded:!trial,rentStatus:trial?'trial':'paused',rentExpiresAt:null,boostUntil:null,unlocked:a.unlocked===true});}
 const payments=paySnap.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>toMs(b.completedAt||b.createdAt)-toMs(a.completedAt||a.createdAt));
 const owners=new Map();for(const b of businesses){const k=normPhone(b.ownerPhone);if(!owners.has(k))owners.set(k,{phone:k,businesses:[]});owners.get(k).businesses.push(b);}
 res.set('Cache-Control','no-store');res.json({businesses,payments,owners:[...owners.values()],generatedAt:new Date(now).toISOString()});
}));
module.exports={router,handleItn};
