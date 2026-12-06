'use strict';
const express=require('express');
const {getDb,admin}=require('../lib/firebase');
const {httpError,asyncRoute,normPhone}=require('../lib/http');
const router=express.Router();
const db=()=>getDb();
const clean=(v,n=500)=>String(v??'').trim().slice(0,n);
const owner=req=>normPhone(req.user.phone);
const stamp=()=>admin.firestore.FieldValue.serverTimestamp();

// Business records are private to their verified owner. Payment status is never accepted from the client.
router.get('/',asyncRoute(async(req,res)=>{
  const who=owner(req);
  const snap=await db().collection('businesses').limit(500).get();
  const items=snap.docs.filter(d=>normPhone(d.data()?.ownerPhone)===who).map(d=>({id:d.id,...d.data()}));
  items.sort((a,b)=>time(b.updatedAt||b.createdAt)-time(a.updatedAt||a.createdAt));
  res.set('Cache-Control','no-store');
  res.json({items});
}));
router.post('/',asyncRoute(async(req,res)=>{
  const name=clean(req.body.name,100),category=clean(req.body.category,60);
  if(!name||!category)throw httpError(400,'Business name and category are required.');
  const data={
    name,businessName:name,category,
    description:clean(req.body.description,1000),
    location:clean(req.body.location,160),
    whatsapp:clean(req.body.whatsapp,40),
    photo:clean(req.body.photo,2000),
    ownerPhone:owner(req),ownerUid:req.user.uid,
    status:'pending_payment',isPaidBusiness:false,
    createdAt:stamp(),updatedAt:stamp()
  };
  const ref=await db().collection('businesses').add(data);
  await db().collection('users').doc(req.user.phone).set({businessId:ref.id},{merge:true});
  res.status(201).json({ok:true,id:ref.id,...data});
}));
router.patch('/:id',asyncRoute(async(req,res)=>{
  const ref=db().collection('businesses').doc(clean(req.params.id,150));
  const snap=await ref.get();
  if(!snap.exists)throw httpError(404,'Business page not found.');
  if(normPhone(snap.data()?.ownerPhone)!==owner(req))throw httpError(403,'You cannot edit this business page.');
  const patch={};
  for(const [key,max] of Object.entries({name:100,category:60,description:1000,location:160,whatsapp:40,photo:2000})){
    if(req.body[key]!==undefined)patch[key]=clean(req.body[key],max);
  }
  if(patch.name)patch.businessName=patch.name;
  patch.updatedAt=stamp();
  await ref.set(patch,{merge:true});
  res.json({ok:true,id:ref.id});
}));
router.delete('/:id',asyncRoute(async(req,res)=>{
  const ref=db().collection('businesses').doc(clean(req.params.id,150));
  const snap=await ref.get();
  if(!snap.exists)throw httpError(404,'Business page not found.');
  if(normPhone(snap.data()?.ownerPhone)!==owner(req))throw httpError(403,'You cannot delete this business page.');
  await ref.delete();
  res.json({ok:true});
}));
function time(v){if(!v)return 0;if(typeof v.toMillis==='function')return v.toMillis();const n=Date.parse(v);return Number.isFinite(n)?n:0;}
module.exports=router;
