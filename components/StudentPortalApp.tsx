import React, { useEffect, useMemo, useRef, useState } from 'react';
import { User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  BellOff,
  CheckCheck,
  CheckCircle2,
  CheckSquare,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  Hash,
  History,
  Home,
  Lightbulb,
  Loader2,
  LogIn,
  LogOut,
  Mail,
  Megaphone,
  MessageSquarePlus,
  Play,
  Send,
  Smartphone,
  Sparkles,
  Trash2,
  UserCheck,
  Volume2,
  VolumeX,
  Vote,
  X,
  ArrowRight,
} from 'lucide-react';
import { Button, Card, Input, Modal } from './UI';
import {
  db,
  handleFirestoreError,
  OperationType,
  signInStudentWithGoogle,
  signOutStudent,
} from '../firebase';
import { resolveApiUrl } from '../utils/apiClient';
import {
  getStudentDeviceIdentity,
  validateStrictStudentIdentity,
} from '../utils/deviceIdentity';
import { type StudentNotificationTab } from '../utils/routeHelpers';
import {
  claimChallengeNotificationPopup,
  isCapacitorNativeApp,
  registerCapacitorNativePush,
  showCapacitorLocalChallengeNotification,
} from '../utils/capacitorStudentBridge';
import {
  ChallengeInvite,
  GRADE_LEVEL_LABELS,
  GRADE_LEVEL_LIST,
  GradeLevel,
  SUGGESTION_CATEGORY_LABELS,
  StudentAchievement,
  StudentMessage,
  StudentPoll,
  StudentPollVote,
  StudentProfile,
  StudentSuggestion,
  SuggestionCategory,
  getLiveGameModeDisplayLabel,
} from '../types';
import {
  StudentAchievementStars,
  StudentAchievementsStrip,
} from './challenges/KnockoutWheelTournament';
import { playNotificationChime } from '../utils/soundEffects';

export const STUDENT_PROFILE_STORAGE_KEY = 'student_app_profile_v1';
const FIRST_LAUNCH_WELCOME_KEY = 'physics_challenge_welcome_v1_ack';

interface StudentPortalAppProps {
  user: FirebaseUser | null;
  authReady: boolean;
  isTeacherPreview?: boolean;
  requestedTab?: StudentNotificationTab;
  requestedTabNonce?: number;
  onBackToTeacher?: () => void;
  onEnterLiveRoom: (sessionId: string, profile: StudentProfile | null) => void;
  onOpenDownload?: () => void;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

const LEVEL_CLASS_PRESETS: Record<GradeLevel, string[]> = {
  '1am': ['1م1', '1م2', '1م3', '1م4'],
  '2am': ['2م1', '2م2', '2م3', '2م4'],
  '3am': ['3م1', '3م2', '3م3', '3م4'],
  '4am': ['4م1', '4م2', '4م3', '4م4'],
};

const SUGGESTION_CATEGORIES: SuggestionCategory[] = [
  'new_challenge',
  'app_improvement',
  'questions',
  'bug',
];

function extractRoomCode(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    if (
      /^https?:\/\//i.test(trimmed) ||
      trimmed.includes('session=') ||
      trimmed.includes('code=') ||
      trimmed.includes('room=')
    ) {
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
    }
  } catch {
    // fallback to plain code cleanup
  }
  return trimmed.toUpperCase().replace(/[^A-Z0-9_-]/g, '');
}

function saveLocalStudentProfile(profile: StudentProfile | null) {
  try {
    if (!profile) {
      localStorage.removeItem(STUDENT_PROFILE_STORAGE_KEY);
      return;
    }
    localStorage.setItem(
      STUDENT_PROFILE_STORAGE_KEY,
      JSON.stringify({
        uid: profile.uid,
        email: profile.email,
        fullName: profile.fullName,
        level: profile.level,
        className: profile.className,
        gender: profile.gender,
      })
    );
  } catch {
    // ignore storage errors
  }
}

function getTimestampMillis(ts: unknown): number {
  if (typeof ts === 'number') return ts;
  if (ts && typeof ts === 'object') {
    const obj = ts as { toMillis?: () => number; seconds?: number };
    if (typeof obj.toMillis === 'function') return obj.toMillis();
    if (typeof obj.seconds === 'number') return obj.seconds * 1000;
  }
  return 0;
}

const NOTIF_HISTORY_STORAGE_PREFIX = 'student_challenge_notif_history_v1_';

interface ChallengeNotificationRecord {
  inviteId: string;
  sessionId: string;
  title: string;
  supervisorName: string;
  className: string;
  level: GradeLevel;
  gameMode: ChallengeInvite['gameMode'];
  arenaTheme?: ChallengeInvite['arenaTheme'];
  status: ChallengeInvite['status'];
  pingNonce: number;
  timestampMs: number;
  read: boolean;
}

function getNotifHistoryStorageKey(uid: string, level: GradeLevel): string {
  return `${NOTIF_HISTORY_STORAGE_PREFIX}${uid}_${level}`;
}

function loadLocalNotifHistory(uid: string, level: GradeLevel): ChallengeNotificationRecord[] {
  try {
    const raw = localStorage.getItem(getNotifHistoryStorageKey(uid, level));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is ChallengeNotificationRecord =>
          Boolean(item && typeof item === 'object' && typeof item.inviteId === 'string')
      )
      .slice(0, 40);
  } catch {
    return [];
  }
}

function saveLocalNotifHistory(
  uid: string,
  level: GradeLevel,
  items: ChallengeNotificationRecord[]
) {
  try {
    localStorage.setItem(
      getNotifHistoryStorageKey(uid, level),
      JSON.stringify(items.slice(0, 40))
    );
  } catch {
    // ignore storage quota errors
  }
}

const READ_MESSAGES_STORAGE_PREFIX = 'student_read_messages_v1_';
const SEEN_POLLS_STORAGE_PREFIX = 'student_seen_polls_v1_';
const HIDDEN_MESSAGES_STORAGE_PREFIX = 'student_hidden_messages_v1_';
const DISMISSED_HISTORY_STORAGE_PREFIX = 'student_dismissed_history_v1_';
const SEEN_INVITE_FINGERPRINTS_STORAGE_PREFIX = 'student_seen_invite_fingerprints_v1_';

function getHistoryDismissKey(inviteId: string, pingNonce = 0): string {
  const normalizedNonce = Number.isFinite(pingNonce) && pingNonce >= 0 ? Math.floor(pingNonce) : 0;
  return `${inviteId}:${normalizedNonce}`;
}

function loadSeenInviteFingerprints(uid: string): Map<string, number> {
  try {
    const raw = localStorage.getItem(`${SEEN_INVITE_FINGERPRINTS_STORAGE_PREFIX}${uid}`);
    if (!raw) return new Map();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Map();
    const map = new Map<string, number>();
    parsed.forEach((entry) => {
      if (
        Array.isArray(entry) &&
        typeof entry[0] === 'string' &&
        typeof entry[1] === 'number' &&
        Number.isFinite(entry[1])
      ) {
        map.set(entry[0], entry[1]);
      }
    });
    return map;
  } catch {
    return new Map();
  }
}

function saveSeenInviteFingerprints(uid: string, map: Map<string, number>) {
  try {
    const entries = Array.from(map.entries()).slice(-100);
    localStorage.setItem(
      `${SEEN_INVITE_FINGERPRINTS_STORAGE_PREFIX}${uid}`,
      JSON.stringify(entries)
    );
  } catch {
    // ignore storage errors
  }
}

function loadLocalStringSet(key: string): Set<string> {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((v): v is string => typeof v === 'string'));
  } catch {
    return new Set();
  }
}

function saveLocalStringSet(key: string, values: Set<string>) {
  try {
    localStorage.setItem(key, JSON.stringify(Array.from(values).slice(-200)));
  } catch {
    // ignore storage errors
  }
}

type StudentBottomTab = 'home' | 'notifications' | 'messages' | 'polls' | 'suggestions';

function formatArabicNotifTime(timestampMs: number): string {
  if (!timestampMs || timestampMs <= 0) return 'سابقاً';
  const diffSec = Math.max(0, Math.floor((Date.now() - timestampMs) / 1000));
  if (diffSec < 60) return 'الآن';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `منذ ${diffMin} د`;
  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs < 24) return `منذ ${diffHrs} سا`;
  try {
    return new Intl.DateTimeFormat('ar-DZ', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(timestampMs));
  } catch {
    return new Date(timestampMs).toLocaleDateString();
  }
}

type PushStatus =
  | 'checking'
  | 'unsupported'
  | 'ios_install_required'
  | 'prompt'
  | 'denied'
  | 'active'
  | 'error';

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function uint8ArrayToBase64Url(buf: ArrayBuffer | null): string {
  if (!buf) return '';
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function showSwBannerNotification(
  title: string,
  body: string,
  sessionId: string,
  tab?: StudentNotificationTab
): Promise<void> {
  if (typeof window === 'undefined') return;
  if (isCapacitorNativeApp()) {
    await showCapacitorLocalChallengeNotification(title, body, { sessionId, tab });
    return;
  }
  if (!('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  const targetUrl = sessionId
    ? `/?student_app=1&session=${encodeURIComponent(sessionId)}`
    : tab
    ? `/?student_app=1&tab=${encodeURIComponent(tab)}`
    : '/?student_app=1';

  const options = {
    body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    dir: 'rtl' as const,
    lang: 'ar',
    tag: sessionId ? `challenge-${sessionId}` : tab ? `student-${tab}` : 'challenge-status',
    renotify: !sessionId,
    vibrate: [240, 120, 240],
    data: { url: targetUrl, sessionId, tab: tab || '' },
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
      ]);
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, options as NotificationOptions);
        return;
      }
    }
  } catch {
    // fallback below for desktop browsers without SW notification support
  }

  try {
    new Notification(title, {
      body,
      icon: '/pwa-192x192.png',
      dir: 'rtl',
      lang: 'ar',
      tag: options.tag,
    });
  } catch {
    // Mobile Chrome forbids direct new Notification() without SW
  }
}

const StudentAvatarIcon: React.FC<{ gender: 'male' | 'female'; size?: number }> = ({
  gender,
  size = 44,
}) => {
  if (gender === 'female') {
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <rect width="64" height="64" rx="20" fill="#FCE4EC" />
        <path
          d="M17 30C17 18.5 23.5 11 32 11C40.5 11 47 18.5 47 30V43C47 45.5 44.5 47 42 46L39 44H25L22 46C19.5 47 17 45.5 17 43V30Z"
          fill="#C2185B"
        />
        <path d="M14 56C14 47.5 21.8 42 32 42C42.2 42 50 47.5 50 56H14Z" fill="#EC407A" />
        <circle cx="32" cy="29" r="11" fill="#FDE1C8" />
        <path d="M21 27C23 20 27.5 17 32 17C36.5 17 41 20 43 27C39 24.5 35.5 23.5 32 23.5C28.5 23.5 25 24.5 21 27Z" fill="#AD1457" />
        <circle cx="28" cy="29" r="1.5" fill="#1F1F1F" />
        <circle cx="36" cy="29" r="1.5" fill="#1F1F1F" />
        <path d="M29 34C30.5 35.5 33.5 35.5 35 34" stroke="#9D174D" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <rect width="64" height="64" rx="20" fill="#E8EAF6" />
      <path d="M14 56C14 47.5 21.8 42 32 42C42.2 42 50 47.5 50 56H14Z" fill="#3949AB" />
      <circle cx="32" cy="29" r="11" fill="#FDE1C8" />
      <path d="M21 27C21 19 25.5 15 32 15C38.5 15 43 19 43 27C40 23.5 36.5 22 32 22C27.5 22 24 23.5 21 27Z" fill="#1E293B" />
      <circle cx="28" cy="29" r="1.5" fill="#1F1F1F" />
      <circle cx="36" cy="29" r="1.5" fill="#1F1F1F" />
      <path d="M29 34C30.5 35.5 33.5 35.5 35 34" stroke="#334155" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
};

export const StudentPortalApp: React.FC<StudentPortalAppProps> = ({
  user,
  authReady,
  isTeacherPreview = false,
  requestedTab,
  requestedTabNonce = 0,
  onBackToTeacher,
  onEnterLiveRoom,
  onOpenDownload,
  onNotify,
}) => {
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authErrorNote, setAuthErrorNote] = useState('');
  const [hasSeenFirstWelcome, setHasSeenFirstWelcome] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' && localStorage.getItem(FIRST_LAUNCH_WELCOME_KEY) === '1';
    } catch {
      return false;
    }
  });

  // Student Profile State
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [achievement, setAchievement] = useState<StudentAchievement | null>(null);
  const [isLoadingProfile, setIsLoadingProfile] = useState(false);
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  // Profile form fields
  const [formFullName, setFormFullName] = useState('');
  const [formLevel, setFormLevel] = useState<GradeLevel>('3am');
  const [formClassName, setFormClassName] = useState('');
  const [formGender, setFormGender] = useState<'male' | 'female' | ''>('');

  // Live Challenge Invites & Notification History
  const [invites, setInvites] = useState<ChallengeInvite[]>([]);
  const [notificationHistory, setNotificationHistory] = useState<ChallengeNotificationRecord[]>([]);
  const [historyFilter, setHistoryFilter] = useState<'all' | 'open' | 'finished'>('all');
  const [soundAlertsEnabled, setSoundAlertsEnabled] = useState<boolean>(true);
  const [pushStatus, setPushStatus] = useState<PushStatus>('checking');
  const [isActivatingPush, setIsActivatingPush] = useState<boolean>(false);
  const seenInviteFingerprintsRef = useRef<Map<string, number>>(new Map());
  const initialInvitesLoadedRef = useRef<boolean>(false);

  // Manual Room Code Input
  const [manualRoomCode, setManualRoomCode] = useState('');

  // Suggestions Modal & Student's Own Submitted Suggestions
  const [isSuggestionModalOpen, setIsSuggestionModalOpen] = useState(false);
  const [suggestionCategory, setSuggestionCategory] = useState<SuggestionCategory>('new_challenge');
  const [suggestionMessage, setSuggestionMessage] = useState('');
  const [isSubmittingSuggestion, setIsSubmittingSuggestion] = useState(false);
  const [mySuggestions, setMySuggestions] = useState<StudentSuggestion[]>([]);

  // Bottom Shortcut Navigation
  const [activeBottomTab, setActiveBottomTab] = useState<StudentBottomTab>('home');
  const soundAlertsEnabledRef = useRef<boolean>(soundAlertsEnabled);
  soundAlertsEnabledRef.current = soundAlertsEnabled;

  // Supervisor Direct & Broadcast Messages / Global Notifications
  const [directMessages, setDirectMessages] = useState<StudentMessage[]>([]);
  const [broadcastMessages, setBroadcastMessages] = useState<StudentMessage[]>([]);
  const [readMessageIds, setReadMessageIds] = useState<Set<string>>(() => new Set());
  const [hiddenMessageIds, setHiddenMessageIds] = useState<Set<string>>(() => new Set());
  const [dismissedHistoryKeys, setDismissedHistoryKeys] = useState<Set<string>>(() => new Set());
  const dismissedHistoryKeysRef = useRef<Set<string>>(new Set());
  const seenMessageIdsRef = useRef<Set<string>>(new Set());
  const initialDirectLoadedRef = useRef<boolean>(false);
  const initialBroadcastLoadedRef = useRef<boolean>(false);

  // Multi-select & delete state for Notifications and Messages
  const [isSelectingGlobalNotifs, setIsSelectingGlobalNotifs] = useState(false);
  const [selectedGlobalNotifIds, setSelectedGlobalNotifIds] = useState<Set<string>>(() => new Set());
  const [isSelectingHistory, setIsSelectingHistory] = useState(false);
  const [selectedHistoryInviteIds, setSelectedHistoryInviteIds] = useState<Set<string>>(() => new Set());
  const [isSelectingMessages, setIsSelectingMessages] = useState(false);
  const [selectedInboxMessageIds, setSelectedInboxMessageIds] = useState<Set<string>>(() => new Set());

  // Student Polls & Live Own Vote Status (tallies stored directly on studentPolls docs)
  const [polls, setPolls] = useState<StudentPoll[]>([]);
  const [myVotesByPoll, setMyVotesByPoll] = useState<Record<string, StudentPollVote | null>>({});
  const [seenPollIds, setSeenPollIds] = useState<Set<string>>(() => new Set());
  const [votingPollId, setVotingPollId] = useState<string | null>(null);
  const [pendingPollChoices, setPendingPollChoices] = useState<Record<string, number>>({});
  const seenPollsInitRef = useRef<Set<string>>(new Set());
  const initialPollsLoadedRef = useRef<boolean>(false);

  // Load persisted read/hidden/dismissed message & notification sets per student
  useEffect(() => {
    if (!user?.uid) {
      setReadMessageIds(new Set());
      setSeenPollIds(new Set());
      setHiddenMessageIds(new Set());
      setDismissedHistoryKeys(new Set());
      dismissedHistoryKeysRef.current = new Set();
      setIsSelectingGlobalNotifs(false);
      setSelectedGlobalNotifIds(new Set());
      setIsSelectingHistory(false);
      setSelectedHistoryInviteIds(new Set());
      setIsSelectingMessages(false);
      setSelectedInboxMessageIds(new Set());
      return;
    }
    setReadMessageIds(loadLocalStringSet(`${READ_MESSAGES_STORAGE_PREFIX}${user.uid}`));
    setSeenPollIds(loadLocalStringSet(`${SEEN_POLLS_STORAGE_PREFIX}${user.uid}`));
    setHiddenMessageIds(loadLocalStringSet(`${HIDDEN_MESSAGES_STORAGE_PREFIX}${user.uid}`));
    const loadedDismissed = loadLocalStringSet(`${DISMISSED_HISTORY_STORAGE_PREFIX}${user.uid}`);
    setDismissedHistoryKeys(loadedDismissed);
    dismissedHistoryKeysRef.current = loadedDismissed;
    setIsSelectingGlobalNotifs(false);
    setSelectedGlobalNotifIds(new Set());
    setIsSelectingHistory(false);
    setSelectedHistoryInviteIds(new Set());
    setIsSelectingMessages(false);
    setSelectedInboxMessageIds(new Set());
  }, [user?.uid]);

  const isEmbeddedWebView = useMemo(() => {
    if (typeof navigator === 'undefined') return false;
    return /(FBAN|FBAV|Instagram|Line\/|MicroMessenger|Snapchat|Musical_ly|TikTok|BytedanceWebview|; wv\))/i.test(
      navigator.userAgent || ''
    );
  }, []);

  const isIOSNonStandalone = useMemo(() => {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent || '';
    const isIOS =
      /iPad|iPhone|iPod/.test(ua) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as unknown as { standalone?: boolean }).standalone === true;
    return isIOS && !isStandalone;
  }, []);

  // 1) Subscribe to this student's own Firestore profile (/studentProfiles/{uid})
  useEffect(() => {
    if (!authReady) return;
    if (!user || !user.emailVerified) {
      setProfile(null);
      setIsLoadingProfile(false);
      return;
    }

    setIsLoadingProfile(true);
    const profilePath = `studentProfiles/${user.uid}`;
    const unsub = onSnapshot(
      doc(db, 'studentProfiles', user.uid),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as StudentProfile;
          setProfile(data);
          saveLocalStudentProfile(data);
          setFormFullName(data.fullName || user.displayName || '');
          setFormLevel(data.level || '3am');
          setFormClassName(data.className || '');
          setFormGender(data.gender || 'male');
          setIsEditingProfile(false);
        } else {
          setProfile(null);
          setFormFullName(user.displayName || '');
          setFormLevel('3am');
          setFormClassName('');
          setFormGender('');
          setIsEditingProfile(true);
        }
        setIsLoadingProfile(false);
      },
      (error) => {
        setIsLoadingProfile(false);
        try {
          handleFirestoreError(error, OperationType.GET, profilePath);
        } catch {
          onNotify('تعذر تحميل ملفك الشخصي، تأكد من الاتصال بالإنترنت.', 'error');
        }
      }
    );

    return () => unsub();
  }, [authReady, user?.uid, user?.emailVerified]);

  // 1b) Subscribe to this student's permanent tournament achievements (/studentAchievements/{uid})
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) {
      setAchievement(null);
      return;
    }
    const unsub = onSnapshot(
      doc(db, 'studentAchievements', user.uid),
      (snap) => {
        if (snap.exists()) {
          setAchievement(snap.data() as StudentAchievement);
        } else {
          setAchievement(null);
        }
      },
      () => {
        // Non-blocking if achievement doc does not exist yet
      }
    );
    return () => unsub();
  }, [authReady, user?.uid, user?.emailVerified]);

  // 2) Subscribe to Challenge Invites for student's grade level (feeds BOTH active rooms + past notification history)
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified || !profile) {
      setInvites([]);
      setNotificationHistory([]);
      initialInvitesLoadedRef.current = false;
      seenInviteFingerprintsRef.current.clear();
      return;
    }

    const validLevels: GradeLevel[] = ['1am', '2am', '3am', '4am'];
    if (!validLevels.includes(profile.level)) {
      setInvites([]);
      return;
    }

    // Hydrate persisted seen invite fingerprints & dismissed history keys so remounts never re-pop
    seenInviteFingerprintsRef.current = loadSeenInviteFingerprints(user.uid);
    const persistedDismissed = loadLocalStringSet(`${DISMISSED_HISTORY_STORAGE_PREFIX}${user.uid}`);
    if (persistedDismissed.size > 0 && dismissedHistoryKeysRef.current.size === 0) {
      dismissedHistoryKeysRef.current = persistedDismissed;
    }

    // Hydrate saved local device history immediately so past alerts appear without delay
    const initialCached = loadLocalNotifHistory(user.uid, profile.level).filter(
      (entry) =>
        !dismissedHistoryKeysRef.current.has(
          getHistoryDismissKey(entry.inviteId, entry.pingNonce)
        )
    );
    setNotificationHistory(initialCached);

    const q = query(
      collection(db, 'challengeInvites'),
      where('level', '==', profile.level)
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const allLevelInvites = snap.docs
          .map((d) => d.data() as ChallengeInvite)
          .filter((inv) => inv && inv.inviteId && inv.sessionId);

        const activeList = allLevelInvites
          .filter(
            (inv) =>
              inv.status === 'waiting' ||
              inv.status === 'countdown' ||
              inv.status === 'active'
          )
          .sort((a, b) => {
            const aClassMatch =
              a.className.trim().toLowerCase() === profile.className.trim().toLowerCase() ? 1 : 0;
            const bClassMatch =
              b.className.trim().toLowerCase() === profile.className.trim().toLowerCase() ? 1 : 0;
            if (aClassMatch !== bClassMatch) return bClassMatch - aClassMatch;
            return getTimestampMillis(b.updatedAt) - getTimestampMillis(a.updatedAt);
          });

        // Trigger notification chime & SW pop-up banner for newly arrived or re-pinged open rooms
        if (initialInvitesLoadedRef.current) {
          activeList.forEach((inv) => {
            const prevPing = seenInviteFingerprintsRef.current.get(inv.inviteId);
            const currentPing = inv.pingNonce ?? 0;
            const isBrandNew = prevPing === undefined;
            const isRepinged = prevPing !== undefined && currentPing > prevPing;

            if (isBrandNew || isRepinged) {
              if (soundAlertsEnabledRef.current) {
                playNotificationChime();
              }
              if (
                (isCapacitorNativeApp() ||
                  (typeof window !== 'undefined' &&
                    'Notification' in window &&
                    Notification.permission === 'granted')) &&
                claimChallengeNotificationPopup(inv.sessionId, currentPing)
              ) {
                void showSwBannerNotification(
                  `غرفة تحدٍّ مفتوحة: ${inv.title}`,
                  `${getLiveGameModeDisplayLabel(inv.gameMode, inv.arenaTheme)} · الرمز: ${inv.sessionId} — اضغط للدخول`,
                  inv.sessionId
                );
              }
            }
          });
        }

        const nextMap = new Map<string, number>(seenInviteFingerprintsRef.current);
        activeList.forEach((inv) => {
          const currentPing = inv.pingNonce ?? 0;
          const prevPing = nextMap.get(inv.inviteId);
          nextMap.set(inv.inviteId, prevPing !== undefined ? Math.max(prevPing, currentPing) : currentPing);
        });
        seenInviteFingerprintsRef.current = nextMap;
        saveSeenInviteFingerprints(user.uid, nextMap);
        initialInvitesLoadedRef.current = true;
        setInvites(activeList);

        // Merge cloud challenge records with local history so missed/finished alerts never disappear
        setNotificationHistory((prevState) => {
          const cached = prevState.length > 0 ? prevState : loadLocalNotifHistory(user.uid, profile.level);
          const mergedMap = new Map<string, ChallengeNotificationRecord>();
          cached.forEach((entry) => {
            if (
              !dismissedHistoryKeysRef.current.has(
                getHistoryDismissKey(entry.inviteId, entry.pingNonce)
              )
            ) {
              mergedMap.set(entry.inviteId, entry);
            }
          });

          allLevelInvites.forEach((inv) => {
            const currentPing = inv.pingNonce ?? 0;
            if (
              dismissedHistoryKeysRef.current.has(
                getHistoryDismissKey(inv.inviteId, currentPing)
              )
            ) {
              return;
            }
            const prev = mergedMap.get(inv.inviteId);
            const ts =
              getTimestampMillis(inv.updatedAt) ||
              getTimestampMillis(inv.createdAt) ||
              prev?.timestampMs ||
              Date.now();
            const repinged = prev ? currentPing > prev.pingNonce : false;
            mergedMap.set(inv.inviteId, {
              inviteId: inv.inviteId,
              sessionId: inv.sessionId,
              title: inv.title || prev?.title || 'تحدٍّ مباشر',
              supervisorName: inv.supervisorName || prev?.supervisorName || 'الأستاذ المشرف',
              className: inv.className || prev?.className || 'الجميع',
              level: inv.level,
              gameMode: inv.gameMode || prev?.gameMode || 'classic',
              ...(inv.arenaTheme || prev?.arenaTheme
                ? { arenaTheme: inv.arenaTheme || prev?.arenaTheme }
                : {}),
              status: inv.status,
              pingNonce: currentPing,
              timestampMs: ts,
              read: prev ? (repinged ? false : prev.read) : false,
            });
          });

          const sortedHistory = Array.from(mergedMap.values())
            .sort((a, b) => b.timestampMs - a.timestampMs)
            .slice(0, 40);

          saveLocalNotifHistory(user.uid, profile.level, sortedHistory);
          return sortedHistory;
        });
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'challengeInvites');
        } catch {
          // non-fatal
        }
      }
    );

    return () => unsub();
  }, [authReady, user?.uid, user?.emailVerified, profile?.level, profile?.className, soundAlertsEnabled]);

  // 3) Subscribe to student's own submitted suggestions
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) {
      setMySuggestions([]);
      return;
    }

    const q = query(collection(db, 'studentSuggestions'), where('uid', '==', user.uid));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const items = snap.docs
          .map((d) => d.data() as StudentSuggestion)
          .sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));
        setMySuggestions(items);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'studentSuggestions');
        } catch {
          // non-fatal
        }
      }
    );
    return () => unsub();
  }, [authReady, user?.uid, user?.emailVerified]);

  // 4) Subscribe to Direct Messages sent specifically to this student
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified || !profile) {
      setDirectMessages([]);
      initialDirectLoadedRef.current = false;
      return;
    }

    const q = query(collection(db, 'studentMessages'), where('targetUid', '==', user.uid));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as StudentMessage)
          .filter((m) => m && m.messageId)
          .sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));

        if (initialDirectLoadedRef.current) {
          const newest = list.find((m) => !seenMessageIdsRef.current.has(m.messageId));
          if (newest) {
            if (soundAlertsEnabledRef.current) {
              playNotificationChime();
            }
            if (
              isCapacitorNativeApp() ||
              (typeof window !== 'undefined' &&
                'Notification' in window &&
                Notification.permission === 'granted')
            ) {
              void showSwBannerNotification(
                `رسالة خاصة من الأستاذ: ${newest.title}`,
                newest.body.slice(0, 140),
                '',
                'messages'
              );
            }
          }
        }
        list.forEach((m) => seenMessageIdsRef.current.add(m.messageId));
        initialDirectLoadedRef.current = true;
        setDirectMessages(list);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'studentMessages');
        } catch {
          // non-fatal
        }
      }
    );
    return () => unsub();
  }, [authReady, user?.uid, user?.emailVerified, profile?.uid]);

  // 5) Subscribe to Broadcast Messages & Global Notifications for all students or this grade level
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified || !profile) {
      setBroadcastMessages([]);
      initialBroadcastLoadedRef.current = false;
      return;
    }

    const validLevels: GradeLevel[] = ['1am', '2am', '3am', '4am'];
    if (!validLevels.includes(profile.level)) {
      setBroadcastMessages([]);
      return;
    }

    const q = query(
      collection(db, 'studentMessages'),
      where('targetLevel', 'in', ['all', profile.level])
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as StudentMessage)
          .filter((m) => m && m.messageId && m.recipientType === 'broadcast')
          .sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));

        if (initialBroadcastLoadedRef.current) {
          const newest = list.find((m) => !seenMessageIdsRef.current.has(m.messageId));
          if (newest) {
            const isGlobalNotif = newest.kind === 'notification';
            if (soundAlertsEnabledRef.current) {
              playNotificationChime();
            }
            if (
              isCapacitorNativeApp() ||
              (typeof window !== 'undefined' &&
                'Notification' in window &&
                Notification.permission === 'granted')
            ) {
              void showSwBannerNotification(
                `${isGlobalNotif ? 'إشعار من الأستاذ' : 'رسالة جماعية'}: ${newest.title}`,
                newest.body.slice(0, 140),
                '',
                isGlobalNotif ? 'notifications' : 'messages'
              );
            }
          }
        }
        list.forEach((m) => seenMessageIdsRef.current.add(m.messageId));
        initialBroadcastLoadedRef.current = true;
        setBroadcastMessages(list);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'studentMessages');
        } catch {
          // non-fatal
        }
      }
    );
    return () => unsub();
  }, [authReady, user?.uid, user?.emailVerified, profile?.level]);

  // 6) Subscribe to Student Polls for all students or this grade level
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified || !profile) {
      setPolls([]);
      initialPollsLoadedRef.current = false;
      return;
    }

    const validLevels: GradeLevel[] = ['1am', '2am', '3am', '4am'];
    if (!validLevels.includes(profile.level)) {
      setPolls([]);
      return;
    }

    const q = query(
      collection(db, 'studentPolls'),
      where('targetLevel', 'in', ['all', profile.level])
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as StudentPoll)
          .filter((p) => p && p.pollId)
          .sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));

        if (initialPollsLoadedRef.current) {
          const newest = list.find(
            (p) => p.status === 'open' && !seenPollsInitRef.current.has(p.pollId)
          );
          if (newest) {
            if (soundAlertsEnabledRef.current) {
              playNotificationChime();
            }
            if (
              isCapacitorNativeApp() ||
              (typeof window !== 'undefined' &&
                'Notification' in window &&
                Notification.permission === 'granted')
            ) {
              void showSwBannerNotification(
                `استفتاء جديد: ${newest.title}`,
                'شارك برأيك الآن في تحدي الفيزياء!',
                '',
                'polls'
              );
            }
          }
        }
        list.forEach((p) => seenPollsInitRef.current.add(p.pollId));
        initialPollsLoadedRef.current = true;
        setPolls(list);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'studentPolls');
        } catch {
          // non-fatal
        }
      }
    );
    return () => unsub();
  }, [authReady, user?.uid, user?.emailVerified, profile?.level]);

  // 7) Subscribe ONLY to the current student's own vote document on top 10 polls (privacy-preserving)
  const studentWatchedPollIdsKey = useMemo(
    () =>
      polls
        .slice(0, 10)
        .map((p) => p.pollId)
        .join(','),
    [polls]
  );

  useEffect(() => {
    if (!authReady || !user || !user.emailVerified || !studentWatchedPollIdsKey) return;
    const pollIds = studentWatchedPollIdsKey.split(',').filter(Boolean);
    const unsubs = pollIds.map((pollId) => {
      const ownVoteRef = doc(db, 'studentPolls', pollId, 'votes', user.uid);
      return onSnapshot(
        ownVoteRef,
        (snap) => {
          const vote = snap.exists() ? (snap.data() as StudentPollVote) : null;
          setMyVotesByPoll((prev) => ({ ...prev, [pollId]: vote }));
        },
        () => {
          // non-fatal
        }
      );
    });
    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, user?.uid, user?.emailVerified, studentWatchedPollIdsKey]);

  const handleGoogleSignIn = async () => {
    setIsSigningIn(true);
    setAuthErrorNote('');
    try {
      await signInStudentWithGoogle();
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user') {
        setAuthErrorNote('تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية.');
      } else if (code === 'auth/popup-blocked') {
        setAuthErrorNote('المتصفح منع النافذة المنبثقة. اسمح بالنوافذ المنبثقة ثم أعد المحاولة.');
      } else {
        setAuthErrorNote('تعذر تسجيل الدخول بحساب Google. افتح التطبيق في Chrome أو Safari وأعد المحاولة.');
      }
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !user.emailVerified || !user.email) return;

    const validation = validateStrictStudentIdentity({
      fullName: formFullName,
      className: formClassName,
      gender: formGender,
    });
    if (validation.ok === false) {
      onNotify(validation.error, 'error');
      return;
    }
    const cleanName = validation.fullName;
    const cleanClass = validation.className;
    const validatedGender = validation.gender;

    setIsSavingProfile(true);
    const profilePath = `studentProfiles/${user.uid}`;
    try {
      if (profile) {
        await updateDoc(doc(db, 'studentProfiles', user.uid), {
          fullName: cleanName,
          level: formLevel,
          className: cleanClass,
          gender: validatedGender,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'studentProfiles', user.uid), {
          uid: user.uid,
          email: user.email,
          fullName: cleanName,
          level: formLevel,
          className: cleanClass,
          gender: validatedGender,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      try {
        localStorage.setItem(FIRST_LAUNCH_WELCOME_KEY, '1');
      } catch {
        // ignore storage errors
      }
      setHasSeenFirstWelcome(true);
      onNotify('تم حفظ بياناتك بنجاح! ستصلك إشعارات تحديات مستواك تلقائياً.');
      setIsEditingProfile(false);
    } catch (error) {
      try {
        handleFirestoreError(
          error,
          profile ? OperationType.UPDATE : OperationType.CREATE,
          profilePath
        );
      } catch {
        onNotify('تعذر حفظ البيانات. تحقق من الاتصال وحاول مجدداً.', 'error');
      }
    } finally {
      setIsSavingProfile(false);
    }
  };

  const resolvePublicVapidKey = async (): Promise<string> => {
    try {
      const apiRes = await fetch(resolveApiUrl('/api/push/public-key'));
      if (apiRes.ok) {
        const json = (await apiRes.json()) as { publicKey?: string | null };
        if (json.publicKey && json.publicKey.length >= 60) {
          return json.publicKey;
        }
      }
    } catch {
      // ignore local endpoint error and fallback to Firestore public config
    }

    try {
      const cfgSnap = await getDoc(doc(db, 'appPushConfig', 'public'));
      const key = cfgSnap.exists() ? String(cfgSnap.data()?.publicKey || '').trim() : '';
      if (key.length >= 60) return key;
    } catch {
      // ignore
    }
    return '';
  };

  const syncPhonePushSubscription = async (
    targetProfile: StudentProfile,
    askPermissionIfDefault: boolean
  ) => {
    if (typeof window === 'undefined') return;

    if (isCapacitorNativeApp()) {
      setIsActivatingPush(askPermissionIfDefault);
      try {
        const reg = await registerCapacitorNativePush({
          askPermission: askPermissionIfDefault,
        });
        if (reg.permission === 'denied') {
          setPushStatus('denied');
          if (askPermissionIfDefault) {
            onNotify('الإشعارات محظورة من إعدادات الهاتف. يرجى السماح للإشعارات من إعدادات التطبيق.', 'error');
          }
          return;
        }
        if (reg.permission !== 'granted') {
          setPushStatus('prompt');
          return;
        }

        if (!reg.token) {
          setPushStatus('error');
          if (askPermissionIfDefault) {
            onNotify(
              'تعذر استلام رمز إشعارات FCM من خدمات Google Play. تأكد من اتصال الهاتف بالإنترنت ثم أعد المحاولة.',
              'error'
            );
          }
          return;
        }

        await setDoc(doc(db, 'studentPushSubscriptions', targetProfile.uid), {
          uid: targetProfile.uid,
          level: targetProfile.level,
          className: targetProfile.className.slice(0, 60),
          platform: 'android',
          fcmToken: reg.token.slice(0, 512),
          userAgent: (navigator.userAgent || 'capacitor-android').slice(0, 180),
          updatedAt: serverTimestamp(),
        });

        setPushStatus('active');
        if (askPermissionIfDefault) {
          setSoundAlertsEnabled(true);
          onNotify('تم تفعيل إشعارات الأندرويد الفورية والدخول المباشر للغرفة بنجاح!');
          void showCapacitorLocalChallengeNotification(
            'تم تفعيل إشعارات تحدي الفيزياء!',
            `ستصلك هنا تنبيهات تحديات ${GRADE_LEVEL_LABELS[targetProfile.level]} للدخول المباشر.`,
            ''
          );
        }
      } catch (err) {
        console.warn('[StudentPortalApp] Android push setup failed:', err);
        setPushStatus('error');
        if (askPermissionIfDefault) {
          onNotify('تعذر تفعيل إشعارات الأندرويد. تحقق من أذونات الإشعارات.', 'error');
        }
      } finally {
        setIsActivatingPush(false);
      }
      return;
    }

    if (isIOSNonStandalone) {
      setPushStatus('ios_install_required');
      if (askPermissionIfDefault) {
        onNotify(
          'على iPhone/iPad: أضف التطبيق أولاً إلى الشاشة الرئيسية ثم افتحه من الأيقونة لتفعيل الإشعارات.',
          'error'
        );
      }
      return;
    }

    if (
      !('Notification' in window) ||
      !('serviceWorker' in navigator) ||
      !('PushManager' in window)
    ) {
      setPushStatus('unsupported');
      return;
    }

    let permission: NotificationPermission = Notification.permission;
    if (permission === 'default') {
      if (!askPermissionIfDefault) {
        setPushStatus('prompt');
        return;
      }
      try {
        permission = await Notification.requestPermission();
      } catch {
        permission = 'default';
      }
    }

    if (permission === 'denied') {
      setPushStatus('denied');
      if (askPermissionIfDefault) {
        onNotify(
          'الإشعارات محظورة في إعدادات المتصفح. اسمح بالإشعارات من أيقونة القفل بجانب العنوان.',
          'error'
        );
      }
      return;
    }

    if (permission !== 'granted') {
      setPushStatus('prompt');
      return;
    }

    setIsActivatingPush(askPermissionIfDefault);
    try {
      const vapidPublicKey = await resolvePublicVapidKey();
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000)),
      ]);

      if (!reg || !('pushManager' in reg)) {
        setPushStatus('error');
        if (askPermissionIfDefault) {
          onNotify('يرجى إعادة تحميل الصفحة ثم تفعيل الإشعارات مرة أخرى.', 'error');
        }
        return;
      }

      if (!vapidPublicKey) {
        setPushStatus('error');
        if (askPermissionIfDefault) {
          onNotify(
            'لم يقم الأستاذ بتهيئة خادم الإشعارات الخلفية بعد. ستصلك الإشعارات عندما يكون التطبيق مفتوحاً.',
            'error'
          );
        }
        return;
      }

      let sub = await reg.pushManager.getSubscription();
      if (sub) {
        const existingAppKey = uint8ArrayToBase64Url(sub.options?.applicationServerKey || null);
        if (existingAppKey && existingAppKey !== vapidPublicKey) {
          await sub.unsubscribe().catch(() => false);
          sub = null;
        }
      }

      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
        });
      }

      const jsonSub = sub.toJSON();
      const endpoint = (jsonSub.endpoint || sub.endpoint || '').trim();
      const p256dh = (jsonSub.keys?.p256dh || '').trim();
      const authKey = (jsonSub.keys?.auth || '').trim();

      if (!endpoint || !p256dh || !authKey) {
        setPushStatus('error');
        return;
      }

      await setDoc(doc(db, 'studentPushSubscriptions', targetProfile.uid), {
        uid: targetProfile.uid,
        level: targetProfile.level,
        className: targetProfile.className.slice(0, 60),
        platform: 'web',
        endpoint: endpoint.slice(0, 1200),
        p256dh: p256dh.slice(0, 300),
        auth: authKey.slice(0, 150),
        userAgent: (navigator.userAgent || '').slice(0, 180),
        updatedAt: serverTimestamp(),
      });

      setPushStatus('active');
      if (askPermissionIfDefault) {
        setSoundAlertsEnabled(true);
        onNotify('تم تفعيل إشعارات شاشة الهاتف بنجاح! ستصلك الإشعارات حتى لو كان التطبيق مغلقاً.');
        void showSwBannerNotification(
          'تم تفعيل إشعارات التحديات!',
          `ستصلك هنا إشعارات تحديات ${GRADE_LEVEL_LABELS[targetProfile.level]} فور إطلاقها.`,
          ''
        );
      }
    } catch (err) {
      console.warn('[StudentPortalApp] Push subscription failed:', err);
      setPushStatus('error');
      if (askPermissionIfDefault) {
        onNotify('تعذر ربط إشعارات الخلفية في هذا المتصفح. جرب تحديث الصفحة أو فتحها عبر Chrome.', 'error');
      }
    } finally {
      setIsActivatingPush(false);
    }
  };

  useEffect(() => {
    if (!authReady || !user || !user.emailVerified || !profile) {
      return;
    }
    void syncPhonePushSubscription(profile, false);
  }, [authReady, user?.uid, user?.emailVerified, profile?.uid, profile?.level, profile?.className, isIOSNonStandalone]);

  // Real-time Student Presence & Device Heartbeat for Supervisor App
  useEffect(() => {
    if (isTeacherPreview || !authReady || !user || !user.emailVerified || !user.email || !profile) {
      return;
    }
    let stopped = false;

    const sendPresence = async (online: boolean) => {
      if (stopped) return;
      try {
        const identity = await getStudentDeviceIdentity();
        if (stopped) return;
        await setDoc(doc(db, 'studentPresence', user.uid), {
          uid: user.uid,
          email: user.email,
          fullName: profile.fullName.slice(0, 80),
          level: profile.level,
          className: profile.className.slice(0, 60),
          gender: profile.gender === 'female' ? 'female' : 'male',
          deviceId: identity.deviceId,
          deviceLabel: identity.deviceLabel.slice(0, 120),
          platform: identity.platform,
          isOnline: online,
          currentView: 'portal',
          lastSeenAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch {
        // non-fatal if offline or banned
      }
    };

    void sendPresence(true);
    const interval = setInterval(() => {
      if (document.visibilityState !== 'hidden') {
        void sendPresence(true);
      }
    }, 60_000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void sendPresence(true);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      stopped = true;
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [
    isTeacherPreview,
    authReady,
    user?.uid,
    user?.email,
    user?.emailVerified,
    profile?.uid,
    profile?.fullName,
    profile?.level,
    profile?.className,
    profile?.gender,
  ]);

  const handleToggleSoundOrEnablePush = async () => {
    if (profile && pushStatus !== 'active') {
      await syncPhonePushSubscription(profile, true);
      return;
    }
    setSoundAlertsEnabled((prev) => !prev);
  };

  const handleJoinManualCode = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = extractRoomCode(manualRoomCode);
    if (cleaned.length < 4) {
      onNotify('يرجى إدخال رمز غرفة صحيح (مثال: PHY-4821).', 'error');
      return;
    }
    onEnterLiveRoom(cleaned, profile);
  };

  const handleSubmitSuggestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !user.emailVerified || !user.email || !profile) return;
    const cleanMsg = suggestionMessage.trim().slice(0, 600);
    if (cleanMsg.length < 5) {
      onNotify('يرجى كتابة اقتراح واضح (5 أحرف على الأقل).', 'error');
      return;
    }

    setIsSubmittingSuggestion(true);
    const suggestionId = `sug_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const path = `studentSuggestions/${suggestionId}`;
    try {
      await setDoc(doc(db, 'studentSuggestions', suggestionId), {
        suggestionId,
        uid: user.uid,
        email: user.email,
        fullName: profile.fullName.slice(0, 80),
        level: profile.level,
        className: profile.className.slice(0, 60),
        gender: profile.gender,
        category: suggestionCategory,
        message: cleanMsg,
        status: 'new',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setSuggestionMessage('');
      setIsSuggestionModalOpen(false);
      onNotify('شكراً لك! تم إرسال اقتراحك بنجاح إلى الأستاذ.');
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.CREATE, path);
      } catch {
        onNotify('تعذر إرسال الاقتراح حالياً، حاول مرة أخرى.', 'error');
      }
    } finally {
      setIsSubmittingSuggestion(false);
    }
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      onNotify(`تم نسخ رمز الغرفة: ${code}`);
    } catch {
      onNotify(`رمز الغرفة: ${code}`);
    }
  };

  const markHistoryItemRead = (inviteId: string) => {
    if (!user?.uid || !profile?.level) return;
    setNotificationHistory((prev) => {
      const next = prev.map((item) =>
        item.inviteId === inviteId ? { ...item, read: true } : item
      );
      saveLocalNotifHistory(user.uid, profile.level, next);
      return next;
    });
  };

  const markAllHistoryRead = () => {
    if (!user?.uid || !profile?.level) return;
    setNotificationHistory((prev) => {
      const next = prev.map((item) => ({ ...item, read: true }));
      saveLocalNotifHistory(user.uid, profile.level, next);
      return next;
    });
  };

  const handleOpenRoomFromInvite = (sessionId: string, inviteId: string) => {
    markHistoryItemRead(inviteId);
    onEnterLiveRoom(sessionId, profile);
  };

  const unreadHistoryCount = useMemo(
    () => notificationHistory.filter((item) => !item.read).length,
    [notificationHistory]
  );

  const filteredNotificationHistory = useMemo(() => {
    if (historyFilter === 'open') {
      return notificationHistory.filter((item) => item.status !== 'finished');
    }
    if (historyFilter === 'finished') {
      return notificationHistory.filter((item) => item.status === 'finished');
    }
    return notificationHistory;
  }, [notificationHistory, historyFilter]);

  // Combine supervisor messages into Notifications vs Messages lists
  const allSupervisorMessages = useMemo(() => {
    const map = new Map<string, StudentMessage>();
    directMessages.forEach((m) => map.set(m.messageId, m));
    broadcastMessages.forEach((m) => map.set(m.messageId, m));
    return Array.from(map.values()).sort(
      (a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt)
    );
  }, [directMessages, broadcastMessages]);

  const supervisorNotifications = useMemo(
    () =>
      allSupervisorMessages.filter(
        (m) => m.kind === 'notification' && !hiddenMessageIds.has(m.messageId)
      ),
    [allSupervisorMessages, hiddenMessageIds]
  );

  const inboxMessages = useMemo(
    () =>
      allSupervisorMessages.filter(
        (m) => m.kind === 'message' && !hiddenMessageIds.has(m.messageId)
      ),
    [allSupervisorMessages, hiddenMessageIds]
  );

  const unreadSupervisorNotifCount = useMemo(
    () => supervisorNotifications.filter((m) => !readMessageIds.has(m.messageId)).length,
    [supervisorNotifications, readMessageIds]
  );

  const unreadMessagesCount = useMemo(
    () => inboxMessages.filter((m) => !readMessageIds.has(m.messageId)).length,
    [inboxMessages, readMessageIds]
  );

  const totalUnreadNotificationsBadge = unreadHistoryCount + unreadSupervisorNotifCount;

  const unvotedOpenPollsCount = useMemo(() => {
    if (!user?.uid) return 0;
    return polls.filter((poll) => {
      if (poll.status !== 'open') return false;
      const myVote = myVotesByPoll[poll.pollId];
      return !myVote;
    }).length;
  }, [polls, myVotesByPoll, user?.uid]);

  const unreadPollsBadge = useMemo(() => {
    if (unvotedOpenPollsCount > 0) return unvotedOpenPollsCount;
    return polls.filter((p) => !seenPollIds.has(p.pollId)).length;
  }, [unvotedOpenPollsCount, polls, seenPollIds]);

  const markMessagesAsRead = (ids: string[]) => {
    if (!user?.uid || ids.length === 0) return;
    setReadMessageIds((prev) => {
      const next = new Set<string>(prev);
      let changed = false;
      ids.forEach((id) => {
        if (!next.has(id)) {
          next.add(id);
          changed = true;
        }
      });
      if (!changed) return prev;
      saveLocalStringSet(`${READ_MESSAGES_STORAGE_PREFIX}${user.uid}`, next);
      return next;
    });
  };

  const markPollsAsSeen = (ids: string[]) => {
    if (!user?.uid || ids.length === 0) return;
    setSeenPollIds((prev) => {
      const next = new Set<string>(prev);
      let changed = false;
      ids.forEach((id) => {
        if (!next.has(id)) {
          next.add(id);
          changed = true;
        }
      });
      if (!changed) return prev;
      saveLocalStringSet(`${SEEN_POLLS_STORAGE_PREFIX}${user.uid}`, next);
      return next;
    });
  };

  const handleCastPollVote = async (poll: StudentPoll, optionIndex: number) => {
    if (!user || !user.emailVerified || !profile || poll.status !== 'open') return;
    if (votingPollId === poll.pollId) return;

    const existingMine = myVotesByPoll[poll.pollId] || null;
    if (existingMine) {
      onNotify('تم تأكيد تصويتك مسبقاً ولا يمكن تغييره.', 'error');
      return;
    }

    setVotingPollId(poll.pollId);
    const pollRef = doc(db, 'studentPolls', poll.pollId);
    const voteRef = doc(db, 'studentPolls', poll.pollId, 'votes', user.uid);
    const votePath = `studentPolls/${poll.pollId}/votes/${user.uid}`;

    try {
      await runTransaction(db, async (tx) => {
        const [pollSnap, voteSnap] = await Promise.all([tx.get(pollRef), tx.get(voteRef)]);
        if (!pollSnap.exists()) {
          throw new Error('POLL_NOT_FOUND');
        }
        const pollData = pollSnap.data() as StudentPoll;
        if (pollData.status !== 'open') {
          throw new Error('POLL_CLOSED');
        }
        if (voteSnap.exists()) {
          throw new Error('ALREADY_VOTED');
        }
        const optionsLen = Array.isArray(pollData.options) ? pollData.options.length : 0;
        if (optionIndex < 0 || optionIndex >= optionsLen) {
          throw new Error('INVALID_OPTION');
        }

        const counts: number[] = Array.from({ length: optionsLen }, (_, idx) => {
          const val = pollData.optionCounts?.[idx];
          return typeof val === 'number' && Number.isFinite(val) && val >= 0 ? Math.floor(val) : 0;
        });
        const baseTotal =
          typeof pollData.totalVotes === 'number' &&
          Number.isFinite(pollData.totalVotes) &&
          pollData.totalVotes >= 0
            ? Math.floor(pollData.totalVotes)
            : counts.reduce((sum, n) => sum + n, 0);

        counts[optionIndex] += 1;
        const totalVotes = baseTotal + 1;

        tx.set(voteRef, {
          pollId: poll.pollId,
          uid: user.uid,
          fullName: profile.fullName.slice(0, 80),
          level: profile.level,
          className: profile.className.slice(0, 60),
          optionIndex,
          votedAt: serverTimestamp(),
        });

        tx.update(pollRef, {
          optionCounts: counts,
          totalVotes,
          updatedAt: serverTimestamp(),
        });
      });

      setPendingPollChoices((prev) => {
        if (!(poll.pollId in prev)) return prev;
        const next = { ...prev };
        delete next[poll.pollId];
        return next;
      });
      onNotify('تم تأكيد صوتك في الاستفتاء بنجاح! ولا يمكن تغييره بعد الآن.');
      markPollsAsSeen([poll.pollId]);
    } catch (error) {
      if (error instanceof Error && error.message === 'ALREADY_VOTED') {
        onNotify('تم تأكيد تصويتك مسبقاً ولا يمكن تغييره.', 'error');
      } else {
        try {
          handleFirestoreError(error, OperationType.CREATE, votePath);
        } catch {
          onNotify('تعذر تسجيل صوتك حالياً. ربما تم إغلاق الاستفتاء.', 'error');
        }
      }
    } finally {
      setVotingPollId(null);
    }
  };

  const toggleIdInSet = (
    setter: React.Dispatch<React.SetStateAction<Set<string>>>,
    id: string
  ) => {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const hideSelectedMessages = (idsToHide: Set<string>, onCleared: () => void, kindLabel: string) => {
    if (!user?.uid || idsToHide.size === 0) return;
    const count = idsToHide.size;
    setHiddenMessageIds((prev) => {
      const next = new Set<string>(prev);
      idsToHide.forEach((id) => next.add(id));
      saveLocalStringSet(`${HIDDEN_MESSAGES_STORAGE_PREFIX}${user.uid}`, next);
      return next;
    });
    onCleared();
    onNotify(`تم حذف ${count} ${kindLabel} بنجاح.`);
  };

  const handleDeleteSelectedGlobalNotifs = () => {
    hideSelectedMessages(
      selectedGlobalNotifIds,
      () => {
        setSelectedGlobalNotifIds(new Set());
        setIsSelectingGlobalNotifs(false);
      },
      'إشعار عام'
    );
  };

  const handleDeleteSelectedInboxMessages = () => {
    hideSelectedMessages(
      selectedInboxMessageIds,
      () => {
        setSelectedInboxMessageIds(new Set());
        setIsSelectingMessages(false);
      },
      'رسالة'
    );
  };

  const handleDeleteSelectedHistory = () => {
    if (!user?.uid || !profile?.level || selectedHistoryInviteIds.size === 0) return;
    const keysToDismiss: string[] = [];
    notificationHistory.forEach((item) => {
      if (selectedHistoryInviteIds.has(item.inviteId)) {
        keysToDismiss.push(getHistoryDismissKey(item.inviteId, item.pingNonce));
      }
    });
    const count = selectedHistoryInviteIds.size;
    if (keysToDismiss.length > 0) {
      setDismissedHistoryKeys((prev) => {
        const next = new Set<string>(prev);
        keysToDismiss.forEach((key) => next.add(key));
        dismissedHistoryKeysRef.current = next;
        saveLocalStringSet(`${DISMISSED_HISTORY_STORAGE_PREFIX}${user.uid}`, next);
        return next;
      });
    }
    setNotificationHistory((prev) => {
      const next = prev.filter((item) => !selectedHistoryInviteIds.has(item.inviteId));
      saveLocalNotifHistory(user.uid, profile.level, next);
      return next;
    });
    setSelectedHistoryInviteIds(new Set());
    setIsSelectingHistory(false);
    onNotify(`تم حذف ${count} إشعار من سجل التحديات.`);
  };

  const handleSelectBottomTab = (tab: StudentBottomTab) => {
    setActiveBottomTab(tab);
    if (tab === 'messages' && unreadMessagesCount > 0) {
      markMessagesAsRead(inboxMessages.map((m) => m.messageId));
    }
    if (tab === 'notifications') {
      if (unreadSupervisorNotifCount > 0) {
        markMessagesAsRead(supervisorNotifications.map((m) => m.messageId));
      }
      if (unreadHistoryCount > 0) {
        markAllHistoryRead();
      }
    }
    if (tab === 'polls' && polls.length > 0) {
      markPollsAsSeen(polls.map((p) => p.pollId));
    }
  };

  useEffect(() => {
    if (requestedTab) {
      handleSelectBottomTab(requestedTab);
    }
  }, [requestedTab, requestedTabNonce]);

  // --- LOADING AUTH STATE ---
  if (!authReady || isLoadingProfile) {
    return (
      <div className="h-full flex items-center justify-center p-4">
        <div className="flex flex-col items-center gap-3 text-[#444746] dark:text-[#B6C0D2]">
          <Loader2 size={32} className="animate-spin text-[#3949AB] dark:text-[#A4B7FF]" />
          <p className="text-sm font-bold">جاري تجهيز تطبيق تحدي الفيزياء...</p>
        </div>
      </div>
    );
  }

  // --- FIRST-INSTALL WELCOME MESSAGE ---
  if (!isTeacherPreview && !hasSeenFirstWelcome && !profile) {
    return (
      <div className="h-full min-h-0 flex items-center justify-center p-2 sm:p-4 overflow-y-auto custom-scroll">
        <Card className="w-full max-w-lg p-5 sm:p-7 space-y-5 text-center bg-white dark:bg-[#171D29] border-2 border-[#3949AB]/20 dark:border-[#3F4D82]">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-[#E8EAF6] dark:bg-[#252E52] text-[#3949AB] dark:text-[#A4B7FF] flex items-center justify-center">
            <Sparkles size={32} />
          </div>

          <div className="space-y-2">
            <h2 className="text-xl sm:text-2xl font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
              مرحباً بك في تطبيق تحدي الفيزياء!
            </h2>
            <p className="text-xs sm:text-sm text-[#444746] dark:text-[#B6C0D2] leading-relaxed">
              تطبيقك الرسمي للتحديات المباشرة والاختبارات التفاعلية في مادة الفيزياء.
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-[#FFF3E0] dark:bg-[#2F2112] border border-[#FFCC80] dark:border-[#66461E] text-right space-y-2">
            <div className="flex items-center gap-2 text-[#B45309] dark:text-[#FBBF24] font-black text-sm">
              <AlertTriangle size={18} className="shrink-0" />
              <span>تنبيه هام قبل البدء</span>
            </div>
            <p className="text-xs sm:text-sm font-bold text-[#7A3800] dark:text-[#FFCC80] leading-relaxed">
              يرجى إدخال بياناتك الصحيحة والحقيقية عند التسجيل لأول مرة:
              <br />
              • <strong>الاسم واللقب</strong> الكاملان
              <br />
              • <strong>القسم</strong> والمستوى الدراسي
              <br />
              • <strong>الجنس</strong> (ذكر أو أنثى)
            </p>
            <p className="text-xs font-black text-[#93000A] dark:text-[#FFB4AB]">
              وفي حال إدخال بيانات غير صحيحة أو ناقصة أو مستعارة فلن يُقبل دخولك في التحديات!
            </p>
          </div>

          <Button
            fullWidth
            size="lg"
            icon={CheckCircle2}
            onClick={() => {
              try {
                localStorage.setItem(FIRST_LAUNCH_WELCOME_KEY, '1');
              } catch {
                // ignore storage errors
              }
              setHasSeenFirstWelcome(true);
            }}
          >
            فهمت، المتابعة لإدخال بياناتي الصحيحة
          </Button>
        </Card>
      </div>
    );
  }

  // --- STEP 1: GOOGLE SIGN-IN SCREEN ---
  if (!user || !user.emailVerified) {
    return (
      <div className="h-full min-h-0 flex items-center justify-center p-2 sm:p-4 overflow-y-auto custom-scroll">
        <Card className="w-full max-w-md p-5 sm:p-7 space-y-5 text-center bg-white dark:bg-[#171D29]">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-[#E8EAF6] dark:bg-[#252E52] text-[#3949AB] dark:text-[#A4B7FF] flex items-center justify-center">
            <Smartphone size={32} />
          </div>

          <div className="space-y-1.5">
            <h2 className="text-xl sm:text-2xl font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
              {user ? 'يلزم حساب Google موثّق البريد الإلكتروني' : 'تحدي الفيزياء للتحديات'}
            </h2>
            <p className="text-xs sm:text-sm text-[#444746] dark:text-[#B6C0D2] leading-relaxed">
              {user
                ? 'حسابك الحالي غير موثّق البريد الإلكتروني. يرجى تسجيل الخروج والدخول بحساب Google مفعّل للمتابعة.'
                : 'سجّل دخولك بحساب Google لتصلك إشعارات غرف التحديات المباشرة لمستواك وقسمك، وشاركنا اقتراحاتك لتطوير التحديات.'}
            </p>
          </div>

          {user && !user.emailVerified && (
            <div className="p-3 rounded-2xl bg-[#FFDAD6] dark:bg-[#3B171B] border border-[#F2B8B5] dark:border-[#692B31] text-[#93000A] dark:text-[#FFB4AB] text-xs font-bold space-y-2 text-right">
              <p>حسابك الحالي ({user.email || 'غير موثّق'}) بريده غير مفعّل. يرجى تسجيل الدخول بحساب Gmail مفعّل.</p>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                fullWidth
                icon={LogOut}
                onClick={async () => {
                  saveLocalStudentProfile(null);
                  try {
                    await signOutStudent();
                  } catch {
                    // ignore
                  }
                }}
              >
                تسجيل الخروج واختيار حساب آخر
              </Button>
            </div>
          )}

          {isEmbeddedWebView && (
            <div className="p-3 rounded-2xl bg-[#FFF3E0] dark:bg-[#2F2112] border border-[#FFCC80] dark:border-[#66461E] text-xs font-bold text-[#7A3800] dark:text-[#FFCC80] text-right">
              تنبيه: لتسجيل الدخول بحساب Google بسلاسة، افتح الرابط في متصفح Chrome أو Safari.
            </div>
          )}

          {authErrorNote && (
            <div className="p-3 rounded-2xl bg-[#FFDAD6] dark:bg-[#3B171B] text-xs font-bold text-[#93000A] dark:text-[#FFB4AB]">
              {authErrorNote}
            </div>
          )}

          <Button
            fullWidth
            size="lg"
            icon={LogIn}
            disabled={isSigningIn}
            onClick={handleGoogleSignIn}
          >
            {isSigningIn ? 'جاري تسجيل الدخول...' : 'تسجيل الدخول بحساب Google'}
          </Button>

          {!isCapacitorNativeApp() && onOpenDownload && (
            <Button
              type="button"
              fullWidth
              size="md"
              variant="secondary"
              icon={Download}
              onClick={onOpenDownload}
              className="border-[#0F766E]/40 text-[#0F766E] dark:text-[#6EE7B7]"
            >
              تحميل تطبيق الهاتف (APK) ونسخة الويندوز
            </Button>
          )}

          <div className="pt-2 border-t border-[#E0E2EC] dark:border-[#2C3548] flex items-center justify-center gap-3 text-xs text-[#747775] dark:text-[#8F99AD]">
            <span>إشعارات مباشرة</span>
            <span aria-hidden="true">·</span>
            <span>دخول فوري بلمسة</span>
            <span aria-hidden="true">·</span>
            <span>اقتراحات التلاميذ</span>
          </div>

          {isTeacherPreview && onBackToTeacher && (
            <button
              type="button"
              onClick={onBackToTeacher}
              className="inline-flex items-center justify-center gap-1.5 text-xs font-bold text-[#3949AB] dark:text-[#A4B7FF] hover:underline"
            >
              <ArrowRight size={14} />
              <span>إنهاء المعاينة والعودة لواجهة الأستاذ</span>
            </button>
          )}
        </Card>
      </div>
    );
  }

  // --- STEP 2: PROFILE SETUP / EDIT FORM ---
  if (!profile || isEditingProfile) {
    const classPresets = LEVEL_CLASS_PRESETS[formLevel];
    return (
      <div className="h-full min-h-0 flex items-center justify-center p-1 sm:p-4 overflow-y-auto custom-scroll">
        <Card className="w-full max-w-lg p-4 sm:p-6 bg-white dark:bg-[#171D29]">
          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E0E2EC] dark:border-[#2C3548]">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#E8EAF6] dark:bg-[#252E52] text-[#3949AB] dark:text-[#A4B7FF] flex items-center justify-center shrink-0">
                  <UserCheck size={20} />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base sm:text-lg font-black text-[#1F1F1F] dark:text-[#E6EAF2] truncate">
                    {profile ? 'تعديل بيانات التلميذ' : 'أكمل بياناتك للبدء'}
                  </h2>
                  <p className="text-xs text-[#747775] dark:text-[#8F99AD] truncate">
                    {user.email}
                  </p>
                </div>
              </div>
              {profile && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setIsEditingProfile(false)}
                >
                  إلغاء
                </Button>
              )}
            </div>

            <div className="p-3 rounded-2xl bg-[#FFF3E0] dark:bg-[#2F2112] border border-[#FFCC80] dark:border-[#66461E] flex items-start gap-2 text-xs font-bold text-[#7A3800] dark:text-[#FFCC80]">
              <AlertTriangle size={16} className="shrink-0 mt-0.5 text-[#B45309] dark:text-[#FBBF24]" />
              <span>
                يرجى إدخال بياناتك الصحيحة: <strong>الاسم واللقب</strong>، <strong>القسم</strong>، و<strong>الجنس</strong>؛ وفي حال عكس ذلك فلن يُقبل دخولك في التحديات.
              </span>
            </div>

            {/* Full Name */}
            <div className="space-y-1">
              <label className="block text-xs font-bold text-[#444746] dark:text-[#B6C0D2]">
                الاسم واللقب
              </label>
              <Input
                value={formFullName}
                onChange={(e) => setFormFullName(e.target.value)}
                placeholder="مثال: أمين بن علي"
                maxLength={80}
                required
              />
            </div>

            {/* Grade Level */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-[#444746] dark:text-[#B6C0D2]">
                المستوى الدراسي
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {GRADE_LEVEL_LIST.map((item) => {
                  const selected = formLevel === item.value;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => setFormLevel(item.value)}
                      className={`min-h-[44px] px-2.5 py-2 rounded-xl text-xs sm:text-sm font-bold border transition-colors ${
                        selected
                          ? 'bg-[#3949AB] text-white border-[#3949AB]'
                          : 'bg-[#F8FAFD] dark:bg-[#131924] text-[#1F1F1F] dark:text-[#E6EAF2] border-[#DADCE0] dark:border-[#39445C] hover:border-[#3949AB]/50'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Gender */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-[#444746] dark:text-[#B6C0D2]">
                الجنس
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setFormGender('male')}
                  className={`min-h-[52px] px-3 py-2 rounded-xl border-2 flex items-center justify-center gap-2.5 font-black text-sm transition-colors ${
                    formGender === 'male'
                      ? 'bg-[#E8EAF6] dark:bg-[#252E52] border-[#3949AB] text-[#1A237E] dark:text-[#DCE2FF]'
                      : 'bg-[#F8FAFD] dark:bg-[#131924] border-[#DADCE0] dark:border-[#39445C] text-[#444746] dark:text-[#B6C0D2]'
                  }`}
                >
                  <StudentAvatarIcon gender="male" size={30} />
                  <span>ذكر</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFormGender('female')}
                  className={`min-h-[52px] px-3 py-2 rounded-xl border-2 flex items-center justify-center gap-2.5 font-black text-sm transition-colors ${
                    formGender === 'female'
                      ? 'bg-[#FCE4EC] dark:bg-[#3A1426] border-[#C2185B] text-[#880E4F] dark:text-[#F8BBD0]'
                      : 'bg-[#F8FAFD] dark:bg-[#131924] border-[#DADCE0] dark:border-[#39445C] text-[#444746] dark:text-[#B6C0D2]'
                  }`}
                >
                  <StudentAvatarIcon gender="female" size={30} />
                  <span>أنثى</span>
                </button>
              </div>
            </div>

            {/* Class Name with quick suggestions */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-[#444746] dark:text-[#B6C0D2]">
                القسم
              </label>
              <Input
                value={formClassName}
                onChange={(e) => setFormClassName(e.target.value)}
                placeholder={`مثال: ${classPresets[0]}`}
                maxLength={60}
                required
              />
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="text-[11px] font-medium text-[#747775] dark:text-[#8F99AD]">
                  اختيار سريع:
                </span>
                {classPresets.map((cls) => (
                  <button
                    key={cls}
                    type="button"
                    onClick={() => setFormClassName(cls)}
                    className={`min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors ${
                      formClassName.trim() === cls
                        ? 'bg-[#00695C] text-white border-[#00695C]'
                        : 'bg-[#F8FAFD] dark:bg-[#131924] text-[#444746] dark:text-[#B6C0D2] border-[#DADCE0] dark:border-[#39445C]'
                    }`}
                  >
                    {cls}
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-1 flex items-center gap-2">
              <Button type="submit" fullWidth icon={CheckCircle2} disabled={isSavingProfile}>
                {isSavingProfile
                  ? 'جاري الحفظ...'
                  : profile
                  ? 'حفظ التعديلات'
                  : 'حفظ والدخول لتطبيق التلميذ'}
              </Button>
            </div>
          </form>
        </Card>
      </div>
    );
  }

  // --- STEP 3: MAIN LIGHTWEIGHT STUDENT APP HUB ---
  return (
    <div className="h-full min-h-0 flex flex-col gap-2.5 sm:gap-3.5 overflow-hidden">
      {isTeacherPreview && onBackToTeacher && (
        <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-1.5 rounded-2xl bg-[#FFF3E0] dark:bg-[#332412] border border-[#FFCC80] dark:border-[#66461E] text-xs font-bold text-[#7A3800] dark:text-[#FFCC80]">
          <span>وضع معاينة الأستاذ لتطبيق التلميذ</span>
          <button
            type="button"
            onClick={onBackToTeacher}
            className="inline-flex items-center gap-1 underline hover:opacity-80"
          >
            <ArrowRight size={13} />
            <span>العودة لواجهة الأستاذ</span>
          </button>
        </div>
      )}

      {/* Compact Student Profile Strip */}
      <Card className="shrink-0 p-2.5 sm:p-3.5 bg-white dark:bg-[#171D29] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <StudentAvatarIcon gender={profile.gender} size={42} />
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-black text-[#1F1F1F] dark:text-[#E6EAF2] flex items-center gap-1.5 min-w-0">
              <span className="truncate">مرحباً، {profile.fullName}</span>
              <StudentAchievementStars
                goldStars={achievement?.goldStars}
                silverStars={achievement?.silverStars}
                size="md"
              />
            </h2>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] sm:text-xs font-semibold text-[#444746] dark:text-[#B6C0D2]">
              <span>{GRADE_LEVEL_LABELS[profile.level]}</span>
              <span aria-hidden="true">·</span>
              <span>القسم {profile.className}</span>
              <span aria-hidden="true">·</span>
              <span>{profile.gender === 'female' ? 'أنثى' : 'ذكر'}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleToggleSoundOrEnablePush}
            disabled={isActivatingPush}
            title={
              pushStatus === 'active'
                ? soundAlertsEnabled
                  ? 'إشعارات الهاتف والصوت مفعّلة'
                  : 'إشعارات الهاتف مفعّلة (الصوت مكتوم)'
                : 'اضغط لتفعيل إشعارات الهاتف المنبثقة'
            }
            className={`min-h-[40px] px-2.5 sm:px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              pushStatus === 'active' && soundAlertsEnabled
                ? 'bg-[#E6F4EA] dark:bg-[#0F2E24] border-[#A8DAB5] dark:border-[#1E5641] text-[#00553B] dark:text-[#86EFAC]'
                : pushStatus !== 'active'
                ? 'bg-[#FFF3E0] dark:bg-[#332412] border-[#FFCC80] dark:border-[#66461E] text-[#7A3800] dark:text-[#FFCC80]'
                : 'bg-[#F8FAFD] dark:bg-[#131924] border-[#DADCE0] dark:border-[#39445C] text-[#444746] dark:text-[#B6C0D2]'
            }`}
          >
            {isActivatingPush ? (
              <Loader2 size={15} className="animate-spin" />
            ) : pushStatus !== 'active' ? (
              <Bell size={15} />
            ) : soundAlertsEnabled ? (
              <Volume2 size={15} />
            ) : (
              <VolumeX size={15} />
            )}
            <span className="hidden sm:inline">
              {pushStatus === 'active'
                ? soundAlertsEnabled
                  ? 'الإشعارات المنبثقة مفعّلة'
                  : 'الصوت مكتوم'
                : 'تفعيل إشعارات الهاتف'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setIsEditingProfile(true)}
            className="min-h-[40px] px-2.5 sm:px-3 rounded-xl border border-[#DADCE0] dark:border-[#39445C] bg-[#F8FAFD] dark:bg-[#131924] hover:bg-[#EEF2FA] dark:hover:bg-[#1E2534] text-xs font-bold text-[#1F1F1F] dark:text-[#E6EAF2] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Edit3 size={14} />
            <span className="hidden sm:inline">تعديل بياناتي</span>
          </button>

          <button
            type="button"
            onClick={async () => {
              if (!isTeacherPreview && user?.uid && user.email && profile) {
                try {
                  const identity = await getStudentDeviceIdentity();
                  await setDoc(doc(db, 'studentPresence', user.uid), {
                    uid: user.uid,
                    email: user.email,
                    fullName: profile.fullName.slice(0, 80),
                    level: profile.level,
                    className: profile.className.slice(0, 60),
                    gender: profile.gender === 'female' ? 'female' : 'male',
                    deviceId: identity.deviceId,
                    deviceLabel: identity.deviceLabel.slice(0, 120),
                    platform: identity.platform,
                    isOnline: false,
                    currentView: 'portal',
                    lastSeenAt: serverTimestamp(),
                    updatedAt: serverTimestamp(),
                  });
                } catch {
                  // ignore signout presence errors
                }
              }
              saveLocalStudentProfile(null);
              void signOutStudent();
            }}
            title="تسجيل الخروج"
            className="min-h-[40px] min-w-[40px] px-2.5 rounded-xl border border-[#DADCE0] dark:border-[#39445C] bg-[#F8FAFD] dark:bg-[#131924] hover:bg-[#FFDAD6] dark:hover:bg-[#3B171B] text-[#444746] dark:text-[#B6C0D2] hover:text-[#BA1A1A] inline-flex items-center justify-center transition-colors"
          >
            <LogOut size={15} />
          </button>
        </div>
      </Card>

      {achievement && ((achievement.goldStars || 0) > 0 || (achievement.silverStars || 0) > 0) && (
        <div className="shrink-0">
          <StudentAchievementsStrip achievement={achievement} />
        </div>
      )}

      {/* Main Content Area Driven by Bottom Shortcut Bar */}
      <div className="flex-1 min-h-0 overflow-y-auto custom-scroll pb-1">
        {/* ==================== TAB: HOME (LIVE CHALLENGES + CODE JOIN) ==================== */}
        {activeBottomTab === 'home' && (
          <div className="flex flex-col lg:grid lg:grid-cols-12 gap-2.5 sm:gap-3.5">
            <div className="lg:col-span-7 flex flex-col gap-2.5 sm:gap-3.5">
              {/* Live Challenge Room Notifications */}
              <Card className="shrink-0 flex flex-col p-3.5 sm:p-5 bg-white dark:bg-[#171D29]">
                <div className="shrink-0 flex items-center justify-between gap-2 pb-3 border-b border-[#E0E2EC] dark:border-[#2C3548]">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[#FFF3E0] dark:bg-[#332412] text-[#E65100] dark:text-[#FFB74D] flex items-center justify-center shrink-0">
                      {invites.length > 0 ? <Bell size={18} /> : <BellOff size={18} />}
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm sm:text-base font-black text-[#1F1F1F] dark:text-[#E6EAF2] truncate">
                        غرف التحديات المباشرة المفتوحة
                      </h3>
                      <p className="text-[11px] sm:text-xs text-[#747775] dark:text-[#8F99AD] truncate">
                        {invites.length > 0
                          ? `${invites.length} غرفة مفتوحة الآن لمستوى ${GRADE_LEVEL_LABELS[profile.level]}`
                          : `بانتظار فتح غرفة لمستوى ${GRADE_LEVEL_LABELS[profile.level]}`}
                      </p>
                    </div>
                  </div>
                  {pushStatus === 'active' && (
                    <span className="shrink-0 inline-flex items-center gap-1 text-[11px] font-bold text-[#006C4C] dark:text-[#6EE7B7]">
                      <CheckCircle2 size={13} />
                      <span className="hidden sm:inline">تنبيهات الخلفية جاهزة</span>
                    </span>
                  )}
                </div>

                {pushStatus === 'ios_install_required' && (
                  <div className="shrink-0 mt-3 p-3 rounded-2xl bg-[#FFF3E0] dark:bg-[#2F2112] border border-[#FFCC80] dark:border-[#66461E] text-xs font-bold text-[#7A3800] dark:text-[#FFCC80] space-y-1">
                    <p>لتلقي الإشعارات المنبثقة على شاشة iPhone / iPad حتى والتطبيق مغلق:</p>
                    <p className="font-medium">
                      1. اضغط زر المشاركة في Safari ثم «إضافة إلى الصفحة الرئيسية». 2. افتح التطبيق من أيقونته الجديدة ثم فعّل الإشعارات.
                    </p>
                  </div>
                )}

                {pushStatus === 'denied' && (
                  <div className="shrink-0 mt-3 p-3 rounded-2xl bg-[#FFDAD6] dark:bg-[#3B171B] text-xs font-bold text-[#93000A] dark:text-[#FFB4AB]">
                    إذن الإشعارات مرفوض حالياً في المتصفح. اضغط على أيقونة الإعدادات/القفل بجانب رابط الصفحة واسمح بالإشعارات ثم أعد تحميل التطبيق.
                  </div>
                )}

                {(pushStatus === 'prompt' || pushStatus === 'error') && (
                  <div className="shrink-0 mt-3 p-3 rounded-2xl bg-[#EEF2FF] dark:bg-[#1E2647] border border-[#3949AB]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="space-y-0.5">
                      <p className="text-xs sm:text-sm font-black text-[#1A237E] dark:text-[#DCE2FF]">
                        فعّل إشعارات شاشة الهاتف المنبثقة
                      </p>
                      <p className="text-[11px] text-[#3949AB] dark:text-[#B6C4FF]">
                        لتصلك إشعارات التحديات والرسائل والاستفتاءات حتى لو كان التطبيق مغلقاً!
                      </p>
                    </div>
                    <Button
                      size="sm"
                      icon={Bell}
                      disabled={isActivatingPush}
                      onClick={() => syncPhonePushSubscription(profile, true)}
                      className="shrink-0"
                    >
                      {isActivatingPush ? 'جاري التفعيل...' : 'تفعيل الآن'}
                    </Button>
                  </div>
                )}

                <div className="pt-3 space-y-2.5">
                  {invites.length === 0 ? (
                    <div className="py-6 sm:py-8 px-4 text-center space-y-2">
                      <div className="w-12 h-12 mx-auto rounded-2xl bg-[#F3F6FC] dark:bg-[#1E2534] text-[#747775] dark:text-[#8F99AD] flex items-center justify-center">
                        <Sparkles size={22} />
                      </div>
                      <p className="text-sm font-bold text-[#1F1F1F] dark:text-[#E6EAF2]">
                        لا توجد غرفة تحدٍّ مفتوحة حالياً لمستواك
                      </p>
                      <p className="text-xs text-[#747775] dark:text-[#8F99AD] max-w-sm mx-auto leading-relaxed">
                        فور إطلاق أستاذك لأي تحدٍّ لمستوى {GRADE_LEVEL_LABELS[profile.level]} سيظهر هنا مع زر الدخول السريع، ويمكنك تصفح الإشعارات والرسائل والاستفتاءات من شريط الاختصارات بالأسفل.
                      </p>
                    </div>
                  ) : (
                    invites.map((invite) => {
                      const isMyClass =
                        invite.className.trim().toLowerCase() ===
                        profile.className.trim().toLowerCase();
                      const statusLabel =
                        invite.status === 'waiting'
                          ? 'مفتوحة للانضمام الآن'
                          : invite.status === 'countdown'
                          ? 'عدّ تنازلي للانطلاق'
                          : 'التحدي جارٍ الآن';
                      return (
                        <div
                          key={invite.inviteId}
                          className={`p-3.5 sm:p-4 rounded-2xl border transition-colors space-y-3 ${
                            isMyClass
                              ? 'bg-[#EEF2FF] dark:bg-[#1E2647] border-[#3949AB]/60'
                              : 'bg-[#F8FAFD] dark:bg-[#131924] border-[#E0E2EC] dark:border-[#2C3548]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 space-y-1">
                              <h4 className="text-sm sm:text-base font-black text-[#1F1F1F] dark:text-[#E6EAF2] truncate">
                                {invite.title}
                              </h4>
                              <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-[#444746] dark:text-[#B6C0D2]">
                                <span>
                                  {getLiveGameModeDisplayLabel(invite.gameMode, invite.arenaTheme) || 'تحدٍّ مباشر'}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>القسم: {invite.className}</span>
                                {isMyClass && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="text-[#3949AB] dark:text-[#A4B7FF] font-black">
                                      قسمك
                                    </span>
                                  </>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-[#006C4C] dark:text-[#6EE7B7]">
                                <span>{statusLabel}</span>
                                <span aria-hidden="true">·</span>
                                <span className="text-[#747775] dark:text-[#8F99AD]">
                                  الأستاذ: {invite.supervisorName}
                                </span>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => handleCopyCode(invite.sessionId)}
                              title="نسخ رمز الغرفة"
                              className="shrink-0 min-h-[36px] px-2.5 py-1 rounded-xl bg-white dark:bg-[#171D29] border border-[#DADCE0] dark:border-[#39445C] font-mono tabular-nums text-xs font-black text-[#1F1F1F] dark:text-[#E6EAF2] inline-flex items-center gap-1.5 hover:border-[#3949AB]"
                            >
                              <span>{invite.sessionId}</span>
                              <Copy size={13} className="text-[#747775] dark:text-[#8F99AD]" />
                            </button>
                          </div>

                          <Button
                            fullWidth
                            icon={Play}
                            onClick={() => handleOpenRoomFromInvite(invite.sessionId, invite.inviteId)}
                          >
                            دخول مباشر لغرفة التحدي
                          </Button>
                        </div>
                      );
                    })
                  )}
                </div>
              </Card>
            </div>

            <div className="lg:col-span-5 flex flex-col gap-2.5 sm:gap-3.5">
              {/* Manual Room Code Entry */}
              <Card className="shrink-0 p-3.5 sm:p-4 bg-white dark:bg-[#171D29] space-y-2.5">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-[#E0F2F1] dark:bg-[#0F2E28] text-[#00695C] dark:text-[#4FD8B9] flex items-center justify-center shrink-0">
                    <Hash size={17} />
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                      الدخول برمز الغرفة
                    </h3>
                    <p className="text-[11px] text-[#747775] dark:text-[#8F99AD]">
                      أدخل الرمز الذي أعطاه لك الأستاذ للدخول الفوري
                    </p>
                  </div>
                </div>

                <form onSubmit={handleJoinManualCode} className="flex items-center gap-2">
                  <Input
                    value={manualRoomCode}
                    onChange={(e) => setManualRoomCode(e.target.value)}
                    placeholder="مثال: PHY-4821"
                    dir="ltr"
                    className="flex-1 text-center font-mono font-black tracking-wider uppercase"
                  />
                  <Button type="submit" icon={ExternalLink} className="shrink-0">
                    دخول
                  </Button>
                </form>
              </Card>

              {/* Quick Highlights Card for Unvoted Polls or Unread Messages */}
              {(unvotedOpenPollsCount > 0 || unreadMessagesCount > 0 || unreadSupervisorNotifCount > 0) && (
                <Card className="shrink-0 p-3.5 sm:p-4 bg-white dark:bg-[#171D29] space-y-2.5">
                  <h3 className="text-xs font-black text-[#444746] dark:text-[#B6C0D2]">
                    مستجدات بانتظارك
                  </h3>
                  <div className="space-y-2">
                    {unvotedOpenPollsCount > 0 && (
                      <button
                        type="button"
                        onClick={() => handleSelectBottomTab('polls')}
                        className="w-full p-3 rounded-2xl bg-[#FFFBEB] dark:bg-[#2E2311] border border-[#FCD34D] dark:border-[#785716] flex items-center justify-between gap-2 text-right hover:opacity-95 transition-opacity"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-8 h-8 rounded-xl bg-[#DC2626] text-white flex items-center justify-center shrink-0">
                            <Vote size={16} />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-black text-[#78350F] dark:text-[#FDE68A] truncate">
                              لديك {unvotedOpenPollsCount} استفتاء مفتوح للتصويت
                            </p>
                            <p className="text-[11px] text-[#B45309] dark:text-[#FBBF24] truncate">
                              اضغط هنا للمشاركة برأيك الآن
                            </p>
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded-full bg-[#DC2626] text-white text-[11px] font-black shrink-0">
                          تصويت
                        </span>
                      </button>
                    )}

                    {unreadMessagesCount > 0 && (
                      <button
                        type="button"
                        onClick={() => handleSelectBottomTab('messages')}
                        className="w-full p-3 rounded-2xl bg-[#EEF2FF] dark:bg-[#1E2647] border border-[#C5CAE9] dark:border-[#3F4D82] flex items-center justify-between gap-2 text-right hover:opacity-95 transition-opacity"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-8 h-8 rounded-xl bg-[#DC2626] text-white flex items-center justify-center shrink-0">
                            <Mail size={16} />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-black text-[#1A237E] dark:text-[#DCE2FF] truncate">
                              لديك {unreadMessagesCount} رسالة جديدة من الأستاذ
                            </p>
                            <p className="text-[11px] text-[#3949AB] dark:text-[#B6C4FF] truncate">
                              اضغط لقراءة الرسائل الخاصة والجماعية
                            </p>
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded-full bg-[#DC2626] text-white text-[11px] font-black shrink-0">
                          {unreadMessagesCount}
                        </span>
                      </button>
                    )}

                    {unreadSupervisorNotifCount > 0 && (
                      <button
                        type="button"
                        onClick={() => handleSelectBottomTab('notifications')}
                        className="w-full p-3 rounded-2xl bg-[#E6F4EA] dark:bg-[#0F2E24] border border-[#A8DAB5] dark:border-[#1E5641] flex items-center justify-between gap-2 text-right hover:opacity-95 transition-opacity"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-8 h-8 rounded-xl bg-[#DC2626] text-white flex items-center justify-center shrink-0">
                            <Megaphone size={16} />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-black text-[#00553B] dark:text-[#86EFAC] truncate">
                              لديك {unreadSupervisorNotifCount} إشعار عام جديد
                            </p>
                            <p className="text-[11px] text-[#006C4C] dark:text-[#6EE7B7] truncate">
                              اضغط لعرض إشعارات الأستاذ
                            </p>
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded-full bg-[#DC2626] text-white text-[11px] font-black shrink-0">
                          {unreadSupervisorNotifCount}
                        </span>
                      </button>
                    )}
                  </div>
                </Card>
              )}
            </div>
          </div>
        )}

        {/* ==================== TAB: NOTIFICATIONS (GLOBAL + CHALLENGES HISTORY) ==================== */}
        {activeBottomTab === 'notifications' && (
          <div className="space-y-3 max-w-4xl mx-auto">
            {/* Global Notifications from Supervisor */}
            <Card className="p-3.5 sm:p-5 bg-white dark:bg-[#171D29] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E0E2EC] dark:border-[#2C3548]">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[#E6F4EA] dark:bg-[#0F2E24] text-[#006C4C] dark:text-[#6EE7B7] flex items-center justify-center shrink-0">
                    <Megaphone size={18} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm sm:text-base font-black text-[#1F1F1F] dark:text-[#E6EAF2] truncate">
                      إشعارات الأستاذ العامة ({supervisorNotifications.length})
                    </h3>
                    <p className="text-[11px] sm:text-xs text-[#747775] dark:text-[#8F99AD] truncate">
                      التنبيهات والإعلانات الرسمية الموجهة لجميع الطلبة أو لمستواك
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {unreadSupervisorNotifCount > 0 && !isSelectingGlobalNotifs && (
                    <button
                      type="button"
                      onClick={() =>
                        markMessagesAsRead(supervisorNotifications.map((m) => m.messageId))
                      }
                      className="min-h-[34px] px-2.5 py-1 text-xs font-bold text-[#3949AB] dark:text-[#A4B7FF] hover:underline inline-flex items-center gap-1"
                    >
                      <CheckCheck size={14} />
                      <span>تحديد الكل كمقروء</span>
                    </button>
                  )}

                  {supervisorNotifications.length > 0 && !isSelectingGlobalNotifs && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsSelectingGlobalNotifs(true);
                        setSelectedGlobalNotifIds(new Set());
                      }}
                      className="min-h-[34px] px-2.5 py-1 rounded-xl border border-[#DADCE0] dark:border-[#39445C] bg-[#F8FAFD] dark:bg-[#131924] text-xs font-bold text-[#1F1F1F] dark:text-[#E6EAF2] hover:bg-[#EEF2FA] dark:hover:bg-[#1E2534] inline-flex items-center gap-1"
                    >
                      <CheckSquare size={14} />
                      <span>تحديد</span>
                    </button>
                  )}

                  {isSelectingGlobalNotifs && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          if (selectedGlobalNotifIds.size === supervisorNotifications.length) {
                            setSelectedGlobalNotifIds(new Set());
                          } else {
                            setSelectedGlobalNotifIds(
                              new Set(supervisorNotifications.map((m) => m.messageId))
                            );
                          }
                        }}
                        className="min-h-[34px] px-2.5 py-1 rounded-xl border border-[#DADCE0] dark:border-[#39445C] bg-[#F8FAFD] dark:bg-[#131924] text-xs font-bold text-[#3949AB] dark:text-[#A4B7FF] hover:bg-[#EEF2FA] dark:hover:bg-[#1E2534]"
                      >
                        {selectedGlobalNotifIds.size === supervisorNotifications.length &&
                        supervisorNotifications.length > 0
                          ? 'إلغاء التحديد'
                          : 'تحديد الكل'}
                      </button>

                      {selectedGlobalNotifIds.size > 0 &&
                        selectedGlobalNotifIds.size < supervisorNotifications.length && (
                          <button
                            type="button"
                            onClick={() => setSelectedGlobalNotifIds(new Set())}
                            className="min-h-[34px] px-2.5 py-1 rounded-xl border border-[#DADCE0] dark:border-[#39445C] bg-[#F8FAFD] dark:bg-[#131924] text-xs font-bold text-[#5F6368] dark:text-[#B6C0D2]"
                          >
                            إلغاء التحديد
                          </button>
                        )}

                      <button
                        type="button"
                        disabled={selectedGlobalNotifIds.size === 0}
                        onClick={handleDeleteSelectedGlobalNotifs}
                        className="min-h-[34px] px-2.5 py-1 rounded-xl bg-[#DC2626] disabled:opacity-45 text-white text-xs font-bold inline-flex items-center gap-1"
                      >
                        <Trash2 size={14} />
                        <span>حذف المحدد ({selectedGlobalNotifIds.size})</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setIsSelectingGlobalNotifs(false);
                          setSelectedGlobalNotifIds(new Set());
                        }}
                        aria-label="إلغاء وضع التحديد"
                        className="min-h-[34px] px-2 py-1 rounded-xl border border-[#DADCE0] dark:border-[#39445C] text-xs font-bold text-[#5F6368] dark:text-[#B6C0D2] inline-flex items-center gap-1"
                      >
                        <X size={14} />
                        <span>إلغاء</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {supervisorNotifications.length === 0 ? (
                <p className="py-5 text-center text-xs font-bold text-[#747775] dark:text-[#8F99AD]">
                  لا توجد إشعارات عامة من الأستاذ حتى الآن.
                </p>
              ) : (
                <div className="space-y-2">
                  {supervisorNotifications.map((notif) => {
                    const isUnread = !readMessageIds.has(notif.messageId);
                    const isSelected = selectedGlobalNotifIds.has(notif.messageId);
                    return (
                      <div
                        key={notif.messageId}
                        onClick={() => {
                          if (isSelectingGlobalNotifs) {
                            toggleIdInSet(setSelectedGlobalNotifIds, notif.messageId);
                          } else {
                            markMessagesAsRead([notif.messageId]);
                          }
                        }}
                        className={`p-3.5 rounded-2xl border space-y-1.5 transition-colors ${
                          isSelectingGlobalNotifs ? 'cursor-pointer ' : ''
                        }${
                          isSelected
                            ? 'bg-[#EEF2FF] dark:bg-[#1E2647] border-[#3949AB] dark:border-[#8FA4FF]'
                            : isUnread
                            ? 'bg-[#FEF2F2]/70 dark:bg-[#2E161A]/60 border-[#DC2626]/40'
                            : 'bg-[#F8FAFD] dark:bg-[#131924] border-[#E0E2EC] dark:border-[#2C3548]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold">
                          <div className="flex items-center gap-1.5">
                            {isSelectingGlobalNotifs && (
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() =>
                                  toggleIdInSet(setSelectedGlobalNotifIds, notif.messageId)
                                }
                                onClick={(e) => e.stopPropagation()}
                                aria-label={`تحديد إشعار ${notif.title}`}
                                className="w-4 h-4 rounded accent-[#3949AB] cursor-pointer shrink-0"
                              />
                            )}
                            {isUnread && (
                              <span className="w-2.5 h-2.5 rounded-full bg-[#DC2626] shrink-0" />
                            )}
                            <span className="px-2 py-0.5 rounded-full bg-[#E6F4EA] dark:bg-[#0F2E24] text-[#00553B] dark:text-[#86EFAC] font-black">
                              {notif.targetLevel === 'all'
                                ? 'إشعار لكل الطلبة'
                                : `إشعار لـ ${GRADE_LEVEL_LABELS[notif.targetLevel as GradeLevel] || notif.targetLevel}`}
                            </span>
                            <span className="text-[#5F6368] dark:text-[#9AA4B8]">
                              {notif.senderName}
                            </span>
                          </div>
                          <span className="text-[#747775] dark:text-[#8F99AD]">
                            {formatArabicNotifTime(getTimestampMillis(notif.createdAt))}
                          </span>
                        </div>
                        <p className="text-sm font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                          {notif.title}
                        </p>
                        <p className="text-xs sm:text-sm text-[#444746] dark:text-[#B6C0D2] leading-relaxed whitespace-pre-wrap">
                          {notif.body}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>

            {/* Challenge Room Notification History */}
            <Card className="p-3.5 sm:p-5 bg-white dark:bg-[#171D29]">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E0E2EC] dark:border-[#2C3548]">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[#E8EAF6] dark:bg-[#252E52] text-[#3949AB] dark:text-[#A4B7FF] flex items-center justify-center shrink-0">
                    <History size={18} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm sm:text-base font-black text-[#1F1F1F] dark:text-[#E6EAF2] truncate">
                      سجل إشعارات غرف التحديات ({notificationHistory.length})
                    </h3>
                    <p className="text-[11px] sm:text-xs text-[#747775] dark:text-[#8F99AD] truncate">
                      تحفظ هنا جميع إشعارات التحديات لمستواك لضمان عدم ضياعها عند غيابك
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {unreadHistoryCount > 0 && !isSelectingHistory && (
                    <button
                      type="button"
                      onClick={markAllHistoryRead}
                      className="min-h-[36px] px-2.5 py-1 text-xs font-bold text-[#3949AB] dark:text-[#A4B7FF] hover:underline inline-flex items-center gap-1"
                    >
                      <CheckCheck size={14} />
                      <span>تحديد الكل كمقروء ({unreadHistoryCount})</span>
                    </button>
                  )}

                  {filteredNotificationHistory.length > 0 && !isSelectingHistory && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsSelectingHistory(true);
                        setSelectedHistoryInviteIds(new Set());
                      }}
                      className="min-h-[34px] px-2.5 py-1 rounded-xl border border-[#DADCE0] dark:border-[#39445C] bg-[#F8FAFD] dark:bg-[#131924] text-xs font-bold text-[#1F1F1F] dark:text-[#E6EAF2] hover:bg-[#EEF2FA] dark:hover:bg-[#1E2534] inline-flex items-center gap-1"
                    >
                      <CheckSquare size={14} />
                      <span>تحديد</span>
                    </button>
                  )}

                  {isSelectingHistory && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          const visibleIds = filteredNotificationHistory.map((item) => item.inviteId);
                          const allVisibleSelected =
                            visibleIds.length > 0 &&
                            visibleIds.every((id) => selectedHistoryInviteIds.has(id));
                          if (allVisibleSelected) {
                            setSelectedHistoryInviteIds(new Set());
                          } else {
                            setSelectedHistoryInviteIds(new Set(visibleIds));
                          }
                        }}
                        className="min-h-[34px] px-2.5 py-1 rounded-xl border border-[#DADCE0] dark:border-[#39445C] bg-[#F8FAFD] dark:bg-[#131924] text-xs font-bold text-[#3949AB] dark:text-[#A4B7FF] hover:bg-[#EEF2FA] dark:hover:bg-[#1E2534]"
                      >
                        {filteredNotificationHistory.length > 0 &&
                        filteredNotificationHistory.every((item) =>
                          selectedHistoryInviteIds.has(item.inviteId)
                        )
                          ? 'إلغاء التحديد'
                          : 'تحديد الكل'}
                      </button>

                      {selectedHistoryInviteIds.size > 0 &&
                        !filteredNotificationHistory.every((item) =>
                          selectedHistoryInviteIds.has(item.inviteId)
                        ) && (
                          <button
                            type="button"
                            onClick={() => setSelectedHistoryInviteIds(new Set())}
                            className="min-h-[34px] px-2.5 py-1 rounded-xl border border-[#DADCE0] dark:border-[#39445C] bg-[#F8FAFD] dark:bg-[#131924] text-xs font-bold text-[#5F6368] dark:text-[#B6C0D2]"
                          >
                            إلغاء التحديد
                          </button>
                        )}

                      <button
                        type="button"
                        disabled={selectedHistoryInviteIds.size === 0}
                        onClick={handleDeleteSelectedHistory}
                        className="min-h-[34px] px-2.5 py-1 rounded-xl bg-[#DC2626] disabled:opacity-45 text-white text-xs font-bold inline-flex items-center gap-1"
                      >
                        <Trash2 size={14} />
                        <span>حذف المحدد ({selectedHistoryInviteIds.size})</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setIsSelectingHistory(false);
                          setSelectedHistoryInviteIds(new Set());
                        }}
                        aria-label="إلغاء وضع التحديد"
                        className="min-h-[34px] px-2 py-1 rounded-xl border border-[#DADCE0] dark:border-[#39445C] text-xs font-bold text-[#5F6368] dark:text-[#B6C0D2] inline-flex items-center gap-1"
                      >
                        <X size={14} />
                        <span>إلغاء</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {notificationHistory.length > 0 && (
                <div className="pt-2.5 flex items-center gap-1 p-1 mt-2.5 rounded-xl bg-[#F3F6FC] dark:bg-[#131924] w-fit">
                  {(
                    [
                      { id: 'all', label: 'الكل' },
                      { id: 'open', label: 'لا تزال مفتوحة' },
                      { id: 'finished', label: 'منتهية' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setHistoryFilter(tab.id)}
                      className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-bold transition-colors ${
                        historyFilter === tab.id
                          ? 'bg-white dark:bg-[#1E2534] text-[#1F1F1F] dark:text-[#E6EAF2] shadow-sm'
                          : 'text-[#5F6368] dark:text-[#8F99AD] hover:text-[#1F1F1F] dark:hover:text-[#E6EAF2]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              )}

              {filteredNotificationHistory.length === 0 ? (
                <div className="py-6 px-3 text-center text-xs text-[#747775] dark:text-[#8F99AD]">
                  {notificationHistory.length === 0
                    ? 'لا توجد إشعارات تحديات سابقة مسجّلة حتى الآن.'
                    : 'لا توجد إشعارات مطابقة للتصفية المختارة.'}
                </div>
              ) : (
                <div className="mt-2 divide-y divide-[#E0E2EC] dark:divide-[#2C3548]">
                  {filteredNotificationHistory.map((item) => {
                    const isOpen = item.status !== 'finished';
                    const isSelected = selectedHistoryInviteIds.has(item.inviteId);
                    const statusText =
                      item.status === 'waiting'
                        ? 'مفتوح للانضمام'
                        : item.status === 'countdown'
                        ? 'عدّ تنازلي'
                        : item.status === 'active'
                        ? 'التحدي جارٍ الآن'
                        : 'انتهى التحدي';
                    return (
                      <div
                        key={item.inviteId}
                        onClick={() => {
                          if (isSelectingHistory) {
                            toggleIdInSet(setSelectedHistoryInviteIds, item.inviteId);
                          } else if (!item.read) {
                            markHistoryItemRead(item.inviteId);
                          }
                        }}
                        className={`py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                          isSelectingHistory ? 'cursor-pointer ' : ''
                        }${
                          isSelected
                            ? 'bg-[#EEF2FF] dark:bg-[#1E2647] px-2 rounded-xl my-0.5'
                            : !item.read
                            ? 'bg-[#FEF2F2]/60 dark:bg-[#2E161A]/50 px-2 rounded-xl my-0.5'
                            : ''
                        }`}
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 min-w-0">
                            {isSelectingHistory && (
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() =>
                                  toggleIdInSet(setSelectedHistoryInviteIds, item.inviteId)
                                }
                                onClick={(e) => e.stopPropagation()}
                                aria-label={`تحديد إشعار ${item.title}`}
                                className="w-4 h-4 rounded accent-[#3949AB] cursor-pointer shrink-0"
                              />
                            )}
                            {!item.read && (
                              <span
                                className="w-2.5 h-2.5 rounded-full bg-[#DC2626] shrink-0"
                                aria-label="إشعار غير مقروء"
                              />
                            )}
                            <p className="text-xs sm:text-sm font-black text-[#1F1F1F] dark:text-[#E6EAF2] truncate">
                              {item.title}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-semibold text-[#5F6368] dark:text-[#9AA4B8]">
                            <span>{getLiveGameModeDisplayLabel(item.gameMode, item.arenaTheme) || 'تحدٍّ مباشر'}</span>
                            <span aria-hidden="true">·</span>
                            <span>القسم: {item.className}</span>
                            <span aria-hidden="true">·</span>
                            <span>الأستاذ: {item.supervisorName}</span>
                            <span aria-hidden="true">·</span>
                            <span>{formatArabicNotifTime(item.timestampMs)}</span>
                            <span aria-hidden="true">·</span>
                            <span
                              className={
                                isOpen
                                  ? 'text-[#006C4C] dark:text-[#6EE7B7] font-bold'
                                  : 'text-[#747775] dark:text-[#8F99AD]'
                              }
                            >
                              {statusText}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleCopyCode(item.sessionId);
                            }}
                            title="نسخ رمز الغرفة"
                            className="min-h-[36px] px-2.5 py-1 rounded-xl border border-[#DADCE0] dark:border-[#39445C] bg-[#F8FAFD] dark:bg-[#131924] font-mono tabular-nums text-[11px] font-bold text-[#1F1F1F] dark:text-[#E6EAF2] inline-flex items-center gap-1 hover:border-[#3949AB]"
                          >
                            <span>{item.sessionId}</span>
                            <Copy size={12} className="text-[#747775] dark:text-[#8F99AD]" />
                          </button>

                          {isOpen && (
                            <Button
                              size="sm"
                              icon={Play}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleOpenRoomFromInvite(item.sessionId, item.inviteId);
                              }}
                            >
                              دخول
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          </div>
        )}

        {/* ==================== TAB: MESSAGES (DIRECT & GROUP MESSAGES) ==================== */}
        {activeBottomTab === 'messages' && (
          <div className="max-w-4xl mx-auto">
            <Card className="p-3.5 sm:p-5 bg-white dark:bg-[#171D29] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E0E2EC] dark:border-[#2C3548]">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[#E8EAF6] dark:bg-[#252E52] text-[#3949AB] dark:text-[#A4B7FF] flex items-center justify-center shrink-0">
                    <Mail size={18} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm sm:text-base font-black text-[#1F1F1F] dark:text-[#E6EAF2] truncate">
                      رسائل الأستاذ ({inboxMessages.length})
                    </h3>
                    <p className="text-[11px] sm:text-xs text-[#747775] dark:text-[#8F99AD] truncate">
                      تصل هنا الرسائل الخاصة الموجّهة لك شخصياً والرسائل الجماعية للطلبة
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {unreadMessagesCount > 0 && !isSelectingMessages && (
                    <button
                      type="button"
                      onClick={() => markMessagesAsRead(inboxMessages.map((m) => m.messageId))}
                      className="min-h-[34px] px-2.5 py-1 text-xs font-bold text-[#3949AB] dark:text-[#A4B7FF] hover:underline inline-flex items-center gap-1"
                    >
                      <CheckCheck size={14} />
                      <span>تحديد الكل كمقروء</span>
                    </button>
                  )}

                  {inboxMessages.length > 0 && !isSelectingMessages && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsSelectingMessages(true);
                        setSelectedInboxMessageIds(new Set());
                      }}
                      className="min-h-[34px] px-2.5 py-1 rounded-xl border border-[#DADCE0] dark:border-[#39445C] bg-[#F8FAFD] dark:bg-[#131924] text-xs font-bold text-[#1F1F1F] dark:text-[#E6EAF2] hover:bg-[#EEF2FA] dark:hover:bg-[#1E2534] inline-flex items-center gap-1"
                    >
                      <CheckSquare size={14} />
                      <span>تحديد</span>
                    </button>
                  )}

                  {isSelectingMessages && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          if (selectedInboxMessageIds.size === inboxMessages.length) {
                            setSelectedInboxMessageIds(new Set());
                          } else {
                            setSelectedInboxMessageIds(
                              new Set(inboxMessages.map((m) => m.messageId))
                            );
                          }
                        }}
                        className="min-h-[34px] px-2.5 py-1 rounded-xl border border-[#DADCE0] dark:border-[#39445C] bg-[#F8FAFD] dark:bg-[#131924] text-xs font-bold text-[#3949AB] dark:text-[#A4B7FF] hover:bg-[#EEF2FA] dark:hover:bg-[#1E2534]"
                      >
                        {selectedInboxMessageIds.size === inboxMessages.length &&
                        inboxMessages.length > 0
                          ? 'إلغاء التحديد'
                          : 'تحديد الكل'}
                      </button>

                      {selectedInboxMessageIds.size > 0 &&
                        selectedInboxMessageIds.size < inboxMessages.length && (
                          <button
                            type="button"
                            onClick={() => setSelectedInboxMessageIds(new Set())}
                            className="min-h-[34px] px-2.5 py-1 rounded-xl border border-[#DADCE0] dark:border-[#39445C] bg-[#F8FAFD] dark:bg-[#131924] text-xs font-bold text-[#5F6368] dark:text-[#B6C0D2]"
                          >
                            إلغاء التحديد
                          </button>
                        )}

                      <button
                        type="button"
                        disabled={selectedInboxMessageIds.size === 0}
                        onClick={handleDeleteSelectedInboxMessages}
                        className="min-h-[34px] px-2.5 py-1 rounded-xl bg-[#DC2626] disabled:opacity-45 text-white text-xs font-bold inline-flex items-center gap-1"
                      >
                        <Trash2 size={14} />
                        <span>حذف المحدد ({selectedInboxMessageIds.size})</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setIsSelectingMessages(false);
                          setSelectedInboxMessageIds(new Set());
                        }}
                        aria-label="إلغاء وضع التحديد"
                        className="min-h-[34px] px-2 py-1 rounded-xl border border-[#DADCE0] dark:border-[#39445C] text-xs font-bold text-[#5F6368] dark:text-[#B6C0D2] inline-flex items-center gap-1"
                      >
                        <X size={14} />
                        <span>إلغاء</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {inboxMessages.length === 0 ? (
                <div className="py-10 text-center space-y-2 text-[#747775] dark:text-[#8F99AD]">
                  <Mail size={28} className="mx-auto opacity-50" />
                  <p className="text-sm font-bold text-[#1F1F1F] dark:text-[#E6EAF2]">
                    لا توجد رسائل من الأستاذ حالياً
                  </p>
                  <p className="text-xs max-w-sm mx-auto">
                    عندما يرسل لك الأستاذ رسالة خاصة أو رسالة جماعية ستصلك فوراً مع إشعار تنبيهي.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {inboxMessages.map((msg) => {
                    const isDirect = msg.recipientType === 'direct';
                    const isUnread = !readMessageIds.has(msg.messageId);
                    const isSelected = selectedInboxMessageIds.has(msg.messageId);
                    return (
                      <div
                        key={msg.messageId}
                        onClick={() => {
                          if (isSelectingMessages) {
                            toggleIdInSet(setSelectedInboxMessageIds, msg.messageId);
                          } else {
                            markMessagesAsRead([msg.messageId]);
                          }
                        }}
                        className={`p-3.5 sm:p-4 rounded-2xl border space-y-2 transition-colors ${
                          isSelectingMessages ? 'cursor-pointer ' : ''
                        }${
                          isSelected
                            ? 'bg-[#EEF2FF] dark:bg-[#1E2647] border-[#3949AB] dark:border-[#8FA4FF]'
                            : isUnread
                            ? 'bg-[#FEF2F2]/70 dark:bg-[#2E161A]/60 border-[#DC2626]/45'
                            : isDirect
                            ? 'bg-[#FDF2F8]/60 dark:bg-[#2D1424]/50 border-[#F48FB1]/50 dark:border-[#880E4F]/50'
                            : 'bg-[#F8FAFD] dark:bg-[#131924] border-[#E0E2EC] dark:border-[#2C3548]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {isSelectingMessages && (
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() =>
                                  toggleIdInSet(setSelectedInboxMessageIds, msg.messageId)
                                }
                                onClick={(e) => e.stopPropagation()}
                                aria-label={`تحديد رسالة ${msg.title}`}
                                className="w-4 h-4 rounded accent-[#3949AB] cursor-pointer shrink-0"
                              />
                            )}
                            {isUnread && (
                              <span className="w-2.5 h-2.5 rounded-full bg-[#DC2626] shrink-0" />
                            )}
                            <span
                              className={`px-2 py-0.5 rounded-full font-black ${
                                isDirect
                                  ? 'bg-[#FCE4EC] dark:bg-[#3A1426] text-[#880E4F] dark:text-[#F8BBD0]'
                                  : 'bg-[#E8EAF6] dark:bg-[#252E52] text-[#1A237E] dark:text-[#DCE2FF]'
                              }`}
                            >
                              {isDirect
                                ? 'رسالة خاصة لك'
                                : msg.targetLevel === 'all'
                                ? 'رسالة جماعية لكل الطلبة'
                                : `رسالة جماعية — ${GRADE_LEVEL_LABELS[msg.targetLevel as GradeLevel] || msg.targetLevel}`}
                            </span>
                            <span className="text-[#5F6368] dark:text-[#9AA4B8]">
                              من: {msg.senderName}
                            </span>
                          </div>
                          <span className="text-[#747775] dark:text-[#8F99AD]">
                            {formatArabicNotifTime(getTimestampMillis(msg.createdAt))}
                          </span>
                        </div>

                        <p className="text-sm sm:text-base font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                          {msg.title}
                        </p>
                        <p className="text-xs sm:text-sm text-[#444746] dark:text-[#B6C0D2] leading-relaxed whitespace-pre-wrap">
                          {msg.body}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          </div>
        )}

        {/* ==================== TAB: POLLS (VOTING & LIVE RESULTS) ==================== */}
        {activeBottomTab === 'polls' && (
          <div className="max-w-4xl mx-auto">
            <Card className="p-3.5 sm:p-5 bg-white dark:bg-[#171D29] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E0E2EC] dark:border-[#2C3548]">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[#FEF3C7] dark:bg-[#3A2B10] text-[#B45309] dark:text-[#FCD34D] flex items-center justify-center shrink-0">
                    <Vote size={18} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm sm:text-base font-black text-[#1F1F1F] dark:text-[#E6EAF2] truncate">
                      التصويت على الاستفتاءات ({polls.length})
                    </h3>
                    <p className="text-[11px] sm:text-xs text-[#747775] dark:text-[#8F99AD] truncate">
                      شارك برأيك في المواضيع والاستفتاءات المطروحة من طرف الأستاذ
                    </p>
                  </div>
                </div>
                {unvotedOpenPollsCount > 0 && (
                  <span className="px-2.5 py-1 rounded-full bg-[#DC2626] text-white text-[11px] font-black">
                    {unvotedOpenPollsCount} بانتظار صوتك
                  </span>
                )}
              </div>

              {polls.length === 0 ? (
                <div className="py-10 text-center space-y-2 text-[#747775] dark:text-[#8F99AD]">
                  <BarChart3 size={28} className="mx-auto opacity-50" />
                  <p className="text-sm font-bold text-[#1F1F1F] dark:text-[#E6EAF2]">
                    لا توجد استفتاءات مفتوحة حالياً
                  </p>
                  <p className="text-xs max-w-sm mx-auto">
                    فور طرح الأستاذ لاستفتاء جديد سيصلك إشعار فوري ويمكنك التصويت مباشرة من هنا.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {polls.map((poll) => {
                    const myVote = myVotesByPoll[poll.pollId] || null;
                    const pendingIdx = pendingPollChoices[poll.pollId];
                    const optionCounts = Array.isArray(poll.optionCounts) ? poll.optionCounts : [];
                    const totalVotes =
                      typeof poll.totalVotes === 'number' && Number.isFinite(poll.totalVotes)
                        ? poll.totalVotes
                        : optionCounts.reduce((acc, n) => acc + (typeof n === 'number' ? n : 0), 0);
                    const showResults = Boolean(myVote) || poll.status === 'closed';
                    const isOpen = poll.status === 'open';
                    const canInteract = isOpen && !myVote && votingPollId !== poll.pollId;
                    return (
                      <div
                        key={poll.pollId}
                        className={`p-4 rounded-2xl border space-y-3 ${
                          isOpen && !myVote
                            ? 'bg-[#FFFBEB]/80 dark:bg-[#2B2210]/70 border-[#F59E0B]/60'
                            : 'bg-[#F8FAFD] dark:bg-[#131924] border-[#E0E2EC] dark:border-[#2C3548]'
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-black">
                              <span
                                className={`px-2 py-0.5 rounded-full ${
                                  isOpen
                                    ? 'bg-[#E6F4EA] dark:bg-[#0F2E24] text-[#00553B] dark:text-[#86EFAC]'
                                    : 'bg-[#EEF2FA] dark:bg-[#1E2534] text-[#5F6368] dark:text-[#9AA4B8]'
                                }`}
                              >
                                {isOpen ? 'مفتوح للتصويت' : 'استفتاء مغلق'}
                              </span>
                              <span className="text-[#5F6368] dark:text-[#9AA4B8]">
                                {poll.targetLevel === 'all'
                                  ? 'لجميع الطلبة'
                                  : GRADE_LEVEL_LABELS[poll.targetLevel]}
                              </span>
                              <span className="text-[#3949AB] dark:text-[#A4B7FF] tabular-nums">
                                · {totalVotes} صوت
                              </span>
                              <span className="text-[#747775]">
                                · {formatArabicNotifTime(getTimestampMillis(poll.createdAt))}
                              </span>
                            </div>
                            <h4 className="text-sm sm:text-base font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                              {poll.title}
                            </h4>
                            {poll.description && (
                              <p className="text-xs text-[#444746] dark:text-[#B6C0D2] leading-relaxed">
                                {poll.description}
                              </p>
                            )}
                          </div>
                          {myVote && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#E6F4EA] dark:bg-[#0F2E24] text-[#00553B] dark:text-[#86EFAC] text-[11px] font-black shrink-0">
                              <CheckCircle2 size={13} />
                              <span>تم تأكيد التصويت</span>
                            </span>
                          )}
                        </div>

                        <div className="space-y-2">
                          {poll.options.map((optLabel, idx) => {
                            const count =
                              typeof optionCounts[idx] === 'number' ? optionCounts[idx] : 0;
                            const pct =
                              totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
                            const isMine = myVote?.optionIndex === idx;
                            const isPendingSelected = !myVote && pendingIdx === idx;
                            return (
                              <button
                                key={idx}
                                type="button"
                                disabled={!canInteract}
                                onClick={() => {
                                  if (!canInteract) return;
                                  setPendingPollChoices((prev) => ({
                                    ...prev,
                                    [poll.pollId]: idx,
                                  }));
                                }}
                                className={`relative w-full text-right overflow-hidden rounded-xl border-2 px-3.5 py-2.5 transition-all ${
                                  isMine
                                    ? 'border-[#006C4C] dark:border-[#34D399] bg-white dark:bg-[#171D29] cursor-default'
                                    : isPendingSelected
                                    ? 'border-[#3949AB] dark:border-[#8FA4FF] bg-[#EEF2FF] dark:bg-[#1E2748] shadow-sm cursor-pointer'
                                    : canInteract
                                    ? 'border-[#DADCE0] dark:border-[#39445C] bg-white dark:bg-[#171D29] hover:border-[#3949AB] cursor-pointer'
                                    : 'border-[#E0E2EC] dark:border-[#2C3548] bg-white/70 dark:bg-[#171D29]/70 cursor-default'
                                }`}
                              >
                                {showResults && (
                                  <div
                                    className={`absolute inset-y-0 right-0 transition-all duration-500 ${
                                      isMine
                                        ? 'bg-[#006C4C]/18 dark:bg-[#34D399]/25'
                                        : 'bg-[#3949AB]/12 dark:bg-[#5C70E0]/20'
                                    }`}
                                    style={{ width: `${pct}%` }}
                                  />
                                )}
                                <div className="relative flex items-center justify-between gap-2 text-xs sm:text-sm font-bold">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span
                                      className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 text-[10px] font-black ${
                                        isMine
                                          ? 'bg-[#006C4C] border-[#006C4C] text-white'
                                          : isPendingSelected
                                          ? 'bg-[#3949AB] border-[#3949AB] text-white'
                                          : 'border-[#9AA4B8] text-[#5F6368] dark:text-[#9AA4B8]'
                                      }`}
                                    >
                                      {isMine || isPendingSelected ? '✓' : idx + 1}
                                    </span>
                                    <span className="text-[#1F1F1F] dark:text-[#E6EAF2]">
                                      {optLabel}
                                    </span>
                                  </div>
                                  {showResults && (
                                    <span className="font-mono tabular-nums text-xs font-black text-[#3949AB] dark:text-[#A4B7FF] shrink-0">
                                      {pct}% ({count})
                                    </span>
                                  )}
                                </div>
                              </button>
                            );
                          })}
                        </div>

                        {isOpen && !myVote && (
                          <div className="pt-1 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <p className="text-[11px] font-semibold text-[#747775] dark:text-[#8F99AD]">
                              {pendingIdx !== undefined
                                ? 'اضغط «تأكيد التصويت» لاعتماد اختيارك نهائياً (لا يمكن التغيير بعد التأكيد).'
                                : 'اختر الإجابة المناسبة أولاً ثم اضغط زر تأكيد التصويت.'}
                            </p>
                            {pendingIdx !== undefined && (
                              <Button
                                size="sm"
                                icon={CheckCircle2}
                                disabled={votingPollId === poll.pollId}
                                onClick={() => void handleCastPollVote(poll, pendingIdx)}
                                className="shrink-0"
                              >
                                {votingPollId === poll.pollId
                                  ? 'جاري تأكيد التصويت...'
                                  : 'تأكيد التصويت'}
                              </Button>
                            )}
                          </div>
                        )}

                        {myVote && (
                          <p className="text-[11px] font-bold text-[#006C4C] dark:text-[#6EE7B7]">
                            تم تأكيد تصويتك النهائي بنجاح ولا يمكن تغييره بعد التأكيد.
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          </div>
        )}

        {/* ==================== TAB: SUGGESTIONS ==================== */}
        {activeBottomTab === 'suggestions' && (
          <div className="max-w-3xl mx-auto">
            <Card className="flex flex-col p-3.5 sm:p-5 bg-white dark:bg-[#171D29] gap-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-9 h-9 rounded-xl bg-[#EDE7F6] dark:bg-[#281E42] text-[#5E35B1] dark:text-[#CE93D8] flex items-center justify-center shrink-0">
                    <Lightbulb size={18} />
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                      اقتراحاتك لتطوير التطبيق والتحديات
                    </h3>
                    <p className="text-[11px] sm:text-xs text-[#747775] dark:text-[#8F99AD]">
                      شاركنا أفكارك لتحديات جديدة أو تحسينات تقترحها
                    </p>
                  </div>
                </div>
              </div>

              <Button
                fullWidth
                variant="secondary"
                icon={MessageSquarePlus}
                onClick={() => setIsSuggestionModalOpen(true)}
              >
                إرسال اقتراح لتحسين التطبيق والتحديات
              </Button>

              {mySuggestions.length > 0 && (
                <div className="pt-2 border-t border-[#E0E2EC] dark:border-[#2C3548] space-y-2">
                  <p className="text-xs font-bold text-[#747775] dark:text-[#8F99AD]">
                    اقتراحاتك المرسلة ({mySuggestions.length})
                  </p>
                  {mySuggestions.map((item) => {
                    const statusText =
                      item.status === 'implemented'
                        ? 'تم التنفيذ'
                        : item.status === 'reviewed'
                        ? 'تمت المراجعة'
                        : 'قيد الاستلام';
                    const statusColor =
                      item.status === 'implemented'
                        ? 'text-[#006C4C] dark:text-[#6EE7B7]'
                        : item.status === 'reviewed'
                        ? 'text-[#3949AB] dark:text-[#A4B7FF]'
                        : 'text-[#B45309] dark:text-[#FCD34D]';
                    return (
                      <div
                        key={item.suggestionId}
                        className="p-3 rounded-xl bg-[#F8FAFD] dark:bg-[#131924] border border-[#E0E2EC] dark:border-[#2C3548] space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                          <span className="text-[#444746] dark:text-[#B6C0D2]">
                            {SUGGESTION_CATEGORY_LABELS[item.category]}
                          </span>
                          <span className={statusColor}>{statusText}</span>
                        </div>
                        <p className="text-xs sm:text-sm text-[#1F1F1F] dark:text-[#E6EAF2] leading-relaxed">
                          {item.message}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          </div>
        )}
      </div>

      {/* Bottom Shortcut Bar (شريط الاختصارات السفلي) with Red Unread Indicators */}
      <nav
        aria-label="شريط اختصارات تطبيق التلميذ"
        className="shrink-0 grid grid-cols-5 gap-1 p-1.5 rounded-2xl bg-white dark:bg-[#171D29] border border-[#E0E2EC] dark:border-[#2C3548] md-elevation-2"
      >
        {(
          [
            {
              id: 'home' as const,
              label: 'الرئيسية',
              icon: Home,
              badge: invites.length > 0 && activeBottomTab !== 'home' ? invites.length : 0,
              isRedBadge: false,
            },
            {
              id: 'notifications' as const,
              label: 'الإشعارات',
              icon: Bell,
              badge: totalUnreadNotificationsBadge,
              isRedBadge: true,
            },
            {
              id: 'messages' as const,
              label: 'الرسائل',
              icon: Mail,
              badge: unreadMessagesCount,
              isRedBadge: true,
            },
            {
              id: 'polls' as const,
              label: 'الاستفتاء',
              icon: Vote,
              badge: unreadPollsBadge,
              isRedBadge: true,
            },
            {
              id: 'suggestions' as const,
              label: 'اقتراحاتي',
              icon: Lightbulb,
              badge: 0,
              isRedBadge: false,
            },
          ] as const
        ).map((item) => {
          const IconComp = item.icon;
          const isActive = activeBottomTab === item.id;
          const hasRedAlert = item.isRedBadge && item.badge > 0;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectBottomTab(item.id)}
              className={`relative min-h-[54px] px-1 py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-all ${
                isActive
                  ? 'bg-[#E8EAF6] dark:bg-[#252E52] text-[#1A237E] dark:text-[#DCE2FF]'
                  : hasRedAlert
                  ? 'bg-[#FEF2F2] dark:bg-[#33161A] text-[#DC2626] dark:text-[#FCA5A5]'
                  : 'text-[#5F6368] dark:text-[#9AA4B8] hover:bg-[#F3F6FC] dark:hover:bg-[#1E2534]'
              }`}
            >
              <div className="relative">
                <IconComp size={19} />
                {item.badge > 0 && (
                  <span
                    className={`absolute -top-2 -left-3 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-black flex items-center justify-center tabular-nums shadow-sm ${
                      item.isRedBadge
                        ? 'bg-[#DC2626] text-white'
                        : 'bg-[#006C4C] text-white'
                    }`}
                  >
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </div>
              <span className="text-[10px] sm:text-xs font-black leading-tight truncate max-w-full">
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Send Suggestion Modal */}
      <Modal
        isOpen={isSuggestionModalOpen}
        onClose={() => setIsSuggestionModalOpen(false)}
        title="إرسال اقتراح لتحسين التطبيق والتحديات"
      >
        <form onSubmit={handleSubmitSuggestion} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-[#444746] dark:text-[#B6C0D2]">
              نوع الاقتراح
            </label>
            <div className="grid grid-cols-2 gap-2">
              {SUGGESTION_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSuggestionCategory(cat)}
                  className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-bold border transition-colors ${
                    suggestionCategory === cat
                      ? 'bg-[#3949AB] text-white border-[#3949AB]'
                      : 'bg-[#F8FAFD] dark:bg-[#131924] text-[#1F1F1F] dark:text-[#E6EAF2] border-[#DADCE0] dark:border-[#39445C]'
                  }`}
                >
                  {SUGGESTION_CATEGORY_LABELS[cat]}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-bold text-[#444746] dark:text-[#B6C0D2]">
              <label htmlFor="student-suggestion-input">تفاصيل اقتراحك</label>
              <span className="font-mono tabular-nums text-[11px] text-[#747775] dark:text-[#8F99AD]">
                {suggestionMessage.length}/600
              </span>
            </div>
            <textarea
              id="student-suggestion-input"
              value={suggestionMessage}
              onChange={(e) => setSuggestionMessage(e.target.value.slice(0, 600))}
              rows={4}
              maxLength={600}
              required
              placeholder="اكتب فكرتك لتحدٍّ جديد أو ميزة تتمنى إضافتها في التطبيق..."
              className="w-full p-3 rounded-2xl bg-[#F8FAFD] dark:bg-[#131924] border border-[#C4C7C5] dark:border-[#39445C] focus:border-[#3949AB] dark:focus:border-[#8FA4FF] text-sm text-[#1F1F1F] dark:text-[#E6EAF2] outline-none resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setIsSuggestionModalOpen(false)}
            >
              إلغاء
            </Button>
            <Button
              type="submit"
              icon={Send}
              disabled={isSubmittingSuggestion || suggestionMessage.trim().length < 5}
            >
              {isSubmittingSuggestion ? 'جاري الإرسال...' : 'إرسال الاقتراح'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
