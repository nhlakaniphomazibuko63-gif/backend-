"use strict";
const express=require('express');
const crypto=require('node:crypto');
const {getDb,admin}=require('../lib/firebase');
const {httpError,asyncRoute,normPhone}=require('../lib/http');
const {secureTokenMatches,normaliseZapierSale}=require('../lib/selar-relay');
const {applyCreatorEarningInTransaction}=require('../lib/wallet-ledger');
const router=express.Router();
const DAY=86400000;
const PRODUCTS=require('../lib/creator-selar-products');
const db=()=>getDb();
const ts=()=>admin.firestore.FieldValue.serverTimestamp();
const sha=v=>crypto.createHash('sha256').update(String(v)).digest('hex');
const ms=v=>typeof v?.toMillis==='function'?v.toMillis():Date.parse(v||0)||0;
function emailOf(req){return String(req.body.selarEmail||req.user.claims?.email||'').trim().toLowerCase().slice(0,254);}
function validEmail(v){return /^\S+@\S+\.\S+$/.test(v);}
function amountRand(c){return `R${(Number(c||0)/100).toFixed(2)}`;}
function ownerOf(x){return normPhone(x.userPhone||x.userId||x.ownerPhone||x.authorPhone||x.authorId||'');}
async function activeCreatorSub(subscriberPhone,creatorPhone){
 const id=sha(`${normPhone(creatorPhone)}:${normPhone(subscriberPhone)}`),s=await db().collection('creatorSubscriptions').doc(id).get();
 const x=s.data()||{};return s.exists&&x.status==='active'&&ms(x.expiresAt)>Date.now();
}
router.get('/studio',asyncRoute(async(req,res)=>{
 const phone=req.user.phone,userRef=db().collection('users').doc(phone),[u,subs,ledger,boosts]=await Promise.all([
  userRef.get(),db().collection('creatorSubscriptions').where('creatorPhone','==',phone).get(),db().collection('walletLedger').where('creatorPhone','==',phone).get(),db().collection('promotions').where('ownerPhone','==',phone).get()
 ]);
 const now=Date.now(),activeSubs=subs.docs.map(d=>({id:d.id,...d.data()})).filter(x=>x.status==='active'&&ms(x.expiresAt)>now);
 const rows=ledger.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>ms(b.createdAt)-ms(a.createdAt));
 const totalEarnedCents=rows.reduce((n,x)=>n+Number(x.netCents??x.creatorEarningsCents??0),0);
 const monthStart=new Date(new Date().getFullYear(),new Date().getMonth(),1).getTime();
 const monthEarnedCents=rows.filter(x=>ms(x.createdAt)>=monthStart).reduce((n,x)=>n+Number(x.netCents??x.creatorEarningsCents??0),0);
 const withdrawals=await db().collection('withdrawals').where('userPhone','==',phone).get();
 const reserved=withdrawals.docs.map(d=>d.data()||{}).filter(x=>['pending','approved','paid'].includes(x.status)).reduce((n,x)=>n+Number(x.amountCents||0),0);
 const balanceCents=Math.max(0,totalEarnedCents-reserved);
 const boostRows=boosts.docs.map(d=>({id:d.id,...d.data()})).filter(x=>x.status==='active'&&ms(x.expiresAt)>now);
 res.set('Cache-Control','no-store').json({ok:true,subscriptionPriceRand:Number(u.data()?.creatorSubscriptionPriceRand||0)||null,subscriberCount:activeSubs.length,monthlyEarningsCents:monthEarnedCents,totalEarnedCents,balanceCents,recentEarnings:rows.slice(0,30).map(x=>({id:x.id,type:x.sourceType||x.type||'earning',what:x.what||x.sourceType||'Earning',grossCents:Number(x.grossCents||0),netCents:Number(x.netCents??x.creatorEarningsCents??0),createdAt:ms(x.createdAt)?new Date(ms(x.createdAt)).toISOString():null})),activeBoosts:boostRows.map(x=>({id:x.id,reelId:x.reelId,durationDays:x.durationDays,expiresAt:x.expiresAt,createdAt:x.createdAt}))});
}));
router.put('/subscription-price',asyncRoute(async(req,res)=>{
 const raw=req.body.priceRand,price=raw===null||raw===''?null:Number(raw);
 if(price!==null&&![49,99,199].includes(price))throw httpError(400,'Choose R49, R99, R199 or turn subscriptions off.');
 await db().collection('users').doc(req.user.phone).set({creatorSubscriptionPriceRand:price,creatorSubscriptionPriceUpdatedAt:ts()},{merge:true});
 res.json({ok:true,priceRand:price});
}));
router.get('/profile/:creatorPhone',asyncRoute(async(req,res)=>{
 const creator=normPhone(req.params.creatorPhone);if(!creator)throw httpError(400,'Creator account is invalid.');
 const s=await db().collection('users').doc(creator).get();if(!s.exists)throw httpError(404,'Creator not found.');
 const u=s.data()||{};res.set('Cache-Control','no-store').json({creatorPhone:creator,username:u.username||u.userName||'',name:u.name||u.displayName||'',photo:u.photo||u.photoURL||'',subscriptionPriceRand:Number(u.creatorSubscriptionPriceRand||0)||null});
}));
router.post('/checkout-intents',asyncRoute(async(req,res)=>{
 const productKey=String(req.body.productKey||''),spec=PRODUCTS[productKey];if(!spec)throw httpError(400,'Choose a valid Selar product.');const purpose=String(req.body.purpose||'');const intentKind=purpose==='set_price'&&spec.kind==='creator_subscription'?'subscription_setup':spec.kind;
 const email=emailOf(req);if(!validEmail(email))throw httpError(400,'Enter the email address you will use at Selar.');
 const creatorPhone=normPhone(req.body.creatorPhone||''),reelId=String(req.body.reelId||'').trim();let targetCreatorPhone=req.user.phone;
 if(intentKind==='subscription_setup'){
  // The creator's selected tier is only activated after the matching Selar sale is verified.
 }else if(intentKind==='creator_subscription'){
  if(!creatorPhone||creatorPhone===req.user.phone)throw httpError(400,'Choose a different creator to subscribe to.');targetCreatorPhone=creatorPhone;
  const creator=await db().collection('users').doc(creatorPhone).get();if(!creator.exists)throw httpError(404,'Creator account not found.');
  if(Number(creator.data()?.creatorSubscriptionPriceRand||0)*100!==spec.amountCents)throw httpError(409,'This creator is not offering that subscription price.');
  if(await activeCreatorSub(req.user.phone,creatorPhone))throw httpError(409,'You already have active access to this creator.');
 }else{
  if(!reelId)throw httpError(400,'Select a post first.');
  const post=await db().collection('reels').doc(reelId).get();if(!post.exists)throw httpError(404,'Post not found.');
  const x=post.data()||{};targetCreatorPhone=ownerOf(x);
  if(spec.kind==='paid_post'){
   if(!x.paidPost||Number(x.paidPostPriceCents)!==spec.amountCents)throw httpError(409,'This post is not configured for that unlock price.');
   if(targetCreatorPhone===req.user.phone)throw httpError(400,'You cannot purchase your own paid post.');
  }else if(spec.kind==='boost'){
   if(targetCreatorPhone!==req.user.phone)throw httpError(403,'You can only boost your own post.');
   if(!['video','photo'].includes(String(x.type||'').toLowerCase()))throw httpError(400,'Only your photo or video posts can be boosted.');
  }
 }
 const id=crypto.randomUUID(),intentRef=db().collection('selarCreatorIntents').doc(id),matchRef=db().collection('selarCreatorIntentMatches').doc(sha(`${email}:${spec.slug}`));
 await db().runTransaction(async tx=>{const prior=await tx.get(matchRef);if(prior.exists){const old=await tx.get(db().collection('selarCreatorIntents').doc(String(prior.data()?.intentId||'')));if(old.exists&&old.data()?.status==='pending'&&ms(old.data()?.expiresAt)>Date.now())throw httpError(409,'You already have a pending checkout for this Selar product. Complete it or wait for it to expire before starting another.');}
  tx.create(intentRef,{id,uid:req.user.uid,buyerPhone:req.user.phone,buyerEmail:email,productKey,kind:intentKind,productSlug:spec.slug,amountCents:spec.amountCents,currency:'ZAR',creatorPhone:targetCreatorPhone,reelId:reelId||null,durationDays:spec.days||null,status:'pending',createdAt:ts(),expiresAt:admin.firestore.Timestamp.fromMillis(Date.now()+48*60*60*1000)});tx.set(matchRef,{intentId:id,buyerEmail:email,productSlug:spec.slug,updatedAt:ts()});});
 res.status(201).json({ok:true,intentId:id,status:'pending',checkoutUrl:`https://selar.com/${spec.slug}`,productKey,amountCents:spec.amountCents});
}));
router.get('/checkout-intents/:id',asyncRoute(async(req,res)=>{
 const ref=db().collection('selarCreatorIntents').doc(String(req.params.id)),s=await ref.get();if(!s.exists)throw httpError(404,'Payment check not found.');const x=s.data()||{};if(normPhone(x.buyerPhone)!==req.user.phone)throw httpError(403,'This payment check belongs to another account.');
 res.set('Cache-Control','no-store').json({ok:true,status:x.status||'pending',verified:x.status==='verified',message:x.status==='verified'?'Payment verified.':x.status==='rejected'?'Payment could not be confirmed.':'Payment not confirmed yet.'});
}));
router.post('/posts/:reelId/paid',asyncRoute(async(req,res)=>{
 const price=Number(req.body.priceRand);if(![20,50,100].includes(price))throw httpError(400,'Choose R20, R50 or R100.');
 const ref=db().collection('reels').doc(String(req.params.reelId)),s=await ref.get();if(!s.exists)throw httpError(404,'Post not found.');const x=s.data()||{};if(ownerOf(x)!==req.user.phone)throw httpError(403,'You can only change your own post.');
 await ref.set({paidPost:true,paidPostPriceCents:price*100,paidPostOwnerPhone:req.user.phone,paidPostUpdatedAt:ts()},{merge:true});res.json({ok:true,paidPost:true,priceRand:price});
}));
router.get('/posts/:reelId/access',asyncRoute(async(req,res)=>{
 const reelId=String(req.params.reelId),s=await db().collection('reels').doc(reelId).get();if(!s.exists)throw httpError(404,'Post not found.');const x=s.data()||{},creator=ownerOf(x);if(!x.paidPost||creator===req.user.phone)return res.json({unlocked:true});
 const id=sha(`${reelId}:${req.user.phone}`),u=await db().collection('paidPostUnlocks').doc(id).get();res.set('Cache-Control','no-store').json({unlocked:u.exists&&u.data()?.status==='verified',priceRand:Number(x.paidPostPriceCents||0)/100});
}));
async function handleSelarWebhook(req,res){
 const secret=String(process.env.SELAR_ZAPIER_WEBHOOK_TOKEN||'').trim();if(!secret)return res.status(503).json({error:'SELAR_ZAPIER_WEBHOOK_TOKEN is not configured on Render.'});
 const supplied=String(req.headers['x-nt-selar-hook-token']||req.headers.authorization||'').replace(/^Bearer\s+/i,'').trim();if(!secureTokenMatches(supplied,secret))return res.status(401).json({error:'Webhook authentication failed.'});
 const sale=normaliseZapierSale(req.body||{});if(!['selar.new_sale','new_sale','sale.created','paid',''].includes(sale.event))return res.status(200).json({ok:true,ignored:true,reason:'not_new_sale'});
 if(!['paid','successful','success','completed','complete'].includes(sale.status))return res.status(200).json({ok:true,ignored:true,reason:'not_paid'});
 if(!sale.orderId||!validEmail(sale.email))return res.status(400).json({error:'Map the Selar Order ID and buyer email in the Zapier action.'});
 const spec=Object.entries(PRODUCTS).find(([,p])=>p.slug===sale.productSlug)?.[1];if(!spec)return res.status(200).json({ok:true,ignored:true,reason:'unknown_product'});
 if(sale.currency!=='ZAR'||Math.round(sale.amount*100)!==spec.amountCents)return res.status(400).json({error:'Selar product amount or currency does not match the configured NT product.'});
 const dbx=db(),eventRef=dbx.collection('selarCreatorPaymentEvents').doc(sha(sale.orderId));let granted=false;
 await dbx.runTransaction(async tx=>{
  const prior=await tx.get(eventRef);if(prior.exists){granted=prior.data()?.granted===true;return;}
  const matchRef=dbx.collection('selarCreatorIntentMatches').doc(sha(`${sale.email}:${sale.productSlug}`)),match=await tx.get(matchRef);if(!match.exists)throw httpError(409,'No pending NT checkout matches this Selar buyer and product.');
  const intentDocRef=dbx.collection('selarCreatorIntents').doc(String(match.data()?.intentId||'')),intentSnap=await tx.get(intentDocRef);if(!intentSnap.exists)throw httpError(409,'The NT checkout intent could not be found.');
  const intentDoc=intentSnap,intent=intentDoc.data()||{};
  if(ms(intent.expiresAt)<=Date.now()||Number(intent.amountCents)!==spec.amountCents||![spec.kind,'subscription_setup'].includes(intent.kind))throw httpError(400,'The pending NT checkout has expired or does not match the sale.');
  if(intent.kind==='subscription_setup'){
   tx.set(dbx.collection('users').doc(intent.buyerPhone),{creatorSubscriptionPriceRand:spec.amountCents/100,creatorSubscriptionPriceSetAt:ts()},{merge:true});
  }else if(spec.kind==='creator_subscription'){
   const subId=sha(`${intent.creatorPhone}:${intent.buyerPhone}`),subRef=dbx.collection('creatorSubscriptions').doc(subId),old=await tx.get(subRef),start=Math.max(Date.now(),ms(old.data()?.expiresAt)),end=start+30*DAY;
   tx.set(subRef,{creatorPhone:intent.creatorPhone,subscriberPhone:intent.buyerPhone,planKey:intent.productKey,priceCents:spec.amountCents,status:'active',startedAt:admin.firestore.Timestamp.fromMillis(start),expiresAt:admin.firestore.Timestamp.fromMillis(end),lastOrderId:sale.orderId,updatedAt:ts(),createdAt:old.exists?(old.data()?.createdAt||ts()):ts()},{merge:true});
   tx.set(dbx.collection('users').doc(intent.buyerPhone).collection('creatorSubscriptions').doc(intent.creatorPhone),{creatorPhone:intent.creatorPhone,status:'active',expiresAt:admin.firestore.Timestamp.fromMillis(end),lastOrderId:sale.orderId,updatedAt:ts()},{merge:true});
   tx.set(dbx.collection('users').doc(intent.buyerPhone),{creatorSubscriptions:{[intent.creatorPhone]:{creatorPhone:intent.creatorPhone,status:'active',expiresAt:admin.firestore.Timestamp.fromMillis(end),lastOrderId:sale.orderId}}},{merge:true});
   applyCreatorEarningInTransaction(tx,dbx,{creatorPhone:intent.creatorPhone,grossCents:spec.amountCents,sourceType:'creator_subscription',sourceId:sale.orderId,whoPhone:intent.buyerPhone,what:'Creator subscription · 30 days',metadata:{planKey:intent.productKey,productSlug:sale.productSlug}});
  }else if(spec.kind==='paid_post'){
   const unlockRef=dbx.collection('paidPostUnlocks').doc(sha(`${intent.reelId}:${intent.buyerPhone}`));
   tx.set(unlockRef,{reelId:intent.reelId,creatorPhone:intent.creatorPhone,buyerPhone:intent.buyerPhone,status:'verified',orderId:sale.orderId,amountCents:spec.amountCents,createdAt:ts()},{merge:true});
   tx.set(dbx.collection('users').doc(intent.buyerPhone).collection('paidPostUnlocks').doc(intent.reelId),{reelId:intent.reelId,status:'verified',orderId:sale.orderId,createdAt:ts()},{merge:true});
   applyCreatorEarningInTransaction(tx,dbx,{creatorPhone:intent.creatorPhone,grossCents:spec.amountCents,sourceType:'paid_post_unlock',sourceId:sale.orderId,whoPhone:intent.buyerPhone,what:'Paid post unlock',metadata:{reelId:intent.reelId,productSlug:sale.productSlug}});
  }else{
   const reelRef=dbx.collection('reels').doc(intent.reelId),post=await tx.get(reelRef);if(!post.exists)throw httpError(404,'Boosted post no longer exists.');
   const end=Math.max(Date.now(),ms(post.data()?.boostedUntil))+Number(spec.days)*DAY,promoRef=dbx.collection('promotions').doc();
   tx.create(promoRef,{ownerPhone:intent.buyerPhone,reelId:intent.reelId,creativeType:'VIDEO',goal:'Boost post',objective:'More video views',status:'active',provider:'selar',selarOrderId:sale.orderId,amountCents:spec.amountCents,durationDays:spec.days,activatedAt:ts(),expiresAt:admin.firestore.Timestamp.fromMillis(end),metrics:{impressions:0,videoViews:0,newFollowers:0,profileViews:0,likes:0,comments:0},createdAt:ts(),updatedAt:ts()});
   tx.set(reelRef,{boosted:true,boostedUntil:admin.firestore.Timestamp.fromMillis(end),activeBoostId:promoRef.id},{merge:true});
  }
  tx.update(intentDoc.ref,{status:'verified',orderId:sale.orderId,verifiedAt:ts(),selarAmount:sale.amount,currency:sale.currency});
  tx.delete(matchRef);tx.create(eventRef,{provider:'selar_via_zapier',orderId:sale.orderId,productSlug:sale.productSlug,productKey:intent.productKey,kind:intent.kind,buyerPhone:intent.buyerPhone,buyerEmail:sale.email,amountCents:spec.amountCents,currency:'ZAR',granted:true,receivedAt:ts()});granted=true;
 });
 res.set('Cache-Control','no-store');return res.status(200).json({ok:true,granted,productSlug:sale.productSlug});
}
router.handleSelarWebhook=handleSelarWebhook;
router.PRODUCTS=PRODUCTS;
module.exports=router;
