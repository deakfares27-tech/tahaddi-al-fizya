import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Crown,
  FlaskConical,
  Lightbulb,
  RotateCw,
  ShieldCheck,
  Sparkles,
  Swords,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Button, Card } from './UI';
import { TimeUrgencyGlow, TimeUrgencyLevel } from './TimeUrgencyGlow';
import { getServerNowMs } from '../utils/serverTime';
import {
  CHEMICAL_EQUATIONS,
  ChemicalEquationItem,
  DIFFICULTY_LABELS,
  computeEquationBalance,
} from '../data/chemicalEquations';
import {
  LiveGameMode,
  SessionParticipant,
  TugMatchMode,
  TwoTeamArenaMode,
  isTwoTeamArenaMode,
  resolveArenaTheme,
} from '../types';
import { TeamStanding, getTeamPalette, getTugTeamsConfig } from '../utils/teamStats';
import { isChallengeTeamMode } from '../utils/challengeModes';
import { useTheme } from '../utils/theme';
import { playTorchTickBeep } from '../utils/soundEffects';
import {
  AnimatedTorchSvg,
  TorchHeatStage,
  TugOfWarVisualStage,
  derivePullerGenders,
} from './challenges/ChallengeMotionArenas';
import { TEAM_ARENA_META, TeamVisualArenaStage } from './challenges/TeamVisualArenas';
import { SpinWheelSvg, computeTargetWheelRotation } from './challenges/SpinWheelSvg';
import { AtomBalanceGrid, EquationCoefficientsBuilder } from './challenges/ChemicalEquationShared';

export function isTeamBasedLiveMode(mode?: LiveGameMode): boolean {
  return isChallengeTeamMode(mode);
}

// ============================================================================
// 1. MILLIONAIRE LADDER CONSTANTS & HELPERS
// ============================================================================

export const MILLIONAIRE_LADDER: { step: number; prize: string; safe?: boolean }[] = [
  { step: 1, prize: '100' },
  { step: 2, prize: '200' },
  { step: 3, prize: '1,000', safe: true },
  { step: 4, prize: '2,000' },
  { step: 5, prize: '5,000' },
  { step: 6, prize: '10,000', safe: true },
  { step: 7, prize: '50,000' },
  { step: 8, prize: '250,000' },
  { step: 9, prize: '500,000' },
  { step: 10, prize: '1,000,000', safe: true },
];

export function getMillionairePrizeLabel(correctCount: number, eliminated?: boolean): string {
  const count = Math.max(0, Math.min(MILLIONAIRE_LADDER.length, correctCount));
  if (count === 0) return '0';
  if (eliminated) {
    if (count >= 6) return '10,000';
    if (count >= 3) return '1,000';
    return '0';
  }
  return MILLIONAIRE_LADDER[count - 1]?.prize || '0';
}

// ============================================================================
// 2. LIVE TUG OF WAR ARENA (HOST PROJECTOR + STUDENT VIEW)
// ============================================================================

interface LiveTugOfWarArenaProps {
  standings: TeamStanding[];
  isFinished: boolean;
  myTeamId?: string;
  compact?: boolean;
  gameMode?: LiveGameMode;
  arenaTheme?: TwoTeamArenaMode;
  tugMatchMode?: TugMatchMode;
  teamAName?: string;
  teamBName?: string;
}

export const LiveTugOfWarArena: React.FC<LiveTugOfWarArenaProps> = ({
  standings,
  isFinished,
  myTeamId,
  compact = false,
  gameMode = 'two_team_arena' as LiveGameMode,
  arenaTheme,
  tugMatchMode,
  teamAName,
  teamBName,
}) => {
  const { isDark } = useTheme();
  const resolvedTheme = resolveArenaTheme(gameMode, arenaTheme);
  const arenaMeta = TEAM_ARENA_META[resolvedTheme] || TEAM_ARENA_META.tug_of_war;
  const tugCfg = useMemo(
    () =>
      getTugTeamsConfig({
        tugMatchMode,
        tugTeamAName: teamAName,
        tugTeamBName: teamBName,
      }),
    [tugMatchMode, teamAName, teamBName]
  );

  // Keep consistent visual sides: Team A (team-atom / Boys) on Right, Team B (team-girls / team-energy) on Left
  const orderedPair = useMemo(() => {
    const byA = standings.find((s) => s.teamId === tugCfg.teamA.id) || null;
    const byB = standings.find((s) => s.teamId === tugCfg.teamB.id) || null;
    if (byA || byB) {
      const other = standings.find(
        (s) => s.teamId !== tugCfg.teamA.id && s.teamId !== tugCfg.teamB.id
      );
      return {
        rightTeam: byA || (!byB ? other || null : null),
        leftTeam: byB || (byA ? other || null : null),
      };
    }
    const teamA = standings[0];
    const teamB = standings[1];
    if (!teamA && !teamB) return { rightTeam: null, leftTeam: null };
    if (teamA && !teamB) return { rightTeam: teamA, leftTeam: null };
    const sortedById = [teamA, teamB].sort((a, b) => a.teamId.localeCompare(b.teamId));
    return { rightTeam: sortedById[0], leftTeam: sortedById[1] };
  }, [standings, tugCfg.teamA.id, tugCfg.teamB.id]);

  const rightTeam = orderedPair.rightTeam;
  const leftTeam = orderedPair.leftTeam;
  const rightScore = rightTeam?.totalScore ?? 0;
  const leftScore = leftTeam?.totalScore ?? 0;
  const rightLabel = rightTeam?.teamName || tugCfg.teamA.name;
  const leftLabel = leftTeam?.teamName || tugCfg.teamB.name;
  const rightGenders = derivePullerGenders(
    rightTeam?.maleCount ?? 0,
    rightTeam?.femaleCount ?? 0,
    tugCfg.mode === 'gender_battle' ? 'male' : null
  );
  const leftGenders = derivePullerGenders(
    leftTeam?.maleCount ?? 0,
    leftTeam?.femaleCount ?? 0,
    tugCfg.mode === 'gender_battle' ? 'female' : null
  );
  const netDiff = rightScore - leftScore;
  const maxScale = Math.max(60, rightScore + leftScore, 100);
  // Positive netDiff pulls knot toward rightTeam (+1 in visual stage)
  const normalizedPull = Math.max(-1, Math.min(1, netDiff / (maxScale * 0.55)));

  // Reactively trigger heave surges, dust clouds, and sparks whenever live multiplayer team scores increase!
  const prevScoresRef = useRef<{ right: number; left: number }>({ right: rightScore, left: leftScore });
  const [livePullState, setLivePullState] = useState<{
    nonce: number;
    side: 'right' | 'left' | null;
    power: boolean;
    callout?: string;
  }>({ nonce: 0, side: null, power: false });

  useEffect(() => {
    const dRight = rightScore - prevScoresRef.current.right;
    const dLeft = leftScore - prevScoresRef.current.left;
    prevScoresRef.current = { right: rightScore, left: leftScore };
    if (dRight <= 0 && dLeft <= 0) return;

    if (dRight >= dLeft && dRight > 0) {
      setLivePullState((prev) => ({
        nonce: prev.nonce + 1,
        side: 'right',
        power: dRight >= 20,
        callout:
          dRight >= 20
            ? `${arenaMeta.powerActionVerb} +${dRight} (${rightTeam?.teamName || rightLabel})`
            : `${arenaMeta.actionVerb} +${dRight} (${rightTeam?.teamName || rightLabel})`,
      }));
    } else if (dLeft > 0) {
      setLivePullState((prev) => ({
        nonce: prev.nonce + 1,
        side: 'left',
        power: dLeft >= 20,
        callout:
          dLeft >= 20
            ? `${arenaMeta.powerActionVerb} +${dLeft} (${leftTeam?.teamName || leftLabel})`
            : `${arenaMeta.actionVerb} +${dLeft} (${leftTeam?.teamName || leftLabel})`,
      }));
    }
  }, [rightScore, leftScore, rightTeam?.teamName, leftTeam?.teamName, rightLabel, leftLabel, arenaMeta.actionVerb, arenaMeta.powerActionVerb]);

  const leader =
    rightScore === leftScore
      ? null
      : rightScore > leftScore
      ? rightTeam
      : leftTeam;

  const rightPal = rightTeam
    ? getTeamPalette(rightTeam.teamId, rightTeam.teamName)
    : tugCfg.teamA.palette;
  const leftPal = leftTeam
    ? getTeamPalette(leftTeam.teamId, leftTeam.teamName)
    : tugCfg.teamB.palette;

  return (
    <div
      className={`rounded-2xl sm:rounded-[20px] border border-[#C5CAE9] dark:border-[#3F4D82] bg-white dark:bg-[#171D29] ${
        compact ? 'p-1.5 sm:p-2.5 space-y-1 sm:space-y-2' : 'p-3 sm:p-4 space-y-2 sm:space-y-3'
      }`}
    >
      {compact ? (
        <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs font-black">
          <span
            className="truncate flex items-center gap-1"
            style={{ color: isDark ? rightPal.darkText : rightPal.text }}
          >
            <span
              className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-sm shrink-0"
              style={{ backgroundColor: rightPal.accent }}
            />
            {rightLabel} ({rightScore})
          </span>
          <span className="text-[10px] sm:text-[11px] font-bold text-[#5F6368] dark:text-[#9AA5B8] shrink-0 hidden xs:inline sm:inline">
            {tugCfg.mode === 'gender_battle'
              ? `${arenaMeta.shortTitle} · ذكور ضد إناث`
              : arenaMeta.shortTitle}
          </span>
          <span
            className="truncate flex items-center gap-1"
            style={{ color: isDark ? leftPal.darkText : leftPal.text }}
          >
            ({leftScore}) {leftLabel}
            <span
              className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-sm shrink-0"
              style={{ backgroundColor: leftPal.accent }}
            />
          </span>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-[#E8EAF6] dark:bg-[#252E52] text-[#3949AB] dark:text-[#A4B7FF] flex items-center justify-center shrink-0">
                <Swords size={17} />
              </div>
              <div>
                <h3 className="text-sm font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                  {isFinished ? `نتيجة ${arenaMeta.title}` : `ساحة ${arenaMeta.title}`}
                </h3>
                <p className="text-[11px] font-bold text-[#5F6368] dark:text-[#9AA5B8]">
                  {leader
                    ? `${isFinished ? 'الفائز:' : 'المتقدم حالياً:'} ${leader.teamName} بفارق ${Math.abs(netDiff)} ${arenaMeta.unitLabel}`
                    : `تعادل تام في ${arenaMeta.shortTitle}! ${arenaMeta.studentHint}`}
                </p>
              </div>
            </div>
            <span className="text-xs font-black px-3 py-1 rounded-full bg-[#EEF2FA] dark:bg-[#1E2534] text-[#1A237E] dark:text-[#DCE2FF] tabular-nums">
              {rightScore} — {leftScore}
            </span>
          </div>

          {/* Team Headers */}
          <div className="grid grid-cols-2 gap-2.5">
            {[
              { team: rightTeam, pal: rightPal, fallback: rightLabel },
              { team: leftTeam, pal: leftPal, fallback: leftLabel },
            ].map((slot, idx) => {
              const isMine = slot.team && myTeamId && slot.team.teamId === myTeamId;
              const isLeading = leader && slot.team && leader.teamId === slot.team.teamId;
              return (
                <div
                  key={idx}
                  className="rounded-2xl p-2.5 border transition-colors"
                  style={{
                    backgroundColor: slot.pal
                      ? isDark
                        ? slot.pal.darkBg
                        : slot.pal.bg
                      : isDark
                      ? '#131924'
                      : '#F8FAFD',
                    borderColor: isLeading
                      ? slot.pal?.accent || '#3949AB'
                      : slot.pal
                      ? isDark
                        ? slot.pal.darkBorder
                        : slot.pal.border
                      : isDark
                      ? '#283144'
                      : '#DADCE0',
                    color: slot.pal
                      ? isDark
                        ? slot.pal.darkText
                        : slot.pal.text
                      : isDark
                      ? '#E6EAF2'
                      : '#1F1F1F',
                  }}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-black truncate">
                      {slot.team?.teamName || slot.fallback}
                      {isMine ? ' (فريقك)' : ''}
                    </span>
                    <span className="text-base font-black font-mono tabular-nums shrink-0">
                      {slot.team?.totalScore ?? 0}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[10px] font-bold opacity-80 mt-0.5 tabular-nums">
                    <span>{slot.team?.memberCount ?? 0} مشارك</span>
                    {slot.team?.mvp && (
                      <span className="truncate max-w-[140px]">نجم الفريق: {slot.team.mvp.fullName}</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Illustrated Live Arena Stage (Tug-of-War or any of the 7 New Two-Team Physics Arenas) */}
      {resolvedTheme === 'tug_of_war' ? (
        <TugOfWarVisualStage
          normalizedShift={normalizedPull}
          rightTeamLabel={rightLabel}
          leftTeamLabel={leftLabel}
          rightColor={rightPal.accent}
          rightLightColor={rightPal.bar}
          leftColor={leftPal.accent}
          leftLightColor={leftPal.bar}
          rightGenders={rightGenders}
          leftGenders={leftGenders}
          pullNonce={livePullState.nonce}
          lastPullSide={livePullState.side}
          isPowerPull={livePullState.power}
          calloutText={livePullState.callout}
          winnerSide={
            isFinished && leader
              ? leader.teamId === rightTeam?.teamId
                ? 'right'
                : 'left'
              : null
          }
          compact={compact}
        />
      ) : (
        <TeamVisualArenaStage
          mode={resolvedTheme}
          rightLabel={rightLabel}
          leftLabel={leftLabel}
          rightColor={rightPal.accent}
          leftColor={leftPal.accent}
          rightScore={rightScore}
          leftScore={leftScore}
          rightCorrect={rightTeam?.totalCorrect}
          leftCorrect={leftTeam?.totalCorrect}
          maxScoreTarget={Math.max(
            60,
            Math.max(rightTeam?.memberCount || 1, leftTeam?.memberCount || 1) * 80,
            rightScore,
            leftScore
          )}
          rightGenders={rightGenders}
          leftGenders={leftGenders}
          surgeNonce={livePullState.nonce}
          surgeSide={livePullState.side}
          isPowerSurge={livePullState.power}
          calloutText={livePullState.callout}
          winner={
            isFinished
              ? !leader
                ? 'tie'
                : leader.teamId === rightTeam?.teamId
                ? 'right'
                : 'left'
              : null
          }
          compact={compact}
          isDark={isDark}
        />
      )}
    </div>
  );
};

export const LiveTwoTeamArena = LiveTugOfWarArena;

// ============================================================================
// 3. LIVE PASS-THE-TORCH STATUS BANNER (HOST + STUDENT SYNCHRONIZED FUSE)
// ============================================================================

interface LiveTorchStatusBannerProps {
  startedAtMs: number;
  torchDurationSeconds: number;
  penaltySeconds?: number;
  totalPasses?: number;
  passPulseCount?: number;
  activeCount?: number;
  isFinished: boolean;
  onTorchExpired?: () => void;
  onUrgencyChange?: (level: TimeUrgencyLevel) => void;
  enableBackgroundGlow?: boolean;
  compact?: boolean;
}

export const LiveTorchStatusBanner: React.FC<LiveTorchStatusBannerProps> = ({
  startedAtMs,
  torchDurationSeconds,
  penaltySeconds = 0,
  totalPasses,
  passPulseCount,
  activeCount,
  isFinished,
  onTorchExpired,
  onUrgencyChange,
  enableBackgroundGlow = false,
  compact = false,
}) => {
  const [remainingSec, setRemainingSec] = useState<number>(torchDurationSeconds);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(false);
  const [passPulseNonce, setPassPulseNonce] = useState<number>(0);
  const [penaltyPulseNonce, setPenaltyPulseNonce] = useState<number>(0);
  const effectivePassCounter = passPulseCount ?? totalPasses ?? 0;
  const prevPassesRef = useRef<number>(effectivePassCounter);
  const prevPenaltyRef = useRef<number>(penaltySeconds);
  const fallbackStartRef = useRef<number>(getServerNowMs());
  const expiredCalledRef = useRef<boolean>(false);
  const lastTickSecRef = useRef<number>(-1);
  const onTorchExpiredRef = useRef(onTorchExpired);
  onTorchExpiredRef.current = onTorchExpired;
  const soundEnabledRef = useRef<boolean>(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  useEffect(() => {
    if (effectivePassCounter > prevPassesRef.current) {
      setPassPulseNonce((n) => n + 1);
    }
    prevPassesRef.current = effectivePassCounter;
  }, [effectivePassCounter]);

  useEffect(() => {
    if (penaltySeconds > prevPenaltyRef.current) {
      setPenaltyPulseNonce((n) => n + 1);
    }
    prevPenaltyRef.current = penaltySeconds;
  }, [penaltySeconds]);

  const playTorchTick = (urgent: boolean) => {
    if (!soundEnabledRef.current) return;
    playTorchTickBeep(urgent, false);
  };

  useEffect(() => {
    expiredCalledRef.current = false;
  }, [startedAtMs, torchDurationSeconds]);

  useEffect(() => {
    if (isFinished) return;

    const nowAtStart = getServerNowMs();
    const effectiveStartMs =
      startedAtMs > 0 && startedAtMs <= nowAtStart + 2000
        ? startedAtMs
        : fallbackStartRef.current;

    const update = () => {
      const elapsedSec = Math.max(0, (getServerNowMs() - effectiveStartMs) / 1000);
      const rem = Math.max(0, torchDurationSeconds - elapsedSec - penaltySeconds);
      setRemainingSec(rem);

      const whole = Math.ceil(rem);
      const ratio = rem / Math.max(1, torchDurationSeconds);
      if (whole > 0 && whole !== lastTickSecRef.current) {
        if (ratio <= 0.25) {
          lastTickSecRef.current = whole;
          playTorchTick(true);
        } else if (ratio <= 0.55 && whole % 2 === 0) {
          lastTickSecRef.current = whole;
          playTorchTick(false);
        }
      }

      if (rem <= 0 && !expiredCalledRef.current) {
        expiredCalledRef.current = true;
        onTorchExpiredRef.current?.();
      }
    };

    update();
    const t = setInterval(update, 250);
    return () => clearInterval(t);
  }, [startedAtMs, torchDurationSeconds, penaltySeconds, isFinished]);

  const ratio = isFinished ? 0 : Math.max(0, Math.min(1, remainingSec / Math.max(1, torchDurationSeconds)));
  const stage: 'stable' | 'fast' | 'danger' | 'out' = isFinished || ratio <= 0
    ? 'out'
    : ratio <= 0.25
    ? 'danger'
    : ratio <= 0.55
    ? 'fast'
    : 'stable';

  const stageMeta = {
    stable: {
      title: 'الشعلة مستقرة — مرّر الإجابات بسرعة!',
      box: 'bg-[#FFF8EC] dark:bg-[#2A2012] border-[#F59E0B] dark:border-[#B45309] text-[#78350F] dark:text-[#FDE68A]',
      bar: 'bg-[#D97706]',
      pulse: '',
    },
    fast: {
      title: 'الشعلة تتسارع! أجب بسرعة قبل أن تنطفئ!',
      box: 'bg-[#FFF3E0] dark:bg-[#362010] border-[#EA580C] dark:border-[#C2410C] text-[#9A3412] dark:text-[#FDBA74]',
      bar: 'bg-[#EA580C]',
      pulse: 'animate-pulse',
    },
    danger: {
      title: 'خطر! الشعلة على وشك الانطفاء الآن!',
      box: 'bg-[#FFDAD6] dark:bg-[#3B171B] border-[#BA1A1A] dark:border-[#EF4444] text-[#93000A] dark:text-[#FFB4AB]',
      bar: 'bg-[#DC2626]',
      pulse: 'animate-bounce',
    },
    out: {
      title: 'انطفأت الشعلة! انتهى زمن التحدي',
      box: 'bg-[#EEF2FA] dark:bg-[#1E2534] border-[#C4C7C5] dark:border-[#39445C] text-[#444746] dark:text-[#B6C0D2]',
      bar: 'bg-[#64748B]',
      pulse: '',
    },
  }[stage];

  const torchVisualStage: TorchHeatStage =
    stage === 'out'
      ? 'out'
      : stage === 'danger'
      ? 'critical'
      : stage === 'fast'
      ? 'warm'
      : 'calm';

  const torchUrgencyLevel: TimeUrgencyLevel =
    stage === 'out'
      ? 'none'
      : stage === 'danger'
      ? ratio <= 0.12 || remainingSec <= 6
        ? 'final'
        : 'critical'
      : stage === 'fast' && ratio <= 0.45
      ? 'warning'
      : 'none';

  useEffect(() => {
    onUrgencyChange?.(torchUrgencyLevel);
  }, [torchUrgencyLevel, onUrgencyChange]);

  return (
    <>
      {enableBackgroundGlow && <TimeUrgencyGlow level={torchUrgencyLevel} />}
      <div
      className={`rounded-2xl sm:rounded-[20px] border-2 ${stageMeta.box} ${
        compact ? 'p-1.5 sm:p-2.5 space-y-1 sm:space-y-2' : 'p-2.5 sm:p-3.5 space-y-1.5 sm:space-y-2'
      }`}
    >
      <div className="flex items-center justify-between gap-1.5 sm:gap-2">
        <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
          <div className="rounded-xl bg-white/70 dark:bg-black/25 p-0.5 sm:p-1 flex items-center justify-center shrink-0 scale-90 sm:scale-100 origin-center">
            <AnimatedTorchSvg
              stage={torchVisualStage}
              fuseRatio={ratio}
              size="sm"
              passNonce={passPulseNonce}
              penaltyNonce={penaltyPulseNonce}
              penaltyLabel="-3ث"
            />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] sm:text-sm font-black truncate">{stageMeta.title}</p>
            <p
              className={`text-[10px] sm:text-[11px] font-bold opacity-85 tabular-nums truncate ${
                compact && penaltySeconds === 0 ? 'hidden sm:block' : ''
              }`}
            >
              {typeof totalPasses === 'number'
                ? `إجمالي التمريرات الصحيحة: ${totalPasses}${typeof activeCount === 'number' ? ` · مشاركون نشطون: ${activeCount}` : ''}`
                : penaltySeconds > 0
                ? `عقوبة أخطاء: -${penaltySeconds}ث من فتيل شعلتك`
                : 'المؤقت سري — حافظ على إيقاع إجاباتك الصحيحة (+15 نقطة لكل تمريرة)'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <span className="text-[11px] sm:text-xs font-black font-mono tabular-nums opacity-90">
            {stage === 'out' ? '0%' : `${Math.max(1, Math.round(ratio * 100))}%`}
          </span>
          <button
            type="button"
            onClick={() => setSoundEnabled((s) => !s)}
            className="px-2 py-1 sm:px-2.5 sm:py-1.5 rounded-xl bg-white/70 dark:bg-black/25 text-xs font-bold inline-flex items-center gap-1 hover:bg-white dark:hover:bg-black/40 transition-colors shrink-0"
            title={soundEnabled ? 'كتم صوت النبض' : 'تفعيل صوت نبض الشعلة'}
          >
            {soundEnabled ? <Volume2 size={13} /> : <VolumeX size={13} />}
            <span className="hidden sm:inline">{soundEnabled ? 'صوت مفعّل' : 'تفعيل الصوت'}</span>
          </button>
        </div>
      </div>

      {/* Visible Burning Fuse Bar with Glowing Ember Tip */}
      <div className="h-2 sm:h-3 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden relative p-0.5">
        <div
          className={`h-full rounded-full transition-all duration-200 ease-linear relative ${stageMeta.bar}`}
          style={{ width: `${stage === 'out' ? 0 : Math.max(3, Math.round(ratio * 100))}%` }}
        >
          {stage !== 'out' && (
            <span className="absolute left-0 top-1/2 -translate-y-1/2 w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full bg-[#FEF08A] shadow-sm" />
          )}
        </div>
      </div>
      </div>
    </>
  );
};

// ============================================================================
// 4. LIVE MILLIONAIRE PRIZE LADDER BOARD (HOST PROJECTOR)
// ============================================================================

interface LiveMillionaireLadderBoardProps {
  participants: SessionParticipant[];
  isFinished: boolean;
}

export const LiveMillionaireLadderBoard: React.FC<LiveMillionaireLadderBoardProps> = ({
  participants,
  isFinished,
}) => {
  const millionaires = participants.filter((p) => p.correctCount >= 10 && !p.eliminated);
  const safe2Count = participants.filter((p) => p.correctCount >= 6).length;
  const safe1Count = participants.filter((p) => p.correctCount >= 3).length;

  return (
    <div className="rounded-[22px] border border-[#F59E0B]/50 dark:border-[#785716] bg-[#FFFDF5] dark:bg-[#1E1A12] p-3.5 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-[#FEF3C7] dark:bg-[#3B2E12] text-[#B45309] dark:text-[#FBBF24] flex items-center justify-center">
            <Crown size={18} />
          </div>
          <div>
            <h3 className="text-sm font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
              {isFinished ? 'نتائج سلم من سيربح المليون' : 'توزيع التلاميذ على سلم المليون المباشر'}
            </h3>
            <p className="text-[11px] font-bold text-[#78350F] dark:text-[#FDE68A] tabular-nums">
              أمان 1,000: {safe1Count} · أمان 10,000: {safe2Count} · المليون (1,000,000): {millionaires.length}
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
        {MILLIONAIRE_LADDER.map((rung) => {
          const countAtRung = participants.filter((p) => p.correctCount === rung.step).length;
          return (
            <div
              key={rung.step}
              className={`px-2.5 py-1.5 rounded-xl border text-xs flex items-center justify-between gap-1 tabular-nums ${
                rung.safe
                  ? 'bg-[#FEF3C7] dark:bg-[#3A2B10] border-[#F59E0B] dark:border-[#B45309] text-[#78350F] dark:text-[#FDE68A]'
                  : 'bg-white dark:bg-[#171D29] border-[#E0E2EC] dark:border-[#2C3548] text-[#1F1F1F] dark:text-[#E6EAF2]'
              }`}
            >
              <span className="font-black text-[11px] truncate">
                {rung.step}. {rung.prize}
              </span>
              <span
                className={`px-1.5 py-0.5 rounded-md text-[10px] font-black ${
                  countAtRung > 0
                    ? 'bg-[#3949AB] text-white'
                    : 'bg-black/5 dark:bg-white/5 opacity-60'
                }`}
              >
                {countAtRung}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

// ============================================================================
// 5. LIVE SURPRISE WHEEL MODIFIERS & STUDENT SPIN OVERLAY
// ============================================================================

export interface LiveWheelModifier {
  id: string;
  label: string;
  shortLabel: string;
  description: string;
  color: string;
  points: number;
  timeOverride?: number;
  extraSeconds?: number;
  secondChance?: boolean;
  autoFifty?: boolean;
}

export const LIVE_WHEEL_SEGMENTS: LiveWheelModifier[] = [
  {
    id: 'double',
    label: 'نقاط مضاعفة ×2',
    shortLabel: 'نقاط ×2',
    description: 'الإجابة الصحيحة تمنحك +20 نقطة بدل 10!',
    color: '#3949AB',
    points: 20,
  },
  {
    id: 'fast15',
    label: 'تحدي 15 ثانية!',
    shortLabel: '15 ثانية!',
    description: 'زمن سريع 15 ثانية فقط مقابل +20 نقطة!',
    color: '#DC2626',
    points: 20,
    timeOverride: 15,
  },
  {
    id: 'golden',
    label: 'السؤال الذهبي ×3',
    shortLabel: 'ذهبي ×3',
    description: 'فرصة ذهبية: +30 نقطة كاملة للإجابة الصحيحة!',
    color: '#D97706',
    points: 30,
  },
  {
    id: 'shield',
    label: 'درع الفرصة الثانية',
    shortLabel: 'فرصة ثانية',
    description: 'محاولة ثانية تلقائية إذا أخطأت في الخيار الأول (+15 نقطة)!',
    color: '#0D9488',
    points: 15,
    secondChance: true,
  },
  {
    id: 'fifty',
    label: 'مساعدة 50:50 مجانية',
    shortLabel: 'حذف إجابتين',
    description: 'يُحذف خياران خاطئان تلقائياً (في أسئلة الاختيار) + 15 نقطة!',
    color: '#7C3AED',
    points: 15,
    autoFifty: true,
  },
  {
    id: 'bonus_time',
    label: 'وقت إضافي +10 ثوانٍ',
    shortLabel: 'وقت +10ث',
    description: 'يُضاف 10 ثوانٍ إضافية لمؤقت هذا السؤال (+15 نقطة)!',
    color: '#0284C7',
    points: 15,
    extraSeconds: 10,
  },
  {
    id: 'rescue',
    label: 'سؤال الإنقاذ',
    shortLabel: 'سؤال إنقاذ',
    description: 'جولة سريعة تمنح +15 نقطة مضمونة عند الإجابة الصحيحة!',
    color: '#059669',
    points: 15,
  },
  {
    id: 'gift',
    label: 'مكافأة +10 إضافية',
    shortLabel: 'هدية +10',
    description: 'مضاعفة فورية: +20 نقطة عند إجابتك الصحيحة على هذا السؤال!',
    color: '#E11D48',
    points: 20,
  },
];

interface StudentWheelSpinOverlayProps {
  questionNumber: number;
  totalQuestions: number;
  onSelectModifier: (mod: LiveWheelModifier) => void;
}

export const StudentWheelSpinOverlay: React.FC<StudentWheelSpinOverlayProps> = ({
  questionNumber,
  totalQuestions,
  onSelectModifier,
}) => {
  const [rotation, setRotation] = useState<number>(0);
  const [isSpinning, setIsSpinning] = useState<boolean>(false);
  const [landed, setLanded] = useState<LiveWheelModifier | null>(null);
  const spinTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoOpenTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (spinTimeoutRef.current) clearTimeout(spinTimeoutRef.current);
      if (autoOpenTimeoutRef.current) clearTimeout(autoOpenTimeoutRef.current);
    };
  }, []);

  const triggerSpin = () => {
    if (isSpinning || landed) return;
    setIsSpinning(true);
    const chosenIdx = Math.floor(Math.random() * LIVE_WHEEL_SEGMENTS.length);
    const targetSegment = LIVE_WHEEL_SEGMENTS[chosenIdx];
    const nextRotation = computeTargetWheelRotation(rotation, chosenIdx, LIVE_WHEEL_SEGMENTS.length, 4);
    setRotation(nextRotation);

    spinTimeoutRef.current = setTimeout(() => {
      setIsSpinning(false);
      setLanded(targetSegment);
      autoOpenTimeoutRef.current = setTimeout(() => {
        onSelectModifier(targetSegment);
      }, 1100);
    }, 1750);
  };

  return (
    <Card className="flex-1 min-h-0 flex flex-col items-center justify-center text-center p-3 sm:p-5 gap-2.5 sm:gap-4 overflow-hidden">
      <div className="space-y-0.5 sm:space-y-1">
        <span className="text-[11px] sm:text-xs font-black text-[#3949AB] dark:text-[#A4B7FF] tabular-nums">
          السؤال {questionNumber} من {totalQuestions}
        </span>
        <h2 className="text-base sm:text-xl font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
          أدِر عجلة التحديات المفاجئة!
        </h2>
        <p className="hidden sm:block text-xs font-bold text-[#5F6368] dark:text-[#9AA5B8]">
          اكشف شرط هذه الجولة (×2، ذهبي ×3، فرصة ثانية، حذف إجابتين...) قبل ظهور السؤال
        </p>
      </div>

      <SpinWheelSvg
        slices={LIVE_WHEEL_SEGMENTS.map((seg) => ({
          id: seg.id,
          label: seg.shortLabel,
          color: seg.color,
        }))}
        rotationDeg={rotation}
        isSpinning={isSpinning}
        spinDurationSec={1.75}
        transitionTiming="cubic-bezier(0.16, 0.88, 0.24, 1)"
        wrapperClassName="relative w-44 h-44 sm:w-64 sm:h-64 flex items-center justify-center shrink-0"
        fontSize="12.5"
        ariaLabel="عجلة التحديات المفاجئة"
        hubContent={
          <>
            <circle cx="180" cy="180" r="28" fill="#FFFFFF" stroke="#1A237E" strokeWidth="4" />
            <circle cx="180" cy="180" r="10" fill="#3949AB" />
          </>
        }
      />

      {landed ? (
        <div
          className="w-full max-w-md p-2.5 sm:p-3.5 rounded-2xl text-white space-y-1 sm:space-y-1.5 animate-pop-success"
          style={{ backgroundColor: landed.color }}
        >
          <p className="text-sm sm:text-base font-black flex items-center justify-center gap-1.5">
            <Sparkles size={16} />
            <span>{landed.label}</span>
          </p>
          <p className="text-[11px] sm:text-xs font-bold opacity-95">{landed.description}</p>
          <button
            type="button"
            onClick={() => {
              if (autoOpenTimeoutRef.current) clearTimeout(autoOpenTimeoutRef.current);
              onSelectModifier(landed);
            }}
            className="mt-1 px-4 py-1.5 rounded-full bg-white/20 hover:bg-white/30 text-xs font-black transition-colors"
          >
            ابدأ السؤال الآن
          </button>
        </div>
      ) : (
        <Button icon={RotateCw} disabled={isSpinning} onClick={triggerSpin}>
          {isSpinning ? 'جاري تدوير العجلة...' : 'أدِر العجلة الآن!'}
        </Button>
      )}
    </Card>
  );
};

// ============================================================================
// 6. LIVE CHEMICAL EQUATION BALANCING QUESTION (STUDENT PHONE / DESKTOP)
// ============================================================================

interface LiveEquationBalanceQuestionProps {
  equationId: string;
  isAnswered: boolean;
  onSubmitAnswer: (optionIndex: number, isCorrect: boolean) => void;
}

export const LiveEquationBalanceQuestion: React.FC<LiveEquationBalanceQuestionProps> = ({
  equationId,
  isAnswered,
  onSubmitAnswer,
}) => {
  const equation: ChemicalEquationItem = useMemo(
    () => CHEMICAL_EQUATIONS.find((eq) => eq.id === equationId) || CHEMICAL_EQUATIONS[0],
    [equationId]
  );

  const [coeffs, setCoeffs] = useState<number[]>(() =>
    new Array(equation.reactants.length + equation.products.length).fill(1)
  );
  const [showHint, setShowHint] = useState<boolean>(false);
  const [feedbackNote, setFeedbackNote] = useState<string>('');

  useEffect(() => {
    setCoeffs(new Array(equation.reactants.length + equation.products.length).fill(1));
    setShowHint(false);
    setFeedbackNote('');
  }, [equation.id, equation.reactants.length, equation.products.length]);

  const balanceState = useMemo(
    () =>
      computeEquationBalance(
        equation,
        coeffs.slice(0, equation.reactants.length),
        coeffs.slice(equation.reactants.length)
      ),
    [equation, coeffs]
  );

  const adjustCoeff = (idx: number, delta: number) => {
    if (isAnswered) return;
    setFeedbackNote('');
    setCoeffs((prev) => {
      const next = [...prev];
      next[idx] = Math.min(20, Math.max(1, (next[idx] || 1) + delta));
      return next;
    });
  };

  const handleCheckSubmit = () => {
    if (isAnswered) return;
    if (balanceState.isBalanced && !balanceState.isSimplest) {
      setFeedbackNote(
        `المعادلة متوازنة لكن المعاملات تقبل القسمة على ${balanceState.commonDivisor}! بسّطها لأصغر أعداد طبيعية.`
      );
      return;
    }
    onSubmitAnswer(0, balanceState.isBalanced && balanceState.isSimplest);
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col justify-between gap-2 sm:gap-3 overflow-y-auto custom-scroll py-0.5">
      <div className="space-y-1.5 sm:space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-black text-[#006C4C] dark:text-[#6EE7B7]">
            <FlaskConical size={14} />
            <span>
              موازنة معادلة · {DIFFICULTY_LABELS[equation.difficulty]}
            </span>
          </span>
          <button
            type="button"
            onClick={() => setShowHint((v) => !v)}
            className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-bold text-[#B45309] dark:text-[#FBBF24] hover:underline"
          >
            <Lightbulb size={13} />
            <span>{showHint ? 'إخفاء التلميح' : 'تلميح'}</span>
          </button>
        </div>

        {showHint && (
          <div className="p-2 sm:p-2.5 rounded-xl bg-[#FFF8EC] dark:bg-[#2A2012] border border-[#F59E0B]/50 text-[11px] sm:text-xs font-bold text-[#78350F] dark:text-[#FDE68A]">
            {equation.hint}
          </div>
        )}

        {/* Interactive LTR Chemical Equation Builder */}
        <EquationCoefficientsBuilder
          equation={equation}
          reactantCoeffs={coeffs.slice(0, equation.reactants.length)}
          productCoeffs={coeffs.slice(equation.reactants.length)}
          onAdjustCoeff={(side, idx, delta) =>
            adjustCoeff(side === 'reactant' ? idx : equation.reactants.length + idx, delta)
          }
          disabled={isAnswered}
          variant="live"
        />

        {/* Live Per-Element Atom Balance Comparison (2-col on mobile for single-screen fit) */}
        <AtomBalanceGrid rows={balanceState.rows} layout="compact-grid" showIcons />

        {feedbackNote && (
          <div className="p-2 rounded-xl bg-[#FFF3E0] dark:bg-[#332412] border border-[#F59E0B] text-[11px] sm:text-xs font-black text-[#78350F] dark:text-[#FDE68A] text-center">
            {feedbackNote}
          </div>
        )}
      </div>

      {!isAnswered && (
        <div className="shrink-0 pt-0.5">
          <Button
            fullWidth
            size="sm"
            variant={balanceState.isBalanced && balanceState.isSimplest ? 'success' : 'primary'}
            icon={CheckCircle2}
            onClick={handleCheckSubmit}
          >
            {balanceState.isBalanced && balanceState.isSimplest
              ? 'تأكيد الموازنة الصحيحة (+نقاط)!'
              : 'تحقق وإرسال الموازنة'}
          </Button>
        </div>
      )}
    </div>
  );
};
