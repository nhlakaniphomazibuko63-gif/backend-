'use strict';
const express = require('express');
const { getDb, admin } = require('../lib/firebase');
const { httpError, normPhone, asyncRoute } = require('../lib/http');
const router = express.Router();
const db = () => getDb();
function variants(p){const n=normPhone(p);if(!n)return [];const local=n.startsWith('27')?'0'+n.slice(2):n;return [...new Set([n,local,'+'+n])];}
async function hasEdge(owner,col,target){const snaps=await Promise.all(variants(target).map(v=>db().collection('users').doc(owner).collection(col).doc(v).get()));return snaps.some(x=>x.exists);}
async function isFriend(viewer, creator) {const [a,b]=await Promise.all([hasEdge(viewer,'contacts',creator),hasEdge(creator,'contacts',viewer)]);return a&&b;}
async function canSeeReel(viewer, reel) {
  const owner = normPhone(reel.userId || reel.userPhone || reel.authorId);
  const privacy = String(reel.privacy || 'public').toLowerCase();
  if (viewer === owner) return true;
  if (privacy === 'public') return true;
  if (privacy === 'private' || privacy === 'only_me' || privacy === 'only-me') return false;
  if (privacy === 'followers' || privacy === 'followers_only') return hasEdge(owner,'followers',viewer);
  if (privacy === 'contacts_only') return hasEdge(owner,'contacts',viewer);
  if (privacy === 'contacts_except') return (await hasEdge(owner,'contacts',viewer)) && !(Array.isArray(reel.excludedUserIds)?reel.excludedUserIds:[]).map(normPhone).includes(viewer);
  if (privacy === 'friends_except') return (await isFriend(viewer,owner)) && !(Array.isArray(reel.excludedUserIds)?reel.excludedUserIds:[]).map(normPhone).includes(viewer);
  if (privacy === 'friends' || privacy === 'friends_only') return isFriend(viewer, owner);
  return false;
}
router.get('/reels/feed', asyncRoute(async (req,res) => {
  const mode = String(req.query.mode || 'for-you'); const phone = req.user.phone;
  let following = new Set();
  if (mode === 'following') {
    const snap = await db().collection('users').doc(phone).collection('following').get();
    following = new Set(snap.docs.map(d => normPhone(d.id)).filter(Boolean));
    following.add(normPhone(phone)); // The creator's own posts remain visible in Following.
    if (following.size === 1) return res.json({ items:[], mode, message:'Follow people to see their videos.', followingCount:0 });
  }
  // Fetch newest reels without a privacy composite index; filter privacy on the trusted server.
  const snap = await db().collection('reels').orderBy('createdAt','desc').limit(150).get();
  const items = [];
  for (const doc of snap.docs) {
    const item = { id:doc.id, ...doc.data() }; const owner = normPhone(item.userId || item.userPhone || item.authorId);
    if (mode === 'following' && !following.has(owner)) continue;
    if (await canSeeReel(phone,item)) items.push(item);
  }
  res.json({ items, mode });
}));
router.put('/follows/:targetPhone', asyncRoute(async (req,res) => {
  const phone=req.user.phone, target=normPhone(req.params.targetPhone); if(!target || target===phone) throw httpError(400,'Invalid account.');
  const mine=db().collection('users').doc(phone).collection('following').doc(target); const theirs=db().collection('users').doc(target).collection('followers').doc(phone); let following=false;
  await db().runTransaction(async tx=>{
    const [edge,targetDoc]=await Promise.all([tx.get(mine),tx.get(db().collection('users').doc(target))]); if(!targetDoc.exists) throw httpError(404,'Account not found.');
    if(edge.exists){tx.delete(mine);tx.delete(theirs);tx.set(db().collection('users').doc(phone),{followingCount:admin.firestore.FieldValue.increment(-1)},{merge:true});tx.set(db().collection('users').doc(target),{followersCount:admin.firestore.FieldValue.increment(-1)},{merge:true});}
    else{tx.create(mine,{phone:target,createdAt:admin.firestore.FieldValue.serverTimestamp()});tx.set(theirs,{phone,createdAt:admin.firestore.FieldValue.serverTimestamp()});tx.set(db().collection('users').doc(phone),{followingCount:admin.firestore.FieldValue.increment(1)},{merge:true});tx.set(db().collection('users').doc(target),{followersCount:admin.firestore.FieldValue.increment(1)},{merge:true});following=true;}
  }); res.json({following});
}));
async function toggleSubcollection(req,res,kind,countField) {
  const reelId=String(req.params.reelId||''); if(!reelId) throw httpError(400,'Reel ID required.');
  const reelRef=db().collection('reels').doc(reelId); const edge=reelRef.collection(kind).doc(req.user.phone); let active=false;
  const initial = await reelRef.get(); if(!initial.exists) throw httpError(404,'Reel not found.');
  if(!await canSeeReel(req.user.phone,initial.data())) throw httpError(403,'You cannot interact with this Reel.');
  await db().runTransaction(async tx=>{const [r,e]=await Promise.all([tx.get(reelRef),tx.get(edge)]);if(!r.exists)throw httpError(404,'Reel not found.');
    const userEdge=db().collection('users').doc(req.user.phone).collection(kind==='likes'?'likedReels':'savedReels').doc(reelId);
    if(e.exists){tx.delete(edge);tx.delete(userEdge);tx.set(reelRef,{[countField]:admin.firestore.FieldValue.increment(-1)},{merge:true});}
    else{tx.create(edge,{phone:req.user.phone,createdAt:admin.firestore.FieldValue.serverTimestamp()});tx.set(userEdge,{reelId, [kind==='likes'?'likedAt':'savedAt']:admin.firestore.FieldValue.serverTimestamp()});tx.set(reelRef,{[countField]:admin.firestore.FieldValue.increment(1)},{merge:true});active=true;}
  }); res.json({active});
}
router.post('/reels/:reelId/like',asyncRoute((req,res)=>toggleSubcollection(req,res,'likes','likesCount')));
router.post('/reels/:reelId/save',asyncRoute((req,res)=>toggleSubcollection(req,res,'saves','savesCount')));
router.post('/reels/:reelId/share',asyncRoute(async(req,res)=>{const ref=db().collection('reels').doc(req.params.reelId);const snap=await ref.get();if(!snap.exists)throw httpError(404,'Reel not found.');if(!await canSeeReel(req.user.phone,snap.data()))throw httpError(403,'You cannot share this Reel.');await ref.collection('shares').add({phone:req.user.phone,createdAt:admin.firestore.FieldValue.serverTimestamp(),channel:String(req.body.channel||'link').slice(0,30)});await ref.update({sharesCount:admin.firestore.FieldValue.increment(1)});res.json({ok:true});}));
router.get('/reels/:reelId/comments',asyncRoute(async(req,res)=>{const ref=db().collection('reels').doc(req.params.reelId);const snap=await ref.get();if(!snap.exists)throw httpError(404,'Reel not found.');if(!await canSeeReel(req.user.phone,snap.data()))throw httpError(403,'You cannot view comments.');const comments=await ref.collection('comments').orderBy('createdAt','asc').limit(300).get();res.json({items:comments.docs.map(d=>({id:d.id,...d.data()}))});}));
router.post('/reels/:reelId/comments',asyncRoute(async(req,res)=>{const text=String(req.body.text||'').trim().slice(0,2000);if(!text)throw httpError(400,'Comment cannot be empty.');const ref=db().collection('reels').doc(req.params.reelId);const snap=await ref.get();if(!snap.exists)throw httpError(404,'Reel not found.');if(!await canSeeReel(req.user.phone,snap.data()))throw httpError(403,'You cannot comment on this Reel.');const user=await db().collection('users').doc(req.user.phone).get();const comment={text,phone:req.user.phone,userId:req.user.phone,name:String(user.data()?.name||req.user.phone),createdAt:admin.firestore.FieldValue.serverTimestamp()};const commentRef=await ref.collection('comments').add(comment);await ref.update({commentsCount:admin.firestore.FieldValue.increment(1)});res.status(201).json({id:commentRef.id,...comment,createdAt:new Date().toISOString()});}));
module.exports=router;
