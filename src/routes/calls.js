'use strict';
// This route contains no service-account credentials. Firebase Admin is initialized by ../lib/firebase.js from Render environment variables.
const express=require('express');
const {AccessToken}=require('livekit-server-sdk');
const {getDb,admin}=require('../lib/firebase');
const {httpError,asyncRoute,normPhone,sha256}=require('../lib/http');
const router=express.Router();const db=()=>getDb();const ownerPhone=normPhone('0634557784');
const stamp=()=>admin.firestore.FieldValue.serverTimestamp();
function millis(v){if(!v)return 0;if(typeof v.toMillis==='function')return v.toMillis();const n=Date.parse(v);return Number.isFinite(n)?n:0;}
function livekitReady(){return !!(process.env.LIVEKIT_URL&&process.env.LIVEKIT_API_KEY&&process.env.LIVEKIT_API_SECRET);}
async function userExists(phone){const s=await db().collection('users').doc(phone).get();return s.exists?s.data()||{}:null;}
async function pushTo(phone,payload){const u=await userExists(phone);const tokens=Array.isArray(u?.fcmTokens)?u.fcmTokens:[];const snap=await db().collection('users').doc(phone).collection('deviceTokens').get();const all=[...new Set([...tokens,...snap.docs.map(d=>d.data()?.token).filter(Boolean)].filter(Boolean))];if(!all.length)return {sent:0};const data={title:String(payload.title||'NT Technologies'),body:String(payload.body||''),...Object.fromEntries(Object.entries(payload.data||{}).map(([k,v])=>[k,String(v)]))};const msg={tokens:all,data,android:{priority:'high',notification:{channelId:'nt_calls',sound:'default'}},apns:{payload:{aps:{sound:'default','content-available':1}}},webpush:{headers:{Urgency:'high'}}};try{const result=await admin.messaging().sendEachForMulticast(msg);return {sent:result.successCount};}catch(e){console.error('[NT push]',e.message);return {sent:0,error:e.message};}}
async function makeToken(call,phone){if(!livekitReady())throw httpError(503,'LiveKit is not configured on Render. Set LIVEKIT_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET.','livekit_not_configured');const at=new AccessToken(process.env.LIVEKIT_API_KEY,process.env.LIVEKIT_API_SECRET,{identity:phone,ttl:'2h',metadata:JSON.stringify({phone,callId:call.id})});at.addGrant({roomJoin:true,room:call.roomName,canPublish:true,canSubscribe:true,canPublishData:true});return {token:await at.toJwt(),roomName:call.roomName,liveKitUrl:process.env.LIVEKIT_URL};}
router.get('/push/config',asyncRoute(async(_req,res)=>{res.set('Cache-Control','no-store');res.json({vapidKey:String(process.env.FIREBASE_WEB_PUSH_VAPID_KEY||''),enabled:!!String(process.env.FIREBASE_WEB_PUSH_VAPID_KEY||'').trim()});}));
router.post('/devices/register',asyncRoute(async(req,res)=>{const token=String(req.body.token||'').trim();if(token.length<20||token.length>4096)throw httpError(400,'A valid FCM registration token is required.');const ref=db().collection('users').doc(req.user.phone).collection('deviceTokens').doc(sha256(token));await ref.set({token,platform:String(req.body.platform||'web').slice(0,20),updatedAt:stamp()},{merge:true});res.json({ok:true});}));
router.delete('/devices/register',asyncRoute(async(req,res)=>{const token=String(req.body.token||'').trim();if(token)await db().collection('users').doc(req.user.phone).collection('deviceTokens').doc(sha256(token)).delete().catch(()=>{});res.json({ok:true});}));
router.post('/',asyncRoute(async(req,res)=>{const to=normPhone(req.body.to||req.body.callee||req.body.phone),mode=req.body.mode==='video'?'video':'audio';if(!to||to===req.user.phone)throw httpError(400,'Choose another valid NT account.');if(!livekitReady())throw httpError(503,'Calling is unavailable until LiveKit credentials are configured on Render.','livekit_not_configured');const recipient=await userExists(to);if(!recipient)throw httpError(404,'This phone number is not a registered NT account. External phone-number calling is not enabled.');const caller=await userExists(req.user.phone)||{};const ref=db().collection('calls').doc();const data={caller:req.user.phone,callee:to,mode,type:mode,status:'ringing',roomName:`nt_call_${ref.id}`,createdAt:stamp(),createdAtMs:Date.now(),durationSeconds:0,historyClearedFor:[],callerName:String(caller.name||caller.username||req.user.phone),calleeName:String(recipient.name||recipient.username||to),acceptedAt:null,endedAt:null};await ref.create(data);const push=await pushTo(to,{title:mode==='video'?'Incoming video call':'Incoming voice call',body:`${data.callerName} is calling you`,data:{type:'nt_incoming_call',callId:ref.id,from:req.user.phone,mode}});const token=await makeToken({id:ref.id,...data},req.user.phone);res.status(201).json({call:{id:ref.id,...data},...token,push});}));
router.get('/favorites',asyncRoute(async(req,res)=>{const s=await db().collection('users').doc(req.user.phone).collection('callFavorites').get();res.json({items:s.docs.map(d=>({phone:d.id,...d.data()}))});}));
router.post('/favorites/:phone',asyncRoute(async(req,res)=>{const phone=normPhone(req.params.phone);if(!phone||phone===req.user.phone)throw httpError(400,'Choose a valid contact.');const ref=db().collection('users').doc(req.user.phone).collection('callFavorites').doc(phone),s=await ref.get();if(s.exists){await ref.delete();return res.json({active:false});}const user=await userExists(phone);if(!user)throw httpError(404,'This is not a registered NT account.');await ref.set({phone,createdAt:stamp()});res.json({active:true});}));
router.get('/incoming',asyncRoute(async(req,res)=>{const s=await db().collection('calls').where('callee','==',req.user.phone).limit(30).get();res.set('Cache-Control','no-store');res.json({items:s.docs.map(d=>({id:d.id,...d.data()})).filter(x=>x.status==='ringing')});}));
router.get('/history',asyncRoute(async(req,res)=>{const [a,b]=await Promise.all([db().collection('calls').where('caller','==',req.user.phone).limit(250).get(),db().collection('calls').where('callee','==',req.user.phone).limit(250).get()]);const m=new Map();[...a.docs,...b.docs].forEach(d=>m.set(d.id,{id:d.id,...d.data()}));const items=[...m.values()].filter(x=>!(x.historyClearedFor||[]).includes(req.user.phone)).sort((x,y)=>(millis(y.createdAt)||Number(y.createdAtMs||0))-(millis(x.createdAt)||Number(x.createdAtMs||0)));res.set('Cache-Control','no-store');res.json({items});}));
router.post('/schedule',asyncRoute(async(req,res)=>{const to=normPhone(req.body.to||req.body.callee||req.body.phone),when=new Date(req.body.scheduledAt||req.body.when),mode=req.body.mode==='video'?'video':'audio';if(!to||to===req.user.phone)throw httpError(400,'Choose another valid NT account.');if(!Number.isFinite(+when)||+when<Date.now()+60000||+when>Date.now()+90*86400000)throw httpError(400,'Choose a time at least one minute from now and within 90 days.');const recipient=await userExists(to);if(!recipient)throw httpError(404,'This phone number is not a registered NT account. External phone-number calling is not enabled.');const ref=db().collection('scheduledCalls').doc();await ref.create({caller:req.user.phone,callee:to,mode,status:'scheduled',scheduledAt:admin.firestore.Timestamp.fromDate(when),scheduledAtMs:+when,createdAt:stamp(),reminded:false});await pushTo(to,{title:'NT call scheduled',body:`A ${mode} call was scheduled for ${when.toLocaleString()}.`,data:{type:'nt_scheduled_call',scheduleId:ref.id}});res.status(201).json({ok:true,item:{id:ref.id,caller:req.user.phone,callee:to,mode,status:'scheduled',scheduledAt:when.toISOString()}});}));
router.get('/scheduled',asyncRoute(async(req,res)=>{const [a,b]=await Promise.all([db().collection('scheduledCalls').where('caller','==',req.user.phone).limit(100).get(),db().collection('scheduledCalls').where('callee','==',req.user.phone).limit(100).get()]);const m=new Map();[...a.docs,...b.docs].forEach(d=>m.set(d.id,{id:d.id,...d.data()}));res.json({items:[...m.values()].filter(x=>x.status==='scheduled').sort((x,y)=>Number(x.scheduledAtMs||0)-Number(y.scheduledAtMs||0))});}));
router.get('/:id',asyncRoute(async(req,res)=>{const s=await db().collection('calls').doc(req.params.id).get();if(!s.exists)throw httpError(404,'Call not found.');const x=s.data();if(![x.caller,x.callee].includes(req.user.phone))throw httpError(403,'This call does not belong to your account.');res.set('Cache-Control','no-store');res.json({call:{id:s.id,...x}});}));
router.post('/:id/invite',asyncRoute(async(req,res)=>{const s=await db().collection('calls').doc(req.params.id).get();if(!s.exists)throw httpError(404,'Call not found.');const c=s.data();if(c.caller!==req.user.phone)throw httpError(403,'Only the caller can resend an invitation.');if(c.status!=='ringing')throw httpError(409,'This call is no longer ringing.');const push=await pushTo(c.callee,{title:c.mode==='video'?'Incoming video call':'Incoming voice call',body:`${c.callerName||c.caller} is calling you`,data:{type:'nt_incoming_call',callId:s.id,from:c.caller,mode:c.mode}});res.json({ok:true,push});}));
router.post('/:id/accept',asyncRoute(async(req,res)=>{const ref=db().collection('calls').doc(req.params.id);let call;await db().runTransaction(async tx=>{const s=await tx.get(ref);if(!s.exists)throw httpError(404,'Call not found.');call={id:s.id,...s.data()};if(call.callee!==req.user.phone)throw httpError(403,'Only the invited account can accept this call.');if(call.status!=='ringing')throw httpError(409,'This call is no longer ringing.');tx.update(ref,{status:'accepted',acceptedAt:stamp(),acceptedAtMs:Date.now()});});const token=await makeToken(call,req.user.phone);await pushTo(call.caller,{title:'NT call accepted',body:'Your call was answered.',data:{type:'nt_call_accepted',callId:req.params.id}});res.json({ok:true,call:{...call,status:'accepted'},...token});}));
router.post('/:id/reject',asyncRoute(async(req,res)=>{const ref=db().collection('calls').doc(req.params.id);let call;await db().runTransaction(async tx=>{const s=await tx.get(ref);if(!s.exists)throw httpError(404,'Call not found.');call=s.data();if(![call.callee,call.caller].includes(req.user.phone))throw httpError(403,'This call does not belong to your account.');if(call.status!=='ringing')throw httpError(409,'This call is no longer ringing.');tx.update(ref,{status:'rejected',rejectedAt:stamp(),endedAt:stamp(),durationSeconds:0});});await pushTo(call.caller,{title:'Call declined',body:'The other person declined your call.',data:{type:'nt_call_ended',callId:req.params.id}});res.json({ok:true});}));
router.post('/:id/end',asyncRoute(async(req,res)=>{const ref=db().collection('calls').doc(req.params.id);let result;await db().runTransaction(async tx=>{const s=await tx.get(ref);if(!s.exists)throw httpError(404,'Call not found.');const c=s.data();if(![c.caller,c.callee].includes(req.user.phone))throw httpError(403,'This call does not belong to your account.');if(['ended','missed','rejected'].includes(c.status)){result={ok:true,status:c.status,durationSeconds:Number(c.durationSeconds||0)};return;}const started=millis(c.acceptedAt)||Number(c.acceptedAtMs||0);const duration=c.status==='accepted'&&started?Math.max(0,Math.floor((Date.now()-started)/1000)):0;tx.update(ref,{status:'ended',endedAt:stamp(),endedAtMs:Date.now(),durationSeconds:duration,endedBy:req.user.phone});result={ok:true,status:'ended',durationSeconds:duration,peer:c.caller===req.user.phone?c.callee:c.caller};});if(result.peer)await pushTo(result.peer,{title:'Call ended',body:'Your NT call has ended.',data:{type:'nt_call_ended',callId:req.params.id}});res.json(result);}));
router.post('/:id/missed',asyncRoute(async(req,res)=>{const ref=db().collection('calls').doc(req.params.id);let call;await db().runTransaction(async tx=>{const s=await tx.get(ref);if(!s.exists)throw httpError(404,'Call not found.');call=s.data();if(![call.caller,call.callee].includes(req.user.phone))throw httpError(403,'This call does not belong to your account.');if(call.status!=='ringing')return;tx.update(ref,{status:'missed',missed:true,missedAt:stamp(),endedAt:stamp(),durationSeconds:0});});if(call?.caller!==req.user.phone)await pushTo(call.caller,{title:'Missed NT call',body:'Your call was not answered.',data:{type:'nt_call_missed',callId:req.params.id}});res.json({ok:true});}));
router.delete('/history',asyncRoute(async(req,res)=>{const [a,b]=await Promise.all([db().collection('calls').where('caller','==',req.user.phone).limit(300).get(),db().collection('calls').where('callee','==',req.user.phone).limit(300).get()]);const batch=db().batch();[...a.docs,...b.docs].forEach(d=>batch.set(d.ref,{historyClearedFor:admin.firestore.FieldValue.arrayUnion(req.user.phone)},{merge:true}));await batch.commit();res.json({ok:true,cleared:a.size+b.size});}));
router.delete('/scheduled/:id',asyncRoute(async(req,res)=>{const ref=db().collection('scheduledCalls').doc(req.params.id),s=await ref.get();if(!s.exists)throw httpError(404,'Scheduled call not found.');const d=s.data();if(![d.caller,d.callee].includes(req.user.phone))throw httpError(403,'This reminder does not belong to your account.');await ref.update({status:'cancelled',cancelledAt:stamp(),cancelledBy:req.user.phone});res.json({ok:true});}));
async function processScheduledCalls(limit = 50) {
 const now = Date.now();
 const due = await db().collection('scheduledCalls').where('status','==','scheduled').limit(Math.min(50, Math.max(1, Number(limit)||50))).get();
 if (due.empty) return 0;
 const batch = db().batch();
 let count = 0, writes = 0;
 for (const d of due.docs) {
  const x = d.data() || {}, at = Number(x.scheduledAtMs || x.scheduledAt?.toMillis?.() || 0);
  if (!at || at > now) continue;
  if (now - at > 3600000) {
   batch.set(d.ref, {status:'expired',expiredAt:stamp()}, {merge:true}); writes++; continue;
  }
  let callerSent = !!x.callerReminded, calleeSent = !!x.calleeReminded;
  if (!callerSent) {
   const r = await pushTo(x.caller,{title:'NT scheduled call',body:'Your scheduled call is due now.',data:{type:'nt_scheduled_call_due',scheduleId:d.id,peer:x.callee,mode:x.mode}});
   callerSent = r.sent > 0;
  }
  if (!calleeSent) {
   const r = await pushTo(x.callee,{title:'NT scheduled call',body:'Your scheduled call is due now.',data:{type:'nt_scheduled_call_due',scheduleId:d.id,peer:x.caller,mode:x.mode}});
   calleeSent = r.sent > 0;
  }
  const complete = callerSent && calleeSent;
  batch.set(d.ref,{callerReminded:callerSent,calleeReminded:calleeSent,pushAttemptAt:stamp(),...(complete?{reminded:true,status:'reminded',remindedAt:stamp()}: {})},{merge:true});
  writes++;
  if (complete) count++;
 }
 if (writes) await batch.commit();
 return count;
}
async function processStaleCalls(limit = 50) {
 const now = Date.now();
 const snap = await db().collection('calls').where('status','==','ringing').limit(Math.min(50, Math.max(1, Number(limit)||50))).get();
 if (snap.empty) return 0;
 const stale = snap.docs.filter(d => now - Number((d.data()||{}).createdAtMs||0) >= 30000);
 if (!stale.length) return 0;
 const batch = db().batch();
 for (const d of stale) batch.update(d.ref,{status:'missed',missed:true,missedAt:stamp(),endedAt:stamp(),durationSeconds:0});
 await batch.commit();
 await Promise.all(stale.flatMap(d => {
  const x = d.data() || {};
  return [
   pushTo(x.caller,{title:'Missed NT call',body:`Your call to ${x.calleeName||x.callee} was not answered.`,data:{type:'nt_call_missed',callId:d.id}}),
   pushTo(x.callee,{title:'Missed NT call',body:`You missed a call from ${x.callerName||x.caller}.`,data:{type:'nt_call_missed',callId:d.id}})
  ];
 }));
 return stale.length;
}
module.exports={router,processScheduledCalls,processStaleCalls};