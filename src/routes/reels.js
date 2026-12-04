'use strict';
const express=require('express');
const crypto=require('crypto');
const https=require('https');
const {getDb,admin}=require('../lib/firebase');
const {httpError,asyncRoute,normPhone}=require('../lib/http');
const router=express.Router();
function cloudinaryDestroy(publicId,resourceType){return new Promise((resolve,reject)=>{
  const cloud=process.env.CLOUDINARY_CLOUD_NAME||'lryyirgk';const key=process.env.CLOUDINARY_API_KEY;const secret=process.env.CLOUDINARY_API_SECRET;
  if(!key||!secret)return reject(httpError(503,'Cloudinary deletion is not configured.'));
  const timestamp=Math.floor(Date.now()/1000);const signature=crypto.createHash('sha1').update(`public_id=${publicId}&timestamp=${timestamp}${secret}`).digest('hex');
  const body=new URLSearchParams({public_id:publicId,timestamp:String(timestamp),api_key:key,signature}).toString();const path=`/v1_1/${cloud}/${resourceType}/destroy`;
  const req=https.request({hostname:'api.cloudinary.com',path,method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','Content-Length':Buffer.byteLength(body)}},res=>{let text='';res.setEncoding('utf8');res.on('data',c=>text+=c);res.on('end',()=>{let json={};try{json=JSON.parse(text);}catch{}if(res.statusCode===200&&['ok','not found'].includes(json.result))resolve(json);else reject(httpError(502,`Cloudinary deletion failed: ${json.error?.message||text||res.statusCode}`));});});req.on('error',reject);req.write(body);req.end();
});}

router.post('/',asyncRoute(async(req,res)=>{
 const title=String(req.body.title||req.body.text||'').trim().slice(0,2200);
 const type=['video','photo','text','live'].includes(String(req.body.type))?String(req.body.type):'video';
 const privacyMap={'public':'public','followers':'followers','followers_only':'followers','friends':'friends','friends_only':'friends','private':'private','only_me':'private','only-me':'private'};
 const privacy=privacyMap[String(req.body.privacy||'public').toLowerCase()];if(!privacy)throw httpError(400,'Invalid privacy setting.');
 const media=String(req.body.media||req.body.secure_url||'');
 if((type==='video'||type==='photo')&&!media)throw httpError(400,'A Cloudinary secure_url is required for photo/video posts.');
 if(media){let u;try{u=new URL(media);}catch{throw httpError(400,'Invalid media URL.');}if(u.protocol!=='https:'||u.hostname!=='res.cloudinary.com'||!u.pathname.includes('/lryyirgk/'))throw httpError(400,'Media URL must belong to your configured Cloudinary cloud.');}
 const user=await getDb().collection('users').doc(req.user.phone).get();
 const data={type,title,text:title,media,privacy,userId:req.user.phone,userPhone:req.user.phone,user:String(user.data()?.name||req.user.phone),createdAt:admin.firestore.FieldValue.serverTimestamp(),likesCount:0,commentsCount:0,savesCount:0,sharesCount:0,giftsCount:0};
 if(req.body.cloudinaryPublicId)data.cloudinaryPublicId=String(req.body.cloudinaryPublicId).slice(0,500);
 if(type==='photo')data.imageUrl=media;if(type==='video')data.videoUrl=media;
 const ref=await getDb().collection('reels').add(data);console.log(`Reel saved to reels/${ref.id} by ${req.user.phone}, privacy=${privacy}`);res.status(201).json({id:ref.id,...data});
}));

router.delete('/:reelId',asyncRoute(async(req,res)=>{
 const ref=getDb().collection('reels').doc(req.params.reelId);const snap=await ref.get();if(!snap.exists)throw httpError(404,'Reel not found.');const data=snap.data();if(normPhone(data.userId||data.userPhone)!==req.user.phone)throw httpError(403,'You can only delete your own post.');
 const mediaUrl=String(data.media||data.videoUrl||data.imageUrl||'');const inferred=(()=>{try{const u=new URL(mediaUrl);if(u.hostname!=='res.cloudinary.com')return '';const m=u.pathname.match(/\/(?:image|video|raw)\/upload\/(?:v\d+\/)?(.+)$/);return m?m[1].replace(/\.[A-Za-z0-9]+$/,''):'';}catch{return '';}})();const publicId=String(data.cloudinaryPublicId||inferred);const resource=['image','video','raw'].includes(data.cloudinaryResourceType)?data.cloudinaryResourceType:(mediaUrl.includes('/image/upload/')?'image':data.type==='photo'?'image':'video');
 // Remove media first. If this fails, retain the Firestore post so it is not orphaned.
 if(publicId)await cloudinaryDestroy(publicId,resource);
 await ref.delete();res.json({ok:true,deletedId:req.params.reelId});
}));
module.exports=router;
