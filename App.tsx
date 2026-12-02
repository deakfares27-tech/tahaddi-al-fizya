import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Download,
  FileText,
  LogOut,
  Moon,
  Smartphone,
  Sun,
} from 'lucide-react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { auth, signOutStudent } from './firebaseAuth';
import { OfflineIndicator } from './components/PWAInstallButton';
import { useTheme } from './utils/theme';
import {
  type AppView,
  type StudentNotificationTab,
  getInitialExamParam,
  getInitialIsDesktopAuthRoute,
  getInitialIsDownloadRoute,
  getInitialIsStudentAppRoute,
  getInitialIsStudentRoute,
  getInitialSessionParam,
  getInitialStudentTabParam,
  isDesktopAuthRoute,
  isDownloadAppRoute,
} from './utils/routeHelpers';
import {
  extractRoomTargetFromRaw,
  isCapacitorNativeApp,
  setupCapacitorDeepLinksAndNotifications,
} from './utils/capacitorStudentBridge';
import {
  getStudentDeviceIdentity,
  type StudentDeviceIdentity,
} from './utils/deviceIdentity';
import {
  type ActiveBanState,
  checkStudentOrDeviceBanned,
  subscribeToStudentBanStatus,
} from './utils/banEnforcement';
import type { StudentProfile } from './types';

const SupervisorApp = React.lazy(() =>
  import('./components/SupervisorApp').then((m) => ({ default: m.SupervisorApp }))
);
const StudentPortalApp = React.lazy(() =>
  import('./components/StudentPortalApp').then((m) => ({ default: m.StudentPortalApp }))
);
const LiveQuizStudent = React.lazy(() =>
  import('./components/LiveQuizStudent').then((m) => ({ default: m.LiveQuizStudent }))
);
const OnlineExamStudent = React.lazy(() =>
  import('./components/OnlineExamStudent').then((m) => ({ default: m.OnlineExamStudent }))
);
const AppReleasePortal = React.lazy(() =>
  import('./components/AppReleasePortal').then((m) => ({ default: m.AppReleasePortal }))
);
const DesktopAuthBridge = React.lazy(() =>
  import('./components/DesktopAuthBridge').then((m) => ({ default: m.DesktopAuthBridge }))
);

interface ToastState {
  message: string;
  type: 'success' | 'error';
}

const LoadingFallback = () => (
  <div className="h-screen flex items-center justify-center bg-[#F3F6FC] dark:bg-[#0F141D]">
    <div className="w-10 h-10 rounded-full border-4 border-[#E8EAF6] border-t-[#3949AB] dark:border-[#252E52] dark:border-t-[#A4B7FF] animate-spin" />
  </div>
);

export default function App() {
  const { isDark, toggleTheme } = useTheme();
  const initialIsDesktopAuth = useMemo(() => getInitialIsDesktopAuthRoute(), []);
  const initialIsDownloadApp = useMemo(() => getInitialIsDownloadRoute(), []);
  const initialSessionCode = useMemo(() => getInitialSessionParam(), []);
  const initialExamCode = useMemo(() => getInitialExamParam(), []);
  const initialIsStudentApp = useMemo(() => getInitialIsStudentAppRoute(), []);
  const initialIsStudentView = useMemo(() => getInitialIsStudentRoute(), []);

  const [view, setView] = useState<AppView>(
    initialIsDesktopAuth
      ? 'desktop_auth'
      : initialIsDownloadApp
      ? 'download'
      : initialExamCode
      ? 'online_exam_student'
      : initialSessionCode
      ? 'live_student'
      : initialIsStudentApp
      ? 'student_app'
      : initialIsStudentView
      ? 'live_student'
      : 'home'
  );
  const [deviceIdentity, setDeviceIdentity] = useState<StudentDeviceIdentity | null>(null);
  const [studentBanState, setStudentBanState] = useState<ActiveBanState>({
    isBanned: false,
    reason: '',
    matchedBy: null,
    userRecord: null,
    deviceRecord: null,
  });
  const [teacherReturnView, setTeacherReturnView] = useState<AppView>('home');
  const [studentJoinSessionId, setStudentJoinSessionId] = useState<string>(initialSessionCode);
  const [studentExamId, setStudentExamId] = useState<string>(initialExamCode);
  const [studentAppTab, setStudentAppTab] = useState<StudentNotificationTab | undefined>(() =>
    getInitialStudentTabParam()
  );
  const [studentAppTabNonce, setStudentAppTabNonce] = useState<number>(0);
  const [activeStudentProfile, setActiveStudentProfile] = useState<StudentProfile | null>(null);
  const [isTeacherPreview, setIsTeacherPreview] = useState<boolean>(false);

  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);

  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const viewRef = useRef<AppView>(view);
  const isTeacherPreviewRef = useRef<boolean>(isTeacherPreview);

  useEffect(() => {
    viewRef.current = view;
    isTeacherPreviewRef.current = isTeacherPreview;
  }, [view, isTeacherPreview]);

  useEffect(() => {
    if (!isCapacitorNativeApp()) return;
    let cleanup: (() => void) | null = null;
    void setupCapacitorDeepLinksAndNotifications({
      onOpenRoom: (target) => {
        if (target.examId) {
          setIsTeacherPreview(false);
          setStudentExamId(target.examId);
          setView('online_exam_student');
        } else if (target.sessionId) {
          setIsTeacherPreview(false);
          setStudentJoinSessionId(target.sessionId);
          setView('live_student');
        } else if (target.tab) {
          setIsTeacherPreview(false);
          setStudentAppTab(target.tab);
          setStudentAppTabNonce((n) => n + 1);
          setView('student_app');
        }
      },
      onHardwareBack: () => {
        if (
          !isTeacherPreviewRef.current &&
          (viewRef.current === 'live_student' || viewRef.current === 'online_exam_student')
        ) {
          setStudentJoinSessionId('');
          setStudentExamId('');
          setView('student_app');
          return true;
        }
        return false;
      },
    }).then((fn) => {
      cleanup = fn;
    });
    return () => {
      if (cleanup) cleanup();
    };
  }, []);

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3500);
  };

  useEffect(() => {
    const syncFromUrl = () => {
      if (isDesktopAuthRoute(window.location.search)) {
        setIsTeacherPreview(false);
        setView('desktop_auth');
        return;
      }
      if (isDownloadAppRoute(window.location.search, window.location.pathname)) {
        setIsTeacherPreview(false);
        setView('download');
        return;
      }
      const examCode = getInitialExamParam();
      if (examCode) {
        setIsTeacherPreview(false);
        setStudentExamId(examCode);
        setView('online_exam_student');
        return;
      }
      const code = getInitialSessionParam();
      if (code) {
        setIsTeacherPreview(false);
        setStudentJoinSessionId(code);
        setView('live_student');
      } else if (getInitialIsStudentAppRoute()) {
        const tabParam = getInitialStudentTabParam();
        if (tabParam) {
          setStudentAppTab(tabParam);
          setStudentAppTabNonce((n) => n + 1);
        }
        setIsTeacherPreview(false);
        setView('student_app');
      } else if (getInitialIsStudentRoute()) {
        setIsTeacherPreview(false);
        setView('live_student');
      }
    };
    window.addEventListener('popstate', syncFromUrl);
    window.addEventListener('hashchange', syncFromUrl);

    const handleSwMessage = (event: MessageEvent) => {
      const payload = event.data as {
        type?: string;
        sessionId?: unknown;
        examId?: unknown;
        url?: unknown;
        tab?: unknown;
      } | null;
      if (payload?.type !== 'OPEN_CHALLENGE_SESSION') return;
      const target = extractRoomTargetFromRaw(
        payload.url,
        payload.sessionId,
        payload.examId,
        payload.tab
      );
      if (target?.examId) {
        setIsTeacherPreview(false);
        setStudentExamId(target.examId);
        setView('online_exam_student');
      } else if (target?.sessionId) {
        setIsTeacherPreview(false);
        setStudentJoinSessionId(target.sessionId);
        setView('live_student');
      } else if (target?.tab) {
        setIsTeacherPreview(false);
        setStudentAppTab(target.tab);
        setStudentAppTabNonce((n) => n + 1);
        setView('student_app');
      } else if (typeof payload.url === 'string' && payload.url.includes('student_app=1')) {
        setIsTeacherPreview(false);
        setView('student_app');
      }
    };
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', handleSwMessage);
    }

    return () => {
      window.removeEventListener('popstate', syncFromUrl);
      window.removeEventListener('hashchange', syncFromUrl);
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', handleSwMessage);
      }
    };
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setFirebaseUser(u);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    let cancelled = false;
    void getStudentDeviceIdentity().then((idInfo) => {
      if (!cancelled) setDeviceIdentity(idInfo);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const isStudentRouteView =
    view === 'student_app' || view === 'live_student' || view === 'online_exam_student';

  useEffect(() => {
    if (!authReady || isTeacherPreview || !isStudentRouteView || !firebaseUser?.emailVerified) {
      setStudentBanState({
        isBanned: false,
        reason: '',
        matchedBy: null,
        userRecord: null,
        deviceRecord: null,
      });
      return;
    }

    const uid = firebaseUser.uid;
    const devId = deviceIdentity?.deviceId;
    let cancelled = false;

    void checkStudentOrDeviceBanned(uid, devId).then((res) => {
      if (!cancelled) setStudentBanState(res);
    });

    const unsub = subscribeToStudentBanStatus(uid, devId, (nextState) => {
      if (!cancelled) setStudentBanState(nextState);
    });

    return () => {
      cancelled = true;
      unsub();
    };
  }, [
    authReady,
    isTeacherPreview,
    isStudentRouteView,
    firebaseUser?.uid,
    firebaseUser?.emailVerified,
    deviceIdentity?.deviceId,
  ]);

  // Keep PWA manifest, title, and touch icon aligned between Supervisor App and Student App
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const isStudentView =
      view === 'student_app' || view === 'live_student' || view === 'online_exam_student';

    const manifestLink = document.querySelector('link[rel="manifest"]');
    if (manifestLink) {
      manifestLink.setAttribute(
        'href',
        isStudentView ? '/manifest.webmanifest' : '/supervisor.webmanifest'
      );
    }

    const touchIcon = document.querySelector('link[rel="apple-touch-icon"]');
    if (touchIcon) {
      touchIcon.setAttribute(
        'href',
        isStudentView ? '/apple-touch-icon.png' : '/supervisor-apple-touch-icon.png'
      );
    }

    const favIcon = document.querySelector('link[rel="icon"]');
    if (favIcon) {
      favIcon.setAttribute('href', isStudentView ? '/icon.svg' : '/supervisor-icon.svg');
    }

    const appleTitle = document.querySelector('meta[name="apple-mobile-web-app-title"]');
    if (appleTitle) {
      appleTitle.setAttribute('content', isStudentView ? 'تحدي الفيزياء' : 'تطبيق المشرف');
    }

    document.title =
      view === 'download'
        ? 'تحميل ورفع تطبيق تحدي الفيزياء'
        : isStudentView
        ? 'تحدي الفيزياء — استجوابي المفيد'
        : 'تطبيق المشرف — استجوابي المفيد';
  }, [view]);

  return (
    <>
      <OfflineIndicator />

      {toast && (
        <div className="fixed bottom-5 left-5 z-[60] flex items-center gap-3 px-4 py-3 rounded-2xl bg-[#313033] dark:bg-[#E6EAF2] text-[#F4EFF4] dark:text-[#171D29] md-elevation-3 font-bold text-sm animate-[fade-in_0.25s]">
          {toast.type === 'error' ? (
            <AlertTriangle size={18} className="text-[#F2B8B5] dark:text-[#BA1A1A] shrink-0" />
          ) : (
            <CheckCircle2 size={18} className="text-[#81C995] dark:text-[#006C4C] shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      {isStudentRouteView ? (
        <div
          className={`relative h-screen min-h-screen supports-[height:100dvh]:h-dvh supports-[height:100dvh]:min-h-dvh overflow-hidden flex flex-col bg-[#F3F6FC] dark:bg-[#0F141D] font-sans text-[#1F1F1F] dark:text-[#E6EAF2] ${
            view === 'live_student' || view === 'student_app'
              ? 'py-1.5 px-2 sm:py-3 sm:px-3 md:py-4 md:px-6'
              : 'py-3 px-3 md:py-4 md:px-6'
          }`}
          dir="rtl"
        >
          <div
            id="urgency-bg-slot"
            aria-hidden="true"
            className="fixed inset-0 pointer-events-none z-0 overflow-hidden"
          />

          <header
            className={`relative z-10 shrink-0 ${
              view === 'online_exam_student' ? 'max-w-[1440px]' : 'max-w-6xl'
            } w-full mx-auto ${
              view === 'live_student' || view === 'student_app'
                ? 'mb-1.5 sm:mb-3 px-2.5 py-1.5 sm:px-4 sm:py-2.5 rounded-2xl sm:rounded-[20px]'
                : 'mb-3 px-4 py-2.5 rounded-[20px]'
            } bg-white dark:bg-[#171D29] border border-[#E0E2EC] dark:border-[#2C3548] md-elevation-1 flex justify-between items-center gap-2`}
          >
            {view === 'student_app' ? (
              <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                <div className="w-7 h-7 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl bg-[#E6F4EA] dark:bg-[#0F2E24] text-[#006C4C] dark:text-[#6EE7B7] flex items-center justify-center shrink-0">
                  <Smartphone size={18} />
                </div>
                <div className="min-w-0">
                  <h1 className="text-sm sm:text-base md:text-lg font-black text-[#1F1F1F] dark:text-[#E6EAF2] leading-tight truncate">
                    تحدي الفيزياء
                  </h1>
                  <p className="hidden sm:block text-[#444746] dark:text-[#B6C0D2] text-xs font-medium truncate">
                    إشعارات غرف التحديات المباشرة والدخول السريع
                  </p>
                </div>
              </div>
            ) : view === 'live_student' ? (
              <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                <div className="w-7 h-7 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl bg-[#FFF3E0] dark:bg-[#332412] text-[#E65100] dark:text-[#FFB74D] flex items-center justify-center text-base sm:text-xl shrink-0">
                  🏆
                </div>
                <div className="min-w-0">
                  <h1 className="text-sm sm:text-base md:text-lg font-black text-[#1F1F1F] dark:text-[#E6EAF2] leading-tight truncate">
                    غرفة التحديات المباشرة
                  </h1>
                  <p className="hidden sm:block text-[#444746] dark:text-[#B6C0D2] text-xs font-medium truncate">
                    مسابقات الفيزياء التفاعلية — دخول التلميذ
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-[#E8EAF6] dark:bg-[#252E52] text-[#3949AB] dark:text-[#A4B7FF] flex items-center justify-center shrink-0">
                  <FileText size={20} />
                </div>
                <div className="min-w-0">
                  <h1 className="text-base md:text-lg font-black text-[#1F1F1F] dark:text-[#E6EAF2] leading-tight truncate">
                    الاختبار الإلكتروني — ورقة التلميذ
                  </h1>
                  <p className="text-[#444746] dark:text-[#B6C0D2] text-xs font-medium truncate">
                    قراءة الموضوع والإجابة المباشرة مع إرسال تلقائي للمشرف
                  </p>
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 shrink-0">
              {!isCapacitorNativeApp() && view === 'student_app' && (
                <button
                  type="button"
                  onClick={() => {
                    window.history.pushState({}, '', '/download');
                    setView('download');
                  }}
                  className="md-ripple min-h-[32px] sm:min-h-[40px] px-2.5 sm:px-3.5 rounded-full inline-flex items-center justify-center gap-1.5 text-xs font-black border border-[#0F766E] dark:border-[#10B981] bg-[#E6F4EA] dark:bg-[#0F2E24] hover:bg-[#D1FAE5] dark:hover:bg-[#144335] text-[#0F766E] dark:text-[#6EE7B7] transition-colors whitespace-nowrap shrink-0"
                >
                  <Download size={14} className="shrink-0" />
                  <span>تحميل التطبيق</span>
                </button>
              )}

              <button
                type="button"
                onClick={toggleTheme}
                aria-label={isDark ? 'التبديل إلى الوضع النهاري' : 'التبديل إلى الوضع الليلي'}
                title={isDark ? 'الوضع النهاري' : 'الوضع الليلي'}
                className={`md-ripple ${
                  view === 'live_student' || view === 'student_app'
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
            </div>
          </header>

          <main
            className={`relative z-10 flex-1 min-h-0 ${
              view === 'online_exam_student' ? 'max-w-[1440px]' : 'max-w-6xl'
            } w-full mx-auto flex flex-col`}
          >
            <React.Suspense
              fallback={
                <div className="h-full flex items-center justify-center">
                  <div className="w-10 h-10 rounded-full border-4 border-[#E8EAF6] border-t-[#3949AB] dark:border-[#252E52] dark:border-t-[#A4B7FF] animate-spin" />
                </div>
              }
            >
              {!isTeacherPreview && studentBanState.isBanned ? (
                <div className="h-full flex items-center justify-center p-4">
                  <div className="w-full max-w-md p-6 rounded-3xl bg-white dark:bg-[#171D29] border-2 border-[#F2B8B5] dark:border-[#692B31] shadow-lg text-center space-y-4">
                    <div className="w-16 h-16 mx-auto rounded-2xl bg-[#FFDAD6] dark:bg-[#3B171B] text-[#BA1A1A] dark:text-[#FFB4AB] flex items-center justify-center">
                      <Ban size={32} />
                    </div>
                    <h2 className="text-xl font-black text-[#690005] dark:text-[#FFDAD6]">
                      تم حظر الحساب والجهاز
                    </h2>
                    <p className="text-sm font-bold text-[#444746] dark:text-[#B6C0D2] leading-relaxed">
                      {studentBanState.reason || 'تم حظر هذا الحساب والجهاز من قِبل مشرف تحدي الفيزياء.'}
                    </p>
                    <p className="text-xs text-[#747775] dark:text-[#8F99AD] leading-relaxed">
                      {studentBanState.matchedBy === 'device'
                        ? 'هذا الجهاز محظور على مستوى معرّف الجهاز ولا يمكن تجاوز الحظر بإعادة تثبيت التطبيق أو استخدام بريد إلكتروني مختلف.'
                        : 'حسابك محظور من الدخول للتطبيق أو المشاركة في التحديات.'}
                    </p>
                    {deviceIdentity?.deviceId && (
                      <div className="px-3 py-1.5 rounded-xl bg-[#F8FAFD] dark:bg-[#131924] text-[11px] font-mono text-[#5F6368] dark:text-[#8F99AD]" dir="ltr">
                        Device ID: {deviceIdentity.deviceId.slice(0, 18)}...
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => void signOutStudent()}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl bg-[#BA1A1A] hover:bg-[#93000A] text-white font-black text-sm transition-colors"
                    >
                      <LogOut size={16} />
                      <span>تسجيل الخروج</span>
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {view === 'student_app' && (
                    <StudentPortalApp
                      user={firebaseUser}
                      authReady={authReady}
                      isTeacherPreview={isTeacherPreview}
                      requestedTab={studentAppTab}
                      requestedTabNonce={studentAppTabNonce}
                      onBackToTeacher={
                        isTeacherPreview
                          ? () => {
                              setIsTeacherPreview(false);
                              setTeacherReturnView('home');
                              setView('home');
                            }
                          : undefined
                      }
                      onEnterLiveRoom={(sid, profile) => {
                        setActiveStudentProfile(profile);
                        setStudentJoinSessionId(sid);
                        setView('live_student');
                      }}
                      onOpenDownload={
                        !isCapacitorNativeApp()
                          ? () => {
                              window.history.pushState({}, '', '/download');
                              setView('download');
                            }
                          : undefined
                      }
                      onNotify={showToast}
                    />
                  )}
                  {view === 'live_student' && (
                    <LiveQuizStudent
                      user={firebaseUser}
                      authReady={authReady}
                      initialSessionId={studentJoinSessionId}
                      isTeacherPreview={isTeacherPreview}
                      studentProfile={activeStudentProfile}
                      onBackToStudentApp={
                        !isTeacherPreview
                          ? () => {
                              setStudentJoinSessionId('');
                              setView('student_app');
                            }
                          : undefined
                      }
                      onBackToTeacher={
                        isTeacherPreview
                          ? () => {
                              setIsTeacherPreview(false);
                              setTeacherReturnView('live_host');
                              setView('live_host');
                            }
                          : undefined
                      }
                      onSwitchToOnlineExam={(examCode) => {
                        setIsTeacherPreview(false);
                        setStudentExamId(examCode);
                        setView('online_exam_student');
                      }}
                      onNotify={showToast}
                    />
                  )}
                  {view === 'online_exam_student' && (
                    <OnlineExamStudent
                      user={firebaseUser}
                      authReady={authReady}
                      initialExamId={studentExamId}
                      isTeacherPreview={isTeacherPreview}
                      onBackToTeacher={
                        isTeacherPreview
                          ? () => {
                              setIsTeacherPreview(false);
                              setTeacherReturnView('online_exam_host');
                              setView('online_exam_host');
                            }
                          : undefined
                      }
                      onBackHome={
                        !isTeacherPreview
                          ? () => {
                              if (
                                window.location.search.includes('exam=') ||
                                window.location.hash.includes('exam=') ||
                                /\/exam\//i.test(window.location.pathname)
                              ) {
                                window.history.replaceState({}, '', '/');
                              }
                              setStudentExamId('');
                              setView('student_app');
                            }
                          : undefined
                      }
                      onNotify={showToast}
                    />
                  )}
                </>
              )}
            </React.Suspense>
          </main>
        </div>
      ) : view === 'desktop_auth' ? (
        <React.Suspense fallback={<LoadingFallback />}>
          <DesktopAuthBridge />
        </React.Suspense>
      ) : view === 'download' ? (
        <div
          className="min-h-screen bg-[#F3F6FC] dark:bg-[#0F141D] font-sans text-[#1F1F1F] dark:text-[#E6EAF2] py-4 px-3 overflow-y-auto"
          dir="rtl"
        >
          <React.Suspense fallback={<LoadingFallback />}>
            <AppReleasePortal
              user={firebaseUser}
              onBackHome={() => {
                window.history.replaceState({}, '', '/');
                setView(getInitialIsStudentAppRoute() ? 'student_app' : 'home');
              }}
              onNotify={showToast}
            />
          </React.Suspense>
        </div>
      ) : (
        <React.Suspense fallback={<LoadingFallback />}>
          <SupervisorApp
            firebaseUser={firebaseUser}
            authReady={authReady}
            initialView={teacherReturnView}
            onEnterStudentView={(nextView, opts) => {
              setIsTeacherPreview(Boolean(opts?.teacherPreview));
              if (opts?.sessionId !== undefined) setStudentJoinSessionId(opts.sessionId);
              if (opts?.examId !== undefined) setStudentExamId(opts.examId);
              setView(nextView);
            }}
            onNotify={showToast}
          />
        </React.Suspense>
      )}
    </>
  );
}
