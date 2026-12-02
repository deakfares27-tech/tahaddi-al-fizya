import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { type User as FirebaseUser } from 'firebase/auth';
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import {
  Award,
  BarChart3,
  BookOpen,
  CheckCircle2,
  CloudOff,
  Download,
  FileText,
  Filter,
  Loader2,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trophy,
  Users,
} from 'lucide-react';
import { db } from '../firebase';
import { Badge, Button, Card } from './UI';
import { extractFirestoreMillis } from '../utils/serverTime';
import { type AppView } from '../utils/routeHelpers';
import {
  ALL_QUESTION_TYPES,
  ClassGroup,
  GRADE_LEVEL_LABELS,
  GRADE_LEVEL_LIST,
  GradeLevel,
  LIVE_GAME_MODE_LABELS,
  LeaderboardEntry,
  LiveGameMode,
  LiveSession,
  OnlineExam,
  OnlineExamSubmission,
  QUESTION_TYPE_LABELS,
  Question,
  QuestionType,
  SessionLeaderboardSummary,
  SessionParticipant,
  getLiveGameModeDisplayLabel,
} from '../types';

type AnalyticsTab = 'overview' | 'live' | 'exams';

interface SupervisorAnalyticsViewProps {
  user: FirebaseUser | null;
  authReady: boolean;
  classes: ClassGroup[];
  questions: Question[];
  askedQuestionIds: number[];
  onResetAskedQuestions: () => void;
  onNavigate: (view: AppView) => void;
  onBackHome: () => void;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

function formatArabicDateTime(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '—';
  try {
    return new Intl.DateTimeFormat('ar-DZ', {
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleString();
  }
}

function formatDurationShort(sec: number): string {
  const safe = Math.max(0, Math.round(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return m > 0 ? `${m}د ${s}ث` : `${s}ث`;
}

function escapeCsvCell(value: string | number): string {
  const raw = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function downloadCsvFile(filename: string, headers: string[], rows: (string | number)[][]) {
  const csvLines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob(['\uFEFF' + csvLines.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

const QUESTION_TYPE_BAR_COLORS: Record<QuestionType, string> = {
  mcq: 'bg-[#3949AB]',
  true_false: 'bg-[#00897B]',
  matching: 'bg-[#7B1FA2]',
  drag_fill: 'bg-[#E65100]',
  drag_word: 'bg-[#0288D1]',
  classify: 'bg-[#2E7D32]',
  ordering: 'bg-[#C2185B]',
  find_error: 'bg-[#D84315]',
};

export const SupervisorAnalyticsView: React.FC<SupervisorAnalyticsViewProps> = ({
  user,
  authReady,
  classes,
  questions,
  askedQuestionIds,
  onResetAskedQuestions,
  onNavigate,
  onBackHome,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<AnalyticsTab>('overview');
  const [levelFilter, setLevelFilter] = useState<GradeLevel | 'all'>('all');

  const [cloudLoading, setCloudLoading] = useState(false);
  const [cloudError, setCloudError] = useState('');
  const [liveSessions, setLiveSessions] = useState<LiveSession[]>([]);
  const [onlineExams, setOnlineExams] = useState<OnlineExam[]>([]);

  const [selectedSessionId, setSelectedSessionId] = useState<string>('');
  const [sessionDetailLoading, setSessionDetailLoading] = useState(false);
  const [sessionLeaderboard, setSessionLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [sessionTotalCount, setSessionTotalCount] = useState(0);
  const [sessionFinishedCount, setSessionFinishedCount] = useState(0);

  const [selectedExamId, setSelectedExamId] = useState<string>('');
  const [examSubmissionsLoading, setExamSubmissionsLoading] = useState(false);
  const [examSubmissions, setExamSubmissions] = useState<OnlineExamSubmission[]>([]);

  const isSupervisorVerified = Boolean(authReady && user && user.emailVerified);

  const loadCloudSummary = useCallback(async () => {
    if (!isSupervisorVerified || !user) return;
    setCloudLoading(true);
    setCloudError('');
    try {
      const [sessionsSnap, examsSnap] = await Promise.all([
        getDocs(query(collection(db, 'liveSessions'), where('supervisorId', '==', user.uid))),
        getDocs(query(collection(db, 'onlineExams'), where('supervisorId', '==', user.uid))),
      ]);

      const fetchedSessions = sessionsSnap.docs
        .map((d) => d.data() as LiveSession)
        .sort(
          (a, b) =>
            extractFirestoreMillis(b.createdAt, 0) - extractFirestoreMillis(a.createdAt, 0)
        );
      const fetchedExams = examsSnap.docs
        .map((d) => d.data() as OnlineExam)
        .sort(
          (a, b) =>
            extractFirestoreMillis(b.createdAt, 0) - extractFirestoreMillis(a.createdAt, 0)
        );

      setLiveSessions(fetchedSessions);
      setOnlineExams(fetchedExams);

      setSelectedSessionId((prev) =>
        prev && fetchedSessions.some((s) => s.sessionId === prev)
          ? prev
          : fetchedSessions[0]?.sessionId || ''
      );
      setSelectedExamId((prev) =>
        prev && fetchedExams.some((e) => e.examId === prev)
          ? prev
          : fetchedExams[0]?.examId || ''
      );
    } catch (err) {
      console.error('Analytics load error:', err);
      setCloudError('تعذر جلب البيانات السحابية للمسابقات والاختبارات حالياً.');
    } finally {
      setCloudLoading(false);
    }
  }, [isSupervisorVerified, user]);

  useEffect(() => {
    if (isSupervisorVerified) {
      void loadCloudSummary();
    } else {
      setLiveSessions([]);
      setOnlineExams([]);
    }
  }, [isSupervisorVerified, loadCloudSummary]);

  // Load selected live session leaderboard or participants
  useEffect(() => {
    if (!isSupervisorVerified || !selectedSessionId) {
      setSessionLeaderboard([]);
      setSessionTotalCount(0);
      setSessionFinishedCount(0);
      return;
    }

    let cancelled = false;
    const loadSessionDetails = async () => {
      setSessionDetailLoading(true);
      try {
        const summarySnap = await getDoc(
          doc(db, 'liveSessions', selectedSessionId, 'summary', 'leaderboard')
        );
        if (cancelled) return;
        if (summarySnap.exists()) {
          const summary = summarySnap.data() as SessionLeaderboardSummary;
          const rows = Array.isArray(summary.rankings) ? [...summary.rankings] : [];
          rows.sort((a, b) => b.s - a.s || a.t - b.t);
          setSessionLeaderboard(rows);
          setSessionTotalCount(summary.totalCount ?? rows.length);
          setSessionFinishedCount(
            summary.finishedCount ?? rows.filter((entry) => entry.f).length
          );
          return;
        }

        const partSnap = await getDocs(
          query(
            collection(db, 'liveSessions', selectedSessionId, 'participants'),
            where('sessionId', '==', selectedSessionId)
          )
        );
        if (cancelled) return;
        const rows: LeaderboardEntry[] = partSnap.docs
          .map((d) => d.data() as SessionParticipant)
          .map((p) => ({
            id: p.participantId,
            n: p.fullName,
            c: p.className,
            s: p.score,
            k: p.correctCount,
            a: p.answeredCount,
            t: p.totalTimeMs,
            f: p.finished,
            tm: p.teamName,
            g: p.gender === 'female' ? ('f' as const) : p.gender === 'male' ? ('m' as const) : undefined,
          }))
          .sort((a, b) => b.s - a.s || a.t - b.t);
        setSessionLeaderboard(rows);
        setSessionTotalCount(rows.length);
        setSessionFinishedCount(rows.filter((entry) => entry.f).length);
      } catch {
        if (!cancelled) {
          setSessionLeaderboard([]);
          setSessionTotalCount(0);
          setSessionFinishedCount(0);
        }
      } finally {
        if (!cancelled) setSessionDetailLoading(false);
      }
    };

    void loadSessionDetails();
    return () => {
      cancelled = true;
    };
  }, [isSupervisorVerified, selectedSessionId]);

  // Load selected online exam submissions
  useEffect(() => {
    if (!isSupervisorVerified || !selectedExamId) {
      setExamSubmissions([]);
      return;
    }

    let cancelled = false;
    const loadSubmissions = async () => {
      setExamSubmissionsLoading(true);
      try {
        const subSnap = await getDocs(
          query(
            collection(db, 'onlineExams', selectedExamId, 'submissions'),
            where('examId', '==', selectedExamId)
          )
        );
        if (cancelled) return;
        const subs = subSnap.docs
          .map((d) => d.data() as OnlineExamSubmission)
          .sort(
            (a, b) =>
              extractFirestoreMillis(b.submittedAt, 0) - extractFirestoreMillis(a.submittedAt, 0)
          );
        setExamSubmissions(subs);
      } catch {
        if (!cancelled) setExamSubmissions([]);
      } finally {
        if (!cancelled) setExamSubmissionsLoading(false);
      }
    };

    void loadSubmissions();
    return () => {
      cancelled = true;
    };
  }, [isSupervisorVerified, selectedExamId]);

  // --- LOCAL STATS ---
  const filteredClasses = useMemo(
    () => (levelFilter === 'all' ? classes : classes.filter((c) => c.level === levelFilter)),
    [classes, levelFilter]
  );

  const studentStats = useMemo(() => {
    let total = 0;
    let male = 0;
    let female = 0;
    let participating = 0;
    const byLevel: Record<GradeLevel, { classesCount: number; studentsCount: number }> = {
      '1am': { classesCount: 0, studentsCount: 0 },
      '2am': { classesCount: 0, studentsCount: 0 },
      '3am': { classesCount: 0, studentsCount: 0 },
      '4am': { classesCount: 0, studentsCount: 0 },
    };

    filteredClasses.forEach((cls) => {
      const lvl = byLevel[cls.level] ? cls.level : '3am';
      byLevel[lvl].classesCount += 1;
      byLevel[lvl].studentsCount += cls.students.length;
      cls.students.forEach((st) => {
        total += 1;
        if (st.gender === 'female') female += 1;
        else male += 1;
        if (st.participating !== false) participating += 1;
      });
    });

    return {
      classesCount: filteredClasses.length,
      total,
      male,
      female,
      participating,
      paused: Math.max(0, total - participating),
      byLevel,
    };
  }, [filteredClasses]);

  const questionStats = useMemo(() => {
    const filtered =
      levelFilter === 'all' ? questions : questions.filter((q) => q.level === levelFilter);
    const byType = {} as Record<QuestionType, number>;
    ALL_QUESTION_TYPES.forEach((t) => {
      byType[t] = 0;
    });
    const byLevel: Record<GradeLevel, number> = {
      '1am': 0,
      '2am': 0,
      '3am': 0,
      '4am': 0,
    };
    const askedSet = new Set(askedQuestionIds);
    let askedInScope = 0;

    filtered.forEach((q) => {
      const qType = q.type || 'mcq';
      byType[qType] = (byType[qType] || 0) + 1;
      if (q.level && byLevel[q.level] !== undefined) {
        byLevel[q.level] += 1;
      }
      if (askedSet.has(q.id)) askedInScope += 1;
    });

    return {
      total: filtered.length,
      byType,
      byLevel,
      askedInScope,
      usagePct: filtered.length > 0 ? Math.round((askedInScope / filtered.length) * 100) : 0,
    };
  }, [questions, levelFilter, askedQuestionIds]);

  // --- LIVE SESSION AGGREGATES ---
  const liveOverview = useMemo(() => {
    const filtered =
      levelFilter === 'all' ? liveSessions : liveSessions.filter((s) => s.level === levelFilter);
    const active = filtered.filter((s) => s.status === 'active' || s.status === 'countdown').length;
    const waiting = filtered.filter((s) => s.status === 'waiting').length;
    const finished = filtered.filter((s) => s.status === 'finished').length;
    const modeCounts = new Map<LiveGameMode, number>();
    filtered.forEach((s) => {
      const mode: LiveGameMode = s.gameMode || 'classic';
      modeCounts.set(mode, (modeCounts.get(mode) || 0) + 1);
    });
    const topModes = Array.from(modeCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);
    return {
      list: filtered,
      total: filtered.length,
      active,
      waiting,
      finished,
      topModes,
    };
  }, [liveSessions, levelFilter]);

  const selectedSession = useMemo(
    () => liveSessions.find((s) => s.sessionId === selectedSessionId) || null,
    [liveSessions, selectedSessionId]
  );

  const selectedSessionStats = useMemo(() => {
    if (sessionLeaderboard.length === 0) {
      return { avgScore: 0, maxScore: 0, avgAccuracyPct: 0, completionPct: 0 };
    }
    const maxScore = Math.max(...sessionLeaderboard.map((e) => e.s), 1);
    const totalScore = sessionLeaderboard.reduce((acc, e) => acc + e.s, 0);
    const totalCorrect = sessionLeaderboard.reduce((acc, e) => acc + e.k, 0);
    const totalAnswered = sessionLeaderboard.reduce((acc, e) => acc + e.a, 0);
    const total = Math.max(sessionTotalCount, sessionLeaderboard.length, 1);
    return {
      avgScore: Math.round(totalScore / sessionLeaderboard.length),
      maxScore,
      avgAccuracyPct:
        totalAnswered > 0 ? Math.round((totalCorrect / totalAnswered) * 100) : 0,
      completionPct: Math.round((sessionFinishedCount / total) * 100),
    };
  }, [sessionLeaderboard, sessionTotalCount, sessionFinishedCount]);

  // --- ONLINE EXAM AGGREGATES ---
  const examOverview = useMemo(() => {
    const filtered =
      levelFilter === 'all' ? onlineExams : onlineExams.filter((e) => e.level === levelFilter);
    const openCount = filtered.filter((e) => e.status === 'open').length;
    const closedCount = filtered.filter((e) => e.status === 'closed').length;
    return {
      list: filtered,
      total: filtered.length,
      openCount,
      closedCount,
    };
  }, [onlineExams, levelFilter]);

  const selectedExam = useMemo(
    () => onlineExams.find((e) => e.examId === selectedExamId) || null,
    [onlineExams, selectedExamId]
  );

  const selectedExamStats = useMemo(() => {
    const total = examSubmissions.length;
    if (total === 0) {
      return {
        total: 0,
        gradedCount: 0,
        pendingCount: 0,
        autoSubmittedCount: 0,
        avgGrade: 0,
        avgMaxGrade: 20,
        avgPct: 0,
        highestGrade: 0,
        lowestGrade: 0,
        avgTimeSec: 0,
        bands: { excellent: 0, veryGood: 0, pass: 0, needsSupport: 0 },
      };
    }

    const graded = examSubmissions.filter(
      (s) => typeof s.grade === 'number' && Number.isFinite(s.grade)
    );
    const autoSubmittedCount = examSubmissions.filter((s) => s.autoSubmitted).length;
    const avgTimeSec = Math.round(
      examSubmissions.reduce((acc, s) => acc + (Number(s.timeSpentSeconds) || 0), 0) / total
    );

    const bands = { excellent: 0, veryGood: 0, pass: 0, needsSupport: 0 };
    let sumGrade = 0;
    let sumMax = 0;
    let highestGrade = -Infinity;
    let lowestGrade = Infinity;

    graded.forEach((s) => {
      const g = Number(s.grade) || 0;
      const m = Number(s.maxGrade) > 0 ? Number(s.maxGrade) : 20;
      sumGrade += g;
      sumMax += m;
      if (g > highestGrade) highestGrade = g;
      if (g < lowestGrade) lowestGrade = g;
      const pct = (g / m) * 100;
      if (pct >= 85) bands.excellent += 1;
      else if (pct >= 70) bands.veryGood += 1;
      else if (pct >= 50) bands.pass += 1;
      else bands.needsSupport += 1;
    });

    const gradedCount = graded.length;
    const avgGrade = gradedCount > 0 ? Number((sumGrade / gradedCount).toFixed(2)) : 0;
    const avgMaxGrade = gradedCount > 0 ? Number((sumMax / gradedCount).toFixed(1)) : 20;
    const avgPct = sumMax > 0 ? Math.round((sumGrade / sumMax) * 100) : 0;

    return {
      total,
      gradedCount,
      pendingCount: total - gradedCount,
      autoSubmittedCount,
      avgGrade,
      avgMaxGrade,
      avgPct,
      highestGrade: gradedCount > 0 ? highestGrade : 0,
      lowestGrade: gradedCount > 0 ? lowestGrade : 0,
      avgTimeSec,
      bands,
    };
  }, [examSubmissions]);

  const handleExportSessionCsv = () => {
    if (!selectedSession || sessionLeaderboard.length === 0) return;
    downloadCsvFile(
      `session-${selectedSession.sessionId}-analytics.csv`,
      ['الترتيب', 'الاسم الكامل', 'القسم', 'الفريق', 'النقاط', 'الإجابات الصحيحة', 'إجمالي الإجابات', 'الوقت (ث)', 'الحالة'],
      sessionLeaderboard.map((entry, idx) => [
        idx + 1,
        entry.n,
        entry.c,
        entry.tm || '—',
        entry.s,
        entry.k,
        entry.a,
        Math.round((entry.t || 0) / 1000),
        entry.f ? 'مكتمل' : 'جاري',
      ])
    );
    onNotify('تم تصدير تقرير نتائج المسابقة بصيغة CSV');
  };

  const handleExportExamCsv = () => {
    if (!selectedExam || examSubmissions.length === 0) return;
    downloadCsvFile(
      `exam-${selectedExam.examId}-analytics.csv`,
      ['الاسم الكامل', 'القسم', 'العلامة', 'من', 'النسبة %', 'الزمن المستغرق (ث)', 'إرسال تلقائي', 'ملاحظات الأستاذ'],
      examSubmissions.map((sub) => {
        const g = typeof sub.grade === 'number' ? sub.grade : '';
        const m = typeof sub.maxGrade === 'number' && sub.maxGrade > 0 ? sub.maxGrade : 20;
        const pct = typeof sub.grade === 'number' ? Math.round((sub.grade / m) * 100) : '';
        return [
          sub.fullName,
          sub.className,
          g,
          m,
          pct,
          sub.timeSpentSeconds || 0,
          sub.autoSubmitted ? 'نعم' : 'لا',
          sub.teacherFeedback || '',
        ];
      })
    );
    onNotify('تم تصدير تقرير علامات الاختبار بصيغة CSV');
  };

  return (
    <div className="h-full min-h-0 flex flex-col gap-3 w-full animate-[fade-in_0.3s]">
      {/* Top Bar */}
      <div className="shrink-0 flex flex-wrap justify-between items-center gap-2.5 bg-white dark:bg-[#171D29] border border-[#E0E2EC] dark:border-[#2C3548] md-elevation-1 p-3.5 md:px-5 rounded-3xl">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#E8EAF6] dark:bg-[#252E52] text-[#3949AB] dark:text-[#A4B7FF] flex items-center justify-center shrink-0">
            <BarChart3 size={22} />
          </div>
          <div>
            <h2 className="text-lg md:text-xl font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
              لوحة الإحصائيات والتحليلات
            </h2>
            <p className="text-xs text-[#444746] dark:text-[#B6C0D2] font-medium">
              متابعة جاهزية الأقسام، تغطية بنك الأسئلة، ونتائج المسابقات والاختبارات الأونلاين
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-[#F8FAFD] dark:bg-[#1E2534] border border-[#E0E2EC] dark:border-[#2C3548] rounded-full px-2.5 py-1">
            <Filter size={13} className="text-[#444746] dark:text-[#B6C0D2]" />
            <select
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value as GradeLevel | 'all')}
              aria-label="تصفية الإحصائيات حسب المستوى"
              className="bg-transparent text-xs font-bold text-[#1F1F1F] dark:text-[#E6EAF2] outline-none cursor-pointer"
            >
              <option value="all">جميع المستويات</option>
              {GRADE_LEVEL_LIST.map((lvl) => (
                <option key={lvl.value} value={lvl.value}>
                  {lvl.label}
                </option>
              ))}
            </select>
          </div>

          {isSupervisorVerified && (
            <Button
              variant="secondary"
              size="sm"
              icon={RefreshCw}
              disabled={cloudLoading}
              onClick={() => void loadCloudSummary()}
            >
              {cloudLoading ? 'جاري التحديث...' : 'تحديث سحابي'}
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={onBackHome}>
            عودة
          </Button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="shrink-0 grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <Card className="p-3.5 bg-white dark:bg-[#171D29] border border-[#E0E2EC] dark:border-[#2C3548]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2]">
              التلاميذ والأقسام
            </span>
            <Users size={16} className="text-[#3949AB] dark:text-[#A4B7FF]" />
          </div>
          <div className="mt-1.5 text-2xl font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
            {studentStats.total}
            <span className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2] mr-1.5">
              في {studentStats.classesCount} أقسام
            </span>
          </div>
          <p className="mt-1 text-[11px] font-medium text-[#006C4C] dark:text-[#6EE7B7]">
            {studentStats.participating} مشارك · {studentStats.paused} معفى مؤقتاً
          </p>
        </Card>

        <Card className="p-3.5 bg-white dark:bg-[#171D29] border border-[#E0E2EC] dark:border-[#2C3548]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2]">
              تغطية بنك الأسئلة
            </span>
            <BookOpen size={16} className="text-[#E65100] dark:text-[#FFB74D]" />
          </div>
          <div className="mt-1.5 text-2xl font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
            {questionStats.total}
            <span className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2] mr-1.5">
              سؤال
            </span>
          </div>
          <p className="mt-1 text-[11px] font-medium text-[#444746] dark:text-[#B6C0D2]">
            طُرح منها {questionStats.askedInScope} ({questionStats.usagePct}%) في الاستجواب الفردي
          </p>
        </Card>

        <Card className="p-3.5 bg-white dark:bg-[#171D29] border border-[#E0E2EC] dark:border-[#2C3548]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2]">
              المسابقات المباشرة
            </span>
            <Trophy size={16} className="text-[#00695C] dark:text-[#5EEAD4]" />
          </div>
          <div className="mt-1.5 text-2xl font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
            {isSupervisorVerified ? liveOverview.total : '—'}
          </div>
          <p className="mt-1 text-[11px] font-medium text-[#444746] dark:text-[#B6C0D2]">
            {isSupervisorVerified
              ? `${liveOverview.active} نشطة · ${liveOverview.finished} منتهية`
              : 'تتطلب ربط حساب المشرف'}
          </p>
        </Card>

        <Card className="p-3.5 bg-white dark:bg-[#171D29] border border-[#E0E2EC] dark:border-[#2C3548]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2]">
              الاختبارات الأونلاين
            </span>
            <FileText size={16} className="text-[#1A237E] dark:text-[#9FA8DA]" />
          </div>
          <div className="mt-1.5 text-2xl font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
            {isSupervisorVerified ? examOverview.total : '—'}
          </div>
          <p className="mt-1 text-[11px] font-medium text-[#444746] dark:text-[#B6C0D2]">
            {isSupervisorVerified
              ? `${examOverview.openCount} مفتوحة · ${examOverview.closedCount} مغلقة`
              : 'تتطلب ربط حساب المشرف'}
          </p>
        </Card>
      </div>

      {/* Sub-Tabs */}
      <div className="shrink-0 flex flex-wrap gap-1.5 bg-white dark:bg-[#171D29] border border-[#E0E2EC] dark:border-[#2C3548] p-1.5 rounded-2xl">
        {(
          [
            { id: 'overview', label: 'الأقسام وبنك الأسئلة', icon: Sparkles },
            { id: 'live', label: `المسابقات المباشرة (${liveOverview.total})`, icon: Trophy },
            { id: 'exams', label: `الاختبارات الأونلاين (${examOverview.total})`, icon: FileText },
          ] as const
        ).map((tab) => {
          const TabIcon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs md:text-sm font-bold transition-all ${
                active
                  ? 'bg-[#3949AB] text-white md-elevation-1'
                  : 'text-[#444746] dark:text-[#B6C0D2] hover:bg-[#EEF2FA] dark:hover:bg-[#252E40]'
              }`}
            >
              <TabIcon size={15} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar pb-2 space-y-3">
        {cloudError && (
          <div className="px-4 py-2.5 rounded-2xl bg-[#FCE8E6] dark:bg-[#3A1E1E] text-[#B3261E] dark:text-[#F2B8B5] text-xs font-bold">
            {cloudError}
          </div>
        )}

        {activeTab === 'overview' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {/* Students & Classes Breakdown */}
            <Card className="p-4 md:p-5 bg-white dark:bg-[#171D29] border border-[#E0E2EC] dark:border-[#2C3548] space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                    توزيع الأقسام والتلاميذ حسب المستوى
                  </h3>
                  <p className="text-xs text-[#444746] dark:text-[#B6C0D2]">
                    نسبة التوازن بين الذكور والإناث وجاهزية المشاركة الصفية
                  </p>
                </div>
                <Button variant="ghost" size="sm" onClick={() => onNavigate('students')}>
                  إدارة الأقسام
                </Button>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="p-3 rounded-2xl bg-[#EEF2FF] dark:bg-[#1E2540]">
                  <span className="text-xs font-bold text-[#3949AB] dark:text-[#A4B7FF]">
                    التلاميذ الذكور
                  </span>
                  <div className="text-xl font-black text-[#1F1F1F] dark:text-[#E6EAF2] mt-0.5">
                    {studentStats.male}
                    <span className="text-xs font-semibold text-[#444746] dark:text-[#B6C0D2] mr-1">
                      ({studentStats.total > 0 ? Math.round((studentStats.male / studentStats.total) * 100) : 0}%)
                    </span>
                  </div>
                </div>
                <div className="p-3 rounded-2xl bg-[#FCE7F3] dark:bg-[#381C2E]">
                  <span className="text-xs font-bold text-[#BE185D] dark:text-[#F9A8D4]">
                    التلميذات الإناث
                  </span>
                  <div className="text-xl font-black text-[#1F1F1F] dark:text-[#E6EAF2] mt-0.5">
                    {studentStats.female}
                    <span className="text-xs font-semibold text-[#444746] dark:text-[#B6C0D2] mr-1">
                      ({studentStats.total > 0 ? Math.round((studentStats.female / studentStats.total) * 100) : 0}%)
                    </span>
                  </div>
                </div>
              </div>

              <div className="space-y-2.5">
                {GRADE_LEVEL_LIST.map((lvl) => {
                  const data = studentStats.byLevel[lvl.value];
                  const pct =
                    studentStats.total > 0
                      ? Math.round((data.studentsCount / studentStats.total) * 100)
                      : 0;
                  return (
                    <div key={lvl.value} className="space-y-1">
                      <div className="flex justify-between items-center text-xs font-bold">
                        <span className="text-[#1F1F1F] dark:text-[#E6EAF2]">
                          {lvl.label} ({data.classesCount} أقسام)
                        </span>
                        <span className="text-[#444746] dark:text-[#B6C0D2]">
                          {data.studentsCount} تلميذ ({pct}%)
                        </span>
                      </div>
                      <div className="h-2.5 rounded-full bg-[#EEF2FA] dark:bg-[#232B3D] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#3949AB] dark:bg-[#6E84F7] transition-all duration-300"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>

            {/* Question Bank Breakdown */}
            <Card className="p-4 md:p-5 bg-white dark:bg-[#171D29] border border-[#E0E2EC] dark:border-[#2C3548] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                    توزيع الأنماط التفاعلية في بنك الأسئلة
                  </h3>
                  <p className="text-xs text-[#444746] dark:text-[#B6C0D2]">
                    تنوع الأسئلة عبر الأنماط الثمانية وتقدم الاستجواب الفردي
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  {askedQuestionIds.length > 0 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={RotateCcw}
                      onClick={onResetAskedQuestions}
                    >
                      تصفير المطروحة
                    </Button>
                  )}
                  <Button variant="ghost" size="sm" onClick={() => onNavigate('questions')}>
                    بنك الأسئلة
                  </Button>
                </div>
              </div>

              <div className="space-y-2">
                {ALL_QUESTION_TYPES.map((qType) => {
                  const count = questionStats.byType[qType] || 0;
                  const pct =
                    questionStats.total > 0 ? Math.round((count / questionStats.total) * 100) : 0;
                  return (
                    <div key={qType} className="space-y-1">
                      <div className="flex justify-between items-center text-xs font-bold">
                        <span className="text-[#1F1F1F] dark:text-[#E6EAF2]">
                          {QUESTION_TYPE_LABELS[qType]}
                        </span>
                        <span className="text-[#444746] dark:text-[#B6C0D2]">
                          {count} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-[#EEF2FA] dark:bg-[#232B3D] overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${QUESTION_TYPE_BAR_COLORS[qType]}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="pt-2 border-t border-[#E0E2EC] dark:border-[#2C3548] flex flex-wrap gap-2">
                {GRADE_LEVEL_LIST.map((lvl) => (
                  <Badge key={lvl.value} variant="neutral">
                    {lvl.short}: {questionStats.byLevel[lvl.value]} سؤال
                  </Badge>
                ))}
              </div>
            </Card>
          </div>
        )}

        {activeTab === 'live' && (
          <div className="space-y-3">
            {!isSupervisorVerified ? (
              <Card className="p-8 text-center bg-white dark:bg-[#171D29] border border-[#E0E2EC] dark:border-[#2C3548]">
                <CloudOff size={36} className="mx-auto mb-3 text-[#444746] dark:text-[#B6C0D2]" />
                <h3 className="text-base font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                  اربط حساب المشرف لعرض سجل المسابقات المباشرة
                </h3>
                <p className="text-xs text-[#444746] dark:text-[#B6C0D2] mt-1">
                  يتم حفظ الجلسات، لوحات الشرف، وإحصائيات المشاركين في حسابك السحابي.
                </p>
              </Card>
            ) : liveOverview.list.length === 0 ? (
              <Card className="p-8 text-center bg-white dark:bg-[#171D29] border border-[#E0E2EC] dark:border-[#2C3548]">
                <Trophy size={36} className="mx-auto mb-3 text-[#00695C] dark:text-[#5EEAD4]" />
                <h3 className="text-base font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                  لا توجد مسابقات مباشرة ضمن هذا التصفية بعد
                </h3>
                <div className="mt-3">
                  <Button size="sm" onClick={() => onNavigate('live_host')}>
                    إنشاء مسابقة جديدة
                  </Button>
                </div>
              </Card>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
                {/* Sessions Selector */}
                <Card className="lg:col-span-5 p-4 bg-white dark:bg-[#171D29] border border-[#E0E2EC] dark:border-[#2C3548] space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                      المسابقات ({liveOverview.list.length})
                    </h3>
                    <div className="flex flex-wrap gap-1">
                      {liveOverview.topModes.slice(0, 3).map(([mode, count]) => (
                        <Badge key={mode} variant="neutral">
                          {LIVE_GAME_MODE_LABELS[mode]}: {count}
                        </Badge>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-2 max-h-[380px] overflow-y-auto custom-scrollbar pl-1">
                    {liveOverview.list.map((sess) => {
                      const active = sess.sessionId === selectedSessionId;
                      return (
                        <button
                          key={sess.sessionId}
                          type="button"
                          onClick={() => setSelectedSessionId(sess.sessionId)}
                          className={`w-full text-right p-3 rounded-2xl border transition-all ${
                            active
                              ? 'bg-[#E8EAF6] dark:bg-[#252E52] border-[#3949AB] dark:border-[#7B92FF]'
                              : 'bg-[#F8FAFD] dark:bg-[#1E2534] border-[#E0E2EC] dark:border-[#2C3548] hover:border-[#3949AB]/50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-sm text-[#1F1F1F] dark:text-[#E6EAF2] truncate">
                              {sess.title || `جلسة ${sess.sessionId}`}
                            </span>
                            <span className="font-mono text-[11px] font-black text-[#3949AB] dark:text-[#A4B7FF]">
                              {sess.sessionId}
                            </span>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#444746] dark:text-[#B6C0D2]">
                            <span>
                              {getLiveGameModeDisplayLabel(sess.gameMode, sess.arenaTheme)} ·{' '}
                              {GRADE_LEVEL_LABELS[sess.level]}
                            </span>
                            <span>{formatArabicDateTime(extractFirestoreMillis(sess.createdAt, 0))}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </Card>

                {/* Session Details */}
                <Card className="lg:col-span-7 p-4 bg-white dark:bg-[#171D29] border border-[#E0E2EC] dark:border-[#2C3548] space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-base font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                        {selectedSession?.title || 'تفاصيل الجلسة'}
                      </h3>
                      <p className="text-xs text-[#444746] dark:text-[#B6C0D2]">
                        {selectedSession
                          ? `${selectedSession.className} · ${selectedSession.questions?.length || 0} سؤال`
                          : 'اختر جلسة لعرض الإحصائيات'}
                      </p>
                    </div>
                    {sessionLeaderboard.length > 0 && (
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={Download}
                        onClick={handleExportSessionCsv}
                      >
                        تصدير CSV
                      </Button>
                    )}
                  </div>

                  {sessionDetailLoading ? (
                    <div className="py-12 flex items-center justify-center">
                      <Loader2 size={24} className="animate-spin text-[#3949AB]" />
                    </div>
                  ) : sessionLeaderboard.length === 0 ? (
                    <div className="py-10 text-center text-xs font-bold text-[#444746] dark:text-[#B6C0D2]">
                      لم يُسجل مشاركون أو لوحة شرف لهذه الجلسة بعد.
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-3 gap-2">
                        <div className="p-3 rounded-2xl bg-[#F8FAFD] dark:bg-[#1E2534] text-center">
                          <div className="text-lg font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                            {sessionTotalCount}
                          </div>
                          <div className="text-[11px] font-bold text-[#444746] dark:text-[#B6C0D2]">
                            مشارك ({selectedSessionStats.completionPct}% أتمّوا)
                          </div>
                        </div>
                        <div className="p-3 rounded-2xl bg-[#F8FAFD] dark:bg-[#1E2534] text-center">
                          <div className="text-lg font-black text-[#3949AB] dark:text-[#A4B7FF]">
                            {selectedSessionStats.avgScore}
                          </div>
                          <div className="text-[11px] font-bold text-[#444746] dark:text-[#B6C0D2]">
                            متوسط النقاط
                          </div>
                        </div>
                        <div className="p-3 rounded-2xl bg-[#F8FAFD] dark:bg-[#1E2534] text-center">
                          <div className="text-lg font-black text-[#006C4C] dark:text-[#6EE7B7]">
                            {selectedSessionStats.avgAccuracyPct}%
                          </div>
                          <div className="text-[11px] font-bold text-[#444746] dark:text-[#B6C0D2]">
                            متوسط الدقة
                          </div>
                        </div>
                      </div>

                      <div className="space-y-2 max-h-[290px] overflow-y-auto custom-scrollbar pl-1">
                        {sessionLeaderboard.slice(0, 15).map((entry, idx) => {
                          const scorePct = Math.round(
                            (entry.s / selectedSessionStats.maxScore) * 100
                          );
                          const acc =
                            entry.a > 0 ? Math.round((entry.k / entry.a) * 100) : 0;
                          return (
                            <div
                              key={entry.id}
                              className="p-2.5 rounded-2xl bg-[#F8FAFD] dark:bg-[#1E2534] space-y-1.5"
                            >
                              <div className="flex items-center justify-between gap-2 text-xs font-bold">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="w-6 h-6 rounded-full bg-[#3949AB] text-white text-[11px] font-black flex items-center justify-center shrink-0">
                                    {idx + 1}
                                  </span>
                                  <span className="text-[#1F1F1F] dark:text-[#E6EAF2] truncate">
                                    {entry.n}
                                  </span>
                                  <span className="text-[11px] text-[#444746] dark:text-[#B6C0D2] shrink-0">
                                    ({entry.c})
                                  </span>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <span className="text-[#006C4C] dark:text-[#6EE7B7]">
                                    دقة {acc}%
                                  </span>
                                  <span className="font-black text-[#3949AB] dark:text-[#A4B7FF]">
                                    {entry.s} ن
                                  </span>
                                </div>
                              </div>
                              <div className="h-1.5 rounded-full bg-[#E0E2EC] dark:bg-[#2C3548] overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-[#3949AB] dark:bg-[#7B92FF]"
                                  style={{ width: `${Math.max(4, scorePct)}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </>
                  )}
                </Card>
              </div>
            )}
          </div>
        )}

        {activeTab === 'exams' && (
          <div className="space-y-3">
            {!isSupervisorVerified ? (
              <Card className="p-8 text-center bg-white dark:bg-[#171D29] border border-[#E0E2EC] dark:border-[#2C3548]">
                <CloudOff size={36} className="mx-auto mb-3 text-[#444746] dark:text-[#B6C0D2]" />
                <h3 className="text-base font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                  اربط حساب المشرف لعرض نتائج الاختبارات الأونلاين
                </h3>
              </Card>
            ) : examOverview.list.length === 0 ? (
              <Card className="p-8 text-center bg-white dark:bg-[#171D29] border border-[#E0E2EC] dark:border-[#2C3548]">
                <FileText size={36} className="mx-auto mb-3 text-[#3949AB] dark:text-[#A4B7FF]" />
                <h3 className="text-base font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                  لا توجد اختبارات أونلاين ضمن هذا المستوى بعد
                </h3>
                <div className="mt-3">
                  <Button size="sm" onClick={() => onNavigate('online_exam_host')}>
                    إدارة الاختبارات الأونلاين
                  </Button>
                </div>
              </Card>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
                {/* Exams List */}
                <Card className="lg:col-span-4 p-4 bg-white dark:bg-[#171D29] border border-[#E0E2EC] dark:border-[#2C3548] space-y-2.5">
                  <h3 className="text-sm font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                    الاختبارات ({examOverview.list.length})
                  </h3>
                  <div className="space-y-2 max-h-[390px] overflow-y-auto custom-scrollbar pl-1">
                    {examOverview.list.map((ex) => {
                      const active = ex.examId === selectedExamId;
                      return (
                        <button
                          key={ex.examId}
                          type="button"
                          onClick={() => setSelectedExamId(ex.examId)}
                          className={`w-full text-right p-3 rounded-2xl border transition-all ${
                            active
                              ? 'bg-[#E8EAF6] dark:bg-[#252E52] border-[#3949AB] dark:border-[#7B92FF]'
                              : 'bg-[#F8FAFD] dark:bg-[#1E2534] border-[#E0E2EC] dark:border-[#2C3548] hover:border-[#3949AB]/50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-sm text-[#1F1F1F] dark:text-[#E6EAF2] truncate">
                              {ex.title}
                            </span>
                            <Badge variant={ex.status === 'open' ? 'success' : 'neutral'}>
                              {ex.status === 'open' ? 'مفتوح' : 'مغلق'}
                            </Badge>
                          </div>
                          <div className="mt-1 flex justify-between text-[11px] text-[#444746] dark:text-[#B6C0D2]">
                            <span>
                              {GRADE_LEVEL_LABELS[ex.level]} · {ex.durationMinutes} د
                            </span>
                            <span className="font-mono font-bold">{ex.examId}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </Card>

                {/* Submissions & Grade Distribution */}
                <Card className="lg:col-span-8 p-4 bg-white dark:bg-[#171D29] border border-[#E0E2EC] dark:border-[#2C3548] space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-base font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                        {selectedExam?.title || 'تحليل نتائج الاختبار'}
                      </h3>
                      <p className="text-xs text-[#444746] dark:text-[#B6C0D2]">
                        توزيع العلامات وسرعة الإنجاز والتسليم الإلكتروني
                      </p>
                    </div>
                    {examSubmissions.length > 0 && (
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={Download}
                        onClick={handleExportExamCsv}
                      >
                        تصدير CSV
                      </Button>
                    )}
                  </div>

                  {examSubmissionsLoading ? (
                    <div className="py-12 flex items-center justify-center">
                      <Loader2 size={24} className="animate-spin text-[#3949AB]" />
                    </div>
                  ) : selectedExamStats.total === 0 ? (
                    <div className="py-10 text-center text-xs font-bold text-[#444746] dark:text-[#B6C0D2]">
                      لم تُسجّل إجابات مستلمة لهذا الاختبار بعد.
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <div className="p-3 rounded-2xl bg-[#F8FAFD] dark:bg-[#1E2534] text-center">
                          <div className="text-lg font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                            {selectedExamStats.total}
                          </div>
                          <div className="text-[11px] font-bold text-[#444746] dark:text-[#B6C0D2]">
                            المسلّمون ({selectedExamStats.gradedCount} مصحّح)
                          </div>
                        </div>
                        <div className="p-3 rounded-2xl bg-[#F8FAFD] dark:bg-[#1E2534] text-center">
                          <div className="text-lg font-black text-[#3949AB] dark:text-[#A4B7FF]">
                            {selectedExamStats.gradedCount > 0
                              ? `${selectedExamStats.avgGrade}/${selectedExamStats.avgMaxGrade}`
                              : '—'}
                          </div>
                          <div className="text-[11px] font-bold text-[#444746] dark:text-[#B6C0D2]">
                            المعدل العام ({selectedExamStats.avgPct}%)
                          </div>
                        </div>
                        <div className="p-3 rounded-2xl bg-[#F8FAFD] dark:bg-[#1E2534] text-center">
                          <div className="text-lg font-black text-[#006C4C] dark:text-[#6EE7B7]">
                            {selectedExamStats.gradedCount > 0
                              ? `${selectedExamStats.highestGrade} / ${selectedExamStats.lowestGrade}`
                              : '—'}
                          </div>
                          <div className="text-[11px] font-bold text-[#444746] dark:text-[#B6C0D2]">
                            أعلى / أدنى علامة
                          </div>
                        </div>
                        <div className="p-3 rounded-2xl bg-[#F8FAFD] dark:bg-[#1E2534] text-center">
                          <div className="text-lg font-black text-[#E65100] dark:text-[#FFB74D]">
                            {formatDurationShort(selectedExamStats.avgTimeSec)}
                          </div>
                          <div className="text-[11px] font-bold text-[#444746] dark:text-[#B6C0D2]">
                            متوسط الزمن ({selectedExamStats.autoSubmittedCount} تلقائي)
                          </div>
                        </div>
                      </div>

                      {selectedExamStats.gradedCount > 0 && (
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          {[
                            {
                              label: 'ممتاز (≥85%)',
                              value: selectedExamStats.bands.excellent,
                              cls: 'bg-[#E6F4EA] dark:bg-[#0F2E24] text-[#00553B] dark:text-[#86EFAC]',
                            },
                            {
                              label: 'جيد جداً (70-84%)',
                              value: selectedExamStats.bands.veryGood,
                              cls: 'bg-[#E8EAF6] dark:bg-[#252E52] text-[#1A237E] dark:text-[#DCE2FF]',
                            },
                            {
                              label: 'جيد (50-69%)',
                              value: selectedExamStats.bands.pass,
                              cls: 'bg-[#FFF3E0] dark:bg-[#332412] text-[#8D4E00] dark:text-[#FFCC80]',
                            },
                            {
                              label: 'يحتاج دعماً (<50%)',
                              value: selectedExamStats.bands.needsSupport,
                              cls: 'bg-[#FCE8E6] dark:bg-[#3A1E1E] text-[#B3261E] dark:text-[#F2B8B5]',
                            },
                          ].map((band) => (
                            <div
                              key={band.label}
                              className={`p-2.5 rounded-2xl text-center font-bold ${band.cls}`}
                            >
                              <div className="text-lg font-black">{band.value}</div>
                              <div className="text-[11px]">{band.label}</div>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="space-y-1.5 max-h-[220px] overflow-y-auto custom-scrollbar pl-1">
                        {examSubmissions.map((sub) => {
                          const hasGrade = typeof sub.grade === 'number';
                          const maxG = Number(sub.maxGrade) > 0 ? Number(sub.maxGrade) : 20;
                          return (
                            <div
                              key={sub.submissionId}
                              className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#F8FAFD] dark:bg-[#1E2534] text-xs"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                {hasGrade ? (
                                  <CheckCircle2
                                    size={14}
                                    className="text-[#006C4C] dark:text-[#6EE7B7] shrink-0"
                                  />
                                ) : (
                                  <Award size={14} className="text-[#94A3B8] shrink-0" />
                                )}
                                <span className="font-bold text-[#1F1F1F] dark:text-[#E6EAF2] truncate">
                                  {sub.fullName}
                                </span>
                                <span className="text-[#444746] dark:text-[#B6C0D2] shrink-0">
                                  ({sub.className})
                                </span>
                              </div>
                              <div className="flex items-center gap-2 shrink-0 font-bold">
                                <span className="text-[#444746] dark:text-[#B6C0D2]">
                                  {formatDurationShort(sub.timeSpentSeconds || 0)}
                                </span>
                                <span
                                  className={
                                    hasGrade
                                      ? 'text-[#3949AB] dark:text-[#A4B7FF] font-black'
                                      : 'text-[#94A3B8]'
                                  }
                                >
                                  {hasGrade ? `${sub.grade}/${maxG}` : 'بانتظار التصحيح'}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </>
                  )}
                </Card>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
