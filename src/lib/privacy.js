'use strict';
const {getDb}=require('./firebase');
const {normPhone}=require('./http');
const db=()=>getDb();
function variants(p){const n=normPhone(p);if(!n)return [];const local=n.startsWith('27')?'0'+n.slice(2):n;return [...new Set([n,local,'+'+n])];}
async function hasEdge(owner,col,target){const snaps=await Promise.all(variants(target).map(v=>db().collection('users').doc(owner).collection(col).doc(v).get()));return snaps.some(s=>s.exists);}
async function findUser(owner){for(const v of variants(owner)){const s=await db().collection('users').doc(v).get();if(s.exists)return s;}return null;}
async function isPrivate(owner){const s=await findUser(owner);return !!(s&&((s.data()||{}).privateAccount===true||(s.data()||{}).isPrivate===true));}
async function canViewAccount(viewer,owner){viewer=normPhone(viewer);owner=normPhone(owner);if(!owner||viewer===owner)return true;if(!(await isPrivate(owner)))return true;return hasEdge(owner,'followers',viewer);}
module.exports={variants,hasEdge,findUser,isPrivate,canViewAccount};
