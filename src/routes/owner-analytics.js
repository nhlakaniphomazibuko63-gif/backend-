'use strict';
const express = require('express');
const { getDb, admin } = require('../lib/firebase');
const { httpError, asyncRoute, normPhone } = require('../lib/http');
const router = express.Router();

function isAdmin(phone) {
  // NT Insights is strictly owner-only. ADMIN_PHONES does not grant analytics access.
  return normPhone(phone)===normPhone('0634557784');
}
function requireOwner(req) {
  // Owner phone is an explicit owner bypass; other admins remain controlled by ADMIN_PHONES. Never trust a client-side flag.
  if (!isAdmin(req.user && req.user.phone)) throw httpError(403, 'Owner analytics is restricted.', 'admin_required');
}
function maskPhone(value) {
  const digits = normPhone(value);
  if (!digits) return '(empty)';
  return digits.length <= 4 ? '***' : digits.slice(0, Math.max(0, digits.length - 4)).replace(/\d/g, '*') + digits.slice(-4);
}
// Lightweight owner check: intentionally does not touch Firestore, so a slow database
// cannot leave the owner's menu stuck on 'checking'. Analytics endpoints independently enforce the owner phone.
router.get('/admin-check', (req, res) => {
  const received = normPhone(req.user && req.user.phone);
  const admin = !!received && received===normPhone('0634557784');
  console.info('[NT admin-check]', JSON.stringify({ receivedPhone: maskPhone(received), isOwner: admin }));
  res.set('Cache-Control', 'no-store');
  res.json({ ok: true, admin, phone: received, configured: true });
});
function millis(v) {
  if (!v) return 0;
  if (typeof v.toMillis === 'function') return v.toMillis();
  if (typeof v.toDate === 'function') return v.toDate().getTime();
  if (typeof v === 'number') return v < 1e12 ? v * 1000 : v;
  const n = Date.parse(v); return Number.isFinite(n) ? n : 0;
}
const SA_OFFSET_MS = 2 * 60 * 60 * 1000; // Africa/Johannesburg has no daylight-saving changes.
function dayKey(ms) { return new Date(ms + SA_OFFSET_MS).toISOString().slice(0,10); }
function startOfDay(d) { const shifted=new Date(d.getTime()+SA_OFFSET_MS);return Date.UTC(shifted.getUTCFullYear(),shifted.getUTCMonth(),shifted.getUTCDate())-SA_OFFSET_MS; }
function startOfMonth(d) { const shifted=new Date(d.getTime()+SA_OFFSET_MS);return Date.UTC(shifted.getUTCFullYear(),shifted.getUTCMonth(),1)-SA_OFFSET_MS; }
async function readAll(collectionRef, pageSize = 500, maxDocs = 50000) {
  const out = []; let cursor = null;
  while (out.length < maxDocs) {
    let q = collectionRef.orderBy(admin.firestore.FieldPath.documentId()).limit(Math.min(pageSize, maxDocs - out.length));
    if (cursor) q = q.startAfter(cursor);
    const snap = await q.get(); if (snap.empty) break;
    out.push(...snap.docs); cursor = snap.docs[snap.docs.length - 1];
    if (snap.size < pageSize) break;
  }
  return { docs: out, truncated: out.length >= maxDocs };
}
function val(x, ...keys) { for (const k of keys) { const n = Number(x && x[k]); if (Number.isFinite(n) && n !== 0) return n; } return 0; }
function inRange(ms, from, to) { return ms >= from && ms < to; }
function add(map, key, amount) { map.set(key, (map.get(key) || 0) + amount); }

async function loadSnapshot() {
  const db = getDb();
  const [users, reels, ledger, premiums, withdrawals, reports, userReports, momentReports, groupReports] = await Promise.all([
    readAll(db.collection('users')),
    readAll(db.collection('reels')),
    readAll(db.collection('walletLedger')),
    readAll(db.collection('premiumRequests')),
    readAll(db.collection('withdrawals')),
    readAll(db.collection('reelReports')),
    readAll(db.collection('userReports')),
    readAll(db.collection('momentReports')),
    readAll(db.collection('groupReports'))
  ]);
  return { users: users.docs.map(d => ({ id:d.id, ...d.data() })), reels: reels.docs.map(d => ({ id:d.id, ...d.data() })), ledger: ledger.docs.map(d => ({ id:d.id, ...d.data() })), premiums: premiums.docs.map(d => ({ id:d.id, ...d.data() })), withdrawals: withdrawals.docs.map(d => ({ id:d.id, ...d.data() })), reports: reports.docs.map(d => ({ id:d.id, ...d.data(), reportType:'reel' })).concat(userReports.docs.map(d => ({ id:d.id, ...d.data(), reportType:'user' })), momentReports.docs.map(d => ({ id:d.id, ...d.data(), reportType:'moment' })), groupReports.docs.map(d => ({ id:d.id, ...d.data(), reportType:'group' }))), truncated: users.truncated || reels.truncated || ledger.truncated || premiums.truncated || withdrawals.truncated || reports.truncated || userReports.truncated || momentReports.truncated || groupReports.truncated };
}
function ledgerSource(x) { return String(x.sourceType || x.type || '').toLowerCase(); }
function fee(x) { return val(x, 'feeCents', 'platformEarningsCents'); }
function net(x) { return val(x, 'netCents', 'creatorEarningsCents'); }
function gross(x) { return val(x, 'grossCents', 'valueCents'); }
function isGift(x) { const s=ledgerSource(x); return s.includes('gift'); }
function isArtist(x) { const s=ledgerSource(x); return s.includes('artist'); }
function isLive(x) { const s=ledgerSource(x); return s.includes('live') && !s.includes('gift'); }
function buildDaily(data, days) {
  const now = new Date(), todayStart = startOfDay(now), start = todayStart - (days - 1) * 86400000;
  const rows = Array.from({length:days}, (_,i)=>{const d=new Date(start+i*86400000);return {date:dayKey(d.getTime()),newUsers:0,platformFeesCents:0,totalNtEarnedCents:0,giftFeesCents:0,artistFeesCents:0,liveFeesCents:0,businessSales:0,hideLiveSales:0,posts:0,lives:0};});
  const by = new Map(rows.map(r=>[r.date,r]));
  for (const u of data.users) { const k=dayKey(millis(u.createdAt)); if(by.has(k))by.get(k).newUsers++; }
  for (const x of data.ledger) {
    const k=dayKey(millis(x.createdAt)),r=by.get(k); if(!r)continue;
    const f=fee(x);r.platformFeesCents+=f;r.totalNtEarnedCents+=f;
    if(isGift(x))r.giftFeesCents+=f;else if(isArtist(x))r.artistFeesCents+=f;else if(isLive(x))r.liveFeesCents+=f;
  }
  for (const p of data.premiums) { if(p.status!=='approved')continue;const k=dayKey(millis(p.approvedAt||p.paidAt||p.createdAt)),r=by.get(k);if(!r)continue;if(p.product==='businessPage'){r.businessSales++;r.totalNtEarnedCents+=19900;}else if(p.product==='hideLive'){r.hideLiveSales++;r.totalNtEarnedCents+=2000;} }
  for (const x of data.reels) { const k=dayKey(millis(x.createdAt)),r=by.get(k);if(!r)continue;const t=String(x.type||'').toLowerCase();if(t==='live'||x.isLive===true||x.liveStatus==='live')r.lives++;else r.posts++; }
  return rows;
}
function countActiveToday(users, todayStart) {
  let n=0;
  for (const u of users) {
    let active = millis(u.lastSeenAt||u.lastActiveAt||u.lastLoginAt||u.lastLogin) >= todayStart;
    if (!active && u.presenceSessions && typeof u.presenceSessions === 'object') active = Object.values(u.presenceSessions).some(v=>millis(v)>=todayStart);
    if (active) n++;
  }
  return n;
}

router.get('/analytics', asyncRoute(async (req,res)=>{
  requireOwner(req);
  const data=await loadSnapshot(),now=new Date(),today=startOfDay(now),tomorrow=today+86400000,yesterday=today-86400000;
  const week=today-6*86400000,month=startOfMonth(now);
  const ledger=data.ledger, todayRows=ledger.filter(x=>inRange(millis(x.createdAt),today,tomorrow)),weekRows=ledger.filter(x=>millis(x.createdAt)>=week&&millis(x.createdAt)<tomorrow),monthRows=ledger.filter(x=>millis(x.createdAt)>=month&&millis(x.createdAt)<tomorrow);
  const sumFees=rows=>rows.reduce((a,x)=>a+fee(x),0), sumGross=rows=>rows.reduce((a,x)=>a+gross(x),0);
  const gifts=ledger.filter(isGift),artists=ledger.filter(isArtist),lives=ledger.filter(isLive);
  const premiumsApproved=data.premiums.filter(x=>x.status==='approved');
  const saleToday=(product)=>premiumsApproved.filter(x=>x.product===product&&inRange(millis(x.approvedAt||x.paidAt||x.createdAt),today,tomorrow));
  const pendingWithdrawals=data.withdrawals.filter(x=>x.status==='pending');
  const pendingSelar=data.premiums.filter(x=>x.status==='pending');
  const creatorTotals=new Map(),gifterTotals=new Map();
  for(const x of ledger){const c=String(x.creatorPhone||'');if(c)add(creatorTotals,c,net(x));if(isGift(x)){const g=String(x.whoPhone||x.fromPhone||x.senderPhone||'');if(g)add(gifterTotals,g,gross(x));}}
  const topCreatorRows=[...creatorTotals.entries()].sort((a,b)=>b[1]-a[1]).slice(0,10),topGifterRows=[...gifterTotals.entries()].sort((a,b)=>b[1]-a[1]).slice(0,10);
  const phoneSet=new Set([...topCreatorRows,...topGifterRows].map(x=>x[0]));
  const userNames=new Map();
  await Promise.all([...phoneSet].map(async p=>{try{const d=await getDb().collection('users').doc(p).get();const u=d.data()||{};userNames.set(p,String(u.name||u.username||u.displayName||p));}catch(_){userNames.set(p,p);}}));
  const top=(rows)=>rows.map(([phone,cents])=>({phone,name:userNames.get(phone)||phone,amountCents:cents}));
  const daily7=buildDaily(data,7),daily30=buildDaily(data,30);
  const todayFees=sumFees(todayRows);
  const totalUsers=data.users.length,newUsersToday=data.users.filter(x=>inRange(millis(x.createdAt),today,tomorrow)).length,newUsersYesterday=data.users.filter(x=>inRange(millis(x.createdAt),yesterday,today)).length,newUsersWeek=data.users.filter(x=>millis(x.createdAt)>=week&&millis(x.createdAt)<tomorrow).length,newUsersMonth=data.users.filter(x=>millis(x.createdAt)>=month&&millis(x.createdAt)<tomorrow).length;
  const businessToday=saleToday('businessPage'),hideToday=saleToday('hideLive'),businessPrice=19900,hidePrice=2000;
  const activeUsersToday=countActiveToday(data.users,today);
  const postsToday=data.reels.filter(x=>inRange(millis(x.createdAt),today,tomorrow)&&!(['live'].includes(String(x.type||'').toLowerCase())||x.isLive===true||x.liveStatus==='live')).length;
  const livesToday=data.reels.filter(x=>inRange(millis(x.createdAt),today,tomorrow)&&(['live'].includes(String(x.type||'').toLowerCase())||x.isLive===true||x.liveStatus==='live')).length;
  const category=(rows)=>({grossCents:sumGross(rows),ntFeeCents:sumFees(rows),creatorNetCents:rows.reduce((a,x)=>a+net(x),0),transactions:rows.length});
  const businessRevenue=businessToday.length*businessPrice,hideRevenue=hideToday.length*hidePrice;
  const totalTodayNt=todayFees+businessRevenue+hideRevenue;
  
  res.set('Cache-Control','no-store');
  res.json({ok:true,generatedAt:new Date().toISOString(),dataTruncated:data.truncated, growth:{totalUsers,newUsersToday,newUsersThisWeek:newUsersWeek,newUsersThisMonth:newUsersMonth,activeUsersToday,usersOnlineNow:data.users.filter(u=>Object.values(u.presenceSessions||{}).some(v=>millis(v)>=Date.now()-65000)).length,totalPosts:data.reels.filter(x=>!x.deleted&&!(['live'].includes(String(x.type||'').toLowerCase())||x.isLive===true||x.liveStatus==='live')).length,totalPostsToday:postsToday,totalLivesToday:livesToday,totalLikes:data.reels.reduce((n,x)=>n+val(x,'likesCount','likes'),0),totalComments:data.reels.reduce((n,x)=>n+val(x,'commentsCount','commentCount'),0),totalShares:data.reels.reduce((n,x)=>n+val(x,'sharesCount','shareCount'),0),totalSaves:data.reels.reduce((n,x)=>n+val(x,'savesCount','savedCount'),0),totalReposts:data.reels.reduce((n,x)=>n+val(x,'repostsCount','repostCount'),0),totalFollowers:data.users.reduce((n,x)=>n+val(x,'followersCount'),0),totalFollowing:data.users.reduce((n,x)=>n+val(x,'followingCount'),0),reportedItems:data.reports.filter(x=>!x.resolved).length,bannedAccounts:data.users.filter(x=>x.accountStatus==='banned'||x.banned===true||x.suspended===true).length,topViewedPosts:data.reels.filter(x=>!x.deleted).slice().sort((a,b)=>val(b,'viewsCount','views')-val(a,'viewsCount','views')).slice(0,10).map(x=>({id:x.id,title:String(x.caption||x.text||x.title||'Post').slice(0,120),views:val(x,'viewsCount','views'),likes:val(x,'likesCount','likes'),phone:String(x.userPhone||x.ownerPhone||x.userId||x.authorId||'')})),topLikedPosts:data.reels.filter(x=>!x.deleted).slice().sort((a,b)=>val(b,'likesCount','likes')-val(a,'likesCount','likes')).slice(0,10).map(x=>({id:x.id,title:String(x.caption||x.text||x.title||'Post').slice(0,120),views:val(x,'viewsCount','views'),likes:val(x,'likesCount','likes'),phone:String(x.userPhone||x.ownerPhone||x.userId||x.authorId||'')})),totalLivesToday:livesToday,todayVsYesterday:{today:newUsersToday,yesterday:newUsersYesterday,direction:newUsersToday>newUsersYesterday?'up':newUsersToday<newUsersYesterday?'down':'flat',label:newUsersToday>newUsersYesterday?'Growing':newUsersToday<newUsersYesterday?'Going down':'No change'},daily7},money:{todayGiftFeesCents:sumFees(todayRows.filter(isGift)),todayArtistFeesCents:sumFees(todayRows.filter(isArtist)),todayLiveFeesCents:sumFees(todayRows.filter(isLive)),todayBusinessSalesCount:businessToday.length,todayBusinessSalesCents:businessRevenue,todayHideLiveSalesCount:hideToday.length,todayHideLiveSalesCents:hideRevenue,todayTotalNtEarnedCents:totalTodayNt,thisWeekTotalNtEarnedCents:sumFees(weekRows)+premiumRevenue(data.premiums,week,tomorrow),thisMonthTotalNtEarnedCents:sumFees(monthRows)+premiumRevenue(data.premiums,month,tomorrow),daily30},breakdown:{gifts:category(gifts),artists:category(artists),live:category(lives),topCreators:top(topCreatorRows),topGifters:top(topGifterRows)},pending:{withdrawalsCount:pendingWithdrawals.length,withdrawalsCents:pendingWithdrawals.reduce((a,x)=>a+Number(x.amountCents||0),0),selarVerificationsCount:pendingSelar.length,payoutsToApproveCount:pendingWithdrawals.length}});
}));
function premiumRevenue(rows,from,to){return rows.filter(x=>x.status==='approved'&&inRange(millis(x.approvedAt||x.paidAt||x.createdAt),from,to)).reduce((a,x)=>a+(x.product==='businessPage'?19900:x.product==='hideLive'?2000:0),0);}
router.get('/analytics/daily',asyncRoute(async(req,res)=>{
  requireOwner(req);
  const days=Math.max(1,Math.min(90,Math.floor(Number(req.query.days)||30)));
  const data=await loadSnapshot();res.set('Cache-Control','no-store');res.json({ok:true,days,items:buildDaily(data,days),dataTruncated:data.truncated});
}));

// Owner-only user search, reports and moderation actions. These routes never trust client role flags.
router.get('/users',asyncRoute(async(req,res)=>{
 requireOwner(req);const q=String(req.query.q||'').trim().toLowerCase();if(!q)throw httpError(400,'Enter a name, username or phone number.');
 const snap=await readAll(getDb().collection('users'),500,50000),items=snap.docs.map(d=>{const u=d.data()||{};const sessions=u.presenceSessions||{};const online=Object.values(sessions).some(v=>millis(v)>=Date.now()-65000);return {phone:d.id,name:String(u.name||u.displayName||''),username:String(u.username||u.userName||u.handle||''),createdAt:u.createdAt?.toDate?.()?.toISOString?.()||u.createdAt||null,online,accountStatus:String(u.accountStatus||'active'),postsCount:0,followersCount:Number(u.followersCount||0),followingCount:Number(u.followingCount||0)};}).filter(x=>(x.name+' '+x.username+' '+x.phone).toLowerCase().includes(q)).slice(0,50);
 await Promise.all(items.map(async u=>{try{const s=await getDb().collection('reels').where('userPhone','==',u.phone).get();u.postsCount=s.docs.filter(d=>!d.data()?.deleted).length;}catch(_){}}));res.set('Cache-Control','no-store');res.json({items});
}));
router.get('/reports',asyncRoute(async(req,res)=>{requireOwner(req);const [snap,users,moments,groups]=await Promise.all([readAll(getDb().collection('reelReports'),200,5000),readAll(getDb().collection('userReports'),200,5000),readAll(getDb().collection('momentReports'),200,5000),readAll(getDb().collection('groupReports'),200,5000)]);const items=[...snap.docs.map(d=>({id:d.id,...d.data(),reportType:'reel'})),...users.docs.map(d=>({id:d.id,...d.data(),reportType:'user'})),...moments.docs.map(d=>({id:d.id,...d.data(),reportType:'moment'})),...groups.docs.map(d=>({id:d.id,...d.data(),reportType:'group'}))].filter(x=>!x.resolved).sort((a,b)=>millis(b.createdAt)-millis(a.createdAt));res.set('Cache-Control','no-store');res.json({items});}));
router.post('/reports/:id/resolve',asyncRoute(async(req,res)=>{requireOwner(req);const id=String(req.params.id||'').slice(0,180),type=String(req.body.reportType||'reel'),col=type==='user'?'userReports':type==='moment'?'momentReports':type==='group'?'groupReports':'reelReports',ref=getDb().collection(col).doc(id),snap=await ref.get();if(!snap.exists)throw httpError(404,'Report not found.');await ref.set({resolved:true,resolvedAt:admin.firestore.FieldValue.serverTimestamp(),resolvedBy:req.user.phone,resolution:String(req.body.resolution||'Reviewed by NT owner').slice(0,500)},{merge:true});res.json({ok:true,resolved:true});}));
router.post('/users/:phone/action',asyncRoute(async(req,res)=>{requireOwner(req);const target=normPhone(req.params.phone),action=String(req.body.action||'');if(!target)throw httpError(400,'Invalid account.');if(target===normPhone(req.user.phone))throw httpError(400,'Owner account cannot be moderated from this screen.');const ref=getDb().collection('users').doc(target),snap=await ref.get();if(!snap.exists)throw httpError(404,'User not found.');if(!['warn','ban','unban'].includes(action))throw httpError(400,'Unsupported moderation action.');if(action==='warn'){const warning=String(req.body.message||'Please review NT community rules.').slice(0,500);await ref.collection('moderationWarnings').add({message:warning,createdAt:admin.firestore.FieldValue.serverTimestamp(),createdBy:req.user.phone});await ref.set({lastModerationWarningAt:admin.firestore.FieldValue.serverTimestamp()},{merge:true});}else await ref.set({accountStatus:action==='ban'?'banned':'active',banned:action==='ban',suspended:action==='ban',moderatedAt:admin.firestore.FieldValue.serverTimestamp(),moderatedBy:req.user.phone},{merge:true});res.json({ok:true,phone:target,action});}));
router.delete('/reels/:id',asyncRoute(async(req,res)=>{requireOwner(req);const id=String(req.params.id||'').slice(0,180),ref=getDb().collection('reels').doc(id),snap=await ref.get();if(!snap.exists)throw httpError(404,'Post not found.');await ref.set({deleted:true,hidden:true,deletedAt:admin.firestore.FieldValue.serverTimestamp(),deletedBy:req.user.phone,moderationRemoved:true},{merge:true});res.json({ok:true,id,deleted:true});}));

module.exports=router;
