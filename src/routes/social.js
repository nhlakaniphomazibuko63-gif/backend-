'use strict';
const express = require('express');
const { getDb, admin } = require('../lib/firebase');
const { httpError, normPhone, asyncRoute } = require('../lib/http');
const router = express.Router();
const {createNotification}=require('../lib/notifications');
const {isPrivate,canViewAccount,isBlockedEitherWay,invalidateBlockedCache,findUser}=require('../lib/privacy');
const db = () => getDb();
function variants(p){const n=normPhone(p);if(!n)return [];const local=n.startsWith('27')?'0'+n.slice(2):n;return [...new Set([n,local,'+'+n])];}
async function hasEdge(owner,col,target){const snaps=await Promise.all(variants(target).map(v=>db().collection('users').doc(owner).collection(col).doc(v).get()));return snaps.some(x=>x.exists);}
async function isFriend(viewer, creator) {const [a,b]=await Promise.all([hasEdge(viewer,'contacts',creator),hasEdge(creator,'contacts',viewer)]);return a&&b;}
async function canSeeReel(viewer, reel) {
  const owner = normPhone(reel.userId || reel.userPhone || reel.authorId);
  const privacy = String(reel.privacy || 'public').toLowerCase();
  if (viewer === owner) return true;
  if (!(await canViewAccount(viewer,owner))) return false;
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
    if (item.hidden === true || item.deleted === true) continue;
    if (await canSeeReel(phone,item)) items.push(item);
  }
  res.json({ items, mode });
}));
router.put('/follows/:targetPhone', asyncRoute(async (req,res) => {
  const phone=req.user.phone, target=normPhone(req.params.targetPhone); if(!target || target===phone) throw httpError(400,'Invalid account.'); if(await isBlockedEitherWay(phone,target)) throw httpError(403,'You cannot follow this account because one of you has blocked the other.');
  const mine=db().collection('users').doc(phone).collection('following').doc(target); const theirs=db().collection('users').doc(target).collection('followers').doc(phone); let following=false;
  await db().runTransaction(async tx=>{
    const [edge,targetDoc]=await Promise.all([tx.get(mine),tx.get(db().collection('users').doc(target))]); if(!targetDoc.exists) throw httpError(404,'Account not found.');
    if(edge.exists){tx.delete(mine);tx.delete(theirs);tx.set(db().collection('users').doc(phone),{followingCount:admin.firestore.FieldValue.increment(-1)},{merge:true});tx.set(db().collection('users').doc(target),{followersCount:admin.firestore.FieldValue.increment(-1)},{merge:true});}
    else{tx.create(mine,{phone:target,createdAt:admin.firestore.FieldValue.serverTimestamp()});tx.set(theirs,{phone,createdAt:admin.firestore.FieldValue.serverTimestamp()});tx.set(db().collection('users').doc(phone),{followingCount:admin.firestore.FieldValue.increment(1)},{merge:true});tx.set(db().collection('users').doc(target),{followersCount:admin.firestore.FieldValue.increment(1)},{merge:true});following=true;}
  }); res.json({following});
}));

// Authenticated profile social graph endpoints. The caller may follow/unfollow only
// through their own verified identity; list endpoints return minimal public profile data.
async function findUserDoc(id){
  for(const v of variants(id)){const snap=await db().collection('users').doc(v).get();if(snap.exists)return snap;}
  return null;
}
async function listPeople(req,res,kind){
  const target=normPhone(req.params.id);if(!target)throw httpError(400,'Invalid user ID.');
  const targetSnap=await findUserDoc(target);if(!targetSnap)throw httpError(404,'User not found.');
  const edgeSnap=await targetSnap.ref.collection(kind).limit(500).get();
  const me=req.user.phone;const items=[];
  for(const edge of edgeSnap.docs){
    const person=normPhone(edge.id||edge.data()?.phone);if(!person||await isBlockedEitherWay(req.user.phone,person))continue;
    const personSnap=await findUserDoc(person);const u=personSnap?.data()||{};
    const [isFollowing,isFollowBack]=await Promise.all([
      hasEdge(me,'following',person),hasEdge(person,'following',me)
    ]);
    items.push({id:person,phone:person,name:String(u.name||u.displayName||u.username||person),username:String(u.username||u.userName||''),profilePicture:String(u.photo||u.photoURL||u.avatar||u.profilePhoto||''),photo:String(u.photo||u.photoURL||u.avatar||u.profilePhoto||''),isFollowing,isFollowBack});
  }
  res.set('Cache-Control','no-store');res.json({items,count:items.length});
}
router.get('/users/:id/followers',asyncRoute((req,res)=>listPeople(req,res,'followers')));
router.get('/users/:id/following',asyncRoute((req,res)=>listPeople(req,res,'following')));
async function setFollow(req,res,following){
  const me=req.user.phone,target=normPhone(req.params.id);if(!target||target===me)throw httpError(400,'Invalid account.');if(await isBlockedEitherWay(me,target))throw httpError(403,'You cannot follow or interact with this account because one of you has blocked the other.');
  const targetSnap=await findUserDoc(target);if(!targetSnap)throw httpError(404,'Account not found.');
  if(following && (targetSnap.data()||{}).privateAccount===true){const mineCheck=db().collection('users').doc(me).collection('following').doc(target),already=await mineCheck.get();if(already.exists)return res.json({ok:true,following:true,requested:false});const requestRef=targetSnap.ref.collection('followRequests').doc(me),prior=await requestRef.get();if(!prior.exists){await requestRef.set({phone:me,requesterPhone:me,status:'pending',createdAt:admin.firestore.FieldValue.serverTimestamp()});const actor=await db().collection('users').doc(me).get(),a=actor.data()||{};await createNotification({recipientId:target,actorId:me,type:'follow_request',body:`${a.name||a.username||me} requested to follow you.`}).catch(e=>console.error('[notifications] follow request:',e.message));}return res.json({ok:true,following:false,requested:true});}
  if(!following){await targetSnap.ref.collection('followRequests').doc(me).delete().catch(()=>{});}
  const mine=db().collection('users').doc(me).collection('following').doc(target),theirs=targetSnap.ref.collection('followers').doc(me);
  await db().runTransaction(async tx=>{
    const [edge,reverse]=await Promise.all([tx.get(mine),tx.get(theirs)]);
    if(following){if(!edge.exists)tx.set(mine,{phone:target,createdAt:admin.firestore.FieldValue.serverTimestamp()});if(!reverse.exists)tx.set(theirs,{phone:me,createdAt:admin.firestore.FieldValue.serverTimestamp()});if(!edge.exists)tx.set(db().collection('users').doc(me),{followingCount:admin.firestore.FieldValue.increment(1)},{merge:true});if(!reverse.exists)tx.set(targetSnap.ref,{followersCount:admin.firestore.FieldValue.increment(1)},{merge:true});}
    else{if(edge.exists)tx.delete(mine);if(reverse.exists)tx.delete(theirs);if(edge.exists)tx.set(db().collection('users').doc(me),{followingCount:admin.firestore.FieldValue.increment(-1)},{merge:true});if(reverse.exists)tx.set(targetSnap.ref,{followersCount:admin.firestore.FieldValue.increment(-1)},{merge:true});}
  });if(following){const meSnap=await db().collection('users').doc(me).get();const mu=meSnap.data()||{};await createNotification({recipientId:target,actorId:me,type:'follow',body:`${mu.name||mu.username||me} followed you.`}).catch(e=>console.error('[notifications] follow:',e.message));}res.json({ok:true,following,requested:false});
}
router.post('/users/:id/follow',asyncRoute((req,res)=>setFollow(req,res,true)));
router.post('/users/:id/unfollow',asyncRoute((req,res)=>setFollow(req,res,false)));

// Account privacy and follow-request workflow. All mutations use the verified Firebase phone identity.
router.get('/users/:id/privacy',asyncRoute(async(req,res)=>{const target=normPhone(req.params.id);const user=await findUser(target);if(!user)throw httpError(404,'Account not found.');const me=req.user.phone,blocked=await isBlockedEitherWay(me,target),privateAccount=!!(user.data()||{}).privateAccount;const following=blocked?false:await hasEdge(target,'followers',me),request=blocked?{exists:false}:await user.ref.collection('followRequests').doc(me).get();res.set('Cache-Control','no-store').json({privateAccount,following,requested:request.exists,blocked,canView:!blocked&&(!privateAccount||me===target||following)});}));
router.put('/users/me/privacy',asyncRoute(async(req,res)=>{const me=req.user.phone,privateAccount=req.body.privateAccount===true,ref=db().collection('users').doc(me);await ref.set({privateAccount,updatedAt:admin.firestore.FieldValue.serverTimestamp()},{merge:true});let accepted=0;if(!privateAccount){const requests=await ref.collection('followRequests').where('status','==','pending').limit(500).get();for(const batchStart of Array.from({length:Math.ceil(requests.size/400)},(_,i)=>i*400)){const batch=db().batch();for(const d of requests.docs.slice(batchStart,batchStart+400)){const requester=normPhone(d.id||d.data()?.phone);if(!requester||requester===me)continue;const followingRef=db().collection('users').doc(requester).collection('following').doc(me),followerRef=ref.collection('followers').doc(requester);batch.set(followingRef,{phone:me,createdAt:admin.firestore.FieldValue.serverTimestamp()},{merge:true});batch.set(followerRef,{phone:requester,createdAt:admin.firestore.FieldValue.serverTimestamp()},{merge:true});batch.set(db().collection('users').doc(requester),{followingCount:admin.firestore.FieldValue.increment(1)},{merge:true});batch.set(ref,{followersCount:admin.firestore.FieldValue.increment(1)},{merge:true});batch.delete(d.ref);accepted++;}await batch.commit();}}res.set('Cache-Control','no-store').json({ok:true,privateAccount,autoAccepted:accepted});}));
// Blocked accounts: the canonical source of truth is users/{owner}.blockedUsers (array).
router.get('/users/me/blocked',asyncRoute(async(req,res)=>{
 const owner=normPhone(req.user.phone),ownerSnap=await findUser(owner),ids=Array.isArray(ownerSnap?.data()?.blockedUsers)?ownerSnap.data().blockedUsers:[];
 const unique=[...new Set(ids.map(normPhone).filter(x=>x&&x!==owner))];const items=[];
 for(const phone of unique){const uSnap=await findUser(phone),u=uSnap?.data()||{};items.push({phone,name:String(u.name||u.displayName||u.username||phone),username:String(u.username||u.userName||''),photo:String(u.photo||u.photoURL||u.avatar||u.profilePhoto||''),profilePicture:String(u.photo||u.photoURL||u.avatar||u.profilePhoto||'')});}
 res.set('Cache-Control','no-store').json({ok:true,items,count:items.length});
}));
router.post('/users/:id/block',asyncRoute(async(req,res)=>{
 const owner=normPhone(req.user.phone),target=normPhone(req.params.id);if(!target||target===owner)throw httpError(400,'You cannot block this account.');
 const [ownerSnap,targetSnap]=await Promise.all([findUser(owner),findUser(target)]);if(!targetSnap)throw httpError(404,'Account not found.');
 const ownerRef=ownerSnap?.ref||db().collection('users').doc(owner),targetRef=targetSnap.ref;
 const edgePaths=[];
 for(const id of variants(target)){edgePaths.push(ownerRef.collection('following').doc(id),ownerRef.collection('followers').doc(id));}
 for(const id of variants(owner)){edgePaths.push(targetRef.collection('following').doc(id),targetRef.collection('followers').doc(id));}
 const requestPaths=[...variants(target).map(id=>ownerRef.collection('followRequests').doc(id)),...variants(owner).map(id=>targetRef.collection('followRequests').doc(id))];
 const snaps=await Promise.all([...edgePaths,...requestPaths].map(r=>r.get()));
 const batch=db().batch();
 let removedFollowing=0,removedFollowers=0;
 edgePaths.forEach((ref,i)=>{if(snaps[i].exists){batch.delete(ref);if(ref.parent.id==='following')removedFollowing++;else removedFollowers++;}});
 requestPaths.forEach((ref,i)=>{if(snaps[edgePaths.length+i].exists)batch.delete(ref);});
 const ownerPatch={blockedUsers:admin.firestore.FieldValue.arrayUnion(...variants(target)),updatedAt:admin.firestore.FieldValue.serverTimestamp()};if(removedFollowing)ownerPatch.followingCount=admin.firestore.FieldValue.increment(-removedFollowing);if(removedFollowers)ownerPatch.followersCount=admin.firestore.FieldValue.increment(-removedFollowers);batch.set(ownerRef,ownerPatch,{merge:true});
 // Counts on the other account are adjusted for the reciprocal edges removed.
 const otherFollowing=edgePaths.map((r,i)=>({r,i})).filter(x=>x.r.parent.id==='following'&&x.r.parent.parent.id===targetRef.id&&snaps[x.i].exists).length;
 const otherFollowers=edgePaths.map((r,i)=>({r,i})).filter(x=>x.r.parent.id==='followers'&&x.r.parent.parent.id===targetRef.id&&snaps[x.i].exists).length;
 const targetPatch={};if(otherFollowing)targetPatch.followingCount=admin.firestore.FieldValue.increment(-otherFollowing);if(otherFollowers)targetPatch.followersCount=admin.firestore.FieldValue.increment(-otherFollowers);if(Object.keys(targetPatch).length)batch.set(targetRef,targetPatch,{merge:true});
 await batch.commit();invalidateBlockedCache(owner);invalidateBlockedCache(target);res.json({ok:true,blocked:true,unfollowed:true});
}));
router.delete('/users/:id/block',asyncRoute(async(req,res)=>{
 const owner=normPhone(req.user.phone),target=normPhone(req.params.id);if(!target||target===owner)throw httpError(400,'Invalid account.');const ownerSnap=await findUser(owner);const ref=ownerSnap?.ref||db().collection('users').doc(owner);await ref.set({blockedUsers:admin.firestore.FieldValue.arrayRemove(...variants(target)),updatedAt:admin.firestore.FieldValue.serverTimestamp()},{merge:true});invalidateBlockedCache(owner);res.json({ok:true,blocked:false});
}));

// Follow-request endpoints deliberately avoid Firestore composite-index requirements.
// Requests are stored below the actual user document reference used at request time,
// which may be a local (0...) or canonical (27...) phone document ID.
async function resolveAccountRef(phone){
  const snap=await findUser(phone);
  return snap ? snap.ref : db().collection('users').doc(normPhone(phone));
}
function requestTime(value){
  if(value && typeof value.toDate==='function') return value.toDate().toISOString();
  if(value instanceof Date) return value.toISOString();
  if(typeof value==='number') return new Date(value).toISOString();
  if(typeof value==='string' && value) { const d=new Date(value); if(!Number.isNaN(d.getTime())) return d.toISOString(); }
  return null;
}
router.get('/follow-requests',asyncRoute(async(req,res)=>{
  const owner=normPhone(req.user.phone);
  if(!owner) throw httpError(401,'A verified account is required.');
  const ownerRef=await resolveAccountRef(owner);
  // Fetch a bounded set and sort in memory: where(status)+orderBy(createdAt)
  // can fail with Firestore FAILED_PRECONDITION when a composite index is absent.
  const snap=await ownerRef.collection('followRequests').limit(500).get();
  const pending=snap.docs.filter(d=>{
    const x=d.data()||{};
    return x.status==='pending' || (!x.status && (x.requesterPhone||x.phone||d.id));
  }).sort((a,b)=>{
    const ta=requestTime(a.data()?.createdAt),tb=requestTime(b.data()?.createdAt);
    return (tb?Date.parse(tb):0)-(ta?Date.parse(ta):0);
  }).slice(0,200);
  const items=[];
  for(const d of pending){
    const data=d.data()||{};
    const who=normPhone(data.requesterPhone||data.phone||d.id);
    if(!who || who===owner) continue;
    let userSnap=null;
    try { userSnap=await findUser(who); } catch(err) { console.error('[follow-requests] requester lookup:',err.message); }
    const u=userSnap?.data()||{};
    items.push({
      id:d.id, phone:who,
      name:String(u.name||u.displayName||u.username||data.name||who),
      username:String(u.username||u.userName||data.username||''),
      avatar:String(u.photo||u.photoURL||u.avatar||u.profilePicture||u.profilePhoto||data.avatar||''),
      photo:String(u.photo||u.photoURL||u.avatar||u.profilePicture||u.profilePhoto||data.avatar||''),
      createdAt:requestTime(data.createdAt)
    });
  }
  res.set('Cache-Control','no-store').json({ok:true,items,count:items.length});
}));
router.post('/follow-requests/:phone/accept',asyncRoute(async(req,res)=>{
  const owner=normPhone(req.user.phone),who=normPhone(req.params.phone);
  if(!owner||!who||who===owner) throw httpError(400,'Invalid follow request.');
  if(await isBlockedEitherWay(owner,who))throw httpError(403,'This follow request is unavailable because one account has blocked the other.');
  const ownerRef=await resolveAccountRef(owner),requestRef=ownerRef.collection('followRequests').doc(who);
  const requesterRef=await resolveAccountRef(who);
  const mine=requesterRef.collection('following').doc(owner),theirs=ownerRef.collection('followers').doc(who);
  await db().runTransaction(async tx=>{
    const [requestSnap,a,b]=await Promise.all([tx.get(requestRef),tx.get(mine),tx.get(theirs)]);
    const requestData=requestSnap.data()||{};
    if(!requestSnap.exists || (requestData.status && requestData.status!=='pending')) throw httpError(404,'Pending follow request not found.');
    if(!a.exists){tx.set(mine,{phone:owner,createdAt:admin.firestore.FieldValue.serverTimestamp()});tx.set(requesterRef,{followingCount:admin.firestore.FieldValue.increment(1)},{merge:true});}
    if(!b.exists){tx.set(theirs,{phone:who,createdAt:admin.firestore.FieldValue.serverTimestamp()});tx.set(ownerRef,{followersCount:admin.firestore.FieldValue.increment(1)},{merge:true});}
    tx.delete(requestRef);
  });
  const actor=await ownerRef.get(),a=actor.data()||{};
  await createNotification({recipientId:who,actorId:owner,type:'follow_accepted',body:`${a.name||a.displayName||a.username||owner} accepted your follow request.`}).catch(e=>console.error('[notifications] follow accepted:',e.message));
  res.set('Cache-Control','no-store').json({ok:true,accepted:true});
}));
router.post('/follow-requests/:phone/decline',asyncRoute(async(req,res)=>{
  const owner=normPhone(req.user.phone),who=normPhone(req.params.phone);
  if(!owner||!who||who===owner) throw httpError(400,'Invalid follow request.');
  const ownerRef=await resolveAccountRef(owner),requestRef=ownerRef.collection('followRequests').doc(who);
  const snap=await requestRef.get();
  if(!snap.exists) throw httpError(404,'Follow request not found.');
  await requestRef.delete();
  res.set('Cache-Control','no-store').json({ok:true,declined:true});
}));

router.get('/users/:id/received-likes',asyncRoute(async(req,res)=>{
  const owner=normPhone(req.params.id);if(!owner||owner!==req.user.phone)throw httpError(403,'You can view received likes only for your own account.');
  const snap=await db().collection('reels').get();
  const posts=snap.docs.filter(d=>{const x=d.data()||{};return normPhone(x.userId||x.userPhone||x.authorId||x.ownerPhone)===owner&&!x.deleted;});
  const out=[];let total=0;
  for(let i=0;i<posts.length;i+=12){
    const batch=await Promise.all(posts.slice(i,i+12).map(async post=>{
      const x=post.data()||{},likes=await post.ref.collection('likes').limit(1000).get();
      const count=Math.max(likes.size,Number(x.likesCount??x.likes??(Array.isArray(x.likedBy)?x.likedBy.length:0))||0);
      const likerIds=[...new Set(likes.docs.map(edge=>{const e=edge.data()||{};return normPhone(e.phone||e.userPhone||e.userId||edge.id);}).filter(Boolean))];
      const likers=await Promise.all(likerIds.map(async who=>{const us=await findUserDoc(who),u=us?.data()||{};return {id:who,name:String(u.name||u.displayName||u.username||who),profilePicture:String(u.photo||u.photoURL||u.avatar||u.profilePhoto||''),photo:String(u.photo||u.photoURL||u.avatar||u.profilePhoto||''),likedAt:null};}));
      return {id:post.id,postId:post.id,thumbnail:String(x.thumbnail||x.thumbnailUrl||x.coverUrl||x.media||x.mediaUrl||x.videoUrl||x.imageUrl||''),text:String(x.text||x.caption||x.title||''),createdAt:x.createdAt?.toDate?.().toISOString?.()||null,likeCount:count,likers};
    }));
    for(const row of batch){total+=row.likeCount;out.push(row);}
  }
  out.sort((a,b)=>Date.parse(b.createdAt||0)-Date.parse(a.createdAt||0));
  res.set('Cache-Control','no-store');res.json({totalLikes:total,total,posts:out});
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
  });if(active&&kind==='likes'){const post=initial.data()||{},owner=normPhone(post.userId||post.userPhone||post.authorId||post.ownerPhone);await createNotification({recipientId:owner,actorId:req.user.phone,type:'like',reelId,reel:post,body:'liked your video'}).catch(e=>console.error('[notifications] like:',e.message));} res.json({active});
}
router.post('/reels/:reelId/view',asyncRoute(async(req,res)=>{
 const reelId=String(req.params.reelId||''),viewer=req.user.phone,ref=db().collection('reels').doc(reelId),edge=ref.collection('views').doc(viewer),watchSeconds=Math.min(3600,Math.max(0,Number(req.body.watchSeconds)||0)),source=String(req.body.source||'feed').slice(0,30);
 const snap=await ref.get();if(!snap.exists)throw httpError(404,'Reel not found.');if(!await canSeeReel(viewer,snap.data()))throw httpError(403,'You cannot view this Reel.');
 let counted=false;await db().runTransaction(async tx=>{const [r,v]=await Promise.all([tx.get(ref),tx.get(edge)]);if(!r.exists)throw httpError(404,'Reel not found.');const patch={watchTimeSeconds:admin.firestore.FieldValue.increment(watchSeconds)};if(!v.exists){tx.create(edge,{userPhone:viewer,source,watchSeconds,createdAt:admin.firestore.FieldValue.serverTimestamp()});patch.viewsCount=admin.firestore.FieldValue.increment(1);counted=true;}else tx.set(edge,{source,watchSeconds,updatedAt:admin.firestore.FieldValue.serverTimestamp()},{merge:true});tx.set(ref,patch,{merge:true});});
 await db().collection('users').doc(viewer).collection('reelInteractions').add({kind:'view',reelId,watchSeconds,source,createdAt:admin.firestore.FieldValue.serverTimestamp()}).catch(()=>{});
 res.json({ok:true,counted});
}));
router.post('/reels/:reelId/reaction',asyncRoute(async(req,res)=>{
 const reelId=String(req.params.reelId||''),viewer=req.user.phone,type=String(req.body.type||''),emoji=String(req.body.emoji||'').slice(0,8);
 if(!['love','laugh','wow','sad','angry','fire','like','clap'].includes(type)||!emoji)throw httpError(400,'Unsupported Reel reaction.');
 const ref=db().collection('reels').doc(reelId),edge=ref.collection('reactions').doc(viewer),snap=await ref.get();if(!snap.exists)throw httpError(404,'Reel not found.');if(!await canSeeReel(viewer,snap.data()))throw httpError(403,'You cannot react to this Reel.');
 let active=false;await db().runTransaction(async tx=>{const [r,e]=await Promise.all([tx.get(ref),tx.get(edge)]);if(!r.exists)throw httpError(404,'Reel not found.');if(e.exists&&e.data().type===type){tx.delete(edge);tx.set(ref,{reactionsCount:admin.firestore.FieldValue.increment(-1)},{merge:true});active=false;}else{if(!e.exists)tx.set(ref,{reactionsCount:admin.firestore.FieldValue.increment(1)},{merge:true});tx.set(edge,{userPhone:viewer,type,emoji,createdAt:admin.firestore.FieldValue.serverTimestamp()},{merge:true});active=true;}});
 res.json({ok:true,active});
}));
router.post('/reels/:reelId/like',asyncRoute((req,res)=>toggleSubcollection(req,res,'likes','likesCount')));
router.post('/reels/:reelId/save',asyncRoute((req,res)=>toggleSubcollection(req,res,'saves','savesCount')));
router.patch('/reels/:reelId/hide',asyncRoute(async(req,res)=>{
 const ref=db().collection('reels').doc(String(req.params.reelId||'')),snap=await ref.get();if(!snap.exists)throw httpError(404,'Reel not found.');
 const owner=normPhone(snap.data().userId||snap.data().userPhone);if(owner!==req.user.phone)throw httpError(403,'Only the owner can hide or unhide this post.');
 const hidden=req.body.hidden===true;await ref.update({hidden,updatedAt:admin.firestore.FieldValue.serverTimestamp()});res.json({ok:true,hidden});
}));
router.post('/reels/:reelId/interaction',asyncRoute(async(req,res)=>{
 const reelId=String(req.params.reelId||''),user=req.user.phone,kind=String(req.body.kind||'').slice(0,40),allowed=['copy','not_interested','report','like','unlike','save','unsave','profile_viewer_like','watch','share'];
 if(!allowed.includes(kind))throw httpError(400,'Unsupported interaction type.');
 const ref=db().collection('reels').doc(reelId),snap=await ref.get();if(!snap.exists)throw httpError(404,'Reel not found.');if(!await canSeeReel(user,snap.data()))throw httpError(403,'You cannot interact with this Reel.');
 await db().collection('users').doc(user).collection('reelInteractions').add({kind,reelId,extra:req.body.extra&&typeof req.body.extra==='object'?req.body.extra:{},createdAt:admin.firestore.FieldValue.serverTimestamp()});
 res.status(201).json({ok:true});
}));
router.post('/reels/:reelId/action',asyncRoute(async(req,res)=>{
 const reelId=String(req.params.reelId||''),user=req.user.phone,action=String(req.body.action||''),target=normPhone(req.body.targetPhone||'');
 const ref=db().collection('reels').doc(reelId),snap=await ref.get();if(!snap.exists)throw httpError(404,'Reel not found.');if(!await canSeeReel(user,snap.data()))throw httpError(403,'You cannot act on this Reel.');
 if(action==='not_interested')await db().collection('users').doc(user).collection('notInterestedReels').doc(reelId).set({reelId,createdAt:admin.firestore.FieldValue.serverTimestamp()},{merge:true});
 else if(action==='report')await db().collection('reelReports').doc(`${reelId}_${user}`).set({reelId,creatorPhone:normPhone(snap.data().userId||snap.data().userPhone),reportedBy:user,reason:String(req.body.reason||'Reel report').slice(0,300),createdAt:admin.firestore.FieldValue.serverTimestamp()},{merge:true});
 else if(action==='block'){
  const creator=normPhone(snap.data().userId||snap.data().userPhone);if(!creator||creator===user)throw httpError(400,'You cannot block this account.');
  await db().collection('users').doc(user).set({blockedContacts:{[creator]:true}},{merge:true});
  await db().collection('users').doc(user).collection('blockedUsers').doc(creator).set({phone:creator,createdAt:admin.firestore.FieldValue.serverTimestamp()},{merge:true});
 }else throw httpError(400,'Unsupported Reel action.');
 res.json({ok:true,action});
}));
router.post('/reels/:reelId/share',asyncRoute(async(req,res)=>{const ref=db().collection('reels').doc(req.params.reelId);const snap=await ref.get();if(!snap.exists)throw httpError(404,'Reel not found.');if(!await canSeeReel(req.user.phone,snap.data()))throw httpError(403,'You cannot share this Reel.');await ref.collection('shares').add({phone:req.user.phone,createdAt:admin.firestore.FieldValue.serverTimestamp(),channel:String(req.body.channel||'link').slice(0,30)});await ref.update({sharesCount:admin.firestore.FieldValue.increment(1)});res.json({ok:true});}));
router.get('/reels/:reelId/comments',asyncRoute(async(req,res)=>{const ref=db().collection('reels').doc(req.params.reelId);const snap=await ref.get();if(!snap.exists)throw httpError(404,'Reel not found.');if(!await canSeeReel(req.user.phone,snap.data()))throw httpError(403,'You cannot view comments.');const comments=await ref.collection('comments').orderBy('createdAt','asc').limit(300).get();res.json({items:comments.docs.map(d=>({id:d.id,...d.data()}))});}));
router.post('/reels/:reelId/comments',asyncRoute(async(req,res)=>{const text=String(req.body.text||'').trim().slice(0,2000);if(!text)throw httpError(400,'Comment cannot be empty.');const ref=db().collection('reels').doc(req.params.reelId);const snap=await ref.get();if(!snap.exists)throw httpError(404,'Reel not found.');if(!await canSeeReel(req.user.phone,snap.data()))throw httpError(403,'You cannot comment on this Reel.');const user=await db().collection('users').doc(req.user.phone).get();const comment={text,phone:req.user.phone,userId:req.user.phone,name:String(user.data()?.name||req.user.phone),createdAt:admin.firestore.FieldValue.serverTimestamp()};const commentRef=await ref.collection('comments').add(comment);await ref.update({commentsCount:admin.firestore.FieldValue.increment(1)});res.status(201).json({id:commentRef.id,...comment,createdAt:new Date().toISOString()});}));
module.exports=router;
