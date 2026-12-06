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

const app=express();app.set('trust proxy',1);app.disable('x-powered-by');
app.use(helmet({crossOriginResourcePolicy:{policy:'cross-origin'}}));
const origins=String(process.env.APP_ORIGIN||'https://nt-1-mu.vercel.app').split(',').map(v=>v.trim()).filter(Boolean);
app.use(cors({origin(origin,cb){if(!origin||origins.includes('*')||origins.includes(origin))return cb(null,true);return cb(new Error('Origin not allowed by CORS.'));},methods:['GET','POST','PUT','DELETE','OPTIONS'],allowedHeaders:['Content-Type','Authorization'],maxAge:86400}));
app.use(express.urlencoded({extended:false,limit:'100kb'}));app.use(express.json({limit:'1mb'}));
const authLimiter=rateLimit({windowMs:Number(process.env.AUTH_RATE_LIMIT_WINDOW_MS||900000),max:Number(process.env.AUTH_RATE_LIMIT_MAX||12),standardHeaders:true,legacyHeaders:false,message:{error:'Too many attempts. Please wait and try again.'}});
app.get('/health',(_req,res)=>res.json({ok:true,service:'nt-technologies-api',project:process.env.FIREBASE_PROJECT_ID||'n-technologies-d88d0',time:new Date().toISOString()}));
app.use('/api/auth/login',authLimiter);app.use('/api/auth/signup',authLimiter);app.use('/api/auth/forgot-pin',authLimiter);app.use('/api/auth',authRoutes);

// Public PayFast ITN callback: validates signature, calls PayFast validation endpoint and credits once.
app.post('/api/payments/payfast/itn',asyncRoute(async(req,res)=>{
 const data=req.body||{};await validateItn(data);const id=String(data.m_payment_id||'');if(!id)throw httpError(400,'Missing payment reference.');const ref=getDb().collection('coinPayments').doc(id);
 await getDb().runTransaction(async tx=>{const snap=await tx.get(ref);if(!snap.exists)throw httpError(404,'Unknown payment reference.');const p=snap.data();if(p.status==='complete')return;
  if(data.payment_status!=='COMPLETE'||Math.round(Number(data.amount_gross)*100)!==p.amountCents||String(data.custom_str1||'')!==p.phone||Number(data.custom_str2)!==p.coins)throw httpError(400,'Payment details do not match the pending checkout.');
  tx.set(getDb().collection('users').doc(p.phone),{wallet:{coins:admin.firestore.FieldValue.increment(p.coins)}},{merge:true});tx.update(ref,{status:'complete',pfPaymentId:String(data.pf_payment_id||''),completedAt:admin.firestore.FieldValue.serverTimestamp()});tx.create(getDb().collection('walletLedger').doc(),{type:'coin_purchase',phone:p.phone,coins:p.coins,amountCents:p.amountCents,paymentId:id,createdAt:admin.firestore.FieldValue.serverTimestamp()});
 });res.status(200).send('OK');
}));
app.use('/api/payments',requireFirebaseUser,paymentRoutes);
app.use('/api/reels',requireFirebaseUser,commentRoutes);
app.use('/api/search',requireFirebaseUser,searchRoutes);
app.use('/api',requireFirebaseUser,socialRoutes);
app.use('/api/premium',requireFirebaseUser,premiumRoutes);
app.use('/api/owner',requireFirebaseUser,ownerAnalyticsRoutes);
app.use('/api',requireFirebaseUser,earningSettlementRoutes);
app.use('/api/presence',requireFirebaseUser,presenceRoutes);
app.use('/api/reels',requireFirebaseUser,reelRoutes);
app.use('/api/profile',requireFirebaseUser,profileRoutes);
app.use('/api/businesses',requireFirebaseUser,require('./src/routes/businesses'));
app.use('/api/gifts',requireFirebaseUser,giftRoutes);
app.use('/api/live',requireFirebaseUser,liveRoutes);
app.get('/payment-return',(_req,res)=>res.status(200).send('<!doctype html><meta name="viewport" content="width=device-width"><title>NT Technologies</title><h2>Payment return received</h2><p>Your coins are added only after PayFast confirms the transaction. Return to NT Technologies.</p>'));
app.get('/payment-cancel',(_req,res)=>res.status(200).send('<!doctype html><meta name="viewport" content="width=device-width"><title>NT Technologies</title><h2>Payment cancelled</h2><p>No coins were added. Return to NT Technologies.</p>'));
app.use((req,res)=>res.status(404).json({error:'Route not found',path:req.path}));
app.use((err,_req,res,_next)=>{console.error('[NT API]',err);const status=Number(err.status)||500;res.status(status).json({error:status>=500?'Server error':err.message,code:err.code||'server_error'});});
const port=Number(process.env.PORT||3000);
const payfastMissing=['PAYFAST_MERCHANT_ID','PAYFAST_MERCHANT_KEY','PAYFAST_PASSPHRASE'].filter(k=>!String(process.env[k]||'').trim());
console.log(`[NT PayFast] mode=${process.env.PAYFAST_SANDBOX !== 'false' ? 'sandbox' : 'production'}; configured=${payfastMissing.length===0}; missing=${payfastMissing.length?payfastMissing.join(','):'none'}`);
try{initFirebase();app.listen(port,'0.0.0.0',()=>console.log(`NT Technologies API listening on ${port}`));}catch(e){console.error('Startup failed:',e.message);process.exit(1);}
