rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function signedIn() {
      return request.auth != null && request.auth.token.phone is string;
    }

    function myPhone() {
      return request.auth.token.phone;
    }

    function ownerOf(data) {
      return signedIn() && (data.userId == myPhone() || data.userPhone == myPhone());
    }

    function followingOwner(owner) {
      return signedIn()
        && exists(/databases/$(database)/documents/users/$(myPhone())/following/$(owner));
    }

    function friendsWith(owner) {
      return signedIn()
        && exists(/databases/$(database)/documents/users/$(myPhone())/contacts/$(owner))
        && exists(/databases/$(database)/documents/users/$(owner)/contacts/$(myPhone()));
    }

    function canReadReel(data) {
      return data.privacy == 'public'
        || ownerOf(data)
        || (data.privacy == 'followers' && data.userId is string && followingOwner(data.userId))
        || (data.privacy == 'friends' && data.userId is string && friendsWith(data.userId))
        || (data.privacy == 'contacts_only' && data.userId is string
          && exists(/databases/$(database)/documents/users/$(data.userId)/contacts/$(myPhone())))
        || (data.privacy == 'contacts_except' && data.userId is string
          && exists(/databases/$(database)/documents/users/$(data.userId)/contacts/$(myPhone()))
          && !(data.excludedUserIds is list && data.excludedUserIds.hasAny([myPhone()])))
        || (data.privacy == 'friends_except' && data.userId is string && friendsWith(data.userId)
          && !(data.excludedUserIds is list && data.excludedUserIds.hasAny([myPhone()])));
    }

    // User profiles retain phone-number document IDs.
    match /users/{phone} {
      allow read: if signedIn();
      allow create, update, delete: if signedIn() && myPhone() == phone;

      match /following/{targetPhone} {
        allow read: if signedIn() && myPhone() == phone;
        allow write: if false; // Follow changes go through the authenticated API.
      }

      match /followers/{followerPhone} {
        allow read: if signedIn() && (myPhone() == phone || myPhone() == followerPhone);
        allow write: if false;
      }

      match /contacts/{otherPhone} {
        allow read: if signedIn() && (myPhone() == phone || myPhone() == otherPhone);
        allow write: if signedIn() && myPhone() == phone;
      }
    }

    match /reels/{reelId} {
      allow read: if resource.data.privacy == 'public' || canReadReel(resource.data);
      // Reels and their engagement records are written through the authenticated API.
      allow create, update, delete: if false;

      match /comments/{commentId} {
        allow read: if canReadReel(get(/databases/$(database)/documents/reels/$(reelId)).data);
        allow write: if false;
      }

      match /likes/{phone} {
        allow read: if canReadReel(get(/databases/$(database)/documents/reels/$(reelId)).data);
        allow write: if false;
      }

      match /saves/{phone} {
        allow read: if signedIn() && myPhone() == phone;
        allow write: if false;
      }

      match /shares/{shareId} {
        allow read: if canReadReel(get(/databases/$(database)/documents/reels/$(reelId)).data);
        allow write: if false;
      }

      match /gifts/{giftId} {
        allow read: if canReadReel(get(/databases/$(database)/documents/reels/$(reelId)).data);
        allow write: if false;
      }

      match /viewers/{phone} {
        allow read: if canReadReel(get(/databases/$(database)/documents/reels/$(reelId)).data);
        allow write: if false;
      }

      match /liveComments/{commentId} {
        allow read: if canReadReel(get(/databases/$(database)/documents/reels/$(reelId)).data);
        allow write: if false;
      }
    }

    // -------------------- CALLS: caller + callee only --------------------
    function callExists(callId) {
      return exists(/databases/$(database)/documents/calls/$(callId));
    }

    function callData(callId) {
      return get(/databases/$(database)/documents/calls/$(callId)).data;
    }

    function isCallCaller(data) {
      return signedIn() && data.caller == myPhone();
    }

    function isCallCallee(data) {
      return signedIn() && data.callee == myPhone();
    }

    function isCallParticipant(data) {
      return isCallCaller(data) || isCallCallee(data);
    }

    function validHistoryClear() {
      return request.resource.data.historyClearedFor is list
        && request.resource.data.historyClearedFor.hasAll(
          resource.data.historyClearedFor is list ? resource.data.historyClearedFor : [])
        && request.resource.data.historyClearedFor.hasAny([myPhone()])
        && request.resource.data.historyClearedFor.size()
          == ((resource.data.historyClearedFor is list ? resource.data.historyClearedFor.size() : 0) + 1);
    }

    match /calls/{callId} {
      // Only the authenticated caller may create a call addressed to another user.
      allow create: if signedIn()
        && request.resource.data.caller == myPhone()
        && request.resource.data.callee is string
        && request.resource.data.callee.matches('^[0-9]{7,15}$')
        && request.resource.data.callee != myPhone()
        && request.resource.data.status == 'ringing'
        && request.resource.data.offer is map
        && request.resource.data.offer.type == 'offer'
        && request.resource.data.offer.sdp is string
        && request.resource.data.type in ['audio', 'video']
        && request.resource.data.createdAt is number
        && request.resource.data.keys().hasOnly([
          'caller', 'callee', 'room', 'displayName', 'type', 'offer', 'status', 'createdAt'
        ]);

      // Call document reads are private to the two named participants.
      allow read: if isCallParticipant(resource.data);

      // Caller/callee identity and the original offer cannot be changed.
      // The callee supplies the answer; participants may end/update call status
      // within their permitted role; each participant clears only their own history.
      allow update: if isCallParticipant(resource.data)
        && request.resource.data.caller == resource.data.caller
        && request.resource.data.callee == resource.data.callee
        && request.resource.data.offer == resource.data.offer
        && request.resource.data.diff(resource.data).affectedKeys().hasOnly([
          'answer', 'status', 'missed', 'endedAt', 'answeredAt',
          'durationSeconds', 'historyClearedFor'
        ])
        && (
          (request.resource.data.diff(resource.data).affectedKeys().hasOnly(['historyClearedFor'])
            && validHistoryClear())
          ||
          (isCallCaller(resource.data)
            && !request.resource.data.diff(resource.data).affectedKeys().hasAny([
              'answer', 'answeredAt', 'historyClearedFor'
            ])
            && (!request.resource.data.diff(resource.data).affectedKeys().hasAny(['status'])
              || request.resource.data.status in ['ringing', 'missed', 'ended'])
            && (!request.resource.data.diff(resource.data).affectedKeys().hasAny(['missed'])
              || request.resource.data.missed == true))
          ||
          (isCallCallee(resource.data)
            && !request.resource.data.diff(resource.data).affectedKeys().hasAny(['historyClearedFor'])
            && (!request.resource.data.diff(resource.data).affectedKeys().hasAny(['answer'])
              || (request.resource.data.answer is map
                && request.resource.data.answer.type == 'answer'
                && request.resource.data.answer.sdp is string))
            && (!request.resource.data.diff(resource.data).affectedKeys().hasAny(['status'])
              || request.resource.data.status in ['answered', 'missed', 'declined', 'ended'])
            && (!request.resource.data.diff(resource.data).affectedKeys().hasAny(['missed'])
              || request.resource.data.missed == true))
        );

      allow delete: if false;

      match /callerCandidates/{candidateId} {
        // Both participants must read the opposite side's ICE candidates to connect.
        allow read: if callExists(callId) && isCallParticipant(callData(callId));
        // Only the caller may publish caller-side ICE candidates.
        allow create: if callExists(callId)
          && isCallCaller(callData(callId))
          && request.resource.data.candidate is string;
        allow update, delete: if false;
      }

      match /calleeCandidates/{candidateId} {
        // Both participants must read the opposite side's ICE candidates to connect.
        allow read: if callExists(callId) && isCallParticipant(callData(callId));
        // Only the callee/recipient may publish callee-side ICE candidates.
        allow create: if callExists(callId)
          && isCallCallee(callData(callId))
          && request.resource.data.candidate is string;
        allow update, delete: if false;
      }
    }

    // -------------------- CHATS: exactly two participants --------------------
    function validChatParticipants(data) {
      return signedIn()
        && data.participants is list
        && data.participants.size() == 2
        && data.participants[0] is string
        && data.participants[1] is string
        && data.participants[0].matches('^[0-9]{7,15}$')
        && data.participants[1].matches('^[0-9]{7,15}$')
        && data.participants[0] != data.participants[1]
        && data.participants.hasAny([myPhone()])
        && data.room is string
        && data.chat == data.room
        && data.room == data.participants[0] + '_' + data.participants[1];
    }

    function validChatCreate() {
      return validChatParticipants(request.resource.data)
        && request.resource.data.senderPhone == myPhone()
        && request.resource.data.createdAt is number
        && request.resource.data.sender is string
        && request.resource.data.text is string;
    }

    match /chats/{messageId} {
      // A participants array containing exactly two distinct phone identities is
      // mandatory for every readable chat message. No room-ID-only legacy bypass.
      allow read: if validChatParticipants(resource.data);

      // New messages must carry the exact two-person participant list and be sent
      // by one of those two participants.
      allow create: if validChatCreate();

      // Participants may update permitted message state only; participant identity,
      // room, sender and creation time remain immutable.
      allow update: if validChatParticipants(resource.data)
        && validChatParticipants(request.resource.data)
        && request.resource.data.participants == resource.data.participants
        && request.resource.data.room == resource.data.room
        && request.resource.data.chat == resource.data.chat
        && request.resource.data.senderPhone == resource.data.senderPhone
        && request.resource.data.sender == resource.data.sender
        && request.resource.data.createdAt == resource.data.createdAt
        && request.resource.data.diff(resource.data).affectedKeys().hasOnly([
          'reactions', 'votes', 'text', 'media', 'deleted'
        ])
        && (!request.resource.data.diff(resource.data).affectedKeys().hasAny(['deleted'])
          || request.resource.data.deleted == true);

      allow delete: if validChatParticipants(resource.data);
    }

    match /coinPayments/{paymentId} {
      allow read: if signedIn() && resource.data.phone == myPhone();
      allow write: if false;
    }

    match /walletLedger/{entryId} {
      allow read: if signedIn() && resource.data.phone == myPhone();
      allow write: if false;
    }

    match /platformAccounts/{id} {
      allow read, write: if false;
    }

    // Deny every collection/document not explicitly allowed above.
    match /{document=**} {
      allow read, write: if false;
    }
  }
}