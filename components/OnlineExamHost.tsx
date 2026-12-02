import React, { useEffect, useMemo, useRef, useState } from 'react';
import { User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { QRCodeSVG } from 'qrcode.react';
import {
  FileText,
  Upload,
  Plus,
  Trash2,
  Clock,
  Copy,
  Check,
  QrCode,
  Eye,
  Download,
  Lock,
  Unlock,
  Users,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ArrowRight,
  ChevronUp,
  ChevronDown,
  Award,
  FileCheck2,
  LogIn,
  Home,
  ExternalLink,
  RefreshCw,
  Link2,
} from 'lucide-react';
import { Button, Card, Input, Badge, Modal } from './UI';
import { ExamDocumentViewer } from './ExamDocumentViewer';
import { auth, db, signInSupervisorWithGoogle } from '../firebase';
import { shortenShareUrlSecure } from '../utils/sessionSecurity';
import { deleteOnlineExamCascade } from '../utils/firestoreCleanup';
import {
  GRADE_LEVEL_LABELS,
  GRADE_LEVEL_LIST,
  GradeLevel,
  OnlineExam,
  OnlineExamSection,
  OnlineExamSubmission,
} from '../types';
import {
  ParsedExamUpload,
  downloadBlobAsFile,
  fetchExamPayload,
  fetchSubmissionPdfBlob,
  generateSubmissionPdfBlob,
  parseUploadedExamFile,
  sanitizeExamHtml,
  uploadExamChunks,
} from '../utils/onlineExamStorage';

interface OnlineExamHostProps {
  user: FirebaseUser | null;
  authReady: boolean;
  activeLevel: GradeLevel;
  onBackHome: () => void;
  onOpenStudentPreview: (examId: string) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const DURATION_PRESETS = [15, 30, 45, 60, 90, 120];

function generateExamCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  const randomBytes =
    typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function'
      ? crypto.getRandomValues(new Uint8Array(6))
      : null;
  for (let i = 0; i < 6; i++) {
    const randVal = randomBytes ? randomBytes[i] : Math.floor(Math.random() * chars.length);
    suffix += chars[randVal % chars.length];
  }
  return `EX${suffix}`;
}

function isInvalidStudentShareOrigin(rawUrl: string): boolean {
  return /(?:^https?:\/\/ais-dev-|aistudio\.google\.com|ai\.studio)/i.test(rawUrl.trim());
}

function normalizeShareBaseUrl(rawBase: string, fallbackOrigin: string): string {
  const candidate = (rawBase || fallbackOrigin || '').trim().replace(/\/+$/, '');
  if (!candidate) return '';
  try {
    const parsed = new URL(/^https?:\/\//i.test(candidate) ? candidate : `https://${candidate}`);
    const origin = parsed.origin.includes('://ais-dev-')
      ? parsed.origin.replace('://ais-dev-', '://ais-pre-')
      : parsed.origin;
    if (/(?:aistudio\.google\.com|ai\.studio)/i.test(origin)) {
      return fallbackOrigin.replace(/\/+$/, '');
    }
    return `${origin}${parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, '')}`;
  } catch {
    return fallbackOrigin.replace(/\/+$/, '');
  }
}

function buildExamShareUrl(examId: string, baseUrl: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  if (!cleanBase || !examId) return '';
  return `${cleanBase}/?exam=${encodeURIComponent(examId)}`;
}

type AssessmentKind = 'exam' | 'assignment';

const DEFAULT_EXAM_TITLE = 'اختبار الثلاثي في العلوم الفيزيائية';
const DEFAULT_ASSIGNMENT_TITLE = 'فرض الثلاثي في العلوم الفيزيائية';

function createSectionsForKind(kind: AssessmentKind): OnlineExamSection[] {
  if (kind === 'assignment') {
    return [
      { id: 'sec-1', title: 'الوضعية الأولى', maxPoints: 10 },
      { id: 'sec-2', title: 'الوضعية الثانية', maxPoints: 10 },
    ];
  }
  return [
    { id: 'sec-1', title: 'التمرين الأول', maxPoints: 6 },
    { id: 'sec-2', title: 'التمرين الثاني', maxPoints: 6 },
    { id: 'sec-3', title: 'الوضعية الإدماجية', maxPoints: 8 },
  ];
}

function formatDurationShort(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m} د ${s < 10 ? '0' : ''}${s} ث`;
}

function formatTimestampArabic(ts: unknown): string {
  if (!ts) return '—';
  try {
    const d =
      typeof (ts as { toDate?: () => Date }).toDate === 'function'
        ? (ts as { toDate: () => Date }).toDate()
        : ts instanceof Date
        ? ts
        : null;
    if (!d) return '—';
    return d.toLocaleString('ar-DZ', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

export const OnlineExamHost: React.FC<OnlineExamHostProps> = ({
  user,
  authReady,
  activeLevel,
  onBackHome,
  onOpenStudentPreview,
  onNotify,
}) => {
  const [exams, setExams] = useState<OnlineExam[]>([]);
  const [loadingExams, setLoadingExams] = useState<boolean>(false);
  const [selectedExamId, setSelectedExamId] = useState<string>('');
  const [mode, setMode] = useState<'manage' | 'create'>('manage');

  // Create form state
  const [assessmentKind, setAssessmentKind] = useState<AssessmentKind>('exam');
  const [title, setTitle] = useState<string>(DEFAULT_EXAM_TITLE);
  const [level, setLevel] = useState<GradeLevel>(activeLevel || '3am');
  const [durationMinutes, setDurationMinutes] = useState<number>(60);
  const [sections, setSections] = useState<OnlineExamSection[]>(() =>
    createSectionsForKind('exam')
  );
  const [parsedUpload, setParsedUpload] = useState<ParsedExamUpload | null>(null);
  const [isParsingFile, setIsParsingFile] = useState<boolean>(false);
  const [parseError, setParseError] = useState<string>('');
  const [showCreateDocPreview, setShowCreateDocPreview] = useState<boolean>(false);
  const [isCreatingExam, setIsCreatingExam] = useState<boolean>(false);
  const [uploadProgressText, setUploadProgressText] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Selected exam submissions & viewer state
  const [submissions, setSubmissions] = useState<OnlineExamSubmission[]>([]);
  const [loadingSubmissions, setLoadingSubmissions] = useState<boolean>(false);
  const [selectedSubmissionId, setSelectedSubmissionId] = useState<string>('');
  const [copiedKey, setCopiedKey] = useState<string>('');

  // Grading state
  const [gradeInput, setGradeInput] = useState<string>('');
  const [maxGradeInput, setMaxGradeInput] = useState<string>('20');
  const [feedbackInput, setFeedbackInput] = useState<string>('');
  const [isSavingGrade, setIsSavingGrade] = useState<boolean>(false);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState<boolean>(false);
  const [isDownloadingGradedPdf, setIsDownloadingGradedPdf] = useState<boolean>(false);

  // Modals
  const [showQrModal, setShowQrModal] = useState<boolean>(false);
  const [showDocPreviewModal, setShowDocPreviewModal] = useState<boolean>(false);
  const [previewPayload, setPreviewPayload] = useState<string>('');
  const [loadingPreviewPayload, setLoadingPreviewPayload] = useState<boolean>(false);
  const [previewPayloadError, setPreviewPayloadError] = useState<string>('');
  const [confirmDeleteExam, setConfirmDeleteExam] = useState<OnlineExam | null>(null);
  const [isDeletingExam, setIsDeletingExam] = useState<boolean>(false);
  const [deletingExamId, setDeletingExamId] = useState<string>('');
  const [isTogglingStatus, setIsTogglingStatus] = useState<boolean>(false);
  const [confirmedExamIds, setConfirmedExamIds] = useState<Set<string>>(() => new Set());
  const confirmedExamIdsRef = useRef<Set<string>>(new Set());

  // Public Share URL state (automatically resolves ais-dev- -> ais-pre- public student link)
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
      const saved = (localStorage.getItem('host_custom_qr_base_url') || '').trim();
      return saved && !isInvalidStudentShareOrigin(saved) ? saved : '';
    } catch {
      return '';
    }
  });
  const [qrBaseUrl, setQrBaseUrl] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    try {
      const saved = (localStorage.getItem('host_custom_qr_base_url') || '').trim();
      if (saved && !isInvalidStudentShareOrigin(saved)) return saved;
    } catch {
      // ignore storage errors
    }
    const origin = window.location.origin;
    return origin.includes('://ais-dev-') ? origin.replace('://ais-dev-', '://ais-pre-') : origin;
  });
  const [shareUrlStatus, setShareUrlStatus] = useState<
    'checking' | 'live' | 'requires_auth' | 'not_published'
  >(isDevPreviewHost ? 'checking' : 'live');
  const [showUrlEditor, setShowUrlEditor] = useState<boolean>(false);
  const [shortShareUrl, setShortShareUrl] = useState<string>('');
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
              onNotify('الرابط العام مقيّد حالياً؛ اجعل إعداد Share عاماً (Public) ليفتح لدى التلاميذ.', 'error');
            }
          } else {
            setShareUrlStatus('live');
            if (isManual) {
              onNotify('الرابط العام يعمل مباشرة ويفتح لدى جميع التلاميذ!');
            }
          }
          return;
        }
      }
      setShareUrlStatus('not_published');
      if (isManual) {
        onNotify('الرابط العام غير منشور بعد؛ اضغط Share أعلى الصفحة واختر Public.', 'error');
      }
    } catch {
      setShareUrlStatus('not_published');
      if (isManual) {
        onNotify('تعذر فحص الرابط العام حالياً.', 'error');
      }
    }
  };

  useEffect(() => {
    checkShareUrlAvailability(false);
  }, [isDevPreviewHost, defaultPublicOrigin]);

  const selectedExam = useMemo(
    () => exams.find((e) => e.examId === selectedExamId) || null,
    [exams, selectedExamId]
  );

  const isSelectedExamConfirmed = Boolean(
    selectedExam &&
      confirmedExamIds.has(selectedExam.examId) &&
      deletingExamId !== selectedExam.examId
  );

  const selectedSubmission = useMemo(
    () => submissions.find((s) => s.submissionId === selectedSubmissionId) || null,
    [submissions, selectedSubmissionId]
  );

  // Subscribe to supervisor's online exams
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) {
      setExams([]);
      confirmedExamIdsRef.current = new Set();
      setConfirmedExamIds(new Set());
      return;
    }

    setLoadingExams(true);
    const q = query(collection(db, 'onlineExams'), where('supervisorId', '==', user.uid));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const nextConfirmed = new Set<string>();
        const list: OnlineExam[] = snap.docs.map((d) => {
          // Only mark an exam as server-confirmed once local pending writes settle
          // so subcollection listeners never race ahead of parent doc creation
          if (!d.metadata.hasPendingWrites || confirmedExamIdsRef.current.has(d.id)) {
            nextConfirmed.add(d.id);
          }
          const data = d.data();
          return {
            examId: String(data.examId || d.id),
            supervisorId: String(data.supervisorId || ''),
            supervisorName: String(data.supervisorName || ''),
            title: String(data.title || 'اختبار إلكتروني'),
            level: (data.level as GradeLevel) || '3am',
            status: data.status === 'closed' ? 'closed' : 'open',
            durationMinutes: Number(data.durationMinutes || 60),
            fileName: String(data.fileName || 'exam.pdf'),
            fileType: data.fileType === 'docx' ? 'docx' : 'pdf',
            totalChunks: Number(data.totalChunks || 1),
            sections: Array.isArray(data.sections) ? (data.sections as OnlineExamSection[]) : [],
            createdAt: data.createdAt,
            updatedAt: data.updatedAt,
          };
        });

        list.sort((a, b) => {
          const aSec = (a.createdAt as { seconds?: number } | undefined)?.seconds || 0;
          const bSec = (b.createdAt as { seconds?: number } | undefined)?.seconds || 0;
          return bSec - aSec;
        });

        confirmedExamIdsRef.current = nextConfirmed;
        setConfirmedExamIds(nextConfirmed);
        setExams(list);
        setLoadingExams(false);
        setSelectedExamId((prev) => {
          if (prev && list.some((item) => item.examId === prev)) return prev;
          return list[0]?.examId || '';
        });
      },
      (err) => {
        console.error('[OnlineExamHost] Exams snapshot error:', err);
        setLoadingExams(false);
        onNotify('تعذر تحميل قائمة الاختبارات الأونلاين.', 'error');
      }
    );

    return () => unsub();
  }, [authReady, user]);

  // Subscribe to submissions ONLY after parent onlineExam doc is server-confirmed and visible
  useEffect(() => {
    if (
      mode !== 'manage' ||
      !selectedExam ||
      !isSelectedExamConfirmed ||
      !user ||
      !user.emailVerified
    ) {
      setSubmissions([]);
      setSelectedSubmissionId('');
      setLoadingSubmissions(false);
      return;
    }

    let isDisposed = false;
    setLoadingSubmissions(true);
    const examId = selectedExam.examId;
    const q = query(
      collection(db, 'onlineExams', examId, 'submissions'),
      where('examId', '==', examId)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        if (isDisposed) return;
        const list: OnlineExamSubmission[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            submissionId: String(data.submissionId || d.id),
            uid: String(data.uid || d.id),
            email: String(data.email || ''),
            examId: String(data.examId || selectedExam.examId),
            fullName: String(data.fullName || 'تلميذ'),
            className: String(data.className || ''),
            answers: Array.isArray(data.answers) ? data.answers : [],
            status: 'submitted',
            autoSubmitted: Boolean(data.autoSubmitted),
            timeSpentSeconds: Number(data.timeSpentSeconds || 0),
            hasPdf: Boolean(data.hasPdf),
            pdfChunksCount: Number(data.pdfChunksCount || 0),
            grade: typeof data.grade === 'number' ? data.grade : undefined,
            maxGrade: typeof data.maxGrade === 'number' ? data.maxGrade : undefined,
            teacherFeedback:
              typeof data.teacherFeedback === 'string' ? data.teacherFeedback : undefined,
            submittedAt: data.submittedAt,
            updatedAt: data.updatedAt,
          };
        });

        list.sort((a, b) => {
          const aSec = (a.submittedAt as { seconds?: number } | undefined)?.seconds || 0;
          const bSec = (b.submittedAt as { seconds?: number } | undefined)?.seconds || 0;
          return bSec - aSec;
        });

        setSubmissions(list);
        setLoadingSubmissions(false);
        setSelectedSubmissionId((prev) => {
          if (prev && list.some((s) => s.submissionId === prev)) return prev;
          return list[0]?.submissionId || '';
        });
      },
      (err) => {
        if (isDisposed) return;
        console.error('[OnlineExamHost] Submissions snapshot error:', err);
        setLoadingSubmissions(false);
        onNotify('تعذر تحميل إجابات التلاميذ لهذا الاختبار.', 'error');
      }
    );

    return () => {
      isDisposed = true;
      unsub();
    };
  }, [mode, selectedExam?.examId, isSelectedExamConfirmed, user]);

  // Sync grading inputs when selectedSubmission changes
  useEffect(() => {
    if (!selectedSubmission || !selectedExam) {
      setGradeInput('');
      setMaxGradeInput('20');
      setFeedbackInput('');
      return;
    }
    const defaultTotal =
      selectedExam.sections.reduce((acc, s) => acc + (Number(s.maxPoints) || 0), 0) || 20;
    setGradeInput(typeof selectedSubmission.grade === 'number' ? String(selectedSubmission.grade) : '');
    setMaxGradeInput(
      typeof selectedSubmission.maxGrade === 'number'
        ? String(selectedSubmission.maxGrade)
        : String(Math.min(100, Math.max(1, defaultTotal)))
    );
    setFeedbackInput(selectedSubmission.teacherFeedback || '');
  }, [selectedSubmission?.submissionId, selectedSubmission?.grade, selectedSubmission?.teacherFeedback, selectedExam?.examId]);

  const handleFileSelected = async (file: File | null) => {
    if (!file) return;
    setIsParsingFile(true);
    setParseError('');
    setParsedUpload(null);
    setShowCreateDocPreview(false);
    try {
      const parsed = await parseUploadedExamFile(file);
      setParsedUpload(parsed);
      onNotify(`تم تجهيز الملف "${parsed.fileName}" بنجاح (${parsed.chunks.length} جزء).`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذر قراءة ملف الاختبار.';
      setParseError(msg);
      onNotify(msg, 'error');
    } finally {
      setIsParsingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSelectAssessmentKind = (kind: AssessmentKind) => {
    setAssessmentKind(kind);
    setSections(createSectionsForKind(kind));
    setTitle((prev) => {
      const trimmed = prev.trim();
      if (!trimmed || trimmed === DEFAULT_EXAM_TITLE || trimmed === DEFAULT_ASSIGNMENT_TITLE) {
        return kind === 'assignment' ? DEFAULT_ASSIGNMENT_TITLE : DEFAULT_EXAM_TITLE;
      }
      return prev;
    });
    setDurationMinutes((prev) => {
      if (kind === 'assignment' && prev === 60) return 45;
      if (kind === 'exam' && prev === 45) return 60;
      return prev;
    });
  };

  const addSection = () => {
    if (sections.length >= 15) {
      onNotify('الحد الأقصى هو 15 تمريناً أو وضعية.', 'error');
      return;
    }
    const nextIdx = sections.length + 1;
    setSections((prev) => [
      ...prev,
      {
        id: `sec-${Date.now()}-${nextIdx}`,
        title: assessmentKind === 'assignment' ? `الوضعية ${nextIdx}` : `التمرين ${nextIdx}`,
        maxPoints: 4,
      },
    ]);
  };

  const updateSection = (id: string, patch: Partial<OnlineExamSection>) => {
    setSections((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const removeSection = (id: string) => {
    if (sections.length <= 1) {
      onNotify('يجب الإبقاء على تمرين واحد على الأقل.', 'error');
      return;
    }
    setSections((prev) => prev.filter((s) => s.id !== id));
  };

  const moveSection = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= sections.length) return;
    setSections((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const handleCreateExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !user.emailVerified) {
      onNotify('يرجى تسجيل الدخول بحساب المشرف أولاً.', 'error');
      return;
    }

    const cleanTitle = title.trim().slice(0, 140);
    if (!cleanTitle) {
      onNotify('يرجى إدخال عنوان الاختبار.', 'error');
      return;
    }

    if (!parsedUpload || parsedUpload.chunks.length === 0) {
      onNotify('يرجى رفع ملف الاختبار (PDF أو Word .docx) أولاً.', 'error');
      return;
    }

    const cleanSections = sections
      .map((s, idx) => ({
        id: (s.id || `sec-${idx + 1}`).slice(0, 40),
        title: (s.title || `التمرين ${idx + 1}`).trim().slice(0, 100) || `التمرين ${idx + 1}`,
        ...(Number.isFinite(Number(s.maxPoints)) && Number(s.maxPoints) > 0
          ? { maxPoints: Math.min(100, Math.max(0.5, Number(s.maxPoints))) }
          : {}),
      }))
      .slice(0, 15);

    if (cleanSections.length === 0) {
      onNotify('أضف تمريناً واحداً على الأقل.', 'error');
      return;
    }

    const clampedDuration = Math.min(240, Math.max(1, Math.round(Number(durationMinutes) || 60)));
    const supervisorName = (user.displayName || user.email || 'الأستاذ المشرف').trim().slice(0, 100);

    setIsCreatingExam(true);
    setUploadProgressText('جاري التحقق من الرمز وإنشاء سجل الاختبار...');

    try {
      let examId = generateExamCode();
      for (let attempt = 0; attempt < 5; attempt++) {
        if (!exams.some((ex) => ex.examId === examId)) {
          const existingSnap = await getDoc(doc(db, 'onlineExams', examId)).catch(() => null);
          if (!existingSnap || !existingSnap.exists()) break;
        }
        examId = generateExamCode();
      }

      await setDoc(doc(db, 'onlineExams', examId), {
        examId,
        supervisorId: user.uid,
        supervisorName,
        title: cleanTitle,
        level,
        status: 'closed',
        durationMinutes: clampedDuration,
        fileName: parsedUpload.fileName.slice(0, 160),
        fileType: parsedUpload.fileType,
        totalChunks: parsedUpload.chunks.length,
        sections: cleanSections,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      try {
        setUploadProgressText(`جاري رفع ملف الموضوع (${parsedUpload.chunks.length} جزء)...`);
        await uploadExamChunks(examId, parsedUpload.chunks);

        setUploadProgressText('جاري فتح الاختبار للطلبة...');
        await updateDoc(doc(db, 'onlineExams', examId), {
          status: 'open',
          updatedAt: serverTimestamp(),
        });
      } catch (uploadErr) {
        await deleteOnlineExamCascade(examId, parsedUpload.chunks.length).catch((rollbackErr) => {
          console.error('[OnlineExamHost] Rollback after failed chunk upload failed:', rollbackErr);
        });
        throw uploadErr;
      }

      const nextConfirmed = new Set(confirmedExamIdsRef.current);
      nextConfirmed.add(examId);
      confirmedExamIdsRef.current = nextConfirmed;
      setConfirmedExamIds(nextConfirmed);

      setSelectedExamId(examId);
      setMode('manage');
      setParsedUpload(null);
      setShowCreateDocPreview(false);
      setTitle(assessmentKind === 'assignment' ? DEFAULT_ASSIGNMENT_TITLE : DEFAULT_EXAM_TITLE);
      setSections(createSectionsForKind(assessmentKind));
      onNotify(
        `تم إنشاء ونشر ${assessmentKind === 'assignment' ? 'الفرض' : 'الاختبار'} الأونلاين بنجاح! الرمز: ${examId}`
      );
    } catch (err) {
      console.error('[OnlineExamHost] Create exam error:', err);
      const msg = err instanceof Error ? err.message : 'تعذر نشر الاختبار الأونلاين.';
      onNotify(msg, 'error');
    } finally {
      setIsCreatingExam(false);
      setUploadProgressText('');
    }
  };

  const handleToggleExamStatus = async (exam: OnlineExam) => {
    setIsTogglingStatus(true);
    const nextStatus = exam.status === 'open' ? 'closed' : 'open';
    try {
      await updateDoc(doc(db, 'onlineExams', exam.examId), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      onNotify(
        nextStatus === 'open'
          ? 'تم فتح الاختبار لاستقبال إجابات التلاميذ.'
          : 'تم إغلاق الاختبار وإيقاف التسليمات الجديدة.'
      );
    } catch (err) {
      console.error('[OnlineExamHost] Toggle status error:', err);
      onNotify('تعذر تغيير حالة الاختبار.', 'error');
    } finally {
      setIsTogglingStatus(false);
    }
  };

  const handleDeleteExam = async () => {
    if (!confirmDeleteExam) return;
    const targetExam = confirmDeleteExam;
    setIsDeletingExam(true);
    setDeletingExamId(targetExam.examId);

    // Detach submissions listener BEFORE deleting the parent onlineExams document
    const nextConfirmed = new Set(confirmedExamIdsRef.current);
    nextConfirmed.delete(targetExam.examId);
    confirmedExamIdsRef.current = nextConfirmed;
    setConfirmedExamIds(nextConfirmed);
    if (selectedExamId === targetExam.examId) {
      const fallback = exams.find((e) => e.examId !== targetExam.examId);
      setSelectedExamId(fallback?.examId || '');
    }
    await new Promise((resolve) => setTimeout(resolve, 180));

    try {
      await deleteOnlineExamCascade(targetExam.examId, targetExam.totalChunks);
      onNotify(`تم حذف الاختبار "${targetExam.title}" وجميع ملفاته وإجاباته.`);
      setConfirmDeleteExam(null);
    } catch (err) {
      console.error('[OnlineExamHost] Delete exam error:', err);
      onNotify('تعذر حذف الاختبار.', 'error');
    } finally {
      setIsDeletingExam(false);
      setDeletingExamId('');
    }
  };

  const handleOpenDocPreviewModal = async (exam: OnlineExam) => {
    setShowDocPreviewModal(true);
    setPreviewPayload('');
    setPreviewPayloadError('');
    setLoadingPreviewPayload(true);
    try {
      const payload = await fetchExamPayload(exam.examId, exam.totalChunks);
      setPreviewPayload(payload);
    } catch (err) {
      setPreviewPayloadError(
        err instanceof Error ? err.message : 'تعذر تحميل ملف الموضوع من السحابة.'
      );
    } finally {
      setLoadingPreviewPayload(false);
    }
  };

  const handleCopyText = async (text: string, key: string, successMsg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      onNotify(successMsg);
      setTimeout(() => setCopiedKey(''), 2000);
    } catch {
      onNotify('تعذر النسخ التلقائي، يمكنك النسخ يدوياً.', 'error');
    }
  };

  const handleSaveGrade = async () => {
    if (!selectedExam || !selectedSubmission) return;
    const parsedGrade = Number(gradeInput);
    const parsedMax = Number(maxGradeInput);
    if (!Number.isFinite(parsedGrade) || parsedGrade < 0 || parsedGrade > 100) {
      onNotify('أدخل علامة صالحة بين 0 و 100.', 'error');
      return;
    }
    if (!Number.isFinite(parsedMax) || parsedMax < 1 || parsedMax > 100) {
      onNotify('أدخل العلامة القصوى بين 1 و 100.', 'error');
      return;
    }

    setIsSavingGrade(true);
    try {
      await updateDoc(
        doc(db, 'onlineExams', selectedExam.examId, 'submissions', selectedSubmission.submissionId),
        {
          grade: Math.round(parsedGrade * 100) / 100,
          maxGrade: Math.round(parsedMax * 100) / 100,
          teacherFeedback: feedbackInput.trim().slice(0, 1500),
          updatedAt: serverTimestamp(),
        }
      );
      onNotify(`تم حفظ التصحيح والعلامة (${parsedGrade}/${parsedMax}) للتلميذ ${selectedSubmission.fullName}.`);
    } catch (err) {
      console.error('[OnlineExamHost] Save grade error:', err);
      onNotify('تعذر حفظ العلامة والملاحظة.', 'error');
    } finally {
      setIsSavingGrade(false);
    }
  };

  const handleDownloadStudentPdf = async (includeLatestGrade: boolean) => {
    if (!selectedExam || !selectedSubmission) return;
    if (includeLatestGrade) {
      setIsDownloadingGradedPdf(true);
    } else {
      setIsDownloadingPdf(true);
    }

    try {
      const safeName = `${selectedSubmission.fullName}_${selectedExam.examId}`
        .replace(/[^\u0600-\u06FFa-zA-Z0-9_-]+/g, '_')
        .slice(0, 80);

      if (!includeLatestGrade && selectedSubmission.hasPdf && selectedSubmission.pdfChunksCount > 0) {
        const storedBlob = await fetchSubmissionPdfBlob(
          selectedExam.examId,
          selectedSubmission.submissionId,
          selectedSubmission.pdfChunksCount
        );
        if (storedBlob) {
          downloadBlobAsFile(storedBlob, `${safeName}.pdf`);
          onNotify('تم تحميل نسخة PDF المستلمة من التلميذ.');
          return;
        }
      }

      const generatedBlob = await generateSubmissionPdfBlob({
        exam: selectedExam,
        submission: selectedSubmission,
      });
      downloadBlobAsFile(
        generatedBlob,
        includeLatestGrade ? `${safeName}_مصحح.pdf` : `${safeName}.pdf`
      );
      onNotify(
        includeLatestGrade
          ? 'تم توليد وتحميل نسخة PDF متضمنة العلامة وملاحظة الأستاذ.'
          : 'تم توليد وتحميل نسخة PDF لإجابة التلميذ.'
      );
    } catch (err) {
      console.error('[OnlineExamHost] Download PDF error:', err);
      onNotify('تعذر تحميل ملف PDF، حاول مرة أخرى.', 'error');
    } finally {
      setIsDownloadingPdf(false);
      setIsDownloadingGradedPdf(false);
    }
  };

  const normalizedShareBaseUrl = useMemo(
    () => normalizeShareBaseUrl(qrBaseUrl, defaultPublicOrigin),
    [qrBaseUrl, defaultPublicOrigin]
  );

  const shareUrl = selectedExam
    ? buildExamShareUrl(selectedExam.examId, normalizedShareBaseUrl)
    : '';
  const activeShareUrl = shortShareUrl || shareUrl;

  useEffect(() => {
    setShortShareUrl('');
  }, [selectedExam?.examId, normalizedShareBaseUrl]);

  const handleShortenExamUrl = async () => {
    if (!shareUrl) return;
    setIsShorteningUrl(true);
    try {
      const { shortUrl, error } = await shortenShareUrlSecure(
        user || auth.currentUser,
        shareUrl
      );
      if (!shortUrl) {
        onNotify(error || 'تعذر تقصير الرابط حالياً.', 'error');
        return;
      }
      setShortShareUrl(shortUrl);
      try {
        await navigator.clipboard.writeText(shortUrl);
        onNotify(`تم إنشاء ونسخ الرابط المختصر: ${shortUrl}`);
      } catch {
        onNotify(`تم إنشاء الرابط المختصر: ${shortUrl}`);
      }
    } finally {
      setIsShorteningUrl(false);
    }
  };

  const handleSaveCustomBaseUrl = (nextUrl: string) => {
    const cleaned = nextUrl.trim().replace(/\/+$/, '');
    setQrBaseUrl(cleaned || defaultPublicOrigin);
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

  // Sign-in gate
  if (!authReady) {
    return (
      <div className="h-full flex items-center justify-center">
        <Loader2 className="animate-spin text-[#3949AB] dark:text-[#A4B7FF]" size={36} />
      </div>
    );
  }

  if (!user || !user.emailVerified) {
    return (
      <div className="h-full flex items-center justify-center p-4">
        <Card className="max-w-lg w-full text-center space-y-4 p-6">
          <div className="w-16 h-16 rounded-2xl bg-[#E8EAF6] dark:bg-[#252E52] text-[#3949AB] dark:text-[#A4B7FF] flex items-center justify-center mx-auto">
            <FileText size={32} />
          </div>
          <h2 className="text-xl font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
            إدارة الاختبار الأونلاين للمشرف
          </h2>
          <p className="text-sm text-[#444746] dark:text-[#B6C0D2] leading-relaxed">
            سجّل الدخول بحسابك لتتمكن من رفع مواضيع الاختبارات (PDF أو Word)، ضبط المدة الزمنية
            والتمارين، واستقبال إجابات التلاميذ إلكترونياً وبصيغة PDF مباشرة.
          </p>
          <div className="flex flex-wrap justify-center gap-2.5 pt-2">
            <Button
              icon={LogIn}
              onClick={async () => {
                try {
                  await signInSupervisorWithGoogle();
                  onNotify('تم تسجيل الدخول بنجاح.');
                } catch {
                  onNotify('تعذر تسجيل الدخول، حاول مرة أخرى.', 'error');
                }
              }}
            >
              تسجيل الدخول بحساب Google
            </Button>
            <Button variant="ghost" icon={Home} onClick={onBackHome}>
              الرئيسية
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  const totalSectionPoints = sections.reduce((sum, s) => sum + (Number(s.maxPoints) || 0), 0);

  return (
    <div className="h-full min-h-0 flex flex-col gap-3">
      {/* Top Bar */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-[#171D29] px-4 py-2.5 rounded-[20px] border border-[#E0E2EC] dark:border-[#2C3548] md-elevation-1">
        <div className="flex items-center gap-2.5">
          <Button variant="ghost" size="sm" icon={Home} onClick={onBackHome}>
            الرئيسية
          </Button>
          <div className="h-5 w-px bg-[#DADCE0] dark:bg-[#333F56]" />
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-[#E8EAF6] dark:bg-[#252E52] text-[#3949AB] dark:text-[#A4B7FF] flex items-center justify-center">
              <FileText size={18} />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-black text-[#1F1F1F] dark:text-[#E6EAF2] leading-tight">
                منصة الاختبار الأونلاين (PDF / Word)
              </h2>
              <p className="text-[11px] font-semibold text-[#747775] dark:text-[#8F99AD]">
                استقبال الإجابات إلكترونياً وبصيغة PDF مع مؤقت وتصحيح فوري
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant={mode === 'manage' ? 'primary' : 'secondary'}
            size="sm"
            icon={FileCheck2}
            onClick={() => setMode('manage')}
          >
            اختباراتي والنسخ ({exams.length})
          </Button>
          <Button
            variant={mode === 'create' ? 'primary' : 'tonal'}
            size="sm"
            icon={Plus}
            onClick={() => setMode('create')}
          >
            إنشاء اختبار جديد
          </Button>
        </div>
      </div>

      {/* Main Content */}
      {mode === 'create' ? (
        <div className="flex-1 min-h-0 overflow-y-auto custom-scroll pb-4">
          <form onSubmit={handleCreateExam} className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Left/Right Col 1: Metadata & File Upload */}
            <Card className="lg:col-span-7 space-y-4">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E0E2EC] dark:border-[#2C3548]">
                <h3 className="text-base font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                  1. نوع التقييم ورفع الموضوع
                </h3>
                <Badge color="indigo">PDF / Word (.docx)</Badge>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#444746] dark:text-[#B6C0D2] mb-1.5">
                  اختر نوع التقييم (يضبط فراغات الإجابة تلقائياً)
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleSelectAssessmentKind('assignment')}
                    className={`p-3 rounded-2xl border text-right transition-all ${
                      assessmentKind === 'assignment'
                        ? 'bg-[#E8EAF6] dark:bg-[#252E52] border-[#3949AB] dark:border-[#8FA4FF] ring-1 ring-[#3949AB]/30'
                        : 'bg-[#F8FAFD] dark:bg-[#131924] border-[#DADCE0] dark:border-[#2C3548] hover:border-[#3949AB]/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                        فرض
                      </span>
                      <span
                        className={`text-[11px] font-black px-2 py-0.5 rounded-lg ${
                          assessmentKind === 'assignment'
                            ? 'bg-[#3949AB] text-white'
                            : 'bg-[#EEF2FA] dark:bg-[#1E2534] text-[#444746] dark:text-[#B6C0D2]'
                        }`}
                      >
                        وضعيتان
                      </span>
                    </div>
                    <p className="text-[11px] font-semibold text-[#444746] dark:text-[#B6C0D2] mt-1">
                      الوضعية الأولى (10 ن) + الوضعية الثانية (10 ن)
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectAssessmentKind('exam')}
                    className={`p-3 rounded-2xl border text-right transition-all ${
                      assessmentKind === 'exam'
                        ? 'bg-[#E8EAF6] dark:bg-[#252E52] border-[#3949AB] dark:border-[#8FA4FF] ring-1 ring-[#3949AB]/30'
                        : 'bg-[#F8FAFD] dark:bg-[#131924] border-[#DADCE0] dark:border-[#2C3548] hover:border-[#3949AB]/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                        اختبار
                      </span>
                      <span
                        className={`text-[11px] font-black px-2 py-0.5 rounded-lg ${
                          assessmentKind === 'exam'
                            ? 'bg-[#3949AB] text-white'
                            : 'bg-[#EEF2FA] dark:bg-[#1E2534] text-[#444746] dark:text-[#B6C0D2]'
                        }`}
                      >
                        تمرينان + وضعية
                      </span>
                    </div>
                    <p className="text-[11px] font-semibold text-[#444746] dark:text-[#B6C0D2] mt-1">
                      التمرين الأول (6 ن) + التمرين الثاني (6 ن) + الوضعية الإدماجية (8 ن)
                    </p>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#444746] dark:text-[#B6C0D2] mb-1.5">
                  {assessmentKind === 'assignment' ? 'عنوان الفرض' : 'عنوان الاختبار'}
                </label>
                <Input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    assessmentKind === 'assignment'
                      ? 'مثال: فرض الفصل الثاني في العلوم الفيزيائية'
                      : 'مثال: اختبار الفصل الثاني في العلوم الفيزيائية'
                  }
                  maxLength={140}
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#444746] dark:text-[#B6C0D2] mb-1.5">
                    المستوى الدراسي
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {GRADE_LEVEL_LIST.map((lvl) => (
                      <button
                        key={lvl.value}
                        type="button"
                        onClick={() => setLevel(lvl.value)}
                        className={`py-2 px-2.5 rounded-xl text-xs font-bold border transition-all ${
                          level === lvl.value
                            ? 'bg-[#3949AB] text-white border-[#3949AB]'
                            : 'bg-[#F8FAFD] dark:bg-[#131924] text-[#1F1F1F] dark:text-[#E6EAF2] border-[#DADCE0] dark:border-[#2C3548] hover:border-[#3949AB]/50'
                        }`}
                      >
                        {lvl.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#444746] dark:text-[#B6C0D2] mb-1.5">
                    المدة الزمنية للاختبار (بالدقائق)
                  </label>
                  <div className="flex items-center gap-2 mb-2">
                    <div className="relative flex-1">
                      <Clock
                        size={16}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#747775] dark:text-[#8F99AD]"
                      />
                      <input
                        type="number"
                        min={1}
                        max={240}
                        value={durationMinutes}
                        onChange={(e) => setDurationMinutes(Number(e.target.value))}
                        className="w-full pr-9 pl-3 py-2 rounded-[14px] bg-white dark:bg-[#131924] border border-[#C4C7C5] dark:border-[#39445C] focus:border-[#3949AB] dark:focus:border-[#8FA4FF] outline-none text-sm font-black tabular-nums text-[#1F1F1F] dark:text-[#E6EAF2]"
                      />
                    </div>
                    <span className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2]">دقيقة</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {DURATION_PRESETS.map((min) => (
                      <button
                        key={min}
                        type="button"
                        onClick={() => setDurationMinutes(min)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold tabular-nums border transition-colors ${
                          durationMinutes === min
                            ? 'bg-[#E8EAF6] dark:bg-[#252E52] text-[#1A237E] dark:text-[#DCE2FF] border-[#3949AB]'
                            : 'bg-white dark:bg-[#131924] text-[#444746] dark:text-[#B6C0D2] border-[#DADCE0] dark:border-[#2C3548]'
                        }`}
                      >
                        {min} د
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* File Upload Zone */}
              <div>
                <label className="block text-xs font-bold text-[#444746] dark:text-[#B6C0D2] mb-1.5">
                  ملف موضوع الاختبار (PDF أو Word .docx)
                </label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  className="hidden"
                  onChange={(e) => handleFileSelected(e.target.files?.[0] || null)}
                />
                <div
                  onClick={() => !isParsingFile && fileInputRef.current?.click()}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const file = e.dataTransfer.files?.[0] || null;
                    if (file) handleFileSelected(file);
                  }}
                  className={`rounded-2xl border-2 border-dashed p-5 text-center cursor-pointer transition-all ${
                    parsedUpload
                      ? 'border-[#006C4C] dark:border-[#34D399] bg-[#E6F4EA]/50 dark:bg-[#0F2E24]/50'
                      : 'border-[#C4C7C5] dark:border-[#39445C] bg-[#F8FAFD] dark:bg-[#131924] hover:border-[#3949AB] dark:hover:border-[#8FA4FF]'
                  }`}
                >
                  {isParsingFile ? (
                    <div className="flex flex-col items-center gap-2 py-2">
                      <Loader2 className="animate-spin text-[#3949AB] dark:text-[#A4B7FF]" size={28} />
                      <p className="text-sm font-bold text-[#1F1F1F] dark:text-[#E6EAF2]">
                        جاري تحليل وتجهيز الملف...
                      </p>
                    </div>
                  ) : parsedUpload ? (
                    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-right">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-11 h-11 rounded-xl bg-[#006C4C] text-white flex items-center justify-center shrink-0">
                          <CheckCircle2 size={22} />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-black text-[#00553B] dark:text-[#86EFAC] truncate">
                            {parsedUpload.fileName}
                          </p>
                          <p className="text-xs font-semibold text-[#444746] dark:text-[#B6C0D2]">
                            النوع: {parsedUpload.fileType.toUpperCase()} · جاهز للنشر السحابي ({parsedUpload.chunks.length} جزء)
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          icon={Eye}
                          onClick={(e) => {
                            e.stopPropagation();
                            setShowCreateDocPreview((v) => !v);
                          }}
                        >
                          {showCreateDocPreview ? 'إخفاء المعاينة' : 'معاينة الموضوع'}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={(e) => {
                            e.stopPropagation();
                            fileInputRef.current?.click();
                          }}
                        >
                          تغيير الملف
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center gap-2 py-2">
                      <div className="w-12 h-12 rounded-2xl bg-[#E8EAF6] dark:bg-[#252E52] text-[#3949AB] dark:text-[#A4B7FF] flex items-center justify-center">
                        <Upload size={22} />
                      </div>
                      <p className="text-sm font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                        اضغط لاختيار ملف الاختبار أو اسحبه وأفلته هنا
                      </p>
                      <p className="text-xs text-[#747775] dark:text-[#8F99AD] font-medium">
                        يدعم ملفات PDF (حتى 5.5MB) وملفات Word (.docx حتى 10MB)
                      </p>
                    </div>
                  )}
                </div>

                {parseError && (
                  <div className="mt-2 p-2.5 rounded-xl bg-[#FFDAD6] dark:bg-[#3B171B] text-[#93000A] dark:text-[#FFB4AB] text-xs font-bold flex items-center gap-2">
                    <AlertCircle size={15} className="shrink-0" />
                    <span>{parseError}</span>
                  </div>
                )}

                {parsedUpload && showCreateDocPreview && (
                  <div className="mt-3 h-[420px]">
                    <ExamDocumentViewer
                      fileName={parsedUpload.fileName}
                      fileType={parsedUpload.fileType}
                      payload={parsedUpload.payloadString}
                    />
                  </div>
                )}
              </div>
            </Card>

            {/* Col 2: Exercises / Situations Builder */}
            <Card className="lg:col-span-5 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E0E2EC] dark:border-[#2C3548]">
                  <div>
                    <h3 className="text-base font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                      2. فراغات الإجابة (التمارين والوضعية)
                    </h3>
                    <p className="text-[11px] font-semibold text-[#747775] dark:text-[#8F99AD]">
                      يُخصَّص لكل تمرين مساحة إجابة مستقلة بمحرر علمي كامل
                    </p>
                  </div>
                  <Badge color="green">المجموع: {totalSectionPoints} ن</Badge>
                </div>

                <div className="space-y-2 max-h-[340px] overflow-y-auto custom-scroll pr-0.5">
                  {sections.map((sec, idx) => (
                    <div
                      key={sec.id}
                      className="flex items-center gap-2 p-2.5 rounded-2xl bg-[#F8FAFD] dark:bg-[#131924] border border-[#DADCE0] dark:border-[#2C3548]"
                    >
                      <span className="w-6 h-6 rounded-lg bg-[#E8EAF6] dark:bg-[#252E52] text-[#1A237E] dark:text-[#DCE2FF] text-xs font-black tabular-nums flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <input
                        type="text"
                        value={sec.title}
                        onChange={(e) => updateSection(sec.id, { title: e.target.value })}
                        placeholder="عنوان التمرين أو الوضعية"
                        maxLength={100}
                        className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#171D29] border border-[#DADCE0] dark:border-[#39445C] text-xs sm:text-sm font-bold text-[#1F1F1F] dark:text-[#E6EAF2] outline-none focus:border-[#3949AB]"
                      />
                      <div className="flex items-center gap-1 shrink-0">
                        <input
                          type="number"
                          min={0.5}
                          max={100}
                          step={0.5}
                          value={sec.maxPoints ?? ''}
                          onChange={(e) =>
                            updateSection(sec.id, {
                              maxPoints: e.target.value ? Number(e.target.value) : undefined,
                            })
                          }
                          title="النقطة"
                          className="w-14 px-2 py-1.5 rounded-xl bg-white dark:bg-[#171D29] border border-[#DADCE0] dark:border-[#39445C] text-xs font-black text-center tabular-nums text-[#1F1F1F] dark:text-[#E6EAF2] outline-none"
                        />
                        <span className="text-[11px] font-bold text-[#747775] dark:text-[#8F99AD]">ن</span>
                      </div>
                      <div className="flex flex-col gap-0.5 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveSection(idx, -1)}
                          className="p-0.5 rounded hover:bg-[#E8EAF6] dark:hover:bg-[#252E52] text-[#747775] disabled:opacity-30"
                          title="تحريك للأعلى"
                        >
                          <ChevronUp size={13} />
                        </button>
                        <button
                          type="button"
                          disabled={idx === sections.length - 1}
                          onClick={() => moveSection(idx, 1)}
                          className="p-0.5 rounded hover:bg-[#E8EAF6] dark:hover:bg-[#252E52] text-[#747775] disabled:opacity-30"
                          title="تحريك للأسفل"
                        >
                          <ChevronDown size={13} />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeSection(sec.id)}
                        className="p-1.5 rounded-xl text-[#747775] hover:text-[#BA1A1A] hover:bg-[#FFDAD6] dark:hover:bg-[#3B171B] transition-colors shrink-0"
                        title="حذف التمرين"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>

                <Button
                  type="button"
                  variant="tonal"
                  size="sm"
                  fullWidth
                  icon={Plus}
                  onClick={addSection}
                  disabled={sections.length >= 15}
                >
                  إضافة تمرين / وضعية جديدة
                </Button>
              </div>

              <div className="pt-3 border-t border-[#E0E2EC] dark:border-[#2C3548] space-y-2.5">
                {uploadProgressText && (
                  <div className="p-2.5 rounded-xl bg-[#E8EAF6] dark:bg-[#252E52] text-[#1A237E] dark:text-[#DCE2FF] text-xs font-bold flex items-center gap-2">
                    <Loader2 size={15} className="animate-spin shrink-0" />
                    <span>{uploadProgressText}</span>
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <Button
                    type="submit"
                    fullWidth
                    disabled={isCreatingExam || !parsedUpload}
                    icon={isCreatingExam ? Loader2 : Check}
                  >
                    {isCreatingExam ? 'جاري النشر...' : 'إنشاء ونشر الاختبار الآن'}
                  </Button>
                  {exams.length > 0 && (
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => setMode('manage')}
                      disabled={isCreatingExam}
                    >
                      إلغاء
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          </form>
        </div>
      ) : (
        /* Manage Exams & Submissions Inbox */
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3.5 overflow-y-auto lg:overflow-hidden">
          {/* Exams Sidebar */}
          <Card className="lg:col-span-3 lg:h-full flex flex-col p-3.5 min-h-[200px]">
            <div className="flex items-center justify-between mb-2.5 pb-2 border-b border-[#E0E2EC] dark:border-[#2C3548]">
              <span className="text-xs font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                الاختبارات المنشورة ({exams.length})
              </span>
              <button
                type="button"
                onClick={() => setMode('create')}
                className="text-xs font-bold text-[#3949AB] dark:text-[#A4B7FF] hover:underline flex items-center gap-1"
              >
                <Plus size={13} /> جديد
              </button>
            </div>

            {loadingExams ? (
              <div className="flex-1 flex items-center justify-center py-8">
                <Loader2 className="animate-spin text-[#3949AB]" size={24} />
              </div>
            ) : exams.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-4 gap-3">
                <FileText size={36} className="text-[#747775] opacity-50" />
                <p className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2]">
                  لم تنشئ أي اختبار أونلاين بعد.
                </p>
                <Button size="sm" icon={Plus} onClick={() => setMode('create')}>
                  إنشاء أول اختبار
                </Button>
              </div>
            ) : (
              <div className="flex-1 min-h-0 overflow-y-auto custom-scroll space-y-2 pr-0.5">
                {exams.map((exam) => {
                  const isActive = exam.examId === selectedExamId;
                  return (
                    <button
                      key={exam.examId}
                      type="button"
                      onClick={() => setSelectedExamId(exam.examId)}
                      className={`w-full text-right p-3 rounded-2xl border transition-all ${
                        isActive
                          ? 'bg-[#E8EAF6] dark:bg-[#252E52] border-[#3949AB] dark:border-[#8FA4FF]'
                          : 'bg-[#F8FAFD] dark:bg-[#131924] border-[#E0E2EC] dark:border-[#2C3548] hover:border-[#3949AB]/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="font-mono text-xs font-black tracking-wider text-[#3949AB] dark:text-[#A4B7FF]">
                          {exam.examId}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-black ${
                            exam.status === 'open'
                              ? 'bg-[#E6F4EA] dark:bg-[#0F2E24] text-[#00553B] dark:text-[#86EFAC]'
                              : 'bg-[#FFDAD6] dark:bg-[#3B171B] text-[#93000A] dark:text-[#FFB4AB]'
                          }`}
                        >
                          {exam.status === 'open' ? 'مفتوح' : 'مغلق'}
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm font-extrabold text-[#1F1F1F] dark:text-[#E6EAF2] line-clamp-2">
                        {exam.title}
                      </p>
                      <p className="text-[11px] text-[#747775] dark:text-[#8F99AD] font-semibold mt-1">
                        {GRADE_LEVEL_LABELS[exam.level]} · {exam.durationMinutes} د · {exam.fileType.toUpperCase()}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </Card>

          {/* Right Area: Selected Exam Controls + Submissions Inbox */}
          <div className="lg:col-span-9 lg:h-full min-h-0 flex flex-col gap-3">
            {!selectedExam ? (
              <Card className="h-full flex flex-col items-center justify-center text-center p-8 gap-3">
                <FileText size={44} className="text-[#747775] opacity-40" />
                <p className="text-base font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                  اختر اختباراً من القائمة أو أنشئ اختباراً جديداً
                </p>
                <Button icon={Plus} onClick={() => setMode('create')}>
                  إنشاء اختبار أونلاين
                </Button>
              </Card>
            ) : (
              <>
                {/* Selected Exam Action Header */}
                <Card className="shrink-0 p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 mb-1">
                        <Badge color="indigo">{GRADE_LEVEL_LABELS[selectedExam.level]}</Badge>
                        <Badge color={selectedExam.status === 'open' ? 'green' : 'red'}>
                          {selectedExam.status === 'open' ? 'مفتوح للتلاميذ' : 'مغلق'}
                        </Badge>
                        <span className="text-xs font-bold text-[#747775] dark:text-[#8F99AD] tabular-nums">
                          {selectedExam.durationMinutes} دقيقة · {selectedExam.sections.length} تمارين ·{' '}
                          {selectedExam.fileName}
                        </span>
                      </div>
                      <h3 className="text-lg font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                        {selectedExam.title}
                      </h3>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyText(
                            selectedExam.examId,
                            'code',
                            `تم نسخ رمز الاختبار: ${selectedExam.examId}`
                          )
                        }
                        className="px-3 py-1.5 rounded-xl bg-[#EEF2FA] dark:bg-[#252E52] border border-[#C5CAE9] dark:border-[#3F4D82] text-[#1A237E] dark:text-[#DCE2FF] font-mono text-sm font-black tracking-widest inline-flex items-center gap-2 hover:bg-[#DCE2F7] dark:hover:bg-[#2F3B68] transition-colors"
                        title="نسخ رمز الاختبار"
                      >
                        <span>{selectedExam.examId}</span>
                        {copiedKey === 'code' ? <Check size={14} /> : <Copy size={14} />}
                      </button>

                      <Button
                        size="sm"
                        variant="tonal"
                        icon={QrCode}
                        onClick={() => setShowQrModal(true)}
                      >
                        QR ورابط التلاميذ
                      </Button>

                      <Button
                        size="sm"
                        variant="secondary"
                        icon={Eye}
                        onClick={() => handleOpenDocPreviewModal(selectedExam)}
                      >
                        معاينة الموضوع
                      </Button>

                      <Button
                        size="sm"
                        variant="secondary"
                        icon={ExternalLink}
                        onClick={() => onOpenStudentPreview(selectedExam.examId)}
                      >
                        معاينة كـتلميذ
                      </Button>

                      <Button
                        size="sm"
                        variant={selectedExam.status === 'open' ? 'secondary' : 'success'}
                        icon={selectedExam.status === 'open' ? Lock : Unlock}
                        disabled={isTogglingStatus}
                        onClick={() => handleToggleExamStatus(selectedExam)}
                      >
                        {selectedExam.status === 'open' ? 'إغلاق الاختبار' : 'فتح الاختبار'}
                      </Button>

                      <Button
                        size="sm"
                        variant="danger"
                        icon={Trash2}
                        onClick={() => setConfirmDeleteExam(selectedExam)}
                      >
                        حذف
                      </Button>
                    </div>
                  </div>
                </Card>

                {/* Submissions Split View */}
                <div className="flex-1 min-h-0 grid grid-cols-1 xl:grid-cols-12 gap-3 overflow-hidden">
                  {/* Submissions List */}
                  <Card className="xl:col-span-4 xl:h-full flex flex-col p-3.5 min-h-[220px]">
                    <div className="flex items-center justify-between mb-2.5 pb-2 border-b border-[#E0E2EC] dark:border-[#2C3548]">
                      <div className="flex items-center gap-1.5 text-xs font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                        <Users size={15} className="text-[#3949AB] dark:text-[#A4B7FF]" />
                        <span>الإجابات المستلمة ({submissions.length})</span>
                      </div>
                      <span className="text-[11px] font-bold text-[#006C4C] dark:text-[#6EE7B7]">
                        تحديث مباشر
                      </span>
                    </div>

                    {loadingSubmissions ? (
                      <div className="flex-1 flex items-center justify-center py-8">
                        <Loader2 className="animate-spin text-[#3949AB]" size={24} />
                      </div>
                    ) : submissions.length === 0 ? (
                      <div className="flex-1 flex flex-col items-center justify-center text-center p-4 gap-2">
                        <FileCheck2 size={34} className="text-[#747775] opacity-40" />
                        <p className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2]">
                          لا توجد إجابات مستلمة بعد.
                        </p>
                        <p className="text-[11px] text-[#747775] dark:text-[#8F99AD]">
                          شارك رمز الاختبار ({selectedExam.examId}) أو رمز QR مع تلاميذك لتصل أوراقهم هنا فور التسليم.
                        </p>
                      </div>
                    ) : (
                      <div className="flex-1 min-h-0 overflow-y-auto custom-scroll space-y-2 pr-0.5">
                        {submissions.map((sub) => {
                          const isSelected = sub.submissionId === selectedSubmissionId;
                          return (
                            <button
                              key={sub.submissionId}
                              type="button"
                              onClick={() => setSelectedSubmissionId(sub.submissionId)}
                              className={`w-full text-right p-3 rounded-2xl border transition-all ${
                                isSelected
                                  ? 'bg-[#E8EAF6] dark:bg-[#252E52] border-[#3949AB] dark:border-[#8FA4FF]'
                                  : 'bg-[#F8FAFD] dark:bg-[#131924] border-[#E0E2EC] dark:border-[#2C3548] hover:border-[#3949AB]/40'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-sm font-black text-[#1F1F1F] dark:text-[#E6EAF2] truncate">
                                  {sub.fullName}
                                </span>
                                {typeof sub.grade === 'number' ? (
                                  <span className="px-2 py-0.5 rounded-lg bg-[#E6F4EA] dark:bg-[#0F2E24] text-[#00553B] dark:text-[#86EFAC] text-xs font-black tabular-nums shrink-0">
                                    {sub.grade}/{sub.maxGrade || 20}
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded-lg bg-[#FFF3E0] dark:bg-[#332412] text-[#7A3800] dark:text-[#FFCC80] text-[10px] font-bold shrink-0">
                                    قيد التصحيح
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[11px] font-semibold text-[#747775] dark:text-[#8F99AD]">
                                <span>{sub.className}</span>
                                <span>·</span>
                                <span className="tabular-nums">{formatDurationShort(sub.timeSpentSeconds)}</span>
                                <span>·</span>
                                <span
                                  className={
                                    sub.autoSubmitted
                                      ? 'text-[#B45309] dark:text-[#FBBF24]'
                                      : 'text-[#006C4C] dark:text-[#6EE7B7]'
                                  }
                                >
                                  {sub.autoSubmitted ? 'تلقائي' : 'يدوي'}
                                </span>
                              </div>
                              <div className="flex items-center justify-between mt-1.5 text-[10px] font-bold">
                                <span className="text-[#3949AB] dark:text-[#A4B7FF]">
                                  إلكتروني + {sub.hasPdf ? 'PDF مستلم' : 'PDF جاهز للتوليد'}
                                </span>
                                <span className="text-[#747775] dark:text-[#8F99AD] tabular-nums">
                                  {formatTimestampArabic(sub.submittedAt)}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </Card>

                  {/* Electronic Answer Paper & Grading Panel */}
                  <Card className="xl:col-span-8 xl:h-full flex flex-col p-0 overflow-hidden min-h-[340px]">
                    {!selectedSubmission ? (
                      <div className="flex-1 flex flex-col items-center justify-center text-center p-6 gap-2 text-[#747775] dark:text-[#8F99AD]">
                        <Award size={40} className="opacity-40" />
                        <p className="text-sm font-bold text-[#1F1F1F] dark:text-[#E6EAF2]">
                          اختر ورقة تلميذ من القائمة لعرض الإجابة الإلكترونية وتحميل نسخة PDF
                        </p>
                      </div>
                    ) : (
                      <>
                        {/* Submission Header */}
                        <div className="shrink-0 p-3.5 bg-[#F8FAFD] dark:bg-[#131924] border-b border-[#E0E2EC] dark:border-[#2C3548] flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h4 className="text-base font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                              {selectedSubmission.fullName} — {selectedSubmission.className}
                            </h4>
                            <p className="text-xs font-semibold text-[#747775] dark:text-[#8F99AD]">
                              {selectedSubmission.email} · المدة:{' '}
                              <span className="tabular-nums">
                                {formatDurationShort(selectedSubmission.timeSpentSeconds)}
                              </span>{' '}
                              ·{' '}
                              {selectedSubmission.autoSubmitted
                                ? 'إرسال تلقائي عند انتهاء الوقت'
                                : 'تسليم يدوي'}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <Button
                              size="sm"
                              variant="primary"
                              icon={isDownloadingPdf ? Loader2 : Download}
                              disabled={isDownloadingPdf}
                              onClick={() => handleDownloadStudentPdf(false)}
                            >
                              {isDownloadingPdf ? 'جاري التحميل...' : 'تحميل نسخة PDF'}
                            </Button>
                            {typeof selectedSubmission.grade === 'number' && (
                              <Button
                                size="sm"
                                variant="success"
                                icon={isDownloadingGradedPdf ? Loader2 : FileCheck2}
                                disabled={isDownloadingGradedPdf}
                                onClick={() => handleDownloadStudentPdf(true)}
                              >
                                {isDownloadingGradedPdf ? 'جاري التوليد...' : 'PDF مع التصحيح'}
                              </Button>
                            )}
                          </div>
                        </div>

                        {/* Electronic Answers Body (A4 White Paper Look) */}
                        <div className="flex-1 min-h-0 overflow-y-auto custom-scroll p-4 bg-[#EEF2FA]/60 dark:bg-[#0D111A] space-y-3">
                          {selectedSubmission.answers.map((ans, idx) => {
                            const matchedSec = selectedExam.sections.find(
                              (s) => s.id === ans.sectionId
                            );
                            const safeHtml = sanitizeExamHtml(ans.html || '').trim();
                            return (
                              <div
                                key={`${ans.sectionId}-${idx}`}
                                className="rounded-2xl bg-white border border-[#DADCE0] overflow-hidden shadow-xs"
                              >
                                <div className="px-4 py-2.5 bg-[#F1F5F9] border-b border-[#CBD5E1] flex items-center justify-between gap-2">
                                  <span className="text-sm font-black text-[#0F172A]">
                                    {idx + 1}. {ans.sectionTitle}
                                  </span>
                                  {matchedSec?.maxPoints ? (
                                    <span className="px-2.5 py-0.5 rounded-full bg-[#E8EAF6] text-[#1A237E] text-xs font-black tabular-nums">
                                      {matchedSec.maxPoints} نقاط
                                    </span>
                                  ) : null}
                                </div>
                                <div className="p-4 text-[#111827] text-sm leading-relaxed [&_table]:w-full [&_table]:border-collapse [&_th]:border [&_th]:border-slate-500 [&_th]:bg-slate-100 [&_th]:p-1.5 [&_td]:border [&_td]:border-slate-400 [&_td]:p-1.5 [&_img]:max-w-full [&_img]:rounded-lg [&_img]:my-2 [&_ul]:list-disc [&_ul]:pr-5 [&_ol]:list-decimal [&_ol]:pr-5">
                                  {safeHtml ? (
                                    <div dangerouslySetInnerHTML={{ __html: safeHtml }} />
                                  ) : (
                                    <p className="text-slate-400 italic text-xs">
                                      لم يكتب التلميذ إجابة في هذا التمرين.
                                    </p>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {/* Grading Footer */}
                        <div className="shrink-0 p-3.5 bg-white dark:bg-[#171D29] border-t border-[#E0E2EC] dark:border-[#2C3548]">
                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                            <div className="sm:col-span-2">
                              <label className="block text-[11px] font-bold text-[#444746] dark:text-[#B6C0D2] mb-1">
                                العلامة
                              </label>
                              <input
                                type="number"
                                min={0}
                                max={100}
                                step={0.25}
                                value={gradeInput}
                                onChange={(e) => setGradeInput(e.target.value)}
                                placeholder="16.5"
                                className="w-full px-3 py-2 rounded-xl bg-[#F8FAFD] dark:bg-[#131924] border border-[#C4C7C5] dark:border-[#39445C] text-sm font-black text-center tabular-nums text-[#1F1F1F] dark:text-[#E6EAF2] outline-none focus:border-[#3949AB]"
                              />
                            </div>
                            <div className="sm:col-span-2">
                              <label className="block text-[11px] font-bold text-[#444746] dark:text-[#B6C0D2] mb-1">
                                من أصل
                              </label>
                              <input
                                type="number"
                                min={1}
                                max={100}
                                step={0.5}
                                value={maxGradeInput}
                                onChange={(e) => setMaxGradeInput(e.target.value)}
                                className="w-full px-3 py-2 rounded-xl bg-[#F8FAFD] dark:bg-[#131924] border border-[#C4C7C5] dark:border-[#39445C] text-sm font-black text-center tabular-nums text-[#1F1F1F] dark:text-[#E6EAF2] outline-none focus:border-[#3949AB]"
                              />
                            </div>
                            <div className="sm:col-span-5">
                              <label className="block text-[11px] font-bold text-[#444746] dark:text-[#B6C0D2] mb-1">
                                ملاحظة الأستاذ للتلميذ (اختياري)
                              </label>
                              <input
                                type="text"
                                value={feedbackInput}
                                onChange={(e) => setFeedbackInput(e.target.value)}
                                placeholder="مثال: عمل ممتاز ومنظم، انتبه للوحدات في التمرين 2"
                                maxLength={1500}
                                className="w-full px-3 py-2 rounded-xl bg-[#F8FAFD] dark:bg-[#131924] border border-[#C4C7C5] dark:border-[#39445C] text-xs sm:text-sm font-semibold text-[#1F1F1F] dark:text-[#E6EAF2] outline-none focus:border-[#3949AB]"
                              />
                            </div>
                            <div className="sm:col-span-3">
                              <Button
                                fullWidth
                                size="sm"
                                variant="success"
                                icon={isSavingGrade ? Loader2 : Check}
                                disabled={isSavingGrade || gradeInput === ''}
                                onClick={handleSaveGrade}
                              >
                                {isSavingGrade ? 'جاري الحفظ...' : 'حفظ العلامة'}
                              </Button>
                            </div>
                          </div>
                        </div>
                      </>
                    )}
                  </Card>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* QR & Share Modal */}
      <Modal
        isOpen={showQrModal && selectedExam !== null}
        onClose={() => setShowQrModal(false)}
        title={`مشاركة الاختبار — ${selectedExam?.title || ''}`}
        maxWidth="lg"
      >
        {selectedExam && (
          <div className="space-y-4 text-center">
            <div className="inline-block p-4 bg-white rounded-3xl border border-[#DADCE0] shadow-sm">
              <QRCodeSVG value={activeShareUrl} size={210} level="M" includeMargin />
            </div>

            {isDevPreviewHost && !savedCustomBaseUrl && shareUrlStatus === 'live' && (
              <div className="p-2.5 rounded-2xl bg-[#E6F4EA] dark:bg-[#0F2E24] border border-[#A8DAB5] dark:border-[#1E5641] text-[#00553B] dark:text-[#86EFAC] text-xs font-bold flex items-center justify-center gap-1.5">
                <CheckCircle2 size={15} className="shrink-0" />
                <span>الرابط العام مفعّل — يفتح مباشرة على هواتف وحواسيب التلاميذ</span>
              </div>
            )}

            {isDevPreviewHost &&
              !savedCustomBaseUrl &&
              (shareUrlStatus === 'not_published' ||
                shareUrlStatus === 'requires_auth' ||
                shareUrlStatus === 'checking') && (
                <div className="p-3 rounded-2xl bg-[#FFF3E0] dark:bg-[#332412] border border-[#FFCC80] dark:border-[#66461E] text-[#7A3800] dark:text-[#FFCC80] text-xs font-bold space-y-1.5 text-right">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5">
                      <AlertCircle size={15} className="shrink-0" />
                      <span>
                        {shareUrlStatus === 'checking'
                          ? 'جاري التحقق من جاهزية الرابط العام...'
                          : shareUrlStatus === 'requires_auth'
                          ? 'الرابط العام مقيّد — اجعل إعداد Share عاماً (Public)'
                          : 'تأكد من نشر التطبيق عبر زر Share (Public) ليفتح الرابط لدى التلاميذ'}
                      </span>
                    </span>
                    <button
                      type="button"
                      disabled={shareUrlStatus === 'checking'}
                      onClick={() => checkShareUrlAvailability(true)}
                      className="shrink-0 px-2.5 py-1 rounded-lg bg-[#E65100] text-white text-[11px] font-bold hover:bg-[#BF360C] disabled:opacity-50"
                    >
                      فحص الرابط
                    </button>
                  </div>
                </div>
              )}

            <div className="p-3.5 rounded-2xl bg-[#EEF2FA] dark:bg-[#1E2534] border border-[#C5CAE9] dark:border-[#39445C]">
              <p className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2] mb-1">
                رمز الاختبار السريع
              </p>
              <p className="font-mono text-2xl font-black tracking-[0.25em] text-[#1A237E] dark:text-[#DCE2FF]">
                {selectedExam.examId}
              </p>
            </div>

            <div className="text-right space-y-2">
              <label className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2] block">
                {shortShareUrl ? 'الرابط المختصر الجاهز للمشاركة' : 'رابط الدخول المباشر للتلميذ'}
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  dir="ltr"
                  value={activeShareUrl}
                  className="flex-1 px-3 py-2 rounded-xl bg-[#F8FAFD] dark:bg-[#131924] border border-[#DADCE0] dark:border-[#39445C] text-xs font-mono text-[#1F1F1F] dark:text-[#E6EAF2]"
                />
                <Button
                  size="sm"
                  icon={copiedKey === 'url' ? Check : Copy}
                  onClick={() =>
                    handleCopyText(activeShareUrl, 'url', 'تم نسخ رابط الاختبار المباشر بنجاح.')
                  }
                >
                  نسخ
                </Button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={isShorteningUrl ? Loader2 : Link2}
                    disabled={isShorteningUrl}
                    onClick={handleShortenExamUrl}
                  >
                    {isShorteningUrl ? 'جاري التقصير...' : 'توليد رابط قصير سهل'}
                  </Button>
                  <Button
                    size="sm"
                    variant="tonal"
                    icon={copiedKey === 'msg' ? Check : Copy}
                    onClick={() => {
                      const msg = [
                        `📝 ${selectedExam.title} (${GRADE_LEVEL_LABELS[selectedExam.level]})`,
                        `⏱️ المدة: ${selectedExam.durationMinutes} دقيقة`,
                        `🔑 رمز الاختبار: ${selectedExam.examId}`,
                        `🔗 رابط الدخول المباشر: ${activeShareUrl}`,
                        `💡 افتح الرابط في متصفح Chrome أو Safari وسجّل الدخول بحساب Google.`,
                      ].join('\n');
                      handleCopyText(msg, 'msg', 'تم نسخ رسالة الاختبار الكاملة جاهزة للإرسال للتلاميذ.');
                    }}
                  >
                    نسخ رسالة للتلاميذ
                  </Button>
                </div>

                <button
                  type="button"
                  onClick={() => setShowUrlEditor((v) => !v)}
                  className="text-xs font-bold text-[#3949AB] dark:text-[#A4B7FF] hover:underline"
                >
                  {showUrlEditor ? 'إخفاء تعديل النطاق' : 'تعديل رابط الموقع الأساسي'}
                </button>
              </div>

              {isDevPreviewHost && (
                <p className="text-[11px] font-semibold text-[#5F6368] dark:text-[#9AA5B8] pt-1">
                  ملاحظة مهمة: إذا قمت بتحديث التطبيق للتو، اضغط زر <span className="font-black">Share ← Publish / Update</span> أعلى المنصة حتى يتحدّث الرابط العام للتلاميذ.
                </p>
              )}

              {showUrlEditor && (
                <div className="p-3 rounded-xl bg-[#F8FAFD] dark:bg-[#131924] border border-[#DADCE0] dark:border-[#2C3548] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-[#444746] dark:text-[#B6C0D2]">
                      النطاق الأساسي للرابط (مثال: https://ais-pre-...):
                    </span>
                    <button
                      type="button"
                      onClick={() => handleSaveCustomBaseUrl('')}
                      className="text-[11px] font-bold text-[#3949AB] dark:text-[#A4B7FF] hover:underline"
                    >
                      استخدام الرابط العام المباشر
                    </button>
                  </div>
                  <input
                    type="url"
                    dir="ltr"
                    value={qrBaseUrl}
                    onChange={(e) => handleSaveCustomBaseUrl(e.target.value)}
                    placeholder={defaultPublicOrigin}
                    className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-[#171D29] border border-[#C4C7C5] dark:border-[#39445C] text-xs font-mono text-[#1F1F1F] dark:text-[#E6EAF2] outline-none focus:border-[#3949AB]"
                  />
                  {isInvalidStudentShareOrigin(qrBaseUrl) && (
                    <p className="text-[11px] font-bold text-[#BA1A1A] dark:text-[#FF8A80]">
                      تنبيه: روابط المعاينة الخاصة (ais-dev أو ai.studio) لا تفتح للتلاميذ؛ يتم تلقائياً استبدالها بالرابط العام المباشر.
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Document Preview Modal */}
      <Modal
        isOpen={showDocPreviewModal && selectedExam !== null}
        onClose={() => setShowDocPreviewModal(false)}
        title={`موضوع الاختبار — ${selectedExam?.fileName || ''}`}
        maxWidth="3xl"
      >
        {selectedExam && (
          <div className="h-[72vh]">
            <ExamDocumentViewer
              fileName={selectedExam.fileName}
              fileType={selectedExam.fileType}
              payload={previewPayload}
              loading={loadingPreviewPayload}
              error={previewPayloadError}
            />
          </div>
        )}
      </Modal>

      {/* Delete Exam Confirmation Modal */}
      <Modal
        isOpen={confirmDeleteExam !== null}
        onClose={() => !isDeletingExam && setConfirmDeleteExam(null)}
        title="تأكيد حذف الاختبار"
        maxWidth="lg"
      >
        <div className="space-y-4">
          <p className="text-sm font-semibold text-[#444746] dark:text-[#B6C0D2]">
            هل أنت متأكد من حذف الاختبار «{confirmDeleteExam?.title}» ({confirmDeleteExam?.examId})؟
            لن يتمكن التلاميذ من الدخول إليه بعد الحذف.
          </p>
          <div className="flex justify-end gap-2">
            <Button
              variant="ghost"
              disabled={isDeletingExam}
              onClick={() => setConfirmDeleteExam(null)}
            >
              إلغاء
            </Button>
            <Button
              variant="danger"
              disabled={isDeletingExam}
              icon={isDeletingExam ? Loader2 : Trash2}
              onClick={handleDeleteExam}
            >
              {isDeletingExam ? 'جاري الحذف...' : 'تأكيد الحذف'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
