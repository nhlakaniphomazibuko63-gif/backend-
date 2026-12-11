'use strict';
const express=require('express');
const {getDb,admin}=require('../lib/firebase');
const {httpError,asyncRoute,normPhone}=require('../lib/http');
const router=express.Router();
const db=()=>getDb();
const phone=req=>req.user.phone;
const ts=()=>admin.firestore.FieldValue.serverTimestamp();
const clean=(v,n=300)=>String(v??'').trim().slice(0,n);

// Authenticated profile read/update. Firestore access stays on the Admin SDK;
// the phone identity comes only from the verified Firebase ID token.
// Authenticated profile-photo upload. The client sends image data to this backend;
// this route uploads it to Cloudinary and returns the canonical avatar_url.
router.post('/photo',asyncRoute(async(req,res)=>{
  const cloud=String(process.env.CLOUDINARY_CLOUD_NAME||'').trim();
  const preset=String(process.env.CLOUDINARY_UPLOAD_PRESET||'').trim();
  // Cloudinary is optional: missing configuration must not prevent API startup.
  if(!cloud||!preset)throw httpError(503,'Profile photo uploads are not configured. Set CLOUDINARY_CLOUD_NAME and CLOUDINARY_UPLOAD_PRESET in Render.','cloudinary_not_configured');
  const body=req.body||{},data=String(body.image_data||'');
  const match=data.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/i);
  if(!match)throw httpError(400,'A JPEG, PNG or WebP profile image is required.','invalid_profile_image');
  const bytes=Buffer.from(match[2],'base64');
  if(!bytes.length||bytes.length>700*1024)throw httpError(413,'Profile image must be 700 KB or smaller after compression.','profile_image_too_large');
  const form=new FormData();
  form.append('file',new Blob([bytes],{type:match[1]}),'nt-profile.'+({'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[match[1].toLowerCase()]));
  form.append('upload_preset',preset);
  form.append('folder','nt_profile_photos');
  let response;
  try{
    response=await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloud)}/image/upload`,{method:'POST',body:form});
  }catch(error){
    console.error('[NT profile photo] Cloudinary request failed:',error.message);
    throw httpError(502,'Could not reach the profile photo provider. Please try again.','profile_upload_unreachable');
  }
  const raw=await response.text();let result={};try{result=raw?JSON.parse(raw):{};}catch{}
  if(!response.ok||!result.secure_url){
    console.error('[NT profile photo] Cloudinary rejected upload:',response.status,result?.error?.message||'No secure_url');
    throw httpError(502,`Profile photo upload failed${response.status?` (provider HTTP ${response.status})`:''}. Check the Cloudinary upload preset.`,'profile_upload_failed');
  }
  const avatar_url=clean(result.secure_url,2000);
  res.set('Cache-Control','no-store');res.status(201).json({ok:true,avatar_url});
}));

router.get('/me',asyncRoute(async(req,res)=>{
  const ref=ownedUser(req);
  const snap=await ref.get();
  if(!snap.exists)throw httpError(404,'Your profile was not found.','profile_not_found');
  const d=snap.data()||{};
  res.set('Cache-Control','no-store');
  res.json({profile:{
    name:clean(d.name||d.displayName,80),
    username:clean(d.username,30).replace(/^@/,''),
    bio:clean(d.bio||d.about,500),
    about:clean(d.about||d.bio,500),
    link:clean(d.link||d.website,500),
    website:clean(d.website||d.link,500),
    avatar_url:clean(d.avatar_url,2000)
  }});
}));
router.put('/me',asyncRoute(async(req,res)=>{
  const ref=ownedUser(req);
  const snap=await ref.get();
  if(!snap.exists)throw httpError(404,'Your profile was not found.','profile_not_found');
  const body=req.body||{};
  const name=clean(body.name,80);
  const username=clean(body.username,30).replace(/^@/,'');
  const bio=clean(body.bio,500);
  const link=clean(body.link,500);
  if(!name)throw httpError(400,'Name is required.','invalid_profile');
  if(username&&!/^[a-zA-Z0-9._]{2,30}$/.test(username))throw httpError(400,'Username must be 2–30 characters using letters, numbers, dots or underscores.','invalid_username');
  for(const value of [link,clean(body.avatar_url,2000)]){
    if(value){let parsed;try{parsed=new URL(value);}catch{throw httpError(400,'Profile links must be valid URLs.','invalid_profile_url');}
      if(!['https:','http:'].includes(parsed.protocol))throw httpError(400,'Profile links must use HTTP or HTTPS.','invalid_profile_url');}
  }
  const patch={name,username,bio,about:bio,link,website:link,profileUpdatedAt:ts()};
  // Empty/omitted avatar_url means keep the existing image.
  const avatar_url=clean(body.avatar_url,2000);
  if(avatar_url){patch.avatar_url=avatar_url;}
  await ref.set(patch,{merge:true});
  const latest=await ref.get(),d=latest.data()||{};
  const profile={name:clean(d.name||d.displayName,80),username:clean(d.username,30).replace(/^@/,''),bio:clean(d.bio||d.about,500),about:clean(d.about||d.bio,500),link:clean(d.link||d.website,500),website:clean(d.website||d.link,500),avatar_url:clean(d.avatar_url,2000)};
  res.set('Cache-Control','no-store');
  res.json({ok:true,profile});
}));

async function visibleTo(viewer,reel,viewerUid=''){
 const owner=normPhone(reel.userId||reel.userPhone||reel.ownerPhone),ownerUid=String(reel.ownerId||reel.uid||'');
 if((viewerUid&&ownerUid&&viewerUid===ownerUid)||(owner&&viewer===owner))return true;
 const vis=String(reel.visibility||'').toLowerCase().replace(/[ -]/g,'_');if(vis==='only_me'||vis==='private')return false;
 const p=vis==='friends'?'friends':String(reel.privacy||'public').toLowerCase();if(p==='public')return true;if(['private','only_me','only-me'].includes(p))return false;if(['followers','followers_only'].includes(p))return (await db().collection('users').doc(owner).collection('followers').doc(viewer).get()).exists;if(['friends','friends_only'].includes(p)){const [a,b]=await Promise.all([db().collection('users').doc(viewer).collection('contacts').doc(owner).get(),db().collection('users').doc(owner).collection('contacts').doc(viewer).get()]);return a.exists&&b.exists;}return false;}
function ownedUser(req){return db().collection('users').doc(phone(req));}

// Read and update the signed-in user's own profile using the Firebase Admin SDK.
// Identity is derived exclusively from the verified Firebase token (req.user.phone).
router.get('/',asyncRoute(async(req,res)=>{
  const snap=await ownedUser(req).get();
  const d=snap.exists?(snap.data()||{}):{};
  res.set('Cache-Control','no-store');
  res.json({profile:{
    name:clean(d.name||d.displayName,80),
    username:clean(d.username,30).replace(/^@/,''),
    bio:clean(d.bio||d.about,500),about:clean(d.about||d.bio,500),
    link:clean(d.link||d.website,500),website:clean(d.website||d.link,500),
    photo:clean(d.photo||d.photoURL||d.avatar||d.profilePhoto,2000),
    photoURL:clean(d.photoURL||d.photo||d.avatar||d.profilePhoto,2000)
  }});
}));
router.put('/',asyncRoute(async(req,res)=>{
  const body=req.body||{},name=clean(body.name,80);
  if(!name)throw httpError(400,'Name is required.','invalid_profile');
  const bio=clean(body.bio,500),username=clean(body.username,30).replace(/^@/,''),link=clean(body.link||body.website,500),photo=clean(body.photo||body.photoURL,2000);
  if(username&&!/^[a-zA-Z0-9._]{2,30}$/.test(username))throw httpError(400,'Username must be 2–30 characters using letters, numbers, dots or underscores.','invalid_username');
  for(const value of [link,photo]){if(value){let parsed;try{parsed=new URL(value);}catch{throw httpError(400,'Profile links must be valid URLs.','invalid_profile_url');}if(!['https:','http:'].includes(parsed.protocol))throw httpError(400,'Profile links must use HTTP or HTTPS.','invalid_profile_url');}}
  const patch={name,bio,about:bio,profileUpdatedAt:ts()};
  if(Object.prototype.hasOwnProperty.call(body,'username'))patch.username=username;
  if(Object.prototype.hasOwnProperty.call(body,'link')||Object.prototype.hasOwnProperty.call(body,'website')){patch.link=link;patch.website=link;}
  // Empty/omitted photo means keep the existing profile picture.
  if(photo){patch.photo=photo;patch.photoURL=photo;}
  const ref=ownedUser(req);await ref.set(patch,{merge:true});
  const latest=await ref.get(),d=latest.data()||{};res.set('Cache-Control','no-store');
  res.json({ok:true,profile:{name:clean(d.name||d.displayName,80),username:clean(d.username,30).replace(/^@/,''),bio:clean(d.bio||d.about,500),about:clean(d.about||d.bio,500),link:clean(d.link||d.website,500),website:clean(d.website||d.link,500),photo:clean(d.photo||d.photoURL||d.avatar||d.profilePhoto,2000),photoURL:clean(d.photoURL||d.photo||d.avatar||d.profilePhoto,2000)}});
}));
// Drafts: every operation is scoped to the verified Firebase phone identity.
router.get('/drafts',asyncRoute(async(req,res)=>{const s=await ownedUser(req).collection('drafts').orderBy('updatedAt','desc').limit(200).get();res.json({items:s.docs.map(d=>({id:d.id,...d.data()}))});}));
router.post('/drafts',asyncRoute(async(req,res)=>{const data={...req.body};delete data.id;delete data.userPhone;delete data.ownerPhone;data.title=clean(data.title||data.text||data.caption,2200);data.updatedAt=ts();data.createdAt=ts();data.status='draft';data.ownerPhone=phone(req);const ref=await ownedUser(req).collection('drafts').add(data);res.status(201).json({id:ref.id,...data});}));
router.put('/drafts/:id',asyncRoute(async(req,res)=>{const ref=ownedUser(req).collection('drafts').doc(clean(req.params.id,150));const s=await ref.get();if(!s.exists)throw httpError(404,'Draft not found.');const data={...req.body};for(const k of ['id','ownerPhone','userPhone','createdAt','publishedReelId'])delete data[k];data.updatedAt=ts();await ref.set(data,{merge:true});res.json({ok:true,id:ref.id});}));
router.delete('/drafts/:id',asyncRoute(async(req,res)=>{const ref=ownedUser(req).collection('drafts').doc(clean(req.params.id,150));const s=await ref.get();if(!s.exists)throw httpError(404,'Draft not found.');await ref.delete();res.json({ok:true});}));
router.post('/drafts/:id/publish',asyncRoute(async(req,res)=>{const ref=ownedUser(req).collection('drafts').doc(clean(req.params.id,150));const s=await ref.get();if(!s.exists)throw httpError(404,'Draft not found.');const d=s.data();if(d.publishedReelId)return res.json({ok:true,reelId:d.publishedReelId,alreadyPublished:true});const type=['video','photo','text','reel','prompt','story'].includes(d.type)?d.type:'reel';const media=clean(d.media||d.secure_url||d.videoUrl||d.imageUrl,2000);const user=await ownedUser(req).get();const reel={...d,type,text:clean(d.text||d.title||d.caption,2200),title:clean(d.title||d.text||d.caption,2200),media,userId:phone(req),userPhone:phone(req),user:String(user.data()?.name||phone(req)),createdAt:ts(),likesCount:0,commentsCount:0,savesCount:0,sharesCount:0,repostsCount:0};for(const k of ['ownerPhone','status','updatedAt','draftId','publishedReelId','id'])delete reel[k];const r=db().collection('reels').doc();await db().runTransaction(async tx=>{const fresh=await tx.get(ref);if(!fresh.exists)throw httpError(404,'Draft not found.');if(fresh.data().publishedReelId)return;tx.create(r,reel);tx.set(ref,{status:'published',publishedReelId:r.id,publishedAt:ts(),updatedAt:ts()},{merge:true});});const latest=await ref.get();res.status(201).json({ok:true,reelId:latest.data().publishedReelId});}));
// Collections and nested item references.
router.get('/collections',asyncRoute(async(req,res)=>{const s=await ownedUser(req).collection('collections').orderBy('createdAt','desc').limit(200).get();res.json({items:s.docs.map(d=>({id:d.id,...d.data()}))});}));
router.post('/collections',asyncRoute(async(req,res)=>{const name=clean(req.body.name||req.body.title,80);if(!name)throw httpError(400,'Collection name is required.');const r=await ownedUser(req).collection('collections').add({name,ownerPhone:phone(req),createdAt:ts(),updatedAt:ts(),itemCount:0});res.status(201).json({id:r.id,name,itemCount:0});}));
router.get('/collections/:id/items',asyncRoute(async(req,res)=>{const col=ownedUser(req).collection('collections').doc(clean(req.params.id,150));const c=await col.get();if(!c.exists)throw httpError(404,'Collection not found.');const s=await col.collection('items').orderBy('createdAt','desc').limit(300).get();const items=[];for(const d of s.docs){const reelId=d.data().reelId||d.id,r=await db().collection('reels').doc(reelId).get();if(r.exists)items.push({id:r.id,...r.data()});}res.json({items});}));
router.post('/collections/:id/items',asyncRoute(async(req,res)=>{const reelId=clean(req.body.reelId,150);if(!reelId)throw httpError(400,'Reel ID required.');const col=ownedUser(req).collection('collections').doc(clean(req.params.id,150)),[c,r]=await Promise.all([col.get(),db().collection('reels').doc(reelId).get()]);if(!c.exists)throw httpError(404,'Collection not found.');if(!r.exists)throw httpError(404,'Reel not found.');if(!await visibleTo(phone(req),r.data()))throw httpError(403,'You cannot add this Reel.');const item=col.collection('items').doc(reelId);await db().runTransaction(async tx=>{const x=await tx.get(item);if(!x.exists){tx.create(item,{reelId,createdAt:ts()});tx.set(col,{itemCount:admin.firestore.FieldValue.increment(1),updatedAt:ts()},{merge:true});}});res.status(201).json({ok:true,reelId});}));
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
router.get('/interactions/:kind',asyncRoute(async(req,res)=>{const kind=String(req.params.kind);if(!['likedReels','savedReels','repostedReels'].includes(kind))throw httpError(400,'Invalid interaction list.');const s=await ownedUser(req).collection(kind).orderBy(kind==='repostedReels'?'repostedAt':kind==='likedReels'?'likedAt':'savedAt','desc').limit(300).get().catch(()=>ownedUser(req).collection(kind).limit(300).get());const out=[];for(const d of s.docs){const id=d.data().reelId||d.id,r=await db().collection('reels').doc(id).get();if(r.exists)out.push({id:r.id,...r.data()});}res.json({items:out});}));
// Reposts are atomically mirrored to both the Reel edge and the user's Profile list.
router.get('/reposts',asyncRoute(async(req,res)=>{const s=await ownedUser(req).collection('repostedReels').orderBy('repostedAt','desc').limit(200).get();const out=[];for(const d of s.docs){const id=d.data().reelId||d.id,r=await db().collection('reels').doc(id).get();if(r.exists)out.push({id:r.id,...r.data()});}res.json({items:out});}));
router.post('/reposts/:reelId',asyncRoute(async(req,res)=>{const id=clean(req.params.reelId,150),r=db().collection('reels').doc(id),u=ownedUser(req),edge=r.collection('reposts').doc(phone(req)),mine=u.collection('repostedReels').doc(id);const initial=await r.get();if(!initial.exists)throw httpError(404,'Reel not found.');if(!await visibleTo(phone(req),initial.data()))throw httpError(403,'You cannot repost this Reel.');let active=false;await db().runTransaction(async tx=>{const [rs,es]=await Promise.all([tx.get(r),tx.get(edge)]);if(!rs.exists)throw httpError(404,'Reel not found.');if(es.exists){tx.delete(edge);tx.delete(mine);tx.set(r,{repostsCount:admin.firestore.FieldValue.increment(-1)},{merge:true});}else{tx.create(edge,{userPhone:phone(req),createdAt:ts()});tx.set(mine,{reelId:id,repostedAt:ts()});tx.set(r,{repostsCount:admin.firestore.FieldValue.increment(1)},{merge:true});active=true;}});res.json({active});}));
router.delete('/reposts/:reelId',asyncRoute(async(req,res)=>{const id=clean(req.params.reelId,150),r=db().collection('reels').doc(id),edge=r.collection('reposts').doc(phone(req)),mine=ownedUser(req).collection('repostedReels').doc(id);await db().runTransaction(async tx=>{const [rs,es]=await Promise.all([tx.get(r),tx.get(edge)]);if(es.exists){tx.delete(edge);tx.delete(mine);if(rs.exists)tx.set(r,{repostsCount:admin.firestore.FieldValue.increment(-1)},{merge:true});}else tx.delete(mine);});res.json({ok:true,active:false});}));
module.exports=router;
