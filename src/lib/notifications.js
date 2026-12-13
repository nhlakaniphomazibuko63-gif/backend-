'use strict';
const {getDb,admin}=require('../lib/firebase');
const {normPhone}=require('../lib/http');
const db=()=>getDb();
const clean=(v,n=300)=>String(v??'').trim().slice(0,n);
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
  return {id:ref.id,...data};
}
module.exports={createNotification};
