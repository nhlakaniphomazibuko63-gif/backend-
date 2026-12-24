'use strict';
const express=require('express');
const {getDb}=require('../lib/firebase');
const {httpError,asyncRoute,normPhone}=require('../lib/http');
const router=express.Router();
router.get('/:phone',asyncRoute(async(req,res)=>{
 const target=normPhone(req.params.phone);if(!target)throw httpError(400,'Invalid NT user.');
 const snap=await getDb().collection('users').doc(target).get();if(!snap.exists)throw httpError(404,'NT user not found.');
 const u=snap.data()||{},owner=target===req.user.phone,premium=u.premium||{},hidden=premium.hideLive===true&&u.onlineStatusHidden===true,sessions=u.presenceSessions||{},cutoff=Date.now()-65000,sessionTimes=Object.values(sessions).map(v=>v?.toMillis?.()||Date.parse(v)||0).filter(Number.isFinite),lastSession=Math.max(0,...sessionTimes),lastSeenValue=u.lastSeenAt?.toDate?.()?.toISOString?.()||u.lastSeenAt|| (lastSession?new Date(lastSession).toISOString():null),actuallyOnline=sessionTimes.some(ms=>ms>=cutoff),visibleOnline=!hidden&&actuallyOnline;
 res.set('Cache-Control','no-store');res.json({phone:target,isSelf:owner,hidden:owner?false:hidden,online:owner?actuallyOnline:visibleOnline,lastSeenAt:lastSeenValue,status:(owner&&actuallyOnline)?'Online':(hidden?'Offline':(visibleOnline?'Online':'Offline')),showLiveBadge:owner?(actuallyOnline&&u.liveStatus==='live'):(!hidden&&visibleOnline&&u.liveStatus==='live')});
}));
module.exports=router;
