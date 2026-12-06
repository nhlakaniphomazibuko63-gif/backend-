'use strict';
const express = require('express');
const { getDb, admin } = require('../lib/firebase');
const { httpError, asyncRoute, normPhone } = require('../lib/http');
const router = express.Router();

function isAdmin(phone) {
  const allowed = String(process.env.ADMIN_PHONES || '').split(',').map(normPhone).filter(Boolean);
  return !!normPhone(phone) && allowed.includes(normPhone(phone));
}
function requireOwner(req) {
  // Deliberately re-read ADMIN_PHONES for every request; never trust a client-side flag.
  if (!isAdmin(req.user && req.user.phone)) throw httpError(403, 'Owner analytics is restricted.', 'admin_required');
}
function maskPhone(value) {
  const digits = normPhone(value);
  if (!digits) return '(empty)';
  return digits.length <= 4 ? '***' : digits.slice(0, Math.max(0, digits.length - 4)).replace(/\d/g, '*') + digits.slice(-4);
}
// Lightweight admin check: intentionally does not touch Firestore, so a slow database
// cannot leave the owner's menu stuck on 'checking'. The analytics endpoints still
// independently enforce ADMIN_PHONES on every request.
router.get('/admin-check', (req, res) => {
  const received = normPhone(req.user && req.user.phone);
  const rawList = String(process.env.ADMIN_PHONES || '');
  const allowed = rawList.split(',').map(normPhone).filter(Boolean);
  const admin = !!received && allowed.includes(received);
  console.info('[NT admin-check]', JSON.stringify({ receivedPhone: maskPhone(received), adminPhones: allowed.map(maskPhone), adminPhonesConfigured: !!rawList.trim(), isAdmin: admin }));
  res.set('Cache-Control', 'no-store');
  res.json({ ok: true, admin, phone: received, configured: !!rawList.trim() });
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
  const [users, reels, ledger, premiums, withdrawals, subscriptions] = await Promise.all([
    readAll(db.collection('users')),
    readAll(db.collection('reels')),
    readAll(db.collection('walletLedger')),
    readAll(db.collection('premiumRequests')),
    readAll(db.collection('withdrawals')),
    readAll(db.collection('subscriptions'))
  ]);
  return { users: users.docs.map(d => ({ id:d.id, ...d.data() })), reels: reels.docs.map(d => ({ id:d.id, ...d.data() })), ledger: ledger.docs.map(d => ({ id:d.id, ...d.data() })), premiums: premiums.docs.map(d => ({ id:d.id, ...d.data() })), withdrawals: withdrawals.docs.map(d => ({ id:d.id, ...d.data() })), subscriptions: subscriptions.docs.map(d => ({ id:d.id, ...d.data() })), truncated: users.truncated || reels.truncated || ledger.truncated || premiums.truncated || withdrawals.truncated || subscriptions.truncated };
}
function ledgerSource(x) { return String(x.sourceType || x.type || '').toLowerCase(); }
function fee(x) { return val(x, 'feeCents', 'platformEarningsCents'); }
function net(x) { return val(x, 'netCents', 'creatorEarningsCents'); }
function gross(x) { return val(x, 'grossCents', 'valueCents'); }
function isGift(x) { const s=ledgerSource(x); return s.includes('gift'); }
function isSub(x) { const s=ledgerSource(x); return s.includes('subscription') || s === 'sub'; }
function isArtist(x) { const s=ledgerSource(x); return s.includes('artist'); }
function isLive(x) { const s=ledgerSource(x); return s.includes('live') && !s.includes('gift'); }
function buildDaily(data, days) {
  const now = new Date(), todayStart = startOfDay(now), start = todayStart - (days - 1) * 86400000;
  const rows = Array.from({length:days}, (_,i)=>{const d=new Date(start+i*86400000);return {date:dayKey(d.getTime()),newUsers:0,platformFeesCents:0,totalNtEarnedCents:0,giftFeesCents:0,subscriptionFeesCents:0,artistFeesCents:0,liveFeesCents:0,businessSales:0,hideLiveSales:0,posts:0,lives:0};});
  const by = new Map(rows.map(r=>[r.date,r]));
  for (const u of data.users) { const k=dayKey(millis(u.createdAt)); if(by.has(k))by.get(k).newUsers++; }
  for (const x of data.ledger) {
    const k=dayKey(millis(x.createdAt)),r=by.get(k); if(!r)continue;
    const f=fee(x);r.platformFeesCents+=f;r.totalNtEarnedCents+=f;
    if(isGift(x))r.giftFeesCents+=f;else if(isSub(x))r.subscriptionFeesCents+=f;else if(isArtist(x))r.artistFeesCents+=f;else if(isLive(x))r.liveFeesCents+=f;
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
  const gifts=ledger.filter(isGift),subs=ledger.filter(isSub),artists=ledger.filter(isArtist),lives=ledger.filter(isLive);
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
  const activeSubscriptionIds=new Set(data.subscriptions.filter(x=>String(x.status||'').toLowerCase()==='active' && (!x.currentPeriodEnd || millis(x.currentPeriodEnd)>Date.now())).map(x=>String(x.userPhone||x.phone||x.uid||x.id)));for(const u of data.users){const sub=u.subscription||{};if(String(sub.status||'').toLowerCase()==='active'&&(!sub.currentPeriodEnd||millis(sub.currentPeriodEnd)>Date.now()))activeSubscriptionIds.add(String(u.phone||u.id));}const activeSubscriptions=activeSubscriptionIds.size;
  res.set('Cache-Control','no-store');
  res.json({ok:true,generatedAt:new Date().toISOString(),dataTruncated:data.truncated, growth:{totalUsers,newUsersToday,newUsersThisWeek:newUsersWeek,newUsersThisMonth:newUsersMonth,activeUsersToday,totalPostsToday:postsToday,totalLivesToday:livesToday,todayVsYesterday:{today:newUsersToday,yesterday:newUsersYesterday,direction:newUsersToday>newUsersYesterday?'up':newUsersToday<newUsersYesterday?'down':'flat',label:newUsersToday>newUsersYesterday?'Growing':newUsersToday<newUsersYesterday?'Going down':'No change'},daily7},money:{todayGiftFeesCents:sumFees(todayRows.filter(isGift)),todaySubscriptionFeesCents:sumFees(todayRows.filter(isSub)),todayArtistFeesCents:sumFees(todayRows.filter(isArtist)),todayLiveFeesCents:sumFees(todayRows.filter(isLive)),todayBusinessSalesCount:businessToday.length,todayBusinessSalesCents:businessRevenue,todayHideLiveSalesCount:hideToday.length,todayHideLiveSalesCents:hideRevenue,todayTotalNtEarnedCents:totalTodayNt,thisWeekTotalNtEarnedCents:sumFees(weekRows)+premiumRevenue(data.premiums,week,tomorrow),thisMonthTotalNtEarnedCents:sumFees(monthRows)+premiumRevenue(data.premiums,month,tomorrow),daily30},breakdown:{gifts:category(gifts),subscriptions:{...category(subs),activeCount:activeSubscriptions},artists:category(artists),live:category(lives),topCreators:top(topCreatorRows),topGifters:top(topGifterRows)},pending:{withdrawalsCount:pendingWithdrawals.length,withdrawalsCents:pendingWithdrawals.reduce((a,x)=>a+Number(x.amountCents||0),0),selarVerificationsCount:pendingSelar.length,payoutsToApproveCount:pendingWithdrawals.length}});
}));
function premiumRevenue(rows,from,to){return rows.filter(x=>x.status==='approved'&&inRange(millis(x.approvedAt||x.paidAt||x.createdAt),from,to)).reduce((a,x)=>a+(x.product==='businessPage'?19900:x.product==='hideLive'?2000:0),0);}
router.get('/analytics/daily',asyncRoute(async(req,res)=>{
  requireOwner(req);
  const days=Math.max(7,Math.min(90,Math.floor(Number(req.query.days)||30)));
  const data=await loadSnapshot();res.set('Cache-Control','no-store');res.json({ok:true,days,items:buildDaily(data,days),dataTruncated:data.truncated});
}));
module.exports=router;
