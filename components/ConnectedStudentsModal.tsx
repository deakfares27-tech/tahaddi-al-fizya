import React, { useEffect, useMemo, useState } from 'react';
import { User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  onSnapshot,
  query,
} from 'firebase/firestore';
import {
  Ban,
  CheckCircle2,
  Loader2,
  Mail,
  Monitor,
  Search,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { Button, Input, Modal } from './UI';
import { db } from '../firebase';
import { banStudentAndDevice, unbanStudentOrDevice } from '../utils/banEnforcement';
import {
  BannedDeviceRecord,
  BannedUserRecord,
  GRADE_LEVEL_LABELS,
  GRADE_LEVEL_LIST,
  GradeLevel,
  StudentDevicePlatform,
  StudentPresence,
  StudentProfile,
} from '../types';
import type { DirectMessageTarget } from './SupervisorCommsAndPollsModal';

interface ConnectedStudentsModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: FirebaseUser | null;
  onNotify: (message: string, type?: 'success' | 'error') => void;
  onMessageStudent?: (target: DirectMessageTarget) => void;
}

const ONLINE_FRESHNESS_MS = 180_000; // 3 minutes window

function getTimestampMillis(ts: unknown): number {
  if (typeof ts === 'number') return ts;
  if (ts && typeof ts === 'object') {
    const obj = ts as { toMillis?: () => number; seconds?: number };
    if (typeof obj.toMillis === 'function') return obj.toMillis();
    if (typeof obj.seconds === 'number') return obj.seconds * 1000;
  }
  return 0;
}

function formatLastSeen(ms: number): string {
  if (!ms) return 'غير معروف';
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'الآن';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `منذ ${diffMin} د`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `منذ ${diffHr} سا`;
  return new Date(ms).toLocaleDateString('ar-DZ');
}

const VIEW_LABELS: Record<string, string> = {
  portal: 'تطبيق تحدي الفيزياء',
  live_quiz: 'غرفة تحدٍّ مباشر',
  online_exam: 'اختبار إلكتروني',
};

interface CombinedStudentRow {
  uid: string;
  email: string;
  fullName: string;
  level: GradeLevel;
  className: string;
  gender: 'male' | 'female';
  deviceId: string;
  deviceLabel: string;
  platform: StudentDevicePlatform;
  isOnlineNow: boolean;
  currentViewLabel: string;
  currentSessionId?: string;
  lastSeenMs: number;
  isUserBanned: boolean;
  isDeviceBanned: boolean;
}

export const ConnectedStudentsModal: React.FC<ConnectedStudentsModalProps> = ({
  isOpen,
  onClose,
  user,
  onNotify,
  onMessageStudent,
}) => {
  const [tab, setTab] = useState<'online' | 'all' | 'banned'>('online');
  const [searchText, setSearchText] = useState('');
  const [levelFilter, setLevelFilter] = useState<'all' | GradeLevel>('all');

  const [presenceList, setPresenceList] = useState<StudentPresence[]>([]);
  const [profilesList, setProfilesList] = useState<StudentProfile[]>([]);
  const [bannedUsers, setBannedUsers] = useState<BannedUserRecord[]>([]);
  const [bannedDevices, setBannedDevices] = useState<BannedDeviceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [restricted, setRestricted] = useState(false);

  const [confirmBanTarget, setConfirmBanTarget] = useState<CombinedStudentRow | null>(null);
  const [banReason, setBanReason] = useState('');
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    if (!isOpen) return;
    const timer = setInterval(() => setNowTick(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !user || !user.emailVerified) return;
    setLoading(true);
    setRestricted(false);

    const handleDenied = () => {
      setRestricted(true);
      setLoading(false);
    };

    const unsubPresence = onSnapshot(
      query(collection(db, 'studentPresence')),
      (snap) => {
        setPresenceList(snap.docs.map((d) => d.data() as StudentPresence));
        setLoading(false);
      },
      handleDenied
    );

    const unsubProfiles = onSnapshot(
      query(collection(db, 'studentProfiles')),
      (snap) => {
        setProfilesList(snap.docs.map((d) => d.data() as StudentProfile));
        setLoading(false);
      },
      () => {
        // non-fatal if presence succeeds
      }
    );

    const unsubBannedUsers = onSnapshot(
      query(collection(db, 'bannedUsers')),
      (snap) => {
        setBannedUsers(snap.docs.map((d) => d.data() as BannedUserRecord));
      },
      () => undefined
    );

    const unsubBannedDevices = onSnapshot(
      query(collection(db, 'bannedDevices')),
      (snap) => {
        setBannedDevices(snap.docs.map((d) => d.data() as BannedDeviceRecord));
      },
      () => undefined
    );

    return () => {
      unsubPresence();
      unsubProfiles();
      unsubBannedUsers();
      unsubBannedDevices();
    };
  }, [isOpen, user?.uid, user?.emailVerified]);

  const bannedUidSet = useMemo(
    () => new Set(bannedUsers.map((b) => b.uid)),
    [bannedUsers]
  );
  const bannedDeviceSet = useMemo(
    () => new Set(bannedDevices.map((d) => d.deviceId)),
    [bannedDevices]
  );

  const combinedRows = useMemo<CombinedStudentRow[]>(() => {
    const map = new Map<string, CombinedStudentRow>();

    for (const p of profilesList) {
      if (!p?.uid) continue;
      map.set(p.uid, {
        uid: p.uid,
        email: p.email || '',
        fullName: p.fullName || 'تلميذ',
        level: p.level || '3am',
        className: p.className || '',
        gender: p.gender || 'male',
        deviceId: '',
        deviceLabel: '',
        platform: 'web',
        isOnlineNow: false,
        currentViewLabel: 'غير متصل',
        lastSeenMs: getTimestampMillis(p.updatedAt),
        isUserBanned: bannedUidSet.has(p.uid),
        isDeviceBanned: false,
      });
    }

    for (const pr of presenceList) {
      if (!pr?.uid) continue;
      const lastSeenMs = getTimestampMillis(pr.lastSeenAt || pr.updatedAt);
      const isFresh = Boolean(pr.isOnline) && nowTick - lastSeenMs < ONLINE_FRESHNESS_MS;
      const devId = pr.deviceId || '';
      map.set(pr.uid, {
        uid: pr.uid,
        email: pr.email || map.get(pr.uid)?.email || '',
        fullName: pr.fullName || map.get(pr.uid)?.fullName || 'تلميذ',
        level: pr.level || map.get(pr.uid)?.level || '3am',
        className: pr.className || map.get(pr.uid)?.className || '',
        gender: pr.gender || map.get(pr.uid)?.gender || 'male',
        deviceId: devId,
        deviceLabel: pr.deviceLabel || (pr.platform === 'android' ? 'تطبيق Android' : 'متصفح الويب'),
        platform: pr.platform || 'web',
        isOnlineNow: isFresh,
        currentViewLabel: isFresh
          ? VIEW_LABELS[pr.currentView] || 'متصل الآن'
          : `آخر ظهور ${formatLastSeen(lastSeenMs)}`,
        currentSessionId: pr.currentSessionId,
        lastSeenMs,
        isUserBanned: bannedUidSet.has(pr.uid),
        isDeviceBanned: devId ? bannedDeviceSet.has(devId) : false,
      });
    }

    return Array.from(map.values()).sort((a, b) => {
      if (a.isOnlineNow !== b.isOnlineNow) return a.isOnlineNow ? -1 : 1;
      return b.lastSeenMs - a.lastSeenMs;
    });
  }, [profilesList, presenceList, bannedUidSet, bannedDeviceSet, nowTick]);

  const onlineCount = useMemo(
    () => combinedRows.filter((r) => r.isOnlineNow && !r.isUserBanned && !r.isDeviceBanned).length,
    [combinedRows]
  );

  const filteredStudents = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return combinedRows.filter((row) => {
      if (tab === 'online' && !row.isOnlineNow) return false;
      if (levelFilter !== 'all' && row.level !== levelFilter) return false;
      if (!q) return true;
      return (
        row.fullName.toLowerCase().includes(q) ||
        row.email.toLowerCase().includes(q) ||
        row.className.toLowerCase().includes(q) ||
        row.deviceId.toLowerCase().includes(q) ||
        row.deviceLabel.toLowerCase().includes(q)
      );
    });
  }, [combinedRows, tab, levelFilter, searchText]);

  const mergedBannedEntries = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        uid?: string;
        deviceId?: string;
        name: string;
        email: string;
        deviceLabel: string;
        reason: string;
        bannedAtMs: number;
      }
    >();

    for (const u of bannedUsers) {
      const k = u.deviceId || u.uid;
      map.set(k, {
        key: k,
        uid: u.uid,
        deviceId: u.deviceId,
        name: u.fullName || 'حساب محظور',
        email: u.email || '',
        deviceLabel: u.deviceLabel || '',
        reason: u.reason || '',
        bannedAtMs: getTimestampMillis(u.bannedAt),
      });
    }

    for (const d of bannedDevices) {
      const existing = map.get(d.deviceId);
      if (existing) {
        existing.deviceId = d.deviceId;
        if (!existing.name && d.studentName) existing.name = d.studentName;
        if (!existing.email && d.studentEmail) existing.email = d.studentEmail;
        if (!existing.deviceLabel && d.deviceLabel) existing.deviceLabel = d.deviceLabel;
      } else {
        map.set(d.deviceId, {
          key: d.deviceId,
          uid: d.studentUid,
          deviceId: d.deviceId,
          name: d.studentName || 'جهاز محظور',
          email: d.studentEmail || '',
          deviceLabel: d.deviceLabel || '',
          reason: d.reason || '',
          bannedAtMs: getTimestampMillis(d.bannedAt),
        });
      }
    }

    const q = searchText.trim().toLowerCase();
    return Array.from(map.values())
      .filter((entry) => {
        if (!q) return true;
        return (
          entry.name.toLowerCase().includes(q) ||
          entry.email.toLowerCase().includes(q) ||
          (entry.deviceId || '').toLowerCase().includes(q) ||
          entry.deviceLabel.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.bannedAtMs - a.bannedAtMs);
  }, [bannedUsers, bannedDevices, searchText]);

  const executeBan = async (row: CombinedStudentRow) => {
    if (!user) return;
    setBusyUid(row.uid);
    try {
      await banStudentAndDevice(user, {
        uid: row.uid,
        email: row.email,
        fullName: row.fullName,
        deviceId: row.deviceId || undefined,
        deviceLabel: row.deviceLabel || undefined,
        platform: row.platform,
        reason: banReason.trim() || undefined,
        sessionId: row.currentSessionId || undefined,
      });
      setConfirmBanTarget(null);
      setBanReason('');
      onNotify(
        row.deviceId
          ? `تم حظر التلميذ (${row.fullName}) وجهازه نهائياً حتى مع تغيير البريد أو إعادة التثبيت.`
          : `تم حظر حساب التلميذ (${row.fullName}).`
      );
    } catch {
      onNotify('تعذر تنفيذ الحظر. تأكد من صلاحيات المشرف وحاول مجدداً.', 'error');
    } finally {
      setBusyUid(null);
    }
  };

  const executeUnban = async (target: { uid?: string; deviceId?: string; name?: string }) => {
    setBusyUid(target.uid || target.deviceId || 'unban');
    try {
      await unbanStudentOrDevice({ uid: target.uid, deviceId: target.deviceId });
      onNotify(`تم إلغاء الحظر عن (${target.name || 'التلميذ'}) بنجاح.`);
    } catch {
      onNotify('تعذر إلغاء الحظر حالياً.', 'error');
    } finally {
      setBusyUid(null);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="الحسابات النشيطة والمتصلة وإدارة الحظر"
      maxWidth="max-w-4xl"
    >
      <div className="space-y-4" dir="rtl">
        {/* Live Summary Strip */}
        <div className="grid grid-cols-3 gap-2.5">
          <div className="p-3 rounded-2xl bg-[#E6F4EA] dark:bg-[#0F2E24] border border-[#A8DAB5] dark:border-[#1E5641] flex items-center justify-between">
            <div>
              <p className="text-[11px] font-bold text-[#006C4C] dark:text-[#86EFAC]">المتصلون الآن</p>
              <p className="text-xl font-black text-[#00553B] dark:text-[#D1FAE5]">{onlineCount}</p>
            </div>
            <Wifi size={20} className="text-[#006C4C] dark:text-[#6EE7B7]" />
          </div>
          <div className="p-3 rounded-2xl bg-[#EEF2FA] dark:bg-[#1E2534] border border-[#C5CAE9] dark:border-[#39445C] flex items-center justify-between">
            <div>
              <p className="text-[11px] font-bold text-[#3949AB] dark:text-[#A4B7FF]">كل الحسابات</p>
              <p className="text-xl font-black text-[#1A237E] dark:text-[#E6EAF2]">{combinedRows.length}</p>
            </div>
            <Users size={20} className="text-[#3949AB] dark:text-[#A4B7FF]" />
          </div>
          <div className="p-3 rounded-2xl bg-[#FFDAD6] dark:bg-[#3B171B] border border-[#F2B8B5] dark:border-[#692B31] flex items-center justify-between">
            <div>
              <p className="text-[11px] font-bold text-[#93000A] dark:text-[#FFB4AB]">المحظورون</p>
              <p className="text-xl font-black text-[#690005] dark:text-[#FFDAD6]">{mergedBannedEntries.length}</p>
            </div>
            <Ban size={20} className="text-[#BA1A1A] dark:text-[#FFB4AB]" />
          </div>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex p-1 rounded-2xl bg-[#F3F6FC] dark:bg-[#131924] gap-1">
            <button
              type="button"
              onClick={() => setTab('online')}
              className={`px-3 py-1.5 rounded-xl text-xs font-black transition-colors ${
                tab === 'online'
                  ? 'bg-white dark:bg-[#1E2534] text-[#006C4C] dark:text-[#6EE7B7] shadow-sm'
                  : 'text-[#5F6368] dark:text-[#8F99AD]'
              }`}
            >
              المتصلون الآن ({onlineCount})
            </button>
            <button
              type="button"
              onClick={() => setTab('all')}
              className={`px-3 py-1.5 rounded-xl text-xs font-black transition-colors ${
                tab === 'all'
                  ? 'bg-white dark:bg-[#1E2534] text-[#3949AB] dark:text-[#A4B7FF] shadow-sm'
                  : 'text-[#5F6368] dark:text-[#8F99AD]'
              }`}
            >
              كل الحسابات ({combinedRows.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('banned')}
              className={`px-3 py-1.5 rounded-xl text-xs font-black transition-colors ${
                tab === 'banned'
                  ? 'bg-white dark:bg-[#1E2534] text-[#BA1A1A] dark:text-[#FFB4AB] shadow-sm'
                  : 'text-[#5F6368] dark:text-[#8F99AD]'
              }`}
            >
              المحظورون ({mergedBannedEntries.length})
            </button>
          </div>

          {tab !== 'banned' && (
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => setLevelFilter('all')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                  levelFilter === 'all'
                    ? 'bg-[#3949AB] text-white border-[#3949AB]'
                    : 'bg-[#F8FAFD] dark:bg-[#131924] text-[#444746] dark:text-[#B6C0D2] border-[#DADCE0] dark:border-[#39445C]'
                }`}
              >
                الكل
              </button>
              {GRADE_LEVEL_LIST.map((lvl) => (
                <button
                  key={lvl.value}
                  type="button"
                  onClick={() => setLevelFilter(lvl.value)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                    levelFilter === lvl.value
                      ? 'bg-[#3949AB] text-white border-[#3949AB]'
                      : 'bg-[#F8FAFD] dark:bg-[#131924] text-[#444746] dark:text-[#B6C0D2] border-[#DADCE0] dark:border-[#39445C]'
                  }`}
                >
                  {lvl.short}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Search */}
        <div className="relative">
          <Search size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#747775]" />
          <Input
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="ابحث بالاسم، البريد، القسم، أو معرّف الجهاز..."
            className="pr-9"
          />
        </div>

        {/* Inline Confirm Ban Banner */}
        {confirmBanTarget && (
          <div className="p-3.5 rounded-2xl bg-[#FFDAD6] dark:bg-[#3B171B] border border-[#F2B8B5] dark:border-[#692B31] space-y-2.5">
            <div className="flex items-start gap-2">
              <ShieldAlert size={18} className="text-[#BA1A1A] dark:text-[#FFB4AB] shrink-0 mt-0.5" />
              <div className="text-xs text-[#93000A] dark:text-[#FFB4AB]">
                <p className="font-black text-sm">
                  تأكيد حظر «{confirmBanTarget.fullName}» وحظر جهازه نهائياً
                </p>
                <p className="mt-0.5">
                  سيُمنع هذا التلميذ وجهازه ({confirmBanTarget.deviceLabel || 'جهاز مسجل'}) من الدخول للتطبيق أو المشاركة في أي تحدٍّ حتى لو قام بإعادة تثبيت التطبيق أو التسجيل ببريد إلكتروني جديد.
                </p>
              </div>
            </div>
            <Input
              value={banReason}
              onChange={(e) => setBanReason(e.target.value)}
              placeholder="سبب الحظر (اختياري، سيظهر للتلميذ عند منعه)..."
              maxLength={200}
            />
            <div className="flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setConfirmBanTarget(null);
                  setBanReason('');
                }}
              >
                إلغاء
              </Button>
              <Button
                type="button"
                variant="danger"
                size="sm"
                icon={Ban}
                disabled={busyUid === confirmBanTarget.uid}
                onClick={() => void executeBan(confirmBanTarget)}
              >
                {busyUid === confirmBanTarget.uid ? 'جاري الحظر...' : 'تأكيد الحظر والجهاز'}
              </Button>
            </div>
          </div>
        )}

        {/* List Area */}
        {restricted ? (
          <div className="p-5 rounded-2xl bg-[#FFF3E0] dark:bg-[#2F2112] text-xs font-bold text-[#7A3800] dark:text-[#FFCC80] text-center">
            عرض سجل الحسابات المتصلة وإدارة الحظر محصور بحساب مدير المنصة الرئيسي لحماية بيانات التلاميذ.
          </div>
        ) : loading ? (
          <div className="py-10 flex flex-col items-center gap-2 text-xs font-bold text-[#5F6368] dark:text-[#8F99AD]">
            <Loader2 size={24} className="animate-spin text-[#3949AB]" />
            <span>جاري تحميل الحسابات النشيطة والمتصلة...</span>
          </div>
        ) : tab === 'banned' ? (
          <div className="space-y-2 max-h-[380px] overflow-y-auto custom-scroll pr-1">
            {mergedBannedEntries.length === 0 ? (
              <div className="py-10 text-center text-xs font-bold text-[#5F6368] dark:text-[#8F99AD]">
                لا توجد حسابات أو أجهزة محظورة حالياً.
              </div>
            ) : (
              mergedBannedEntries.map((entry) => (
                <div
                  key={entry.key}
                  className="p-3 rounded-2xl bg-[#FFF5F5] dark:bg-[#2A1418] border border-[#F2B8B5] dark:border-[#692B31] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-black text-sm text-[#690005] dark:text-[#FFDAD6]">
                        {entry.name}
                      </span>
                      {entry.email && (
                        <span className="text-[11px] font-bold text-[#93000A] dark:text-[#FFB4AB]" dir="ltr">
                          {entry.email}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#7A271A] dark:text-[#FECDD3]">
                      {entry.deviceLabel && <span>الجهاز: {entry.deviceLabel}</span>}
                      {entry.deviceId && (
                        <span className="font-mono opacity-80" dir="ltr">
                          {entry.deviceId.slice(0, 14)}...
                        </span>
                      )}
                      {entry.reason && <span>· السبب: {entry.reason}</span>}
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    icon={ShieldCheck}
                    disabled={busyUid === (entry.uid || entry.deviceId)}
                    onClick={() =>
                      void executeUnban({
                        uid: entry.uid,
                        deviceId: entry.deviceId,
                        name: entry.name,
                      })
                    }
                  >
                    إلغاء الحظر
                  </Button>
                </div>
              ))
            )}
          </div>
        ) : (
          <div className="space-y-2 max-h-[380px] overflow-y-auto custom-scroll pr-1">
            {filteredStudents.length === 0 ? (
              <div className="py-10 text-center text-xs font-bold text-[#5F6368] dark:text-[#8F99AD]">
                {tab === 'online'
                  ? 'لا يوجد تلاميذ متصلون في هذه اللحظة.'
                  : 'لا توجد حسابات مطابقة للبحث.'}
              </div>
            ) : (
              filteredStudents.map((row) => {
                const isBanned = row.isUserBanned || row.isDeviceBanned;
                return (
                  <div
                    key={row.uid}
                    className={`p-3 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                      isBanned
                        ? 'bg-[#FFF5F5] dark:bg-[#2A1418] border-[#F2B8B5] dark:border-[#692B31]'
                        : row.isOnlineNow
                        ? 'bg-[#F0FDF4] dark:bg-[#0F241B] border-[#A8DAB5] dark:border-[#1E5641]'
                        : 'bg-[#F8FAFD] dark:bg-[#131924] border-[#E0E2EC] dark:border-[#2C3548]'
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                            isBanned
                              ? 'bg-[#BA1A1A]'
                              : row.isOnlineNow
                              ? 'bg-[#16A34A] animate-pulse'
                              : 'bg-[#94A3B8]'
                          }`}
                        />
                        <span className="font-black text-sm text-[#1F1F1F] dark:text-[#E6EAF2]">
                          {row.fullName}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white/80 dark:bg-[#1E2534] text-[#3949AB] dark:text-[#A4B7FF] border border-[#DADCE0] dark:border-[#39445C]">
                          {GRADE_LEVEL_LABELS[row.level]} · {row.className}
                        </span>
                        <span className="text-[10px] font-bold text-[#5F6368] dark:text-[#8F99AD]">
                          {row.gender === 'female' ? 'أنثى' : 'ذكر'}
                        </span>
                        {isBanned && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-[#BA1A1A] text-white">
                            محظور
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 text-[11px] text-[#5F6368] dark:text-[#8F99AD]">
                        {row.email && (
                          <span className="font-medium" dir="ltr">
                            {row.email}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 font-bold text-[#0F766E] dark:text-[#6EE7B7]">
                          {row.isOnlineNow ? <Wifi size={12} /> : <WifiOff size={12} />}
                          {row.currentViewLabel}
                          {row.currentSessionId ? ` (${row.currentSessionId})` : ''}
                        </span>
                        {row.deviceLabel && (
                          <span className="inline-flex items-center gap-1">
                            {row.platform === 'android' || row.platform === 'ios' ? (
                              <Smartphone size={12} />
                            ) : (
                              <Monitor size={12} />
                            )}
                            {row.deviceLabel}
                          </span>
                        )}
                        {row.deviceId && (
                          <span className="font-mono text-[10px] opacity-75" dir="ltr">
                            #{row.deviceId.slice(0, 12)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {onMessageStudent && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          icon={Mail}
                          onClick={() => {
                            onClose();
                            onMessageStudent({
                              uid: row.uid,
                              fullName: row.fullName,
                              level: row.level,
                              className: row.className,
                            });
                          }}
                        >
                          مراسلة
                        </Button>
                      )}
                      {isBanned ? (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          icon={CheckCircle2}
                          disabled={busyUid === row.uid}
                          onClick={() =>
                            void executeUnban({
                              uid: row.uid,
                              deviceId: row.deviceId || undefined,
                              name: row.fullName,
                            })
                          }
                        >
                          إلغاء الحظر
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="danger"
                          size="sm"
                          icon={Ban}
                          onClick={() => {
                            setConfirmBanTarget(row);
                            setBanReason('');
                          }}
                        >
                          حظر التلميذ والجهاز
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </Modal>
  );
};
