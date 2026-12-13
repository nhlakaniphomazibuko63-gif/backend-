'use strict';
const express=require('express');
const {getDb,admin}=require('../lib/firebase');
const {httpError,asyncRoute,normPhone}=require('../lib/http');
const router=express.Router();
const db=()=>getDb();
const clean=(v,n=4000)=>String(v??'').trim().slice(0,n);
const variants=value=>{const p=normPhone(value);if(!p)return[];const local=p.startsWith('27')?'0'+p.slice(2):p;return [...new Set([p,local,'+'+p])];};
const conversationId=(a,b)=>[normPhone(a),normPhone(b)].sort().join('_');
async function isBlockedBy(blocker,target){
 const [userSnap,...edges]=await Promise.all([
  db().collection('users').doc(blocker).get(),
  ...variants(target).map(v=>db().collection('users').doc(blocker).collection('blockedUsers').doc(v).get())
 ]);
 const map=userSnap.exists&&userSnap.data()?.blockedContacts&&typeof userSnap.data().blockedContacts==='object'?userSnap.data().blockedContacts:{};
 return Object.entries(map).some(([key,value])=>normPhone(key)===target&&(value===true||!!value))||edges.some(x=>x.exists);
}
async function assertCanSend(sender,receiver){
 const [receiverSnap,senderSnap]=await Promise.all([
  db().collection('users').doc(receiver).get(),
  db().collection('users').doc(sender).get()
 ]);
 if(!receiverSnap.exists)throw httpError(404,'Recipient account not found.');
 if(!senderSnap.exists)throw httpError(404,'Sender account not found.');
 // Blocking is directional for delivery: a recipient who blocked this sender rejects it.
 if(await isBlockedBy(receiver,sender))throw httpError(403,'User blocked you','user_blocked');
 return {senderData:senderSnap.data()||{},receiverData:receiverSnap.data()||{}};
}
router.post('/',asyncRoute(async(req,res)=>{
 const senderId=normPhone(req.user.phone);
 const receiverId=normPhone(req.body.receiverId||req.body.receiverPhone||req.body.to||'');
 const text=clean(req.body.text,4000);
 const media=clean(req.body.media||req.body.mediaUrl,3000);
 if(!receiverId||receiverId===senderId)throw httpError(400,'A valid receiverId is required.');
 if(!text&&!media)throw httpError(400,'Message text or media is required.');
 const {senderData}=await assertCanSend(senderId,receiverId);
 const id=conversationId(senderId,receiverId);
 const createdAt=admin.firestore.FieldValue.serverTimestamp();
 const payload={
  conversationId:id,room:id,chat:id,
  participants:[senderId,receiverId].sort(),
  senderId,receiverId,senderPhone:senderId,
  sender:clean(senderData.name||senderData.displayName||senderData.username||senderId,100),
  text,media,type:clean(req.body.type||'text',30),
  createdAt,createdAtMs:Date.now(),
  time:new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})
 };
 const ref=await db().collection('chats').add(payload);
 res.status(201).json({ok:true,id:ref.id,...payload,createdAt:new Date().toISOString()});
}));
router.get('/:otherUserId',asyncRoute(async(req,res)=>{
 const viewer=normPhone(req.user.phone),other=normPhone(req.params.otherUserId);
 if(!other||other===viewer)throw httpError(400,'A valid otherUserId is required.');
 const id=conversationId(viewer,other);
 const [viewerSnap,otherSnap]=await Promise.all([
  db().collection('users').doc(viewer).get(),
  db().collection('users').doc(other).get()
 ]);
 if(!otherSnap.exists)throw httpError(404,'Chat participant not found.');
 // Do not filter by sender: both directions belong to the same conversation.
 const snap=await db().collection('chats').where('conversationId','==',id).limit(500).get();
 const legacy= snap.empty
  ? await db().collection('chats').where('room','==',id).limit(500).get()
  : snap;
 const items=legacy.docs.map(d=>{
  const x=d.data()||{};
  const created=x.createdAt?.toDate?.().toISOString?.()||x.createdAt||null;
  return {id:d.id,...x,conversationId:id,createdAt:created};
 }).sort((a,b)=>{
  const ta=Number(a.createdAtMs)||Date.parse(a.createdAt)||0;
  const tb=Number(b.createdAtMs)||Date.parse(b.createdAt)||0;
  return ta-tb;
 });
 res.set('Cache-Control','no-store');
 res.json({conversationId:id,items,messages:items});
}));
module.exports=router;
