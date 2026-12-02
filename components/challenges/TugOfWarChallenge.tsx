import React, { useEffect, useRef, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Mountain,
  Play,
  Rocket,
  RotateCcw,
  Scale,
  Shield,
  Ship,
  Swords,
  Target,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  XCircle,
  Zap,
} from 'lucide-react';
import {
  ClassGroup,
  Question,
  QuestionType,
  Student,
  TWO_TEAM_ARENA_MODES,
  TugMatchMode,
  TwoTeamArenaMode,
} from '../../types';
import { pickMatchedQuestionPair } from '../../utils/questionSelection';
import { Button, Card, Input } from '../UI';
import { QuestionInteractive, QuestionTypeBadge } from '../QuestionInteractive';
import { useTheme } from '../../utils/theme';
import {
  TugOfWarVisualStage,
  derivePullerGenders,
  playTugSound,
} from './ChallengeMotionArenas';
import { TEAM_ARENA_META, TeamVisualArenaStage } from './TeamVisualArenas';

interface TugOfWarChallengeProps {
  activeClass: ClassGroup;
  questionPool: Question[];
  arenaMode?: TwoTeamArenaMode;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

type TeamKey = 'A' | 'B';
type TugPhase = 'setup' | 'active' | 'victory';

interface MatchedPair {
  a: Question;
  b: Question;
  matchedType: QuestionType;
}

interface TeamFeedback {
  correct: boolean;
  powerPull: boolean;
  pullTeam: TeamKey;
  magnitude: number;
}

interface TeamSlotState {
  question: Question | null;
  student: Student | null;
  studentCursor: number;
  stepIndex: number;
  shownAtMs: number;
  selectedOption: number | null;
  feedback: TeamFeedback | null;
  locked: boolean;
}

const POWER_PULL_WINDOW_SEC = 8;

const EMPTY_SLOT: TeamSlotState = {
  question: null,
  student: null,
  studentCursor: 0,
  stepIndex: 0,
  shownAtMs: 0,
  selectedOption: null,
  feedback: null,
  locked: false,
};

const ARENA_ICONS: Record<
  TwoTeamArenaMode,
  React.FC<{ size?: number; className?: string }>
> = {
  tug_of_war: Swords,
  rocket_race: Rocket,
  balance_scale: Scale,
  rowing_race: Ship,
  tower_builder: Building2,
  circuit_rush: Zap,
  mountain_climb: Mountain,
  penalty_shootout: Target,
};

export const TugOfWarChallenge: React.FC<TugOfWarChallengeProps> = ({
  activeClass,
  questionPool,
  arenaMode = 'tug_of_war',
  onNotify,
}) => {
  const { isDark } = useTheme();
  const [selectedArenaTheme, setSelectedArenaTheme] = useState<TwoTeamArenaMode>(arenaMode);
  const arenaMeta = TEAM_ARENA_META[selectedArenaTheme] || TEAM_ARENA_META.tug_of_war;
  const [matchMode, setMatchMode] = useState<TugMatchMode>('open');
  const [teamAName, setTeamAName] = useState(arenaMeta.defaultTeamA);
  const [teamBName, setTeamBName] = useState(arenaMeta.defaultTeamB);
  const [teamAAvatarMode, setTeamAAvatarMode] = useState<'auto' | 'male' | 'female'>('auto');
  const [teamBAvatarMode, setTeamBAvatarMode] = useState<'auto' | 'male' | 'female'>('auto');
  const [winThreshold, setWinThreshold] = useState<3 | 5>(5);

  const [phase, setPhase] = useState<TugPhase>('setup');
  // Negative pulls toward Team A (right side in RTL), positive pulls toward Team B (left side in RTL)
  const [ropePos, setRopePos] = useState<number>(0);
  const ropePosRef = useRef<number>(0);

  const [teamAState, setTeamAState] = useState<TeamSlotState>(EMPTY_SLOT);
  const [teamBState, setTeamBState] = useState<TeamSlotState>(EMPTY_SLOT);

  const [lastOutcome, setLastOutcome] = useState<{
    correct: boolean;
    pullDelta: number;
    pullTeam: TeamKey;
    powerPull: boolean;
  } | null>(null);
  const [stats, setStats] = useState({ aCorrect: 0, bCorrect: 0, rounds: 0 });
  const [pullNonce, setPullNonce] = useState<number>(0);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [mobileActiveTeam, setMobileActiveTeam] = useState<TeamKey>('A');

  // Synchronized queue of matched pairs so Step k is ALWAYS a similar question pair for both teams,
  // while Step 0, 1, 2... for the SAME team are strictly different questions!
  const matchedPairsRef = useRef<MatchedPair[]>([]);
  const teamAAskedRef = useRef<number[]>([]);
  const teamBAskedRef = useRef<number[]>([]);
  const lastTypeRef = useRef<QuestionType | null>(null);
  const teamATimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const teamBTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const phaseRef = useRef<TugPhase>('setup');
  phaseRef.current = phase;

  const participatingStudents = activeClass.students.filter((s) => s.participating !== false);

  const handleSelectArenaTheme = (nextTheme: TwoTeamArenaMode) => {
    setSelectedArenaTheme(nextTheme);
    if (matchMode === 'open') {
      const nextMeta = TEAM_ARENA_META[nextTheme];
      const allDefaultA = Object.values(TEAM_ARENA_META).map((m) => m.defaultTeamA);
      const allDefaultB = Object.values(TEAM_ARENA_META).map((m) => m.defaultTeamB);
      if (!teamAName.trim() || allDefaultA.includes(teamAName.trim())) {
        setTeamAName(nextMeta.defaultTeamA);
      }
      if (!teamBName.trim() || allDefaultB.includes(teamBName.trim())) {
        setTeamBName(nextMeta.defaultTeamB);
      }
    }
  };

  const handleSelectMatchMode = (nextMode: TugMatchMode) => {
    setMatchMode(nextMode);
    const allDefaultA = Object.values(TEAM_ARENA_META).map((m) => m.defaultTeamA);
    const allDefaultB = Object.values(TEAM_ARENA_META).map((m) => m.defaultTeamB);
    if (nextMode === 'gender_battle') {
      if (!teamAName.trim() || allDefaultA.includes(teamAName.trim())) setTeamAName('فريق الذكور');
      if (!teamBName.trim() || allDefaultB.includes(teamBName.trim())) setTeamBName('فريق الإناث');
    } else {
      if (!teamAName.trim() || teamAName.trim() === 'فريق الذكور' || allDefaultA.includes(teamAName.trim())) {
        setTeamAName(arenaMeta.defaultTeamA);
      }
      if (!teamBName.trim() || teamBName.trim() === 'فريق الإناث' || allDefaultB.includes(teamBName.trim())) {
        setTeamBName(arenaMeta.defaultTeamB);
      }
    }
  };

  const getTeamRoster = (team: TeamKey): Student[] => {
    if (participatingStudents.length === 0) return [];
    if (matchMode === 'gender_battle') {
      const targetGender = team === 'A' ? 'male' : 'female';
      const byGender = participatingStudents.filter((s) => s.gender === targetGender);
      if (byGender.length > 0) return byGender;
    }
    if (participatingStudents.length === 1) return participatingStudents;
    const half = Math.ceil(participatingStudents.length / 2);
    const slice =
      team === 'A'
        ? participatingStudents.slice(0, half)
        : participatingStudents.slice(half);
    return slice.length > 0 ? slice : participatingStudents;
  };

  const teamARoster = getTeamRoster('A');
  const teamBRoster = getTeamRoster('B');
  const rightGenders = derivePullerGenders(
    teamARoster.filter((s) => s.gender === 'male').length,
    teamARoster.filter((s) => s.gender === 'female').length,
    matchMode === 'gender_battle'
      ? 'male'
      : teamAAvatarMode === 'auto'
      ? null
      : teamAAvatarMode
  );
  const leftGenders = derivePullerGenders(
    teamBRoster.filter((s) => s.gender === 'male').length,
    teamBRoster.filter((s) => s.gender === 'female').length,
    matchMode === 'gender_battle'
      ? 'female'
      : teamBAvatarMode === 'auto'
      ? null
      : teamBAvatarMode
  );
  const teamBHex = matchMode === 'gender_battle' ? '#C2185B' : '#00695C';
  const teamBLightHex = matchMode === 'gender_battle' ? '#F48FB1' : '#4FD8B9';

  const getStudentAtCursor = (team: TeamKey, cursor: number): Student | null => {
    const roster = getTeamRoster(team);
    if (roster.length === 0) return null;
    return roster[cursor % roster.length];
  };

  const ensurePairAtStep = (stepIndex: number): MatchedPair | null => {
    if (questionPool.length === 0) return null;
    while (matchedPairsRef.current.length <= stepIndex) {
      const picked = pickMatchedQuestionPair(
        questionPool,
        teamAAskedRef.current,
        teamBAskedRef.current,
        lastTypeRef.current
      );
      teamAAskedRef.current = picked.nextTeamAAskedIds;
      teamBAskedRef.current = picked.nextTeamBAskedIds;
      lastTypeRef.current = picked.matchedType;
      matchedPairsRef.current.push({
        a: picked.questionA,
        b: picked.questionB,
        matchedType: picked.matchedType,
      });
    }
    return matchedPairsRef.current[stepIndex] || null;
  };

  const clearPendingTeamTimers = () => {
    if (teamATimeoutRef.current) {
      clearTimeout(teamATimeoutRef.current);
      teamATimeoutRef.current = null;
    }
    if (teamBTimeoutRef.current) {
      clearTimeout(teamBTimeoutRef.current);
      teamBTimeoutRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearPendingTeamTimers();
  }, []);

  // Lightweight 500ms tick to update the fast-pull (x2) bonus badge for each team
  useEffect(() => {
    if (phase !== 'active') return;
    const interval = setInterval(() => setNowMs(Date.now()), 500);
    return () => clearInterval(interval);
  }, [phase]);

  const startMatch = () => {
    if (questionPool.length === 0) {
      onNotify(`الرجاء إضافة أسئلة أولاً قبل بدء ${arenaMeta.shortTitle}.`, 'error');
      return;
    }
    clearPendingTeamTimers();
    matchedPairsRef.current = [];
    teamAAskedRef.current = [];
    teamBAskedRef.current = [];
    lastTypeRef.current = null;

    const firstPair = ensurePairAtStep(0);
    if (!firstPair) return;

    const startedNow = Date.now();
    ropePosRef.current = 0;
    setRopePos(0);
    setPullNonce(0);
    setLastOutcome(null);
    setStats({ aCorrect: 0, bCorrect: 0, rounds: 0 });
    setNowMs(startedNow);

    setTeamAState({
      question: firstPair.a,
      student: getStudentAtCursor('A', 0),
      studentCursor: 0,
      stepIndex: 0,
      shownAtMs: startedNow,
      selectedOption: null,
      feedback: null,
      locked: false,
    });

    setTeamBState({
      question: firstPair.b,
      student: getStudentAtCursor('B', 0),
      studentCursor: 0,
      stepIndex: 0,
      shownAtMs: startedNow,
      selectedOption: null,
      feedback: null,
      locked: false,
    });

    setPhase('active');
  };

  const handleTeamAnswer = (
    team: TeamKey,
    optionIndex: number,
    isCorrectOverride?: boolean
  ) => {
    if (phaseRef.current !== 'active') return;
    const slot = team === 'A' ? teamAState : teamBState;
    if (slot.locked || !slot.question) return;

    const isCorrect =
      isCorrectOverride !== undefined
        ? isCorrectOverride
        : optionIndex === slot.question.correctAnswer;

    const elapsedSec = (Date.now() - slot.shownAtMs) / 1000;
    const powerPull = isCorrect && elapsedSec <= POWER_PULL_WINDOW_SEC;
    const pullTeam: TeamKey = isCorrect ? team : team === 'A' ? 'B' : 'A';
    const magnitude = powerPull ? 2 : 1;
    const signedDelta = pullTeam === 'A' ? -magnitude : magnitude;

    const nextPos = Math.max(
      -winThreshold,
      Math.min(winThreshold, ropePosRef.current + signedDelta)
    );
    ropePosRef.current = nextPos;
    setRopePos(nextPos);
    setPullNonce((n) => n + 1);
    setStats((prev) => ({
      aCorrect: prev.aCorrect + (isCorrect && team === 'A' ? 1 : 0),
      bCorrect: prev.bCorrect + (isCorrect && team === 'B' ? 1 : 0),
      rounds: prev.rounds + 1,
    }));
    setLastOutcome({
      correct: isCorrect,
      pullDelta: magnitude,
      pullTeam,
      powerPull,
    });

    const feedbackObj: TeamFeedback = {
      correct: isCorrect,
      powerPull,
      pullTeam,
      magnitude,
    };

    const setSlot = team === 'A' ? setTeamAState : setTeamBState;
    setSlot((prev) => ({
      ...prev,
      selectedOption: optionIndex,
      feedback: feedbackObj,
      locked: true,
    }));

    if (Math.abs(nextPos) >= winThreshold) {
      clearPendingTeamTimers();
      if (soundEnabled) playTugSound('victory');
      setPhase('victory');
      return;
    }

    if (soundEnabled) {
      playTugSound(!isCorrect ? 'wrong' : powerPull ? 'power' : 'pull');
    }

    // Advance ONLY the answering team to its next distinct question (paired in type with the rival team!)
    const nextStep = slot.stepIndex + 1;
    const nextCursor = slot.studentCursor + 1;
    const timerRef = team === 'A' ? teamATimeoutRef : teamBTimeoutRef;
    if (timerRef.current) clearTimeout(timerRef.current);

    timerRef.current = setTimeout(() => {
      if (phaseRef.current !== 'active') return;
      const nextPair = ensurePairAtStep(nextStep);
      if (!nextPair) return;
      const nextQuestion = team === 'A' ? nextPair.a : nextPair.b;
      setSlot({
        question: nextQuestion,
        student: getStudentAtCursor(team, nextCursor),
        studentCursor: nextCursor,
        stepIndex: nextStep,
        shownAtMs: Date.now(),
        selectedOption: null,
        feedback: null,
        locked: false,
      });
    }, isCorrect ? 850 : 1050);
  };

  const winnerTeam: TeamKey | null =
    ropePos <= -winThreshold ? 'A' : ropePos >= winThreshold ? 'B' : null;

  // Normalized shift in [-1, 1]: Team A (Right) pulls toward +1, Team B (Left) pulls toward -1
  const normalizedShift = -ropePos / winThreshold;

  const teamAFastRem = Math.max(
    0,
    Math.ceil(POWER_PULL_WINDOW_SEC - (nowMs - teamAState.shownAtMs) / 1000)
  );
  const teamBFastRem = Math.max(
    0,
    Math.ceil(POWER_PULL_WINDOW_SEC - (nowMs - teamBState.shownAtMs) / 1000)
  );

  const resolvedTeamAName =
    teamAName.trim() || (matchMode === 'gender_battle' ? 'فريق الذكور' : arenaMeta.defaultTeamA);
  const resolvedTeamBName =
    teamBName.trim() || (matchMode === 'gender_battle' ? 'فريق الإناث' : arenaMeta.defaultTeamB);

  const renderTeamPanel = (
    team: TeamKey,
    teamLabel: string,
    slot: TeamSlotState,
    fastRemainingSec: number
  ) => {
    const isA = team === 'A';
    const accentHex = isA ? '#3949AB' : teamBHex;
    const badgeBg = isA
      ? 'bg-[#3949AB]'
      : matchMode === 'gender_battle'
      ? 'bg-[#C2185B]'
      : 'bg-[#00695C]';
    const borderHighlight = slot.feedback
      ? slot.feedback.correct
        ? 'border-[#006C4C] dark:border-[#34D399]'
        : 'border-[#BA1A1A] dark:border-[#F87171]'
      : isA
      ? 'border-[#C5CAE9] dark:border-[#344070]'
      : matchMode === 'gender_battle'
      ? 'border-[#F48FB1] dark:border-[#880E4F]'
      : 'border-[#B2DFDB] dark:border-[#1E564C]';

    if (!slot.question) return null;

    return (
      <Card
        className={`flex-1 min-h-0 flex flex-col justify-between p-2.5 sm:p-3.5 md:p-4 relative border-2 transition-colors overflow-hidden ${borderHighlight}`}
      >
        {/* Solid Team Color Top Accent Strip */}
        <div
          className="absolute top-0 left-0 right-0 h-1 sm:h-1.5 rounded-t-[18px]"
          style={{ backgroundColor: accentHex }}
        />

        <div className="flex-1 min-h-0 flex flex-col justify-between gap-1.5 sm:gap-2.5 mt-1 sm:mt-1.5">
          {/* Team Card Header */}
          <div className="shrink-0 space-y-1 sm:space-y-2">
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5 text-[11px] sm:text-xs font-bold min-w-0">
                <span className={`px-2 py-0.5 rounded-full text-white font-black shrink-0 ${badgeBg}`}>
                  {teamLabel}
                </span>
                {slot.student && (
                  <span className="text-[#1F1F1F] dark:text-[#E6EAF2] inline-flex items-center gap-1 font-bold truncate">
                    <Users size={12} className="text-[#747775] dark:text-[#8F99AD] shrink-0" />
                    <span className="truncate">{slot.student.name}</span>
                  </span>
                )}
                <span className="hidden sm:inline-flex shrink-0">
                  <QuestionTypeBadge type={slot.question.type} />
                </span>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 font-mono tabular-nums text-[10px] sm:text-[11px] font-black shrink-0">
                {!slot.locked && fastRemainingSec > 0 && (
                  <span className="text-[#D97706] dark:text-[#FBBF24] inline-flex items-center gap-0.5">
                    <Zap size={11} /> ×2 ({fastRemainingSec}ث)
                  </span>
                )}
                <span className="text-[#5F6368] dark:text-[#9AA5B8]">
                  #{slot.stepIndex + 1}
                </span>
              </div>
            </div>

            <h2 className="text-sm sm:text-base md:text-lg font-bold text-[#1F1F1F] dark:text-[#E6EAF2] leading-snug">
              {slot.question.question}
            </h2>
          </div>

          {/* Interactive Answer Widget */}
          <div className="my-0.5 sm:my-1 flex-1 min-h-0 flex flex-col justify-center overflow-y-auto custom-scroll">
            <QuestionInteractive
              key={`${team}-${slot.stepIndex}-${slot.question.id}`}
              question={slot.question}
              isAnswered={slot.locked}
              selectedOption={slot.selectedOption}
              onSubmitAnswer={(optIdx, override) => handleTeamAnswer(team, optIdx, override)}
            />
          </div>

          {/* Crisp Inline Pull Feedback Banner */}
          {slot.feedback && (
            <div
              className={`shrink-0 flex items-center justify-between gap-2 px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-xl border text-[11px] sm:text-xs font-black animate-pop-success ${
                slot.feedback.correct
                  ? 'bg-[#E6F4EA] dark:bg-[#0F2E24] border-[#A8DAB5] dark:border-[#1E5641] text-[#00553B] dark:text-[#86EFAC]'
                  : 'bg-[#FFDAD6] dark:bg-[#3B171B] border-[#F2B8B5] dark:border-[#692B31] text-[#8C1D18] dark:text-[#FFB4AB]'
              }`}
            >
              <span className="inline-flex items-center gap-1.5 truncate">
                {slot.feedback.correct ? <CheckCircle2 size={14} className="shrink-0" /> : <XCircle size={14} className="shrink-0" />}
                <span className="truncate">
                  {slot.feedback.correct
                    ? slot.feedback.powerPull
                      ? `${arenaMeta.powerActionVerb} ×2 لصالح ${teamLabel}!`
                      : `إجابة صحيحة! ${arenaMeta.actionVerb} لصالح ${teamLabel}`
                    : `إجابة خاطئة! استفاد ${
                        slot.feedback.pullTeam === 'A'
                          ? resolvedTeamAName
                          : resolvedTeamBName
                      }`}
                </span>
              </span>
              <span className="text-[10px] sm:text-[11px] opacity-80 shrink-0">التالي...</span>
            </div>
          )}
        </div>
      </Card>
    );
  };

  return (
    <div
      className={`h-full min-h-0 flex flex-col gap-1.5 sm:gap-3 ${
        phase === 'active' ? 'overflow-hidden' : 'overflow-y-auto custom-scroll pb-3'
      }`}
    >
      {/* Tug of War Visual Arena */}
      <Card className="shrink-0 p-2 sm:p-3 md:p-4 bg-white dark:bg-[#171D29] border border-[#E0E2EC] dark:border-[#2C3548]">
        <div className="flex items-center justify-between gap-1.5 sm:gap-2 mb-1 sm:mb-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-sm bg-[#3949AB] shrink-0" />
            <span className="font-black text-xs sm:text-sm md:text-base text-[#1A237E] dark:text-[#DCE2FF] truncate">
              {resolvedTeamAName}
            </span>
            <span className="text-[11px] sm:text-xs font-bold text-[#444746] dark:text-[#B6C0D2] font-mono tabular-nums shrink-0">
              ({stats.aCorrect})
            </span>
          </div>

          <div className="flex items-center gap-1 sm:gap-2 text-[11px] sm:text-xs font-bold text-[#444746] dark:text-[#B6C0D2] font-mono tabular-nums shrink-0">
            <span className="hidden sm:inline-flex items-center gap-1">
              <Swords size={13} className="text-[#3949AB] dark:text-[#A4B7FF]" />
              {phase === 'setup'
                ? `خط الفوز: ${winThreshold} خطوات`
                : `التقدم ${Math.abs(ropePos)}/${winThreshold}`}
            </span>
            {phase === 'active' && (
              <button
                type="button"
                onClick={() => {
                  clearPendingTeamTimers();
                  setPhase('setup');
                }}
                className="px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-full bg-[#EEF2FA] dark:bg-[#252E40] hover:bg-[#E0E7F5] dark:hover:bg-[#313D54] text-[10px] sm:text-[11px] font-bold text-[#1F1F1F] dark:text-[#E6EAF2] inline-flex items-center gap-1 transition-colors"
                title="إعادة ضبط المباراة"
              >
                <RotateCcw size={11} /> إعادة
              </button>
            )}
            <button
              type="button"
              onClick={() => setSoundEnabled((s) => !s)}
              className="p-1 sm:p-1.5 rounded-full hover:bg-[#EEF2FA] dark:hover:bg-[#252E40] text-[#444746] dark:text-[#B6C0D2] transition-colors"
              aria-label={soundEnabled ? 'كتم الصوت' : 'تفعيل الصوت'}
              title={soundEnabled ? 'كتم المؤثرات الصوتية' : 'تفعيل المؤثرات الصوتية'}
            >
              {soundEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
            </button>
          </div>

          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-[11px] sm:text-xs font-bold text-[#444746] dark:text-[#B6C0D2] font-mono tabular-nums shrink-0">
              ({stats.bCorrect})
            </span>
            <span
              className={`font-black text-xs sm:text-sm md:text-base truncate ${
                matchMode === 'gender_battle'
                  ? 'text-[#880E4F] dark:text-[#F8BBD0]'
                  : 'text-[#00695C] dark:text-[#6EE7B7]'
              }`}
            >
              {resolvedTeamBName}
            </span>
            <span
              className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-sm shrink-0"
              style={{ backgroundColor: teamBHex }}
            />
          </div>
        </div>

        {/* Illustrated Animated Stage (Tug-of-War or any of the 7 Physics Team Arenas) */}
        {selectedArenaTheme === 'tug_of_war' ? (
          <TugOfWarVisualStage
            normalizedShift={normalizedShift}
            rightTeamLabel={resolvedTeamAName}
            leftTeamLabel={resolvedTeamBName}
            rightColor="#3949AB"
            rightLightColor="#8FA4FF"
            leftColor={teamBHex}
            leftLightColor={teamBLightHex}
            rightGenders={rightGenders}
            leftGenders={leftGenders}
            pullNonce={pullNonce}
            lastPullSide={lastOutcome ? (lastOutcome.pullTeam === 'A' ? 'right' : 'left') : null}
            isPowerPull={Boolean(lastOutcome?.powerPull)}
            calloutText={
              lastOutcome
                ? lastOutcome.powerPull
                  ? `${arenaMeta.powerActionVerb} ×2! (${
                      lastOutcome.pullTeam === 'A' ? resolvedTeamAName : resolvedTeamBName
                    })`
                  : `${arenaMeta.actionVerb}! (${
                      lastOutcome.pullTeam === 'A' ? resolvedTeamAName : resolvedTeamBName
                    })`
                : undefined
            }
            winnerSide={winnerTeam ? (winnerTeam === 'A' ? 'right' : 'left') : null}
            winThreshold={winThreshold}
            compact={phase === 'active'}
          />
        ) : (
          <TeamVisualArenaStage
            mode={selectedArenaTheme}
            rightLabel={resolvedTeamAName}
            leftLabel={resolvedTeamBName}
            rightColor="#3949AB"
            leftColor={teamBHex}
            rightScore={Math.max(0, stats.aCorrect * 10 + Math.max(0, -ropePos) * 5)}
            leftScore={Math.max(0, stats.bCorrect * 10 + Math.max(0, ropePos) * 5)}
            rightCorrect={stats.aCorrect}
            leftCorrect={stats.bCorrect}
            maxScoreTarget={winThreshold * 15}
            rightGenders={rightGenders}
            leftGenders={leftGenders}
            surgeNonce={pullNonce}
            surgeSide={lastOutcome ? (lastOutcome.pullTeam === 'A' ? 'right' : 'left') : null}
            isPowerSurge={Boolean(lastOutcome?.powerPull)}
            calloutText={
              lastOutcome
                ? lastOutcome.powerPull
                  ? `${arenaMeta.powerActionVerb} ×2 (${
                      lastOutcome.pullTeam === 'A' ? resolvedTeamAName : resolvedTeamBName
                    })`
                  : `${arenaMeta.actionVerb}! (${
                      lastOutcome.pullTeam === 'A' ? resolvedTeamAName : resolvedTeamBName
                    })`
                : undefined
            }
            winner={winnerTeam ? (winnerTeam === 'A' ? 'right' : 'left') : null}
            compact={phase === 'active'}
            isDark={isDark}
          />
        )}
      </Card>

      {/* Phase Body */}
      {phase === 'setup' && (
        <Card className="flex-1 flex flex-col justify-between p-5 bg-white dark:bg-[#171D29]">
          <div className="space-y-4 max-w-2xl mx-auto w-full my-auto">
            <div className="text-center space-y-1.5">
              <h3 className="text-xl md:text-2xl font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                مواجهة فريقين — {arenaMeta.title}
              </h3>
              <p className="text-sm text-[#444746] dark:text-[#B6C0D2] leading-relaxed">
                يتنافس الفريقان في نفس الوقت عبر أسئلة متشابهة ومتكافئة (من نفس النمط والمستوى) مع أسئلة مختلفة ومتجددة لكل فريق. {arenaMeta.studentHint}
              </p>
            </div>

            {/* Arena Visual Theme Selector (8 themes) */}
            <div className="space-y-1.5">
              <p className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2]">
                الشكل البصري للحلبة (8 حلبات فيزيائية):
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {TWO_TEAM_ARENA_MODES.map((themeId) => {
                  const meta = TEAM_ARENA_META[themeId];
                  const Icon = ARENA_ICONS[themeId];
                  const isActive = selectedArenaTheme === themeId;
                  return (
                    <button
                      key={themeId}
                      type="button"
                      onClick={() => handleSelectArenaTheme(themeId)}
                      className={`p-2 rounded-xl border-2 text-right transition-all ${
                        isActive
                          ? 'text-white md-elevation-1'
                          : 'bg-[#F8FAFD] dark:bg-[#131924] text-[#1F1F1F] dark:text-[#E6EAF2] border-[#DADCE0] dark:border-[#39445C] hover:border-[#3949AB]/50'
                      }`}
                      style={
                        isActive
                          ? { backgroundColor: meta.accentHex, borderColor: meta.accentHex }
                          : undefined
                      }
                    >
                      <div className="flex items-center gap-1.5 text-xs font-black">
                        <Icon size={13} className="shrink-0" />
                        <span className="truncate">{meta.shortTitle}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Mode Selector: Open vs Boys vs Girls */}
            <div className="space-y-2">
              <p className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2]">
                نمط تحدي {arenaMeta.shortTitle}:
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => handleSelectMatchMode('open')}
                  className={`p-3 rounded-2xl border-2 text-right transition-colors ${
                    matchMode === 'open'
                      ? 'bg-[#E8EAF6] dark:bg-[#1F2747] border-[#3949AB] text-[#1A237E] dark:text-[#DCE2FF]'
                      : 'bg-[#F8FAFD] dark:bg-[#131924] border-[#DADCE0] dark:border-[#39445C] text-[#1F1F1F] dark:text-[#E6EAF2]'
                  }`}
                >
                  <div className="font-black text-sm">مواجهة مفتوحة بين فريقين</div>
                  <div className="text-[11px] opacity-80 mt-0.5">
                    تشكيلة مرنة وتغيّر تلقائي لشكل الشخصيات حسب جنس التلاميذ
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectMatchMode('gender_battle')}
                  className={`p-3 rounded-2xl border-2 text-right transition-colors ${
                    matchMode === 'gender_battle'
                      ? 'bg-[#FCE4EC] dark:bg-[#3A1426] border-[#C2185B] text-[#880E4F] dark:text-[#F8BBD0]'
                      : 'bg-[#F8FAFD] dark:bg-[#131924] border-[#DADCE0] dark:border-[#39445C] text-[#1F1F1F] dark:text-[#E6EAF2]'
                  }`}
                >
                  <div className="font-black text-sm">تحدي الذكور ضد الإناث</div>
                  <div className="text-[11px] opacity-80 mt-0.5">
                    فريق الذكور (شخصيات ذكور) ضد فريق الإناث (شخصيات إناث)
                  </div>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#1A237E] dark:text-[#DCE2FF] block">
                  {matchMode === 'gender_battle' ? 'اسم فريق الذكور (يمين)' : 'اسم الفريق الأول (يمين)'}
                </label>
                <Input
                  value={teamAName}
                  onChange={(e) => setTeamAName(e.target.value)}
                  placeholder={matchMode === 'gender_battle' ? 'فريق الذكور' : arenaMeta.defaultTeamA}
                />
                {matchMode === 'open' && (
                  <div className="flex items-center gap-1 pt-1">
                    {(['auto', 'male', 'female'] as const).map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setTeamAAvatarMode(opt)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                          teamAAvatarMode === opt
                            ? 'bg-[#3949AB] text-white border-[#3949AB]'
                            : 'bg-[#F8FAFD] dark:bg-[#131924] text-[#444746] dark:text-[#B6C0D2] border-[#DADCE0] dark:border-[#39445C]'
                        }`}
                      >
                        {opt === 'auto' ? 'شخصيات تلقائية' : opt === 'male' ? 'ذكور' : 'إناث'}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="space-y-1.5">
                <label
                  className={`text-xs font-bold block ${
                    matchMode === 'gender_battle'
                      ? 'text-[#880E4F] dark:text-[#F8BBD0]'
                      : 'text-[#00695C] dark:text-[#6EE7B7]'
                  }`}
                >
                  {matchMode === 'gender_battle' ? 'اسم فريق الإناث (يسار)' : 'اسم الفريق الثاني (يسار)'}
                </label>
                <Input
                  value={teamBName}
                  onChange={(e) => setTeamBName(e.target.value)}
                  placeholder={matchMode === 'gender_battle' ? 'فريق الإناث' : arenaMeta.defaultTeamB}
                />
                {matchMode === 'open' && (
                  <div className="flex items-center gap-1 pt-1">
                    {(['auto', 'male', 'female'] as const).map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setTeamBAvatarMode(opt)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                          teamBAvatarMode === opt
                            ? 'bg-[#00695C] text-white border-[#00695C]'
                            : 'bg-[#F8FAFD] dark:bg-[#131924] text-[#444746] dark:text-[#B6C0D2] border-[#DADCE0] dark:border-[#39445C]'
                        }`}
                      >
                        {opt === 'auto' ? 'شخصيات تلقائية' : opt === 'male' ? 'ذكور' : 'إناث'}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E0E2EC] dark:border-[#2C3548]">
              <div className="text-xs md:text-sm font-bold text-[#444746] dark:text-[#B6C0D2]">
                مسافة الفوز:
              </div>
              <div className="flex items-center gap-2">
                {([3, 5] as const).map((steps) => (
                  <button
                    key={steps}
                    type="button"
                    onClick={() => setWinThreshold(steps)}
                    className={`px-4 py-2 rounded-full text-xs md:text-sm font-bold border transition-colors ${
                      winThreshold === steps
                        ? 'bg-[#3949AB] text-white border-[#3949AB]'
                        : 'bg-[#F8FAFD] dark:bg-[#131924] text-[#1F1F1F] dark:text-[#E6EAF2] border-[#DADCE0] dark:border-[#39445C]'
                    }`}
                  >
                    {steps === 3 ? 'مباراة سريعة (3 خطوات)' : 'مباراة قياسية (5 خطوات)'}
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-2">
              <Button fullWidth icon={Play} onClick={startMatch}>
                ابدأ المواجهة المتزامنة ({questionPool.length} سؤال جاهز)
              </Button>
            </div>
          </div>
        </Card>
      )}

      {phase === 'active' && (
        <div className="flex-1 min-h-0 flex flex-col gap-1.5 sm:gap-2 overflow-hidden">
          {/* Mobile Team Switcher Tabs (so only 1 team card shows at a time on phones — ZERO scroll!) */}
          <div className="lg:hidden shrink-0 grid grid-cols-2 gap-1.5 bg-white dark:bg-[#171D29] p-1 rounded-2xl border border-[#E0E2EC] dark:border-[#2C3548]">
            <button
              type="button"
              onClick={() => setMobileActiveTeam('A')}
              className={`py-1.5 px-2.5 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition-colors ${
                mobileActiveTeam === 'A'
                  ? 'bg-[#3949AB] text-white'
                  : 'text-[#1A237E] dark:text-[#DCE2FF] hover:bg-[#EEF2FA] dark:hover:bg-[#252E40]'
              }`}
            >
              <span className="truncate">{resolvedTeamAName}</span>
              <span className="font-mono text-[10px] opacity-85">#{teamAState.stepIndex + 1}</span>
            </button>
            <button
              type="button"
              onClick={() => setMobileActiveTeam('B')}
              style={mobileActiveTeam === 'B' ? { backgroundColor: teamBHex } : undefined}
              className={`py-1.5 px-2.5 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition-colors ${
                mobileActiveTeam === 'B'
                  ? 'text-white'
                  : 'text-[#00695C] dark:text-[#6EE7B7] hover:bg-[#EEF2FA] dark:hover:bg-[#252E40]'
              }`}
            >
              <span className="truncate">{resolvedTeamBName}</span>
              <span className="font-mono text-[10px] opacity-85">#{teamBState.stepIndex + 1}</span>
            </button>
          </div>

          {/* Mobile Single Active Panel */}
          <div className="lg:hidden flex-1 min-h-0 flex flex-col overflow-hidden">
            {mobileActiveTeam === 'A'
              ? renderTeamPanel(
                  'A',
                  resolvedTeamAName,
                  teamAState,
                  teamAFastRem
                )
              : renderTeamPanel(
                  'B',
                  resolvedTeamBName,
                  teamBState,
                  teamBFastRem
                )}
          </div>

          {/* Desktop Side-by-Side Dual Panels */}
          <div className="hidden lg:grid flex-1 min-h-0 grid-cols-2 gap-3 items-stretch overflow-hidden">
            {renderTeamPanel(
              'A',
              resolvedTeamAName,
              teamAState,
              teamAFastRem
            )}
            {renderTeamPanel(
              'B',
              resolvedTeamBName,
              teamBState,
              teamBFastRem
            )}
          </div>
        </div>
      )}

      {phase === 'victory' && winnerTeam && (
        <Card className="flex-1 flex flex-col items-center justify-center text-center p-6 space-y-4 animate-pop-success">
          <div
            className={`w-20 h-20 rounded-3xl flex items-center justify-center text-white md-elevation-2 ${
              winnerTeam === 'A'
                ? 'bg-[#3949AB]'
                : matchMode === 'gender_battle'
                ? 'bg-[#C2185B]'
                : 'bg-[#00695C]'
            }`}
          >
            <Trophy size={40} />
          </div>
          <div className="space-y-1">
            <p className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2]">
              انتهى تحدي {arenaMeta.shortTitle} بعد {stats.rounds} إجابات
            </p>
            <h2 className="text-2xl md:text-3xl font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
              فاز {winnerTeam === 'A' ? resolvedTeamAName : resolvedTeamBName}!
            </h2>
            <p className="text-sm text-[#444746] dark:text-[#B6C0D2] font-mono tabular-nums">
              {resolvedTeamAName}: {stats.aCorrect} إجابات صحيحة ·{' '}
              {resolvedTeamBName}: {stats.bCorrect} إجابات صحيحة
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
            <Button icon={Play} onClick={startMatch}>
              مباراة جديدة فوراً
            </Button>
            <Button variant="secondary" icon={Shield} onClick={() => setPhase('setup')}>
              تعديل الإعدادات
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
};
