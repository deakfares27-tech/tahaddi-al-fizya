import React, { useEffect, useState } from 'react';
import { Download, Share, Smartphone, WifiOff, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const userAgent = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(userAgent));

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: !!deferredPrompt,
    isInstalled,
    isIOS,
    install,
  };
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 right-4 z-[65] flex items-center gap-2 rounded-2xl bg-[#B45309] px-3.5 py-2 text-xs font-bold text-white shadow-lg">
      <WifiOff size={14} className="shrink-0" />
      <span>أنت غير متصل بالإنترنت — قد تتأخر الإشعارات المباشرة</span>
    </div>
  );
};

interface PWAInstallButtonProps {
  compact?: boolean;
  fullWidth?: boolean;
  label?: string;
  autoOpenOnInstallParam?: boolean;
  appRole?: 'student' | 'supervisor';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  fullWidth = false,
  label,
  autoOpenOnInstallParam = false,
  appRole = 'student',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);
  const isSupervisor = appRole === 'supervisor';
  const resolvedLabel =
    label || (isSupervisor ? 'تثبيت تطبيق المشرف' : 'تثبيت التطبيق على الهاتف');

  useEffect(() => {
    if (!autoOpenOnInstallParam || isInstalled || typeof window === 'undefined') return;
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('install') === '1') {
        const timer = setTimeout(() => {
          setShowGuideModal(true);
        }, 450);
        return () => clearTimeout(timer);
      }
    } catch {
      // ignore
    }
  }, [autoOpenOnInstallParam, isInstalled]);

  // Hide automatically when already running as an installed standalone PWA
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuideModal(true);
  };

  const solidBtnClass = isSupervisor
    ? 'bg-[#3949AB] hover:bg-[#303F9F] text-white shadow-sm'
    : 'bg-[#0F766E] hover:bg-[#0D625B] text-white shadow-sm';
  const tonalBtnClass = isSupervisor
    ? 'bg-[#E8EAF6] dark:bg-[#252E52] hover:bg-[#DCE2FF] dark:hover:bg-[#303B66] border border-[#C5CAE9] dark:border-[#3E4C7A] text-[#1A237E] dark:text-[#DCE2FF]'
    : 'bg-[#E0F2F1] dark:bg-[#0F2E28] hover:bg-[#CCFBF1] dark:hover:bg-[#153D35] border border-[#99F6E4] dark:border-[#1E5B4F] text-[#005B52] dark:text-[#6EE7B7]';
  const accentTextClass = isSupervisor
    ? 'text-[#3949AB] dark:text-[#A4B7FF]'
    : 'text-[#0F766E] dark:text-[#6EE7B7]';
  const appDisplayName = isSupervisor ? 'تطبيق المشرف' : 'تطبيق التلميذ';

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        title={resolvedLabel}
        className={`md-ripple inline-flex items-center justify-center gap-1.5 rounded-xl font-bold transition-colors ${
          fullWidth
            ? 'w-full min-h-[44px] px-4 py-2.5 text-sm'
            : compact
            ? 'min-h-[40px] px-2.5 sm:px-3 text-xs'
            : 'min-h-[42px] px-3.5 py-2 text-xs sm:text-sm'
        } ${isInstallable ? solidBtnClass : tonalBtnClass}`}
      >
        <Download size={15} className="shrink-0" />
        <span className={compact ? 'hidden sm:inline' : ''}>{resolvedLabel}</span>
      </button>

      {showGuideModal && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 p-4"
          onClick={() => setShowGuideModal(false)}
        >
          <div
            className="w-full max-w-md rounded-[24px] bg-white dark:bg-[#171D29] border border-[#E0E2EC] dark:border-[#2C3548] p-5 sm:p-6 shadow-2xl space-y-4 text-right"
            dir="rtl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    isSupervisor
                      ? 'bg-[#E8EAF6] dark:bg-[#252E52] text-[#3949AB] dark:text-[#A4B7FF]'
                      : 'bg-[#E0F2F1] dark:bg-[#0F2E28] text-[#0F766E] dark:text-[#6EE7B7]'
                  }`}
                >
                  <Smartphone size={20} />
                </div>
                <h3 className="text-base sm:text-lg font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                  تثبيت {appDisplayName} على جهازك
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="min-h-[36px] min-w-[36px] rounded-full hover:bg-[#F3F6FC] dark:hover:bg-[#1E2534] text-[#747775] inline-flex items-center justify-center"
                aria-label="إغلاق"
              >
                <X size={18} />
              </button>
            </div>

            {isInstallable && (
              <button
                type="button"
                onClick={async () => {
                  const accepted = await install();
                  if (accepted) {
                    setShowGuideModal(false);
                  }
                }}
                className={`w-full min-h-[46px] rounded-xl text-sm font-black inline-flex items-center justify-center gap-2 transition-colors ${solidBtnClass}`}
              >
                <Download size={16} />
                <span>تثبيت {appDisplayName} الآن بضغطة واحدة</span>
              </button>
            )}

            {isIOS ? (
              <div className="p-3.5 rounded-2xl bg-[#F8FAFD] dark:bg-[#131924] border border-[#E0E2EC] dark:border-[#2C3548] space-y-2 text-xs sm:text-sm text-[#1F1F1F] dark:text-[#E6EAF2]">
                <p className={`font-black ${accentTextClass}`}>
                  خطوات التثبيت على هواتف iPhone و iPad (عبر Safari):
                </p>
                <ol className="list-decimal list-inside space-y-1.5 leading-relaxed">
                  <li>
                    افتح رابط {appDisplayName} في متصفح <strong>Safari</strong>.
                  </li>
                  <li className="flex items-center gap-1 flex-wrap">
                    <span>اضغط على أيقونة</span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white dark:bg-[#1E2534] border border-[#DADCE0] dark:border-[#39445C] text-xs font-bold">
                      <Share size={12} /> المشاركة
                    </span>
                    <span>أسفل الشاشة.</span>
                  </li>
                  <li>
                    اختر <strong>«إضافة إلى الشاشة الرئيسية» (Add to Home Screen)</strong> ثم اضغط <strong>إضافة</strong>.
                  </li>
                </ol>
              </div>
            ) : (
              <div className="space-y-3 text-xs sm:text-sm text-[#1F1F1F] dark:text-[#E6EAF2]">
                <div className="p-3.5 rounded-2xl bg-[#F8FAFD] dark:bg-[#131924] border border-[#E0E2EC] dark:border-[#2C3548] space-y-1.5">
                  <p className={`font-black ${accentTextClass}`}>
                    على هواتف Android (عبر Chrome):
                  </p>
                  <p className="leading-relaxed">
                    افتح رابط {appDisplayName} في <strong>Google Chrome</strong>، ثم اضغط قائمة النقاط الثلاث <strong>(⋮)</strong> أعلى المتصفح واختر <strong>«تثبيت التطبيق»</strong> أو <strong>«الإضافة إلى الشاشة الرئيسية»</strong>.
                  </p>
                </div>
                <div className="p-3.5 rounded-2xl bg-[#F8FAFD] dark:bg-[#131924] border border-[#E0E2EC] dark:border-[#2C3548] space-y-1.5">
                  <p className="font-black text-[#3949AB] dark:text-[#A4B7FF]">
                    على الحاسوب (Chrome / Edge):
                  </p>
                  <p className="leading-relaxed">
                    افتح الرابط في نافذة مستقلة (خارج إطار المعاينة) ثم اضغط على أيقونة <strong>التثبيت (+)</strong> في شريط العنوان بالأعلى.
                  </p>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuideModal(false)}
              className={`w-full min-h-[42px] rounded-xl text-sm font-black transition-colors ${
                isInstallable
                  ? 'bg-[#F3F6FC] dark:bg-[#1E2534] hover:bg-[#E0E2EC] dark:hover:bg-[#273146] text-[#1F1F1F] dark:text-[#E6EAF2]'
                  : solidBtnClass
              }`}
            >
              {isInstallable ? 'إغلاق' : 'فهمت'}
            </button>
          </div>
        </div>
      )}
    </>
  );
};
