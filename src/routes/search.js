'use strict';
const express=require('express');
const {getDb}=require('../lib/firebase');
const {asyncRoute,normPhone}=require('../lib/http');
const router=express.Router();
const {canViewAccount}=require('../lib/privacy');
const db=()=>getDb();
function variants(p){const n=normPhone(p);if(!n)return [];const local=n.startsWith('27')?'0'+n.slice(2):n;return [...new Set([n,local,'+'+n])];}
async function hasEdge(owner,col,target){const snaps=await Promise.all(variants(target).map(v=>db().collection('users').doc(owner).collection(col).doc(v).get()));return snaps.some(x=>x.exists);}
async function canSee(viewer,x,viewerUid=''){
 const candidates=[x.ownerId,x.userId,x.authorId,x.userPhone,x.ownerPhone,x.uid].filter(Boolean).map(String);const isOwner=candidates.some(v=>v===String(viewerUid||'')||(normPhone(v)&&normPhone(v)===viewer));if(isOwner)return true;
 const accountOwner=normPhone(x.userId||x.userPhone||x.authorId||x.ownerPhone);if(!(await canViewAccount(viewer,accountOwner)))return false;
 if(['only_me','only-me','private'].includes(String(x.visibility||'').toLowerCase()))return false;
 const owner=normPhone(x.userId||x.userPhone||x.authorId||x.ownerPhone);if(!owner)return false;
 async function allowed(p){p=String(p||'public').toLowerCase();if(['public','everyone'].includes(p))return true;if(['private','only_me','only-me'].includes(p))return false;if(['followers','followers_only'].includes(p))return hasEdge(owner,'followers',viewer);if(['contacts','contacts_only'].includes(p))return hasEdge(owner,'contacts',viewer);if(['friends','friends_only','friends_except'].includes(p)){const [a,b]=await Promise.all([hasEdge(owner,'contacts',viewer),hasEdge(viewer,'contacts',owner)]);return a&&b&&(p!=='friends_except'||!(x.excludedUserIds||[]).map(normPhone).includes(viewer));}return false;}
 return (await allowed(x.privacy))&&(await allowed(x.whoCanJoin||'everyone'));
}
// Per-account search history stored in Firestore; no browser-local substitute.
router.get('/history',asyncRoute(async(req,res)=>{const phone=normPhone(req.user.phone),snap=await db().collection('users').doc(phone).collection('searchHistory').orderBy('updatedAt','desc').limit(30).get();res.set('Cache-Control','no-store');res.json({items:snap.docs.map(d=>({id:d.id,...d.data()}))});}));
router.post('/history',asyncRoute(async(req,res)=>{const phone=normPhone(req.user.phone),query=String(req.body.query||'').trim().slice(0,120);if(!query)return res.status(400).json({error:'Search query is required.'});const id=Buffer.from(query.toLowerCase()).toString('base64url').slice(0,160),ref=db().collection('users').doc(phone).collection('searchHistory').doc(id);await ref.set({query,updatedAt:require('../lib/firebase').admin.firestore.FieldValue.serverTimestamp()},{merge:true});res.status(201).json({ok:true,id,query});}));
router.delete('/history/:id',asyncRoute(async(req,res)=>{const phone=normPhone(req.user.phone),ref=db().collection('users').doc(phone).collection('searchHistory').doc(String(req.params.id).slice(0,160));await ref.delete();res.json({ok:true});}));
router.get('/',asyncRoute(async(req,res)=>{
 const viewer=normPhone(req.user.phone),q=String(req.query.q||'').trim().toLowerCase(),kind=String(req.query.tab||req.query.kind||'Top').toLowerCase();
 const kindMap={top:'Top',videos:'Videos',users:'Users',photos:'Photos',sounds:'Sounds',live:'LIVE',places:'Places',hashtags:'Hashtags'};const selectedKind=kindMap[kind]||String(req.query.kind||'Top');
 if(!q)return res.json({items:[],users:[],posts:[],businesses:[],videos:[],photos:[],sounds:[],lives:[],places:[],hashtags:[]});
 const [us,rs,bs,ss]=await Promise.all([
  db().collection('users').limit(500).get(),
  db().collection('reels').orderBy('createdAt','desc').limit(500).get(),
  db().collection('businesses').limit(500).get(),
  db().collection('sounds').limit(300).get()
 ]);
 const users=us.docs.map(d=>{const u=d.data()||{};return {id:d.id,phone:d.id,...u,photo:u.photo||u.photoURL||u.avatar||''};}).filter(u=>[u.name,u.displayName,u.username,u.userName,u.phone].join(' ').toLowerCase().includes(q));
 const visibleUsers=[];for(const u of users){if(await canViewAccount(viewer,u.phone))visibleUsers.push(u);}
 const posts=[];
 for(const d of rs.docs){const x={id:d.id,...d.data()};const hay=[x.text,x.caption,x.title,x.sound,x.location,x.user,x.username,x.userPhone,Array.isArray(x.hashtags)?x.hashtags.join(' '):x.hashtags].join(' ').toLowerCase();if(await canSee(viewer,x,req.user.uid)&&hay.includes(q))posts.push(x);}
 const allBusinesses=bs.docs.map(d=>({id:d.id,...d.data()})).filter(b=>b.status==='published'||b.isPaidBusiness);
 const seeds=allBusinesses.filter(b=>[b.name,b.businessName,b.category,b.location,b.bio,b.description].join(' ').toLowerCase().includes(q));
 const relatedCategories=new Set(seeds.map(b=>String(b.category||'').toLowerCase()).filter(Boolean));
 const relatedLocations=new Set(seeds.map(b=>String(b.location||'').toLowerCase()).filter(Boolean));
 const businesses=[];
 for(const b of allBusinesses){
  const bo=normPhone(b.ownerPhone),privacy=String(b.privacy||'everyone');let allowed=bo===viewer||['everyone','public','world'].includes(privacy);
  if(!allowed&&privacy==='contacts')allowed=await hasEdge(bo,'contacts',viewer);
  if(!allowed&&['friends','friends_except'].includes(privacy)){const [a,c]=await Promise.all([hasEdge(bo,'contacts',viewer),hasEdge(viewer,'contacts',bo)]);allowed=a&&c&&!(privacy==='friends_except'&&(b.excludedUserIds||[]).map(normPhone).includes(viewer));}
  if(!allowed)continue;
  const hay=[b.name,b.businessName,b.category,b.location,b.bio,b.description].join(' ').toLowerCase();
  if(hay.includes(q)||relatedCategories.has(String(b.category||'').toLowerCase())||relatedLocations.has(String(b.location||'').toLowerCase()))businesses.push(b);
 }
 const videos=posts.filter(x=>String(x.type||'').toLowerCase()==='video'||x.mediaKind==='video'||String(x.contentType||'').startsWith('video/')||!!x.videoUrl);
 const photos=posts.filter(x=>!x.videoUrl&&x.mediaKind!=='video'&&!String(x.contentType||'').startsWith('video/')&&(['photo','image','carousel'].includes(String(x.type||'').toLowerCase())||x.mediaKind==='image'||String(x.contentType||'').startsWith('image/')||!!x.imageUrl||(Array.isArray(x.images)&&x.images.length>0)));
 const lives=posts.filter(x=>x.type==='live'&&['live','active'].includes(String(x.status||'').toLowerCase()));
 const soundMap=new Map();
 for(const d of ss.docs){const x={id:d.id,...d.data()},hay=[x.name,x.soundName,x.title].join(' ').toLowerCase();if(hay.includes(q))soundMap.set(x.id,{...x,url:x.url||x.soundUrl||x.soundURL,uses:x.uses||x.soundUses||0});}
 for(const x of posts){if(String(x.sound||'').toLowerCase().includes(q)&&(x.soundUrl||x.soundURL)){const id=String(x.soundId||x.id);if(!soundMap.has(id))soundMap.set(id,{id,name:x.sound,url:x.soundUrl||x.soundURL,uses:Number(x.soundUses||0),coverUrl:x.soundCover||x.thumbnail||''});}}
 const sounds=[...soundMap.values()];
 const places=posts.filter(x=>String(x.location||'').toLowerCase().includes(q));
 const hashtags=posts.filter(x=>String(Array.isArray(x.hashtags)?x.hashtags.join(' '):x.hashtags||x.text||'').toLowerCase().includes(q.startsWith('#')?q:'#'+q));
 const items=selectedKind==='Users'?visibleUsers:selectedKind==='Videos'?videos:selectedKind==='Photos'?photos:selectedKind==='LIVE'?lives:selectedKind==='Sounds'?sounds:selectedKind==='Places'?places:selectedKind==='Hashtags'?hashtags:posts;
 res.set('Cache-Control','no-store');res.json({items,users:visibleUsers,posts,videos,photos,lives,sounds,places,hashtags,businesses});
}));
module.exports=router;
