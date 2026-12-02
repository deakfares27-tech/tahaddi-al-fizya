# Security Specification & Threat Model (`firestore.rules`)

## 1. Data Invariants
1. A user class (`/users/{userId}/classes/{classId}`) belongs exclusively to `userId` (`ownerId == request.auth.uid`) and can only be read or mutated by the verified authenticated owner.
2. A user question (`/users/{userId}/questions/{questionId}`) belongs exclusively to `userId` (`ownerId == request.auth.uid`) and can only be read or mutated by the verified authenticated owner.
3. A live session (`/liveSessions/{sessionId}`) can ONLY be created, listed, updated, or deleted by a verified authenticated supervisor (`supervisorId == request.auth.uid`). Single-document `get` requires a valid alphanumeric ID.
4. A live session's `status` strictly transitions forward: `waiting` -> `countdown` -> `active` -> `finished` (never reversed once `finished`).
5. A participant (`/liveSessions/{sessionId}/participants/{participantId}`) can only join (`create`) while the parent session exists and has `status == 'waiting'` (or `'countdown'`), and must initialize with `score == 0`, `correctCount == 0`, `answeredCount == 0`, `finished == false`, and `joinedAt == request.time`.
6. Once joined, a participant's identity (`participantId`, `sessionId`, `fullName`, `className`, `joinedAt`) is immutable. Score updates are strictly bounded (`score <= existing.score + 10`, `answeredCount == existing.answeredCount + 1`), permitted only while parent session `status == 'active'` and `existing.finished == false`.

## 2. "Dirty Dozen" Adversarial Payloads
1. Cross-user class read/write: User B tries to write `/users/userA/classes/c1` -> **PERMISSION_DENIED**.
2. Shadow/Ghost field on class creation: `{ name, level, students, ownerId, updatedAt, isAdmin: true }` -> **PERMISSION_DENIED** (`hasOnly` check).
3. Unverified email supervisor creating live session (`email_verified: false`) -> **PERMISSION_DENIED**.
4. Spoofed `supervisorId` on live session creation (`supervisorId: 'victim_uid'`) -> **PERMISSION_DENIED**.
5. Oversized `sessionId` (> 64 chars or invalid chars `../hack`) -> **PERMISSION_DENIED** (`isValidId`).
6. Collection-wide `list` scraping of `/liveSessions` by non-owner/unauthenticated user -> **PERMISSION_DENIED**.
7. Student attempting to create participant with pre-filled `score: 500` -> **PERMISSION_DENIED** (`score == 0` invariant).
8. Student attempting to join a `finished` session -> **PERMISSION_DENIED** (Master Gate checks parent `status`).
9. Student attempting to jump score by `+100` in one answer (`score: existing.score + 100`) -> **PERMISSION_DENIED**.
10. Student attempting to mutate `fullName` or `className` after joining -> **PERMISSION_DENIED** (Immutable check).
11. Student attempting to forge client `updatedAt` timestamp instead of `request.time` -> **PERMISSION_DENIED**.
12. Student attempting to update `score` after `finished == true` -> **PERMISSION_DENIED** (Terminal state lock).
