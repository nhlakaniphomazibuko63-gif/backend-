'use strict';
const {getDb,admin}=require('../lib/firebase');
const {normPhone}=require('../lib/http');
const db=()=>getDb();
const clean=(v,n=300)=>String(v??'').trim().slice(0,n);

function appOrigin(){
  const raw=String(process.env.NT_APP_ORIGIN||process.env.APP_ORIGIN||'https://nt-1-mu.vercel.app').split(',')[0].trim();
  return raw.replace(/\/$/,'');
}
function pushMessage(type,actorName,body){
  const actor=clean(actorName,100)||'Someone';
  if(type==='like') return `${actor} liked your video`;
  if(type==='comment') return `${actor} ${clean(body,240)||'commented on your video'}`.replace(/^.*commented:/,`${actor} commented:`);
  if(type==='follow') return `${actor} followed you`;
  if(type==='follow_request') return `${actor} requested to follow you`;
  if(type==='follow_accepted') return `${actor} accepted your follow request`;
  return `${actor} sent you a notification`;
}
async function sendNotificationPush(recipient,notification){
  try{
    const userRef=db().collection('users').doc(recipient);
    const [userSnap,tokenSnap]=await Promise.all([
      userRef.get(),
      userRef.collection('deviceTokens').get()
    ]);
    const user=userSnap.data()||{};
    const tokens=[...new Set([
      ...(Array.isArray(user.fcmTokens)?user.fcmTokens:[]),
      ...tokenSnap.docs.map(d=>String(d.data()?.token||''))
    ].map(v=>v.trim()).filter(Boolean))];
    if(!tokens.length)return {sent:0};
    const origin=appOrigin();
    const icon=String(process.env.NT_NOTIFICATION_ICON_URL||`${origin}/nt-notification-logo.png`);
    const title='NT';
    const body=pushMessage(notification.type,notification.actorName,notification.body);
    const message={
      tokens,
      notification:{title,body},
      data:{
        type:'nt_social_notification',
        notificationType:clean(notification.type,30),
        notificationId:clean(notification.id,150),
        actorName:clean(notification.actorName,100),
        body,
        reelId:clean(notification.reelId,150),
        url:`${origin}/`
      },
      android:{
        priority:'high',
        notification:{channelId:'nt_notifications',sound:'default',icon:'nt_notification'}
      },
      apns:{payload:{aps:{sound:'default','content-available':1}}},
      webpush:{
        headers:{Urgency:'high',TTL:'86400'},
        notification:{title,body,icon,badge:icon,tag:`nt-${clean(notification.id,100)}`,renotify:false},
        fcmOptions:{link:`${origin}/`}
      }
    };
    const result=await admin.messaging().sendEachForMulticast(message);
    const invalid=[];
    result.responses.forEach((r,i)=>{
      if(!r.success&&['messaging/invalid-registration-token','messaging/registration-token-not-registered'].includes(r.error?.code))invalid.push(tokens[i]);
    });
    if(invalid.length){
      const batch=db().batch();
      for(const token of invalid){
        const crypto=require('crypto');
        batch.delete(userRef.collection('deviceTokens').doc(crypto.createHash('sha256').update(token).digest('hex')));
      }
      await batch.commit().catch(()=>{});
    }
    return {sent:result.successCount,failed:result.failureCount};
  }catch(e){
    console.error('[NT notifications] FCM delivery failed:',e.message);
    return {sent:0,error:e.message};
  }
}
async function createNotification({recipientId,actorId,type,reelId='',reel={},body=''}) {
  const recipient=normPhone(recipientId),actor=normPhone(actorId);
  if(!recipient||!actor||recipient===actor)return null;
  const userRef=db().collection('users').doc(recipient);
  const [recipientSnap,actorSnap]=await Promise.all([userRef.get(),db().collection('users').doc(actor).get()]);
  if(!recipientSnap.exists)return null;
  const recipientData=recipientSnap.data()||{};
  // Notifications default ON for existing accounts; an explicit false disables creation.
  if(recipientData.notificationsOn===false)return null;
  const a=actorSnap.data()||{};
  const post=reel||{};
  const ref=userRef.collection('notifications').doc();
  const data={
    type:clean(type,30),recipientId:recipient,actorId:actor,
    actorName:clean(a.name||a.displayName||a.username||actor,100),
    actorHandle:clean(a.username||a.userName||a.handle||'',60),
    actorAvatar:clean(a.photo||a.photoURL||a.avatar||a.profilePhoto||'',1000),
    reelId:clean(reelId,150),
    reelText:clean(post.caption||post.text||post.description||post.title||'',500),
    reelMedia:clean(post.thumbnail||post.thumbnailUrl||post.coverUrl||post.media||post.mediaUrl||post.videoUrl||post.imageUrl||'',1500),
    body:clean(body,500),read:false,createdAt:admin.firestore.FieldValue.serverTimestamp()
  };
  await ref.set(data);
  // Keep in-app notification persistence independent from FCM delivery.
  // A push failure must never roll back or fail the original like/comment/follow.
  sendNotificationPush(recipient,{...data,id:ref.id}).catch(e=>console.error('[NT notifications] push:',e.message));
  return {id:ref.id,...data};
}
module.exports={createNotification,sendNotificationPush};
