import React, { useCallback, useState, useEffect, useMemo, useRef } from 'react';
import { User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  onSnapshot,
  query,
  where,
  serverTimestamp,
} from 'firebase/firestore';
import {
  QrCode,
  User,
  Clock,
  Timer,
  Check,
  XCircle,
  Trophy,
  DoorOpen,
  ArrowRight,
  Sparkles,
  ArrowLeft,
  Users,
  Camera,
  X,
  Search,
  LogIn,
  LogOut,
  ShieldCheck,
  Copy,
  AlertTriangle,
  ImageDown,
  Heart,
  Skull,
  Swords,
  Zap,
  Flame,
  Crown,
  RotateCw,
  FlaskConical,
  Scissors,
  BarChart3,
  Shield,
  School,
  Edit3,
} from 'lucide-react';
import { Button, Card, Badge, Input } from './UI';
import {
  TimeUrgencyGlow,
  TimeUrgencyLevel,
  getTimeUrgencyLevel,
  maxTimeUrgency,
} from './TimeUrgencyGlow';
import { QuestionInteractive, QuestionTypeBadge } from './QuestionInteractive';
import { SurvivalHearts, SurvivalSummaryBar, TeamBattleBoard } from './TeamBattleBoard';
import {
  LiveEquationBalanceQuestion,
  LiveTorchStatusBanner,
  LiveTugOfWarArena,
  LiveWheelModifier,
  MILLIONAIRE_LADDER,
  StudentWheelSpinOverlay,
  getMillionairePrizeLabel,
  isTeamBasedLiveMode,
} from './LiveChallengeWidgets';
import { downloadLeaderboardAsImage } from '../utils/leaderboardImage';
import {
  assignParticipantTeam,
  computeTeamStandings,
  getBattleClassesConfig,
  getTeamPalette,
  getTugTeamsConfig,
} from '../utils/teamStats';
import { clampSpeedMinDuration, getSessionQuestionTimeBudget } from '../utils/speedChallenge';
import {
  getMappedTugQuestionIndex,
  getTugOfWarSeatOffset,
} from '../utils/questionSelection';
import { useTheme } from '../utils/theme';
import {
  db,
  handleFirestoreError,
  OperationType,
  signInStudentWithGoogle,
  signOutStudent,
} from '../firebase';
import {
  GRADE_LEVEL_LABELS,
  KnockoutTournamentState,
  LIVE_GAME_MODE_LABELS,
  LiveSession,
  RevealedQuestionSolution,
  SealedAnswerSubmissionPayload,
  SessionLeaderboardSummary,
  SessionParticipant,
  StudentAchievement,
  StudentProfile,
  getLiveGameModeDisplayLabel,
  isClassBattleSession,
  isTwoTeamArenaMode,
  resolveArenaTheme,
} from '../types';
import {
  checkSealedAnswerOnServer,
  requestSealedLifelineOnServer,
} from '../utils/sessionSecurity';
import { TEAM_ARENA_META } from './challenges/TeamVisualArenas';
import {
  KnockoutStudentDuelBanner,
  KnockoutStudentStage,
  StudentAchievementStars,
  computeKnockoutSpeedPoints,
} from './challenges/KnockoutWheelTournament';
import { STUDENT_PROFILE_STORAGE_KEY } from './StudentPortalApp';
import {
  getStudentDeviceIdentity,
  validateStrictStudentIdentity,
} from '../utils/deviceIdentity';
import {
  extractFirestoreMillis,
  getServerNowMs,
  syncServerClockOffset,
} from '../utils/serverTime';
import {
  isBotParticipantRecord,
  publishCompactSessionSummary,
  runSupervisorBotTick,
} from '../utils/botSimulation';
import {
  BossRaidArenaBoard,
  MicroAwardsStrip,
  PointHeistVaultModal,
  RelayChainBoard,
  SeriesBanner,
  SpeedDuelStudentClockBar,
  SpotBugBanner,
  TerritoryGridBoard,
  StudentRematchBanner,
  renderNewModeIcon,
} from './challenges/NewLiveArenas';
import {
  ChallengeArenaSummary,
  NEW_CHALLENGE_MODE_MAP,
  RematchSummary,
  buildAndFoldSpeedDuelPairs,
  computeQuestionScoreWithMultipliers,
  computeRoundMicroAwardsFromRankings,
  getRelayRoleForParticipant,
  isGoldenQuestionIndex,
  isNewChallengeMode,
} from '../utils/challengeModes';

interface LiveQuizStudentProps {
  user: FirebaseUser | null;
  authReady: boolean;
  initialSessionId?: string;
  isTeacherPreview?: boolean;
  studentProfile?: StudentProfile | null;
  onBackToStudentApp?: () => void;
  onBackToTeacher?: () => void;
  onSwitchToOnlineExam?: (examId: string) => void;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

function extractOnlineExamCode(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    if (/^https?:\/\//i.test(trimmed) || trimmed.includes('exam=') || /\/exam\//i.test(trimmed)) {
      const normalized = /^https?:\/\//i.test(trimmed)
        ? trimmed
        : `https://example.com/${trimmed.replace(/^\/+/, '')}`;
      const url = new URL(normalized);
      const fromQuery = url.searchParams.get('exam');
      if (fromQuery) {
        return fromQuery.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
      }
      if (url.hash) {
        const hashParams = new URLSearchParams(url.hash.replace(/^#/, ''));
        const fromHash = hashParams.get('exam');
        if (fromHash) {
          return fromHash.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
        }
      }
      const match = url.pathname.match(/\/exam\/([a-zA-Z0-9_-]{4,64})/i);
      if (match && match[1]) return match[1].toUpperCase();
    }
  } catch {
    // ignore
  }
  const cleaned = trimmed.toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (/^EX[A-Z0-9]{4,}$/.test(cleaned)) {
    return cleaned;
  }
  return '';
}

function extractRoomCode(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    if (/^https?:\/\//i.test(trimmed) || trimmed.includes('session=') || trimmed.includes('code=')) {
      const normalized = /^https?:\/\//i.test(trimmed)
        ? trimmed
        : `https://example.com/${trimmed.replace(/^\/+/, '')}`;
      const url = new URL(normalized);
      const fromQuery =
        url.searchParams.get('session') ||
        url.searchParams.get('code') ||
        url.searchParams.get('room');
      if (fromQuery) {
        return fromQuery.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
      }
      if (url.hash) {
        const hashParams = new URLSearchParams(url.hash.replace(/^#/, ''));
        const fromHash = hashParams.get('session') || hashParams.get('code');
        if (fromHash) {
          return fromHash.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
        }
      }
      const match = url.pathname.match(/\/(?:join|session)\/([a-zA-Z0-9_-]{4,64})/i);
      if (match && match[1]) return match[1].toUpperCase();
    }
  } catch {
    // fallback to raw cleaning
  }
  return trimmed.toUpperCase().replace(/[^A-Z0-9_-]/g, '');
}

function loadLocalProgress(sid: string, pid: string): SessionParticipant | null {
  if (!sid || !pid) return null;
  try {
    const raw = localStorage.getItem(`student_prog_${sid}_${pid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SessionParticipant;
    if (parsed && parsed.sessionId === sid && parsed.participantId === pid) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function saveLocalProgress(sid: string, pid: string, data: SessionParticipant): void {
  if (!sid || !pid) return;
  try {
    localStorage.setItem(`student_prog_${sid}_${pid}`, JSON.stringify(data));
  } catch {
    // ignore storage restrictions
  }
}

function clearLocalProgress(sid: string, pid: string): void {
  if (!sid || !pid) return;
  try {
    localStorage.removeItem(`student_prog_${sid}_${pid}`);
  } catch {
    // ignore
  }
}

function loadSavedStudentProfile(
  uid: string
): { fullName: string; className: string; gender?: 'male' | 'female' | '' } | null {
  if (!uid) return null;
  try {
    const raw = localStorage.getItem(`student_profile_${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      fullName?: string;
      className?: string;
      gender?: string;
    };
    return {
      fullName: typeof parsed.fullName === 'string' ? parsed.fullName : '',
      className: typeof parsed.className === 'string' ? parsed.className : '',
      gender:
        parsed.gender === 'male' || parsed.gender === 'female' ? parsed.gender : '',
    };
  } catch {
    return null;
  }
}

function saveStudentProfile(
  uid: string,
  fullName: string,
  className: string,
  gender?: 'male' | 'female' | ''
): void {
  if (!uid) return;
  try {
    const existing = loadSavedStudentProfile(uid);
    const resolvedGender =
      gender === 'male' || gender === 'female'
        ? gender
        : existing?.gender === 'male' || existing?.gender === 'female'
        ? existing.gender
        : '';
    localStorage.setItem(
      `student_profile_${uid}`,
      JSON.stringify({
        fullName: fullName.trim(),
        className: className.trim(),
        ...(resolvedGender ? { gender: resolvedGender } : {}),
      })
    );
  } catch {
    // ignore
  }
}

function formatClockHHMM(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function formatCountdownHMS(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function getMaxPointsForSessionMode(mode?: LiveSession['gameMode']): number {
  if (isNewChallengeMode(mode)) return 60;
  if (mode === 'surprise_wheel' || mode === 'knockout_wheel') return 45;
  if (isTwoTeamArenaMode(mode) || mode === 'equation_balance') return 35;
  return 30;
}

function buildCappedParticipantSyncPayloads(
  remote: SessionParticipant | null,
  target: SessionParticipant,
  sess: LiveSession
): Array<Record<string, unknown>> {
  const mode = sess.gameMode || 'classic';
  const isSurvivalMode = mode === 'survival';
  const isMillionaireMode = mode === 'millionaire';
  const isPassTorch = mode === 'pass_torch';
  const maxBatch = sess.syncBatchSize === 5 ? 5 : 1;
  const maxPts = getMaxPointsForSessionMode(sess.gameMode);

  const buildSinglePayload = (
    state: Pick<
      SessionParticipant,
      'score' | 'correctCount' | 'answeredCount' | 'currentIndex' | 'totalTimeMs' | 'finished' | 'livesLeft' | 'eliminated' | 'streakCount' | 'bestStreak'
    >,
    isFinalChunk: boolean
  ): Record<string, unknown> => {
    const payload: Record<string, unknown> = {
      score: state.score,
      correctCount: state.correctCount,
      answeredCount: state.answeredCount,
      currentIndex: state.currentIndex,
      totalTimeMs: state.totalTimeMs,
      finished: isFinalChunk ? state.finished : false,
      updatedAt: serverTimestamp(),
    };
    if (typeof state.streakCount === 'number') {
      payload.streakCount = Math.min(200, Math.max(0, Math.floor(state.streakCount)));
    }
    if (typeof state.bestStreak === 'number') {
      const prevBest = typeof remote?.bestStreak === 'number' ? remote.bestStreak : 0;
      payload.bestStreak = Math.min(200, Math.max(prevBest, Math.floor(state.bestStreak)));
    }
    if (isSurvivalMode) {
      const maxLives = Math.min(5, Math.max(1, sess.maxLives || 3));
      const targetLives =
        typeof state.livesLeft === 'number'
          ? Math.max(0, Math.min(maxLives, state.livesLeft))
          : maxLives;
      payload.livesLeft = isFinalChunk ? targetLives : Math.max(1, targetLives);
      payload.eliminated = isFinalChunk ? Boolean(state.eliminated || targetLives === 0) : false;
    } else if (isMillionaireMode || isPassTorch) {
      payload.eliminated = isFinalChunk ? Boolean(state.eliminated) : false;
    }
    if (isFinalChunk && state.finished) {
      payload.finishedAt = serverTimestamp();
    }
    return payload;
  };

  if (!remote) {
    return [buildSinglePayload(target, true)];
  }

  if (target.answeredCount <= remote.answeredCount) {
    if (!remote.finished && target.finished) {
      return [
        buildSinglePayload(
          {
            score: remote.score,
            correctCount: remote.correctCount,
            answeredCount: remote.answeredCount,
            currentIndex: remote.currentIndex,
            totalTimeMs: remote.totalTimeMs,
            finished: true,
            livesLeft: target.livesLeft,
            eliminated: target.eliminated,
          },
          true
        ),
      ];
    }
    return [];
  }

  const payloads: Array<Record<string, unknown>> = [];
  let curAnswered = remote.answeredCount;
  let curCorrect = remote.correctCount;
  let curScore = remote.score;
  let curIndex = remote.currentIndex;
  let curTimeMs = remote.totalTimeMs;

  while (curAnswered < target.answeredCount) {
    const remainingAnswered = target.answeredCount - curAnswered;
    const answeredDelta = Math.min(maxBatch, remainingAnswered);
    const nextAnswered = curAnswered + answeredDelta;
    const isFinalChunk = nextAnswered === target.answeredCount;

    const remainingIndex = Math.max(0, target.currentIndex - curIndex);
    const chunksLeft = Math.ceil(remainingAnswered / maxBatch);
    const nextIndex = isFinalChunk
      ? Math.min(curIndex + maxBatch, target.currentIndex)
      : Math.min(
          target.currentIndex,
          curIndex + Math.min(maxBatch, Math.max(answeredDelta, Math.ceil(remainingIndex / Math.max(1, chunksLeft))))
        );

    const remainingCorrect = Math.max(0, target.correctCount - curCorrect);
    const correctDelta = Math.min(answeredDelta, remainingCorrect);
    const nextCorrect = curCorrect + correctDelta;

    const remainingScore = Math.max(0, target.score - curScore);
    const scoreDelta = correctDelta === 0 ? 0 : Math.min(remainingScore, correctDelta * maxPts);
    const nextScore = curScore + scoreDelta;

    const remainingAfterChunk = target.answeredCount - nextAnswered;
    const minReserveTime = remainingAfterChunk * 200;
    const remainingTime = Math.max(0, target.totalTimeMs - curTimeMs);
    const maxChunkTime = isFinalChunk
      ? Math.min(answeredDelta * 120000, Math.max(answeredDelta * 200, remainingTime))
      : Math.min(answeredDelta * 120000, Math.max(answeredDelta * 200, remainingTime - minReserveTime));
    const nextTimeMs = Math.min(3600000, curTimeMs + maxChunkTime);

    payloads.push(
      buildSinglePayload(
        {
          score: nextScore,
          correctCount: nextCorrect,
          answeredCount: nextAnswered,
          currentIndex: nextIndex,
          totalTimeMs: nextTimeMs,
          finished: target.finished,
          livesLeft: target.livesLeft,
          eliminated: target.eliminated,
          streakCount: target.streakCount,
          bestStreak: target.bestStreak,
        },
        isFinalChunk
      )
    );

    curAnswered = nextAnswered;
    curCorrect = nextCorrect;
    curScore = nextScore;
    curIndex = nextIndex;
    curTimeMs = nextTimeMs;
  }

  return payloads;
}

function extractTimestampMs(ts: unknown, fallbackMs: number): number {
  if (typeof ts === 'number' && Number.isFinite(ts) && ts > 0) return ts;
  if (ts && typeof ts === 'object') {
    const obj = ts as { toMillis?: () => number; seconds?: number };
    if (typeof obj.toMillis === 'function') {
      const val = obj.toMillis();
      if (Number.isFinite(val) && val > 0) return val;
    }
    if (typeof obj.seconds === 'number' && Number.isFinite(obj.seconds) && obj.seconds > 0) {
      return obj.seconds * 1000;
    }
  }
  return fallbackMs;
}

export const LiveQuizStudent: React.FC<LiveQuizStudentProps> = ({
  user,
  authReady,
  initialSessionId = '',
  isTeacherPreview = false,
  studentProfile = null,
  onBackToStudentApp,
  onBackToTeacher,
  onSwitchToOnlineExam,
  onNotify,
}) => {
  const { isDark } = useTheme();
  const initialClean = extractRoomCode(initialSessionId);
  const [roomInput, setRoomInput] = useState<string>(initialClean);
  const [sessionId, setSessionId] = useState<string>(initialClean);
  const [reloadNonce, setReloadNonce] = useState<number>(0);
  const [session, setSession] = useState<LiveSession | null>(null);
  const [isLoadingSession, setIsLoadingSession] = useState<boolean>(false);
  const [sessionError, setSessionError] = useState<string>('');
  const [fatalRenderError, setFatalRenderError] = useState<Error | null>(null);
  const [isSigningIn, setIsSigningIn] = useState<boolean>(false);
  const [authErrorNote, setAuthErrorNote] = useState<string>('');
  const isEmbeddedWebView = useMemo(() => {
    if (typeof navigator === 'undefined') return false;
    return /(FBAN|FBAV|Instagram|Line\/|MicroMessenger|Snapchat|Musical_ly|TikTok|BytedanceWebview|; wv\))/i.test(
      navigator.userAgent || ''
    );
  }, []);

  // Join form
  const [fullName, setFullName] = useState('');
  const [className, setClassName] = useState('');
  const [selectedGender, setSelectedGender] = useState<'male' | 'female' | ''>('');
  const [selectedTugTeamId, setSelectedTugTeamId] = useState<string>('');
  const [selectedBattleClassId, setSelectedBattleClassId] = useState<string>('');
  const [isJoining, setIsJoining] = useState(false);
  const [isEditingJoinDetails, setIsEditingJoinDetails] = useState(false);
  const [profileSaveRevision, setProfileSaveRevision] = useState(0);

  useEffect(() => {
    setSelectedTugTeamId('');
    setSelectedBattleClassId('');
    prevRemoteTeamIdRef.current = undefined;
  }, [session?.sessionId]);

  useEffect(() => {
    if (!session || session.gameMode !== 'class_battle') return;
    const classes = getBattleClassesConfig(session);
    if (classes.length === 0) return;
    setSelectedBattleClassId((prev) => {
      if (prev && classes.some((c) => c.id === prev)) return prev;
      const savedClass = (className || studentProfile?.className || '').trim().toLowerCase();
      if (savedClass) {
        const matched = classes.find((c) => c.name.trim().toLowerCase() === savedClass);
        if (matched) return matched.id;
      }
      return '';
    });
  }, [session?.sessionId, session?.gameMode, session?.battleClasses, className, studentProfile?.className]);

  useEffect(() => {
    if (!session || !isTwoTeamArenaMode(session.gameMode)) return;
    const cfg = getTugTeamsConfig(session);
    if (cfg.mode === 'gender_battle') {
      if (selectedGender === 'male') {
        setSelectedTugTeamId(cfg.teamA.id);
      } else if (selectedGender === 'female') {
        setSelectedTugTeamId(cfg.teamB.id);
      } else {
        setSelectedTugTeamId('');
      }
    }
  }, [session?.sessionId, session?.gameMode, session?.tugMatchMode, selectedGender]);

  // Active participant state (uid-bound single-doc + single-doc summary leaderboard for 500+ students)
  const participantId = user?.uid || '';
  const [remoteParticipant, setRemoteParticipant] = useState<SessionParticipant | null>(null);
  const [optimisticParticipant, setOptimisticParticipant] =
    useState<SessionParticipant | null>(null);
  const [summaryLeaderboard, setSummaryLeaderboard] =
    useState<SessionLeaderboardSummary | null>(null);
  const [knockoutTournament, setKnockoutTournament] =
    useState<KnockoutTournamentState | null>(null);
  const [arenaSummary, setArenaSummary] = useState<ChallengeArenaSummary | null>(null);
  const [rematchSummary, setRematchSummary] = useState<RematchSummary | null>(null);
  const [showHeistVaultModal, setShowHeistVaultModal] = useState<boolean>(false);
  const [pendingHeistAdvance, setPendingHeistAdvance] = useState<(() => void) | null>(null);
  const [selectedGridCell, setSelectedGridCell] = useState<number | null>(null);
  const [duelClockMs, setDuelClockMs] = useState<number>(60000);
  const [lastBonusTags, setLastBonusTags] = useState<{ streak: boolean; golden: boolean }>({
    streak: false,
    golden: false,
  });
  const [myAchievement, setMyAchievement] = useState<StudentAchievement | null>(null);
  const [leaderboardSearch, setLeaderboardSearch] = useState<string>('');
  const [leaderboardLimit, setLeaderboardLimit] = useState<number>(50);
  const [isExportingImage, setIsExportingImage] = useState<boolean>(false);

  // Countdown & Question answering state
  const [countdownRemaining, setCountdownRemaining] = useState<number>(0);
  const [autoLaunchRemainingSec, setAutoLaunchRemainingSec] = useState<number | null>(null);
  const [questionTimer, setQuestionTimer] = useState<number>(20);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [revealedSolution, setRevealedSolution] = useState<RevealedQuestionSolution | null>(null);
  const [isVerifyingAnswer, setIsVerifyingAnswer] = useState<boolean>(false);
  const [lastAnswerCorrect, setLastAnswerCorrect] = useState<boolean>(false);
  const [lastPointsEarned, setLastPointsEarned] = useState<number>(10);
  const [isSubmittingAnswer, setIsSubmittingAnswer] = useState<boolean>(false);
  const [answeredKnockoutSteps, setAnsweredKnockoutSteps] = useState<string[]>([]);
  const [lastKnockoutStepResult, setLastKnockoutStepResult] = useState<{
    stepKey: string;
    points: number;
    correct: boolean;
    elapsedMs: number;
  } | null>(null);

  // Interactive Multiplayer Challenge State (Pass Torch, Millionaire, Surprise Wheel)
  const [torchPenaltySec, setTorchPenaltySec] = useState<number>(0);
  const [torchUrgencyLevel, setTorchUrgencyLevel] = useState<TimeUrgencyLevel>('none');
  const [millionaireUsed5050, setMillionaireUsed5050] = useState<boolean>(false);
  const [millionaireUsedExtraTime, setMillionaireUsedExtraTime] = useState<boolean>(false);
  const [millionaireUsedAudience, setMillionaireUsedAudience] = useState<boolean>(false);
  const [hiddenOptions, setHiddenOptions] = useState<number[]>([]);
  const [audiencePoll, setAudiencePoll] = useState<number[] | null>(null);
  const [wheelModifier, setWheelModifier] = useState<LiveWheelModifier | null>(null);
  const [wheelSecondChanceUsed, setWheelSecondChanceUsed] = useState<boolean>(false);
  const [questionResetNonce, setQuestionResetNonce] = useState<number>(0);
  const [isFinishingEarly, setIsFinishingEarly] = useState<boolean>(false);

  const countdownTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const questionStartMsRef = useRef<number>(Date.now());
  const torchFallbackStartRef = useRef<number>(Date.now());
  const autoAdvanceTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sessionStatusRef = useRef<LiveSession['status'] | undefined>(undefined);
  sessionStatusRef.current = session?.status;
  const remoteParticipantRef = useRef<SessionParticipant | null>(null);
  remoteParticipantRef.current = remoteParticipant;
  const optimisticParticipantRef = useRef<SessionParticipant | null>(null);
  optimisticParticipantRef.current = optimisticParticipant;
  const prevRemoteTeamIdRef = useRef<string | undefined>(undefined);

  const [isScanningQr, setIsScanningQr] = useState<boolean>(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const supportsCameraQrScan = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return (
      'BarcodeDetector' in window &&
      typeof navigator !== 'undefined' &&
      !!navigator.mediaDevices?.getUserMedia
    );
  }, []);

  const stopCameraScanner = () => {
    if (scanTimerRef.current) {
      clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach((track) => track.stop());
      cameraStreamRef.current = null;
    }
    setIsScanningQr(false);
  };

  const resetPerRoomChallengeStates = () => {
    setSummaryLeaderboard(null);
    setKnockoutTournament(null);
    setArenaSummary(null);
    setRematchSummary(null);
    setShowHeistVaultModal(false);
    setPendingHeistAdvance(null);
    setSelectedGridCell(null);
    setDuelClockMs(60000);
    setAnsweredKnockoutSteps([]);
    setLastKnockoutStepResult(null);
    setSelectedBattleClassId('');
    setIsEditingJoinDetails(false);
    prevRemoteTeamIdRef.current = undefined;
  };

  const handleSwitchRoom = () => {
    stopCameraScanner();
    setSessionId('');
    setRoomInput('');
    setSession(null);
    setSessionError('');
    setRemoteParticipant(null);
    setOptimisticParticipant(null);
    resetPerRoomChallengeStates();
    if (
      typeof window !== 'undefined' &&
      (window.location.search.includes('session=') ||
        window.location.search.includes('code=') ||
        window.location.search.includes('room=') ||
        window.location.hash.includes('session=') ||
        window.location.hash.includes('code=') ||
        /\/(?:join|session)\//i.test(window.location.pathname))
    ) {
      window.history.replaceState({}, '', '/');
    }
  };

  const handleJoinRematchRoom = (nextSid: string) => {
    const clean = nextSid.trim().toUpperCase();
    if (!clean) return;
    stopCameraScanner();
    setSession(null);
    setSessionError('');
    setRemoteParticipant(null);
    setOptimisticParticipant(null);
    resetPerRoomChallengeStates();
    setSelectedOption(null);
    setRevealedSolution(null);
    setRoomInput(clean);
    setSessionId(clean);
    onNotify(`تم الانتقال إلى جولة الثأر (${clean}) — اضغط دخول للمشاركة!`);
  };

  // Sync incoming initialSessionId prop changes (and auto-route EX... exam codes)
  useEffect(() => {
    const examCode = extractOnlineExamCode(initialSessionId);
    if (examCode && onSwitchToOnlineExam) {
      onSwitchToOnlineExam(examCode);
      return;
    }
    const clean = extractRoomCode(initialSessionId);
    if (clean && clean !== sessionId) {
      setRoomInput(clean);
      setSessionId(clean);
    }
  }, [initialSessionId, onSwitchToOnlineExam]);

  // Restore local buffered progress & saved student profile when sessionId or authenticated account changes
  useEffect(() => {
    if (sessionId && user?.uid) {
      setOptimisticParticipant(loadLocalProgress(sessionId, user.uid));
    } else {
      setOptimisticParticipant(null);
    }

    if (user?.uid) {
      let cachedPortalProfile: Partial<StudentProfile> | null = null;
      try {
        const rawPortal = localStorage.getItem(STUDENT_PROFILE_STORAGE_KEY);
        if (rawPortal) {
          const parsed = JSON.parse(rawPortal) as Partial<StudentProfile>;
          if (parsed && parsed.uid === user.uid) {
            cachedPortalProfile = parsed;
          }
        }
      } catch {
        // ignore storage errors
      }
      const activePortal =
        studentProfile && studentProfile.uid === user.uid ? studentProfile : cachedPortalProfile;
      const saved = loadSavedStudentProfile(user.uid);
      const nextName = activePortal?.fullName || saved?.fullName || '';
      const nextClass = activePortal?.className || saved?.className || '';
      const nextGender =
        activePortal?.gender === 'male' || activePortal?.gender === 'female'
          ? activePortal.gender
          : saved?.gender === 'male' || saved?.gender === 'female'
          ? saved.gender
          : '';
      setFullName(nextName);
      setClassName(nextClass);
      setSelectedGender(nextGender);
      setAuthErrorNote('');
    } else {
      setClassName('');
      setSelectedGender('');
    }
    setIsEditingJoinDetails(false);

    setRemoteParticipant(null);
    setSummaryLeaderboard(null);
    setKnockoutTournament(null);
    setAnsweredKnockoutSteps([]);
    setLastKnockoutStepResult(null);
    setLeaderboardSearch('');
    setLeaderboardLimit(50);
    setTorchPenaltySec(0);
    setMillionaireUsed5050(false);
    setMillionaireUsedExtraTime(false);
    setMillionaireUsedAudience(false);
    setHiddenOptions([]);
    setAudiencePoll(null);
    setWheelModifier(null);
    setWheelSecondChanceUsed(false);
    setQuestionResetNonce(0);
    setIsFinishingEarly(false);
  }, [sessionId, user?.uid, studentProfile?.fullName, studentProfile?.className, studentProfile?.gender]);

  const hasSavedProfileSource = useMemo(() => {
    if (!user?.uid) return false;
    let cachedPortal: Partial<StudentProfile> | null = null;
    try {
      const rawPortal = localStorage.getItem(STUDENT_PROFILE_STORAGE_KEY);
      if (rawPortal) {
        const parsed = JSON.parse(rawPortal) as Partial<StudentProfile>;
        if (parsed && parsed.uid === user.uid) {
          cachedPortal = parsed;
        }
      }
    } catch {
      // ignore storage errors
    }
    const activePortal =
      studentProfile && studentProfile.uid === user.uid ? studentProfile : cachedPortal;
    const saved = loadSavedStudentProfile(user.uid);
    const srcName = (activePortal?.fullName || saved?.fullName || '').trim();
    const srcClass = (activePortal?.className || saved?.className || '').trim();
    return srcName.length >= 2 && srcClass.length >= 1;
  }, [
    user?.uid,
    studentProfile?.uid,
    studentProfile?.fullName,
    studentProfile?.className,
    studentProfile?.gender,
    profileSaveRevision,
  ]);

  const hasProfileReady =
    hasSavedProfileSource && fullName.trim().length >= 2 && className.trim().length >= 1;

  // Anchor local fallback start timestamp when an active session begins (for Pass-the-Torch fuse)
  useEffect(() => {
    if (session?.status === 'active') {
      torchFallbackStartRef.current = Date.now();
    }
  }, [session?.sessionId, session?.status]);

  // Cleanup timers and camera on unmount
  useEffect(() => {
    return () => {
      if (countdownTimerRef.current) clearInterval(countdownTimerRef.current);
      if (autoAdvanceTimeoutRef.current) clearTimeout(autoAdvanceTimeoutRef.current);
      if (scanTimerRef.current) clearInterval(scanTimerRef.current);
      if (cameraStreamRef.current) {
        cameraStreamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  // Align local clock with server for countdowns / scheduled launches
  useEffect(() => {
    void syncServerClockOffset();
  }, []);

  // Clear stale fatal errors when the signed-in account changes or becomes verified
  useEffect(() => {
    setFatalRenderError(null);
  }, [user?.uid, user?.emailVerified]);

  // 1) Load & subscribe ONLY to the liveSessions/{sessionId} doc (after Google auth is ready)
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified || !sessionId) {
      setSession(null);
      setIsLoadingSession(false);
      return;
    }

    let isCancelled = false;
    setIsLoadingSession(true);
    setSessionError('');

    const sessionRef = doc(db, 'liveSessions', sessionId);
    const sessionPath = `liveSessions/${sessionId}`;
    let unsubSession: (() => void) | null = null;

    getDoc(sessionRef)
      .then((initialSnap) => {
        if (isCancelled) return;
        if (!initialSnap.exists()) {
          setSessionError('لم يتم العثور على قاعة بهذا الرمز. تأكد من الرمز أو اطلب مسح رمز QR من جديد.');
          setSession(null);
          setIsLoadingSession(false);
          return;
        }

        const loaded = initialSnap.data() as LiveSession;
        sessionStatusRef.current = loaded.status;
        setSession(loaded);
        if (loaded.className) {
          setClassName((prev) => prev || loaded.className);
        }
        setIsLoadingSession(false);

        unsubSession = onSnapshot(
          sessionRef,
          (snap) => {
            if (snap.exists()) {
              const nextSession = snap.data() as LiveSession;
              sessionStatusRef.current = nextSession.status;
              setSession(nextSession);
            } else {
              sessionStatusRef.current = undefined;
              setSessionError('تم إغلاق هذه المسابقة من طرف المشرف.');
              setSession(null);
            }
          },
          (error) => {
            try {
              handleFirestoreError(error, OperationType.GET, sessionPath);
            } catch (err) {
              const msg = err instanceof Error ? err.message : String(err);
              if (msg.includes('Missing or insufficient permissions') || msg.includes('permission-denied')) {
                setFatalRenderError(err instanceof Error ? err : new Error(msg));
              } else {
                setSessionError('انقطع الاتصال بقاعة المسابقة. اضغط إعادة المحاولة.');
              }
            }
          }
        );
      })
      .catch((error) => {
        if (!isCancelled) {
          setIsLoadingSession(false);
          try {
            handleFirestoreError(error, OperationType.GET, sessionPath);
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            if (msg.includes('Missing or insufficient permissions') || msg.includes('permission-denied')) {
              setFatalRenderError(err instanceof Error ? err : new Error(msg));
            } else {
              setSessionError('تعذر الاتصال بقاعدة البيانات للوصول إلى القاعة. تأكد من الإنترنت وأعد المحاولة.');
            }
          }
        }
      });

    return () => {
      isCancelled = true;
      if (unsubSession) unsubSession();
    };
  }, [authReady, user?.uid, user?.emailVerified, sessionId, reloadNonce]);

  // 2) Subscribe ONLY to this student's own participant document (uid-bound, O(1) reads)
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified || !sessionId || !participantId) {
      setRemoteParticipant(null);
      return;
    }

    let hasSyncedRemote = false;
    const participantPath = `liveSessions/${sessionId}/participants/${participantId}`;
    const unsubSelf = onSnapshot(
      doc(db, 'liveSessions', sessionId, 'participants', participantId),
      (snap) => {
        if (snap.exists()) {
          hasSyncedRemote = true;
          setRemoteParticipant(snap.data() as SessionParticipant);
        } else {
          setRemoteParticipant(null);
          if (hasSyncedRemote || !optimisticParticipantRef.current) {
            clearLocalProgress(sessionId, participantId);
            setOptimisticParticipant(null);
          }
        }
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.GET, participantPath);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          if (msg.includes('Missing or insufficient permissions') || msg.includes('permission-denied')) {
            setFatalRenderError(err instanceof Error ? err : new Error(msg));
          }
        }
      }
    );

    return () => unsubSelf();
  }, [authReady, user?.uid, user?.emailVerified, sessionId, participantId]);

  // Keep supervisor-added bots answering even when teacher switches into Student Preview
  useEffect(() => {
    if (
      !isTeacherPreview ||
      !user ||
      !session ||
      session.status !== 'active' ||
      session.supervisorId !== user.uid
    ) {
      return;
    }

    const activeSid = session.sessionId;
    const latestSessionRef = { current: session };
    const participantsMapRef: Record<string, SessionParticipant[]> = {};
    const nextActionMap: Record<string, number> = {};
    const inFlightSet = new Set<string>();
    let lastSummaryMs = 0;

    const participantsQuery = query(
      collection(db, 'liveSessions', activeSid, 'participants'),
      where('sessionId', '==', activeSid)
    );

    const unsubPreviewBots = onSnapshot(
      participantsQuery,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as SessionParticipant);
        participantsMapRef[activeSid] = list;

        const hasBots = list.some((p) => isBotParticipantRecord(p));
        if (hasBots && Date.now() - lastSummaryMs >= 1400) {
          lastSummaryMs = Date.now();
          void publishCompactSessionSummary(db, activeSid, list).catch(() => {});
        }
      },
      () => {
        // Ignore if user does not own the room
      }
    );

    const intervalId = window.setInterval(() => {
      void runSupervisorBotTick({
        db,
        sessions: [latestSessionRef.current],
        participantsBySession: participantsMapRef,
        nextActionMsMap: nextActionMap,
        inFlightSet,
      });
    }, 1000);

    return () => {
      unsubPreviewBots();
      window.clearInterval(intervalId);
    };
  }, [isTeacherPreview, user?.uid, session?.sessionId, session?.status, session?.supervisorId]);

  const currentParticipant = useMemo(() => {
    const validRemote =
      remoteParticipant && remoteParticipant.participantId === participantId
        ? remoteParticipant
        : null;
    const validOpt =
      optimisticParticipant && optimisticParticipant.participantId === participantId
        ? optimisticParticipant
        : null;

    if (validOpt && validRemote) {
      const mergedTeamFields = {
        teamId: validRemote.teamId ?? validOpt.teamId,
        teamName: validRemote.teamName ?? validOpt.teamName,
        className: validRemote.className || validOpt.className,
      };
      if (validOpt.answeredCount > validRemote.answeredCount) {
        return { ...validOpt, ...mergedTeamFields };
      }
      if (
        validOpt.answeredCount === validRemote.answeredCount &&
        validOpt.finished &&
        !validRemote.finished
      ) {
        return { ...validOpt, ...mergedTeamFields };
      }
      return validRemote;
    }
    return validRemote || validOpt || null;
  }, [remoteParticipant, optimisticParticipant, participantId]);

  useEffect(() => {
    if (!remoteParticipant || remoteParticipant.participantId !== participantId) {
      prevRemoteTeamIdRef.current = undefined;
      return;
    }
    const nextTeamId = remoteParticipant.teamId;
    const prevTeamId = prevRemoteTeamIdRef.current;
    if (prevTeamId !== undefined && nextTeamId && prevTeamId !== nextTeamId && remoteParticipant.teamName) {
      onNotify(
        isClassBattleSession(session)
          ? `قام المشرف بتحويلك إلى القسم: ${remoteParticipant.teamName}`
          : `قام المشرف بنقلك إلى: ${remoteParticipant.teamName}`
      );
    }
    prevRemoteTeamIdRef.current = nextTeamId;
  }, [remoteParticipant?.participantId, remoteParticipant?.teamId, remoteParticipant?.teamName, participantId, session?.gameMode]);

  // Freeze deterministic team seat offset for Tug-of-War multiplayer:
  // - Members of the SAME team get different seat offsets (0, 1, 2...) -> different questions at the same time
  // - Opposing teams' seat #k members share seat offset k -> matched/similar questions at the same time
  const [tugSeatOffset, setTugSeatOffset] = useState<number | null>(null);

  useEffect(() => {
    setTugSeatOffset(null);
  }, [session?.sessionId, currentParticipant?.participantId]);

  useEffect(() => {
    if (
      !session ||
      !isTwoTeamArenaMode(session.gameMode) ||
      session.status !== 'active' ||
      !currentParticipant ||
      tugSeatOffset !== null
    ) {
      return;
    }

    const storageKey = `tug_seat_${session.sessionId}_${currentParticipant.participantId}`;
    let resolved: number | null = null;
    try {
      const saved = sessionStorage.getItem(storageKey);
      if (saved !== null) {
        const parsed = parseInt(saved, 10);
        if (!Number.isNaN(parsed) && parsed >= 0) {
          resolved = parsed;
        }
      }
    } catch {
      // ignore sessionStorage restrictions
    }

    if (resolved === null) {
      resolved = getTugOfWarSeatOffset(
        session.sessionId,
        currentParticipant.participantId,
        currentParticipant.teamId,
        summaryLeaderboard?.rankings,
        session.questions.length
      );
      try {
        sessionStorage.setItem(storageKey, String(resolved));
      } catch {
        // ignore sessionStorage restrictions
      }
    }

    setTugSeatOffset(resolved);
  }, [
    session?.sessionId,
    session?.gameMode,
    session?.status,
    session?.questions?.length,
    currentParticipant?.participantId,
    currentParticipant?.teamId,
    summaryLeaderboard?.rankings,
    tugSeatOffset,
  ]);

  // Knockout Wheel derived duel state (zero-conflict delta scoring relative to round base snapshot)
  const knockoutMyUid = currentParticipant?.uid || currentParticipant?.participantId || user?.uid || '';
  const knockoutMyMatch = useMemo(() => {
    if (!knockoutTournament || !knockoutMyUid) return null;
    return (
      knockoutTournament.matches.find(
        (m) => m.p1.uid === knockoutMyUid || m.p2?.uid === knockoutMyUid
      ) || null
    );
  }, [knockoutTournament, knockoutMyUid]);

  const knockoutAmP1 = knockoutMyMatch?.p1.uid === knockoutMyUid;
  const knockoutMyBaseAnswered = knockoutMyMatch
    ? knockoutAmP1
      ? knockoutMyMatch.p1BaseAnswered
      : knockoutMyMatch.p2BaseAnswered
    : 0;
  const knockoutMyBaseScore = knockoutMyMatch
    ? knockoutAmP1
      ? knockoutMyMatch.p1BaseScore
      : knockoutMyMatch.p2BaseScore
    : 0;
  const knockoutRoundAnswered =
    currentParticipant && knockoutMyMatch
      ? Math.max(0, currentParticipant.answeredCount - knockoutMyBaseAnswered)
      : 0;
  const knockoutRoundScore =
    currentParticipant && knockoutMyMatch
      ? Math.max(0, currentParticipant.score - knockoutMyBaseScore)
      : 0;
  const knockoutActiveStep = knockoutTournament?.currentQuestionStep ?? 0;
  const knockoutCurrentStepKey = knockoutTournament
    ? `${knockoutTournament.roundNumber}:${knockoutActiveStep}`
    : '';
  const hasAnsweredCurrentKnockoutStep =
    (!!knockoutCurrentStepKey && answeredKnockoutSteps.includes(knockoutCurrentStepKey)) ||
    knockoutRoundAnswered >= knockoutActiveStep + 1;
  const isActivelyDuelingKnockout =
    session?.gameMode === 'knockout_wheel' &&
    session.status === 'active' &&
    !!currentParticipant &&
    !currentParticipant.finished &&
    knockoutTournament?.phase === 'dueling' &&
    !!knockoutMyMatch &&
    !knockoutMyMatch.isBye &&
    !knockoutMyMatch.winnerUid &&
    knockoutActiveStep < knockoutTournament.questionsPerDuel &&
    !hasAnsweredCurrentKnockoutStep;

  const resolveQuestionIndex = (stepIndex: number): number => {
    if (!session) return stepIndex;
    const qLen = Math.max(1, session.questions.length);
    if (session.gameMode === 'knockout_wheel') {
      if (knockoutTournament) {
        return (knockoutTournament.questionStartIndex + knockoutActiveStep) % qLen;
      }
      return stepIndex % qLen;
    }
    if (!isTwoTeamArenaMode(session.gameMode)) return stepIndex;
    const offset =
      tugSeatOffset !== null
        ? tugSeatOffset
        : getTugOfWarSeatOffset(
            session.sessionId,
            currentParticipant?.participantId || user?.uid || 'student',
            currentParticipant?.teamId,
            summaryLeaderboard?.rankings,
            session.questions.length
          );
    return getMappedTugQuestionIndex(stepIndex, session.questions.length, offset);
  };

  // Flush any buffered local answers if the student hides/closes tab mid-batch while quiz is active
  useEffect(() => {
    if (!session || session.status !== 'active' || !optimisticParticipant || !remoteParticipant) {
      return;
    }
    if (optimisticParticipant.answeredCount <= remoteParticipant.answeredCount) {
      return;
    }

    const flushPending = () => {
      if (document.visibilityState === 'hidden' && sessionStatusRef.current === 'active') {
        const payloads = buildCappedParticipantSyncPayloads(
          remoteParticipantRef.current,
          optimisticParticipant,
          session
        );
        if (payloads.length === 0) return;
        updateDoc(
          doc(db, 'liveSessions', session.sessionId, 'participants', optimisticParticipant.participantId),
          payloads[0]
        ).catch(() => {});
      }
    };

    document.addEventListener('visibilitychange', flushPending);
    return () => document.removeEventListener('visibilitychange', flushPending);
  }, [session?.sessionId, session?.status, session?.gameMode, session?.maxLives, optimisticParticipant, remoteParticipant]);

  // 3) Subscribe to compact summary/leaderboard doc in waiting room, after finishing, or live during Tug of War
  useEffect(() => {
    const needsSummary =
      authReady &&
      !!user &&
      user.emailVerified &&
      !!sessionId &&
      !!session &&
      !!currentParticipant &&
      (session.status === 'waiting' ||
        currentParticipant.finished ||
        session.status === 'finished' ||
        isClassBattleSession(session) ||
        isTwoTeamArenaMode(session.gameMode) ||
        session.gameMode === 'point_heist' ||
        session.gameMode === 'boss_raid' ||
        session.gameMode === 'speed_duel' ||
        session.gameMode === 'territory_grid' ||
        session.gameMode === 'relay_chain');

    if (!needsSummary) return;

    const summaryPath = `liveSessions/${sessionId}/summary/leaderboard`;
    const unsubSummary = onSnapshot(
      doc(db, 'liveSessions', sessionId, 'summary', 'leaderboard'),
      (snap) => {
        if (snap.exists()) {
          setSummaryLeaderboard(snap.data() as SessionLeaderboardSummary);
        } else {
          setSummaryLeaderboard(null);
        }
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.GET, summaryPath);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          if (msg.includes('Missing or insufficient permissions') || msg.includes('permission-denied')) {
            setFatalRenderError(err instanceof Error ? err : new Error(msg));
          }
        }
      }
    );

    return () => unsubSummary();
  }, [
    authReady,
    user?.uid,
    user?.emailVerified,
    sessionId,
    session?.status,
    session?.gameMode,
    currentParticipant?.participantId,
    currentParticipant?.finished,
  ]);

  // 3b) Subscribe to Knockout Wheel Tournament doc (/liveSessions/{sessionId}/summary/tournament)
  useEffect(() => {
    if (
      !authReady ||
      !user ||
      !user.emailVerified ||
      !sessionId ||
      !session ||
      session.gameMode !== 'knockout_wheel'
    ) {
      setKnockoutTournament(null);
      return;
    }

    const unsubTournament = onSnapshot(
      doc(db, 'liveSessions', sessionId, 'summary', 'tournament'),
      (snap) => {
        if (snap.exists()) {
          setKnockoutTournament(snap.data() as KnockoutTournamentState);
        } else {
          setKnockoutTournament(null);
        }
      },
      () => {
        // Ignore transient or not-yet-created tournament doc errors
      }
    );

    return () => unsubTournament();
  }, [authReady, user?.uid, user?.emailVerified, sessionId, session?.gameMode]);

  // 3b-2) Subscribe to Challenge Arena summary (/liveSessions/{sessionId}/summary/arena)
  useEffect(() => {
    if (
      !authReady ||
      !user ||
      !user.emailVerified ||
      !sessionId ||
      !session ||
      !isNewChallengeMode(session.gameMode) ||
      session.gameMode === 'spot_bug'
    ) {
      setArenaSummary(null);
      return;
    }

    const unsubArena = onSnapshot(
      doc(db, 'liveSessions', sessionId, 'summary', 'arena'),
      (snap) => {
        setArenaSummary(snap.exists() ? (snap.data() as ChallengeArenaSummary) : null);
      },
      () => {
        // Ignore transient errors before host publishes initial arena doc
      }
    );
    return () => unsubArena();
  }, [authReady, user?.uid, user?.emailVerified, sessionId, session?.gameMode]);

  // 3b-3) Subscribe to Instant Rematch summary (/liveSessions/{sessionId}/summary/rematch)
  useEffect(() => {
    if (
      !authReady ||
      !user ||
      !user.emailVerified ||
      !sessionId ||
      !session ||
      (session.status !== 'finished' && !currentParticipant?.finished)
    ) {
      setRematchSummary(null);
      return;
    }

    const unsubRematch = onSnapshot(
      doc(db, 'liveSessions', sessionId, 'summary', 'rematch'),
      (snap) => {
        setRematchSummary(snap.exists() ? (snap.data() as RematchSummary) : null);
      },
      () => {}
    );
    return () => unsubRematch();
  }, [
    authReady,
    user?.uid,
    user?.emailVerified,
    sessionId,
    session?.status,
    currentParticipant?.finished,
  ]);

  // 3b-4) Speed Duel chess clock real-time tick for the active student
  const myDuelPair = useMemo(() => {
    if (!session || session.gameMode !== 'speed_duel' || !currentParticipant) return null;
    const fromArena = (arenaSummary?.duelPairs || []).find(
      (p) => p.p1Uid === currentParticipant.participantId || p.p2Uid === currentParticipant.participantId
    );
    if (fromArena) return fromArena;
    return buildAndFoldSpeedDuelPairs([currentParticipant], [], session.duelClockSeconds || 60)[0] || null;
  }, [session?.gameMode, session?.duelClockSeconds, arenaSummary?.duelPairs, currentParticipant]);

  useEffect(() => {
    if (!session || session.gameMode !== 'speed_duel') return;
    const defaultMs = Math.max(20, Math.min(180, session.duelClockSeconds || 60)) * 1000;
    setDuelClockMs(defaultMs);
  }, [session?.sessionId, session?.gameMode, session?.duelClockSeconds]);

  useEffect(() => {
    if (
      !session ||
      session.gameMode !== 'speed_duel' ||
      session.status !== 'active' ||
      !currentParticipant ||
      currentParticipant.finished ||
      selectedOption !== null
    ) {
      return;
    }
    const isMyTurn =
      !myDuelPair ||
      myDuelPair.activeTurnUid === currentParticipant.participantId ||
      myDuelPair.p2Uid === '__duel_clock_bot__';
    if (!isMyTurn) return;

    const timer = window.setInterval(() => {
      setDuelClockMs((prev) => Math.max(0, prev - 250));
    }, 250);
    return () => window.clearInterval(timer);
  }, [
    session?.gameMode,
    session?.status,
    currentParticipant?.participantId,
    currentParticipant?.finished,
    selectedOption,
    myDuelPair?.activeTurnUid,
    myDuelPair?.p2Uid,
  ]);

  // 3c) Subscribe to this student's permanent achievement badges (Gold/Silver stars)
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) {
      setMyAchievement(null);
      return;
    }
    const unsubAch = onSnapshot(
      doc(db, 'studentAchievements', user.uid),
      (snap) => {
        if (snap.exists()) {
          setMyAchievement(snap.data() as StudentAchievement);
        } else {
          setMyAchievement(null);
        }
      },
      () => {}
    );
    return () => unsubAch();
  }, [authReady, user?.uid, user?.emailVerified]);

  // 3d) Live presence update while student is inside a challenge room
  useEffect(() => {
    if (
      isTeacherPreview ||
      !authReady ||
      !user ||
      !user.emailVerified ||
      !user.email ||
      !session ||
      !currentParticipant
    ) {
      return;
    }
    let stopped = false;

    const pushPresence = async () => {
      if (stopped) return;
      try {
        const identity = await getStudentDeviceIdentity();
        if (stopped) return;
        await setDoc(doc(db, 'studentPresence', user.uid), {
          uid: user.uid,
          email: user.email,
          fullName: currentParticipant.fullName.slice(0, 80),
          level: session.level,
          className: currentParticipant.className.slice(0, 60),
          gender: currentParticipant.gender === 'female' ? 'female' : 'male',
          deviceId: identity.deviceId,
          deviceLabel: identity.deviceLabel.slice(0, 120),
          platform: identity.platform,
          isOnline: true,
          currentView: 'live_quiz',
          currentSessionId: session.sessionId.slice(0, 64),
          lastSeenAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch {
        // non-fatal
      }
    };

    void pushPresence();
    const timer = setInterval(() => {
      if (document.visibilityState !== 'hidden') {
        void pushPresence();
      }
    }, 60_000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [
    isTeacherPreview,
    authReady,
    user?.uid,
    user?.email,
    user?.emailVerified,
    session?.sessionId,
    session?.level,
    currentParticipant?.participantId,
  ]);

  // Sync countdown timer across students when supervisor presses Start
  useEffect(() => {
    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }

    if (!session || session.status !== 'countdown') return;

    const totalSec = session.countdownSeconds || 5;
    setCountdownRemaining(totalSec);
    const startMs = session.countdownStartedAt
      ? extractFirestoreMillis(session.countdownStartedAt, getServerNowMs())
      : getServerNowMs();

    const tickCountdown = () => {
      const elapsedSec = Math.max(0, Math.floor((getServerNowMs() - startMs) / 1000));
      const rem = Math.max(0, totalSec - elapsedSec);
      setCountdownRemaining(rem);
      if (rem === 0 && countdownTimerRef.current) {
        clearInterval(countdownTimerRef.current);
        countdownTimerRef.current = null;
      }
    };
    tickCountdown();
    countdownTimerRef.current = setInterval(tickCountdown, 200);

    return () => {
      if (countdownTimerRef.current) clearInterval(countdownTimerRef.current);
    };
  }, [session?.status, session?.countdownSeconds, session?.countdownStartedAt]);

  // Sync automatic launch countdown in Waiting Room when set by supervisor
  useEffect(() => {
    if (!session || session.status !== 'waiting' || !session.autoLaunchAtMs || session.autoLaunchAtMs <= 0) {
      setAutoLaunchRemainingSec(null);
      return;
    }

    const tick = () => {
      const rem = Math.max(0, Math.ceil((session.autoLaunchAtMs! - getServerNowMs()) / 1000));
      setAutoLaunchRemainingSec(rem);
    };

    tick();
    const t = setInterval(tick, 250);
    return () => clearInterval(t);
  }, [session?.status, session?.autoLaunchAtMs]);

  // Reset per-question timer & per-question modifiers whenever question index changes while active
  useEffect(() => {
    if (
      !session ||
      session.status !== 'active' ||
      !currentParticipant ||
      currentParticipant.finished ||
      (session.gameMode === 'knockout_wheel' && !isActivelyDuelingKnockout)
    ) {
      return;
    }
    const budgetIdx =
      session.gameMode === 'knockout_wheel'
        ? knockoutActiveStep
        : currentParticipant.currentIndex;
    const budget = getSessionQuestionTimeBudget(session, budgetIdx);
    let initialTimerSec = budget.durationSeconds;
    if (
      session.gameMode === 'knockout_wheel' &&
      knockoutTournament?.questionOpenedAtMs &&
      knockoutTournament.questionOpenedAtMs > 0
    ) {
      const elapsedSinceOpen = getServerNowMs() - knockoutTournament.questionOpenedAtMs;
      if (elapsedSinceOpen >= 2000) {
        initialTimerSec = Math.max(
          2,
          Math.min(
            budget.durationSeconds,
            Math.ceil((budget.durationSeconds * 1000 - elapsedSinceOpen) / 1000)
          )
        );
      }
    }
    setSelectedOption(null);
    setRevealedSolution(null);
    setIsVerifyingAnswer(false);
    setLastAnswerCorrect(false);
    setHiddenOptions([]);
    setAudiencePoll(null);
    setWheelSecondChanceUsed(false);
    setWheelModifier(null);
    setQuestionTimer(initialTimerSec);
    questionStartMsRef.current = Date.now();
  }, [
    session?.status,
    session?.gameMode,
    session?.questionDurationSeconds,
    session?.speedChallenge,
    session?.speedMinDurationSeconds,
    session?.questions?.length,
    currentParticipant?.currentIndex,
    currentParticipant?.finished,
    isActivelyDuelingKnockout,
    knockoutTournament?.roundNumber,
    knockoutActiveStep,
    knockoutTournament?.questionOpenedAtMs,
  ]);

  // Per-question countdown tick (paused while waiting for Surprise Wheel spin, Knockout non-duel phase, or answer verification/submission)
  useEffect(() => {
    if (
      !session ||
      session.status !== 'active' ||
      !currentParticipant ||
      currentParticipant.finished ||
      selectedOption !== null ||
      isVerifyingAnswer ||
      isSubmittingAnswer ||
      showHeistVaultModal ||
      (session.gameMode === 'surprise_wheel' && !wheelModifier) ||
      (session.gameMode === 'knockout_wheel' && !isActivelyDuelingKnockout)
    ) {
      return;
    }

    if (questionTimer <= 0) {
      submitQuestionAnswer(-1, false);
      return;
    }

    const t = setTimeout(() => setQuestionTimer((sec) => sec - 1), 1000);
    return () => clearTimeout(t);
  }, [
    questionTimer,
    session?.status,
    session?.gameMode,
    wheelModifier,
    showHeistVaultModal,
    isActivelyDuelingKnockout,
    currentParticipant?.finished,
    selectedOption,
    isVerifyingAnswer,
    isSubmittingAnswer,
  ]);

  const rankingsList = summaryLeaderboard?.rankings ?? [];

  const filteredRankings = useMemo(() => {
    const q = leaderboardSearch.trim().toLowerCase();
    if (!q) return rankingsList;
    return rankingsList.filter(
      (r) => r.n.toLowerCase().includes(q) || r.c.toLowerCase().includes(q)
    );
  }, [rankingsList, leaderboardSearch]);

  const myRank = useMemo(() => {
    if (!currentParticipant || rankingsList.length === 0) return 0;
    const idx = rankingsList.findIndex((p) => p.id === currentParticipant.participantId);
    return idx >= 0 ? idx + 1 : 0;
  }, [rankingsList, currentParticipant]);

  const teamStandings = useMemo(() => {
    if (
      !session ||
      !isTeamBasedLiveMode(session.gameMode) ||
      (rankingsList.length === 0 && session.gameMode !== 'class_battle')
    ) {
      return [];
    }
    return computeTeamStandings(
      rankingsList.map((r) => ({
        id: r.id,
        fullName: r.n,
        className: r.c,
        score: r.s,
        correctCount: r.k,
        answeredCount: r.a,
        totalTimeMs: r.t,
        finished: r.f,
        teamId: r.tid,
        teamName: r.tm,
        gender: r.g === 'f' ? ('female' as const) : r.g === 'm' ? ('male' as const) : undefined,
        livesLeft: r.lv,
        eliminated: r.el,
      })),
      session.questions.length,
      session.gameMode === 'class_battle' ? session.battleClasses : undefined
    );
  }, [session?.gameMode, session?.questions.length, session?.battleClasses, rankingsList]);

  const survivalStats = useMemo(() => {
    const total = Math.max(rankingsList.length, summaryLeaderboard?.totalCount ?? 0);
    const eliminatedCount = rankingsList.filter((r) => r.el || r.lv === 0).length;
    const survivorsCount = Math.max(0, total - eliminatedCount);
    return { total, survivorsCount, eliminatedCount };
  }, [rankingsList, summaryLeaderboard?.totalCount]);

  const startCameraScanner = async () => {
    if (!supportsCameraQrScan) {
      onNotify('المتصفح الحالي لا يدعم مسح QR داخل التطبيق، استخدم كاميرا الهاتف أو أدخل الرمز يدوياً.', 'error');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      cameraStreamRef.current = stream;
      setIsScanningQr(true);

      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 60);

      const DetectorCtor = (
        window as unknown as {
          BarcodeDetector: new (opts?: { formats?: string[] }) => {
            detect: (src: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
          };
        }
      ).BarcodeDetector;
      const detector = new DetectorCtor({ formats: ['qr_code'] });

      scanTimerRef.current = setInterval(async () => {
        if (!videoRef.current || videoRef.current.readyState < 2) return;
        try {
          const codes = await detector.detect(videoRef.current);
          const firstRaw = codes[0]?.rawValue;
          if (firstRaw) {
            const examCode = extractOnlineExamCode(firstRaw);
            if (examCode && onSwitchToOnlineExam) {
              stopCameraScanner();
              onSwitchToOnlineExam(examCode);
              onNotify(`تم مسح رمز الاختبار بنجاح: ${examCode}`);
              return;
            }
            const extracted = extractRoomCode(firstRaw);
            if (extracted.length >= 4) {
              stopCameraScanner();
              setRoomInput(extracted);
              setSessionError('');
              setSessionId(extracted);
              setReloadNonce((n) => n + 1);
              onNotify(`تم مسح الرمز بنجاح: ${extracted}`);
            }
          }
        } catch {
          // ignore transient detection frame errors
        }
      }, 300);
    } catch {
      stopCameraScanner();
      onNotify('تعذر تشغيل الكاميرا. تأكد من منح الإذن أو أدخل الرمز يدوياً.', 'error');
    }
  };

  const handleLookupRoom = (e: React.FormEvent) => {
    e.preventDefault();
    const examCode = extractOnlineExamCode(roomInput);
    if (examCode && onSwitchToOnlineExam) {
      onSwitchToOnlineExam(examCode);
      return;
    }
    const cleaned = extractRoomCode(roomInput);
    if (cleaned.length < 4) {
      onNotify('الرجاء إدخال رمز جلسة أو اختبار صحيح (4 أحرف على الأقل)', 'error');
      return;
    }
    setRoomInput(cleaned);
    setSessionError('');
    setSessionId(cleaned);
    setReloadNonce((n) => n + 1);
  };

  const handleStudentGoogleSignIn = async () => {
    setIsSigningIn(true);
    setAuthErrorNote('');
    try {
      await signInStudentWithGoogle();
      onNotify('تم تسجيل الدخول بحساب Google بنجاح');
    } catch (error) {
      const code =
        error && typeof error === 'object' && 'code' in error
          ? String((error as { code?: unknown }).code)
          : '';
      if (code === 'auth/popup-blocked') {
        const msg = 'المتصفح منع النافذة المنبثقة. افتح الرابط في Chrome أو Safari ثم أعد المحاولة.';
        setAuthErrorNote(msg);
        onNotify(msg, 'error');
      } else if (code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : '';
        const msg = `هذا النطاق (${host}) غير مضاف بعد في النطاقات المصرّح بها لتسجيل دخول Google.`;
        setAuthErrorNote(msg);
        onNotify(msg, 'error');
      } else if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        const msg =
          'تعذر إتمام الدخول هنا. إذا فتحت الرابط من تطبيق مسح QR أو واتساب، انسخ الرابط وافتحه في متصفح Chrome أو Safari.';
        setAuthErrorNote(msg);
        onNotify(msg, 'error');
      }
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleCopyCurrentPageLink = async () => {
    if (typeof window === 'undefined') return;
    try {
      await navigator.clipboard.writeText(window.location.href);
      onNotify('تم نسخ الرابط! الصقه الآن في متصفح Chrome أو Safari');
    } catch {
      onNotify('انسخ الرابط من شريط العنوان أعلى المتصفح وافتحه في Chrome أو Safari.', 'error');
    }
  };

  const handleStudentSignOut = async () => {
    try {
      await signOutStudent();
      onNotify('تم تسجيل الخروج من الحساب');
    } catch {
      onNotify('تعذر تسجيل الخروج حالياً.', 'error');
    }
  };

  const persistUpdatedProfileSettings = async (
    uid: string,
    email: string,
    cleanName: string,
    cleanClass: string,
    genderValue: 'male' | 'female' | ''
  ) => {
    saveStudentProfile(uid, cleanName, cleanClass, genderValue);
    try {
      const rawPortal = localStorage.getItem(STUDENT_PROFILE_STORAGE_KEY);
      let existingPortal: Partial<StudentProfile> | null = null;
      if (rawPortal) {
        const parsed = JSON.parse(rawPortal) as Partial<StudentProfile>;
        if (parsed && parsed.uid === uid) {
          existingPortal = parsed;
        }
      }
      const fallbackLevel = existingPortal?.level || studentProfile?.level || session?.level;
      const fallbackGender =
        genderValue === 'male' || genderValue === 'female'
          ? genderValue
          : existingPortal?.gender || studentProfile?.gender;
      if (fallbackLevel) {
        localStorage.setItem(
          STUDENT_PROFILE_STORAGE_KEY,
          JSON.stringify({
            uid,
            email: existingPortal?.email || studentProfile?.email || email,
            fullName: cleanName,
            level: fallbackLevel,
            className: cleanClass,
            ...(fallbackGender === 'male' || fallbackGender === 'female'
              ? { gender: fallbackGender }
              : {}),
          })
        );
      }
    } catch {
      // ignore storage errors
    }

    if (user?.emailVerified) {
      try {
        const profileRef = doc(db, 'studentProfiles', uid);
        const snap = await getDoc(profileRef);
        if (snap.exists()) {
          const updatePayload: Record<string, unknown> = {
            fullName: cleanName,
            className: cleanClass,
            updatedAt: serverTimestamp(),
          };
          if (genderValue === 'male' || genderValue === 'female') {
            updatePayload.gender = genderValue;
          }
          await updateDoc(profileRef, updatePayload);
        } else if (
          (genderValue === 'male' || genderValue === 'female') &&
          session?.level
        ) {
          await setDoc(profileRef, {
            uid,
            email,
            fullName: cleanName,
            level: session.level,
            className: cleanClass,
            gender: genderValue,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch {
        // non-blocking: local profile is updated and session join still succeeds
      }
    }
    setProfileSaveRevision((r) => r + 1);
  };

  const submitJoinSession = async (persistProfileUpdates: boolean) => {
    if (!session || !user) return;

    const cleanNameRaw = fullName.trim().slice(0, 80);
    let cleanClass = className.trim().slice(0, 60);
    const cleanEmail = (user.email || '').trim().slice(0, 200);

    if (!cleanEmail) {
      onNotify('تعذر التحقق من البريد الإلكتروني للحساب. أعد تسجيل الدخول بحساب Google.', 'error');
      return;
    }

    let chosenBattleClass: { id: string; name: string } | null = null;
    if (session.gameMode === 'class_battle') {
      const battleClasses = getBattleClassesConfig(session);
      const matched = battleClasses.find((c) => c.id === selectedBattleClassId);
      if (!matched) {
        onNotify('الرجاء اختيار القسم الخاص بك قبل الدخول.', 'error');
        return;
      }
      chosenBattleClass = { id: matched.id, name: matched.name };
      cleanClass = matched.name.trim().slice(0, 60);
    }

    const strictCheck = validateStrictStudentIdentity({
      fullName: cleanNameRaw,
      className: cleanClass,
      gender: selectedGender,
    });
    if (strictCheck.ok === false) {
      onNotify(strictCheck.error, 'error');
      setIsEditingJoinDetails(true);
      return;
    }
    const cleanName = strictCheck.fullName;
    cleanClass = strictCheck.className;
    const validatedGender = strictCheck.gender;

    if (session.status !== 'waiting' && session.status !== 'countdown') {
      onNotify('عذراً، لقد بدأت المسابقة أو انتهت بالفعل لهذه الجلسة.', 'error');
      return;
    }

    let tugChosenTeam: { id: string; name: string } | null = null;
    if (isTwoTeamArenaMode(session.gameMode)) {
      const tugCfg = getTugTeamsConfig(session);
      if (tugCfg.mode === 'gender_battle') {
        tugChosenTeam = validatedGender === 'male' ? tugCfg.teamA : tugCfg.teamB;
      } else {
        if (selectedTugTeamId === tugCfg.teamA.id) {
          tugChosenTeam = tugCfg.teamA;
        } else if (selectedTugTeamId === tugCfg.teamB.id) {
          tugChosenTeam = tugCfg.teamB;
        } else {
          onNotify('الرجاء اختيار الفريق الذي ستلعب معه قبل الدخول.', 'error');
          return;
        }
      }
    }

    setIsJoining(true);
    const pid = user.uid;
    const path = `liveSessions/${session.sessionId}/participants/${pid}`;
    const deviceIdentity = await getStudentDeviceIdentity().catch(() => null);

    const initialParticipant: SessionParticipant = {
      participantId: pid,
      uid: user.uid,
      email: cleanEmail,
      ...(deviceIdentity?.deviceId ? { deviceId: deviceIdentity.deviceId } : {}),
      sessionId: session.sessionId,
      fullName: cleanName,
      className: cleanClass,
      gender: validatedGender,
      score: 0,
      correctCount: 0,
      answeredCount: 0,
      currentIndex: 0,
      totalTimeMs: 0,
      finished: false,
    };

    if (session.gameMode === 'class_battle' && chosenBattleClass) {
      initialParticipant.teamId = chosenBattleClass.id.slice(0, 64);
      initialParticipant.teamName = chosenBattleClass.name.slice(0, 60);
      initialParticipant.className = chosenBattleClass.name.slice(0, 60);
    } else if (
      isTwoTeamArenaMode(session.gameMode) &&
      tugChosenTeam &&
      (selectedGender === 'male' || selectedGender === 'female')
    ) {
      initialParticipant.gender = selectedGender;
      initialParticipant.teamId = tugChosenTeam.id.slice(0, 64);
      initialParticipant.teamName = tugChosenTeam.name.slice(0, 60);
    } else if (isTeamBasedLiveMode(session.gameMode)) {
      const assigned = assignParticipantTeam(
        user.uid,
        cleanClass,
        session.teamAssignment || 'auto',
        session.teamCount || 3
      );
      initialParticipant.teamId = assigned.teamId;
      initialParticipant.teamName = assigned.teamName;
    } else if (session.gameMode === 'survival') {
      initialParticipant.livesLeft = Math.min(5, Math.max(1, session.maxLives || 3));
      initialParticipant.eliminated = false;
    } else if (session.gameMode === 'millionaire' || session.gameMode === 'pass_torch') {
      initialParticipant.eliminated = false;
    }

    try {
      await setDoc(doc(db, 'liveSessions', session.sessionId, 'participants', pid), {
        ...initialParticipant,
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (persistProfileUpdates) {
        await persistUpdatedProfileSettings(
          user.uid,
          cleanEmail,
          cleanName,
          cleanClass,
          selectedGender
        );
      } else {
        saveStudentProfile(user.uid, cleanName, cleanClass, selectedGender);
        setProfileSaveRevision((r) => r + 1);
      }
      setOptimisticParticipant(initialParticipant);
      setIsEditingJoinDetails(false);
      if (session.gameMode === 'class_battle' && initialParticipant.teamName) {
        onNotify(`تم انضمامك إلى قسم ${initialParticipant.teamName}! انتظر بدء المشرف.`);
      } else if (initialParticipant.teamName) {
        onNotify(`تم انضمامك إلى ${initialParticipant.teamName}! انتظر بدء المشرف.`);
      } else {
        onNotify('تم دخولك إلى قاعة الانتظار بنجاح! انتظر بدء المشرف.');
      }
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.CREATE, path);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('Missing or insufficient permissions') || msg.includes('permission-denied')) {
          setFatalRenderError(err instanceof Error ? err : new Error(msg));
        } else {
          onNotify('تعذر تسجيل الدخول حالياً، تأكد من الاتصال وأعد المحاولة.', 'error');
        }
      }
    } finally {
      setIsJoining(false);
    }
  };

  const handleJoinSession = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitJoinSession(isEditingJoinDetails || !hasProfileReady);
  };

  const handleWheelModifierSelected = async (mod: LiveWheelModifier) => {
    if (!session || !currentParticipant) return;
    const budget = getSessionQuestionTimeBudget(session, currentParticipant.currentIndex);
    const currentQ = session.questions[resolveQuestionIndex(currentParticipant.currentIndex)];
    setWheelModifier(mod);

    if (mod.timeOverride) {
      setQuestionTimer(mod.timeOverride);
    } else if (mod.extraSeconds) {
      setQuestionTimer(budget.durationSeconds + mod.extraSeconds);
    } else {
      setQuestionTimer(budget.durationSeconds);
    }

    if (
      mod.autoFifty &&
      currentQ &&
      (!currentQ.type || currentQ.type === 'mcq') &&
      currentQ.options.length >= 4
    ) {
      if (currentQ.isSealed && currentQ.sealedAnswer) {
        try {
          const res = await requestSealedLifelineOnServer(
            user,
            session.sessionId,
            currentQ.id,
            currentQ.sealedAnswer,
            'fifty_fifty'
          );
          if (res.hiddenOptions) {
            setHiddenOptions(res.hiddenOptions);
          }
        } catch {
          // non-fatal
        }
      } else {
        const wrongIndices = currentQ.options
          .map((_, idx) => idx)
          .filter((idx) => idx !== currentQ.correctAnswer);
        const shuffled = [...wrongIndices].sort(() => Math.random() - 0.5);
        setHiddenOptions(shuffled.slice(0, 2));
      }
    }

    questionStartMsRef.current = Date.now();
  };

  const handleFinishEarly = async (eliminatedFlag: boolean, toastMsg: string) => {
    if (
      !session ||
      !currentParticipant ||
      currentParticipant.finished ||
      isFinishingEarly ||
      sessionStatusRef.current !== 'active'
    ) {
      return;
    }
    setIsFinishingEarly(true);
    if (autoAdvanceTimeoutRef.current) clearTimeout(autoAdvanceTimeoutRef.current);

    const updatedParticipant: SessionParticipant = {
      ...currentParticipant,
      finished: true,
      eliminated: eliminatedFlag,
    };

    saveLocalProgress(session.sessionId, currentParticipant.participantId, updatedParticipant);
    setOptimisticParticipant(updatedParticipant);

    const path = `liveSessions/${session.sessionId}/participants/${currentParticipant.participantId}`;
    const targetRef = doc(
      db,
      'liveSessions',
      session.sessionId,
      'participants',
      currentParticipant.participantId
    );

    const syncPayloads = buildCappedParticipantSyncPayloads(
      remoteParticipantRef.current,
      updatedParticipant,
      session
    );

    try {
      for (const payload of syncPayloads) {
        if (sessionStatusRef.current !== 'active') {
          return;
        }
        await updateDoc(targetRef, payload);
      }
      clearLocalProgress(session.sessionId, currentParticipant.participantId);
      onNotify(toastMsg, eliminatedFlag ? 'error' : 'success');
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.UPDATE, path);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('Missing or insufficient permissions') || msg.includes('permission-denied')) {
          if (sessionStatusRef.current === 'finished') {
            return;
          }
          const latestSessionSnap = await getDoc(doc(db, 'liveSessions', session.sessionId)).catch(
            () => null
          );
          if (latestSessionSnap?.exists() && latestSessionSnap.data()?.status === 'finished') {
            sessionStatusRef.current = 'finished';
            return;
          }
          setFatalRenderError(err instanceof Error ? err : new Error(msg));
        } else {
          onNotify(toastMsg, eliminatedFlag ? 'error' : 'success');
        }
      }
    } finally {
      setIsFinishingEarly(false);
    }
  };

  const handleUseMillionaire5050 = async () => {
    if (
      !session ||
      !currentParticipant ||
      millionaireUsed5050 ||
      selectedOption !== null ||
      isVerifyingAnswer
    ) {
      return;
    }
    const currentQ = session.questions[resolveQuestionIndex(currentParticipant.currentIndex)];
    if (!currentQ || (currentQ.type && currentQ.type !== 'mcq') || currentQ.options.length < 4) {
      onNotify('مساعدة 50:50 متاحة لأسئلة الاختيار من متعدد فقط.', 'error');
      return;
    }
    if (currentQ.isSealed && currentQ.sealedAnswer) {
      try {
        const res = await requestSealedLifelineOnServer(
          user,
          session.sessionId,
          currentQ.id,
          currentQ.sealedAnswer,
          'fifty_fifty'
        );
        if (res.hiddenOptions) {
          setHiddenOptions(res.hiddenOptions);
          setMillionaireUsed5050(true);
          onNotify('تم تفعيل 50:50 وحذف إجابتين خاطئتين!');
        }
      } catch (err) {
        onNotify(
          err instanceof Error ? err.message : 'تعذر تفعيل مساعدة 50:50 حالياً.',
          'error'
        );
      }
      return;
    }
    const wrongIndices = currentQ.options
      .map((_, idx) => idx)
      .filter((idx) => idx !== currentQ.correctAnswer);
    const toHide = [...wrongIndices].sort(() => Math.random() - 0.5).slice(0, 2);
    setHiddenOptions(toHide);
    setMillionaireUsed5050(true);
    onNotify('تم تفعيل 50:50 وحذف إجابتين خاطئتين!');
  };

  const handleUseMillionaireExtraTime = () => {
    if (
      !session ||
      !currentParticipant ||
      millionaireUsedExtraTime ||
      selectedOption !== null ||
      isVerifyingAnswer
    ) {
      return;
    }
    setQuestionTimer((t) => t + 15);
    setMillionaireUsedExtraTime(true);
    onNotify('تم إضافة +15 ثانية لوقتك في هذا السؤال!');
  };

  const handleUseMillionaireAudience = async () => {
    if (
      !session ||
      !currentParticipant ||
      millionaireUsedAudience ||
      selectedOption !== null ||
      isVerifyingAnswer
    ) {
      return;
    }
    const currentQ = session.questions[resolveQuestionIndex(currentParticipant.currentIndex)];
    if (!currentQ || (currentQ.type && currentQ.type !== 'mcq') || currentQ.options.length < 2) {
      onNotify('تصويت الجمهور متاح لأسئلة الاختيار من متعدد فقط.', 'error');
      return;
    }
    if (currentQ.isSealed && currentQ.sealedAnswer) {
      try {
        const res = await requestSealedLifelineOnServer(
          user,
          session.sessionId,
          currentQ.id,
          currentQ.sealedAnswer,
          'audience'
        );
        if (res.audienceVotes) {
          setAudiencePoll(res.audienceVotes);
          setMillionaireUsedAudience(true);
          onNotify('تم استطلاع رأي الجمهور!');
        }
      } catch (err) {
        onNotify(
          err instanceof Error ? err.message : 'تعذر استطلاع رأي الجمهور حالياً.',
          'error'
        );
      }
      return;
    }
    const visibleIndices = currentQ.options
      .map((_, idx) => idx)
      .filter((idx) => !hiddenOptions.includes(idx));
    const correctShare = 54 + Math.floor(Math.random() * 20);
    let remaining = 100 - correctShare;
    const wrongVisible = visibleIndices.filter((idx) => idx !== currentQ.correctAnswer);
    const poll = currentQ.options.map(() => 0);
    poll[currentQ.correctAnswer] = correctShare;
    wrongVisible.forEach((idx, pos) => {
      if (pos === wrongVisible.length - 1) {
        poll[idx] = Math.max(0, remaining);
      } else {
        const slice = Math.floor(Math.random() * (remaining + 1));
        poll[idx] = slice;
        remaining -= slice;
      }
    });
    setAudiencePoll(poll);
    setMillionaireUsedAudience(true);
    onNotify('تم استطلاع رأي الجمهور!');
  };

  const submitSealedQuestionAnswer = async (payload: SealedAnswerSubmissionPayload) => {
    if (
      !session ||
      !currentParticipant ||
      currentParticipant.finished ||
      selectedOption !== null ||
      isSubmittingAnswer ||
      isVerifyingAnswer
    ) {
      return;
    }

    const qIdx = currentParticipant.currentIndex;
    const currentQ = session.questions[resolveQuestionIndex(qIdx)];
    if (!currentQ) return;

    if (!currentQ.isSealed || !currentQ.sealedAnswer) {
      await submitQuestionAnswer(payload.selectedOption ?? 0);
      return;
    }

    setIsVerifyingAnswer(true);
    try {
      const result = await checkSealedAnswerOnServer(
        user,
        session.sessionId,
        currentQ.id,
        currentQ.sealedAnswer,
        payload
      );

      if (
        session.gameMode === 'surprise_wheel' &&
        !result.isCorrect &&
        wheelModifier?.secondChance &&
        !wheelSecondChanceUsed
      ) {
        setWheelSecondChanceUsed(true);
        if (
          typeof payload.selectedOption === 'number' &&
          payload.selectedOption >= 0 &&
          (!currentQ.type || currentQ.type === 'mcq')
        ) {
          const optIdx = payload.selectedOption;
          setHiddenOptions((prev) => (prev.includes(optIdx) ? prev : [...prev, optIdx]));
        }
        setQuestionResetNonce((n) => n + 1);
        onNotify('درع الفرصة الثانية أنقذك! جرّب إجابة أخرى الآن.');
        return;
      }

      setRevealedSolution(result.solution);
      await submitQuestionAnswer(
        payload.selectedOption ?? (result.isCorrect ? 1 : 0),
        result.isCorrect
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'تعذر التحقق من الإجابة حالياً.',
        'error'
      );
    } finally {
      setIsVerifyingAnswer(false);
    }
  };

  const emitChallengeMove = async (
    payload: Omit<
      {
        moveType: 'heist' | 'territory' | 'boss_hit' | 'duel_turn' | 'relay_step';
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
      },
      never
    >
  ) => {
    if (!session || !currentParticipant || !user || session.status !== 'active') return;
    const moveId = `mv_${user.uid.slice(0, 12)}_${Date.now().toString(36)}_${Math.random()
      .toString(36)
      .slice(2, 6)}`;
    try {
      await setDoc(doc(db, 'liveSessions', session.sessionId, 'challengeMoves', moveId), {
        moveId,
        sessionId: session.sessionId,
        uid: user.uid,
        playerName: (currentParticipant.fullName || 'متسابق').slice(0, 80),
        ...(currentParticipant.teamId ? { teamId: currentParticipant.teamId.slice(0, 64) } : {}),
        ...(currentParticipant.teamName
          ? { teamName: currentParticipant.teamName.slice(0, 60) }
          : {}),
        ...payload,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      console.warn('[LiveQuizStudent] Failed to record challenge move:', err);
    }
  };

  const submitQuestionAnswer = async (optionIndex: number, isCorrectOverride?: boolean) => {
    if (
      !session ||
      !currentParticipant ||
      currentParticipant.finished ||
      selectedOption !== null ||
      isSubmittingAnswer
    ) {
      return;
    }

    const qIdx = currentParticipant.currentIndex;
    const currentQ = session.questions[resolveQuestionIndex(qIdx)];
    if (!currentQ) return;

    const isCorrect =
      isCorrectOverride !== undefined
        ? isCorrectOverride
        : currentQ.isSealed
        ? false
        : optionIndex === currentQ.correctAnswer;

    // Surprise Wheel second-chance shield: intercept first wrong answer without advancing!
    if (
      session.gameMode === 'surprise_wheel' &&
      !isCorrect &&
      optionIndex !== -1 &&
      wheelModifier?.secondChance &&
      !wheelSecondChanceUsed
    ) {
      setWheelSecondChanceUsed(true);
      if (optionIndex >= 0 && (!currentQ.type || currentQ.type === 'mcq')) {
        setHiddenOptions((prev) => (prev.includes(optionIndex) ? prev : [...prev, optionIndex]));
      }
      setQuestionResetNonce((n) => n + 1);
      onNotify('درع الفرصة الثانية أنقذك! جرّب إجابة أخرى الآن.');
      return;
    }

    const budget = getSessionQuestionTimeBudget(
      session,
      session.gameMode === 'knockout_wheel' ? knockoutActiveStep : qIdx
    );
    const mode = session.gameMode || 'classic';
    const elapsedMs = Math.max(200, Math.min(120000, Date.now() - questionStartMsRef.current));
    const submittedStepKey = knockoutCurrentStepKey;
    const maxAllowedPts = getMaxPointsForSessionMode(mode);
    let basePoints = 0;
    if (isCorrect) {
      if (mode === 'knockout_wheel') {
        basePoints = computeKnockoutSpeedPoints(elapsedMs, budget.durationSeconds);
      } else if (isTwoTeamArenaMode(mode) || isNewChallengeMode(mode)) {
        basePoints = questionTimer >= Math.ceil(budget.durationSeconds * 0.55) ? 20 : 12;
      } else if (mode === 'pass_torch') {
        basePoints = 15;
      } else if (mode === 'surprise_wheel') {
        basePoints = Math.min(30, Math.max(10, wheelModifier?.points ?? 15));
      } else if (mode === 'equation_balance') {
        basePoints = questionTimer >= Math.ceil(budget.durationSeconds * 0.5) ? 20 : 15;
      } else {
        basePoints = 10;
      }
    } else if (mode === 'pass_torch') {
      setTorchPenaltySec((p) => p + 3);
    }

    const skipGlobalMultiplier = mode === 'knockout_wheel' || mode === 'surprise_wheel';
    const multResult = skipGlobalMultiplier
      ? {
          pointsEarned: basePoints,
          nextStreak: isCorrect ? (currentParticipant.streakCount || 0) + 1 : 0,
          streakApplied: false,
          goldenApplied: false,
        }
      : computeQuestionScoreWithMultipliers({
          basePoints,
          isCorrect,
          questionIndex: qIdx,
          totalQuestions: session.questions.length,
          prevStreak: currentParticipant.streakCount || 0,
          enableStreakCombo: session.enableStreakCombo !== false,
          enableGoldenQuestion: session.enableGoldenQuestion !== false,
          maxAllowedPoints: maxAllowedPts,
        });

    const pointsEarned = multResult.pointsEarned;
    const nextStreakCount = multResult.nextStreak;
    const nextBestStreak = Math.max(currentParticipant.bestStreak || 0, nextStreakCount);

    setLastBonusTags({
      streak: multResult.streakApplied,
      golden: multResult.goldenApplied,
    });
    setSelectedOption(optionIndex);
    setLastAnswerCorrect(isCorrect);
    setLastPointsEarned(pointsEarned);
    setIsSubmittingAnswer(true);

    const isSurvivalMode = mode === 'survival';
    const isMillionaireMode = mode === 'millionaire';
    const maxLives = Math.min(5, Math.max(1, session.maxLives || 3));
    const currentLives =
      typeof currentParticipant.livesLeft === 'number' ? currentParticipant.livesLeft : maxLives;
    const nextLives = isSurvivalMode
      ? isCorrect
        ? currentLives
        : Math.max(0, currentLives - 1)
      : undefined;
    const nextEliminated = isSurvivalMode
      ? nextLives === 0
      : isMillionaireMode
      ? !isCorrect
      : false;

    const MAX_SESSION_TIME_MS = 3600000;
    const remainingMsBudget = Math.max(0, MAX_SESSION_TIME_MS - currentParticipant.totalTimeMs);
    const canRecordAnswerTime = remainingMsBudget >= 200;

    const nextScore = canRecordAnswerTime
      ? Math.min(15000, currentParticipant.score + pointsEarned)
      : currentParticipant.score;
    const nextCorrect = canRecordAnswerTime
      ? currentParticipant.correctCount + (isCorrect ? 1 : 0)
      : currentParticipant.correctCount;
    const nextAnswered = canRecordAnswerTime
      ? currentParticipant.answeredCount + 1
      : currentParticipant.answeredCount;
    const isLast =
      mode === 'knockout_wheel'
        ? nextAnswered >= 195
        : qIdx + 1 >= session.questions.length;
    const totalPlannedQuestions =
      mode === 'knockout_wheel' ? 195 : session.questions.length;
    const remainingQuestionsAfterThis =
      isLast || nextEliminated ? 0 : Math.max(0, totalPlannedQuestions - nextAnswered);
    const minReserveMs = remainingQuestionsAfterThis * 200;

    let nextTimeMs = currentParticipant.totalTimeMs;
    if (canRecordAnswerTime) {
      const maxElapsedForThis =
        remainingMsBudget >= 200 + minReserveMs
          ? remainingMsBudget - minReserveMs
          : 200;
      const boundedElapsedMs = Math.max(200, Math.min(elapsedMs, maxElapsedForThis));
      nextTimeMs = currentParticipant.totalTimeMs + boundedElapsedMs;
    }

    const canAffordAnotherQuestion = MAX_SESSION_TIME_MS - nextTimeMs >= 200;
    const isFinishedNow =
      !canRecordAnswerTime || isLast || nextEliminated || !canAffordAnotherQuestion;
    const nextIndex = !canRecordAnswerTime
      ? currentParticipant.currentIndex
      : mode === 'knockout_wheel'
      ? Math.min(200, qIdx + 1)
      : isLast
      ? session.questions.length
      : qIdx + 1;

    const path = `liveSessions/${session.sessionId}/participants/${currentParticipant.participantId}`;
    const targetRef = doc(
      db,
      'liveSessions',
      session.sessionId,
      'participants',
      currentParticipant.participantId
    );

    const batchSize = session.syncBatchSize === 5 ? 5 : 1;
    const syncedAnsweredCount =
      remoteParticipantRef.current?.answeredCount ?? currentParticipant.answeredCount;
    const pendingDelta = nextAnswered - syncedAnsweredCount;
    const shouldSyncNow =
      batchSize === 1 ||
      isFinishedNow ||
      isClassBattleSession(session) ||
      isTwoTeamArenaMode(mode) ||
      isNewChallengeMode(mode) ||
      mode === 'pass_torch' ||
      mode === 'knockout_wheel' ||
      (isSurvivalMode && !isCorrect) ||
      (isMillionaireMode && !isCorrect) ||
      pendingDelta >= batchSize ||
      nextAnswered % batchSize === 0;

    const updatedParticipant: SessionParticipant = {
      ...currentParticipant,
      score: nextScore,
      correctCount: nextCorrect,
      answeredCount: nextAnswered,
      currentIndex: nextIndex,
      totalTimeMs: nextTimeMs,
      finished: isFinishedNow,
      streakCount: nextStreakCount,
      bestStreak: nextBestStreak,
      ...(isSurvivalMode
        ? {
            livesLeft: nextLives,
            eliminated: nextEliminated,
          }
        : isMillionaireMode
        ? {
            eliminated: nextEliminated,
          }
        : {}),
    };

    // Emit real-time challenge moves for interactive arena modes
    if (mode === 'territory_grid' && isCorrect) {
      const targetCell = selectedGridCell !== null ? selectedGridCell : qIdx % 16;
      setSelectedGridCell(null);
      void emitChallengeMove({
        moveType: 'territory',
        cellIndex: targetCell,
        isCorrect: true,
      });
    } else if (mode === 'boss_raid' && isCorrect) {
      void emitChallengeMove({
        moveType: 'boss_hit',
        amount: Math.min(80, Math.max(5, pointsEarned)),
        isCorrect: true,
        isCritical: multResult.streakApplied || multResult.goldenApplied || pointsEarned >= 20,
      });
    } else if (mode === 'relay_chain' && isCorrect) {
      const relayTeamMembers = (summaryLeaderboard?.rankings || []).filter(
        (r) => r.tid === currentParticipant.teamId
      );
      const roleIdx = getRelayRoleForParticipant(
        currentParticipant.participantId,
        relayTeamMembers.map((r) => ({ participantId: r.id }))
      );
      void emitChallengeMove({
        moveType: 'relay_step',
        stageIndex: roleIdx,
        isCorrect: true,
      });
    } else if (mode === 'speed_duel') {
      const defaultMs = Math.max(20, Math.min(180, session.duelClockSeconds || 60)) * 1000;
      const nextClockMs = isCorrect
        ? Math.min(defaultMs + 15000, duelClockMs + 2000)
        : Math.max(0, duelClockMs - 5000);
      setDuelClockMs(nextClockMs);
      void emitChallengeMove({
        moveType: 'duel_turn',
        duelId: myDuelPair?.duelId || 'duel-1',
        clockRemainingMs: nextClockMs,
        isCorrect,
      });
    }

    const shouldTriggerHeistVault =
      mode === 'point_heist' && isCorrect && nextCorrect > 0 && nextCorrect % 3 === 0 && !isFinishedNow;

    // Wait briefly so the student sees the right/wrong feedback before advancing currentIndex
    if (autoAdvanceTimeoutRef.current) clearTimeout(autoAdvanceTimeoutRef.current);
    autoAdvanceTimeoutRef.current = setTimeout(async () => {
      try {
        if (sessionStatusRef.current !== 'active') {
          return;
        }

        // Persist locally & advance UI immediately
        saveLocalProgress(session.sessionId, currentParticipant.participantId, updatedParticipant);
        setOptimisticParticipant(updatedParticipant);
        if (shouldTriggerHeistVault) {
          setShowHeistVaultModal(true);
        }
        if (mode === 'knockout_wheel' && submittedStepKey) {
          setAnsweredKnockoutSteps((prev) =>
            prev.includes(submittedStepKey) ? prev : [...prev, submittedStepKey]
          );
          setLastKnockoutStepResult({
            stepKey: submittedStepKey,
            points: pointsEarned,
            correct: isCorrect,
            elapsedMs,
          });
        }

        if (nextEliminated) {
          if (isMillionaireMode) {
            const safePrize = getMillionairePrizeLabel(nextCorrect, true);
            onNotify(
              `انتهت جولتك في من سيربح المليون! رصيدك المضمون: ${safePrize} نقطة`,
              'error'
            );
          } else {
            onNotify('نفدت قلوبك! انتهت محاولاتك في تحدي البقاء', 'error');
          }
        }

        if (!shouldSyncNow) {
          return;
        }

        const syncPayloads = buildCappedParticipantSyncPayloads(
          remoteParticipantRef.current,
          updatedParticipant,
          session
        );
        if (syncPayloads.length === 0) {
          return;
        }

        let completedAllChunks = true;
        for (const payload of syncPayloads) {
          if (sessionStatusRef.current !== 'active') {
            completedAllChunks = false;
            break;
          }
          const attemptUpdate = async () => {
            if (sessionStatusRef.current !== 'active') return false;
            await updateDoc(targetRef, payload);
            return true;
          };

          let wrote = false;
          try {
            wrote = await attemptUpdate();
          } catch (firstErr) {
            const msg = firstErr instanceof Error ? firstErr.message : String(firstErr);
            if (
              msg.includes('permission-denied') ||
              msg.includes('Missing or insufficient permissions')
            ) {
              throw firstErr;
            }
            // One automatic retry after short backoff under 500-student burst
            await new Promise((r) => setTimeout(r, 700));
            if (sessionStatusRef.current !== 'active') {
              completedAllChunks = false;
              break;
            }
            wrote = await attemptUpdate();
          }
          if (!wrote) {
            completedAllChunks = false;
            break;
          }
        }

        if (completedAllChunks && isFinishedNow) {
          clearLocalProgress(session.sessionId, currentParticipant.participantId);
        }
      } catch (error) {
        try {
          handleFirestoreError(error, OperationType.UPDATE, path);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          if (msg.includes('Missing or insufficient permissions') || msg.includes('permission-denied')) {
            if (sessionStatusRef.current === 'finished') {
              return;
            }
            const latestSessionSnap = await getDoc(doc(db, 'liveSessions', session.sessionId)).catch(
              () => null
            );
            if (latestSessionSnap?.exists() && latestSessionSnap.data()?.status === 'finished') {
              sessionStatusRef.current = 'finished';
              return;
            }
            setFatalRenderError(err instanceof Error ? err : new Error(msg));
          } else {
            onNotify('تأخر حفظ الإجابة، تم حفظها محلياً وسيتم إرسالها في الدفعة التالية.', 'error');
          }
        }
      } finally {
        setIsSubmittingAnswer(false);
      }
    }, mode === 'knockout_wheel' ? 850 : 1100);
  };

  const submitAnswerLatestRef = useRef(submitQuestionAnswer);
  submitAnswerLatestRef.current = submitQuestionAnswer;
  const submitSealedLatestRef = useRef(submitSealedQuestionAnswer);
  submitSealedLatestRef.current = submitSealedQuestionAnswer;

  const handleInteractiveSubmitAnswer = useCallback(
    (optionIndex: number, isCorrectOverride?: boolean) => {
      void submitAnswerLatestRef.current(optionIndex, isCorrectOverride);
    },
    []
  );

  const handleInteractiveSubmitSealed = useCallback(
    (payload: SealedAnswerSubmissionPayload) => submitSealedLatestRef.current(payload),
    []
  );

  // Surface fatal permission errors to ErrorBoundary synchronously during render
  if (fatalRenderError && user && user.emailVerified) {
    throw fatalRenderError;
  }

  // --- RENDERING ---

  // 0. Mandatory Google Authentication Gate for Students
  if (!authReady) {
    return (
      <div className="h-full flex items-center justify-center">
        <Card className="p-8 text-center space-y-3">
          <Sparkles className="animate-spin text-[#3949AB] dark:text-[#A4B7FF] mx-auto" size={36} />
          <p className="text-[#444746] dark:text-[#B6C0D2] font-bold">جاري التحقق من الحساب والاتصال...</p>
        </Card>
      </div>
    );
  }

  if (!user || !user.emailVerified) {
    return (
      <div className="h-full min-h-0 flex flex-col gap-3">
        <div className="shrink-0 flex justify-between items-center bg-white dark:bg-[#171D29] px-4 py-2.5 rounded-[20px] md-elevation-1 border border-[#E0E2EC] dark:border-[#2C3548]">
          {isTeacherPreview && onBackToTeacher ? (
            <Button variant="ghost" size="sm" icon={ArrowRight} onClick={onBackToTeacher}>
              عودة للوحة المشرف
            </Button>
          ) : onBackToStudentApp ? (
            <Button variant="ghost" size="sm" icon={ArrowRight} onClick={onBackToStudentApp}>
              تحدي الفيزياء
            </Button>
          ) : sessionId ? (
            <Button variant="ghost" size="sm" icon={DoorOpen} onClick={handleSwitchRoom}>
              غرفة أخرى
            </Button>
          ) : (
            <span className="text-xs font-black text-[#1A237E] dark:text-[#DCE2FF] flex items-center gap-1.5">
              <QrCode size={15} />
              بوابة غرف التحديات
            </span>
          )}
          <Badge color="indigo">
            {sessionId ? `رمز القاعة: ${sessionId}` : 'دخول التلميذ للمسابقة'}
          </Badge>
        </div>

        <div className="flex-1 min-h-0 flex items-center justify-center overflow-y-auto">
          <Card className="max-w-md w-full p-6 space-y-5 text-center">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-[#E8EAF6] dark:bg-[#252E52] text-[#3949AB] dark:text-[#A4B7FF] flex items-center justify-center">
              <ShieldCheck size={34} />
            </div>

            <div className="space-y-1.5">
              <h2 className="text-xl font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                {user
                  ? 'يلزم حساب Google موثّق البريد الإلكتروني'
                  : 'تسجيل الدخول بحساب Google للمتابعة'}
              </h2>
              <p className="text-xs text-[#444746] dark:text-[#B6C0D2] leading-relaxed">
                {user
                  ? 'حسابك الحالي غير موثّق البريد الإلكتروني. يرجى تسجيل الخروج والدخول بحساب Google مفعّل للمتابعة إلى القاعة.'
                  : 'لحماية المسابقة ومنع تكرار الأسماء الوهمية، يلزم تسجيل الدخول بحساب Google (أو حساب ولي الأمر) قبل دخول القاعة.'}
              </p>
            </div>

            <div className="p-3 rounded-2xl bg-[#E6F4EA] dark:bg-[#0F2E24] border border-[#A8DAB5] dark:border-[#1E5641] text-[#00553B] dark:text-[#86EFAC] text-xs font-bold leading-relaxed">
              بريدك الإلكتروني يُستخدم لتوثيق مشاركتك ويظهر للأستاذ المشرف فقط، ولا يظهر لباقي
              التلاميذ.
            </div>

            {(isEmbeddedWebView || authErrorNote) && (
              <div className="p-3 rounded-2xl bg-[#FFF3E0] dark:bg-[#332412] border border-[#FFCC80] dark:border-[#66461E] text-[#5D2900] dark:text-[#FFCC80] text-xs font-bold space-y-2 text-right">
                <div className="flex items-start gap-2">
                  <AlertTriangle size={16} className="text-[#E65100] dark:text-[#FFB74D] shrink-0 mt-0.5" />
                  <span>
                    {authErrorNote ||
                      'يبدو أنك فتحت الرابط داخل متصفح تطبيق آخر؛ تسجيل الدخول بحساب Google يعمل بسلاسة أكبر في متصفح Chrome أو Safari.'}
                  </span>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  fullWidth
                  icon={Copy}
                  onClick={handleCopyCurrentPageLink}
                >
                  نسخ الرابط لفتحه في Chrome / Safari
                </Button>
              </div>
            )}

            {user ? (
              <Button
                fullWidth
                variant="secondary"
                icon={LogOut}
                onClick={async () => {
                  await signOutStudent();
                  onNotify('تم تسجيل الخروج. سجّل الدخول بحساب Google موثّق.');
                }}
              >
                تسجيل الخروج والدخول بحساب موثّق
              </Button>
            ) : (
              <Button
                fullWidth
                icon={LogIn}
                disabled={isSigningIn}
                onClick={handleStudentGoogleSignIn}
              >
                {isSigningIn ? 'جاري فتح نافذة Google...' : 'الدخول بحساب Google'}
              </Button>
            )}
          </Card>
        </div>
      </div>
    );
  }

  // 1. Room Code Entry (if opened without QR param or if lookup failed)
  if (!sessionId || sessionError || (!isLoadingSession && !session)) {
    return (
      <div className="h-full min-h-0 flex flex-col gap-3">
        <div className="shrink-0 flex justify-between items-center bg-white dark:bg-[#171D29] px-4 py-2.5 rounded-[20px] md-elevation-1 border border-[#E0E2EC] dark:border-[#2C3548]">
          {isTeacherPreview && onBackToTeacher ? (
            <Button variant="ghost" size="sm" icon={ArrowRight} onClick={onBackToTeacher}>
              عودة للوحة المشرف
            </Button>
          ) : onBackToStudentApp ? (
            <Button variant="ghost" size="sm" icon={ArrowRight} onClick={onBackToStudentApp}>
              تحدي الفيزياء
            </Button>
          ) : (
            <span className="text-xs font-black text-[#1A237E] dark:text-[#DCE2FF] flex items-center gap-1.5">
              <QrCode size={15} />
              بوابة غرف التحديات
            </span>
          )}
          <Badge color="indigo">دخول التلميذ للمسابقة</Badge>
        </div>

        <div className="flex-1 min-h-0 flex items-center justify-center overflow-y-auto">
          <Card className="max-w-md w-full p-6 space-y-4 text-center">
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-[#E6F4EA] dark:bg-[#0F2E24] border border-[#A8DAB5] dark:border-[#1E5641] text-xs">
              <div className="flex items-center gap-1.5 min-w-0">
                <ShieldCheck size={15} className="text-[#006C4C] dark:text-[#6EE7B7] shrink-0" />
                <span className="font-bold text-[#00553B] dark:text-[#86EFAC] truncate" dir="ltr">
                  {user.email || user.displayName}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  disabled={isSigningIn}
                  onClick={handleStudentGoogleSignIn}
                  className="px-2.5 py-1 rounded-full bg-white dark:bg-[#171D29] border border-[#A8DAB5] dark:border-[#1E5641] text-[#00553B] dark:text-[#86EFAC] font-bold hover:bg-[#D1FAE5] dark:hover:bg-[#164234] transition-colors"
                >
                  تغيير الحساب
                </button>
                <button
                  type="button"
                  onClick={handleStudentSignOut}
                  className="p-1.5 rounded-full text-[#00553B] dark:text-[#86EFAC] hover:bg-[#D1FAE5] dark:hover:bg-[#164234] transition-colors"
                  title="تسجيل الخروج"
                >
                  <LogOut size={14} />
                </button>
              </div>
            </div>

            <div className="w-14 h-14 mx-auto rounded-2xl bg-[#E8EAF6] dark:bg-[#252E52] text-[#3949AB] dark:text-[#A4B7FF] flex items-center justify-center">
              <QrCode size={30} />
            </div>
            <div>
              <h2 className="text-xl font-black text-[#1F1F1F] dark:text-[#E6EAF2]">الانضمام إلى مسابقة مباشرة</h2>
              <p className="text-xs text-[#444746] dark:text-[#B6C0D2] mt-1">
                امسح رمز QR بكاميرا هاتفك أو أدخل رمز القاعة الظاهر على السبورة
              </p>
            </div>

            {sessionError && (
              <div className="p-3 rounded-2xl bg-[#FFDAD6] dark:bg-[#3B171B] border border-[#F2B8B5] dark:border-[#692B31] text-[#93000A] dark:text-[#FFB4AB] text-xs font-bold space-y-2">
                <p>{sessionError}</p>
                {sessionId && (
                  <button
                    type="button"
                    onClick={() => {
                      setSessionError('');
                      setReloadNonce((n) => n + 1);
                    }}
                    className="px-3 py-1 rounded-full bg-[#BA1A1A] text-white text-xs font-bold hover:bg-[#93000A] transition-colors"
                  >
                    إعادة المحاولة للرمز ({sessionId})
                  </button>
                )}
              </div>
            )}

            <form onSubmit={handleLookupRoom} className="space-y-3">
              <Input
                placeholder="أدخل رمز الجلسة أو رمز الاختبار (EX...)"
                value={roomInput}
                onChange={(e) => setRoomInput(e.target.value)}
                className="text-center font-mono text-lg font-black tracking-widest uppercase"
              />
              <Button type="submit" fullWidth icon={ArrowLeft}>
                دخول بالرمز أو الرابط
              </Button>
            </form>

            {onSwitchToOnlineExam && (
              <Button
                type="button"
                variant="tonal"
                size="sm"
                fullWidth
                onClick={() => onSwitchToOnlineExam('')}
              >
                لديك اختبار أونلاين (PDF / Word)؟ اضغط هنا
              </Button>
            )}

            {supportsCameraQrScan && (
              <div className="pt-2 border-t border-[#E0E2EC] dark:border-[#2C3548] space-y-2">
                {!isScanningQr ? (
                  <Button
                    type="button"
                    variant="secondary"
                    fullWidth
                    icon={Camera}
                    onClick={startCameraScanner}
                  >
                    مسح رمز QR بالكاميرا
                  </Button>
                ) : (
                  <div className="space-y-2">
                    <div className="relative rounded-2xl overflow-hidden bg-[#1F1F1F] aspect-video">
                      <video
                        ref={videoRef}
                        playsInline
                        muted
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <Button
                      type="button"
                      variant="danger"
                      size="sm"
                      fullWidth
                      icon={X}
                      onClick={stopCameraScanner}
                    >
                      إيقاف الكاميرا
                    </Button>
                  </div>
                )}
              </div>
            )}
          </Card>
        </div>
      </div>
    );
  }

  if (isLoadingSession || !session) {
    return (
      <div className="h-full flex items-center justify-center">
        <Card className="p-8 text-center space-y-3">
          <Sparkles className="animate-spin text-[#3949AB] dark:text-[#A4B7FF] mx-auto" size={36} />
          <p className="text-[#444746] dark:text-[#B6C0D2] font-bold">جاري الاتصال بقاعة المسابقة...</p>
        </Card>
      </div>
    );
  }

  // 2. Join Form (Full Name + Class) if not registered in room yet
  if (!currentParticipant) {
    const canJoin = session.status === 'waiting' || session.status === 'countdown';
    return (
      <div className="h-full min-h-0 flex flex-col gap-3">
        <div className="shrink-0 flex justify-between items-center bg-white dark:bg-[#171D29] px-4 py-2.5 rounded-[20px] md-elevation-1 border border-[#E0E2EC] dark:border-[#2C3548]">
          {isTeacherPreview && onBackToTeacher ? (
            <Button variant="ghost" size="sm" icon={ArrowRight} onClick={onBackToTeacher}>
              عودة للوحة المشرف
            </Button>
          ) : onBackToStudentApp ? (
            <Button variant="ghost" size="sm" icon={ArrowRight} onClick={onBackToStudentApp}>
              تحدي الفيزياء
            </Button>
          ) : (
            <Button variant="ghost" size="sm" icon={DoorOpen} onClick={handleSwitchRoom}>
              غرفة أخرى
            </Button>
          )}
          <Badge color="indigo">رمز القاعة: {session.sessionId}</Badge>
        </div>

        <div className="flex-1 min-h-0 flex items-center justify-center overflow-y-auto">
          <Card className="max-w-md w-full p-5 md:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-[#E6F4EA] dark:bg-[#0F2E24] border border-[#A8DAB5] dark:border-[#1E5641] text-xs">
              <div className="flex items-center gap-1.5 min-w-0">
                <ShieldCheck size={15} className="text-[#006C4C] dark:text-[#6EE7B7] shrink-0" />
                <span className="font-bold text-[#00553B] dark:text-[#86EFAC] truncate" dir="ltr">
                  {user.email || user.displayName}
                </span>
              </div>
              <button
                type="button"
                disabled={isSigningIn}
                onClick={handleStudentGoogleSignIn}
                className="shrink-0 px-2.5 py-1 rounded-full bg-white dark:bg-[#171D29] border border-[#A8DAB5] dark:border-[#1E5641] text-[#00553B] dark:text-[#86EFAC] font-bold hover:bg-[#D1FAE5] dark:hover:bg-[#164234] transition-colors"
              >
                تغيير الحساب
              </button>
            </div>

            <div className="text-center space-y-1.5 pb-3 border-b border-slate-100 dark:border-[#263042]">
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                <Badge color="green">{GRADE_LEVEL_LABELS[session.level]}</Badge>
                {session.gameMode === 'teams' && !isClassBattleSession(session) && (
                  <Badge color="indigo">
                    <span className="flex items-center gap-1">
                      <Swords size={12} /> {LIVE_GAME_MODE_LABELS.teams}
                    </span>
                  </Badge>
                )}
                {isClassBattleSession(session) && (
                  <Badge color="indigo">
                    <span className="flex items-center gap-1">
                      <School size={12} /> {LIVE_GAME_MODE_LABELS.class_battle}
                    </span>
                  </Badge>
                )}
                {isTwoTeamArenaMode(session.gameMode) && (
                  <Badge color="indigo">
                    <span className="flex items-center gap-1">
                      <Swords size={12} />{' '}
                      {getLiveGameModeDisplayLabel(session.gameMode, session.arenaTheme)}
                    </span>
                  </Badge>
                )}
                {session.gameMode === 'pass_torch' && (
                  <Badge color="amber">
                    <span className="flex items-center gap-1">
                      <Flame size={12} /> {LIVE_GAME_MODE_LABELS.pass_torch}
                    </span>
                  </Badge>
                )}
                {session.gameMode === 'millionaire' && (
                  <Badge color="amber">
                    <span className="flex items-center gap-1">
                      <Crown size={12} /> {LIVE_GAME_MODE_LABELS.millionaire}
                    </span>
                  </Badge>
                )}
                {session.gameMode === 'surprise_wheel' && (
                  <Badge color="indigo">
                    <span className="flex items-center gap-1">
                      <RotateCw size={12} /> {LIVE_GAME_MODE_LABELS.surprise_wheel}
                    </span>
                  </Badge>
                )}
                {session.gameMode === 'equation_balance' && (
                  <Badge color="green">
                    <span className="flex items-center gap-1">
                      <FlaskConical size={12} /> {LIVE_GAME_MODE_LABELS.equation_balance}
                    </span>
                  </Badge>
                )}
                {session.gameMode === 'knockout_wheel' && (
                  <Badge color="amber">
                    <span className="flex items-center gap-1">
                      <Trophy size={12} /> {LIVE_GAME_MODE_LABELS.knockout_wheel}
                    </span>
                  </Badge>
                )}
                {session.gameMode === 'survival' && (
                  <Badge color="red">
                    <span className="flex items-center gap-1">
                      <Heart size={12} className="fill-current" /> {LIVE_GAME_MODE_LABELS.survival} ({session.maxLives || 3}{' '}
                      {(session.maxLives || 3) === 1 ? 'قلب' : 'قلوب'})
                    </span>
                  </Badge>
                )}
                {isNewChallengeMode(session.gameMode) && (
                  <Badge color="indigo">
                    <span className="flex items-center gap-1">
                      {renderNewModeIcon(session.gameMode, 12)}{' '}
                      {NEW_CHALLENGE_MODE_MAP[session.gameMode].title}
                    </span>
                  </Badge>
                )}
              </div>
              <h2 className="text-xl font-black text-slate-800 dark:text-[#E6EAF2] pt-1">{session.title}</h2>
              <p className="text-xs text-slate-500 dark:text-[#8F99AD] tabular-nums">
                المشرف: {session.supervisorName} • {session.questions.length} سؤال
                {session.speedChallenge && (
                  <span className="inline-flex items-center gap-1 mr-1.5 font-black text-[#B45309] dark:text-[#FBBF24]">
                    • <Zap size={12} /> تحدي سريع ({session.questionDurationSeconds}ث ←{' '}
                    {clampSpeedMinDuration(
                      session.questionDurationSeconds,
                      session.speedMinDurationSeconds
                    )}
                    ث)
                  </span>
                )}
              </p>
            </div>

            {!canJoin ? (
              <div className="p-4 rounded-2xl bg-amber-50 dark:bg-[#332412] border border-amber-200 dark:border-[#66461E] text-amber-800 dark:text-[#FFCC80] text-center space-y-2">
                <p className="font-bold text-sm">
                  {session.status === 'finished'
                    ? 'انتهت هذه المسابقة بالفعل.'
                    : 'بدأت الأسئلة بالفعل في هذه القاعة.'}
                </p>
                <Button variant="secondary" size="sm" onClick={() => setSessionId('')}>
                  إدخال رمز جلسة آخر
                </Button>
              </div>
            ) : hasProfileReady && !isEditingJoinDetails ? (() => {
              const isBattleMode = session.gameMode === 'class_battle';
              const battleClasses = isBattleMode ? getBattleClassesConfig(session) : [];
              const matchedBattleClass = isBattleMode
                ? battleClasses.find((c) => c.id === selectedBattleClassId) || null
                : null;

              const isArenaMode = isTwoTeamArenaMode(session.gameMode);
              const tugCfg = isArenaMode ? getTugTeamsConfig(session) : null;
              const arenaMeta = isArenaMode
                ? TEAM_ARENA_META[resolveArenaTheme(session.gameMode, session.arenaTheme)]
                : null;
              const isGenderBattle = tugCfg?.mode === 'gender_battle';
              const matchedTugTeam =
                isArenaMode && tugCfg
                  ? selectedTugTeamId === tugCfg.teamA.id
                    ? tugCfg.teamA
                    : selectedTugTeamId === tugCfg.teamB.id
                    ? tugCfg.teamB
                    : null
                  : null;
              const needsGenderQuickSelect =
                selectedGender !== 'male' && selectedGender !== 'female';
              const needsOpenTeamQuickSelect =
                isArenaMode && tugCfg?.mode === 'open' && !matchedTugTeam;

              return (
                <div className="space-y-3.5">
                  <div className="p-3.5 rounded-2xl bg-[#F8FAFD] dark:bg-[#131924] border border-[#E0E2EC] dark:border-[#2C3548] space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-black text-[#1A237E] dark:text-[#DCE2FF] flex items-center gap-1.5">
                        <User size={14} className="text-[#3949AB] dark:text-[#A4B7FF]" />
                        <span>ملخص بيانات الملف الشخصي</span>
                      </span>
                      <Badge color="green">جاهز للدخول</Badge>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                      <div className="px-3 py-2 rounded-xl bg-white dark:bg-[#171D29] border border-[#E0E2EC] dark:border-[#2C3548]">
                        <span className="block text-[10px] font-bold text-slate-400 dark:text-[#7E899E]">
                          الاسم الكامل
                        </span>
                        <span className="font-black text-slate-800 dark:text-[#E6EAF2] truncate block">
                          {fullName.trim()}
                        </span>
                      </div>

                      <div className="px-3 py-2 rounded-xl bg-white dark:bg-[#171D29] border border-[#E0E2EC] dark:border-[#2C3548]">
                        <span className="block text-[10px] font-bold text-slate-400 dark:text-[#7E899E]">
                          القسم
                        </span>
                        <span className="font-black text-slate-800 dark:text-[#E6EAF2] truncate block">
                          {matchedBattleClass ? matchedBattleClass.name : className.trim()}
                        </span>
                      </div>

                      {(selectedGender === 'male' || selectedGender === 'female') && (
                        <div className="px-3 py-2 rounded-xl bg-white dark:bg-[#171D29] border border-[#E0E2EC] dark:border-[#2C3548]">
                          <span className="block text-[10px] font-bold text-slate-400 dark:text-[#7E899E]">
                            الجنس
                          </span>
                          <span className="font-black text-slate-800 dark:text-[#E6EAF2]">
                            {selectedGender === 'male' ? 'ذكر' : 'أنثى'}
                          </span>
                        </div>
                      )}

                      {(matchedTugTeam || matchedBattleClass) && (
                        <div className="px-3 py-2 rounded-xl bg-white dark:bg-[#171D29] border border-[#E0E2EC] dark:border-[#2C3548]">
                          <span className="block text-[10px] font-bold text-slate-400 dark:text-[#7E899E]">
                            {matchedBattleClass ? 'قسم المنافسة' : 'الفريق'}
                          </span>
                          <span className="font-black text-[#3949AB] dark:text-[#A4B7FF] truncate block">
                            {matchedTugTeam ? matchedTugTeam.name : matchedBattleClass?.name}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {isBattleMode && !matchedBattleClass && (
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-600 dark:text-[#B6C0D2] block">
                        اختر قسمك للمشاركة ({GRADE_LEVEL_LABELS[session.level]}) *
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        {battleClasses.map((cls) => {
                          const isSelected = selectedBattleClassId === cls.id;
                          return (
                            <button
                              key={cls.id}
                              type="button"
                              onClick={() => {
                                setSelectedBattleClassId(cls.id);
                                setClassName(cls.name);
                              }}
                              className={`px-3 py-2.5 rounded-xl border-2 text-xs font-black transition-all flex items-center justify-center gap-1.5 ${
                                !isSelected
                                  ? 'bg-[#F8FAFD] dark:bg-[#131924] border-[#DADCE0] dark:border-[#283144] text-[#444746] dark:text-[#B6C0D2] hover:border-[#3949AB]/50'
                                  : ''
                              }`}
                              style={
                                isSelected
                                  ? {
                                      backgroundColor: isDark ? cls.palette.darkBg : cls.palette.bg,
                                      borderColor: isDark ? cls.palette.darkAccent : cls.palette.accent,
                                      color: isDark ? cls.palette.darkText : cls.palette.text,
                                    }
                                  : undefined
                              }
                            >
                              <School size={13} className="shrink-0" />
                              <span className="truncate">{cls.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {needsGenderQuickSelect && (
                    <div>
                      <label className="text-xs font-bold text-slate-600 dark:text-[#B6C0D2] mb-1.5 block">
                        الجنس *
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedGender('male')}
                          className={`px-3 py-2.5 rounded-xl border-2 text-xs font-black transition-all ${
                            selectedGender === 'male'
                              ? 'bg-[#E3F2FD] dark:bg-[#14273E] border-[#1565C0] text-[#0D47A1] dark:text-[#90CAF9]'
                              : 'bg-[#F8FAFD] dark:bg-[#131924] border-[#DADCE0] dark:border-[#283144] text-[#444746] dark:text-[#B6C0D2] hover:border-[#3949AB]/50'
                          }`}
                        >
                          ذكر
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedGender('female')}
                          className={`px-3 py-2.5 rounded-xl border-2 text-xs font-black transition-all ${
                            selectedGender === 'female'
                              ? 'bg-[#FCE4EC] dark:bg-[#381425] border-[#C2185B] text-[#880E4F] dark:text-[#F48FB1]'
                              : 'bg-[#F8FAFD] dark:bg-[#131924] border-[#DADCE0] dark:border-[#283144] text-[#444746] dark:text-[#B6C0D2] hover:border-[#C2185B]/50'
                          }`}
                        >
                          أنثى
                        </button>
                      </div>
                    </div>
                  )}

                  {needsOpenTeamQuickSelect && tugCfg && arenaMeta && (
                    <div>
                      <label className="text-xs font-bold text-slate-600 dark:text-[#B6C0D2] mb-1.5 block">
                        اختر فريقك في {arenaMeta.shortTitle} *
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        {[tugCfg.teamA, tugCfg.teamB].map((team) => {
                          const isSelected = selectedTugTeamId === team.id;
                          return (
                            <button
                              key={team.id}
                              type="button"
                              onClick={() => setSelectedTugTeamId(team.id)}
                              className={`px-3 py-2.5 rounded-xl border-2 text-xs font-black transition-all ${
                                !isSelected
                                  ? 'bg-[#F8FAFD] dark:bg-[#131924] border-[#DADCE0] dark:border-[#283144] text-[#444746] dark:text-[#B6C0D2] hover:border-[#3949AB]/50'
                                  : ''
                              }`}
                              style={
                                isSelected
                                  ? {
                                      backgroundColor: isDark ? team.palette.darkBg : team.palette.bg,
                                      borderColor: isDark ? team.palette.darkAccent : team.palette.accent,
                                      color: isDark ? team.palette.darkText : team.palette.text,
                                    }
                                  : undefined
                              }
                            >
                              <span className="block truncate">{team.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {isArenaMode && isGenderBattle && selectedGender && matchedTugTeam && (
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-[#8F99AD] text-center">
                      تم توجيهك تلقائياً إلى فريق «{matchedTugTeam.name}» حسب ملفك الشخصي.
                    </p>
                  )}

                  <div className="flex flex-col sm:flex-row gap-2 pt-1">
                    <Button
                      type="button"
                      fullWidth
                      disabled={isJoining}
                      icon={User}
                      onClick={() => void submitJoinSession(false)}
                    >
                      {isJoining ? 'جاري الدخول...' : 'دخول مباشر'}
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={isJoining}
                      icon={Edit3}
                      onClick={() => setIsEditingJoinDetails(true)}
                      className="sm:w-auto w-full shrink-0"
                    >
                      تعديل ودخول
                    </Button>
                  </div>
                </div>
              );
            })() : (
              <form onSubmit={handleJoinSession} className="space-y-3.5">
                {hasProfileReady && isEditingJoinDetails && (
                  <div className="flex items-center justify-between gap-2 pb-1 border-b border-slate-100 dark:border-[#263042]">
                    <span className="text-xs font-black text-[#3949AB] dark:text-[#A4B7FF] flex items-center gap-1.5">
                      <Edit3 size={13} />
                      <span>تعديل بيانات الدخول وحفظها</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setIsEditingJoinDetails(false)}
                      className="text-[11px] font-bold text-slate-500 dark:text-[#9AA4B8] hover:text-slate-800 dark:hover:text-[#E6EAF2]"
                    >
                      عودة للملخص
                    </button>
                  </div>
                )}

                <div className="p-2.5 rounded-xl bg-[#FFF3E0] dark:bg-[#2F2112] border border-[#FFCC80] dark:border-[#66461E] text-[11px] font-bold text-[#7A3800] dark:text-[#FFCC80]">
                  تنبيه: أدخل الاسم واللقب الحقيقيين، القسم، والجنس بشكل صحيح؛ وفي حال عكس ذلك فلن يُقبل دخولك في التحدي.
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-600 dark:text-[#B6C0D2] mb-1 block">
                    الاسم الكامل للتلميذ *
                  </label>
                  <Input
                    required
                    placeholder="اكتب اسمك ولقبك كما هو في القسم..."
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                  />
                  <div className="flex flex-wrap items-center justify-between gap-1.5 mt-1">
                    <p className="text-[11px] text-slate-400 dark:text-[#7E899E]">
                      إذا كنت تستخدم هاتف ولي الأمر، اكتب اسمك أنت التلميذ.
                    </p>
                    {user.displayName && !fullName.trim() && (
                      <button
                        type="button"
                        onClick={() => setFullName(user.displayName || '')}
                        className="text-[11px] font-bold text-indigo-600 dark:text-[#A4B7FF] bg-indigo-50 dark:bg-[#252E52] hover:bg-indigo-100 dark:hover:bg-[#2F3B68] px-2 py-0.5 rounded-lg transition-colors"
                      >
                        استخدام: {user.displayName}
                      </button>
                    )}
                  </div>
                </div>

                {session.gameMode === 'class_battle' ? (() => {
                  const battleClasses = getBattleClassesConfig(session);
                  return (
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-600 dark:text-[#B6C0D2] block">
                        اختر قسمك للمشاركة ({GRADE_LEVEL_LABELS[session.level]}) *
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        {battleClasses.map((cls) => {
                          const isSelected = selectedBattleClassId === cls.id;
                          return (
                            <button
                              key={cls.id}
                              type="button"
                              onClick={() => {
                                setSelectedBattleClassId(cls.id);
                                setClassName(cls.name);
                              }}
                              className={`px-3 py-2.5 rounded-xl border-2 text-xs font-black transition-all flex items-center justify-center gap-1.5 ${
                                !isSelected
                                  ? 'bg-[#F8FAFD] dark:bg-[#131924] border-[#DADCE0] dark:border-[#283144] text-[#444746] dark:text-[#B6C0D2] hover:border-[#3949AB]/50'
                                  : ''
                              }`}
                              style={
                                isSelected
                                  ? {
                                      backgroundColor: isDark ? cls.palette.darkBg : cls.palette.bg,
                                      borderColor: isDark ? cls.palette.darkAccent : cls.palette.accent,
                                      color: isDark ? cls.palette.darkText : cls.palette.text,
                                    }
                                  : undefined
                              }
                            >
                              <School size={13} className="shrink-0" />
                              <span className="truncate">{cls.name}</span>
                            </button>
                          );
                        })}
                      </div>
                      <p className="text-[11px] font-semibold text-slate-500 dark:text-[#8F99AD]">
                        يتم عرض نفس الأسئلة لجميع الأقسام، ويمكن للمشرف تحويلك إلى قسم آخر إذا لزم الأمر.
                      </p>
                    </div>
                  );
                })() : (
                  <div>
                    <label className="text-xs font-bold text-slate-600 dark:text-[#B6C0D2] mb-1 block">
                      القسم / المستوى المستهدف ({GRADE_LEVEL_LABELS[session.level]}) *
                    </label>
                    <Input
                      required
                      placeholder={`مثال: ${GRADE_LEVEL_LABELS[session.level]}`}
                      value={className}
                      onChange={(e) => setClassName(e.target.value)}
                    />
                  </div>
                )}

                <div>
                  <label className="text-xs font-bold text-slate-600 dark:text-[#B6C0D2] mb-1.5 block">
                    الجنس *
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedGender('male')}
                      className={`px-3 py-2.5 rounded-xl border-2 text-xs font-black transition-all ${
                        selectedGender === 'male'
                          ? 'bg-[#E3F2FD] dark:bg-[#14273E] border-[#1565C0] text-[#0D47A1] dark:text-[#90CAF9]'
                          : 'bg-[#F8FAFD] dark:bg-[#131924] border-[#DADCE0] dark:border-[#283144] text-[#444746] dark:text-[#B6C0D2] hover:border-[#3949AB]/50'
                      }`}
                    >
                      ذكر
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedGender('female')}
                      className={`px-3 py-2.5 rounded-xl border-2 text-xs font-black transition-all ${
                        selectedGender === 'female'
                          ? 'bg-[#FCE4EC] dark:bg-[#381425] border-[#C2185B] text-[#880E4F] dark:text-[#F48FB1]'
                          : 'bg-[#F8FAFD] dark:bg-[#131924] border-[#DADCE0] dark:border-[#283144] text-[#444746] dark:text-[#B6C0D2] hover:border-[#C2185B]/50'
                      }`}
                    >
                      أنثى
                    </button>
                  </div>
                </div>

                {isTwoTeamArenaMode(session.gameMode) && (() => {
                  const tugCfg = getTugTeamsConfig(session);
                  const arenaMeta =
                    TEAM_ARENA_META[resolveArenaTheme(session.gameMode, session.arenaTheme)];
                  const isGenderBattle = tugCfg.mode === 'gender_battle';
                  return (
                    <div className="space-y-3 pt-1">
                      <div>
                        <label className="text-xs font-bold text-slate-600 dark:text-[#B6C0D2] mb-1.5 block">
                          {isGenderBattle
                            ? `فريقك في ${arenaMeta.shortTitle} (تلقائي حسب الجنس) *`
                            : `اختر فريقك في ${arenaMeta.shortTitle} *`}
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                          {[
                            { team: tugCfg.teamA, allowedGender: 'male' as const },
                            { team: tugCfg.teamB, allowedGender: 'female' as const },
                          ].map(({ team, allowedGender }) => {
                            const isSelected = selectedTugTeamId === team.id;
                            const isLockedOut =
                              isGenderBattle &&
                              selectedGender !== '' &&
                              selectedGender !== allowedGender;
                            return (
                              <button
                                key={team.id}
                                type="button"
                                disabled={isLockedOut}
                                onClick={() => {
                                  if (isGenderBattle) {
                                    setSelectedGender(allowedGender);
                                  }
                                  setSelectedTugTeamId(team.id);
                                }}
                                className={`px-3 py-2.5 rounded-xl border-2 text-xs font-black transition-all ${
                                  !isSelected
                                    ? 'bg-[#F8FAFD] dark:bg-[#131924] border-[#DADCE0] dark:border-[#283144] text-[#444746] dark:text-[#B6C0D2] hover:border-[#3949AB]/50'
                                    : ''
                                } ${
                                  isLockedOut ? 'opacity-40 cursor-not-allowed' : ''
                                }`}
                                style={
                                  isSelected
                                    ? {
                                        backgroundColor: isDark ? team.palette.darkBg : team.palette.bg,
                                        borderColor: isDark ? team.palette.darkAccent : team.palette.accent,
                                        color: isDark ? team.palette.darkText : team.palette.text,
                                      }
                                    : undefined
                                }
                              >
                                <span className="block truncate">{team.name}</span>
                              </button>
                            );
                          })}
                        </div>
                        <p className="text-[11px] font-semibold text-slate-500 dark:text-[#8F99AD] mt-1">
                          {isGenderBattle
                            ? 'نمط الذكور ضد الإناث: يتم توجيهك تلقائياً إلى فريقك حسب الجنس.'
                            : 'يمكن للمشرف نقل الأعضاء بين الفريقين في قاعة الانتظار لتحقيق التوازن.'}
                        </p>
                      </div>
                    </div>
                  );
                })()}

                <Button type="submit" fullWidth disabled={isJoining} icon={User}>
                  {isEditingJoinDetails
                    ? isJoining
                      ? 'جاري الحفظ والدخول...'
                      : 'حفظ التعديل والدخول'
                    : isJoining
                    ? 'جاري الدخول...'
                    : 'دخول وانتظار بدء المسابقة'}
                </Button>
              </form>
            )}
          </Card>
        </div>
      </div>
    );
  }

  // 3. Waiting Room & Synchronized Countdown
  if (session.status === 'waiting' || session.status === 'countdown') {
    const waitingCount = Math.max(1, summaryLeaderboard?.totalCount ?? 1);
    const previewBadges = rankingsList.slice(0, 24);
    const hasCurrentInPreview = previewBadges.some(
      (p) => p.id === currentParticipant.participantId
    );
    return (
      <div className="h-full min-h-0 flex flex-col gap-3">
        <div className="shrink-0 flex flex-wrap justify-between items-center gap-2 bg-white dark:bg-[#171D29] px-4 py-2.5 rounded-[20px] md-elevation-1 border border-[#E0E2EC] dark:border-[#2C3548]">
          <div className="flex flex-wrap items-center gap-2">
            <Badge color="indigo">
              <span className="inline-flex items-center gap-1">
                {currentParticipant.fullName}
                <StudentAchievementStars
                  goldStars={myAchievement?.goldStars}
                  silverStars={myAchievement?.silverStars}
                />
              </span>
            </Badge>
            <Badge color="slate">{currentParticipant.className}</Badge>
            {currentParticipant.gender && (
              <span
                className={`text-xs font-black px-2.5 py-0.5 rounded-full ${
                  currentParticipant.gender === 'female'
                    ? 'bg-[#FCE4EC] dark:bg-[#381425] text-[#880E4F] dark:text-[#F48FB1]'
                    : 'bg-[#E3F2FD] dark:bg-[#14273E] text-[#1565C0] dark:text-[#90CAF9]'
                }`}
              >
                {currentParticipant.gender === 'female' ? 'أنثى' : 'ذكر'}
              </span>
            )}
            {isTeamBasedLiveMode(session.gameMode) && currentParticipant.teamName && (() => {
              const pal = getTeamPalette(currentParticipant.teamId, currentParticipant.teamName);
              return (
                <span
                  className="text-xs font-black px-2.5 py-0.5 rounded-full border"
                  style={{
                    backgroundColor: isDark ? pal.darkBg : pal.bg,
                    borderColor: isDark ? pal.darkBorder : pal.border,
                    color: isDark ? pal.darkText : pal.text,
                  }}
                >
                  {isClassBattleSession(session) ? '🏫' : '⚔️'} {currentParticipant.teamName}
                </span>
              );
            })()}
            {session.gameMode === 'survival' && (
              <SurvivalHearts
                livesLeft={currentParticipant.livesLeft ?? (session.maxLives || 3)}
                maxLives={session.maxLives || 3}
                eliminated={currentParticipant.eliminated}
                size={15}
              />
            )}
          </div>
          <Badge color="green">
            <span className="flex items-center gap-1">
              <Users size={13} /> {waitingCount} تلميذ
            </span>
          </Badge>
        </div>

        <div className="flex-1 min-h-0 flex items-center justify-center overflow-y-auto">
          <Card className="max-w-lg w-full text-center p-6 md:p-7 space-y-4">
            {session.status === 'waiting' ? (
              <>
                <div className="w-16 h-16 mx-auto rounded-full bg-[#E8EAF6] dark:bg-[#252E52] text-[#3949AB] dark:text-[#A4B7FF] flex items-center justify-center animate-pulse">
                  <Clock size={34} />
                </div>
                <div className="space-y-2">
                  <h2 className="text-2xl font-black text-[#1F1F1F] dark:text-[#E6EAF2] flex items-center justify-center gap-2 flex-wrap">
                    <span>مرحباً {currentParticipant.fullName}!</span>
                    <StudentAchievementStars
                      goldStars={myAchievement?.goldStars}
                      silverStars={myAchievement?.silverStars}
                      size="md"
                    />
                  </h2>
                  <p className="text-sm font-bold text-[#1A237E] dark:text-[#DCE2FF] bg-[#E8EAF6] dark:bg-[#252E52] py-1.5 px-4 rounded-full inline-block">
                    {GRADE_LEVEL_LABELS[session.level]} · {currentParticipant.className}
                  </p>

                  {isTeamBasedLiveMode(session.gameMode) && currentParticipant.teamName && (() => {
                    const pal = getTeamPalette(currentParticipant.teamId, currentParticipant.teamName);
                    return (
                      <div
                        className="mt-2 p-3 rounded-2xl border-2 text-center space-y-1"
                        style={{
                          backgroundColor: isDark ? pal.darkBg : pal.bg,
                          borderColor: isDark ? pal.darkAccent : pal.accent,
                          color: isDark ? pal.darkText : pal.text,
                        }}
                      >
                        <div className="flex items-center justify-center gap-1.5 text-sm font-black">
                          {isClassBattleSession(session) ? (
                            <School size={16} />
                          ) : (
                            <Swords size={16} />
                          )}
                          <span>
                            {isClassBattleSession(session)
                              ? `أنت تمثّل قسم: ${currentParticipant.teamName}`
                              : isTwoTeamArenaMode(session.gameMode)
                              ? `${TEAM_ARENA_META[resolveArenaTheme(session.gameMode, session.arenaTheme)].waitingHint}: ${currentParticipant.teamName}`
                              : `أنت تلعب ضمن: ${currentParticipant.teamName}`}
                          </span>
                        </div>
                        <p className="text-[11px] font-bold opacity-85">
                          {isClassBattleSession(session)
                            ? 'سيتم عرض نفس الأسئلة لكل القسم — كل إجابة صحيحة تضيف +10 نقاط مباشرة إلى رصيد قسمك!'
                            : isTwoTeamArenaMode(session.gameMode)
                            ? `يبدأ التحدي فور تساوي عدد الأفراد في الفريقين. ${TEAM_ARENA_META[resolveArenaTheme(session.gameMode, session.arenaTheme)].studentHint}`
                            : 'كل إجابة صحيحة تضيف +10 نقاط مباشرة إلى رصيد فريقك!'}
                        </p>
                      </div>
                    );
                  })()}

                  {session.gameMode === 'pass_torch' && (
                    <div className="mt-2 p-3 rounded-2xl border-2 border-[#EA580C] dark:border-[#C2410C] bg-[#FFF3E0] dark:bg-[#332012] text-[#7C2D12] dark:text-[#FDBA74] space-y-1">
                      <div className="flex items-center justify-center gap-1.5 text-sm font-black">
                        <Flame size={16} />
                        <span>تحدي تمرير الشعلة الجماعي</span>
                      </div>
                      <p className="text-[11px] font-bold">
                        مؤقت الشعلة سري ومشترك للجميع! كل إجابة صحيحة تمنح +15 نقطة، والخطأ يخصم 3 ثوانٍ من فتيل شعلتك!
                      </p>
                    </div>
                  )}

                  {session.gameMode === 'millionaire' && (
                    <div className="mt-2 p-3 rounded-2xl border-2 border-[#F59E0B] dark:border-[#B45309] bg-[#FFFDF5] dark:bg-[#2A2012] text-[#78350F] dark:text-[#FDE68A] space-y-1">
                      <div className="flex items-center justify-center gap-1.5 text-sm font-black">
                        <Crown size={16} />
                        <span>من سيربح المليون (سلم 10 أسئلة)</span>
                      </div>
                      <p className="text-[11px] font-bold">
                        لديك 3 وسائل مساعدة (50:50 · +15ث · الجمهور) + محطتا أمان (1,000 و 10,000) وخيار الانسحاب بالرصيد!
                      </p>
                    </div>
                  )}

                  {session.gameMode === 'surprise_wheel' && (
                    <div className="mt-2 p-3 rounded-2xl border-2 border-[#7C3AED] dark:border-[#6D28D9] bg-[#F5F3FF] dark:bg-[#221838] text-[#4C1D95] dark:text-[#DDD6FE] space-y-1">
                      <div className="flex items-center justify-center gap-1.5 text-sm font-black">
                        <RotateCw size={16} />
                        <span>عجلة التحديات المفاجئة</span>
                      </div>
                      <p className="text-[11px] font-bold">
                        قبل كل سؤال ستُدير العجلة لتحديد شرط الجولة (×2، ذهبي ×3، درع فرصة ثانية، 50:50، وقت إضافي...)!
                      </p>
                    </div>
                  )}

                  {session.gameMode === 'equation_balance' && (
                    <div className="mt-2 p-3 rounded-2xl border-2 border-[#006C4C] dark:border-[#1E5641] bg-[#E6F4EA] dark:bg-[#0F2E24] text-[#003825] dark:text-[#A7F3D0] space-y-1">
                      <div className="flex items-center justify-center gap-1.5 text-sm font-black">
                        <FlaskConical size={16} />
                        <span>تحدي موازنة المعادلات الكيميائية</span>
                      </div>
                      <p className="text-[11px] font-bold">
                        اضبط المعاملات الستوكيومترية (+ / -) بأصغر أعداد طبيعية مع متابعة عدّاد الذرات المباشر (+20 للموازنة السريعة)!
                      </p>
                    </div>
                  )}

                  {session.gameMode === 'knockout_wheel' && (
                    <div className="mt-2 p-3 rounded-2xl border-2 border-[#D97706] dark:border-[#B45309] bg-[#FFFDF2] dark:bg-[#231D11] text-[#78350F] dark:text-[#FDE68A] space-y-1">
                      <div className="flex items-center justify-center gap-1.5 text-sm font-black">
                        <Trophy size={16} />
                        <span>بطولة العجلة الإقصائية ({session.knockoutQuestionsPerDuel || 4} أسئلة لكل مواجهة)</span>
                      </div>
                      <p className="text-[11px] font-bold">
                        تدور العجلة في الدور الأول لاختيار المتنافسين ثم لتحديد مسارات الأدوار القادمة، وتظهر شبكة البطولة الكاملة بعد القرعة وبعد كل دور حتى النهائي ورفع الكأس الذهبي والفضي!
                      </p>
                    </div>
                  )}

                  {session.gameMode === 'survival' && (
                    <div className="mt-2 p-3 rounded-2xl border-2 border-[#F2B8B5] dark:border-[#692B31] bg-[#FFF5F4] dark:bg-[#2B1417] text-[#410002] dark:text-[#FFDAD6] flex flex-col items-center gap-1.5">
                      <div className="flex items-center gap-2 text-sm font-black">
                        <span>تحدي البقاء:</span>
                        <SurvivalHearts
                          livesLeft={currentParticipant.livesLeft ?? (session.maxLives || 3)}
                          maxLives={session.maxLives || 3}
                          size={18}
                        />
                      </div>
                      <p className="text-[11px] font-bold text-[#93000A] dark:text-[#FFB4AB]">
                        لديك {session.maxLives || 3} {(session.maxLives || 3) === 1 ? 'محاولة واحدة (موت مفاجئ)' : 'قلوب (محاولات)'} — كل خطأ ينقص قلباً!
                      </p>
                    </div>
                  )}

                  {isNewChallengeMode(session.gameMode) && (
                    <div className="mt-2 p-3 rounded-2xl border-2 border-[#3949AB] dark:border-[#6366F1] bg-[#EEF2FF] dark:bg-[#1B1D40] text-[#1E1B4B] dark:text-[#E0E7FF] space-y-1">
                      <div className="flex items-center justify-center gap-1.5 text-sm font-black">
                        {renderNewModeIcon(session.gameMode, 16)}
                        <span>{NEW_CHALLENGE_MODE_MAP[session.gameMode].title}</span>
                      </div>
                      <p className="text-[11px] font-bold">
                        {NEW_CHALLENGE_MODE_MAP[session.gameMode].subtitle}
                      </p>
                    </div>
                  )}

                  {session.speedChallenge && (
                    <div className="mt-2 p-3 rounded-2xl border border-[#F59E0B] dark:border-[#B45309] bg-[#FFF8EC] dark:bg-[#2A2012] text-[#78350F] dark:text-[#FDE68A] flex flex-col items-center gap-1 tabular-nums">
                      <div className="flex items-center gap-1.5 text-sm font-black">
                        <Zap size={16} className="text-[#D97706] dark:text-[#FBBF24]" />
                        <span>وضع التحدي السريع مفعّل!</span>
                      </div>
                      <p className="text-[11px] font-bold text-[#92400E] dark:text-[#FCD34D]">
                        يبدأ السؤال الأول بـ {session.questionDurationSeconds} ثانية ويتقلص الوقت تدريجياً حتى{' '}
                        {clampSpeedMinDuration(
                          session.questionDurationSeconds,
                          session.speedMinDurationSeconds
                        )}{' '}
                        ثوانٍ في السؤال الأخير.
                      </p>
                    </div>
                  )}

                  {autoLaunchRemainingSec !== null && session.autoLaunchAtMs && (
                    <div className="mt-2 inline-flex flex-wrap items-center justify-center gap-2 px-4 py-2 rounded-2xl bg-[#FFF3E0] dark:bg-[#332412] border border-[#FFCC80] dark:border-[#66461E] text-[#5D2900] dark:text-[#FFCC80] text-xs sm:text-sm font-black">
                      <Clock size={16} className="text-[#E65100] dark:text-[#FFB74D] shrink-0" />
                      <span>
                        توقيت البدء:{' '}
                        <span className="font-mono" dir="ltr">
                          {formatClockHHMM(session.autoLaunchAtMs)}
                        </span>
                      </span>
                      <span className="text-[#FFCC80]">|</span>
                      <span>
                        العد التنازلي للبدء:{' '}
                        <span
                          className="font-mono text-base bg-white dark:bg-[#171D29] px-2 py-0.5 rounded-lg border border-[#FFCC80] dark:border-[#66461E]"
                          dir="ltr"
                        >
                          {formatCountdownHMS(autoLaunchRemainingSec)}
                        </span>
                      </span>
                    </div>
                  )}
                  <p className="text-[#444746] dark:text-[#B6C0D2] text-sm leading-relaxed pt-1">
                    أنت الآن في <strong>غرفة الانتظار</strong>. ستظهر الأسئلة تلقائياً لجميع
                    التلاميذ في نفس اللحظة{' '}
                    {autoLaunchRemainingSec !== null
                      ? 'عند انتهاء المؤقت أو عندما يضغط المشرف على زر «ابدأ».'
                      : 'عندما يضغط المشرف على زر «ابدأ».'}
                  </p>
                </div>

                <div className="pt-2 border-t border-[#E0E2EC] dark:border-[#2C3548]">
                  <p className="text-xs font-bold text-[#747775] dark:text-[#8F99AD] mb-2">
                    المتواجدون في غرفة الانتظار ({waitingCount})
                  </p>
                  <div className="flex flex-wrap justify-center gap-1.5 max-h-24 overflow-y-auto custom-scroll">
                    {!hasCurrentInPreview && (
                      <span className="text-xs font-bold px-2.5 py-1 rounded-full border bg-[#3949AB] text-white border-[#3949AB]">
                        {currentParticipant.fullName}
                      </span>
                    )}
                    {previewBadges.map((p) => (
                      <span
                        key={p.id}
                        className={`text-xs font-bold px-2.5 py-1 rounded-full border ${
                          p.id === currentParticipant.participantId
                            ? 'bg-[#3949AB] text-white border-[#3949AB]'
                            : 'bg-[#F8FAFD] dark:bg-[#131924] text-[#444746] dark:text-[#B6C0D2] border-[#DADCE0] dark:border-[#283144]'
                        }`}
                      >
                        {p.n}
                      </span>
                    ))}
                    {waitingCount > previewBadges.length && (
                      <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-[#EEF2FA] dark:bg-[#1E2534] text-[#444746] dark:text-[#B6C0D2]">
                        +{waitingCount - previewBadges.length} آخرين
                      </span>
                    )}
                  </div>
                </div>
              </>
            ) : (
              <div className="space-y-4 animate-pop-success">
                <div className="w-32 h-32 mx-auto rounded-full bg-[#3949AB] text-white flex items-center justify-center md-elevation-3 ring-8 ring-[#E8EAF6] dark:ring-[#252E52]">
                  <span className="text-6xl font-black">{countdownRemaining}</span>
                </div>
                <h2 className="text-2xl font-black text-[#1A237E] dark:text-[#DCE2FF]">استعد! تنطلق المسابقة الآن</h2>
                <p className="text-sm text-[#444746] dark:text-[#B6C0D2]">ستظهر الأسئلة آلياً بعد انتهاء العداد...</p>
              </div>
            )}
          </Card>
        </div>
      </div>
    );
  }

  // 3.5 Knockout Wheel Tournament Stage (Draw Wheel, Matchups, Waiting/Bye/Spectator, Round Results, Coronation)
  if (
    session.gameMode === 'knockout_wheel' &&
    (session.status === 'active' || session.status === 'finished') &&
    !isActivelyDuelingKnockout
  ) {
    const showStepFeedback =
      lastKnockoutStepResult && lastKnockoutStepResult.stepKey === knockoutCurrentStepKey;
    return (
      <KnockoutStudentStage
        session={session}
        tournament={knockoutTournament}
        myUid={knockoutMyUid}
        myFullName={currentParticipant.fullName}
        localRoundScore={knockoutRoundScore}
        localRoundAnswered={
          hasAnsweredCurrentKnockoutStep
            ? Math.max(knockoutRoundAnswered, knockoutActiveStep + 1)
            : knockoutRoundAnswered
        }
        lastStepPoints={showStepFeedback ? lastKnockoutStepResult.points : null}
        lastStepCorrect={showStepFeedback ? lastKnockoutStepResult.correct : null}
        lastStepElapsedMs={showStepFeedback ? lastKnockoutStepResult.elapsedMs : null}
        onExit={onBackToStudentApp || onBackToTeacher || handleSwitchRoom}
      />
    );
  }

  // 4. Finished / Final Leaderboard Ranking (Vertical Layout + Image Download)
  if (currentParticipant.finished || session.status === 'finished') {
    const totalCount = Math.max(rankingsList.length, summaryLeaderboard?.totalCount ?? 0);

    const handleDownloadResultsImage = async () => {
      if (rankingsList.length === 0 || isExportingImage) return;
      setIsExportingImage(true);
      try {
        await downloadLeaderboardAsImage({
          title: session.title,
          subtitle: GRADE_LEVEL_LABELS[session.level],
          totalParticipants: totalCount,
          finishedCount: summaryLeaderboard?.finishedCount,
          fileName: `نتائج_${session.title}_${session.sessionId}`,
          rows: rankingsList.map((p, idx) => ({
            rank: idx + 1,
            fullName: p.n,
            className: p.c,
            score: p.s,
            answeredCount: p.a,
            totalQuestions: session.questions.length,
            finished: p.f,
            isHighlighted: p.id === currentParticipant.participantId,
          })),
        });
        onNotify('تم تحميل قائمة النتائج كصورة بنجاح');
      } catch (err) {
        console.error(err);
        onNotify('تعذر حفظ الصورة، حاول مرة أخرى.', 'error');
      } finally {
        setIsExportingImage(false);
      }
    };

    return (
      <div className="h-full min-h-0 flex flex-col gap-3">
        <div className="shrink-0 flex flex-wrap justify-between items-center gap-2 bg-white dark:bg-[#171D29] px-4 py-2.5 rounded-[20px] md-elevation-1 border border-[#E0E2EC] dark:border-[#2C3548]">
          <div className="flex items-center gap-2">
            {isTeacherPreview && onBackToTeacher ? (
              <Button variant="ghost" size="sm" icon={ArrowRight} onClick={onBackToTeacher}>
                عودة للوحة المشرف
              </Button>
            ) : onBackToStudentApp ? (
              <Button variant="ghost" size="sm" icon={ArrowRight} onClick={onBackToStudentApp}>
                تحدي الفيزياء
              </Button>
            ) : (
              <Button variant="ghost" size="sm" icon={DoorOpen} onClick={handleSwitchRoom}>
                دخول غرفة أخرى
              </Button>
            )}
            <Badge color="indigo">{currentParticipant.fullName}</Badge>
          </div>
          <Badge color="green">النتيجة الكلية: {currentParticipant.score} نقطة</Badge>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto custom-scroll flex flex-col gap-3 max-w-3xl w-full mx-auto pb-2">
          {/* Student Personal Summary (Vertical Top Card) */}
          <Card className="shrink-0 flex flex-col items-center text-center p-5 space-y-3">
            <div
              className={`w-14 h-14 rounded-2xl flex items-center justify-center ${
                currentParticipant.eliminated
                  ? 'bg-[#FFDAD6] dark:bg-[#3B171B] text-[#BA1A1A] dark:text-[#FF8A80]'
                  : 'bg-[#FFF3E0] dark:bg-[#332412] text-[#E65100] dark:text-[#FFB74D]'
              }`}
            >
              {currentParticipant.eliminated ? <Skull size={30} /> : <Trophy size={30} />}
            </div>

            {currentParticipant.eliminated && (
              <div className="w-full p-3 rounded-2xl bg-[#FFDAD6] dark:bg-[#3B171B] border border-[#F2B8B5] dark:border-[#692B31] text-[#410002] dark:text-[#FFDAD6] text-xs sm:text-sm font-black">
                {session.gameMode === 'millionaire'
                  ? `توقّفت مسيرتك عند السؤال ${currentParticipant.answeredCount} — رصيدك المضمون من محطة الأمان: ${getMillionairePrizeLabel(
                      currentParticipant.correctCount,
                      true
                    )} نقطة`
                  : session.gameMode === 'pass_torch'
                  ? `انطفأت الشعلة! تمكنت من تمرير ${currentParticipant.correctCount} إجابة صحيحة قبل الانطفاء`
                  : `نفدت قلوبك! أُقصيت من تحدي البقاء بعد السؤال ${currentParticipant.answeredCount} من ${session.questions.length}`}
              </div>
            )}

            {session.gameMode === 'millionaire' && !currentParticipant.eliminated && (
              <div className="w-full p-3 rounded-2xl bg-[#FEF3C7] dark:bg-[#3B2E12] border border-[#F59E0B] dark:border-[#B45309] text-[#78350F] dark:text-[#FDE68A] text-xs sm:text-sm font-black flex items-center justify-center gap-2">
                <Crown size={18} />
                <span>
                  جائزتك النهائية في من سيربح المليون:{' '}
                  <span className="font-mono text-base">
                    {getMillionairePrizeLabel(currentParticipant.correctCount, false)}
                  </span>{' '}
                  نقطة!
                </span>
              </div>
            )}

            <div>
              <span className="text-xs font-bold text-[#747775] dark:text-[#8F99AD]">الترتيب الحالي</span>
              <h2 className="text-3xl font-black text-[#3949AB] dark:text-[#A4B7FF] mt-0.5">
                {myRank > 0 ? `المركز #${myRank}` : 'تم حفظ النتيجة'}
              </h2>
              {totalCount > 0 && myRank > 0 && (
                <p className="text-xs font-bold text-[#747775] dark:text-[#8F99AD] mt-0.5">
                  من أصل {totalCount} تلميذ مشارك
                </p>
              )}
              <p className="text-sm font-bold text-[#1F1F1F] dark:text-[#E6EAF2] mt-1">
                {currentParticipant.fullName} ({currentParticipant.className})
              </p>
              {isTeamBasedLiveMode(session.gameMode) && currentParticipant.teamName && (() => {
                const pal = getTeamPalette(currentParticipant.teamId, currentParticipant.teamName);
                return (
                  <span
                    className="inline-flex items-center gap-1 mt-1.5 text-xs font-black px-3 py-1 rounded-full border"
                    style={{
                      backgroundColor: isDark ? pal.darkBg : pal.bg,
                      borderColor: isDark ? pal.darkBorder : pal.border,
                      color: isDark ? pal.darkText : pal.text,
                    }}
                  >
                    {isClassBattleSession(session) ? <School size={12} /> : <Swords size={12} />}{' '}
                    {currentParticipant.teamName}
                  </span>
                );
              })()}
              {session.gameMode === 'survival' && (
                <div className="mt-2 flex justify-center">
                  <SurvivalHearts
                    livesLeft={currentParticipant.livesLeft ?? (session.maxLives || 3)}
                    maxLives={session.maxLives || 3}
                    eliminated={currentParticipant.eliminated}
                    size={18}
                  />
                </div>
              )}
            </div>

            <div className="w-full grid grid-cols-2 gap-2.5 pt-1">
              <div className="p-3 rounded-2xl bg-[#E8EAF6] dark:bg-[#252E52] border border-[#C5CAE9] dark:border-[#3F4D82]">
                <span className="text-xs font-bold text-[#3949AB] dark:text-[#A4B7FF] block">النتيجة الكلية</span>
                <span className="text-2xl font-black text-[#1A237E] dark:text-[#DCE2FF] tabular-nums">
                  {currentParticipant.score}
                </span>
              </div>
              <div className="p-3 rounded-2xl bg-[#E6F4EA] dark:bg-[#0F2E24] border border-[#A8DAB5] dark:border-[#1E5641]">
                <span className="text-xs font-bold text-[#006C4C] dark:text-[#6EE7B7] block">إجابات صحيحة</span>
                <span className="text-2xl font-black text-[#003825] dark:text-[#A7F3D0] tabular-nums">
                  {currentParticipant.correctCount}/{session.questions.length}
                </span>
              </div>
            </div>
          </Card>

          {isTwoTeamArenaMode(session.gameMode) && teamStandings.length > 0 && (
            <LiveTugOfWarArena
              standings={teamStandings}
              isFinished={session.status === 'finished'}
              myTeamId={currentParticipant.teamId}
              gameMode={session.gameMode}
              arenaTheme={resolveArenaTheme(session.gameMode, session.arenaTheme)}
              tugMatchMode={session.tugMatchMode}
              teamAName={session.tugTeamAName}
              teamBName={session.tugTeamBName}
            />
          )}

          {(session.gameMode === 'teams' || session.gameMode === 'class_battle') &&
            teamStandings.length > 0 && (
              <TeamBattleBoard
                mode={isClassBattleSession(session) ? 'class_battle' : 'teams'}
                standings={teamStandings}
                isFinished={session.status === 'finished'}
                myTeamId={currentParticipant.teamId}
              />
            )}

          {session.gameMode === 'survival' && (
            <SurvivalSummaryBar
              totalCount={survivalStats.total}
              survivorsCount={survivalStats.survivorsCount}
              eliminatedCount={survivalStats.eliminatedCount}
              maxLives={session.maxLives || 3}
              isFinished={session.status === 'finished'}
            />
          )}

          <StudentRematchBanner
            rematch={rematchSummary}
            onJoinRematch={handleJoinRematchRoom}
          />

          <SeriesBanner
            session={session}
            teamAName={session.tugTeamAName}
            teamBName={session.tugTeamBName}
          />

          {rankingsList.length > 0 && (
            <MicroAwardsStrip
              awards={computeRoundMicroAwardsFromRankings(rankingsList)}
              currentUserId={currentParticipant.participantId}
            />
          )}

          {session.gameMode === 'boss_raid' && (
            <BossRaidArenaBoard
              arena={arenaSummary}
              bossMaxHp={session.bossMaxHp || Math.max(400, Math.max(1, totalCount) * 80)}
              compact
            />
          )}
          {session.gameMode === 'territory_grid' && (
            <TerritoryGridBoard
              arena={arenaSummary}
              standings={teamStandings}
              myTeamId={currentParticipant.teamId}
              compact
            />
          )}
          {session.gameMode === 'relay_chain' && (
            <RelayChainBoard
              arena={arenaSummary}
              myTeamId={currentParticipant.teamId}
              compact
            />
          )}

          {/* Vertical Live Class Ranking */}
          <Card className="shrink-0 flex flex-col p-4">
            <div className="shrink-0 flex flex-wrap justify-between items-center gap-2 mb-2.5 pb-2 border-b border-[#E0E2EC] dark:border-[#2C3548]">
              <h3 className="font-black text-base text-[#1F1F1F] dark:text-[#E6EAF2] flex items-center gap-2">
                <Trophy size={18} className="text-[#E65100] dark:text-[#FFB74D]" />
                قائمة النتائج والترتيب ({totalCount})
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                {rankingsList.length > 0 && (
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={ImageDown}
                    disabled={isExportingImage}
                    onClick={handleDownloadResultsImage}
                  >
                    {isExportingImage ? 'جاري التجهيز...' : 'تحميل كصورة'}
                  </Button>
                )}
                <Badge color={session.status === 'finished' ? 'green' : 'slate'}>
                  {session.status === 'finished' ? 'الترتيب النهائي' : 'تحديث مباشر...'}
                </Badge>
              </div>
            </div>

            {rankingsList.length > 8 && (
              <div className="shrink-0 mb-2 relative">
                <Search
                  size={15}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#747775] dark:text-[#8F99AD]"
                />
                <input
                  type="text"
                  value={leaderboardSearch}
                  onChange={(e) => {
                    setLeaderboardSearch(e.target.value);
                    setLeaderboardLimit(50);
                  }}
                  placeholder="ابحث عن اسمك أو اسم زميلك في الترتيب..."
                  className="w-full pr-9 pl-3 py-1.5 rounded-full bg-[#F8FAFD] dark:bg-[#131924] border border-[#C4C7C5] dark:border-[#39445C] text-xs font-semibold text-[#1F1F1F] dark:text-[#E6EAF2] outline-none focus:border-[#3949AB] dark:focus:border-[#8FA4FF]"
                />
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              {rankingsList.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center text-[#747775] dark:text-[#8F99AD] py-8 space-y-2">
                  <Sparkles className="animate-spin text-[#3949AB] dark:text-[#A4B7FF]" size={26} />
                  <p className="text-sm font-bold text-[#444746] dark:text-[#B6C0D2]">
                    جاري تجميع نتائج المشاركين وتحديث الترتيب العام...
                  </p>
                </div>
              ) : filteredRankings.length === 0 ? (
                <div className="py-8 text-center text-xs font-bold text-[#747775] dark:text-[#8F99AD]">
                  لا توجد نتائج مطابقة للبحث "{leaderboardSearch}"
                </div>
              ) : (
                <>
                  {filteredRankings.slice(0, leaderboardLimit).map((p) => {
                    const realIdx = rankingsList.findIndex((r) => r.id === p.id);
                    const idx = realIdx >= 0 ? realIdx : 0;
                    const isMe = p.id === currentParticipant.participantId;
                    const teamPalette =
                      isTeamBasedLiveMode(session.gameMode) && p.tm
                        ? getTeamPalette(p.tid, p.tm)
                        : null;
                    return (
                      <div
                        key={p.id}
                        className={`flex items-center justify-between gap-2 p-2.5 rounded-2xl border ${
                          isMe
                            ? 'bg-[#E8EAF6] dark:bg-[#252E52] border-[#3949AB] ring-1 ring-[#3949AB]/40'
                            : p.el
                            ? 'bg-[#FFF5F4] dark:bg-[#2B1417] border-[#F2B8B5] dark:border-[#692B31]'
                            : 'bg-[#F8FAFD] dark:bg-[#131924] border-[#E0E2EC] dark:border-[#2C3548]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-7 h-7 rounded-full flex items-center justify-center font-black text-xs shrink-0 ${
                              idx === 0
                                ? 'bg-[#FFF3E0] dark:bg-[#332412] text-[#E65100] dark:text-[#FFB74D]'
                                : idx === 1
                                ? 'bg-[#E8EAF6] dark:bg-[#252E52] text-[#1A237E] dark:text-[#DCE2FF]'
                                : idx === 2
                                ? 'bg-[#FFE0B2] dark:bg-[#463016] text-[#7A3800] dark:text-[#FFCC80]'
                                : 'bg-white dark:bg-[#171D29] text-[#444746] dark:text-[#B6C0D2] border border-[#DADCE0] dark:border-[#283144]'
                            }`}
                          >
                            {idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : idx + 1}
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="font-bold text-sm text-[#1F1F1F] dark:text-[#E6EAF2] truncate inline-flex items-center gap-1">
                                <span>
                                  {p.n} {isMe && '(أنت)'}
                                </span>
                                <StudentAchievementStars goldStars={p.gs} silverStars={p.ss} />
                              </p>
                              {teamPalette && p.tm && (
                                <span
                                  className="text-[10px] font-black px-2 py-0.5 rounded-full border shrink-0"
                                  style={{
                                    backgroundColor: isDark ? teamPalette.darkBg : teamPalette.bg,
                                    borderColor: isDark ? teamPalette.darkBorder : teamPalette.border,
                                    color: isDark ? teamPalette.darkText : teamPalette.text,
                                  }}
                                >
                                  {p.tm}
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-[#444746] dark:text-[#B6C0D2]">{p.c}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {session.gameMode === 'survival' && (
                            <SurvivalHearts
                              livesLeft={
                                typeof p.lv === 'number' ? p.lv : session.maxLives || 3
                              }
                              maxLives={session.maxLives || 3}
                              eliminated={p.el}
                              size={13}
                            />
                          )}
                          {session.gameMode === 'millionaire' && (
                            <span className="text-[11px] font-black px-2 py-0.5 rounded-full bg-[#FEF3C7] dark:bg-[#3B2E12] text-[#78350F] dark:text-[#FDE68A] tabular-nums">
                              {getMillionairePrizeLabel(p.k, p.el)}
                            </span>
                          )}
                          <span className="text-xs font-bold text-[#747775] dark:text-[#8F99AD]">
                            {p.el
                              ? session.gameMode === 'pass_torch'
                                ? 'انطفأت'
                                : 'توقّف'
                              : p.f
                              ? 'أنهى'
                              : `${p.a}/${session.questions.length}`}
                          </span>
                          <span className="px-2.5 py-1 rounded-full bg-[#3949AB] text-white font-black text-xs tabular-nums">
                            {p.s} نقطة
                          </span>
                        </div>
                      </div>
                    );
                  })}

                  {filteredRankings.length > leaderboardLimit && (
                    <div className="flex justify-center gap-2 py-2">
                      <button
                        type="button"
                        onClick={() => setLeaderboardLimit((n) => n + 50)}
                        className="px-3.5 py-1.5 rounded-full bg-[#E8EAF6] dark:bg-[#252E52] text-[#1A237E] dark:text-[#DCE2FF] text-xs font-bold hover:bg-[#DCE0F4] dark:hover:bg-[#2F3B68]"
                      >
                        عرض المزيد ({filteredRankings.length - leaderboardLimit} متبقي)
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </Card>
        </div>
      </div>
    );
  }

  // 5. Active Synchronized Question Answering
  const mappedQuestionIdx = resolveQuestionIndex(currentParticipant.currentIndex);
  const currentQ = session.questions[mappedQuestionIdx];
  if (!currentQ) {
    return null;
  }

  const isAnswered = selectedOption !== null;
  const isCorrectChoice = lastAnswerCorrect;

  const activeTeamPalette =
    isTeamBasedLiveMode(session.gameMode) && currentParticipant.teamName
      ? getTeamPalette(currentParticipant.teamId, currentParticipant.teamName)
      : null;
  const activeMaxLives = Math.min(5, Math.max(1, session.maxLives || 3));
  const activeLivesLeft =
    typeof currentParticipant.livesLeft === 'number'
      ? currentParticipant.livesLeft
      : activeMaxLives;
  const displayedLivesLeft =
    session.gameMode === 'survival' && isAnswered && !isCorrectChoice
      ? Math.max(0, activeLivesLeft - 1)
      : activeLivesLeft;

  const questionTimeBudget = getSessionQuestionTimeBudget(
    session,
    session.gameMode === 'knockout_wheel' ? knockoutActiveStep : currentParticipant.currentIndex
  );
  const effectiveDurationSec =
    session.gameMode === 'surprise_wheel' && wheelModifier?.timeOverride
      ? wheelModifier.timeOverride
      : session.gameMode === 'surprise_wheel' && wheelModifier?.extraSeconds
      ? questionTimeBudget.durationSeconds + wheelModifier.extraSeconds
      : questionTimeBudget.durationSeconds;
  const timerRatio = Math.max(
    0,
    Math.min(1, questionTimer / Math.max(1, effectiveDurationSec))
  );
  const timerBarColorClass =
    questionTimer <= 5
      ? 'bg-[#BA1A1A]'
      : questionTimeBudget.isSpeedChallenge && timerRatio <= 0.45
      ? 'bg-[#D97706]'
      : questionTimeBudget.stage === 'turbo'
      ? 'bg-[#D97706]'
      : 'bg-[#3949AB]';
  const speedStageLabel =
    questionTimeBudget.stage === 'turbo'
      ? 'سرعة قصوى'
      : questionTimeBudget.stage === 'accelerating'
      ? 'تسارع متوسط'
      : 'بداية سريعة';

  const torchStartedAtMs = extractTimestampMs(session.startedAt, torchFallbackStartRef.current);
  const currentMillionaireStep =
    MILLIONAIRE_LADDER[Math.min(MILLIONAIRE_LADDER.length - 1, currentParticipant.currentIndex)];
  const currentMillionaireBanked = getMillionairePrizeLabel(currentParticipant.correctCount, false);
  const isCurrentMcq = (!currentQ.type || currentQ.type === 'mcq') && currentQ.options.length >= 4;
  const isWaitingForWheelSpin =
    (session.gameMode === 'surprise_wheel' && !wheelModifier) || showHeistVaultModal;
  const isCurrentGoldenQuestion =
    session.gameMode !== 'knockout_wheel' &&
    session.gameMode !== 'surprise_wheel' &&
    isGoldenQuestionIndex(
      currentParticipant.currentIndex,
      session.questions.length,
      session.enableGoldenQuestion !== false
    );
  const questionUrgencyLevel = getTimeUrgencyLevel(questionTimer, effectiveDurationSec, {
    active: !isAnswered && !isWaitingForWheelSpin,
    warningAt: Math.min(9, Math.max(7, Math.ceil(effectiveDurationSec * 0.35))),
    criticalAt: 5,
    finalAt: 3,
  });
  const combinedUrgencyLevel =
    session.gameMode === 'pass_torch'
      ? maxTimeUrgency(questionUrgencyLevel, torchUrgencyLevel)
      : questionUrgencyLevel;

  return (
    <div className="h-full min-h-0 flex flex-col gap-1.5 sm:gap-2.5 overflow-hidden">
      <TimeUrgencyGlow level={combinedUrgencyLevel} />
      <div className="shrink-0 flex items-center justify-between gap-1.5 sm:gap-2 bg-white dark:bg-[#171D29] px-2.5 py-1.5 sm:px-4 sm:py-2.5 rounded-2xl sm:rounded-[20px] md-elevation-1 border border-[#E0E2EC] dark:border-[#2C3548]">
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
          <span className="px-2 py-0.5 rounded-full bg-[#E8EAF6] dark:bg-[#252E52] text-[#1A237E] dark:text-[#DCE2FF] text-[11px] sm:text-xs font-black truncate max-w-[110px] sm:max-w-[190px] inline-flex items-center gap-1">
            <span className="truncate">{currentParticipant.fullName}</span>
            <StudentAchievementStars
              goldStars={myAchievement?.goldStars}
              silverStars={myAchievement?.silverStars}
            />
          </span>
          {activeTeamPalette && currentParticipant.teamName && (
            <span
              className="text-[10px] sm:text-xs font-black px-1.5 sm:px-2.5 py-0.5 rounded-full border truncate max-w-[82px] sm:max-w-none"
              style={{
                backgroundColor: isDark ? activeTeamPalette.darkBg : activeTeamPalette.bg,
                borderColor: isDark ? activeTeamPalette.darkBorder : activeTeamPalette.border,
                color: isDark ? activeTeamPalette.darkText : activeTeamPalette.text,
              }}
            >
              {isClassBattleSession(session) ? '🏫' : '⚔️'} {currentParticipant.teamName}
            </span>
          )}
          <span className="text-[11px] sm:text-xs font-bold text-[#444746] dark:text-[#B6C0D2] tabular-nums shrink-0">
            <span className="hidden sm:inline">السؤال </span>
            {session.gameMode === 'knockout_wheel' && knockoutTournament
              ? `${Math.min(knockoutTournament.questionsPerDuel, knockoutActiveStep + 1)}/${knockoutTournament.questionsPerDuel}`
              : `${currentParticipant.currentIndex + 1}/${session.questions.length}`}
          </span>
          {isTwoTeamArenaMode(session.gameMode) && (
            <span className="hidden md:inline-flex text-[11px] font-bold text-[#3949AB] dark:text-[#A4B7FF] bg-[#EEF2FA] dark:bg-[#1E2534] px-2 py-0.5 rounded-full shrink-0">
              مسار #{(tugSeatOffset ?? 0) + 1} · متكافئ مع المنافس ومختلف داخل فريقك
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          {session.gameMode === 'survival' && (
            <div className="px-1.5 sm:px-2.5 py-0.5 sm:py-1 rounded-full bg-[#FFF5F4] dark:bg-[#2B1417] border border-[#F2B8B5] dark:border-[#692B31] flex items-center">
              <SurvivalHearts
                livesLeft={displayedLivesLeft}
                maxLives={activeMaxLives}
                eliminated={displayedLivesLeft === 0}
                size={13}
              />
            </div>
          )}
          {session.gameMode === 'millionaire' && (
            <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#FEF3C7] dark:bg-[#3B2E12] text-[#78350F] dark:text-[#FDE68A] text-xs font-black tabular-nums">
              <Crown size={12} /> {currentMillionaireBanked}
            </span>
          )}
          {questionTimeBudget.isSpeedChallenge && (
            <span className="hidden sm:inline-flex items-center gap-1 text-xs font-black text-[#B45309] dark:text-[#FBBF24] tabular-nums">
              <Zap size={13} />
              <span>{speedStageLabel}</span>
              {questionTimeBudget.reductionFromStart > 0 && (
                <span className="text-[11px] font-bold opacity-90">
                  (-{questionTimeBudget.reductionFromStart}ث)
                </span>
              )}
            </span>
          )}
          {(currentParticipant.streakCount || 0) >= 2 && session.enableStreakCombo !== false && (
            <span className="px-2 py-0.5 rounded-full bg-[#FEE2E2] dark:bg-[#331619] text-[#B91C1C] dark:text-[#FCA5A5] text-[10px] sm:text-xs font-black tabular-nums">
              🔥 ×{currentParticipant.streakCount}
            </span>
          )}
          <span className="px-2 py-0.5 rounded-full bg-[#E6F4EA] dark:bg-[#0F2E24] text-[#00553B] dark:text-[#86EFAC] text-[11px] sm:text-xs font-black tabular-nums">
            {currentParticipant.score} ن
          </span>
          <span
            className={`px-2 py-0.5 rounded-full text-[11px] sm:text-xs font-black inline-flex items-center gap-1 tabular-nums ${
              questionTimer <= 5
                ? 'bg-[#FFDAD6] dark:bg-[#3B171B] text-[#8C1D18] dark:text-[#FFB4AB]'
                : questionTimeBudget.isSpeedChallenge
                ? 'bg-[#FEF3C7] dark:bg-[#3B2E12] text-[#92400E] dark:text-[#FDE68A]'
                : 'bg-[#EEF2FA] dark:bg-[#1E2534] text-[#1F1F1F] dark:text-[#E6EAF2]'
            }`}
          >
            <Timer size={12} /> {questionTimer}ث
          </span>
        </div>
      </div>

      {/* Mode-Specific Live Arena / Status Banners */}
      {isActivelyDuelingKnockout && knockoutTournament && (
        <KnockoutStudentDuelBanner
          tournament={knockoutTournament}
          myUid={knockoutMyUid}
          myFullName={currentParticipant.fullName}
          localRoundScore={knockoutRoundScore}
          activeStep={knockoutActiveStep}
          questionTimer={questionTimer}
          questionDurationSeconds={effectiveDurationSec}
        />
      )}

      {isTwoTeamArenaMode(session.gameMode) && teamStandings.length > 0 && (
        <div className="shrink-0">
          <LiveTugOfWarArena
            compact
            standings={teamStandings}
            isFinished={false}
            myTeamId={currentParticipant.teamId}
            gameMode={session.gameMode}
            arenaTheme={resolveArenaTheme(session.gameMode, session.arenaTheme)}
            tugMatchMode={session.tugMatchMode}
            teamAName={session.tugTeamAName}
            teamBName={session.tugTeamBName}
          />
        </div>
      )}

      {isClassBattleSession(session) && teamStandings.length > 0 && (
        <div className="shrink-0 bg-white dark:bg-[#171D29] px-2.5 py-1.5 sm:px-3.5 sm:py-2 rounded-2xl border border-[#E0E2EC] dark:border-[#2C3548] flex items-center gap-2 overflow-x-auto custom-scroll">
          <span className="shrink-0 inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-black text-[#3949AB] dark:text-[#A4B7FF] bg-[#EEF2FA] dark:bg-[#1E2534] px-2 py-0.5 rounded-full">
            <School size={11} /> ترتيب الأقسام
          </span>
          <div className="flex items-center gap-1.5 min-w-0">
            {teamStandings.map((cls, idx) => {
              const isMine = currentParticipant.teamId === cls.teamId;
              return (
                <div
                  key={cls.teamId}
                  className={`shrink-0 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[10px] sm:text-[11px] font-black tabular-nums ${
                    isMine ? 'ring-1 ring-offset-1 ring-[#3949AB] dark:ring-[#8FA4FF] dark:ring-offset-[#171D29]' : ''
                  }`}
                  style={{
                    backgroundColor: isDark ? cls.palette.darkBg : cls.palette.bg,
                    borderColor: isDark ? cls.palette.darkBorder : cls.palette.border,
                    color: isDark ? cls.palette.darkText : cls.palette.text,
                  }}
                >
                  <span>{idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`}</span>
                  <span className="max-w-[90px] truncate">{cls.teamName}</span>
                  <span
                    className="px-1.5 py-0.2 rounded-full text-white text-[10px]"
                    style={{
                      backgroundColor: isDark ? cls.palette.darkAccent : cls.palette.accent,
                    }}
                  >
                    {cls.totalScore}
                  </span>
                </div>
              );
            })}
          </div>
          <span className="hidden md:inline-flex shrink-0 mr-auto text-[10px] font-bold text-[#747775] dark:text-[#8F99AD]">
            نفس الأسئلة لكل القسم
          </span>
        </div>
      )}

      {session.gameMode === 'pass_torch' && (
        <div className="shrink-0">
          <LiveTorchStatusBanner
            compact
            startedAtMs={torchStartedAtMs}
            torchDurationSeconds={session.torchDurationSeconds || 90}
            penaltySeconds={torchPenaltySec}
            passPulseCount={currentParticipant.correctCount}
            isFinished={Boolean(currentParticipant.finished)}
            onUrgencyChange={setTorchUrgencyLevel}
            onTorchExpired={() =>
              handleFinishEarly(true, 'انطفأت الشعلة! تم حفظ عدد تمريراتك الصحيحة.')
            }
          />
        </div>
      )}

      {session.gameMode === 'millionaire' && (
        <div className="shrink-0 rounded-2xl sm:rounded-[20px] border border-[#F59E0B]/60 dark:border-[#785716] bg-[#FFFDF5] dark:bg-[#1E1A12] p-1.5 sm:p-3 space-y-1 sm:space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
            <div className="flex items-center gap-1.5 text-[11px] sm:text-xs font-black text-[#78350F] dark:text-[#FDE68A] tabular-nums">
              <Crown size={14} className="text-[#D97706] dark:text-[#FBBF24] shrink-0" />
              <span>
                <span className="hidden sm:inline">قيمة السؤال: </span>
                <strong className="font-mono text-xs sm:text-sm">{currentMillionaireStep?.prize || '1,000,000'}</strong>
                {currentMillionaireStep?.safe ? ' ⭐' : ''}
              </span>
            </div>

            <div className="flex items-center gap-1 sm:gap-1.5">
              <button
                type="button"
                disabled={millionaireUsed5050 || isAnswered || !isCurrentMcq}
                onClick={handleUseMillionaire5050}
                className="px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg sm:rounded-xl text-[10px] sm:text-[11px] font-black inline-flex items-center gap-1 bg-[#E8EAF6] dark:bg-[#252E52] text-[#1A237E] dark:text-[#DCE2FF] border border-[#C5CAE9] dark:border-[#3F4D82] disabled:opacity-40 hover:bg-[#DCE0F4] dark:hover:bg-[#2F3B68] transition-colors"
              >
                <Scissors size={11} /> 50:50
              </button>
              <button
                type="button"
                disabled={millionaireUsedExtraTime || isAnswered}
                onClick={handleUseMillionaireExtraTime}
                className="px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg sm:rounded-xl text-[10px] sm:text-[11px] font-black inline-flex items-center gap-1 bg-[#E0F2F1] dark:bg-[#0F2E28] text-[#004D40] dark:text-[#80CBC4] border border-[#80CBC4] dark:border-[#1E5D50] disabled:opacity-40 hover:bg-[#B2DFDB] dark:hover:bg-[#17423A] transition-colors"
              >
                <Timer size={11} /> +15ث
              </button>
              <button
                type="button"
                disabled={millionaireUsedAudience || isAnswered || !isCurrentMcq}
                onClick={handleUseMillionaireAudience}
                className="px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg sm:rounded-xl text-[10px] sm:text-[11px] font-black inline-flex items-center gap-1 bg-[#F3E5F5] dark:bg-[#2F193E] text-[#4A148C] dark:text-[#E1BEE7] border border-[#CE93D8] dark:border-[#63337A] disabled:opacity-40 hover:bg-[#E1BEE7] dark:hover:bg-[#3F2352] transition-colors"
              >
                <BarChart3 size={11} /> الجمهور
              </button>
              {currentParticipant.correctCount > 0 && !isAnswered && (
                <button
                  type="button"
                  disabled={isFinishingEarly}
                  onClick={() =>
                    handleFinishEarly(
                      false,
                      `انسحبت بذكاء! تم تثبيت رصيدك: ${currentMillionaireBanked} نقطة`
                    )
                  }
                  className="px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg sm:rounded-xl text-[10px] sm:text-[11px] font-black inline-flex items-center gap-1 bg-[#FEF3C7] dark:bg-[#3B2E12] text-[#92400E] dark:text-[#FDE68A] border border-[#F59E0B] disabled:opacity-40 hover:bg-[#FDE68A] dark:hover:bg-[#523E17] transition-colors"
                >
                  انسحاب
                </button>
              )}
            </div>
          </div>

          {audiencePoll && (
            <div className="grid grid-cols-4 gap-1 sm:gap-1.5 pt-1 border-t border-[#F59E0B]/30">
              {audiencePoll.map((pct, i) => (
                <div
                  key={i}
                  className="px-1.5 sm:px-2 py-0.5 sm:py-1 rounded-lg bg-white/80 dark:bg-[#171D29]/80 border border-[#E0E2EC] dark:border-[#2C3548] text-[10px] sm:text-[11px] tabular-nums"
                >
                  <div className="flex justify-between font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                    <span>{['أ', 'ب', 'ج', 'د'][i] || i + 1}</span>
                    <span>{pct}%</span>
                  </div>
                  <div className="h-1 sm:h-1.5 rounded-full bg-black/10 dark:bg-white/10 mt-0.5 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#3949AB] dark:bg-[#8FA4FF]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {session.gameMode === 'surprise_wheel' && wheelModifier && (
        <div
          className="shrink-0 px-2.5 py-1 sm:px-3.5 sm:py-2 rounded-xl sm:rounded-2xl text-white flex items-center justify-between gap-2 text-[11px] sm:text-xs font-black"
          style={{ backgroundColor: wheelModifier.color }}
        >
          <span className="flex items-center gap-1.5 shrink-0">
            {wheelModifier.secondChance ? <Shield size={14} /> : <RotateCw size={14} />}
            <span>{wheelModifier.label}</span>
          </span>
          <span className="font-bold opacity-95 truncate text-[10px] sm:text-xs">
            {wheelModifier.secondChance && wheelSecondChanceUsed
              ? 'استُخدم درع الفرصة الثانية'
              : wheelModifier.description}
          </span>
        </div>
      )}

      {session.gameMode === 'boss_raid' && (
        <div className="shrink-0">
          <BossRaidArenaBoard
            arena={arenaSummary}
            bossMaxHp={
              session.bossMaxHp ||
              Math.max(400, Math.max(1, summaryLeaderboard?.totalCount ?? rankingsList.length, 1) * 80)
            }
            compact
          />
        </div>
      )}

      {session.gameMode === 'territory_grid' && (
        <div className="shrink-0">
          <TerritoryGridBoard
            arena={arenaSummary}
            standings={teamStandings}
            myTeamId={currentParticipant.teamId}
            selectedCell={selectedGridCell}
            onSelectCell={(cellIdx) => setSelectedGridCell(cellIdx)}
            compact
          />
        </div>
      )}

      {session.gameMode === 'spot_bug' && (
        <div className="shrink-0">
          <SpotBugBanner
            streakCount={currentParticipant.streakCount || 0}
            correctCount={currentParticipant.correctCount}
          />
        </div>
      )}

      {session.gameMode === 'speed_duel' && (
        <div className="shrink-0">
          <SpeedDuelStudentClockBar
            pair={myDuelPair}
            myUid={currentParticipant.participantId}
            myLocalClockMs={duelClockMs}
          />
        </div>
      )}

      {session.gameMode === 'relay_chain' && (
        <div className="shrink-0">
          <RelayChainBoard
            arena={arenaSummary}
            myTeamId={currentParticipant.teamId}
            myRoleIndex={getRelayRoleForParticipant(
              currentParticipant.participantId,
              rankingsList
                .filter((r) => r.tid === currentParticipant.teamId)
                .map((r) => ({ participantId: r.id }))
            )}
            compact
          />
        </div>
      )}

      {/* Surprise Wheel Spin Gate BEFORE revealing the question */}
      {session.gameMode === 'surprise_wheel' && !wheelModifier ? (
        <StudentWheelSpinOverlay
          key={`wheel-${currentParticipant.currentIndex}`}
          questionNumber={currentParticipant.currentIndex + 1}
          totalQuestions={session.questions.length}
          onSelectModifier={handleWheelModifierSelected}
        />
      ) : (
        <Card className="flex-1 min-h-0 flex flex-col justify-between relative p-2.5 sm:p-4 md:p-6 overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1 sm:h-1.5 bg-[#E0E2EC] dark:bg-[#252E40] rounded-t-[20px] overflow-hidden">
            <div
              className={`h-full ${timerBarColorClass} transition-all duration-1000 ease-linear`}
              style={{
                width: `${timerRatio * 100}%`,
              }}
            />
          </div>

          <div className="flex-1 min-h-0 flex flex-col justify-between gap-1.5 sm:gap-3 mt-1 sm:mt-3">
            <div className="shrink-0">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <QuestionTypeBadge type={currentQ.type} />
                  {isCurrentGoldenQuestion && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#FFF8E1] dark:bg-[#332812] border border-[#F59E0B] text-[#B45309] dark:text-[#FDE68A] text-[11px] font-black">
                      ✨ السؤال الذهبي (×2 نقاط)
                    </span>
                  )}
                  {currentQ.topic && (
                    <span className="hidden sm:inline-flex">
                      <Badge color="slate">{currentQ.topic}</Badge>
                    </span>
                  )}
                </div>
                {questionTimeBudget.isSpeedChallenge && questionTimeBudget.reductionFromPrev > 0 && (
                  <span className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-black text-[#B45309] dark:text-[#FBBF24] tabular-nums">
                    <Zap size={11} />
                    {questionTimeBudget.durationSeconds}ث
                  </span>
                )}
              </div>
              <h2 className="text-sm sm:text-lg md:text-2xl font-bold text-[#1F1F1F] dark:text-[#E6EAF2] mt-1 mb-1 sm:mt-2 sm:mb-3 leading-snug">
                {currentQ.question}
              </h2>
            </div>

            <div className="flex-1 min-h-0 flex flex-col justify-center overflow-y-auto custom-scroll">
              {currentQ.type === 'equation_balance' && currentQ.equationId ? (
                <LiveEquationBalanceQuestion
                  key={`${currentQ.id}-${knockoutCurrentStepKey}-${questionResetNonce}`}
                  equationId={currentQ.equationId}
                  isAnswered={isAnswered || isVerifyingAnswer || isSubmittingAnswer}
                  onSubmitAnswer={submitQuestionAnswer}
                />
              ) : (
                <QuestionInteractive
                  key={`${currentQ.id}-${knockoutCurrentStepKey}-${questionResetNonce}`}
                  question={currentQ}
                  isAnswered={isAnswered}
                  selectedOption={selectedOption}
                  hiddenOptions={hiddenOptions}
                  revealedSolution={revealedSolution}
                  isVerifying={isVerifyingAnswer || isSubmittingAnswer}
                  onSubmitAnswer={handleInteractiveSubmitAnswer}
                  onSubmitSealedPayload={handleInteractiveSubmitSealed}
                />
              )}
            </div>
          </div>

          {isAnswered && (
            <div className="shrink-0 mt-1.5 pt-1.5 sm:mt-3 sm:pt-3 border-t border-[#E0E2EC] dark:border-[#2C3548] flex items-center justify-between gap-2 animate-pop-success">
              <div
                className={`flex items-center gap-2 sm:gap-3 px-2.5 py-1 sm:px-4 sm:py-2 rounded-xl sm:rounded-2xl border min-w-0 ${
                  isCorrectChoice
                    ? 'bg-[#E6F4EA] dark:bg-[#0F2E24] border-[#A8DAB5] dark:border-[#1E5641] text-[#003825] dark:text-[#A7F3D0]'
                    : 'bg-[#FFDAD6] dark:bg-[#3B171B] border-[#F2B8B5] dark:border-[#692B31] text-[#410002] dark:text-[#FFDAD6]'
                }`}
              >
                <span className="text-base sm:text-2xl leading-none shrink-0">{isCorrectChoice ? '😊' : '😔'}</span>
                <p className="text-xs sm:text-sm font-black truncate">
                  {isCorrectChoice
                    ? isTwoTeamArenaMode(session.gameMode) && currentParticipant.teamName
                      ? lastPointsEarned >= 20
                        ? `${TEAM_ARENA_META[resolveArenaTheme(session.gameMode, session.arenaTheme)].powerActionVerb}! (+${lastPointsEarned} لصالح ${currentParticipant.teamName})`
                        : `${TEAM_ARENA_META[resolveArenaTheme(session.gameMode, session.arenaTheme)].actionVerb}! (+${lastPointsEarned} لصالح ${currentParticipant.teamName})`
                      : isClassBattleSession(session) && currentParticipant.teamName
                      ? `أحسنت! (+${lastPointsEarned} لصالح قسم ${currentParticipant.teamName})`
                      : session.gameMode === 'teams' && currentParticipant.teamName
                      ? `أحسنت! (+${lastPointsEarned} لصالح ${currentParticipant.teamName})`
                      : session.gameMode === 'knockout_wheel'
                      ? `إجابة صحيحة سريعة! (+${lastPointsEarned} نقطة)`
                      : session.gameMode === 'pass_torch'
                      ? `تمريرة سريعة ناجحة! (+${lastPointsEarned} نقطة)`
                      : session.gameMode === 'equation_balance'
                      ? `موازنة دقيقة! (+${lastPointsEarned} نقطة)`
                      : `أحسنت! (+${lastPointsEarned} نقطة${lastBonusTags.golden ? ' · ذهبي ×2' : ''}${lastBonusTags.streak ? ' · سلسلة ×1.5' : ''})`
                    : selectedOption === -1
                    ? session.gameMode === 'survival'
                      ? 'انتهى الوقت! (-1 ❤️)'
                      : session.gameMode === 'pass_torch'
                      ? 'انتهى الوقت! (-3ث من فتيل الشعلة)'
                      : session.gameMode === 'millionaire'
                      ? 'انتهى الوقت! توقّفت عند محطة الأمان'
                      : 'انتهى الوقت! راجع دروسك'
                    : session.gameMode === 'survival'
                    ? 'إجابة خاطئة! (-1 ❤️)'
                    : session.gameMode === 'pass_torch'
                    ? 'إجابة خاطئة! (-3ث من فتيل الشعلة)'
                    : session.gameMode === 'millionaire'
                    ? 'إجابة خاطئة! تم حفظ رصيد محطة الأمان'
                    : 'راجع دروسك'}
                </p>
              </div>
              <span className="text-[11px] sm:text-xs font-bold text-[#747775] dark:text-[#8F99AD] shrink-0">
                {(session.gameMode === 'survival' && !isCorrectChoice && displayedLivesLeft === 0) ||
                (session.gameMode === 'millionaire' && !isCorrectChoice)
                  ? 'جاري عرض النتيجة النهائية...'
                  : session.gameMode === 'knockout_wheel' && knockoutTournament
                  ? knockoutActiveStep + 1 >= knockoutTournament.questionsPerDuel
                    ? 'أنهيت أسئلة المواجهة! جاري عرض النتيجة...'
                    : 'بانتظار خصمك للانتقال معاً للسؤال التالي...'
                  : 'جاري الانتقال للسؤال التالي...'}
              </span>
            </div>
          )}
        </Card>
      )}

      {showHeistVaultModal && session.gameMode === 'point_heist' && (
        <PointHeistVaultModal
          opponents={rankingsList.filter((r) => r.id !== currentParticipant.participantId)}
          onPickVault={(choice) => {
            setShowHeistVaultModal(false);
            void emitChallengeMove({
              moveType: 'heist',
              action: choice.action,
              ...(choice.targetUid ? { targetUid: choice.targetUid } : {}),
              ...(choice.targetName ? { targetName: choice.targetName } : {}),
              amount: choice.amount,
              isCorrect: true,
            });
            onNotify(
              choice.action === 'steal'
                ? `تم السطو على ${choice.amount} نقطة من ${choice.targetName || 'المنافس'}! 🏴‍☠️`
                : choice.action === 'shield'
                ? 'تم تفعيل الدرع الحديدي لحمايتك من السطو! 🛡️'
                : `ربحت كنزًا إضافيًا (+${choice.amount} نقطة)! 💎`
            );
          }}
        />
      )}
    </div>
  );
};
