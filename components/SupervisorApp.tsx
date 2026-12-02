import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Play,
  Edit3,
  Users,
  Upload,
  Download,
  Plus,
  Trash2,
  ArrowRight,
  RotateCcw,
  Check,
  Brain,
  Timer,
  Sparkles,
  User,
  HelpCircle,
  XCircle,
  Home,
  ChevronRight,
  CheckCircle2,
  AlertTriangle,
  GraduationCap,
  FolderPlus,
  BookmarkCheck,
  UserCheck,
  Search,
  CheckSquare,
  Square,
  Pencil,
  QrCode,
  Cloud,
  LogIn,
  LogOut,
  Smartphone,
  FileJson,
  FileText,
  Moon,
  Sun,
  Swords,
  Bell,
  MessageSquarePlus,
  Megaphone,
  Vote,
  BarChart3,
  Wifi,
} from 'lucide-react';
import { User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  doc,
  onSnapshot,
  query,
  setDoc,
  deleteDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { Button, Card, Modal, Input, Badge } from './UI';
import { TimeUrgencyGlow, getTimeUrgencyLevel } from './TimeUrgencyGlow';
import type {
  DirectMessageTarget,
  SupervisorCommsTab,
} from './SupervisorCommsAndPollsModal';
import { PWAInstallButton } from './PWAInstallButton';

const StudentImportModal = React.lazy(() =>
  import('./ImportModals').then((m) => ({ default: m.StudentImportModal }))
);
const QuestionImportModal = React.lazy(() =>
  import('./ImportModals').then((m) => ({ default: m.QuestionImportModal }))
);
const StudentAppShareModal = React.lazy(() =>
  import('./SupervisorStudentToolsModals').then((m) => ({ default: m.StudentAppShareModal }))
);
const SupervisorAppShareModal = React.lazy(() =>
  import('./SupervisorStudentToolsModals').then((m) => ({
    default: m.SupervisorAppShareModal,
  }))
);
const SupervisorSuggestionsModal = React.lazy(() =>
  import('./SupervisorStudentToolsModals').then((m) => ({
    default: m.SupervisorSuggestionsModal,
  }))
);
const SupervisorCommsAndPollsModal = React.lazy(() =>
  import('./SupervisorCommsAndPollsModal').then((m) => ({
    default: m.SupervisorCommsAndPollsModal,
  }))
);
const ConnectedStudentsModal = React.lazy(() =>
  import('./ConnectedStudentsModal').then((m) => ({
    default: m.ConnectedStudentsModal,
  }))
);
const AppReleasePortal = React.lazy(() =>
  import('./AppReleasePortal').then((m) => ({
    default: m.AppReleasePortal,
  }))
);
const LiveQuizHost = React.lazy(() =>
  import('./LiveQuizHost').then((m) => ({ default: m.LiveQuizHost }))
);
const OnlineExamHost = React.lazy(() =>
  import('./OnlineExamHost').then((m) => ({ default: m.OnlineExamHost }))
);
const InteractiveChallengesHub = React.lazy(() =>
  import('./InteractiveChallengesHub').then((m) => ({
    default: m.InteractiveChallengesHub,
  }))
);
const SupervisorAnalyticsView = React.lazy(() =>
  import('./SupervisorAnalyticsView').then((m) => ({
    default: m.SupervisorAnalyticsView,
  }))
);
import {
  QuestionCompactPreview,
  QuestionInteractive,
  QuestionTypeBadge,
} from './QuestionInteractive';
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
  exportStudentsToExcel,
  exportQuestionsToExcel,
  exportQuestionsToJson,
} from '../utils/listImport';
import { pickRandomSingleBalanced } from '../utils/questionSelection';
import { ensureAppPushVapidConfig } from '../utils/pushSync';
import {
  type AppView,
  extractExamCodeFromUrl,
  extractSessionCodeFromUrl,
} from '../utils/routeHelpers';
import {
  ALL_QUESTION_TYPES,
  ClassGroup,
  ClassifyItem,
  GRADE_LEVEL_LABELS,
  GRADE_LEVEL_LIST,
  GradeLevel,
  MatchingPair,
  QUESTION_TYPE_LABELS,
  Question,
  QuestionType,
  Student,
} from '../types';

// --- INITIAL DATA ---

const INITIAL_STUDENTS: Student[] = [
  { id: '1', name: 'أحمد محمد', gender: 'male' },
  { id: '2', name: 'سارة علي', gender: 'female' },
  { id: '3', name: 'عمر خالد', gender: 'male' },
  { id: '4', name: 'ليلى حسن', gender: 'female' },
  { id: '5', name: 'يوسف إبراهيم', gender: 'male' },
];

const INITIAL_CLASSES: ClassGroup[] = [
  {
    id: 'class-3am-1',
    name: '3م1',
    level: '3am',
    students: INITIAL_STUDENTS,
  },
];

type QuizPhase = 'idle' | 'picking_student' | 'picking_question' | 'active' | 'result';

interface SupervisorAppProps {
  firebaseUser: FirebaseUser | null;
  authReady: boolean;
  initialView?: AppView;
  onEnterStudentView: (
    nextView: 'student_app' | 'live_student' | 'online_exam_student',
    opts?: { sessionId?: string; examId?: string; teacherPreview?: boolean }
  ) => void;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

interface TokenListInputProps {
  tokens?: string[];
  onChange: (next: string[]) => void;
  placeholder: string;
  style?: React.CSSProperties;
}

const TokenListInput: React.FC<TokenListInputProps> = ({
  tokens,
  onChange,
  placeholder,
  style,
}) => {
  const [raw, setRaw] = useState(() => (tokens || []).join(' | '));
  const lastSerializedRef = useRef((tokens || []).join(' | '));

  useEffect(() => {
    const joined = (tokens || []).join(' | ');
    const parsedRaw = raw
      .split(/[|،,]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .join(' | ');
    if (joined !== parsedRaw && joined !== lastSerializedRef.current) {
      setRaw(joined);
    }
    lastSerializedRef.current = joined;
  }, [tokens, raw]);

  return (
    <Input
      placeholder={placeholder}
      value={raw}
      onChange={(e) => {
        const val = e.target.value;
        setRaw(val);
        const parsed = val
          .split(/[|،,]+/)
          .map((s) => s.trim())
          .filter(Boolean);
        lastSerializedRef.current = parsed.join(' | ');
        onChange(parsed);
      }}
      style={style}
    />
  );
};

const StudentGenderAvatar: React.FC<{ gender: 'male' | 'female'; size?: number }> = ({
  gender,
  size = 64,
}) => {
  if (gender === 'female') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-label="أيقونة تلميذة"
      >
        <path
          d="M17 30C17 18.5 23.5 11 32 11C40.5 11 47 18.5 47 30V43C47 45.5 44.5 47 42 46L39 44H25L22 46C19.5 47 17 45.5 17 43V30Z"
          fill="#DB2777"
        />
        <path
          d="M14 55C14 46.8 21.8 41 32 41C42.2 41 50 46.8 50 55H14Z"
          fill="#EC4899"
        />
        <path
          d="M25 41.5L32 47.5L39 41.5"
          stroke="#FFFFFF"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <rect x="28.5" y="36" width="7" height="6" rx="3" fill="#FDE68A" />
        <circle cx="32" cy="27.5" r="11.5" fill="#FEF3C7" />
        <path
          d="M20.5 26C21.5 19.5 26 15.5 32 15.5C38 15.5 42.5 19.5 43.5 26C40 23.5 36.5 22 32 22C27.5 22 24 23.5 20.5 26Z"
          fill="#BE185D"
        />
        <path
          d="M21 23C24 18 28 16 32 16C36 16 40 18 43 23"
          stroke="#F472B6"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <circle cx="27.8" cy="28.5" r="1.4" fill="#1E293B" />
        <circle cx="36.2" cy="28.5" r="1.4" fill="#1E293B" />
        <path
          d="M28.5 33C29.5 34.4 30.8 35 32 35C33.2 35 34.5 34.4 35.5 33"
          stroke="#BE185D"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <circle cx="25" cy="31.5" r="1.6" fill="#F9A8D4" />
        <circle cx="39" cy="31.5" r="1.6" fill="#F9A8D4" />
      </svg>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="أيقونة تلميذ"
    >
      <path
        d="M14 55C14 46.8 21.8 41 32 41C42.2 41 50 46.8 50 55H14Z"
        fill="#4F46E5"
      />
      <path
        d="M26 41.5L32 47.5L38 41.5"
        stroke="#FFFFFF"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="20" cy="28.5" r="2.5" fill="#FDE68A" />
      <circle cx="44" cy="28.5" r="2.5" fill="#FDE68A" />
      <rect x="28.5" y="36" width="7" height="6" rx="3" fill="#FDE68A" />
      <circle cx="32" cy="28" r="11.5" fill="#FEF3C7" />
      <path
        d="M20 26.5C20 18.5 25 13.5 32.5 13.5C39.5 13.5 44 18.5 44 26.5C42 22.5 38.5 20.5 32 20.5C26 20.5 22.5 22.5 20 26.5Z"
        fill="#312E81"
      />
      <path
        d="M24 17.5C27 15 32 14.5 36.5 16"
        stroke="#4338CA"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="27.8" cy="28.8" r="1.4" fill="#1E293B" />
      <circle cx="36.2" cy="28.8" r="1.4" fill="#1E293B" />
      <path
        d="M28.5 33.2C29.5 34.5 30.8 35.1 32 35.1C33.2 35.1 34.5 34.5 35.5 33.2"
        stroke="#3730A3"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
};

interface ConfirmDialogState {
  title: string;
  message: string;
  onConfirm: () => void;
}

const QUESTIONS_SEED_VERSION = 'v10_2am_full_enriched';

function loadInitialClasses(): ClassGroup[] {
  try {
    const savedClasses = localStorage.getItem('app_classes');
    if (savedClasses) {
      const parsed = JSON.parse(savedClasses);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const sanitized: ClassGroup[] = parsed
          .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
          .map((c, idx) => {
            const rawLevel = String(c.level || '3am') as GradeLevel;
            const validLevel: GradeLevel = (['1am', '2am', '3am', '4am'] as const).includes(
              rawLevel
            )
              ? rawLevel
              : '3am';
            const rawStudents = Array.isArray(c.students) ? c.students : [];
            const validStudents: Student[] = rawStudents
              .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
              .map((s, sIdx) => ({
                id: String(s.id || `student-${idx}-${sIdx}`),
                name: String(s.name || 'تلميذ'),
                gender: s.gender === 'female' ? 'female' : 'male',
                ...(typeof s.participating === 'boolean' ? { participating: s.participating } : {}),
              }));
            return {
              id: String(c.id || `class-${idx + 1}`),
              name: String(c.name || `قسم ${idx + 1}`),
              level: validLevel,
              students: validStudents,
            };
          });
        if (sanitized.length > 0) {
          return sanitized;
        }
      }
    }
    const legacyStudents = localStorage.getItem('app_students');
    if (legacyStudents) {
      const parsedStudents = JSON.parse(legacyStudents);
      if (Array.isArray(parsedStudents) && parsedStudents.length > 0) {
        return [
          {
            id: 'class-3am-1',
            name: '3م1',
            level: '3am',
            students: parsedStudents,
          },
        ];
      }
    }
  } catch {
    // ignore corrupted or restricted localStorage
  }
  return INITIAL_CLASSES;
}

let cachedSeedQuestionsPromise: Promise<Question[]> | null = null;
function loadSeedQuestions(): Promise<Question[]> {
  if (!cachedSeedQuestionsPromise) {
    cachedSeedQuestionsPromise = import('../data/initialQuestions').then(
      (m) => m.INITIAL_QUESTIONS
    );
  }
  return cachedSeedQuestionsPromise;
}

function readCachedQuestionsSync(): { questions: Question[]; needsSeedSync: boolean } {
  try {
    const saved = localStorage.getItem('app_questions');
    const seedApplied = localStorage.getItem('app_questions_seed') === QUESTIONS_SEED_VERSION;
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        const validParsed = parsed.filter(
          (q): q is Question => Boolean(q && typeof q === 'object' && typeof q.question === 'string')
        );
        if (validParsed.length > 0) {
          const hasLatestInteractive = validParsed.some((q) => Number(q?.id) >= 4749);
          return {
            questions: validParsed,
            needsSeedSync: !(seedApplied && hasLatestInteractive),
          };
        }
      }
    }
  } catch {
    // ignore corrupted or restricted storage
  }
  return { questions: [], needsSeedSync: true };
}

export const SupervisorApp: React.FC<SupervisorAppProps> = ({
  firebaseUser,
  authReady,
  initialView = 'home',
  onEnterStudentView,
  onNotify,
}) => {
  // --- STATE ---
  const { isDark, toggleTheme } = useTheme();
  const [view, setView] = useState<AppView>(initialView);
  const [isStudentShareModalOpen, setIsStudentShareModalOpen] = useState<boolean>(false);
  const [isSupervisorShareModalOpen, setIsSupervisorShareModalOpen] = useState<boolean>(false);
  const [isSuggestionsModalOpen, setIsSuggestionsModalOpen] = useState<boolean>(false);
  const [isCommsModalOpen, setIsCommsModalOpen] = useState<boolean>(false);
  const [isConnectedStudentsModalOpen, setIsConnectedStudentsModalOpen] = useState<boolean>(false);
  const [isAppReleaseModalOpen, setIsAppReleaseModalOpen] = useState<boolean>(false);
  const [onlineStudentsCount, setOnlineStudentsCount] = useState<number>(0);
  const [commsInitialTab, setCommsInitialTab] = useState<SupervisorCommsTab>('broadcast');
  const [commsDirectTarget, setCommsDirectTarget] = useState<DirectMessageTarget | null>(null);
  const [quickRoomCode, setQuickRoomCode] = useState<string>('');

  const isAdminSupervisor =
    Boolean(firebaseUser?.emailVerified) &&
    (firebaseUser?.email || '').trim().toLowerCase() === 'faresphysique27@gmail.com';

  useEffect(() => {
    if (!isAdminSupervisor) {
      setOnlineStudentsCount(0);
      return;
    }
    let latestDocs: Array<{ isOnline?: boolean; lastSeenAt?: unknown; updatedAt?: unknown }> = [];
    const recomputeOnline = () => {
      const nowMs = Date.now();
      const count = latestDocs.filter((d) => {
        if (!d.isOnline) return false;
        const ts = d.lastSeenAt || d.updatedAt;
        let ms = 0;
        if (typeof ts === 'number') ms = ts;
        else if (ts && typeof ts === 'object') {
          const obj = ts as { toMillis?: () => number; seconds?: number };
          if (typeof obj.toMillis === 'function') ms = obj.toMillis();
          else if (typeof obj.seconds === 'number') ms = obj.seconds * 1000;
        }
        return ms > 0 && nowMs - ms < 180_000;
      }).length;
      setOnlineStudentsCount(count);
    };

    const unsub = onSnapshot(
      query(collection(db, 'studentPresence')),
      (snap) => {
        latestDocs = snap.docs.map(
          (d) => d.data() as { isOnline?: boolean; lastSeenAt?: unknown; updatedAt?: unknown }
        );
        recomputeOnline();
      },
      () => {
        setOnlineStudentsCount(0);
      }
    );
    const timer = setInterval(recomputeOnline, 30_000);
    return () => {
      unsub();
      clearInterval(timer);
    };
  }, [isAdminSupervisor]);

  useEffect(() => {
    let cancelled = false;
    if (!initialQuestionCacheRef.current.needsSeedSync) {
      return;
    }
    void loadSeedQuestions().then((seedList) => {
      if (cancelled) return;
      seedQuestionsRef.current = seedList;
      setQuestions((prev) => {
        if (prev.length === 0) {
          try {
            localStorage.setItem('app_questions_seed', QUESTIONS_SEED_VERSION);
            localStorage.setItem('app_questions', JSON.stringify(seedList));
          } catch {
            // ignore quota errors
          }
          return seedList;
        }
        const existingTexts = new Set(prev.map((q) => String(q?.question || '').trim()));
        const existingIds = new Set(prev.map((q) => Number(q?.id)));
        const additions = seedList.filter(
          (q) => !existingTexts.has(q.question.trim()) && !existingIds.has(q.id)
        );
        const merged = additions.length > 0 ? [...additions, ...prev] : prev;
        try {
          localStorage.setItem('app_questions_seed', QUESTIONS_SEED_VERSION);
          localStorage.setItem('app_questions', JSON.stringify(merged));
        } catch {
          // ignore quota errors
        }
        return merged;
      });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setView(initialView);
  }, [initialView]);

  const prevViewRef = useRef<AppView>(initialView);
  const isPopstateNavRef = useRef<boolean>(false);

  useEffect(() => {
    const onPopState = () => {
      if (prevViewRef.current !== 'home') {
        isPopstateNavRef.current = true;
        setView('home');
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    const prev = prevViewRef.current;
    prevViewRef.current = view;
    if (isPopstateNavRef.current) {
      isPopstateNavRef.current = false;
      return;
    }
    if (prev === 'home' && view !== 'home' && typeof window !== 'undefined') {
      try {
        window.history.pushState({ supervisorView: view }, '');
      } catch {
        // ignore restricted history errors
      }
    }
  }, [view]);

  const [classes, setClasses] = useState<ClassGroup[]>(loadInitialClasses);
  const [activeClassId, setActiveClassId] = useState<string>(() => {
    try {
      const savedId = localStorage.getItem('app_active_class');
      return savedId || 'class-3am-1';
    } catch {
      return 'class-3am-1';
    }
  });
  const initialQuestionCacheRef = useRef(readCachedQuestionsSync());
  const [questions, setQuestions] = useState<Question[]>(
    () => initialQuestionCacheRef.current.questions
  );
  const seedQuestionsRef = useRef<Question[] | null>(null);

  const activeClass = useMemo<ClassGroup>(() => {
    return (
      classes.find((c) => c.id === activeClassId) ||
      classes[0] || {
        id: '',
        name: 'بدون قسم',
        level: '3am',
        students: [],
      }
    );
  }, [classes, activeClassId]);

  const students = activeClass.students;

  // Quiz State
  const [quizPhase, setQuizPhase] = useState<QuizPhase>('idle');
  const [currentStudent, setCurrentStudent] = useState<Student | null>(null);
  const [currentQuestion, setCurrentQuestion] = useState<Question | null>(null);
  const [currentQuestionNumber, setCurrentQuestionNumber] = useState(1);
  const [timer, setTimer] = useState(30);
  const [quizDuration, setQuizDuration] = useState(30);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [lastQuizCorrect, setLastQuizCorrect] = useState<boolean>(false);
  const [score, setScore] = useState(0);
  const [askedStudentIds, setAskedStudentIds] = useState<string[]>([]);
  const [askedQuestionIds, setAskedQuestionIds] = useState<number[]>(() => {
    try {
      const raw = localStorage.getItem('app_asked_question_ids_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed.map(Number).filter((n) => !Number.isNaN(n));
      }
    } catch {
      // ignore storage errors
    }
    return [];
  });
  const [filterQuizByLevel, setFilterQuizByLevel] = useState(true);
  const [selectedQuizTypes, setSelectedQuizTypes] = useState<QuestionType[]>(() => [
    ...ALL_QUESTION_TYPES,
  ]);

  // Forms State (Students & Classes)
  const [newStudentName, setNewStudentName] = useState('');
  const [newStudentGender, setNewStudentGender] = useState<'male' | 'female'>('male');
  const [newClassLevel, setNewClassLevel] = useState<GradeLevel>('3am');
  const [newClassName, setNewClassName] = useState('');
  const [isNewClassFormOpen, setIsNewClassFormOpen] = useState(false);
  const [editingClass, setEditingClass] = useState<ClassGroup | null>(null);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);

  // Forms State (Questions)
  const [questionLevelFilter, setQuestionLevelFilter] = useState<GradeLevel | 'all'>('all');
  const [questionTypeFilter, setQuestionTypeFilter] = useState<QuestionType | 'all'>('all');
  const [newQuestion, setNewQuestion] = useState<Partial<Question>>({
    type: 'mcq',
    options: ['', '', '', ''],
    correctAnswer: 0,
    level: '3am',
    pairs: [
      { left: '', right: '' },
      { left: '', right: '' },
      { left: '', right: '' },
    ],
    fillTemplate: '',
    correctTokens: [],
    distractorTokens: [],
    ordered: true,
    ltrTokens: false,
    categories: ['المجموعة الأولى', 'المجموعة الثانية'],
    classifyItems: [
      { text: '', categoryIndex: 0 },
      { text: '', categoryIndex: 1 },
      { text: '', categoryIndex: 0 },
      { text: '', categoryIndex: 1 },
    ],
    orderItems: ['', '', ''],
    orderDirectionLabel: '',
    errorSegments: ['', '', '', ''],
    errorIndex: 0,
    correctionOptions: ['', '', ''],
    correctCorrectionIndex: 0,
  });

  // Modals & Notifications
  const [isStudentImportOpen, setIsStudentImportOpen] = useState(false);
  const [isQuestionImportOpen, setIsQuestionImportOpen] = useState(false);
  const [isParticipantModalOpen, setIsParticipantModalOpen] = useState(false);
  const [participantSearch, setParticipantSearch] = useState('');
  const [editingQuestion, setEditingQuestion] = useState<Question | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);

  // Riddle State
  const [isRiddleLoading, setIsRiddleLoading] = useState(false);
  const [riddleData, setRiddleData] = useState<{ question: string; answer: string } | null>(null);
  const [riddleError, setRiddleError] = useState('');
  const [showRiddleAnswer, setShowRiddleAnswer] = useState(false);

  // Refs
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const raffleRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastAskedTypeRef = useRef<QuestionType | null>(null);
  const syncedClassesMapRef = useRef<Record<string, string>>({});
  const syncedQuestionsMapRef = useRef<Record<string, string>>({});
  const isApplyingRemoteClassesRef = useRef<boolean>(false);
  const isApplyingRemoteQuestionsRef = useRef<boolean>(false);
  const cloudSyncReadyRef = useRef<boolean>(false);
  const questionsSyncReadyRef = useRef<boolean>(false);

  const showToast = onNotify;

  const reportFirestoreSyncError = (
    error: unknown,
    operationType: OperationType,
    path: string,
    userMessage: string
  ) => {
    try {
      handleFirestoreError(error, operationType, path);
    } catch {
      showToast(userMessage, 'error');
    }
  };

  // --- EFFECTS ---

  useEffect(() => {
    if (!firebaseUser) {
      cloudSyncReadyRef.current = false;
      questionsSyncReadyRef.current = false;
      syncedClassesMapRef.current = {};
      syncedQuestionsMapRef.current = {};
    }
  }, [firebaseUser]);

  // Ensure shared VAPID Web Push keys exist in Firestore as soon as supervisor logs in
  useEffect(() => {
    if (view === 'live_student' || view === 'online_exam_student' || view === 'student_app') return;
    if (!authReady || !firebaseUser || !firebaseUser.emailVerified) return;
    void ensureAppPushVapidConfig(firebaseUser);
  }, [view, authReady, firebaseUser?.uid, firebaseUser?.emailVerified]);

  // Subscribe to supervisor's saved classes & custom questions ONLY outside student views
  useEffect(() => {
    if (view === 'live_student' || view === 'online_exam_student' || view === 'student_app') return;
    if (!authReady || !firebaseUser || !firebaseUser.emailVerified) return;

    const uid = firebaseUser.uid;
    const classesPath = `users/${uid}/classes`;
    const questionsPath = `users/${uid}/questions`;

    const unsubClasses = onSnapshot(
      collection(db, 'users', uid, 'classes'),
      (snap) => {
        if (snap.docs.length > 0) {
          const remoteClasses: ClassGroup[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              name: String(data.name || ''),
              level: (data.level as GradeLevel) || '3am',
              students: Array.isArray(data.students)
                ? (data.students as Student[]).map((s, sIdx) => ({
                    id: String(s?.id || `student-${d.id}-${sIdx}`),
                    name: String(s?.name || 'تلميذ'),
                    gender: s?.gender === 'female' ? 'female' : 'male',
                    ...(typeof s?.participating === 'boolean'
                      ? { participating: s.participating }
                      : {}),
                  }))
                : [],
            };
          });
          const nextMap: Record<string, string> = {};
          remoteClasses.forEach((c) => {
            nextMap[c.id] = JSON.stringify({
              name: c.name,
              level: c.level,
              students: c.students,
            });
          });
          syncedClassesMapRef.current = nextMap;
          isApplyingRemoteClassesRef.current = true;
          setClasses(remoteClasses);
        }
        cloudSyncReadyRef.current = true;
      },
      (error) => {
        reportFirestoreSyncError(
          error,
          OperationType.LIST,
          classesPath,
          'تعذر مزامنة الأقسام من السحابة، تم استخدام النسخة المحلية.'
        );
      }
    );

    const unsubQuestions = onSnapshot(
      collection(db, 'users', uid, 'questions'),
      (snap) => {
        if (snap.docs.length > 0) {
          const remoteCustom: Question[] = snap.docs.map((d) => {
            const data = d.data();
            const qItem: Question = {
              id: Number(data.questionId || d.id),
              type: (data.type as QuestionType) || 'mcq',
              question: String(data.question || ''),
              options: Array.isArray(data.options) ? (data.options as string[]) : [],
              correctAnswer: Number(data.correctAnswer || 0),
              level: (data.level as GradeLevel) || '3am',
              ...(data.topic ? { topic: String(data.topic) } : {}),
            };
            if (Array.isArray(data.pairs)) qItem.pairs = data.pairs as MatchingPair[];
            if (typeof data.fillTemplate === 'string') qItem.fillTemplate = data.fillTemplate;
            if (Array.isArray(data.correctTokens)) qItem.correctTokens = data.correctTokens as string[];
            if (Array.isArray(data.distractorTokens))
              qItem.distractorTokens = data.distractorTokens as string[];
            if (typeof data.ordered === 'boolean') qItem.ordered = data.ordered;
            if (typeof data.ltrTokens === 'boolean') qItem.ltrTokens = data.ltrTokens;
            if (Array.isArray(data.categories)) qItem.categories = data.categories as string[];
            if (Array.isArray(data.classifyItems))
              qItem.classifyItems = data.classifyItems as ClassifyItem[];
            if (Array.isArray(data.orderItems)) qItem.orderItems = data.orderItems as string[];
            if (typeof data.orderDirectionLabel === 'string')
              qItem.orderDirectionLabel = data.orderDirectionLabel;
            if (Array.isArray(data.errorSegments))
              qItem.errorSegments = data.errorSegments as string[];
            if (typeof data.errorIndex === 'number') qItem.errorIndex = data.errorIndex;
            if (Array.isArray(data.correctionOptions))
              qItem.correctionOptions = data.correctionOptions as string[];
            if (typeof data.correctCorrectionIndex === 'number')
              qItem.correctCorrectionIndex = data.correctCorrectionIndex;
            return qItem;
          });

          const nextMap: Record<string, string> = {};
          remoteCustom.forEach((q) => {
            const qType: QuestionType = ALL_QUESTION_TYPES.includes(q.type || 'mcq')
              ? (q.type || 'mcq')
              : 'mcq';
            const validLevel: GradeLevel = (['1am', '2am', '3am', '4am'] as const).includes(
              (q.level || '3am') as GradeLevel
            )
              ? ((q.level || '3am') as GradeLevel)
              : '3am';
            const rawQ = String(q.question || '').trim().slice(0, 500);
            nextMap[String(q.id)] = JSON.stringify({
              type: qType,
              question: rawQ.length >= 2 ? rawQ : `${rawQ || 'سؤال'}..`.slice(0, 500),
              options: (q.options || []).slice(0, 6).map((o) => String(o ?? '').trim().slice(0, 250)),
              correctAnswer: Math.min(5, Math.max(0, Math.floor(Number(q.correctAnswer) || 0))),
              pairs: (q.pairs || []).slice(0, 6).map((p) => ({
                left: String(p?.left ?? '').trim().slice(0, 200),
                right: String(p?.right ?? '').trim().slice(0, 200),
              })),
              fillTemplate: String(q.fillTemplate || '').trim().slice(0, 600),
              correctTokens: (q.correctTokens || [])
                .slice(0, 10)
                .map((t) => String(t ?? '').trim().slice(0, 120))
                .filter(Boolean),
              distractorTokens: (q.distractorTokens || [])
                .slice(0, 10)
                .map((t) => String(t ?? '').trim().slice(0, 120))
                .filter(Boolean),
              ordered: q.ordered ?? true,
              ltrTokens: q.ltrTokens ?? false,
              categories: (q.categories || [])
                .slice(0, 4)
                .map((c) => String(c ?? '').trim().slice(0, 80))
                .filter(Boolean),
              classifyItems: (q.classifyItems || []).slice(0, 12).map((it) => ({
                text: String(it?.text ?? '').trim().slice(0, 120),
                categoryIndex: Math.min(3, Math.max(0, Math.floor(Number(it?.categoryIndex) || 0))),
              })),
              orderItems: (q.orderItems || [])
                .slice(0, 8)
                .map((s) => String(s ?? '').trim().slice(0, 160))
                .filter(Boolean),
              orderDirectionLabel: String(q.orderDirectionLabel || '').trim().slice(0, 120),
              errorSegments: (q.errorSegments || [])
                .slice(0, 12)
                .map((s) => String(s ?? '').trim().slice(0, 120))
                .filter(Boolean),
              errorIndex: Math.min(11, Math.max(0, Math.floor(Number(q.errorIndex) || 0))),
              correctionOptions: (q.correctionOptions || [])
                .slice(0, 4)
                .map((s) => String(s ?? '').trim().slice(0, 120))
                .filter(Boolean),
              correctCorrectionIndex: Math.min(
                3,
                Math.max(0, Math.floor(Number(q.correctCorrectionIndex) || 0))
              ),
              level: validLevel,
              topic: String(q.topic || '').trim().slice(0, 120),
            });
          });
          syncedQuestionsMapRef.current = nextMap;

          isApplyingRemoteQuestionsRef.current = true;
          setQuestions((prev) => {
            const remoteById = new Map<number, Question>(remoteCustom.map((q) => [q.id, q]));
            const merged = prev.map((q) => remoteById.get(q.id) || q);
            remoteCustom.forEach((rq) => {
              if (!merged.some((m) => m.id === rq.id)) {
                merged.unshift(rq);
              }
            });
            return merged;
          });
        }
        questionsSyncReadyRef.current = true;
      },
      (error) => {
        reportFirestoreSyncError(
          error,
          OperationType.LIST,
          questionsPath,
          'تعذر مزامنة الأسئلة المخصّصة من السحابة، تم استخدام النسخة المحلية.'
        );
      }
    );

    return () => {
      unsubClasses();
      unsubQuestions();
    };
  }, [authReady, firebaseUser, view]);

  // Persist & diff-sync classes to Firestore when signed in as supervisor
  useEffect(() => {
    try {
      localStorage.setItem('app_classes', JSON.stringify(classes));
    } catch {
      // ignore quota or restricted storage errors
    }

    if (view === 'live_student' || view === 'online_exam_student' || view === 'student_app') return;
    if (isApplyingRemoteClassesRef.current) {
      isApplyingRemoteClassesRef.current = false;
      return;
    }
    if (!authReady || !firebaseUser || !firebaseUser.emailVerified || !cloudSyncReadyRef.current) {
      return;
    }

    const uid = firebaseUser.uid;
    const prevMap = syncedClassesMapRef.current;
    const nextMap: Record<string, string> = {};

    classes.forEach((cls) => {
      const safeId =
        (cls.id || `class-${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128) ||
        `class_${Date.now()}`;
      const validLevel: GradeLevel = (['1am', '2am', '3am', '4am'] as const).includes(
        cls.level
      )
        ? cls.level
        : '3am';
      const normalized = {
        name: (cls.name || '').trim().slice(0, 60) || 'قسم',
        level: validLevel,
        students: (cls.students || []).slice(0, 120),
      };
      const serialized = JSON.stringify(normalized);
      nextMap[safeId] = serialized;

      if (prevMap[safeId] !== serialized) {
        const path = `users/${uid}/classes/${safeId}`;
        setDoc(doc(db, 'users', uid, 'classes', safeId), {
          ...normalized,
          ownerId: uid,
          updatedAt: serverTimestamp(),
        }).catch((err) =>
          reportFirestoreSyncError(
            err,
            OperationType.WRITE,
            path,
            'تعذر حفظ تعديلات القسم في السحابة.'
          )
        );
      }
    });

    Object.keys(prevMap).forEach((oldId) => {
      if (!nextMap[oldId]) {
        const path = `users/${uid}/classes/${oldId}`;
        deleteDoc(doc(db, 'users', uid, 'classes', oldId)).catch((err) =>
          reportFirestoreSyncError(
            err,
            OperationType.DELETE,
            path,
            'تعذر حذف القسم من السحابة.'
          )
        );
      }
    });

    syncedClassesMapRef.current = nextMap;
  }, [classes, authReady, firebaseUser]);

  useEffect(() => {
    if (activeClass) {
      try {
        localStorage.setItem('app_active_class', activeClass.id);
      } catch {
        // ignore storage errors
      }
    }
  }, [activeClass]);

  useEffect(() => {
    try {
      localStorage.setItem('app_asked_question_ids_v1', JSON.stringify(askedQuestionIds));
    } catch {
      // ignore storage errors
    }
  }, [askedQuestionIds]);

  // Persist & diff-sync custom/edited questions to Firestore when signed in as supervisor
  useEffect(() => {
    try {
      if (questions.length > 0) {
        localStorage.setItem('app_questions', JSON.stringify(questions));
      }
    } catch {
      // ignore quota or restricted storage errors
    }

    if (view === 'live_student' || view === 'online_exam_student' || view === 'student_app') return;
    if (isApplyingRemoteQuestionsRef.current) {
      isApplyingRemoteQuestionsRef.current = false;
      return;
    }
    if (!authReady || !firebaseUser || !firebaseUser.emailVerified || !questionsSyncReadyRef.current) {
      return;
    }

    let cancelled = false;
    const syncCustomQuestions = async () => {
      const seedList: Question[] = seedQuestionsRef.current || (await loadSeedQuestions());
      if (cancelled) return;
      seedQuestionsRef.current = seedList;

      const uid = firebaseUser.uid;
      const seedById = new Map<number, Question>(seedList.map((q) => [q.id, q]));
      const customOrEdited = questions.filter((q) => {
        const seed = seedById.get(q.id);
        if (!seed) return true;
        return (
          (seed.type || 'mcq') !== (q.type || 'mcq') ||
          seed.question !== q.question ||
          seed.correctAnswer !== q.correctAnswer ||
          seed.level !== q.level ||
          JSON.stringify(seed.options) !== JSON.stringify(q.options) ||
          JSON.stringify(seed.pairs || []) !== JSON.stringify(q.pairs || []) ||
          (seed.fillTemplate || '') !== (q.fillTemplate || '') ||
          JSON.stringify(seed.correctTokens || []) !== JSON.stringify(q.correctTokens || []) ||
          JSON.stringify(seed.distractorTokens || []) !== JSON.stringify(q.distractorTokens || []) ||
          JSON.stringify(seed.categories || []) !== JSON.stringify(q.categories || []) ||
          JSON.stringify(seed.classifyItems || []) !== JSON.stringify(q.classifyItems || []) ||
          JSON.stringify(seed.orderItems || []) !== JSON.stringify(q.orderItems || []) ||
          JSON.stringify(seed.errorSegments || []) !== JSON.stringify(q.errorSegments || []) ||
          JSON.stringify(seed.correctionOptions || []) !== JSON.stringify(q.correctionOptions || [])
        );
      });

      const prevMap = syncedQuestionsMapRef.current;
      const nextMap: Record<string, string> = {};

      customOrEdited.forEach((q) => {
        const numericId = Number.isFinite(Number(q.id)) ? Number(q.id) : Date.now();
        const safeId =
          String(numericId).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128) || `q_${Date.now()}`;
        const qType: QuestionType = ALL_QUESTION_TYPES.includes(q.type || 'mcq')
          ? (q.type || 'mcq')
          : 'mcq';
        const validLevel: GradeLevel = (['1am', '2am', '3am', '4am'] as const).includes(
          (q.level || '3am') as GradeLevel
        )
          ? ((q.level || '3am') as GradeLevel)
          : '3am';
        const rawQuestion = String(q.question || '').trim().slice(0, 500);
        const safeQuestion =
          rawQuestion.length >= 2 ? rawQuestion : `${rawQuestion || 'سؤال'}..`.slice(0, 500);
        const safeCorrectAnswer = Math.min(
          5,
          Math.max(0, Math.floor(Number(q.correctAnswer) || 0))
        );

        const normalized = {
          type: qType,
          question: safeQuestion,
          options: (q.options || []).slice(0, 6).map((o) => String(o ?? '').trim().slice(0, 250)),
          correctAnswer: safeCorrectAnswer,
          pairs: (q.pairs || []).slice(0, 6).map((p) => ({
            left: String(p?.left ?? '').trim().slice(0, 200),
            right: String(p?.right ?? '').trim().slice(0, 200),
          })),
          fillTemplate: String(q.fillTemplate || '').trim().slice(0, 600),
          correctTokens: (q.correctTokens || [])
            .slice(0, 10)
            .map((t) => String(t ?? '').trim().slice(0, 120))
            .filter(Boolean),
          distractorTokens: (q.distractorTokens || [])
            .slice(0, 10)
            .map((t) => String(t ?? '').trim().slice(0, 120))
            .filter(Boolean),
          ordered: q.ordered ?? true,
          ltrTokens: q.ltrTokens ?? false,
          categories: (q.categories || [])
            .slice(0, 4)
            .map((c) => String(c ?? '').trim().slice(0, 80))
            .filter(Boolean),
          classifyItems: (q.classifyItems || []).slice(0, 12).map((it) => ({
            text: String(it?.text ?? '').trim().slice(0, 120),
            categoryIndex: Math.min(3, Math.max(0, Math.floor(Number(it?.categoryIndex) || 0))),
          })),
          orderItems: (q.orderItems || [])
            .slice(0, 8)
            .map((s) => String(s ?? '').trim().slice(0, 160))
            .filter(Boolean),
          orderDirectionLabel: String(q.orderDirectionLabel || '').trim().slice(0, 120),
          errorSegments: (q.errorSegments || [])
            .slice(0, 12)
            .map((s) => String(s ?? '').trim().slice(0, 120))
            .filter(Boolean),
          errorIndex: Math.min(11, Math.max(0, Math.floor(Number(q.errorIndex) || 0))),
          correctionOptions: (q.correctionOptions || [])
            .slice(0, 4)
            .map((s) => String(s ?? '').trim().slice(0, 120))
            .filter(Boolean),
          correctCorrectionIndex: Math.min(
            3,
            Math.max(0, Math.floor(Number(q.correctCorrectionIndex) || 0))
          ),
          level: validLevel,
          topic: String(q.topic || '').trim().slice(0, 120),
        };
        const serialized = JSON.stringify(normalized);
        nextMap[safeId] = serialized;

        if (prevMap[safeId] !== serialized) {
          const path = `users/${uid}/questions/${safeId}`;
          const docData: Record<string, unknown> = {
            questionId: numericId,
            type: normalized.type,
            question: normalized.question,
            options: normalized.options,
            correctAnswer: normalized.correctAnswer,
            level: normalized.level,
            ownerId: uid,
            updatedAt: serverTimestamp(),
          };
          if (normalized.pairs.length > 0) docData.pairs = normalized.pairs;
          if (normalized.fillTemplate) docData.fillTemplate = normalized.fillTemplate;
          if (normalized.correctTokens.length > 0) docData.correctTokens = normalized.correctTokens;
          if (normalized.distractorTokens.length > 0)
            docData.distractorTokens = normalized.distractorTokens;
          if (qType === 'drag_word') {
            docData.ordered = normalized.ordered;
            docData.ltrTokens = normalized.ltrTokens;
          }
          if (qType === 'classify') {
            docData.categories = normalized.categories;
            docData.classifyItems = normalized.classifyItems;
          }
          if (qType === 'ordering') {
            docData.orderItems = normalized.orderItems;
            if (normalized.orderDirectionLabel) {
              docData.orderDirectionLabel = normalized.orderDirectionLabel;
            }
          }
          if (qType === 'find_error') {
            docData.errorSegments = normalized.errorSegments;
            docData.errorIndex = normalized.errorIndex;
            docData.correctionOptions = normalized.correctionOptions;
            docData.correctCorrectionIndex = normalized.correctCorrectionIndex;
            docData.ltrTokens = normalized.ltrTokens;
          }
          if (normalized.topic) {
            docData.topic = normalized.topic;
          }
          setDoc(doc(db, 'users', uid, 'questions', safeId), docData).catch((err) =>
            reportFirestoreSyncError(
              err,
              OperationType.WRITE,
              path,
              'تعذر حفظ السؤال المخصّص في السحابة.'
            )
          );
        }
      });

      Object.keys(prevMap).forEach((oldId) => {
        if (!nextMap[oldId]) {
          const path = `users/${uid}/questions/${oldId}`;
          deleteDoc(doc(db, 'users', uid, 'questions', oldId)).catch((err) =>
            reportFirestoreSyncError(
              err,
              OperationType.DELETE,
              path,
              'تعذر حذف السؤال من السحابة.'
            )
          );
        }
      });

      syncedQuestionsMapRef.current = nextMap;
    };

    void syncCustomQuestions();
    return () => {
      cancelled = true;
    };
  }, [questions, authReady, firebaseUser]);

  useEffect(() => {
    if (quizPhase === 'active' && timer > 0) {
      timerRef.current = setTimeout(() => setTimer((t) => t - 1), 1000);
    } else if (timer === 0 && quizPhase === 'active') {
      handleTimeUp();
    }
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [timer, quizPhase]);

  useEffect(() => {
    return () => {
      if (raffleRef.current) clearInterval(raffleRef.current);
    };
  }, []);

  // --- HELPERS FOR CLASSES ---

  const updateActiveClassStudents = (updater: (prev: Student[]) => Student[]) => {
    setClasses((prev) =>
      prev.map((cls) =>
        cls.id === activeClass.id ? { ...cls, students: updater(cls.students) } : cls
      )
    );
  };

  const handleSaveNewClass = () => {
    const short = GRADE_LEVEL_LIST.find((g) => g.value === newClassLevel)?.short || '';
    const existingCount = classes.filter((c) => c.level === newClassLevel).length;
    const finalName = newClassName.trim() || `${short}${existingCount + 1}`;

    const created: ClassGroup = {
      id: `class-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: finalName,
      level: newClassLevel,
      students: [],
    };
    setClasses((prev) => [...prev, created]);
    setActiveClassId(created.id);
    setNewClassName('');
    setIsNewClassFormOpen(false);
    setAskedStudentIds([]);
    showToast(`تم حفظ القسم "${finalName}" (${GRADE_LEVEL_LABELS[newClassLevel]})`);
  };

  const handleSaveEditedClass = () => {
    if (!editingClass) return;
    const trimmedName = editingClass.name.trim();
    if (!trimmedName) {
      showToast('الرجاء إدخال اسم القسم', 'error');
      return;
    }
    setClasses((prev) =>
      prev.map((cls) =>
        cls.id === editingClass.id
          ? { ...cls, name: trimmedName, level: editingClass.level }
          : cls
      )
    );
    setEditingClass(null);
    showToast(`تم تحديث القسم "${trimmedName}" (${GRADE_LEVEL_LABELS[editingClass.level]})`);
  };

  const handleDeleteClass = (cls: ClassGroup) => {
    if (!cls.id) return;
    setConfirmDialog({
      title: 'حذف القسم',
      message: `هل أنت متأكد من حذف القسم "${cls.name}" (${GRADE_LEVEL_LABELS[cls.level]}) بجميع تلاميذه (${cls.students.length})؟`,
      onConfirm: () => {
        const remaining = classes.filter((c) => c.id !== cls.id);
        setClasses(remaining);
        if (activeClass.id === cls.id) {
          setActiveClassId(remaining[0]?.id || '');
        }
        setAskedStudentIds([]);
        setConfirmDialog(null);
        showToast(`تم حذف القسم "${cls.name}"`);
      },
    });
  };

  // --- DERIVED QUIZ POOL ---

  const levelFilteredQuizPool = useMemo(() => {
    if (!filterQuizByLevel) return questions;
    const matching = questions.filter((q) => q.level === activeClass.level);
    return matching.length > 0 ? matching : questions;
  }, [questions, filterQuizByLevel, activeClass.level]);

  const quizTypeCounts = useMemo(() => {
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
    levelFilteredQuizPool.forEach((q) => {
      const qType: QuestionType = q.type || 'mcq';
      counts[qType] = (counts[qType] || 0) + 1;
    });
    return counts;
  }, [levelFilteredQuizPool]);

  const quizQuestionPool = useMemo(() => {
    const allowed = new Set(selectedQuizTypes);
    return levelFilteredQuizPool.filter((q) => allowed.has(q.type || 'mcq'));
  }, [levelFilteredQuizPool, selectedQuizTypes]);

  const toggleQuizType = (type: QuestionType) => {
    setSelectedQuizTypes((prev) =>
      prev.includes(type) ? prev.filter((t) => t !== type) : [...prev, type]
    );
  };

  const selectOnlyQuizType = (type: QuestionType) => {
    setSelectedQuizTypes([type]);
  };

  const unseenQuizQuestionCount = useMemo(() => {
    const askedSet = new Set(askedQuestionIds);
    return quizQuestionPool.filter((q) => !askedSet.has(q.id)).length;
  }, [quizQuestionPool, askedQuestionIds]);

  const filteredBankQuestions = useMemo(() => {
    return questions.filter((q) => {
      const matchesLevel = questionLevelFilter === 'all' || q.level === questionLevelFilter;
      const matchesType =
        questionTypeFilter === 'all' || (q.type || 'mcq') === questionTypeFilter;
      return matchesLevel && matchesType;
    });
  }, [questions, questionLevelFilter, questionTypeFilter]);

  const totalStudentsCount = useMemo(
    () => classes.reduce((sum, c) => sum + c.students.length, 0),
    [classes]
  );

  const participatingStudents = useMemo(
    () => students.filter((s) => s.participating !== false),
    [students]
  );

  const toggleStudentParticipation = (studentId: string) => {
    updateActiveClassStudents((prev) =>
      prev.map((s) =>
        s.id === studentId ? { ...s, participating: s.participating === false } : s
      )
    );
    setAskedStudentIds((prev) => prev.filter((id) => id !== studentId));
  };

  const setAllStudentsParticipation = (participating: boolean) => {
    updateActiveClassStudents((prev) => prev.map((s) => ({ ...s, participating })));
    setAskedStudentIds([]);
  };

  const invertStudentsParticipation = () => {
    updateActiveClassStudents((prev) =>
      prev.map((s) => ({ ...s, participating: s.participating === false }))
    );
    setAskedStudentIds([]);
  };

  // --- HANDLERS: QUIZ ---

  const startQuizRound = () => {
    if (students.length === 0 || levelFilteredQuizPool.length === 0) {
      showToast('الرجاء إضافة تلاميذ وأسئلة أولاً قبل بدء الاستجواب!', 'error');
      return;
    }

    if (selectedQuizTypes.length === 0) {
      showToast('الرجاء اختيار نمط واحد على الأقل من أنماط الأسئلة قبل البدء!', 'error');
      return;
    }

    if (quizQuestionPool.length === 0) {
      showToast('لا توجد أسئلة متاحة للأنماط المختارة في هذا المستوى، اختر أنماطاً أخرى!', 'error');
      return;
    }

    if (participatingStudents.length === 0) {
      showToast('الرجاء تحديد تلميذ واحد على الأقل للمشاركة في التحدي!', 'error');
      setIsParticipantModalOpen(true);
      return;
    }

    setQuizPhase('picking_student');
    setSelectedOption(null);
    setTimer(30);
    setCurrentQuestion(null);

    const remainingStudents = participatingStudents.filter(
      (s) => !askedStudentIds.includes(s.id)
    );
    const studentPool =
      remainingStudents.length > 0 ? remainingStudents : participatingStudents;
    const chosenStudent = studentPool[Math.floor(Math.random() * studentPool.length)];

    let count = 0;
    const maxCount = 14;
    if (raffleRef.current) clearInterval(raffleRef.current);

    raffleRef.current = setInterval(() => {
      setCurrentStudent(
        participatingStudents[Math.floor(Math.random() * participatingStudents.length)]
      );
      count++;
      if (count >= maxCount) {
        if (raffleRef.current) clearInterval(raffleRef.current);
        setCurrentStudent(chosenStudent);
        setAskedStudentIds((prev) =>
          remainingStudents.length > 0 ? [...prev, chosenStudent.id] : [chosenStudent.id]
        );
        pickQuestion();
      }
    }, 80);
  };

  const pickQuestion = () => {
    setQuizPhase('picking_question');
    setTimeout(() => {
      const { chosen, nextAskedIds } = pickRandomSingleBalanced(
        quizQuestionPool,
        askedQuestionIds,
        lastAskedTypeRef.current
      );
      lastAskedTypeRef.current = chosen.type || 'mcq';
      const displayIdx = quizQuestionPool.findIndex((q) => q.id === chosen.id) + 1;

      const dur =
        !chosen.type || chosen.type === 'mcq' || chosen.type === 'true_false' ? 30 : 45;
      setQuizDuration(dur);
      setTimer(dur);
      setLastQuizCorrect(false);
      setCurrentQuestion(chosen);
      setCurrentQuestionNumber(displayIdx > 0 ? displayIdx : 1);
      setAskedQuestionIds(nextAskedIds);
      setQuizPhase('active');
    }, 700);
  };

  const handleAnswer = (index: number, isCorrectOverride?: boolean) => {
    if (quizPhase !== 'active') return;
    const isCorrect =
      isCorrectOverride !== undefined
        ? isCorrectOverride
        : index === currentQuestion?.correctAnswer;
    setSelectedOption(index);
    setLastQuizCorrect(isCorrect);
    setQuizPhase('result');
    if (isCorrect) {
      setScore((s) => s + 10);
    }
  };

  const handleTimeUp = () => {
    setLastQuizCorrect(false);
    setQuizPhase('result');
    setSelectedOption(-1);
  };

  const resetQuiz = () => {
    if (raffleRef.current) clearInterval(raffleRef.current);
    setQuizPhase('idle');
    setCurrentStudent(null);
    setCurrentQuestion(null);
  };

  // --- HANDLERS: STUDENTS ---

  const addStudent = () => {
    const trimmed = newStudentName.trim();
    if (!trimmed) return;
    const newStudent: Student = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: trimmed,
      gender: newStudentGender,
    };
    updateActiveClassStudents((prev) => [...prev, newStudent]);
    setNewStudentName('');
    showToast(`تمت إضافة "${trimmed}" إلى قسم ${activeClass.name}`);
  };

  const toggleStudentGender = (studentId: string) => {
    const target = students.find((s) => s.id === studentId);
    if (!target) return;
    const nextGender: 'male' | 'female' = target.gender === 'female' ? 'male' : 'female';
    updateActiveClassStudents((prev) =>
      prev.map((s) => (s.id === studentId ? { ...s, gender: nextGender } : s))
    );
    if (currentStudent?.id === studentId) {
      setCurrentStudent((prev) => (prev ? { ...prev, gender: nextGender } : prev));
    }
    showToast(`تم تعديل جنس "${target.name}" إلى ${nextGender === 'female' ? 'أنثى' : 'ذكر'}`);
  };

  const saveEditedStudent = () => {
    if (!editingStudent) return;
    const trimmedName = editingStudent.name.trim();
    if (!trimmedName) {
      showToast('الرجاء إدخال اسم التلميذ', 'error');
      return;
    }
    updateActiveClassStudents((prev) =>
      prev.map((s) =>
        s.id === editingStudent.id
          ? { ...s, name: trimmedName, gender: editingStudent.gender }
          : s
      )
    );
    if (currentStudent?.id === editingStudent.id) {
      setCurrentStudent((prev) =>
        prev ? { ...prev, name: trimmedName, gender: editingStudent.gender } : prev
      );
    }
    setEditingStudent(null);
    showToast(`تم تحديث بيانات التلميذ "${trimmedName}"`);
  };

  const removeStudent = (student: Student) => {
    setConfirmDialog({
      title: 'حذف تلميذ',
      message: `هل أنت متأكد من حذف التلميذ "${student.name}" من قسم ${activeClass.name}؟`,
      onConfirm: () => {
        updateActiveClassStudents((prev) => prev.filter((s) => s.id !== student.id));
        setConfirmDialog(null);
        showToast('تم حذف التلميذ بنجاح');
      },
    });
  };

  const handleImportStudents = ({
    students: imported,
    level,
    className,
    targetMode,
  }: {
    students: Student[];
    level: GradeLevel;
    className: string;
    targetMode: 'new_class' | 'append_current' | 'replace_current';
  }) => {
    if (targetMode === 'new_class') {
      const newGroup: ClassGroup = {
        id: `class-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        name: className,
        level,
        students: imported,
      };
      setClasses((prev) => [...prev, newGroup]);
      setActiveClassId(newGroup.id);
      setAskedStudentIds([]);
      showToast(
        `تم حفظ القسم "${className}" (${GRADE_LEVEL_LABELS[level]}) بـ ${imported.length} تلميذ`
      );
      return;
    }

    if (targetMode === 'replace_current') {
      setClasses((prev) =>
        prev.map((cls) =>
          cls.id === activeClass.id
            ? { ...cls, level, name: className || cls.name, students: imported }
            : cls
        )
      );
      setAskedStudentIds([]);
      showToast(`تم تحديث قائمة القسم بـ ${imported.length} تلميذ`);
      return;
    }

    const existingNames = new Set(activeClass.students.map((s) => s.name.trim()));
    const fresh = imported.filter((s) => !existingNames.has(s.name.trim()));
    updateActiveClassStudents((prev) => [...prev, ...fresh]);
    showToast(`تمت إضافة ${fresh.length} تلميذ جديد إلى قسم ${activeClass.name}`);
  };

  // --- HANDLERS: QUESTIONS ---

  const buildValidatedQuestion = (
    draft: Partial<Question>,
    existingId?: number
  ): Question | null => {
    const qType: QuestionType = draft.type || 'mcq';
    const qText = (draft.question || '').trim();
    if (qText.length < 2) {
      showToast('يرجى كتابة نص السؤال أولاً (حرفان على الأقل)', 'error');
      return null;
    }

    const base: Question = {
      id: existingId ?? Date.now(),
      type: qType,
      question: qText,
      options: [],
      correctAnswer: 0,
      level: draft.level || '3am',
      topic: draft.topic?.trim() || undefined,
    };

    if (qType === 'mcq') {
      const opts = (draft.options || []).map((o) => o.trim());
      if (opts.length < 4 || opts.some((o) => !o)) {
        showToast('يرجى كتابة الخيارات الأربعة كاملة', 'error');
        return null;
      }
      base.options = opts.slice(0, 4);
      base.correctAnswer = draft.correctAnswer || 0;
      return base;
    }

    if (qType === 'true_false') {
      base.options = ['صحيح', 'خطأ'];
      base.correctAnswer = draft.correctAnswer === 1 ? 1 : 0;
      return base;
    }

    if (qType === 'matching') {
      const validPairs = (draft.pairs || [])
        .map((p) => ({ left: p.left.trim(), right: p.right.trim() }))
        .filter((p) => p.left && p.right);
      if (validPairs.length < 2) {
        showToast('يرجى إدخال عبارتين مترابطتين على الأقل في سؤال الربط', 'error');
        return null;
      }
      base.pairs = validPairs.slice(0, 6);
      return base;
    }

    if (qType === 'drag_fill') {
      const template = (draft.fillTemplate || '').trim();
      const blankCount = Math.max(0, template.split('___').length - 1);
      const correctToks = (draft.correctTokens || []).map((t) => t.trim()).filter(Boolean);
      const distractorToks = (draft.distractorTokens || []).map((t) => t.trim()).filter(Boolean);
      if (blankCount === 0) {
        showToast('يرجى وضع فراغ واحد على الأقل باستخدام ___ داخل العبارة', 'error');
        return null;
      }
      if (correctToks.length !== blankCount) {
        showToast(
          `عدد الكلمات الصحيحة (${correctToks.length}) يجب أن يطابق عدد الفراغات ___ (${blankCount})`,
          'error'
        );
        return null;
      }
      base.fillTemplate = template;
      base.correctTokens = correctToks.slice(0, 10);
      base.distractorTokens = distractorToks.slice(0, 10);
      return base;
    }

    if (qType === 'classify') {
      const cats = (draft.categories || []).map((c) => c.trim()).filter(Boolean).slice(0, 4);
      if (cats.length < 2) {
        showToast('يرجى إدخال اسمين على الأقل لصناديق التصنيف', 'error');
        return null;
      }
      const items = (draft.classifyItems || [])
        .map((it) => ({
          text: (it?.text || '').trim(),
          categoryIndex: Math.min(cats.length - 1, Math.max(0, Number(it?.categoryIndex) || 0)),
        }))
        .filter((it) => it.text)
        .slice(0, 12);
      if (items.length < 2) {
        showToast('يرجى إدخال بطاقتين على الأقل للتصنيف', 'error');
        return null;
      }
      base.categories = cats;
      base.classifyItems = items;
      return base;
    }

    if (qType === 'ordering') {
      const steps = (draft.orderItems || []).map((s) => s.trim()).filter(Boolean).slice(0, 8);
      if (steps.length < 2) {
        showToast('يرجى إدخال خطوتين أو قيمتين على الأقل للترتيب', 'error');
        return null;
      }
      base.orderItems = steps;
      if (draft.orderDirectionLabel?.trim()) {
        base.orderDirectionLabel = draft.orderDirectionLabel.trim().slice(0, 120);
      }
      return base;
    }

    if (qType === 'find_error') {
      const segs = (draft.errorSegments || []).map((s) => s.trim()).filter(Boolean).slice(0, 12);
      const fixes = (draft.correctionOptions || []).map((s) => s.trim()).filter(Boolean).slice(0, 4);
      if (segs.length < 2) {
        showToast('يرجى إدخال جزأين على الأقل في العبارة أو المعادلة', 'error');
        return null;
      }
      if (fixes.length < 2) {
        showToast('يرجى إدخال خيارين للتصحيح على الأقل', 'error');
        return null;
      }
      base.errorSegments = segs;
      base.errorIndex = Math.min(segs.length - 1, Math.max(0, Number(draft.errorIndex) || 0));
      base.correctionOptions = fixes;
      base.correctCorrectionIndex = Math.min(
        fixes.length - 1,
        Math.max(0, Number(draft.correctCorrectionIndex) || 0)
      );
      base.ltrTokens = draft.ltrTokens === true;
      return base;
    }

    // drag_word
    const correctToks = (draft.correctTokens || []).map((t) => t.trim()).filter(Boolean);
    const distractorToks = (draft.distractorTokens || []).map((t) => t.trim()).filter(Boolean);
    if (correctToks.length === 0) {
      showToast('يرجى إدخال كلمة أو حرف صحيح واحد على الأقل للسحب', 'error');
      return null;
    }
    base.correctTokens = correctToks.slice(0, 10);
    base.distractorTokens = distractorToks.slice(0, 10);
    base.ordered = draft.ordered !== false;
    base.ltrTokens = draft.ltrTokens === true;
    return base;
  };

  const addQuestion = () => {
    const created = buildValidatedQuestion(newQuestion);
    if (!created) return;

    setQuestions((prev) => [created, ...prev]);
    setNewQuestion({
      type: newQuestion.type || 'mcq',
      options: ['', '', '', ''],
      correctAnswer: 0,
      question: '',
      level: newQuestion.level || '3am',
      topic: newQuestion.topic || '',
      pairs: [
        { left: '', right: '' },
        { left: '', right: '' },
        { left: '', right: '' },
      ],
      fillTemplate: '',
      correctTokens: [],
      distractorTokens: [],
      ordered: true,
      ltrTokens: false,
      categories: ['المجموعة الأولى', 'المجموعة الثانية'],
      classifyItems: [
        { text: '', categoryIndex: 0 },
        { text: '', categoryIndex: 1 },
        { text: '', categoryIndex: 0 },
        { text: '', categoryIndex: 1 },
      ],
      orderItems: ['', '', ''],
      orderDirectionLabel: '',
      errorSegments: ['', '', '', ''],
      errorIndex: 0,
      correctionOptions: ['', '', ''],
      correctCorrectionIndex: 0,
    });
    showToast('تم حفظ السؤال في البنك');
  };

  const deleteQuestion = (id: number) => {
    setConfirmDialog({
      title: 'حذف سؤال',
      message: 'هل أنت متأكد من حذف هذا السؤال من بنك الأسئلة؟',
      onConfirm: () => {
        setQuestions((prev) => prev.filter((q) => q.id !== id));
        setConfirmDialog(null);
        showToast('تم حذف السؤال');
      },
    });
  };

  const saveEditedQuestion = () => {
    if (!editingQuestion) return;
    const updated = buildValidatedQuestion(editingQuestion, editingQuestion.id);
    if (!updated) return;

    setQuestions((prev) => prev.map((q) => (q.id === updated.id ? updated : q)));
    if (currentQuestion?.id === updated.id) {
      setCurrentQuestion(updated);
    }
    setEditingQuestion(null);
    showToast('تم تعديل السؤال بنجاح');
  };

  const handleImportQuestions = (
    imported: Question[],
    mode: 'append' | 'replace',
    level: GradeLevel
  ) => {
    const typeSummary = (Object.keys(QUESTION_TYPE_LABELS) as QuestionType[])
      .map((t) => {
        const count = imported.filter((q) => (q.type || 'mcq') === t).length;
        return count > 0 ? `${QUESTION_TYPE_LABELS[t]}: ${count}` : null;
      })
      .filter(Boolean)
      .join(' • ');

    if (mode === 'replace') {
      setQuestions(imported);
      showToast(
        `تم استبدال بنك الأسئلة بـ ${imported.length} سؤال مصنف آلياً (${typeSummary || GRADE_LEVEL_LABELS[level]})`
      );
    } else {
      setQuestions((prev) => {
        const usedIds = new Set(prev.map((q) => q.id));
        let fallbackSeq = Date.now();
        const deduped = imported.map((q) => {
          let nextId = q.id;
          while (usedIds.has(nextId)) {
            fallbackSeq += 1;
            nextId = fallbackSeq;
          }
          usedIds.add(nextId);
          return nextId === q.id ? q : { ...q, id: nextId };
        });
        return [...deduped, ...prev];
      });
      showToast(
        `تم استيراد وتصنيف ${imported.length} سؤال (${typeSummary || GRADE_LEVEL_LABELS[level]})`
      );
    }
  };

  const handleSyncBuiltInQuestions = async () => {
    try {
      const seedList = seedQuestionsRef.current || (await loadSeedQuestions());
      seedQuestionsRef.current = seedList;
      const existingTexts = new Set(questions.map((q) => String(q?.question || '').trim()));
      const existingIds = new Set(questions.map((q) => Number(q?.id)));
      const additions = seedList.filter(
        (q) => !existingTexts.has(q.question.trim()) && !existingIds.has(q.id)
      );
      try {
        localStorage.setItem('app_questions_seed', QUESTIONS_SEED_VERSION);
      } catch {
        // ignore storage errors
      }
      if (additions.length === 0) {
        showToast('جميع أسئلة المنهاج والأنماط التفاعلية مضافة بالفعل في البنك.');
        return;
      }
      setQuestions((prev) => [...additions, ...prev]);
      showToast(`تمت إضافة ${additions.length} سؤالاً جديداً من أسئلة المنهاج إلى البنك`);
    } catch {
      showToast('تعذر تحميل أسئلة المنهاج، يرجى المحاولة مرة أخرى.', 'error');
    }
  };

  // --- HANDLERS: SERVER-SIDE GEMINI RIDDLE ---

  const generateRiddle = async () => {
    setIsRiddleLoading(true);
    setRiddleData(null);
    setRiddleError('');
    setShowRiddleAnswer(false);

    try {
      const levelPool = questions.filter((q) => q.level === activeClass.level);
      const sourcePool = levelPool.length > 0 ? levelPool : questions;
      const topics = sourcePool.map((q) => q.question).slice(0, 5);

      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (auth.currentUser) {
        const token = await auth.currentUser.getIdToken();
        headers.Authorization = `Bearer ${token}`;
      }

      const response = await fetch('/api/riddle', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          topics,
          levelLabel: GRADE_LEVEL_LABELS[activeClass.level],
        }),
      });

      const data = (await response.json()) as {
        question?: string;
        answer?: string;
        error?: string;
      };

      if (!response.ok || !data.question || !data.answer) {
        throw new Error(data.error || 'تعذر الاتصال بالذكاء الاصطناعي');
      }

      setRiddleData({ question: data.question, answer: data.answer });
    } catch (error) {
      console.error(error);
      setRiddleError(
        error instanceof Error ? error.message : 'تعذر الاتصال بخدمة الذكاء الاصطناعي.'
      );
    } finally {
      setIsRiddleLoading(false);
    }
  };

  // --- RENDER HELPERS ---

  const handleQuickJoinRoom = (e: React.FormEvent) => {
    e.preventDefault();
    const extractedExam = extractExamCodeFromUrl(
      quickRoomCode.includes('?') ? quickRoomCode.slice(quickRoomCode.indexOf('?')) : '',
      '',
      quickRoomCode
    );
    const cleaned =
      extractedExam ||
      extractSessionCodeFromUrl(
        quickRoomCode.includes('?') ? quickRoomCode.slice(quickRoomCode.indexOf('?')) : '',
        '',
        quickRoomCode
      ) ||
      quickRoomCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');

    if (cleaned.length < 4) {
      showToast('أدخل رمز الغرفة أو الاختبار (4 أحرف على الأقل) أو اضغط مسح QR', 'error');
      return;
    }
    if (extractedExam || cleaned.startsWith('EX')) {
      onEnterStudentView('online_exam_student', { examId: cleaned, teacherPreview: false });
      return;
    }
    onEnterStudentView('live_student', { sessionId: cleaned, teacherPreview: false });
  };

  const renderHome = () => (
    <div className="h-full min-h-0 flex justify-center w-full overflow-y-auto overflow-x-hidden custom-scrollbar py-2 px-0.5">
      <div className="my-auto grid grid-cols-1 md:grid-cols-2 gap-3.5 w-full max-w-4xl min-w-0 animate-[fade-in_0.35s]">
        {/* Material Design 3 Quick-Join Room Strip */}
        <Card className="col-span-1 md:col-span-2 p-3.5 md:p-4 bg-white dark:bg-[#171D29] border border-[#DADCE0] dark:border-[#283144]">
          <form
            onSubmit={handleQuickJoinRoom}
            className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="w-11 h-11 rounded-2xl bg-[#E8EAF6] dark:bg-[#252E52] text-[#3949AB] dark:text-[#A4B7FF] flex items-center justify-center shrink-0">
                <Smartphone size={22} />
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="text-sm md:text-base font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                  دخول التلميذ إلى غرفة التحدي مباشرة
                </h2>
                <p className="text-xs text-[#444746] dark:text-[#B6C0D2] font-medium">
                  أدخل رمز الغرفة المكتوب على السبورة أو امسح رمز QR
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <input
                type="text"
                dir="ltr"
                value={quickRoomCode}
                onChange={(e) => setQuickRoomCode(e.target.value.toUpperCase())}
                placeholder="رمز الغرفة (M4RSX6)"
                className="w-36 sm:w-44 px-3.5 py-2 rounded-[14px] bg-white dark:bg-[#171D29] border border-[#C4C7C5] dark:border-[#39445C] focus:border-[#3949AB] dark:focus:border-[#8FA4FF] focus:ring-1 focus:ring-[#3949AB] outline-none text-center font-mono text-sm font-black tracking-widest uppercase text-[#1F1F1F] dark:text-[#E6EAF2] transition-colors"
              />
              <Button type="submit" size="sm" icon={Play}>
                دخول الغرفة
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                icon={QrCode}
                onClick={() =>
                  onEnterStudentView('live_student', { sessionId: '', teacherPreview: false })
                }
              >
                مسح QR
              </Button>
            </div>
          </form>
        </Card>

        <Card
          className="col-span-1 flex flex-col items-center justify-center py-6 bg-[#3949AB] hover:bg-[#303F9F] text-white border-none md-elevation-2 hover:md-elevation-3 transition-all group cursor-pointer"
          onClick={() => setView('quiz')}
        >
          <div className="flex flex-col items-center text-center">
            <div className="w-14 h-14 rounded-2xl bg-white/15 flex items-center justify-center mb-3 group-hover:scale-105 transition-transform duration-200">
              <Play size={28} className="text-white fill-white" />
            </div>
            <h2 className="text-xl md:text-2xl font-black mb-1">ابدأ الاستجواب الفردي</h2>
            <p className="text-[#E8EAF6] text-xs md:text-sm font-medium">
              {activeClass.name} ({GRADE_LEVEL_LABELS[activeClass.level]}) · {students.length} تلميذ
            </p>
          </div>
        </Card>

        <Card
          className="col-span-1 flex flex-col items-center justify-center py-6 bg-[#00695C] hover:bg-[#00564B] text-white border-none md-elevation-2 hover:md-elevation-3 transition-all group cursor-pointer"
          onClick={() => setView('live_host')}
        >
          <div className="flex flex-col items-center text-center w-full">
            <div className="w-14 h-14 rounded-2xl bg-white/15 flex items-center justify-center mb-3 group-hover:scale-105 transition-transform duration-200">
              <QrCode size={28} className="text-white" />
            </div>
            <h2 className="text-xl md:text-2xl font-black mb-1">مسابقة جماعية (للأستاذ)</h2>
            <p className="text-[#E0F2F1] text-xs md:text-sm mb-2.5 font-medium">
              إنشاء غرفة جديدة وتوليد رمز QR ورابط الغرفة
            </p>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onEnterStudentView('live_student', { sessionId: '', teacherPreview: false });
              }}
              className="px-4 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-bold flex items-center gap-1.5 transition-colors"
            >
              <Smartphone size={14} />
              <span>دخول تلميذ برمز الجلسة</span>
            </button>
          </div>
        </Card>

        {/* Online Written Exam Card (PDF / Word + Scientific Editor + Auto PDF Submission) */}
        <Card
          className="col-span-1 md:col-span-2 bg-[#1A237E] hover:bg-[#141B66] text-white border-none md-elevation-2 hover:md-elevation-3 transition-all group cursor-pointer p-4 md:p-5"
          onClick={() => setView('online_exam_host')}
        >
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform duration-200">
                <FileText size={26} className="text-white" />
              </div>
              <div>
                <h2 className="text-lg md:text-xl font-black mb-0.5">
                  الاختبار الأونلاين (PDF / Word)
                </h2>
                <p className="text-[#DCE2FF] text-xs md:text-sm font-medium">
                  ارفع موضوع اختبار PDF أو Word مع مؤقت ومحرر علمي كامل واستلم الإجابات إلكترونياً وبصيغة PDF
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onEnterStudentView('online_exam_student', { examId: '', teacherPreview: false });
                }}
                className="px-4 py-2 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-bold flex items-center gap-1.5 transition-colors"
              >
                <Smartphone size={14} />
                <span>دخول تلميذ برمز الاختبار</span>
              </button>
            </div>
          </div>
        </Card>

        {/* Interactive Classroom Physics Challenges Hub */}
        <Card
          className="col-span-1 md:col-span-2 bg-[#B45309] hover:bg-[#92400E] text-white border-none md-elevation-2 hover:md-elevation-3 transition-all group cursor-pointer p-4 md:p-5"
          onClick={() => setView('challenges')}
        >
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform duration-200">
                <Swords size={26} className="text-white" />
              </div>
              <div>
                <h2 className="text-lg md:text-xl font-black mb-0.5">
                  التحديات التفاعلية الصفية (5 ألعاب · 8 حلبات فريقين)
                </h2>
                <p className="text-[#FEF3C7] text-xs md:text-sm font-medium">
                  مواجهة فريقين (8 حلبات) · تمرير الشعلة · من سيربح المليون · عجلة التحديات المفاجئة · موازنة المعادلات
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
              <span className="px-4 py-2 rounded-full bg-white/15 group-hover:bg-white/25 text-white text-xs font-bold flex items-center gap-1.5 transition-colors">
                <Play size={14} className="fill-white" />
                <span>دخول ساحة التحديات</span>
              </span>
            </div>
          </div>
        </Card>

        {/* Lightweight Student Companion App Card */}
        <Card className="col-span-1 md:col-span-2 bg-[#0F766E] text-white border-none md-elevation-2 p-4 md:p-5 overflow-hidden">
          <div className="flex flex-col gap-3.5">
            <div className="flex flex-wrap items-start sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3.5 min-w-0 flex-1">
                <div className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
                  <Bell size={24} className="text-white" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 mb-0.5">
                    <h2 className="text-lg md:text-xl font-black leading-snug">
                      تطبيق «تحدي الفيزياء» للتلميذ
                    </h2>
                    {isAdminSupervisor && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/20 text-white text-xs font-black whitespace-nowrap shrink-0">
                        <span className="w-2 h-2 rounded-full bg-[#4ADE80] animate-pulse shrink-0" />
                        <span>متصل الآن: {onlineStudentsCount}</span>
                      </span>
                    )}
                  </div>
                  <p className="text-[#CCFBF1] text-xs md:text-sm font-medium leading-relaxed">
                    إشعارات فورية للغرف المفتوحة، دخول بضغطة واحدة، مراقبة الحسابات المتصلة وتوزيع نسخة APK
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onEnterStudentView('student_app', { teacherPreview: true })}
                className="px-4 py-2 rounded-full bg-white text-[#0F766E] hover:bg-[#F0FDFA] text-xs font-black inline-flex items-center gap-1.5 transition-colors shadow-sm whitespace-nowrap shrink-0 self-end sm:self-center"
              >
                <Smartphone size={14} />
                <span>فتح تحدي الفيزياء</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-white/15">
              <button
                type="button"
                onClick={() => {
                  if (!firebaseUser || !firebaseUser.emailVerified) {
                    showToast('يرجى ربط حساب المشرف أولاً لعرض الحسابات المتصلة وإدارة الحظر.', 'error');
                    return;
                  }
                  setIsConnectedStudentsModalOpen(true);
                }}
                className="px-3.5 py-2 rounded-full bg-[#D1FAE5] text-[#065F46] hover:bg-[#A7F3D0] text-xs font-black inline-flex items-center gap-1.5 transition-colors shadow-sm whitespace-nowrap"
              >
                <Wifi size={14} />
                <span>الحسابات المتصلة والحظر ({onlineStudentsCount})</span>
              </button>
              <button
                type="button"
                onClick={() => setIsAppReleaseModalOpen(true)}
                className="px-3.5 py-2 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Download size={14} />
                <span>رفع وتحميل التطبيق (APK)</span>
              </button>
              <button
                type="button"
                onClick={() => setIsStudentShareModalOpen(true)}
                className="px-3.5 py-2 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <QrCode size={14} />
                <span>رابط ورمز QR</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!firebaseUser || !firebaseUser.emailVerified) {
                    showToast('يرجى ربط حساب المشرف أولاً لإرسال الإشعارات والرسائل.', 'error');
                    return;
                  }
                  setCommsDirectTarget(null);
                  setCommsInitialTab('broadcast');
                  setIsCommsModalOpen(true);
                }}
                className="px-3.5 py-2 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Megaphone size={14} />
                <span>رسائل وإشعارات</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!firebaseUser || !firebaseUser.emailVerified) {
                    showToast('يرجى ربط حساب المشرف أولاً لإنشاء استفتاء.', 'error');
                    return;
                  }
                  setCommsDirectTarget(null);
                  setCommsInitialTab('polls');
                  setIsCommsModalOpen(true);
                }}
                className="px-3.5 py-2 rounded-full bg-[#FEF3C7] text-[#78350F] hover:bg-[#FDE68A] text-xs font-black inline-flex items-center gap-1.5 transition-colors shadow-sm whitespace-nowrap"
              >
                <Vote size={14} />
                <span>استفتاء للطلبة</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!firebaseUser || !firebaseUser.emailVerified) {
                    showToast('يرجى ربط حساب المشرف أولاً لعرض صندوق الاقتراحات.', 'error');
                    return;
                  }
                  setIsSuggestionsModalOpen(true);
                }}
                className="px-3.5 py-2 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <MessageSquarePlus size={14} />
                <span>صندوق الاقتراحات</span>
              </button>
            </div>
          </div>
        </Card>

        {/* Supervisor Mobile PWA Install & Phone Share Card */}
        <Card className="col-span-1 md:col-span-2 bg-[#283593] text-white border-none md-elevation-2 p-4 md:p-5 overflow-hidden">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0 flex-1">
              <div className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
                <Smartphone size={24} className="text-white" />
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="text-lg md:text-xl font-black mb-0.5">
                  تطبيق المشرف للهاتف (لوحة الأستاذ المستقلة)
                </h2>
                <p className="text-[#DCE2FF] text-xs md:text-sm font-medium">
                  ثبّت تطبيق المشرف بأيقونة مستقلة على هاتفك لإدارة الأقسام وإطلاق التحديات والاختبارات والاطلاع على الاقتراحات بضغطة واحدة
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 self-end md:self-center">
              <PWAInstallButton
                appRole="supervisor"
                label="تثبيت على هذا الجهاز"
              />
              <button
                type="button"
                onClick={() => setIsSupervisorShareModalOpen(true)}
                className="px-3.5 py-2 rounded-full bg-white text-[#283593] hover:bg-[#EEF2FF] text-xs font-black flex items-center gap-1.5 transition-colors shadow-sm"
              >
                <QrCode size={14} />
                <span>رابط ورمز QR للهاتف</span>
              </button>
            </div>
          </div>
        </Card>

        <Card
          className="hover:border-[#3949AB]/40 transition-all cursor-pointer group p-4"
          onClick={() => setView('students')}
        >
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-[#E8EAF6] dark:bg-[#252E52] text-[#3949AB] dark:text-[#A4B7FF] group-hover:bg-[#3949AB] group-hover:text-white flex items-center justify-center transition-colors shrink-0">
              <Users size={24} />
            </div>
            <div>
              <h3 className="text-lg font-bold text-[#1F1F1F] dark:text-[#E6EAF2]">الأقسام والتلاميذ</h3>
              <p className="text-[#444746] dark:text-[#B6C0D2] text-xs md:text-sm font-medium">
                {classes.length} أقسام محفوظة · {totalStudentsCount} تلميذ
              </p>
            </div>
          </div>
        </Card>

        <Card
          className="hover:border-[#E65100]/40 transition-all cursor-pointer group p-4"
          onClick={() => setView('questions')}
        >
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-[#FFF3E0] dark:bg-[#332412] text-[#E65100] dark:text-[#FFB74D] group-hover:bg-[#E65100] group-hover:text-white flex items-center justify-center transition-colors shrink-0">
              <Edit3 size={24} />
            </div>
            <div>
              <h3 className="text-lg font-bold text-[#1F1F1F] dark:text-[#E6EAF2]">بنك الأسئلة</h3>
              <p className="text-[#444746] dark:text-[#B6C0D2] text-xs md:text-sm font-medium">{questions.length} سؤال متاح</p>
            </div>
          </div>
        </Card>

        <Card
          className="col-span-1 md:col-span-2 bg-[#EEF2FF]/80 dark:bg-[#19213B] border border-[#C5CAE9] dark:border-[#323E66] hover:border-[#3949AB]/60 cursor-pointer transition-all p-4"
          onClick={() => setView('analytics')}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-[#3949AB] text-white flex items-center justify-center shrink-0">
                <BarChart3 size={24} />
              </div>
              <div>
                <h3 className="text-lg font-bold text-[#1F1F1F] dark:text-[#E6EAF2]">
                  لوحة الإحصائيات والتحليلات التفصيلية
                </h3>
                <p className="text-[#444746] dark:text-[#B6C0D2] text-xs md:text-sm font-medium">
                  تحليل الأقسام، تغطية بنك الأسئلة، نتائج المسابقات المباشرة وتوزيع علامات الاختبارات الأونلاين
                </p>
              </div>
            </div>
            <ChevronRight className="text-[#3949AB] dark:text-[#A4B7FF] shrink-0" />
          </div>
        </Card>

        <Card
          className="col-span-1 md:col-span-2 bg-[#EDE7F6]/70 border border-[#D1C4E9] dark:border-[#4B3675] hover:border-[#5E35B1]/40 cursor-pointer transition-all p-4"
          onClick={() => {
            setView('riddle');
            generateRiddle();
          }}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <div className="w-11 h-11 rounded-2xl bg-[#5E35B1] text-white flex items-center justify-center shrink-0">
                <Brain size={24} />
              </div>
              <div>
                <h3 className="text-lg font-bold text-[#1F1F1F] dark:text-[#E6EAF2] flex items-center gap-2">
                  تحدي الذكاء الاصطناعي
                  <Sparkles size={16} className="text-[#E65100] dark:text-[#FFB74D]" />
                </h3>
                <p className="text-[#444746] dark:text-[#B6C0D2] text-xs md:text-sm font-medium">
                  لغز فيزيائي تفاعلي مخصص لمستوى {GRADE_LEVEL_LABELS[activeClass.level]}
                </p>
              </div>
            </div>
            <ChevronRight className="text-[#5E35B1] dark:text-[#CE93D8]" />
          </div>
        </Card>
      </div>
    </div>
  );

  const renderQuiz = () => (
    <div className="h-full min-h-0 w-full flex flex-col gap-3">
      <TimeUrgencyGlow
        level={getTimeUrgencyLevel(timer, 30, {
          active: quizPhase === 'active' && selectedOption === null,
          warningAt: 10,
          criticalAt: 5,
          finalAt: 3,
        })}
      />
      <div className="shrink-0 flex flex-wrap justify-between items-center gap-2 bg-white dark:bg-[#171D29] px-4 py-2.5 rounded-[20px] border border-[#E0E2EC] dark:border-[#2C3548] md-elevation-1">
        <Button
          variant="ghost"
          size="sm"
          icon={Home}
          onClick={() => {
            resetQuiz();
            setView('home');
          }}
        >
          الرئيسية
        </Button>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={activeClass.id}
            disabled={quizPhase === 'picking_student' || quizPhase === 'active'}
            onChange={(e) => {
              setActiveClassId(e.target.value);
              setAskedStudentIds([]);
              resetQuiz();
            }}
            className="text-xs md:text-sm font-bold bg-[#F8FAFD] dark:bg-[#131924] border border-[#C4C7C5] dark:border-[#39445C] focus:border-[#3949AB] dark:focus:border-[#8FA4FF] rounded-[12px] px-3 py-1.5 text-[#1F1F1F] dark:text-[#E6EAF2] outline-none"
          >
            {classes.map((cls) => (
              <option key={cls.id} value={cls.id}>
                {cls.name} — {GRADE_LEVEL_LABELS[cls.level]} ({cls.students.length})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setFilterQuizByLevel((v) => !v)}
            className={`text-xs font-bold px-3 py-1.5 rounded-full border transition-colors ${
              filterQuizByLevel
                ? 'bg-[#E8EAF6] dark:bg-[#252E52] text-[#1A237E] dark:text-[#DCE2FF] border-[#3949AB]/30'
                : 'bg-[#F8FAFD] dark:bg-[#131924] text-[#444746] dark:text-[#B6C0D2] border-[#DADCE0] dark:border-[#283144]'
            }`}
            title="تصفية الأسئلة حسب مستوى القسم"
          >
            {filterQuizByLevel
              ? `أسئلة ${GRADE_LEVEL_LABELS[activeClass.level]} (${levelFilteredQuizPool.length})`
              : `كل الأسئلة (${questions.length})`}
          </button>

          {quizPhase !== 'idle' && (
            <button
              type="button"
              disabled={quizPhase === 'picking_student' || quizPhase === 'picking_question'}
              onClick={resetQuiz}
              className="text-xs font-bold px-3 py-1.5 rounded-full border bg-[#FFF3E0] dark:bg-[#332412] text-[#7A3800] dark:text-[#FFCC80] border-[#E65100]/30 hover:bg-[#FFE0B2] dark:hover:bg-[#422E17] transition-colors disabled:opacity-50"
              title="العودة لاختيار أنماط الأسئلة"
            >
              {selectedQuizTypes.length === ALL_QUESTION_TYPES.length
                ? 'الأنماط: الكل'
                : selectedQuizTypes.length === 1
                ? `النمط: ${QUESTION_TYPE_LABELS[selectedQuizTypes[0]]}`
                : `الأنماط: ${selectedQuizTypes.length}/${ALL_QUESTION_TYPES.length}`}
            </button>
          )}

          <button
            type="button"
            disabled={quizPhase === 'picking_student'}
            onClick={() => {
              setParticipantSearch('');
              setIsParticipantModalOpen(true);
            }}
            className="text-xs font-bold px-3 py-1.5 rounded-full border bg-[#E8EAF6] dark:bg-[#252E52] text-[#1A237E] dark:text-[#DCE2FF] border-[#3949AB]/25 hover:bg-[#DCE2F7] dark:hover:bg-[#2F3B68] transition-colors flex items-center gap-1.5 disabled:opacity-50"
          >
            <UserCheck size={14} />
            <span>
              المشاركون ({participatingStudents.length}/{students.length})
            </span>
          </button>

          <Badge color="indigo">النقاط: {score}</Badge>
          <Badge color={timer < 10 ? 'red' : 'slate'}>
            <div className="flex items-center gap-1.5">
              <Timer size={14} /> {timer}s
            </div>
          </Badge>
        </div>
      </div>

      <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-3 md:grid-rows-1 gap-3 md:gap-4 overflow-y-auto md:overflow-hidden">
        {/* Student Column */}
        <div className="md:col-span-1 md:h-full min-h-0">
          <Card
            className={`h-full flex flex-col items-center justify-center text-center p-4 transition-all duration-300 ${
              quizPhase === 'picking_student' ? 'scale-[1.02] border-[#3949AB] md-elevation-3' : ''
            }`}
          >
            <div
              className={`rounded-full mb-3 flex items-center justify-center transition-colors ${
                currentStudent
                  ? currentStudent.gender === 'female'
                    ? 'p-2.5 bg-[#FCE4EC] dark:bg-[#3B1829] ring-4 ring-[#FCE4EC]/50'
                    : 'p-2.5 bg-[#E8EAF6] dark:bg-[#252E52] ring-4 ring-[#E8EAF6]/60'
                  : 'p-4 md:p-5 bg-[#EEF2FA] dark:bg-[#1E2534] text-[#747775] dark:text-[#8F99AD]'
              }`}
            >
              {currentStudent ? (
                <StudentGenderAvatar gender={currentStudent.gender} size={64} />
              ) : (
                <User size={48} />
              )}
            </div>
            {currentStudent ? (
              <div className="animate-pop-success space-y-1.5">
                <h3 className="text-xl md:text-2xl font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                  {currentStudent.name}
                </h3>
                <Badge color="indigo">
                  {activeClass.name} · {GRADE_LEVEL_LABELS[activeClass.level]}
                </Badge>
              </div>
            ) : (
              <div className="space-y-1">
                <p className="text-[#1F1F1F] dark:text-[#E6EAF2] font-bold">{activeClass.name}</p>
                <p className="text-[#444746] dark:text-[#B6C0D2] text-sm">في انتظار اختيار التلميذ...</p>
              </div>
            )}

            {quizPhase === 'idle' && (
              <div className="w-full space-y-2 mt-5">
                <Button onClick={startQuizRound} fullWidth icon={Play}>
                  سحب عشوائي
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  fullWidth
                  icon={UserCheck}
                  onClick={() => {
                    setParticipantSearch('');
                    setIsParticipantModalOpen(true);
                  }}
                >
                  تحديد المشاركين ({participatingStudents.length}/{students.length})
                </Button>
              </div>
            )}
          </Card>
        </div>

        {/* Question Column */}
        <div className="md:col-span-2 md:h-full min-h-[340px] md:min-h-0">
          {quizPhase === 'idle' || quizPhase === 'picking_student' ? (
            <Card className="h-full flex flex-col justify-between bg-[#F8FAFD] dark:bg-[#131924] border border-[#DADCE0] dark:border-[#2C3548] p-4 md:p-5 overflow-y-auto custom-scroll">
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-[#E0E2EC] dark:border-[#2C3548]">
                  <div>
                    <h3 className="text-base md:text-lg font-black text-[#1F1F1F] dark:text-[#E6EAF2] flex items-center gap-2">
                      <HelpCircle size={20} className="text-[#3949AB] dark:text-[#A4B7FF] shrink-0" />
                      <span>اختيار نمط الأسئلة قبل الاستجواب</span>
                    </h3>
                    <p className="text-xs md:text-sm text-[#444746] dark:text-[#B6C0D2] mt-0.5">
                      اختر نمطاً واحداً أو عدة أنماط للأسئلة، ثم اضغط «سحب عشوائي» لبدء الاستجواب
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={quizPhase === 'picking_student'}
                      onClick={() => setSelectedQuizTypes([...ALL_QUESTION_TYPES])}
                      className={`text-xs font-bold px-3 py-1.5 rounded-full border transition-colors disabled:opacity-50 ${
                        selectedQuizTypes.length === ALL_QUESTION_TYPES.length
                          ? 'bg-[#3949AB] text-white border-[#3949AB]'
                          : 'bg-white dark:bg-[#171D29] text-[#1A237E] dark:text-[#DCE2FF] border-[#3949AB]/30 hover:bg-[#E8EAF6] dark:hover:bg-[#252E52]'
                      }`}
                    >
                      جميع الأنماط
                    </button>
                    <button
                      type="button"
                      disabled={quizPhase === 'picking_student' || selectedQuizTypes.length === 0}
                      onClick={() => setSelectedQuizTypes([])}
                      className="text-xs font-bold px-3 py-1.5 rounded-full border bg-white dark:bg-[#171D29] text-[#444746] dark:text-[#B6C0D2] border-[#DADCE0] dark:border-[#39445C] hover:bg-[#EEF2FA] dark:hover:bg-[#1E2534] transition-colors disabled:opacity-45"
                    >
                      إلغاء الكل
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {ALL_QUESTION_TYPES.map((typeKey) => {
                    const count = quizTypeCounts[typeKey] || 0;
                    const isSelected = selectedQuizTypes.includes(typeKey);
                    const isEmpty = count === 0;
                    return (
                      <div
                        key={typeKey}
                        className={`rounded-2xl border p-2.5 transition-all flex flex-col justify-between gap-2 ${
                          isEmpty
                            ? 'bg-[#EEF2FA]/50 dark:bg-[#171D29]/40 border-[#E0E2EC] dark:border-[#252E40] opacity-55'
                            : isSelected
                            ? 'bg-[#E8EAF6] dark:bg-[#252E52] border-[#3949AB] dark:border-[#8FA4FF] md-elevation-1'
                            : 'bg-white dark:bg-[#171D29] border-[#DADCE0] dark:border-[#2C3548] hover:border-[#3949AB]/50'
                        }`}
                      >
                        <button
                          type="button"
                          disabled={quizPhase === 'picking_student' || isEmpty}
                          onClick={() => toggleQuizType(typeKey)}
                          className="w-full text-right flex items-start justify-between gap-1.5 disabled:cursor-not-allowed"
                        >
                          <span
                            className={`text-xs md:text-sm font-bold leading-snug ${
                              isSelected && !isEmpty
                                ? 'text-[#1A237E] dark:text-[#DCE2FF]'
                                : 'text-[#1F1F1F] dark:text-[#E6EAF2]'
                            }`}
                          >
                            {QUESTION_TYPE_LABELS[typeKey]}
                          </span>
                          <span
                            className={`shrink-0 mt-0.5 ${
                              isSelected && !isEmpty
                                ? 'text-[#3949AB] dark:text-[#A4B7FF]'
                                : 'text-[#747775] dark:text-[#8F99AD]'
                            }`}
                          >
                            {isSelected && !isEmpty ? (
                              <CheckSquare size={17} />
                            ) : (
                              <Square size={17} />
                            )}
                          </span>
                        </button>

                        <div className="flex items-center justify-between gap-1 pt-1 border-t border-black/5 dark:border-white/5">
                          <span
                            className={`text-[11px] font-extrabold ${
                              isEmpty
                                ? 'text-[#747775] dark:text-[#8F99AD]'
                                : isSelected
                                ? 'text-[#3949AB] dark:text-[#A4B7FF]'
                                : 'text-[#444746] dark:text-[#B6C0D2]'
                            }`}
                          >
                            {count} سؤال
                          </span>
                          {!isEmpty && (
                            <button
                              type="button"
                              disabled={quizPhase === 'picking_student'}
                              onClick={() => selectOnlyQuizType(typeKey)}
                              className={`text-[11px] font-bold px-2 py-0.5 rounded-full transition-colors disabled:opacity-50 ${
                                selectedQuizTypes.length === 1 && selectedQuizTypes[0] === typeKey
                                  ? 'bg-[#3949AB] text-white'
                                  : 'bg-white/80 dark:bg-[#131924] text-[#3949AB] dark:text-[#A4B7FF] hover:bg-[#3949AB] hover:text-white'
                              }`}
                              title={`اختيار نمط ${QUESTION_TYPE_LABELS[typeKey]} فقط`}
                            >
                              فقط
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-[#E0E2EC] dark:border-[#2C3548] flex flex-wrap items-center justify-between gap-2">
                {quizQuestionPool.length > 0 ? (
                  <p className="text-xs md:text-sm text-[#444746] dark:text-[#B6C0D2] font-medium">
                    <span className="font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                      {quizQuestionPool.length} سؤال جاهز
                    </span>{' '}
                    {filterQuizByLevel ? `لمستوى ${GRADE_LEVEL_LABELS[activeClass.level]}` : 'من جميع المستويات'} ·{' '}
                    <span className="text-[#006C4C] dark:text-[#6EE7B7] font-bold">
                      {unseenQuizQuestionCount} لم يظهر بعد
                    </span>
                  </p>
                ) : (
                  <p className="text-xs md:text-sm font-bold text-[#BA1A1A] dark:text-[#FFB4AB] flex items-center gap-1.5">
                    <AlertTriangle size={15} className="shrink-0" />
                    <span>اختر نمطاً واحداً على الأقل يحتوي على أسئلة للبدء</span>
                  </p>
                )}

                {quizQuestionPool.length > 0 && unseenQuizQuestionCount < quizQuestionPool.length && (
                  <button
                    type="button"
                    disabled={quizPhase === 'picking_student'}
                    onClick={() => {
                      const poolIds = new Set(quizQuestionPool.map((q) => q.id));
                      setAskedQuestionIds((prev) => prev.filter((id) => !poolIds.has(id)));
                      lastAskedTypeRef.current = null;
                      showToast('تم تصفير سجل الأسئلة المعروضة للأنماط المختارة');
                    }}
                    className="text-xs font-bold text-[#1A237E] dark:text-[#DCE2FF] bg-[#E8EAF6] dark:bg-[#252E52] hover:bg-[#DCE2F7] dark:hover:bg-[#2F3B68] px-3.5 py-1.5 rounded-full border border-[#3949AB]/25 transition-colors disabled:opacity-50"
                  >
                    بدء دورة أسئلة جديدة ({quizQuestionPool.length})
                  </button>
                )}
              </div>
            </Card>
          ) : quizPhase === 'picking_question' ? (
            <Card className="h-full flex items-center justify-center p-4">
              <div className="animate-spin text-[#3949AB] dark:text-[#A4B7FF]">
                <RotateCcw size={44} />
              </div>
            </Card>
          ) : currentQuestion ? (
            <Card className="h-full flex flex-col justify-between relative overflow-hidden p-5">
              <div className="absolute top-0 left-0 right-0 h-1.5 bg-[#E0E2EC] dark:bg-[#252E40]">
                <div
                  className="h-full bg-[#3949AB] transition-all duration-1000 ease-linear"
                  style={{ width: `${(timer / Math.max(1, quizDuration)) * 100}%` }}
                />
              </div>

              <div className="flex-1 min-h-0 flex flex-col justify-between mt-3">
                <div className="shrink-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[#3949AB] dark:text-[#A4B7FF] font-bold text-xs md:text-sm tracking-wider">
                      السؤال رقم {currentQuestionNumber}
                    </span>
                    <QuestionTypeBadge type={currentQuestion.type} />
                    {currentQuestion.topic && (
                      <Badge color="slate">{currentQuestion.topic}</Badge>
                    )}
                  </div>
                  <h2 className="text-lg md:text-2xl font-bold text-[#1F1F1F] dark:text-[#E6EAF2] mt-2 mb-3 leading-snug">
                    {currentQuestion.question}
                  </h2>
                </div>

                <QuestionInteractive
                  key={currentQuestion.id}
                  question={currentQuestion}
                  isAnswered={quizPhase === 'result'}
                  selectedOption={selectedOption}
                  onSubmitAnswer={handleAnswer}
                />
              </div>

              {quizPhase === 'result' && (() => {
                const isCorrectAnswer = lastQuizCorrect;
                const isTimeout = selectedOption === -1;
                return (
                  <div className="shrink-0 mt-3 pt-3 border-t border-[#E0E2EC] dark:border-[#2C3548] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 animate-pop-success">
                    <div
                      className={`flex items-center gap-3 px-4 py-2.5 rounded-2xl border ${
                        isCorrectAnswer
                          ? 'bg-[#E6F4EA] dark:bg-[#0F2E24] border-[#A8DAB5] dark:border-[#1E5641] text-[#00553B] dark:text-[#86EFAC]'
                          : 'bg-[#FFDAD6] dark:bg-[#3B171B] border-[#F2B8B5] dark:border-[#692B31] text-[#8C1D18] dark:text-[#FFB4AB]'
                      }`}
                    >
                      <span
                        className="text-3xl leading-none select-none"
                        role="img"
                        aria-label={isCorrectAnswer ? 'مبتسم' : 'حزين'}
                      >
                        {isCorrectAnswer ? '😊' : '😔'}
                      </span>
                      <div>
                        <p className="text-base font-black">
                          {isCorrectAnswer
                            ? 'أحسنت!'
                            : isTimeout
                            ? 'انتهى الوقت! راجع دروسك'
                            : 'راجع دروسك'}
                        </p>
                        <p className="text-xs font-bold opacity-85">
                          {isCorrectAnswer
                            ? 'إجابة صحيحة (+10 نقاط)'
                            : isTimeout
                            ? 'حاول التركيز في السؤال القادم'
                            : 'إجابة خاطئة'}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button variant="secondary" size="sm" onClick={resetQuiz}>
                        تغيير نمط الأسئلة
                      </Button>
                      <Button onClick={startQuizRound} icon={ArrowRight}>
                        السؤال التالي
                      </Button>
                    </div>
                  </div>
                );
              })()}
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );

  const renderStudents = () => (
    <div className="h-full min-h-0 w-full flex flex-col gap-3 animate-[fade-in_0.3s]">
      <div className="shrink-0 flex flex-wrap justify-between items-center gap-2">
        <h2 className="text-xl md:text-2xl font-bold text-[#1F1F1F] dark:text-[#E6EAF2] flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-2xl bg-[#E8EAF6] dark:bg-[#252E52] text-[#3949AB] dark:text-[#A4B7FF] flex items-center justify-center">
            <Users size={20} />
          </div>
          إدارة الأقسام والتلاميذ
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            icon={FolderPlus}
            onClick={() => setIsNewClassFormOpen(true)}
          >
            إضافة قسم جديد
          </Button>
          {classes.length > 0 && activeClass.id && (
            <>
              <Button
                variant="secondary"
                size="sm"
                icon={Pencil}
                onClick={() => setEditingClass({ ...activeClass })}
              >
                تعديل القسم
              </Button>
              <Button
                variant="danger"
                size="sm"
                icon={Trash2}
                onClick={() => handleDeleteClass(activeClass)}
              >
                حذف القسم
              </Button>
            </>
          )}
          <Button variant="ghost" size="sm" onClick={() => setView('home')}>
            عودة
          </Button>
        </div>
      </div>

      {/* Saved Classes Selector Bar */}
      <Card className="shrink-0 p-3">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2]">
            الأقسام المحفوظة ({classes.length})
          </span>
          <span className="text-[11px] text-[#747775] dark:text-[#8F99AD]">اضغط على أي قسم لعرض أو تعديل تلاميذه</span>
        </div>
        {classes.length === 0 ? (
          <div className="text-center py-4 text-[#747775] dark:text-[#8F99AD] text-sm bg-[#F8FAFD] dark:bg-[#131924] rounded-2xl border border-dashed border-[#C4C7C5] dark:border-[#39445C]">
            لا توجد أقسام محفوظة حالياً — اضغط على «إضافة قسم جديد» أو «استيراد قائمة» لإنشاء قسم.
          </div>
        ) : (
          <div className="flex gap-2 overflow-x-auto custom-scroll pb-1">
            {classes.map((cls) => {
              const isActive = cls.id === activeClass.id;
              return (
                <div
                  key={cls.id}
                  onClick={() => {
                    setActiveClassId(cls.id);
                    setAskedStudentIds([]);
                  }}
                  className={`shrink-0 group flex items-center gap-2 px-3.5 py-2 rounded-2xl border cursor-pointer transition-all ${
                    isActive
                      ? 'bg-[#3949AB] text-white border-[#3949AB] md-elevation-1'
                      : 'bg-[#F8FAFD] dark:bg-[#131924] text-[#1F1F1F] dark:text-[#E6EAF2] border-[#DADCE0] dark:border-[#283144] hover:border-[#3949AB]/40 hover:bg-white dark:hover:bg-[#1E2534]'
                  }`}
                >
                  <div className="flex flex-col">
                    <span className="font-bold text-sm leading-tight">{cls.name}</span>
                    <span
                      className={`text-[11px] font-semibold ${
                        isActive ? 'text-[#E8EAF6]' : 'text-[#747775] dark:text-[#8F99AD]'
                      }`}
                    >
                      {GRADE_LEVEL_LABELS[cls.level]} · {cls.students.length}
                    </span>
                  </div>
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingClass({ ...cls });
                      }}
                      className={`p-1 rounded-full transition-colors ${
                        isActive
                          ? 'text-[#E8EAF6] hover:text-white hover:bg-white/20'
                          : 'text-[#747775] dark:text-[#8F99AD] hover:text-[#3949AB] dark:hover:text-[#A4B7FF] hover:bg-[#E8EAF6] dark:hover:bg-[#2F3B68]'
                      }`}
                      title="تعديل القسم"
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteClass(cls);
                      }}
                      className={`p-1 rounded-full transition-colors ${
                        isActive
                          ? 'text-[#E8EAF6] hover:text-white hover:bg-white/20'
                          : 'text-[#747775] dark:text-[#8F99AD] hover:text-[#BA1A1A] dark:hover:text-[#FF8A80] hover:bg-[#FFDAD6] dark:hover:bg-[#4F2026]'
                      }`}
                      title="حذف القسم"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-3 md:grid-rows-1 gap-3 md:gap-4 overflow-y-auto md:overflow-hidden">
        <Card className="md:col-span-1 md:h-full overflow-y-auto custom-scroll p-4 flex flex-col justify-between">
          <div>
            <h3 className="font-bold text-base text-[#1F1F1F] dark:text-[#E6EAF2] mb-3">إضافة تلميذ إلى {activeClass.name}</h3>
            <div className="space-y-2.5">
              <Input
                placeholder="اسم التلميذ واللقب"
                value={newStudentName}
                onChange={(e) => setNewStudentName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') addStudent();
                }}
                style={{ padding: '0.55rem 0.9rem' }}
              />
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setNewStudentGender('male')}
                  className={`py-2 rounded-full text-xs font-bold border transition-all ${
                    newStudentGender === 'male'
                      ? 'bg-[#E8EAF6] dark:bg-[#252E52] border-[#3949AB] text-[#1A237E] dark:text-[#DCE2FF]'
                      : 'bg-[#F8FAFD] dark:bg-[#131924] border-[#DADCE0] dark:border-[#283144] text-[#444746] dark:text-[#B6C0D2]'
                  }`}
                >
                  ذكر
                </button>
                <button
                  type="button"
                  onClick={() => setNewStudentGender('female')}
                  className={`py-2 rounded-full text-xs font-bold border transition-all ${
                    newStudentGender === 'female'
                      ? 'bg-[#FCE4EC] dark:bg-[#3B1829] border-[#AD1457] text-[#880E4F] dark:text-[#F8BBD0]'
                      : 'bg-[#F8FAFD] dark:bg-[#131924] border-[#DADCE0] dark:border-[#283144] text-[#444746] dark:text-[#B6C0D2]'
                  }`}
                >
                  أنثى
                </button>
              </div>
              <Button fullWidth size="sm" onClick={addStudent} icon={Plus}>
                إضافة للقائمة
              </Button>
            </div>
          </div>

          <div className="mt-4 pt-4 border-t border-[#E0E2EC] dark:border-[#2C3548]">
            <h4 className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2] mb-2">إجراءات سريعة</h4>
            <div className="space-y-2">
              <Button
                fullWidth
                size="sm"
                variant="secondary"
                icon={Upload}
                onClick={() => setIsStudentImportOpen(true)}
              >
                استيراد قائمة (Excel / CSV)
              </Button>
              <Button
                fullWidth
                size="sm"
                variant="secondary"
                icon={Download}
                disabled={students.length === 0}
                onClick={() => {
                  exportStudentsToExcel(students);
                  showToast(`تم تصدير قائمة ${activeClass.name} إلى ملف Excel`);
                }}
              >
                تصدير إلى Excel
              </Button>
              <Button
                fullWidth
                size="sm"
                variant="danger"
                icon={Trash2}
                disabled={students.length === 0}
                onClick={() =>
                  setConfirmDialog({
                    title: 'حذف تلاميذ القسم',
                    message: `هل أنت متأكد من حذف جميع التلاميذ في قسم "${activeClass.name}"؟`,
                    onConfirm: () => {
                      updateActiveClassStudents(() => []);
                      setAskedStudentIds([]);
                      setConfirmDialog(null);
                      showToast('تم مسح قائمة التلاميذ');
                    },
                  })
                }
              >
                حذف الكل
              </Button>
            </div>
          </div>
        </Card>

        <Card className="md:col-span-2 md:h-full min-h-[320px] md:min-h-0 flex flex-col p-4">
          <div className="shrink-0 flex flex-wrap justify-between items-center gap-2 mb-3">
            <div className="flex items-center gap-2">
              <h3 className="font-bold text-base text-[#1F1F1F] dark:text-[#E6EAF2]">قائمة التلاميذ ({students.length})</h3>
              <Badge color="indigo">{activeClass.name}</Badge>
              <Badge color="slate">{GRADE_LEVEL_LABELS[activeClass.level]}</Badge>
            </div>
            {students.length > 0 && (
              <div className="flex items-center gap-1.5 text-xs font-bold">
                <span className="text-[#00553B] dark:text-[#86EFAC] bg-[#E6F4EA] dark:bg-[#0F2E24] border border-[#A8DAB5] dark:border-[#1E5641] px-2.5 py-1 rounded-full">
                  مشاركون: {participatingStudents.length}
                </span>
                <button
                  type="button"
                  onClick={() => setAllStudentsParticipation(true)}
                  className="px-2.5 py-1 rounded-full bg-[#EEF2FA] dark:bg-[#1E2534] hover:bg-[#E8EAF6] dark:hover:bg-[#2F3B68] text-[#444746] dark:text-[#B6C0D2] hover:text-[#1A237E] dark:hover:text-[#DCE2FF] transition-colors"
                >
                  تحديد الكل
                </button>
                <button
                  type="button"
                  onClick={() => setAllStudentsParticipation(false)}
                  className="px-2.5 py-1 rounded-full bg-[#EEF2FA] dark:bg-[#1E2534] hover:bg-[#FFDAD6] dark:hover:bg-[#4F2026] text-[#444746] dark:text-[#B6C0D2] hover:text-[#93000A] dark:hover:text-[#FFB4AB] transition-colors"
                >
                  إلغاء الكل
                </button>
              </div>
            )}
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto custom-scroll space-y-1.5 pr-1">
            {students.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center py-8 text-[#747775] dark:text-[#8F99AD] bg-[#F8FAFD] dark:bg-[#131924] rounded-2xl border border-dashed border-[#C4C7C5] dark:border-[#39445C] space-y-3">
                <p>لا يوجد تلاميذ في هذا القسم بعد</p>
                <Button
                  variant="secondary"
                  size="sm"
                  icon={Upload}
                  onClick={() => setIsStudentImportOpen(true)}
                >
                  استيراد من Excel أو نص
                </Button>
              </div>
            ) : (
              students.map((student, idx) => {
                const isParticipating = student.participating !== false;
                return (
                  <div
                    key={student.id}
                    className={`flex justify-between items-center p-2.5 rounded-2xl transition-all border ${
                      isParticipating
                        ? 'bg-[#F8FAFD] dark:bg-[#131924] hover:bg-white dark:hover:bg-[#1E2534] border-[#E0E2EC] dark:border-[#2C3548]'
                        : 'bg-[#F8FAFD]/50 border-dashed border-[#C4C7C5] dark:border-[#39445C] opacity-60'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => toggleStudentParticipation(student.id)}
                        className={`p-1 rounded-full transition-colors ${
                          isParticipating
                            ? 'text-[#3949AB] dark:text-[#A4B7FF] hover:bg-[#E8EAF6] dark:hover:bg-[#2F3B68]'
                            : 'text-[#747775] dark:text-[#8F99AD] hover:text-[#1F1F1F] dark:hover:text-[#E6EAF2]'
                        }`}
                        title={
                          isParticipating
                            ? 'مشارك في التحدي (اضغط للاستبعاد)'
                            : 'مستبعد (اضغط للمشاركة)'
                        }
                      >
                        {isParticipating ? <CheckSquare size={18} /> : <Square size={18} />}
                      </button>
                      <span className="text-xs font-bold text-[#747775] dark:text-[#8F99AD] w-5 text-center">
                        {idx + 1}
                      </span>
                      <div
                        className={`w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs ${
                          student.gender === 'female'
                            ? 'bg-[#FCE4EC] dark:bg-[#3B1829] text-[#AD1457] dark:text-[#F48FB1]'
                            : 'bg-[#E8EAF6] dark:bg-[#252E52] text-[#3949AB] dark:text-[#A4B7FF]'
                        }`}
                      >
                        {student.name.charAt(0)}
                      </div>
                      <span className="font-medium text-sm text-[#1F1F1F] dark:text-[#E6EAF2]">{student.name}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => toggleStudentGender(student.id)}
                        className={`text-xs font-bold px-2.5 py-0.5 rounded-full border transition-colors ${
                          student.gender === 'female'
                            ? 'bg-[#FCE4EC] dark:bg-[#3B1829] text-[#880E4F] dark:text-[#F8BBD0] border-[#F48FB1] dark:border-[#6B2747] hover:bg-[#F8BBD0] dark:hover:bg-[#522138]'
                            : 'bg-[#E8EAF6] dark:bg-[#252E52] text-[#1A237E] dark:text-[#DCE2FF] border-[#C5CAE9] dark:border-[#3F4D82] hover:bg-[#DCE2F7] dark:hover:bg-[#2F3B68]'
                        }`}
                        title="اضغط لتغيير الجنس (ذكر / أنثى)"
                      >
                        {student.gender === 'female' ? 'أنثى' : 'ذكر'}
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleStudentParticipation(student.id)}
                        className={`text-xs font-bold px-2.5 py-0.5 rounded-full transition-colors ${
                          isParticipating
                            ? 'bg-[#E6F4EA] dark:bg-[#0F2E24] text-[#00553B] dark:text-[#86EFAC] border border-[#A8DAB5] dark:border-[#1E5641]'
                            : 'bg-[#EEF2FA] dark:bg-[#1E2534] text-[#444746] dark:text-[#B6C0D2]'
                        }`}
                      >
                        {isParticipating ? 'مشارك' : 'مستبعد'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingStudent({ ...student })}
                        className="p-1.5 text-[#747775] dark:text-[#8F99AD] hover:text-[#3949AB] dark:hover:text-[#A4B7FF] hover:bg-[#E8EAF6] dark:hover:bg-[#2F3B68] rounded-full transition-colors"
                        title="تعديل بيانات التلميذ"
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        onClick={() => removeStudent(student)}
                        className="p-1.5 text-[#747775] dark:text-[#8F99AD] hover:text-[#BA1A1A] dark:hover:text-[#FF8A80] hover:bg-[#FFDAD6] dark:hover:bg-[#4F2026] rounded-full transition-colors"
                        title="حذف التلميذ"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </Card>
      </div>
    </div>
  );

  const renderQuestions = () => (
    <div className="h-full min-h-0 w-full flex flex-col gap-3 animate-[fade-in_0.3s]">
      <div className="shrink-0 flex flex-wrap justify-between items-center gap-2">
        <h2 className="text-xl md:text-2xl font-bold text-[#1F1F1F] dark:text-[#E6EAF2] flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-2xl bg-[#FFF3E0] dark:bg-[#332412] text-[#E65100] dark:text-[#FFB74D] flex items-center justify-center">
            <Edit3 size={20} />
          </div>
          بنك الأسئلة
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            icon={RotateCcw}
            onClick={handleSyncBuiltInQuestions}
          >
            تحديث أسئلة المنهاج
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon={Upload}
            onClick={() => setIsQuestionImportOpen(true)}
          >
            استيراد JSON / Excel
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon={FileJson}
            disabled={filteredBankQuestions.length === 0}
            onClick={() => {
              exportQuestionsToJson(filteredBankQuestions);
              showToast('تم تصدير الأسئلة إلى ملف JSON');
            }}
          >
            تصدير JSON
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon={Download}
            disabled={filteredBankQuestions.length === 0}
            onClick={() => {
              exportQuestionsToExcel(filteredBankQuestions);
              showToast('تم تصدير الأسئلة إلى ملف Excel');
            }}
          >
            تصدير Excel
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setView('home')}>
            عودة
          </Button>
        </div>
      </div>

      {/* Material Filter Chip Bars */}
      <div className="shrink-0 flex flex-col gap-2">
        <div className="flex flex-wrap gap-1.5 bg-white dark:bg-[#171D29] border border-[#E0E2EC] dark:border-[#2C3548] md-elevation-1 p-1.5 rounded-2xl">
          <button
            type="button"
            onClick={() => setQuestionLevelFilter('all')}
            className={`px-3.5 py-1.5 rounded-full text-xs md:text-sm font-bold transition-all ${
              questionLevelFilter === 'all'
                ? 'bg-[#3949AB] text-white md-elevation-1'
                : 'text-[#444746] dark:text-[#B6C0D2] hover:bg-[#EEF2FA] dark:hover:bg-[#252E40]'
            }`}
          >
            الكل ({questions.length})
          </button>
          {GRADE_LEVEL_LIST.map((lvl) => {
            const count = questions.filter((q) => q.level === lvl.value).length;
            return (
              <button
                key={lvl.value}
                type="button"
                onClick={() => setQuestionLevelFilter(lvl.value)}
                className={`px-3.5 py-1.5 rounded-full text-xs md:text-sm font-bold transition-all ${
                  questionLevelFilter === lvl.value
                    ? 'bg-[#3949AB] text-white md-elevation-1'
                    : 'text-[#444746] dark:text-[#B6C0D2] hover:bg-[#EEF2FA] dark:hover:bg-[#252E40]'
                }`}
              >
                {lvl.label} ({count})
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 bg-[#F8FAFD] dark:bg-[#131924] px-3 py-2 rounded-2xl border border-[#E0E2EC] dark:border-[#2C3548]">
          <span className="text-[11px] font-black text-[#444746] dark:text-[#B6C0D2] px-1">النمط:</span>
          <button
            type="button"
            onClick={() => setQuestionTypeFilter('all')}
            className={`px-3 py-1 rounded-full text-xs font-bold transition-all ${
              questionTypeFilter === 'all'
                ? 'bg-[#E8EAF6] dark:bg-[#252E52] text-[#1A237E] dark:text-[#DCE2FF] border border-[#3949AB]/30'
                : 'text-[#444746] dark:text-[#B6C0D2] hover:bg-[#EEF2FA] dark:hover:bg-[#252E40]'
            }`}
          >
            جميع الأنماط
          </button>
          {(Object.keys(QUESTION_TYPE_LABELS) as QuestionType[]).map((tKey) => {
            const count = questions.filter(
              (q) =>
                (q.type || 'mcq') === tKey &&
                (questionLevelFilter === 'all' || q.level === questionLevelFilter)
            ).length;
            return (
              <button
                key={tKey}
                type="button"
                onClick={() => setQuestionTypeFilter(tKey)}
                className={`px-3 py-1 rounded-full text-xs font-bold transition-all ${
                  questionTypeFilter === tKey
                    ? 'bg-[#E8EAF6] dark:bg-[#252E52] text-[#1A237E] dark:text-[#DCE2FF] border border-[#3949AB]/30'
                    : 'text-[#444746] dark:text-[#B6C0D2] hover:bg-[#EEF2FA] dark:hover:bg-[#252E40]'
                }`}
              >
                {QUESTION_TYPE_LABELS[tKey]} ({count})
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-3 lg:grid-rows-1 gap-3 md:gap-4 overflow-y-auto lg:overflow-hidden">
        <Card className="lg:col-span-1 lg:h-full overflow-y-auto custom-scroll p-4">
          <h3 className="font-bold text-base text-[#1F1F1F] dark:text-[#E6EAF2] mb-3">سؤال جديد</h3>
          <div className="space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2] mb-1 block">المستوى</label>
                <select
                  value={newQuestion.level || '3am'}
                  onChange={(e) =>
                    setNewQuestion({ ...newQuestion, level: e.target.value as GradeLevel })
                  }
                  className="w-full px-2.5 py-2 rounded-[12px] bg-white dark:bg-[#171D29] border border-[#C4C7C5] dark:border-[#39445C] focus:border-[#3949AB] dark:focus:border-[#8FA4FF] outline-none text-xs font-bold text-[#1F1F1F] dark:text-[#E6EAF2]"
                >
                  {GRADE_LEVEL_LIST.map((lvl) => (
                    <option key={lvl.value} value={lvl.value}>
                      {lvl.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2] mb-1 block">نمط السؤال</label>
                <select
                  value={newQuestion.type || 'mcq'}
                  onChange={(e) =>
                    setNewQuestion({
                      ...newQuestion,
                      type: e.target.value as QuestionType,
                      correctAnswer: 0,
                    })
                  }
                  className="w-full px-2.5 py-2 rounded-[12px] bg-white dark:bg-[#171D29] border border-[#C4C7C5] dark:border-[#39445C] focus:border-[#3949AB] dark:focus:border-[#8FA4FF] outline-none text-xs font-bold text-[#1F1F1F] dark:text-[#E6EAF2]"
                >
                  {(Object.keys(QUESTION_TYPE_LABELS) as QuestionType[]).map((tKey) => (
                    <option key={tKey} value={tKey}>
                      {QUESTION_TYPE_LABELS[tKey]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2] mb-1 block">نص السؤال</label>
              <textarea
                className="w-full px-3 py-2 rounded-[14px] bg-white dark:bg-[#171D29] border border-[#C4C7C5] dark:border-[#39445C] focus:border-[#3949AB] dark:focus:border-[#8FA4FF] focus:ring-1 focus:ring-[#3949AB] outline-none resize-none h-16 text-sm text-[#1F1F1F] dark:text-[#E6EAF2]"
                placeholder="أكتب السؤال أو التعليمة هنا..."
                value={newQuestion.question || ''}
                onChange={(e) => setNewQuestion({ ...newQuestion, question: e.target.value })}
              />
            </div>

            {(newQuestion.type || 'mcq') === 'mcq' && (
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2] block">
                  الخيارات (حدد الصحيح)
                </label>
                {(newQuestion.options || ['', '', '', '']).map((opt, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="correctAnswer"
                      checked={newQuestion.correctAnswer === idx}
                      onChange={() => setNewQuestion({ ...newQuestion, correctAnswer: idx })}
                      className="w-4 h-4 accent-[#3949AB]"
                    />
                    <Input
                      placeholder={`الخيار ${idx + 1}`}
                      value={opt}
                      onChange={(e) => {
                        const newOpts = [...(newQuestion.options || ['', '', '', ''])];
                        newOpts[idx] = e.target.value;
                        setNewQuestion({ ...newQuestion, options: newOpts });
                      }}
                      style={{ padding: '0.4rem 0.75rem', fontSize: '0.875rem' }}
                    />
                  </div>
                ))}
              </div>
            )}

            {newQuestion.type === 'true_false' && (
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2] block">الإجابة الصحيحة</label>
                <div className="grid grid-cols-2 gap-2">
                  {['صحيح', 'خطأ'].map((label, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setNewQuestion({ ...newQuestion, correctAnswer: idx })}
                      className={`py-2 px-3 rounded-full border text-xs font-black transition-all ${
                        newQuestion.correctAnswer === idx
                          ? 'bg-[#E6F4EA] dark:bg-[#0F2E24] border-[#006C4C] text-[#00553B] dark:text-[#86EFAC]'
                          : 'bg-[#F8FAFD] dark:bg-[#131924] border-[#DADCE0] dark:border-[#283144] text-[#444746] dark:text-[#B6C0D2]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {newQuestion.type === 'matching' && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2]">أزواج الربط (حتى 5)</label>
                  {(newQuestion.pairs?.length || 0) < 5 && (
                    <button
                      type="button"
                      onClick={() =>
                        setNewQuestion({
                          ...newQuestion,
                          pairs: [...(newQuestion.pairs || []), { left: '', right: '' }],
                        })
                      }
                      className="text-[11px] font-bold text-[#3949AB] dark:text-[#A4B7FF] hover:underline"
                    >
                      + إضافة زوج
                    </button>
                  )}
                </div>
                {(newQuestion.pairs || []).map((pair, idx) => (
                  <div key={idx} className="grid grid-cols-2 gap-1.5">
                    <Input
                      placeholder={`العنصر ${idx + 1}`}
                      value={pair.left}
                      onChange={(e) => {
                        const updated = [...(newQuestion.pairs || [])];
                        updated[idx] = { ...updated[idx], left: e.target.value };
                        setNewQuestion({ ...newQuestion, pairs: updated });
                      }}
                      style={{ padding: '0.35rem 0.6rem', fontSize: '0.75rem' }}
                    />
                    <Input
                      placeholder={`ما يناسبه ${idx + 1}`}
                      value={pair.right}
                      onChange={(e) => {
                        const updated = [...(newQuestion.pairs || [])];
                        updated[idx] = { ...updated[idx], right: e.target.value };
                        setNewQuestion({ ...newQuestion, pairs: updated });
                      }}
                      style={{ padding: '0.35rem 0.6rem', fontSize: '0.75rem' }}
                    />
                  </div>
                ))}
              </div>
            )}

            {newQuestion.type === 'drag_fill' && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2]">
                    العبارة (استخدم ___ مكان كل فراغ)
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setNewQuestion({
                        ...newQuestion,
                        fillTemplate: `${newQuestion.fillTemplate || ''} ___ `.trimStart(),
                      })
                    }
                    className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#E8EAF6] dark:bg-[#252E52] text-[#1A237E] dark:text-[#DCE2FF]"
                  >
                    + فراغ ___
                  </button>
                </div>
                <textarea
                  className="w-full px-3 py-2 rounded-[14px] bg-white dark:bg-[#171D29] border border-[#C4C7C5] dark:border-[#39445C] focus:border-[#3949AB] dark:focus:border-[#8FA4FF] outline-none resize-none h-16 text-xs text-[#1F1F1F] dark:text-[#E6EAF2]"
                  placeholder="مثال: يتكون الماء من ___ و___."
                  value={newQuestion.fillTemplate || ''}
                  onChange={(e) =>
                    setNewQuestion({ ...newQuestion, fillTemplate: e.target.value })
                  }
                />
                <TokenListInput
                  key={`new-fill-correct-${newQuestion.type}`}
                  placeholder="الكلمات الصحيحة بالترتيب (افصل بـ | أو ،)"
                  tokens={newQuestion.correctTokens}
                  onChange={(next) => setNewQuestion({ ...newQuestion, correctTokens: next })}
                  style={{ padding: '0.4rem 0.75rem', fontSize: '0.78rem' }}
                />
                <TokenListInput
                  key={`new-fill-dist-${newQuestion.type}`}
                  placeholder="كلمات مموّهة إضافية (افصل بـ | أو ،)"
                  tokens={newQuestion.distractorTokens}
                  onChange={(next) => setNewQuestion({ ...newQuestion, distractorTokens: next })}
                  style={{ padding: '0.4rem 0.75rem', fontSize: '0.78rem' }}
                />
              </div>
            )}

            {newQuestion.type === 'drag_word' && (
              <div className="space-y-2">
                <TokenListInput
                  key={`new-word-correct-${newQuestion.type}`}
                  placeholder="الكلمات/الحروف الصحيحة (افصل بـ | أو ،)"
                  tokens={newQuestion.correctTokens}
                  onChange={(next) => setNewQuestion({ ...newQuestion, correctTokens: next })}
                  style={{ padding: '0.4rem 0.75rem', fontSize: '0.78rem' }}
                />
                <TokenListInput
                  key={`new-word-dist-${newQuestion.type}`}
                  placeholder="كلمات/حروف مموّهة (افصل بـ | أو ،)"
                  tokens={newQuestion.distractorTokens}
                  onChange={(next) => setNewQuestion({ ...newQuestion, distractorTokens: next })}
                  style={{ padding: '0.4rem 0.75rem', fontSize: '0.78rem' }}
                />
                <div className="flex flex-wrap gap-3 text-xs text-[#444746] dark:text-[#B6C0D2] pt-0.5">
                  <label className="flex items-center gap-1.5 font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newQuestion.ordered !== false}
                      onChange={(e) =>
                        setNewQuestion({ ...newQuestion, ordered: e.target.checked })
                      }
                      className="accent-[#3949AB]"
                    />
                    ترتيب محدد
                  </label>
                  <label className="flex items-center gap-1.5 font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newQuestion.ltrTokens === true}
                      onChange={(e) =>
                        setNewQuestion({ ...newQuestion, ltrTokens: e.target.checked })
                      }
                      className="accent-[#3949AB]"
                    />
                    رموز لاتينية (LTR)
                  </label>
                </div>
              </div>
            )}

            {newQuestion.type === 'classify' && (
              <div className="space-y-2">
                <TokenListInput
                  key="new-classify-cats"
                  placeholder="أسماء الصناديق (2 إلى 4 — افصل بـ | أو ،)"
                  tokens={newQuestion.categories}
                  onChange={(next) =>
                    setNewQuestion({ ...newQuestion, categories: next.slice(0, 4) })
                  }
                  style={{ padding: '0.4rem 0.75rem', fontSize: '0.78rem' }}
                />
                <div className="space-y-1.5 max-h-40 overflow-y-auto custom-scroll pr-0.5">
                  {(newQuestion.classifyItems || []).map((it, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                      <Input
                        placeholder={`بطاقة ${idx + 1}`}
                        value={it.text}
                        onChange={(e) => {
                          const next = [...(newQuestion.classifyItems || [])];
                          next[idx] = { ...next[idx], text: e.target.value };
                          setNewQuestion({ ...newQuestion, classifyItems: next });
                        }}
                        className="col-span-7 py-1.5 text-xs"
                      />
                      <select
                        value={it.categoryIndex}
                        onChange={(e) => {
                          const next = [...(newQuestion.classifyItems || [])];
                          next[idx] = { ...next[idx], categoryIndex: Number(e.target.value) };
                          setNewQuestion({ ...newQuestion, classifyItems: next });
                        }}
                        className="col-span-5 py-1.5 px-2 rounded-[12px] bg-white dark:bg-[#171D29] border border-[#C4C7C5] dark:border-[#39445C] text-xs font-bold text-[#1F1F1F] dark:text-[#E6EAF2] outline-none"
                      >
                        {(newQuestion.categories?.length
                          ? newQuestion.categories
                          : ['المجموعة 1', 'المجموعة 2']
                        ).map((cat, cIdx) => (
                          <option key={cIdx} value={cIdx}>
                            {cat || `صندوق ${cIdx + 1}`}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
                {(newQuestion.classifyItems || []).length < 10 && (
                  <button
                    type="button"
                    onClick={() =>
                      setNewQuestion({
                        ...newQuestion,
                        classifyItems: [
                          ...(newQuestion.classifyItems || []),
                          { text: '', categoryIndex: 0 },
                        ],
                      })
                    }
                    className="text-[11px] font-bold text-[#3949AB] dark:text-[#A4B7FF] hover:underline"
                  >
                    + إضافة بطاقة أخرى
                  </button>
                )}
              </div>
            )}

            {newQuestion.type === 'ordering' && (
              <div className="space-y-2">
                <Input
                  placeholder="توجيه الترتيب (مثال: من الأصغر إلى الأكبر)"
                  value={newQuestion.orderDirectionLabel || ''}
                  onChange={(e) =>
                    setNewQuestion({ ...newQuestion, orderDirectionLabel: e.target.value })
                  }
                  className="py-1.5 text-xs"
                />
                <TokenListInput
                  key="new-ordering-items"
                  placeholder="العناصر بالترتيب الصحيح (افصل بـ | أو ،)"
                  tokens={newQuestion.orderItems}
                  onChange={(next) =>
                    setNewQuestion({ ...newQuestion, orderItems: next.slice(0, 8) })
                  }
                  style={{ padding: '0.4rem 0.75rem', fontSize: '0.78rem' }}
                />
              </div>
            )}

            {newQuestion.type === 'find_error' && (
              <div className="space-y-2">
                <TokenListInput
                  key="new-error-segments"
                  placeholder="أجزاء العبارة أو المعادلة (افصل بـ | أو ،)"
                  tokens={newQuestion.errorSegments}
                  onChange={(next) =>
                    setNewQuestion({ ...newQuestion, errorSegments: next.slice(0, 12) })
                  }
                  style={{ padding: '0.4rem 0.75rem', fontSize: '0.78rem' }}
                />
                <div className="flex items-center gap-2">
                  <label className="text-[11px] font-bold text-[#444746] dark:text-[#B6C0D2] shrink-0">
                    الجزء الخاطئ:
                  </label>
                  <select
                    value={newQuestion.errorIndex ?? 0}
                    onChange={(e) =>
                      setNewQuestion({ ...newQuestion, errorIndex: Number(e.target.value) })
                    }
                    className="flex-1 py-1.5 px-2.5 rounded-[12px] bg-white dark:bg-[#171D29] border border-[#C4C7C5] dark:border-[#39445C] text-xs font-bold text-[#1F1F1F] dark:text-[#E6EAF2] outline-none"
                  >
                    {(newQuestion.errorSegments || []).map((seg, idx) => (
                      <option key={idx} value={idx}>
                        #{idx + 1}: {seg || '(فارغ)'}
                      </option>
                    ))}
                  </select>
                </div>
                <TokenListInput
                  key="new-error-fixes"
                  placeholder="خيارات التصحيح (الأول هو الصحيح افتراضياً — افصل بـ | أو ،)"
                  tokens={newQuestion.correctionOptions}
                  onChange={(next) =>
                    setNewQuestion({
                      ...newQuestion,
                      correctionOptions: next.slice(0, 4),
                      correctCorrectionIndex: 0,
                    })
                  }
                  style={{ padding: '0.4rem 0.75rem', fontSize: '0.78rem' }}
                />
                <label className="flex items-center gap-1.5 text-xs font-bold text-[#444746] dark:text-[#B6C0D2] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newQuestion.ltrTokens === true}
                    onChange={(e) =>
                      setNewQuestion({ ...newQuestion, ltrTokens: e.target.checked })
                    }
                    className="accent-[#3949AB]"
                  />
                  عرض كمعادلة لاتينية (LTR)
                </label>
              </div>
            )}

            <Button fullWidth size="sm" onClick={addQuestion} icon={Plus}>
              حفظ السؤال
            </Button>
          </div>
        </Card>

        <Card className="lg:col-span-2 lg:h-full min-h-[320px] lg:min-h-0 flex flex-col p-4">
          <div className="shrink-0 flex justify-between items-center mb-3">
            <h3 className="font-bold text-base text-[#1F1F1F] dark:text-[#E6EAF2]">
              الأسئلة المعروضة ({filteredBankQuestions.length})
            </h3>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto custom-scroll space-y-2.5 pr-1">
            {filteredBankQuestions.length === 0 ? (
              <div className="h-full flex items-center justify-center text-center py-8 text-[#747775] dark:text-[#8F99AD] bg-[#F8FAFD] dark:bg-[#131924] rounded-2xl border border-dashed border-[#C4C7C5] dark:border-[#39445C]">
                لا توجد أسئلة مطابقة للتصفية الحالية
              </div>
            ) : (
              filteredBankQuestions.map((q) => (
                <div
                  key={q.id}
                  className="p-3.5 bg-[#F8FAFD] dark:bg-[#131924] hover:bg-white dark:hover:bg-[#1E2534] rounded-2xl border border-[#E0E2EC] dark:border-[#2C3548] hover:border-[#3949AB]/40 transition-all group"
                >
                  <div className="flex justify-between items-start mb-2 gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap gap-1.5">
                        {q.level && (
                          <Badge color="indigo">{GRADE_LEVEL_LABELS[q.level]}</Badge>
                        )}
                        <QuestionTypeBadge type={q.type} />
                        {q.topic && <Badge color="slate">{q.topic}</Badge>}
                      </div>
                      <h4 className="font-bold text-sm md:text-base text-[#1F1F1F] dark:text-[#E6EAF2] ml-2 pt-0.5">
                        {q.question}
                      </h4>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setEditingQuestion({
                            ...q,
                            type: q.type || 'mcq',
                            options:
                              q.options && q.options.length > 0
                                ? [...q.options]
                                : ['', '', '', ''],
                            pairs: q.pairs
                              ? q.pairs.map((p) => ({ ...p }))
                              : [
                                  { left: '', right: '' },
                                  { left: '', right: '' },
                                ],
                            correctTokens: q.correctTokens ? [...q.correctTokens] : [],
                            distractorTokens: q.distractorTokens ? [...q.distractorTokens] : [],
                          })
                        }
                        className="p-1.5 text-[#747775] dark:text-[#8F99AD] hover:text-[#3949AB] dark:hover:text-[#A4B7FF] hover:bg-[#E8EAF6] dark:hover:bg-[#2F3B68] rounded-full transition-colors"
                        title="تعديل السؤال"
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteQuestion(q.id)}
                        className="p-1.5 text-[#747775] dark:text-[#8F99AD] hover:text-[#BA1A1A] dark:hover:text-[#FF8A80] hover:bg-[#FFDAD6] dark:hover:bg-[#4F2026] rounded-full transition-colors"
                        title="حذف السؤال"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                  <QuestionCompactPreview question={q} />
                </div>
              ))
            )}
          </div>
        </Card>
      </div>
    </div>
  );

  const isCompactMobileView = view === 'challenges';

  return (
    <div
      className={`relative h-screen min-h-screen supports-[height:100dvh]:h-dvh supports-[height:100dvh]:min-h-dvh overflow-hidden flex flex-col bg-[#F3F6FC] dark:bg-[#0F141D] font-sans text-[#1F1F1F] dark:text-[#E6EAF2] ${
        isCompactMobileView
          ? 'py-1.5 px-2 sm:py-3 sm:px-3 md:py-4 md:px-6'
          : 'py-3 px-3 md:py-4 md:px-6'
      }`}
      dir="rtl"
    >
      {/* Ambient Time-Urgency Background Glow Portal Slot (sits behind header & cards) */}
      <div
        id="urgency-bg-slot"
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none z-0 overflow-hidden"
      />

      {/* Material Design 3 Top App Bar */}
      <header
        className={`relative z-10 shrink-0 ${
          view === 'online_exam_host' ? 'max-w-[1440px]' : 'max-w-6xl'
        } w-full mx-auto ${
          isCompactMobileView
            ? 'mb-1.5 sm:mb-3 px-2.5 py-1.5 sm:px-4 sm:py-2.5 rounded-2xl sm:rounded-[20px]'
            : 'mb-3 px-4 py-2.5 rounded-[20px]'
        } bg-white dark:bg-[#171D29] border border-[#E0E2EC] dark:border-[#2C3548] md-elevation-1 flex justify-between items-center gap-2`}
      >
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <div
            className={`${
              isCompactMobileView
                ? 'w-7 h-7 sm:w-10 sm:h-10 text-base sm:text-xl rounded-xl sm:rounded-2xl'
                : 'w-10 h-10 text-xl rounded-2xl'
            } bg-[#E8EAF6] dark:bg-[#252E52] text-[#3949AB] dark:text-[#A4B7FF] flex items-center justify-center shrink-0`}
          >
            ⚛️
          </div>
          <div className="min-w-0">
            <h1
              className={`${
                isCompactMobileView ? 'text-sm sm:text-base md:text-lg' : 'text-base md:text-lg'
              } font-black text-[#1F1F1F] dark:text-[#E6EAF2] leading-tight truncate`}
            >
              استجوابي المفيد
            </h1>
            <p
              className={`${
                isCompactMobileView ? 'hidden sm:block' : ''
              } text-[#444746] dark:text-[#B6C0D2] text-xs font-medium truncate`}
            >
              الفيزياء للتعليم المتوسط ({GRADE_LEVEL_LABELS[activeClass.level]} — {activeClass.name})
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? 'التبديل إلى الوضع النهاري' : 'التبديل إلى الوضع الليلي'}
            title={isDark ? 'الوضع النهاري' : 'الوضع الليلي'}
            className={`md-ripple ${
              isCompactMobileView
                ? 'min-h-[32px] min-w-[32px] sm:min-h-[40px] sm:min-w-[40px] px-2 sm:px-3'
                : 'min-h-[40px] min-w-[40px] px-3'
            } rounded-full inline-flex items-center justify-center gap-1.5 text-xs font-bold border border-[#DADCE0] dark:border-[#39445C] bg-[#F8FAFD] dark:bg-[#1E2534] hover:bg-[#EEF2FA] dark:hover:bg-[#273146] text-[#1F1F1F] dark:text-[#E6EAF2] transition-colors whitespace-nowrap shrink-0`}
          >
            {isDark ? (
              <>
                <Sun size={15} className="text-[#FFB74D] shrink-0" />
                <span className="hidden lg:inline">الوضع النهاري</span>
              </>
            ) : (
              <>
                <Moon size={15} className="text-[#3949AB] shrink-0" />
                <span className="hidden lg:inline">الوضع الليلي</span>
              </>
            )}
          </button>

          <PWAInstallButton
            compact
            appRole="supervisor"
            label="تثبيت تطبيق المشرف"
            autoOpenOnInstallParam
          />

          {firebaseUser ? (
            <div className="flex items-center gap-1.5 bg-[#E6F4EA] dark:bg-[#0F2E24] border border-[#A8DAB5] dark:border-[#1E5641] text-[#00553B] dark:text-[#86EFAC] px-3 py-1.5 rounded-full text-xs font-bold">
              <Cloud size={14} />
              <span className="hidden sm:inline">متصل بقاعدة البيانات</span>
              <button
                type="button"
                onClick={() => {
                  signOutSupervisor();
                  showToast('تم تسجيل الخروج من حساب المشرف');
                }}
                className="p-1 hover:bg-[#006C4C]/10 dark:hover:bg-white/10 rounded-full text-[#00553B] dark:text-[#86EFAC]"
                title="تسجيل الخروج"
              >
                <LogOut size={13} />
              </button>
            </div>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              icon={LogIn}
              onClick={async () => {
                try {
                  await signInSupervisorWithGoogle();
                  showToast('تم ربط الحساب بقاعدة البيانات بنجاح');
                } catch (err) {
                  const errMsg = err instanceof Error ? err.message : '';
                  const errCode = (err as { code?: string })?.code || '';
                  if (errCode === 'auth/unauthorized-domain') {
                    showToast('النطاق الحالي غير مضاف في Firebase Authorized Domains (استخدم localhost).', 'error');
                  } else if (errMsg && !errMsg.includes('Firebase')) {
                    showToast(errMsg, 'error');
                  } else {
                    showToast('تعذر تسجيل الدخول، حاول مرة أخرى', 'error');
                  }
                }
              }}
            >
              <span className="hidden sm:inline">ربط قاعدة البيانات</span>
              <span className="sm:hidden">دخول</span>
            </Button>
          )}

          {view !== 'home' && (
            <Button
              variant="tonal"
              size="sm"
              icon={Home}
              onClick={() => setView('home')}
              className="flex"
            >
              <span className="hidden sm:inline">القائمة الرئيسية</span>
              <span className="sm:hidden">الرئيسية</span>
            </Button>
          )}
        </div>
      </header>

      {(view === 'home' ||
        view === 'students' ||
        view === 'questions' ||
        view === 'analytics' ||
        (view === 'quiz' && quizPhase === 'idle')) && (
        <nav
          aria-label="التنقل السريع في لوحة المشرف"
          className="relative z-10 shrink-0 max-w-6xl w-full mx-auto mb-2.5 flex items-center gap-1.5 overflow-x-auto custom-scrollbar pb-0.5"
        >
          {(
            [
              { id: 'home', label: 'الرئيسية', icon: Home },
              { id: 'quiz', label: 'الاستجواب الفردي', icon: Play },
              { id: 'students', label: `الأقسام (${classes.length})`, icon: Users },
              { id: 'questions', label: `الأسئلة (${questions.length})`, icon: Edit3 },
              { id: 'analytics', label: 'الإحصائيات', icon: BarChart3 },
            ] as const
          ).map((navItem) => {
            const NavIcon = navItem.icon;
            const active = view === navItem.id;
            return (
              <button
                key={navItem.id}
                type="button"
                onClick={() => setView(navItem.id)}
                className={`shrink-0 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold border transition-all ${
                  active
                    ? 'bg-[#3949AB] text-white border-[#3949AB] md-elevation-1'
                    : 'bg-white dark:bg-[#171D29] text-[#444746] dark:text-[#B6C0D2] border-[#E0E2EC] dark:border-[#2C3548] hover:border-[#3949AB]/50 hover:text-[#1F1F1F] dark:hover:text-white'
                }`}
              >
                <NavIcon size={13} />
                <span>{navItem.label}</span>
              </button>
            );
          })}
        </nav>
      )}

      {/* Main Content */}
      <main
        className={`relative z-10 flex-1 min-h-0 ${
          view === 'online_exam_host' || view === 'challenges'
            ? 'max-w-[1440px]'
            : 'max-w-6xl'
        } w-full mx-auto flex flex-col`}
      >
        {view === 'home' && renderHome()}
        {view === 'quiz' && renderQuiz()}
        {view === 'students' && renderStudents()}
        {view === 'questions' && renderQuestions()}
        <React.Suspense
          fallback={
            <div className="h-full flex items-center justify-center">
              <div className="w-10 h-10 rounded-full border-4 border-[#E8EAF6] border-t-[#3949AB] dark:border-[#252E52] dark:border-t-[#A4B7FF] animate-spin" />
            </div>
          }
        >
          {view === 'live_host' && (
            <LiveQuizHost
              user={firebaseUser}
              authReady={authReady}
              classes={classes}
              activeClass={activeClass}
              questions={questions}
              onBackHome={() => setView('home')}
              onNotify={showToast}
              onOpenStudentPreview={(sid) =>
                onEnterStudentView('live_student', { sessionId: sid, teacherPreview: true })
              }
            />
          )}
          {view === 'online_exam_host' && (
            <OnlineExamHost
              user={firebaseUser}
              authReady={authReady}
              activeLevel={activeClass.level}
              onBackHome={() => setView('home')}
              onOpenStudentPreview={(examId) =>
                onEnterStudentView('online_exam_student', { examId, teacherPreview: true })
              }
              onNotify={showToast}
            />
          )}
          {view === 'challenges' && (
            <InteractiveChallengesHub
              classes={classes}
              activeClass={activeClass}
              questions={questions}
              onSelectClass={(id) => {
                setActiveClassId(id);
                setAskedStudentIds([]);
              }}
              onBackHome={() => setView('home')}
              onNotify={showToast}
            />
          )}
          {view === 'analytics' && (
            <SupervisorAnalyticsView
              user={firebaseUser}
              authReady={authReady}
              classes={classes}
              questions={questions}
              askedQuestionIds={askedQuestionIds}
              onResetAskedQuestions={() => {
                setAskedQuestionIds([]);
                showToast('تم تصفير سجل الأسئلة المطروحة بنجاح');
              }}
              onNavigate={(target) => setView(target)}
              onBackHome={() => setView('home')}
              onNotify={showToast}
            />
          )}
        </React.Suspense>
      </main>

      {/* Lazy Import Modals */}
      <React.Suspense fallback={null}>
        {isStudentImportOpen && (
          <StudentImportModal
            isOpen={isStudentImportOpen}
            onClose={() => setIsStudentImportOpen(false)}
            activeClass={activeClass}
            onImport={handleImportStudents}
          />
        )}

        {isQuestionImportOpen && (
          <QuestionImportModal
            isOpen={isQuestionImportOpen}
            onClose={() => setIsQuestionImportOpen(false)}
            defaultLevel={questionLevelFilter === 'all' ? activeClass.level : questionLevelFilter}
            onImport={handleImportQuestions}
          />
        )}
      </React.Suspense>

      {/* New Class Modal */}
      <Modal
        isOpen={isNewClassFormOpen}
        onClose={() => setIsNewClassFormOpen(false)}
        title="إضافة وحفظ قسم جديد"
        maxWidth="lg"
      >
        <div className="space-y-4">
          <div>
            <label className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2] mb-2 flex items-center gap-1.5">
              <GraduationCap size={15} className="text-[#3949AB] dark:text-[#A4B7FF]" />
              <span>اختر المستوى الدراسي</span>
            </label>
            <div className="grid grid-cols-2 gap-2">
              {GRADE_LEVEL_LIST.map((lvl) => (
                <button
                  key={lvl.value}
                  type="button"
                  onClick={() => setNewClassLevel(lvl.value)}
                  className={`py-2.5 px-3 rounded-full text-sm font-bold border transition-all ${
                    newClassLevel === lvl.value
                      ? 'bg-[#3949AB] text-white border-[#3949AB] md-elevation-1'
                      : 'bg-[#F8FAFD] dark:bg-[#131924] text-[#1F1F1F] dark:text-[#E6EAF2] border-[#DADCE0] dark:border-[#283144] hover:border-[#3949AB]/40'
                  }`}
                >
                  {lvl.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2] mb-1.5 block">
              تسمية القسم (اختياري)
            </label>
            <Input
              placeholder={`مثال: ${
                GRADE_LEVEL_LIST.find((g) => g.value === newClassLevel)?.short || '3م'
              }${classes.filter((c) => c.level === newClassLevel).length + 1}`}
              value={newClassName}
              onChange={(e) => setNewClassName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSaveNewClass();
              }}
            />
          </div>

          <div className="flex justify-end gap-2.5 pt-2 border-t border-[#E0E2EC] dark:border-[#2C3548]">
            <Button variant="ghost" onClick={() => setIsNewClassFormOpen(false)}>
              إلغاء
            </Button>
            <Button onClick={handleSaveNewClass} icon={BookmarkCheck}>
              تسمية وحفظ القسم
            </Button>
          </div>
        </div>
      </Modal>

      {/* Edit Class Modal */}
      <Modal
        isOpen={editingClass !== null}
        onClose={() => setEditingClass(null)}
        title="تعديل بيانات القسم"
        maxWidth="lg"
      >
        {editingClass && (
          <div className="space-y-4">
            <div>
              <label className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2] mb-2 flex items-center gap-1.5">
                <GraduationCap size={15} className="text-[#3949AB] dark:text-[#A4B7FF]" />
                <span>المستوى الدراسي</span>
              </label>
              <div className="grid grid-cols-2 gap-2">
                {GRADE_LEVEL_LIST.map((lvl) => (
                  <button
                    key={lvl.value}
                    type="button"
                    onClick={() => setEditingClass({ ...editingClass, level: lvl.value })}
                    className={`py-2.5 px-3 rounded-full text-sm font-bold border transition-all ${
                      editingClass.level === lvl.value
                        ? 'bg-[#3949AB] text-white border-[#3949AB] md-elevation-1'
                        : 'bg-[#F8FAFD] dark:bg-[#131924] text-[#1F1F1F] dark:text-[#E6EAF2] border-[#DADCE0] dark:border-[#283144] hover:border-[#3949AB]/40'
                    }`}
                  >
                    {lvl.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2] mb-1.5 block">اسم القسم</label>
              <Input
                placeholder="أدخل اسم القسم..."
                value={editingClass.name}
                onChange={(e) => setEditingClass({ ...editingClass, name: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSaveEditedClass();
                }}
              />
            </div>

            <div className="flex justify-end gap-2.5 pt-2 border-t border-[#E0E2EC] dark:border-[#2C3548]">
              <Button variant="ghost" onClick={() => setEditingClass(null)}>
                إلغاء
              </Button>
              <Button onClick={handleSaveEditedClass} icon={Check}>
                حفظ التعديلات
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Edit Student Modal */}
      <Modal
        isOpen={editingStudent !== null}
        onClose={() => setEditingStudent(null)}
        title="تعديل بيانات التلميذ"
        maxWidth="lg"
      >
        {editingStudent && (
          <div className="space-y-4">
            <div>
              <label className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2] mb-1.5 block">
                اسم التلميذ واللقب
              </label>
              <Input
                placeholder="أدخل اسم التلميذ..."
                value={editingStudent.name}
                onChange={(e) => setEditingStudent({ ...editingStudent, name: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') saveEditedStudent();
                }}
              />
            </div>

            <div>
              <label className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2] mb-2 block">الجنس</label>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setEditingStudent({ ...editingStudent, gender: 'male' })}
                  className={`py-2.5 px-3 rounded-full text-sm font-bold border transition-all ${
                    editingStudent.gender === 'male'
                      ? 'bg-[#E8EAF6] dark:bg-[#252E52] border-[#3949AB] text-[#1A237E] dark:text-[#DCE2FF]'
                      : 'bg-[#F8FAFD] dark:bg-[#131924] border-[#DADCE0] dark:border-[#283144] text-[#444746] dark:text-[#B6C0D2]'
                  }`}
                >
                  ذكر
                </button>
                <button
                  type="button"
                  onClick={() => setEditingStudent({ ...editingStudent, gender: 'female' })}
                  className={`py-2.5 px-3 rounded-full text-sm font-bold border transition-all ${
                    editingStudent.gender === 'female'
                      ? 'bg-[#FCE4EC] dark:bg-[#3B1829] border-[#AD1457] text-[#880E4F] dark:text-[#F8BBD0]'
                      : 'bg-[#F8FAFD] dark:bg-[#131924] border-[#DADCE0] dark:border-[#283144] text-[#444746] dark:text-[#B6C0D2]'
                  }`}
                >
                  أنثى
                </button>
              </div>
            </div>

            <div className="flex justify-end gap-2.5 pt-2 border-t border-[#E0E2EC] dark:border-[#2C3548]">
              <Button variant="ghost" onClick={() => setEditingStudent(null)}>
                إلغاء
              </Button>
              <Button onClick={saveEditedStudent} icon={Check}>
                حفظ التعديلات
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Participant Selector Modal */}
      <Modal
        isOpen={isParticipantModalOpen}
        onClose={() => setIsParticipantModalOpen(false)}
        title={`تحديد تلاميذ التحدي — ${activeClass.name} (${GRADE_LEVEL_LABELS[activeClass.level]})`}
        maxWidth="2xl"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-[#E8EAF6]/70 border border-[#C5CAE9] dark:border-[#3F4D82] p-3.5 rounded-2xl">
            <div className="flex items-center gap-2 text-sm font-bold text-[#1A237E] dark:text-[#DCE2FF]">
              <UserCheck size={18} className="text-[#3949AB] dark:text-[#A4B7FF]" />
              <span>
                تم تحديد {participatingStudents.length} من أصل {students.length} تلميذ للمشاركة
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5 text-xs font-bold">
              <button
                type="button"
                onClick={() => setAllStudentsParticipation(true)}
                className="px-3 py-1.5 rounded-full bg-white dark:bg-[#171D29] text-[#3949AB] dark:text-[#A4B7FF] border border-[#C5CAE9] dark:border-[#3F4D82] hover:bg-[#E8EAF6] dark:hover:bg-[#2F3B68] transition-colors"
              >
                تحديد الكل
              </button>
              <button
                type="button"
                onClick={() => setAllStudentsParticipation(false)}
                className="px-3 py-1.5 rounded-full bg-white dark:bg-[#171D29] text-[#BA1A1A] dark:text-[#FF8A80] border border-[#F2B8B5] dark:border-[#692B31] hover:bg-[#FFDAD6] dark:hover:bg-[#4F2026] transition-colors"
              >
                إلغاء الكل
              </button>
              <button
                type="button"
                onClick={invertStudentsParticipation}
                className="px-3 py-1.5 rounded-full bg-white dark:bg-[#171D29] text-[#444746] dark:text-[#B6C0D2] border border-[#DADCE0] dark:border-[#283144] hover:bg-[#EEF2FA] dark:hover:bg-[#252E40] transition-colors"
              >
                عكس التحديد
              </button>
            </div>
          </div>

          <div className="relative">
            <Search
              size={18}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#747775] dark:text-[#8F99AD] pointer-events-none"
            />
            <input
              type="text"
              value={participantSearch}
              onChange={(e) => setParticipantSearch(e.target.value)}
              placeholder="ابحث عن اسم التلميذ..."
              className="w-full pr-10 pl-4 py-2.5 rounded-[14px] bg-[#F8FAFD] dark:bg-[#131924] border border-[#C4C7C5] dark:border-[#39445C] focus:border-[#3949AB] dark:focus:border-[#8FA4FF] focus:ring-1 focus:ring-[#3949AB] focus:bg-white dark:focus:bg-[#131924] outline-none text-sm text-[#1F1F1F] dark:text-[#E6EAF2]"
            />
          </div>

          <div className="max-h-72 overflow-y-auto custom-scroll space-y-1.5 pr-1">
            {students.length === 0 ? (
              <div className="text-center py-8 text-[#747775] dark:text-[#8F99AD] text-sm">
                لا يوجد تلاميذ في هذا القسم بعد
              </div>
            ) : (
              students
                .filter((s) =>
                  participantSearch.trim()
                    ? s.name.toLowerCase().includes(participantSearch.trim().toLowerCase())
                    : true
                )
                .map((student) => {
                  const isParticipating = student.participating !== false;
                  return (
                    <button
                      key={student.id}
                      type="button"
                      onClick={() => toggleStudentParticipation(student.id)}
                      className={`w-full flex items-center justify-between p-3 rounded-2xl border text-right transition-all ${
                        isParticipating
                          ? 'bg-[#E8EAF6]/60 border-[#3949AB] text-[#1F1F1F] dark:text-[#E6EAF2]'
                          : 'bg-white dark:bg-[#171D29] border-[#E0E2EC] dark:border-[#2C3548] text-[#747775] dark:text-[#8F99AD] hover:border-[#C4C7C5] dark:hover:border-[#5D6C8A]'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        {isParticipating ? (
                          <CheckSquare size={20} className="text-[#3949AB] dark:text-[#A4B7FF] shrink-0" />
                        ) : (
                          <Square size={20} className="text-[#C4C7C5] shrink-0" />
                        )}
                        <div
                          className={`w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs ${
                            student.gender === 'female'
                              ? 'bg-[#FCE4EC] dark:bg-[#3B1829] text-[#AD1457] dark:text-[#F48FB1]'
                              : 'bg-[#E8EAF6] dark:bg-[#252E52] text-[#3949AB] dark:text-[#A4B7FF]'
                          }`}
                        >
                          {student.name.charAt(0)}
                        </div>
                        <span className="font-bold text-sm">{student.name}</span>
                      </div>
                      <Badge color={isParticipating ? 'green' : 'slate'}>
                        {isParticipating ? 'مشارك' : 'مستبعد'}
                      </Badge>
                    </button>
                  );
                })
            )}
          </div>

          <div className="flex justify-end gap-3 pt-3 border-t border-[#E0E2EC] dark:border-[#2C3548]">
            <Button
              onClick={() => setIsParticipantModalOpen(false)}
              disabled={participatingStudents.length === 0}
              icon={Check}
            >
              اعتماد المشاركين ({participatingStudents.length})
            </Button>
          </div>
        </div>
      </Modal>

      {/* Edit Question Modal */}
      <Modal
        isOpen={editingQuestion !== null}
        onClose={() => setEditingQuestion(null)}
        title="تعديل السؤال"
        maxWidth="2xl"
      >
        {editingQuestion && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2] mb-1 block">
                  المستوى الدراسي
                </label>
                <select
                  value={editingQuestion.level || '3am'}
                  onChange={(e) =>
                    setEditingQuestion({
                      ...editingQuestion,
                      level: e.target.value as GradeLevel,
                    })
                  }
                  className="w-full px-3 py-2.5 rounded-[14px] bg-white dark:bg-[#171D29] border border-[#C4C7C5] dark:border-[#39445C] focus:border-[#3949AB] dark:focus:border-[#8FA4FF] outline-none text-sm font-bold text-[#1F1F1F] dark:text-[#E6EAF2]"
                >
                  {GRADE_LEVEL_LIST.map((lvl) => (
                    <option key={lvl.value} value={lvl.value}>
                      {lvl.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2] mb-1 block">نمط السؤال</label>
                <select
                  value={editingQuestion.type || 'mcq'}
                  onChange={(e) =>
                    setEditingQuestion({
                      ...editingQuestion,
                      type: e.target.value as QuestionType,
                      correctAnswer: 0,
                    })
                  }
                  className="w-full px-3 py-2.5 rounded-[14px] bg-white dark:bg-[#171D29] border border-[#C4C7C5] dark:border-[#39445C] focus:border-[#3949AB] dark:focus:border-[#8FA4FF] outline-none text-sm font-bold text-[#1F1F1F] dark:text-[#E6EAF2]"
                >
                  {(Object.keys(QUESTION_TYPE_LABELS) as QuestionType[]).map((tKey) => (
                    <option key={tKey} value={tKey}>
                      {QUESTION_TYPE_LABELS[tKey]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2] mb-1 block">
                  الموضوع / الوضعية (اختياري)
                </label>
                <Input
                  placeholder="مثال: الوضعية 01: التفاعل الكيميائي"
                  value={editingQuestion.topic || ''}
                  onChange={(e) =>
                    setEditingQuestion({ ...editingQuestion, topic: e.target.value })
                  }
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2] mb-1 block">نص السؤال</label>
              <textarea
                className="w-full px-4 py-3 rounded-[14px] bg-white dark:bg-[#171D29] border border-[#C4C7C5] dark:border-[#39445C] focus:border-[#3949AB] dark:focus:border-[#8FA4FF] focus:ring-1 focus:ring-[#3949AB] outline-none resize-none h-20 text-[#1F1F1F] dark:text-[#E6EAF2]"
                value={editingQuestion.question}
                onChange={(e) =>
                  setEditingQuestion({ ...editingQuestion, question: e.target.value })
                }
              />
            </div>

            {(editingQuestion.type || 'mcq') === 'mcq' && (
              <div className="space-y-2.5">
                <label className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2] block">
                  الخيارات (حدد الإجابة الصحيحة)
                </label>
                {editingQuestion.options.slice(0, 4).map((opt, idx) => (
                  <div key={idx} className="flex items-center gap-2.5">
                    <input
                      type="radio"
                      name="editCorrectAnswer"
                      checked={editingQuestion.correctAnswer === idx}
                      onChange={() =>
                        setEditingQuestion({ ...editingQuestion, correctAnswer: idx })
                      }
                      className="w-4 h-4 accent-[#3949AB]"
                    />
                    <Input
                      placeholder={`الخيار ${idx + 1}`}
                      value={opt}
                      onChange={(e) => {
                        const updatedOpts = [...editingQuestion.options];
                        updatedOpts[idx] = e.target.value;
                        setEditingQuestion({ ...editingQuestion, options: updatedOpts });
                      }}
                    />
                  </div>
                ))}
              </div>
            )}

            {editingQuestion.type === 'true_false' && (
              <div className="space-y-2">
                <label className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2] block">الإجابة الصحيحة</label>
                <div className="grid grid-cols-2 gap-3">
                  {['صحيح', 'خطأ'].map((label, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() =>
                        setEditingQuestion({ ...editingQuestion, correctAnswer: idx })
                      }
                      className={`py-2.5 px-4 rounded-full border text-sm font-black transition-all ${
                        editingQuestion.correctAnswer === idx
                          ? 'bg-[#E6F4EA] dark:bg-[#0F2E24] border-[#006C4C] text-[#00553B] dark:text-[#86EFAC]'
                          : 'bg-[#F8FAFD] dark:bg-[#131924] border-[#DADCE0] dark:border-[#283144] text-[#444746] dark:text-[#B6C0D2]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {editingQuestion.type === 'matching' && (
              <div className="space-y-2">
                <label className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2] block">أزواج الربط</label>
                {(editingQuestion.pairs || []).map((pair, idx) => (
                  <div key={idx} className="grid grid-cols-2 gap-2">
                    <Input
                      placeholder={`العنصر ${idx + 1}`}
                      value={pair.left}
                      onChange={(e) => {
                        const updated = [...(editingQuestion.pairs || [])];
                        updated[idx] = { ...updated[idx], left: e.target.value };
                        setEditingQuestion({ ...editingQuestion, pairs: updated });
                      }}
                    />
                    <Input
                      placeholder={`ما يناسبه ${idx + 1}`}
                      value={pair.right}
                      onChange={(e) => {
                        const updated = [...(editingQuestion.pairs || [])];
                        updated[idx] = { ...updated[idx], right: e.target.value };
                        setEditingQuestion({ ...editingQuestion, pairs: updated });
                      }}
                    />
                  </div>
                ))}
              </div>
            )}

            {editingQuestion.type === 'drag_fill' && (
              <div className="space-y-2.5">
                <label className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2] block">
                  نص العبارة (استخدم ___ مكان كل فراغ)
                </label>
                <textarea
                  className="w-full px-3 py-2 rounded-[14px] bg-white dark:bg-[#171D29] border border-[#C4C7C5] dark:border-[#39445C] focus:border-[#3949AB] dark:focus:border-[#8FA4FF] outline-none resize-none h-20 text-sm text-[#1F1F1F] dark:text-[#E6EAF2]"
                  value={editingQuestion.fillTemplate || ''}
                  onChange={(e) =>
                    setEditingQuestion({ ...editingQuestion, fillTemplate: e.target.value })
                  }
                />
                <TokenListInput
                  key={`edit-fill-correct-${editingQuestion.id}`}
                  placeholder="الكلمات الصحيحة بالترتيب (افصل بـ | أو ،)"
                  tokens={editingQuestion.correctTokens}
                  onChange={(next) =>
                    setEditingQuestion({ ...editingQuestion, correctTokens: next })
                  }
                />
                <TokenListInput
                  key={`edit-fill-dist-${editingQuestion.id}`}
                  placeholder="كلمات مموّهة إضافية (افصل بـ | أو ،)"
                  tokens={editingQuestion.distractorTokens}
                  onChange={(next) =>
                    setEditingQuestion({ ...editingQuestion, distractorTokens: next })
                  }
                />
              </div>
            )}

            {editingQuestion.type === 'drag_word' && (
              <div className="space-y-2.5">
                <TokenListInput
                  key={`edit-word-correct-${editingQuestion.id}`}
                  placeholder="الكلمات/الحروف الصحيحة (افصل بـ | أو ،)"
                  tokens={editingQuestion.correctTokens}
                  onChange={(next) =>
                    setEditingQuestion({ ...editingQuestion, correctTokens: next })
                  }
                />
                <TokenListInput
                  key={`edit-word-dist-${editingQuestion.id}`}
                  placeholder="كلمات/حروف مموّهة (افصل بـ | أو ،)"
                  tokens={editingQuestion.distractorTokens}
                  onChange={(next) =>
                    setEditingQuestion({ ...editingQuestion, distractorTokens: next })
                  }
                />
                <div className="flex flex-wrap gap-4 text-xs text-[#444746] dark:text-[#B6C0D2]">
                  <label className="flex items-center gap-1.5 font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingQuestion.ordered !== false}
                      onChange={(e) =>
                        setEditingQuestion({ ...editingQuestion, ordered: e.target.checked })
                      }
                      className="accent-[#3949AB]"
                    />
                    ترتيب محدد
                  </label>
                  <label className="flex items-center gap-1.5 font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingQuestion.ltrTokens === true}
                      onChange={(e) =>
                        setEditingQuestion({ ...editingQuestion, ltrTokens: e.target.checked })
                      }
                      className="accent-[#3949AB]"
                    />
                    رموز لاتينية (LTR)
                  </label>
                </div>
              </div>
            )}

            {editingQuestion.type === 'classify' && (
              <div className="space-y-2.5">
                <TokenListInput
                  key={`edit-classify-cats-${editingQuestion.id}`}
                  placeholder="أسماء الصناديق (2 إلى 4 — افصل بـ | أو ،)"
                  tokens={editingQuestion.categories}
                  onChange={(next) =>
                    setEditingQuestion({ ...editingQuestion, categories: next.slice(0, 4) })
                  }
                />
                <div className="space-y-1.5 max-h-48 overflow-y-auto custom-scroll pr-0.5">
                  {(editingQuestion.classifyItems || []).map((it, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                      <Input
                        placeholder={`بطاقة ${idx + 1}`}
                        value={it.text}
                        onChange={(e) => {
                          const next = [...(editingQuestion.classifyItems || [])];
                          next[idx] = { ...next[idx], text: e.target.value };
                          setEditingQuestion({ ...editingQuestion, classifyItems: next });
                        }}
                        className="col-span-7 py-1.5 text-xs"
                      />
                      <select
                        value={it.categoryIndex}
                        onChange={(e) => {
                          const next = [...(editingQuestion.classifyItems || [])];
                          next[idx] = { ...next[idx], categoryIndex: Number(e.target.value) };
                          setEditingQuestion({ ...editingQuestion, classifyItems: next });
                        }}
                        className="col-span-5 py-1.5 px-2.5 rounded-[12px] bg-white dark:bg-[#171D29] border border-[#C4C7C5] dark:border-[#39445C] text-xs font-bold text-[#1F1F1F] dark:text-[#E6EAF2] outline-none"
                      >
                        {(editingQuestion.categories?.length
                          ? editingQuestion.categories
                          : ['المجموعة 1', 'المجموعة 2']
                        ).map((cat, cIdx) => (
                          <option key={cIdx} value={cIdx}>
                            {cat || `صندوق ${cIdx + 1}`}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {editingQuestion.type === 'ordering' && (
              <div className="space-y-2.5">
                <Input
                  placeholder="توجيه الترتيب (مثال: من الأصغر إلى الأكبر)"
                  value={editingQuestion.orderDirectionLabel || ''}
                  onChange={(e) =>
                    setEditingQuestion({
                      ...editingQuestion,
                      orderDirectionLabel: e.target.value,
                    })
                  }
                />
                <TokenListInput
                  key={`edit-ordering-items-${editingQuestion.id}`}
                  placeholder="العناصر بالترتيب الصحيح (افصل بـ | أو ،)"
                  tokens={editingQuestion.orderItems}
                  onChange={(next) =>
                    setEditingQuestion({ ...editingQuestion, orderItems: next.slice(0, 8) })
                  }
                />
              </div>
            )}

            {editingQuestion.type === 'find_error' && (
              <div className="space-y-2.5">
                <TokenListInput
                  key={`edit-error-segs-${editingQuestion.id}`}
                  placeholder="أجزاء العبارة أو المعادلة (افصل بـ | أو ،)"
                  tokens={editingQuestion.errorSegments}
                  onChange={(next) =>
                    setEditingQuestion({ ...editingQuestion, errorSegments: next.slice(0, 12) })
                  }
                />
                <div className="flex items-center gap-2">
                  <label className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2] shrink-0">
                    الجزء الخاطئ:
                  </label>
                  <select
                    value={editingQuestion.errorIndex ?? 0}
                    onChange={(e) =>
                      setEditingQuestion({
                        ...editingQuestion,
                        errorIndex: Number(e.target.value),
                      })
                    }
                    className="flex-1 py-2 px-3 rounded-[12px] bg-white dark:bg-[#171D29] border border-[#C4C7C5] dark:border-[#39445C] text-xs font-bold text-[#1F1F1F] dark:text-[#E6EAF2] outline-none"
                  >
                    {(editingQuestion.errorSegments || []).map((seg, idx) => (
                      <option key={idx} value={idx}>
                        #{idx + 1}: {seg || '(فارغ)'}
                      </option>
                    ))}
                  </select>
                </div>
                <TokenListInput
                  key={`edit-error-fixes-${editingQuestion.id}`}
                  placeholder="خيارات التصحيح (افصل بـ | أو ،)"
                  tokens={editingQuestion.correctionOptions}
                  onChange={(next) =>
                    setEditingQuestion({
                      ...editingQuestion,
                      correctionOptions: next.slice(0, 4),
                    })
                  }
                />
                <div className="flex items-center gap-2">
                  <label className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2] shrink-0">
                    التصحيح الصحيح:
                  </label>
                  <select
                    value={editingQuestion.correctCorrectionIndex ?? 0}
                    onChange={(e) =>
                      setEditingQuestion({
                        ...editingQuestion,
                        correctCorrectionIndex: Number(e.target.value),
                      })
                    }
                    className="flex-1 py-2 px-3 rounded-[12px] bg-white dark:bg-[#171D29] border border-[#C4C7C5] dark:border-[#39445C] text-xs font-bold text-[#1F1F1F] dark:text-[#E6EAF2] outline-none"
                  >
                    {(editingQuestion.correctionOptions || []).map((opt, idx) => (
                      <option key={idx} value={idx}>
                        #{idx + 1}: {opt || '(فارغ)'}
                      </option>
                    ))}
                  </select>
                </div>
                <label className="flex items-center gap-1.5 text-xs font-bold text-[#444746] dark:text-[#B6C0D2] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingQuestion.ltrTokens === true}
                    onChange={(e) =>
                      setEditingQuestion({ ...editingQuestion, ltrTokens: e.target.checked })
                    }
                    className="accent-[#3949AB]"
                  />
                  عرض كمعادلة لاتينية (LTR)
                </label>
              </div>
            )}

            <div className="flex justify-end gap-3 pt-3 border-t border-[#E0E2EC] dark:border-[#2C3548]">
              <Button variant="ghost" onClick={() => setEditingQuestion(null)}>
                إلغاء
              </Button>
              <Button onClick={saveEditedQuestion} icon={Check}>
                حفظ التعديلات
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* In-App Confirmation Modal */}
      <Modal
        isOpen={confirmDialog !== null}
        onClose={() => setConfirmDialog(null)}
        title={confirmDialog?.title || 'تأكيد'}
        maxWidth="lg"
      >
        <div className="space-y-6">
          <p className="text-[#444746] dark:text-[#B6C0D2] font-medium text-lg">{confirmDialog?.message}</p>
          <div className="flex justify-end gap-3">
            <Button variant="ghost" onClick={() => setConfirmDialog(null)}>
              إلغاء
            </Button>
            <Button variant="danger" onClick={() => confirmDialog?.onConfirm()}>
              تأكيد الحذف
            </Button>
          </div>
        </div>
      </Modal>

      {/* Gemini Riddle Modal */}
      <Modal isOpen={view === 'riddle'} onClose={() => setView('home')} title="لغز الذكاء الاصطناعي">
        <div className="text-center">
          {isRiddleLoading ? (
            <div className="py-12 flex flex-col items-center">
              <Sparkles className="animate-spin text-[#5E35B1] dark:text-[#CE93D8] mb-4" size={48} />
              <p className="text-[#444746] dark:text-[#B6C0D2] animate-pulse">جاري صياغة لغز فيزيائي...</p>
            </div>
          ) : riddleData ? (
            <div className="space-y-6">
              <div className="bg-[#EDE7F6]/60 p-8 rounded-[24px] border border-[#D1C4E9] dark:border-[#4B3675]">
                <h3 className="text-2xl font-bold text-[#311B92] dark:text-[#D1C4E9] mb-4 leading-relaxed">
                  {riddleData.question}
                </h3>

                {!showRiddleAnswer ? (
                  <Button
                    onClick={() => setShowRiddleAnswer(true)}
                    variant="secondary"
                    icon={Brain}
                    className="mx-auto mt-6"
                  >
                    كشف الإجابة
                  </Button>
                ) : (
                  <div className="bg-[#E6F4EA] dark:bg-[#0F2E24] p-6 rounded-2xl border border-[#A8DAB5] dark:border-[#1E5641] mt-6 animate-pop-success">
                    <p className="text-lg font-bold text-[#00553B] dark:text-[#86EFAC]">{riddleData.answer}</p>
                  </div>
                )}
              </div>

              <div className="flex gap-3 justify-center">
                <Button onClick={generateRiddle} variant="primary" icon={RotateCcw}>
                  لغز آخر
                </Button>
                <Button onClick={() => setView('home')} variant="ghost">
                  عودة
                </Button>
              </div>
            </div>
          ) : (
            <div className="py-8 space-y-4">
              <p className="text-[#BA1A1A] dark:text-[#FF8A80] font-medium">{riddleError || 'حدث خطأ أثناء التوليد'}</p>
              <Button onClick={generateRiddle}>حاول مرة أخرى</Button>
            </div>
          )}
        </div>
      </Modal>

      {/* Lazy Supervisor Tools & Comms Modals */}
      <React.Suspense fallback={null}>
        {isStudentShareModalOpen && (
          <StudentAppShareModal
            isOpen={isStudentShareModalOpen}
            onClose={() => setIsStudentShareModalOpen(false)}
            onOpenPreview={() => onEnterStudentView('student_app', { teacherPreview: true })}
            onNotify={showToast}
          />
        )}

        {isSupervisorShareModalOpen && (
          <SupervisorAppShareModal
            isOpen={isSupervisorShareModalOpen}
            onClose={() => setIsSupervisorShareModalOpen(false)}
            onNotify={showToast}
          />
        )}

        {isSuggestionsModalOpen && (
          <SupervisorSuggestionsModal
            isOpen={isSuggestionsModalOpen}
            onClose={() => setIsSuggestionsModalOpen(false)}
            user={firebaseUser}
            onNotify={showToast}
            onMessageStudent={(target) => {
              setCommsDirectTarget(target);
              setCommsInitialTab('direct');
              setIsCommsModalOpen(true);
            }}
          />
        )}

        {isCommsModalOpen && (
          <SupervisorCommsAndPollsModal
            isOpen={isCommsModalOpen}
            onClose={() => setIsCommsModalOpen(false)}
            user={firebaseUser}
            initialTab={commsInitialTab}
            initialDirectTarget={commsDirectTarget}
            onNotify={showToast}
          />
        )}

        {isConnectedStudentsModalOpen && (
          <ConnectedStudentsModal
            isOpen={isConnectedStudentsModalOpen}
            onClose={() => setIsConnectedStudentsModalOpen(false)}
            user={firebaseUser}
            onNotify={showToast}
            onMessageStudent={(target) => {
              setCommsDirectTarget(target);
              setCommsInitialTab('direct');
              setIsCommsModalOpen(true);
            }}
          />
        )}

        {isAppReleaseModalOpen && (
          <Modal
            isOpen={isAppReleaseModalOpen}
            onClose={() => setIsAppReleaseModalOpen(false)}
            title="رابط رفع وتحميل تطبيق تحدي الفيزياء"
            maxWidth="max-w-3xl"
          >
            <AppReleasePortal
              user={firebaseUser}
              isEmbeddedModal
              onNotify={showToast}
            />
          </Modal>
        )}
      </React.Suspense>
    </div>
  );
};

export default SupervisorApp;