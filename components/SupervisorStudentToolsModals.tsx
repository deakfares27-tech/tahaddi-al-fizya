import React, { useEffect, useRef, useState } from 'react';
import { User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { QRCodeSVG } from 'qrcode.react';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  ImageDown,
  Lightbulb,
  Link2,
  Loader2,
  Mail,
  Smartphone,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Button, Input, Modal } from './UI';
import { PWAInstallButton } from './PWAInstallButton';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { shortenShareUrlSecure } from '../utils/sessionSecurity';
import {
  GRADE_LEVEL_LABELS,
  SUGGESTION_CATEGORY_LABELS,
  StudentSuggestion,
} from '../types';

function getTimestampMillis(ts: unknown): number {
  if (typeof ts === 'number') return ts;
  if (ts && typeof ts === 'object') {
    const obj = ts as { toMillis?: () => number; seconds?: number };
    if (typeof obj.toMillis === 'function') return obj.toMillis();
    if (typeof obj.seconds === 'number') return obj.seconds * 1000;
  }
  return 0;
}

interface StudentAppShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenPreview: () => void;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

export const StudentAppShareModal: React.FC<StudentAppShareModalProps> = ({
  isOpen,
  onClose,
  onOpenPreview,
  onNotify,
}) => {
  const defaultPublicOrigin = (() => {
    if (typeof window === 'undefined') return '';
    const origin = window.location.origin;
    return origin.includes('://ais-dev-') ? origin.replace('://ais-dev-', '://ais-pre-') : origin;
  })();

  const [baseUrl, setBaseUrl] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    try {
      const saved = localStorage.getItem('host_custom_qr_base_url');
      if (saved && saved.trim()) {
        const cleanedSaved = saved.trim().replace(/\/+$/, '');
        const isStalePreviewHost =
          cleanedSaved.includes('://ais-dev-') ||
          (cleanedSaved.includes('://ais-pre-') &&
            defaultPublicOrigin.includes('://ais-pre-') &&
            cleanedSaved !== defaultPublicOrigin);
        if (!isStalePreviewHost) {
          return cleanedSaved;
        }
        localStorage.removeItem('host_custom_qr_base_url');
      }
    } catch {
      // ignore
    }
    return defaultPublicOrigin;
  });
  const [linkMode, setLinkMode] = useState<'install' | 'open'>('install');
  const [showUrlEditor, setShowUrlEditor] = useState(false);
  const [shortUrl, setShortUrl] = useState('');
  const [isShortening, setIsShortening] = useState(false);
  const [shareStatus, setShareStatus] = useState<'checking' | 'live' | 'needs_publish'>('checking');
  const qrWrapperRef = useRef<HTMLDivElement | null>(null);

  const studentQuery = linkMode === 'install' ? '?student_app=1&install=1' : '?student_app=1';
  const studentAppUrl = baseUrl
    ? `${baseUrl.replace(/\/+$/, '')}/${studentQuery}`
    : studentQuery;
  const activeUrl = shortUrl || studentAppUrl;

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;
    if (!defaultPublicOrigin.includes('://ais-pre-')) {
      setShareStatus('live');
      return;
    }
    let cancelled = false;
    setShareStatus('checking');
    fetch(`/api/check-share-url?url=${encodeURIComponent(defaultPublicOrigin)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { reachable?: boolean; requiresAuth?: boolean } | null) => {
        if (cancelled) return;
        if (data?.reachable && !data?.requiresAuth) {
          setShareStatus('live');
        } else {
          setShareStatus('needs_publish');
        }
      })
      .catch(() => {
        if (!cancelled) setShareStatus('needs_publish');
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, defaultPublicOrigin]);

  const handleSaveBaseUrl = (next: string) => {
    const cleaned = next.trim().replace(/\/+$/, '');
    setBaseUrl(cleaned || defaultPublicOrigin);
    setShortUrl('');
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

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeUrl);
      onNotify(
        linkMode === 'install'
          ? 'تم نسخ رابط فتح وتثبيت تطبيق التلميذ المحدّث بنجاح!'
          : 'تم نسخ رابط فتح تطبيق التلميذ المباشر بنجاح!'
      );
    } catch {
      onNotify('تعذر النسخ التلقائي، يمكنك نسخ الرابط يدوياً.', 'error');
    }
  };

  const handleShorten = async () => {
    if (!studentAppUrl.startsWith('https://')) {
      onNotify('تقصير الرابط متاح فقط للروابط المنشورة بصيغة https.', 'error');
      return;
    }
    setIsShortening(true);
    try {
      const { shortUrl: generatedShortUrl, error } = await shortenShareUrlSecure(
        auth.currentUser,
        studentAppUrl
      );
      if (!generatedShortUrl) {
        onNotify(error || 'تعذر تقصير الرابط حالياً.', 'error');
        return;
      }
      setShortUrl(generatedShortUrl);
      onNotify('تم توليد رابط مختصر محدّث لتطبيق التلميذ!');
    } finally {
      setIsShortening(false);
    }
  };

  const handleDownloadQrPng = () => {
    const svg = qrWrapperRef.current?.querySelector('svg');
    if (!svg) return;
    const svgData = new XMLSerializer().serializeToString(svg);
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const img = new Image();
    img.onload = () => {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, 512, 512);
      ctx.drawImage(img, 24, 24, 464, 464);
      const link = document.createElement('a');
      link.download = 'student-app-qr.png';
      link.href = canvas.toDataURL('image/png');
      link.click();
      onNotify('تم تحميل صورة رمز QR لتطبيق التلميذ!');
    };
    img.src = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svgData)))}`;
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="رابط فتح وتحميل تطبيق تحدي الفيزياء المحدّث">
      <div className="space-y-3.5 text-center">
        <p className="text-xs sm:text-sm text-[#444746] dark:text-[#B6C0D2] leading-relaxed">
          شارك هذا الرابط المحدّث أو رمز QR مع تلاميذك لفتح وتثبيت <strong>تطبيق تحدي الفيزياء</strong> مباشرة على هواتفهم (Android و iPhone).
        </p>
        <div className="p-2.5 rounded-xl bg-[#E6F4EA] dark:bg-[#0F2E24] border border-[#A8DAB5] dark:border-[#1E5641] flex flex-wrap items-center justify-between gap-2 text-right">
          <span className="text-[11px] font-bold text-[#00553B] dark:text-[#86EFAC]">
            رابط رفع وتحميل ملف التطبيق (APK):
          </span>
          <button
            type="button"
            onClick={async () => {
              const dlUrl = `${(baseUrl || defaultPublicOrigin || '').replace(/\/+$/, '')}/download`;
              try {
                await navigator.clipboard.writeText(dlUrl);
                onNotify('تم نسخ رابط رفع وتحميل ملف التطبيق (/download)!');
              } catch {
                onNotify(dlUrl);
              }
            }}
            className="px-2.5 py-1 rounded-lg bg-[#0F766E] text-white text-[11px] font-black hover:bg-[#0D655E]"
          >
            نسخ رابط الرفع والتحميل (/download)
          </button>
        </div>

        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#F3F6FC] dark:bg-[#131924] mx-auto">
          <button
            type="button"
            onClick={() => {
              setLinkMode('install');
              setShortUrl('');
            }}
            className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-bold transition-colors ${
              linkMode === 'install'
                ? 'bg-white dark:bg-[#1E2534] text-[#0F766E] dark:text-[#6EE7B7] shadow-sm'
                : 'text-[#5F6368] dark:text-[#8F99AD]'
            }`}
          >
            فتح + تثبيت التطبيق
          </button>
          <button
            type="button"
            onClick={() => {
              setLinkMode('open');
              setShortUrl('');
            }}
            className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-bold transition-colors ${
              linkMode === 'open'
                ? 'bg-white dark:bg-[#1E2534] text-[#3949AB] dark:text-[#A4B7FF] shadow-sm'
                : 'text-[#5F6368] dark:text-[#8F99AD]'
            }`}
          >
            فتح التطبيق فقط
          </button>
        </div>

        {shareStatus === 'live' ? (
          <div className="p-2.5 rounded-xl bg-[#E6F4EA] dark:bg-[#0F2E24] border border-[#A8DAB5] dark:border-[#1E5641] text-[#00553B] dark:text-[#86EFAC] text-xs font-bold flex items-center justify-center gap-1.5">
            <CheckCircle2 size={15} className="shrink-0" />
            <span>الرابط العام فعّال — يفتح ويثبّت أحدث نسخة مباشرة لدى التلاميذ</span>
          </div>
        ) : shareStatus === 'needs_publish' ? (
          <div className="p-2.5 rounded-xl bg-[#FFF3E0] dark:bg-[#332412] border border-[#FFCC80] dark:border-[#66461E] text-[#7A3800] dark:text-[#FFCC80] text-xs font-bold flex items-start gap-2 text-right">
            <AlertCircle size={15} className="shrink-0 mt-0.5" />
            <span>
              تذكير: بعد أي تحديث جديد، اضغط زر <strong>Share / Publish</strong> في أعلى AI Studio حتى تصبح النسخة المحدّثة هي المفتوحة على رابط التلاميذ العام.
            </span>
          </div>
        ) : null}

        <div
          ref={qrWrapperRef}
          className="inline-flex p-4 rounded-2xl bg-white border border-[#E0E2EC] shadow-sm"
        >
          <QRCodeSVG value={activeUrl} size={196} level="M" includeMargin />
        </div>

        <div
          dir="ltr"
          className="p-2.5 rounded-xl bg-[#F8FAFD] dark:bg-[#131924] border border-[#DADCE0] dark:border-[#39445C] text-xs font-mono text-[#1F1F1F] dark:text-[#E6EAF2] break-all select-all"
        >
          {activeUrl}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          <Button icon={Copy} onClick={handleCopy}>
            {linkMode === 'install' ? 'نسخ رابط الفتح والتحميل' : 'نسخ رابط الفتح المباشر'}
          </Button>
          <Button
            variant="secondary"
            icon={Link2}
            disabled={isShortening}
            onClick={handleShorten}
          >
            {isShortening ? 'جاري التقصير...' : 'رابط قصير سهل'}
          </Button>
          <Button variant="secondary" icon={ImageDown} onClick={handleDownloadQrPng}>
            حفظ QR كصورة
          </Button>
          <Button
            variant="tonal"
            icon={Smartphone}
            onClick={() => {
              onClose();
              onOpenPreview();
            }}
          >
            معاينة تطبيق التلميذ
          </Button>
        </div>

        <div className="pt-1">
          <button
            type="button"
            onClick={() => setShowUrlEditor((v) => !v)}
            className="text-[11px] font-bold text-[#747775] dark:text-[#8F99AD] hover:text-[#3949AB] dark:hover:text-[#A4B7FF]"
          >
            {showUrlEditor ? 'إخفاء تعديل الرابط' : 'تعديل الرابط الأساسي'}
          </button>
          {showUrlEditor && (
            <div className="mt-2 p-2.5 rounded-xl bg-[#F8FAFD] dark:bg-[#131924] border border-[#DADCE0] dark:border-[#39445C] space-y-2 text-right">
              <Input
                dir="ltr"
                value={baseUrl}
                onChange={(e) => handleSaveBaseUrl(e.target.value)}
                placeholder={defaultPublicOrigin}
              />
              <button
                type="button"
                onClick={() => handleSaveBaseUrl('')}
                className="text-[11px] font-bold text-[#3949AB] dark:text-[#A4B7FF] hover:underline"
              >
                استعادة الرابط العام الافتراضي
              </button>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
};

interface SupervisorAppShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

export const SupervisorAppShareModal: React.FC<SupervisorAppShareModalProps> = ({
  isOpen,
  onClose,
  onNotify,
}) => {
  const defaultPublicOrigin = (() => {
    if (typeof window === 'undefined') return '';
    const origin = window.location.origin;
    return origin.includes('://ais-dev-') ? origin.replace('://ais-dev-', '://ais-pre-') : origin;
  })();

  const [baseUrl, setBaseUrl] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    try {
      const saved = localStorage.getItem('host_custom_qr_base_url');
      if (saved && saved.trim()) {
        const cleanedSaved = saved.trim().replace(/\/+$/, '');
        const isStalePreviewHost =
          cleanedSaved.includes('://ais-dev-') ||
          (cleanedSaved.includes('://ais-pre-') &&
            defaultPublicOrigin.includes('://ais-pre-') &&
            cleanedSaved !== defaultPublicOrigin);
        if (!isStalePreviewHost) {
          return cleanedSaved;
        }
      }
    } catch {
      // ignore
    }
    return defaultPublicOrigin;
  });
  const [linkMode, setLinkMode] = useState<'install' | 'open'>('install');
  const [shortUrl, setShortUrl] = useState('');
  const [isShortening, setIsShortening] = useState(false);
  const [shareStatus, setShareStatus] = useState<'checking' | 'live' | 'needs_publish'>('checking');
  const qrWrapperRef = useRef<HTMLDivElement | null>(null);

  const supervisorQuery = linkMode === 'install' ? '?mode=teacher&install=1' : '?mode=teacher';
  const supervisorAppUrl = baseUrl
    ? `${baseUrl.replace(/\/+$/, '')}/${supervisorQuery}`
    : supervisorQuery;
  const activeUrl = shortUrl || supervisorAppUrl;

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;
    if (!defaultPublicOrigin.includes('://ais-pre-')) {
      setShareStatus('live');
      return;
    }
    let cancelled = false;
    setShareStatus('checking');
    fetch(`/api/check-share-url?url=${encodeURIComponent(defaultPublicOrigin)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { reachable?: boolean; requiresAuth?: boolean } | null) => {
        if (cancelled) return;
        if (data?.reachable && !data?.requiresAuth) {
          setShareStatus('live');
        } else {
          setShareStatus('needs_publish');
        }
      })
      .catch(() => {
        if (!cancelled) setShareStatus('needs_publish');
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, defaultPublicOrigin]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeUrl);
      onNotify(
        linkMode === 'install'
          ? 'تم نسخ رابط فتح وتثبيت تطبيق المشرف بنجاح!'
          : 'تم نسخ رابط فتح تطبيق المشرف المباشر بنجاح!'
      );
    } catch {
      onNotify('تعذر النسخ التلقائي، يمكنك نسخ الرابط يدوياً.', 'error');
    }
  };

  const handleShorten = async () => {
    if (!supervisorAppUrl.startsWith('https://')) {
      onNotify('تقصير الرابط متاح فقط للروابط المنشورة بصيغة https.', 'error');
      return;
    }
    setIsShortening(true);
    try {
      const { shortUrl: generatedShortUrl, error } = await shortenShareUrlSecure(
        auth.currentUser,
        supervisorAppUrl
      );
      if (!generatedShortUrl) {
        onNotify(error || 'تعذر تقصير الرابط حالياً.', 'error');
        return;
      }
      setShortUrl(generatedShortUrl);
      onNotify('تم توليد رابط مختصر لتطبيق المشرف!');
    } finally {
      setIsShortening(false);
    }
  };

  const handleDownloadQrPng = () => {
    const svg = qrWrapperRef.current?.querySelector('svg');
    if (!svg) return;
    const svgData = new XMLSerializer().serializeToString(svg);
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const img = new Image();
    img.onload = () => {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, 512, 512);
      ctx.drawImage(img, 24, 24, 464, 464);
      const link = document.createElement('a');
      link.download = 'supervisor-app-qr.png';
      link.href = canvas.toDataURL('image/png');
      link.click();
      onNotify('تم تحميل صورة رمز QR لتطبيق المشرف!');
    };
    img.src = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svgData)))}`;
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="تطبيق المشرف للهاتف (فتح وتثبيت)">
      <div className="space-y-3.5 text-center">
        <p className="text-xs sm:text-sm text-[#444746] dark:text-[#B6C0D2] leading-relaxed">
          امسح رمز QR بكاميرا هاتفك أو افتح الرابط على جوالك لتثبيت <strong>تطبيق المشرف</strong> بشكل مستقل عن تطبيق التلميذ، لإدارة الأقسام وإطلاق التحديات واستقبال اقتراحات التلاميذ من هاتفك مباشرة.
        </p>

        <PWAInstallButton
          fullWidth
          appRole="supervisor"
          label="تثبيت تطبيق المشرف على هذا الجهاز الآن"
        />

        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#F3F6FC] dark:bg-[#131924] mx-auto">
          <button
            type="button"
            onClick={() => {
              setLinkMode('install');
              setShortUrl('');
            }}
            className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-bold transition-colors ${
              linkMode === 'install'
                ? 'bg-white dark:bg-[#1E2534] text-[#3949AB] dark:text-[#A4B7FF] shadow-sm'
                : 'text-[#5F6368] dark:text-[#8F99AD]'
            }`}
          >
            فتح + تثبيت المشرف
          </button>
          <button
            type="button"
            onClick={() => {
              setLinkMode('open');
              setShortUrl('');
            }}
            className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-bold transition-colors ${
              linkMode === 'open'
                ? 'bg-white dark:bg-[#1E2534] text-[#3949AB] dark:text-[#A4B7FF] shadow-sm'
                : 'text-[#5F6368] dark:text-[#8F99AD]'
            }`}
          >
            فتح لوحة المشرف فقط
          </button>
        </div>

        {shareStatus === 'live' ? (
          <div className="p-2.5 rounded-xl bg-[#E8EAF6] dark:bg-[#252E52] border border-[#C5CAE9] dark:border-[#3E4C7A] text-[#1A237E] dark:text-[#DCE2FF] text-xs font-bold flex items-center justify-center gap-1.5">
            <CheckCircle2 size={15} className="shrink-0" />
            <span>رابط تطبيق المشرف فعّال — سجّل فيه بحساب المشرف بعد التثبيت</span>
          </div>
        ) : shareStatus === 'needs_publish' ? (
          <div className="p-2.5 rounded-xl bg-[#FFF3E0] dark:bg-[#332412] border border-[#FFCC80] dark:border-[#66461E] text-[#7A3800] dark:text-[#FFCC80] text-xs font-bold flex items-start gap-2 text-right">
            <AlertCircle size={15} className="shrink-0 mt-0.5" />
            <span>
              تذكير: اضغط <strong>Share / Publish</strong> في أعلى AI Studio لتحديث النسخة العامة على رابط الهاتف.
            </span>
          </div>
        ) : null}

        <div
          ref={qrWrapperRef}
          className="inline-flex p-4 rounded-2xl bg-white border border-[#E0E2EC] shadow-sm"
        >
          <QRCodeSVG value={activeUrl} size={188} level="M" includeMargin />
        </div>

        <div
          dir="ltr"
          className="p-2.5 rounded-xl bg-[#F8FAFD] dark:bg-[#131924] border border-[#DADCE0] dark:border-[#39445C] text-xs font-mono text-[#1F1F1F] dark:text-[#E6EAF2] break-all select-all"
        >
          {activeUrl}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          <Button icon={Copy} onClick={handleCopy}>
            {linkMode === 'install' ? 'نسخ رابط التثبيت للمشرف' : 'نسخ رابط الفتح للمشرف'}
          </Button>
          <Button
            variant="secondary"
            icon={Link2}
            disabled={isShortening}
            onClick={handleShorten}
          >
            {isShortening ? 'جاري التقصير...' : 'رابط قصير سهل'}
          </Button>
          <Button variant="secondary" icon={ImageDown} onClick={handleDownloadQrPng}>
            حفظ QR كصورة
          </Button>
        </div>
      </div>
    </Modal>
  );
};

interface SupervisorSuggestionsModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: FirebaseUser | null;
  onNotify: (message: string, type?: 'success' | 'error') => void;
  onMessageStudent?: (target: {
    uid: string;
    fullName: string;
    level: StudentSuggestion['level'];
    className: string;
  }) => void;
}

export const SupervisorSuggestionsModal: React.FC<SupervisorSuggestionsModalProps> = ({
  isOpen,
  onClose,
  user,
  onNotify,
  onMessageStudent,
}) => {
  const [suggestions, setSuggestions] = useState<StudentSuggestion[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | 'new' | 'reviewed' | 'implemented'>('all');
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !user || !user.emailVerified) return;
    setIsLoading(true);
    const unsub = onSnapshot(
      collection(db, 'studentSuggestions'),
      (snap) => {
        const items = snap.docs
          .map((d) => d.data() as StudentSuggestion)
          .sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));
        setSuggestions(items);
        setIsLoading(false);
      },
      (error) => {
        setIsLoading(false);
        try {
          handleFirestoreError(error, OperationType.LIST, 'studentSuggestions');
        } catch {
          onNotify('لا تملك صلاحية قراءة جميع الاقتراحات أو تعذر الاتصال.', 'error');
        }
      }
    );
    return () => unsub();
  }, [isOpen, user?.uid, user?.emailVerified]);

  const handleUpdateStatus = async (
    item: StudentSuggestion,
    nextStatus: 'reviewed' | 'implemented'
  ) => {
    setBusyId(item.suggestionId);
    const path = `studentSuggestions/${item.suggestionId}`;
    try {
      await updateDoc(doc(db, 'studentSuggestions', item.suggestionId), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      onNotify(
        nextStatus === 'implemented'
          ? 'تم تعليم الاقتراح كـ «تم التنفيذ».'
          : 'تم تعليم الاقتراح كـ «تمت المراجعة».'
      );
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.UPDATE, path);
      } catch {
        onNotify('تعذر تحديث حالة الاقتراح.', 'error');
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (item: StudentSuggestion) => {
    setBusyId(item.suggestionId);
    const path = `studentSuggestions/${item.suggestionId}`;
    try {
      await deleteDoc(doc(db, 'studentSuggestions', item.suggestionId));
      onNotify('تم حذف الاقتراح.');
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.DELETE, path);
      } catch {
        onNotify('تعذر حذف الاقتراح.', 'error');
      }
    } finally {
      setBusyId(null);
    }
  };

  const filtered =
    statusFilter === 'all'
      ? suggestions
      : suggestions.filter((s) => s.status === statusFilter);

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="صندوق اقتراحات التلاميذ" maxWidth="2xl">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#EEF2FA] dark:bg-[#1E2534]">
            {(
              [
                { id: 'all', label: `الكل (${suggestions.length})` },
                {
                  id: 'new',
                  label: `جديد (${suggestions.filter((s) => s.status === 'new').length})`,
                },
                { id: 'reviewed', label: 'تمت المراجعة' },
                { id: 'implemented', label: 'تم التنفيذ' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  statusFilter === tab.id
                    ? 'bg-white dark:bg-[#171D29] text-[#1F1F1F] dark:text-[#E6EAF2] shadow-sm'
                    : 'text-[#444746] dark:text-[#B6C0D2]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {isLoading ? (
          <div className="py-10 flex items-center justify-center gap-2 text-sm font-bold text-[#747775]">
            <Loader2 size={18} className="animate-spin" />
            <span>جاري تحميل اقتراحات التلاميذ...</span>
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-10 text-center space-y-2 text-[#747775] dark:text-[#8F99AD]">
            <Lightbulb size={28} className="mx-auto opacity-60" />
            <p className="text-sm font-bold">لا توجد اقتراحات في هذا القسم حالياً.</p>
          </div>
        ) : (
          <div className="max-h-[55vh] overflow-y-auto custom-scroll space-y-2.5 pr-0.5">
            {filtered.map((item) => (
              <div
                key={item.suggestionId}
                className="p-3.5 rounded-2xl bg-[#F8FAFD] dark:bg-[#131924] border border-[#E0E2EC] dark:border-[#2C3548] space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5 font-bold text-[#1F1F1F] dark:text-[#E6EAF2]">
                    <span>{item.fullName}</span>
                    <span aria-hidden="true" className="text-[#747775]">·</span>
                    <span className="text-[#444746] dark:text-[#B6C0D2]">
                      {GRADE_LEVEL_LABELS[item.level]} ({item.className})
                    </span>
                    <span aria-hidden="true" className="text-[#747775]">·</span>
                    <span className="text-[#3949AB] dark:text-[#A4B7FF]">
                      {SUGGESTION_CATEGORY_LABELS[item.category]}
                    </span>
                  </div>
                  <span
                    className={`text-[11px] font-black ${
                      item.status === 'implemented'
                        ? 'text-[#006C4C] dark:text-[#6EE7B7]'
                        : item.status === 'reviewed'
                        ? 'text-[#3949AB] dark:text-[#A4B7FF]'
                        : 'text-[#B45309] dark:text-[#FCD34D]'
                    }`}
                  >
                    {item.status === 'implemented'
                      ? 'تم التنفيذ'
                      : item.status === 'reviewed'
                      ? 'تمت المراجعة'
                      : 'جديد'}
                  </span>
                </div>

                <p className="text-sm text-[#1F1F1F] dark:text-[#E6EAF2] leading-relaxed">
                  {item.message}
                </p>

                <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1">
                  {onMessageStudent && (
                    <Button
                      size="sm"
                      variant="secondary"
                      icon={Mail}
                      onClick={() => {
                        onClose();
                        onMessageStudent({
                          uid: item.uid,
                          fullName: item.fullName,
                          level: item.level,
                          className: item.className,
                        });
                      }}
                    >
                      رد برسالة
                    </Button>
                  )}
                  {item.status === 'new' && (
                    <Button
                      size="sm"
                      variant="tonal"
                      icon={CheckCircle2}
                      disabled={busyId === item.suggestionId}
                      onClick={() => handleUpdateStatus(item, 'reviewed')}
                    >
                      تمت المراجعة
                    </Button>
                  )}
                  {item.status !== 'implemented' && (
                    <Button
                      size="sm"
                      variant="secondary"
                      icon={Sparkles}
                      disabled={busyId === item.suggestionId}
                      onClick={() => handleUpdateStatus(item, 'implemented')}
                    >
                      تم التنفيذ
                    </Button>
                  )}
                  <button
                    type="button"
                    disabled={busyId === item.suggestionId}
                    onClick={() => handleDelete(item)}
                    title="حذف الاقتراح"
                    className="min-h-[34px] min-w-[34px] rounded-xl text-[#747775] hover:text-[#BA1A1A] hover:bg-[#FFDAD6]/50 inline-flex items-center justify-center transition-colors"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
};
