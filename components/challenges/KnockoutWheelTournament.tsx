import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Crown,
  FastForward,
  Play,
  RotateCw,
  ShieldCheck,
  Sparkles,
  Star,
  Swords,
  Timer,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import {
  KnockoutDrawStage,
  KnockoutMatch,
  KnockoutPlayer,
  KnockoutRoundHistory,
  KnockoutTournamentState,
  LiveSession,
  SessionParticipant,
  StudentAchievement,
} from '../../types';
import { Button, Card } from '../UI';
import { getSessionQuestionTimeBudget } from '../../utils/speedChallenge';
import {
  fetchStudentAchievementsMap,
  grantTournamentAchievement,
} from '../../utils/studentAchievements';
import {
  KnockoutBracketView,
  extractRound1GroupNumber,
  getOrderedRound1Matches,
} from './KnockoutBracketView';
import { SpinWheelSvg, computeTargetWheelRotation } from './SpinWheelSvg';
import {
  playCoronationFanfare,
  playPickChime,
  playWheelTickSequence,
} from '../../utils/soundEffects';

// ============================================================================
// 0. SPEED-BASED SCORING HELPERS (FASTER CORRECT ANSWER = MORE POINTS, 10..30)
// ============================================================================

export function computeKnockoutSpeedPoints(
  elapsedMs: number,
  durationSeconds: number
): number {
  const totalMs = Math.max(1000, durationSeconds * 1000);
  const clampedElapsed = Math.max(0, Math.min(totalMs, elapsedMs));
  const remainingRatio = Math.max(0, Math.min(1, 1 - clampedElapsed / totalMs));
  return Math.max(10, Math.min(30, 10 + Math.round(remainingRatio * 20)));
}

export function computeLivePotentialKnockoutPoints(
  remainingSeconds: number,
  durationSeconds: number
): number {
  const total = Math.max(1, durationSeconds);
  const ratio = Math.max(0, Math.min(1, remainingSeconds / total));
  return Math.max(10, Math.min(30, 10 + Math.round(ratio * 20)));
}

// ============================================================================
// 1. PERSISTENT GOLD & SILVER ACHIEVEMENT BADGES (ATTACHED TO STUDENT NAMES)
// ============================================================================

export const StudentAchievementStars: React.FC<{
  goldStars?: number;
  silverStars?: number;
  size?: 'xs' | 'sm' | 'md';
  showLabels?: boolean;
  className?: string;
}> = ({ goldStars = 0, silverStars = 0, size = 'sm', showLabels = false, className = '' }) => {
  const g = Math.max(0, Math.floor(goldStars || 0));
  const s = Math.max(0, Math.floor(silverStars || 0));
  if (g === 0 && s === 0) return null;

  const iconSize = size === 'xs' ? 11 : size === 'md' ? 15 : 13;
  const textClass =
    size === 'xs' ? 'text-[10px]' : size === 'md' ? 'text-xs' : 'text-[11px]';

  return (
    <span className={`inline-flex items-center gap-1 shrink-0 ${className}`}>
      {g > 0 && (
        <span
          title={`شارة البطل: ${g} نجمة ذهبية وكأس ذهبي`}
          className={`inline-flex items-center gap-0.5 font-black text-[#B45309] dark:text-[#FCD34D] ${textClass}`}
        >
          <Star
            size={iconSize}
            className="text-[#F59E0B] fill-[#FACC15] drop-shadow-[0_1px_1px_rgba(180,83,9,0.35)]"
          />
          {g > 1 && <span className="tabular-nums font-mono">×{g}</span>}
          {showLabels && <span>بطل</span>}
        </span>
      )}
      {s > 0 && (
        <span
          title={`الوصيف (المصنف الثاني): ${s} نجمة فضية وكأس فضي`}
          className={`inline-flex items-center gap-0.5 font-black text-[#475569] dark:text-[#CBD5E1] ${textClass}`}
        >
          <Star
            size={iconSize}
            className="text-[#64748B] dark:text-[#CBD5E1] fill-[#E2E8F0] drop-shadow-[0_1px_1px_rgba(71,85,105,0.3)]"
          />
          {s > 1 && <span className="tabular-nums font-mono">×{s}</span>}
          {showLabels && <span>وصيف</span>}
        </span>
      )}
    </span>
  );
};

export const StudentAchievementsStrip: React.FC<{
  achievement: StudentAchievement | null;
}> = ({ achievement }) => {
  const gold = achievement?.goldStars ?? 0;
  const silver = achievement?.silverStars ?? 0;
  if (gold <= 0 && silver <= 0) return null;

  return (
    <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl border border-[#FCD34D]/60 dark:border-[#785716] bg-[#FFFDF2] dark:bg-[#231D11]">
      <div className="flex items-center gap-2 min-w-0">
        <Trophy size={16} className="text-[#D97706] dark:text-[#FBBF24] shrink-0" />
        <span className="text-xs font-black text-[#78350F] dark:text-[#FDE68A] truncate">
          أوسمة البطولات المحققة على اسمك:
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-xs font-black tabular-nums">
        {gold > 0 && (
          <span className="inline-flex items-center gap-1.5 text-[#92400E] dark:text-[#FCD34D]">
            <Trophy size={14} className="text-[#F59E0B]" />
            <Star size={14} className="text-[#F59E0B] fill-[#FACC15]" />
            <span>
              {gold} {gold === 1 ? 'شارة بطل ذهبية' : 'شارات بطل ذهبية'}
            </span>
          </span>
        )}
        {gold > 0 && silver > 0 && (
          <span aria-hidden="true" className="text-[#D97706]/40">
            ·
          </span>
        )}
        {silver > 0 && (
          <span className="inline-flex items-center gap-1.5 text-[#334155] dark:text-[#CBD5E1]">
            <Award size={14} className="text-[#64748B] dark:text-[#CBD5E1]" />
            <Star size={14} className="text-[#64748B] dark:text-[#CBD5E1] fill-[#E2E8F0]" />
            <span>
              {silver} {silver === 1 ? 'كأس ونجمة فضية' : 'كؤوس ونجوم فضية'}
            </span>
          </span>
        )}
      </div>
    </div>
  );
};

// ============================================================================
// 2. HELPERS FOR ROUND LABELS & MATCH WINNER RESOLUTION
// ============================================================================

export function getKnockoutRoundLabel(playerCount: number, roundNumber: number): string {
  if (playerCount <= 2) return 'النهائي الكبير';
  if (playerCount <= 4) return 'نصف النهائي';
  if (playerCount <= 8) return 'ربع النهائي';
  if (playerCount <= 16) return 'ثمن النهائي';
  return `الدور الإقصائي ${roundNumber}`;
}

function buildBracketGroupTokens(r1Matches: KnockoutMatch[]): KnockoutPlayer[] {
  return r1Matches.map((m, idx) => {
    const gNum = extractRound1GroupNumber(m.matchId, idx + 1);
    return {
      uid: m.matchId,
      fullName: `فائز المجموعة ${gNum}`,
      className: m.p2 ? `${m.p1.fullName} × ${m.p2.fullName}` : `${m.p1.fullName} (عبور)`,
    };
  });
}

function resolveMatchWinner(match: KnockoutMatch): { winnerUid: string; loserUid: string | null } {
  if (!match.p2 || match.isBye) {
    return { winnerUid: match.p1.uid, loserUid: null };
  }
  // 1) Higher round score
  if (match.p1Score !== match.p2Score) {
    return match.p1Score > match.p2Score
      ? { winnerUid: match.p1.uid, loserUid: match.p2.uid }
      : { winnerUid: match.p2.uid, loserUid: match.p1.uid };
  }
  // 2) More correct answers in this round
  if (match.p1Correct !== match.p2Correct) {
    return match.p1Correct > match.p2Correct
      ? { winnerUid: match.p1.uid, loserUid: match.p2.uid }
      : { winnerUid: match.p2.uid, loserUid: match.p1.uid };
  }
  // 3) Faster answer speed (when both answered at least 1 question)
  if (match.p1Answered > 0 && match.p2Answered > 0 && match.p1TimeMs !== match.p2TimeMs) {
    return match.p1TimeMs < match.p2TimeMs
      ? { winnerUid: match.p1.uid, loserUid: match.p2.uid }
      : { winnerUid: match.p2.uid, loserUid: match.p1.uid };
  }
  // 4) More answered questions
  if (match.p1Answered !== match.p2Answered) {
    return match.p1Answered > match.p2Answered
      ? { winnerUid: match.p1.uid, loserUid: match.p2.uid }
      : { winnerUid: match.p2.uid, loserUid: match.p1.uid };
  }
  // 5) Deterministic fallback
  return { winnerUid: match.p1.uid, loserUid: match.p2.uid };
}

function trimArabicLabel(name: string, max = 14): string {
  const clean = (name || '').trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1)}…`;
}

// Curated jewel-tone wheel slice palette (high contrast white labels)
const WHEEL_SLICE_COLORS = [
  '#3949AB',
  '#0F766E',
  '#D97706',
  '#BE123C',
  '#6D28D9',
  '#0369A1',
  '#15803D',
  '#C2410C',
  '#4338CA',
  '#0E7490',
  '#B45309',
  '#9F1239',
];

// ============================================================================
// 4. SVG SPINNING WHEEL COMPONENT (SYNCHRONIZED ACROSS HOST & STUDENTS)
// ============================================================================

const WHEEL_CSS = `
@keyframes ko-confetti-fall {
  0% { transform: translateY(-20px) rotate(0deg); opacity: 1; }
  85% { opacity: 1; }
  100% { transform: translateY(340px) rotate(560deg); opacity: 0; }
}
@keyframes ko-trophy-lift {
  0% { transform: translateY(14px) scale(0.9); opacity: 0; }
  40% { transform: translateY(-6px) scale(1.06); opacity: 1; }
  70% { transform: translateY(0px) scale(1); opacity: 1; }
  85% { transform: translateY(-5px) scale(1.03); opacity: 1; }
  100% { transform: translateY(0px) scale(1); opacity: 1; }
}
@keyframes ko-rays-spin {
  0% { transform: rotate(0deg); }
  100% { transform: rotate(360deg); }
}
@keyframes ko-vs-pulse {
  0%, 100% { transform: scale(1); }
  50% { transform: scale(1.08); }
}
.ko-confetti-piece {
  animation-name: ko-confetti-fall;
  animation-timing-function: cubic-bezier(0.25, 0.46, 0.45, 0.94);
  animation-iteration-count: infinite;
}
.ko-trophy-lift {
  animation: ko-trophy-lift 1.4s cubic-bezier(0.16, 1, 0.3, 1) forwards;
}
.ko-rays-spin {
  transform-box: fill-box;
  transform-origin: center;
  animation: ko-rays-spin 18s linear infinite;
}
.ko-vs-pulse {
  animation: ko-vs-pulse 1.6s ease-in-out infinite;
}
@media (prefers-reduced-motion: reduce) {
  .ko-confetti-piece, .ko-rays-spin, .ko-vs-pulse {
    animation: none !important;
  }
}
`;

const KnockoutSpinWheel: React.FC<{
  pool: KnockoutPlayer[];
  spinNonce: number;
  spinTargetUid: string | null;
  spinSlot: 1 | 2 | null;
  pendingFirst: KnockoutPlayer | null;
  roundLabel: string;
  drawStage?: KnockoutDrawStage;
  myUid?: string;
  enableSound?: boolean;
}> = ({
  pool,
  spinNonce,
  spinTargetUid,
  spinSlot,
  pendingFirst,
  roundLabel,
  drawStage = 'players',
  myUid,
  enableSound = false,
}) => {
  const isBracketPairsStage = drawStage === 'bracket_pairs';
  const [rotationDeg, setRotationDeg] = useState(0);
  const [isSpinning, setIsSpinning] = useState(false);
  const [landedPlayer, setLandedPlayer] = useState<KnockoutPlayer | null>(null);
  const lastProcessedNonceRef = useRef<number>(0);
  const doneTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const enableSoundRef = useRef(enableSound);
  enableSoundRef.current = enableSound;
  const spinSlotRef = useRef(spinSlot);
  spinSlotRef.current = spinSlot;

  // Build readable wheel slices (max 16 wedges on screen so Arabic names remain legible)
  const displaySlices = useMemo(() => {
    if (pool.length === 0) return [];
    if (pool.length === 1) {
      // Duplicate the last remaining opponent onto 2 opposing halves so the wheel still visibly spins
      return [pool[0], pool[0]];
    }
    if (pool.length <= 16) return pool;
    const base = pool.slice(0, 16);
    if (spinTargetUid && !base.some((p) => p.uid === spinTargetUid)) {
      const target = pool.find((p) => p.uid === spinTargetUid);
      if (target) {
        base[base.length - 1] = target;
      }
    }
    return base;
  }, [pool, spinTargetUid]);

  const displaySlicesRef = useRef(displaySlices);
  displaySlicesRef.current = displaySlices;

  useEffect(() => {
    return () => {
      if (doneTimerRef.current) {
        clearTimeout(doneTimerRef.current);
        doneTimerRef.current = null;
      }
      lastProcessedNonceRef.current = 0;
    };
  }, []);

  useEffect(() => {
    if (!spinNonce || spinNonce === lastProcessedNonceRef.current || !spinTargetUid) return;
    const slices = displaySlicesRef.current;
    if (slices.length === 0) return;

    const targetIndex = slices.findIndex((p) => p.uid === spinTargetUid);
    if (targetIndex < 0) return;

    lastProcessedNonceRef.current = spinNonce;

    setIsSpinning(true);
    setLandedPlayer(null);
    if (enableSoundRef.current) playWheelTickSequence(2900);

    setRotationDeg((prev) => computeTargetWheelRotation(prev, targetIndex, slices.length, 5));

    if (doneTimerRef.current) clearTimeout(doneTimerRef.current);
    const targetObj = slices[targetIndex];
    const activeSlot = spinSlotRef.current;
    doneTimerRef.current = setTimeout(() => {
      doneTimerRef.current = null;
      setIsSpinning(false);
      setLandedPlayer(targetObj);
      if (enableSoundRef.current && activeSlot) playPickChime(activeSlot);
    }, 3050);
  }, [spinNonce, spinTargetUid, displaySlices]);

  const cx = 180;
  const cy = 180;
  const sliceCount = Math.max(1, displaySlices.length);

  const slot1Player = pendingFirst || (spinSlot === 1 && !isSpinning ? landedPlayer : null);
  const slot2Player = spinSlot === 2 && !isSpinning ? landedPlayer : null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
      <style>{WHEEL_CSS}</style>

      {/* Wheel Column */}
      <div className="lg:col-span-6 flex flex-col items-center justify-center">
        <SpinWheelSvg
          slices={displaySlices.map((player, idx) => ({
            id: `${player.uid}-${idx}`,
            label: trimArabicLabel(player.fullName, sliceCount > 10 ? 11 : 14),
            color: WHEEL_SLICE_COLORS[idx % WHEEL_SLICE_COLORS.length],
            highlighted: !isSpinning && !!landedPlayer && landedPlayer.uid === player.uid,
          }))}
          rotationDeg={rotationDeg}
          isSpinning={isSpinning}
          spinDurationSec={3}
          transitionTiming="cubic-bezier(0.12, 0.88, 0.16, 1)"
          wrapperClassName="relative w-[276px] h-[276px] sm:w-[324px] sm:h-[324px] select-none"
          pointerColor="#F59E0B"
          showPointerPin
          outerRimColor="#0F172A"
          rimRingColor="#FACC15"
          showRimPegs
          textOrientation="radial"
          fontSize={sliceCount > 10 ? '10.5' : sliceCount > 6 ? '12' : '13.5'}
          ariaLabel="عجلة القرعة الإقصائية"
          hubContent={
            <>
              <circle cx={cx} cy={cy} r="30" fill="#0F172A" stroke="#FACC15" strokeWidth="3.5" />
              <circle cx={cx} cy={cy} r="22" fill="#1E293B" />
              <text
                x={cx}
                y={cy - 3}
                textAnchor="middle"
                dominantBaseline="middle"
                fill="#FACC15"
                fontSize="11"
                fontWeight="900"
              >
                {isBracketPairsStage ? 'الشبكة' : 'القرعة'}
              </text>
              <text
                x={cx}
                y={cy + 11}
                textAnchor="middle"
                dominantBaseline="middle"
                fill="#E2E8F0"
                fontSize="9"
                fontWeight="800"
              >
                {pool.length} {isBracketPairsStage ? 'مجموعة' : 'اسم'}
              </text>
            </>
          }
        />
      </div>

      {/* Live Dual Selection Panel (Contestant 1 vs Auto-Spun Opponent) */}
      <div className="lg:col-span-6 space-y-3">
        <div className="space-y-0.5">
          <p className="text-xs font-black text-[#3949AB] dark:text-[#A4B7FF]">
            {isBracketPairsStage
              ? 'المرحلة 2 من القرعة · تحديد مواجهات الدور المقبل على الشبكة'
              : `${roundLabel} · المرحلة 1: قرعة العجلة الدوّارة للمتسابقين`}
          </p>
          <h3 className="text-lg font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
            {isBracketPairsStage
              ? isSpinning
                ? spinSlot === 1
                  ? 'تدور العجلة لاختيار فائز المجموعة الأولى في المسار...'
                  : 'تدور العجلة تلقائياً لتحديد خصمه في الدور المقبل...'
                : slot1Player && slot2Player
                ? 'تم ربط المجموعتين على الشبكة! الانتقال للثنائي التالي...'
                : slot1Player
                ? `تم اختيار ${slot1Player.fullName} — جاري سحب خصمه للدور المقبل!`
                : 'تجهيز قرعة مسار الشبكة الإقصائية'
              : isSpinning
              ? spinSlot === 1
                ? 'جاري تدوير العجلة لاختيار المتسابق الأول...'
                : 'تدور العجلة تلقائياً لاختيار المنافس...'
              : slot1Player && slot2Player
              ? 'تم تحديد المواجهة! الانتقال تلقائياً للثنائي التالي...'
              : slot1Player
              ? `تم اختيار ${slot1Player.fullName} — جاري اختيار خصمه تلقائياً!`
              : 'تجهيز العجلة لاختيار المتنافسين'}
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-11 gap-2 items-center">
          {/* Slot 1 */}
          <div
            className={`sm:col-span-5 p-3.5 rounded-2xl border-2 text-center transition-all ${
              slot1Player
                ? slot1Player.uid === myUid
                  ? 'bg-[#E8EAF6] dark:bg-[#252E52] border-[#3949AB] text-[#1A237E] dark:text-[#DCE2FF]'
                  : 'bg-white dark:bg-[#171D29] border-[#3949AB] text-[#1F1F1F] dark:text-[#E6EAF2]'
                : 'bg-[#F8FAFD] dark:bg-[#131924] border-dashed border-[#C4C7C5] dark:border-[#39445C] text-[#747775] dark:text-[#8F99AD]'
            }`}
          >
            <span className="text-[11px] font-bold block opacity-80">
              {isBracketPairsStage ? 'المتأهل الأول' : 'المتسابق الأول'}
            </span>
            {slot1Player ? (
              <div className="mt-1 space-y-0.5">
                <p className="font-black text-sm sm:text-base truncate inline-flex items-center justify-center gap-1 max-w-full">
                  <span className="truncate">{slot1Player.fullName}</span>
                  <StudentAchievementStars
                    goldStars={slot1Player.goldStars}
                    silverStars={slot1Player.silverStars}
                    size="xs"
                  />
                </p>
                <span className="text-[11px] font-semibold block opacity-75 truncate">
                  {slot1Player.className}
                </span>
              </div>
            ) : (
              <p className="mt-1.5 text-xs font-bold">بانتظار توقف العجلة...</p>
            )}
          </div>

          {/* Center VS */}
          <div className="sm:col-span-1 flex justify-center">
            <div className="ko-vs-pulse w-10 h-10 rounded-full bg-[#B45309] text-white font-black text-xs flex items-center justify-center shadow-sm">
              VS
            </div>
          </div>

          {/* Slot 2 */}
          <div
            className={`sm:col-span-5 p-3.5 rounded-2xl border-2 text-center transition-all ${
              slot2Player
                ? slot2Player.uid === myUid
                  ? 'bg-[#FFF3E0] dark:bg-[#332412] border-[#E65100] text-[#5D2900] dark:text-[#FFCC80]'
                  : 'bg-white dark:bg-[#171D29] border-[#E65100] text-[#1F1F1F] dark:text-[#E6EAF2]'
                : 'bg-[#F8FAFD] dark:bg-[#131924] border-dashed border-[#C4C7C5] dark:border-[#39445C] text-[#747775] dark:text-[#8F99AD]'
            }`}
          >
            <span className="text-[11px] font-bold block opacity-80">
              {isBracketPairsStage ? 'المتأهل المنافس' : 'المنافس'}
            </span>
            {slot2Player ? (
              <div className="mt-1 space-y-0.5">
                <p className="font-black text-sm sm:text-base truncate inline-flex items-center justify-center gap-1 max-w-full">
                  <span className="truncate">{slot2Player.fullName}</span>
                  <StudentAchievementStars
                    goldStars={slot2Player.goldStars}
                    silverStars={slot2Player.silverStars}
                    size="xs"
                  />
                </p>
                <span className="text-[11px] font-semibold block opacity-75 truncate">
                  {slot2Player.className}
                </span>
              </div>
            ) : (
              <p className="mt-1.5 text-xs font-bold">
                {slot1Player ? 'تدوير تلقائي الآن...' : 'يُختار تلقائياً'}
              </p>
            )}
          </div>
        </div>

        <p className="text-xs font-semibold text-[#5F6368] dark:text-[#9AA5B8] tabular-nums">
          المتبقي على العجلة:{' '}
          <strong className="text-[#1F1F1F] dark:text-[#E6EAF2]">{pool.length}</strong>{' '}
          {isBracketPairsStage ? 'مجموعة' : 'متسابق'}
        </p>
      </div>
    </div>
  );
};

// Preview strip shown during Stage 2 wheel draw (fusing Round 1 groups into Next-Round bracket pairs)
const DrawnBracketPairsPreview: React.FC<{
  matches: KnockoutMatch[];
  bracketPairOrder: string[];
}> = ({ matches, bracketPairOrder }) => {
  if (!bracketPairOrder || bracketPairOrder.length === 0) return null;
  const byId = new Map<string, { match: KnockoutMatch; gNum: number }>();
  matches.forEach((m, idx) => {
    byId.set(m.matchId, { match: m, gNum: extractRound1GroupNumber(m.matchId, idx + 1) });
  });

  const pairs: Array<{ a: { match: KnockoutMatch; gNum: number }; b: { match: KnockoutMatch; gNum: number } | null }> = [];
  for (let i = 0; i < bracketPairOrder.length; i += 2) {
    const a = byId.get(bracketPairOrder[i]);
    const b = bracketPairOrder[i + 1] ? byId.get(bracketPairOrder[i + 1]) || null : null;
    if (a) pairs.push({ a, b });
  }
  if (pairs.length === 0) return null;

  return (
    <div className="space-y-2">
      <h4 className="text-xs font-black text-[#1A237E] dark:text-[#DCE2FF] flex items-center gap-1.5">
        <Trophy size={14} className="text-[#D97706]" />
        <span>مسارات الدور المقبل التي سحبتها العجلة ({pairs.length})</span>
      </h4>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
        {pairs.map((pair, idx) => (
          <div
            key={`${pair.a.match.matchId}-${pair.b?.match.matchId || 'bye'}`}
            className="px-3 py-2.5 rounded-2xl bg-[#EEF2FF] dark:bg-[#1B223C] border border-[#C5CAE9] dark:border-[#394475] flex items-center justify-between gap-2 text-xs font-black"
          >
            <span className="px-2 py-0.5 rounded-lg bg-[#3949AB] text-white shrink-0">
              مسار #{idx + 1}
            </span>
            <div className="flex-1 flex items-center justify-center gap-2 min-w-0">
              <span className="truncate text-[#1A237E] dark:text-[#DCE2FF]">
                فائز المجموعة {pair.a.gNum}
              </span>
              {pair.b ? (
                <>
                  <span className="px-1.5 py-0.5 rounded bg-[#B45309] text-white text-[10px] shrink-0">
                    VS
                  </span>
                  <span className="truncate text-[#0E7490] dark:text-[#67E8F9]">
                    فائز المجموعة {pair.b.gNum}
                  </span>
                </>
              ) : (
                <span className="text-[#006C4C] dark:text-[#6EE7B7] text-[11px] shrink-0">
                  (عبور مباشر)
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

// ============================================================================
// 5. GRAND FINAL CORONATION CEREMONY (GOLD CUP + CONFETTI + SILVER CUP & STARS)
// ============================================================================

const CONFETTI_PIECES = Array.from({ length: 28 }).map((_, i) => ({
  id: i,
  leftPct: ((i * 37 + 11) % 94) + 3,
  delaySec: ((i * 0.23) % 2.6).toFixed(2),
  durSec: (2.6 + (i % 5) * 0.45).toFixed(2),
  color: ['#FACC15', '#3949AB', '#10B981', '#F43F5E', '#F97316', '#38BDF8'][i % 6],
  width: i % 3 === 0 ? 10 : 7,
  height: i % 2 === 0 ? 14 : 8,
}));

export const KnockoutCoronationCeremony: React.FC<{
  champion: KnockoutPlayer | null;
  runnerUp: KnockoutPlayer | null;
  finalMatch?: KnockoutMatch | null;
  sessionTitle: string;
  myUid?: string;
  playAudio?: boolean;
}> = ({ champion, runnerUp, finalMatch, sessionTitle, myUid, playAudio = true }) => {
  const playedRef = useRef(false);

  useEffect(() => {
    if (!playAudio || playedRef.current || !champion) return;
    playedRef.current = true;
    playCoronationFanfare();
  }, [playAudio, champion]);

  const amChampion = !!myUid && champion?.uid === myUid;
  const amRunnerUp = !!myUid && runnerUp?.uid === myUid;

  return (
    <div className="relative overflow-hidden rounded-[24px] border-2 border-[#FACC15] dark:border-[#B45309] bg-gradient-to-b from-[#0F172A] via-[#1E293B] to-[#0F172A] text-white p-5 sm:p-7">
      <style>{WHEEL_CSS}</style>

      {/* Celebration Confetti Shower (قصاصات الاحتفال) */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        {CONFETTI_PIECES.map((c) => (
          <span
            key={c.id}
            className="ko-confetti-piece absolute -top-4 rounded-sm"
            style={{
              left: `${c.leftPct}%`,
              width: `${c.width}px`,
              height: `${c.height}px`,
              backgroundColor: c.color,
              animationDelay: `${c.delaySec}s`,
              animationDuration: `${c.durSec}s`,
            }}
          />
        ))}
      </div>

      <div className="relative z-10 flex flex-col items-center text-center space-y-5">
        <div className="space-y-1">
          <p className="text-xs font-black text-[#FDE047] tracking-wide">
            حفل التتويج الرسمي · {sessionTitle}
          </p>
          <h2 className="text-2xl sm:text-3xl font-black text-white text-balance">
            بطل بطولة العجلة الإقصائية!
          </h2>
        </div>

        {/* Personal Achievement Notification for Champion / Runner-up */}
        {amChampion && (
          <div className="w-full max-w-lg px-4 py-2.5 rounded-2xl bg-[#FACC15]/20 border border-[#FACC15] text-[#FEF08A] text-xs sm:text-sm font-black flex items-center justify-center gap-2">
            <Star size={17} className="fill-[#FACC15] text-[#FACC15] shrink-0" />
            <span>مبروك! رفعت الكأس الذهبي وأُضيفت شارة البطل (نجمة ذهبية) إلى اسمك كإنجاز دائم!</span>
          </div>
        )}
        {amRunnerUp && (
          <div className="w-full max-w-lg px-4 py-2.5 rounded-2xl bg-[#CBD5E1]/20 border border-[#CBD5E1] text-[#F1F5F9] text-xs sm:text-sm font-black flex items-center justify-center gap-2">
            <Star size={17} className="fill-[#E2E8F0] text-[#E2E8F0] shrink-0" />
            <span>أحسنت! نلت الكأس الفضي وأُضيفت النجمة الفضية إلى اسمك كإنجاز دائم!</span>
          </div>
        )}

        {/* Champion Raising the Golden Cup SVG + Runner-Up Silver Cup Podium */}
        <div className="w-full grid grid-cols-1 md:grid-cols-12 gap-4 items-end max-w-3xl">
          {/* 1ST PLACE — CHAMPION LIFTING THE GOLDEN CUP */}
          <div className="md:col-span-7 p-5 rounded-3xl bg-white/10 border border-[#FACC15]/60 backdrop-blur-sm flex flex-col items-center space-y-3">
            <div className="ko-trophy-lift relative w-44 h-44">
              <svg viewBox="0 0 200 200" className="w-full h-full">
                {/* Rotating Golden Sunburst Rays */}
                <g className="ko-rays-spin" opacity="0.28">
                  {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((deg) => (
                    <polygon
                      key={deg}
                      points="100,100 94,16 106,16"
                      fill="#FACC15"
                      transform={`rotate(${deg}, 100, 100)`}
                    />
                  ))}
                </g>

                {/* Golden Trophy Held Overhead */}
                <g transform="translate(100, 60)">
                  {/* Trophy Handles */}
                  <path
                    d="M-24,-22 C-40,-22 -40,4 -20,4"
                    fill="none"
                    stroke="#F59E0B"
                    strokeWidth="5"
                    strokeLinecap="round"
                  />
                  <path
                    d="M24,-22 C40,-22 40,4 20,4"
                    fill="none"
                    stroke="#F59E0B"
                    strokeWidth="5"
                    strokeLinecap="round"
                  />
                  {/* Trophy Cup Body */}
                  <path
                    d="M-26,-28 L26,-28 L20,6 C17,18 -17,18 -20,6 Z"
                    fill="#FACC15"
                    stroke="#FEF08A"
                    strokeWidth="2"
                  />
                  {/* Shine */}
                  <path d="M-15,-22 L-10,2" stroke="#FFFFFF" strokeWidth="3.5" strokeLinecap="round" opacity="0.65" />
                  {/* Star Emblem on Cup */}
                  <polygon
                    points="0,-17 3.5,-9 12,-9 5,-3.5 7.5,5 0,0 -7.5,5 -5,-3.5 -12,-9 -3.5,-9"
                    fill="#B45309"
                  />
                  {/* Stem & Base */}
                  <rect x="-5" y="14" width="10" height="14" fill="#EAB308" />
                  <rect x="-18" y="26" width="36" height="8" rx="3" fill="#B45309" stroke="#FDE047" strokeWidth="1.5" />
                </g>

                {/* Champion Student Character Raising Both Arms to Lift the Cup */}
                <g transform="translate(100, 146)">
                  {/* Raised Arms holding cup base */}
                  <path d="M-14,0 Q-26,-24 -18,-54" fill="none" stroke="#3949AB" strokeWidth="9" strokeLinecap="round" />
                  <path d="M14,0 Q26,-24 18,-54" fill="none" stroke="#3949AB" strokeWidth="9" strokeLinecap="round" />
                  <circle cx="-18" cy="-56" r="5.5" fill="#F6C39B" />
                  <circle cx="18" cy="-56" r="5.5" fill="#F6C39B" />
                  {/* Torso */}
                  <path d="M-17,-2 L17,-2 L21,34 L-21,34 Z" fill="#3949AB" stroke="#93C5FD" strokeWidth="1.8" />
                  {/* Gold Medal Ribbon on Chest */}
                  <path d="M-8,-2 L0,16 L8,-2" fill="none" stroke="#FACC15" strokeWidth="3" />
                  <circle cx="0" cy="18" r="5.5" fill="#FACC15" stroke="#B45309" strokeWidth="1.2" />
                  {/* Head */}
                  <circle cx="0" cy="-18" r="15" fill="#F6C39B" stroke="#8D5A38" strokeWidth="1.4" />
                  {champion?.gender === 'female' ? (
                    <>
                      <path
                        d="M-16,-16 C-17,-36 17,-36 16,-16 C17,-6 11,1 0,2 C-11,1 -17,-6 -16,-16 Z"
                        fill="#C2185B"
                      />
                      <circle cx="0" cy="-17" r="10.5" fill="#F6C39B" />
                    </>
                  ) : (
                    <path d="M-15,-22 C-14,-35 14,-35 15,-22 C8,-27 -8,-27 -15,-22 Z" fill="#1E293B" />
                  )}
                  {/* Joyful Eyes & Big Smile */}
                  <circle cx="-4.5" cy="-19" r="1.7" fill="#0F172A" />
                  <circle cx="4.5" cy="-19" r="1.7" fill="#0F172A" />
                  <path d="M-5,-12 Q0,-7 5,-12" fill="none" stroke="#7C2D12" strokeWidth="1.8" strokeLinecap="round" />
                </g>
              </svg>
            </div>

            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-xs font-black text-[#FDE047]">
                <Crown size={15} />
                <span>المركز الأول · البطل</span>
              </div>
              <h3 className="text-xl sm:text-2xl font-black text-white flex items-center justify-center gap-2 flex-wrap">
                <span>{champion?.fullName || 'البطل'}</span>
                <span className="inline-flex items-center gap-1 text-xs font-black text-[#FDE047]">
                  <Star size={18} className="fill-[#FACC15] text-[#FACC15]" />
                </span>
              </h3>
              {champion?.className && (
                <p className="text-xs font-semibold text-slate-300">{champion.className}</p>
              )}
              <p className="text-xs font-bold text-[#FEF08A] pt-1">
                شارة البطل: كأس ذهبي + نجمة ذهبية دائمة على الاسم
              </p>
              {finalMatch && (
                <p className="text-xs font-mono font-bold text-slate-300 tabular-nums">
                  نتيجة النهائي:{' '}
                  {finalMatch.p1.uid === champion?.uid ? finalMatch.p1Score : finalMatch.p2Score} نقطة
                </p>
              )}
            </div>
          </div>

          {/* 2ND PLACE — RUNNER-UP WITH SILVER CUP & SILVER STAR */}
          {runnerUp && (
            <div className="md:col-span-5 p-4 rounded-3xl bg-white/5 border border-slate-400/45 flex flex-col items-center space-y-3">
              <div className="w-28 h-28">
                <svg viewBox="0 0 140 140" className="w-full h-full">
                  <g transform="translate(70, 68)">
                    {/* Silver Handles */}
                    <path
                      d="M-22,-24 C-38,-24 -38,4 -18,4"
                      fill="none"
                      stroke="#CBD5E1"
                      strokeWidth="5"
                      strokeLinecap="round"
                    />
                    <path
                      d="M22,-24 C38,-24 38,4 18,4"
                      fill="none"
                      stroke="#CBD5E1"
                      strokeWidth="5"
                      strokeLinecap="round"
                    />
                    {/* Silver Cup Body */}
                    <path
                      d="M-25,-30 L25,-30 L19,6 C15,19 -15,19 -19,6 Z"
                      fill="#E2E8F0"
                      stroke="#FFFFFF"
                      strokeWidth="2"
                    />
                    <path d="M-13,-23 L-8,2" stroke="#FFFFFF" strokeWidth="3.2" strokeLinecap="round" opacity="0.8" />
                    {/* Silver Star Emblem */}
                    <polygon
                      points="0,-18 3.5,-10 12,-10 5,-4.5 7.5,4 0,-1 -7.5,4 -5,-4.5 -12,-10 -3.5,-10"
                      fill="#64748B"
                    />
                    {/* Stem & Pedestal */}
                    <rect x="-5" y="16" width="10" height="16" fill="#94A3B8" />
                    <rect x="-20" y="30" width="40" height="9" rx="3" fill="#475569" stroke="#CBD5E1" strokeWidth="1.5" />
                    <text x="0" y="37" textAnchor="middle" fill="#F8FAFC" fontSize="8" fontWeight="900">
                      #2
                    </text>
                  </g>
                </svg>
              </div>

              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-xs font-black text-slate-200">
                  <Award size={14} />
                  <span>المركز الثاني · الوصيف</span>
                </div>
                <h4 className="text-lg font-black text-white flex items-center justify-center gap-1.5 flex-wrap">
                  <span>{runnerUp.fullName}</span>
                  <Star size={16} className="fill-[#E2E8F0] text-[#CBD5E1]" />
                </h4>
                <p className="text-xs font-semibold text-slate-300">{runnerUp.className}</p>
                <p className="text-[11px] font-bold text-slate-200 pt-1">
                  كأس فضي + نجمة فضية دائمة على الاسم
                </p>
                {finalMatch && (
                  <p className="text-xs font-mono font-bold text-slate-300 tabular-nums">
                    نتيجة النهائي:{' '}
                    {finalMatch.p1.uid === runnerUp.uid ? finalMatch.p1Score : finalMatch.p2Score} نقطة
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 6. SHARED MATCHUP CARD LIST (USED IN MATCHUPS, DUELING, AND ROUND RESULTS)
// ============================================================================

const MatchupCardsGrid: React.FC<{
  matches: KnockoutMatch[];
  questionsPerDuel: number;
  myUid?: string;
  showLiveScores?: boolean;
  activeQuestionStep?: number;
}> = ({ matches, questionsPerDuel, myUid, showLiveScores = false, activeQuestionStep }) => {
  if (matches.length === 0) return null;

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
      {matches.map((m, idx) => {
        const isMyMatch = !!myUid && (m.p1.uid === myUid || m.p2?.uid === myUid);
        const p1Won = m.winnerUid === m.p1.uid;
        const p2Won = !!m.p2 && m.winnerUid === m.p2.uid;
        const hasStep = typeof activeQuestionStep === 'number' && !m.winnerUid && showLiveScores;
        const p1AnsweredStep = hasStep && m.p1Answered >= (activeQuestionStep ?? 0) + 1;
        const p2AnsweredStep = hasStep && m.p2Answered >= (activeQuestionStep ?? 0) + 1;

        return (
          <div
            key={m.matchId}
            className={`p-3 rounded-2xl border transition-colors ${
              isMyMatch
                ? 'bg-[#EEF2FF] dark:bg-[#1D2542] border-[#3949AB]'
                : 'bg-white dark:bg-[#171D29] border-[#E0E2EC] dark:border-[#2C3548]'
            }`}
          >
            <div className="flex items-center justify-between text-[11px] font-bold text-[#5F6368] dark:text-[#9AA5B8] mb-2">
              <span>
                {m.isBye
                  ? m.roundNumber === 1
                    ? `المجموعة #${extractRound1GroupNumber(m.matchId, idx + 1)} (عبور تلقائي)`
                    : 'بطاقة عبور تلقائية'
                  : m.roundNumber === 1
                  ? `المجموعة #${extractRound1GroupNumber(m.matchId, idx + 1)}`
                  : `المواجهة #${idx + 1}`}
                {isMyMatch ? ' · مواجهتك' : ''}
              </span>
              {m.winnerUid ? (
                <span className="text-[#006C4C] dark:text-[#6EE7B7] font-black inline-flex items-center gap-1">
                  <CheckCircle2 size={12} /> حُسمت
                </span>
              ) : showLiveScores ? (
                <span className="text-[#B45309] dark:text-[#FBBF24] font-black">جارية الآن</span>
              ) : (
                <span>جاهزة</span>
              )}
            </div>

            {m.isBye || !m.p2 ? (
              <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#E6F4EA] dark:bg-[#0F2E24] border border-[#A8DAB5] dark:border-[#1E5641]">
                <div className="min-w-0">
                  <p className="font-black text-sm text-[#003825] dark:text-[#A7F3D0] truncate inline-flex items-center gap-1 max-w-full">
                    <span className="truncate">{m.p1.fullName}</span>
                    <StudentAchievementStars
                      goldStars={m.p1.goldStars}
                      silverStars={m.p1.silverStars}
                      size="xs"
                    />
                  </p>
                  <span className="text-[11px] font-semibold text-[#006C4C] dark:text-[#6EE7B7] block">
                    تأهل تلقائياً للدور الموالي (عدد فردي)
                  </span>
                </div>
                <ShieldCheck size={18} className="text-[#006C4C] dark:text-[#6EE7B7] shrink-0" />
              </div>
            ) : (
              <div className="grid grid-cols-11 gap-1.5 items-center">
                {/* Player 1 */}
                <div
                  className={`col-span-5 p-2 rounded-xl border ${
                    p1Won
                      ? 'bg-[#E6F4EA] dark:bg-[#0F2E24] border-[#006C4C]'
                      : m.winnerUid
                      ? 'bg-[#F8FAFD] dark:bg-[#131924] border-[#E0E2EC] dark:border-[#283144] opacity-65'
                      : p1AnsweredStep
                      ? 'bg-[#EEF2FF] dark:bg-[#1C2440] border-[#3949AB]/50'
                      : 'bg-[#F8FAFD] dark:bg-[#131924] border-[#E0E2EC] dark:border-[#283144]'
                  }`}
                >
                  <p className="font-black text-xs sm:text-sm text-[#1F1F1F] dark:text-[#E6EAF2] truncate flex items-center gap-1">
                    <span className="truncate">{m.p1.fullName}</span>
                    <StudentAchievementStars
                      goldStars={m.p1.goldStars}
                      silverStars={m.p1.silverStars}
                      size="xs"
                    />
                  </p>
                  <div className="flex items-center justify-between text-[11px] font-bold text-[#5F6368] dark:text-[#9AA5B8] mt-1 tabular-nums">
                    {showLiveScores ? (
                      <>
                        <span className="font-black text-[#1A237E] dark:text-[#DCE2FF]">
                          {m.p1Score} ن
                        </span>
                        {hasStep ? (
                          <span
                            className={`text-[10px] font-black ${
                              p1AnsweredStep
                                ? 'text-[#006C4C] dark:text-[#6EE7B7]'
                                : 'text-[#B45309] dark:text-[#FBBF24]'
                            }`}
                          >
                            {p1AnsweredStep ? 'أجاب ✓' : 'يفكّر...'}
                          </span>
                        ) : (
                          <span>
                            {Math.min(questionsPerDuel, m.p1Answered)}/{questionsPerDuel}
                            {m.p1Done ? ' ✓' : ''}
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="truncate">{m.p1.className}</span>
                    )}
                  </div>
                  {showLiveScores && m.p1TimeMs > 0 && (
                    <span className="text-[10px] font-semibold text-[#5F6368] dark:text-[#9AA5B8] tabular-nums block mt-0.5">
                      الزمن: {(m.p1TimeMs / 1000).toFixed(1)}ث
                    </span>
                  )}
                  {p1Won && (
                    <span className="text-[10px] font-black text-[#006C4C] dark:text-[#6EE7B7] block mt-0.5">
                      متأهل ✓
                    </span>
                  )}
                </div>

                {/* VS Divider */}
                <div className="col-span-1 flex justify-center">
                  <span className="text-[11px] font-black text-[#B45309] dark:text-[#FBBF24]">
                    VS
                  </span>
                </div>

                {/* Player 2 */}
                <div
                  className={`col-span-5 p-2 rounded-xl border ${
                    p2Won
                      ? 'bg-[#E6F4EA] dark:bg-[#0F2E24] border-[#006C4C]'
                      : m.winnerUid
                      ? 'bg-[#F8FAFD] dark:bg-[#131924] border-[#E0E2EC] dark:border-[#283144] opacity-65'
                      : p2AnsweredStep
                      ? 'bg-[#FFF3E0] dark:bg-[#332212] border-[#E65100]/50'
                      : 'bg-[#F8FAFD] dark:bg-[#131924] border-[#E0E2EC] dark:border-[#283144]'
                  }`}
                >
                  <p className="font-black text-xs sm:text-sm text-[#1F1F1F] dark:text-[#E6EAF2] truncate flex items-center gap-1">
                    <span className="truncate">{m.p2.fullName}</span>
                    <StudentAchievementStars
                      goldStars={m.p2.goldStars}
                      silverStars={m.p2.silverStars}
                      size="xs"
                    />
                  </p>
                  <div className="flex items-center justify-between text-[11px] font-bold text-[#5F6368] dark:text-[#9AA5B8] mt-1 tabular-nums">
                    {showLiveScores ? (
                      <>
                        <span className="font-black text-[#E65100] dark:text-[#FFB74D]">
                          {m.p2Score} ن
                        </span>
                        {hasStep ? (
                          <span
                            className={`text-[10px] font-black ${
                              p2AnsweredStep
                                ? 'text-[#006C4C] dark:text-[#6EE7B7]'
                                : 'text-[#B45309] dark:text-[#FBBF24]'
                            }`}
                          >
                            {p2AnsweredStep ? 'أجاب ✓' : 'يفكّر...'}
                          </span>
                        ) : (
                          <span>
                            {Math.min(questionsPerDuel, m.p2Answered)}/{questionsPerDuel}
                            {m.p2Done ? ' ✓' : ''}
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="truncate">{m.p2.className}</span>
                    )}
                  </div>
                  {showLiveScores && m.p2TimeMs > 0 && (
                    <span className="text-[10px] font-semibold text-[#5F6368] dark:text-[#9AA5B8] tabular-nums block mt-0.5">
                      الزمن: {(m.p2TimeMs / 1000).toFixed(1)}ث
                    </span>
                  )}
                  {p2Won && (
                    <span className="text-[10px] font-black text-[#006C4C] dark:text-[#6EE7B7] block mt-0.5">
                      متأهل ✓
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

// ============================================================================
// 7. SUPERVISOR / HOST LIVE TOURNAMENT CONSOLE
// ============================================================================

export const KnockoutHostConsole: React.FC<{
  session: LiveSession;
  participants: SessionParticipant[];
  onFinishSession: () => Promise<void> | void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}> = ({ session, participants, onFinishSession, onNotify }) => {
  const [tournament, setTournament] = useState<KnockoutTournamentState | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [achievementsMap, setAchievementsMap] = useState<Record<string, StudentAchievement>>({});
  const [duelQuestionRemainingSec, setDuelQuestionRemainingSec] = useState<number>(
    session.questionDurationSeconds || 20
  );

  const tournamentRef = useRef<KnockoutTournamentState | null>(null);
  const participantsRef = useRef<SessionParticipant[]>(participants);
  const initializedRef = useRef(false);
  const initializingRef = useRef(false);
  const spinStepTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stepAdvanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const armedStepKeyRef = useRef<string>('');
  const lastAdvancedStepKeyRef = useRef<string>('');
  const awardsDispatchedRef = useRef(false);
  const lastLiveSyncHashRef = useRef<string>('');

  useEffect(() => {
    participantsRef.current = participants;
  }, [participants]);

  useEffect(() => {
    tournamentRef.current = tournament;
  }, [tournament]);

  const participantUidsKey = useMemo(
    () =>
      participants
        .map((p) => p.uid || p.participantId)
        .filter(Boolean)
        .sort()
        .join('|'),
    [participants]
  );

  // Fetch existing gold/silver achievements for all participants in this room
  useEffect(() => {
    const uids = participantsRef.current.map((p) => p.uid || p.participantId).filter(Boolean);
    if (uids.length === 0) return;
    let cancelled = false;
    void fetchStudentAchievementsMap(uids).then((map) => {
      if (!cancelled) setAchievementsMap(map);
    });
    return () => {
      cancelled = true;
    };
  }, [participantUidsKey]);

  const persistTournament = useCallback(
    async (next: Omit<KnockoutTournamentState, 'updatedAt'>) => {
      const cleanState: KnockoutTournamentState = {
        ...next,
        updatedAt: serverTimestamp(),
      };
      setTournament(cleanState);
      tournamentRef.current = cleanState;
      try {
        await setDoc(doc(db, 'liveSessions', session.sessionId, 'summary', 'tournament'), cleanState);
      } catch (err) {
        console.error('[KnockoutHostConsole] Failed to save tournament state:', err);
      }
    },
    [session.sessionId]
  );

  // Subscribe to existing tournament doc (survives reload cleanly!)
  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, 'liveSessions', session.sessionId, 'summary', 'tournament'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as KnockoutTournamentState;
          setTournament(data);
          tournamentRef.current = data;
          initializedRef.current = true;
          if (data.awardsGranted) awardsDispatchedRef.current = true;
        }
      },
      (err) => {
        console.warn('[KnockoutHostConsole] Tournament snapshot warning:', err);
      }
    );
    return () => unsub();
  }, [session.sessionId]);

  const toKnockoutPlayer = useCallback(
    (p: SessionParticipant, mapOverride?: Record<string, StudentAchievement>): KnockoutPlayer => {
      const uid = p.uid || p.participantId;
      const ach = (mapOverride ?? achievementsMap)[uid];
      return {
        uid,
        fullName: (p.fullName || 'تلميذ').slice(0, 80),
        className: (p.className || '').slice(0, 60),
        gender: p.gender,
        goldStars: ach?.goldStars ?? 0,
        silverStars: ach?.silverStars ?? 0,
      };
    },
    [achievementsMap]
  );

  const questionsPerDuel = Math.min(10, Math.max(2, session.knockoutQuestionsPerDuel || 3));

  // Initialize Round 1 Draw automatically once session becomes active and no tournament exists yet
  useEffect(() => {
    if (session.status !== 'active') return;
    if (initializedRef.current || initializingRef.current || tournamentRef.current) return;
    if (participants.length < 2) return;

    let cancelled = false;
    initializingRef.current = true;

    const initRound1 = async () => {
      try {
        const snapshotParticipants = participantsRef.current;
        const uids = snapshotParticipants.map((p) => p.uid || p.participantId).filter(Boolean);
        let resolvedAchMap = achievementsMap;
        if (uids.some((uid) => !(uid in resolvedAchMap))) {
          try {
            const fetched = await Promise.race([
              fetchStudentAchievementsMap(uids),
              new Promise<Record<string, StudentAchievement>>((resolve) =>
                setTimeout(() => resolve({}), 2000)
              ),
            ]);
            if (Object.keys(fetched).length > 0) {
              resolvedAchMap = { ...resolvedAchMap, ...fetched };
              if (!cancelled) setAchievementsMap(resolvedAchMap);
            }
          } catch {
            // Proceed with available achievements map on fetch failure
          }
        }

        if (cancelled || initializedRef.current || tournamentRef.current) return;
        const latestParticipants = participantsRef.current;
        if (latestParticipants.length < 2) return;

        initializedRef.current = true;
        const initialPool = latestParticipants.map((p) => toKnockoutPlayer(p, resolvedAchMap));
        const firstPick = initialPool[Math.floor(Math.random() * initialPool.length)];
        const totalQ = Math.max(1, session.questions.length);

        await persistTournament({
          sessionId: session.sessionId,
          phase: 'draw',
          drawStage: 'players',
          roundNumber: 1,
          roundLabel: getKnockoutRoundLabel(initialPool.length, 1),
          questionsPerDuel,
          questionStartIndex: 0,
          questionEndIndex: Math.min(totalQ, questionsPerDuel),
          pool: initialPool,
          pendingFirst: null,
          spinNonce: 1,
          spinTargetUid: firstPick.uid,
          spinSlot: 1,
          matches: [],
          bracketPairOrder: [],
          roundsHistory: [],
          champion: null,
          runnerUp: null,
          awardsGranted: false,
        });
      } finally {
        initializingRef.current = false;
      }
    };

    void initRound1();
    return () => {
      cancelled = true;
    };
  }, [
    session.status,
    session.sessionId,
    session.questions.length,
    participants.length,
    questionsPerDuel,
    achievementsMap,
    toKnockoutPlayer,
    persistTournament,
  ]);

  // Backfill gold/silver stars onto active tournament players if achievements arrive after Round 1 init
  useEffect(() => {
    const cur = tournamentRef.current;
    if (!cur || cur.phase === 'coronation') return;
    if (Object.keys(achievementsMap).length === 0) return;

    let changed = false;
    const patchPlayer = (player: KnockoutPlayer): KnockoutPlayer => {
      const ach = achievementsMap[player.uid];
      if (!ach) return player;
      const nextGold = Math.max(player.goldStars ?? 0, ach.goldStars ?? 0);
      const nextSilver = Math.max(player.silverStars ?? 0, ach.silverStars ?? 0);
      if (nextGold === (player.goldStars ?? 0) && nextSilver === (player.silverStars ?? 0)) {
        return player;
      }
      changed = true;
      return { ...player, goldStars: nextGold, silverStars: nextSilver };
    };

    const nextPool = cur.drawStage === 'bracket_pairs' ? cur.pool : cur.pool.map(patchPlayer);
    const nextPending =
      cur.pendingFirst && cur.drawStage !== 'bracket_pairs'
        ? patchPlayer(cur.pendingFirst)
        : cur.pendingFirst;
    const nextMatches = cur.matches.map((m) => ({
      ...m,
      p1: patchPlayer(m.p1),
      p2: m.p2 ? patchPlayer(m.p2) : null,
    }));

    if (changed) {
      void persistTournament({
        ...cur,
        pool: nextPool,
        pendingFirst: nextPending,
        matches: nextMatches,
      });
    }
  }, [achievementsMap, tournament?.phase, tournament?.roundNumber, persistTournament]);

  // Helper: transition from Stage 1 (Round 1 players) into Stage 2 (Bracket group pairing wheel) OR directly to Matchups Bracket
  const finishStage1PlayersDraw = useCallback(
    (cur: KnockoutTournamentState, finalR1Matches: KnockoutMatch[]) => {
      if (finalR1Matches.length >= 3) {
        const groupTokens = buildBracketGroupTokens(finalR1Matches);
        const firstToken = groupTokens[Math.floor(Math.random() * groupTokens.length)];
        void persistTournament({
          ...cur,
          phase: 'draw',
          drawStage: 'bracket_pairs',
          pool: groupTokens,
          pendingFirst: null,
          spinNonce: cur.spinNonce + 1,
          spinTargetUid: firstToken.uid,
          spinSlot: 1,
          matches: finalR1Matches,
          bracketPairOrder: [],
        });
      } else {
        void persistTournament({
          ...cur,
          phase: 'matchups',
          drawStage: 'bracket_pairs',
          pool: [],
          pendingFirst: null,
          spinTargetUid: null,
          spinSlot: null,
          matches: finalR1Matches,
          bracketPairOrder: finalR1Matches.map((m) => m.matchId),
        });
      }
    },
    [persistTournament]
  );

  // Automatic Spinning Wheel State Machine:
  // - Stage 1 ('players'): Spin 1 -> Auto Spin 2 -> Forms Round 1 Groups (م1, م2, ...)
  // - Stage 2 ('bracket_pairs'): Wheel spins again on Group Winners (فائز المجموعة 1, ...) to pair next-round bracket slots!
  // - Then opens the full Champions-League-style Bracket ('matchups') — wheel NEVER spins again in later rounds!
  useEffect(() => {
    if (!tournament || tournament.phase !== 'draw') return;
    if (!tournament.spinTargetUid || !tournament.spinSlot) return;

    if (spinStepTimerRef.current) clearTimeout(spinStepTimerRef.current);

    // Wait 3.05s for the wheel spin animation + 1.15s reveal beat = 4.2s
    spinStepTimerRef.current = setTimeout(() => {
      const cur = tournamentRef.current;
      if (!cur || cur.phase !== 'draw' || !cur.spinTargetUid || !cur.spinSlot) return;

      const picked = cur.pool.find((p) => p.uid === cur.spinTargetUid);
      if (!picked) return;
      const remaining = cur.pool.filter((p) => p.uid !== picked.uid);

      // ---- STAGE 2: PAIRING ROUND 1 GROUP WINNERS FOR NEXT ROUND ON BRACKET ----
      if (cur.drawStage === 'bracket_pairs') {
        const currentOrder = cur.bracketPairOrder || [];
        if (cur.spinSlot === 1) {
          if (remaining.length >= 1) {
            const oppGroup = remaining[Math.floor(Math.random() * remaining.length)];
            void persistTournament({
              ...cur,
              pool: remaining,
              pendingFirst: picked,
              spinNonce: cur.spinNonce + 1,
              spinTargetUid: oppGroup.uid,
              spinSlot: 2,
            });
          } else {
            // Single odd group remaining -> finishes bracket draw
            void persistTournament({
              ...cur,
              phase: 'matchups',
              pool: [],
              pendingFirst: null,
              spinTargetUid: null,
              spinSlot: null,
              bracketPairOrder: [...currentOrder, picked.uid],
            });
          }
        } else {
          const firstGroup = cur.pendingFirst;
          const nextOrder = firstGroup
            ? [...currentOrder, firstGroup.uid, picked.uid]
            : [...currentOrder, picked.uid];

          if (remaining.length >= 2) {
            const nextFirstGroup = remaining[Math.floor(Math.random() * remaining.length)];
            void persistTournament({
              ...cur,
              pool: remaining,
              pendingFirst: null,
              bracketPairOrder: nextOrder,
              spinNonce: cur.spinNonce + 1,
              spinTargetUid: nextFirstGroup.uid,
              spinSlot: 1,
            });
          } else if (remaining.length === 1) {
            void persistTournament({
              ...cur,
              phase: 'matchups',
              pool: [],
              pendingFirst: null,
              spinTargetUid: null,
              spinSlot: null,
              bracketPairOrder: [...nextOrder, remaining[0].uid],
            });
          } else {
            void persistTournament({
              ...cur,
              phase: 'matchups',
              pool: [],
              pendingFirst: null,
              spinTargetUid: null,
              spinSlot: null,
              bracketPairOrder: nextOrder,
            });
          }
        }
        return;
      }

      // ---- STAGE 1: DRAWING ROUND 1 OPPONENTS ----
      if (cur.spinSlot === 1) {
        if (remaining.length >= 1) {
          const oppPick = remaining[Math.floor(Math.random() * remaining.length)];
          void persistTournament({
            ...cur,
            pool: remaining,
            pendingFirst: picked,
            spinNonce: cur.spinNonce + 1,
            spinTargetUid: oppPick.uid,
            spinSlot: 2,
          });
        } else {
          const byeMatch: KnockoutMatch = {
            matchId: `r${cur.roundNumber}-m${cur.matches.length + 1}`,
            roundNumber: cur.roundNumber,
            p1: picked,
            p2: null,
            p1BaseScore: 0,
            p2BaseScore: 0,
            p1BaseCorrect: 0,
            p2BaseCorrect: 0,
            p1BaseAnswered: 0,
            p2BaseAnswered: 0,
            p1BaseTimeMs: 0,
            p2BaseTimeMs: 0,
            p1Score: 0,
            p2Score: 0,
            p1Correct: 0,
            p2Correct: 0,
            p1Answered: 0,
            p2Answered: 0,
            p1TimeMs: 0,
            p2TimeMs: 0,
            p1Done: true,
            p2Done: true,
            winnerUid: picked.uid,
            loserUid: null,
            isBye: true,
          };
          finishStage1PlayersDraw(cur, [...cur.matches, byeMatch]);
        }
      } else {
        const firstPlayer = cur.pendingFirst;
        const newMatches = firstPlayer
          ? [
              ...cur.matches,
              {
                matchId: `r${cur.roundNumber}-m${cur.matches.length + 1}`,
                roundNumber: cur.roundNumber,
                p1: firstPlayer,
                p2: picked,
                p1BaseScore: 0,
                p2BaseScore: 0,
                p1BaseCorrect: 0,
                p2BaseCorrect: 0,
                p1BaseAnswered: 0,
                p2BaseAnswered: 0,
                p1BaseTimeMs: 0,
                p2BaseTimeMs: 0,
                p1Score: 0,
                p2Score: 0,
                p1Correct: 0,
                p2Correct: 0,
                p1Answered: 0,
                p2Answered: 0,
                p1TimeMs: 0,
                p2TimeMs: 0,
                p1Done: false,
                p2Done: false,
                winnerUid: null,
                loserUid: null,
                isBye: false,
              } as KnockoutMatch,
            ]
          : cur.matches;

        if (remaining.length >= 2) {
          const nextFirst = remaining[Math.floor(Math.random() * remaining.length)];
          void persistTournament({
            ...cur,
            pool: remaining,
            pendingFirst: null,
            matches: newMatches,
            spinNonce: cur.spinNonce + 1,
            spinTargetUid: nextFirst.uid,
            spinSlot: 1,
          });
        } else if (remaining.length === 1) {
          const byePlayer = remaining[0];
          const byeMatch: KnockoutMatch = {
            matchId: `r${cur.roundNumber}-m${newMatches.length + 1}`,
            roundNumber: cur.roundNumber,
            p1: byePlayer,
            p2: null,
            p1BaseScore: 0,
            p2BaseScore: 0,
            p1BaseCorrect: 0,
            p2BaseCorrect: 0,
            p1BaseAnswered: 0,
            p2BaseAnswered: 0,
            p1BaseTimeMs: 0,
            p2BaseTimeMs: 0,
            p1Score: 0,
            p2Score: 0,
            p1Correct: 0,
            p2Correct: 0,
            p1Answered: 0,
            p2Answered: 0,
            p1TimeMs: 0,
            p2TimeMs: 0,
            p1Done: true,
            p2Done: true,
            winnerUid: byePlayer.uid,
            loserUid: null,
            isBye: true,
          };
          finishStage1PlayersDraw(cur, [...newMatches, byeMatch]);
        } else {
          finishStage1PlayersDraw(cur, newMatches);
        }
      }
    }, 4200);

    return () => {
      if (spinStepTimerRef.current) clearTimeout(spinStepTimerRef.current);
    };
  }, [
    tournament?.phase,
    tournament?.drawStage,
    tournament?.spinNonce,
    tournament?.spinTargetUid,
    tournament?.spinSlot,
    finishStage1PlayersDraw,
    persistTournament,
  ]);

  // Fast-forward current wheel draw stage (Stage 1 -> Stage 2 wheel, Stage 2 -> Complete Bracket!)
  const handleFastForwardDraw = async () => {
    const cur = tournamentRef.current;
    if (!cur || cur.phase !== 'draw') return;
    if (spinStepTimerRef.current) clearTimeout(spinStepTimerRef.current);

    const remaining = [...cur.pool];
    for (let i = remaining.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [remaining[i], remaining[j]] = [remaining[j], remaining[i]];
    }
    if (cur.pendingFirst) {
      remaining.unshift(cur.pendingFirst);
    }

    if (cur.drawStage === 'bracket_pairs') {
      const finalOrder = [...(cur.bracketPairOrder || []), ...remaining.map((r) => r.uid)];
      await persistTournament({
        ...cur,
        phase: 'matchups',
        pool: [],
        pendingFirst: null,
        spinTargetUid: null,
        spinSlot: null,
        bracketPairOrder: finalOrder,
      });
      return;
    }

    const builtMatches = [...cur.matches];
    while (remaining.length >= 2) {
      const p1 = remaining.shift()!;
      const p2 = remaining.shift()!;
      builtMatches.push({
        matchId: `r${cur.roundNumber}-m${builtMatches.length + 1}`,
        roundNumber: cur.roundNumber,
        p1,
        p2,
        p1BaseScore: 0,
        p2BaseScore: 0,
        p1BaseCorrect: 0,
        p2BaseCorrect: 0,
        p1BaseAnswered: 0,
        p2BaseAnswered: 0,
        p1BaseTimeMs: 0,
        p2BaseTimeMs: 0,
        p1Score: 0,
        p2Score: 0,
        p1Correct: 0,
        p2Correct: 0,
        p1Answered: 0,
        p2Answered: 0,
        p1TimeMs: 0,
        p2TimeMs: 0,
        p1Done: false,
        p2Done: false,
        winnerUid: null,
        loserUid: null,
        isBye: false,
      });
    }

    if (remaining.length === 1) {
      const byePlayer = remaining[0];
      builtMatches.push({
        matchId: `r${cur.roundNumber}-m${builtMatches.length + 1}`,
        roundNumber: cur.roundNumber,
        p1: byePlayer,
        p2: null,
        p1BaseScore: 0,
        p2BaseScore: 0,
        p1BaseCorrect: 0,
        p2BaseCorrect: 0,
        p1BaseAnswered: 0,
        p2BaseAnswered: 0,
        p1BaseTimeMs: 0,
        p2BaseTimeMs: 0,
        p1Score: 0,
        p2Score: 0,
        p1Correct: 0,
        p2Correct: 0,
        p1Answered: 0,
        p2Answered: 0,
        p1TimeMs: 0,
        p2TimeMs: 0,
        p1Done: true,
        p2Done: true,
        winnerUid: byePlayer.uid,
        loserUid: null,
        isBye: true,
      });
    }

    finishStage1PlayersDraw(cur, builtMatches);
  };

  // Start head-to-head duels for this round (snapshots baseline stats for fresh 0-vs-0 scoring!)
  const handleStartRoundDuels = async () => {
    const cur = tournamentRef.current;
    if (!cur || cur.phase !== 'matchups' || isBusy) return;
    setIsBusy(true);
    try {
      const pMap = new Map<string, SessionParticipant>();
      participantsRef.current.forEach((p) => pMap.set(p.uid || p.participantId, p));

      const initializedMatches: KnockoutMatch[] = cur.matches.map((m) => {
        const s1 = pMap.get(m.p1.uid);
        const s2 = m.p2 ? pMap.get(m.p2.uid) : undefined;
        return {
          ...m,
          p1BaseScore: s1?.score ?? 0,
          p1BaseCorrect: s1?.correctCount ?? 0,
          p1BaseAnswered: s1?.answeredCount ?? 0,
          p1BaseTimeMs: s1?.totalTimeMs ?? 0,
          p2BaseScore: s2?.score ?? 0,
          p2BaseCorrect: s2?.correctCount ?? 0,
          p2BaseAnswered: s2?.answeredCount ?? 0,
          p2BaseTimeMs: s2?.totalTimeMs ?? 0,
          p1Score: 0,
          p2Score: 0,
          p1Correct: 0,
          p2Correct: 0,
          p1Answered: 0,
          p2Answered: 0,
          p1TimeMs: 0,
          p2TimeMs: 0,
          p1Done: !!m.isBye,
          p2Done: !!m.isBye || !m.p2,
          winnerUid: m.isBye ? m.p1.uid : null,
          loserUid: null,
        };
      });

      lastLiveSyncHashRef.current = '';
      lastAdvancedStepKeyRef.current = '';
      armedStepKeyRef.current = '';
      if (stepAdvanceTimerRef.current) {
        clearTimeout(stepAdvanceTimerRef.current);
        stepAdvanceTimerRef.current = null;
      }
      const nowMs = Date.now();
      await persistTournament({
        ...cur,
        phase: 'dueling',
        currentQuestionStep: 0,
        questionOpenedAtMs: nowMs,
        matches: initializedMatches,
        roundStartedAtMs: nowMs,
      });
    } finally {
      setIsBusy(false);
    }
  };

  // Finalize current round -> either advance to round_results OR crown Grand Final Champion & Runner-up!
  const finalizeCurrentRound = useCallback(
    async (cur: KnockoutTournamentState, evaluatedMatches: KnockoutMatch[]) => {
      const resolvedMatches = evaluatedMatches.map((m) => {
        if (m.winnerUid) return m;
        const { winnerUid, loserUid } = resolveMatchWinner(m);
        return {
          ...m,
          p1Done: true,
          p2Done: true,
          winnerUid,
          loserUid,
        };
      });

      const qualifiedPlayers: KnockoutPlayer[] = [];
      resolvedMatches.forEach((m) => {
        if (m.winnerUid === m.p1.uid) qualifiedPlayers.push(m.p1);
        else if (m.p2 && m.winnerUid === m.p2.uid) qualifiedPlayers.push(m.p2);
      });

      // Check if this was the GRAND FINAL (1 non-bye match -> 1 Champion + 1 Runner-Up!)
      const isGrandFinal =
        resolvedMatches.length === 1 && !resolvedMatches[0].isBye && !!resolvedMatches[0].p2;

      if (isGrandFinal || qualifiedPlayers.length <= 1) {
        const finalMatch = resolvedMatches[0];
        const champBase =
          finalMatch.winnerUid === finalMatch.p1.uid
            ? finalMatch.p1
            : finalMatch.p2 || finalMatch.p1;
        const runnerBase =
          finalMatch.loserUid && finalMatch.p2
            ? finalMatch.loserUid === finalMatch.p1.uid
              ? finalMatch.p1
              : finalMatch.p2
            : null;

        const champWithNewStar: KnockoutPlayer = {
          ...champBase,
          goldStars: (champBase.goldStars ?? 0) + 1,
        };
        const runnerWithNewStar: KnockoutPlayer | null = runnerBase
          ? {
              ...runnerBase,
              silverStars: (runnerBase.silverStars ?? 0) + 1,
            }
          : null;

        // Grant persistent Gold Star / Cup & Silver Star / Cup in Firestore once!
        let awarded = cur.awardsGranted ?? false;
        if (!awardsDispatchedRef.current && !awarded) {
          awardsDispatchedRef.current = true;
          const [gRes, sRes] = await Promise.all([
            grantTournamentAchievement({
              uid: champBase.uid,
              fullName: champBase.fullName,
              sessionId: session.sessionId,
              sessionTitle: session.title,
              awardType: 'champion',
            }),
            runnerBase
              ? grantTournamentAchievement({
                  uid: runnerBase.uid,
                  fullName: runnerBase.fullName,
                  sessionId: session.sessionId,
                  sessionTitle: session.title,
                  awardType: 'runner_up',
                })
              : Promise.resolve(null),
          ]);
          awarded = !!(gRes || sRes);
        }

        await persistTournament({
          ...cur,
          phase: 'coronation',
          matches: resolvedMatches,
          champion: champWithNewStar,
          runnerUp: runnerWithNewStar,
          awardsGranted: awarded,
        });

        await onFinishSession();
        onNotify(
          `تتويج البطل ${champBase.fullName} بالكأس والنجمة الذهبية${
            runnerBase ? ` والوصيف ${runnerBase.fullName} بالكأس والنجمة الفضية` : ''
          }!`
        );
        return;
      }

      // Otherwise show Round Results with all qualified winners!
      await persistTournament({
        ...cur,
        phase: 'round_results',
        matches: resolvedMatches,
      });
    },
    [onFinishSession, onNotify, persistTournament, session.sessionId, session.title]
  );

  // Helper: recompute live scores from latest participants snapshot
  const buildEvaluatedMatches = useCallback(
    (cur: KnockoutTournamentState, list: SessionParticipant[]): KnockoutMatch[] => {
      const pMap = new Map<string, SessionParticipant>();
      list.forEach((p) => pMap.set(p.uid || p.participantId, p));

      return cur.matches.map((m) => {
        if (m.isBye || !m.p2) {
          return { ...m, p1Done: true, p2Done: true, winnerUid: m.p1.uid, loserUid: null };
        }

        const s1 = pMap.get(m.p1.uid);
        const s2 = pMap.get(m.p2.uid);

        const p1Score = Math.max(0, (s1?.score ?? m.p1BaseScore) - m.p1BaseScore);
        const p1Correct = Math.max(0, (s1?.correctCount ?? m.p1BaseCorrect) - m.p1BaseCorrect);
        const p1Answered = Math.max(0, (s1?.answeredCount ?? m.p1BaseAnswered) - m.p1BaseAnswered);
        const p1TimeMs = Math.max(0, (s1?.totalTimeMs ?? m.p1BaseTimeMs) - m.p1BaseTimeMs);
        const p1Done = p1Answered >= cur.questionsPerDuel || !!s1?.finished;

        const p2Score = Math.max(0, (s2?.score ?? m.p2BaseScore) - m.p2BaseScore);
        const p2Correct = Math.max(0, (s2?.correctCount ?? m.p2BaseCorrect) - m.p2BaseCorrect);
        const p2Answered = Math.max(0, (s2?.answeredCount ?? m.p2BaseAnswered) - m.p2BaseAnswered);
        const p2TimeMs = Math.max(0, (s2?.totalTimeMs ?? m.p2BaseTimeMs) - m.p2BaseTimeMs);
        const p2Done = p2Answered >= cur.questionsPerDuel || !!s2?.finished;

        const nextM: KnockoutMatch = {
          ...m,
          p1Score,
          p1Correct,
          p1Answered,
          p1TimeMs,
          p1Done,
          p2Score,
          p2Correct,
          p2Answered,
          p2TimeMs,
          p2Done,
        };

        if (p1Done && p2Done) {
          const { winnerUid, loserUid } = resolveMatchWinner(nextM);
          nextM.winnerUid = winnerUid;
          nextM.loserUid = loserUid;
        }

        return nextM;
      });
    },
    []
  );

  // Advance ALL competitors simultaneously to the next synchronized question (or finalize round)
  const handleAdvanceDuelQuestion = useCallback(async () => {
    const cur = tournamentRef.current;
    if (!cur || cur.phase !== 'dueling') return;
    const step = cur.currentQuestionStep ?? 0;
    const stepKey = `${cur.roundNumber}:${step}`;
    if (lastAdvancedStepKeyRef.current === stepKey) return;
    lastAdvancedStepKeyRef.current = stepKey;
    armedStepKeyRef.current = '';

    if (stepAdvanceTimerRef.current) {
      clearTimeout(stepAdvanceTimerRef.current);
      stepAdvanceTimerRef.current = null;
    }

    const evaluated = buildEvaluatedMatches(cur, participantsRef.current);
    const allResolved = evaluated.every((m) => !!m.winnerUid);
    if (step + 1 < cur.questionsPerDuel && !allResolved) {
      await persistTournament({
        ...cur,
        currentQuestionStep: step + 1,
        questionOpenedAtMs: Date.now(),
        matches: evaluated,
      });
    } else {
      await finalizeCurrentRound(cur, evaluated);
    }
  }, [buildEvaluatedMatches, finalizeCurrentRound, persistTournament]);

  // Synchronized per-question countdown clock & automatic timeout advance (+2.5s network grace)
  useEffect(() => {
    if (!tournament || tournament.phase !== 'dueling') return;
    const activeStep = tournament.currentQuestionStep ?? 0;
    const qLen = Math.max(1, session.questions.length);
    const budget = getSessionQuestionTimeBudget(
      session,
      (tournament.questionStartIndex + activeStep) % qLen
    );
    const openedAtMs = tournament.questionOpenedAtMs || tournament.roundStartedAtMs || Date.now();
    const totalMs = budget.durationSeconds * 1000;

    const tick = () => {
      const elapsed = Date.now() - openedAtMs;
      const remSec = Math.max(0, Math.ceil((totalMs - elapsed) / 1000));
      setDuelQuestionRemainingSec(remSec);
    };
    tick();
    const interval = setInterval(tick, 250);

    const graceDelayMs = Math.max(600, totalMs + 2500 - (Date.now() - openedAtMs));
    const timeoutId = setTimeout(() => {
      void handleAdvanceDuelQuestion();
    }, graceDelayMs);

    return () => {
      clearInterval(interval);
      clearTimeout(timeoutId);
    };
  }, [
    tournament?.phase,
    tournament?.roundNumber,
    tournament?.questionStartIndex,
    tournament?.currentQuestionStep,
    tournament?.questionOpenedAtMs,
    tournament?.roundStartedAtMs,
    session.questionDurationSeconds,
    session.speedChallenge,
    session.speedMinDurationSeconds,
    session.questions.length,
    handleAdvanceDuelQuestion,
  ]);

  // Clear pending 1.8s step advance timer when leaving dueling phase or switching round/step
  useEffect(() => {
    return () => {
      if (stepAdvanceTimerRef.current) {
        clearTimeout(stepAdvanceTimerRef.current);
        stepAdvanceTimerRef.current = null;
      }
      armedStepKeyRef.current = '';
    };
  }, [tournament?.phase, tournament?.roundNumber, tournament?.currentQuestionStep]);

  // Real-time duel score tracker + auto-advance when ALL active players finish the synchronized question
  useEffect(() => {
    if (!tournament || tournament.phase !== 'dueling') return;
    const activeStep = tournament.currentQuestionStep ?? 0;
    const updatedMatches = buildEvaluatedMatches(tournament, participants);

    const activeMatches = updatedMatches.filter((m) => !m.isBye && !!m.p2);
    const allResolved = updatedMatches.every((m) => !!m.winnerUid);
    const allAnsweredCurrentStep =
      activeMatches.length > 0 &&
      activeMatches.every(
        (m) =>
          (m.p1Answered >= activeStep + 1 || m.p1Done) &&
          (m.p2Answered >= activeStep + 1 || m.p2Done)
      );

    const hash = updatedMatches
      .map(
        (m) =>
          `${m.matchId}:${m.p1Score},${m.p1Answered},${m.p1Done ? 1 : 0}|${m.p2Score},${m.p2Answered},${m.p2Done ? 1 : 0}|${m.winnerUid || ''}`
      )
      .join(';');

    // Only finalize immediately when there are no active duel matches (e.g., all bye);
    // otherwise let live scores sync and preserve the 1800ms pause in the step-advance effect below.
    if (allResolved && activeMatches.length === 0) {
      if (lastLiveSyncHashRef.current !== `DONE:${hash}`) {
        lastLiveSyncHashRef.current = `DONE:${hash}`;
        void finalizeCurrentRound(tournament, updatedMatches);
      }
      return;
    }

    if (hash !== lastLiveSyncHashRef.current) {
      lastLiveSyncHashRef.current = hash;
      const syncDelay = allAnsweredCurrentStep ? 250 : 650;
      const t = setTimeout(() => {
        const cur = tournamentRef.current;
        if (!cur || cur.phase !== 'dueling') return;
        void persistTournament({
          ...cur,
          matches: updatedMatches,
        });
      }, syncDelay);
      return () => clearTimeout(t);
    }
  }, [participants, tournament, buildEvaluatedMatches, finalizeCurrentRound, persistTournament]);

  // Separate effect: once everyone has answered the current synchronized step, pause 1.8s so both players see speed scores, then open next question or finalize round!
  useEffect(() => {
    if (!tournament || tournament.phase !== 'dueling') return;
    const activeStep = tournament.currentQuestionStep ?? 0;
    const stepKey = `${tournament.roundNumber}:${activeStep}`;
    if (lastAdvancedStepKeyRef.current === stepKey || armedStepKeyRef.current === stepKey) return;

    const evaluated = buildEvaluatedMatches(tournament, participants);
    const activeMatches = evaluated.filter((m) => !m.isBye && !!m.p2);
    if (activeMatches.length === 0) return;

    const allAnsweredStep = activeMatches.every(
      (m) =>
        (m.p1Answered >= activeStep + 1 || m.p1Done) &&
        (m.p2Answered >= activeStep + 1 || m.p2Done)
    );
    if (!allAnsweredStep) return;

    armedStepKeyRef.current = stepKey;
    if (stepAdvanceTimerRef.current) clearTimeout(stepAdvanceTimerRef.current);
    stepAdvanceTimerRef.current = setTimeout(() => {
      void handleAdvanceDuelQuestion();
    }, 1800);
  }, [participants, tournament, buildEvaluatedMatches, handleAdvanceDuelQuestion]);

  // Launch Next Round DIRECTLY along the drawn Bracket Tree (NO wheel re-spin!)
  const handleStartNextBracketRound = async () => {
    const cur = tournamentRef.current;
    if (!cur || cur.phase !== 'round_results' || isBusy) return;
    setIsBusy(true);
    try {
      // Order current round matches deterministically along the drawn bracket
      const orderedMatches =
        cur.roundNumber === 1
          ? getOrderedRound1Matches(cur.matches, cur.bracketPairOrder)
          : cur.matches;

      const orderedQualifiers: KnockoutPlayer[] = [];
      orderedMatches.forEach((m) => {
        if (m.winnerUid === m.p1.uid) orderedQualifiers.push(m.p1);
        else if (m.p2 && m.winnerUid === m.p2.uid) orderedQualifiers.push(m.p2);
      });

      if (orderedQualifiers.length < 2) return;

      const historyEntry: KnockoutRoundHistory = {
        roundNumber: cur.roundNumber,
        roundLabel: cur.roundLabel,
        matches: cur.matches,
        qualifiedUids: orderedQualifiers.map((q) => q.uid),
      };

      const nextRoundNum = cur.roundNumber + 1;
      const totalQ = Math.max(1, session.questions.length);
      const nextStart = (cur.questionStartIndex + cur.questionsPerDuel) % totalQ;
      const nextEnd = (nextStart + cur.questionsPerDuel) % totalQ;

      const pMap = new Map<string, SessionParticipant>();
      participantsRef.current.forEach((p) => pMap.set(p.uid || p.participantId, p));

      const nextMatches: KnockoutMatch[] = [];
      for (let i = 0; i < orderedQualifiers.length; i += 2) {
        const p1 = orderedQualifiers[i];
        const p2 = orderedQualifiers[i + 1] || null;
        const s1 = pMap.get(p1.uid);
        const s2 = p2 ? pMap.get(p2.uid) : undefined;
        const isBye = !p2;

        nextMatches.push({
          matchId: `r${nextRoundNum}-m${nextMatches.length + 1}`,
          roundNumber: nextRoundNum,
          p1,
          p2,
          p1BaseScore: s1?.score ?? 0,
          p1BaseCorrect: s1?.correctCount ?? 0,
          p1BaseAnswered: s1?.answeredCount ?? 0,
          p1BaseTimeMs: s1?.totalTimeMs ?? 0,
          p2BaseScore: s2?.score ?? 0,
          p2BaseCorrect: s2?.correctCount ?? 0,
          p2BaseAnswered: s2?.answeredCount ?? 0,
          p2BaseTimeMs: s2?.totalTimeMs ?? 0,
          p1Score: 0,
          p2Score: 0,
          p1Correct: 0,
          p2Correct: 0,
          p1Answered: 0,
          p2Answered: 0,
          p1TimeMs: 0,
          p2TimeMs: 0,
          p1Done: isBye,
          p2Done: isBye,
          winnerUid: isBye ? p1.uid : null,
          loserUid: null,
          isBye,
        });
      }

      lastLiveSyncHashRef.current = '';
      lastAdvancedStepKeyRef.current = '';
      armedStepKeyRef.current = '';
      if (stepAdvanceTimerRef.current) {
        clearTimeout(stepAdvanceTimerRef.current);
        stepAdvanceTimerRef.current = null;
      }
      const nowMs = Date.now();

      await persistTournament({
        ...cur,
        phase: 'dueling',
        roundNumber: nextRoundNum,
        roundLabel: getKnockoutRoundLabel(orderedQualifiers.length, nextRoundNum),
        questionStartIndex: nextStart,
        questionEndIndex: nextEnd,
        currentQuestionStep: 0,
        questionOpenedAtMs: nowMs,
        roundStartedAtMs: nowMs,
        pool: [],
        pendingFirst: null,
        spinTargetUid: null,
        spinSlot: null,
        matches: nextMatches,
        roundsHistory: [...cur.roundsHistory, historyEntry].slice(-14),
      });
    } finally {
      setIsBusy(false);
    }
  };

  if (!tournament) {
    return (
      <div className="p-6 rounded-2xl border border-[#E0E2EC] dark:border-[#2C3548] bg-[#F8FAFD] dark:bg-[#131924] text-center space-y-2">
        <RotateCw size={24} className="mx-auto text-[#3949AB] dark:text-[#A4B7FF] animate-spin" />
        <p className="text-sm font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
          جاري تحضير عجلة البطولة الإقصائية...
        </p>
      </div>
    );
  }

  const qualifiersThisRound = tournament.matches
    .map((m) => (m.winnerUid === m.p1.uid ? m.p1 : m.p2 && m.winnerUid === m.p2.uid ? m.p2 : null))
    .filter((p): p is KnockoutPlayer => !!p);

  return (
    <div className="space-y-4">
      {/* Round Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 rounded-2xl bg-[#EEF2FF] dark:bg-[#1B223C] border border-[#C5CAE9] dark:border-[#394475]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#3949AB] text-white flex items-center justify-center shrink-0">
            <Trophy size={18} />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-[#3949AB] dark:text-[#A4B7FF]">
              بطولة العجلة الإقصائية · الجولة {tournament.roundNumber}
            </p>
            <h3 className="text-base font-black text-[#1A237E] dark:text-[#E6EAF2] truncate">
              {tournament.phase === 'coronation' ? 'التتويج والنتائج النهائية' : tournament.roundLabel}
            </h3>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tournament.phase === 'draw' && (
            <Button
              size="sm"
              variant="secondary"
              icon={FastForward}
              onClick={handleFastForwardDraw}
            >
              {tournament.drawStage === 'bracket_pairs'
                ? 'إكمال قرعة الشبكة فوراً'
                : 'إكمال قرعة الدور الأول فوراً'}
            </Button>
          )}
          {tournament.phase === 'matchups' && (
            <Button
              size="sm"
              icon={Play}
              disabled={isBusy}
              onClick={handleStartRoundDuels}
            >
              انطلاق المواجهات الآن
            </Button>
          )}
          {tournament.phase === 'dueling' && (
            <>
              {(tournament.currentQuestionStep ?? 0) + 1 < tournament.questionsPerDuel && (
                <Button
                  size="sm"
                  icon={FastForward}
                  onClick={() => void handleAdvanceDuelQuestion()}
                >
                  السؤال التالي الآن
                </Button>
              )}
              <Button
                size="sm"
                variant="secondary"
                icon={CheckCircle2}
                onClick={() =>
                  void finalizeCurrentRound(
                    tournament,
                    buildEvaluatedMatches(tournament, participantsRef.current)
                  )
                }
              >
                حسم الدور وإعلان المتأهلين
              </Button>
            </>
          )}
          {tournament.phase === 'round_results' && qualifiersThisRound.length >= 2 && (
            <Button
              size="sm"
              icon={Play}
              disabled={isBusy}
              onClick={handleStartNextBracketRound}
            >
              {qualifiersThisRound.length === 2
                ? 'انطلاق النهائي الكبير الآن!'
                : `انطلاق ${getKnockoutRoundLabel(qualifiersThisRound.length, tournament.roundNumber + 1)} الآن`}
            </Button>
          )}
        </div>
      </div>

      {/* PHASE 1: LIVE AUTO-SPINNING WHEEL DRAW (STAGE 1: PLAYERS -> STAGE 2: BRACKET GROUP PAIRINGS) */}
      {tournament.phase === 'draw' && (
        <div className="space-y-4">
          <div className="p-4 sm:p-5 rounded-3xl bg-white dark:bg-[#171D29] border border-[#E0E2EC] dark:border-[#2C3548]">
            <KnockoutSpinWheel
              pool={tournament.pool}
              spinNonce={tournament.spinNonce}
              spinTargetUid={tournament.spinTargetUid}
              spinSlot={tournament.spinSlot}
              pendingFirst={tournament.pendingFirst}
              roundLabel={tournament.roundLabel}
              drawStage={tournament.drawStage}
              enableSound
            />
          </div>

          {tournament.drawStage === 'bracket_pairs' && (tournament.bracketPairOrder?.length ?? 0) > 0 && (
            <DrawnBracketPairsPreview
              matches={tournament.matches}
              bracketPairOrder={tournament.bracketPairOrder || []}
            />
          )}

          {tournament.matches.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-black text-[#444746] dark:text-[#B6C0D2] flex items-center gap-1.5">
                <Swords size={14} className="text-[#3949AB]" />
                <span>
                  {tournament.drawStage === 'bracket_pairs'
                    ? `مجموعات الدور الأول المكتملة (${tournament.matches.length})`
                    : `المجموعات التي تم سحبها حتى الآن (${tournament.matches.length})`}
                </span>
              </h4>
              <MatchupCardsGrid
                matches={tournament.matches}
                questionsPerDuel={tournament.questionsPerDuel}
              />
            </div>
          )}
        </div>
      )}

      {/* PHASE 2: COMPLETE TOURNAMENT BRACKET READY BEFORE STARTING DUELS */}
      {tournament.phase === 'matchups' && (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-[#FFFDF2] dark:bg-[#231D11] border border-[#F59E0B]/50 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <h4 className="text-sm sm:text-base font-black text-[#78350F] dark:text-[#FDE68A]">
                اكتملت القرعة! شبكة البطولة الكاملة جاهزة — {tournament.roundLabel}
              </h4>
              <p className="text-xs font-semibold text-[#92400E] dark:text-[#FCD34D]">
                يُعرض نفس السؤال للمتنافسَين في نفس اللحظة ({tournament.questionsPerDuel} أسئلة) — والأسرع في الإجابة الصحيحة يحصل على نقاط أكثر (حتى 30 نقطة)!
              </p>
            </div>
            <Button icon={Play} disabled={isBusy} onClick={handleStartRoundDuels}>
              بدء التنافس الآن
            </Button>
          </div>

          <KnockoutBracketView tournament={tournament} sessionTitle={session.title} />

          <MatchupCardsGrid
            matches={getOrderedRound1Matches(tournament.matches, tournament.bracketPairOrder)}
            questionsPerDuel={tournament.questionsPerDuel}
          />
        </div>
      )}

      {/* PHASE 3: LIVE SYNCHRONIZED HEAD-TO-HEAD DUELING */}
      {tournament.phase === 'dueling' && (() => {
        const activeStep = tournament.currentQuestionStep ?? 0;
        const qLen = Math.max(1, session.questions.length);
        const liveQ = session.questions[(tournament.questionStartIndex + activeStep) % qLen];
        const liveBudget = getSessionQuestionTimeBudget(
          session,
          (tournament.questionStartIndex + activeStep) % qLen
        );
        const activeDuelMatches = tournament.matches.filter((m) => !m.isBye && !!m.p2);
        const totalDuelPlayers = activeDuelMatches.length * 2;
        const answeredStepCount = activeDuelMatches.reduce(
          (acc, m) =>
            acc +
            (m.p1Answered >= activeStep + 1 ? 1 : 0) +
            (m.p2Answered >= activeStep + 1 ? 1 : 0),
          0
        );
        const potentialNow = computeLivePotentialKnockoutPoints(
          duelQuestionRemainingSec,
          liveBudget.durationSeconds
        );
        return (
          <div className="space-y-3">
            {/* Synchronized Live Question Board */}
            <div className="p-4 rounded-2xl bg-white dark:bg-[#171D29] border-2 border-[#3949AB]/40 dark:border-[#5C70E0]/40 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-black">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-1 rounded-xl bg-[#3949AB] text-white tabular-nums">
                    السؤال المتزامن {activeStep + 1} / {tournament.questionsPerDuel}
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-[#FEF3C7] dark:bg-[#3B2E12] text-[#92400E] dark:text-[#FDE68A] tabular-nums">
                    <Zap size={13} /> نقاط السرعة الآن: +{potentialNow} ن
                  </span>
                </div>
                <div className="flex items-center gap-2 tabular-nums">
                  <span className="text-[#444746] dark:text-[#B6C0D2]">
                    أجاب: <strong className="text-[#1A237E] dark:text-[#DCE2FF]">{answeredStepCount}/{totalDuelPlayers}</strong>
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl font-black ${
                      duelQuestionRemainingSec <= 5
                        ? 'bg-[#FFDAD6] dark:bg-[#3B171B] text-[#8C1D18] dark:text-[#FFB4AB]'
                        : 'bg-[#EEF2FA] dark:bg-[#1E2534] text-[#1F1F1F] dark:text-[#E6EAF2]'
                    }`}
                  >
                    <Timer size={13} /> {duelQuestionRemainingSec}ث
                  </span>
                </div>
              </div>

              {liveQ && (
                <p className="text-sm sm:text-base font-black text-[#1F1F1F] dark:text-[#E6EAF2] leading-snug">
                  {liveQ.question}
                </p>
              )}

              <div className="h-1.5 rounded-full bg-[#E0E2EC] dark:bg-[#252E40] overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${
                    duelQuestionRemainingSec <= 5 ? 'bg-[#BA1A1A]' : 'bg-[#3949AB]'
                  }`}
                  style={{
                    width: `${Math.max(
                      0,
                      Math.min(100, (duelQuestionRemainingSec / Math.max(1, liveBudget.durationSeconds)) * 100)
                    )}%`,
                  }}
                />
              </div>
            </div>

            <div className="flex items-center justify-between text-xs font-bold text-[#444746] dark:text-[#B6C0D2] px-1">
              <span className="inline-flex items-center gap-1.5">
                <Swords size={14} className="text-[#E65100]" />
                نفس السؤال يُعرض لكل متنافسَين معاً · الأسرع في الإجابة الصحيحة ينال نقاطاً أكثر
              </span>
              <span className="tabular-nums">
                {tournament.matches.filter((m) => !!m.winnerUid).length}/{tournament.matches.length} حُسمت
              </span>
            </div>

            <MatchupCardsGrid
              matches={tournament.matches}
              questionsPerDuel={tournament.questionsPerDuel}
              showLiveScores
              activeQuestionStep={activeStep}
            />
          </div>
        );
      })()}

      {/* PHASE 4: ROUND RESULTS & UPDATED BRACKET TREE (NO WHEEL RE-SPIN!) */}
      {tournament.phase === 'round_results' && (
        <div className="space-y-4">
          <div className="p-4 sm:p-5 rounded-3xl bg-[#E6F4EA] dark:bg-[#0F2E24] border border-[#006C4C]/40 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-black text-[#006C4C] dark:text-[#6EE7B7]">
                  انتهى {tournament.roundLabel} بنجاح — تم تحديث شبكة البطولة تلقائياً!
                </p>
                <h4 className="text-lg font-black text-[#003825] dark:text-[#A7F3D0]">
                  المتأهلون إلى {getKnockoutRoundLabel(qualifiersThisRound.length, tournament.roundNumber + 1)} ({qualifiersThisRound.length} متسابق)
                </h4>
              </div>
              <Button icon={Play} disabled={isBusy} onClick={handleStartNextBracketRound}>
                {qualifiersThisRound.length === 2
                  ? 'انطلاق النهائي الكبير الآن!'
                  : `بدء ${getKnockoutRoundLabel(qualifiersThisRound.length, tournament.roundNumber + 1)} الآن`}
              </Button>
            </div>

            <div className="flex flex-wrap gap-2">
              {qualifiersThisRound.map((q) => (
                <div
                  key={q.uid}
                  className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#171D29] border border-[#A8DAB5] dark:border-[#1E5641] text-xs font-black text-[#1F1F1F] dark:text-[#E6EAF2] inline-flex items-center gap-1.5"
                >
                  <CheckCircle2 size={13} className="text-[#006C4C] dark:text-[#6EE7B7]" />
                  <span>{q.fullName}</span>
                  <StudentAchievementStars
                    goldStars={q.goldStars}
                    silverStars={q.silverStars}
                    size="xs"
                  />
                </div>
              ))}
            </div>
          </div>

          <KnockoutBracketView tournament={tournament} sessionTitle={session.title} />

          <MatchupCardsGrid
            matches={
              tournament.roundNumber === 1
                ? getOrderedRound1Matches(tournament.matches, tournament.bracketPairOrder)
                : tournament.matches
            }
            questionsPerDuel={tournament.questionsPerDuel}
            showLiveScores
          />
        </div>
      )}

      {/* PHASE 5: CORONATION CEREMONY + COMPLETED BRACKET */}
      {tournament.phase === 'coronation' && (
        <div className="space-y-4">
          <KnockoutCoronationCeremony
            champion={tournament.champion}
            runnerUp={tournament.runnerUp}
            finalMatch={tournament.matches[0] || null}
            sessionTitle={session.title}
            playAudio
          />
          <KnockoutBracketView tournament={tournament} sessionTitle={session.title} />
        </div>
      )}

      {/* Collapsible Previous Rounds History */}
      {tournament.roundsHistory.length > 0 && (
        <div className="pt-1">
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            className="text-xs font-bold text-[#3949AB] dark:text-[#A4B7FF] inline-flex items-center gap-1 hover:underline"
          >
            {showHistory ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            <span>سجل الأدوار السابقة ({tournament.roundsHistory.length})</span>
          </button>
          {showHistory && (
            <div className="mt-2 space-y-3">
              {tournament.roundsHistory.map((hist) => (
                <div key={hist.roundNumber} className="space-y-1.5">
                  <p className="text-xs font-black text-[#5F6368] dark:text-[#9AA5B8]">
                    {hist.roundLabel}
                  </p>
                  <MatchupCardsGrid
                    matches={hist.matches}
                    questionsPerDuel={tournament.questionsPerDuel}
                    showLiveScores
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 8. STUDENT PHONE VIEW FOR KNOCKOUT WHEEL TOURNAMENT
// ============================================================================

export const KnockoutStudentStage: React.FC<{
  session: LiveSession;
  tournament: KnockoutTournamentState | null;
  myUid: string;
  myFullName: string;
  localRoundScore?: number;
  localRoundAnswered?: number;
  lastStepPoints?: number | null;
  lastStepCorrect?: boolean | null;
  lastStepElapsedMs?: number | null;
  onExit?: () => void;
}> = ({
  session,
  tournament,
  myUid,
  myFullName,
  localRoundScore,
  localRoundAnswered,
  lastStepPoints = null,
  lastStepCorrect = null,
  lastStepElapsedMs = null,
  onExit,
}) => {
  if (!tournament) {
    return (
      <div className="h-full flex items-center justify-center p-4">
        <Card className="max-w-md w-full p-6 text-center space-y-3">
          <RotateCw size={32} className="mx-auto text-[#3949AB] dark:text-[#A4B7FF] animate-spin" />
          <h2 className="text-lg font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
            جاري تجهيز عجلة القرعة...
          </h2>
          <p className="text-xs text-[#5F6368] dark:text-[#9AA5B8]">
            ستظهر العجلة بأسماء جميع المتواجدين في الغرفة خلال لحظات.
          </p>
        </Card>
      </div>
    );
  }

  const activeStep = tournament.currentQuestionStep ?? 0;
  const myMatch =
    tournament.matches.find((m) => m.p1.uid === myUid || m.p2?.uid === myUid) || null;
  const amP1 = myMatch?.p1.uid === myUid;
  const myOpponent = myMatch ? (amP1 ? myMatch.p2 : myMatch.p1) : null;
  const myRemoteScore = myMatch ? (amP1 ? myMatch.p1Score : myMatch.p2Score) : 0;
  const myScore = Math.max(myRemoteScore, localRoundScore ?? 0);
  const oppScore = myMatch ? (amP1 ? myMatch.p2Score : myMatch.p1Score) : 0;
  const myRemoteAnswered = myMatch ? (amP1 ? myMatch.p1Answered : myMatch.p2Answered) : 0;
  const myAnsweredCount = Math.max(myRemoteAnswered, localRoundAnswered ?? 0);
  const oppAnsweredCount = myMatch ? (amP1 ? myMatch.p2Answered : myMatch.p1Answered) : 0;
  const myDone = myMatch ? (amP1 ? myMatch.p1Done : myMatch.p2Done) || myAnsweredCount >= tournament.questionsPerDuel : false;
  const myAnsweredThisStep = myAnsweredCount >= activeStep + 1;
  const oppAnsweredThisStep = oppAnsweredCount >= activeStep + 1;
  const iWonThisRound = !!myMatch && myMatch.winnerUid === myUid;
  const iLostThisRound = !!myMatch && !!myMatch.winnerUid && myMatch.winnerUid !== myUid;
  const inPool =
    tournament.drawStage === 'bracket_pairs'
      ? tournament.matches.some((m) => m.p1.uid === myUid || m.p2?.uid === myUid)
      : tournament.pool.some((p) => p.uid === myUid) || tournament.pendingFirst?.uid === myUid;
  const isSpectator = !myMatch && !inPool && tournament.phase !== 'coronation';

  return (
    <div className="h-full min-h-0 flex flex-col gap-3 overflow-y-auto custom-scroll pb-4 max-w-3xl w-full mx-auto">
      {/* Compact Header */}
      <div className="shrink-0 flex items-center justify-between gap-2 bg-white dark:bg-[#171D29] px-4 py-2.5 rounded-2xl border border-[#E0E2EC] dark:border-[#2C3548]">
        <div className="min-w-0">
          <p className="text-[11px] font-bold text-[#3949AB] dark:text-[#A4B7FF]">
            بطولة العجلة الإقصائية · {tournament.roundLabel}
          </p>
          <p className="text-sm font-black text-[#1F1F1F] dark:text-[#E6EAF2] truncate">
            {myFullName}
          </p>
        </div>
        {onExit && (tournament.phase === 'coronation' || session.status === 'finished') && (
          <Button size="sm" variant="secondary" onClick={onExit}>
            خروج
          </Button>
        )}
      </div>

      {/* PHASE: DRAW */}
      {tournament.phase === 'draw' && (
        <Card className="p-4 sm:p-5 space-y-4">
          <KnockoutSpinWheel
            pool={tournament.pool}
            spinNonce={tournament.spinNonce}
            spinTargetUid={tournament.spinTargetUid}
            spinSlot={tournament.spinSlot}
            pendingFirst={tournament.pendingFirst}
            roundLabel={tournament.roundLabel}
            drawStage={tournament.drawStage}
            myUid={myUid}
          />

          {tournament.drawStage === 'bracket_pairs' && (tournament.bracketPairOrder?.length ?? 0) > 0 && (
            <DrawnBracketPairsPreview
              matches={tournament.matches}
              bracketPairOrder={tournament.bracketPairOrder || []}
            />
          )}

          {myMatch && myOpponent && (
            <div className="p-3.5 rounded-2xl bg-[#EEF2FF] dark:bg-[#1D2542] border-2 border-[#3949AB] text-center space-y-1">
              <p className="text-xs font-black text-[#3949AB] dark:text-[#A4B7FF]">
                {tournament.drawStage === 'bracket_pairs'
                  ? 'مواجهتك في الدور الأول (وجاري الآن تحديد مسارك في الشبكة!)'
                  : 'تم تحديد منافسك في الدور الأول!'}
              </p>
              <p className="text-base font-black text-[#1A237E] dark:text-[#E6EAF2]">
                {myFullName} ⚔️ {myOpponent.fullName}
              </p>
            </div>
          )}

          {tournament.matches.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-black text-[#5F6368] dark:text-[#9AA5B8]">
                مجموعات الدور الأول ({tournament.matches.length})
              </p>
              <MatchupCardsGrid
                matches={tournament.matches}
                questionsPerDuel={tournament.questionsPerDuel}
                myUid={myUid}
              />
            </div>
          )}
        </Card>
      )}

      {/* PHASE: MATCHUPS (SHOW COMPLETE TOURNAMENT BRACKET!) */}
      {tournament.phase === 'matchups' && (
        <Card className="p-4 sm:p-5 space-y-4">
          {myMatch ? (
            myMatch.isBye ? (
              <div className="p-4 rounded-2xl bg-[#E6F4EA] dark:bg-[#0F2E24] border border-[#006C4C] text-center space-y-1">
                <ShieldCheck size={28} className="mx-auto text-[#006C4C] dark:text-[#6EE7B7]" />
                <h3 className="text-base font-black text-[#003825] dark:text-[#A7F3D0]">
                  بطاقة عبور تلقائية!
                </h3>
                <p className="text-xs font-bold text-[#006C4C] dark:text-[#6EE7B7]">
                  تأهلت مباشرةً إلى الدور الموالي على شبكة البطولة — تابع موقعك في الشبكة أدناه!
                </p>
              </div>
            ) : (
              <div className="p-4 rounded-2xl bg-[#EEF2FF] dark:bg-[#1D2542] border-2 border-[#3949AB] text-center space-y-2">
                <span className="text-xs font-black text-[#3949AB] dark:text-[#A4B7FF]">
                  مواجهتك الآن · {tournament.roundLabel}
                </span>
                <div className="flex items-center justify-center gap-3 text-base sm:text-lg font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                  <span>{myFullName}</span>
                  <span className="px-2 py-0.5 rounded-lg bg-[#B45309] text-white text-xs">VS</span>
                  <span>{myOpponent?.fullName}</span>
                </div>
                <p className="text-xs font-semibold text-[#444746] dark:text-[#B6C0D2]">
                  سيُعرض لكما <strong>نفس السؤال في نفس اللحظة</strong> ({tournament.questionsPerDuel} أسئلة) — والأسرع في الإجابة الصحيحة يحصل على نقاط أكثر (حتى 30 نقطة)!
                </p>
              </div>
            )
          ) : (
            <div className="p-4 rounded-2xl bg-[#F8FAFD] dark:bg-[#131924] border border-[#E0E2EC] dark:border-[#2C3548] text-center space-y-1">
              <Users size={22} className="mx-auto text-[#5F6368]" />
              <p className="text-sm font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                أنت تتابع {tournament.roundLabel} كمشجّع مباشر
              </p>
              <p className="text-xs text-[#5F6368] dark:text-[#9AA5B8]">
                شاهد شبكة البطولة والمواجهات المباشرة حتى حفل التتويج ورفع الكأس!
              </p>
            </div>
          )}

          <KnockoutBracketView
            tournament={tournament}
            sessionTitle={session.title}
            myUid={myUid}
          />

          <div className="space-y-2">
            <h4 className="text-xs font-black text-[#5F6368] dark:text-[#9AA5B8]">
              جميع مواجهات {tournament.roundLabel}
            </h4>
            <MatchupCardsGrid
              matches={getOrderedRound1Matches(tournament.matches, tournament.bracketPairOrder)}
              questionsPerDuel={tournament.questionsPerDuel}
              myUid={myUid}
            />
          </div>
        </Card>
      )}

      {/* PHASE: DUELING (SYNCHRONIZED WAIT BETWEEN QUESTIONS / BYE / SPECTATOR) */}
      {tournament.phase === 'dueling' && (
        <Card className="p-4 sm:p-5 space-y-4">
          {myMatch?.isBye ? (
            <div className="p-4 rounded-2xl bg-[#E6F4EA] dark:bg-[#0F2E24] border border-[#006C4C] text-center space-y-1">
              <ShieldCheck size={28} className="mx-auto text-[#006C4C] dark:text-[#6EE7B7]" />
              <h3 className="text-base font-black text-[#003825] dark:text-[#A7F3D0]">
                أنت متأهل تلقائياً للدور الموالي!
              </h3>
              <p className="text-xs font-semibold text-[#006C4C] dark:text-[#6EE7B7]">
                تابع المواجهات المباشرة الآن بانتظار قرعة الدور القادم.
              </p>
            </div>
          ) : myMatch && (myDone || myAnsweredThisStep) ? (
            <div className="p-4 rounded-2xl bg-[#FFFDF2] dark:bg-[#231D11] border border-[#F59E0B] text-center space-y-2.5">
              {lastStepCorrect !== null && lastStepPoints !== null && (
                <div
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black tabular-nums ${
                    lastStepCorrect
                      ? 'bg-[#E6F4EA] dark:bg-[#0F2E24] text-[#00553B] dark:text-[#86EFAC]'
                      : 'bg-[#FFDAD6] dark:bg-[#3B171B] text-[#8C1D18] dark:text-[#FFB4AB]'
                  }`}
                >
                  <Zap size={13} />
                  {lastStepCorrect
                    ? `إجابة صحيحة! +${lastStepPoints} نقطة${
                        lastStepElapsedMs ? ` (${(lastStepElapsedMs / 1000).toFixed(1)}ث)` : ''
                      }`
                    : 'إجابة غير صحيحة (0 نقطة)'}
                </div>
              )}

              <Clock size={26} className="mx-auto text-[#D97706] dark:text-[#FBBF24]" />
              <h3 className="text-base font-black text-[#78350F] dark:text-[#FDE68A]">
                {myMatch.winnerUid
                  ? iWonThisRound
                    ? 'مبروك! فزت في مواجهتك وتأهلت للدور الموالي!'
                    : 'حظاً أوفر في البطولات القادمة! أدّيت مواجهة مشرّفة.'
                  : activeStep + 1 < tournament.questionsPerDuel
                  ? oppAnsweredThisStep
                    ? `أجاب كلاكما على السؤال ${activeStep + 1}! جاري فتح السؤال التالي معاً...`
                    : `أجبت على السؤال ${activeStep + 1}/${tournament.questionsPerDuel} — بانتظار خصمك للانتقال معاً...`
                  : 'أنهيت جميع أسئلة المواجهة! بانتظار حسم النتيجة...'}
              </h3>

              <div className="flex items-center justify-center gap-4 text-sm font-black tabular-nums">
                <span className="text-[#1A237E] dark:text-[#DCE2FF]">
                  أنت: {myScore} ن
                </span>
                <span className="text-[#B45309]">VS</span>
                <span className="text-[#E65100] dark:text-[#FFB74D]">
                  {myOpponent?.fullName}: {oppScore} ن{' '}
                  {!myMatch.winnerUid && (
                    <span className="text-[11px] font-bold">
                      ({oppAnsweredThisStep ? 'أجاب ✓' : 'يفكّر...'})
                    </span>
                  )}
                </span>
              </div>
            </div>
          ) : (
            isSpectator && (
              <div className="p-3.5 rounded-2xl bg-[#F8FAFD] dark:bg-[#131924] border border-[#E0E2EC] dark:border-[#2C3548] text-center">
                <p className="text-sm font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                  متابعة مباشرة لمواجهات {tournament.roundLabel} — السؤال {activeStep + 1}/{tournament.questionsPerDuel}
                </p>
              </div>
            )
          )}

          <MatchupCardsGrid
            matches={tournament.matches}
            questionsPerDuel={tournament.questionsPerDuel}
            myUid={myUid}
            showLiveScores
            activeQuestionStep={activeStep}
          />
        </Card>
      )}

      {/* PHASE: ROUND RESULTS (UPDATED BRACKET TREE — NO WHEEL!) */}
      {tournament.phase === 'round_results' && (
        <Card className="p-4 sm:p-5 space-y-4">
          {iWonThisRound ? (
            <div className="p-4 rounded-2xl bg-[#E6F4EA] dark:bg-[#0F2E24] border-2 border-[#006C4C] text-center space-y-1">
              <Sparkles size={28} className="mx-auto text-[#006C4C] dark:text-[#6EE7B7]" />
              <h3 className="text-lg font-black text-[#003825] dark:text-[#A7F3D0]">
                مبروك! تأهلت إلى الدور الموالي على الشبكة!
              </h3>
              <p className="text-xs font-bold text-[#006C4C] dark:text-[#6EE7B7]">
                شاهد موقعك وخصمك القادم مباشرة على شبكة البطولة أدناه — بانتظار إطلاق المشرف للدور الموالي!
              </p>
            </div>
          ) : iLostThisRound ? (
            <div className="p-4 rounded-2xl bg-[#FFF5F4] dark:bg-[#2B1417] border border-[#F2B8B5] dark:border-[#692B31] text-center space-y-1">
              <h3 className="text-base font-black text-[#8C1D18] dark:text-[#FFDAD6]">
                شكراً لمشاركتك المميزة في {tournament.roundLabel}
              </h3>
              <p className="text-xs font-semibold text-[#93000A] dark:text-[#FFB4AB]">
                يمكنك متابعة تقدم المتأهلين على شبكة البطولة وحفل التتويج مباشرةً من هنا!
              </p>
            </div>
          ) : (
            <div className="p-3 rounded-2xl bg-[#F8FAFD] dark:bg-[#131924] text-center text-sm font-black">
              نتائج {tournament.roundLabel} — تم تحديث شبكة البطولة للدور الموالي
            </div>
          )}

          <KnockoutBracketView
            tournament={tournament}
            sessionTitle={session.title}
            myUid={myUid}
          />

          <MatchupCardsGrid
            matches={
              tournament.roundNumber === 1
                ? getOrderedRound1Matches(tournament.matches, tournament.bracketPairOrder)
                : tournament.matches
            }
            questionsPerDuel={tournament.questionsPerDuel}
            myUid={myUid}
            showLiveScores
          />
        </Card>
      )}

      {/* PHASE: CORONATION + COMPLETED BRACKET */}
      {tournament.phase === 'coronation' && (
        <div className="space-y-4">
          <KnockoutCoronationCeremony
            champion={tournament.champion}
            runnerUp={tournament.runnerUp}
            finalMatch={tournament.matches[0] || null}
            sessionTitle={session.title}
            myUid={myUid}
            playAudio
          />
          <KnockoutBracketView
            tournament={tournament}
            sessionTitle={session.title}
            myUid={myUid}
          />
        </div>
      )}
    </div>
  );
};

// Compact Head-to-Head Synchronized Duel Banner with Live Speed Bonus Meter!
export const KnockoutStudentDuelBanner: React.FC<{
  tournament: KnockoutTournamentState;
  myUid: string;
  myFullName: string;
  localRoundScore: number;
  activeStep: number;
  questionTimer: number;
  questionDurationSeconds: number;
}> = ({
  tournament,
  myUid,
  myFullName,
  localRoundScore,
  activeStep,
  questionTimer,
  questionDurationSeconds,
}) => {
  const myMatch = tournament.matches.find((m) => m.p1.uid === myUid || m.p2?.uid === myUid);
  if (!myMatch || !myMatch.p2) return null;

  const amP1 = myMatch.p1.uid === myUid;
  const opponent = amP1 ? myMatch.p2 : myMatch.p1;
  const oppScore = amP1 ? myMatch.p2Score : myMatch.p1Score;
  const oppAnsweredThisStep = (amP1 ? myMatch.p2Answered : myMatch.p1Answered) >= activeStep + 1;
  const potentialPts = computeLivePotentialKnockoutPoints(questionTimer, questionDurationSeconds);

  return (
    <div className="shrink-0 rounded-2xl border border-[#C5CAE9] dark:border-[#394475] bg-[#EEF2FF] dark:bg-[#1B223C] px-3 py-1.5 sm:py-2 space-y-1 text-xs tabular-nums">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <span className="text-[10px] font-bold text-[#3949AB] dark:text-[#A4B7FF] block">
            أنت · السؤال {activeStep + 1}/{tournament.questionsPerDuel}
          </span>
          <span className="font-black text-[#1A237E] dark:text-[#E6EAF2] truncate block">
            {myFullName} · {localRoundScore} ن
          </span>
        </div>

        <div className="shrink-0 flex flex-col items-center gap-0.5">
          <span className="px-2 py-0.5 rounded-lg bg-[#B45309] text-white font-black text-[10px] sm:text-[11px]">
            {tournament.roundLabel}
          </span>
          <span className="inline-flex items-center gap-0.5 text-[10px] font-black text-[#B45309] dark:text-[#FCD34D]">
            <Zap size={10} /> أجب الآن: +{potentialPts} ن
          </span>
        </div>

        <div className="min-w-0 flex-1 text-left">
          <span className="text-[10px] font-bold text-[#E65100] dark:text-[#FFB74D] block">
            {oppAnsweredThisStep ? 'خصمك أجاب ✓' : 'نفس السؤال الآن ⚔️'}
          </span>
          <span className="font-black text-[#1F1F1F] dark:text-[#E6EAF2] truncate block">
            {opponent.fullName} · {oppScore} ن
          </span>
        </div>
      </div>
    </div>
  );
};
