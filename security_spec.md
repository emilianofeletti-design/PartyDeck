# Security Specification — Tavolo Sociale Multiplayer Rooms

## 1. Data Invariants
1. **Zero PII in Shared Documents**: `rooms`, `members`, and `secrets` never store email addresses, phone numbers, or physical addresses—only Firebase `uid` and public game nicknames (`displayName`, max 30 chars).
2. **Master Gate Membership**: Access to `/rooms/{roomId}/members/{memberId}` and `/rooms/{roomId}/secrets/{memberId}` requires fetching parent `/rooms/{roomId}` and verifying `request.auth.uid in room.data.memberUids`.
3. **Secret Isolation**: `/rooms/{roomId}/secrets/{memberId}` is readable ONLY when `request.auth.uid == memberId` and the user is a current member of `{roomId}`.
4. **Atomic Room Creation & Joining**: Creating a room requires `existsAfter` on the host's `members/{uid}` document; joining a room requires `existsAfter` on the joining user's `members/{uid}` document and strictly increments `memberUids` by 1 (max 8 players).
5. **Terminal State Locking**: Once a room reaches `status == 'closed'`, all subsequent updates are denied.
6. **Temporal Integrity**: `createdAt`, `joinedAt`, and `updatedAt` must equal `request.time`.
7. **Immutable Identity Fields**: `roomId`, `hostUid`, `uid`, `createdAt`, `joinedAt` cannot be modified after creation.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unverified Email Write**: Authenticated user with `email_verified: false` attempts to create `/rooms/TAVOLO-1111`.
2. **Identity Spoofing on Room Create**: User A sets `hostUid: "user-B"` when creating `/rooms/TAVOLO-1111`.
3. **Shadow Field Injection**: Member updates `/rooms/TAVOLO-1111` adding ghost field `isAdmin: true`.
4. **ID Poisoning**: Attacker creates `/rooms/../../bad$id` or a 200-character document ID.
5. **Denial of Wallet String Flood**: Attacker sets `displayName` to a 5,000-character string.
6. **Client Timestamp Forgery**: Attacker sets `createdAt` or `updatedAt` to a past timestamp instead of `request.time`.
7. **Non-Member Game Sabotage**: Outsider not in `memberUids` attempts to overwrite `gameState`.
8. **Host Hijacking on Join**: Joining user attempts to set `isHost: true` in `/rooms/{roomId}/members/{uid}`.
9. **Closed Room Mutation**: Host or member attempts to update `gameState` or join a room where `status == 'closed'`.
10. **Secret Peeking**: Player A attempts to `get` `/rooms/{roomId}/secrets/{playerB_uid}` to see the Maschera Veneziana infiltrator.
11. **Room Roster Overflow**: 9th user attempts to join when `memberUids.size() == 8`.
12. **Unauthorized Collection Scrape**: User attempts `list` on `/rooms` without filtering to rooms containing their own UID, or attempts `list` on `/rooms/{roomId}/secrets`.
