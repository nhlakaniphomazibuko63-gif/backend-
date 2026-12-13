'use strict';
const express = require('express');
const { getDb, admin } = require('../lib/firebase');
const { httpError, asyncRoute, normPhone } = require('../lib/http');
const router = express.Router();
const {isBlockedEitherWay}=require('../lib/privacy');
const db = () => getDb();
const clean = (v, n = 300) => String(v ?? '').trim().slice(0, n);
router.post('/:peer/missed-call', asyncRoute(async (req, res) => {
  const caller = req.user.phone;
  const peer = normPhone(req.params.peer);
  const callId = clean(req.body.callId, 160);
  const mode = String(req.body.mode || 'audio');
  if (!peer || peer === caller) throw httpError(400, 'A valid other chat participant is required.');
  if (!callId) throw httpError(400, 'Call reference is required.');
  if (!['audio', 'video'].includes(mode)) throw httpError(400, 'Unsupported call type.');
  const [callerSnap, peerSnap, callSnap] = await Promise.all([
    db().collection('users').doc(caller).get(),
    db().collection('users').doc(peer).get(),
    db().collection('calls').doc(callId).get()
  ]);
  if (!callSnap.exists) throw httpError(404, 'Call record not found.');
  const callData = callSnap.data() || {};
  const isThisPair = (callData.caller === caller && callData.callee === peer)
    || (callData.caller === peer && callData.callee === caller);
  if (!isThisPair || !['missed', 'declined'].includes(String(callData.status || ''))
      || String(callData.type || 'audio') !== mode) {
    throw httpError(403, 'This missed-call record does not belong to this chat.');
  }
  if (!callerSnap.exists || !peerSnap.exists) throw httpError(404, 'Chat participant not found.');
  const callerData = callerSnap.data() || {}, peerData = peerSnap.data() || {};
  if (await isBlockedEitherWay(caller,peer) || (callerData.blockedContacts || {})[peer] || (peerData.blockedContacts || {})[caller]) {
    throw httpError(403, 'This chat is unavailable because one participant has blocked the other.');
  }
  const room = [caller, peer].sort().join('_');
  const name = clean(callerData.name || callerData.displayName || caller, 100);
  const ref = db().collection('chats').doc();
  await ref.create({
    room, chat: room, participants: [caller, peer].sort(), sender: name, senderPhone: caller,
    text: `Missed ${mode === 'video' ? 'video' : 'voice'} call`,
    type: 'missed_call', callId, time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    createdAt: Date.now()
  });
  res.status(201).json({ ok: true, id: ref.id, room });
}));
module.exports = router;
