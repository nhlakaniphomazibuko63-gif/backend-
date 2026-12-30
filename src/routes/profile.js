'use strict';
const express=require('express');
const {getDb,admin}=require('../lib/firebase');
const {httpError,asyncRoute,normPhone}=require('../lib/http');
const router=express.Router();
const db=()=>getDb();
const phone=req=>req.user.phone;
const ts=()=>admin.firestore.FieldValue.serverTimestamp();
const clean=(v,n=300)=>String(v??'').trim().slice(0,n);
async function visibleTo(viewer,reel,viewerUid=''){const candidates=[reel.ownerId,reel.userId,reel.authorId,reel.userPhone,reel.ownerPhone,reel.authorPhone,reel.creatorPhone,reel.phoneNumber,reel.phone,reel.uid,reel.creatorId,reel.createdBy,reel.firebaseUid,reel.authUid,reel.authorUid,reel.ownerUid].filter(Boolean).map(String);const normalize=v=>{let n=String(v||'').replace(/\D/g,'');if(n.startsWith('00'))n=n.slice(2);if(n.length===10&&n.startsWith('0'))n='27'+n.slice(1);if(n.length===9)n='27'+n;return n;};if(candidates.some(v=>v===String(viewerUid||'')||(normalize(v)&&normalize(v)===normalize(viewer))))return true;if(['only_me','only-me','private'].includes(String(reel.visibility||'').toLowerCase()))return false;const owner=normPhone(reel.userId||reel.userPhone||reel.authorId||reel.ownerPhone);if(!owner)return false;const p=String(reel.privacy||'public').toLowerCase();if(p==='public')return true;if(['private','only_me','only-me'].includes(p))return false;if(['followers','followers_only'].includes(p))return (await db().collection('users').doc(owner).collection('followers').doc(viewer).get()).exists;if(['friends','friends_only'].includes(p)){const [a,b]=await Promise.all([db().collection('users').doc(viewer).collection('contacts').doc(owner).get(),db().collection('users').doc(owner).collection('contacts').doc(viewer).get()]);return a.exists&&b.exists;}return false;}
function ownedUser(req){return db().collection('users').doc(phone(req));}

// Update the signed-in user's public profile fields. Text is stored as Unicode,
// so emoji in names and bios are preserved without lossy sanitisation.
router.put('/me',asyncRoute(async(req,res)=>{
 const me=phone(req),ref=ownedUser(req),body=req.body||{};
 const patch={updatedAt:ts()};
 if(Object.prototype.hasOwnProperty.call(body,'name')){const name=String(body.name??'').trim().slice(0,80);if(!name)throw httpError(400,'Name is required.');patch.name=name;patch.displayName=name;patch.realName=name;}
 if(Object.prototype.hasOwnProperty.call(body,'bio')){const bio=String(body.bio??'').trim().slice(0,500);patch.bio=bio;patch.about=bio;}
 if(Object.prototype.hasOwnProperty.call(body,'link')){patch.link=String(body.link??'').trim().slice(0,1000);patch.website=patch.link;}
 if(Object.prototype.hasOwnProperty.call(body,'photo')){const photo=String(body.photo??'').trim().slice(0,2000);patch.photo=photo;patch.photoURL=photo;patch.avatar=photo;patch.profilePhoto=photo;}
 await ref.set(patch,{merge:true});
 res.set('Cache-Control','no-store');res.json({ok:true,profile:{...patch,phone:me}});
}));
// Drafts: every operation is scoped to the verified Firebase phone identity.
router.get('/drafts',asyncRoute(async(req,res)=>{const s=await ownedUser(req).collection('drafts').orderBy('updatedAt','desc').limit(200).get();res.json({items:s.docs.map(d=>({id:d.id,...d.data()}))});}));
router.post('/drafts',asyncRoute(async(req,res)=>{const data={...req.body};delete data.id;delete data.userPhone;delete data.ownerPhone;data.title=clean(data.title||data.text||data.caption,2200);data.updatedAt=ts();data.createdAt=ts();data.status='draft';data.ownerPhone=phone(req);const ref=await ownedUser(req).collection('drafts').add(data);res.status(201).json({id:ref.id,...data});}));
router.put('/drafts/:id',asyncRoute(async(req,res)=>{const ref=ownedUser(req).collection('drafts').doc(clean(req.params.id,150));const s=await ref.get();if(!s.exists)throw httpError(404,'Draft not found.');const data={...req.body};for(const k of ['id','ownerPhone','userPhone','createdAt','publishedReelId'])delete data[k];data.updatedAt=ts();await ref.set(data,{merge:true});res.json({ok:true,id:ref.id});}));
router.delete('/drafts/:id',asyncRoute(async(req,res)=>{const ref=ownedUser(req).collection('drafts').doc(clean(req.params.id,150));const s=await ref.get();if(!s.exists)throw httpError(404,'Draft not found.');await ref.delete();res.json({ok:true});}));
router.post('/drafts/:id/publish',asyncRoute(async(req,res)=>{const ref=ownedUser(req).collection('drafts').doc(clean(req.params.id,150));const s=await ref.get();if(!s.exists)throw httpError(404,'Draft not found.');const d=s.data();if(d.publishedReelId)return res.json({ok:true,reelId:d.publishedReelId,alreadyPublished:true});const type=['video','photo','text','reel','prompt','story'].includes(d.type)?d.type:'reel';const media=clean(d.media||d.secure_url||d.videoUrl||d.imageUrl,2000);const user=await ownedUser(req).get();const reel={...d,type,text:clean(d.text||d.title||d.caption,2200),title:clean(d.title||d.text||d.caption,2200),media,userId:phone(req),userPhone:phone(req),user:String(user.data()?.name||phone(req)),createdAt:ts(),likesCount:0,commentsCount:0,savesCount:0,sharesCount:0,repostsCount:0};for(const k of ['ownerPhone','status','updatedAt','draftId','publishedReelId','id'])delete reel[k];const r=db().collection('reels').doc();await db().runTransaction(async tx=>{const fresh=await tx.get(ref);if(!fresh.exists)throw httpError(404,'Draft not found.');if(fresh.data().publishedReelId)return;tx.create(r,reel);tx.set(ref,{status:'published',publishedReelId:r.id,publishedAt:ts(),updatedAt:ts()},{merge:true});});const latest=await ref.get();res.status(201).json({ok:true,reelId:latest.data().publishedReelId});}));
// Collections and nested item references.
router.get('/collections',asyncRoute(async(req,res)=>{
 const ref=ownedUser(req).collection('collections');let s;
 try{s=await ref.orderBy('createdAt','desc').limit(200).get();}catch(_){s=await ref.limit(200).get();}
 const items=[];
 for(const doc of s.docs){
  const colRef=ref.doc(doc.id),child=colRef.collection('items');let children;
  try{children=await child.orderBy('createdAt','desc').limit(300).get();}catch(_){children=await child.limit(300).get();}
  let liveCount=0,coverUrl='';const stale=[];
  for(const edge of children.docs){
   const reelId=String(edge.data()?.reelId||edge.id),postSnap=await db().collection('reels').doc(reelId).get();
   if(!postSnap.exists){stale.push(edge.ref);continue;}
   const post=postSnap.data()||{},privacy=String(post.privacy||post.visibility||'public').toLowerCase().replace(/[ -]/g,'_');
   if(post.deleted||post.hidden===true||['private','only_me','only-me'].includes(privacy)||!await visibleTo(phone(req),post,req.user.uid)){stale.push(edge.ref);continue;}
   liveCount++;if(!coverUrl)coverUrl=String(post.thumbnailUrl||post.thumbnail||post.coverUrl||post.coverImage||post.imageUrl||post.media||post.mediaUrl||post.videoUrl||'');
  }
  if(stale.length){for(let i=0;i<stale.length;i+=400){const batch=db().batch();stale.slice(i,i+400).forEach(r=>batch.delete(r));await batch.commit();}}
  if(Number(doc.data()?.itemCount||0)!==liveCount||doc.data()?.coverUrl!==coverUrl)await colRef.set({itemCount:liveCount,coverUrl,updatedAt:ts()},{merge:true});
  items.push({id:doc.id,...doc.data(),itemCount:liveCount,coverUrl});
 }
 items.sort((a,b)=>time(b.createdAt)-time(a.createdAt));
 res.set('Cache-Control','no-store');res.json({items});
}));
router.post('/collections',asyncRoute(async(req,res)=>{const name=clean(req.body.name||req.body.title,80);if(!name)throw httpError(400,'Collection name is required.');const r=await ownedUser(req).collection('collections').add({name,ownerPhone:phone(req),createdAt:ts(),updatedAt:ts(),itemCount:0});res.status(201).json({id:r.id,name,itemCount:0});}));
router.put('/collections/:id',asyncRoute(async(req,res)=>{const ref=ownedUser(req).collection('collections').doc(clean(req.params.id,150)),name=clean(req.body.name||req.body.title,80);if(!name)throw httpError(400,'Collection name is required.');const snap=await ref.get();if(!snap.exists)throw httpError(404,'Collection not found.');await ref.set({name,updatedAt:ts()},{merge:true});res.set('Cache-Control','no-store');res.json({ok:true,id:ref.id,name});}));
router.get('/collections/:id/items',asyncRoute(async(req,res)=>{const col=ownedUser(req).collection('collections').doc(clean(req.params.id,150));const c=await col.get();if(!c.exists)throw httpError(404,'Collection not found.');let s;try{s=await col.collection('items').orderBy('createdAt','desc').limit(300).get();}catch(_){s=await col.collection('items').limit(300).get();}const items=[];for(const d of s.docs){const reelId=d.data().reelId||d.id,r=await db().collection('reels').doc(reelId).get();if(r.exists){const post=r.data()||{},privacy=String(post.privacy||post.visibility||'public').toLowerCase().replace(/[ -]/g,'_');if(!post.deleted&&post.hidden!==true&&!['private','only_me','only-me'].includes(privacy)&&await visibleTo(phone(req),post,req.user.uid))items.push({id:r.id,...post});}}res.set('Cache-Control','no-store');res.json({items});}));
router.post('/collections/:id/items',asyncRoute(async(req,res)=>{const reelId=clean(req.body.reelId,150);if(!reelId)throw httpError(400,'Reel ID required.');const col=ownedUser(req).collection('collections').doc(clean(req.params.id,150)),[c,r]=await Promise.all([col.get(),db().collection('reels').doc(reelId).get()]);if(!c.exists)throw httpError(404,'Collection not found.');if(!r.exists)throw httpError(404,'Reel not found.');if(!await visibleTo(phone(req),r.data(),req.user.uid))throw httpError(403,'You cannot add this Reel.');const item=col.collection('items').doc(reelId);await db().runTransaction(async tx=>{const x=await tx.get(item);if(!x.exists){tx.create(item,{reelId,createdAt:ts()});tx.set(col,{itemCount:admin.firestore.FieldValue.increment(1),updatedAt:ts()},{merge:true});}});res.status(201).json({ok:true,reelId});}));
router.delete('/collections/:id/items/:reelId',asyncRoute(async(req,res)=>{const col=ownedUser(req).collection('collections').doc(clean(req.params.id,150)),item=col.collection('items').doc(clean(req.params.reelId,150));const c=await col.get();if(!c.exists)throw httpError(404,'Collection not found.');await db().runTransaction(async tx=>{const s=await tx.get(item);if(s.exists){tx.delete(item);tx.set(col,{itemCount:admin.firestore.FieldValue.increment(-1),updatedAt:ts()},{merge:true});}});res.json({ok:true});}));
router.delete('/collections/:id',asyncRoute(async(req,res)=>{const col=ownedUser(req).collection('collections').doc(clean(req.params.id,150));const c=await col.get();if(!c.exists)throw httpError(404,'Collection not found.');await db().recursiveDelete(col);res.json({ok:true});}));
// Sounds are discoverable from published Reel metadata; personal history is owner-scoped.
router.get('/sounds',asyncRoute(async(req,res)=>{const used=await ownedUser(req).collection('usedSounds').orderBy('usedAt','desc').limit(100).get();const items=[];for(const d of used.docs){const x=d.data()||{},id=x.soundId||d.id,s=await db().collection('sounds').doc(id).get();items.push(s.exists?{id:s.id,...s.data(),used:true}:{id,...x,used:true});}res.json({items});}));
router.get('/sounds/discover',asyncRoute(async(req,res)=>{const s=await db().collection('reels').orderBy('createdAt','desc').limit(250).get(),map=new Map();for(const d of s.docs){const x=d.data()||{},url=x.soundUrl||x.soundURL||x.audioUrl;if(x.sound&&url){const id=String(x.soundId||d.id);if(!map.has(id))map.set(id,{id,name:x.sound,url,uses:Number(x.soundUses||0)});}}res.json({items:[...map.values()]});}));
router.get('/sounds/saved',asyncRoute(async(req,res)=>{const s=await ownedUser(req).collection('savedSounds').orderBy('savedAt','desc').limit(100).get();res.json({items:s.docs.map(d=>({id:d.id,...d.data()}))});}));
router.get('/sounds/:id',asyncRoute(async(req,res)=>{const id=clean(req.params.id,150);let found=null;const direct=await db().collection('sounds').doc(id).get();if(direct.exists)found={id:direct.id,...direct.data()};if(!found){const s=await db().collection('reels').orderBy('createdAt','desc').limit(250).get();for(const d of s.docs){const x=d.data()||{};if(String(x.soundId||d.id)===id&&(x.soundUrl||x.soundURL||x.audioUrl)){found={id,name:x.sound,url:x.soundUrl||x.soundURL||x.audioUrl,uses:Number(x.soundUses||0)};break;}}}if(!found)throw httpError(404,'Sound not found.');res.json(found);}));

router.post('/sounds/:id/save',asyncRoute(async(req,res)=>{const id=clean(req.params.id,150),name=clean(req.body.name,180),url=clean(req.body.url,2000);if(!id||!url)throw httpError(400,'Sound ID and URL are required.');await ownedUser(req).collection('savedSounds').doc(id).set({soundId:id,name,soundUrl:url,savedAt:ts()},{merge:true});res.json({ok:true,id});}));
router.post('/sounds/:id/register',asyncRoute(async(req,res)=>{const id=clean(req.params.id,150),name=clean(req.body.name,180),url=clean(req.body.url,2000);if(!id||!name||!url)throw httpError(400,'Sound ID, name and URL are required.');let parsed;try{parsed=new URL(url);}catch{throw httpError(400,'Invalid sound URL.');}if(parsed.protocol!=='https:')throw httpError(400,'Sound URL must use HTTPS.');await db().collection('sounds').doc(id).set({soundId:id,name,soundUrl:url,uses:admin.firestore.FieldValue.increment(1),updatedAt:ts()},{merge:true});await ownedUser(req).collection('usedSounds').doc(id).set({soundId:id,name,soundUrl:url,usedAt:ts()},{merge:true});res.json({ok:true,id});}));
router.post('/sounds/:id/use',asyncRoute(async(req,res)=>{const id=clean(req.params.id,150),name=clean(req.body.name,180),url=clean(req.body.url,2000);if(!id||!url)throw httpError(400,'Sound ID and URL are required.');let parsed;try{parsed=new URL(url);}catch{throw httpError(400,'Invalid sound URL.');}if(parsed.protocol!=='https:')throw httpError(400,'Sound URL must use HTTPS.');const ref=ownedUser(req).collection('usedSounds').doc(id);await ref.set({soundId:id,name:name||'Sound',soundUrl:url,usedAt:ts()},{merge:true});await ownedUser(req).collection('listenedSounds').doc(id).set({soundId:id,name:name||'Sound',playedAt:ts()},{merge:true});res.json({ok:true,id});}));

// Subscriptions are read only for the authenticated subscriber; supports the established root and per-user layouts.
router.get('/subscriptions',asyncRoute(async(req,res)=>{
  const who=normPhone(phone(req));
  const local=who.startsWith('27')?'0'+who.slice(2):who;
  const queries=[
    db().collection('subscriptions').where('subscriberPhone','==',who).limit(200),
    db().collection('subscriptions').where('subscriberPhone','==',local).limit(200),
    db().collection('subscriptions').where('subscriberPhone','==','+'+who).limit(200),
    db().collection('subscriptions').where('userPhone','==',who).limit(200),
    db().collection('subscriptions').where('userPhone','==','+'+who).limit(200),
    ownedUser(req).collection('subscriptions').limit(200)
  ];
  const results=await Promise.all(queries.map(q=>q.get().catch(()=>({docs:[]}))));
  const map=new Map();
  for(const result of results)for(const d of result.docs){
    const data=d.data()||{};
    if(data.subscriberPhone||data.userPhone||d.ref.parent.parent?.id===phone(req))map.set(d.ref.path,{id:d.id,...data});
  }
  const items=[...map.values()].sort((a,b)=>time(b.updatedAt||b.createdAt)-time(a.updatedAt||a.createdAt));
  res.set('Cache-Control','no-store');res.json({items});
}));
function time(v){if(!v)return 0;if(typeof v.toMillis==='function')return v.toMillis();const n=Date.parse(v);return Number.isFinite(n)?n:0;}
router.get('/interactions/:kind',asyncRoute(async(req,res)=>{
 const kind=String(req.params.kind);if(!['likedReels','savedReels','repostedReels'].includes(kind))throw httpError(400,'Invalid interaction list.');
 const ref=ownedUser(req).collection(kind),order=kind==='repostedReels'?'repostedAt':kind==='likedReels'?'likedAt':'savedAt';
 // Read every page so legacy orphaned edges beyond the first 300 are also cleaned
 // automatically on the first open of the corresponding profile tab.
 let cursor=null;const out=[],stale=[];
 while(true){let q=ref.orderBy(order,'desc').limit(300);if(cursor)q=q.startAfter(cursor);let snap;try{snap=await q.get();}catch(_){let fallback=ref.limit(300);if(cursor)fallback=fallback.startAfter(cursor);snap=await fallback.get();}
  if(snap.empty)break;cursor=snap.docs[snap.docs.length-1];
  const checked=await Promise.all(snap.docs.map(async edge=>{const id=String(edge.data()?.reelId||edge.id),r=await db().collection('reels').doc(id).get();if(!r.exists)return {edge,stale:true};const post=r.data()||{},privacy=String(post.privacy||post.visibility||'public').toLowerCase().replace(/[ -]/g,'_');if(post.deleted||post.hidden===true||['private','only_me','only-me'].includes(privacy)||!await visibleTo(phone(req),post,req.user.uid))return {edge,stale:true};return {edge,item:{id:r.id,...post,...(kind==='repostedReels'?{_repostedByMe:true,repostedByMe:true}:{}),...(kind==='likedReels'?{_liked:true}:{}),...(kind==='savedReels'?{_saved:true}:{})}};}));
  for(const x of checked){if(x.stale)stale.push(x.edge.ref);else out.push(x.item);}if(snap.size<300)break;
 }
 for(let i=0;i<stale.length;i+=400){const batch=db().batch();stale.slice(i,i+400).forEach(r=>batch.delete(r));await batch.commit();}

 res.set('Cache-Control','no-store');res.json({items:out,removedOrphans:stale.length});
}));
// Owner-scoped profile content. These routes deliberately query the canonical
// owner identity and never expose another user's private posts.
async function ownedReelsFor(phoneValue,uidValue=''){
 const canonical=normPhone(phoneValue),national=canonical.startsWith('27')?'0'+canonical.slice(2):canonical,local9=canonical.startsWith('27')?canonical.slice(2):canonical.replace(/^0/,'');
 const phoneFields=['userId','userPhone','ownerPhone','authorId','ownerId','authorPhone','creatorPhone','phone','phoneNumber','creatorId','createdBy'];
 const uidFields=['uid','firebaseUid','authUid','authorUid','ownerUid'];
 const jobs=[];
 for(const field of phoneFields)for(const value of [canonical,national,local9,'+'+canonical].filter(Boolean))jobs.push(db().collection('reels').where(field,'==',value).limit(500).get().catch(()=>({docs:[]})));
 if(uidValue)for(const field of uidFields.concat(['authorId','ownerId','userId','creatorId','createdBy']))jobs.push(db().collection('reels').where(field,'==',String(uidValue)).limit(500).get().catch(()=>({docs:[]})));
 const snaps=await Promise.all(jobs),map=new Map();
 for(const snap of snaps)for(const doc of snap.docs){const x=doc.data()||{};if(!x.deleted&&x.hidden!==true)map.set(doc.id,{id:doc.id,...x});}
 return [...map.values()].sort((a,b)=>time(b.createdAt||b.timestamp)-time(a.createdAt||a.timestamp));
}
router.get('/reel/:id',asyncRoute(async(req,res)=>{const id=clean(req.params.id,150);if(!id)throw httpError(400,'Post not found.');const snap=await db().collection('reels').doc(id).get();if(!snap.exists)throw httpError(404,'Post not found.');const item={id:snap.id,...(snap.data()||{})};if(item.deleted||item.hidden===true||!await visibleTo(phone(req),item,req.user.uid))throw httpError(404,'Post not found.');res.set('Cache-Control','no-store').json({item});}));
router.get('/posts',asyncRoute(async(req,res)=>{const rows=await ownedReelsFor(phone(req),req.user.uid);res.set('Cache-Control','no-store');res.json({items:rows.filter(x=>!['private','only_me','only-me'].includes(String(x.privacy||x.visibility||'public').toLowerCase().replace(/[ -]/g,'_')))});}));
router.get('/private',asyncRoute(async(req,res)=>{const rows=await ownedReelsFor(phone(req),req.user.uid);res.set('Cache-Control','no-store');res.json({items:rows.filter(x=>['private','only_me','only-me'].includes(String(x.privacy||x.visibility||'public').toLowerCase().replace(/[ -]/g,'_')))});}));

// Reposts are atomically mirrored to both the Reel edge and the user's Profile list.
router.get('/reposts',asyncRoute(async(req,res)=>{const ref=ownedUser(req).collection('repostedReels');let s;try{s=await ref.orderBy('repostedAt','desc').limit(200).get();}catch(_){s=await ref.limit(200).get();}const out=[],stale=[];for(const d of s.docs){const id=d.data().reelId||d.id,r=await db().collection('reels').doc(id).get();if(!r.exists){stale.push(d.ref);continue;}const post=r.data()||{},privacy=String(post.privacy||post.visibility||'public').toLowerCase().replace(/[ -]/g,'_');if(post.deleted||post.hidden===true||['private','only_me','only-me'].includes(privacy)||!await visibleTo(phone(req),post,req.user.uid)){stale.push(d.ref);continue;}out.push({id:r.id,...post,_repostedByMe:true,repostedByMe:true});}if(stale.length){const batch=db().batch();stale.forEach(r=>batch.delete(r));await batch.commit();}out.sort((a,b)=>time(b.repostedAt||b.createdAt)-time(a.repostedAt||a.createdAt));res.set('Cache-Control','no-store').json({items:out});}));
router.post('/reposts/:reelId',asyncRoute(async(req,res)=>{const id=clean(req.params.reelId,150),r=db().collection('reels').doc(id),u=ownedUser(req),edge=r.collection('reposts').doc(phone(req)),mine=u.collection('repostedReels').doc(id);const initial=await r.get();if(!initial.exists)throw httpError(404,'Reel not found.');if(!await visibleTo(phone(req),initial.data(),req.user.uid))throw httpError(403,'You cannot repost this Reel.');let active=false;await db().runTransaction(async tx=>{const [rs,es]=await Promise.all([tx.get(r),tx.get(edge)]);if(!rs.exists)throw httpError(404,'Reel not found.');if(es.exists){tx.delete(edge);tx.delete(mine);}else{tx.create(edge,{userPhone:phone(req),createdAt:ts()});tx.set(mine,{reelId:id,repostedAt:ts()});active=true;}});let repostsCount;try{const c=await r.collection('reposts').count().get();repostsCount=Math.max(0,Number(c.data()?.count||0));}catch(_){const c=await r.collection('reposts').get();repostsCount=c.size;}await r.set({repostsCount},{merge:true});res.set('Cache-Control','no-store');res.json({active,repostsCount});}));
router.delete('/reposts/:reelId',asyncRoute(async(req,res)=>{const id=clean(req.params.reelId,150),r=db().collection('reels').doc(id),edge=r.collection('reposts').doc(phone(req)),mine=ownedUser(req).collection('repostedReels').doc(id);await db().runTransaction(async tx=>{const [rs,es]=await Promise.all([tx.get(r),tx.get(edge)]);if(es.exists){tx.delete(edge);tx.delete(mine);if(rs.exists)tx.set(r,{repostsCount:admin.firestore.FieldValue.increment(-1)},{merge:true});}else tx.delete(mine);});res.json({ok:true,active:false});}));

// Profile visitor history and people suggestions used by the v9 profile header.
router.post('/users/:id/profile-view',asyncRoute(async(req,res)=>{
 const target=normPhone(req.params.id),viewer=phone(req);if(!target)throw httpError(400,'Invalid NT profile.');
 if(target===viewer)return res.json({ok:true,recorded:false});
 const targetRef=db().collection('users').doc(target),viewerRef=db().collection('users').doc(viewer);
 const [targetSnap,viewerSnap]=await Promise.all([targetRef.get(),viewerRef.get()]);if(!targetSnap.exists)throw httpError(404,'NT profile not found.');
 const targetData=targetSnap.data()||{},viewerData=viewerSnap.data()||{};
 if(targetData.profileViewsEnabled===false||String(targetData.profileViewsVisibility||'Everyone').toLowerCase()==='off')return res.json({ok:true,recorded:false,enabled:false});
 const edge=targetRef.collection('profileViews').doc(viewer);
 await db().runTransaction(async tx=>{const prior=await tx.get(edge);tx.set(edge,{phone:viewer,name:String(viewerData.name||viewerData.displayName||viewer),username:String(viewerData.username||viewerData.userName||''),photo:String(viewerData.photo||viewerData.photoURL||viewerData.avatar||''),lastViewedAt:ts()},{merge:true});if(!prior.exists)tx.set(targetRef,{profileViewsCount:admin.firestore.FieldValue.increment(1)},{merge:true});});
 res.set('Cache-Control','no-store');res.json({ok:true,recorded:true});
}));
router.get('/users/:id/profile-views',asyncRoute(async(req,res)=>{
 const target=normPhone(req.params.id);if(!target)throw httpError(400,'Invalid NT profile.');if(target!==phone(req))throw httpError(403,'Only the profile owner can view visitor history.');
 const user=await db().collection('users').doc(target).get(),u=user.data()||{};if(u.profileViewsEnabled===false||String(u.profileViewsVisibility||'Everyone').toLowerCase()==='off')return res.json({enabled:false,count:0,items:[]});
 const snap=await db().collection('users').doc(target).collection('profileViews').orderBy('lastViewedAt','desc').limit(200).get();
 const items=snap.docs.map(d=>{const x=d.data()||{};return {id:d.id,...x,lastViewedAt:x.lastViewedAt?.toDate?.()?.toISOString?.()||x.lastViewedAt||null};});
 const seenAt=time(u.profileViewsSeenAt),unreadCount=snap.docs.filter(d=>time(d.data()?.lastViewedAt)>seenAt).length;
 res.set('Cache-Control','no-store');res.json({enabled:true,count:Number(u.profileViewsCount??snap.size),unreadCount,items});
}));
router.post('/users/:id/profile-views/seen',asyncRoute(async(req,res)=>{
 const target=normPhone(req.params.id);if(!target)throw httpError(400,'Invalid NT profile.');if(target!==phone(req))throw httpError(403,'Only the profile owner can mark profile views as seen.');
 await db().collection('users').doc(target).set({profileViewsSeenAt:ts()},{merge:true});
 res.set('Cache-Control','no-store');res.json({ok:true,unreadCount:0});
}));
router.get('/suggestions',asyncRoute(async(req,res)=>{
 const me=phone(req),mineRef=ownedUser(req),mineSnap=await mineRef.get(),mineData=mineSnap.data()||{};
 const [usersSnap,myFollowingSnap,dismissedSnap,seenSnap]=await Promise.all([
  db().collection('users').limit(500).get(),
  mineRef.collection('following').limit(500).get(),
  mineRef.collection('dismissedSuggestions').get(),
  mineRef.collection('seenSuggestions').get()
 ]);
 const myFollowing=new Set(myFollowingSnap.docs.map(d=>normPhone(d.id)||normPhone(d.data()?.phone)).filter(Boolean));
 const dismissed=new Set(dismissedSnap.docs.map(d=>normPhone(d.id)||normPhone(d.data()?.phone)).filter(Boolean));
 const seen=new Set(seenSnap.docs.map(d=>normPhone(d.id)||normPhone(d.data()?.phone)).filter(Boolean));
 const candidates=usersSnap.docs.filter(d=>d.id!==me&&!dismissed.has(normPhone(d.id))).map(d=>({doc:d,data:d.data()||{}})).filter(x=>!x.data.deleted&&!x.data.banned&&!x.data.suspended);
 const items=[];
 // Only recommend real accounts with a verifiable relationship: they follow you,
 // or they are followed by one or more people you already follow.
 for(const candidate of candidates){
  const target=normPhone(candidate.doc.id);if(!target||myFollowing.has(target))continue;
  const followerSnap=await db().collection('users').doc(target).collection('followers').limit(500).get().catch(()=>({docs:[]}));
  const followerIds=new Set(followerSnap.docs.map(d=>normPhone(d.id)||normPhone(d.data()?.phone)).filter(Boolean));
  const followsYou=followerIds.has(me),mutual=[...myFollowing].filter(id=>id!==target&&followerIds.has(id));
  if(!followsYou&&!mutual.length)continue;
  const u=candidate.data;
  let reason=followsYou?'Follows you':(mutual.length>1?`${mutual.length} mutual followers`:'Followed by @'+String((usersSnap.docs.find(d=>normPhone(d.id)===mutual[0])?.data()?.username)||mutual[0]).replace(/^@/,''));
  items.push({phone:target,name:String(u.name||u.displayName||u.realName||'NT User'),username:String(u.username||u.userName||u.handle||''),photo:String(u.photo||u.photoURL||u.avatar||u.profilePhoto||''),followersCount:Number(u.followersCount||0),reason});
 }
 items.sort((a,b)=>b.followersCount-a.followersCount);
 const visible=items.slice(0,40),activeRef=mineRef.collection('activeSuggestions');
 const batch=db().batch();visible.forEach(x=>batch.set(activeRef.doc(x.phone),{phone:x.phone,updatedAt:ts()},{merge:true}));
 // Existing suggestions on an older account are a baseline, not a notification.
 let unreadCount=0;
 if(mineData.suggestionsBaselineDone!==true){visible.forEach(x=>batch.set(mineRef.collection('seenSuggestions').doc(x.phone),{phone:x.phone,seenAt:ts()},{merge:true}));batch.set(mineRef,{suggestionsBaselineDone:true},{merge:true});}
 else unreadCount=visible.filter(x=>!seen.has(x.phone)).length;
 await batch.commit();
 res.set('Cache-Control','no-store');res.json({items:visible,suggestionsCount:unreadCount});
}));
router.post('/suggestions/seen',asyncRoute(async(req,res)=>{
 const mineRef=ownedUser(req),active=await mineRef.collection('activeSuggestions').get(),batch=db().batch();
 active.docs.forEach(d=>batch.set(mineRef.collection('seenSuggestions').doc(d.id),{phone:d.id,seenAt:ts()},{merge:true}));
 batch.set(mineRef,{suggestionsBaselineDone:true},{merge:true});await batch.commit();
 res.set('Cache-Control','no-store');res.json({ok:true,suggestionsCount:0});
}));
router.post('/suggestions/:id/dismiss',asyncRoute(async(req,res)=>{
 const target=normPhone(req.params.id);if(!target||target===phone(req))throw httpError(400,'Invalid suggestion account.');
 const mineRef=ownedUser(req),batch=db().batch();
 batch.set(mineRef.collection('dismissedSuggestions').doc(target),{phone:target,dismissedAt:ts()},{merge:true});
 batch.delete(mineRef.collection('activeSuggestions').doc(target));
 await batch.commit();
 res.set('Cache-Control','no-store');res.json({ok:true,dismissed:true});
}));
// Public profile repost and liked lists; liked posts respect the user's privacy setting.
router.get('/users/:id/reposts',asyncRoute(async(req,res)=>{
 const target=normPhone(req.params.id);if(!target)throw httpError(400,'Invalid NT profile.');const user=await db().collection('users').doc(target).get();if(!user.exists)throw httpError(404,'NT profile not found.');
 const privacy=String(user.data()?.repostsVisibility||'Everyone').toLowerCase();if(target!==phone(req)&&!['everyone','public'].includes(privacy))return res.json({items:[]});
 const ref=db().collection('users').doc(target).collection('repostedReels');let snap;try{snap=await ref.orderBy('repostedAt','desc').limit(200).get();}catch(_){snap=await ref.limit(200).get();}const items=[];
 for(const edge of snap.docs){const id=edge.data().reelId||edge.id,r=await db().collection('reels').doc(id).get();if(!r.exists)continue;const post=r.data()||{},postPrivacy=String(post.privacy||post.visibility||'public').toLowerCase().replace(/[ -]/g,'_');if(post.deleted||post.hidden===true||['private','only_me','only-me'].includes(postPrivacy)||!await visibleTo(phone(req),post,req.user.uid))continue;const authorName=String(post.authorName||post.creatorName||post.user||post.name||'NT User'),authorHandle=String(post.authorHandle||post.username||post.handle||'').replace(/^@/,'');items.push({id:r.id,...post,authorName,authorHandle,_repostedByMe:true,repostedByMe:true});}
 res.set('Cache-Control','no-store');res.json({items});
}));
router.get('/users/:id/interactions/:kind',asyncRoute(async(req,res)=>{
 const target=normPhone(req.params.id),kind=String(req.params.kind||'');if(!target)throw httpError(400,'Invalid NT profile.');if(kind!=='likedReels')throw httpError(400,'Unsupported public interaction list.');
 const user=await db().collection('users').doc(target).get();if(!user.exists)throw httpError(404,'NT profile not found.');const isSelf=target===phone(req),privacy=String(user.data()?.likedVideosVisibility||'Only Me').toLowerCase();if(!isSelf&&!['everyone','public'].includes(privacy))throw httpError(403,'This user keeps liked posts private.');
 const snap=await db().collection('users').doc(target).collection('likedReels').orderBy('likedAt','desc').limit(300).get().catch(()=>db().collection('users').doc(target).collection('likedReels').limit(300).get()),items=[];
 for(const edge of snap.docs){const id=edge.data().reelId||edge.id,r=await db().collection('reels').doc(id).get();if(r.exists&&!r.data()?.deleted&&await visibleTo(phone(req),r.data(),req.user.uid))items.push({id:r.id,...r.data(),_liked:true});}
 res.set('Cache-Control','no-store');res.json({items});
}));
router.get('/reel-state/:id',asyncRoute(async(req,res)=>{
 const id=clean(req.params.id,150),r=db().collection('reels').doc(id),phoneId=phone(req);
 const post=await r.get();if(!post.exists)throw httpError(404,'Post not found.');
 const [liked,saved,reposted]=await Promise.all([r.collection('likes').doc(phoneId).get(),r.collection('saves').doc(phoneId).get(),r.collection('reposts').doc(phoneId).get()]);
 const count=async name=>{const ref=r.collection(name);try{const result=await ref.count().get();return Math.max(0,Number(result.data()?.count||0));}catch(_){const result=await ref.get();return result.size;}};
 const [likesCount,commentsCount,sharesCount,savesCount,repostsCount,viewsCount]=await Promise.all(['likes','comments','shares','saves','reposts','views'].map(count));
 // Keep the Reel's denormalized counters aligned with its canonical interaction edges.
 await r.set({likesCount,commentsCount,sharesCount,savesCount,repostsCount,viewsCount},{merge:true});
 res.set('Cache-Control','no-store').json({liked:liked.exists,saved:saved.exists,reposted:reposted.exists,likesCount,commentsCount,sharesCount,savesCount,repostsCount,viewsCount});
}));
// Username availability and assignment are server-validated and indexed transactionally.
function validUsername(value){return /^[A-Za-z0-9_.]{3,30}$/.test(value);}
router.get('/username/check',asyncRoute(async(req,res)=>{
 const username=clean(req.query.username,30),key=username.toLowerCase();if(!validUsername(username))return res.json({available:false,valid:false});
 const idx=await db().collection('usernames').doc(key).get();if(idx.exists&&normPhone(idx.data()?.phone)!==phone(req))return res.json({available:false,valid:true});
 const users=await db().collection('users').limit(5000).get();const taken=users.docs.some(d=>d.id!==phone(req)&&String(d.data()?.username||d.data()?.userName||d.data()?.handle||'').replace(/^@/,'').toLowerCase()===key);
 res.set('Cache-Control','no-store');res.json({available:!taken,valid:true});
}));
router.put('/username',asyncRoute(async(req,res)=>{
 const username=clean(req.body.username,30),key=username.toLowerCase(),me=phone(req);if(!validUsername(username))throw httpError(400,'Username must be 3–30 letters, numbers, underscores or dots.');
 const userRef=db().collection('users').doc(me),indexRef=db().collection('usernames').doc(key);
 await db().runTransaction(async tx=>{
  const [idx,userSnap,users]=await Promise.all([tx.get(indexRef),tx.get(userRef),tx.get(db().collection('users').limit(5000))]);
  if(idx.exists&&normPhone(idx.data()?.phone)!==me)throw httpError(409,'That username is already taken.');
  const taken=users.docs.some(d=>d.id!==me&&String(d.data()?.username||d.data()?.userName||d.data()?.handle||'').replace(/^@/,'').toLowerCase()===key);
  if(taken)throw httpError(409,'That username is already taken.');
  const old=String(userSnap.data()?.username||userSnap.data()?.userName||userSnap.data()?.handle||'').replace(/^@/,'').toLowerCase();
  if(old&&old!==key){const oldRef=db().collection('usernames').doc(old),oldSnap=await tx.get(oldRef);if(oldSnap.exists&&normPhone(oldSnap.data()?.phone)===me)tx.delete(oldRef);}
  tx.set(indexRef,{phone:me,username,updatedAt:ts()},{merge:true});tx.set(userRef,{username,userName:username,handle:username,updatedAt:ts()},{merge:true});
 });
 res.set('Cache-Control','no-store');res.json({ok:true,username});
}));


// v15.3: profile-open maintenance. Runs automatically when the signed-in user opens
// their profile; removes interaction edges whose Reel no longer exists or is deleted.
router.post('/maintenance/cleanup-profile',asyncRoute(async(req,res)=>{
 const user=ownedUser(req),ownerPhone=phone(req),uid=String(req.user.uid||'');
 const kinds=['savedReels','likedReels','repostedReels'];let removedInteractions=0,brokenPostsRemoved=0,collectionItemsRemoved=0,legacyOwnSavesRemoved=0;
 const owned=await ownedReelsFor(ownerPhone,uid);const ownIds=new Set(owned.map(x=>String(x.id)));
 // Include hidden/deleted owner records as well, using the same identity-field variants as profile listing.
 const digits=String(ownerPhone).replace(/\D/g,'');const phoneValues=[...new Set([digits,digits.startsWith('27')?'0'+digits.slice(2):digits,digits.slice(-9),'+'+digits].filter(Boolean))];
 const phoneFields=['userId','userPhone','ownerPhone','authorId','ownerId','authorPhone','creatorPhone','phone','phoneNumber','creatorId','createdBy'];
 const uidFields=['uid','firebaseUid','authUid','authorUid','ownerUid'];const jobs=[];
 for(const field of phoneFields)for(const value of phoneValues)jobs.push(db().collection('reels').where(field,'==',value).limit(1000).get().catch(()=>({docs:[]})));
 if(uid)for(const field of uidFields.concat(['authorId','ownerId','userId','creatorId','createdBy']))jobs.push(db().collection('reels').where(field,'==',uid).limit(1000).get().catch(()=>({docs:[]})));
 const docs=new Map();for(const d of owned)docs.set(String(d.id),{id:String(d.id),ref:db().collection('reels').doc(String(d.id)),data:d});
 for(const page of await Promise.all(jobs))for(const d of page.docs){const data=d.data()||{};docs.set(d.id,{id:d.id,ref:d.ref,data});}
 const mediaCandidates=data=>{
  const values=[data.videoUrl,data.video_url,data.imageUrl,data.image_url,data.photoUrl,data.photo_url,data.mediaUrl,data.media_url,data.secure_url,data.media,data.url,data.video,data.image,data.fileUrl,data.fileURL,data.assetUrl,data.assetURL,data.downloadUrl,data.file?.secure_url,data.file?.url,data.media?.secure_url,data.media?.url,data.asset?.secure_url,data.asset?.url,data.upload?.secure_url,data.upload?.url];
  for(const key of ['images','mediaUrls','media_urls','photos','files','assets','attachments'])if(Array.isArray(data[key]))for(const v of data[key])values.push(typeof v==='string'?v:(v?.secure_url||v?.url||v?.mediaUrl||v?.videoUrl||v?.imageUrl||v?.fileUrl||''));
  return [...new Set(values.map(v=>typeof v==='string'?v.trim():'').filter(Boolean))];
 };
 const ownerMatches=data=>{
  const candidates=[data.userPhone,data.ownerPhone,data.authorPhone,data.phoneNumber,data.phone,data.userId,data.ownerId,data.authorId,data.creatorId,data.createdBy,data.uid,data.firebaseUid,data.authUid,data.authorUid,data.ownerUid].filter(v=>v!==undefined&&v!==null).map(String);
  const norm=v=>{let n=String(v||'').replace(/\D/g,'');if(n.startsWith('00'))n=n.slice(2);if(n.length===10&&n.startsWith('0'))n='27'+n.slice(1);if(n.length===9)n='27'+n;return n;};
  return candidates.some(v=>v===uid||(norm(v)&&norm(v)===norm(ownerPhone)));
 };
 const brokenIds=[];
 for(const row of docs.values()){
  const data=row.data||{};if(!ownerMatches(data))continue;
  const type=String(data.type||data.postType||data.mediaType||data.mediaKind||'').toLowerCase();
  const mime=String(data.mimeType||data.contentType||'').toLowerCase();const urls=mediaCandidates(data);
  const expectsMedia=['video','photo','image','carousel','template','reel'].includes(type)||mime.startsWith('video/')||mime.startsWith('image/')||urls.length>0;
  let reason='';
  if(expectsMedia&&!urls.length)reason='missing_media_reference';
  if(expectsMedia&&urls.length){
   const usable=urls.find(v=>/^https:\/\//i.test(v));
   if(!usable)reason='invalid_media_reference';
   else if(/res\.cloudinary\.com\//i.test(usable)){
    try{const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),9000);let response;try{response=await fetch(usable,{method:'HEAD',redirect:'follow',signal:controller.signal});if(response.status===405||response.status===501)response=await fetch(usable,{method:'GET',headers:{Range:'bytes=0-0'},redirect:'follow',signal:controller.signal});}finally{clearTimeout(timer);}if(response.status===404||response.status===410)reason='missing_cloudinary_asset';}
    catch(_){/* A timeout, CORS/network failure, or transient provider failure is never treated as proof of deletion. */}
   }
  }
  if(reason&&data.deleted!==true){await row.ref.set({deleted:true,hidden:true,deletedAt:ts(),cleanupReason:reason,updatedAt:ts()},{merge:true});brokenIds.push(row.id);brokenPostsRemoved++;}
 }
 // Remove orphan interaction records for every interaction type. Never remove original public posts here.
 const staleIds=new Set(brokenIds);
 for(const kind of kinds){const ref=user.collection(kind);let cursor=null;while(true){let q=ref.limit(350);if(cursor)q=q.startAfter(cursor);const snap=await q.get();if(snap.empty)break;cursor=snap.docs[snap.docs.length-1];const stale=[];for(const edge of snap.docs){const id=String(edge.data()?.reelId||edge.id||'').trim();if(!id){stale.push(edge.ref);continue;}const post=await db().collection('reels').doc(id).get();if(!post.exists||post.data()?.deleted===true||post.data()?.hidden===true)stale.push(edge.ref);else if(kind==='savedReels'&&ownIds.has(id)&&edge.data()?.source!=='explicit_reel_save') {stale.push(edge.ref);legacyOwnSavesRemoved++;}}
   for(let i=0;i<stale.length;i+=400){const batch=db().batch();stale.slice(i,i+400).forEach(r=>batch.delete(r));await batch.commit();removedInteractions+=stale.slice(i,i+400).length;}if(snap.size<350)break;}}
 if(brokenIds.length){
  const users=await db().collection('users').select().get();const refs=[];for(const u of users.docs)for(const id of brokenIds)for(const kind of kinds)refs.push(u.ref.collection(kind).doc(id));for(let i=0;i<refs.length;i+=400){const batch=db().batch();refs.slice(i,i+400).forEach(ref=>batch.delete(ref));await batch.commit();}
  for(const id of brokenIds){const rr=db().collection('reels').doc(id);for(const child of ['likes','saves','reposts']){const snap=await rr.collection(child).get();for(let i=0;i<snap.docs.length;i+=400){const batch=db().batch();snap.docs.slice(i,i+400).forEach(d=>batch.delete(d.ref));await batch.commit();}}}
 }
 // Collections remain independent from saves; remove only missing/deleted originals and recalculate each count.
 const collections=await user.collection('collections').limit(300).get();
 for(const col of collections.docs){const items=col.ref.collection('items');let cursor=null;while(true){let q=items.limit(350);if(cursor)q=q.startAfter(cursor);const page=await q.get();if(page.empty)break;cursor=page.docs[page.docs.length-1];const stale=[];for(const item of page.docs){const id=String(item.data()?.reelId||item.id||'');const post=id?await db().collection('reels').doc(id).get():null;if(!post?.exists||post.data()?.deleted===true||post.data()?.hidden===true)stale.push(item.ref);}for(let i=0;i<stale.length;i+=400){const batch=db().batch();stale.slice(i,i+400).forEach(r=>batch.delete(r));await batch.commit();collectionItemsRemoved+=stale.slice(i,i+400).length;}if(page.size<350)break;}const remain=await items.get();await col.ref.set({itemCount:remain.size,updatedAt:ts()},{merge:true});}
 res.set('Cache-Control','no-store').json({ok:true,brokenPostsRemoved,removedInteractions,legacyOwnSavesRemoved,collectionItemsRemoved,checkedOwnedPosts:docs.size,completedAt:new Date().toISOString()});
}));

module.exports=router;
