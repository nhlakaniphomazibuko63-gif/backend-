'use strict';
// Render injects Environment Variables into process.env. dotenv is only a local fallback
// and must never overwrite values configured in Render.
require('dotenv').config({ override: false });
const express=require('express');
const cors=require('cors');
const helmet=require('helmet');
const rateLimit=require('express-rate-limit');
const {initFirebase,getDb,admin}=require('./src/lib/firebase');
const {requireFirebaseUser}=require('./src/lib/auth');
const {asyncRoute,httpError}=require('./src/lib/http');
const authRoutes=require('./src/routes/auth');
const paymentRoutes=require('./src/routes/payments');
const socialRoutes=require('./src/routes/social');
const giftRoutes=require('./src/routes/social-gifts');
const liveRoutes=require('./src/routes/live');
const reelRoutes=require('./src/routes/reels');
const profileRoutes=require('./src/routes/profile');
const commentRoutes=require('./src/routes/comments');
const searchRoutes=require('./src/routes/search');
const premiumRoutes=require('./src/routes/premium');
const earningSettlementRoutes=require('./src/routes/earning-settlements');
const presenceRoutes=require('./src/routes/presence');
const ownerAnalyticsRoutes=require('./src/routes/owner-analytics');
const {validateItn}=require('./src/lib/payfast');
const momentsRoutes=require('./src/routes/moments');
const groupsRoutes=require('./src/routes/groups');
const chatRoutes=require('./src/routes/chats');
const promotionRoutes=require('./src/routes/promotions');
const promotionPaymentRoutes=require('./src/routes/promotion-payments');
const liveLocationRoutes=require('./src/routes/live-location');
const businessPaymentModule=require('./src/routes/business-payments');
const subscriptionModule=require('./src/routes/subscriptions');
const callsModule=require('./src/routes/calls');
const offlineRoutes=require('./src/routes/offline');
const notificationRoutes=require('./src/routes/notifications');
const premiumModule=require('./src/routes/premium');

const app=express();app.set('trust proxy',1);app.disable('x-powered-by');
app.use(helmet({crossOriginResourcePolicy:{policy:'cross-origin'}}));
// Keep production origins from APP_ORIGIN and explicitly allow local VS Code Live Server.
// Do not use a wildcard: Firestore-backed APIs remain protected by Firebase authentication.
const configuredOrigins=String(process.env.APP_ORIGIN||'https://nt-1-mu.vercel.app').split(',').map(v=>v.trim()).filter(Boolean);
const localDevOrigins=['http://127.0.0.1:5500','http://localhost:5500'];
const origins=[...new Set([...configuredOrigins,...localDevOrigins])];
app.use(cors({origin(origin,cb){
 if(!origin||origins.includes('*')||origins.includes(origin))return cb(null,true);
 console.warn(`[NT CORS] Blocked origin: ${origin}`);
 return cb(null,false);
},methods:['GET','POST','PUT','PATCH','DELETE','OPTIONS'],allowedHeaders:['Content-Type','Authorization','Range','X-NT-Selar-Hook-Token'],exposedHeaders:['Content-Range','Accept-Ranges','Content-Disposition'],maxAge:86400,optionsSuccessStatus:204}));
app.use(express.urlencoded({extended:false,limit:'100kb'}));app.use(express.json({limit:'1mb',verify:(req,res,buf)=>{req.rawBody=Buffer.from(buf);}}));
const authLimiter=rateLimit({windowMs:Number(process.env.AUTH_RATE_LIMIT_WINDOW_MS||900000),max:Number(process.env.AUTH_RATE_LIMIT_MAX||12),standardHeaders:true,legacyHeaders:false,message:{error:'Too many attempts. Please wait and try again.'}});
app.get('/health',(_req,res)=>res.json({ok:true,service:'nt-technologies-api',project:process.env.FIREBASE_PROJECT_ID||'n-technologies-d88d0',time:new Date().toISOString()}));
// Deployment fingerprint: verify the exact code revision serving this API.
app.get('/api/version',(_req,res)=>res.set('Cache-Control','no-store').json({version:'notifications-v1+reel-delete-v1+sound-v1+push-v1+private-v1'}));
app.post('/api/premium/selar/webhook',asyncRoute(premiumModule.handleSelarWebhook));
app.use('/api/auth/login',authLimiter);app.use('/api/auth/signup',authLimiter);app.use('/api/auth/forgot-pin',authLimiter);app.use('/api/auth',authRoutes);

// Public PayFast ITN callbacks. New Business billing is isolated from existing payment modules.
app.post('/api/business-payments/itn',asyncRoute(businessPaymentModule.handleItn));

// Public PayFast ITN callback. Promotion accounting is isolated from the existing coin checkout route.
app.post('/api/payments/payfast/itn',asyncRoute(async(req,res)=>{
 const data=req.body||{};await validateItn(data);const id=String(data.m_payment_id||'');if(!id)throw httpError(400,'Missing payment reference.');
 const promoRef=getDb().collection('promotionPayments').doc(id),promoSnap=await promoRef.get();
 if(promoSnap.exists){await getDb().runTransaction(async tx=>{const snap=await tx.get(promoRef);if(!snap.exists)throw httpError(404,'Unknown promotion payment reference.');const p=snap.data();if(p.status==='complete')return;
  if(data.payment_status!=='COMPLETE'||Math.round(Number(data.amount_gross)*100)!==p.amountCents||String(data.custom_str1||'')!=='nt_promotion'||String(data.custom_str2||'')!==p.phone||String(data.custom_str3||'')!==p.promotionId)throw httpError(400,'Promotion payment details do not match the pending checkout.');
  const pr=getDb().collection('promotions').doc(p.promotionId),ps=await tx.get(pr);if(!ps.exists)throw httpError(404,'Promotion order not found.');
  tx.update(promoRef,{status:'complete',pfPaymentId:String(data.pf_payment_id||''),completedAt:admin.firestore.FieldValue.serverTimestamp()});tx.update(pr,{status:'pending_review',paidAt:admin.firestore.FieldValue.serverTimestamp(),pfPaymentId:String(data.pf_payment_id||''),updatedAt:admin.firestore.FieldValue.serverTimestamp()});tx.create(getDb().collection('walletLedger').doc(),{type:'promotion_payment',phone:p.phone,promotionId:p.promotionId,amountCents:p.amountCents,subtotalCents:p.subtotalCents,vatCents:p.vatCents,paymentId:id,createdAt:admin.firestore.FieldValue.serverTimestamp()});tx.set(getDb().collection('platformAccounts').doc('nt_owner'),{promoteRevenueCents:admin.firestore.FieldValue.increment(p.subtotalCents),promoteVatCollectedCents:admin.firestore.FieldValue.increment(p.vatCents),updatedAt:admin.firestore.FieldValue.serverTimestamp()},{merge:true});
 });return res.status(200).send('OK');}
 const subscriptionHandled=await subscriptionModule.handleItn(data);if(subscriptionHandled)return res.status(200).send('OK');
 const ref=getDb().collection('coinPayments').doc(id);await getDb().runTransaction(async tx=>{const snap=await tx.get(ref);if(!snap.exists)throw httpError(404,'Unknown payment reference.');const p=snap.data();if(p.status==='complete')return;
  if(data.payment_status!=='COMPLETE'||Math.round(Number(data.amount_gross)*100)!==p.amountCents||String(data.custom_str1||'')!==p.phone||Number(data.custom_str2)!==p.coins)throw httpError(400,'Payment details do not match the pending checkout.');
  tx.set(getDb().collection('users').doc(p.phone),{wallet:{coins:admin.firestore.FieldValue.increment(p.coins)}},{merge:true});tx.update(ref,{status:'complete',pfPaymentId:String(data.pf_payment_id||''),completedAt:admin.firestore.FieldValue.serverTimestamp()});tx.create(getDb().collection('walletLedger').doc(),{type:'coin_purchase',phone:p.phone,coins:p.coins,amountCents:p.amountCents,paymentId:id,createdAt:admin.firestore.FieldValue.serverTimestamp()});
 });res.status(200).send('OK');
}));
app.use('/api/calls',requireFirebaseUser,callsModule.router);
app.use('/api/offline',requireFirebaseUser,offlineRoutes);
app.use('/api/notifications',requireFirebaseUser,notificationRoutes);
// Old Reel-owner repair route intentionally disabled; repair workflow was cancelled.
app.use('/api/payments',requireFirebaseUser,paymentRoutes);
app.use('/api/reels',requireFirebaseUser,commentRoutes);
app.use('/api/search',requireFirebaseUser,searchRoutes);
app.use('/api',requireFirebaseUser,socialRoutes);
app.use('/api',requireFirebaseUser,subscriptionModule.router);
app.use('/api/premium',requireFirebaseUser,premiumRoutes);
app.use('/api/owner',requireFirebaseUser,ownerAnalyticsRoutes);
app.use('/api',requireFirebaseUser,earningSettlementRoutes);
app.use('/api/presence',requireFirebaseUser,presenceRoutes);
app.use('/api/reels',requireFirebaseUser,reelRoutes);
app.use('/api/profile',requireFirebaseUser,profileRoutes);
app.use('/api/businesses',requireFirebaseUser,require('./src/routes/businesses'));
app.use('/api/business-payments',requireFirebaseUser,businessPaymentModule.router);
app.use('/api/promotions/payfast',requireFirebaseUser,promotionPaymentRoutes);
app.use('/api/promotions',requireFirebaseUser,promotionRoutes);
app.use('/api/gifts',requireFirebaseUser,giftRoutes);
app.use('/api/live',requireFirebaseUser,liveRoutes);
app.use('/api/live-location',requireFirebaseUser,liveLocationRoutes);
app.use('/api/moments',requireFirebaseUser,momentsRoutes);
app.use('/api/groups',requireFirebaseUser,groupsRoutes);
app.use('/api/chats',requireFirebaseUser,chatRoutes);
app.get('/payment-return',(_req,res)=>res.status(200).send('<!doctype html><meta name="viewport" content="width=device-width"><title>NT Technologies</title><h2>Payment return received</h2><p>Your coins are added only after PayFast confirms the transaction. Return to NT Technologies.</p>'));
app.get('/payment-cancel',(_req,res)=>res.status(200).send('<!doctype html><meta name="viewport" content="width=device-width"><title>NT Technologies</title><h2>Payment cancelled</h2><p>No coins were added. Return to NT Technologies.</p>'));
app.use((req,res)=>res.status(404).json({error:'Route not found',path:req.path}));
function isFirestoreQuotaError(err){const code=String(err?.code??'').toUpperCase();const message=String(err?.message||err?.details||'').toLowerCase();return code==='8'||code==='RESOURCE_EXHAUSTED'||code==='GRPC_STATUS_RESOURCE_EXHAUSTED'||message.includes('quota exceeded')||message.includes('resource_exhausted');}
app.use((err,_req,res,_next)=>{console.error('[NT API]',err);if(isFirestoreQuotaError(err))return res.status(503).set('Retry-After','300').json({error:'Quota exceeded, try later',code:'firestore_quota_exceeded'});const status=Number(err.status)||500;res.status(status).json({error:status>=500?'Server error':err.message,code:err.code||'server_error'});});
const port=Number(process.env.PORT||3000);
const payfastMissing=['PAYFAST_MERCHANT_ID','PAYFAST_MERCHANT_KEY','PAYFAST_PASSPHRASE'].filter(k=>!String(process.env[k]||'').trim());
console.log(`[NT PayFast] mode=${process.env.PAYFAST_SANDBOX !== 'false' ? 'sandbox' : 'production'}; configured=${payfastMissing.length===0}; missing=${payfastMissing.length?payfastMissing.join(','):'none'}`);
// Shared maintenance-job circuit breaker: a Firestore quota error pauses every
// scheduled Firestore maintenance task instead of letting independent intervals retry.
let ntQuotaBlockedUntil=0,ntQuotaBackoffMs=5*60*1000;
const ntMaintenanceRunning=new Set();
function runMaintenanceJob(name,job){
 if(Date.now()<ntQuotaBlockedUntil||ntMaintenanceRunning.has(name))return;
 ntMaintenanceRunning.add(name);
 Promise.resolve().then(job).then(()=>{if(ntQuotaBlockedUntil&&Date.now()>=ntQuotaBlockedUntil){ntQuotaBlockedUntil=0;ntQuotaBackoffMs=5*60*1000;}}).catch(err=>{
  if(isFirestoreQuotaError(err)){
   ntQuotaBlockedUntil=Date.now()+ntQuotaBackoffMs;
   console.error(`[NT Maintenance] Firestore quota exceeded; pausing scheduled reads/writes for ${Math.round(ntQuotaBackoffMs/60000)} minute(s).`);
   ntQuotaBackoffMs=Math.min(ntQuotaBackoffMs*2,30*60*1000);
  }else console.error(`[NT Maintenance] ${name}:`,err?.message||err);
 }).finally(()=>ntMaintenanceRunning.delete(name));
}
try{initFirebase();
 // Live Location expiry: reduced from every 10 seconds to once per minute.
 setInterval(()=>runMaintenanceJob('live-location-expiry',async()=>{const count=await liveLocationRoutes.expireLiveLocationSessions();if(count)console.log(`[NT Live Location] Expired ${count} session(s).`);}),60000).unref?.();
 // Live heartbeat auto-end: at most once every 5 minutes, with a small bounded query.
 // A quota error activates the shared backoff above; no tight retry loop is possible.
 setInterval(()=>runMaintenanceJob('live-auto-end',async()=>{
  const now=Date.now(),snap=await getDb().collection('reels').where('status','==','live').limit(100).get();
  for(const d of snap.docs){const x=d.data()||{};if(x.type!=='live')continue;const hb=Number(x.lastHeartbeatAtMs||0)||(x.heartbeatAt?.toMillis?.()||0),started=x.startedAt?.toMillis?.()||Date.parse(x.startedAt)||0,last=hb||started;
   if(last&&now-last>60000){const endedAt=new Date().toISOString();await Promise.all([d.ref.set({status:'ended',endedAt,viewerCount:0,viewersCount:0,autoEnded:true,autoEndedReason:'heartbeat_timeout'},{merge:true}),getDb().collection('lives').doc(d.id).set({status:'ended',endedAt,viewerCount:0,viewersCount:0,autoEnded:true,autoEndedReason:'heartbeat_timeout'},{merge:true})]);}
  }
 }),5*60*1000).unref?.();
 // Scheduled call reminders: check every 30 seconds rather than every 10 seconds.
 setInterval(()=>runMaintenanceJob('scheduled-call-reminders',async()=>{const n=await callsModule.processScheduledCalls();if(n)console.log(`[NT Calls] Delivered ${n} scheduled reminder(s).`);}),30000).unref?.();
 // Missed-call cleanup: check every 30 seconds and share the quota circuit breaker.
 setInterval(()=>runMaintenanceJob('stale-calls',async()=>{const n=await callsModule.processStaleCalls();if(n)console.log(`[NT Calls] Marked ${n} unanswered call(s) missed.`);}),30000).unref?.();
 // Disappearing group-message cleanup: reduced from every minute to every 5 minutes.
 setInterval(()=>runMaintenanceJob('expired-group-messages',async()=>{const expired=await getDb().collectionGroup('messages').where('expiresAt','<=',admin.firestore.Timestamp.now()).limit(100).get();if(expired.empty)return;const batch=getDb().batch();expired.docs.forEach(d=>batch.delete(d.ref));await batch.commit();console.log(`[NT Groups] Expired ${expired.size} disappearing messages.`);}),5*60*1000).unref?.();
 app.listen(port,'0.0.0.0',()=>console.log(`NT Technologies API listening on ${port}`));}catch(e){console.error('Startup failed:',e.message);process.exit(1);}
