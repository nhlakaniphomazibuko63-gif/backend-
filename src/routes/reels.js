'use strict';
const express=require('express');
const crypto=require('crypto');
const https=require('https');
const {getDb,admin}=require('../lib/firebase');
const {httpError,asyncRoute,normPhone}=require('../lib/http');
const router=express.Router();
const db=()=>getDb();
const phoneVariants=value=>{const p=normPhone(value);if(!p)return[];const local=p.startsWith('27')?'0'+p.slice(2):p;return [...new Set([p,local,'+'+p])];};
async function hasEdge(owner,collection,person){
 const a=phoneVariants(owner),b=phoneVariants(person);
 for(const id of a){for(const peer of b){const snap=await db().collection('users').doc(id).collection(collection).doc(peer).get();if(snap.exists)return true;}}
 return false;
}
function reelOwnerMatches(item,viewerPhone,viewerUid){
 const canonical=v=>{
  let digits=String(v??'').replace(/\D/g,'');
  if(digits.startsWith('00'))digits=digits.slice(2);
  if(digits.length===10&&digits.startsWith('0'))digits='27'+digits.slice(1);
  if(digits.length===9)digits='27'+digits;
  return digits;
 };
 const viewer=canonical(viewerPhone);
 const explicitPhones=[item.authorPhone,item.ownerPhone,item.userPhone,item.phone,item.creatorPhone,item.phoneNumber,item.createdByPhone]
  .filter(v=>v!==undefined&&v!==null&&String(v).trim());
 const legacyIds=[item.authorId,item.ownerId,item.userId,item.creatorId,item.createdBy]
  .filter(v=>v!==undefined&&v!==null&&String(v).trim());
 const phoneLike=v=>{const n=String(v??'').replace(/\D/g,'');return n.length>=9&&n.length<=15;};
 const phoneCandidates=[...explicitPhones,...legacyIds.filter(phoneLike)];
 if(viewer&&phoneCandidates.some(v=>canonical(v)===viewer))return true;
 if(phoneCandidates.length)return false;
 const uidCandidates=[item.firebaseUid,item.authUid,item.authorUid,item.ownerUid,item.uid,item.authorId,item.ownerId,item.userId,item.creatorId,item.createdBy];
 return !!viewerUid&&uidCandidates.some(v=>String(v||'')===String(viewerUid));
}
async function canViewerRead(viewer,item,viewerUid=''){
 const ownerValue=item.userId||item.userPhone||item.authorId||item.ownerPhone||'';
 const owner=normPhone(ownerValue);
 const isOwner=reelOwnerMatches(item,viewer,viewerUid);
 if(isOwner)return true;
 const visibility=String(item.visibility||'').toLowerCase();
 if(['only_me','only-me','private'].includes(visibility))return false;
 if(!owner)return false;
 const privacy=String(item.privacy||'public').toLowerCase();
 if(['private','only_me','only-me'].includes(privacy))return false;
 if(['public','everyone'].includes(privacy))return true;
 if(privacy==='followers'||privacy==='followers_only')return hasEdge(owner,'followers',viewer);
 if(privacy==='contacts_only')return hasEdge(owner,'contacts',viewer);
 if(privacy==='contacts_except')return await hasEdge(owner,'contacts',viewer)&&!(item.excludedUserIds||[]).map(normPhone).includes(viewer);
 if(privacy==='friends'||privacy==='friends_only'||privacy==='friends_except'){
  const mutual=await hasEdge(owner,'contacts',viewer)&&await hasEdge(viewer,'contacts',owner);
  return mutual&&(privacy!=='friends_except'||!(item.excludedUserIds||[]).map(normPhone).includes(viewer));
 }
 return false;
}

function cloudinaryDestroy(publicId,resourceType){return new Promise((resolve,reject)=>{
  const cloud=process.env.CLOUDINARY_CLOUD_NAME||'lryyirgk';const key=process.env.CLOUDINARY_API_KEY;const secret=process.env.CLOUDINARY_API_SECRET;
  if(!key||!secret)return reject(httpError(503,'Cloudinary deletion is not configured.'));
  const timestamp=Math.floor(Date.now()/1000);const signature=crypto.createHash('sha1').update(`public_id=${publicId}&timestamp=${timestamp}${secret}`).digest('hex');
  const body=new URLSearchParams({public_id:publicId,timestamp:String(timestamp),api_key:key,signature}).toString();const path=`/v1_1/${cloud}/${resourceType}/destroy`;
  const req=https.request({hostname:'api.cloudinary.com',path,method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','Content-Length':Buffer.byteLength(body)}},res=>{let text='';res.setEncoding('utf8');res.on('data',c=>text+=c);res.on('end',()=>{let json={};try{json=JSON.parse(text);}catch{}if(res.statusCode===200&&['ok','not found'].includes(json.result))resolve(json);else reject(httpError(502,`Cloudinary deletion failed: ${json.error?.message||text||res.statusCode}`));});});req.on('error',reject);req.write(body);req.end();
});}


// Authenticated Cloudinary signature. Secrets remain exclusively in Render environment.
router.post('/upload-signature',asyncRoute(async(req,res)=>{
 const cloud=String(process.env.CLOUDINARY_CLOUD_NAME||'lryyirgk').trim();
 const apiKey=String(process.env.CLOUDINARY_API_KEY||'').trim();
 const secret=String(process.env.CLOUDINARY_API_SECRET||'').trim();
 if(!apiKey||!secret)throw httpError(503,'Media upload is temporarily unavailable.');
 const kind=String(req.body?.kind||'media').toLowerCase();
 if(!['media','chat','group','business','comment'].includes(kind))throw httpError(400,'Invalid upload type.');
 const timestamp=Math.floor(Date.now()/1000),folder='ntech_posts/'+kind;
 const params=`folder=${folder}&timestamp=${timestamp}`;
 const signature=crypto.createHash('sha1').update(params+secret).digest('hex');
 res.set('Cache-Control','no-store').json({cloudName:cloud,apiKey,timestamp,folder,signature,resourceType:'auto'});
}));

// Save/unsave is a single authenticated toggle, mirrored to the user's savedReels list.
// Authenticated, privacy-filtered feed. The browser never performs an unrestricted
// collection read against mixed-publicity Reels, which Firestore rules correctly deny.
router.get('/feed-v2',asyncRoute(async(req,res)=>{
 const viewer=req.user.phone,limit=Math.min(40,Math.max(1,Number(req.query.limit)||24)),cursor=String(req.query.cursor||'').slice(0,160);
 let cursorSnap=null;if(cursor){cursorSnap=await db().collection('reels').doc(cursor).get();if(!cursorSnap.exists)cursorSnap=null;}
 const items=[];let last=null,hasMore=false,loops=0;
 while(items.length<limit&&loops++<8){let q=db().collection('reels').orderBy('createdAt','desc').limit(100);if(cursorSnap)q=q.startAfter(cursorSnap);const snap=await q.get();if(snap.empty)break;let filled=false;for(const doc of snap.docs){last=doc;const item=doc.data()||{};if(!item.deleted&&item.hidden!==true&&await canViewerRead(viewer,item,req.user.uid)){const created=item.createdAt?.toDate?.().toISOString?.()||item.createdAt||null;let output={id:doc.id,...item,createdAt:created};if(!reelOwnerMatches(item,viewer,req.user.uid))delete output.creatorSelarEmail;if(item.boostedUntil)output.boostedUntil=item.boostedUntil?.toDate?.().toISOString?.()||item.boostedUntil;if(item.lockedVideo===true&&!reelOwnerMatches(item,viewer,req.user.uid)){const unlockId=crypto.createHash('sha256').update(`${doc.id}:${normPhone(viewer)}`).digest('hex');const unlock=await db().collection('reelVideoUnlocks').doc(unlockId).get();if(!(unlock.exists&&unlock.data()?.status==='verified')){output={...output,locked:true,lockedVideo:true,unlockPriceRand:Number(item.lockedVideoPriceCents||0)/100,media:'',videoUrl:'',imageUrl:'',photoUrl:'',mediaUrl:'',secure_url:'',url:'',video:'',image:'',images:[]};}else{output.unlocked=true;output.unlockPriceRand=Number(item.lockedVideoPriceCents||0)/100;}}items.push(output);if(items.length>=limit){filled=true;break;}}}if(last)cursorSnap=last;if(filled){hasMore=true;break;}if(snap.size<100){hasMore=false;break;}hasMore=true;
 }
 // Repost feed entries reuse the original Reel document and its interaction counters.
 // A bounded read (viewer + up to 25 followed accounts, 5 recent reposts each) keeps
 // the feed responsive while making reposts visible to the reposter and their followers.
 try{
  const followingSnap=await db().collection('users').doc(viewer).collection('following').limit(25).get();
  const people=[{phone:viewer},...followingSnap.docs.map(d=>({phone:d.id}))];
  const repostSets=await Promise.all(people.map(async person=>{
   const userSnap=await db().collection('users').doc(person.phone).get().catch(()=>null),userData=userSnap?.data()||{};
   const edges=await db().collection('users').doc(person.phone).collection('repostedReels').orderBy('repostedAt','desc').limit(5).get().catch(()=>({docs:[]}));
   return {phone:person.phone,name:String(userData.name||userData.displayName||userData.username||person.phone),edges:edges.docs};
  }));
  const repostEntries=[];
  for(const person of repostSets)for(const edge of person.edges){
   const reelId=String(edge.data()?.reelId||edge.id);if(!reelId)continue;
   const postSnap=await db().collection('reels').doc(reelId).get();if(!postSnap.exists)continue;
   const post=postSnap.data()||{};if(post.deleted||post.hidden===true||!await canViewerRead(viewer,post,req.user.uid))continue;
   const repostedAt=edge.data()?.repostedAt||edge.data()?.createdAt||post.createdAt;
   repostEntries.push({id:postSnap.id,...post,createdAt:repostedAt?.toDate?.().toISOString?.()||repostedAt||null,originalCreatedAt:post.createdAt?.toDate?.().toISOString?.()||post.createdAt||null,feedEntryType:'repost',feedEntryId:'repost_'+person.phone+'_'+postSnap.id,repostedByPhone:person.phone,repostedByName:person.name,_repostedByMe:person.phone===viewer});
  }
  const seenReposts=new Set();for(const entry of repostEntries){if(seenReposts.has(entry.feedEntryId))continue;seenReposts.add(entry.feedEntryId);items.unshift(entry);}
 }catch(err){console.warn('[reels feed] repost entries unavailable:',err.message);}
 // Legacy posts without createdAt are excluded by orderBy. If the first ordered
 // page is empty, make one bounded compatibility pass for those older records.
 if(!items.length&&!cursor){const legacy=await db().collection('reels').limit(500).get();for(const doc of legacy.docs){const item=doc.data()||{};if(item.createdAt||item.deleted||item.hidden===true||!await canViewerRead(viewer,item,req.user.uid))continue;items.push({id:doc.id,...item,createdAt:null});if(items.length>=limit)break;}}
 items.sort((a,b)=>{const active=x=>x.boosted===true&&((x.boostedUntil?.toMillis?.()||Date.parse(x.boostedUntil||0))>Date.now());return Number(active(b))-Number(active(a));});res.set('Cache-Control','no-store');res.json({items,nextCursor:hasMore&&last?last.id:null});
}));

router.post('/',asyncRoute(async(req,res)=>{
 const title=String(req.body.title||req.body.text||'').trim().slice(0,2200);
 const requested=String(req.body.type||'video').toLowerCase();
 const type=({reel:'video',image:'photo',photo:'photo',video:'video',text:'text',live:'live'})[requested];
 if(!type)throw httpError(400,'Unsupported Reel type.');
 const privacyMap={'public':'public','followers':'followers','followers_only':'followers','friends':'friends','friends_only':'friends','friends_except':'friends_except','contacts_only':'contacts_only','contacts_except':'contacts_except','private':'private','only_me':'private','only-me':'private'};
 const privacy=privacyMap[String(req.body.privacy||'public').toLowerCase()];if(!privacy)throw httpError(400,'Invalid privacy setting.');
 const media=String(req.body.media||req.body.secure_url||req.body.imageUrl||req.body.videoUrl||'');
 if((type==='video'||type==='photo')&&!media)throw httpError(400,'A Cloudinary secure_url is required for photo/video posts.');
 if(media){let u;try{u=new URL(media);}catch{throw httpError(400,'Invalid media URL.');}if(u.protocol!=='https:'||u.hostname!=='res.cloudinary.com'||!u.pathname.includes('/lryyirgk/'))throw httpError(400,'Media URL must belong to your configured Cloudinary cloud.');}
 const excludedUserIds=[...new Set((Array.isArray(req.body.excludedUserIds)?req.body.excludedUserIds:[]).map(normPhone).filter(Boolean))].slice(0,200);
 const user=await db().collection('users').doc(req.user.phone).get();
 const lockedVideo=req.body.lockedVideo===true;const lockedPrice=Number(req.body.lockedVideoPriceRand||49);const creatorSelarEmail=String(req.body.creatorSelarEmail||'').trim().toLowerCase();if(lockedVideo&&(!['video'].includes(type)||!Number.isInteger(lockedPrice)||lockedPrice<10||lockedPrice>500||!/^\S+@\S+\.\S+$/.test(creatorSelarEmail)))throw httpError(400,'Locked videos must be video posts priced R10–R500 with a valid creator Selar email.');
 const data={type,title,text:title,media,privacy,excludedUserIds,userId:req.user.phone,userPhone:req.user.phone,user:String(user.data()?.name||req.user.phone),userPhoto:String(user.data()?.photo||user.data()?.photoURL||''),createdAt:admin.firestore.FieldValue.serverTimestamp(),likes:0,likesCount:0,commentsCount:0,savesCount:0,sharesCount:0,giftsCount:0,viewsCount:0,soundUses:req.body.soundId?1:0,...(lockedVideo?{lockedVideo:true,lockedVideoPriceCents:lockedPrice*100,lockedVideoOwnerPhone:req.user.phone}:{})};
 if(type==='photo')data.imageUrl=media;if(type==='video')data.videoUrl=media;
 for(const key of ['contentType','mediaKind','cloudinaryPublicId','cloudinaryResourceType','originalFileName','sound','soundId','soundUrl','backgroundColor'])if(req.body[key]!==undefined)data[key]=String(req.body[key]).slice(0,1000);
 const ref=db().collection('reels').doc(),batch=db().batch();batch.set(ref,data);if(lockedVideo)batch.set(db().collection('users').doc(req.user.phone).collection('lockedVideoSettings').doc(ref.id),{reelId:ref.id,creatorPhone:req.user.phone,creatorSelarEmail,priceRand:lockedPrice,createdAt:admin.firestore.FieldValue.serverTimestamp()});await batch.commit();console.log(`Reel saved to reels/${ref.id} by ${req.user.phone}, privacy=${privacy}`);res.status(201).json({id:ref.id,...data});
}));

router.patch('/:reelId/visibility',asyncRoute(async(req,res)=>{
 const visibility=String(req.body.visibility||'').toLowerCase();
 const allowed=['public','followers','friends','only_me','only-me','private'];
 if(!allowed.includes(visibility))throw httpError(400,'Invalid visibility setting.');
 const ref=db().collection('reels').doc(String(req.params.reelId));
 const snap=await ref.get();if(!snap.exists)throw httpError(404,'Reel not found.');
 const post=snap.data()||{};
 if(!reelOwnerMatches(post,req.user.phone,req.user.uid)){
  console.warn('[ONLY-ME] Visibility update denied; post owner fields:',JSON.stringify({id:snap.id,ownerId:post.ownerId,userId:post.userId,authorId:post.authorId,userPhone:post.userPhone,ownerPhone:post.ownerPhone,viewerUid:req.user.uid,viewerPhone:req.user.phone}));
  throw httpError(403,'You can only change visibility of your own post.');
 }
 const privateMode=['only_me','only-me','private'].includes(visibility);
 const update={visibility:privateMode?'only_me':visibility,privacy:privateMode?'private':visibility==='public'?'public':visibility,ownerId:post.ownerId||req.user.uid,updatedAt:admin.firestore.FieldValue.serverTimestamp()};
 await ref.set(update,{merge:true});
 const saved=await ref.get();const savedData=saved.data()||{};
 console.log('[ONLY-ME] Visibility saved:',JSON.stringify({id:saved.id,visibility:savedData.visibility,privacy:savedData.privacy,ownerId:savedData.ownerId,userId:savedData.userId,authorId:savedData.authorId}));
 res.set('Cache-Control','no-store').json({ok:true,id:saved.id,visibility:savedData.visibility,privacy:savedData.privacy});
}));

router.patch('/:reelId/profile-settings',asyncRoute(async(req,res)=>{
 const id=String(req.params.reelId||'');if(!id)throw httpError(400,'Reel ID is required.');
 const ref=db().collection('reels').doc(id),snap=await ref.get();if(!snap.exists)throw httpError(404,'Reel not found.');
 const post=snap.data()||{};if(!reelOwnerMatches(post,req.user.phone,req.user.uid))throw httpError(403,'You can only change your own post.');
 const patch={updatedAt:admin.firestore.FieldValue.serverTimestamp()};
 if(Object.prototype.hasOwnProperty.call(req.body||{},'pinned'))patch.pinned=req.body.pinned===true;
 if(Object.prototype.hasOwnProperty.call(req.body||{},'privacy')){const v=String(req.body.privacy||'').toLowerCase();if(!['public','private','only_me','followers','friends'].includes(v))throw httpError(400,'Invalid post privacy.');patch.privacy=['private','only_me'].includes(v)?'private':v;patch.visibility=['private','only_me'].includes(v)?'only_me':v;}
 if(Object.keys(patch).length===1)throw httpError(400,'No post settings were supplied.');await ref.set(patch,{merge:true});res.set('Cache-Control','no-store').json({ok:true,id,pinned:patch.pinned,privacy:patch.privacy,visibility:patch.visibility});
}));

router.patch('/:reelId',asyncRoute(async(req,res)=>{
 const reelId=String(req.params.reelId||'');if(!reelId)throw httpError(400,'Reel ID is required.');
 const ref=getDb().collection('reels').doc(reelId),snap=await ref.get();if(!snap.exists)throw httpError(404,'Reel not found.');
 const data=snap.data()||{};if(!reelOwnerMatches(data,req.user.phone,req.user.uid))throw httpError(403,'You can only edit your own post.');
 const caption=String(req.body.caption??req.body.title??req.body.text??'').trim().slice(0,2200);if(!caption)throw httpError(400,'Caption cannot be empty.');
 await ref.set({title:caption,text:caption,caption,updatedAt:admin.firestore.FieldValue.serverTimestamp()},{merge:true});
 res.set('Cache-Control','no-store').json({ok:true,id:reelId,caption});
}));

router.delete('/:reelId',asyncRoute(async(req,res)=>{
 const reelId=String(req.params.reelId||'');if(!reelId)throw httpError(400,'Reel ID is required.');
 const ref=getDb().collection('reels').doc(reelId);const snap=await ref.get();if(!snap.exists)throw httpError(404,'Reel not found.');const data=snap.data()||{};
 if(!reelOwnerMatches(data,req.user.phone,req.user.uid))throw httpError(403,'You can only delete a Reel belonging to your signed-in phone account.');
 const mediaUrl=String(data.media||data.videoUrl||data.imageUrl||'');const inferred=(()=>{try{const u=new URL(mediaUrl);if(u.hostname!=='res.cloudinary.com')return '';const m=u.pathname.match(/\/(?:image|video|raw)\/upload\/(?:v\d+\/)?(.+)$/);return m?m[1].replace(/\.[A-Za-z0-9]+$/,''):'';}catch{return '';}})();const publicId=String(data.cloudinaryPublicId||inferred);const resource=['image','video','raw'].includes(data.cloudinaryResourceType)?data.cloudinaryResourceType:(mediaUrl.includes('/image/upload/')?'image':data.type==='photo'?'image':'video');
 // Remove media first. If this fails, retain the Firestore post so it is not orphaned.
 if(publicId)await cloudinaryDestroy(publicId,resource);
 // Clean user-level analytics/interactions that are stored outside the Reel tree.
 // Firestore recursiveDelete removes every nested likes/comments/views/reactions
 // collection under this Reel, including comment likes and replies.
 async function deleteQueryPages(query){
  while(true){const page=await query.limit(400).get();if(page.empty)break;const batch=db().batch();page.docs.forEach(doc=>batch.delete(doc.ref));await batch.commit();if(page.size<400)break;query=query.startAfter(page.docs[page.docs.length-1]);}
 }
 for(const collection of ['reelInteractions','likedReels','savedReels','repostedReels','reelAnalytics','postAnalytics','reelViews','postViews']){
  try{await deleteQueryPages(db().collectionGroup(collection).where('reelId','==',reelId));}catch(err){try{await deleteQueryPages(db().collectionGroup(collection).where('postId','==',reelId));}catch(inner){console.warn('[reel-delete] Could not clean collectionGroup',collection,inner.message);}}
 }
 for(const collection of ['notifications','userNotifications']){
  try{await deleteQueryPages(db().collection(collection).where('reelId','==',reelId));}catch(err){console.warn('[reel-delete] Notification cleanup skipped for',collection,err.message);}
 }
 // Interaction documents are keyed by the Reel ID (not all legacy records
 // contain a reelId field), so remove those user-level edges explicitly.
 try{
  const users=await db().collection('users').select().get();
  for(let i=0;i<users.docs.length;i+=400){
   const batch=db().batch();
   for(const userDoc of users.docs.slice(i,i+400)){
    for(const collection of ['likedReels','savedReels','repostedReels'])batch.delete(userDoc.ref.collection(collection).doc(reelId));
   }
   await batch.commit();
  }
 }catch(err){console.warn('[reel-delete] User interaction cleanup skipped:',err.message);}
 // Remove collection references and keep collection item counts in sync.
 try{
  const refs=await db().collectionGroup('items').where('reelId','==',reelId).get();
  const counts=new Map();
  for(const itemDoc of refs.docs){const parent=itemDoc.ref.parent.parent;if(parent)counts.set(parent.path,{ref:parent,count:(counts.get(parent.path)?.count||0)+1});}
  for(let i=0;i<refs.docs.length;i+=400){const batch=db().batch();refs.docs.slice(i,i+400).forEach(d=>batch.delete(d.ref));await batch.commit();}
  for(const {ref,count} of counts.values())await ref.set({itemCount:admin.firestore.FieldValue.increment(-count),updatedAt:admin.firestore.FieldValue.serverTimestamp()},{merge:true});
 }catch(err){console.warn('[reel-delete] Collection reference cleanup skipped:',err.message);}
 // Also remove legacy collection-item documents whose document ID is the Reel ID
 // but which predate the explicit reelId field.
 try{
  const userDocs=await db().collection('users').select().get();
  for(const userDoc of userDocs.docs){
   const cols=await userDoc.ref.collection('collections').get();
   for(const col of cols.docs){
    const itemsRef=col.ref.collection('items'),items=await itemsRef.get();
    const matches=items.docs.filter(d=>d.id===reelId||String(d.data()?.reelId||'')===reelId);
    if(matches.length){
     for(let i=0;i<matches.length;i+=400){const batch=db().batch();matches.slice(i,i+400).forEach(d=>batch.delete(d.ref));await batch.commit();}
     await col.ref.set({itemCount:Math.max(0,items.size-matches.length),updatedAt:admin.firestore.FieldValue.serverTimestamp()},{merge:true});
    }
   }
  }
 }catch(err){console.warn('[reel-delete] Legacy collection cleanup skipped:',err.message);}
 if(typeof db().recursiveDelete==='function')await db().recursiveDelete(ref);
 else {
  // Fallback for older Admin SDKs: remove known nested engagement trees in pages.
  for(const child of ['likes','comments','views','reactions','saves','shares','gifts']){
   const sub=ref.collection(child);const docs=await sub.get();for(const doc of docs.docs){if(typeof db().recursiveDelete==='function')await db().recursiveDelete(doc.ref);else await doc.ref.delete();}
  }
  await ref.delete();
 }
 res.set('Cache-Control','no-store').json({ok:true,deletedId:reelId,deleted:true,cascadeDeleted:true});
}));
module.exports=router;
