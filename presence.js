'use strict';
const express=require('express');
const {getDb}=require('../lib/firebase');
const {httpError,asyncRoute,normPhone}=require('../lib/http');
const router=express.Router();
const OWNER_PHONE=normPhone('0634557784');
router.get('/:phone',asyncRoute(async(req,res)=>{
 const target=normPhone(req.params.phone);if(!target)throw httpError(400,'Invalid NT user.');
 const snap=await getDb().collection('users').doc(target).get();if(!snap.exists)throw httpError(404,'NT user not found.');
 const u=snap.data()||{},owner=target===req.user.phone,premium=u.premium||{},ownerAccount=target===OWNER_PHONE,hasHideLive=ownerAccount||premium.hideLive===true||u.hideLiveUnlocked===true,hidden=hasHideLive&&u.onlineStatusHidden===true,sessions=u.presenceSessions||{},cutoff=Date.now()-65000,actuallyOnline=Object.values(sessions).some(v=>{const ms=v?.toMillis?.()||Date.parse(v)||0;return ms>=cutoff;}),visibleOnline=!hidden&&actuallyOnline;
 res.set('Cache-Control','no-store');res.json({phone:target,isSelf:owner,hidden:owner?false:hidden,online:owner?true:visibleOnline,status:owner?'Online':(hidden?'Offline':(visibleOnline?'Online':'Offline')),showLiveBadge:owner?u.liveStatus==='live':(!hidden&&u.liveStatus==='live')});
}));
module.exports=router;
