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
async function canViewerRead(viewer,item,viewerUid=''){
 const owner=normPhone(item.userId||item.userPhone||item.ownerPhone||'');
 const ownerUid=String(item.ownerId||item.uid||'');
 const isOwner=!!((viewerUid&&ownerUid&&viewerUid===ownerUid)||(owner&&owner===viewer));
 if(isOwner)return true;
 const visibility=String(item.visibility||'').toLowerCase().replace(/[ -]/g,'_');
 if(visibility==='only_me'||visibility==='private')return false;
 const privacy=visibility==='friends'?'friends':String(item.privacy||'public').toLowerCase();
 if(['public','everyone'].includes(privacy))return true;
 if(['private','only_me','only-me'].includes(privacy))return false;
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

// Authenticated, privacy-filtered feed. The browser never performs an unrestricted
// collection read against mixed-publicity Reels, which Firestore rules correctly deny.
router.get('/feed-v2',asyncRoute(async(req,res)=>{
 const viewer=req.user.phone,viewerUid=req.user.uid,limit=Math.min(40,Math.max(1,Number(req.query.limit)||24)),cursor=String(req.query.cursor||'').slice(0,160);
 let cursorSnap=null;if(cursor){cursorSnap=await db().collection('reels').doc(cursor).get();if(!cursorSnap.exists)cursorSnap=null;}
 const items=[];let last=null,hasMore=false,loops=0;
 while(items.length<limit&&loops++<8){let q=db().collection('reels').orderBy('createdAt','desc').limit(100);if(cursorSnap)q=q.startAfter(cursorSnap);const snap=await q.get();if(snap.empty)break;let filled=false;for(const doc of snap.docs){last=doc;const item=doc.data()||{};if(!item.deleted&&item.hidden!==true&&await canViewerRead(viewer,item,viewerUid)){const created=item.createdAt?.toDate?.().toISOString?.()||item.createdAt||null;items.push({id:doc.id,...item,createdAt:created});if(items.length>=limit){filled=true;break;}}}if(last)cursorSnap=last;if(filled){hasMore=true;break;}if(snap.size<100){hasMore=false;break;}hasMore=true;
 }
 // Legacy posts without createdAt are excluded by orderBy. If the first ordered
 // page is empty, make one bounded compatibility pass for those older records.
 if(!items.length&&!cursor){const legacy=await db().collection('reels').limit(500).get();for(const doc of legacy.docs){const item=doc.data()||{};if(item.createdAt||item.deleted||item.hidden===true||!await canViewerRead(viewer,item,viewerUid))continue;items.push({id:doc.id,...item,createdAt:null});if(items.length>=limit)break;}}
 res.set('Cache-Control','no-store');res.json({items,nextCursor:hasMore&&last?last.id:null});
}));

// Compatibility feed endpoint; privacy is filtered server-side before any post is returned.
router.get('/',asyncRoute(async(req,res)=>{
 const viewer=req.user.phone,viewerUid=req.user.uid,limit=Math.min(100,Math.max(1,Number(req.query.limit)||40));
 const snap=await db().collection('reels').orderBy('createdAt','desc').limit(500).get(),items=[];
 for(const doc of snap.docs){const item=doc.data()||{};if(item.deleted||item.hidden===true)continue;if(await canViewerRead(viewer,item,viewerUid))items.push({id:doc.id,...item});if(items.length>=limit)break;}
 res.set('Cache-Control','no-store');res.json({items});
}));
router.patch('/:reelId/visibility',asyncRoute(async(req,res)=>{
 const id=String(req.params.reelId||'').slice(0,160),ref=db().collection('reels').doc(id),snap=await ref.get();
 if(!snap.exists)throw httpError(404,'Reel not found.');
 const current=snap.data()||{},isOwner=(String(current.ownerId||'')===String(req.user.uid))||(normPhone(current.userId||current.userPhone||current.ownerPhone)===req.user.phone);
 if(!isOwner)throw httpError(403,'You can only change visibility of your own post.');
 const raw=String(req.body.visibility||'').toLowerCase().replace(/[ -]/g,'_');
 const map={public:{visibility:'public',privacy:'public'},friends:{visibility:'friends',privacy:'friends'},only_me:{visibility:'only_me',privacy:'private'}};
 if(!map[raw])throw httpError(400,'Visibility must be public, friends, or only_me.');
 const patch={...map[raw],ownerId:req.user.uid,ownerPhone:req.user.phone,updatedAt:admin.firestore.FieldValue.serverTimestamp()};
 for(const key of ['commentPermission','allowReuse','allowDownload','allowDuet'])if(Object.prototype.hasOwnProperty.call(req.body,key)){
  if(key==='commentPermission'){const v=String(req.body[key]).toLowerCase();if(!['everyone','friends','no one','no_one'].includes(v))throw httpError(400,'Invalid comment permission.');patch[key]=v==='no_one'?'No one':v==='no one'?'No one':v==='friends'?'Friends':'Everyone';}
  else patch[key]=!!req.body[key];
 }
 await ref.set(patch,{merge:true});res.set('Cache-Control','no-store');res.json({ok:true,id,post:{...current,...patch}});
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
 const visibility=privacy==='private'?'only_me':privacy.startsWith('friends')?'friends':'public';
  const data={type,title,text:title,media,privacy,visibility,ownerId:req.user.uid,ownerPhone:req.user.phone,excludedUserIds,userId:req.user.phone,userPhone:req.user.phone,user:String(user.data()?.name||req.user.phone),userPhoto:String(user.data()?.photo||user.data()?.photoURL||''),createdAt:admin.firestore.FieldValue.serverTimestamp(),likes:0,likesCount:0,commentsCount:0,savesCount:0,sharesCount:0,giftsCount:0,viewsCount:0,soundUses:req.body.soundId?1:0};
 if(type==='photo')data.imageUrl=media;if(type==='video')data.videoUrl=media;
 for(const key of ['contentType','mediaKind','cloudinaryPublicId','cloudinaryResourceType','originalFileName','sound','soundId','soundUrl','backgroundColor'])if(req.body[key]!==undefined)data[key]=String(req.body[key]).slice(0,1000);
 const ref=await db().collection('reels').add(data);console.log(`Reel saved to reels/${ref.id} by ${req.user.phone}, privacy=${privacy}`);res.status(201).json({id:ref.id,...data});
}));

router.delete('/:reelId',asyncRoute(async(req,res)=>{
 const ref=getDb().collection('reels').doc(req.params.reelId);const snap=await ref.get();if(!snap.exists)throw httpError(404,'Reel not found.');const data=snap.data();if(normPhone(data.userId||data.userPhone)!==req.user.phone)throw httpError(403,'You can only delete your own post.');
 const mediaUrl=String(data.media||data.videoUrl||data.imageUrl||'');const inferred=(()=>{try{const u=new URL(mediaUrl);if(u.hostname!=='res.cloudinary.com')return '';const m=u.pathname.match(/\/(?:image|video|raw)\/upload\/(?:v\d+\/)?(.+)$/);return m?m[1].replace(/\.[A-Za-z0-9]+$/,''):'';}catch{return '';}})();const publicId=String(data.cloudinaryPublicId||inferred);const resource=['image','video','raw'].includes(data.cloudinaryResourceType)?data.cloudinaryResourceType:(mediaUrl.includes('/image/upload/')?'image':data.type==='photo'?'image':'video');
 // Remove media first. If this fails, retain the Firestore post so it is not orphaned.
 if(publicId)await cloudinaryDestroy(publicId,resource);
 await ref.delete();res.json({ok:true,deletedId:req.params.reelId});
}));
module.exports=router;
