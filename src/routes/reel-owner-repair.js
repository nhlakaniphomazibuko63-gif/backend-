'use strict';
const express=require('express');
const {getDb,admin}=require('../lib/firebase');
const {httpError,asyncRoute,normPhone}=require('../lib/http');
const router=express.Router();
const A='27634557784'; // Account A: 0634557784
const B='27640439169'; // Account B: 0640439169
const allowed=new Set([A,B]);
const db=()=>getDb();
function requireOwner(req){if(req.user?.phone!==A||req.user?.claims?.owner!==true)throw httpError(403,'Only the verified NT owner account can run the Reel owner repair.','owner_only');}
function extractPhone(value){
 if(value===null||value===undefined)return '';
 if(typeof value==='object'){
  for(const k of ['phone','phoneNumber','uid','id','userId','authorId']){if(value[k]!==undefined){const p=extractPhone(value[k]);if(p)return p;}}
  return '';
 }
 let s=String(value).trim();if(s.startsWith('nt_'))s=s.slice(3);
 const p=normPhone(s);return allowed.has(p)?p:'';
}
// Only immutable/creator-oriented metadata is trusted as historical evidence.
// Current ownership fields (userId/userPhone/ownerPhone/ownerId) are deliberately excluded
// because those are the fields that may have been overwritten by the earlier account bug.
const PROVENANCE_FIELDS=['originalAuthorPhone','originalOwnerPhone','originalUserPhone','createdByPhone','creatorPhone','postedByPhone','uploadedByPhone','authorPhone','authorId','createdBy','creatorId','postedBy','uploadedBy','originalAuthorId'];
function classify(data){
 const found=[];
 for(const field of PROVENANCE_FIELDS){const p=extractPhone(data[field]);if(p)found.push({field,phone:p});}
 const text=[data.title,data.text,data.caption,data.description].filter(Boolean).join(' ');
 if(/uMQONDO/i.test(text))found.push({field:'title/text keyword uMQONDO (user-identified Account B content)',phone:B});
 const distinct=[...new Set(found.map(x=>x.phone))];
 if(distinct.length===1)return {status:'confident',ownerPhone:distinct[0],evidence:found};
 if(distinct.length>1)return {status:'conflict',ownerPhone:null,evidence:found};
 return {status:'unknown',ownerPhone:null,evidence:[]};
}
function summary(doc){const d=doc.data()||{},c=classify(d);return {reelId:doc.id,title:String(d.title||d.text||d.caption||'').slice(0,180),media:String(d.thumbnail||d.thumbnailUrl||d.coverUrl||d.media||d.videoUrl||d.imageUrl||'').slice(0,700),createdAt:d.createdAt?.toDate?.()?.toISOString?.()||d.createdAt||null,currentOwner:normPhone(d.userId||d.userPhone||d.ownerPhone)||String(d.userId||d.userPhone||d.ownerPhone||''),inferredOwner:c.ownerPhone,status:c.status,evidence:c.evidence};}
router.get('/reel-owner-repair/preview',asyncRoute(async(req,res)=>{
 requireOwner(req);
 const snap=await db().collection('reels').limit(2000).get();
 const items=snap.docs.map(summary);
 const counts={totalScanned:snap.size,confident:items.filter(x=>x.status==='confident').length,conflicts:items.filter(x=>x.status==='conflict').length,unknown:items.filter(x=>x.status==='unknown').length};
 res.set('Cache-Control','no-store').json({ok:true,accounts:{A,B},counts,items,warning:'No records were changed. Only explicit historical creator metadata is used for confident classification.'});
}));
router.post('/reel-owner-repair/apply',asyncRoute(async(req,res)=>{
 requireOwner(req);
 if(req.body?.confirm!=='REPAIR_REEL_OWNERS_NO_DELETE')throw httpError(400,'Confirmation phrase missing. No records changed.');
 const snap=await db().collection('reels').limit(2000).get();
 const manual=Array.isArray(req.body.assignments)?req.body.assignments:[];
 const manualMap=new Map();
 for(const item of manual){const id=String(item?.reelId||'').trim().slice(0,160),owner=normPhone(item?.ownerPhone);if(!id||!allowed.has(owner))throw httpError(400,'Each manual assignment must contain a Reel ID and one of the two exact account phone numbers.');manualMap.set(id,owner);}
 const writes=[];let moved=0,unchanged=0,unresolved=0;const results=[];
 for(const doc of snap.docs){const d=doc.data()||{},classification=classify(d);const target=manualMap.get(doc.id)||(req.body.applyConfident===true&&classification.status==='confident'?classification.ownerPhone:'');if(!target){if(classification.status!=='confident')unresolved++;continue;}
  const current=normPhone(d.userId||d.userPhone||d.ownerPhone);if(current===target){unchanged++;continue;}
  const profileSnap=await db().collection('users').doc(target).get();const profile=profileSnap.data()||{};
  const patch={userId:target,userPhone:target,ownerPhone:target,authorId:target,ownerId:`nt_${target}`,ownerRepairV1:{from:current||String(d.userId||d.userPhone||''),to:target,method:manualMap.has(doc.id)?'owner_manual_assignment':'historical_creator_metadata',repairedAt:admin.firestore.FieldValue.serverTimestamp(),repairedBy:req.user.phone}};
  if(profile.name)patch.user=String(profile.name);if(profile.username||profile.userName||profile.handle)patch.authorHandle=String(profile.username||profile.userName||profile.handle);if(profile.name)patch.authorName=String(profile.name);if(profile.photo||profile.photoURL)patch.userPhoto=String(profile.photo||profile.photoURL);
  writes.push({ref:doc.ref,patch});moved++;results.push({reelId:doc.id,from:current||null,to:target,method:manualMap.has(doc.id)?'manual':'historical_metadata'});
 }
 for(let i=0;i<writes.length;i+=400){const batch=db().batch();for(const w of writes.slice(i,i+400))batch.set(w.ref,w.patch,{merge:true});await batch.commit();}
 res.set('Cache-Control','no-store').json({ok:true,scanned:snap.size,moved,unchanged,unresolved,results,warning:'No Reel documents or media files were deleted. Unknown/conflicting records were left unchanged.'});
}));
module.exports=router;
