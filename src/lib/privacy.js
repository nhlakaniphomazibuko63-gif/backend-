'use strict';
const {getDb}=require('./firebase');
const {normPhone}=require('./http');
const db=()=>getDb();
function variants(p){const n=normPhone(p);if(!n)return [];const local=n.startsWith('27')?'0'+n.slice(2):n;return [...new Set([n,local,'+'+n])];}
async function hasEdge(owner,col,target){const snaps=await Promise.all(variants(target).map(v=>db().collection('users').doc(owner).collection(col).doc(v).get()));return snaps.some(s=>s.exists);}
async function findUser(owner){for(const v of variants(owner)){const s=await db().collection('users').doc(v).get();if(s.exists)return s;}return null;}
async function isPrivate(owner){const s=await findUser(owner);return !!(s&&((s.data()||{}).privateAccount===true||(s.data()||{}).isPrivate===true));}
function hasBlockedField(data,person){const n=normPhone(person);const list=Array.isArray(data?.blockedUsers)?data.blockedUsers:[];if(list.some(x=>normPhone(x)===n))return true;const legacy=data?.blockedContacts||{};return Object.entries(legacy).some(([k,v])=>normPhone(k)===n&&v===true);}
const blockedCache=new Map();
async function blockedSetFor(phone){phone=normPhone(phone);const now=Date.now(),cached=blockedCache.get(phone);if(cached&&cached.expires>now)return cached.values;const snap=await findUser(phone),data=snap?.data()||{},values=new Set((Array.isArray(data.blockedUsers)?data.blockedUsers:[]).map(normPhone).filter(Boolean));for(const [key,value] of Object.entries(data.blockedContacts||{})){if(value===true)values.add(normPhone(key));}blockedCache.set(phone,{values,expires:now+60000});return values;}
function invalidateBlockedCache(phone){blockedCache.delete(normPhone(phone));}
async function isBlockedEitherWay(viewer,owner){viewer=normPhone(viewer);owner=normPhone(owner);if(!viewer||!owner||viewer===owner)return false;const [a,b]=await Promise.all([blockedSetFor(viewer),blockedSetFor(owner)]);return a.has(owner)||b.has(viewer);}
async function canViewAccount(viewer,owner){viewer=normPhone(viewer);owner=normPhone(owner);if(!owner||viewer===owner)return true;if(await isBlockedEitherWay(viewer,owner))return false;if(!(await isPrivate(owner)))return true;return hasEdge(owner,'followers',viewer);}
module.exports={variants,hasEdge,findUser,isPrivate,isBlockedEitherWay,invalidateBlockedCache,canViewAccount};
