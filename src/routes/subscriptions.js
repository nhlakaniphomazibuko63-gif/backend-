'use strict';
const express=require('express');
const {getDb,admin}=require('../lib/firebase');
const {httpError,asyncRoute,normPhone}=require('../lib/http');
const {baseUrl,signature}=require('../lib/payfast');
const router=express.Router();
const db=()=>getDb();
const plans={
  'nt-premium':{id:'nt-premium',name:'NT Premium',priceEnv:'NT_PREMIUM_PRICE_RAND',features:['Premium profile badge','Enhanced creator tools','Premium content and profile features','Priority access to new NT features']},
  'nt-creator':{id:'nt-creator',name:'NT Creator',priceEnv:'NT_CREATOR_PRICE_RAND',features:['Creator analytics','Advanced publishing tools','Creator growth features','Subscription creator tools']}
};
function priceFor(plan){const fallback=plan.id==='nt-premium'?49:plan.id==='nt-creator'?99:null;const raw=process.env[plan.priceEnv];const n=raw===undefined||raw===''?fallback:Number(raw);return Number.isFinite(n)&&n>=10&&n<=5000?Math.round(n*100)/100:null;}
function periodEnd(from){return new Date(from.getTime()+30*24*60*60*1000);}
function millis(v){if(!v)return 0;if(typeof v.toMillis==='function')return v.toMillis();if(v instanceof Date)return v.getTime();const n=Date.parse(v);return Number.isFinite(n)?n:0;}
function publicSubscription(data={}){const end=millis(data.currentPeriodEnd);const active=!!data.planId&&end>Date.now()&&['active','cancelled'].includes(String(data.status||''));return {planId:data.planId||null,planName:data.planName||null,status:active?'active':(data.status==='pending'?'pending':'inactive'),currentPeriodEnd:end?new Date(end).toISOString():null,expiresAt:end?new Date(end).toISOString():null,cancelAtPeriodEnd:!!data.cancelAtPeriodEnd,active};}
router.get('/subscription-plans',asyncRoute(async(_req,res)=>{res.set('Cache-Control','no-store');const items=[{id:'free',name:'FREE',priceRand:0,currency:'ZAR',durationDays:0,duration:'No expiry',features:['Create account','Chat and calls','Post Moments and Reels','Watch and discover content','Use the full core NT app'],available:true,provider:'none'},...Object.values(plans).map(p=>({id:p.id,name:p.name,priceRand:priceFor(p),currency:'ZAR',durationDays:30,duration:'30 days',features:p.features,available:priceFor(p)!==null,provider:'PayFast'}))];res.json({items});}));
router.post('/subscription-plans/:planId/checkout',asyncRoute(async(req,res)=>{
 const plan=plans[String(req.params.planId||'')];if(!plan)throw httpError(404,'Subscription plan not found.');const amount=priceFor(plan);if(!amount)throw httpError(503,`Set ${plan.priceEnv} in Render Environment before enabling this plan.`,'subscription_plan_not_configured');
 const merchantId=String(process.env.PAYFAST_MERCHANT_ID||'').trim(),merchantKey=String(process.env.PAYFAST_MERCHANT_KEY||'').trim(),passphrase=String(process.env.PAYFAST_PASSPHRASE||'').trim();if(!merchantId||!merchantKey||!passphrase)throw httpError(503,'PayFast is not configured for subscriptions.','payfast_not_configured');
 const appOrigin=String(process.env.APP_ORIGIN||'https://nt-1-mu.vercel.app').split(',')[0].trim();if(!appOrigin.startsWith('https://'))throw httpError(503,'APP_ORIGIN must be an HTTPS application URL.');
 const ref=db().collection('subscriptionPayments').doc(),cents=Math.round(amount*100),api=String(process.env.PUBLIC_API_URL||'').replace(/\/$/,'');if(!api.startsWith('https://'))throw httpError(503,'Set PUBLIC_API_URL to the HTTPS Render API URL.');
 const fields={merchant_id:merchantId,merchant_key:merchantKey,return_url:`${appOrigin}/?nt_subscription=success&payment=${ref.id}`,cancel_url:`${appOrigin}/?nt_subscription=cancelled&payment=${ref.id}`,notify_url:`${api}/api/payments/payfast/itn`,name_first:'NT',name_last:'Subscriber',email_address:String(req.user.claims.email||'customer@n-technologies.co.za'),m_payment_id:ref.id,amount:(cents/100).toFixed(2),item_name:`${plan.name} · 30 days`,custom_str1:'nt_subscription',custom_str2:req.user.phone,custom_str3:plan.id};fields.signature=signature(fields,passphrase);
 await ref.create({phone:req.user.phone,planId:plan.id,planName:plan.name,amountCents:cents,currency:'ZAR',status:'pending',provider:'payfast',createdAt:admin.firestore.FieldValue.serverTimestamp()});res.status(201).json({checkoutUrl:`${baseUrl()}/eng/process`,fields,paymentId:ref.id,planId:plan.id,amountRand:amount});
}));
router.get('/my-subscription',asyncRoute(async(req,res)=>{const snap=await db().collection('users').doc(req.user.phone).get();const owner=normPhone(req.user.phone)===normPhone('0634557784');const sub=owner?{planId:'owner',planName:'Owner access',status:'active',currentPeriodEnd:admin.firestore.Timestamp.fromMillis(Date.now()+30*86400000)}:(snap.data()?.subscription||{});res.set('Cache-Control','no-store');res.json({owner,subscription:owner?{planId:'owner',planName:'Owner access',status:'active',currentPeriodEnd:null,expiresAt:null,cancelAtPeriodEnd:false,active:true}:publicSubscription(sub),plans:Object.values(plans).map(p=>({id:p.id,name:p.name,priceRand:priceFor(p),currency:'ZAR',durationDays:30,features:p.features,available:priceFor(p)!==null}))});}));
router.post('/my-subscription/cancel',asyncRoute(async(req,res)=>{const ref=db().collection('users').doc(req.user.phone);let result;await db().runTransaction(async tx=>{const snap=await tx.get(ref);const sub=snap.data()?.subscription||{};const end=millis(sub.currentPeriodEnd);if(!sub.planId||end<=Date.now()||!['active','cancelled'].includes(String(sub.status||'')))throw httpError(409,'There is no active subscription to cancel.');if(sub.cancelAtPeriodEnd){result=publicSubscription(sub);return;}const next={...sub,status:'active',cancelAtPeriodEnd:true,cancelRequestedAt:admin.firestore.FieldValue.serverTimestamp(),updatedAt:admin.firestore.FieldValue.serverTimestamp()};tx.set(ref,{subscription:next},{merge:true});result=publicSubscription({...sub,cancelAtPeriodEnd:true});});await db().collection('subscriptions').doc(req.user.phone).set({subscriberPhone:req.user.phone,userPhone:req.user.phone,planId:result.planId,planName:result.planName,status:'active',cancelAtPeriodEnd:true,currentPeriodEnd:admin.firestore.Timestamp.fromMillis(millis(result.currentPeriodEnd)),updatedAt:admin.firestore.FieldValue.serverTimestamp()},{merge:true});res.json({ok:true,subscription:result,message:'Renewal cancelled. Your access remains active until the current paid period ends.'});}));

// NT Studio: authenticated, owner-only posts and real engagement analytics.
router.get('/creator/studio',asyncRoute(async(req,res)=>{
 const phone=req.user.phone,dbRef=db(),userRef=dbRef.collection('users').doc(phone),since=admin.firestore.Timestamp.fromMillis(Date.now()-7*24*60*60*1000);
 const [userSnap,followersSnap,reelsSnap,followerEventsSnap]=await Promise.all([
  userRef.get(),userRef.collection('followers').get(),dbRef.collection('reels').orderBy('createdAt','desc').limit(5000).get(),userRef.collection('followerEvents').where('createdAt','>=',since).get().catch(()=>({docs:[]}))
 ]);
 const own=reelsSnap.docs.filter(d=>{const x=d.data()||{};const owner=normPhone(x.userPhone||x.userId||x.authorPhone||x.ownerPhone||x.authorId);return owner===phone&&x.deleted!==true;});
 const posts=await Promise.all(own.map(async d=>{
  const x=d.data()||{},[likes,comments,views]=await Promise.all([
   d.ref.collection('likes').get(),d.ref.collection('comments').get(),d.ref.collection('views').get()
  ]);
  const likesCount=Math.max(likes.size,Number(x.likesCount??x.likes??0)||0),commentsCount=Math.max(comments.size,Number(x.commentsCount||0)||0),viewsCount=Math.max(views.size,Number(x.viewsCount??x.views??0)||0);
  const thumbnail=String(x.thumbnail||x.thumbnailUrl||x.imageUrl||x.photoUrl||x.coverUrl||'');const media=String(x.media||x.mediaUrl||x.videoUrl||x.imageUrl||x.photoUrl||'');
  return {id:d.id,type:x.type||'video',caption:String(x.caption||x.title||x.text||''),thumbnail,media,views:viewsCount,likes:likesCount,comments:commentsCount,paidPost:x.paidPost===true,paidPostPriceCents:Number(x.paidPostPriceCents||0),boosted:x.boosted===true,boostedUntil:x.boostedUntil?.toDate?.().toISOString?.()||null,createdAt:x.createdAt?.toDate?.().toISOString?.()||null};
 }));
 posts.sort((a,b)=>Date.parse(b.createdAt||0)-Date.parse(a.createdAt||0));
 let views7d=0,likes7d=0,followers7d=0;
 for(const d of own){
  const [v,l]=await Promise.all([
   d.ref.collection('views').where('createdAt','>=',since).get(),
   d.ref.collection('likes').where('createdAt','>=',since).get()
  ]);views7d+=v.size;likes7d+=l.size;
 }
 followers7d=followerEventsSnap.docs.reduce((net,d)=>net+(String(d.data()?.action)==='follow'?1:String(d.data()?.action)==='unfollow'?-1:0),0);
 const stats={views:posts.reduce((n,x)=>n+x.views,0),followers:followersSnap.size,likes:posts.reduce((n,x)=>n+x.likes,0),posts:posts.length,views7d,followers7d,likes7d};
 res.set('Cache-Control','no-store').json({ok:true,posts,stats,windowDays:7,profile:{photo:String(userSnap.data()?.photo||userSnap.data()?.photoURL||userSnap.data()?.profilePhoto||''),bio:String(userSnap.data()?.bio||userSnap.data()?.about||''),username:String(userSnap.data()?.username||userSnap.data()?.userName||'')}});
}));

router.get('/creator/analytics',asyncRoute(async(req,res)=>{
 const ownerPhone=normPhone('0634557784'),phone=req.user.phone,userRef=db().collection('users').doc(phone),userSnap=await userRef.get(),user=userSnap.data()||{},sub=user.subscription||{};
 const end=millis(sub.currentPeriodEnd),active=!!sub.planId&&end>Date.now()&&['active','cancelled'].includes(String(sub.status||''));
 const owner=phone===ownerPhone;
 if(!owner&&!(active&&sub.planId==='nt-creator'))throw httpError(403,'Creator Analytics requires an active Creator subscription. Core NT features remain free.','creator_plan_required');
 const [reels,followers]=await Promise.all([db().collection('reels').limit(2000).get(),userRef.collection('followers').limit(10000).get()]);
 const own=reels.docs.filter(d=>{const x=d.data()||{};return normPhone(x.userId||x.userPhone||x.authorId||x.ownerPhone)===phone&&!x.deleted;});
 const stats=own.reduce((a,d)=>{const x=d.data()||{};a.views+=Number(x.viewsCount||x.views||0);a.likes+=Number(x.likesCount||x.likes||0);return a;},{views:0,likes:0,followers:followers.size,posts:own.length});
 res.set('Cache-Control','no-store');res.json({ok:true,owner,planName:owner?'Owner access':sub.planName||'NT Creator',stats});
}));
module.exports={router,handleItn:async function(data){
 const id=String(data.m_payment_id||'');if(!id)return false;const ref=db().collection('subscriptionPayments').doc(id),snap=await ref.get();if(!snap.exists)return false;await db().runTransaction(async tx=>{const pSnap=await tx.get(ref);if(!pSnap.exists)throw httpError(404,'Unknown subscription payment reference.');const p=pSnap.data();if(p.status==='complete')return;if(data.payment_status!=='COMPLETE'||Math.round(Number(data.amount_gross)*100)!==Number(p.amountCents)||String(data.custom_str1||'')!=='nt_subscription'||normPhone(data.custom_str2)!==normPhone(p.phone)||String(data.custom_str3||'')!==p.planId)throw httpError(400,'Subscription payment details do not match the pending checkout.');const userRef=db().collection('users').doc(p.phone),userSnap=await tx.get(userRef),old=userSnap.data()?.subscription||{},oldEnd=millis(old.currentPeriodEnd),start=Math.max(Date.now(),oldEnd),end=periodEnd(new Date(start)),next={planId:p.planId,planName:p.planName,status:'active',currentPeriodStart:admin.firestore.Timestamp.fromMillis(start),currentPeriodEnd:admin.firestore.Timestamp.fromDate(end),cancelAtPeriodEnd:false,updatedAt:admin.firestore.FieldValue.serverTimestamp(),lastPaymentId:id};tx.set(userRef,{subscription:next},{merge:true});tx.set(db().collection('subscriptions').doc(p.phone),{subscriberPhone:p.phone,userPhone:p.phone,planId:p.planId,planName:p.planName,status:'active',cancelAtPeriodEnd:false,currentPeriodStart:admin.firestore.Timestamp.fromMillis(start),currentPeriodEnd:admin.firestore.Timestamp.fromDate(end),lastPaymentId:id,updatedAt:admin.firestore.FieldValue.serverTimestamp()},{merge:true});tx.update(ref,{status:'complete',pfPaymentId:String(data.pf_payment_id||''),completedAt:admin.firestore.FieldValue.serverTimestamp(),periodEnd:end.toISOString()});tx.create(db().collection('walletLedger').doc(),{type:'subscription_payment',phone:p.phone,planId:p.planId,amountCents:p.amountCents,paymentId:id,createdAt:admin.firestore.FieldValue.serverTimestamp()});});return true;
}};
