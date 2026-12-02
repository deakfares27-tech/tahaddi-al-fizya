import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, type ChildProcess } from 'node:child_process';
import {
  _setServerClockOffsetForTest,
  extractFirestoreMillis,
  getServerNowMs,
} from '../utils/serverTime';
import {
  isPrivateOrLocalHostname,
  hasPublicApiServerForRemoteStudents,
} from '../utils/apiClient';
import { computeNextBotStep } from '../utils/botSimulation';
import {
  claimChallengeNotificationPopup,
  extractRoomTargetFromRaw,
} from '../utils/capacitorStudentBridge';
import { isDownloadAppRoute, isLiveJoinEntryRoute } from '../utils/routeHelpers';
import { validateStrictStudentIdentity } from '../utils/deviceIdentity';
import {
  pickBalancedRandomBatch,
  pickCustomPerTypeBatch,
  pickMatchedQuestionPair,
} from '../utils/questionSelection';
import {
  CHEMICAL_EQUATIONS,
  computeEquationBalance,
  splitFormulaTokens,
} from '../data/chemicalEquations';
import {
  playNotificationChime,
  playTone,
  playTugSound,
} from '../utils/soundEffects';
import {
  NEW_CHALLENGE_MODES,
  buildAndFoldSpeedDuelPairs,
  computeBossMaxHp,
  computeQuestionScoreWithMultipliers,
  computeRoundMicroAwardsFromParticipants,
  computeRoundMicroAwardsFromRankings,
  foldBossRaidMoves,
  foldPointHeistMoves,
  foldRelayChainMoves,
  foldTerritoryMoves,
} from '../utils/challengeModes';
import {
  normalizeGitHubRepoInput,
  parseGitHubReleasePayload,
} from '../utils/githubRelease';
import { QUESTIONS_2AM_MATCHING } from '../data/questions2am/matching';
import {
  TWO_TEAM_ARENA_MODES,
  getLiveGameModeDisplayLabel,
  isClassBattleSession,
  isTwoTeamArenaMode,
  resolveArenaTheme,
} from '../types';
import { computeTargetWheelRotation } from '../components/challenges/SpinWheelSvg';

test('getServerNowMs applies the synced offset', () => {
  _setServerClockOffsetForTest(5000);
  const delta = getServerNowMs() - Date.now();
  assert.ok(Math.abs(delta - 5000) < 50);
  _setServerClockOffsetForTest(0);
});

test('extractFirestoreMillis handles Timestamp-like values and fallbacks', () => {
  assert.equal(extractFirestoreMillis({ toMillis: () => 1_800_000_000_123 }), 1_800_000_000_123);
  assert.equal(extractFirestoreMillis({ seconds: 1_800_000_000, nanoseconds: 500_000_000 }), 1_800_000_000_500);
  assert.equal(extractFirestoreMillis(1_800_000_000_000), 1_800_000_000_000);
  assert.equal(extractFirestoreMillis(null, 42), 42);
  assert.equal(extractFirestoreMillis('bad', 7), 7);
});

const PORT = '3124';
const BASE = `http://127.0.0.1:${PORT}`;
let serverProc: ChildProcess | null = null;

async function waitForHealth(): Promise<void> {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`${BASE}/api/health`);
      if (r.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Server did not become healthy in time');
}

before(async () => {
  serverProc = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
    env: { ...process.env, PORT, NODE_ENV: 'production' },
    stdio: 'ignore',
  });
  await waitForHealth();
});

after(() => {
  if (serverProc) {
    try {
      serverProc.kill();
    } catch {
      // already exited
    }
    serverProc.unref();
  }
  for (const f of ['.vapid-keys.json', '.answer-seal.secret']) {
    try {
      fs.rmSync(path.join(process.cwd(), f), { force: true });
    } catch {
      // ignore
    }
  }
});

test('GET /api/time returns a plausible server timestamp', async () => {
  const res = await fetch(`${BASE}/api/time`);
  assert.equal(res.status, 200);
  const data = (await res.json()) as { serverNowMs: number };
  assert.ok(Math.abs(data.serverNowMs - Date.now()) < 5000);
});

test('security headers are present and x-powered-by is hidden', async () => {
  const res = await fetch(`${BASE}/api/health`);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-frame-options'), 'SAMEORIGIN');
  assert.equal(res.headers.get('cross-origin-opener-policy'), 'same-origin-allow-popups');
  assert.equal(res.headers.get('x-powered-by'), null);
});

test('protected endpoints reject unauthenticated requests', async () => {
  const expectations: Array<[string, number]> = [
    ['/api/riddle', 401],
    ['/api/shorten-url', 401],
    ['/api/sessions/seal-questions', 401],
    ['/api/sessions/check-answer', 401],
    ['/api/sessions/lifeline', 401],
    ['/api/push/ensure-config', 403],
    ['/api/push/send', 403],
  ];
  for (const [route, status] of expectations) {
    const res = await fetch(`${BASE}${route}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    assert.equal(res.status, status, `${route} expected ${status}, got ${res.status}`);
  }
});

test('public VAPID key never exposes the private key', async () => {
  const res = await fetch(`${BASE}/api/push/public-key`);
  assert.equal(res.status, 200);
  const json = (await res.json()) as Record<string, unknown>;
  assert.ok(typeof json.publicKey === 'string');
  assert.equal('privateKey' in json, false);
});

test('isPrivateOrLocalHostname identifies local/LAN hosts vs public domains', () => {
  assert.equal(isPrivateOrLocalHostname('localhost'), true);
  assert.equal(isPrivateOrLocalHostname('127.0.0.1'), true);
  assert.equal(isPrivateOrLocalHostname('192.168.1.15'), true);
  assert.equal(isPrivateOrLocalHostname('10.0.0.8'), true);
  assert.equal(isPrivateOrLocalHostname('172.16.4.2'), true);
  assert.equal(isPrivateOrLocalHostname('quiz-bat.web.app'), false);
  assert.equal(isPrivateOrLocalHostname('api.example.com'), false);
  assert.equal(hasPublicApiServerForRemoteStudents(), false);
});

test('computeNextBotStep stays within Firestore rule bounds for team and arena modes', () => {
  const stepTeams = computeNextBotStep(
    { answeredCount: 0, correctCount: 0, score: 0, currentIndex: 0, totalTimeMs: 0 },
    { gameMode: 'teams', questionDurationSeconds: 20, questions: [{}, {}] as never[] },
    () => 0.1
  );
  assert.equal(stepTeams.answeredDelta, 1);
  assert.equal(stepTeams.nextAnswered, 1);
  assert.equal(stepTeams.isCorrect, true);
  assert.equal(stepTeams.pointsEarned, 10);
  assert.equal(stepTeams.nextScore, 10);
  assert.equal(stepTeams.isFinished, false);
  assert.ok(stepTeams.elapsedMs >= 200 && stepTeams.elapsedMs <= 120000);

  const stepArena = computeNextBotStep(
    { answeredCount: 1, correctCount: 1, score: 20, currentIndex: 1, totalTimeMs: 1200 },
    { gameMode: 'tug_of_war', questionDurationSeconds: 20, questions: [{}, {}] as never[] },
    () => 0.05
  );
  assert.equal(stepArena.nextAnswered, 2);
  assert.equal(stepArena.pointsEarned, 20);
  assert.equal(stepArena.nextScore, 40);
  assert.equal(stepArena.isFinished, true);
});

test('CORS allowlist accepts Capacitor/localhost origins and rejects untrusted origins', async () => {
  const capRes = await fetch(`${BASE}/api/time`, {
    method: 'OPTIONS',
    headers: { Origin: 'https://localhost' },
  });
  assert.equal(capRes.status, 204);
  assert.equal(capRes.headers.get('access-control-allow-origin'), 'https://localhost');
  assert.match(capRes.headers.get('access-control-allow-headers') || '', /Authorization/i);

  const schemeRes = await fetch(`${BASE}/api/time`, {
    method: 'OPTIONS',
    headers: { Origin: 'capacitor://localhost' },
  });
  assert.equal(schemeRes.status, 204);
  assert.equal(schemeRes.headers.get('access-control-allow-origin'), 'capacitor://localhost');

  const evilRes = await fetch(`${BASE}/api/time`, {
    method: 'OPTIONS',
    headers: { Origin: 'https://evil.example.com' },
  });
  assert.equal(evilRes.status, 403);
  assert.equal(evilRes.headers.get('access-control-allow-origin'), null);
});

test('server.ts and sw.ts guard normalizeSameOriginTargetUrl against // and /\\ open redirects', () => {
  const root = process.cwd();
  for (const relPath of ['server.ts', 'sw.ts']) {
    const src = fs.readFileSync(path.join(root, relPath), 'utf8');
    assert.match(src, /function normalizeSameOriginTargetUrl/);
    assert.match(src, /startsWith\('\/\/'\)/);
    assert.match(src, /startsWith\('\/\\\\'\)/);
    assert.match(src, /https:\/\/example\.invalid/);
  }
});

test('extractRoomTargetFromRaw rejects STUDENT-ALERT tag and preserves tab/examId/sessionId routing', () => {
  const alertTarget = extractRoomTargetFromRaw(
    '/?student_app=1&tab=notifications',
    'student-alert',
    '',
    'notifications'
  );
  assert.deepEqual(alertTarget, { tab: 'notifications' });

  const examTarget = extractRoomTargetFromRaw('/?student_app=1&exam=EX7K4M9P');
  assert.deepEqual(examTarget, { examId: 'EX7K4M9P' });

  const roomTarget = extractRoomTargetFromRaw('/?student_app=1&session=PHYS42', 'PHYS42');
  assert.deepEqual(roomTarget, { sessionId: 'PHYS42' });
});

test('isLiveJoinEntryRoute routes /join and ?join=1 to live student join', () => {
  assert.equal(isLiveJoinEntryRoute('', '/join'), true);
  assert.equal(isLiveJoinEntryRoute('?join=1', '/'), true);
  assert.equal(isLiveJoinEntryRoute('?student_app=1', '/'), false);
});

test('questionSelection guards empty pool and preserves firstPart IDs across cycle reset', () => {
  assert.throws(() => pickMatchedQuestionPair([], [], []), /must not be empty/);

  const pool = [
    { id: 1, type: 'mcq' as const, question: 'Q1', options: ['a', 'b'], correctAnswer: 0, level: '1am' as const },
    { id: 2, type: 'mcq' as const, question: 'Q2', options: ['a', 'b'], correctAnswer: 0, level: '1am' as const },
    { id: 3, type: 'true_false' as const, question: 'Q3', options: ['صح', 'خطأ'], correctAnswer: 0, level: '1am' as const },
  ];
  const balanced = pickBalancedRandomBatch(pool, 2, [1, 2]);
  assert.equal(balanced.cycleReset, true);
  assert.ok(balanced.nextUsedIds.includes(3), 'firstPart ID 3 must stay in nextUsedIds after reset');

  const custom = pickCustomPerTypeBatch(pool, { mcq: 2 }, [1], 10);
  assert.equal(custom.cycleReset, true);
  assert.ok(custom.nextUsedIds.includes(2), 'firstPart ID 2 must stay in nextUsedIds after reset');
});

test('eq-butane requires coefficients > 9 and LiveEquationBalanceQuestion allows up to 20', () => {
  const butane = CHEMICAL_EQUATIONS.find((eq) => eq.id === 'eq-butane');
  assert.ok(butane, 'eq-butane must exist');
  const maxCoeff = Math.max(
    ...butane.reactants.map((r) => r.solution),
    ...butane.products.map((p) => p.solution)
  );
  assert.equal(maxCoeff, 13);
  const liveWidgetSrc = fs.readFileSync(
    path.join(process.cwd(), 'components', 'LiveChallengeWidgets.tsx'),
    'utf8'
  );
  assert.match(liveWidgetSrc, /Math\.min\(20,\s*Math\.max\(1/);
  assert.doesNotMatch(liveWidgetSrc, /coeffs\[idx\] >= 9/);
});

test('server.ts restricts teacher endpoints and omits solution on wrong check-answer guesses', () => {
  const serverSrc = fs.readFileSync(path.join(process.cwd(), 'server.ts'), 'utf8');
  for (const route of ['/api/riddle', '/api/shorten-url', '/api/sessions/seal-questions']) {
    const idx = serverSrc.indexOf(`'${route}'`);
    assert.ok(idx >= 0, `Route ${route} must exist`);
    const slice = serverSrc.slice(idx, idx + 450);
    assert.match(slice, /isApprovedTeacherClaims\(req,\s*user\)/);
  }
  const checkIdx = serverSrc.indexOf("'/api/sessions/check-answer'");
  assert.ok(checkIdx >= 0);
  const checkSlice = serverSrc.slice(checkIdx, checkIdx + 5500);
  assert.match(checkSlice, /existingAttempt\.count >= 2/);
  assert.match(checkSlice, /\?\s*\{\s*isCorrect:\s*true,\s*solution:/);
  assert.match(checkSlice, /:\s*\{\s*isCorrect:\s*false\s*\}/);
});

test('matching question 4202 describes iron+sulfur cold mixture as heterogeneous and CSV sanitizer neutralizes formulas', () => {
  const q4202 = QUESTIONS_2AM_MATCHING.find((q) => q.id === 4202);
  assert.ok(q4202 && q4202.pairs);
  assert.equal(
    q4202.pairs[0].right,
    'خليط غير متجانس يمكن فصله بسهولة بالمغناطيس'
  );
  const analyticsSrc = fs.readFileSync(
    path.join(process.cwd(), 'components', 'SupervisorAnalyticsView.tsx'),
    'utf8'
  );
  assert.ok(analyticsSrc.includes('/^[=+\\-@\\t\\r]/.test(raw)'));
});

test('claimChallengeNotificationPopup deduplicates same room+pingNonce and allows higher pingNonce', () => {
  const store = new Map<string, string>();
  const prevWindow = (globalThis as Record<string, unknown>).window;
  (globalThis as Record<string, unknown>).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
    },
  };

  try {
    const room = `ROOM_${Date.now()}`;
    assert.equal(claimChallengeNotificationPopup(room, 0), true);
    assert.equal(claimChallengeNotificationPopup(room, 0), false);
    assert.equal(claimChallengeNotificationPopup(` ${room.toLowerCase()} `, 0), false);

    // Higher pingNonce (re-ping from supervisor) must be allowed once, then deduped
    assert.equal(claimChallengeNotificationPopup(room, 1), true);
    assert.equal(claimChallengeNotificationPopup(room, 1), false);

    // Empty sessionId does not block general non-room notifications
    assert.equal(claimChallengeNotificationPopup('', 0), true);

    const persisted = JSON.parse(
      store.get('istijwabi_popped_challenge_notifs_v1') || '[]'
    ) as string[];
    assert.ok(persisted.includes(`${room}:0`));
    assert.ok(persisted.includes(`${room}:1`));
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      (globalThis as Record<string, unknown>).window = prevWindow;
    }
  }
});

test('Windows Supervisor desktop files, iOS Student config, and «تحدي الفيزياء» branding exist', () => {
  const root = process.cwd();
  const requiredFiles = [
    'desktop/main.cjs',
    'desktop/preload.cjs',
    'desktop/icon.ico',
    'desktop/Start-Supervisor-Windows.bat',
    'desktop/Create-Supervisor-Desktop-Shortcut.ps1',
    'desktop/README-WINDOWS.md',
    'ios/App/App/Info.plist',
    'ios/App/App/AppDelegate.swift',
    'ios/App/App/Assets.xcassets/AppIcon.appiconset/Contents.json',
    'ios/README-IOS.md',
    '.github/workflows/ios-build.yml',
  ];
  for (const rel of requiredFiles) {
    assert.equal(fs.existsSync(path.join(root, rel)), true, `Missing required file: ${rel}`);
  }

  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')) as {
    scripts?: Record<string, string>;
  };
  assert.equal(pkg.scripts?.['desktop:supervisor'], 'electron desktop/main.cjs');
  assert.equal(pkg.scripts?.['ios:sync'], 'npm run build && npx cap sync ios');

  const capConfig = fs.readFileSync(path.join(root, 'capacitor.config.ts'), 'utf8');
  assert.match(capConfig, /appName:\s*'تحدي الفيزياء'/);

  const infoPlist = fs.readFileSync(path.join(root, 'ios/App/App/Info.plist'), 'utf8');
  assert.match(infoPlist, /<string>تحدي الفيزياء<\/string>/);
  assert.match(infoPlist, /<string>remote-notification<\/string>/);

  const studentPortal = fs.readFileSync(
    path.join(root, 'components/StudentPortalApp.tsx'),
    'utf8'
  );
  assert.doesNotMatch(studentPortal, /triggerTenSecondAlert|floatingAlert|alertSecondsLeft/);
});

test('validateStrictStudentIdentity requires fullName (2+ words), className, and gender', () => {
  const singleWord = validateStrictStudentIdentity({
    fullName: 'أحمد',
    className: '3م1',
    gender: 'male',
  });
  assert.equal(singleWord.ok, false);

  const missingGender = validateStrictStudentIdentity({
    fullName: 'أحمد بن علي',
    className: '3م1',
    gender: '',
  });
  assert.equal(missingGender.ok, false);

  const missingClass = validateStrictStudentIdentity({
    fullName: 'أحمد بن علي',
    className: '',
    gender: 'male',
  });
  assert.equal(missingClass.ok, false);

  const valid = validateStrictStudentIdentity({
    fullName: 'أحمد بن علي',
    className: '3م1',
    gender: 'male',
  });
  assert.equal(valid.ok, true);
});

test('isDownloadAppRoute and /api/app-release endpoints work and enforce teacher auth on upload/delete', async () => {
  assert.equal(isDownloadAppRoute('', '/download'), true);
  assert.equal(isDownloadAppRoute('?download=1', '/'), true);
  assert.equal(isDownloadAppRoute('', '/'), false);

  const infoRes = await fetch(`${BASE}/api/app-release/info`);
  assert.equal(infoRes.status, 200);
  const infoJson = (await infoRes.json()) as { available?: boolean; downloadPath?: string };
  assert.equal(typeof infoJson.available, 'boolean');
  assert.equal(infoJson.downloadPath, '/api/app-release/download');

  const unauthUpload = await fetch(`${BASE}/api/app-release/upload?fileName=test.apk`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: Buffer.from('PK\x03\x04' + '0'.repeat(2048)),
  });
  assert.equal(unauthUpload.status, 403);

  const unauthDelete = await fetch(`${BASE}/api/app-release`, {
    method: 'DELETE',
  });
  assert.equal(unauthDelete.status, 403);

  const root = process.cwd();
  assert.equal(
    fs.existsSync(
      path.join(root, 'android/app/src/main/java/dz/fares/istijwabi/student/DeviceIdentityPlugin.java')
    ),
    true
  );
  assert.equal(fs.existsSync(path.join(root, 'components/ConnectedStudentsModal.tsx')), true);
  assert.equal(fs.existsSync(path.join(root, 'components/AppReleasePortal.tsx')), true);
});

test('unified two_team_arena helpers, class_battle merge, and bot scoring handle new and legacy sessions', () => {
  assert.equal(isTwoTeamArenaMode('two_team_arena'), true);
  assert.equal(isTwoTeamArenaMode('classic'), false);
  assert.equal(isTwoTeamArenaMode(undefined), false);

  for (const theme of TWO_TEAM_ARENA_MODES) {
    assert.equal(isTwoTeamArenaMode(theme), true);
    assert.equal(resolveArenaTheme('two_team_arena', theme), theme);
    assert.equal(resolveArenaTheme(theme, undefined), theme);
  }
  assert.equal(resolveArenaTheme('two_team_arena', undefined), 'tug_of_war');
  assert.equal(resolveArenaTheme('classic', undefined), 'tug_of_war');

  assert.equal(
    getLiveGameModeDisplayLabel('two_team_arena', 'rocket_race'),
    'مواجهة فريقين (سباق الصواريخ الفضائي)'
  );
  assert.equal(getLiveGameModeDisplayLabel('two_team_arena'), 'مواجهة فريقين');
  assert.equal(getLiveGameModeDisplayLabel(undefined), 'كلاسيكي (فردي)');

  assert.equal(isClassBattleSession({ gameMode: 'class_battle' }), true);
  assert.equal(isClassBattleSession({ gameMode: 'teams', teamAssignment: 'by_class' }), true);
  assert.equal(isClassBattleSession({ gameMode: 'teams', teamAssignment: 'auto' }), false);
  assert.equal(isClassBattleSession(null), false);

  const botTwoTeam = computeNextBotStep(
    { answeredCount: 0, correctCount: 0, score: 0, currentIndex: 0, totalTimeMs: 0 },
    { gameMode: 'two_team_arena', questionDurationSeconds: 20, questions: [{}, {}] as never[] },
    () => 0.05
  );
  assert.equal(botTwoTeam.pointsEarned, 20);
  assert.equal(botTwoTeam.nextScore, 20);
});

test('computeTargetWheelRotation lands on target slice across edge cases and spin wheel/equation/sound are unified', () => {
  for (const count of [1, 2, 8, 16]) {
    const sliceAngle = 360 / count;
    for (let idx = 0; idx < count; idx++) {
      const nextRot = computeTargetWheelRotation(137, idx, count, 5);
      assert.ok(nextRot > 137 + 4 * 360);
      const centerAngle = (idx + 0.5) * sliceAngle;
      const landedTop = (centerAngle + nextRot) % 360;
      const distFromZero = Math.min(landedTop, 360 - landedTop);
      assert.ok(distFromZero < 1e-6, `slice ${idx}/${count} landed at ${landedTop}`);
    }
  }

  const root = process.cwd();
  const hostSrc = fs.readFileSync(path.join(root, 'components/LiveQuizHost.tsx'), 'utf8');
  assert.match(hostSrc, /10 أنماط وتحديات تفاعلية/);
  assert.doesNotMatch(hostSrc, /setTeamAssignment\('by_class'\)/);
  assert.doesNotMatch(hostSrc, /8 أنماط وتحديات تفاعلية/);
  assert.doesNotMatch(
    hostSrc,
    /TEAM_ARENA_META\[target\.gameMode\]/,
    'startCountdownNow must resolve arenaTheme via resolveArenaTheme before indexing TEAM_ARENA_META'
  );
  assert.match(
    hostSrc,
    /TEAM_ARENA_META\[resolveArenaTheme\(target\.gameMode,\s*target\.arenaTheme\)\]/
  );
  assert.match(
    hostSrc,
    /mode=\{isClassBattleSession\(session\)\s*\?\s*'class_battle'\s*:\s*'teams'\}/
  );

  const widgetsSrc = fs.readFileSync(path.join(root, 'components/LiveChallengeWidgets.tsx'), 'utf8');
  assert.doesNotMatch(widgetsSrc, /نجم السحب|فريق الذرة \(1\)|فريق الطاقة \(2\)/);

  const portalSrc = fs.readFileSync(path.join(root, 'components/StudentPortalApp.tsx'), 'utf8');
  assert.match(portalSrc, /getLiveGameModeDisplayLabel/);
  assert.doesNotMatch(portalSrc, /LIVE_GAME_MODE_LABELS\[/);

  const supervisorSrc = fs.readFileSync(path.join(root, 'components/SupervisorApp.tsx'), 'utf8');
  assert.match(supervisorSrc, /5 ألعاب · 8 حلبات فريقين/);

  const tugSrc = fs.readFileSync(path.join(root, 'components/challenges/TugOfWarChallenge.tsx'), 'utf8');
  assert.doesNotMatch(tugSrc, /فريق النجوم|فريق الصقور|انتهى تحدي شدّ الحبل/);

  const hubSrc = fs.readFileSync(path.join(root, 'components/InteractiveChallengesHub.tsx'), 'utf8');
  assert.match(hubSrc, /'two_team_arena'/);

  for (const rel of [
    'components/challenges/PassTheTorchChallenge.tsx',
    'components/challenges/ChallengeMotionArenas.tsx',
    'components/LiveChallengeWidgets.tsx',
    'components/challenges/KnockoutWheelTournament.tsx',
    'components/StudentPortalApp.tsx',
  ]) {
    const src = fs.readFileSync(path.join(root, rel), 'utf8');
    assert.doesNotMatch(src, /AudioContext/, `${rel} should delegate AudioContext to utils/soundEffects.ts`);
  }
});

test('chemical equation balance, formula tokenizer, and shared soundEffects runtime behave safely', async () => {
  const water = CHEMICAL_EQUATIONS.find((e) => e.id === 'eq-water');
  assert.ok(water);
  const unbalanced = computeEquationBalance(water, [1, 1], [1]);
  assert.equal(unbalanced.isBalanced, false);
  assert.equal(unbalanced.isSimplest, false);

  const nonSimplest = computeEquationBalance(water, [4, 2], [4]);
  assert.equal(nonSimplest.isBalanced, true);
  assert.equal(nonSimplest.isSimplest, false);
  assert.equal(nonSimplest.commonDivisor, 2);

  const simplest = computeEquationBalance(water, [2, 1], [2]);
  assert.equal(simplest.isBalanced, true);
  assert.equal(simplest.isSimplest, true);

  assert.deepEqual(splitFormulaTokens('C4H10'), [
    { text: 'C', isSub: false },
    { text: '4', isSub: true },
    { text: 'H', isSub: false },
    { text: '10', isSub: true },
  ]);

  // Node SSR/test environment: soundEffects must no-op without throwing
  assert.doesNotThrow(() => {
    playTone(440, 0.1);
    playTugSound('victory');
    playNotificationChime();
  });

  // Mock suspended AudioContext: must resume before scheduling oscillator
  let startsCount = 0;
  let resumesCount = 0;
  class FakeAudioContext {
    state: 'suspended' | 'running' | 'closed' = 'suspended';
    currentTime = 1.5;
    destination = {};
    async resume() {
      resumesCount += 1;
      this.state = 'running';
    }
    createOscillator() {
      return {
        type: 'sine',
        frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {},
        start() {
          startsCount += 1;
        },
        stop() {},
      };
    }
    createGain() {
      return {
        gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {},
      };
    }
  }
  const origWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = { AudioContext: FakeAudioContext };
  try {
    playTone(440, 0.1);
    assert.equal(startsCount, 0, 'should not start oscillator while AudioContext is suspended');
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(resumesCount, 1);
    assert.equal(startsCount, 1);
    playTone(880, 0.1);
    assert.equal(startsCount, 2, 'should schedule synchronously once running');
  } finally {
    if (origWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = origWindow;
    }
  }
});

test('new challenge modes (6) exclude silent bet and support multipliers, micro-awards, and folding', () => {
  const modeIds = NEW_CHALLENGE_MODES.map((m) => m.id);
  assert.deepEqual(modeIds, [
    'point_heist',
    'territory_grid',
    'spot_bug',
    'speed_duel',
    'boss_raid',
    'relay_chain',
  ]);
  assert.equal((modeIds as string[]).includes('silent_bet'), false);

  // 1. Multipliers: Streak >= 3 (x1.5) and Golden Question (x2) clamped safely
  const normal = computeQuestionScoreWithMultipliers({
    basePoints: 10,
    isCorrect: true,
    questionIndex: 0,
    totalQuestions: 5,
    prevStreak: 0,
    maxAllowedPoints: 30,
  });
  assert.deepEqual(normal, {
    pointsEarned: 10,
    nextStreak: 1,
    streakApplied: false,
    goldenApplied: false,
  });

  const streakAndGolden = computeQuestionScoreWithMultipliers({
    basePoints: 20,
    isCorrect: true,
    questionIndex: 4,
    totalQuestions: 5,
    prevStreak: 2,
    maxAllowedPoints: 60,
  });
  assert.deepEqual(streakAndGolden, {
    pointsEarned: 60,
    nextStreak: 3,
    streakApplied: true,
    goldenApplied: true,
  });

  const wrongResets = computeQuestionScoreWithMultipliers({
    basePoints: 20,
    isCorrect: false,
    questionIndex: 4,
    totalQuestions: 5,
    prevStreak: 4,
    maxAllowedPoints: 60,
  });
  assert.equal(wrongResets.pointsEarned, 0);
  assert.equal(wrongResets.nextStreak, 0);

  // 2. Micro-Awards (participant + ranking forms agree)
  const awards = computeRoundMicroAwardsFromParticipants([
    {
      participantId: 'u1',
      sessionId: 'R1',
      fullName: 'أحمد بن علي',
      className: '3م1',
      score: 90,
      correctCount: 5,
      answeredCount: 5,
      currentIndex: 5,
      totalTimeMs: 25000,
      finished: true,
      bestStreak: 5,
    },
    {
      participantId: 'u2',
      sessionId: 'R1',
      fullName: 'سارة محمد',
      className: '3م1',
      score: 70,
      correctCount: 4,
      answeredCount: 5,
      currentIndex: 5,
      totalTimeMs: 12000,
      finished: true,
      bestStreak: 3,
    },
  ]);
  assert.equal(awards.find((a) => a.awardId === 'champion')?.winnerId, 'u1');
  assert.equal(awards.find((a) => a.awardId === 'fastest_hand')?.winnerId, 'u2');
  assert.equal(awards.find((a) => a.awardId === 'sharpshooter')?.winnerId, 'u1');
  assert.equal(awards.find((a) => a.awardId === 'streak_king')?.winnerId, 'u1');

  const rankingAwards = computeRoundMicroAwardsFromRankings([
    { id: 'u1', n: 'أحمد بن علي', c: '3م1', s: 90, k: 5, a: 5, t: 25000, f: true, bs: 5 },
    { id: 'u2', n: 'سارة محمد', c: '3م1', s: 70, k: 4, a: 5, t: 12000, f: true, bs: 3 },
  ]);
  assert.equal(rankingAwards.length, 4);

  // 3. Point Heist shield blocks steal and bonus adds points
  const heist = foldPointHeistMoves(
    [
      {
        participantId: 'u1',
        sessionId: 'R1',
        fullName: 'أحمد',
        className: '3م1',
        score: 50,
        correctCount: 3,
        answeredCount: 3,
        currentIndex: 3,
        totalTimeMs: 10000,
        finished: false,
      },
      {
        participantId: 'u2',
        sessionId: 'R1',
        fullName: 'سارة',
        className: '3م1',
        score: 40,
        correctCount: 3,
        answeredCount: 3,
        currentIndex: 3,
        totalTimeMs: 9000,
        finished: false,
      },
    ],
    [
      { moveId: 'm1', sessionId: 'R1', uid: 'u1', playerName: 'أحمد', moveType: 'heist', action: 'shield' },
      { moveId: 'm2', sessionId: 'R1', uid: 'u2', playerName: 'سارة', moveType: 'heist', action: 'steal', targetUid: 'u1', targetName: 'أحمد', amount: 15 },
      { moveId: 'm3', sessionId: 'R1', uid: 'u2', playerName: 'سارة', moveType: 'heist', action: 'steal', targetUid: 'u1', targetName: 'أحمد', amount: 15 },
    ]
  );
  assert.equal(heist.heistScores.u1, 35);
  assert.equal(heist.heistScores.u2, 55);
  assert.equal(heist.feed[1]?.action, 'blocked');

  // 4. Territory Grid winning row detection
  const grid = foldTerritoryMoves([
    { moveId: 't1', sessionId: 'R1', uid: 'u1', playerName: 'أحمد', teamId: 'team-atom', teamName: 'الأزرق', moveType: 'territory', cellIndex: 0, isCorrect: true },
    { moveId: 't2', sessionId: 'R1', uid: 'u1', playerName: 'أحمد', teamId: 'team-atom', teamName: 'الأزرق', moveType: 'territory', cellIndex: 1, isCorrect: true },
    { moveId: 't3', sessionId: 'R1', uid: 'u1', playerName: 'أحمد', teamId: 'team-atom', teamName: 'الأزرق', moveType: 'territory', cellIndex: 2, isCorrect: true },
    { moveId: 't4', sessionId: 'R1', uid: 'u1', playerName: 'أحمد', teamId: 'team-atom', teamName: 'الأزرق', moveType: 'territory', cellIndex: 3, isCorrect: true },
  ]);
  assert.equal(grid.lineWinners['team-atom'], 1);

  // 5. Boss Raid HP defeat
  const maxHp = computeBossMaxHp(5);
  assert.equal(maxHp, 400);
  const boss = foldBossRaidMoves(
    [],
    [
      { moveId: 'b1', sessionId: 'R1', uid: 'u1', playerName: 'أحمد', moveType: 'boss_hit', amount: 80, isCritical: true },
      { moveId: 'b2', sessionId: 'R1', uid: 'u2', playerName: 'سارة', moveType: 'boss_hit', amount: 80, isCritical: true },
    ],
    150
  );
  assert.equal(boss.bossHp, 0);
  assert.equal(boss.bossDamageTotal, 160);

  // 6. Speed Duel chess clock turns + Relay Chain locks
  const duels = buildAndFoldSpeedDuelPairs(
    [
      { participantId: 'a', sessionId: 'R1', fullName: 'علي', className: '3م1', score: 0, correctCount: 0, answeredCount: 0, currentIndex: 0, totalTimeMs: 0, finished: false },
      { participantId: 'b', sessionId: 'R1', fullName: 'ياسين', className: '3م1', score: 0, correctCount: 0, answeredCount: 0, currentIndex: 0, totalTimeMs: 0, finished: false },
    ],
    [
      { moveId: 'd1', sessionId: 'R1', uid: 'a', playerName: 'علي', moveType: 'duel_turn', duelId: 'duel-1', clockRemainingMs: 55000, isCorrect: true },
    ],
    60
  );
  assert.equal(duels[0]?.activeTurnUid, 'b');
  assert.equal(duels[0]?.p1ClockMs, 57000);

  const relay = foldRelayChainMoves(
    [
      { participantId: 'a', sessionId: 'R1', fullName: 'علي', className: '3م1', teamId: 'team-atom', teamName: 'الذرة', score: 0, correctCount: 0, answeredCount: 0, currentIndex: 0, totalTimeMs: 0, finished: false },
    ],
    [
      { moveId: 'r1', sessionId: 'R1', uid: 'a', playerName: 'علي', teamId: 'team-atom', moveType: 'relay_step', isCorrect: true },
      { moveId: 'r2', sessionId: 'R1', uid: 'a', playerName: 'علي', teamId: 'team-atom', moveType: 'relay_step', isCorrect: true },
      { moveId: 'r3', sessionId: 'R1', uid: 'a', playerName: 'علي', teamId: 'team-atom', moveType: 'relay_step', isCorrect: true },
    ]
  );
  assert.equal(relay['team-atom']?.completedLocks, 1);
  assert.equal(relay['team-atom']?.stageIndex, 0);
});

test('GitHub Releases normalizer and asset parser handle full URLs, slugs, APK and Windows EXE', () => {
  assert.equal(normalizeGitHubRepoInput('hbouzourdaz/TanqitDesktop'), 'hbouzourdaz/TanqitDesktop');
  assert.equal(
    normalizeGitHubRepoInput('https://github.com/faresphysique/istijwabi-releases/releases/latest'),
    'faresphysique/istijwabi-releases'
  );
  assert.equal(normalizeGitHubRepoInput('invalid_slug'), '');

  const parsed = parseGitHubReleasePayload('faresphysique/istijwabi-releases', {
    tag_name: 'v1.2.0',
    body: 'تحديث التحديات الستة الجديدة',
    html_url: 'https://github.com/faresphysique/istijwabi-releases/releases/tag/v1.2.0',
    published_at: '2026-12-02T10:00:00Z',
    assets: [
      {
        name: 'tahaddi-al-fizya.apk',
        browser_download_url:
          'https://github.com/faresphysique/istijwabi-releases/releases/download/v1.2.0/tahaddi-al-fizya.apk',
        size: 47836120,
      },
      {
        name: 'Istijwabi-Supervisor-Setup-1.0.0.exe',
        browser_download_url:
          'https://github.com/faresphysique/istijwabi-releases/releases/download/v1.2.0/Istijwabi-Supervisor-Setup-1.0.0.exe',
        size: 228484700,
      },
    ],
  });
  assert.equal(parsed.versionName, '1.2.0');
  assert.equal(parsed.apkAsset?.name, 'tahaddi-al-fizya.apk');
  assert.equal(parsed.windowsAsset?.name, 'Istijwabi-Supervisor-Setup-1.0.0.exe');
});
