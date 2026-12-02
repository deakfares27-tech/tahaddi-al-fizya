import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User as FirebaseUser } from 'firebase/auth';
import {
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  FileText,
  Clock,
  Send,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  LogIn,
  ArrowRight,
  ArrowLeft,
  Download,
  PenTool,
  Award,
  Home,
  BookOpen,
  ShieldCheck,
  Save,
  Lock,
  Copy,
  LogOut,
  RefreshCw,
} from 'lucide-react';
import { Button, Card, Input, Badge, Modal } from './UI';
import { TimeUrgencyGlow } from './TimeUrgencyGlow';
import { ExamDocumentViewer } from './ExamDocumentViewer';
import { RichScienceEditor } from './RichScienceEditor';
import { db, signInStudentWithGoogle, signOutStudent } from '../firebase';
import {
  GRADE_LEVEL_LABELS,
  GradeLevel,
  OnlineExam,
  OnlineExamAnswer,
  OnlineExamSection,
  OnlineExamSubmission,
} from '../types';
import {
  downloadBlobAsFile,
  extractPlainTextFromHtml,
  fetchExamPayload,
  fetchSubmissionPdfBlob,
  generateSubmissionPdfBlob,
  sanitizeExamHtml,
  uploadSubmissionPdfChunks,
} from '../utils/onlineExamStorage';
import {
  extractFirestoreMillis,
  getServerNowMs,
  syncServerClockOffset,
} from '../utils/serverTime';

interface OnlineExamStudentProps {
  user: FirebaseUser | null;
  authReady: boolean;
  initialExamId?: string;
  isTeacherPreview?: boolean;
  onBackToTeacher?: () => void;
  onBackHome?: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

interface StoredExamDraft {
  startedAtMs: number;
  fullName: string;
  className: string;
  answersBySection: Record<string, string>;
  updatedAtMs: number;
}

const HARD_MAX_SUBMISSION_BYTES = 900 * 1024;
const WARN_SUBMISSION_BYTES = 650 * 1024;

function getUtf8ByteLength(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).length;
  }
  return unescape(encodeURIComponent(text)).length;
}

function estimateAnswersPayloadBytes(answers: OnlineExamAnswer[]): number {
  return getUtf8ByteLength(JSON.stringify(answers)) + 4096;
}

async function recompressRasterDataUrl(
  dataUrl: string,
  maxDim: number,
  quality: number
): Promise<string | null> {
  if (typeof document === 'undefined') return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width || 1;
        const h = img.naturalHeight || img.height || 1;
        const scale = Math.min(1, maxDim / Math.max(w, h));
        const targetW = Math.max(1, Math.round(w * scale));
        const targetH = Math.max(1, Math.round(h * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const out = canvas.toDataURL('image/jpeg', quality);
        resolve(out && out.length < dataUrl.length ? out : null);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

async function compressExamAnswersToFitBudget(
  answers: OnlineExamAnswer[],
  maxBytes = HARD_MAX_SUBMISSION_BYTES
): Promise<{ answers: OnlineExamAnswer[]; byteLength: number; fitted: boolean }> {
  let current = answers;
  let currentBytes = estimateAnswersPayloadBytes(current);
  if (currentBytes < maxBytes) {
    return { answers: current, byteLength: currentBytes, fitted: true };
  }

  const passes: Array<{ maxDim: number; quality: number }> = [
    { maxDim: 1000, quality: 0.72 },
    { maxDim: 800, quality: 0.55 },
    { maxDim: 620, quality: 0.42 },
  ];

  for (const pass of passes) {
    const nextAnswers: OnlineExamAnswer[] = [];
    for (const ans of current) {
      const matches = Array.from(
        ans.html.matchAll(/data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+/gi)
      );
      if (matches.length === 0) {
        nextAnswers.push(ans);
        continue;
      }
      let updatedHtml = ans.html;
      for (const m of matches) {
        const originalUrl = m[0];
        const compressed = await recompressRasterDataUrl(originalUrl, pass.maxDim, pass.quality);
        if (compressed) {
          updatedHtml = updatedHtml.replace(originalUrl, compressed);
        }
      }
      nextAnswers.push({ ...ans, html: sanitizeExamHtml(updatedHtml) });
    }
    current = nextAnswers;
    currentBytes = estimateAnswersPayloadBytes(current);
    if (currentBytes < maxBytes) {
      return { answers: current, byteLength: currentBytes, fitted: true };
    }
  }

  return { answers: current, byteLength: currentBytes, fitted: currentBytes < maxBytes };
}

function getDraftKey(examId: string, uid: string): string {
  return `online_exam_draft_v1_${examId}_${uid}`;
}

function formatCountdown(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const mm = m < 10 ? `0${m}` : `${m}`;
  const ss = s < 10 ? `0${s}` : `${s}`;
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

function normalizeExamCodeInput(raw: string): string {
  const trimmed = raw.trim();
  try {
    if (trimmed.includes('exam=')) {
      const idx = trimmed.indexOf('?');
      const hashIdx = trimmed.indexOf('#');
      const queryPart =
        idx >= 0 ? trimmed.slice(idx) : hashIdx >= 0 ? trimmed.slice(hashIdx + 1) : trimmed;
      const params = new URLSearchParams(queryPart);
      const val = params.get('exam');
      if (val) return val.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    }
    const pathMatch = trimmed.match(/\/exam\/([a-zA-Z0-9_-]{4,64})/i);
    if (pathMatch && pathMatch[1]) {
      return pathMatch[1].toUpperCase();
    }
  } catch {
    // ignore
  }
  return trimmed.toUpperCase().replace(/[^A-Z0-9_-]/g, '');
}

export const OnlineExamStudent: React.FC<OnlineExamStudentProps> = ({
  user,
  authReady,
  initialExamId = '',
  isTeacherPreview = false,
  onBackToTeacher,
  onBackHome,
  onNotify,
}) => {
  const [examCodeInput, setExamCodeInput] = useState<string>(initialExamId);
  const [activeExamId, setActiveExamId] = useState<string>(initialExamId);
  const [reloadNonce, setReloadNonce] = useState<number>(0);

  const [exam, setExam] = useState<OnlineExam | null>(null);
  const [loadingExam, setLoadingExam] = useState<boolean>(false);
  const [examError, setExamError] = useState<string>('');
  const [isSigningIn, setIsSigningIn] = useState<boolean>(false);
  const [authErrorNote, setAuthErrorNote] = useState<string>('');
  const isEmbeddedWebView = useMemo(() => {
    if (typeof navigator === 'undefined') return false;
    return /(FBAN|FBAV|Instagram|Line\/|MicroMessenger|Snapchat|Musical_ly|TikTok|BytedanceWebview|; wv\))/i.test(
      navigator.userAgent || ''
    );
  }, []);

  const [docPayload, setDocPayload] = useState<string>('');
  const [loadingDoc, setLoadingDoc] = useState<boolean>(false);
  const [docError, setDocError] = useState<string>('');

  // Existing submission (live updated so student sees grade once supervisor grades it!)
  const [submission, setSubmission] = useState<OnlineExamSubmission | null>(null);
  const [checkedExistingSubmission, setCheckedExistingSubmission] = useState<boolean>(false);

  // Student info & exam session state
  const [fullName, setFullName] = useState<string>('');
  const [className, setClassName] = useState<string>('');
  const [hasStarted, setHasStarted] = useState<boolean>(false);
  const [isStartingExam, setIsStartingExam] = useState<boolean>(false);
  const [timeExpiredUnSubmitted, setTimeExpiredUnSubmitted] = useState<boolean>(false);
  const [startedAtMs, setStartedAtMs] = useState<number>(0);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(0);
  const [answersBySection, setAnswersBySection] = useState<Record<string, string>>({});
  const [activeSectionIndex, setActiveSectionIndex] = useState<number>(0);
  const [mobilePane, setMobilePane] = useState<'document' | 'answers'>('document');
  const [lastSavedLabel, setLastSavedLabel] = useState<string>('');

  // Submission progress & modals
  const [showSubmitConfirm, setShowSubmitConfirm] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitStepText, setSubmitStepText] = useState<string>('');
  const [pdfUploadFailed, setPdfUploadFailed] = useState<boolean>(false);
  const [isRetryingPdfUpload, setIsRetryingPdfUpload] = useState<boolean>(false);
  const [payloadSizeError, setPayloadSizeError] = useState<string>('');
  const [isDownloadingOwnPdf, setIsDownloadingOwnPdf] = useState<boolean>(false);

  const submitOnceRef = useRef<boolean>(false);
  const warnedPayloadRef = useRef<boolean>(false);
  const latestAnswersRef = useRef<Record<string, string>>({});
  const latestFullNameRef = useRef<string>('');
  const latestClassNameRef = useRef<string>('');
  const latestStartedAtRef = useRef<number>(0);

  latestAnswersRef.current = answersBySection;
  latestFullNameRef.current = fullName;
  latestClassNameRef.current = className;
  latestStartedAtRef.current = startedAtMs;

  useEffect(() => {
    void syncServerClockOffset();
  }, []);

  useEffect(() => {
    if (initialExamId) {
      setExamCodeInput(initialExamId);
      setActiveExamId(initialExamId);
    }
  }, [initialExamId]);

  // Pre-fill fullName from Google displayName if empty
  useEffect(() => {
    if (user?.displayName && !fullName) {
      setFullName(user.displayName);
    }
  }, [user?.displayName]);

  // Load Exam metadata & initial submission status once signed in and examId is set
  useEffect(() => {
    if (!activeExamId || !authReady || !user || !user.emailVerified) {
      return;
    }

    let cancelled = false;
    setLoadingExam(true);
    setExamError('');
    setExam(null);
    setSubmission(null);
    setHasStarted(false);
    setTimeExpiredUnSubmitted(false);
    setCheckedExistingSubmission(false);

    const loadExam = async () => {
      try {
        await syncServerClockOffset();

        // Check existing submission first so graded/feedback results remain accessible even if the exam is closed
        let prefetchedSub: OnlineExamSubmission | null = null;
        try {
          const preSubSnap = await getDoc(
            doc(db, 'onlineExams', activeExamId, 'submissions', user.uid)
          );
          if (!cancelled && preSubSnap.exists()) {
            const d = preSubSnap.data();
            prefetchedSub = {
              submissionId: String(d.submissionId || preSubSnap.id),
              uid: String(d.uid || preSubSnap.id),
              email: String(d.email || ''),
              examId: String(d.examId || activeExamId),
              fullName: String(d.fullName || ''),
              className: String(d.className || ''),
              answers: Array.isArray(d.answers) ? d.answers : [],
              status: 'submitted',
              autoSubmitted: Boolean(d.autoSubmitted),
              timeSpentSeconds: Number(d.timeSpentSeconds || 0),
              hasPdf: Boolean(d.hasPdf),
              pdfChunksCount: Number(d.pdfChunksCount || 0),
              grade: typeof d.grade === 'number' ? d.grade : undefined,
              maxGrade: typeof d.maxGrade === 'number' ? d.maxGrade : undefined,
              teacherFeedback: typeof d.teacherFeedback === 'string' ? d.teacherFeedback : undefined,
              submittedAt: d.submittedAt,
              updatedAt: d.updatedAt,
            };
          }
        } catch {
          // Non-fatal: continue loading exam metadata
        }

        let snap;
        try {
          snap = await getDoc(doc(db, 'onlineExams', activeExamId));
        } catch (examReadErr: unknown) {
          const errCode =
            typeof examReadErr === 'object' && examReadErr !== null && 'code' in examReadErr
              ? String((examReadErr as { code?: unknown }).code)
              : '';
          if (errCode === 'permission-denied' && prefetchedSub) {
            if (cancelled) return;
            const fallbackExam: OnlineExam = {
              examId: activeExamId,
              supervisorId: '',
              supervisorName: 'الأستاذ المشرف',
              title: `الاختبار الإلكتروني (${activeExamId})`,
              level: '3am',
              status: 'closed',
              durationMinutes: 60,
              fileName: 'exam.pdf',
              fileType: 'pdf',
              totalChunks: 1,
              sections: prefetchedSub.answers.map((ans) => ({
                id: ans.sectionId,
                title: ans.sectionTitle,
              })),
              createdAt: prefetchedSub.submittedAt,
              updatedAt: prefetchedSub.updatedAt,
            };
            setSubmission(prefetchedSub);
            setPdfUploadFailed(!prefetchedSub.hasPdf);
            setHasStarted(false);
            setExam(fallbackExam);
            setCheckedExistingSubmission(true);
            setLoadingExam(false);
            return;
          }
          throw examReadErr;
        }

        if (cancelled) return;
        if (!snap.exists()) {
          setExam(null);
          setExamError('لم يتم العثور على اختبار بهذا الرمز. تحقق من الرمز وحاول مجدداً.');
          setLoadingExam(false);
          setCheckedExistingSubmission(true);
          return;
        }
        const data = snap.data();
        const loaded: OnlineExam = {
          examId: String(data.examId || snap.id),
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

        // Use prefetched submission or re-check using canonical loaded.examId
        let hasExistingSubmission = Boolean(prefetchedSub);
        if (prefetchedSub) {
          setSubmission(prefetchedSub);
          setPdfUploadFailed(!prefetchedSub.hasPdf);
          setHasStarted(false);
        } else {
          try {
            const existingSubSnap = await getDoc(
              doc(db, 'onlineExams', loaded.examId, 'submissions', user.uid)
            );
            if (!cancelled && existingSubSnap.exists()) {
              hasExistingSubmission = true;
              const d = existingSubSnap.data();
              const subObj: OnlineExamSubmission = {
                submissionId: String(d.submissionId || existingSubSnap.id),
                uid: String(d.uid || existingSubSnap.id),
                email: String(d.email || ''),
                examId: String(d.examId || loaded.examId),
                fullName: String(d.fullName || ''),
                className: String(d.className || ''),
                answers: Array.isArray(d.answers) ? d.answers : [],
                status: 'submitted',
                autoSubmitted: Boolean(d.autoSubmitted),
                timeSpentSeconds: Number(d.timeSpentSeconds || 0),
                hasPdf: Boolean(d.hasPdf),
                pdfChunksCount: Number(d.pdfChunksCount || 0),
                grade: typeof d.grade === 'number' ? d.grade : undefined,
                maxGrade: typeof d.maxGrade === 'number' ? d.maxGrade : undefined,
                teacherFeedback: typeof d.teacherFeedback === 'string' ? d.teacherFeedback : undefined,
                submittedAt: d.submittedAt,
                updatedAt: d.updatedAt,
              };
              setSubmission(subObj);
              setPdfUploadFailed(!subObj.hasPdf);
              setHasStarted(false);
            }
          } catch {
            // Live listener below will sync if needed; never block exam opening
          }
        }

        // Check authoritative server attempt start record when not yet submitted
        let parsedDraft: StoredExamDraft | null = null;
        try {
          const rawDraft = localStorage.getItem(getDraftKey(loaded.examId, user.uid));
          if (rawDraft) {
            parsedDraft = JSON.parse(rawDraft) as StoredExamDraft;
          }
        } catch {
          parsedDraft = null;
        }

        if (!hasExistingSubmission) {
          try {
            const attemptSnap = await getDoc(
              doc(db, 'onlineExams', loaded.examId, 'attempts', user.uid)
            );
            if (!cancelled && attemptSnap.exists()) {
              const attemptData = attemptSnap.data() as {
                fullName?: string;
                className?: string;
                startedAt?: unknown;
              };
              const serverStartMs = extractFirestoreMillis(
                attemptData.startedAt,
                getServerNowMs()
              );
              const hardDeadlineMs = (loaded.durationMinutes * 60 + 180) * 1000;

              setFullName(
                parsedDraft?.fullName || attemptData.fullName || user.displayName || ''
              );
              setClassName(parsedDraft?.className || attemptData.className || '');
              setAnswersBySection(parsedDraft?.answersBySection || {});
              setStartedAtMs(serverStartMs);

              if (getServerNowMs() - serverStartMs > hardDeadlineMs) {
                setTimeExpiredUnSubmitted(true);
                setHasStarted(false);
              } else {
                setTimeExpiredUnSubmitted(false);
                setHasStarted(true);
              }
            } else if (!cancelled && parsedDraft) {
              if (parsedDraft.fullName) setFullName(parsedDraft.fullName);
              if (parsedDraft.className) setClassName(parsedDraft.className);
              if (parsedDraft.answersBySection) setAnswersBySection(parsedDraft.answersBySection);
            }
          } catch {
            if (!cancelled && parsedDraft) {
              if (parsedDraft.fullName) setFullName(parsedDraft.fullName);
              if (parsedDraft.className) setClassName(parsedDraft.className);
              if (parsedDraft.answersBySection) setAnswersBySection(parsedDraft.answersBySection);
            }
          }
        }

        if (cancelled) return;
        setExam(loaded);
        setCheckedExistingSubmission(true);
        setLoadingExam(false);

        // Fetch document chunks in background only if exam is open or student hasn't submitted yet
        if (!hasExistingSubmission && loaded.status === 'open') {
          setLoadingDoc(true);
          setDocError('');
          try {
            const payload = await fetchExamPayload(loaded.examId, loaded.totalChunks);
            if (!cancelled) {
              setDocPayload(payload);
            }
          } catch (docErr) {
            if (!cancelled) {
              setDocError(
                docErr instanceof Error ? docErr.message : 'تعذر تحميل ملف موضوع الاختبار.'
              );
            }
          } finally {
            if (!cancelled) setLoadingDoc(false);
          }
        }
      } catch (err: unknown) {
        if (!cancelled) {
          console.error('[OnlineExamStudent] Load exam error:', err);
          const code =
            typeof err === 'object' && err !== null && 'code' in err
              ? String((err as { code?: unknown }).code)
              : '';
          if (code === 'permission-denied') {
            setExamError(
              'لا توجد صلاحية لقراءة هذا الاختبار بحسابك الحالي. تأكد من تسجيل الدخول بحساب Google مفعّل وأعد المحاولة.'
            );
          } else {
            setExamError('تعذر الاتصال بالاختبار، تحقق من الإنترنت ثم اضغط إعادة المحاولة.');
          }
          setLoadingExam(false);
          setCheckedExistingSubmission(true);
        }
      }
    };

    loadExam();

    return () => {
      cancelled = true;
    };
  }, [activeExamId, authReady, user?.uid, user?.emailVerified, reloadNonce]);

  // Listen to own submission doc in background (so grades & feedback update live)
  useEffect(() => {
    if (!exam || !user || !user.emailVerified) return;

    const unsubSub = onSnapshot(
      doc(db, 'onlineExams', exam.examId, 'submissions', user.uid),
      (snap) => {
        if (snap.exists()) {
          const d = snap.data();
          setSubmission({
            submissionId: String(d.submissionId || snap.id),
            uid: String(d.uid || snap.id),
            email: String(d.email || ''),
            examId: String(d.examId || exam.examId),
            fullName: String(d.fullName || ''),
            className: String(d.className || ''),
            answers: Array.isArray(d.answers) ? d.answers : [],
            status: 'submitted',
            autoSubmitted: Boolean(d.autoSubmitted),
            timeSpentSeconds: Number(d.timeSpentSeconds || 0),
            hasPdf: Boolean(d.hasPdf),
            pdfChunksCount: Number(d.pdfChunksCount || 0),
            grade: typeof d.grade === 'number' ? d.grade : undefined,
            maxGrade: typeof d.maxGrade === 'number' ? d.maxGrade : undefined,
            teacherFeedback: typeof d.teacherFeedback === 'string' ? d.teacherFeedback : undefined,
            submittedAt: d.submittedAt,
            updatedAt: d.updatedAt,
          });
          setHasStarted(false);
        } else {
          setSubmission(null);
        }
        setCheckedExistingSubmission(true);
      },
      () => {
        setCheckedExistingSubmission(true);
      }
    );

    return () => unsubSub();
  }, [exam?.examId, user?.uid, user?.emailVerified]);

  // Persist draft automatically while active
  useEffect(() => {
    if (!hasStarted || !exam || !user || submission) return;
    try {
      const draft: StoredExamDraft = {
        startedAtMs,
        fullName,
        className,
        answersBySection,
        updatedAtMs: Date.now(),
      };
      localStorage.setItem(getDraftKey(exam.examId, user.uid), JSON.stringify(draft));
      const now = new Date();
      setLastSavedLabel(
        `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`
      );
    } catch {
      // ignore quota errors
    }
  }, [answersBySection, fullName, className, startedAtMs, hasStarted, exam?.examId, user?.uid, submission]);

  const handleSubmitExam = useCallback(
    async (autoSubmitted: boolean) => {
      if (!exam || !user || !user.email || submitOnceRef.current) return;
      submitOnceRef.current = true;
      setShowSubmitConfirm(false);
      setIsSubmitting(true);
      setSubmitStepText(
        autoSubmitted
          ? 'انتهى الوقت! جاري حفظ إجاباتك وإرسالها إلى المشرف...'
          : 'جاري حفظ النسخة الإلكترونية من إجاباتك...'
      );

      try {
        const currentAnswersMap = latestAnswersRef.current;
        const cleanFullName = (
          latestFullNameRef.current ||
          user.displayName ||
          user.email.split('@')[0] ||
          'تلميذ'
        )
          .trim()
          .slice(0, 80);
        const safeFullName = cleanFullName.length >= 2 ? cleanFullName : `${cleanFullName}..`;
        const safeClassName = (latestClassNameRef.current || GRADE_LEVEL_LABELS[exam.level])
          .trim()
          .slice(0, 60);

        const elapsedSec = Math.min(
          86400,
          Math.max(
            0,
            Math.round((getServerNowMs() - (latestStartedAtRef.current || getServerNowMs())) / 1000)
          )
        );

        const structuredAnswersRaw: OnlineExamAnswer[] = exam.sections.map((sec) => {
          const sanitized = sanitizeExamHtml(currentAnswersMap[sec.id] || '');
          return {
            sectionId: sec.id,
            sectionTitle: sec.title,
            html: sanitized,
            plainText: extractPlainTextFromHtml(sanitized).slice(0, 8000),
          };
        });

        // Enforce hard < 900 KB Firestore payload cap via automatic drawing recompression
        const compressedResult = await compressExamAnswersToFitBudget(structuredAnswersRaw);
        if (!compressedResult.fitted) {
          const sizeKb = Math.round(compressedResult.byteLength / 1024);
          const errText = `حجم الإجابات والرسوم (${sizeKb} KB) يتجاوز الحد الأقصى المسموح (900 KB). يرجى تقليل أو حذف بعض الرسوم ثم إعادة التسليم فوراً.`;
          setPayloadSizeError(errText);
          submitOnceRef.current = false;
          onNotify(errText, 'error');
          return;
        }
        setPayloadSizeError('');
        const structuredAnswers = compressedResult.answers;

        // Step 1: Save electronic submission first so student answers are guaranteed safe
        const submissionRef = doc(db, 'onlineExams', exam.examId, 'submissions', user.uid);
        await setDoc(submissionRef, {
          submissionId: user.uid,
          uid: user.uid,
          email: user.email,
          examId: exam.examId,
          fullName: safeFullName,
          className: safeClassName,
          answers: structuredAnswers,
          status: 'submitted',
          autoSubmitted,
          timeSpentSeconds: elapsedSec,
          hasPdf: false,
          pdfChunksCount: 0,
          submittedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        // Step 2: Generate real A4 PDF and upload chunks directly to supervisor
        setSubmitStepText('جاري توليد نسخة PDF لورقة إجابتك وإرسالها إلى المشرف...');
        let pdfUploadSucceeded = false;
        try {
          const pdfBlob = await generateSubmissionPdfBlob({
            exam,
            submission: {
              fullName: safeFullName,
              className: safeClassName,
              email: user.email,
              answers: structuredAnswers,
              autoSubmitted,
              timeSpentSeconds: elapsedSec,
            },
          });

          const chunksCount = await uploadSubmissionPdfChunks(exam.examId, user.uid, pdfBlob);
          await updateDoc(submissionRef, {
            hasPdf: true,
            pdfChunksCount: chunksCount,
            updatedAt: serverTimestamp(),
          });
          pdfUploadSucceeded = true;
          setPdfUploadFailed(false);
        } catch (pdfErr) {
          console.warn('[OnlineExamStudent] PDF chunk upload failed (electronic saved):', pdfErr);
          pdfUploadSucceeded = false;
          setPdfUploadFailed(true);
        }

        // Clear local draft
        try {
          localStorage.removeItem(getDraftKey(exam.examId, user.uid));
        } catch {
          // ignore
        }

        setHasStarted(false);
        if (pdfUploadSucceeded) {
          onNotify(
            autoSubmitted
              ? 'انتهى الوقت وتم إرسال إجابتك تلقائياً إلى المشرف (إلكترونياً وبصيغة PDF).'
              : 'تم تسليم ورقة إجابتك بنجاح إلى المشرف (إلكترونياً وبصيغة PDF)!'
          );
        } else {
          onNotify(
            'تم حفظ إجاباتك إلكترونياً، لكن تعذر رفع نسخة PDF إلى المشرف. اضغط «إعادة محاولة رفع PDF» أدناه.',
            'error'
          );
        }
      } catch (err) {
        console.error('[OnlineExamStudent] Submit error:', err);
        submitOnceRef.current = false;
        const msg =
          err instanceof Error && err.message.includes('permission')
            ? 'تعذر الإرسال: قد يكون المشرف أغلق الاختبار.'
            : 'حدث خطأ أثناء إرسال الإجابات. حاول مجدداً فوراً.';
        onNotify(msg, 'error');
      } finally {
        setIsSubmitting(false);
        setSubmitStepText('');
      }
    },
    [exam, user, onNotify]
  );

  // Live countdown timer loop
  useEffect(() => {
    if (!hasStarted || !exam || submission || startedAtMs <= 0) return;

    const totalSec = Math.max(60, exam.durationMinutes * 60);
    const computeRemaining = () => {
      const elapsed = Math.max(0, Math.floor((getServerNowMs() - startedAtMs) / 1000));
      return Math.max(0, totalSec - elapsed);
    };

    const initial = computeRemaining();
    setRemainingSeconds(initial);
    if (initial <= 0) {
      handleSubmitExam(true);
      return;
    }

    const interval = setInterval(() => {
      const left = computeRemaining();
      setRemainingSeconds(left);
      if (left <= 0) {
        clearInterval(interval);
        handleSubmitExam(true);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [hasStarted, exam?.examId, exam?.durationMinutes, startedAtMs, submission, handleSubmitExam]);

  const handleBeginExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!exam || !user || !user.email || isStartingExam) return;
    if (exam.status !== 'open') {
      onNotify('هذا الاختبار مغلق حالياً من طرف المشرف.', 'error');
      return;
    }
    const cleanFull = fullName.trim().slice(0, 80);
    const cleanClass = className.trim().slice(0, 60);
    if (cleanFull.length < 2) {
      onNotify('يرجى كتابة الاسم واللقب الكامل قبل بدء الاختبار.', 'error');
      return;
    }
    if (!cleanClass) {
      onNotify('يرجى كتابة اسم القسم (مثال: 3م1).', 'error');
      return;
    }

    setIsStartingExam(true);
    submitOnceRef.current = false;
    try {
      await syncServerClockOffset();

      // Re-fetch authoritative exam doc so durationMinutes & status match Firestore rules
      const freshExamSnap = await getDoc(doc(db, 'onlineExams', exam.examId));
      if (!freshExamSnap.exists()) {
        onNotify('لم يعد هذا الاختبار متاحاً.', 'error');
        return;
      }
      const freshData = freshExamSnap.data();
      const freshStatus: 'open' | 'closed' = freshData.status === 'closed' ? 'closed' : 'open';
      const freshDurationMinutes = Number(freshData.durationMinutes || exam.durationMinutes || 60);
      setExam((prev) =>
        prev
          ? {
              ...prev,
              status: freshStatus,
              durationMinutes: freshDurationMinutes,
              title: String(freshData.title || prev.title),
              sections: Array.isArray(freshData.sections)
                ? (freshData.sections as OnlineExamSection[])
                : prev.sections,
            }
          : prev
      );
      if (freshStatus !== 'open') {
        onNotify('هذا الاختبار مغلق حالياً من طرف المشرف.', 'error');
        return;
      }

      const attemptRef = doc(db, 'onlineExams', exam.examId, 'attempts', user.uid);
      let resolvedStartMs = getServerNowMs();

      const existingAttempt = await getDoc(attemptRef);
      if (existingAttempt.exists()) {
        resolvedStartMs = extractFirestoreMillis(
          existingAttempt.data()?.startedAt,
          getServerNowMs()
        );
      } else {
        await setDoc(attemptRef, {
          attemptId: user.uid,
          uid: user.uid,
          email: user.email,
          examId: exam.examId,
          fullName: cleanFull,
          className: cleanClass,
          durationMinutes: freshDurationMinutes,
          startedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        const createdAttempt = await getDoc(attemptRef).catch(() => null);
        if (createdAttempt && createdAttempt.exists()) {
          resolvedStartMs = extractFirestoreMillis(
            createdAttempt.data()?.startedAt,
            getServerNowMs()
          );
        }
      }

      const hardDeadlineMs = (freshDurationMinutes * 60 + 180) * 1000;
      if (getServerNowMs() - resolvedStartMs > hardDeadlineMs) {
        setTimeExpiredUnSubmitted(true);
        setHasStarted(false);
        onNotify('انتهت المهلة القانونية لمحاولتك السابقة في هذا الاختبار.', 'error');
        return;
      }

      setStartedAtMs(resolvedStartMs);
      setRemainingSeconds(
        Math.max(
          0,
          freshDurationMinutes * 60 - Math.max(0, Math.floor((getServerNowMs() - resolvedStartMs) / 1000))
        )
      );
      setTimeExpiredUnSubmitted(false);
      setHasStarted(true);
    } catch (err) {
      console.error('[OnlineExamStudent] Failed to record server attempt:', err);
      onNotify('تعذر توثيق وقت بدء الاختبار على الخادم. يرجى المحاولة مجدداً.', 'error');
    } finally {
      setIsStartingExam(false);
    }
  };

  const handleRetryPdfUpload = async () => {
    if (!exam || !submission || !user || isRetryingPdfUpload) return;
    if (exam.status !== 'open') {
      onNotify(
        'الاختبار مغلق حالياً ولا يمكن رفع PDF جديد للسحابة، لكن نسختك الإلكترونية محفوظة لدى الأستاذ ويمكنك تحميل PDF على جهازك.',
        'error'
      );
      return;
    }
    setIsRetryingPdfUpload(true);
    try {
      const pdfBlob = await generateSubmissionPdfBlob({ exam, submission });
      const chunksCount = await uploadSubmissionPdfChunks(exam.examId, user.uid, pdfBlob);
      await updateDoc(doc(db, 'onlineExams', exam.examId, 'submissions', user.uid), {
        hasPdf: true,
        pdfChunksCount: chunksCount,
        updatedAt: serverTimestamp(),
      });
      setPdfUploadFailed(false);
      onNotify('تم توليد ورفع نسخة PDF إلى المشرف بنجاح!');
    } catch (err) {
      console.warn('[OnlineExamStudent] Retry PDF upload failed:', err);
      setPdfUploadFailed(true);
      onNotify('فشلت إعادة محاولة رفع PDF. تحقق من الاتصال ثم حاول مجدداً.', 'error');
    } finally {
      setIsRetryingPdfUpload(false);
    }
  };

  const handleDownloadOwnPdf = async () => {
    if (!exam || !submission) return;
    setIsDownloadingOwnPdf(true);
    try {
      const safeName = `ورقة_إجابة_${submission.fullName}_${exam.examId}`
        .replace(/[^\u0600-\u06FFa-zA-Z0-9_-]+/g, '_')
        .slice(0, 80);

      // If graded, generate fresh PDF including grade & teacher feedback; otherwise use stored PDF if present
      if (typeof submission.grade !== 'number' && submission.hasPdf && submission.pdfChunksCount > 0) {
        const stored = await fetchSubmissionPdfBlob(
          exam.examId,
          submission.submissionId,
          submission.pdfChunksCount
        );
        if (stored) {
          downloadBlobAsFile(stored, `${safeName}.pdf`);
          onNotify('تم تحميل نسخة PDF لورقة إجابتك.');
          return;
        }
      }

      const blob = await generateSubmissionPdfBlob({ exam, submission });
      downloadBlobAsFile(blob, `${safeName}.pdf`);
      onNotify('تم توليد وتحميل نسخة PDF لورقة إجابتك.');
    } catch {
      onNotify('تعذر تحميل ملف PDF، حاول مجدداً.', 'error');
    } finally {
      setIsDownloadingOwnPdf(false);
    }
  };

  const answeredCount = useMemo(() => {
    if (!exam) return 0;
    return exam.sections.filter((sec) => {
      const html = answersBySection[sec.id] || '';
      const plain = extractPlainTextFromHtml(html);
      return plain.length > 0 || html.includes('<img') || html.includes('<svg') || html.includes('<table');
    }).length;
  }, [exam, answersBySection]);

  const totalAnswersBytes = useMemo(() => {
    const totalCharsBytes = Object.values(answersBySection).reduce<number>(
      (sum, v) => sum + (typeof v === 'string' ? getUtf8ByteLength(v) : 0),
      0
    );
    return totalCharsBytes + 4096;
  }, [answersBySection]);

  const totalAnswersSizeKb = Math.round(totalAnswersBytes / 1024);

  useEffect(() => {
    if (!hasStarted || submission) return;
    if (totalAnswersBytes >= HARD_MAX_SUBMISSION_BYTES) {
      if (!warnedPayloadRef.current) {
        warnedPayloadRef.current = true;
        onNotify(
          `تنبيه: حجم الإجابات والرسوم (${totalAnswersSizeKb} KB) بلغ الحد الأقصى (900 KB). سيتم ضغط الرسوم تلقائياً عند التسليم، أو خفّف الرسوم قبل انتهاء الوقت.`,
          'error'
        );
      }
    } else {
      warnedPayloadRef.current = false;
      setPayloadSizeError('');
    }
  }, [hasStarted, submission, totalAnswersBytes, totalAnswersSizeKb, onNotify]);

  // 1. Auth Loading
  if (!authReady) {
    return (
      <div className="h-full flex items-center justify-center">
        <Loader2 className="animate-spin text-[#3949AB] dark:text-[#A4B7FF]" size={36} />
      </div>
    );
  }

  // 2. Enter Exam Code Step
  if (!activeExamId) {
    return (
      <div className="h-full flex items-center justify-center p-4">
        <Card className="max-w-md w-full space-y-5 p-6 text-center">
          <div className="w-16 h-16 rounded-2xl bg-[#E8EAF6] dark:bg-[#252E52] text-[#3949AB] dark:text-[#A4B7FF] flex items-center justify-center mx-auto">
            <FileText size={32} />
          </div>
          <div>
            <h2 className="text-xl font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
              الدخول إلى الاختبار الأونلاين
            </h2>
            <p className="text-xs sm:text-sm text-[#444746] dark:text-[#B6C0D2] mt-1 font-medium">
              أدخل رمز الاختبار الذي قدّمه لك الأستاذ لفتح الموضوع وورقة الإجابة
            </p>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const clean = normalizeExamCodeInput(examCodeInput);
              if (clean.length < 4) {
                onNotify('يرجى إدخال رمز اختبار صالح (4 أحرف على الأقل).', 'error');
                return;
              }
              setActiveExamId(clean);
            }}
            className="space-y-3"
          >
            <input
              type="text"
              dir="ltr"
              value={examCodeInput}
              onChange={(e) => setExamCodeInput(e.target.value.toUpperCase())}
              placeholder="مثال: EX7K4M9P"
              className="w-full px-4 py-3 rounded-2xl bg-[#F8FAFD] dark:bg-[#131924] border border-[#C4C7C5] dark:border-[#39445C] focus:border-[#3949AB] dark:focus:border-[#8FA4FF] text-center font-mono text-lg font-black tracking-[0.2em] uppercase text-[#1F1F1F] dark:text-[#E6EAF2] outline-none"
            />
            <Button type="submit" fullWidth icon={ArrowLeft}>
              فتح الاختبار
            </Button>
          </form>
          {onBackHome && (
            <Button variant="ghost" size="sm" icon={Home} onClick={onBackHome}>
              العودة للرئيسية
            </Button>
          )}
        </Card>
      </div>
    );
  }

  const handleStudentGoogleSignIn = async () => {
    setIsSigningIn(true);
    setAuthErrorNote('');
    try {
      await signInStudentWithGoogle();
      onNotify('تم تسجيل الدخول بحساب Google بنجاح.');
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/popup-blocked') {
        const msg =
          'المتصفح منع نافذة تسجيل الدخول. انسخ الرابط وافتحه في متصفح Chrome أو Safari واسمح بالنوافذ المنبثقة.';
        setAuthErrorNote(msg);
        onNotify(msg, 'error');
      } else if (code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : '';
        const msg = `هذا النطاق (${host}) غير مضاف في النطاقات المصرّح بها لتسجيل دخول Google.`;
        setAuthErrorNote(msg);
        onNotify(msg, 'error');
      } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        onNotify('تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية.', 'error');
      } else {
        const msg =
          'تعذر إتمام تسجيل الدخول هنا. إذا فتحت الرابط داخل واتساب أو تطبيق مسح QR، انسخ الرابط وافتحه في Chrome أو Safari.';
        setAuthErrorNote(msg);
        onNotify(msg, 'error');
      }
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleCopyCurrentExamLink = async () => {
    if (typeof window === 'undefined') return;
    try {
      await navigator.clipboard.writeText(window.location.href);
      onNotify('تم نسخ رابط الاختبار! الصقه الآن في متصفح Chrome أو Safari.');
    } catch {
      onNotify('انسخ الرابط من شريط العنوان أعلى المتصفح وافتحه في Chrome أو Safari.', 'error');
    }
  };

  // 3. Student Google Sign-In Gate
  if (!user || !user.emailVerified) {
    return (
      <div className="h-full flex items-center justify-center p-4 overflow-y-auto">
        <Card className="max-w-md w-full space-y-4 p-6 text-center">
          <div className="w-16 h-16 rounded-2xl bg-[#E8EAF6] dark:bg-[#252E52] text-[#3949AB] dark:text-[#A4B7FF] flex items-center justify-center mx-auto">
            <ShieldCheck size={32} />
          </div>
          <div>
            <Badge color="indigo">رمز الاختبار: {activeExamId}</Badge>
            <h2 className="text-xl font-black text-[#1F1F1F] dark:text-[#E6EAF2] mt-2">
              تسجيل دخول التلميذ
            </h2>
            <p className="text-xs sm:text-sm text-[#444746] dark:text-[#B6C0D2] mt-1 font-medium leading-relaxed">
              سجّل الدخول بحساب Google لتوثيق ورقة إجابتك وإرسالها باسمك إلى الأستاذ المشرف
              (إلكترونياً وبصيغة PDF).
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

          {(isEmbeddedWebView || authErrorNote) && (
            <div className="p-3 rounded-2xl bg-[#FFF3E0] dark:bg-[#332412] border border-[#FFCC80] dark:border-[#66461E] text-[#5D2900] dark:text-[#FFCC80] text-xs font-bold space-y-2 text-right">
              <div className="flex items-start gap-2">
                <AlertTriangle size={16} className="text-[#E65100] dark:text-[#FFB74D] shrink-0 mt-0.5" />
                <span>
                  {authErrorNote ||
                    'يبدو أنك فتحت الرابط داخل متصفح تطبيق مراسلة؛ تسجيل الدخول بحساب Google يعمل بسلاسة أكبر عند فتح الرابط في متصفح Chrome أو Safari.'}
                </span>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                fullWidth
                icon={Copy}
                onClick={handleCopyCurrentExamLink}
              >
                نسخ رابط الاختبار لفتحه في Chrome / Safari
              </Button>
            </div>
          )}

          <Button
            fullWidth
            icon={isSigningIn ? Loader2 : LogIn}
            disabled={isSigningIn}
            onClick={handleStudentGoogleSignIn}
          >
            {isSigningIn ? 'جاري فتح نافذة Google...' : 'تسجيل الدخول بحساب Google'}
          </Button>
          <div className="flex items-center justify-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setActiveExamId('');
                setExamError('');
              }}
            >
              تغيير الرمز
            </Button>
            {onBackHome && (
              <Button variant="ghost" size="sm" icon={Home} onClick={onBackHome}>
                العودة
              </Button>
            )}
          </div>
        </Card>
      </div>
    );
  }

  // 4. Loading Exam or Error
  if (loadingExam || !checkedExistingSubmission) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-3">
        <Loader2 className="animate-spin text-[#3949AB] dark:text-[#A4B7FF]" size={36} />
        <p className="text-sm font-bold text-[#444746] dark:text-[#B6C0D2]">
          جاري تحميل بيانات الاختبار ({activeExamId})...
        </p>
      </div>
    );
  }

  if (examError || !exam) {
    return (
      <div className="h-full flex items-center justify-center p-4">
        <Card className="max-w-md w-full text-center space-y-4 p-6">
          <AlertTriangle size={40} className="text-[#BA1A1A] dark:text-[#FF8A80] mx-auto" />
          <div className="space-y-1">
            <Badge color="indigo">الرمز: {activeExamId}</Badge>
            <h3 className="text-base sm:text-lg font-black text-[#1F1F1F] dark:text-[#E6EAF2] mt-2">
              {examError || 'الاختبار غير متاح'}
            </h3>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <Button
              icon={RefreshCw}
              onClick={() => {
                setExamError('');
                setReloadNonce((n) => n + 1);
              }}
            >
              إعادة المحاولة
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setActiveExamId('');
                setExamError('');
              }}
            >
              إدخال رمز آخر
            </Button>
            {onBackToTeacher && (
              <Button variant="tonal" onClick={onBackToTeacher}>
                عودة للوحة المشرف
              </Button>
            )}
          </div>
        </Card>
      </div>
    );
  }

  // 5. Already Submitted Confirmation + Electronic Summary + PDF Download + Grade
  if (submission) {
    return (
      <div className="h-full min-h-0 overflow-y-auto custom-scroll p-2 sm:p-4">
        <div className="max-w-3xl mx-auto space-y-4">
          <Card className="p-6 text-center space-y-4">
            <div className="w-16 h-16 rounded-full bg-[#E6F4EA] dark:bg-[#0F2E24] text-[#006C4C] dark:text-[#86EFAC] flex items-center justify-center mx-auto">
              <CheckCircle2 size={36} />
            </div>
            <div>
              <h2 className="text-xl sm:text-2xl font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                تم استلام ورقة إجابتك بنجاح!
              </h2>
              <p className="text-sm font-semibold text-[#444746] dark:text-[#B6C0D2] mt-1">
                {exam.title} · {GRADE_LEVEL_LABELS[exam.level]}
              </p>
              <p
                className={`text-xs font-bold mt-1 ${
                  submission.hasPdf
                    ? 'text-[#006C4C] dark:text-[#6EE7B7]'
                    : 'text-[#B45309] dark:text-[#FBBF24]'
                }`}
              >
                {submission.hasPdf
                  ? submission.autoSubmitted
                    ? 'تم الإرسال تلقائياً عند انتهاء المؤقت (نسخة إلكترونية + PDF)'
                    : 'تم الإرسال بنجاح إلى الأستاذ المشرف (نسخة إلكترونية + PDF)'
                  : 'تم حفظ إجاباتك إلكترونياً لدى الأستاذ المشرف، لكن لم يكتمل رفع نسخة PDF السحابية بعد.'}
              </p>
            </div>

            {(!submission.hasPdf || pdfUploadFailed) && (
              <div className="p-3.5 rounded-2xl bg-[#FFF3E0] dark:bg-[#332412] border border-[#FFCC80] dark:border-[#66461E] text-[#7A3800] dark:text-[#FFCC80] max-w-md mx-auto space-y-2.5 text-center">
                <div className="flex items-center justify-center gap-1.5 text-xs font-black">
                  <AlertTriangle size={16} className="shrink-0" />
                  <span>تعذر إتمام رفع نسخة PDF إلى خادم الاختبار</span>
                </div>
                <p className="text-[11px] font-semibold">
                  إجاباتك الإلكترونية محفوظة بالكامل لدى الأستاذ، ويمكنك إعادة محاولة رفع PDF الآن.
                </p>
                <Button
                  size="sm"
                  variant="secondary"
                  icon={isRetryingPdfUpload ? Loader2 : RefreshCw}
                  disabled={isRetryingPdfUpload}
                  onClick={handleRetryPdfUpload}
                >
                  {isRetryingPdfUpload ? 'جاري رفع PDF...' : 'إعادة محاولة رفع PDF'}
                </Button>
              </div>
            )}

            {typeof submission.grade === 'number' ? (
              <div className="p-4 rounded-2xl bg-[#E6F4EA] dark:bg-[#0F2E24] border border-[#A8DAB5] dark:border-[#1E5641] text-[#00553B] dark:text-[#86EFAC] max-w-md mx-auto">
                <div className="flex items-center justify-center gap-2 text-lg font-black tabular-nums">
                  <Award size={22} />
                  <span>
                    علامتك: {submission.grade} / {submission.maxGrade || 20}
                  </span>
                </div>
                {submission.teacherFeedback && (
                  <p className="text-xs sm:text-sm font-bold mt-2">
                    ملاحظة الأستاذ: {submission.teacherFeedback}
                  </p>
                )}
              </div>
            ) : (
              <div className="p-3 rounded-2xl bg-[#EEF2FA] dark:bg-[#1E2534] text-xs font-bold text-[#444746] dark:text-[#B6C0D2] max-w-md mx-auto">
                ورقتك وصلت إلى المشرف وهي في انتظار التصحيح. ستظهر علامتك هنا تلقائياً فور رصدها.
              </div>
            )}

            <div className="flex flex-wrap justify-center gap-2.5 pt-2">
              <Button
                icon={isDownloadingOwnPdf ? Loader2 : Download}
                disabled={isDownloadingOwnPdf}
                onClick={handleDownloadOwnPdf}
              >
                {isDownloadingOwnPdf ? 'جاري التحميل...' : 'تحميل نسختي PDF'}
              </Button>
              {isTeacherPreview && onBackToTeacher && (
                <Button variant="tonal" onClick={onBackToTeacher}>
                  العودة للوحة المشرف
                </Button>
              )}
              {onBackHome && !isTeacherPreview && (
                <Button variant="secondary" icon={Home} onClick={onBackHome}>
                  الرئيسية
                </Button>
              )}
            </div>
          </Card>

          {/* Submitted Answers Read-Only Preview */}
          <Card className="p-4 space-y-3">
            <h3 className="text-sm font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
              ملخص إجاباتك المرسلة ({submission.fullName} — {submission.className})
            </h3>
            <div className="space-y-3">
              {submission.answers.map((ans, idx) => (
                <div
                  key={`${ans.sectionId}-${idx}`}
                  className="rounded-2xl bg-white border border-[#DADCE0] overflow-hidden"
                >
                  <div className="px-3.5 py-2 bg-[#F1F5F9] border-b border-[#CBD5E1] text-xs sm:text-sm font-black text-[#0F172A]">
                    {idx + 1}. {ans.sectionTitle}
                  </div>
                  <div className="p-3.5 text-sm text-[#111827] leading-relaxed [&_table]:w-full [&_table]:border-collapse [&_th]:border [&_th]:border-slate-500 [&_th]:bg-slate-100 [&_th]:p-1.5 [&_td]:border [&_td]:border-slate-400 [&_td]:p-1.5 [&_img]:max-w-full [&_img]:rounded-lg">
                    {sanitizeExamHtml(ans.html || '').trim() ? (
                      <div dangerouslySetInnerHTML={{ __html: sanitizeExamHtml(ans.html || '') }} />
                    ) : (
                      <span className="text-xs italic text-slate-400">بدون إجابة</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    );
  }

  // 6. Exam Intro & Student Registration Form (before timer starts)
  if (!hasStarted) {
    return (
      <div className="h-full min-h-0 overflow-y-auto custom-scroll flex items-center justify-center p-4">
        <Card className="max-w-xl w-full p-6 space-y-5">
          {isTeacherPreview && onBackToTeacher && (
            <div className="flex items-center justify-between p-2.5 rounded-xl bg-[#FFF3E0] dark:bg-[#332412] border border-[#FFCC80] dark:border-[#66461E] text-xs font-bold text-[#7A3800] dark:text-[#FFCC80]">
              <span>وضع المعاينة كـتلميذ</span>
              <button type="button" onClick={onBackToTeacher} className="underline">
                العودة للوحة المشرف
              </button>
            </div>
          )}

          <div className="text-center space-y-2">
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Badge color="indigo">{GRADE_LEVEL_LABELS[exam.level]}</Badge>
              <Badge color={exam.status === 'open' ? 'green' : 'red'}>
                {exam.status === 'open' ? 'الاختبار مفتوح' : 'الاختبار مغلق'}
              </Badge>
              <Badge color="amber">
                <Clock size={12} /> المدة: {exam.durationMinutes} دقيقة
              </Badge>
            </div>
            <h2 className="text-xl sm:text-2xl font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
              {exam.title}
            </h2>
            <p className="text-xs font-semibold text-[#747775] dark:text-[#8F99AD]">
              الأستاذ المشرف: {exam.supervisorName} · ملف الموضوع: {exam.fileName}
            </p>
          </div>

          <div className="p-3.5 rounded-2xl bg-[#F8FAFD] dark:bg-[#131924] border border-[#E0E2EC] dark:border-[#2C3548] space-y-2">
            <p className="text-xs font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
              أقسام وفراغات الإجابة في هذا الاختبار ({exam.sections.length}):
            </p>
            <div className="flex flex-wrap gap-1.5">
              {exam.sections.map((s, idx) => (
                <span
                  key={s.id}
                  className="px-2.5 py-1 rounded-xl bg-white dark:bg-[#171D29] border border-[#DADCE0] dark:border-[#39445C] text-xs font-bold text-[#1F1F1F] dark:text-[#E6EAF2]"
                >
                  {idx + 1}. {s.title}
                  {s.maxPoints ? ` (${s.maxPoints} ن)` : ''}
                </span>
              ))}
            </div>
          </div>

          {timeExpiredUnSubmitted ? (
            <div className="p-4 rounded-2xl bg-[#FFDAD6] dark:bg-[#3B171B] text-[#93000A] dark:text-[#FFB4AB] text-center space-y-3">
              <Clock size={24} className="mx-auto" />
              <p className="text-sm font-black">
                انتهت المدة المحددة لهذا الاختبار ({exam.durationMinutes} دقيقة) منذ بدء محاولتك على الخادم، ولم يعد بالإمكان إعادة تشغيل المؤقت.
              </p>
              {isTeacherPreview && user && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={async () => {
                    try {
                      await deleteDoc(doc(db, 'onlineExams', exam.examId, 'attempts', user.uid));
                      try {
                        localStorage.removeItem(getDraftKey(exam.examId, user.uid));
                      } catch {
                        // ignore
                      }
                      setTimeExpiredUnSubmitted(false);
                      setStartedAtMs(0);
                      onNotify('تمت إعادة ضبط محاولة المعاينة بنجاح.');
                    } catch {
                      onNotify('تعذر إعادة ضبط المعاينة.', 'error');
                    }
                  }}
                >
                  إعادة ضبط معاينة الأستاذ
                </Button>
              )}
            </div>
          ) : exam.status !== 'open' ? (
            <div className="p-4 rounded-2xl bg-[#FFDAD6] dark:bg-[#3B171B] text-[#93000A] dark:text-[#FFB4AB] text-center space-y-2">
              <Lock size={24} className="mx-auto" />
              <p className="text-sm font-black">هذا الاختبار مغلق حالياً ولا يقبل إجابات جديدة.</p>
            </div>
          ) : (
            <form onSubmit={handleBeginExam} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#444746] dark:text-[#B6C0D2] mb-1">
                    الاسم واللقب الكامل
                  </label>
                  <Input
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="اكتب اسمك ولقبك..."
                    maxLength={80}
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#444746] dark:text-[#B6C0D2] mb-1">
                    القسم
                  </label>
                  <Input
                    value={className}
                    onChange={(e) => setClassName(e.target.value)}
                    placeholder="مثال: 3م1"
                    maxLength={60}
                    required
                  />
                </div>
              </div>

              <div className="p-3 rounded-xl bg-[#E8EAF6]/70 dark:bg-[#252E52]/60 text-xs font-bold text-[#1A237E] dark:text-[#DCE2FF] leading-relaxed">
                عند الضغط على «بدء الاختبار الآن» يُوثَّق وقت البداية على الخادم ({exam.durationMinutes} دقيقة)،
                وعند انتهاء الوقت يتم حفظ جميع إجاباتك وإرسالها تلقائياً إلى المشرف إلكترونياً وبصيغة PDF.
              </div>

              <Button
                type="submit"
                fullWidth
                icon={isStartingExam ? Loader2 : PenTool}
                disabled={isStartingExam}
              >
                {isStartingExam ? 'جاري بدء وتوثيق المحاولة...' : 'بدء الاختبار الآن'}
              </Button>
            </form>
          )}
        </Card>
      </div>
    );
  }

  // 7. Active Timed Exam Workspace (Split View: Exam PDF/Word + Per-Exercise Rich Science Editor)
  const totalExamSeconds = Math.max(60, exam.durationMinutes * 60);
  const progressPct = Math.max(0, Math.min(100, (remainingSeconds / totalExamSeconds) * 100));
  const isCriticalTime = remainingSeconds <= 60;
  const isWarningTime = remainingSeconds > 60 && remainingSeconds <= 300;
  const currentSection = exam.sections[activeSectionIndex] || exam.sections[0];

  return (
    <div className="h-full min-h-0 flex flex-col gap-2.5 relative">
      <TimeUrgencyGlow
        level={
          remainingSeconds <= 0
            ? 'none'
            : isCriticalTime
            ? remainingSeconds <= 20
              ? 'final'
              : 'critical'
            : isWarningTime
            ? 'warning'
            : 'none'
        }
      />
      {/* Sticky Exam Timer & Submit Bar */}
      <div className="shrink-0 bg-white dark:bg-[#171D29] rounded-[20px] border border-[#E0E2EC] dark:border-[#2C3548] md-elevation-1 overflow-hidden">
        <div className="h-1.5 bg-[#E0E2EC] dark:bg-[#252E40] w-full">
          <div
            className={`h-full transition-all duration-1000 ease-linear ${
              isCriticalTime
                ? 'bg-[#DC2626]'
                : isWarningTime
                ? 'bg-[#D97706]'
                : 'bg-[#3949AB]'
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-black text-[#1F1F1F] dark:text-[#E6EAF2] truncate">
              {exam.title}
            </h2>
            <p className="text-[11px] font-bold text-[#747775] dark:text-[#8F99AD] flex flex-wrap items-center gap-1.5">
              <span>{fullName}</span>
              <span>·</span>
              <span>{className}</span>
              <span>·</span>
              <span className="text-[#006C4C] dark:text-[#6EE7B7] inline-flex items-center gap-1">
                <Save size={11} />
                حفظ تلقائي {lastSavedLabel ? `(${lastSavedLabel})` : ''}
              </span>
              {totalAnswersBytes > WARN_SUBMISSION_BYTES && (
                <>
                  <span>·</span>
                  <span
                    className={
                      totalAnswersBytes >= HARD_MAX_SUBMISSION_BYTES
                        ? 'text-[#DC2626] dark:text-[#FCA5A5] font-black'
                        : 'text-[#B45309] dark:text-[#FBBF24]'
                    }
                  >
                    {totalAnswersBytes >= HARD_MAX_SUBMISSION_BYTES
                      ? `تنبيه: الحجم كبير (${totalAnswersSizeKb} KB / حد 900 KB)`
                      : `حجم الرسوم كبير (${totalAnswersSizeKb} KB)`}
                  </span>
                </>
              )}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Live Countdown Badge with explicit text + icon */}
            <div
              className={`px-3.5 py-1.5 rounded-full border font-mono text-sm sm:text-base font-black tabular-nums inline-flex items-center gap-2 ${
                isCriticalTime
                  ? 'bg-[#FFDAD6] dark:bg-[#3B171B] border-[#BA1A1A] text-[#93000A] dark:text-[#FFB4AB] animate-pulse'
                  : isWarningTime
                  ? 'bg-[#FFF3E0] dark:bg-[#332412] border-[#E65100] text-[#7A3800] dark:text-[#FFCC80]'
                  : 'bg-[#E8EAF6] dark:bg-[#252E52] border-[#3949AB]/30 text-[#1A237E] dark:text-[#DCE2FF]'
              }`}
              title="الوقت المتبقي"
            >
              {isCriticalTime ? <AlertTriangle size={16} /> : <Clock size={16} />}
              <span>{formatCountdown(remainingSeconds)}</span>
              {isCriticalTime && <span className="font-sans text-[11px]">أقل من دقيقة!</span>}
            </div>

            <Button
              size="sm"
              variant="success"
              icon={Send}
              disabled={isSubmitting}
              onClick={() => setShowSubmitConfirm(true)}
            >
              تسليم الاختبار
            </Button>
          </div>
        </div>
      </div>

      {/* Mobile Pane Switcher */}
      <div className="lg:hidden shrink-0 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setMobilePane('document')}
          className={`py-2 px-3 rounded-xl text-xs font-black border inline-flex items-center justify-center gap-1.5 transition-colors ${
            mobilePane === 'document'
              ? 'bg-[#3949AB] text-white border-[#3949AB]'
              : 'bg-white dark:bg-[#171D29] text-[#1F1F1F] dark:text-[#E6EAF2] border-[#DADCE0] dark:border-[#2C3548]'
          }`}
        >
          <BookOpen size={15} />
          <span>موضوع الاختبار ({exam.fileType.toUpperCase()})</span>
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('answers')}
          className={`py-2 px-3 rounded-xl text-xs font-black border inline-flex items-center justify-center gap-1.5 transition-colors ${
            mobilePane === 'answers'
              ? 'bg-[#3949AB] text-white border-[#3949AB]'
              : 'bg-white dark:bg-[#171D29] text-[#1F1F1F] dark:text-[#E6EAF2] border-[#DADCE0] dark:border-[#2C3548]'
          }`}
        >
          <PenTool size={15} />
          <span>
            ورقة الإجابة ({answeredCount}/{exam.sections.length})
          </span>
        </button>
      </div>

      {/* Main 2-Pane Split Workspace */}
      {payloadSizeError && (
        <div className="shrink-0 p-3 rounded-2xl bg-[#FFDAD6] dark:bg-[#3B171B] border border-[#BA1A1A] text-[#93000A] dark:text-[#FFB4AB] text-xs font-black flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle size={16} className="shrink-0" />
            <span>{payloadSizeError}</span>
          </div>
          <Button
            size="sm"
            variant="success"
            disabled={isSubmitting}
            onClick={() => handleSubmitExam(false)}
          >
            إعادة التسليم الآن
          </Button>
        </div>
      )}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3 overflow-hidden">
        {/* Pane 1: Uploaded PDF / Word Exam Document */}
        <div
          className={`lg:col-span-5 h-full min-h-0 ${
            mobilePane === 'document' ? 'block' : 'hidden lg:block'
          }`}
        >
          <ExamDocumentViewer
            fileName={exam.fileName}
            fileType={exam.fileType}
            payload={docPayload}
            loading={loadingDoc}
            error={docError}
          />
        </div>

        {/* Pane 2: Dedicated Answer Spaces per Exercise / Situation */}
        <div
          className={`lg:col-span-7 h-full min-h-0 flex flex-col gap-2.5 ${
            mobilePane === 'answers' ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {/* Exercise / Situation Tabs */}
          <div className="shrink-0 flex items-center gap-1.5 overflow-x-auto custom-scroll pb-0.5">
            {exam.sections.map((sec, idx) => {
              const isActive = idx === activeSectionIndex;
              const html = answersBySection[sec.id] || '';
              const hasContent =
                extractPlainTextFromHtml(html).length > 0 ||
                html.includes('<img') ||
                html.includes('<svg') ||
                html.includes('<table');

              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => setActiveSectionIndex(idx)}
                  className={`shrink-0 px-3.5 py-2 rounded-2xl text-xs font-black border inline-flex items-center gap-1.5 transition-all ${
                    isActive
                      ? 'bg-[#3949AB] text-white border-[#3949AB] md-elevation-1'
                      : 'bg-white dark:bg-[#171D29] text-[#1F1F1F] dark:text-[#E6EAF2] border-[#DADCE0] dark:border-[#2C3548] hover:border-[#3949AB]/50'
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-full text-[11px] font-black flex items-center justify-center ${
                      hasContent
                        ? isActive
                          ? 'bg-white text-[#006C4C]'
                          : 'bg-[#E6F4EA] dark:bg-[#0F2E24] text-[#006C4C] dark:text-[#86EFAC]'
                        : isActive
                        ? 'bg-white/20 text-white'
                        : 'bg-[#EEF2FA] dark:bg-[#252E52] text-[#444746] dark:text-[#B6C0D2]'
                    }`}
                  >
                    {hasContent ? '✓' : idx + 1}
                  </span>
                  <span>{sec.title}</span>
                  {sec.maxPoints ? (
                    <span className={`text-[10px] ${isActive ? 'text-white/85' : 'text-[#747775]'}`}>
                      ({sec.maxPoints}ن)
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          {/* Active Exercise Rich Scientific Editor */}
          {currentSection && (
            <div className="flex-1 min-h-0 flex flex-col gap-2 overflow-y-auto custom-scroll">
              <div className="flex items-center justify-between px-1">
                <h3 className="text-sm font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                  إجابة: {currentSection.title}
                </h3>
                {currentSection.maxPoints ? (
                  <Badge color="indigo">{currentSection.maxPoints} نقاط</Badge>
                ) : null}
              </div>

              <RichScienceEditor
                key={currentSection.id}
                value={answersBySection[currentSection.id] || ''}
                onChange={(nextHtml) =>
                  setAnswersBySection((prev) => ({
                    ...prev,
                    [currentSection.id]: nextHtml,
                  }))
                }
                disabled={isSubmitting}
                placeholder={`اكتب إجابتك لـ «${currentSection.title}» هنا... يمكنك استخدام أدوات تنسيق الخط والألوان والجداول والأس والرموز والأسهم والأشكال والرسم الحر.`}
                minHeightClass="min-h-[300px]"
              />

              {/* Prev / Next Exercise Navigation */}
              <div className="shrink-0 flex items-center justify-between pt-1 pb-2">
                <Button
                  size="sm"
                  variant="secondary"
                  icon={ArrowRight}
                  disabled={activeSectionIndex <= 0}
                  onClick={() => setActiveSectionIndex((i) => Math.max(0, i - 1))}
                >
                  التمرين السابق
                </Button>

                <span className="text-xs font-bold text-[#747775] dark:text-[#8F99AD] tabular-nums">
                  {activeSectionIndex + 1} / {exam.sections.length}
                </span>

                {activeSectionIndex < exam.sections.length - 1 ? (
                  <Button
                    size="sm"
                    variant="tonal"
                    icon={ArrowLeft}
                    onClick={() =>
                      setActiveSectionIndex((i) => Math.min(exam.sections.length - 1, i + 1))
                    }
                  >
                    التمرين التالي
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="success"
                    icon={Send}
                    onClick={() => setShowSubmitConfirm(true)}
                  >
                    إنهاء وتسليم الورقة
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Submission Confirmation Modal */}
      <Modal
        isOpen={showSubmitConfirm}
        onClose={() => !isSubmitting && setShowSubmitConfirm(false)}
        title="تأكيد تسليم ورقة الاختبار"
        maxWidth="lg"
      >
        <div className="space-y-4">
          <p className="text-sm font-bold text-[#1F1F1F] dark:text-[#E6EAF2]">
            لقد أجبت على {answeredCount} من أصل {exam.sections.length} تمارين.
          </p>
          {answeredCount < exam.sections.length && (
            <div className="p-3 rounded-xl bg-[#FFF3E0] dark:bg-[#332412] text-[#7A3800] dark:text-[#FFCC80] text-xs font-bold flex items-center gap-2">
              <AlertTriangle size={16} className="shrink-0" />
              <span>توجد تمارين لم تكتب فيها إجابة بعد. هل تريد التسليم على أي حال؟</span>
            </div>
          )}
          <p className="text-xs font-semibold text-[#444746] dark:text-[#B6C0D2] leading-relaxed">
            عند التأكيد سيتم إغلاق الورقة وحفظ إجاباتك وإرسالها مباشرة إلى المشرف بنسخة إلكترونية
            ونسخة PDF.
          </p>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#E0E2EC] dark:border-[#2C3548]">
            <Button variant="ghost" onClick={() => setShowSubmitConfirm(false)}>
              العودة للمراجعة
            </Button>
            <Button variant="success" icon={Send} onClick={() => handleSubmitExam(false)}>
              تأكيد التسليم والإرسال
            </Button>
          </div>
        </div>
      </Modal>

      {/* Submission Progress Overlay */}
      {isSubmitting && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <Card className="max-w-md w-full p-6 text-center space-y-4">
            <Loader2 className="animate-spin text-[#3949AB] dark:text-[#A4B7FF] mx-auto" size={40} />
            <h3 className="text-lg font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
              جاري تسليم ورقة الاختبار
            </h3>
            <p className="text-sm font-semibold text-[#444746] dark:text-[#B6C0D2]">
              {submitStepText || 'يرجى الانتظار وعدم إغلاق الصفحة...'}
            </p>
          </Card>
        </div>
      )}
    </div>
  );
};
