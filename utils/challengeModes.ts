import {
  LeaderboardEntry,
  LiveGameMode,
  SessionParticipant,
  isTwoTeamArenaMode,
} from '../types';

export type NewChallengeMode =
  | 'point_heist'
  | 'territory_grid'
  | 'spot_bug'
  | 'speed_duel'
  | 'boss_raid'
  | 'relay_chain';

export interface ChallengeModeDescriptor {
  id: NewChallengeMode;
  title: string;
  shortTitle: string;
  subtitle: string;
  badgeText: string;
  accentHex: string;
  darkBgHex: string;
  lightBgHex: string;
  isTeamMode: boolean;
  isTwoSideSplit: boolean;
}

export const NEW_CHALLENGE_MODES: readonly ChallengeModeDescriptor[] = [
  {
    id: 'point_heist',
    title: 'سطو الخزنة (انقلاب النقاط)',
    shortTitle: 'سطو الخزنة',
    subtitle: 'كل 3 إجابات صحيحة تفتح خزنة سرية: مضاعفة ×2 أو درع أو سطو نقاط من المتصدر!',
    badgeText: 'انقلابات درامية',
    accentHex: '#B91C1C',
    darkBgHex: '#331619',
    lightBgHex: '#FEE2E2',
    isTeamMode: false,
    isTwoSideSplit: false,
  },
  {
    id: 'territory_grid',
    title: 'حرب الشبكة (احتلال 4×4)',
    shortTitle: 'حرب الشبكة',
    subtitle: 'فريقان يتسابقان على شبكة 16 مربعًا فيزيائيًا — 4 مربعات متصلة = فوز ساحق!',
    badgeText: 'تكتيك وفرق',
    accentHex: '#0D9488',
    darkBgHex: '#102F2C',
    lightBgHex: '#CCFBF1',
    isTeamMode: true,
    isTwoSideSplit: true,
  },
  {
    id: 'spot_bug',
    title: 'صائد الخطأ الفيزيائي',
    shortTitle: 'صائد الخطأ',
    subtitle: 'تحدّي كشف الخطأ العلمي أو المعادلي وتصحيحه تحت الضغط مع سلسلة إتقان!',
    badgeText: 'تركيز ودقّة',
    accentHex: '#7C3AED',
    darkBgHex: '#281C44',
    lightBgHex: '#EDE9FE',
    isTeamMode: false,
    isTwoSideSplit: false,
  },
  {
    id: 'speed_duel',
    title: 'المبارزة بالساعة السريعة',
    shortTitle: 'مبارزة الساعة',
    subtitle: 'ساعة شطرنج حيّة (60ث) ضد منافسك: أجب بسرعة ليقف عدادك ويشتعل عداد خصمك!',
    badgeText: '1 ضد 1 خاطفة',
    accentHex: '#0284C7',
    darkBgHex: '#112A3F',
    lightBgHex: '#E0F2FE',
    isTeamMode: false,
    isTwoSideSplit: false,
  },
  {
    id: 'boss_raid',
    title: 'غارة الزعيم التعاوني',
    shortTitle: 'غارة الزعيم',
    subtitle: 'القسم كله في فريق واحد لهزيمة «مفاعل الطاقة الفائق» بضربات حرجة متتالية!',
    badgeText: 'تعاون القسم كله',
    accentHex: '#D97706',
    darkBgHex: '#33220D',
    lightBgHex: '#FEF3C7',
    isTeamMode: false,
    isTwoSideSplit: false,
  },
  {
    id: 'relay_chain',
    title: 'سباق التتابع المترابط',
    shortTitle: 'التتابع المترابط',
    subtitle: 'فكّ الشيفرة الفيزيائية عبر 3 حلقات متتالية بين أعضاء الفريق حتى فتح القفل!',
    badgeText: 'تتابع الأبطال',
    accentHex: '#4338CA',
    darkBgHex: '#1D1E42',
    lightBgHex: '#E0E7FF',
    isTeamMode: true,
    isTwoSideSplit: false,
  },
] as const;

export const NEW_CHALLENGE_MODE_MAP: Record<NewChallengeMode, ChallengeModeDescriptor> =
  NEW_CHALLENGE_MODES.reduce(
    (acc, item) => {
      acc[item.id] = item;
      return acc;
    },
    {} as Record<NewChallengeMode, ChallengeModeDescriptor>
  );

export function isNewChallengeMode(mode?: LiveGameMode): mode is NewChallengeMode {
  return Boolean(mode && mode in NEW_CHALLENGE_MODE_MAP);
}

export function isChallengeTeamMode(mode?: LiveGameMode): boolean {
  return (
    mode === 'teams' ||
    mode === 'class_battle' ||
    isTwoTeamArenaMode(mode) ||
    mode === 'territory_grid' ||
    mode === 'relay_chain'
  );
}

export function isTwoSideChallengeMode(mode?: LiveGameMode): boolean {
  return isTwoTeamArenaMode(mode) || mode === 'territory_grid';
}

export interface MultiplierCalcInput {
  basePoints: number;
  isCorrect: boolean;
  questionIndex: number;
  totalQuestions: number;
  prevStreak: number;
  enableStreakCombo?: boolean;
  enableGoldenQuestion?: boolean;
  maxAllowedPoints: number;
}

export interface MultiplierCalcOutput {
  pointsEarned: number;
  nextStreak: number;
  streakApplied: boolean;
  goldenApplied: boolean;
}

export function isGoldenQuestionIndex(
  questionIndex: number,
  totalQuestions: number,
  enableGoldenQuestion = true
): boolean {
  return Boolean(
    enableGoldenQuestion && totalQuestions >= 3 && questionIndex === totalQuestions - 1
  );
}

export function computeQuestionScoreWithMultipliers(
  input: MultiplierCalcInput
): MultiplierCalcOutput {
  const streakEnabled = input.enableStreakCombo !== false;
  const goldenEnabled = input.enableGoldenQuestion !== false;

  if (!input.isCorrect) {
    return {
      pointsEarned: 0,
      nextStreak: 0,
      streakApplied: false,
      goldenApplied: false,
    };
  }

  const nextStreak = Math.max(0, Math.floor(input.prevStreak || 0)) + 1;
  const streakApplied = streakEnabled && nextStreak >= 3;
  const goldenApplied = isGoldenQuestionIndex(
    input.questionIndex,
    input.totalQuestions,
    goldenEnabled
  );

  let raw = Math.max(1, Math.round(input.basePoints));
  if (streakApplied) {
    raw = Math.round(raw * 1.5);
  }
  if (goldenApplied) {
    raw = raw * 2;
  }

  return {
    pointsEarned: Math.min(Math.max(1, input.maxAllowedPoints), raw),
    nextStreak,
    streakApplied,
    goldenApplied,
  };
}

export interface MicroAwardItem {
  awardId: 'champion' | 'fastest_hand' | 'sharpshooter' | 'streak_king';
  title: string;
  emoji: string;
  winnerId: string;
  winnerName: string;
  metricLabel: string;
  accentColor: string;
}

interface NormalizedAwardCandidate {
  id: string;
  name: string;
  score: number;
  correct: number;
  answered: number;
  totalTimeMs: number;
  bestStreak: number;
}

function computeMicroAwardsFromCandidates(list: NormalizedAwardCandidate[]): MicroAwardItem[] {
  if (list.length === 0) return [];
  const awards: MicroAwardItem[] = [];

  const byScore = [...list].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.correct !== a.correct) return b.correct - a.correct;
    return a.totalTimeMs - b.totalTimeMs;
  });

  if (byScore[0] && byScore[0].score > 0) {
    awards.push({
      awardId: 'champion',
      title: 'بطل الجولة',
      emoji: '🏆',
      winnerId: byScore[0].id,
      winnerName: byScore[0].name,
      metricLabel: `${byScore[0].score} نقطة`,
      accentColor: '#D97706',
    });
  }

  const speedEligible = list.filter((p) => p.answered >= 3 && p.correct >= 2 && p.totalTimeMs > 0);
  if (speedEligible.length > 0) {
    const fastest = [...speedEligible].sort((a, b) => {
      const avgA = a.totalTimeMs / Math.max(1, a.answered);
      const avgB = b.totalTimeMs / Math.max(1, b.answered);
      if (Math.abs(avgA - avgB) > 50) return avgA - avgB;
      return b.correct - a.correct;
    })[0];
    const avgSec = (fastest.totalTimeMs / Math.max(1, fastest.answered) / 1000).toFixed(1);
    awards.push({
      awardId: 'fastest_hand',
      title: 'أسرع يد',
      emoji: '⚡',
      winnerId: fastest.id,
      winnerName: fastest.name,
      metricLabel: `${avgSec} ث/سؤال`,
      accentColor: '#0284C7',
    });
  }

  const sharpEligible = list.filter((p) => p.answered >= 3 && p.correct === p.answered);
  if (sharpEligible.length > 0) {
    const sharpest = [...sharpEligible].sort((a, b) => {
      if (b.answered !== a.answered) return b.answered - a.answered;
      return a.totalTimeMs - b.totalTimeMs;
    })[0];
    awards.push({
      awardId: 'sharpshooter',
      title: 'دقة 100%',
      emoji: '🎯',
      winnerId: sharpest.id,
      winnerName: sharpest.name,
      metricLabel: `${sharpest.correct}/${sharpest.answered} صحيح`,
      accentColor: '#059669',
    });
  }

  const streakEligible = list.filter((p) => p.bestStreak >= 3);
  if (streakEligible.length > 0) {
    const streakKing = [...streakEligible].sort((a, b) => {
      if (b.bestStreak !== a.bestStreak) return b.bestStreak - a.bestStreak;
      return b.score - a.score;
    })[0];
    awards.push({
      awardId: 'streak_king',
      title: 'أقوى سلسلة نار',
      emoji: '🔥',
      winnerId: streakKing.id,
      winnerName: streakKing.name,
      metricLabel: `${streakKing.bestStreak} متتالية`,
      accentColor: '#DC2626',
    });
  }

  return awards;
}

export function computeRoundMicroAwardsFromParticipants(
  participants: SessionParticipant[]
): MicroAwardItem[] {
  return computeMicroAwardsFromCandidates(
    participants.map((p) => ({
      id: p.participantId,
      name: p.fullName,
      score: p.score,
      correct: p.correctCount,
      answered: p.answeredCount,
      totalTimeMs: p.totalTimeMs,
      bestStreak: p.bestStreak || 0,
    }))
  );
}

export function computeRoundMicroAwardsFromRankings(
  rankings: LeaderboardEntry[]
): MicroAwardItem[] {
  return computeMicroAwardsFromCandidates(
    rankings.map((r) => ({
      id: r.id,
      name: r.n,
      score: r.s,
      correct: r.k,
      answered: r.a,
      totalTimeMs: r.t,
      bestStreak: r.bs || 0,
    }))
  );
}

// ============================================================================
// SHARED CHALLENGE MOVES & ARENA STATE INTERFACES
// ============================================================================

export type ChallengeMoveType = 'heist' | 'territory' | 'boss_hit' | 'duel_turn' | 'relay_step';

export interface ChallengeMoveDoc {
  moveId: string;
  sessionId: string;
  uid: string;
  playerName: string;
  teamId?: string;
  teamName?: string;
  moveType: ChallengeMoveType;
  action?: string;
  targetUid?: string;
  targetName?: string;
  amount?: number;
  cellIndex?: number;
  stageIndex?: number;
  duelId?: string;
  clockRemainingMs?: number;
  isCorrect?: boolean;
  isCritical?: boolean;
  createdAt?: unknown;
}

export interface HeistFeedEntry {
  id: string;
  actorName: string;
  action: 'steal' | 'shield' | 'bonus' | 'blocked';
  targetName?: string;
  amount: number;
}

export interface TerritoryCellState {
  cellIndex: number;
  teamId: string;
  teamName: string;
  ownerUid: string;
  ownerName: string;
}

export interface SpeedDuelPairState {
  duelId: string;
  p1Uid: string;
  p1Name: string;
  p2Uid: string;
  p2Name: string;
  p1ClockMs: number;
  p2ClockMs: number;
  activeTurnUid: string;
  winnerUid?: string;
  winnerName?: string;
  turnCount: number;
}

export interface RelayTeamState {
  teamId: string;
  teamName: string;
  stageIndex: number; // 0..2 inside current lock, wraps or advances cycle
  completedLocks: number;
  lastSolverName?: string;
}

export interface ChallengeArenaSummary {
  sessionId: string;
  mode: LiveGameMode;
  bossHp?: number;
  bossMaxHp?: number;
  bossDamageTotal?: number;
  bossHits?: Array<{ id: string; playerName: string; damage: number; critical: boolean }>;
  gridCells?: Record<string, TerritoryCellState>;
  lineWinners?: Record<string, number>;
  heistScores?: Record<string, number>;
  heistShields?: Record<string, number>;
  heistFeed?: HeistFeedEntry[];
  duelPairs?: SpeedDuelPairState[];
  relayTeams?: Record<string, RelayTeamState>;
  updatedAt?: unknown;
}

export interface RematchSummary {
  sessionId: string;
  nextSessionId: string;
  roundNumber: number;
  bestOf: number;
  winsA?: number;
  winsB?: number;
  winnerLabel?: string;
  updatedAt?: unknown;
}

// ============================================================================
// 1. POINT HEIST FOLDING
// ============================================================================

export function foldPointHeistMoves(
  participants: SessionParticipant[],
  moves: ChallengeMoveDoc[]
): {
  heistScores: Record<string, number>;
  shields: Record<string, number>;
  feed: HeistFeedEntry[];
} {
  const scores: Record<string, number> = {};
  const shields: Record<string, number> = {};
  const feed: HeistFeedEntry[] = [];

  for (const p of participants) {
    scores[p.participantId] = p.score;
    shields[p.participantId] = 0;
  }

  for (const m of moves) {
    if (m.moveType !== 'heist') continue;
    if (!(m.uid in scores)) scores[m.uid] = 0;
    const amt = Math.min(30, Math.max(5, Number(m.amount) || 15));

    if (m.action === 'bonus') {
      scores[m.uid] = (scores[m.uid] || 0) + amt;
      feed.push({
        id: m.moveId,
        actorName: m.playerName,
        action: 'bonus',
        amount: amt,
      });
    } else if (m.action === 'shield') {
      shields[m.uid] = (shields[m.uid] || 0) + 1;
      feed.push({
        id: m.moveId,
        actorName: m.playerName,
        action: 'shield',
        amount: 0,
      });
    } else if (m.action === 'steal' && m.targetUid && m.targetUid !== m.uid) {
      const targetShield = shields[m.targetUid] || 0;
      if (targetShield > 0) {
        shields[m.targetUid] = targetShield - 1;
        feed.push({
          id: m.moveId,
          actorName: m.playerName,
          action: 'blocked',
          targetName: m.targetName || 'منافس',
          amount: amt,
        });
      } else {
        const victimScore = Math.max(0, scores[m.targetUid] || 0);
        const stolen = Math.min(amt, victimScore);
        scores[m.targetUid] = Math.max(0, victimScore - stolen);
        scores[m.uid] = (scores[m.uid] || 0) + stolen;
        feed.push({
          id: m.moveId,
          actorName: m.playerName,
          action: 'steal',
          targetName: m.targetName || 'منافس',
          amount: stolen,
        });
      }
    }
  }

  return {
    heistScores: scores,
    shields,
    feed: feed.slice(-12).reverse(),
  };
}

// ============================================================================
// 2. TERRITORY GRID (4x4) FOLDING
// ============================================================================

export const TERRITORY_TILE_TOPICS: readonly { icon: string; label: string }[] = [
  { icon: '⚡', label: 'التيار' },
  { icon: '🔋', label: 'الطاقة' },
  { icon: '⚛️', label: 'الذرّة' },
  { icon: '🔥', label: 'الاحتراق' },
  { icon: '💡', label: 'الاستطاعة' },
  { icon: '🧲', label: 'المغناطيس' },
  { icon: '🧪', label: 'المعادلات' },
  { icon: '⚖️', label: 'الكتلة' },
  { icon: '🌊', label: 'الحجم' },
  { icon: '🌡️', label: 'الحرارة' },
  { icon: '🔌', label: 'الدارة' },
  { icon: '🔭', label: 'الضوء' },
  { icon: '🚀', label: 'الحركة' },
  { icon: '💧', label: 'الحالات' },
  { icon: '🧭', label: 'الأمن' },
  { icon: '⚙️', label: 'التحويل' },
] as const;

export const TERRITORY_WIN_LINES: readonly number[][] = [
  [0, 1, 2, 3],
  [4, 5, 6, 7],
  [8, 9, 10, 11],
  [12, 13, 14, 15],
  [0, 4, 8, 12],
  [1, 5, 9, 13],
  [2, 6, 10, 14],
  [3, 7, 11, 15],
  [0, 5, 10, 15],
  [3, 6, 9, 12],
];

export function foldTerritoryMoves(moves: ChallengeMoveDoc[]): {
  gridCells: Record<string, TerritoryCellState>;
  lineWinners: Record<string, number>;
  winningCells: Set<number>;
} {
  const gridCells: Record<string, TerritoryCellState> = {};

  for (const m of moves) {
    if (m.moveType !== 'territory' || m.isCorrect === false) continue;
    const cellIdx = Number(m.cellIndex);
    if (!Number.isInteger(cellIdx) || cellIdx < 0 || cellIdx > 15) continue;
    if (!m.teamId) continue;

    gridCells[String(cellIdx)] = {
      cellIndex: cellIdx,
      teamId: m.teamId,
      teamName: m.teamName || m.teamId,
      ownerUid: m.uid,
      ownerName: m.playerName,
    };
  }

  const lineWinners: Record<string, number> = {};
  const winningCells = new Set<number>();

  for (const line of TERRITORY_WIN_LINES) {
    const first = gridCells[String(line[0])];
    if (!first) continue;
    if (line.every((idx) => gridCells[String(idx)]?.teamId === first.teamId)) {
      lineWinners[first.teamId] = (lineWinners[first.teamId] || 0) + 1;
      for (const idx of line) winningCells.add(idx);
    }
  }

  return { gridCells, lineWinners, winningCells };
}

// ============================================================================
// 3. BOSS RAID FOLDING
// ============================================================================

export function computeBossMaxHp(participantCount: number, configuredMaxHp?: number): number {
  if (typeof configuredMaxHp === 'number' && configuredMaxHp >= 100) {
    return Math.min(50000, Math.round(configuredMaxHp));
  }
  return Math.max(400, Math.min(15000, Math.max(1, participantCount) * 80));
}

export function foldBossRaidMoves(
  participants: SessionParticipant[],
  moves: ChallengeMoveDoc[],
  bossMaxHp: number
): {
  bossHp: number;
  bossMaxHp: number;
  bossDamageTotal: number;
  bossHits: Array<{ id: string; playerName: string; damage: number; critical: boolean }>;
} {
  let damageFromMoves = 0;
  const moveUids = new Set<string>();
  const hits: Array<{ id: string; playerName: string; damage: number; critical: boolean }> = [];

  for (const m of moves) {
    if (m.moveType !== 'boss_hit') continue;
    const dmg = Math.min(80, Math.max(5, Number(m.amount) || 15));
    damageFromMoves += dmg;
    moveUids.add(m.uid);
    hits.push({
      id: m.moveId,
      playerName: m.playerName,
      damage: dmg,
      critical: Boolean(m.isCritical),
    });
  }

  // Include bot / fallback damage for participants without explicit boss_hit events
  let fallbackDamage = 0;
  for (const p of participants) {
    if (!moveUids.has(p.participantId) && p.correctCount > 0) {
      fallbackDamage += Math.max(p.correctCount * 15, p.score);
    }
  }

  const totalDamage = damageFromMoves + fallbackDamage;
  return {
    bossHp: Math.max(0, bossMaxHp - totalDamage),
    bossMaxHp,
    bossDamageTotal: totalDamage,
    bossHits: hits.slice(-10).reverse(),
  };
}

// ============================================================================
// 4. SPEED DUEL (CHESS CLOCK) PAIRINGS & FOLDING
// ============================================================================

export const VIRTUAL_DUEL_BOT_UID = '__duel_clock_bot__';

export function buildAndFoldSpeedDuelPairs(
  participants: SessionParticipant[],
  moves: ChallengeMoveDoc[],
  clockSeconds = 60
): SpeedDuelPairState[] {
  const defaultClockMs = Math.max(20, Math.min(180, clockSeconds)) * 1000;
  const sorted = [...participants].sort((a, b) => a.participantId.localeCompare(b.participantId));
  const pairs: SpeedDuelPairState[] = [];

  for (let i = 0; i < sorted.length; i += 2) {
    const p1 = sorted[i];
    const p2 = sorted[i + 1];
    const duelId = `duel-${Math.floor(i / 2) + 1}`;
    pairs.push({
      duelId,
      p1Uid: p1.participantId,
      p1Name: p1.fullName,
      p2Uid: p2 ? p2.participantId : VIRTUAL_DUEL_BOT_UID,
      p2Name: p2 ? p2.fullName : 'حارس الساعة الآلي 🤖',
      p1ClockMs: defaultClockMs,
      p2ClockMs: defaultClockMs,
      activeTurnUid: p1.participantId,
      turnCount: 0,
    });
  }

  const pairMap = new Map(pairs.map((p) => [p.duelId, p]));
  for (const m of moves) {
    if (m.moveType !== 'duel_turn' || !m.duelId) continue;
    const pair = pairMap.get(m.duelId);
    if (!pair || pair.winnerUid) continue;

    const isP1 = m.uid === pair.p1Uid;
    const isP2 = m.uid === pair.p2Uid;
    if (!isP1 && !isP2) continue;

    const reportedClock =
      typeof m.clockRemainingMs === 'number'
        ? Math.max(0, Math.min(defaultClockMs + 30000, m.clockRemainingMs))
        : undefined;

    if (isP1) {
      const baseClock = reportedClock ?? Math.max(0, pair.p1ClockMs - 4000);
      pair.p1ClockMs = m.isCorrect
        ? Math.min(defaultClockMs + 15000, baseClock + 2000)
        : Math.max(0, baseClock - 5000);
      if (pair.p1ClockMs <= 0) {
        pair.winnerUid = pair.p2Uid;
        pair.winnerName = pair.p2Name;
      } else {
        pair.activeTurnUid =
          pair.p2Uid === VIRTUAL_DUEL_BOT_UID ? pair.p1Uid : pair.p2Uid;
      }
    } else if (isP2) {
      const baseClock = reportedClock ?? Math.max(0, pair.p2ClockMs - 4000);
      pair.p2ClockMs = m.isCorrect
        ? Math.min(defaultClockMs + 15000, baseClock + 2000)
        : Math.max(0, baseClock - 5000);
      if (pair.p2ClockMs <= 0) {
        pair.winnerUid = pair.p1Uid;
        pair.winnerName = pair.p1Name;
      } else {
        pair.activeTurnUid = pair.p1Uid;
      }
    }
    pair.turnCount += 1;
  }

  return pairs;
}

// ============================================================================
// 5. RELAY CHAIN STAGES & FOLDING
// ============================================================================

export const RELAY_LINK_LABELS: readonly { role: string; hint: string }[] = [
  { role: 'الحلقة 1: استخراج المعطى', hint: 'تحليل القيم وتحويل الوحدات' },
  { role: 'الحلقة 2: اختيار القانون', hint: 'تطبيق العلاقة الفيزيائية المناسبة' },
  { role: 'الحلقة 3: فتح القفل النهائي', hint: 'التحقق من النتيجة وفتح البوابة' },
] as const;

export function getRelayRoleForParticipant(
  participantUid: string,
  teamMembers: Array<{ participantId: string }>
): number {
  if (teamMembers.length <= 1) return 0;
  const sorted = [...teamMembers].sort((a, b) => a.participantId.localeCompare(b.participantId));
  const idx = sorted.findIndex((m) => m.participantId === participantUid);
  return idx >= 0 ? idx % 3 : 0;
}

export function foldRelayChainMoves(
  participants: SessionParticipant[],
  moves: ChallengeMoveDoc[]
): Record<string, RelayTeamState> {
  const teams: Record<string, RelayTeamState> = {};

  for (const p of participants) {
    const tid = p.teamId || 'team-1';
    if (!teams[tid]) {
      teams[tid] = {
        teamId: tid,
        teamName: p.teamName || 'الفريق الأول',
        stageIndex: 0,
        completedLocks: 0,
      };
    }
  }

  for (const m of moves) {
    if (m.moveType !== 'relay_step' || m.isCorrect === false) continue;
    const tid = m.teamId || 'team-1';
    if (!teams[tid]) {
      teams[tid] = {
        teamId: tid,
        teamName: m.teamName || tid,
        stageIndex: 0,
        completedLocks: 0,
      };
    }
    const state = teams[tid];
    const nextStage = state.stageIndex + 1;
    if (nextStage >= 3) {
      state.stageIndex = 0;
      state.completedLocks += 1;
    } else {
      state.stageIndex = nextStage;
    }
    state.lastSolverName = m.playerName;
  }

  return teams;
}
