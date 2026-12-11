'use strict';
const express=require('express');
const {getDb,admin}=require('../lib/firebase');
const {httpError,asyncRoute}=require('../lib/http');
const router=express.Router(),db=()=>getDb();
router.get('/',asyncRoute(async(req,res)=>{
 const ref=db().collection('users').doc(req.user.phone).collection('notifications');
 const snap=await ref.orderBy('createdAt','desc').limit(Math.min(100,Math.max(1,Number(req.query.limit)||50))).get();
 const items=snap.docs.map(d=>{const x=d.data()||{};return {id:d.id,...x,createdAt:x.createdAt?.toDate?.().toISOString?.()||x.createdAt||null};});
 const unreadSnap=await ref.where('read','==',false).count().get();const unreadCount=Number(unreadSnap.data().count)||0;
 res.set('Cache-Control','no-store');res.json({items,unreadCount});
}));
router.patch('/:notificationId/read',asyncRoute(async(req,res)=>{
 const id=String(req.params.notificationId||'').slice(0,150);if(!id)throw httpError(400,'Notification ID required.');
 const ref=db().collection('users').doc(req.user.phone).collection('notifications').doc(id),snap=await ref.get();
 if(!snap.exists)throw httpError(404,'Notification not found.');
 await ref.set({read:true,readAt:admin.firestore.FieldValue.serverTimestamp()},{merge:true});
 res.json({ok:true,id});
}));
router.patch('/read-all',asyncRoute(async(req,res)=>{
 const ref=db().collection('users').doc(req.user.phone).collection('notifications');
 const snap=await ref.where('read','==',false).limit(400).get();
 if(!snap.empty){const batch=db().batch();snap.docs.forEach(d=>batch.set(d.ref,{read:true,readAt:admin.firestore.FieldValue.serverTimestamp()},{merge:true}));await batch.commit();}
 res.json({ok:true,updated:snap.size});
}));
module.exports=router;
