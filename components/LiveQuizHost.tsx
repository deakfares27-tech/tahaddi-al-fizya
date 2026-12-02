import React, { useState, useEffect, useMemo, useRef } from 'react';
import { User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  serverTimestamp,
} from 'firebase/firestore';
import { QRCodeSVG } from 'qrcode.react';
import {
  QrCode,
  Play,
  Users,
  Trophy,
  Copy,
  Check,
  Timer,
  LogIn,
  Trash2,
  Home,
  Flag,
  Sparkles,
  CheckCircle2,
  Clock,
  ExternalLink,
  AlertCircle,
  ListChecks,
  CalendarClock,
  Search,
  Link2,
  ImageDown,
  SlidersHorizontal,
  Plus,
  Minus,
  Swords,
  Heart,
  Shield,
  LayoutGrid,
  CheckSquare,
  Square,
  X,
  Zap,
  Flame,
  Crown,
  RotateCw,
  FlaskConical,
  ArrowLeftRight,
  Rocket,
  Scale,
  Ship,
  Building2,
  Mountain,
  Target,
  Bell,
  School,
  Bot,
  Ban,
  RotateCcw,
  Bug,
  Grid,
} from 'lucide-react';
import { Button, Card, Badge, Input, Modal } from './UI';
import { QuestionCompactPreview, QuestionTypeBadge } from './QuestionInteractive';
import { SurvivalHearts, SurvivalSummaryBar, TeamBattleBoard } from './TeamBattleBoard';
import {
  LiveMillionaireLadderBoard,
  LiveTorchStatusBanner,
  LiveTugOfWarArena,
  getMillionairePrizeLabel,
  isTeamBasedLiveMode,
} from './LiveChallengeWidgets';
import {
  BossRaidArenaBoard,
  MicroAwardsStrip,
  PointHeistHostBoard,
  RelayChainBoard,
  SeriesBanner,
  SpeedDuelHostBoard,
  SpotBugBanner,
  TerritoryGridBoard,
  renderNewModeIcon,
} from './challenges/NewLiveArenas';
import {
  ChallengeArenaSummary,
  NEW_CHALLENGE_MODES,
  computeRoundMicroAwardsFromParticipants,
  isNewChallengeMode,
} from '../utils/challengeModes';
import { LiveSessionOrchestrator } from './LiveSessionOrchestrator';
import { MultiSessionDashboard } from './MultiSessionDashboard';
import { TEAM_ARENA_META } from './challenges/TeamVisualArenas';
import { CHEMICAL_EQUATIONS, DIFFICULTY_LABELS } from '../data/chemicalEquations';
import { pickBalancedRandomBatch, pickCustomPerTypeBatch } from '../utils/questionSelection';
import { downloadLeaderboardAsImage } from '../utils/leaderboardImage';
import {
  computeTeamStandings,
  getBattleClassesConfig,
  getTeamPalette,
  getTugTeamsConfig,
} from '../utils/teamStats';
import {
  buildSpeedCurvePreview,
  clampSpeedMinDuration,
  SPEED_MIN_DURATION_OPTIONS,
} from '../utils/speedChallenge';
import {
  dispatchChallengeWebPush,
  ensureAppPushVapidConfig,
} from '../utils/pushSync';
import {
  sealSessionQuestionsOnServer,
  shortenShareUrlSecure,
} from '../utils/sessionSecurity';
import { hasPublicApiServerForRemoteStudents } from '../utils/apiClient';
import { runSupervisorBotTick } from '../utils/botSimulation';
import { deleteLiveSessionCascade } from '../utils/firestoreCleanup';
import { banStudentAndDevice } from '../utils/banEnforcement';
import { useTheme } from '../utils/theme';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  signInSupervisorWithGoogle,
  signOutSupervisor,
} from '../firebase';
import {
  BattleClassOption,
  ClassGroup,
  EquationDifficultyFilter,
  GRADE_LEVEL_LABELS,
  GRADE_LEVEL_LIST,
  GradeLevel,
  LIVE_TEAM_PRESETS,
  LeaderboardEntry,
  LiveGameMode,
  LiveSession,
  LiveSessionQuestion,
  QUESTION_TYPE_LABELS,
  Question,
  QuestionType,
  SessionParticipant,
  StudentAchievement,
  TugMatchMode,
  TwoTeamArenaMode,
  getLiveGameModeDisplayLabel,
  isClassBattleSession,
  isTwoTeamArenaMode,
  resolveArenaTheme,
} from '../types';
import {
  KnockoutHostConsole,
  StudentAchievementStars,
} from './challenges/KnockoutWheelTournament';
import {
  fetchStudentAchievementsMap,
  getCachedStudentAchievement,
} from '../utils/studentAchievements';

interface LiveQuizHostProps {
  user: FirebaseUser | null;
  authReady: boolean;
  classes: ClassGroup[];
  activeClass: ClassGroup;
  questions: Question[];
  onBackHome: () => void;
  onNotify: (message: string, type?: 'success' | 'error') => void;
  onOpenStudentPreview?: (sessionId: string) => void;
}

const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRoomCode(): string {
  let code = '';
  const randomBytes =
    typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function'
      ? crypto.getRandomValues(new Uint8Array(6))
      : null;
  for (let i = 0; i < 6; i++) {
    const randVal = randomBytes ? randomBytes[i] : Math.floor(Math.random() * ROOM_CHARS.length);
    code += ROOM_CHARS[randVal % ROOM_CHARS.length];
  }
  return code;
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

function parseClockTimeToFutureMs(hhmm: string): number {
  const match = hhmm.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return -1;
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return -1;
  const now = new Date();
  const target = new Date(now);
  target.setHours(hh, mm, 0, 0);
  if (target.getTime() <= now.getTime()) {
    // Handle midnight rollover (e.g., 23:55 -> 00:05)
    if (now.getTime() - target.getTime() > 12 * 3600 * 1000) {
      target.setDate(target.getDate() + 1);
    } else {
      return -1;
    }
  }
  return target.getTime();
}

export const LiveQuizHost: React.FC<LiveQuizHostProps> = ({
  user,
  authReady,
  classes,
  activeClass,
  questions,
  onBackHome,
  onNotify,
  onOpenStudentPreview,
}) => {
  const { isDark } = useTheme();
  // Config state (supports 1 to 4 grade levels simultaneously)
  const [selectedLevels, setSelectedLevels] = useState<GradeLevel[]>([
    activeClass.level || '1am',
  ]);
  const selectedLevel: GradeLevel = selectedLevels[0] || '1am';
  const isMultiLevelSetup = selectedLevels.length > 1;

  const [quizTitle, setQuizTitle] = useState<string>(
    `تحدي الفيزياء — ${GRADE_LEVEL_LABELS[activeClass.level || '1am']}`
  );
  const [baseMultiTitle, setBaseMultiTitle] = useState<string>('تحدي الفيزياء');
  const [questionSelection, setQuestionSelection] = useState<string>('10');
  const [selectionMode, setSelectionMode] = useState<'auto' | 'per_type'>('auto');
  const [perTypeCounts, setPerTypeCounts] = useState<Record<QuestionType, number>>({
    mcq: 2,
    true_false: 2,
    matching: 2,
    drag_fill: 2,
    drag_word: 2,
    classify: 2,
    ordering: 2,
    find_error: 2,
  });
  const buildDefaultBattleClasses = (lvl: GradeLevel, teacherClasses: ClassGroup[]): string[] => {
    const matching = teacherClasses
      .filter((c) => c.level === lvl && c.name.trim().length > 0)
      .map((c) => c.name.trim().slice(0, 60));
    if (matching.length >= 2) return matching.slice(0, 10);
    const short = GRADE_LEVEL_LIST.find((g) => g.value === lvl)?.short || 'قسم ';
    return [`${short}1`, `${short}2`, `${short}3`];
  };

  const [gameMode, setGameMode] = useState<LiveGameMode>('classic');
  const [arenaTheme, setArenaTheme] = useState<TwoTeamArenaMode>('tug_of_war');
  const [teamCount, setTeamCount] = useState<number>(3);
  const [battleClassNames, setBattleClassNames] = useState<string[]>(() =>
    buildDefaultBattleClasses(activeClass.level || '1am', classes)
  );
  const [battleClassesCustomized, setBattleClassesCustomized] = useState<boolean>(false);
  const [editingBattleClasses, setEditingBattleClasses] = useState<BattleClassOption[] | null>(null);
  const [isSavingBattleClasses, setIsSavingBattleClasses] = useState<boolean>(false);
  const [tugMatchMode, setTugMatchMode] = useState<TugMatchMode>('open');
  const [tugTeamAName, setTugTeamAName] = useState<string>('فريق الذرة');
  const [tugTeamBName, setTugTeamBName] = useState<string>('فريق الطاقة');
  const [movingParticipantId, setMovingParticipantId] = useState<string | null>(null);
  const [isAutoBalancing, setIsAutoBalancing] = useState<boolean>(false);
  const [isAddingBot, setIsAddingBot] = useState<boolean>(false);
  const botNextActionMsRef = useRef<Record<string, number>>({});
  const botInFlightRef = useRef<Set<string>>(new Set());
  const isBotParticipant = (p: SessionParticipant) =>
    Boolean(p.isBot || p.participantId.startsWith('bot_'));
  const [maxLives, setMaxLives] = useState<number>(3);
  const [knockoutQuestionsPerDuel, setKnockoutQuestionsPerDuel] = useState<number>(3);
  const [seriesBestOf, setSeriesBestOf] = useState<number>(1);
  const [bossMaxHpConfig, setBossMaxHpConfig] = useState<number>(0);
  const [duelClockSeconds, setDuelClockSeconds] = useState<number>(60);
  const [enableGoldenQuestion, setEnableGoldenQuestion] = useState<boolean>(true);
  const [enableStreakCombo, setEnableStreakCombo] = useState<boolean>(true);
  const [arenaSummary, setArenaSummary] = useState<ChallengeArenaSummary | null>(null);
  const [isCreatingRematch, setIsCreatingRematch] = useState<boolean>(false);
  const [participantAchievements, setParticipantAchievements] = useState<
    Record<string, StudentAchievement>
  >({});

  useEffect(() => {
    if (!battleClassesCustomized) {
      setBattleClassNames(buildDefaultBattleClasses(selectedLevel, classes));
    }
  }, [selectedLevel, classes, battleClassesCustomized]);

  const handleSelectTugMatchMode = (nextMode: TugMatchMode) => {
    setTugMatchMode(nextMode);
    const activeMeta = TEAM_ARENA_META[arenaTheme] || TEAM_ARENA_META.tug_of_war;
    const allDefaultA = Object.values(TEAM_ARENA_META).map((m) => m.defaultTeamA);
    const allDefaultB = Object.values(TEAM_ARENA_META).map((m) => m.defaultTeamB);
    if (nextMode === 'gender_battle') {
      if (!tugTeamAName.trim() || allDefaultA.includes(tugTeamAName.trim())) {
        setTugTeamAName('فريق الذكور');
      }
      if (!tugTeamBName.trim() || allDefaultB.includes(tugTeamBName.trim())) {
        setTugTeamBName('فريق الإناث');
      }
    } else {
      if (!tugTeamAName.trim() || tugTeamAName.trim() === 'فريق الذكور' || allDefaultA.includes(tugTeamAName.trim())) {
        setTugTeamAName(activeMeta.defaultTeamA);
      }
      if (!tugTeamBName.trim() || tugTeamBName.trim() === 'فريق الإناث' || allDefaultB.includes(tugTeamBName.trim())) {
        setTugTeamBName(activeMeta.defaultTeamB);
      }
    }
  };

  const handleSelectArenaTheme = (nextArena: TwoTeamArenaMode) => {
    setArenaTheme(nextArena);
    if (gameMode !== 'two_team_arena') {
      setGameMode('two_team_arena');
    }
    if (tugMatchMode === 'open') {
      const nextMeta = TEAM_ARENA_META[nextArena];
      const allDefaultA = Object.values(TEAM_ARENA_META).map((m) => m.defaultTeamA);
      const allDefaultB = Object.values(TEAM_ARENA_META).map((m) => m.defaultTeamB);
      if (!tugTeamAName.trim() || allDefaultA.includes(tugTeamAName.trim())) {
        setTugTeamAName(nextMeta.defaultTeamA);
      }
      if (!tugTeamBName.trim() || allDefaultB.includes(tugTeamBName.trim())) {
        setTugTeamBName(nextMeta.defaultTeamB);
      }
    }
  };
  const [torchDurationSeconds, setTorchDurationSeconds] = useState<number>(90);
  const [equationDifficulty, setEquationDifficulty] = useState<EquationDifficultyFilter>('all');
  const [equationCount, setEquationCount] = useState<string>('8');
  const [questionDuration, setQuestionDuration] = useState<number>(20);
  const [speedChallenge, setSpeedChallenge] = useState<boolean>(false);
  const [speedMinDuration, setSpeedMinDuration] = useState<number>(8);
  const [countdownSeconds, setCountdownSeconds] = useState<number>(5);
  const [isScheduledLaunch, setIsScheduledLaunch] = useState<boolean>(false);
  const [scheduledStartTime, setScheduledStartTime] = useState<string>(() =>
    formatClockHHMM(Date.now() + 3 * 60 * 1000)
  );
  const [setupPreviewRemaining, setSetupPreviewRemaining] = useState<number>(180);
  const [syncBatchSize, setSyncBatchSize] = useState<1 | 5>(5);
  const [isAllQuestionsModalOpen, setIsAllQuestionsModalOpen] = useState<boolean>(false);

  // Multi-session live hub state
  const [allSupervisorSessions, setAllSupervisorSessions] = useState<LiveSession[]>([]);
  const [confirmedSessionIds, setConfirmedSessionIds] = useState<Set<string>>(() => new Set());
  const confirmedSessionIdsRef = useRef<Set<string>>(new Set());
  const openSessionsRef = useRef<LiveSession[]>([]);
  const inFlightTransitionsRef = useRef<Set<string>>(new Set());
  const [managedSessionIds, setManagedSessionIds] = useState<string[]>(() => {
    try {
      const raw = sessionStorage.getItem('host_managed_session_ids_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed.filter((id) => typeof id === 'string');
      }
      const legacy = sessionStorage.getItem('host_active_session_id');
      if (legacy) return [legacy];
    } catch {
      // ignore storage errors
    }
    return [];
  });
  const [dismissedSessionIds, setDismissedSessionIds] = useState<string[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>(() => {
    try {
      return sessionStorage.getItem('host_active_session_id') || '';
    } catch {
      return '';
    }
  });

  const dismissSessionFromHub = (sid: string) => {
    if (!sid) return;
    setDismissedSessionIds((prev) => (prev.includes(sid) ? prev : [...prev, sid]));
    setManagedSessionIds((prev) => prev.filter((id) => id !== sid));
  };
  const [hostViewMode, setHostViewMode] = useState<'setup' | 'overview' | 'detail'>(() => {
    try {
      const legacy = sessionStorage.getItem('host_active_session_id');
      return legacy ? 'detail' : 'setup';
    } catch {
      return 'setup';
    }
  });
  const [participantsBySession, setParticipantsBySession] = useState<
    Record<string, SessionParticipant[]>
  >({});
  const [countdownBySession, setCountdownBySession] = useState<Record<string, number>>({});
  const [autoLaunchBySession, setAutoLaunchBySession] = useState<Record<string, number | null>>({});

  const [isCreating, setIsCreating] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Lobby & Leaderboard scalability (search + pagination for 500+ students)
  const [lobbySearch, setLobbySearch] = useState<string>('');
  const [lobbyLimit, setLobbyLimit] = useState<number>(60);
  const [leaderboardSearch, setLeaderboardSearch] = useState<string>('');
  const [leaderboardLimit, setLeaderboardLimit] = useState<number>(60);
  const [exportingSessionId, setExportingSessionId] = useState<string | null>(null);

  // Lobby scheduled launch time input
  const [editStartTimeInput, setEditStartTimeInput] = useState<string>(() =>
    formatClockHHMM(Date.now() + 2 * 60 * 1000)
  );

  const isDevPreviewHost = useMemo(
    () => typeof window !== 'undefined' && window.location.origin.includes('://ais-dev-'),
    []
  );
  const defaultPublicOrigin = useMemo(() => {
    if (typeof window === 'undefined') return '';
    const origin = window.location.origin;
    return origin.includes('://ais-dev-') ? origin.replace('://ais-dev-', '://ais-pre-') : origin;
  }, []);
  const [savedCustomBaseUrl, setSavedCustomBaseUrl] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    try {
      return localStorage.getItem('host_custom_qr_base_url') || '';
    } catch {
      return '';
    }
  });
  const [qrBaseUrl, setQrBaseUrl] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    try {
      const saved = localStorage.getItem('host_custom_qr_base_url');
      if (saved && saved.trim()) return saved.trim();
    } catch {
      // ignore storage errors
    }
    return window.location.origin;
  });
  const [shareUrlStatus, setShareUrlStatus] = useState<
    'checking' | 'live' | 'requires_auth' | 'not_published'
  >(isDevPreviewHost ? 'checking' : 'live');
  const [showUrlEditor, setShowUrlEditor] = useState<boolean>(false);
  const [shortJoinUrl, setShortJoinUrl] = useState<string>('');
  const [isShorteningUrl, setIsShorteningUrl] = useState<boolean>(false);

  const checkShareUrlAvailability = async (isManual = false) => {
    if (!isDevPreviewHost) {
      setShareUrlStatus('live');
      return;
    }
    setShareUrlStatus('checking');
    try {
      const res = await fetch(
        `/api/check-share-url?url=${encodeURIComponent(defaultPublicOrigin)}`
      );
      if (res.ok) {
        const data = (await res.json()) as { reachable?: boolean; requiresAuth?: boolean };
        if (data.reachable) {
          if (!savedCustomBaseUrl) {
            setQrBaseUrl(defaultPublicOrigin);
          }
          if (data.requiresAuth) {
            setShareUrlStatus('requires_auth');
            if (isManual) {
              onNotify('الرابط العام مقيّد حالياً؛ اجعل إعداد Share عاماً للجميع.', 'error');
            }
          } else {
            setShareUrlStatus('live');
            if (isManual) {
              onNotify('تم التحقق بنجاح! الرابط العام يعمل مباشرة من دون فتح AI Studio.');
            }
          }
          return;
        }
      }
      setShareUrlStatus('not_published');
      if (!savedCustomBaseUrl) {
        setQrBaseUrl(window.location.origin);
      }
      if (isManual) {
        onNotify('الرابط العام غير منشور بعد؛ اضغط Share أعلى المنصة واختر Public.', 'error');
      }
    } catch {
      setShareUrlStatus('not_published');
      if (!savedCustomBaseUrl) {
        setQrBaseUrl(window.location.origin);
      }
      if (isManual) {
        onNotify('تعذر فحص الرابط العام حالياً.', 'error');
      }
    }
  };

  useEffect(() => {
    checkShareUrlAvailability(false);
  }, [isDevPreviewHost, defaultPublicOrigin]);

  const participantsBySessionRef = useRef<Record<string, SessionParticipant[]>>({});
  const initialSessionSyncDoneRef = useRef<boolean>(false);

  // Persist managedSessionIds & activeSessionId in sessionStorage
  useEffect(() => {
    try {
      sessionStorage.setItem('host_managed_session_ids_v1', JSON.stringify(managedSessionIds));
      if (activeSessionId) {
        sessionStorage.setItem('host_active_session_id', activeSessionId);
      } else {
        sessionStorage.removeItem('host_active_session_id');
      }
    } catch {
      // ignore storage errors
    }
  }, [managedSessionIds, activeSessionId]);

  // Sync default title when single selected level changes
  useEffect(() => {
    setQuizTitle(`تحدي الفيزياء — ${GRADE_LEVEL_LABELS[selectedLevel]}`);
  }, [selectedLevel]);

  const getPoolForLevel = (lvl: GradeLevel): Question[] => {
    const filtered = questions.filter((q) => q.level === lvl);
    return filtered.length > 0 ? filtered : questions;
  };

  const levelPool = useMemo(() => {
    const filtered = questions.filter((q) => q.level === selectedLevel);
    return filtered.length > 0 ? filtered : questions;
  }, [questions, selectedLevel]);

  const toggleLevelSelection = (lvl: GradeLevel) => {
    setSelectedLevels((prev) => {
      if (prev.includes(lvl)) {
        if (prev.length === 1) return prev; // Always keep at least one level selected
        return prev.filter((item) => item !== lvl);
      }
      const order: GradeLevel[] = ['1am', '2am', '3am', '4am'];
      return [...prev, lvl].sort((a, b) => order.indexOf(a) - order.indexOf(b));
    });
  };

  const selectAllFourLevels = () => {
    setSelectedLevels(['1am', '2am', '3am', '4am']);
  };

  const [usedIdsByLevel, setUsedIdsByLevel] = useState<Partial<Record<GradeLevel, number[]>>>(() => {
    try {
      const raw = localStorage.getItem('host_used_question_ids_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return {};
  });

  useEffect(() => {
    try {
      localStorage.setItem('host_used_question_ids_v1', JSON.stringify(usedIdsByLevel));
    } catch {
      // ignore storage errors
    }
  }, [usedIdsByLevel]);

  const unseenInLevelCount = useMemo(() => {
    const usedSet = new Set(usedIdsByLevel[selectedLevel] || []);
    return levelPool.filter((q) => !usedSet.has(q.id)).length;
  }, [levelPool, usedIdsByLevel, selectedLevel]);

  const availableByType = useMemo(() => {
    const counts: Record<QuestionType, number> = {
      mcq: 0,
      true_false: 0,
      matching: 0,
      drag_fill: 0,
      drag_word: 0,
      classify: 0,
      ordering: 0,
      find_error: 0,
    };
    levelPool.forEach((q) => {
      const t: QuestionType = q.type || 'mcq';
      counts[t] = (counts[t] || 0) + 1;
    });
    return counts;
  }, [levelPool]);

  const unseenByType = useMemo(() => {
    const usedSet = new Set(usedIdsByLevel[selectedLevel] || []);
    const counts: Record<QuestionType, number> = {
      mcq: 0,
      true_false: 0,
      matching: 0,
      drag_fill: 0,
      drag_word: 0,
      classify: 0,
      ordering: 0,
      find_error: 0,
    };
    levelPool.forEach((q) => {
      if (!usedSet.has(q.id)) {
        const t: QuestionType = q.type || 'mcq';
        counts[t] = (counts[t] || 0) + 1;
      }
    });
    return counts;
  }, [levelPool, usedIdsByLevel, selectedLevel]);

  // Keep per-pattern counts valid whenever grade level or question bank changes
  useEffect(() => {
    setPerTypeCounts((prev) => {
      const allTypes = Object.keys(QUESTION_TYPE_LABELS) as QuestionType[];
      const next = { ...prev };
      let sum = 0;
      allTypes.forEach((t) => {
        const maxAvail = availableByType[t] || 0;
        const clamped = Math.min(Math.max(0, prev[t] || 0), maxAvail);
        next[t] = clamped;
        sum += clamped;
      });
      if (sum === 0 && levelPool.length > 0) {
        allTypes.forEach((t) => {
          const maxAvail = availableByType[t] || 0;
          next[t] = Math.min(2, maxAvail);
        });
      }
      return next;
    });
  }, [availableByType, levelPool.length]);

  const customSelectedTotal = useMemo(() => {
    return (Object.keys(QUESTION_TYPE_LABELS) as QuestionType[]).reduce(
      (sum, t) => sum + Math.min(perTypeCounts[t] || 0, availableByType[t] || 0),
      0
    );
  }, [perTypeCounts, availableByType]);

  const setTypeCount = (t: QuestionType, rawVal: number) => {
    const maxAvail = availableByType[t] || 0;
    const clamped = Math.min(maxAvail, Math.max(0, Math.floor(Number.isFinite(rawVal) ? rawVal : 0)));
    setPerTypeCounts((prev) => ({ ...prev, [t]: clamped }));
  };

  const applyEqualPerTypePreset = () => {
    const allTypes = Object.keys(QUESTION_TYPE_LABELS) as QuestionType[];
    const next: Record<QuestionType, number> = {
      mcq: 0,
      true_false: 0,
      matching: 0,
      drag_fill: 0,
      drag_word: 0,
      classify: 0,
      ordering: 0,
      find_error: 0,
    };
    allTypes.forEach((t) => {
      const avail = availableByType[t] || 0;
      next[t] = Math.min(2, avail);
    });
    setPerTypeCounts(next);
  };

  const applyAllPerTypePreset = () => {
    const allTypes = Object.keys(QUESTION_TYPE_LABELS) as QuestionType[];
    const next: Record<QuestionType, number> = {
      mcq: 0,
      true_false: 0,
      matching: 0,
      drag_fill: 0,
      drag_word: 0,
      classify: 0,
      ordering: 0,
      find_error: 0,
    };
    let remaining = 200;
    allTypes.forEach((t) => {
      const take = Math.min(availableByType[t] || 0, remaining);
      next[t] = take;
      remaining -= take;
    });
    setPerTypeCounts(next);
  };

  const clearPerTypeCounts = () => {
    setPerTypeCounts({
      mcq: 0,
      true_false: 0,
      matching: 0,
      drag_fill: 0,
      drag_word: 0,
      classify: 0,
      ordering: 0,
      find_error: 0,
    });
  };

  // Subscribe to ALL live sessions owned by this supervisor (supports concurrent multi-level rooms)
  useEffect(() => {
    if (!user || !user.emailVerified) {
      setAllSupervisorSessions([]);
      confirmedSessionIdsRef.current = new Set();
      setConfirmedSessionIds(new Set());
      return;
    }

    const sessionsQuery = query(
      collection(db, 'liveSessions'),
      where('supervisorId', '==', user.uid)
    );

    const unsub = onSnapshot(
      sessionsQuery,
      (snap) => {
        const list: LiveSession[] = [];
        const nextConfirmed = new Set<string>();
        snap.docs.forEach((d) => {
          const data = d.data() as LiveSession;
          list.push(data);
          // Only mark a session as server-confirmed once local pending writes settle
          // so child subcollection listeners never race ahead of parent doc creation
          if (!d.metadata.hasPendingWrites || confirmedSessionIdsRef.current.has(d.id)) {
            nextConfirmed.add(d.id);
          }
        });
        confirmedSessionIdsRef.current = nextConfirmed;
        setConfirmedSessionIds(nextConfirmed);
        setAllSupervisorSessions(list);
      },
      (error) => {
        console.error('Failed to subscribe to supervisor liveSessions:', error);
      }
    );

    return () => unsub();
  }, [user]);

  // Compute open/managed sessions sorted cleanly (non-finished recent rooms + explicitly managed rooms)
  const openSessions = useMemo(() => {
    const SESSION_AUTO_RESTORE_MAX_AGE_MS = 4 * 60 * 60 * 1000; // 4 hours
    const nowMs = Date.now();
    const levelOrder: Record<GradeLevel, number> = { '1am': 0, '2am': 1, '3am': 2, '4am': 3 };
    const statusWeight: Record<LiveSession['status'], number> = {
      active: 0,
      countdown: 1,
      waiting: 2,
      finished: 3,
    };
    const getCreatedMs = (s: LiveSession) => {
      const raw = s.createdAt as { toMillis?: () => number; seconds?: number } | number | undefined;
      if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
      if (raw && typeof raw === 'object') {
        if (typeof raw.toMillis === 'function') return raw.toMillis();
        if (typeof raw.seconds === 'number') return raw.seconds * 1000;
      }
      return nowMs;
    };

    return allSupervisorSessions
      .filter((s) => {
        if (dismissedSessionIds.includes(s.sessionId)) return false;
        if (managedSessionIds.includes(s.sessionId)) return true;
        if (s.status === 'finished') return false;
        const createdMs = getCreatedMs(s);
        // Ignore stale historical rooms (older than 4 hours or missing server timestamp)
        return createdMs > 0 && nowMs - createdMs <= SESSION_AUTO_RESTORE_MAX_AGE_MS;
      })
      .sort((a, b) => {
        const aFin = a.status === 'finished' ? 1 : 0;
        const bFin = b.status === 'finished' ? 1 : 0;
        if (aFin !== bFin) return aFin - bFin;

        const timeDiff = Math.abs(getCreatedMs(a) - getCreatedMs(b));
        // If launched in the same batch (within 60s), keep canonical 1am -> 2am -> 3am -> 4am order
        if (timeDiff < 60000) {
          if (levelOrder[a.level] !== levelOrder[b.level]) {
            return levelOrder[a.level] - levelOrder[b.level];
          }
        }
        if (getCreatedMs(b) !== getCreatedMs(a)) {
          return getCreatedMs(b) - getCreatedMs(a);
        }
        return statusWeight[a.status] - statusWeight[b.status];
      })
      .slice(0, 8);
  }, [allSupervisorSessions, managedSessionIds, dismissedSessionIds]);

  openSessionsRef.current = openSessions;

  const activeBotSessionSignature = useMemo(
    () =>
      openSessions
        .filter((s) => s.status === 'active' && Array.isArray(s.questions) && s.questions.length > 0)
        .map((s) => s.sessionId)
        .sort()
        .join(','),
    [openSessions]
  );

  // Live automated gameplay simulation for supervisor-added bot participants in active sessions
  useEffect(() => {
    if (!user || !user.emailVerified || !activeBotSessionSignature) {
      botNextActionMsRef.current = {};
      return;
    }

    const tickBots = () => {
      void runSupervisorBotTick({
        db,
        sessions: openSessionsRef.current,
        participantsBySession: participantsBySessionRef.current,
        nextActionMsMap: botNextActionMsRef.current,
        inFlightSet: botInFlightRef.current,
      });
    };

    // Prime initial bot timers immediately without waiting for the first interval tick
    tickBots();
    const intervalId = window.setInterval(tickBots, 1000);
    return () => window.clearInterval(intervalId);
  }, [user, activeBotSessionSignature]);

  const openLevelsSet = useMemo(() => {
    const set = new Set<GradeLevel>();
    openSessions.forEach((s) => {
      if (s.status !== 'finished') set.add(s.level);
    });
    return set;
  }, [openSessions]);

  // Auto-restore appropriate host view when returning with existing open sessions
  useEffect(() => {
    if (!user) {
      initialSessionSyncDoneRef.current = false;
      return;
    }
    if (openSessions.length === 0) {
      if (hostViewMode !== 'setup') {
        setHostViewMode('setup');
      }
      return;
    }

    if (!initialSessionSyncDoneRef.current) {
      initialSessionSyncDoneRef.current = true;
      if (openSessions.length >= 2) {
        setHostViewMode('overview');
      } else if (openSessions.length === 1) {
        setActiveSessionId(openSessions[0].sessionId);
        setHostViewMode('detail');
      }
      return;
    }

    if (hostViewMode === 'detail' && !openSessions.some((s) => s.sessionId === activeSessionId)) {
      if (openSessions.length >= 2) {
        setHostViewMode('overview');
      } else {
        setActiveSessionId(openSessions[0].sessionId);
      }
    }
  }, [user, openSessions, activeSessionId, hostViewMode]);

  const session: LiveSession | null = useMemo(() => {
    if (hostViewMode !== 'detail') return null;
    return openSessions.find((s) => s.sessionId === activeSessionId) || openSessions[0] || null;
  }, [hostViewMode, openSessions, activeSessionId]);

  const participants: SessionParticipant[] = useMemo(() => {
    if (!session) return [];
    return participantsBySession[session.sessionId] || [];
  }, [session, participantsBySession]);

  useEffect(() => {
    const sid = session?.sessionId;
    if (!sid || !isNewChallengeMode(session?.gameMode) || session?.gameMode === 'spot_bug') {
      setArenaSummary(null);
      return;
    }
    const unsub = onSnapshot(
      doc(db, 'liveSessions', sid, 'summary', 'arena'),
      (snap) => {
        setArenaSummary(snap.exists() ? (snap.data() as ChallengeArenaSummary) : null);
      },
      () => {
        setArenaSummary(null);
      }
    );
    return () => unsub();
  }, [session?.sessionId, session?.gameMode]);

  const participantUidSignature = useMemo(
    () =>
      participants
        .map((p) => p.uid || p.participantId)
        .filter(Boolean)
        .sort()
        .join(','),
    [participants]
  );

  useEffect(() => {
    if (!user || !participantUidSignature) {
      setParticipantAchievements({});
      return;
    }
    let cancelled = false;
    const uids = participantUidSignature.split(',').filter(Boolean);
    const forceRefresh = session?.status === 'finished';
    fetchStudentAchievementsMap(uids, forceRefresh)
      .then((map) => {
        if (!cancelled) {
          setParticipantAchievements(map);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user?.uid, participantUidSignature, session?.status]);

  const countdownRemaining: number = session ? countdownBySession[session.sessionId] || 0 : 0;
  const autoLaunchRemaining: number | null = session
    ? autoLaunchBySession[session.sessionId] ?? null
    : null;

  // Callbacks wired into each <LiveSessionOrchestrator />
  const handleOrchestratorParticipants = (sid: string, list: SessionParticipant[]) => {
    participantsBySessionRef.current[sid] = list;
    setParticipantsBySession((prev) => ({ ...prev, [sid]: list }));
  };

  const handleOrchestratorCountdown = (sid: string, rem: number) => {
    setCountdownBySession((prev) => (prev[sid] === rem ? prev : { ...prev, [sid]: rem }));
  };

  const handleOrchestratorAutoLaunch = (sid: string, rem: number | null) => {
    setAutoLaunchBySession((prev) => (prev[sid] === rem ? prev : { ...prev, [sid]: rem }));
  };

  // Live countdown preview in setup when scheduled start time is enabled
  useEffect(() => {
    if (hostViewMode !== 'setup' || !isScheduledLaunch) return;
    const updatePreview = () => {
      const targetMs = parseClockTimeToFutureMs(scheduledStartTime);
      setSetupPreviewRemaining(
        targetMs > 0 ? Math.max(0, Math.ceil((targetMs - Date.now()) / 1000)) : 0
      );
    };
    updatePreview();
    const t = setInterval(updatePreview, 500);
    return () => clearInterval(t);
  }, [hostViewMode, isScheduledLaunch, scheduledStartTime]);

  // Keep lobby time input synchronized with focused session autoLaunchAtMs
  useEffect(() => {
    if (session?.autoLaunchAtMs && session.autoLaunchAtMs > 0) {
      setEditStartTimeInput(formatClockHHMM(session.autoLaunchAtMs));
    }
  }, [session?.sessionId, session?.autoLaunchAtMs]);

  // Publish compact single-doc summary/leaderboard on demand (before countdown / finish)
  const publishSummaryLeaderboard = async (
    targetSessionId: string,
    list: SessionParticipant[]
  ) => {
    if (!user || !targetSessionId) return;
    const sorted = [...list].sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if ((b.livesLeft ?? 0) !== (a.livesLeft ?? 0)) return (b.livesLeft ?? 0) - (a.livesLeft ?? 0);
      if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
      return a.totalTimeMs - b.totalTimeMs;
    });
    const finishedCount = sorted.reduce((acc, p) => acc + (p.finished ? 1 : 0), 0);
    const rankings: LeaderboardEntry[] = sorted.slice(0, 600).map((p) => {
      const ach =
        participantAchievements[p.uid || p.participantId] ||
        getCachedStudentAchievement(p.uid || p.participantId);
      return {
        id: p.participantId,
        n: (p.fullName || '').slice(0, 60),
        c: (p.className || '').slice(0, 40),
        s: p.score,
        k: p.correctCount,
        a: p.answeredCount,
        t: p.totalTimeMs,
        f: p.finished,
        ...(p.teamId ? { tid: p.teamId.slice(0, 64) } : {}),
        ...(p.teamName ? { tm: p.teamName.slice(0, 60) } : {}),
        ...(p.gender ? { g: p.gender === 'female' ? ('f' as const) : ('m' as const) } : {}),
        ...(typeof p.livesLeft === 'number' ? { lv: p.livesLeft } : {}),
        ...(typeof p.eliminated === 'boolean' ? { el: p.eliminated } : {}),
        ...(ach && ach.goldStars > 0 ? { gs: ach.goldStars } : {}),
        ...(ach && ach.silverStars > 0 ? { ss: ach.silverStars } : {}),
      };
    });

    const summaryPath = `liveSessions/${targetSessionId}/summary/leaderboard`;
    try {
      await setDoc(doc(db, 'liveSessions', targetSessionId, 'summary', 'leaderboard'), {
        sessionId: targetSessionId,
        totalCount: sorted.length,
        finishedCount,
        rankings,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      console.warn(`[LiveQuizHost] Non-blocking summary publish warning at ${summaryPath}:`, error);
    }
  };

  const sortedParticipants = useMemo(() => {
    const heistMap =
      session?.gameMode === 'point_heist' ? arenaSummary?.heistScores || {} : null;
    const getEffectiveScore = (p: SessionParticipant) =>
      heistMap && typeof heistMap[p.participantId] === 'number'
        ? heistMap[p.participantId]
        : p.score;

    return [...participants].sort((a, b) => {
      const scoreB = getEffectiveScore(b);
      const scoreA = getEffectiveScore(a);
      if (scoreB !== scoreA) return scoreB - scoreA;
      if (session?.gameMode === 'survival') {
        const aLives = a.livesLeft ?? session.maxLives ?? 3;
        const bLives = b.livesLeft ?? session.maxLives ?? 3;
        if (bLives !== aLives) return bLives - aLives;
      }
      if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
      return a.totalTimeMs - b.totalTimeMs;
    });
  }, [participants, session?.gameMode, session?.maxLives, arenaSummary?.heistScores]);

  const teamStandings = useMemo(() => {
    if (!session || !isTeamBasedLiveMode(session.gameMode)) return [];
    return computeTeamStandings(
      participants.map((p) => ({
        id: p.participantId,
        fullName: p.fullName,
        className: p.className,
        score: p.score,
        correctCount: p.correctCount,
        answeredCount: p.answeredCount,
        totalTimeMs: p.totalTimeMs,
        finished: p.finished,
        teamId: p.teamId,
        teamName: p.teamName,
        gender: p.gender,
      })),
      session.questions.length,
      session.gameMode === 'class_battle' ? session.battleClasses : undefined
    );
  }, [participants, session]);

  const getTugBalanceForSession = (targetSession: LiveSession, list: SessionParticipant[]) => {
    const cfg = getTugTeamsConfig(targetSession);
    let countA = 0;
    let countB = 0;
    for (const p of list) {
      if (p.teamId === cfg.teamA.id || (!p.teamId && p.teamName === cfg.teamA.name)) {
        countA += 1;
      } else if (p.teamId === cfg.teamB.id || (!p.teamId && p.teamName === cfg.teamB.name)) {
        countB += 1;
      } else if (p.teamId === 'team-energy' && cfg.teamB.id === 'team-girls') {
        countB += 1;
      } else {
        countA += 1;
      }
    }
    return {
      cfg,
      countA,
      countB,
      isBalanced: countA > 0 && countB > 0 && countA === countB,
    };
  };

  const activeTugBalance = useMemo(() => {
    if (!session || !isTwoTeamArenaMode(session.gameMode)) return null;
    return getTugBalanceForSession(session, participants);
  }, [session, participants]);

  const getMultiTeamBalanceForSession = (targetSession: LiveSession, list: SessionParticipant[]) => {
    const mode = targetSession.gameMode;
    if (mode !== 'teams' && mode !== 'class_battle') {
      return {
        teams: [] as Array<{
          id: string;
          name: string;
          palette: ReturnType<typeof getTeamPalette>;
          count: number;
        }>,
        maxCount: 0,
        totalDeficit: 0,
        isBalanced: true,
      };
    }

    const teamMap = new Map<
      string,
      { id: string; name: string; palette: ReturnType<typeof getTeamPalette>; count: number }
    >();

    if (mode === 'class_battle') {
      getBattleClassesConfig(targetSession).forEach((cls) => {
        teamMap.set(cls.id, {
          id: cls.id,
          name: cls.name,
          palette: cls.palette,
          count: 0,
        });
      });
    } else if (!isClassBattleSession(targetSession)) {
      const clampedCount = Math.min(4, Math.max(2, targetSession.teamCount || 3));
      LIVE_TEAM_PRESETS.slice(0, clampedCount).forEach((preset) => {
        teamMap.set(preset.id, {
          id: preset.id,
          name: preset.name,
          palette: preset,
          count: 0,
        });
      });
    }

    for (const p of list) {
      const fallbackId = (p.teamId || '').trim() || (mode === 'class_battle' ? 'cls-1' : 'team-atom');
      const existing = teamMap.get(fallbackId);
      if (existing) {
        existing.count += 1;
      } else if (mode === 'teams') {
        const displayName =
          (p.teamName || '').trim() || (p.className ? `فريق ${p.className}` : fallbackId);
        teamMap.set(fallbackId, {
          id: fallbackId,
          name: displayName,
          palette: getTeamPalette(fallbackId, displayName),
          count: 1,
        });
      }
    }

    const teams = Array.from(teamMap.values());
    const maxCount = teams.reduce((m, t) => Math.max(m, t.count), 0);
    const totalDeficit =
      teams.length < 2
        ? 0
        : maxCount === 0
        ? teams.length
        : teams.reduce((sum, t) => sum + Math.max(0, maxCount - t.count), 0);
    const isBalanced =
      teams.length >= 2 && teams.every((t) => t.count > 0 && t.count === teams[0].count);

    return { teams, maxCount, totalDeficit, isBalanced };
  };

  const activeMultiTeamBalance = useMemo(() => {
    if (!session || (session.gameMode !== 'teams' && session.gameMode !== 'class_battle')) {
      return null;
    }
    return getMultiTeamBalanceForSession(session, participants);
  }, [session, participants]);

  const survivalStats = useMemo(() => {
    const eliminatedCount = participants.filter((p) => p.eliminated || p.livesLeft === 0).length;
    return {
      total: participants.length,
      eliminated: eliminatedCount,
      survivors: Math.max(0, participants.length - eliminatedCount),
    };
  }, [participants]);

  const filteredLobbyParticipants = useMemo(() => {
    const q = lobbySearch.trim().toLowerCase();
    if (!q) return participants;
    return participants.filter(
      (p) =>
        p.fullName.toLowerCase().includes(q) ||
        p.className.toLowerCase().includes(q) ||
        (p.teamName || '').toLowerCase().includes(q) ||
        (p.email || '').toLowerCase().includes(q)
    );
  }, [participants, lobbySearch]);

  const filteredLeaderboardParticipants = useMemo(() => {
    const q = leaderboardSearch.trim().toLowerCase();
    if (!q) return sortedParticipants;
    return sortedParticipants.filter(
      (p) =>
        p.fullName.toLowerCase().includes(q) ||
        p.className.toLowerCase().includes(q) ||
        (p.teamName || '').toLowerCase().includes(q)
    );
  }, [sortedParticipants, leaderboardSearch]);

  const finishedParticipantsCount = useMemo(
    () => participants.reduce((acc, p) => acc + (p.finished ? 1 : 0), 0),
    [participants]
  );

  const handleGoogleSignIn = async () => {
    setIsSigningIn(true);
    try {
      await signInSupervisorWithGoogle();
      onNotify('تم تسجيل دخول المشرف بنجاح');
    } catch (error) {
      console.error(error);
      onNotify('تعذر تسجيل الدخول بحساب Google. حاول مرة أخرى.', 'error');
    } finally {
      setIsSigningIn(false);
    }
  };

  const serializeSessionQuestions = (list: Question[]): LiveSessionQuestion[] =>
    list.map((q) => {
      const item: LiveSessionQuestion = {
        id: q.id,
        question: q.question.trim().slice(0, 500),
        options: (q.options || []).slice(0, 6).map((o) => o.trim().slice(0, 250)),
        correctAnswer: q.correctAnswer || 0,
      };
      if (q.type && q.type !== 'mcq') {
        item.type = q.type;
      }
      if (q.pairs && q.pairs.length > 0) {
        item.pairs = q.pairs.slice(0, 6).map((p) => ({
          left: p.left.trim().slice(0, 200),
          right: p.right.trim().slice(0, 200),
        }));
      }
      if (q.fillTemplate && q.fillTemplate.trim()) {
        item.fillTemplate = q.fillTemplate.trim().slice(0, 600);
      }
      if (q.correctTokens && q.correctTokens.length > 0) {
        item.correctTokens = q.correctTokens.slice(0, 10).map((t) => t.trim().slice(0, 120));
      }
      if (q.distractorTokens && q.distractorTokens.length > 0) {
        item.distractorTokens = q.distractorTokens.slice(0, 10).map((t) => t.trim().slice(0, 120));
      }
      if (typeof q.ordered === 'boolean') {
        item.ordered = q.ordered;
      }
      if (typeof q.ltrTokens === 'boolean') {
        item.ltrTokens = q.ltrTokens;
      }
      if (q.categories && q.categories.length > 0) {
        item.categories = q.categories.slice(0, 4).map((c) => c.trim().slice(0, 80));
      }
      if (q.classifyItems && q.classifyItems.length > 0) {
        item.classifyItems = q.classifyItems.slice(0, 12).map((it) => ({
          text: it.text.trim().slice(0, 120),
          categoryIndex: it.categoryIndex,
        }));
      }
      if (q.orderItems && q.orderItems.length > 0) {
        item.orderItems = q.orderItems.slice(0, 8).map((s) => s.trim().slice(0, 160));
      }
      if (q.orderDirectionLabel && q.orderDirectionLabel.trim()) {
        item.orderDirectionLabel = q.orderDirectionLabel.trim().slice(0, 120);
      }
      if (q.errorSegments && q.errorSegments.length > 0) {
        item.errorSegments = q.errorSegments.slice(0, 12).map((s) => s.trim().slice(0, 120));
      }
      if (typeof q.errorIndex === 'number') {
        item.errorIndex = q.errorIndex;
      }
      if (q.correctionOptions && q.correctionOptions.length > 0) {
        item.correctionOptions = q.correctionOptions.slice(0, 4).map((s) => s.trim().slice(0, 120));
      }
      if (typeof q.correctCorrectionIndex === 'number') {
        item.correctCorrectionIndex = q.correctCorrectionIndex;
      }
      if (q.topic && q.topic.trim()) {
        item.topic = q.topic.trim().slice(0, 120);
      }
      return item;
    });

  const handleCreateSession = async () => {
    if (!user || !user.emailVerified) return;
    if (selectedLevels.length === 0) {
      onNotify('يرجى تحديد مستوى واحد على الأقل.', 'error');
      return;
    }

    if (gameMode !== 'equation_balance' && gameMode !== 'millionaire' && selectionMode === 'per_type') {
      if (customSelectedTotal < 1) {
        onNotify('يرجى اختيار سؤال واحد على الأقل من أي نمط قبل فتح القاعة.', 'error');
        return;
      }
      if (customSelectedTotal > 200) {
        onNotify('الحد الأقصى للأسئلة في الجلسة الواحدة هو 200 سؤال.', 'error');
        return;
      }
    }

    let autoLaunchAtMs = 0;
    if (isScheduledLaunch) {
      const parsedMs = parseClockTimeToFutureMs(scheduledStartTime);
      if (parsedMs <= 0) {
        onNotify('يرجى إدخال توقيت بدء مستقبلي صحيح (بعد الوقت الحالي)', 'error');
        return;
      }
      autoLaunchAtMs = parsedMs;
    }

    setIsCreating(true);
    const usedCodes = new Set(allSupervisorSessions.map((s) => s.sessionId));
    const nextUsedUpdates: Partial<Record<GradeLevel, number[]>> = {};
    let anyCycleReset = false;

    const jobs: { roomCode: string; level: GradeLevel; payload: Record<string, unknown> }[] = [];

    for (const lvl of selectedLevels) {
      let serializedQuestions: LiveSessionQuestion[] = [];

      if (gameMode === 'equation_balance') {
        const filteredEq =
          equationDifficulty === 'all'
            ? [...CHEMICAL_EQUATIONS]
            : CHEMICAL_EQUATIONS.filter((eq) => eq.difficulty === equationDifficulty);
        const shuffledEq = [...filteredEq].sort(() => Math.random() - 0.5);
        const takeCount =
          equationCount === 'all'
            ? shuffledEq.length
            : Math.min(shuffledEq.length, Math.max(1, Number(equationCount) || 8));
        serializedQuestions = shuffledEq.slice(0, takeCount).map((eq, idx) => ({
          id: 9000 + idx + 1,
          type: 'equation_balance',
          equationId: eq.id,
          question: eq.title.slice(0, 500),
          options: [],
          correctAnswer: 0,
          topic: `${DIFFICULTY_LABELS[eq.difficulty]} · موازنة معادلات`,
        }));
      } else {
        const pool = getPoolForLevel(lvl);
        if (pool.length === 0) {
          setIsCreating(false);
          onNotify(`لا توجد أسئلة متاحة لمستوى ${GRADE_LEVEL_LABELS[lvl]}!`, 'error');
          return;
        }

        const currentUsed = usedIdsByLevel[lvl] || [];
        let batchResult;
        if (gameMode === 'millionaire') {
          const mcqPool = pool.filter((q) => !q.type || q.type === 'mcq');
          const primaryPool = mcqPool.length >= 10 ? mcqPool : pool;
          batchResult = pickBalancedRandomBatch(
            primaryPool,
            Math.min(10, primaryPool.length),
            currentUsed
          );
        } else if (selectionMode === 'per_type') {
          batchResult = pickCustomPerTypeBatch(pool, perTypeCounts, currentUsed, 200);
        } else if (gameMode === 'spot_bug') {
          const bugPool = pool.filter((q) => q.type === 'find_error');
          const primaryPool = bugPool.length >= 4 ? bugPool : pool;
          const requestedCount =
            questionSelection === 'all' ? primaryPool.length : Number(questionSelection) || 10;
          batchResult = pickBalancedRandomBatch(
            primaryPool,
            Math.min(Math.max(1, requestedCount), Math.min(200, primaryPool.length)),
            currentUsed
          );
        } else if (gameMode === 'knockout_wheel') {
          const requestedCount =
            questionSelection === 'all' ? pool.length : Number(questionSelection) || 10;
          const knockoutTarget = Math.min(
            Math.max(requestedCount, knockoutQuestionsPerDuel * 8, 24),
            Math.min(200, pool.length)
          );
          batchResult = pickBalancedRandomBatch(pool, knockoutTarget, currentUsed);
        } else {
          batchResult = pickBalancedRandomBatch(
            pool,
            Math.min(
              Math.max(
                1,
                questionSelection === 'all' ? pool.length : Number(questionSelection) || 10
              ),
              Math.min(200, pool.length)
            ),
            currentUsed
          );
        }

        const { selected: shuffled, nextUsedIds, cycleReset } = batchResult;
        if (shuffled.length === 0) {
          setIsCreating(false);
          onNotify(
            `لم يتم العثور على أسئلة مطابقة للتحديد المطلوب في ${GRADE_LEVEL_LABELS[lvl]}.`,
            'error'
          );
          return;
        }

        if (cycleReset) anyCycleReset = true;
        nextUsedUpdates[lvl] = nextUsedIds;
        serializedQuestions = serializeSessionQuestions(shuffled);
      }

      let roomCode = generateRoomCode();
      for (let attempt = 0; attempt < 6; attempt++) {
        if (!usedCodes.has(roomCode)) {
          const existingDoc = await getDoc(doc(db, 'liveSessions', roomCode)).catch(() => null);
          if (!existingDoc || !existingDoc.exists()) break;
        }
        roomCode = generateRoomCode();
      }
      usedCodes.add(roomCode);

      const titleForLevel = isMultiLevelSetup
        ? `${(baseMultiTitle.trim() || 'تحدي الفيزياء').slice(0, 85)} — ${GRADE_LEVEL_LABELS[lvl]}`
        : (quizTitle.trim() || `تحدي ${GRADE_LEVEL_LABELS[lvl]}`).slice(0, 120);

      const effectiveSyncBatch: 1 | 5 =
        isTwoTeamArenaMode(gameMode) ||
        gameMode === 'class_battle' ||
        gameMode === 'pass_torch' ||
        gameMode === 'knockout_wheel' ||
        isNewChallengeMode(gameMode)
          ? 1
          : syncBatchSize;

      const payload: Record<string, unknown> = {
        sessionId: roomCode,
        supervisorId: user.uid,
        supervisorName: (user.displayName || user.email || 'المشرف').slice(0, 100),
        title: titleForLevel.slice(0, 120),
        className: GRADE_LEVEL_LABELS[lvl].slice(0, 60),
        level: lvl,
        status: 'waiting' as const,
        gameMode,
        countdownSeconds: Math.min(60, Math.max(1, countdownSeconds)),
        questionDurationSeconds:
          gameMode === 'equation_balance'
            ? Math.max(45, questionDuration)
            : questionDuration,
        autoLaunchAtMs,
        syncBatchSize: effectiveSyncBatch,
        questions: serializedQuestions,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (gameMode === 'teams' || gameMode === 'territory_grid' || gameMode === 'relay_chain') {
        payload.teamAssignment = 'auto';
        payload.teamCount =
          gameMode === 'territory_grid'
            ? 2
            : gameMode === 'relay_chain'
            ? Math.min(3, Math.max(2, teamCount))
            : Math.min(4, Math.max(2, teamCount));
      }
      if (gameMode === 'class_battle') {
        const rawNames =
          isMultiLevelSetup && !battleClassesCustomized
            ? buildDefaultBattleClasses(lvl, classes)
            : battleClassNames;
        const cleanedNames = rawNames
          .map((n) => n.trim().slice(0, 60))
          .filter((n) => n.length > 0)
          .slice(0, 10);
        const finalNames =
          cleanedNames.length >= 2 ? cleanedNames : buildDefaultBattleClasses(lvl, classes);
        payload.battleClasses = finalNames.map((name, idx) => ({
          id: `cls-${idx + 1}`,
          name,
        }));
      }
      if (isTwoTeamArenaMode(gameMode)) {
        const resolvedTheme = resolveArenaTheme(gameMode, arenaTheme);
        const meta = TEAM_ARENA_META[resolvedTheme];
        const resolvedTeamA = (
          tugTeamAName.trim() ||
          (tugMatchMode === 'gender_battle' ? 'فريق الذكور' : meta.defaultTeamA)
        ).slice(0, 60);
        const resolvedTeamB = (
          tugTeamBName.trim() ||
          (tugMatchMode === 'gender_battle' ? 'فريق الإناث' : meta.defaultTeamB)
        ).slice(0, 60);
        payload.arenaTheme = resolvedTheme;
        payload.teamAssignment = 'auto';
        payload.teamCount = 2;
        payload.tugMatchMode = tugMatchMode;
        payload.tugTeamAName = resolvedTeamA;
        payload.tugTeamBName = resolvedTeamB;
      }
      if (gameMode === 'survival') {
        payload.maxLives = Math.min(5, Math.max(1, maxLives));
      }
      if (gameMode === 'pass_torch') {
        const resolvedTorch =
          torchDurationSeconds === 0
            ? 60 + Math.floor(Math.random() * 61)
            : Math.min(300, Math.max(30, torchDurationSeconds));
        payload.torchDurationSeconds = resolvedTorch;
      }
      if (gameMode === 'equation_balance') {
        payload.equationDifficulty = equationDifficulty;
      }
      if (gameMode === 'knockout_wheel') {
        payload.knockoutQuestionsPerDuel = Math.min(10, Math.max(2, knockoutQuestionsPerDuel));
      }
      if (gameMode === 'boss_raid' && bossMaxHpConfig >= 100) {
        payload.bossMaxHp = Math.min(50000, Math.round(bossMaxHpConfig));
      }
      if (gameMode === 'speed_duel') {
        payload.duelClockSeconds = Math.min(180, Math.max(20, duelClockSeconds));
      }
      if (seriesBestOf > 1) {
        payload.seriesId = roomCode;
        payload.seriesRound = 1;
        payload.seriesBestOf = seriesBestOf;
        payload.seriesWinsA = 0;
        payload.seriesWinsB = 0;
      }
      payload.enableGoldenQuestion = enableGoldenQuestion;
      payload.enableStreakCombo = enableStreakCombo;
      if (speedChallenge) {
        payload.speedChallenge = true;
        payload.speedMinDurationSeconds = clampSpeedMinDuration(
          gameMode === 'equation_balance' ? Math.max(45, questionDuration) : questionDuration,
          speedMinDuration
        );
      }

      jobs.push({ roomCode, level: lvl, payload });
    }

    try {
      await Promise.all(
        jobs.map(async (job) => {
          const path = `liveSessions/${job.roomCode}`;
          try {
            let payloadToSave = job.payload;
            if (
              hasPublicApiServerForRemoteStudents() &&
              job.payload.gameMode !== 'equation_balance' &&
              Array.isArray(job.payload.questions) &&
              job.payload.questions.length > 0
            ) {
              const sealedQuestions = await sealSessionQuestionsOnServer(
                user,
                job.roomCode,
                job.payload.questions as LiveSessionQuestion[]
              );
              payloadToSave = {
                ...job.payload,
                questions: sealedQuestions,
              };
            }
            await setDoc(doc(db, 'liveSessions', job.roomCode), payloadToSave);
            // Publish real-time notification card to student app for this grade level
            await setDoc(doc(db, 'challengeInvites', job.roomCode), {
              inviteId: job.roomCode,
              sessionId: job.roomCode,
              supervisorId: String(job.payload.supervisorId || '').slice(0, 128),
              supervisorName: String(job.payload.supervisorName || 'الأستاذ المشرف').slice(0, 100),
              title: String(job.payload.title || 'تحدي مباشر').slice(0, 120),
              className: String(job.payload.className || 'الجميع').slice(0, 60),
              level: job.level,
              gameMode: job.payload.gameMode || 'classic',
              ...(job.payload.arenaTheme ? { arenaTheme: job.payload.arenaTheme } : {}),
              status: 'waiting',
              pingNonce: 0,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }).catch((inviteErr) => {
              console.warn('[LiveQuizHost] Failed to publish challenge invite:', inviteErr);
            });
          } catch (error) {
            handleFirestoreError(error, OperationType.CREATE, path);
            throw error;
          }
        })
      );

      setUsedIdsByLevel((prev) => ({ ...prev, ...nextUsedUpdates }));
      const newIds = jobs.map((j) => j.roomCode);
      const nextConfirmed = new Set(confirmedSessionIdsRef.current);
      newIds.forEach((id) => nextConfirmed.add(id));
      confirmedSessionIdsRef.current = nextConfirmed;
      setConfirmedSessionIds(nextConfirmed);
      setManagedSessionIds((prev) => Array.from(new Set([...newIds, ...prev])));
      setDismissedSessionIds((prev) => prev.filter((id) => !newIds.includes(id)));
      initialSessionSyncDoneRef.current = true;

      if (jobs.length > 1 || openSessions.length > 0) {
        setActiveSessionId(newIds[0]);
        setHostViewMode(jobs.length > 1 ? 'overview' : 'detail');
      } else {
        setActiveSessionId(newIds[0]);
        setHostViewMode('detail');
      }

      if (jobs.length === 1) {
        onNotify(
          anyCycleReset
            ? `تم فتح القاعة المباشرة (بدأت دورة أسئلة جديدة • رمز الجلسة: ${jobs[0].roomCode})`
            : `تم فتح القاعة المباشرة بأسئلة متنوعة الأنماط (رمز الجلسة: ${jobs[0].roomCode})`
        );
      } else {
        onNotify(
          `تم إطلاق ${jobs.length} مسابقات جماعية متزامنة بنجاح (${jobs
            .map((j) => `${GRADE_LEVEL_LABELS[j.level]}: ${j.roomCode}`)
            .join(' · ')})`
        );
      }

      void dispatchChallengeWebPush(
        user,
        jobs.map((job) => ({
          sessionId: job.roomCode,
          title: String(job.payload.title || 'تحدٍّ مباشر'),
          level: job.level,
          gameMode: (job.payload.gameMode as LiveGameMode) || 'classic',
          ...(job.payload.arenaTheme
            ? { arenaTheme: job.payload.arenaTheme as TwoTeamArenaMode }
            : {}),
        }))
      ).then(({ sent, fcmConfigMissing, fcmTargets }) => {
        if (sent > 0) {
          onNotify(`تم إرسال إشعار منبثق إلى ${sent} هاتف مشترك!`);
        } else if (fcmConfigMissing) {
          setFcmConfigured(false);
          setIsFcmSetupModalOpen(true);
          onNotify(
            `يوجد ${fcmTargets || 1} هاتف أندرويد مسجّل، لكن الخادم يفتقد مفتاح حساب خدمة Firebase (firebase-service-account.json) لإرسال إشعارات الخلفية عند إغلاق التطبيق.`,
            'error'
          );
        }
      });
    } catch (error) {
      console.error('[LiveQuizHost] Failed to create live session:', error);
      onNotify(
        'تعذر فتح القاعة المباشرة. تأكد من صلاحيات المشرف واتصالك بالإنترنت ثم حاول مجدداً.',
        'error'
      );
    } finally {
      setIsCreating(false);
    }
  };

  const handleInstantRematchSession = async (finishedSession: LiveSession) => {
    if (!user || !user.emailVerified || isCreatingRematch) return;
    setIsCreatingRematch(true);
    try {
      const mode = finishedSession.gameMode || 'classic';
      const lvl = finishedSession.level;
      let serializedQuestions: LiveSessionQuestion[] = [];

      if (mode === 'equation_balance') {
        const diff = finishedSession.equationDifficulty || 'all';
        const filteredEq =
          diff === 'all'
            ? [...CHEMICAL_EQUATIONS]
            : CHEMICAL_EQUATIONS.filter((eq) => eq.difficulty === diff);
        const takeCnt = Math.min(filteredEq.length, Math.max(1, finishedSession.questions.length || 8));
        serializedQuestions = [...filteredEq]
          .sort(() => Math.random() - 0.5)
          .slice(0, takeCnt)
          .map((eq, idx) => ({
            id: 9000 + idx + 1,
            type: 'equation_balance',
            equationId: eq.id,
            question: eq.title.slice(0, 500),
            options: [],
            correctAnswer: 0,
            topic: `${DIFFICULTY_LABELS[eq.difficulty]} · موازنة معادلات`,
          }));
      } else {
        const pool = getPoolForLevel(lvl);
        const primaryPool =
          mode === 'spot_bug'
            ? pool.filter((q) => q.type === 'find_error').length >= 4
              ? pool.filter((q) => q.type === 'find_error')
              : pool
            : mode === 'millionaire'
            ? pool.filter((q) => !q.type || q.type === 'mcq').length >= 10
              ? pool.filter((q) => !q.type || q.type === 'mcq')
              : pool
            : pool;
        const targetCount = Math.min(
          Math.max(1, finishedSession.questions.length || 10),
          Math.min(200, primaryPool.length)
        );
        const batch = pickBalancedRandomBatch(primaryPool, targetCount, usedIdsByLevel[lvl] || []);
        setUsedIdsByLevel((prev) => ({ ...prev, [lvl]: batch.nextUsedIds }));
        serializedQuestions = serializeSessionQuestions(batch.selected);
      }

      let roomCode = generateRoomCode();
      for (let attempt = 0; attempt < 6; attempt++) {
        const existingDoc = await getDoc(doc(db, 'liveSessions', roomCode)).catch(() => null);
        if (!existingDoc || !existingDoc.exists()) break;
        roomCode = generateRoomCode();
      }

      const nextRound = Math.min(20, (finishedSession.seriesRound || 1) + 1);
      const bestOf = finishedSession.seriesBestOf && finishedSession.seriesBestOf > 1
        ? finishedSession.seriesBestOf
        : 3;

      let winsA = finishedSession.seriesWinsA || 0;
      let winsB = finishedSession.seriesWinsB || 0;
      if (isTeamBasedLiveMode(mode) && teamStandings.length >= 2) {
        if (teamStandings[0].teamId === (finishedSession.tugTeamAName || teamStandings[0].teamId)) {
          winsA += 1;
        } else {
          const cfgA = finishedSession.tugTeamAName || '';
          if (teamStandings[0].teamName === cfgA || teamStandings[0].teamId === 'team-boys' || teamStandings[0].teamId === 'team-atom') {
            winsA += 1;
          } else {
            winsB += 1;
          }
        }
      }

      const payload: Record<string, unknown> = {
        sessionId: roomCode,
        supervisorId: user.uid,
        supervisorName: (user.displayName || user.email || 'المشرف').slice(0, 100),
        title: `${finishedSession.title.replace(/\s*\(جولة\s*\d+\)\s*$/, '').slice(0, 95)} (جولة ${nextRound})`.slice(0, 120),
        className: finishedSession.className.slice(0, 60),
        level: lvl,
        status: 'waiting' as const,
        gameMode: mode,
        ...(finishedSession.arenaTheme ? { arenaTheme: finishedSession.arenaTheme } : {}),
        ...(finishedSession.teamAssignment ? { teamAssignment: finishedSession.teamAssignment } : {}),
        ...(finishedSession.teamCount ? { teamCount: finishedSession.teamCount } : {}),
        ...(finishedSession.battleClasses ? { battleClasses: finishedSession.battleClasses } : {}),
        ...(finishedSession.tugMatchMode ? { tugMatchMode: finishedSession.tugMatchMode } : {}),
        ...(finishedSession.tugTeamAName ? { tugTeamAName: finishedSession.tugTeamAName } : {}),
        ...(finishedSession.tugTeamBName ? { tugTeamBName: finishedSession.tugTeamBName } : {}),
        ...(finishedSession.maxLives ? { maxLives: finishedSession.maxLives } : {}),
        ...(finishedSession.torchDurationSeconds ? { torchDurationSeconds: finishedSession.torchDurationSeconds } : {}),
        ...(finishedSession.equationDifficulty ? { equationDifficulty: finishedSession.equationDifficulty } : {}),
        ...(finishedSession.knockoutQuestionsPerDuel ? { knockoutQuestionsPerDuel: finishedSession.knockoutQuestionsPerDuel } : {}),
        ...(finishedSession.bossMaxHp ? { bossMaxHp: finishedSession.bossMaxHp } : {}),
        ...(finishedSession.duelClockSeconds ? { duelClockSeconds: finishedSession.duelClockSeconds } : {}),
        enableGoldenQuestion: finishedSession.enableGoldenQuestion !== false,
        enableStreakCombo: finishedSession.enableStreakCombo !== false,
        seriesId: finishedSession.seriesId || finishedSession.sessionId,
        seriesRound: nextRound,
        seriesBestOf: bestOf,
        seriesWinsA: winsA,
        seriesWinsB: winsB,
        countdownSeconds: finishedSession.countdownSeconds || 5,
        questionDurationSeconds: finishedSession.questionDurationSeconds || 20,
        ...(finishedSession.speedChallenge ? { speedChallenge: true } : {}),
        ...(finishedSession.speedMinDurationSeconds
          ? { speedMinDurationSeconds: finishedSession.speedMinDurationSeconds }
          : {}),
        autoLaunchAtMs: 0,
        syncBatchSize: finishedSession.syncBatchSize || 1,
        questions: serializedQuestions,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      if (
        hasPublicApiServerForRemoteStudents() &&
        mode !== 'equation_balance' &&
        serializedQuestions.length > 0
      ) {
        const sealed = await sealSessionQuestionsOnServer(user, roomCode, serializedQuestions);
        payload.questions = sealed;
      }

      await setDoc(doc(db, 'liveSessions', roomCode), payload);
      await setDoc(doc(db, 'challengeInvites', roomCode), {
        inviteId: roomCode,
        sessionId: roomCode,
        supervisorId: user.uid,
        supervisorName: String(payload.supervisorName),
        title: String(payload.title),
        className: String(payload.className),
        level: lvl,
        gameMode: mode,
        ...(finishedSession.arenaTheme ? { arenaTheme: finishedSession.arenaTheme } : {}),
        status: 'waiting',
        pingNonce: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch(() => {});

      await setDoc(doc(db, 'liveSessions', finishedSession.sessionId, 'summary', 'rematch'), {
        sessionId: finishedSession.sessionId,
        nextSessionId: roomCode,
        roundNumber: nextRound,
        bestOf,
        winsA,
        winsB,
        updatedAt: serverTimestamp(),
      });

      const nextConfirmed = new Set(confirmedSessionIdsRef.current);
      nextConfirmed.add(roomCode);
      confirmedSessionIdsRef.current = nextConfirmed;
      setConfirmedSessionIds(nextConfirmed);
      setManagedSessionIds((prev) => Array.from(new Set([roomCode, ...prev])));
      setDismissedSessionIds((prev) => prev.filter((id) => id !== roomCode));
      setActiveSessionId(roomCode);
      setHostViewMode('detail');

      onNotify(`تم فتح جولة الثأر الفورية (${roomCode})! يمكن للتلاميذ الانضمام بضغطة واحدة ⚔️`);
    } catch (error) {
      console.error('[LiveQuizHost] Instant rematch failed:', error);
      onNotify('تعذر إنشاء جولة الثأر الفورية، حاول مجددًا.', 'error');
    } finally {
      setIsCreatingRematch(false);
    }
  };

  const handleTransitionError = (error: unknown, targetSessionId: string, actionLabel: string) => {
    const code = (error as { code?: string } | null)?.code;
    console.error(`[LiveQuizHost] Failed to ${actionLabel} for ${targetSessionId}:`, error);
    if (code === 'permission-denied' || code === 'not-found') {
      // Stale/legacy schema doc or session deleted in another tab: detach cleanly without crashing sibling rooms
      dismissSessionFromHub(targetSessionId);
      onNotify(
        `تعذر تحديث القاعة (${targetSessionId}) لأنها قديمة أو تم إغلاقها، وتمت إزالتها من لوحة المتابعة.`,
        'error'
      );
      return;
    }
    onNotify(`تعذر تنفيذ العملية للقاعة ${targetSessionId}، حاول مجدداً.`, 'error');
  };

  const invitePingCounterRef = useRef<Record<string, number>>({});
  const [isPingingInvite, setIsPingingInvite] = useState(false);
  const [fcmConfigured, setFcmConfigured] = useState<boolean | null>(null);
  const [isFcmSetupModalOpen, setIsFcmSetupModalOpen] = useState(false);
  const [fcmJsonInput, setFcmJsonInput] = useState('');
  const [isSavingFcmConfig, setIsSavingFcmConfig] = useState(false);
  const [fcmSetupError, setFcmSetupError] = useState('');
  const [fcmEnableApiUrl, setFcmEnableApiUrl] = useState('');

  const refreshFcmStatus = async () => {
    if (!user || !user.emailVerified) return;
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/push/fcm-status', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = (await res.json()) as { configured?: boolean };
        setFcmConfigured(Boolean(data.configured));
      }
    } catch {
      // ignore non-fatal status check error
    }
  };

  const handleSaveFcmServiceAccount = async (rawJsonText: string) => {
    if (!user || !user.emailVerified) return;
    const trimmed = rawJsonText.trim();
    if (!trimmed) {
      setFcmSetupError('يرجى اختيار ملف JSON أو لصق محتواه أولاً.');
      return;
    }
    setIsSavingFcmConfig(true);
    setFcmSetupError('');
    setFcmEnableApiUrl('');
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/push/configure-fcm', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ serviceAccountJson: trimmed }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        enableUrl?: string;
      };
      if (!res.ok || !data.ok) {
        setFcmSetupError(data.error || 'تعذر حفظ مفتاح حساب الخدمة.');
        if (data.enableUrl) setFcmEnableApiUrl(data.enableUrl);
        return;
      }
      setFcmConfigured(true);
      setFcmJsonInput('');
      setIsFcmSetupModalOpen(false);
      onNotify('تم تفعيل مفتاح إشعارات الأندرويد (FCM) بنجاح! يمكنك الآن إشعار التلاميذ حتى والتطبيق مغلق.');
    } catch {
      setFcmSetupError('تعذر الاتصال بالخادم لحفظ المفتاح.');
    } finally {
      setIsSavingFcmConfig(false);
    }
  };

  const syncChallengeInviteStatus = async (
    targetSessionId: string,
    status: 'countdown' | 'active' | 'finished'
  ) => {
    try {
      await updateDoc(doc(db, 'challengeInvites', targetSessionId), {
        status,
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Non-blocking: invite doc may not exist for legacy sessions or already be finished
    }
  };

  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) return;
    void ensureAppPushVapidConfig(user);
    void refreshFcmStatus();
  }, [authReady, user?.uid, user?.emailVerified]);

  const handlePingStudentsForSession = async (target: LiveSession) => {
    if (!target || target.status !== 'waiting' || isPingingInvite) return;
    setIsPingingInvite(true);
    const nextPing = ((invitePingCounterRef.current[target.sessionId] || 0) % 999) + 1;
    invitePingCounterRef.current[target.sessionId] = nextPing;
    try {
      let inviteUpdated = false;
      try {
        await updateDoc(doc(db, 'challengeInvites', target.sessionId), {
          pingNonce: nextPing,
          updatedAt: serverTimestamp(),
        });
        inviteUpdated = true;
      } catch {
        await setDoc(doc(db, 'challengeInvites', target.sessionId), {
          inviteId: target.sessionId,
          sessionId: target.sessionId,
          supervisorId: target.supervisorId,
          supervisorName: (target.supervisorName || 'الأستاذ المشرف').slice(0, 100),
          title: (target.title || 'تحدي مباشر').slice(0, 120),
          className: (target.className || 'الجميع').slice(0, 60),
          level: target.level,
          gameMode: target.gameMode || 'classic',
          ...(target.arenaTheme ? { arenaTheme: target.arenaTheme } : {}),
          status: 'waiting',
          pingNonce: nextPing,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        inviteUpdated = true;
      }

      const pushRes = await dispatchChallengeWebPush(user, [
        {
          sessionId: target.sessionId,
          title: target.title || 'تحدٍّ مباشر',
          level: target.level,
          gameMode: target.gameMode || 'classic',
          ...(target.arenaTheme ? { arenaTheme: target.arenaTheme } : {}),
        },
      ]);

      if (pushRes.sent > 0) {
        onNotify(
          `تم إرسال إشعار منبثق إلى ${pushRes.sent} هاتف وتحديث غرفة ${GRADE_LEVEL_LABELS[target.level]}!`
        );
      } else if (pushRes.fcmConfigMissing) {
        setFcmConfigured(false);
        setIsFcmSetupModalOpen(true);
        onNotify(
          `يوجد ${pushRes.fcmTargets || 1} هاتف أندرويد مسجّل، لكن الخادم يفتقد مفتاح حساب خدمة Firebase لإرسال إشعار الخلفية عندما يكون التطبيق مغلقاً.`,
          'error'
        );
      } else if (inviteUpdated) {
        onNotify(
          `تم إرسال التنبيه لتطبيق التلميذ (${GRADE_LEVEL_LABELS[target.level]}). ملاحظة: لم يفعّل التلاميذ إشعارات الخلفية على هواتفهم بعد.`
        );
      }
    } catch (err) {
      console.warn('[LiveQuizHost] Failed to ping challenge invite:', err);
      onNotify('تعذر إرسال الإشعار حالياً، حاول مجدداً.', 'error');
    } finally {
      setIsPingingInvite(false);
    }
  };

  const updateScheduledStartTime = async (targetSessionId: string, targetMs: number) => {
    const target = openSessionsRef.current.find((s) => s.sessionId === targetSessionId);
    if (!target || target.status !== 'waiting') return;
    if (!confirmedSessionIdsRef.current.has(targetSessionId)) return;
    const lockKey = `${targetSessionId}:schedule`;
    if (inFlightTransitionsRef.current.has(lockKey)) return;
    inFlightTransitionsRef.current.add(lockKey);
    try {
      await updateDoc(doc(db, 'liveSessions', targetSessionId), {
        autoLaunchAtMs: targetMs,
        updatedAt: serverTimestamp(),
      });
      onNotify(
        targetMs > 0
          ? `تم ضبط توقيت بدء التحدي عند الساعة ${formatClockHHMM(targetMs)}`
          : 'تم التحويل إلى الإطلاق اليدوي (عبر زر ابدأ)'
      );
    } catch (error) {
      handleTransitionError(error, targetSessionId, 'update schedule');
    } finally {
      inFlightTransitionsRef.current.delete(lockKey);
    }
  };

  const handleApplyLobbyStartTime = () => {
    if (!session) return;
    const targetMs = parseClockTimeToFutureMs(editStartTimeInput);
    if (targetMs <= 0) {
      onNotify('يرجى إدخال توقيت بدء بعد الوقت الحالي', 'error');
      return;
    }
    updateScheduledStartTime(session.sessionId, targetMs);
  };

  const handleSyncScheduleAllWaiting = async (hhmm: string) => {
    const targetMs = parseClockTimeToFutureMs(hhmm);
    if (targetMs <= 0) {
      onNotify('يرجى إدخال توقيت بدء بعد الوقت الحالي', 'error');
      return;
    }
    const waitingList = openSessionsRef.current.filter(
      (s) => s.status === 'waiting' && confirmedSessionIdsRef.current.has(s.sessionId)
    );
    if (waitingList.length === 0) return;
    const results = await Promise.allSettled(
      waitingList.map((s) =>
        updateDoc(doc(db, 'liveSessions', s.sessionId), {
          autoLaunchAtMs: targetMs,
          updatedAt: serverTimestamp(),
        }).catch((error) => {
          handleTransitionError(error, s.sessionId, 'sync schedule');
          throw error;
        })
      )
    );
    const succeeded = results.filter((r) => r.status === 'fulfilled').length;
    if (succeeded > 0) {
      onNotify(
        `تم ضبط توقيت بدء موحّد (${formatClockHHMM(targetMs)}) لـ ${succeeded} قاعات منتظرة`
      );
    }
  };

  const handleClearScheduleAllWaiting = async () => {
    const waitingList = openSessionsRef.current.filter(
      (s) => s.status === 'waiting' && confirmedSessionIdsRef.current.has(s.sessionId)
    );
    if (waitingList.length === 0) return;
    const results = await Promise.allSettled(
      waitingList.map((s) =>
        updateDoc(doc(db, 'liveSessions', s.sessionId), {
          autoLaunchAtMs: 0,
          updatedAt: serverTimestamp(),
        }).catch((error) => {
          handleTransitionError(error, s.sessionId, 'clear schedule');
          throw error;
        })
      )
    );
    const succeeded = results.filter((r) => r.status === 'fulfilled').length;
    if (succeeded > 0) {
      onNotify(`تم تحويل ${succeeded} قاعات إلى الإطلاق اليدوي`);
    }
  };

  const startCountdownNow = async (targetSessionId: string): Promise<boolean> => {
    if (!targetSessionId) return false;
    const target = openSessionsRef.current.find((s) => s.sessionId === targetSessionId);
    if (!target || target.status !== 'waiting') return false;
    if (!confirmedSessionIdsRef.current.has(targetSessionId)) return false;

    const list = participantsBySessionRef.current[targetSessionId] || [];
    if (isTwoTeamArenaMode(target.gameMode)) {
      const balance = getTugBalanceForSession(target, list);
      if (!balance.isBalanced) {
        const arenaLabel =
          TEAM_ARENA_META[resolveArenaTheme(target.gameMode, target.arenaTheme)].shortTitle;
        onNotify(
          balance.countA === 0 && balance.countB === 0
            ? `لا يمكن بدء ${arenaLabel} قبل انضمام لاعبين إلى الفريقين بعدد متساوٍ.`
            : `لا يمكن بدء ${arenaLabel} إلا بتساوي عدد الأفراد في الفريقين (${balance.cfg.teamA.name}: ${balance.countA} ضد ${balance.cfg.teamB.name}: ${balance.countB}).`,
          'error'
        );
        return false;
      }
    }
    if (target.gameMode === 'teams') {
      const multiBalance = getMultiTeamBalanceForSession(target, list);
      if (!multiBalance.isBalanced) {
        onNotify(
          multiBalance.maxCount === 0
            ? 'لا يمكن بدء تحدي الفرق قبل انضمام لاعبين أو إضافة بوتات لكل فريق بعدد متساوٍ.'
            : 'لا يمكن بدء تحدي الفرق إلا بتساوي عدد الأعضاء في جميع الفرق — استخدم زر «إضافة بوتات للتعادل».',
          'error'
        );
        return false;
      }
    }
    if (target.gameMode === 'knockout_wheel' && list.length < 2) {
      onNotify(
        'تتطلب بطولة العجلة الإقصائية انضمام متسابقَين (2) على الأقل في الغرفة لبدء القرعة والمواجهات الثنائية.',
        'error'
      );
      return false;
    }

    const lockKey = `${targetSessionId}:countdown`;
    if (inFlightTransitionsRef.current.has(lockKey)) return false;
    inFlightTransitionsRef.current.add(lockKey);
    try {
      await publishSummaryLeaderboard(targetSessionId, list);
      await updateDoc(doc(db, 'liveSessions', targetSessionId), {
        status: 'countdown',
        countdownStartedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      void syncChallengeInviteStatus(targetSessionId, 'countdown');
      return true;
    } catch (error) {
      handleTransitionError(error, targetSessionId, 'start countdown');
      return false;
    } finally {
      inFlightTransitionsRef.current.delete(lockKey);
    }
  };

  const startAllWaitingSessions = async () => {
    const waitingList = openSessionsRef.current.filter(
      (s) => s.status === 'waiting' && confirmedSessionIdsRef.current.has(s.sessionId)
    );
    if (waitingList.length === 0) return;
    const results = await Promise.all(waitingList.map((s) => startCountdownNow(s.sessionId)));
    const startedCount = results.filter(Boolean).length;
    if (startedCount > 0) {
      onNotify(`تم إطلاق العد التنازلي المتزامن لـ ${startedCount} مسابقات معاً!`);
    }
  };

  const activateQuizNow = async (sessionId: string) => {
    if (!sessionId) return;
    const target = openSessionsRef.current.find((s) => s.sessionId === sessionId);
    if (!target || (target.status !== 'waiting' && target.status !== 'countdown')) return;
    if (!confirmedSessionIdsRef.current.has(sessionId)) return;
    const lockKey = `${sessionId}:active`;
    if (inFlightTransitionsRef.current.has(lockKey)) return;
    inFlightTransitionsRef.current.add(lockKey);
    try {
      await updateDoc(doc(db, 'liveSessions', sessionId), {
        status: 'active',
        startedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      void syncChallengeInviteStatus(sessionId, 'active');
    } catch (error) {
      handleTransitionError(error, sessionId, 'activate quiz');
    } finally {
      inFlightTransitionsRef.current.delete(lockKey);
    }
  };

  const finishSessionNow = async (sessionId: string) => {
    if (!sessionId) return;
    const target = openSessionsRef.current.find((s) => s.sessionId === sessionId);
    if (!target || target.status === 'finished') return;
    if (!confirmedSessionIdsRef.current.has(sessionId)) return;
    const lockKey = `${sessionId}:finished`;
    if (inFlightTransitionsRef.current.has(lockKey)) return;
    inFlightTransitionsRef.current.add(lockKey);
    try {
      const list = participantsBySessionRef.current[sessionId] || [];
      await publishSummaryLeaderboard(sessionId, list);
      await updateDoc(doc(db, 'liveSessions', sessionId), {
        status: 'finished',
        finishedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      void syncChallengeInviteStatus(sessionId, 'finished');
    } catch (error) {
      handleTransitionError(error, sessionId, 'finish session');
    } finally {
      inFlightTransitionsRef.current.delete(lockKey);
    }
  };

  const finishAllActiveSessions = async () => {
    const activeList = openSessionsRef.current.filter(
      (s) => s.status === 'active' && confirmedSessionIdsRef.current.has(s.sessionId)
    );
    if (activeList.length === 0) return;
    await Promise.all(activeList.map((s) => finishSessionNow(s.sessionId)));
    onNotify(`تم إنهاء ${activeList.length} مسابقات ونشر الترتيب النهائي لجميع المستويات.`);
  };

  const closeOrDeleteSession = async (target: LiveSession) => {
    if (target.status === 'waiting') {
      // Unmount LiveSessionOrchestrator and detach its participants listener BEFORE deleting the parent doc
      dismissSessionFromHub(target.sessionId);
      await new Promise((resolve) => setTimeout(resolve, 150));
      try {
        await deleteLiveSessionCascade(target.sessionId);
        onNotify(`تم إغلاق وحذف قاعة ${GRADE_LEVEL_LABELS[target.level]} (${target.sessionId}) وجميع بياناتها.`);
      } catch (error) {
        const code = (error as { code?: string } | null)?.code;
        if (code !== 'not-found') {
          console.error(`[LiveQuizHost] Failed to delete waiting session ${target.sessionId}:`, error);
          onNotify(`تمت إزالة قاعة ${target.sessionId} من لوحة المتابعة`, 'info');
        }
      }
      return;
    }

    // Finished session: dismiss from the active hub board without deleting cloud history
    dismissSessionFromHub(target.sessionId);
    onNotify(`تمت إزالة قاعة ${target.sessionId} من لوحة المتابعة`);
  };

  const permanentlyDeleteFinishedSession = async (target: LiveSession) => {
    if (!target || target.status !== 'finished') return;
    dismissSessionFromHub(target.sessionId);
    await new Promise((resolve) => setTimeout(resolve, 150));
    try {
      await deleteLiveSessionCascade(target.sessionId);
      onNotify(`تم حذف القاعة (${target.sessionId}) وجميع المشاركين والملخصات من السحابة.`);
    } catch (error) {
      console.error(`[LiveQuizHost] Failed to cascade delete finished session ${target.sessionId}:`, error);
      onNotify(`تعذر حذف بيانات قاعة ${target.sessionId} بالكامل.`, 'error');
    }
  };

  const removeParticipant = async (participantId: string) => {
    if (!session) return;
    const path = `liveSessions/${session.sessionId}/participants/${participantId}`;
    try {
      await deleteDoc(doc(db, 'liveSessions', session.sessionId, 'participants', participantId));
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.DELETE, path);
      } catch {
        onNotify('تعذر إزالة المشارك حالياً، حاول مرة أخرى.', 'error');
      }
    }
  };

  const banParticipantFromLobby = async (participant: SessionParticipant) => {
    if (!session || !auth.currentUser || isBotParticipant(participant)) return;
    const targetUid = participant.uid || participant.participantId;
    let resolvedDeviceId = participant.deviceId || '';
    let resolvedDeviceLabel = '';
    if (!resolvedDeviceId && targetUid) {
      try {
        const presenceSnap = await getDoc(doc(db, 'studentPresence', targetUid));
        if (presenceSnap.exists()) {
          const pData = presenceSnap.data() as { deviceId?: string; deviceLabel?: string };
          resolvedDeviceId = pData.deviceId || '';
          resolvedDeviceLabel = pData.deviceLabel || '';
        }
      } catch {
        // non-fatal
      }
    }
    try {
      await banStudentAndDevice(auth.currentUser, {
        uid: targetUid,
        email: participant.email,
        fullName: participant.fullName,
        deviceId: resolvedDeviceId || undefined,
        deviceLabel: resolvedDeviceLabel || undefined,
        sessionId: session.sessionId,
      });
      onNotify(`تم حظر التلميذ (${participant.fullName}) وجهازه وإخراجه من الغرفة.`);
    } catch {
      onNotify('تعذر حظر التلميذ. هذه الصلاحية محصورة بالمشرف الرئيسي.', 'error');
    }
  };

  const switchParticipantTeam = async (
    targetSession: LiveSession,
    participant: SessionParticipant
  ) => {
    if (!isTwoTeamArenaMode(targetSession.gameMode) || targetSession.status !== 'waiting') return;
    if (movingParticipantId === participant.participantId) return;
    const cfg = getTugTeamsConfig(targetSession);
    const isCurrentlyTeamA =
      participant.teamId === cfg.teamA.id ||
      (!participant.teamId && participant.teamName === cfg.teamA.name);
    const nextTeam = isCurrentlyTeamA ? cfg.teamB : cfg.teamA;
    const path = `liveSessions/${targetSession.sessionId}/participants/${participant.participantId}`;
    setMovingParticipantId(participant.participantId);
    try {
      await updateDoc(
        doc(db, 'liveSessions', targetSession.sessionId, 'participants', participant.participantId),
        {
          teamId: nextTeam.id.slice(0, 64),
          teamName: nextTeam.name.slice(0, 60),
          updatedAt: serverTimestamp(),
        }
      );
      onNotify(`تم نقل ${participant.fullName} إلى ${nextTeam.name}`);
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.UPDATE, path);
      } catch {
        onNotify('تعذر نقل العضو حالياً، حاول مرة أخرى.', 'error');
      }
    } finally {
      setMovingParticipantId(null);
    }
  };

  const transferParticipantToClass = async (
    targetSession: LiveSession,
    participant: SessionParticipant,
    targetClassId: string
  ) => {
    if (
      targetSession.gameMode !== 'class_battle' ||
      targetSession.status === 'finished' ||
      movingParticipantId === participant.participantId
    ) {
      return;
    }
    const classesList = getBattleClassesConfig(targetSession);
    const chosen = classesList.find((c) => c.id === targetClassId);
    if (!chosen || (participant.teamId === chosen.id && participant.teamName === chosen.name)) {
      return;
    }
    const path = `liveSessions/${targetSession.sessionId}/participants/${participant.participantId}`;
    setMovingParticipantId(participant.participantId);
    try {
      await updateDoc(
        doc(db, 'liveSessions', targetSession.sessionId, 'participants', participant.participantId),
        {
          teamId: chosen.id.slice(0, 64),
          teamName: chosen.name.slice(0, 60),
          className: chosen.name.slice(0, 60),
          updatedAt: serverTimestamp(),
        }
      );
      onNotify(`تم تحويل ${participant.fullName} إلى القسم: ${chosen.name}`);
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.UPDATE, path);
      } catch {
        onNotify('تعذر تحويل التلميذ حالياً، حاول مرة أخرى.', 'error');
      }
    } finally {
      setMovingParticipantId(null);
    }
  };

  const saveLobbyBattleClasses = async (targetSession: LiveSession) => {
    if (
      !editingBattleClasses ||
      targetSession.status !== 'waiting' ||
      isSavingBattleClasses
    ) {
      return;
    }
    const cleaned = editingBattleClasses
      .map((c, idx) => ({
        id: (c.id || `cls-${idx + 1}`).trim().slice(0, 64),
        name: c.name.trim().slice(0, 60),
      }))
      .filter((c) => c.name.length > 0)
      .slice(0, 10);
    if (cleaned.length < 2) {
      onNotify('يجب وجود قسمين على الأقل بتسمية واضحة.', 'error');
      return;
    }
    setIsSavingBattleClasses(true);
    try {
      await updateDoc(doc(db, 'liveSessions', targetSession.sessionId), {
        battleClasses: cleaned,
        updatedAt: serverTimestamp(),
      });
      // Sync renamed class names to already-joined participants in those classes
      const list = participantsBySessionRef.current[targetSession.sessionId] || [];
      const byId = new Map<string, BattleClassOption>(cleaned.map((c) => [c.id, c]));
      const toRename = list.filter((p) => {
        if (!p.teamId) return false;
        const next = byId.get(p.teamId);
        return !!next && (p.teamName !== next.name || p.className !== next.name);
      });
      if (toRename.length > 0) {
        await Promise.all(
          toRename.map((p) => {
            const next = byId.get(p.teamId!)!;
            return updateDoc(
              doc(db, 'liveSessions', targetSession.sessionId, 'participants', p.participantId),
              {
                teamId: next.id,
                teamName: next.name,
                className: next.name,
                updatedAt: serverTimestamp(),
              }
            ).catch(() => {});
          })
        );
      }
      setEditingBattleClasses(null);
      onNotify('تم تحديث أسماء الأقسام المتنافسة بنجاح');
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.UPDATE, `liveSessions/${targetSession.sessionId}`);
      } catch {
        onNotify('تعذر حفظ أسماء الأقسام حالياً.', 'error');
      }
    } finally {
      setIsSavingBattleClasses(false);
    }
  };

  const autoBalanceTugTeams = async (targetSession: LiveSession) => {
    if (!isTwoTeamArenaMode(targetSession.gameMode) || targetSession.status !== 'waiting') return;
    if (isAutoBalancing) return;
    const list = participantsBySessionRef.current[targetSession.sessionId] || [];
    const cfg = getTugTeamsConfig(targetSession);
    const teamAMembers = list.filter(
      (p) => p.teamId === cfg.teamA.id || (!p.teamId && p.teamName === cfg.teamA.name)
    );
    const teamBMembers = list.filter((p) => !teamAMembers.includes(p));
    const diff = teamAMembers.length - teamBMembers.length;
    if (Math.abs(diff) < 2) {
      onNotify('الفرق بين الفريقين عضو واحد فقط؛ أضف لاعباً أو أزل عضواً لتحقيق التساوي التام.', 'error');
      return;
    }
    const moveCount = Math.floor(Math.abs(diff) / 2);
    const sourceList = diff > 0 ? teamAMembers : teamBMembers;
    const destTeam = diff > 0 ? cfg.teamB : cfg.teamA;
    const toMove = sourceList.slice(-moveCount);

    setIsAutoBalancing(true);
    try {
      await Promise.all(
        toMove.map((p) =>
          updateDoc(
            doc(db, 'liveSessions', targetSession.sessionId, 'participants', p.participantId),
            {
              teamId: destTeam.id.slice(0, 64),
              teamName: destTeam.name.slice(0, 60),
              updatedAt: serverTimestamp(),
            }
          )
        )
      );
      onNotify(`تمت الموازنة التلقائية بنقل ${toMove.length} عضو إلى ${destTeam.name}.`);
    } catch (error) {
      try {
        handleFirestoreError(
          error,
          OperationType.UPDATE,
          `liveSessions/${targetSession.sessionId}/participants`
        );
      } catch {
        onNotify('تعذر إتمام الموازنة التلقائية، حاول نقل الأعضاء يدوياً.', 'error');
      }
    } finally {
      setIsAutoBalancing(false);
    }
  };

  const transferParticipantToTeam = async (
    targetSession: LiveSession,
    participant: SessionParticipant,
    targetTeamId: string
  ) => {
    if (
      targetSession.gameMode !== 'teams' ||
      targetSession.status !== 'waiting' ||
      movingParticipantId === participant.participantId
    ) {
      return;
    }
    const multiBalance = getMultiTeamBalanceForSession(
      targetSession,
      participantsBySessionRef.current[targetSession.sessionId] || []
    );
    const chosen = multiBalance.teams.find((t) => t.id === targetTeamId);
    if (!chosen || (participant.teamId === chosen.id && participant.teamName === chosen.name)) {
      return;
    }
    const path = `liveSessions/${targetSession.sessionId}/participants/${participant.participantId}`;
    setMovingParticipantId(participant.participantId);
    try {
      await updateDoc(
        doc(db, 'liveSessions', targetSession.sessionId, 'participants', participant.participantId),
        {
          teamId: chosen.id.slice(0, 64),
          teamName: chosen.name.slice(0, 60),
          updatedAt: serverTimestamp(),
        }
      );
      onNotify(`تم نقل ${participant.fullName} إلى ${chosen.name}`);
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.UPDATE, path);
      } catch {
        onNotify('تعذر نقل العضو حالياً، حاول مرة أخرى.', 'error');
      }
    } finally {
      setMovingParticipantId(null);
    }
  };

  const writeBotParticipants = async (
    targetSession: LiveSession,
    plans: Array<{ teamId: string; teamName: string; gender?: 'male' | 'female'; className?: string }>,
    successMsg: string
  ) => {
    if (plans.length === 0 || isAddingBot) return;
    const list = participantsBySessionRef.current[targetSession.sessionId] || [];
    const existingBotCount = list.filter((p) => isBotParticipant(p)).length;

    setIsAddingBot(true);
    try {
      const baseTs = Date.now();
      await Promise.all(
        plans.map((plan, idx) => {
          const botNumber = existingBotCount + idx + 1;
          const randSuffix = Math.random().toString(36).slice(2, 6);
          const botId = `bot_${baseTs}_${idx}_${randSuffix}`.slice(0, 64);
          const payload: Record<string, unknown> = {
            participantId: botId,
            uid: botId,
            email: 'bot@physics.local',
            sessionId: targetSession.sessionId,
            fullName: `بوت الفيزياء #${botNumber}`,
            className: (plan.className || 'بوت آلي').slice(0, 60),
            teamId: plan.teamId.slice(0, 64),
            teamName: plan.teamName.slice(0, 60),
            isBot: true,
            score: 0,
            correctCount: 0,
            answeredCount: 0,
            currentIndex: 0,
            totalTimeMs: 0,
            finished: false,
            joinedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          if (plan.gender) {
            payload.gender = plan.gender;
          }
          return setDoc(
            doc(db, 'liveSessions', targetSession.sessionId, 'participants', botId),
            payload
          );
        })
      );
      onNotify(successMsg);
    } catch (error) {
      try {
        handleFirestoreError(
          error,
          OperationType.CREATE,
          `liveSessions/${targetSession.sessionId}/participants`
        );
      } catch {
        onNotify('تعذر إضافة البوت حالياً، حاول مرة أخرى.', 'error');
      }
    } finally {
      setIsAddingBot(false);
    }
  };

  const addBotsToBalanceTeams = async (
    targetSession: LiveSession,
    specificTeam?: 'A' | 'B'
  ) => {
    if (!isTwoTeamArenaMode(targetSession.gameMode) || targetSession.status !== 'waiting') return;
    if (isAddingBot) return;

    const list = participantsBySessionRef.current[targetSession.sessionId] || [];
    const balance = getTugBalanceForSession(targetSession, list);
    const { cfg, countA, countB } = balance;

    type BotPlan = { teamId: string; teamName: string; gender: 'male' | 'female' };
    const plans: BotPlan[] = [];

    if (specificTeam === 'A') {
      plans.push({ teamId: cfg.teamA.id, teamName: cfg.teamA.name, gender: 'male' });
    } else if (specificTeam === 'B') {
      plans.push({ teamId: cfg.teamB.id, teamName: cfg.teamB.name, gender: 'female' });
    } else if (countA === 0 && countB === 0) {
      plans.push({ teamId: cfg.teamA.id, teamName: cfg.teamA.name, gender: 'male' });
      plans.push({ teamId: cfg.teamB.id, teamName: cfg.teamB.name, gender: 'female' });
    } else if (countA !== countB) {
      const deficit = Math.min(10, Math.abs(countA - countB));
      const needsA = countA < countB;
      const targetTeam = needsA ? cfg.teamA : cfg.teamB;
      for (let i = 0; i < deficit; i += 1) {
        plans.push({
          teamId: targetTeam.id,
          teamName: targetTeam.name,
          gender: needsA ? 'male' : 'female',
        });
      }
    } else {
      onNotify('الفريقان متساويان بالفعل وجاهزان للانطلاق.');
      return;
    }

    const msg =
      !specificTeam && countA === 0 && countB === 0
        ? 'تمت إضافة بوت لكل فريق (1 ضد 1) — الجلسة جاهزة لإطلاق المسابقة.'
        : plans.length === 1
        ? `تمت إضافة بوت إلى ${plans[0].teamName}.`
        : `تمت إضافة ${plans.length} بوتات إلى ${plans[0].teamName} لتحقيق التساوي التام.`;

    await writeBotParticipants(targetSession, plans, msg);
  };

  const addBotsToMultiTeams = async (
    targetSession: LiveSession,
    specificTeamId?: string
  ) => {
    if (
      (targetSession.gameMode !== 'teams' && targetSession.gameMode !== 'class_battle') ||
      targetSession.status !== 'waiting' ||
      isAddingBot
    ) {
      return;
    }

    const list = participantsBySessionRef.current[targetSession.sessionId] || [];
    const balance = getMultiTeamBalanceForSession(targetSession, list);
    if (balance.teams.length < 2) {
      onNotify('يجب وجود فريقين على الأقل لإضافة بوتات التساوي.', 'error');
      return;
    }

    const isClassBattle = targetSession.gameMode === 'class_battle';
    const plans: Array<{ teamId: string; teamName: string; className?: string }> = [];

    if (specificTeamId) {
      const target = balance.teams.find((t) => t.id === specificTeamId);
      if (!target) return;
      plans.push({
        teamId: target.id,
        teamName: target.name,
        className: isClassBattle ? target.name : 'بوت آلي',
      });
    } else if (balance.maxCount === 0) {
      balance.teams.forEach((t) => {
        plans.push({
          teamId: t.id,
          teamName: t.name,
          className: isClassBattle ? t.name : 'بوت آلي',
        });
      });
    } else if (!balance.isBalanced) {
      for (const t of balance.teams) {
        const deficit = Math.max(0, balance.maxCount - t.count);
        for (let i = 0; i < deficit && plans.length < 18; i += 1) {
          plans.push({
            teamId: t.id,
            teamName: t.name,
            className: isClassBattle ? t.name : 'بوت آلي',
          });
        }
      }
    } else {
      onNotify('جميع الفرق متساوية بالفعل وجاهزة للبدء.');
      return;
    }

    const msg = specificTeamId
      ? `تمت إضافة بوت إلى ${plans[0].teamName}.`
      : balance.maxCount === 0
      ? `تمت إضافة بوت واحد لكل ${isClassBattle ? 'قسم' : 'فريق'} (${plans.length} بوتات) — الجلسة متساوية وجاهزة للبدء.`
      : `تمت إضافة ${plans.length} بوتات لجعل عدد الأعضاء متساوياً في جميع ${isClassBattle ? 'الأقسام' : 'الفرق'}.`;

    await writeBotParticipants(targetSession, plans, msg);
  };

  const removeAllBotsInSession = async (targetSession: LiveSession) => {
    if (targetSession.status !== 'waiting' || isAddingBot) return;
    const list = participantsBySessionRef.current[targetSession.sessionId] || [];
    const bots = list.filter((p) => isBotParticipant(p));
    if (bots.length === 0) return;

    setIsAddingBot(true);
    try {
      await Promise.all(
        bots.map((b) =>
          deleteDoc(doc(db, 'liveSessions', targetSession.sessionId, 'participants', b.participantId))
        )
      );
      onNotify(`تمت إزالة ${bots.length} من البوتات من قاعة الانتظار.`);
    } catch (error) {
      try {
        handleFirestoreError(
          error,
          OperationType.DELETE,
          `liveSessions/${targetSession.sessionId}/participants`
        );
      } catch {
        onNotify('تعذر إزالة البوتات حالياً.', 'error');
      }
    } finally {
      setIsAddingBot(false);
    }
  };

  const handleDownloadResultsImage = async (targetSession?: LiveSession) => {
    const target = targetSession || session;
    if (!target || exportingSessionId) return;
    const list = participantsBySession[target.sessionId] || [];
    const sorted = [...list].sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (target.gameMode === 'survival') {
        const aLives = a.livesLeft ?? target.maxLives ?? 3;
        const bLives = b.livesLeft ?? target.maxLives ?? 3;
        if (bLives !== aLives) return bLives - aLives;
      }
      if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
      return a.totalTimeMs - b.totalTimeMs;
    });
    if (sorted.length === 0) return;

    const finCount = sorted.reduce((acc, p) => acc + (p.finished ? 1 : 0), 0);
    setExportingSessionId(target.sessionId);
    try {
      await downloadLeaderboardAsImage({
        title: target.title,
        subtitle: GRADE_LEVEL_LABELS[target.level],
        totalParticipants: sorted.length,
        finishedCount: finCount,
        fileName: `نتائج_${target.title}_${target.sessionId}`,
        rows: sorted.map((p, idx) => ({
          rank: idx + 1,
          fullName: p.fullName,
          className: p.className,
          score: p.score,
          correctCount: p.correctCount,
          answeredCount: p.answeredCount,
          totalQuestions: target.questions.length,
          finished: p.finished,
        })),
      });
      onNotify(`تم تحميل نتائج ${GRADE_LEVEL_LABELS[target.level]} كصورة بنجاح`);
    } catch (error) {
      console.error(error);
      onNotify('تعذر تصدير قائمة النتائج كصورة، حاول مرة أخرى.', 'error');
    } finally {
      setExportingSessionId(null);
    }
  };

  const openSetupForNewSession = () => {
    setLobbySearch('');
    setLobbyLimit(60);
    setLeaderboardSearch('');
    setLeaderboardLimit(60);
    setHostViewMode('setup');
  };

  const selectSessionDetail = (sid: string) => {
    setLobbySearch('');
    setLobbyLimit(60);
    setLeaderboardSearch('');
    setLeaderboardLimit(60);
    setActiveSessionId(sid);
    setHostViewMode('detail');
  };

  const normalizedBaseUrl = useMemo(() => {
    const raw = (qrBaseUrl || defaultPublicOrigin).trim().replace(/\/+$/, '');
    if (!raw) return defaultPublicOrigin;
    return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  }, [qrBaseUrl, defaultPublicOrigin]);

  const joinUrl = session
    ? `${normalizedBaseUrl}/?code=${encodeURIComponent(session.sessionId)}`
    : '';

  const activeQrLink = shortJoinUrl || joinUrl;

  useEffect(() => {
    setShortJoinUrl('');
  }, [session?.sessionId, normalizedBaseUrl]);

  const handleCopyLink = async () => {
    if (!activeQrLink) return;
    try {
      await navigator.clipboard.writeText(activeQrLink);
      setCopiedLink(true);
      onNotify('تم نسخ رابط الدخول السهل للمسابقة');
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      onNotify('انسخ الرمز يدوياً: ' + session?.sessionId, 'error');
    }
  };

  const handleShortenJoinUrl = async () => {
    if (!joinUrl) return;
    setIsShorteningUrl(true);
    try {
      const { shortUrl, error } = await shortenShareUrlSecure(user || auth.currentUser, joinUrl);
      if (!shortUrl) {
        onNotify(error || 'تعذر تقصير الرابط حالياً.', 'error');
        return;
      }
      setShortJoinUrl(shortUrl);
      try {
        await navigator.clipboard.writeText(shortUrl);
        onNotify(`تم إنشاء ونسخ الرابط السهل: ${shortUrl}`);
      } catch {
        onNotify(`تم إنشاء الرابط السهل: ${shortUrl}`);
      }
    } finally {
      setIsShorteningUrl(false);
    }
  };

  const handleSaveCustomBaseUrl = (nextUrl: string) => {
    const cleaned = nextUrl.trim().replace(/\/+$/, '');
    setQrBaseUrl(cleaned);
    setSavedCustomBaseUrl(cleaned);
    try {
      if (cleaned) {
        localStorage.setItem('host_custom_qr_base_url', cleaned);
      } else {
        localStorage.removeItem('host_custom_qr_base_url');
      }
    } catch {
      // ignore
    }
  };

  // Auth Gate for Supervisor
  if (!authReady) {
    return (
      <div className="h-full flex items-center justify-center">
        <Card className="p-8 text-center space-y-3">
          <Sparkles className="animate-spin text-[#3949AB] dark:text-[#A4B7FF] mx-auto" size={36} />
          <p className="text-[#444746] dark:text-[#B6C0D2] font-bold">جاري التحقق من الاتصال بقاعدة البيانات...</p>
        </Card>
      </div>
    );
  }

  if (!user || !user.emailVerified) {
    const isUnverified = Boolean(user && !user.emailVerified);
    return (
      <div className="h-full min-h-0 flex flex-col gap-3">
        <div className="shrink-0 flex justify-between items-center bg-white dark:bg-[#171D29] px-4 py-2.5 rounded-[20px] md-elevation-1 border border-[#E0E2EC] dark:border-[#2C3548]">
          <Button variant="ghost" size="sm" icon={Home} onClick={onBackHome}>
            الرئيسية
          </Button>
          <Badge color="indigo">المسابقة الجماعية عبر QR</Badge>
        </div>
        <div className="flex-1 min-h-0 flex items-center justify-center">
          <Card className="max-w-lg w-full text-center p-6 md:p-8 space-y-5">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-[#E8EAF6] dark:bg-[#252E52] text-[#3949AB] dark:text-[#A4B7FF] flex items-center justify-center">
              <QrCode size={36} />
            </div>
            <div className="space-y-2">
              <h2 className="text-2xl font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                {isUnverified
                  ? 'يتطلب الحساب توثيق البريد الإلكتروني'
                  : 'إنشاء مسابقة جماعية متزامنة (QR)'}
              </h2>
              <p className="text-sm text-[#444746] dark:text-[#B6C0D2] leading-relaxed">
                {isUnverified
                  ? `الحساب المسجّل حالياً (${user?.email || 'بدون بريد'}) غير موثق بالبريد الإلكتروني. يرجى تسجيل الخروج والدخول بحساب Google موثق لفتح قاعات المسابقات.`
                  : 'سجل الدخول كمشرف بحساب Google لفتح قاعة اختبار مربوطة بقاعدة البيانات، وتوليد رمز QR لدخول التلاميذ ومتابعة نتائجهم وترتيبهم لحظياً.'}
              </p>
            </div>
            <div className="space-y-2.5">
              <Button
                fullWidth
                icon={LogIn}
                disabled={isSigningIn}
                onClick={handleGoogleSignIn}
              >
                {isSigningIn ? 'جاري تسجيل الدخول...' : 'تسجيل دخول المشرف بحساب Google'}
              </Button>
              {isUnverified && (
                <Button
                  fullWidth
                  variant="outline"
                  onClick={async () => {
                    try {
                      await signOutSupervisor();
                      onNotify('تم تسجيل الخروج. يمكنك الآن الدخول بحساب موثق.');
                    } catch {
                      onNotify('تعذر تسجيل الخروج حالياً.', 'error');
                    }
                  }}
                >
                  تسجيل الخروج من الحساب الحالي
                </Button>
              )}
            </div>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full min-h-0 w-full flex flex-col gap-3 animate-[fade-in_0.3s]">
      {/* Background Headless Orchestrators for ALL server-confirmed concurrent sessions */}
      {openSessions
        .filter((sess) => confirmedSessionIds.has(sess.sessionId))
        .map((sess) => (
          <LiveSessionOrchestrator
            key={sess.sessionId}
            session={sess}
            userId={user.uid}
            onParticipantsChange={handleOrchestratorParticipants}
            onCountdownTick={handleOrchestratorCountdown}
            onAutoLaunchTick={handleOrchestratorAutoLaunch}
            onStartCountdown={startCountdownNow}
            onActivateQuiz={activateQuizNow}
            onFinishSession={finishSessionNow}
            onSessionAccessLost={dismissSessionFromHub}
          />
        ))}

      {/* Top Bar + Multi-Room Switcher */}
      <div className="shrink-0 flex flex-wrap justify-between items-center gap-2 bg-white dark:bg-[#171D29] px-4 py-2.5 rounded-[20px] md-elevation-1 border border-[#E0E2EC] dark:border-[#2C3548]">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <Button
            variant="ghost"
            size="sm"
            icon={Home}
            onClick={onBackHome}
            className="whitespace-nowrap shrink-0"
          >
            الرئيسية
          </Button>

          {openSessions.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => setHostViewMode('overview')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black transition-colors whitespace-nowrap shrink-0 ${
                  hostViewMode === 'overview'
                    ? 'bg-[#3949AB] text-white'
                    : 'bg-[#EEF2FA] dark:bg-[#1E2534] text-[#1A237E] dark:text-[#DCE2FF] hover:bg-[#DCE2F7] dark:hover:bg-[#2B354A]'
                }`}
              >
                <LayoutGrid size={14} />
                <span>لوحة القاعات ({openSessions.length})</span>
              </button>

              {/* Quick Tabs for each concurrent open room */}
              <div className="flex items-center gap-1.5 overflow-x-auto max-w-full py-0.5">
                {openSessions.map((sess) => {
                  const isFocused =
                    hostViewMode === 'detail' && session?.sessionId === sess.sessionId;
                  const levelShort =
                    GRADE_LEVEL_LIST.find((g) => g.value === sess.level)?.short || sess.level;
                  const count = participantsBySession[sess.sessionId]?.length || 0;
                  const statusShort =
                    sess.status === 'waiting'
                      ? 'انتظار'
                      : sess.status === 'countdown'
                      ? 'عدّ'
                      : sess.status === 'active'
                      ? 'مباشر'
                      : 'منتهية';
                  return (
                    <button
                      key={sess.sessionId}
                      type="button"
                      onClick={() => selectSessionDetail(sess.sessionId)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-bold border transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                        isFocused
                          ? 'bg-[#E8EAF6] dark:bg-[#252E52] text-[#1A237E] dark:text-[#DCE2FF] border-[#3949AB] dark:border-[#8FA4FF]'
                          : 'bg-[#F8FAFD] dark:bg-[#131924] text-[#444746] dark:text-[#B6C0D2] border-[#DADCE0] dark:border-[#283144] hover:border-[#3949AB]/50'
                      }`}
                    >
                      <span className="font-black text-[#3949AB] dark:text-[#A4B7FF]">
                        {levelShort}
                      </span>
                      <span className="font-mono text-[11px]">{sess.sessionId}</span>
                      <span aria-hidden="true" className="opacity-40">
                        ·
                      </span>
                      <span className="text-[11px]">{statusShort}</span>
                      <span aria-hidden="true" className="opacity-40">
                        ·
                      </span>
                      <span className="text-[11px] font-black">{count}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {hostViewMode === 'detail' && session && (
            <>
              <span className="text-xs font-bold text-[#00553B] dark:text-[#86EFAC] tabular-nums">
                المنضمون: {participants.length}
              </span>
              {session.status === 'active' && (
                <Button
                  variant="danger"
                  size="sm"
                  icon={Flag}
                  onClick={() => finishSessionNow(session.sessionId)}
                  className="whitespace-nowrap shrink-0"
                >
                  إنهاء وعرض الترتيب
                </Button>
              )}
              {(session.status === 'waiting' || session.status === 'finished') && (
                <Button
                  variant="secondary"
                  size="sm"
                  icon={session.status === 'waiting' ? Trash2 : X}
                  onClick={() => closeOrDeleteSession(session)}
                  className="whitespace-nowrap shrink-0"
                >
                  {session.status === 'waiting' ? 'حذف القاعة' : 'إغلاق القاعة'}
                </Button>
              )}
              {session.status === 'finished' && (
                <Button
                  variant="danger"
                  size="sm"
                  icon={Trash2}
                  onClick={() => permanentlyDeleteFinishedSession(session)}
                  className="whitespace-nowrap shrink-0"
                  title="حذف القاعة وجميع بيانات المشاركين من السحابة نهائياً"
                >
                  حذف السجل
                </Button>
              )}
            </>
          )}

          {hostViewMode !== 'setup' ? (
            <Button
              variant="secondary"
              size="sm"
              icon={Plus}
              onClick={openSetupForNewSession}
              className="whitespace-nowrap shrink-0"
            >
              مسابقة جديدة
            </Button>
          ) : (
            openSessions.length > 0 && (
              <Button
                variant="tonal"
                size="sm"
                icon={LayoutGrid}
                onClick={() => setHostViewMode('overview')}
                className="whitespace-nowrap shrink-0"
              >
                العودة للقاعات المفتوحة ({openSessions.length})
              </Button>
            )
          )}
        </div>
      </div>

      {/* Main Content */}
      {hostViewMode === 'overview' && openSessions.length > 0 ? (
        <MultiSessionDashboard
          sessions={openSessions}
          participantsBySession={participantsBySession}
          countdownBySession={countdownBySession}
          autoLaunchBySession={autoLaunchBySession}
          normalizedBaseUrl={normalizedBaseUrl}
          exportingSessionId={exportingSessionId}
          onSelectSession={selectSessionDetail}
          onOpenSetup={openSetupForNewSession}
          onStartSession={startCountdownNow}
          onStartAllWaiting={startAllWaitingSessions}
          onFinishSession={finishSessionNow}
          onFinishAllActive={finishAllActiveSessions}
          onSyncScheduleAllWaiting={handleSyncScheduleAllWaiting}
          onClearScheduleAllWaiting={handleClearScheduleAllWaiting}
          onCloseOrDeleteSession={closeOrDeleteSession}
          onDownloadResultsImage={handleDownloadResultsImage}
          onOpenStudentPreview={onOpenStudentPreview}
          onNotify={onNotify}
        />
      ) : hostViewMode === 'setup' || !session ? (
        // SETUP VIEW (Supports 1 level or multiple levels simultaneously)
        <div className="flex-1 min-h-0 flex justify-center overflow-y-auto custom-scroll py-1">
          <Card className="w-full max-w-3xl my-auto p-5 md:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E0E2EC] dark:border-[#2C3548]">
              <div className="flex items-center gap-3">
                <div className="p-3 rounded-2xl bg-[#E8EAF6] dark:bg-[#252E52] text-[#3949AB] dark:text-[#A4B7FF]">
                  <QrCode size={26} />
                </div>
                <div>
                  <h2 className="text-xl font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                    إعداد قاعات المسابقة المباشرة
                  </h2>
                  <p className="text-xs text-[#444746] dark:text-[#B6C0D2]">
                    يمكنك فتح قاعة لمستوى واحد أو إطلاق مسابقات متزامنة للمستويات الأربعة معاً في نفس الوقت
                  </p>
                </div>
              </div>
              <Button
                variant="tonal"
                size="sm"
                icon={ListChecks}
                onClick={() => setIsAllQuestionsModalOpen(true)}
              >
                عرض أسئلة {GRADE_LEVEL_LABELS[selectedLevel]} ({levelPool.length})
              </Button>
            </div>

            <div className="space-y-3">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <label className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2]">
                    المستويات المستهدفة (يمكن تحديد مستوى واحد أو أكثر معاً)
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={selectAllFourLevels}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition-colors whitespace-nowrap shrink-0 ${
                        selectedLevels.length === 4
                          ? 'bg-[#3949AB] text-white'
                          : 'bg-[#E8EAF6] dark:bg-[#252E52] text-[#1A237E] dark:text-[#DCE2FF] hover:bg-[#DCE2F7] dark:hover:bg-[#2F3B68]'
                      }`}
                    >
                      تحديد المستويات الأربعة معاً (1م – 4م)
                    </button>
                    {selectedLevels.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setSelectedLevels([selectedLevels[0]])}
                        className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#EEF2FA] dark:bg-[#1E2534] text-[#444746] dark:text-[#B6C0D2] hover:bg-[#E0E2EC] dark:hover:bg-[#2B354A] whitespace-nowrap shrink-0"
                      >
                        مستوى واحد فقط
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {GRADE_LEVEL_LIST.map((lvl) => {
                    const lvlCount = questions.filter((q) => q.level === lvl.value).length;
                    const isChecked = selectedLevels.includes(lvl.value);
                    const hasRunningRoom = openLevelsSet.has(lvl.value);
                    return (
                      <button
                        key={lvl.value}
                        type="button"
                        onClick={() => toggleLevelSelection(lvl.value)}
                        className={`md-ripple py-2.5 px-2.5 rounded-2xl text-xs font-bold border transition-all flex flex-col items-center gap-1 ${
                          isChecked
                            ? 'bg-[#3949AB] text-white border-[#3949AB] md-elevation-1'
                            : 'bg-[#F8FAFD] dark:bg-[#131924] text-[#1F1F1F] dark:text-[#E6EAF2] border-[#DADCE0] dark:border-[#283144] hover:border-[#3949AB]/50'
                        }`}
                      >
                        <div className="flex items-center gap-1.5">
                          {isChecked ? <CheckSquare size={14} /> : <Square size={14} className="opacity-50" />}
                          <span className="font-black">{lvl.label}</span>
                        </div>
                        <span
                          className={`text-[10px] tabular-nums ${
                            isChecked ? 'text-[#E8EAF6]' : 'text-[#747775] dark:text-[#8F99AD]'
                          }`}
                        >
                          {lvlCount} سؤال متاح
                        </span>
                        {hasRunningRoom && (
                          <span
                            className={`text-[10px] font-black ${
                              isChecked ? 'text-[#B9F6CA]' : 'text-[#006C4C] dark:text-[#6EE7B7]'
                            }`}
                          >
                            قاعة مفتوحة حالياً
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {isMultiLevelSetup ? (
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2] block">
                    العنوان العام للمسابقات المتزامنة (يُضاف اسم كل مستوى تلقائياً)
                  </label>
                  <Input
                    value={baseMultiTitle}
                    onChange={(e) => setBaseMultiTitle(e.target.value)}
                    placeholder="مثال: تحدي الفيزياء الفصلي"
                    style={{ padding: '0.5rem 0.85rem', fontSize: '0.875rem' }}
                  />
                  <p className="text-[11px] font-semibold text-[#5F6368] dark:text-[#8F99AD]">
                    سيتم إنشاء {selectedLevels.length} قاعات مستقلة في نفس الوقت:{' '}
                    {selectedLevels
                      .map((l) => `${baseMultiTitle.trim() || 'تحدي الفيزياء'} — ${GRADE_LEVEL_LABELS[l]}`)
                      .join(' · ')}
                  </p>
                </div>
              ) : (
                <div>
                  <label className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2] mb-1 block">
                    عنوان التحدي
                  </label>
                  <Input
                    value={quizTitle}
                    onChange={(e) => setQuizTitle(e.target.value)}
                    style={{ padding: '0.5rem 0.85rem', fontSize: '0.875rem' }}
                  />
                </div>
              )}

              {/* Game Mode Selector (10 Modes & Interactive Challenges) */}
              <div className="bg-[#F8FAFD] dark:bg-[#131924] p-3.5 rounded-2xl border border-[#DADCE0] dark:border-[#283144] space-y-2.5">
                <label className="text-xs font-black text-[#1F1F1F] dark:text-[#E6EAF2] flex items-center gap-1.5">
                  <Swords size={14} className="text-[#3949AB] dark:text-[#A4B7FF]" />
                  نمط المسابقة الجماعية (10 أنماط وتحديات تفاعلية)
                </label>

                {/* Base Modes */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                  <button
                    type="button"
                    onClick={() => setGameMode('classic')}
                    className={`md-ripple p-2.5 rounded-2xl border-2 text-right transition-all ${
                      gameMode === 'classic'
                        ? 'bg-[#3949AB] text-white border-[#3949AB] md-elevation-1'
                        : 'bg-white dark:bg-[#171D29] text-[#1F1F1F] dark:text-[#E6EAF2] border-[#DADCE0] dark:border-[#283144] hover:border-[#3949AB]/50'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-black">
                      <Trophy size={14} />
                      <span>كلاسيكي (فردي)</span>
                    </div>
                    <p
                      className={`text-[10px] mt-0.5 ${
                        gameMode === 'classic' ? 'text-[#E8EAF6]' : 'text-[#747775] dark:text-[#8F99AD]'
                      }`}
                    >
                      تنافس فردي مباشر مع ترتيب عمودي
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setGameMode('class_battle')}
                    className={`md-ripple p-2.5 rounded-2xl border-2 text-right transition-all ${
                      gameMode === 'class_battle'
                        ? 'bg-[#0277BD] text-white border-[#0277BD] md-elevation-1'
                        : 'bg-white dark:bg-[#171D29] text-[#1F1F1F] dark:text-[#E6EAF2] border-[#DADCE0] dark:border-[#283144] hover:border-[#0277BD]/50'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-black">
                      <School size={14} />
                      <span>تحدي ما بين الأقسام</span>
                    </div>
                    <p
                      className={`text-[10px] mt-0.5 ${
                        gameMode === 'class_battle' ? 'text-[#E1F5FE]' : 'text-[#747775] dark:text-[#8F99AD]'
                      }`}
                    >
                      تسمية الأقسام، اختيار القسم، تحويل التلاميذ ونفس الأسئلة
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setGameMode('teams')}
                    className={`md-ripple p-2.5 rounded-2xl border-2 text-right transition-all ${
                      gameMode === 'teams'
                        ? 'bg-[#006C4C] text-white border-[#006C4C] md-elevation-1'
                        : 'bg-white dark:bg-[#171D29] text-[#1F1F1F] dark:text-[#E6EAF2] border-[#DADCE0] dark:border-[#283144] hover:border-[#006C4C]/50'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-black">
                      <Users size={14} />
                      <span>تحدي الفرق</span>
                    </div>
                    <p
                      className={`text-[10px] mt-0.5 ${
                        gameMode === 'teams' ? 'text-[#E0F2F1]' : 'text-[#747775] dark:text-[#8F99AD]'
                      }`}
                    >
                      تعاون جماعي، شريط تقدّم حي وأفضل لاعب
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setGameMode('survival')}
                    className={`md-ripple p-2.5 rounded-2xl border-2 text-right transition-all ${
                      gameMode === 'survival'
                        ? 'bg-[#BA1A1A] text-white border-[#BA1A1A] md-elevation-1'
                        : 'bg-white dark:bg-[#171D29] text-[#1F1F1F] dark:text-[#E6EAF2] border-[#DADCE0] dark:border-[#283144] hover:border-[#BA1A1A]/50'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-black">
                      <Heart size={14} />
                      <span>تحدي البقاء (3 قلوب)</span>
                    </div>
                    <p
                      className={`text-[10px] mt-0.5 ${
                        gameMode === 'survival' ? 'text-[#FFDAD6]' : 'text-[#747775] dark:text-[#8F99AD]'
                      }`}
                    >
                      الموت المفاجئ — كل خطأ ينقص قلباً
                    </p>
                  </button>
                </div>

                {/* Interactive Battle & Challenges (Two-Team Arena + 5 Individual Interactive Challenges) */}
                <div className="pt-1 space-y-1.5">
                  <p className="text-[11px] font-black text-[#5F6368] dark:text-[#9AA5B8]">
                    التحديات التفاعلية المباشرة (عبر هواتف التلاميذ + شاشة السبورة):
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => handleSelectArenaTheme(arenaTheme)}
                      className={`md-ripple p-2.5 rounded-2xl border-2 text-right transition-all ${
                        isTwoTeamArenaMode(gameMode)
                          ? 'text-white md-elevation-1'
                          : 'bg-white dark:bg-[#171D29] text-[#1F1F1F] dark:text-[#E6EAF2] border-[#DADCE0] dark:border-[#283144] hover:border-[#3949AB]/50'
                      }`}
                      style={
                        isTwoTeamArenaMode(gameMode)
                          ? {
                              backgroundColor: TEAM_ARENA_META[arenaTheme].accentHex,
                              borderColor: TEAM_ARENA_META[arenaTheme].accentHex,
                            }
                          : undefined
                      }
                    >
                      <div className="flex items-center justify-between gap-1.5 text-xs font-black">
                        <span className="inline-flex items-center gap-1.5 truncate">
                          <Swords size={14} className="shrink-0" />
                          <span>مواجهة فريقين</span>
                        </span>
                        <span className="text-[10px] font-bold opacity-85 shrink-0">8 حلبات</span>
                      </div>
                      <p
                        className={`text-[10px] mt-0.5 leading-snug ${
                          isTwoTeamArenaMode(gameMode)
                            ? 'text-white/85'
                            : 'text-[#747775] dark:text-[#8F99AD]'
                        }`}
                      >
                        شدّ الحبل، الصواريخ، الميزان، القوارب، البرج، الدارة، القمة، وركلات الترجيح
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setGameMode('pass_torch')}
                      className={`md-ripple p-2.5 rounded-2xl border-2 text-right transition-all ${
                        gameMode === 'pass_torch'
                          ? 'bg-[#EA580C] text-white border-[#EA580C] md-elevation-1'
                          : 'bg-white dark:bg-[#171D29] text-[#1F1F1F] dark:text-[#E6EAF2] border-[#DADCE0] dark:border-[#283144] hover:border-[#EA580C]/50'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-xs font-black">
                        <Flame size={14} />
                        <span>تمرير الشعلة</span>
                      </div>
                      <p
                        className={`text-[10px] mt-0.5 ${
                          gameMode === 'pass_torch' ? 'text-[#FFEDD5]' : 'text-[#747775] dark:text-[#8F99AD]'
                        }`}
                      >
                        مؤقت شعلة سري متسارع وتمرير سريع للإجابات
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setGameMode('millionaire')}
                      className={`md-ripple p-2.5 rounded-2xl border-2 text-right transition-all ${
                        gameMode === 'millionaire'
                          ? 'bg-[#B45309] text-white border-[#B45309] md-elevation-1'
                          : 'bg-white dark:bg-[#171D29] text-[#1F1F1F] dark:text-[#E6EAF2] border-[#DADCE0] dark:border-[#283144] hover:border-[#D97706]/50'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-xs font-black">
                        <Crown size={14} />
                        <span>من سيربح المليون</span>
                      </div>
                      <p
                        className={`text-[10px] mt-0.5 ${
                          gameMode === 'millionaire' ? 'text-[#FEF3C7]' : 'text-[#747775] dark:text-[#8F99AD]'
                        }`}
                      >
                        10 درجات، محطتا أمان و3 وسائل مساعدة لكل تلميذ
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setGameMode('surprise_wheel')}
                      className={`md-ripple p-2.5 rounded-2xl border-2 text-right transition-all ${
                        gameMode === 'surprise_wheel'
                          ? 'bg-[#6A1B9A] text-white border-[#6A1B9A] md-elevation-1'
                          : 'bg-white dark:bg-[#171D29] text-[#1F1F1F] dark:text-[#E6EAF2] border-[#DADCE0] dark:border-[#283144] hover:border-[#7C3AED]/50'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-xs font-black">
                        <RotateCw size={14} />
                        <span>عجلة التحديات</span>
                      </div>
                      <p
                        className={`text-[10px] mt-0.5 ${
                          gameMode === 'surprise_wheel' ? 'text-[#F3E5F5]' : 'text-[#747775] dark:text-[#8F99AD]'
                        }`}
                      >
                        عجلة دوّارة قبل كل سؤال (×2، ×3، 15ث، 50:50)
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setGameMode('equation_balance')}
                      className={`md-ripple p-2.5 rounded-2xl border-2 text-right transition-all ${
                        gameMode === 'equation_balance'
                          ? 'bg-[#00695C] text-white border-[#00695C] md-elevation-1'
                          : 'bg-white dark:bg-[#171D29] text-[#1F1F1F] dark:text-[#E6EAF2] border-[#DADCE0] dark:border-[#283144] hover:border-[#00695C]/50'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-xs font-black">
                        <FlaskConical size={14} />
                        <span>موازنة المعادلات</span>
                      </div>
                      <p
                        className={`text-[10px] mt-0.5 ${
                          gameMode === 'equation_balance' ? 'text-[#E0F2F1]' : 'text-[#747775] dark:text-[#8F99AD]'
                        }`}
                      >
                        مخبر تفاعلي لموازنة المعادلات الكيميائية جماعياً
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setGameMode('knockout_wheel')}
                      className={`md-ripple p-2.5 rounded-2xl border-2 text-right transition-all ${
                        gameMode === 'knockout_wheel'
                          ? 'bg-[#B45309] text-white border-[#F59E0B] md-elevation-1'
                          : 'bg-[#FFFDF5] dark:bg-[#1F1A11] text-[#1F1F1F] dark:text-[#E6EAF2] border-[#FCD34D] dark:border-[#785716] hover:border-[#D97706]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 text-xs font-black">
                        <span className="inline-flex items-center gap-1.5 truncate">
                          <Trophy size={14} className="shrink-0" />
                          <span>بطولة العجلة الإقصائية</span>
                        </span>
                        <span className="text-[10px] font-black opacity-90 shrink-0">⭐ 🥈</span>
                      </div>
                      <p
                        className={`text-[10px] mt-0.5 leading-snug ${
                          gameMode === 'knockout_wheel' ? 'text-[#FEF3C7]' : 'text-[#78350F] dark:text-[#FDE68A]'
                        }`}
                      >
                        قرعة ثنائيات بالعجلة حتى النهائي والتتويج بالكأس الذهبي والفضي
                      </p>
                    </button>
                  </div>
                </div>

                {/* New Excitement & Replay Challenges (6 Modes) */}
                <div className="pt-1 space-y-1.5">
                  <p className="text-[11px] font-black text-[#5F6368] dark:text-[#9AA5B8]">
                    تحديات الحماس والتشويق الجديدة (6 أنماط متطورة):
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {NEW_CHALLENGE_MODES.map((modeItem) => {
                      const isActive = gameMode === modeItem.id;
                      return (
                        <button
                          key={modeItem.id}
                          type="button"
                          onClick={() => setGameMode(modeItem.id)}
                          className={`md-ripple p-2.5 rounded-2xl border-2 text-right transition-all ${
                            isActive
                              ? 'text-white md-elevation-1'
                              : 'bg-white dark:bg-[#171D29] text-[#1F1F1F] dark:text-[#E6EAF2] border-[#DADCE0] dark:border-[#283144] hover:border-[#3949AB]/50'
                          }`}
                          style={
                            isActive
                              ? {
                                  backgroundColor: modeItem.accentHex,
                                  borderColor: modeItem.accentHex,
                                }
                              : undefined
                          }
                        >
                          <div className="flex items-center justify-between gap-1.5 text-xs font-black">
                            <span className="inline-flex items-center gap-1.5 truncate">
                              {renderNewModeIcon(modeItem.id, 14)}
                              <span>{modeItem.title}</span>
                            </span>
                            <span className="text-[10px] font-bold opacity-85 shrink-0">
                              {modeItem.badgeText}
                            </span>
                          </div>
                          <p
                            className={`text-[10px] mt-0.5 leading-snug ${
                              isActive ? 'text-white/90' : 'text-[#747775] dark:text-[#8F99AD]'
                            }`}
                          >
                            {modeItem.subtitle}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Replay & Excitement Boosters */}
                <div className="bg-white dark:bg-[#171D29] rounded-xl border border-[#DADCE0] dark:border-[#283144] p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-black text-[#1F1F1F] dark:text-[#E6EAF2] flex items-center gap-1.5">
                    <Flame size={14} className="text-[#EA580C]" />
                    محفّزات الحماس وإعادة الجولة:
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEnableGoldenQuestion((v) => !v)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-black border transition-all ${
                        enableGoldenQuestion
                          ? 'bg-[#FFF8E1] dark:bg-[#332812] border-[#F59E0B] text-[#B45309] dark:text-[#FDE68A]'
                          : 'bg-[#F8FAFD] dark:bg-[#131924] border-[#DADCE0] dark:border-[#283144] text-[#64748B]'
                      }`}
                    >
                      ✨ السؤال الذهبي (×2 بالأخير)
                    </button>
                    <button
                      type="button"
                      onClick={() => setEnableStreakCombo((v) => !v)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-black border transition-all ${
                        enableStreakCombo
                          ? 'bg-[#FEE2E2] dark:bg-[#331619] border-[#EF4444] text-[#B91C1C] dark:text-[#FCA5A5]'
                          : 'bg-[#F8FAFD] dark:bg-[#131924] border-[#DADCE0] dark:border-[#283144] text-[#64748B]'
                      }`}
                    >
                      🔥 سلسلة ×1.5 (3 إجابات متتالية)
                    </button>
                    <button
                      type="button"
                      onClick={() => setSeriesBestOf((v) => (v === 3 ? 1 : 3))}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-black border transition-all ${
                        seriesBestOf === 3
                          ? 'bg-[#EDE9FE] dark:bg-[#281C44] border-[#7C3AED] text-[#5B21B6] dark:text-[#DDD6FE]'
                          : 'bg-[#F8FAFD] dark:bg-[#131924] border-[#DADCE0] dark:border-[#283144] text-[#64748B]'
                      }`}
                    >
                      ⚔️ سلسلة الأفضل من 3 جولات
                    </button>
                  </div>
                </div>

                {gameMode === 'teams' && (
                  <div className="bg-white dark:bg-[#171D29] rounded-xl border border-[#80CBC4] dark:border-[#1E5D50] p-2.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-black text-[#004D40] dark:text-[#80CBC4]">
                          توزيع آلي إلى فرق الفيزياء
                        </p>
                        <p className="text-[10px] text-[#444746] dark:text-[#B6C0D2]">
                          {LIVE_TEAM_PRESETS.slice(0, teamCount)
                            .map((t) => t.name)
                            .join(' ضد ')}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {[2, 3, 4].map((cnt) => (
                          <button
                            key={cnt}
                            type="button"
                            onClick={() => setTeamCount(cnt)}
                            className={`px-3 py-1 rounded-full text-xs font-black transition-all ${
                              teamCount === cnt
                                ? 'bg-[#006C4C] text-white'
                                : 'bg-[#EEF2FA] dark:bg-[#1E2534] text-[#444746] dark:text-[#B6C0D2] hover:bg-[#E0E2EC] dark:hover:bg-[#2B354A]'
                            }`}
                          >
                            {cnt} فرق
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="pt-1.5 border-t border-[#E0E2EC] dark:border-[#2C3548] flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="text-[#444746] dark:text-[#B6C0D2] font-semibold">
                        تريد التنافس بين الأقسام الدراسية (مثل 3م1 ضد 3م2)؟
                      </span>
                      <button
                        type="button"
                        onClick={() => setGameMode('class_battle')}
                        className="font-black text-[#0277BD] dark:text-[#81D4FA] hover:underline"
                      >
                        استخدم «تحدي ما بين الأقسام» ←
                      </button>
                    </div>
                  </div>
                )}

                {gameMode === 'class_battle' && (
                  <div className="bg-white dark:bg-[#171D29] rounded-xl border border-[#81D4FA] dark:border-[#155880] p-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-black text-[#01579B] dark:text-[#81D4FA]">
                        <School size={15} />
                        <span>تسمية الأقسام المتنافسة ({battleClassNames.length} أقسام)</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {classes.filter((c) => c.level === selectedLevel).length >= 2 && (
                          <button
                            type="button"
                            onClick={() => {
                              setBattleClassesCustomized(true);
                              setBattleClassNames(
                                classes
                                  .filter((c) => c.level === selectedLevel)
                                  .map((c) => c.name.trim().slice(0, 60))
                                  .slice(0, 10)
                              );
                            }}
                            className="px-2.5 py-1 rounded-full bg-[#E1F5FE] dark:bg-[#0D293B] text-[#01579B] dark:text-[#B3E5FC] text-[11px] font-bold hover:opacity-90 transition-opacity"
                          >
                            استيراد أقسامي المحفوظة
                          </button>
                        )}
                        {battleClassNames.length < 10 && (
                          <button
                            type="button"
                            onClick={() => {
                              setBattleClassesCustomized(true);
                              const short =
                                GRADE_LEVEL_LIST.find((g) => g.value === selectedLevel)?.short || 'قسم ';
                              setBattleClassNames((prev) => [...prev, `${short}${prev.length + 1}`]);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#0277BD] text-white text-[11px] font-black hover:bg-[#01579B] transition-colors"
                          >
                            <Plus size={12} /> إضافة قسم
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {battleClassNames.map((name, idx) => {
                        const pal = getTeamPalette(`cls-${idx + 1}`, name);
                        return (
                          <div
                            key={idx}
                            className="flex items-center gap-1.5 p-1.5 rounded-xl border bg-[#F8FAFD] dark:bg-[#131924]"
                            style={{ borderColor: isDark ? pal.darkBorder : pal.border }}
                          >
                            <span
                              className="w-6 h-6 rounded-lg text-white text-[11px] font-black flex items-center justify-center shrink-0"
                              style={{ backgroundColor: isDark ? pal.darkAccent : pal.accent }}
                            >
                              {idx + 1}
                            </span>
                            <input
                              type="text"
                              maxLength={60}
                              value={name}
                              onChange={(e) => {
                                setBattleClassesCustomized(true);
                                const val = e.target.value;
                                setBattleClassNames((prev) =>
                                  prev.map((item, i) => (i === idx ? val : item))
                                );
                              }}
                              placeholder={`اسم القسم ${idx + 1}`}
                              className="flex-1 min-w-0 bg-transparent text-xs font-bold text-[#1F1F1F] dark:text-[#E6EAF2] outline-none px-1"
                            />
                            {battleClassNames.length > 2 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setBattleClassesCustomized(true);
                                  setBattleClassNames((prev) => prev.filter((_, i) => i !== idx));
                                }}
                                className="p-1 rounded-lg text-[#747775] hover:text-[#BA1A1A] hover:bg-[#FFDAD6]/40 transition-colors"
                                title="حذف القسم"
                              >
                                <X size={13} />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    <p className="text-[11px] font-semibold text-[#444746] dark:text-[#B6C0D2]">
                      يختار التلميذ قسمه من هذه القائمة عند الدخول، ويستطيع المشرف تحويل أي تلميذ إلى قسم آخر في أي وقت، مع عرض <strong>نفس الأسئلة لجميع الأقسام</strong>.
                    </p>
                  </div>
                )}

                {isTwoTeamArenaMode(gameMode) && (
                  <div className="bg-white dark:bg-[#171D29] rounded-xl border border-[#C5CAE9] dark:border-[#3F4D82] p-3 space-y-2.5">
                    <div className="text-xs font-black text-[#1A237E] dark:text-[#DCE2FF] flex items-center justify-between gap-2">
                      <span>إعدادات مواجهة فريقين — {TEAM_ARENA_META[arenaTheme].title}</span>
                      <span className="text-[10px] font-bold text-[#444746] dark:text-[#B6C0D2]">
                        يشترط تساوي عدد الأفراد للبدء
                      </span>
                    </div>

                    {/* Visual Arena Theme Picker (8 Themes) */}
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-bold text-[#444746] dark:text-[#B6C0D2]">
                        الشكل البصري للحلبة (8 حلبات):
                      </p>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                        {(
                          [
                            { id: 'tug_of_war', icon: Swords, activeBg: '#1A237E' },
                            { id: 'rocket_race', icon: Rocket, activeBg: '#0369A1' },
                            { id: 'balance_scale', icon: Scale, activeBg: '#B45309' },
                            { id: 'rowing_race', icon: Ship, activeBg: '#0F766E' },
                            { id: 'tower_builder', icon: Building2, activeBg: '#6D28D9' },
                            { id: 'circuit_rush', icon: Zap, activeBg: '#D97706' },
                            { id: 'mountain_climb', icon: Mountain, activeBg: '#047857' },
                            { id: 'penalty_shootout', icon: Target, activeBg: '#15803D' },
                          ] as const
                        ).map((arena) => {
                          const Icon = arena.icon;
                          const isActive = arenaTheme === arena.id;
                          const meta = TEAM_ARENA_META[arena.id];
                          return (
                            <button
                              key={arena.id}
                              type="button"
                              onClick={() => handleSelectArenaTheme(arena.id)}
                              className={`p-2 rounded-xl border text-right transition-all ${
                                isActive
                                  ? 'text-white border-transparent md-elevation-1'
                                  : 'bg-[#F8FAFD] dark:bg-[#131924] text-[#1F1F1F] dark:text-[#E6EAF2] border-[#DADCE0] dark:border-[#283144] hover:border-[#3949AB]/50'
                              }`}
                              style={isActive ? { backgroundColor: arena.activeBg } : undefined}
                            >
                              <div className="flex items-center gap-1.5 text-[11px] font-black">
                                <Icon size={13} className="shrink-0" />
                                <span className="truncate">{meta.shortTitle}</span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Match Mode Selector: Open vs Boys against Girls */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => handleSelectTugMatchMode('open')}
                        className={`px-3 py-2 rounded-xl border text-xs font-bold text-right transition-all ${
                          tugMatchMode === 'open'
                            ? 'bg-[#E8EAF6] dark:bg-[#252E52] border-[#3949AB] text-[#1A237E] dark:text-[#DCE2FF]'
                            : 'bg-[#F8FAFD] dark:bg-[#131924] border-[#DADCE0] dark:border-[#283144] text-[#444746] dark:text-[#B6C0D2]'
                        }`}
                      >
                        <div className="font-black">مواجهة مفتوحة بين فريقين</div>
                        <div className="text-[10px] opacity-80">
                          يختار التلميذ جنسه وفريقه، وتظهر الشخصيات حسب أعضاء كل فريق
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSelectTugMatchMode('gender_battle')}
                        className={`px-3 py-2 rounded-xl border text-xs font-bold text-right transition-all ${
                          tugMatchMode === 'gender_battle'
                            ? 'bg-[#FCE4EC] dark:bg-[#381425] border-[#C2185B] text-[#880E4F] dark:text-[#F48FB1]'
                            : 'bg-[#F8FAFD] dark:bg-[#131924] border-[#DADCE0] dark:border-[#283144] text-[#444746] dark:text-[#B6C0D2]'
                        }`}
                      >
                        <div className="font-black">تحدي الذكور ضد الإناث</div>
                        <div className="text-[10px] opacity-80">
                          توجيه تلقائي حسب الجنس مع شخصيات ذكور وإناث تفاعلية داخل الحلبة
                        </div>
                      </button>
                    </div>

                    {/* Supervisor Custom Team Names */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-0.5">
                      <div>
                        <label className="text-[11px] font-bold text-[#1A237E] dark:text-[#A4B7FF] mb-1 block">
                          {tugMatchMode === 'gender_battle'
                            ? 'اسم فريق الذكور (اليمين)'
                            : 'اسم الفريق الأول (اليمين)'}
                        </label>
                        <input
                          type="text"
                          maxLength={60}
                          value={tugTeamAName}
                          onChange={(e) => setTugTeamAName(e.target.value)}
                          placeholder={
                            tugMatchMode === 'gender_battle'
                              ? 'فريق الذكور'
                              : TEAM_ARENA_META[arenaTheme].defaultTeamA
                          }
                          className="w-full px-3 py-1.5 rounded-xl bg-[#F8FAFD] dark:bg-[#131924] border border-[#C5CAE9] dark:border-[#3F4D82] text-xs font-bold text-[#1F1F1F] dark:text-[#E6EAF2] outline-none focus:border-[#3949AB]"
                        />
                      </div>
                      <div>
                        <label
                          className={`text-[11px] font-bold mb-1 block ${
                            tugMatchMode === 'gender_battle'
                              ? 'text-[#880E4F] dark:text-[#F48FB1]'
                              : 'text-[#B33C00] dark:text-[#FFB74D]'
                          }`}
                        >
                          {tugMatchMode === 'gender_battle'
                            ? 'اسم فريق الإناث (اليسار)'
                            : 'اسم الفريق الثاني (اليسار)'}
                        </label>
                        <input
                          type="text"
                          maxLength={60}
                          value={tugTeamBName}
                          onChange={(e) => setTugTeamBName(e.target.value)}
                          placeholder={
                            tugMatchMode === 'gender_battle'
                              ? 'فريق الإناث'
                              : TEAM_ARENA_META[arenaTheme].defaultTeamB
                          }
                          className={`w-full px-3 py-1.5 rounded-xl bg-[#F8FAFD] dark:bg-[#131924] border text-xs font-bold text-[#1F1F1F] dark:text-[#E6EAF2] outline-none ${
                            tugMatchMode === 'gender_battle'
                              ? 'border-[#F48FB1] dark:border-[#7A2048] focus:border-[#C2185B]'
                              : 'border-[#FFCC80] dark:border-[#66461E] focus:border-[#E65100]'
                          }`}
                        />
                      </div>
                    </div>

                    <p className="text-[11px] font-semibold text-[#444746] dark:text-[#B6C0D2]">
                      يمكنك داخل قاعة الانتظار نقل أي عضو من فريق إلى آخر لتحقيق التوازن قبل الضغط على زر البدء.
                    </p>
                  </div>
                )}

                {gameMode === 'survival' && (
                  <div className="bg-white dark:bg-[#171D29] rounded-xl border border-[#F2B8B5] dark:border-[#692B31] p-2.5 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#93000A] dark:text-[#FFB4AB] flex items-center gap-1.5">
                      <Shield size={14} />
                      عدد القلوب (المحاولات) لكل تلميذ:
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {[
                        { val: 1, label: '❤️ 1 (موت مفاجئ)' },
                        { val: 2, label: '❤️❤️ 2' },
                        { val: 3, label: '❤️❤️❤️ 3 (افتراضي)' },
                        { val: 5, label: '5 قلوب' },
                      ].map((opt) => (
                        <button
                          key={opt.val}
                          type="button"
                          onClick={() => setMaxLives(opt.val)}
                          className={`px-2.5 py-1 rounded-full text-xs font-black transition-all ${
                            maxLives === opt.val
                              ? 'bg-[#BA1A1A] text-white'
                              : 'bg-[#FFF5F4] dark:bg-[#2B1417] text-[#93000A] dark:text-[#FFB4AB] border border-[#F2B8B5] dark:border-[#692B31] hover:bg-[#FFDAD6] dark:hover:bg-[#4F2026]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {gameMode === 'pass_torch' && (
                  <div className="bg-white dark:bg-[#171D29] rounded-xl border border-[#FDBA74] dark:border-[#9A3412] p-2.5 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#9A3412] dark:text-[#FDBA74] flex items-center gap-1.5">
                      <Flame size={14} />
                      مدة فتيل الشعلة (المؤقت السري للجولة):
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {[
                        { val: 60, label: 'سريع (60ث)' },
                        { val: 90, label: 'متوسط (90ث)' },
                        { val: 120, label: 'طويل (120ث)' },
                        { val: 180, label: 'ماراثون (3د)' },
                        { val: 0, label: 'سري عشوائي (60–120ث)' },
                      ].map((opt) => (
                        <button
                          key={opt.val}
                          type="button"
                          onClick={() => setTorchDurationSeconds(opt.val)}
                          className={`px-2.5 py-1 rounded-full text-xs font-black transition-all ${
                            torchDurationSeconds === opt.val
                              ? 'bg-[#EA580C] text-white'
                              : 'bg-[#FFF7ED] dark:bg-[#2F1A0F] text-[#9A3412] dark:text-[#FDBA74] border border-[#FDBA74] dark:border-[#9A3412]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {gameMode === 'millionaire' && (
                  <div className="bg-white dark:bg-[#171D29] rounded-xl border border-[#F59E0B] dark:border-[#B45309] p-2.5 text-xs font-bold text-[#78350F] dark:text-[#FDE68A] flex items-center gap-2">
                    <Crown size={15} className="shrink-0 text-[#D97706] dark:text-[#FBBF24]" />
                    <span>
                      يتم اختيار 10 أسئلة تلقائياً (بأولوية الاختيار من متعدد) بسلم جوائز حتى 1,000,000 مع محطتَي أمان (1,000 و10,000) و3 وسائل مساعدة لكل تلميذ (50:50، +15ث، تصويت الجمهور) وزر الانسحاب!
                    </span>
                  </div>
                )}

                {gameMode === 'surprise_wheel' && (
                  <div className="bg-white dark:bg-[#171D29] rounded-xl border border-[#CE93D8] dark:border-[#63337A] p-2.5 text-xs font-bold text-[#4A148C] dark:text-[#E1BEE7] flex items-center gap-2">
                    <RotateCw size={15} className="shrink-0 text-[#7C3AED] dark:text-[#C4B5FD]" />
                    <span>
                      يدير كل تلميذ عجلة التحديات قبل كل سؤال لتفعيل شرط مفاجئ: نقاط ×2، سؤال ذهبي ×3، تحدي 15 ثانية، درع الفرصة الثانية، حذف إجابتين 50:50، أو وقت إضافي!
                    </span>
                  </div>
                )}

                {gameMode === 'knockout_wheel' && (
                  <div className="bg-white dark:bg-[#171D29] rounded-xl border border-[#F59E0B] dark:border-[#785716] p-3 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-black text-[#78350F] dark:text-[#FDE68A] flex items-center gap-1.5">
                      <Trophy size={14} className="text-[#D97706] dark:text-[#FBBF24]" />
                      عدد الأسئلة في كل مواجهة ثنائية (لكل دور):
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {[2, 3, 4, 5].map((cnt) => (
                        <button
                          key={cnt}
                          type="button"
                          onClick={() => setKnockoutQuestionsPerDuel(cnt)}
                          className={`px-3 py-1 rounded-full text-xs font-black transition-all ${
                            knockoutQuestionsPerDuel === cnt
                              ? 'bg-[#B45309] text-white'
                              : 'bg-[#FFFDF2] dark:bg-[#231D11] text-[#78350F] dark:text-[#FDE68A] border border-[#FCD34D] dark:border-[#785716]'
                          }`}
                        >
                          {cnt} أسئلة / دور
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {gameMode === 'equation_balance' && (
                  <div className="bg-white dark:bg-[#171D29] rounded-xl border border-[#80CBC4] dark:border-[#1E5D50] p-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-black text-[#004D40] dark:text-[#80CBC4] flex items-center gap-1.5">
                        <FlaskConical size={14} />
                        مستوى المعادلات الكيميائية (18 معادلة منهاج 3م و4م):
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(['all', 'easy', 'medium', 'hard'] as EquationDifficultyFilter[]).map((diff) => {
                          const cnt =
                            diff === 'all'
                              ? CHEMICAL_EQUATIONS.length
                              : CHEMICAL_EQUATIONS.filter((e) => e.difficulty === diff).length;
                          const lbl = diff === 'all' ? 'الكل' : DIFFICULTY_LABELS[diff];
                          return (
                            <button
                              key={diff}
                              type="button"
                              onClick={() => setEquationDifficulty(diff)}
                              className={`px-2.5 py-1 rounded-full text-xs font-black transition-all ${
                                equationDifficulty === diff
                                  ? 'bg-[#00695C] text-white'
                                  : 'bg-[#E0F2F1] dark:bg-[#0F2E28] text-[#004D40] dark:text-[#80CBC4]'
                              }`}
                            >
                              {lbl} ({cnt})
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#E0E2EC] dark:border-[#2C3548]">
                      <span className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2]">
                        عدد المعادلات في المسابقة:
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {['5', '8', '10', 'all'].map((cnt) => (
                          <button
                            key={cnt}
                            type="button"
                            onClick={() => setEquationCount(cnt)}
                            className={`px-2.5 py-1 rounded-full text-xs font-black transition-all ${
                              equationCount === cnt
                                ? 'bg-[#00695C] text-white'
                                : 'bg-[#EEF2FA] dark:bg-[#1E2534] text-[#444746] dark:text-[#B6C0D2]'
                            }`}
                          >
                            {cnt === 'all' ? 'كل المتاح' : `${cnt} معادلات`}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {gameMode === 'speed_duel' && (
                  <div className="bg-white dark:bg-[#171D29] rounded-xl border border-[#7DD3FC] dark:border-[#0369A1] p-2.5 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-black text-[#0369A1] dark:text-[#7DD3FC] flex items-center gap-1.5">
                      <Timer size={14} />
                      رصيد ساعة الشطرنج لكل متسابق:
                    </span>
                    <div className="flex items-center gap-1.5">
                      {[45, 60, 90].map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => setDuelClockSeconds(sec)}
                          className={`px-3 py-1 rounded-full text-xs font-black ${
                            duelClockSeconds === sec
                              ? 'bg-[#0284C7] text-white'
                              : 'bg-[#F0F9FF] dark:bg-[#0D1E2E] text-[#0369A1] dark:text-[#BAE6FD]'
                          }`}
                        >
                          {sec} ثانية
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {gameMode === 'boss_raid' && (
                  <div className="bg-white dark:bg-[#171D29] rounded-xl border border-[#F59E0B] dark:border-[#B45309] p-2.5 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-black text-[#92400E] dark:text-[#FDE68A] flex items-center gap-1.5">
                      <Zap size={14} />
                      طاقة درع الزعيم (مفاعل الطاقة الفائق):
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {[
                        { val: 0, label: 'تلقائي حسب عدد التلاميذ' },
                        { val: 500, label: '500 ⚡' },
                        { val: 1000, label: '1000 ⚡' },
                        { val: 1500, label: '1500 ⚡' },
                      ].map((opt) => (
                        <button
                          key={opt.val}
                          type="button"
                          onClick={() => setBossMaxHpConfig(opt.val)}
                          className={`px-2.5 py-1 rounded-full text-xs font-black ${
                            bossMaxHpConfig === opt.val
                              ? 'bg-[#D97706] text-white'
                              : 'bg-[#FFFBEB] dark:bg-[#2C1D0B] text-[#92400E] dark:text-[#FDE68A]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {gameMode === 'relay_chain' && (
                  <div className="bg-white dark:bg-[#171D29] rounded-xl border border-[#A5B4FC] dark:border-[#4338CA] p-2.5 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-black text-[#3730A3] dark:text-[#C7D2FE] flex items-center gap-1.5">
                      <Link2 size={14} />
                      عدد فرق التتابع المترابط:
                    </span>
                    <div className="flex items-center gap-1.5">
                      {[2, 3].map((cnt) => (
                        <button
                          key={cnt}
                          type="button"
                          onClick={() => setTeamCount(cnt)}
                          className={`px-3 py-1 rounded-full text-xs font-black ${
                            teamCount === cnt
                              ? 'bg-[#4338CA] text-white'
                              : 'bg-[#EEF2FF] dark:bg-[#1B1D40] text-[#3730A3] dark:text-[#C7D2FE]'
                          }`}
                        >
                          {cnt} فرق
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="bg-[#F8FAFD] dark:bg-[#131924] p-3.5 rounded-2xl border border-[#DADCE0] dark:border-[#283144] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-black text-[#1F1F1F] dark:text-[#E6EAF2] flex items-center gap-1.5">
                    <SlidersHorizontal size={14} className="text-[#3949AB] dark:text-[#A4B7FF]" />
                    توزيع الأسئلة في التحدي
                  </span>
                  <span className="text-[10px] font-black text-[#00553B] dark:text-[#86EFAC] bg-[#E6F4EA] dark:bg-[#0F2E24] border border-[#A8DAB5] dark:border-[#1E5641] px-2 py-0.5 rounded-full">
                    جديدة: {unseenInLevelCount} / {levelPool.length}
                  </span>
                </div>

                <div className="flex items-center bg-[#EEF2FA] dark:bg-[#1E2534] p-1 rounded-full border border-[#DADCE0] dark:border-[#283144] text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => setSelectionMode('auto')}
                    className={`px-3 py-1 rounded-full transition-all ${
                      selectionMode === 'auto'
                        ? 'bg-white dark:bg-[#171D29] text-[#1A237E] dark:text-[#DCE2FF] md-elevation-1'
                        : 'text-[#444746] dark:text-[#B6C0D2] hover:text-[#1F1F1F] dark:hover:text-[#E6EAF2]'
                    }`}
                  >
                    تلقائي متوازن
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectionMode('per_type')}
                    className={`px-3 py-1 rounded-full transition-all ${
                      selectionMode === 'per_type'
                        ? 'bg-white dark:bg-[#171D29] text-[#1A237E] dark:text-[#DCE2FF] md-elevation-1'
                        : 'text-[#444746] dark:text-[#B6C0D2] hover:text-[#1F1F1F] dark:hover:text-[#E6EAF2]'
                    }`}
                  >
                    تحديد العدد لكل نمط
                  </button>
                </div>
              </div>

              {selectionMode === 'per_type' && (
                <div className="bg-white dark:bg-[#171D29] rounded-2xl border border-[#DADCE0] dark:border-[#283144] p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2]">
                        اختر عدد الأسئلة لكل نمط (تُعرض بترتيب عشوائي):
                      </span>
                      <Badge
                        color={
                          customSelectedTotal === 0 || customSelectedTotal > 200
                            ? 'red'
                            : 'indigo'
                        }
                      >
                        المجموع: {customSelectedTotal} سؤال
                      </Badge>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                      <button
                        type="button"
                        onClick={applyEqualPerTypePreset}
                        className="px-2.5 py-1 rounded-full bg-[#E8EAF6] dark:bg-[#252E52] text-[#1A237E] dark:text-[#DCE2FF] hover:bg-[#DCE2F7] dark:hover:bg-[#2F3B68] transition-colors"
                      >
                        2 لكل نمط
                      </button>
                      <button
                        type="button"
                        onClick={applyAllPerTypePreset}
                        className="px-2.5 py-1 rounded-full bg-[#E6F4EA] dark:bg-[#0F2E24] text-[#00553B] dark:text-[#86EFAC] hover:bg-[#D2EBD9] dark:hover:bg-[#164234] transition-colors"
                      >
                        تحديد الكل
                      </button>
                      <button
                        type="button"
                        onClick={clearPerTypeCounts}
                        className="px-2.5 py-1 rounded-full bg-[#EEF2FA] dark:bg-[#1E2534] text-[#444746] dark:text-[#B6C0D2] hover:bg-[#E0E2EC] dark:hover:bg-[#2B354A] transition-colors"
                      >
                        تصفير
                      </button>
                    </div>
                  </div>

                  {isMultiLevelSetup && (
                    <p className="text-[11px] font-semibold text-[#5F6368] dark:text-[#8F99AD]">
                      تُطبّق هذه الأعداد على كل مستوى محدد حسب المتاح في بنكه الخاص (وفي حال قلة أسئلة نمط ما في مستوى معين يؤخذ كل المتاح منه تلقائياً).
                    </p>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {(Object.keys(QUESTION_TYPE_LABELS) as QuestionType[]).map((tKey) => {
                      const avail = availableByType[tKey] || 0;
                      const unseen = unseenByType[tKey] || 0;
                      const val = Math.min(perTypeCounts[tKey] || 0, avail);
                      const disabled = avail === 0;
                      return (
                        <div
                          key={tKey}
                          className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border transition-all ${
                            disabled
                              ? 'bg-[#F8FAFD] dark:bg-[#131924] border-[#E0E2EC] dark:border-[#2C3548] opacity-60'
                              : val > 0
                              ? 'bg-[#E8EAF6]/45 border-[#3949AB]/50'
                              : 'bg-[#F8FAFD] dark:bg-[#131924] border-[#DADCE0] dark:border-[#283144]'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-black text-[#1F1F1F] dark:text-[#E6EAF2] truncate">
                              {QUESTION_TYPE_LABELS[tKey]}
                            </p>
                            <p className="text-[10px] font-bold text-[#5F6368] dark:text-[#B6C0D2]">
                              متاح: {avail}
                              {avail > 0 && (
                                <span className="text-[#006C4C] dark:text-[#6EE7B7]"> · جديد: {unseen}</span>
                              )}
                            </p>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={disabled || val <= 0}
                              onClick={() => setTypeCount(tKey, val - 1)}
                              className="w-7 h-7 rounded-full bg-white dark:bg-[#171D29] border border-[#C4C7C5] dark:border-[#39445C] text-[#1F1F1F] dark:text-[#E6EAF2] flex items-center justify-center hover:bg-[#EEF2FA] dark:hover:bg-[#252E40] disabled:opacity-40 transition-colors"
                              aria-label={`إنقاص ${QUESTION_TYPE_LABELS[tKey]}`}
                            >
                              <Minus size={13} />
                            </button>
                            <input
                              type="number"
                              min={0}
                              max={avail}
                              disabled={disabled}
                              value={val}
                              onChange={(e) => setTypeCount(tKey, Number(e.target.value))}
                              className="w-11 h-7 text-center rounded-lg bg-white dark:bg-[#171D29] border border-[#C4C7C5] dark:border-[#39445C] text-xs font-black text-[#1A237E] dark:text-[#DCE2FF] outline-none focus:border-[#3949AB] dark:focus:border-[#8FA4FF]"
                            />
                            <button
                              type="button"
                              disabled={disabled || val >= avail}
                              onClick={() => setTypeCount(tKey, val + 1)}
                              className="w-7 h-7 rounded-full bg-[#3949AB] text-white flex items-center justify-center hover:bg-[#283593] disabled:opacity-40 transition-colors"
                              aria-label={`زيادة ${QUESTION_TYPE_LABELS[tKey]}`}
                            >
                              <Plus size={13} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {customSelectedTotal === 0 && (
                    <p className="text-[11px] font-bold text-[#BA1A1A] dark:text-[#FF8A80]">
                      اختر سؤالاً واحداً على الأقل من الأنماط المتاحة لبدء التحدي.
                    </p>
                  )}
                  {customSelectedTotal > 200 && (
                    <p className="text-[11px] font-bold text-[#BA1A1A] dark:text-[#FF8A80]">
                      الحد الأقصى هو 200 سؤال في التحدي الواحد (المحدد حالياً {customSelectedTotal}).
                    </p>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                {selectionMode === 'auto' ? (
                  <div className="md:col-span-4">
                    <label className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2] mb-1 block">
                      عدد الأسئلة (متاح {levelPool.length})
                    </label>
                    <select
                      value={questionSelection}
                      onChange={(e) => setQuestionSelection(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-xl bg-white dark:bg-[#171D29] border border-[#C4C7C5] dark:border-[#39445C] text-sm font-bold text-[#1F1F1F] dark:text-[#E6EAF2]"
                    >
                      {[5, 10, 15, 20, 30]
                        .filter((n) => n < levelPool.length)
                        .map((n) => (
                          <option key={n} value={String(n)}>
                            {n} سؤال (أنماط متنوعة)
                          </option>
                        ))}
                      <option value="all">
                        كل الأسئلة المتاحة ({Math.min(200, levelPool.length)} سؤال)
                      </option>
                    </select>
                    {unseenInLevelCount < levelPool.length && (
                      <button
                        type="button"
                        onClick={() => {
                          setUsedIdsByLevel((prev) => ({ ...prev, [selectedLevel]: [] }));
                          onNotify('تم تصفير سجل الأسئلة المعروضة لهذا المستوى');
                        }}
                        className="mt-1 text-[10px] font-bold text-[#3949AB] dark:text-[#A4B7FF] hover:underline"
                      >
                        إعادة تصفير سجل الأسئلة المعروضة
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="md:col-span-4 flex flex-col justify-between">
                    <label className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2] mb-1 block">
                      إجمالي أسئلة التحدي المخصصة
                    </label>
                    <div className="px-3 py-2 rounded-xl bg-white dark:bg-[#171D29] border border-[#C5CAE9] dark:border-[#3F4D82] text-xs font-black text-[#1A237E] dark:text-[#DCE2FF] flex items-center justify-between">
                      <span>{customSelectedTotal} سؤال مختار</span>
                      {unseenInLevelCount < levelPool.length && (
                        <button
                          type="button"
                          onClick={() => {
                            setUsedIdsByLevel((prev) => ({ ...prev, [selectedLevel]: [] }));
                            onNotify('تم تصفير سجل الأسئلة المعروضة لهذا المستوى');
                          }}
                          className="text-[10px] font-bold text-[#3949AB] dark:text-[#A4B7FF] hover:underline"
                        >
                          تصفير السجل
                        </button>
                      )}
                    </div>
                  </div>
                )}

              <div className="md:col-span-5">
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2]">توقيت بدء التحدي</label>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !isScheduledLaunch;
                      setIsScheduledLaunch(next);
                      if (next && parseClockTimeToFutureMs(scheduledStartTime) <= 0) {
                        setScheduledStartTime(formatClockHHMM(Date.now() + 3 * 60 * 1000));
                      }
                    }}
                    className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border transition-colors ${
                      isScheduledLaunch
                        ? 'bg-[#3949AB] text-white border-[#3949AB]'
                        : 'bg-white dark:bg-[#171D29] text-[#444746] dark:text-[#B6C0D2] border-[#C4C7C5] dark:border-[#39445C] hover:border-[#3949AB] dark:hover:border-[#8FA4FF]'
                    }`}
                  >
                    {isScheduledLaunch ? 'مجدول آلياً' : 'يدوي (زر ابدأ)'}
                  </button>
                </div>

                {isScheduledLaunch ? (
                  <div className="flex items-center gap-2">
                    <input
                      type="time"
                      dir="ltr"
                      value={scheduledStartTime}
                      onChange={(e) => setScheduledStartTime(e.target.value)}
                      className="flex-1 px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#171D29] border border-[#3949AB] text-sm font-black font-mono text-center text-[#1F1F1F] dark:text-[#E6EAF2] outline-none"
                    />
                    <div className="px-2.5 py-1.5 rounded-xl bg-[#E8EAF6] dark:bg-[#252E52] text-[#1A237E] dark:text-[#DCE2FF] border border-[#C5CAE9] dark:border-[#3F4D82] text-xs font-black font-mono shrink-0">
                      ⏳ {formatCountdownHMS(setupPreviewRemaining)}
                    </div>
                  </div>
                ) : (
                  <div className="px-3 py-2 rounded-xl bg-white dark:bg-[#171D29] border border-[#C4C7C5] dark:border-[#39445C] text-xs font-bold text-[#444746] dark:text-[#B6C0D2] flex items-center justify-between">
                    <span>يبدأ عند ضغط زر «ابدأ»</span>
                    <button
                      type="button"
                      onClick={() => {
                        setScheduledStartTime(formatClockHHMM(Date.now() + 3 * 60 * 1000));
                        setIsScheduledLaunch(true);
                      }}
                      className="text-[#3949AB] dark:text-[#A4B7FF] hover:underline"
                    >
                      ضبط توقيت
                    </button>
                  </div>
                )}
              </div>

              <div className="md:col-span-3 grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2] mb-1 block">
                    العد التنازلي
                  </label>
                  <select
                    value={countdownSeconds}
                    onChange={(e) => setCountdownSeconds(Number(e.target.value))}
                    className="w-full px-2 py-2 rounded-xl bg-white dark:bg-[#171D29] border border-[#C4C7C5] dark:border-[#39445C] text-xs font-bold"
                  >
                    <option value={3}>3 ث</option>
                    <option value={5}>5 ث</option>
                    <option value={10}>10 ث</option>
                    <option value={15}>15 ث</option>
                    <option value={30}>30 ث</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2] mb-1 block">
                    {speedChallenge ? 'زمن السؤال الأول' : 'زمن السؤال'}
                  </label>
                  <select
                    value={questionDuration}
                    onChange={(e) => {
                      const nextDur = Number(e.target.value);
                      setQuestionDuration(nextDur);
                      setSpeedMinDuration((prev) => clampSpeedMinDuration(nextDur, prev));
                    }}
                    className="w-full px-2 py-2 rounded-xl bg-white dark:bg-[#171D29] border border-[#C4C7C5] dark:border-[#39445C] text-xs font-bold"
                  >
                    <option value={15}>15 ث</option>
                    <option value={20}>20 ث</option>
                    <option value={30}>30 ث</option>
                    <option value={45}>45 ث</option>
                    <option value={60}>60 ث</option>
                  </select>
                </div>
              </div>
              </div>

              {/* Speed Challenge Progressive Timer Toggle & Configuration */}
              {(() => {
                const effectiveMinSec = clampSpeedMinDuration(questionDuration, speedMinDuration);
                const previewCount =
                  selectionMode === 'per_type'
                    ? Math.max(2, customSelectedTotal || 10)
                    : questionSelection === 'all'
                    ? Math.max(2, Math.min(200, levelPool.length))
                    : Math.max(2, Math.min(200, Number(questionSelection) || 10));
                const curveStops = buildSpeedCurvePreview(
                  questionDuration,
                  effectiveMinSec,
                  previewCount
                );
                const validMinOptions = SPEED_MIN_DURATION_OPTIONS.filter(
                  (sec) => sec <= questionDuration - 3
                );

                return (
                  <div
                    className={`mt-2.5 p-3 rounded-2xl border transition-colors ${
                      speedChallenge
                        ? 'bg-[#FFF8EC] dark:bg-[#2A2012] border-[#F59E0B] dark:border-[#B45309]'
                        : 'bg-white dark:bg-[#171D29] border-[#DADCE0] dark:border-[#283144]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={speedChallenge}
                        onClick={() => setSpeedChallenge((prev) => !prev)}
                        className="flex items-center gap-2.5 text-right group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D97706] rounded-xl"
                      >
                        <span
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                            speedChallenge
                              ? 'bg-[#D97706] text-white'
                              : 'bg-[#EEF2FA] dark:bg-[#1E2534] text-[#444746] dark:text-[#B6C0D2]'
                          }`}
                        >
                          <Zap size={18} />
                        </span>
                        <div>
                          <div className="text-xs font-black text-[#1F1F1F] dark:text-[#E6EAF2] flex items-center gap-1.5">
                            <span>وضع التحدي السريع</span>
                            <span
                              className={`text-[11px] font-bold ${
                                speedChallenge
                                  ? 'text-[#B45309] dark:text-[#FBBF24]'
                                  : 'text-[#747775] dark:text-[#8F99AD]'
                              }`}
                            >
                              {speedChallenge ? '· مفعّل' : '· متوقف'}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#5F6368] dark:text-[#9AA5B8] font-medium mt-0.5">
                            تقليل الوقت المتاح تلقائياً لكل سؤال كلما تقدمت المسابقة لرفع الحماس وسرعة البديهة
                          </p>
                        </div>
                      </button>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={speedChallenge}
                        aria-label="تفعيل وضع التحدي السريع"
                        onClick={() => setSpeedChallenge((prev) => !prev)}
                        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D97706] ${
                          speedChallenge
                            ? 'bg-[#D97706]'
                            : 'bg-[#C4C7C5] dark:bg-[#39445C]'
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
                            speedChallenge ? '-translate-x-6' : '-translate-x-1'
                          }`}
                        />
                      </button>
                    </div>

                    {speedChallenge && (
                      <div className="mt-3 pt-2.5 border-t border-[#FDE68A] dark:border-[#66461E] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-bold text-[#78350F] dark:text-[#FDE68A] ml-1">
                            الحد الأدنى لآخر سؤال:
                          </span>
                          {validMinOptions.map((sec) => (
                            <button
                              key={sec}
                              type="button"
                              onClick={() => setSpeedMinDuration(sec)}
                              className={`px-2.5 py-1 rounded-lg text-xs font-black tabular-nums transition-colors whitespace-nowrap shrink-0 ${
                                effectiveMinSec === sec
                                  ? 'bg-[#D97706] text-white'
                                  : 'bg-white dark:bg-[#171D29] text-[#78350F] dark:text-[#FDE68A] border border-[#F59E0B]/50 hover:bg-[#FEF3C7] dark:hover:bg-[#3A2B14]'
                              }`}
                            >
                              {sec} ث
                            </button>
                          ))}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-[#92400E] dark:text-[#FCD34D] tabular-nums">
                          <span>تدرّج الوقت:</span>
                          {curveStops.map((stop, idx) => (
                            <React.Fragment key={stop.questionNumber}>
                              {idx > 0 && <span aria-hidden="true">←</span>}
                              <span>
                                س{stop.questionNumber}:{' '}
                                <strong className="font-black">{stop.seconds}ث</strong>
                              </span>
                            </React.Fragment>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            <div className="bg-[#F8FAFD] dark:bg-[#131924] p-3 rounded-2xl border border-[#DADCE0] dark:border-[#283144] space-y-1.5">
              <label className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2] block">
                نمط مزامنة الإجابات (لتحمل الأعداد الكبيرة)
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setSyncBatchSize(5)}
                  className={`md-ripple p-2.5 rounded-2xl border text-right transition-all ${
                    syncBatchSize === 5
                      ? 'bg-[#3949AB] text-white border-[#3949AB] md-elevation-1'
                      : 'bg-white dark:bg-[#171D29] text-[#1F1F1F] dark:text-[#E6EAF2] border-[#C4C7C5] dark:border-[#39445C] hover:border-[#3949AB]/50'
                  }`}
                >
                  <div className="text-xs font-black">وضع القاعات الكبرى (حتى 500+ تلميذ)</div>
                  <div
                    className={`text-[10px] mt-0.5 ${
                      syncBatchSize === 5 ? 'text-[#E8EAF6]' : 'text-[#747775] dark:text-[#8F99AD]'
                    }`}
                  >
                    حفظ محلي فوري + إرسال كل 5 أسئلة وعند النهاية (توفير ~80%)
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setSyncBatchSize(1)}
                  className={`md-ripple p-2.5 rounded-2xl border text-right transition-all ${
                    syncBatchSize === 1
                      ? 'bg-[#3949AB] text-white border-[#3949AB] md-elevation-1'
                      : 'bg-white dark:bg-[#171D29] text-[#1F1F1F] dark:text-[#E6EAF2] border-[#C4C7C5] dark:border-[#39445C] hover:border-[#3949AB]/50'
                  }`}
                >
                  <div className="text-xs font-black">وضع التحديث الفوري (سؤالاً بسؤال)</div>
                  <div
                    className={`text-[10px] mt-0.5 ${
                      syncBatchSize === 1 ? 'text-[#E8EAF6]' : 'text-[#747775] dark:text-[#8F99AD]'
                    }`}
                  >
                    متابعة لحظية بعد كل إجابة (مناسب للأقسام حتى 60 تلميذاً)
                  </div>
                </button>
              </div>
            </div>

            <Button
              fullWidth
              icon={QrCode}
              disabled={
                isCreating ||
                selectedLevels.length === 0 ||
                (gameMode !== 'equation_balance' && levelPool.length === 0) ||
                (gameMode !== 'equation_balance' &&
                  gameMode !== 'millionaire' &&
                  selectionMode === 'per_type' &&
                  (customSelectedTotal < 1 || customSelectedTotal > 200))
              }
              onClick={handleCreateSession}
            >
              {isCreating
                ? isMultiLevelSetup
                  ? `جاري إنشاء ${selectedLevels.length} قاعات متزامنة...`
                  : 'جاري إنشاء القاعة...'
                : isMultiLevelSetup
                ? `إطلاق ${selectedLevels.length} مسابقات جماعية متزامنة وتوليد رموز QR`
                : selectionMode === 'per_type'
                ? `توليد رمز QR وفتح القاعة (${customSelectedTotal} سؤال)`
                : 'توليد رمز QR وفتح القاعة المباشرة'}
            </Button>
          </Card>
        </div>
      ) : session.status === 'waiting' || session.status === 'countdown' ? (
        // WAITING LOBBY & COUNTDOWN VIEW
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 md:grid-rows-1 gap-3 md:gap-4 overflow-y-auto md:overflow-hidden">
          {/* QR Code & Controls */}
          <Card className="md:col-span-5 md:h-full min-h-0 flex flex-col justify-between text-center p-3.5 md:p-4 gap-2.5 overflow-y-auto custom-scroll">
            <div className="shrink-0 space-y-0.5">
              <h3 className="text-base md:text-lg font-black text-[#1F1F1F] dark:text-[#E6EAF2]">{session.title}</h3>
              <p className="text-xs text-[#444746] dark:text-[#B6C0D2]">
                امسح الرمز بكاميرا الهاتف للدخول وإدخال الاسم الكامل والقسم
              </p>
            </div>

            {session.status === 'waiting' ? (
              <div className="my-auto flex flex-col items-center gap-2 w-full">
                <div className="p-2.5 bg-white rounded-2xl border border-[#C5CAE9] dark:border-[#3F4D82] md-elevation-1">
                  <QRCodeSVG
                    value={activeQrLink}
                    size={144}
                    level="M"
                    marginSize={2}
                    bgColor="#ffffff"
                    fgColor="#1A237E"
                  />
                </div>
                <div className="bg-[#E8EAF6] dark:bg-[#252E52] border border-[#C5CAE9] dark:border-[#3F4D82] px-4 py-1 rounded-full">
                  <span className="text-xs text-[#3949AB] dark:text-[#A4B7FF] font-bold ml-2">رمز الدخول:</span>
                  <span className="text-lg font-black text-[#1A237E] dark:text-[#DCE2FF] font-mono tracking-widest">
                    {session.sessionId}
                  </span>
                </div>

                {shortJoinUrl && (
                  <div className="w-full max-w-sm bg-emerald-50 dark:bg-[#0F2E24] border border-emerald-200 dark:border-[#1E5641] rounded-xl px-3 py-1.5 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-black text-emerald-800 dark:text-[#86EFAC]">الرابط السهل:</span>
                    <span
                      className="text-xs font-mono font-black text-emerald-700 dark:text-[#6EE7B7] truncate select-all"
                      dir="ltr"
                    >
                      {shortJoinUrl}
                    </span>
                  </div>
                )}

                {isDevPreviewHost && !savedCustomBaseUrl && (shareUrlStatus === 'not_published' || shareUrlStatus === 'checking') && (
                  <div className="w-full max-w-sm bg-amber-50 dark:bg-[#332412] border border-amber-200 dark:border-[#66461E] text-amber-900 dark:text-[#FFCC80] rounded-xl px-2.5 py-2 text-[11px] font-bold space-y-1 text-right">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5">
                        <AlertCircle size={13} className="shrink-0 text-amber-600 dark:text-[#FFB74D]" />
                        <span>
                          {shareUrlStatus === 'checking'
                            ? 'جاري فحص جاهزية الرابط العام...'
                            : 'رابط المعاينة حالياً يفتح داخل Google AI Studio'}
                        </span>
                      </span>
                      <button
                        type="button"
                        disabled={shareUrlStatus === 'checking'}
                        onClick={() => checkShareUrlAvailability(true)}
                        className="shrink-0 px-2 py-0.5 rounded-lg bg-amber-600 text-white text-[10px] font-bold hover:bg-amber-700 disabled:opacity-50"
                      >
                        {shareUrlStatus === 'checking' ? 'جاري الفحص' : 'فحص الرابط'}
                      </button>
                    </div>
                    {shareUrlStatus === 'not_published' && (
                      <p className="text-[10px] font-semibold text-amber-800 dark:text-[#FFCC80] leading-relaxed">
                        ليدخل التلاميذ من دون فتح AI Studio: اضغط <strong>Share</strong> أعلى الصفحة
                        واختر <strong>Public</strong> ثم اضغط «فحص الرابط»، أو ضع رابطك المخصص في
                        «تعديل رابط QR».
                      </p>
                    )}
                  </div>
                )}

                {isDevPreviewHost && !savedCustomBaseUrl && shareUrlStatus === 'requires_auth' && (
                  <div className="w-full max-w-sm bg-amber-50 dark:bg-[#332412] border border-amber-200 dark:border-[#66461E] text-amber-900 dark:text-[#FFCC80] rounded-xl px-2.5 py-1.5 text-[11px] font-bold flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-right">
                      <AlertCircle size={13} className="shrink-0 text-amber-600 dark:text-[#FFB74D]" />
                      <span>اجعل إعداد Share عاماً (Public) كي لا يطلب AI Studio</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => checkShareUrlAvailability(true)}
                      className="shrink-0 px-2 py-0.5 rounded-lg bg-amber-600 text-white text-[10px] font-bold hover:bg-amber-700"
                    >
                      تحديث
                    </button>
                  </div>
                )}

                {(savedCustomBaseUrl || (isDevPreviewHost && shareUrlStatus === 'live')) && (
                  <div className="w-full max-w-sm bg-emerald-50 dark:bg-[#0F2E24] border border-emerald-200 dark:border-[#1E5641] text-emerald-800 dark:text-[#86EFAC] rounded-xl px-2.5 py-1 text-[11px] font-bold flex items-center justify-center gap-1.5">
                    <CheckCircle2 size={13} className="shrink-0 text-emerald-600 dark:text-[#6EE7B7]" />
                    <span className="truncate">
                      {savedCustomBaseUrl
                        ? `مرتبط بالرابط المخصص: ${savedCustomBaseUrl.replace(/^https?:\/\//i, '')}`
                        : 'الرابط العام مفعّل — يدخل التلاميذ مباشرة عبر QR'}
                    </span>
                  </div>
                )}

                <div className="flex flex-wrap justify-center gap-1.5">
                  <Button
                    variant="tonal"
                    size="sm"
                    icon={Bell}
                    disabled={isPingingInvite}
                    onClick={() => handlePingStudentsForSession(session)}
                  >
                    {isPingingInvite ? 'جاري الإرسال...' : 'إشعار التلاميذ'}
                  </Button>
                  {fcmConfigured === false && (
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={Shield}
                      onClick={() => setIsFcmSetupModalOpen(true)}
                      className="border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300"
                    >
                      تفعيل إشعار الأندرويد
                    </Button>
                  )}
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={copiedLink ? Check : Copy}
                    onClick={handleCopyLink}
                  >
                    {copiedLink ? 'تم النسخ' : 'نسخ الرابط'}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={Link2}
                    disabled={isShorteningUrl}
                    onClick={handleShortenJoinUrl}
                  >
                    {isShorteningUrl ? 'جاري التقصير...' : 'رابط قصير سهل'}
                  </Button>
                  {onOpenStudentPreview && (
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={ExternalLink}
                      onClick={() => onOpenStudentPreview(session.sessionId)}
                    >
                      معاينة التلميذ
                    </Button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowUrlEditor((v) => !v)}
                    className="px-2.5 py-1.5 rounded-xl text-[11px] font-bold bg-slate-100 dark:bg-[#1E2534] text-slate-600 dark:text-[#B6C0D2] hover:bg-slate-200 dark:hover:bg-[#2B354A] transition-colors"
                  >
                    {showUrlEditor ? 'إخفاء الرابط' : 'تعديل رابط QR'}
                  </button>
                </div>

                {showUrlEditor && (
                  <div className="w-full max-w-sm space-y-1.5 bg-slate-50 dark:bg-[#131924] p-2.5 rounded-xl border border-slate-200 dark:border-[#2C3548] text-right">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-slate-500 dark:text-[#8F99AD]">رابط الموقع الأساسي:</span>
                      <div className="flex flex-wrap gap-1">
                        <button
                          type="button"
                          onClick={() => handleSaveCustomBaseUrl(defaultPublicOrigin)}
                          className="text-[10px] font-bold px-2 py-0.5 rounded bg-indigo-100 dark:bg-[#2E3A6B] text-indigo-700 dark:text-[#A4B7FF] hover:bg-indigo-200 dark:hover:bg-[#38467A]"
                        >
                          الرابط العام
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            handleSaveCustomBaseUrl('');
                            setQrBaseUrl(window.location.origin);
                          }}
                          className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-200 dark:bg-[#252E40] text-slate-700 dark:text-[#D1D8E6] hover:bg-slate-300 dark:hover:bg-[#334059]"
                        >
                          التلقائي
                        </button>
                      </div>
                    </div>
                    <input
                      type="url"
                      dir="ltr"
                      value={qrBaseUrl}
                      onChange={(e) => handleSaveCustomBaseUrl(e.target.value)}
                      placeholder="https://your-easy-domain.web.app"
                      className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#171D29] border border-slate-200 dark:border-[#2C3548] text-[11px] font-mono text-slate-700 dark:text-[#D1D8E6] outline-none focus:border-indigo-400 dark:focus:border-[#8FA4FF]"
                    />
                    {/(?:aistudio\.google\.com|ai\.studio)/i.test(qrBaseUrl) && (
                      <p className="text-[10px] font-bold text-rose-600 dark:text-[#FF8A80]">
                        تنبيه: روابط aistudio.google.com تفتح الصفحة الرئيسية للتطبيق وتحذف رمز الغرفة! استخدم رابط run.app العام أو رابط استضافة خاص.
                      </p>
                    )}
                    <p className="text-[10px] text-slate-400 dark:text-[#7E899E]">
                      رابط الغرفة المباشر: <span className="font-mono select-all" dir="ltr">{joinUrl}</span>
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <div className="my-auto flex flex-col items-center gap-3 animate-pop-success">
                <div className="w-32 h-32 rounded-full bg-[#3949AB] text-white flex items-center justify-center md-elevation-3 ring-8 ring-[#E8EAF6] dark:ring-[#252E52]">
                  <span className="text-6xl font-black">{countdownRemaining}</span>
                </div>
                <p className="text-lg font-black text-[#1A237E] dark:text-[#DCE2FF]">
                  جاري بدء ظهور الأسئلة تلقائياً لكل التلاميذ...
                </p>
              </div>
            )}

            {session.status === 'waiting' && (() => {
              const isTwoTeamUnbalanced =
                isTwoTeamArenaMode(session.gameMode) &&
                !!activeTugBalance &&
                !activeTugBalance.isBalanced;
              const isMultiTeamUnbalanced =
                session.gameMode === 'teams' &&
                !!activeMultiTeamBalance &&
                !activeMultiTeamBalance.isBalanced;
              const startBlockedByTeamBalance = isTwoTeamUnbalanced || isMultiTeamUnbalanced;

              return (
                <div className="shrink-0 w-full space-y-1.5">
                  <Button
                    fullWidth
                    variant="success"
                    icon={Play}
                    disabled={startBlockedByTeamBalance}
                    onClick={() => startCountdownNow(session.sessionId)}
                    className="shrink-0"
                  >
                    {isTwoTeamUnbalanced && activeTugBalance
                      ? `بانتظار تساوي الفريقين (${activeTugBalance.countA} ضد ${activeTugBalance.countB})`
                      : isMultiTeamUnbalanced && activeMultiTeamBalance
                      ? `بانتظار تساوي الفرق (${activeMultiTeamBalance.teams.map((t) => t.count).join(' : ')})`
                      : `ابدأ المسابقة الآن (${participants.length} تلميذ)`}
                  </Button>
                  {isTwoTeamUnbalanced && activeTugBalance && (() => {
                    const diff = Math.abs(activeTugBalance.countA - activeTugBalance.countB);
                    const smallerTeam =
                      activeTugBalance.countA < activeTugBalance.countB
                        ? activeTugBalance.cfg.teamA
                        : activeTugBalance.cfg.teamB;
                    const botLabel =
                      activeTugBalance.countA === 0 && activeTugBalance.countB === 0
                        ? 'إضافة بوت لكل فريق (1 ضد 1)'
                        : diff === 1
                        ? `إضافة بوت إلى ${smallerTeam.name} للتعادل`
                        : `إضافة ${Math.min(10, diff)} بوتات إلى ${smallerTeam.name} للتعادل`;
                    return (
                      <div className="space-y-1.5">
                        <Button
                          fullWidth
                          variant="secondary"
                          icon={Bot}
                          disabled={isAddingBot}
                          onClick={() => addBotsToBalanceTeams(session)}
                          className="shrink-0"
                        >
                          {isAddingBot ? 'جاري إضافة البوت...' : botLabel}
                        </Button>
                        <p className="text-[11px] font-bold text-[#B45309] dark:text-[#FBBF24] bg-[#FFFBEB] dark:bg-[#2E2311] border border-[#FCD34D] dark:border-[#785716] rounded-xl px-2.5 py-1.5 text-center">
                          لا يبدأ التحدي إلا بتساوي العدد في الفريقين — يمكنك إضافة بوت آلي للتعادل أو نقل متسابق.
                        </p>
                      </div>
                    );
                  })()}
                  {isMultiTeamUnbalanced && activeMultiTeamBalance && activeMultiTeamBalance.teams.length >= 2 && (
                    <div className="space-y-1.5">
                      <Button
                        fullWidth
                        variant="secondary"
                        icon={Bot}
                        disabled={isAddingBot}
                        onClick={() => addBotsToMultiTeams(session)}
                        className="shrink-0"
                      >
                        {isAddingBot
                          ? 'جاري إضافة البوتات...'
                          : activeMultiTeamBalance.maxCount === 0
                          ? `إضافة بوت لكل فريق (${activeMultiTeamBalance.teams.length} بوتات)`
                          : `إضافة بوتات للتعادل (+${Math.min(18, activeMultiTeamBalance.totalDeficit)})`}
                      </Button>
                      <p className="text-[11px] font-bold text-[#B45309] dark:text-[#FBBF24] bg-[#FFFBEB] dark:bg-[#2E2311] border border-[#FCD34D] dark:border-[#785716] rounded-xl px-2.5 py-1.5 text-center">
                        لا يبدأ تحدي الفرق إلا بتساوي عدد الأعضاء في كل فريق — يمكنك إضافة بوتات أو نقل متسابق.
                      </p>
                    </div>
                  )}
                </div>
              );
            })()}
          </Card>

          {/* Joined Students Live List & Auto-Launch Control */}
          <Card className="md:col-span-7 md:h-full min-h-[280px] md:min-h-0 flex flex-col p-4">
            <div className="shrink-0 flex flex-wrap justify-between items-center gap-2 mb-2.5 pb-2 border-b border-[#E0E2EC] dark:border-[#2C3548]">
              <div className="flex items-center gap-2">
                <Users size={18} className="text-[#3949AB] dark:text-[#A4B7FF]" />
                <h3 className="font-bold text-base text-[#1F1F1F] dark:text-[#E6EAF2]">
                  التلاميذ في قاعة الانتظار ({participants.length})
                </h3>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {session.gameMode && session.gameMode !== 'classic' && (
                  <Badge
                    color={
                      session.gameMode === 'teams' || session.gameMode === 'equation_balance'
                        ? 'green'
                        : session.gameMode === 'survival'
                        ? 'red'
                        : session.gameMode === 'pass_torch' || session.gameMode === 'millionaire'
                        ? 'amber'
                        : 'indigo'
                    }
                  >
                    {getLiveGameModeDisplayLabel(session.gameMode, session.arenaTheme)}
                  </Badge>
                )}
                <Badge color="indigo">{GRADE_LEVEL_LABELS[session.level]}</Badge>
                <Badge color={session.speedChallenge ? 'amber' : 'slate'}>
                  {session.speedChallenge ? (
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Zap size={12} />
                      {session.questions.length} سؤال · تحدي سريع ({session.questionDurationSeconds}ث ←{' '}
                      {clampSpeedMinDuration(
                        session.questionDurationSeconds,
                        session.speedMinDurationSeconds
                      )}
                      ث)
                    </span>
                  ) : (
                    `${session.questions.length} سؤال · ${session.questionDurationSeconds}ث`
                  )}
                </Badge>
              </div>
            </div>

            {/* Scheduled Start Time + Live Countdown Bar */}
            {session.status === 'waiting' && (
              <div className="shrink-0 mb-2.5 p-2.5 rounded-2xl bg-[#EEF2FA] dark:bg-[#1E2534] border border-[#C5CAE9] dark:border-[#3F4D82]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {/* Side 1: Challenge Start Time Input */}
                  <div className="flex flex-wrap items-center gap-2">
                    <CalendarClock size={16} className="text-[#3949AB] dark:text-[#A4B7FF] shrink-0" />
                    <label className="text-xs font-bold text-[#1A237E] dark:text-[#DCE2FF]">توقيت بدء التحدي:</label>
                    <input
                      type="time"
                      dir="ltr"
                      value={editStartTimeInput}
                      onChange={(e) => setEditStartTimeInput(e.target.value)}
                      className="px-2.5 py-1 rounded-xl bg-white dark:bg-[#171D29] border border-[#C5CAE9] dark:border-[#3F4D82] text-xs font-black font-mono text-[#1F1F1F] dark:text-[#E6EAF2] outline-none focus:border-[#3949AB] dark:focus:border-[#8FA4FF]"
                    />
                    <button
                      type="button"
                      onClick={handleApplyLobbyStartTime}
                      className="md-ripple px-3 py-1 rounded-full bg-[#3949AB] text-white text-xs font-bold hover:bg-[#303F9F] transition-colors"
                    >
                      ضبط التوقيت
                    </button>
                    {autoLaunchRemaining !== null && (
                      <button
                        type="button"
                        onClick={() => updateScheduledStartTime(session.sessionId, 0)}
                        className="px-2.5 py-1 rounded-full bg-[#FFDAD6] dark:bg-[#3B171B] text-[#93000A] dark:text-[#FFB4AB] text-[11px] font-bold hover:bg-[#FFCEC8] dark:hover:bg-[#4F2026]"
                      >
                        إلغاء (يدوي)
                      </button>
                    )}
                  </div>

                  {/* Side 2: Live Countdown Right Beside It */}
                  <div className="flex items-center gap-2">
                    {autoLaunchRemaining !== null && session.autoLaunchAtMs ? (
                      <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-white dark:bg-[#171D29] border border-[#C5CAE9] dark:border-[#3F4D82] md-elevation-1">
                        <span className="text-[11px] font-bold text-[#444746] dark:text-[#B6C0D2]">
                          العد التنازلي للبدء ({formatClockHHMM(session.autoLaunchAtMs)}):
                        </span>
                        <span className="font-mono text-sm font-black text-[#1A237E] dark:text-[#DCE2FF]" dir="ltr">
                          {formatCountdownHMS(autoLaunchRemaining)}
                        </span>
                      </div>
                    ) : (
                      <span className="text-[11px] font-bold text-[#444746] dark:text-[#B6C0D2] bg-white dark:bg-[#171D29] px-3 py-1 rounded-full border border-[#DADCE0] dark:border-[#283144]">
                        إطلاق يدوي (زر ابدأ)
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Two-Team Arena Balance Control Strip */}
            {isTwoTeamArenaMode(session.gameMode) && session.status === 'waiting' && activeTugBalance && (
              <div
                className={`shrink-0 mb-2.5 p-2.5 rounded-2xl border flex flex-wrap items-center justify-between gap-2 ${
                  activeTugBalance.isBalanced
                    ? 'bg-[#E6F4EA] dark:bg-[#0F2E24] border-[#A8DAB5] dark:border-[#1E5641]'
                    : 'bg-[#FFF8E1] dark:bg-[#2B2210] border-[#FFE082] dark:border-[#6B5016]'
                }`}
              >
                <div className="flex flex-wrap items-center gap-2 text-xs font-black tabular-nums">
                  <span
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border"
                    style={{
                      backgroundColor: isDark
                        ? activeTugBalance.cfg.teamA.palette.darkBg
                        : activeTugBalance.cfg.teamA.palette.bg,
                      borderColor: isDark
                        ? activeTugBalance.cfg.teamA.palette.darkBorder
                        : activeTugBalance.cfg.teamA.palette.border,
                      color: isDark
                        ? activeTugBalance.cfg.teamA.palette.darkText
                        : activeTugBalance.cfg.teamA.palette.text,
                    }}
                  >
                    <span>
                      {activeTugBalance.cfg.teamA.name}: {activeTugBalance.countA}
                    </span>
                    <button
                      type="button"
                      disabled={isAddingBot}
                      onClick={() => addBotsToBalanceTeams(session, 'A')}
                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-lg bg-white/80 dark:bg-black/25 hover:bg-white dark:hover:bg-black/40 text-[10px] font-black disabled:opacity-50"
                      title={`إضافة بوت إلى ${activeTugBalance.cfg.teamA.name}`}
                    >
                      <Bot size={10} />+
                    </button>
                  </span>
                  <span className="text-[11px] font-black text-[#444746] dark:text-[#B6C0D2]">
                    ضد
                  </span>
                  <span
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border"
                    style={{
                      backgroundColor: isDark
                        ? activeTugBalance.cfg.teamB.palette.darkBg
                        : activeTugBalance.cfg.teamB.palette.bg,
                      borderColor: isDark
                        ? activeTugBalance.cfg.teamB.palette.darkBorder
                        : activeTugBalance.cfg.teamB.palette.border,
                      color: isDark
                        ? activeTugBalance.cfg.teamB.palette.darkText
                        : activeTugBalance.cfg.teamB.palette.text,
                    }}
                  >
                    <span>
                      {activeTugBalance.cfg.teamB.name}: {activeTugBalance.countB}
                    </span>
                    <button
                      type="button"
                      disabled={isAddingBot}
                      onClick={() => addBotsToBalanceTeams(session, 'B')}
                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-lg bg-white/80 dark:bg-black/25 hover:bg-white dark:hover:bg-black/40 text-[10px] font-black disabled:opacity-50"
                      title={`إضافة بوت إلى ${activeTugBalance.cfg.teamB.name}`}
                    >
                      <Bot size={10} />+
                    </button>
                  </span>
                  {activeTugBalance.cfg.mode === 'gender_battle' && (
                    <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-[#FCE4EC] dark:bg-[#381425] text-[#880E4F] dark:text-[#F48FB1]">
                      ذكور ضد إناث
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`text-[11px] font-black ${
                      activeTugBalance.isBalanced
                        ? 'text-[#006C4C] dark:text-[#6EE7B7]'
                        : 'text-[#B45309] dark:text-[#FBBF24]'
                    }`}
                  >
                    {activeTugBalance.isBalanced
                      ? 'الفريقان متساويان وجاهزان للبدء'
                      : activeTugBalance.countA === 0 && activeTugBalance.countB === 0
                      ? 'بانتظار انضمام اللاعبين'
                      : `فارق ${Math.abs(activeTugBalance.countA - activeTugBalance.countB)} لاعب`}
                  </span>
                  {(() => {
                    const botsInRoom = participants.filter((p) => isBotParticipant(p)).length;
                    return botsInRoom > 0 ? (
                      <>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#EDE7F6] dark:bg-[#291E3D] text-[#5E35B1] dark:text-[#D1C4E9] text-[10px] font-black">
                          <Bot size={11} />
                          {botsInRoom} بوت
                        </span>
                        <button
                          type="button"
                          disabled={isAddingBot}
                          onClick={() => removeAllBotsInSession(session)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FFDAD6] dark:bg-[#3B171B] text-[#93000A] dark:text-[#FFB4AB] text-[10px] font-black hover:opacity-90 disabled:opacity-50"
                          title="إزالة جميع البوتات من الغرفة"
                        >
                          <Trash2 size={10} /> إزالة البوتات
                        </button>
                      </>
                    ) : null;
                  })()}
                  {!activeTugBalance.isBalanced && (
                    <button
                      type="button"
                      disabled={isAddingBot}
                      onClick={() => addBotsToBalanceTeams(session)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#006C4C] hover:bg-[#00583D] disabled:opacity-50 text-white text-[11px] font-bold transition-colors"
                    >
                      <Bot size={12} />
                      {isAddingBot
                        ? 'جاري الإضافة...'
                        : activeTugBalance.countA === 0 && activeTugBalance.countB === 0
                        ? 'إضافة بوت (1 ضد 1)'
                        : `إضافة بوت للتعادل (+${Math.min(
                            10,
                            Math.abs(activeTugBalance.countA - activeTugBalance.countB)
                          )})`}
                    </button>
                  )}
                  {activeTugBalance.cfg.mode === 'open' &&
                    Math.abs(activeTugBalance.countA - activeTugBalance.countB) >= 2 && (
                      <button
                        type="button"
                        disabled={isAutoBalancing}
                        onClick={() => autoBalanceTugTeams(session)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#3949AB] hover:bg-[#303F9F] disabled:opacity-50 text-white text-[11px] font-bold transition-colors"
                      >
                        <ArrowLeftRight size={12} />
                        {isAutoBalancing ? 'جاري الموازنة...' : 'موازنة تلقائية'}
                      </button>
                    )}
                </div>
              </div>
            )}

            {/* Multi-Team Mode Balance & Bot Control Strip */}
            {session.gameMode === 'teams' && session.status === 'waiting' && activeMultiTeamBalance && (
              <div
                className={`shrink-0 mb-2.5 p-2.5 rounded-2xl border space-y-2 ${
                  activeMultiTeamBalance.isBalanced
                    ? 'bg-[#E6F4EA] dark:bg-[#0F2E24] border-[#A8DAB5] dark:border-[#1E5641]'
                    : 'bg-[#FFF8E1] dark:bg-[#2B2210] border-[#FFE082] dark:border-[#6B5016]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs font-black tabular-nums">
                    <span className="inline-flex items-center gap-1 text-[#1A237E] dark:text-[#DCE2FF]">
                      <Swords size={14} /> الفرق:
                    </span>
                    {activeMultiTeamBalance.teams.length === 0 ? (
                      <span className="text-[11px] font-bold text-[#747775] dark:text-[#8F99AD]">
                        بانتظار دخول تلاميذ من قسمين على الأقل لتشكيل الفرق...
                      </span>
                    ) : (
                      activeMultiTeamBalance.teams.map((t) => (
                        <span
                          key={t.id}
                          className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-xl border text-[11px]"
                          style={{
                            backgroundColor: isDark ? t.palette.darkBg : t.palette.bg,
                            borderColor: isDark ? t.palette.darkBorder : t.palette.border,
                            color: isDark ? t.palette.darkText : t.palette.text,
                          }}
                        >
                          <span>
                            {t.name}: {t.count}
                          </span>
                          <button
                            type="button"
                            disabled={isAddingBot}
                            onClick={() => addBotsToMultiTeams(session, t.id)}
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-lg bg-white/80 dark:bg-black/25 hover:bg-white dark:hover:bg-black/40 text-[10px] font-black disabled:opacity-50"
                            title={`إضافة بوت إلى ${t.name}`}
                          >
                            <Bot size={10} />+
                          </button>
                        </span>
                      ))
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`text-[11px] font-black ${
                        activeMultiTeamBalance.isBalanced
                          ? 'text-[#006C4C] dark:text-[#6EE7B7]'
                          : 'text-[#B45309] dark:text-[#FBBF24]'
                      }`}
                    >
                      {activeMultiTeamBalance.isBalanced
                        ? 'الفرق متساوية وجاهزة للبدء'
                        : activeMultiTeamBalance.maxCount === 0
                        ? 'بانتظار الأعضاء'
                        : 'الفرق غير متساوية'}
                    </span>
                    {(() => {
                      const botsInRoom = participants.filter((p) => isBotParticipant(p)).length;
                      return botsInRoom > 0 ? (
                        <>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#EDE7F6] dark:bg-[#291E3D] text-[#5E35B1] dark:text-[#D1C4E9] text-[10px] font-black">
                            <Bot size={11} />
                            {botsInRoom} بوت
                          </span>
                          <button
                            type="button"
                            disabled={isAddingBot}
                            onClick={() => removeAllBotsInSession(session)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FFDAD6] dark:bg-[#3B171B] text-[#93000A] dark:text-[#FFB4AB] text-[10px] font-black hover:opacity-90 disabled:opacity-50"
                          >
                            <Trash2 size={10} /> إزالة البوتات
                          </button>
                        </>
                      ) : null;
                    })()}
                    {!activeMultiTeamBalance.isBalanced && activeMultiTeamBalance.teams.length >= 2 && (
                      <button
                        type="button"
                        disabled={isAddingBot}
                        onClick={() => addBotsToMultiTeams(session)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#006C4C] hover:bg-[#00583D] disabled:opacity-50 text-white text-[11px] font-bold transition-colors"
                      >
                        <Bot size={12} />
                        {isAddingBot
                          ? 'جاري الإضافة...'
                          : activeMultiTeamBalance.maxCount === 0
                          ? `إضافة بوت لكل فريق (${activeMultiTeamBalance.teams.length})`
                          : `إضافة بوتات للتعادل (+${Math.min(18, activeMultiTeamBalance.totalDeficit)})`}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Class Battle Distribution & Inline Rename Strip */}
            {session.gameMode === 'class_battle' && session.status === 'waiting' && (() => {
              const battleClasses = getBattleClassesConfig(session);
              return (
                <div className="shrink-0 mb-2.5 p-2.5 rounded-2xl bg-[#E1F5FE]/60 dark:bg-[#0D293B] border border-[#81D4FA] dark:border-[#155880] space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs font-black tabular-nums">
                      <span className="inline-flex items-center gap-1 text-[#01579B] dark:text-[#81D4FA]">
                        <School size={14} /> الأقسام:
                      </span>
                      {battleClasses.map((cls) => {
                        const cnt = participants.filter((p) => p.teamId === cls.id).length;
                        return (
                          <span
                            key={cls.id}
                            className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-xl border text-[11px]"
                            style={{
                              backgroundColor: isDark ? cls.palette.darkBg : cls.palette.bg,
                              borderColor: isDark ? cls.palette.darkBorder : cls.palette.border,
                              color: isDark ? cls.palette.darkText : cls.palette.text,
                            }}
                          >
                            <span>
                              {cls.name}: {cnt}
                            </span>
                            <button
                              type="button"
                              disabled={isAddingBot}
                              onClick={() => addBotsToMultiTeams(session, cls.id)}
                              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-lg bg-white/80 dark:bg-black/25 hover:bg-white dark:hover:bg-black/40 text-[10px] font-black disabled:opacity-50"
                              title={`إضافة بوت لقسم ${cls.name}`}
                            >
                              <Bot size={10} />+
                            </button>
                          </span>
                        );
                      })}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {activeMultiTeamBalance && !activeMultiTeamBalance.isBalanced && (
                        <button
                          type="button"
                          disabled={isAddingBot}
                          onClick={() => addBotsToMultiTeams(session)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#006C4C] hover:bg-[#00583D] disabled:opacity-50 text-white text-[11px] font-bold transition-colors"
                        >
                          <Bot size={12} />
                          {isAddingBot
                            ? 'جاري الإضافة...'
                            : activeMultiTeamBalance.maxCount === 0
                            ? `إضافة بوت لكل قسم (${activeMultiTeamBalance.teams.length})`
                            : `إضافة بوتات للتساوي (+${Math.min(18, activeMultiTeamBalance.totalDeficit)})`}
                        </button>
                      )}
                      {participants.some((p) => isBotParticipant(p)) && (
                        <button
                          type="button"
                          disabled={isAddingBot}
                          onClick={() => removeAllBotsInSession(session)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-[#FFDAD6] dark:bg-[#3B171B] text-[#93000A] dark:text-[#FFB4AB] text-[10px] font-black hover:opacity-90 disabled:opacity-50"
                        >
                          <Trash2 size={10} /> إزالة البوتات
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setEditingBattleClasses((prev) =>
                            prev
                              ? null
                              : battleClasses.map((c) => ({ id: c.id, name: c.name }))
                          )
                        }
                        className="px-2.5 py-1 rounded-full bg-white dark:bg-[#171D29] border border-[#81D4FA] dark:border-[#155880] text-[#01579B] dark:text-[#B3E5FC] text-[11px] font-bold hover:opacity-90"
                      >
                        {editingBattleClasses ? 'إغلاق التعديل' : 'تعديل أسماء الأقسام'}
                      </button>
                    </div>
                  </div>

                  {editingBattleClasses && (
                    <div className="pt-2 border-t border-[#81D4FA]/50 dark:border-[#155880] space-y-2">
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
                        {editingBattleClasses.map((cls, idx) => (
                          <div
                            key={cls.id}
                            className="flex items-center gap-1 bg-white dark:bg-[#171D29] px-2 py-1 rounded-xl border border-[#81D4FA] dark:border-[#155880]"
                          >
                            <input
                              type="text"
                              maxLength={60}
                              value={cls.name}
                              onChange={(e) => {
                                const val = e.target.value;
                                setEditingBattleClasses((prev) =>
                                  prev ? prev.map((item, i) => (i === idx ? { ...item, name: val } : item)) : prev
                                );
                              }}
                              className="flex-1 min-w-0 bg-transparent text-xs font-bold text-[#1F1F1F] dark:text-[#E6EAF2] outline-none"
                            />
                            {editingBattleClasses.length > 2 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingBattleClasses((prev) =>
                                    prev ? prev.filter((_, i) => i !== idx) : prev
                                  )
                                }
                                className="p-0.5 text-[#747775] hover:text-[#BA1A1A]"
                                title="حذف القسم"
                              >
                                <X size={12} />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        {editingBattleClasses.length < 10 ? (
                          <button
                            type="button"
                            onClick={() =>
                              setEditingBattleClasses((prev) => {
                                if (!prev) return prev;
                                const nextIdx = prev.length + 1;
                                const short =
                                  GRADE_LEVEL_LIST.find((g) => g.value === session.level)?.short || 'قسم ';
                                return [...prev, { id: `cls-${Date.now().toString(36).slice(-4)}-${nextIdx}`, name: `${short}${nextIdx}` }];
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white dark:bg-[#171D29] text-[#01579B] dark:text-[#B3E5FC] border border-[#81D4FA] dark:border-[#155880] text-[11px] font-bold"
                          >
                            <Plus size={12} /> إضافة قسم
                          </button>
                        ) : <span />}
                        <button
                          type="button"
                          disabled={isSavingBattleClasses}
                          onClick={() => saveLobbyBattleClasses(session)}
                          className="px-3 py-1 rounded-full bg-[#0277BD] text-white text-[11px] font-black hover:bg-[#01579B] disabled:opacity-50"
                        >
                          {isSavingBattleClasses ? 'جاري الحفظ...' : 'حفظ أسماء الأقسام'}
                        </button>
                      </div>
                    </div>
                  )}

                  <p className="text-[11px] font-semibold text-[#01579B] dark:text-[#B3E5FC]">
                    نفس الأسئلة ستُعرض لكل الأقسام — يمكنك تحويل أي تلميذ لقسم آخر مباشرة من القائمة أدناه.
                  </p>
                </div>
              );
            })()}

            {participants.length > 8 && (
              <div className="shrink-0 mb-2 relative">
                <Search
                  size={15}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#747775] dark:text-[#8F99AD]"
                />
                <input
                  type="text"
                  value={lobbySearch}
                  onChange={(e) => {
                    setLobbySearch(e.target.value);
                    setLobbyLimit(60);
                  }}
                  placeholder={`ابحث في ${participants.length} تلميذ بالاسم أو القسم...`}
                  className="w-full pr-9 pl-3 py-1.5 rounded-full bg-[#F8FAFD] dark:bg-[#131924] border border-[#C4C7C5] dark:border-[#39445C] text-xs font-semibold text-[#1F1F1F] dark:text-[#E6EAF2] outline-none focus:border-[#3949AB] dark:focus:border-[#8FA4FF]"
                />
              </div>
            )}

            <div className="flex-1 min-h-0 overflow-y-auto custom-scroll">
              {participants.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-[#747775] dark:text-[#8F99AD] text-center py-8 bg-[#F8FAFD] dark:bg-[#131924] rounded-2xl border border-dashed border-[#C4C7C5] dark:border-[#39445C]">
                  <Clock size={36} className="mb-2 opacity-50 animate-pulse" />
                  <p className="font-bold text-sm">في انتظار دخول التلاميذ عبر رمز QR...</p>
                  <p className="text-xs mt-1">سيظهر كل تلميذ هنا فور إدخال اسمه الكامل وقسمه</p>
                </div>
              ) : filteredLobbyParticipants.length === 0 ? (
                <div className="py-8 text-center text-xs font-bold text-[#747775] dark:text-[#8F99AD]">
                  لا يوجد تلميذ مطابق للبحث "{lobbySearch}"
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {filteredLobbyParticipants.slice(0, lobbyLimit).map((p, idx) => (
                      <div
                        key={p.participantId}
                        className="flex items-center justify-between p-2.5 bg-[#F8FAFD] dark:bg-[#131924] rounded-2xl border border-[#E0E2EC] dark:border-[#2C3548]"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-6 h-6 rounded-full bg-[#E8EAF6] dark:bg-[#252E52] text-[#1A237E] dark:text-[#DCE2FF] text-xs font-black flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <p className="font-bold text-sm text-[#1F1F1F] dark:text-[#E6EAF2] truncate flex items-center gap-1.5">
                              {isBotParticipant(p) && (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[#EDE7F6] dark:bg-[#291E3D] text-[#5E35B1] dark:text-[#D1C4E9] text-[10px] font-black shrink-0">
                                  <Bot size={10} />
                                  بوت
                                </span>
                              )}
                              <span className="truncate">{p.fullName}</span>
                              <StudentAchievementStars
                                goldStars={participantAchievements[p.uid || p.participantId]?.goldStars}
                                silverStars={participantAchievements[p.uid || p.participantId]?.silverStars}
                                size="xs"
                              />
                            </p>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="text-[11px] text-[#444746] dark:text-[#B6C0D2] font-semibold">{p.className}</p>
                              {p.gender && (
                                <span
                                  className={`text-[10px] font-black px-1.5 py-0.5 rounded-full ${
                                    p.gender === 'female'
                                      ? 'bg-[#FCE4EC] dark:bg-[#381425] text-[#880E4F] dark:text-[#F48FB1]'
                                      : 'bg-[#E3F2FD] dark:bg-[#14273E] text-[#1565C0] dark:text-[#90CAF9]'
                                  }`}
                                >
                                  {p.gender === 'female' ? 'أنثى' : 'ذكر'}
                                </span>
                              )}
                              {isTeamBasedLiveMode(session.gameMode) && p.teamName && (() => {
                                const pal = getTeamPalette(p.teamId, p.teamName);
                                return (
                                  <span
                                    className="text-[10px] font-black px-2 py-0.5 rounded-full"
                                    style={{
                                      backgroundColor: isDark ? pal.darkBg : pal.bg,
                                      color: isDark ? pal.darkText : pal.text,
                                    }}
                                  >
                                    {p.teamName}
                                  </span>
                                );
                              })()}
                              {session.gameMode === 'survival' && (
                                <SurvivalHearts
                                  livesLeft={p.livesLeft ?? session.maxLives ?? 3}
                                  maxLives={session.maxLives ?? 3}
                                  eliminated={p.eliminated}
                                  size={12}
                                />
                              )}
                            </div>
                            {p.email && !isBotParticipant(p) && (
                              <p className="text-[10px] text-[#747775] dark:text-[#8F99AD] truncate" dir="ltr">
                                {p.email}
                              </p>
                            )}
                          </div>
                        </div>
                        {session.status === 'waiting' && (
                          <div className="flex items-center gap-1 shrink-0">
                            {session.gameMode === 'class_battle' && (
                              <select
                                aria-label={`تحويل ${p.fullName} إلى قسم آخر`}
                                disabled={movingParticipantId === p.participantId}
                                value={p.teamId || ''}
                                onChange={(e) =>
                                  transferParticipantToClass(session, p, e.target.value)
                                }
                                className="px-2 py-1 rounded-xl bg-white dark:bg-[#171D29] border border-[#81D4FA] dark:border-[#155880] text-[11px] font-bold text-[#01579B] dark:text-[#B3E5FC] outline-none max-w-[115px] cursor-pointer disabled:opacity-50"
                                title="تحويل التلميذ إلى قسم آخر"
                              >
                                {getBattleClassesConfig(session).map((cls) => (
                                  <option key={cls.id} value={cls.id}>
                                    ⇄ {cls.name}
                                  </option>
                                ))}
                              </select>
                            )}
                            {session.gameMode === 'teams' &&
                              activeMultiTeamBalance &&
                              activeMultiTeamBalance.teams.length >= 2 && (
                                <select
                                  aria-label={`نقل ${p.fullName} إلى فريق آخر`}
                                  disabled={movingParticipantId === p.participantId}
                                  value={p.teamId || ''}
                                  onChange={(e) =>
                                    transferParticipantToTeam(session, p, e.target.value)
                                  }
                                  className="px-2 py-1 rounded-xl bg-white dark:bg-[#171D29] border border-[#9FA8DA] dark:border-[#3F4D82] text-[11px] font-bold text-[#1A237E] dark:text-[#DCE2FF] outline-none max-w-[115px] cursor-pointer disabled:opacity-50"
                                  title="نقل المتسابق إلى فريق آخر"
                                >
                                  {activeMultiTeamBalance.teams.map((t) => (
                                    <option key={t.id} value={t.id}>
                                      ⇄ {t.name}
                                    </option>
                                  ))}
                                </select>
                              )}
                            {isTwoTeamArenaMode(session.gameMode) && (
                              <button
                                type="button"
                                disabled={movingParticipantId === p.participantId}
                                onClick={() => switchParticipantTeam(session, p)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-[#E8EAF6] dark:bg-[#252E52] text-[#1A237E] dark:text-[#DCE2FF] hover:bg-[#C5CAE9] dark:hover:bg-[#333F6E] disabled:opacity-50 text-[10px] font-black transition-colors"
                                title="نقل إلى الفريق الآخر لإحداث التوازن"
                              >
                                <ArrowLeftRight size={12} />
                                <span>نقل</span>
                              </button>
                            )}
                            {!isBotParticipant(p) && (
                              <button
                                type="button"
                                onClick={() => void banParticipantFromLobby(p)}
                                className="p-1.5 text-[#BA1A1A] dark:text-[#FFB4AB] hover:bg-[#FFDAD6] dark:hover:bg-[#3B171B] rounded-full transition-colors"
                                title="حظر التلميذ والجهاز نهائياً"
                              >
                                <Ban size={14} />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => removeParticipant(p.participantId)}
                              className="p-1.5 text-[#747775] dark:text-[#8F99AD] hover:text-[#BA1A1A] dark:hover:text-[#FF8A80] hover:bg-[#FFDAD6]/50 rounded-full transition-colors"
                              title="إزالة"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  {filteredLobbyParticipants.length > lobbyLimit && (
                    <div className="flex justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setLobbyLimit((n) => n + 60)}
                        className="px-3 py-1.5 rounded-full bg-[#E8EAF6] dark:bg-[#252E52] text-[#1A237E] dark:text-[#DCE2FF] text-xs font-bold hover:bg-[#DCE0F4] dark:hover:bg-[#2F3B68]"
                      >
                        عرض المزيد ({filteredLobbyParticipants.length - lobbyLimit} متبقي)
                      </button>
                      <button
                        type="button"
                        onClick={() => setLobbyLimit(filteredLobbyParticipants.length)}
                        className="px-3 py-1.5 rounded-full bg-[#EEF2FA] dark:bg-[#1E2534] text-[#444746] dark:text-[#B6C0D2] text-xs font-bold hover:bg-[#E0E2EC] dark:hover:bg-[#2B354A]"
                      >
                        عرض الكل
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </Card>
        </div>
      ) : (
        // ACTIVE PROGRESS & FINAL RANKING LEADERBOARD VIEW (VERTICAL)
        <Card className="flex-1 min-h-0 flex flex-col p-4 md:p-5 max-w-3xl mx-auto w-full">
          <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 mb-3 pb-3 border-b border-[#E0E2EC] dark:border-[#2C3548]">
            <div className="flex items-center gap-2.5">
              <div
                className={`p-2.5 rounded-2xl ${
                  session.status === 'finished'
                    ? 'bg-[#FFF3E0] dark:bg-[#332412] text-[#E65100] dark:text-[#FFB74D]'
                    : 'bg-[#E6F4EA] dark:bg-[#0F2E24] text-[#006C4C] dark:text-[#6EE7B7]'
                }`}
              >
                {session.status === 'finished' ? <Trophy size={22} /> : <Timer size={22} />}
              </div>
              <div>
                <h2 className="text-lg md:text-xl font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                  {session.status === 'finished'
                    ? 'الترتيب النهائي والنتائج الكلية'
                    : 'متابعة المسابقة المباشرة'}
                </h2>
                <p className="text-xs text-[#444746] dark:text-[#B6C0D2] flex flex-wrap items-center gap-1.5 tabular-nums">
                  <span>{session.title}</span>
                  <span aria-hidden="true">·</span>
                  <span>{session.questions.length} سؤال</span>
                  {session.speedChallenge && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 font-bold text-[#B45309] dark:text-[#FBBF24]">
                        <Zap size={12} />
                        تحدي سريع ({session.questionDurationSeconds}ث ←{' '}
                        {clampSpeedMinDuration(
                          session.questionDurationSeconds,
                          session.speedMinDurationSeconds
                        )}
                        ث)
                      </span>
                    </>
                  )}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {session.status === 'finished' && (
                <Button
                  variant="primary"
                  size="sm"
                  icon={RotateCcw}
                  disabled={isCreatingRematch}
                  onClick={() => handleInstantRematchSession(session)}
                >
                  {isCreatingRematch ? 'جاري فتح الثأر...' : 'جولة ثأر فورية ⚔️'}
                </Button>
              )}
              {sortedParticipants.length > 0 && (
                <Button
                  variant="secondary"
                  size="sm"
                  icon={ImageDown}
                  disabled={exportingSessionId === session.sessionId}
                  onClick={() => handleDownloadResultsImage(session)}
                >
                  {exportingSessionId === session.sessionId ? 'جاري التجهيز...' : 'تحميل كصورة'}
                </Button>
              )}
              <Badge color={session.status === 'finished' ? 'green' : 'indigo'}>
                {session.status === 'finished' ? 'انتهت المسابقة' : 'جاري الإجابة الآن'}
              </Badge>
            </div>
          </div>

          <SeriesBanner
            session={session}
            teamAName={session.tugTeamAName}
            teamBName={session.tugTeamBName}
          />

          {/* Teams / Inter-Class Battle Live Progress Board & Winning Banner */}
          {(session.gameMode === 'teams' || session.gameMode === 'class_battle') &&
            teamStandings.length > 0 && (
              <div className="mb-3">
                <TeamBattleBoard
                  mode={isClassBattleSession(session) ? 'class_battle' : 'teams'}
                  standings={teamStandings}
                  isFinished={session.status === 'finished'}
                />
              </div>
            )}

          {/* Two-Team Live Animated SVG Arena (Tug-of-War + 7 Physics Arenas) */}
          {isTwoTeamArenaMode(session.gameMode) && (
            <div className="mb-3">
              <LiveTugOfWarArena
                standings={teamStandings}
                isFinished={session.status === 'finished'}
                gameMode={session.gameMode}
                arenaTheme={resolveArenaTheme(session.gameMode, session.arenaTheme)}
                tugMatchMode={session.tugMatchMode}
                teamAName={session.tugTeamAName}
                teamBName={session.tugTeamBName}
              />
            </div>
          )}

          {/* Pass the Torch Live Synchronized Fuse Banner */}
          {session.gameMode === 'pass_torch' && (
            <div className="mb-3">
              <LiveTorchStatusBanner
                startedAtMs={(() => {
                  const ts = session.startedAt as
                    | { toMillis?: () => number; seconds?: number }
                    | number
                    | undefined;
                  if (typeof ts === 'number' && ts > 0) return ts;
                  if (ts && typeof ts === 'object') {
                    if (typeof ts.toMillis === 'function') return ts.toMillis();
                    if (typeof ts.seconds === 'number' && ts.seconds > 0) return ts.seconds * 1000;
                  }
                  return 0;
                })()}
                torchDurationSeconds={session.torchDurationSeconds || 90}
                totalPasses={participants.reduce((sum, p) => sum + p.correctCount, 0)}
                activeCount={participants.filter((p) => !p.finished).length}
                isFinished={session.status === 'finished'}
                enableBackgroundGlow={session.status === 'active'}
                onTorchExpired={() => {
                  if (session.status === 'active') {
                    void finishSessionNow(session.sessionId);
                  }
                }}
              />
            </div>
          )}

          {/* Millionaire Live Prize Ladder Distribution */}
          {session.gameMode === 'millionaire' && (
            <div className="mb-3">
              <LiveMillionaireLadderBoard
                participants={participants}
                isFinished={session.status === 'finished'}
              />
            </div>
          )}

          {/* Surprise Wheel / Equation Balance Live Mode Banner */}
          {session.gameMode === 'surprise_wheel' && (
            <div className="mb-3 px-3.5 py-2.5 rounded-2xl bg-[#F3E5F5] dark:bg-[#2F193E] border border-[#CE93D8] dark:border-[#63337A] text-[#4A148C] dark:text-[#E1BEE7] text-xs font-bold flex items-center gap-2">
              <RotateCw size={16} className="shrink-0" />
              <span>
                وضع عجلة التحديات المفاجئة نشط — التلاميذ يديرون العجلة قبل كل سؤال لتحقيق مضاعفات ×2 و×3 ودرع الفرصة الثانية!
              </span>
            </div>
          )}

          {session.gameMode === 'equation_balance' && (
            <div className="mb-3 px-3.5 py-2.5 rounded-2xl bg-[#E0F2F1] dark:bg-[#0F2E28] border border-[#80CBC4] dark:border-[#1E5D50] text-[#004D40] dark:text-[#80CBC4] text-xs font-bold flex items-center gap-2">
              <FlaskConical size={16} className="shrink-0" />
              <span>
                تحدي موازنة المعادلات الكيميائية المباشر — {session.questions.length} معادلات كيميائية تفاعلية بأعداد ستوكيومترية ومقارنة ذرية فورية.
              </span>
            </div>
          )}

          {/* Survival Live Summary Banner */}
          {session.gameMode === 'survival' && (
            <div className="mb-3">
              <SurvivalSummaryBar
                totalCount={survivalStats.total}
                survivorsCount={survivalStats.survivors}
                eliminatedCount={survivalStats.eliminated}
                maxLives={session.maxLives ?? 3}
                isFinished={session.status === 'finished'}
              />
            </div>
          )}

          {/* Knockout Spinning Wheel Tournament Console (Draw -> Matchups -> Live Duels -> Coronation) */}
          {session.gameMode === 'knockout_wheel' && (
            <div className="mb-4">
              <KnockoutHostConsole
                session={session}
                participants={participants}
                onFinishSession={() => finishSessionNow(session.sessionId)}
                onNotify={onNotify}
              />
            </div>
          )}

          {/* New Live Interactive Arenas */}
          {session.gameMode === 'point_heist' && (
            <div className="mb-3">
              <PointHeistHostBoard arena={arenaSummary} participants={participants} />
            </div>
          )}
          {session.gameMode === 'territory_grid' && (
            <div className="mb-3">
              <TerritoryGridBoard arena={arenaSummary} standings={teamStandings} />
            </div>
          )}
          {session.gameMode === 'spot_bug' && (
            <div className="mb-3">
              <SpotBugBanner
                correctCount={participants.reduce((sum, p) => sum + p.correctCount, 0)}
                streakCount={Math.max(0, ...participants.map((p) => p.bestStreak || 0))}
              />
            </div>
          )}
          {session.gameMode === 'speed_duel' && (
            <div className="mb-3">
              <SpeedDuelHostBoard arena={arenaSummary} />
            </div>
          )}
          {session.gameMode === 'boss_raid' && (
            <div className="mb-3">
              <BossRaidArenaBoard
                arena={arenaSummary}
                bossMaxHp={session.bossMaxHp || Math.max(400, participants.length * 80)}
              />
            </div>
          )}
          {session.gameMode === 'relay_chain' && (
            <div className="mb-3">
              <RelayChainBoard arena={arenaSummary} />
            </div>
          )}

          {/* Micro-Awards Strip (when finished) */}
          {session.status === 'finished' && participants.length > 0 && (
            <div className="mb-3">
              <MicroAwardsStrip
                awards={computeRoundMicroAwardsFromParticipants(participants)}
              />
            </div>
          )}

          {/* Top 3 Podium stacked vertically when finished (hidden for knockout_wheel which has its own Coronation Ceremony) */}
          {session.status === 'finished' &&
            session.gameMode !== 'knockout_wheel' &&
            sortedParticipants.length > 0 && (
            <div className="shrink-0 flex flex-col gap-2 mb-3">
              {sortedParticipants.slice(0, 3).map((p, idx) => {
                const medals = ['🥇 المركز الأول', '🥈 المركز الثاني', '🥉 المركز الثالث'];
                const styles = [
                  'bg-[#FFF8E1] dark:bg-[#332812] border-[#FFD54F] dark:border-[#785716] text-[#5D4037] dark:text-[#FFCC80]',
                  'bg-[#EEF2FA] dark:bg-[#1E2534] border-[#C5CAE9] dark:border-[#3F4D82] text-[#1F1F1F] dark:text-[#E6EAF2]',
                  'bg-[#FFF3E0] dark:bg-[#332412] border-[#FFCC80] dark:border-[#66461E] text-[#5D2900] dark:text-[#FFCC80]',
                ];
                return (
                  <div
                    key={p.participantId}
                    className={`p-3 rounded-2xl border md-elevation-1 flex items-center justify-between gap-3 ${styles[idx]}`}
                  >
                    <div className="min-w-0">
                      <span className="text-xs font-black block">{medals[idx]}</span>
                      <p className="font-black text-base truncate flex items-center gap-1.5">
                        {isBotParticipant(p) && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[#EDE7F6] dark:bg-[#291E3D] text-[#5E35B1] dark:text-[#D1C4E9] text-[10px] font-black shrink-0">
                            <Bot size={10} />
                            بوت
                          </span>
                        )}
                        <span className="truncate">{p.fullName}</span>
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                        <span className="text-xs opacity-75 font-bold">{p.className}</span>
                        {isTeamBasedLiveMode(session.gameMode) && p.teamName && (() => {
                          const pal = getTeamPalette(p.teamId, p.teamName);
                          return (
                            <span
                              className="text-[10px] font-black px-2 py-0.5 rounded-full"
                              style={{
                                backgroundColor: isDark ? pal.darkBg : pal.bg,
                                color: isDark ? pal.darkText : pal.text,
                              }}
                            >
                              {p.teamName}
                            </span>
                          );
                        })()}
                        {session.gameMode === 'millionaire' && (
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-[#FEF3C7] dark:bg-[#3A2B10] text-[#92400E] dark:text-[#FDE68A] tabular-nums">
                            رصيد: {getMillionairePrizeLabel(p.correctCount, p.eliminated)}
                          </span>
                        )}
                        {session.gameMode === 'survival' && (
                          <SurvivalHearts
                            livesLeft={p.livesLeft ?? session.maxLives ?? 3}
                            maxLives={session.maxLives ?? 3}
                            eliminated={p.eliminated}
                            size={13}
                          />
                        )}
                      </div>
                    </div>
                    <div className="text-left shrink-0">
                      <span className="text-xl font-black block">
                        {session.gameMode === 'point_heist' &&
                        typeof arenaSummary?.heistScores?.[p.participantId] === 'number'
                          ? arenaSummary.heistScores[p.participantId]
                          : p.score}
                      </span>
                      <span className="text-[11px] font-bold opacity-75">نقطة</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Live Stats + Search Bar */}
          {participants.length > 0 && (
            <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold">
                <Badge color="indigo">المشاركون: {participants.length}</Badge>
                <Badge color="green">أنهوا الاختبار: {finishedParticipantsCount}</Badge>
                {participants.length - finishedParticipantsCount > 0 && (
                  <Badge color="slate">
                    قيد الإجابة: {participants.length - finishedParticipantsCount}
                  </Badge>
                )}
              </div>

              {participants.length > 8 && (
                <div className="relative w-full sm:w-64">
                  <Search
                    size={15}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#747775] dark:text-[#8F99AD]"
                  />
                  <input
                    type="text"
                    value={leaderboardSearch}
                    onChange={(e) => {
                      setLeaderboardSearch(e.target.value);
                      setLeaderboardLimit(60);
                    }}
                    placeholder="ابحث عن تلميذ أو قسم..."
                    className="w-full pr-9 pl-3 py-1.5 rounded-full bg-[#F8FAFD] dark:bg-[#131924] border border-[#C4C7C5] dark:border-[#39445C] text-xs font-semibold text-[#1F1F1F] dark:text-[#E6EAF2] outline-none focus:border-[#3949AB] dark:focus:border-[#8FA4FF]"
                  />
                </div>
              )}
            </div>
          )}

          {/* Full Live Ranked Table (Paginated for 500+ students) */}
          <div className="flex-1 min-h-0 overflow-y-auto custom-scroll space-y-1.5 pr-1">
            {sortedParticipants.length === 0 ? (
              <div className="h-full flex items-center justify-center text-[#747775] dark:text-[#8F99AD]">
                لم يشارك أي تلميذ في هذه الجلسة
              </div>
            ) : filteredLeaderboardParticipants.length === 0 ? (
              <div className="py-10 text-center text-sm font-bold text-[#747775] dark:text-[#8F99AD]">
                لا يوجد تلميذ مطابق للبحث "{leaderboardSearch}"
              </div>
            ) : (
              <>
                {filteredLeaderboardParticipants.slice(0, leaderboardLimit).map((p) => {
                  const realRankIdx = sortedParticipants.findIndex(
                    (sp) => sp.participantId === p.participantId
                  );
                  const idx = realRankIdx >= 0 ? realRankIdx : 0;
                  const progressPct = Math.round(
                    (p.answeredCount / Math.max(1, session.questions.length)) * 100
                  );
                  return (
                    <div
                      key={p.participantId}
                      className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 p-3 rounded-2xl bg-[#F8FAFD] dark:bg-[#131924] border border-[#E0E2EC] dark:border-[#2C3548]"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div
                          className={`w-8 h-8 rounded-full flex items-center justify-center font-black text-sm shrink-0 ${
                            idx === 0
                              ? 'bg-[#FFF3E0] dark:bg-[#332412] text-[#E65100] dark:text-[#FFB74D]'
                              : idx === 1
                              ? 'bg-[#E8EAF6] dark:bg-[#252E52] text-[#1A237E] dark:text-[#DCE2FF]'
                              : idx === 2
                              ? 'bg-[#FFE0B2] dark:bg-[#463016] text-[#7A3800] dark:text-[#FFCC80]'
                              : 'bg-white dark:bg-[#171D29] text-[#444746] dark:text-[#B6C0D2] border border-[#DADCE0] dark:border-[#283144]'
                          }`}
                        >
                          {idx + 1}
                        </div>
                        <div className="min-w-0">
                          <p className="font-bold text-sm text-[#1F1F1F] dark:text-[#E6EAF2] truncate flex items-center gap-1.5">
                            {isBotParticipant(p) && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[#EDE7F6] dark:bg-[#291E3D] text-[#5E35B1] dark:text-[#D1C4E9] text-[10px] font-black shrink-0">
                                <Bot size={10} />
                                بوت
                              </span>
                            )}
                            <span className="truncate">{p.fullName}</span>
                            <StudentAchievementStars
                              goldStars={participantAchievements[p.uid || p.participantId]?.goldStars}
                              silverStars={participantAchievements[p.uid || p.participantId]?.silverStars}
                              size="xs"
                            />
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="text-xs text-[#444746] dark:text-[#B6C0D2]">{p.className}</p>
                            {isTeamBasedLiveMode(session.gameMode) && p.teamName && (() => {
                              const pal = getTeamPalette(p.teamId, p.teamName);
                              return (
                                <span
                                  className="text-[10px] font-black px-2 py-0.5 rounded-full"
                                  style={{
                                    backgroundColor: isDark ? pal.darkBg : pal.bg,
                                    color: isDark ? pal.darkText : pal.text,
                                  }}
                                >
                                  {p.teamName}
                                </span>
                              );
                            })()}
                            {session.gameMode === 'millionaire' && (
                              <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-[#FEF3C7] dark:bg-[#3A2B10] text-[#92400E] dark:text-[#FDE68A] tabular-nums">
                                {getMillionairePrizeLabel(p.correctCount, p.eliminated)}
                              </span>
                            )}
                            {session.gameMode === 'survival' && (
                              <SurvivalHearts
                                livesLeft={p.livesLeft ?? session.maxLives ?? 3}
                                maxLives={session.maxLives ?? 3}
                                eliminated={p.eliminated}
                                size={13}
                              />
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="w-36 hidden md:block">
                        <div className="flex justify-between text-[11px] font-bold text-[#444746] dark:text-[#B6C0D2] mb-1">
                          <span>التقدم</span>
                          <span>
                            {p.answeredCount}/{session.questions.length}
                          </span>
                        </div>
                        <div className="h-1.5 bg-[#E0E2EC] dark:bg-[#252E40] rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#3949AB] transition-all duration-300 rounded-full"
                            style={{ width: `${progressPct}%` }}
                          />
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {session.gameMode === 'class_battle' && session.status === 'active' && (
                          <select
                            aria-label={`تحويل ${p.fullName} إلى قسم آخر`}
                            disabled={movingParticipantId === p.participantId}
                            value={p.teamId || ''}
                            onChange={(e) =>
                              transferParticipantToClass(session, p, e.target.value)
                            }
                            className="px-2 py-1 rounded-xl bg-white dark:bg-[#171D29] border border-[#81D4FA] dark:border-[#155880] text-[11px] font-bold text-[#01579B] dark:text-[#B3E5FC] outline-none max-w-[115px] cursor-pointer disabled:opacity-50"
                            title="تحويل التلميذ إلى قسم آخر"
                          >
                            {getBattleClassesConfig(session).map((cls) => (
                              <option key={cls.id} value={cls.id}>
                                ⇄ {cls.name}
                              </option>
                            ))}
                          </select>
                        )}
                        <Badge
                          color={
                            p.eliminated
                              ? 'red'
                              : p.finished
                              ? 'green'
                              : 'slate'
                          }
                        >
                          <span className="flex items-center gap-1">
                            {p.finished && !p.eliminated && <CheckCircle2 size={13} />}
                            {p.eliminated
                              ? 'أُقصي'
                              : p.finished
                              ? 'أنهى'
                              : `${p.answeredCount}/${session.questions.length}`}
                          </span>
                        </Badge>
                        <div className="px-3 py-1 rounded-full bg-[#3949AB] text-white font-black text-sm">
                          {p.score} نقطة
                        </div>
                      </div>
                    </div>
                  );
                })}

                {filteredLeaderboardParticipants.length > leaderboardLimit && (
                  <div className="flex justify-center gap-2 py-2">
                    <button
                      type="button"
                      onClick={() => setLeaderboardLimit((n) => n + 60)}
                      className="px-3.5 py-1.5 rounded-xl bg-indigo-50 dark:bg-[#252E52] text-indigo-700 dark:text-[#A4B7FF] text-xs font-bold hover:bg-indigo-100 dark:hover:bg-[#2F3B68]"
                    >
                      عرض المزيد ({filteredLeaderboardParticipants.length - leaderboardLimit} متبقي)
                    </button>
                    <button
                      type="button"
                      onClick={() => setLeaderboardLimit(filteredLeaderboardParticipants.length)}
                      className="px-3.5 py-1.5 rounded-xl bg-slate-100 dark:bg-[#1E2534] text-slate-600 dark:text-[#B6C0D2] text-xs font-bold hover:bg-slate-200 dark:hover:bg-[#2B354A]"
                    >
                      عرض الكل ({filteredLeaderboardParticipants.length})
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </Card>
      )}

      {/* Modal: View All Available Questions for Target Level */}
      <Modal
        isOpen={isAllQuestionsModalOpen}
        onClose={() => setIsAllQuestionsModalOpen(false)}
        title={`جميع الأسئلة المتاحة — ${GRADE_LEVEL_LABELS[selectedLevel]} (${levelPool.length} سؤال)`}
        maxWidth="3xl"
      >
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-indigo-50 dark:bg-[#252E52] border border-indigo-100 dark:border-[#3F4D82] p-3 rounded-2xl">
            <span className="text-xs font-bold text-indigo-800 dark:text-[#DCE2FF]">
              يمكنك استخدام كل هذه الأسئلة دفعة واحدة في المسابقة (حتى 200 سؤال)
            </span>
            <Button
              size="sm"
              onClick={() => {
                setSelectionMode('auto');
                setQuestionSelection('all');
                setIsAllQuestionsModalOpen(false);
                onNotify(`تم تحديد كل الأسئلة المتاحة (${Math.min(200, levelPool.length)} سؤال)`);
              }}
            >
              تحديد كل الأسئلة للمسابقة
            </Button>
          </div>

          <div className="max-h-[55vh] overflow-y-auto custom-scroll space-y-2 pr-1">
            {levelPool.map((q, idx) => (
              <div
                key={q.id}
                className="p-3 rounded-xl bg-slate-50 dark:bg-[#131924] border border-slate-100 dark:border-[#263042] space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-black text-indigo-600 dark:text-[#A4B7FF]">سؤال #{idx + 1}</span>
                    <QuestionTypeBadge type={q.type} />
                  </div>
                  {q.topic && <Badge color="slate">{q.topic}</Badge>}
                </div>
                <p className="font-bold text-sm text-slate-800 dark:text-[#E6EAF2]">{q.question}</p>
                <QuestionCompactPreview question={q} />
              </div>
            ))}
          </div>
        </div>
      </Modal>
      {/* Modal: Configure Firebase Service Account for Closed-App Android FCM Push */}
      <Modal
        isOpen={isFcmSetupModalOpen}
        onClose={() => setIsFcmSetupModalOpen(false)}
        title="تفعيل إشعارات الأندرويد عند إغلاق التطبيق (FCM)"
        maxWidth="lg"
      >
        <div className="space-y-4 text-right">
          <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-[#332412] border border-amber-200 dark:border-[#66461E] text-xs font-bold text-amber-900 dark:text-[#FFCC80] space-y-1.5 leading-relaxed">
            <p>
              لإيقاظ هواتف التلاميذ وإظهار الإشعار المنبثق عندما يكون تطبيق التلميذ مغلقاً تماماً، يحتاج الخادم إلى مفتاح حساب خدمة Firebase لمشروع <code className="font-mono">quiz-bat</code> لمرة واحدة فقط:
            </p>
            <ol className="list-decimal list-inside space-y-1">
              <li>
                افتح{' '}
                <a
                  href="https://console.firebase.google.com/project/quiz-bat/settings/serviceaccounts/adminsdk"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline text-[#1A237E] dark:text-[#93C5FD] font-black"
                >
                  صفحة Service Accounts في مشروع quiz-bat
                </a>
              </li>
              <li>اضغط زر <strong>Generate new private key</strong> ثم <strong>Generate key</strong> لتنزيل ملف <code className="font-mono">.json</code>.</li>
              <li>اختر ذلك الملف مباشرة من الزر أدناه (أو الصق محتواه).</li>
            </ol>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-black text-slate-700 dark:text-[#E6EAF2]">
              اختيار ملف مفتاح حساب الخدمة (<code className="font-mono">.json</code>):
            </label>
            <input
              type="file"
              accept=".json,application/json"
              disabled={isSavingFcmConfig}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = () => {
                  const text = typeof reader.result === 'string' ? reader.result : '';
                  setFcmJsonInput(text);
                  void handleSaveFcmServiceAccount(text);
                };
                reader.readAsText(file);
              }}
              className="block w-full text-xs font-bold text-slate-700 dark:text-[#E6EAF2] file:ml-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-black file:bg-[#3949AB] file:text-white hover:file:bg-[#303F9F] cursor-pointer bg-slate-50 dark:bg-[#131924] border border-slate-200 dark:border-[#2C3548] rounded-xl p-2"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-600 dark:text-[#B6C0D2]">
              أو الصق محتوى ملف JSON هنا:
            </label>
            <textarea
              dir="ltr"
              rows={4}
              value={fcmJsonInput}
              onChange={(e) => setFcmJsonInput(e.target.value)}
              placeholder='{"type": "service_account", "project_id": "quiz-bat", ...}'
              className="w-full rounded-xl border border-slate-200 dark:border-[#2C3548] bg-white dark:bg-[#131924] p-2.5 text-xs font-mono text-slate-800 dark:text-[#E6EAF2] focus:border-[#3949AB] outline-none"
            />
          </div>

          {fcmSetupError && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-[#3A1E1E] border border-rose-200 dark:border-[#6E2C2C] text-xs font-bold text-rose-700 dark:text-[#F2B8B5] space-y-1.5">
              <p>{fcmSetupError}</p>
              {fcmEnableApiUrl && (
                <a
                  href={fcmEnableApiUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 underline font-black text-[#1A237E] dark:text-[#93C5FD]"
                >
                  تفعيل واجهة FCM API من هنا ثم أعد المحاولة
                </a>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setIsFcmSetupModalOpen(false)}
            >
              إغلاق
            </Button>
            <Button
              size="sm"
              disabled={isSavingFcmConfig || !fcmJsonInput.trim()}
              onClick={() => void handleSaveFcmServiceAccount(fcmJsonInput)}
            >
              {isSavingFcmConfig ? 'جاري التحقق والحفظ...' : 'حفظ وتفعيل FCM'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
