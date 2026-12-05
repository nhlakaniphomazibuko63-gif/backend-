'use strict';
const express=require('express');
const crypto=require('crypto');
const {getDb,admin}=require('../lib/firebase');
const {httpError,asyncRoute,normPhone}=require('../lib/http');
const router=express.Router();
const GIFTS={rose:{coins:10,valueCents:100},heart:{coins:25,valueCents:250},star:{coins:50,valueCents:500},diamond:{coins:100,valueCents:1000},crown:{coins:500,valueCents:5000},fire:{coins:1000,valueCents:10000}};
const MIN_WITHDRAWAL_CENTS=5000; // R50 minimum
function adminAllowed(phone){return String(process.env.ADMIN_PHONES||'').split(',').map(normPhone).filter(Boolean).includes(normPhone(phone));}
function withdrawalKey(){const raw=String(process.env.WITHDRAWAL_ENCRYPTION_KEY||'');if(!raw)throw httpError(503,'Withdrawals are not configured yet. Ask the administrator to configure the withdrawal encryption key.');let key;try{key=Buffer.from(raw,'base64');}catch(e){}if(!key||key.length!==32)throw httpError(503,'WITHDRAWAL_ENCRYPTION_KEY must be a base64-encoded 32-byte key.');return key;}
function encryptBankDetails(details){const iv=crypto.randomBytes(12);const cipher=crypto.createCipheriv('aes-256-gcm',withdrawalKey(),iv);const encrypted=Buffer.concat([cipher.update(JSON.stringify(details),'utf8'),cipher.final()]);return {iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),data:encrypted.toString('base64')};}
function decryptBankDetails(box){const decipher=crypto.createDecipheriv('aes-256-gcm',withdrawalKey(),Buffer.from(box.iv,'base64'));decipher.setAuthTag(Buffer.from(box.tag,'base64'));return JSON.parse(Buffer.concat([decipher.update(Buffer.from(box.data,'base64')),decipher.final()]).toString('utf8'));}
function cleanBankDetails(input){const holder=String(input?.accountHolder||'').trim();const bank=String(input?.bankName||'').trim();const account=String(input?.accountNumber||'').replace(/\s+/g,'');const branch=String(input?.branchCode||'').replace(/\s+/g,'');const type=String(input?.accountType||'').trim();if(holder.length<2||holder.length>100)throw httpError(400,'Enter the bank account holder name.');if(bank.length<2||bank.length>60)throw httpError(400,'Enter the bank name.');if(!/^\d{6,20}$/.test(account))throw httpError(400,'Enter a valid bank account number (6–20 digits).');if(!/^\d{6}$/.test(branch))throw httpError(400,'Enter the 6-digit branch code.');if(type&&!['Cheque','Savings','Transmission'].includes(type))throw httpError(400,'Choose a valid account type.');return {accountHolder:holder,bankName:bank,accountNumber:account,branchCode:branch,accountType:type||'Not specified'};}
router.get('/catalog',(_req,res)=>res.json({gifts:Object.entries(GIFTS).map(([id,g])=>({id,...g}))}));
router.post('/send', asyncRoute(async (req, res) => {

  const reelId = String(req.body.reelId || '');
  const giftId = String(req.body.giftId || '');
  const gift = GIFTS[giftId];

  if (!reelId || !gift) {
    throw httpError(400, 'Choose a valid gift and post.');
  }

  const reelRef = getDb().collection('reels').doc(reelId);
  const senderRef = getDb().collection('users').doc(req.user.phone);
  const giftRef = reelRef.collection('gifts').doc();

  let result;

  await getDb().runTransaction(async (tx) => {

    // 1. Read the Reel and sender wallet.
    const [reel, sender] = await Promise.all([
      tx.get(reelRef),
      tx.get(senderRef)
    ]);

    if (!reel.exists) {
      throw httpError(404, 'Post or Live session not found.');
    }

    if (!sender.exists) {
      throw httpError(404, 'Sender account not found.');
    }

    const reelData = reel.data();

    const creator = normPhone(
      reelData.userId || reelData.userPhone
    );

    if (!creator || creator === req.user.phone) {
      throw httpError(400, 'You cannot gift your own post.');
    }

    // 2. Check total coins AND PayFast-purchased coins.
    const wallet = sender.data()?.wallet || {};

    const totalCoins = Number(wallet.coins || 0);
    const paidCoins = Number(wallet.paidCoins || 0);

    if (totalCoins < gift.coins) {
      throw httpError(409, 'Not enough coins. Top up your wallet.');
    }

    if (paidCoins < gift.coins) {
      throw httpError(
        409,
        'Not enough PayFast-purchased coins for this gift.'
      );
    }

    // 3. Calculate the 75% / 25% split.
    const creatorCents = Math.floor(
      gift.valueCents * 0.75
    );

    const platformCents =
      gift.valueCents - creatorCents;

    // 4. References.
    const creatorRef = getDb()
      .collection('users')
      .doc(creator);

    const ownerRef = getDb()
      .collection('platformAccounts')
      .doc('nt_owner');

    const now =
      admin.firestore.FieldValue.serverTimestamp();

    // 5. Deduct gift coins from sender.
    // Both total coins and paid coins decrease.
    tx.set(senderRef, {
      wallet: {
        coins: admin.firestore.FieldValue.increment(
          -gift.coins
        ),

        paidCoins: admin.firestore.FieldValue.increment(
          -gift.coins
        )
      }
    }, { merge: true });

    // 6. Creator receives ONLY 75% as withdrawable money.
    // Diamonds increase for display only.
    tx.set(creatorRef, {
      creatorEarningsCents:
        admin.firestore.FieldValue.increment(
          creatorCents
        ),

      wallet: {
        diamonds: admin.firestore.FieldValue.increment(
          gift.coins
        )
      }
    }, { merge: true });

    // 7. NT Technologies receives ONLY 25%.
    tx.set(ownerRef, {
      platformEarningsCents:
        admin.firestore.FieldValue.increment(
          platformCents
        ),

      updatedAt: now
    }, { merge: true });

    // 8. Save the gift transaction.
    tx.create(giftRef, {
      giftId: giftId,
      coins: gift.coins,
      valueCents: gift.valueCents,

      creatorEarningsCents: creatorCents,
      platformEarningsCents: platformCents,

      fromPhone: req.user.phone,
      toPhone: creator,

      createdAt: now
    });

    // 9. Update Reel gift statistics.
    tx.set(reelRef, {
      giftsCount:
        admin.firestore.FieldValue.increment(1),

      giftCoins:
        admin.firestore.FieldValue.increment(
          gift.coins
        )
    }, { merge: true });

    // 10. Record the accounting ledger entry.
    tx.create(
      getDb().collection('walletLedger').doc(),
      {
        type: 'gift',

        senderPhone: req.user.phone,
        creatorPhone: creator,

        reelId: reelId,
        giftId: giftId,

        coins: gift.coins,
        valueCents: gift.valueCents,

        creatorEarningsCents: creatorCents,
        platformEarningsCents: platformCents,

        createdAt: now
      }
    );

    result = {
      giftId,
      coins: gift.coins,
      valueCents: gift.valueCents,
      creatorEarningsCents: creatorCents,
      platformEarningsCents: platformCents
    };

  });

  res.json({
    ok: true,
    ...result
  });
}));
router.get('/wallet',asyncRoute(async(req,res)=>{const ref=getDb().collection('users').doc(req.user.phone);const [snap,requests]=await Promise.all([ref.get(),getDb().collection('withdrawalRequests').where('creatorPhone','==',req.user.phone).get()]);const d=snap.data()||{};let lockedWithdrawalCents=0;requests.forEach(x=>{const w=x.data();if(['pending','approved'].includes(w.status))lockedWithdrawalCents+=Number(w.amountCents||0);});res.json({coins:Number(d.wallet?.coins||0),diamonds:Number(d.wallet?.diamonds||0),creatorEarningsCents:Number(d.creatorEarningsCents||0),availableWithdrawalCents:Number(d.creatorEarningsCents||0),lockedWithdrawalCents});}));
router.get('/withdrawals/mine',asyncRoute(async(req,res)=>{const snap=await getDb().collection('withdrawalRequests').where('creatorPhone','==',req.user.phone).get();const items=snap.docs.map(d=>{const x=d.data();return {id:d.id,amountCents:Number(x.amountCents||0),status:x.status,createdAt:x.createdAt?.toDate?.()?.toISOString?.()||null,updatedAt:x.updatedAt?.toDate?.()?.toISOString?.()||null,adminNote:x.adminNote||''};}).sort((a,b)=>String(b.createdAt||'').localeCompare(String(a.createdAt||'')));res.json({requests:items});}));
router.post('/withdrawals',asyncRoute(async(req,res)=>{const amountRand=Number(req.body.amountRand);const amountCents=Math.round(amountRand*100);if(!Number.isFinite(amountRand)||Math.abs(amountRand*100-amountCents)>0.000001||amountCents<MIN_WITHDRAWAL_CENTS||amountCents>5000000)throw httpError(400,'Withdrawal must be between R50 and R50,000.');const bankDetails=cleanBankDetails(req.body.bankDetails);const encryptedBankDetails=encryptBankDetails(bankDetails);const userRef=getDb().collection('users').doc(req.user.phone);const requestRef=getDb().collection('withdrawalRequests').doc();let availableAfter=0;await getDb().runTransaction(async tx=>{const user=await tx.get(userRef);if(!user.exists)throw httpError(404,'Creator account not found.');const available=Number(user.data()?.creatorEarningsCents||0);if(available<amountCents)throw httpError(409,'Your available creator earnings are not enough for this withdrawal.');availableAfter=available-amountCents;tx.update(userRef,{creatorEarningsCents:admin.firestore.FieldValue.increment(-amountCents)});tx.create(requestRef,{creatorPhone:req.user.phone,amountCents,status:'pending',bankDetailsEncrypted:encryptedBankDetails,createdAt:admin.firestore.FieldValue.serverTimestamp(),updatedAt:admin.firestore.FieldValue.serverTimestamp()});tx.create(getDb().collection('walletLedger').doc(),{type:'withdrawal_requested',creatorPhone:req.user.phone,withdrawalId:requestRef.id,amountCents,createdAt:admin.firestore.FieldValue.serverTimestamp()});});res.status(201).json({ok:true,withdrawalId:requestRef.id,status:'pending',availableWithdrawalCents:availableAfter});}));
router.get('/admin/withdrawals',asyncRoute(async(req,res)=>{if(!adminAllowed(req.user.phone))throw httpError(403,'Admin access required.');const status=String(req.query.status||'pending');if(!['pending','approved','rejected'].includes(status))throw httpError(400,'Invalid withdrawal status.');const snap=await getDb().collection('withdrawalRequests').where('status','==',status).get();const requests=snap.docs.map(d=>{const x=d.data();return {id:d.id,creatorPhone:x.creatorPhone,amountCents:Number(x.amountCents||0),status:x.status,createdAt:x.createdAt?.toDate?.()?.toISOString?.()||null,bankDetails:decryptBankDetails(x.bankDetailsEncrypted),adminNote:x.adminNote||''};}).sort((a,b)=>String(a.createdAt||'').localeCompare(String(b.createdAt||'')));res.json({requests});}));
router.post('/admin/withdrawals/:id/decision',asyncRoute(async(req,res)=>{if(!adminAllowed(req.user.phone))throw httpError(403,'Admin access required.');const decision=String(req.body.decision||'');if(!['approve','reject'].includes(decision))throw httpError(400,'Decision must be approve or reject.');const note=String(req.body.note||'').trim().slice(0,500);const ref=getDb().collection('withdrawalRequests').doc(String(req.params.id));let result;await getDb().runTransaction(async tx=>{const snap=await tx.get(ref);if(!snap.exists)throw httpError(404,'Withdrawal request not found.');const w=snap.data();if(w.status!=='pending')throw httpError(409,'This withdrawal has already been reviewed.');const now=admin.firestore.FieldValue.serverTimestamp();if(decision==='reject'){const creatorRef=getDb().collection('users').doc(w.creatorPhone);tx.set(creatorRef,{creatorEarningsCents:admin.firestore.FieldValue.increment(Number(w.amountCents||0))},{merge:true});tx.update(ref,{status:'rejected',adminNote:note,reviewedBy:req.user.phone,reviewedAt:now,updatedAt:now});tx.create(getDb().collection('walletLedger').doc(),{type:'withdrawal_rejected_refund',creatorPhone:w.creatorPhone,withdrawalId:ref.id,amountCents:Number(w.amountCents||0),adminPhone:req.user.phone,createdAt:now});}else{tx.update(ref,{status:'approved',adminNote:note,reviewedBy:req.user.phone,reviewedAt:now,updatedAt:now});tx.create(getDb().collection('walletLedger').doc(),{type:'withdrawal_approved_for_manual_payment',creatorPhone:w.creatorPhone,withdrawalId:ref.id,amountCents:Number(w.amountCents||0),adminPhone:req.user.phone,createdAt:now});}result={id:ref.id,status:decision==='approve'?'approved':'rejected'};});res.json({ok:true,...result});}));
router.get('/admin/earnings',asyncRoute(async(req,res)=>{if(!adminAllowed(req.user.phone))throw httpError(403,'Admin access required.');const snap=await getDb().collection('platformAccounts').doc('nt_owner').get();res.json({platformEarningsCents:Number(snap.data()?.platformEarningsCents||0)});}));
module.exports=router;
