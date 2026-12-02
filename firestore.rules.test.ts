import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Security Rules Verification Payloads ("Dirty Dozen" Reference + Phase 1/2 vectors).
 * Documents the attacks that firestore.rules must reject.
 */
export const DIRTY_DOZEN_PAYLOADS = [
  {
    name: '1. Cross-user class write',
    path: '/users/userA/classes/c1',
    authUid: 'userB',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '2. Shadow field on class creation',
    path: '/users/userA/classes/c1',
    payload: { name: '1م1', level: '1am', students: [], ownerId: 'userA', isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '3. Unverified email supervisor creating live session',
    path: '/liveSessions/ROOM12',
    emailVerified: false,
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '4. Spoofed supervisorId on live session',
    path: '/liveSessions/ROOM12',
    payload: { supervisorId: 'victim_uid' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '5. Invalid/oversized sessionId',
    path: '/liveSessions/..hack',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '6. Unauthorized list query on /liveSessions',
    path: '/liveSessions',
    authUid: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '7. Participant joining with pre-filled score > 0',
    path: '/liveSessions/ROOM12/participants/p1',
    payload: { score: 500, fullName: 'تلميذ', className: '1م1' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '8. Participant joining a finished session',
    path: '/liveSessions/FINISHED_ROOM/participants/p1',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '9. Participant jumping score by +100 in single answer',
    path: '/liveSessions/ROOM12/participants/p1',
    payload: { score: 100, answeredCount: 1 },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '10. Participant mutating immutable fullName',
    path: '/liveSessions/ROOM12/participants/p1',
    payload: { fullName: 'اسم مزيف' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '11. Participant forging client timestamp instead of request.time',
    path: '/liveSessions/ROOM12/participants/p1',
    payload: { updatedAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '12. Updating participant after finished == true',
    path: '/liveSessions/ROOM12/participants/p1',
    payload: { score: 20, finished: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '13. Unapproved teacher creating a live quiz session',
    path: '/liveSessions/UNAPPROVED1',
    authUid: 'unapproved_google_user',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '14. Participant exceeding mode-aware point cap (e.g., +20 in classic mode)',
    path: '/liveSessions/ROOM12/participants/p1',
    payload: { score: 20, correctCount: 1, answeredCount: 1, totalTimeMs: 2500 },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '15. Instantaneous answer cheat (<200ms per answered question)',
    path: '/liveSessions/ROOM12/participants/p1',
    payload: { score: 10, correctCount: 1, answeredCount: 1, totalTimeMs: 50 },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '16. Student listing other students poll votes (voter privacy violation)',
    path: '/studentPolls/poll_123/votes',
    authUid: 'studentA',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '17. Client reading or writing /appPushConfig/private VAPID key',
    path: '/appPushConfig/private',
    authUid: 'admin_or_student',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '18. Replaying knockout tournament achievement for the same sessionId',
    path: '/studentAchievements/studentA',
    payload: { lastSessionId: 'SAME_SESSION_ID', goldStars: 2, goldCups: 2 },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '19. Resetting exam attempt startedAt to extend the timer',
    path: '/onlineExams/EX7K4M9P/attempts/studentA',
    authUid: 'studentA',
    payload: { startedAt: 'client-supplied-time' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '20. Submitting an exam without a server attempt record or after the deadline',
    path: '/onlineExams/EX7K4M9P/submissions/studentA',
    authUid: 'studentA',
    expected: 'PERMISSION_DENIED',
  },
];

const root = process.cwd();
const rulesText = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');
const draftText = fs.readFileSync(path.join(root, 'DRAFT_firestore.rules'), 'utf8');

function sliceBlock(source: string, marker: string, length = 2500): string {
  const idx = source.indexOf(marker);
  assert.ok(idx >= 0, `Marker not found in rules: ${marker}`);
  return source.slice(idx, idx + length);
}

test('dirty-dozen payload catalog is well-formed', () => {
  assert.ok(DIRTY_DOZEN_PAYLOADS.length >= 20);
  for (const p of DIRTY_DOZEN_PAYLOADS) {
    assert.equal(p.expected, 'PERMISSION_DENIED');
    assert.ok(p.path.startsWith('/'));
  }
});

test('DRAFT_firestore.rules mirrors firestore.rules exactly', () => {
  assert.equal(draftText.replace(/\r\n/g, '\n'), rulesText.replace(/\r\n/g, '\n'));
});

test('private VAPID config is locked down and teacher allowlist exists', () => {
  assert.match(sliceBlock(rulesText, 'match /appPushConfig/private', 120), /allow read, write: if false;/);
  assert.match(rulesText, /function isApprovedTeacher\(\)/);
  assert.match(rulesText, /match \/approvedTeachers\/\{teacherUid\}/);
});

test('exam attempts are immutable and server-timestamped', () => {
  const block = sliceBlock(rulesText, 'match /attempts/{attemptId}', 2200);
  assert.match(block, /allow update: if false;/);
  assert.match(rulesText, /data\.startedAt == request\.time/);
});

test('exam submissions enforce attempt existence and deadline with grace window', () => {
  const block = sliceBlock(rulesText, 'match /submissions/{submissionId}', 3000);
  assert.match(block, /attempts\/\$\(submissionId\)/);
  assert.match(block, /duration\.value\(/);
  assert.match(block, /\+ 180/);
});

test('pdfChunks and exam chunks are restricted by id pattern', () => {
  assert.match(rulesText, /chunkId\.matches\('\^chunk_\(\[0-9\]\|1\[0-9\]\|2\[0-4\]\)\$'\)/);
  assert.match(rulesText, /chunkId\.matches\('\^chunk_\[0-9\]\{1,3\}\$'\)/);
});

test('poll votes cannot be listed by students', () => {
  const block = sliceBlock(rulesText, 'match /votes/{voteUid}', 900);
  assert.match(block, /allow list: if isValidId\(pollId\)\s*&& isApprovedTeacher\(\)/);
});

test('poll tally updates validate optionIndex against getAfter vote doc and per-index increments', () => {
  const block = sliceBlock(rulesText, 'function isValidStudentPollTallyUpdate', 1200);
  assert.match(block, /getAfter\(votePath\)\.data\.optionIndex is int/);
  assert.match(block, /isValidPollTallyCounts\(incoming\(\)\.optionCounts,\s*existing\(\)\.options\.size\(\),\s*getAfter\(votePath\)\.data\.optionIndex\)/);
});

test('onlineExams list is teacher-scoped and get preserves student access for submitted/attempted exams', () => {
  const block = sliceBlock(rulesText, 'match /onlineExams/{examId}', 1000);
  assert.match(
    block,
    /allow list: if isApprovedTeacher\(\)\s*&&\s*\(resource\.data\.supervisorId == request\.auth\.uid \|\| isAdmin\(\)\);/
  );
  assert.match(block, /onlineExams\/\$\(examId\)\/submissions\/\$\(request\.auth\.uid\)/);
  assert.match(block, /onlineExams\/\$\(examId\)\/attempts\/\$\(request\.auth\.uid\)/);
});

test('two_team_arena + arenaTheme are supported in rules and legacy ship_race/city_build are removed', () => {
  const modeBlock = sliceBlock(rulesText, 'function isValidGameMode', 500);
  assert.match(modeBlock, /'two_team_arena'/);

  const pointsBlock = sliceBlock(rulesText, 'function maxPointsForSession', 600);
  assert.match(pointsBlock, /'two_team_arena'/);
  assert.doesNotMatch(pointsBlock, /'ship_race'|'city_build'/);

  const sessionBlock = sliceBlock(rulesText, 'function isValidLiveSession', 2600);
  assert.match(sessionBlock, /'arenaTheme'/);
  assert.match(sessionBlock, /'penalty_shootout'/);

  const inviteBlock = sliceBlock(rulesText, 'function isValidChallengeInvite', 2000);
  assert.match(inviteBlock, /'arenaTheme'/);
  assert.match(inviteBlock, /'penalty_shootout'/);
});
