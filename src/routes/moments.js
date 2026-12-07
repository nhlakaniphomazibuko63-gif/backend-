'use strict';
const express=require('express');
const {getDb,admin}=require('../lib/firebase');
const {httpError,asyncRoute,normPhone}=require('../lib/http');
const router=express.Router();
const db=()=>getDb();
const clean=(v,n=1000)=>String(v??'').trim().slice(0,n);
const stamp=()=>admin.firestore.FieldValue.serverTimestamp();
const tsNow=()=>admin.firestore.Timestamp.now();
function variants(value){const p=normPhone(value);if(!p)return[];const local=p.startsWith('27')?'0'+p.slice(2):p;return [...new Set([p,local,'+'+p])];}
async function edgeExists(owner,collection,person){const refs=variants(person).map(v=>db().collection('users').doc(owner).collection(collection).doc(v).get());return (await Promise.all(refs)).some(s=>s.exists);}
async function isContact(owner,person){return edgeExists(owner,'contacts',person);}
async function canView(viewer,m){const owner=normPhone(m.userId);if(!owner)return false;if(viewer===owner)return true;const privacy=String(m.privacy||'contacts').toLowerCase();if(privacy==='only_me'||privacy==='only-me')return false;if(privacy==='only_share_with')return (m.allowedUserIds||[]).map(normPhone).includes(viewer);const contact=await isContact(owner,viewer);if(privacy==='contacts')return contact;if(privacy==='contacts_except')return contact&&!(m.excludedUserIds||[]).map(normPhone).includes(viewer);return false;}
async function activeMoment(id){const ref=db().collection('moments').doc(clean(id,150)),snap=await ref.get();if(!snap.exists)throw httpError(404,'Moment not found.');const m=snap.data()||{};if(!m.expiresAt||m.expiresAt.toMillis()<=Date.now())throw httpError(410,'This Moment has expired.');return {ref,m};}
async function profile(phone){for(const id of variants(phone)){const s=await db().collection('users').doc(id).get();if(s.exists)return s.data()||{};}return {};}
async function contactLabel(viewer,owner){for(const id of variants(owner)){const s=await db().collection('users').doc(viewer).collection('contacts').doc(id).get();if(s.exists&&s.data()?.name)return String(s.data().name);}return '';}
router.get('/contacts',asyncRoute(async(req,res)=>{const s=await db().collection('users').doc(req.user.phone).collection('contacts').limit(500).get();res.json({items:s.docs.map(d=>({id:d.id,phone:normPhone(d.id),name:String(d.data().name||d.id)}))});}));
router.post('/contacts/sync',asyncRoute(async(req,res)=>{const rows=Array.isArray(req.body.contacts)?req.body.contacts:[];if(rows.length>500)throw httpError(400,'You can sync up to 500 contacts at a time.');const batch=db().batch();let count=0;for(const row of rows){const phone=normPhone(row.phone);if(!phone||phone===req.user.phone)continue;const ref=db().collection('users').doc(req.user.phone).collection('contacts').doc(phone);batch.set(ref,{phone,name:clean(row.name,100)||phone,updatedAt:stamp()},{merge:true});count++;}if(count)await batch.commit();res.json({ok:true,synced:count});}));
router.get('/',asyncRoute(async(req,res)=>{
 const viewer=req.user.phone,scope=String(req.query.scope||'recent'),q=clean(req.query.q,80).toLowerCase();
 const mutedSnap=await db().collection('users').doc(viewer).collection('mutedMoments').get();const muted=new Set(mutedSnap.docs.map(d=>normPhone(d.id)));
 const snap=await db().collection('moments').orderBy('createdAt','desc').limit(500).get();
 const rows=[],labels=new Map();
 for(const doc of snap.docs){const m=doc.data()||{},owner=normPhone(m.userId);if(!owner||!m.expiresAt||m.expiresAt.toMillis()<=Date.now())continue;
  const mine=owner===viewer;if(scope==='mine'&&!mine)continue;if(scope==='muted'&&(!muted.has(owner)||mine))continue;if(scope==='recent'&&(mine||muted.has(owner)))continue;
  if(!await canView(viewer,m))continue;
  const [u,view]=await Promise.all([profile(owner),doc.ref.collection('views').doc(viewer).get()]);
  let alias=labels.get(owner);if(alias===undefined){alias=await contactLabel(viewer,owner);labels.set(owner,alias||'');}const name=String(alias||m.username||u.username||u.name||owner),text=String(m.text||m.caption||'');
  if(q&&!name.toLowerCase().includes(q)&&!text.toLowerCase().includes(q))continue;
  rows.push({id:doc.id,...m,createdAt:m.createdAt?.toDate?.().toISOString()||null,expiresAt:m.expiresAt?.toDate?.().toISOString()||null,userId:owner,username:name,avatar:String(m.avatar||u.photo||u.photoURL||''),viewed:view.exists});
 }
 res.set('Cache-Control','no-store');res.json({items:rows,muted:[...muted]});
}));
router.get('/rings',asyncRoute(async(req,res)=>{
 const viewer=req.user.phone,snap=await db().collection('moments').orderBy('createdAt','desc').limit(500).get(),groups={};
 for(const doc of snap.docs){const m=doc.data()||{},owner=normPhone(m.userId);if(!owner||!m.expiresAt||m.expiresAt.toMillis()<=Date.now()||!await canView(viewer,m))continue;
  const [muted,view]=await Promise.all([db().collection('users').doc(viewer).collection('mutedMoments').doc(owner).get(),doc.ref.collection('views').doc(viewer).get()]);if(muted.exists&&owner!==viewer)continue;
  if(!groups[owner])groups[owner]={count:0,viewed:0,latestAt:null,segments:[]};groups[owner].count++;if(view.exists)groups[owner].viewed++;groups[owner].segments.push({id:doc.id,viewed:view.exists,createdAt:m.createdAt?.toDate?.().toISOString()||null});if(!groups[owner].latestAt)groups[owner].latestAt=m.createdAt?.toDate?.().toISOString()||null;
 }
 res.set('Cache-Control','no-store');res.json({rings:groups});
}));
router.post('/',asyncRoute(async(req,res)=>{
 const userId=req.user.phone,type=String(req.body.type||'text');if(!['text','image','video'].includes(type))throw httpError(400,'Moment type must be text, image or video.');
 const text=clean(req.body.text,700),caption=clean(req.body.caption,300),mediaUrl=clean(req.body.mediaUrl,2000),backgroundColor=/^#[0-9a-f]{6}$/i.test(String(req.body.backgroundColor||''))?String(req.body.backgroundColor):'#2563eb';
 if(type==='text'&&!text)throw httpError(400,'Write something before posting.');if(type!=='text'){let u;try{u=new URL(mediaUrl);}catch{throw httpError(400,'Upload your photo or video before posting.');}if(u.protocol!=='https:')throw httpError(400,'Moment media must use HTTPS.');}
 const privacy=['contacts','contacts_except','only_share_with','only_me'].includes(String(req.body.privacy))?String(req.body.privacy):'contacts';
 const allowedUserIds=[...new Set((Array.isArray(req.body.allowedUserIds)?req.body.allowedUserIds:[]).map(normPhone).filter(Boolean))].slice(0,200);
 const excludedUserIds=[...new Set((Array.isArray(req.body.excludedUserIds)?req.body.excludedUserIds:[]).map(normPhone).filter(Boolean))].slice(0,200);
 if(privacy==='only_share_with'&&!allowedUserIds.length)throw httpError(400,'Choose at least one person for Only Share With.');
 const u=await profile(userId),now=tsNow(),ref=db().collection('moments').doc();
 const data={userId,type,text,caption,mediaUrl,backgroundColor,privacy,allowedUserIds,excludedUserIds,username:String(u.username||u.name||userId),avatar:String(u.photo||u.photoURL||u.avatar||''),createdAt:now,expiresAt:admin.firestore.Timestamp.fromMillis(now.toMillis()+24*60*60*1000),reactionsCount:0,viewsCount:0};
 await ref.set(data);res.status(201).json({id:ref.id,...data,createdAt:now.toDate().toISOString(),expiresAt:data.expiresAt.toDate().toISOString()});
}));
router.delete('/:id',asyncRoute(async(req,res)=>{const {ref,m}=await activeMoment(req.params.id);if(normPhone(m.userId)!==req.user.phone)throw httpError(403,'You can delete only your own Moment.');if(typeof db().recursiveDelete==='function')await db().recursiveDelete(ref);else await ref.delete();res.json({ok:true,id:ref.id});}));
router.post('/:id/view',asyncRoute(async(req,res)=>{const {ref,m}=await activeMoment(req.params.id);if(!await canView(req.user.phone,m))throw httpError(403,'This Moment is not available to you.');const viewerRef=ref.collection('views').doc(req.user.phone);const existing=await viewerRef.get();if(!existing.exists){const u=await profile(req.user.phone);await viewerRef.set({userId:req.user.phone,username:String(u.username||u.name||req.user.phone),avatar:String(u.photo||u.photoURL||''),viewedAt:stamp()});await ref.set({viewsCount:admin.firestore.FieldValue.increment(1)},{merge:true});}res.json({ok:true,alreadyViewed:existing.exists});}));
router.get('/:id/reactions',asyncRoute(async(req,res)=>{const {ref,m}=await activeMoment(req.params.id);if(normPhone(m.userId)!==req.user.phone)throw httpError(403,'Only the owner can view Moment reactions.');const s=await ref.collection('reactions').orderBy('updatedAt','desc').limit(500).get();res.json({items:s.docs.map(d=>({id:d.id,...d.data(),updatedAt:d.data().updatedAt?.toDate?.().toISOString()||null}))});}));
router.get('/:id/viewers',asyncRoute(async(req,res)=>{const {ref,m}=await activeMoment(req.params.id);if(normPhone(m.userId)!==req.user.phone)throw httpError(403,'Only the owner can see viewers.');const s=await ref.collection('views').orderBy('viewedAt','desc').limit(500).get();res.json({items:s.docs.map(d=>({id:d.id,...d.data(),viewedAt:d.data().viewedAt?.toDate?.().toISOString()||null}))});}));
router.post('/:id/react',asyncRoute(async(req,res)=>{const {ref,m}=await activeMoment(req.params.id);if(!await canView(req.user.phone,m))throw httpError(403,'This Moment is not available to you.');const reaction=String(req.body.reaction||'');if(!['❤️','😂','😮','😢','🙏'].includes(reaction))throw httpError(400,'Unsupported reaction.');const edge=ref.collection('reactions').doc(req.user.phone);const user=await profile(req.user.phone);await edge.set({userId:req.user.phone,username:String(user.username||user.name||req.user.phone),reaction,updatedAt:stamp()},{merge:true});const count=await ref.collection('reactions').get();await ref.set({reactionsCount:count.size},{merge:true});res.json({ok:true,reactionsCount:count.size});}));
router.post('/:id/mute',asyncRoute(async(req,res)=>{const {m}=await activeMoment(req.params.id);const owner=normPhone(m.userId);if(owner===req.user.phone)throw httpError(400,'You cannot mute your own Moments.');await db().collection('users').doc(req.user.phone).collection('mutedMoments').doc(owner).set({userId:owner,mutedAt:stamp()});res.json({ok:true,muted:true});}));
router.delete('/:id/mute',asyncRoute(async(req,res)=>{const {m}=await activeMoment(req.params.id);const owner=normPhone(m.userId);await db().collection('users').doc(req.user.phone).collection('mutedMoments').doc(owner).delete();res.json({ok:true,muted:false});}));
router.post('/:id/report',asyncRoute(async(req,res)=>{const {ref,m}=await activeMoment(req.params.id);if(!await canView(req.user.phone,m))throw httpError(403,'This Moment is not available to you.');const reason=clean(req.body.reason||'Inappropriate content',300);await db().collection('momentReports').doc(`${ref.id}_${req.user.phone}`).set({momentId:ref.id,ownerId:normPhone(m.userId),reporterId:req.user.phone,reason,createdAt:stamp()});res.status(201).json({ok:true});}));
router.patch('/:id/privacy',asyncRoute(async(req,res)=>{const {ref,m}=await activeMoment(req.params.id);if(normPhone(m.userId)!==req.user.phone)throw httpError(403,'Only the owner can change privacy.');const privacy=String(req.body.privacy||'');if(!['contacts','contacts_except','only_share_with','only_me'].includes(privacy))throw httpError(400,'Invalid Moment privacy.');const allowedUserIds=(req.body.allowedUserIds||[]).map(normPhone).filter(Boolean).slice(0,200),excludedUserIds=(req.body.excludedUserIds||[]).map(normPhone).filter(Boolean).slice(0,200);if(privacy==='only_share_with'&&!allowedUserIds.length)throw httpError(400,'Choose at least one person.');await ref.update({privacy,allowedUserIds,excludedUserIds,updatedAt:stamp()});res.json({ok:true,privacy});}));
module.exports=router;
