import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User as FirebaseUser } from 'firebase/auth';
import { QRCodeSVG } from 'qrcode.react';
import {
  ArrowRight,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileArchive,
  Link2,
  LogIn,
  Monitor,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
} from 'lucide-react';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { Button, Card, Input } from './UI';
import { resolveApiUrl } from '../utils/apiClient';
import { db, signInSupervisorWithGoogle } from '../firebase';
import {
  DEFAULT_GITHUB_RELEASES_REPO,
  GitHubLatestReleaseResult,
  PublicAppReleaseConfigDoc,
  fetchLatestGitHubReleaseAssets,
  normalizeGitHubRepoInput,
} from '../utils/githubRelease';
import type { AppReleaseInfo } from '../types';

interface AppReleasePortalProps {
  user: FirebaseUser | null;
  isEmbeddedModal?: boolean;
  onBackHome?: () => void;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDateAr(ms: number): string {
  if (!ms) return 'الآن';
  try {
    return new Intl.DateTimeFormat('ar-DZ', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleString();
  }
}

export const AppReleasePortal: React.FC<AppReleasePortalProps> = ({
  user,
  isEmbeddedModal = false,
  onBackHome,
  onNotify,
}) => {
  const [releaseInfo, setReleaseInfo] = useState<AppReleaseInfo | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [versionInput, setVersionInput] = useState('1.0.0');
  const [notesInput, setNotesInput] = useState('');
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [showUploadPanel, setShowUploadPanel] = useState(false);
  const [savedReleaseConfig, setSavedReleaseConfig] = useState<PublicAppReleaseConfigDoc | null>(
    null
  );
  const [githubRelease, setGithubRelease] = useState<GitHubLatestReleaseResult | null>(null);
  const [githubRepoInput, setGithubRepoInput] = useState(DEFAULT_GITHUB_RELEASES_REPO);
  const [directApkUrlInput, setDirectApkUrlInput] = useState('');
  const [directWindowsUrlInput, setDirectWindowsUrlInput] = useState('');
  const [remoteNotesInput, setRemoteNotesInput] = useState('');
  const [isSavingRemoteConfig, setIsSavingRemoteConfig] = useState(false);
  const [githubLookupError, setGithubLookupError] = useState('');
  const [staticApkInfo, setStaticApkInfo] = useState<{ sizeBytes: number; url: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const portalUrl = useMemo(() => {
    if (typeof window === 'undefined') return '/download';
    const origin = window.location.origin.includes('://ais-dev-')
      ? window.location.origin.replace('://ais-dev-', '://ais-pre-')
      : window.location.origin;
    return `${origin.replace(/\/+$/, '')}/download`;
  }, []);

  const directApkUrl = useMemo(() => {
    if (typeof window === 'undefined') return '/api/app-release/download';
    const origin = window.location.origin.includes('://ais-dev-')
      ? window.location.origin.replace('://ais-dev-', '://ais-pre-')
      : window.location.origin;
    return `${origin.replace(/\/+$/, '')}/api/app-release/download`;
  }, []);

  const studentWebAppUrl = useMemo(() => {
    if (typeof window === 'undefined') return '/?student_app=1';
    const origin = window.location.origin.includes('://ais-dev-')
      ? window.location.origin.replace('://ais-dev-', '://ais-pre-')
      : window.location.origin;
    return `${origin.replace(/\/+$/, '')}/?student_app=1`;
  }, []);

  const isSupervisorSignedIn = Boolean(user && user.emailVerified);

  const fetchReleaseInfo = useCallback(async () => {
    setIsLoading(true);
    setGithubLookupError('');
    try {
      const [localInfoResult, remoteDocSnap, staticHead] = await Promise.all([
        (async () => {
          try {
            const resp = await fetch(resolveApiUrl('/api/app-release/info'), {
              cache: 'no-store',
            });
            const ctype = (resp.headers.get('content-type') || '').toLowerCase();
            if (resp.ok && ctype.includes('application/json')) {
              return (await resp.json()) as AppReleaseInfo;
            }
          } catch {
            // Static hosting (e.g. Netlify) has no local Express /api/app-release/info
          }
          return null;
        })(),
        getDoc(doc(db, 'appReleaseConfig', 'public')).catch(() => null),
        (async () => {
          try {
            const resp = await fetch('/downloads/tahaddi-al-fizya.apk', {
              method: 'HEAD',
              cache: 'no-store',
            });
            const ctype = (resp.headers.get('content-type') || '').toLowerCase();
            const len = Number(resp.headers.get('content-length') || '0');
            if (resp.ok && !ctype.includes('text/html') && len > 100_000) {
              return { sizeBytes: len, url: '/downloads/tahaddi-al-fizya.apk' };
            }
          } catch {
            // Ignore when APK isn't statically bundled
          }
          return null;
        })(),
      ]);

      setReleaseInfo(localInfoResult);
      setStaticApkInfo(staticHead);

      const remoteCfg = remoteDocSnap?.exists()
        ? (remoteDocSnap.data() as PublicAppReleaseConfigDoc)
        : null;
      setSavedReleaseConfig(remoteCfg);
      if (remoteCfg) {
        if (remoteCfg.githubRepo !== undefined) setGithubRepoInput(remoteCfg.githubRepo);
        if (remoteCfg.apkUrl !== undefined) setDirectApkUrlInput(remoteCfg.apkUrl);
        if (remoteCfg.windowsUrl !== undefined) setDirectWindowsUrlInput(remoteCfg.windowsUrl);
        if (remoteCfg.notes !== undefined) setRemoteNotesInput(remoteCfg.notes);
      }

      const effectiveRepo = normalizeGitHubRepoInput(
        remoteCfg?.githubRepo || DEFAULT_GITHUB_RELEASES_REPO
      );
      if (effectiveRepo) {
        try {
          const ghData = await fetchLatestGitHubReleaseAssets(effectiveRepo);
          setGithubRelease(ghData);
        } catch (ghErr) {
          setGithubRelease(null);
          setGithubLookupError(
            ghErr instanceof Error ? ghErr.message : 'تعذر قراءة بيانات الإصدار من GitHub.'
          );
        }
      } else {
        setGithubRelease(null);
      }
    } catch {
      onNotify('تعذر التحقق من معلومات نسخة التطبيق الحالية.', 'error');
    } finally {
      setIsLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void fetchReleaseInfo();
  }, [fetchReleaseInfo]);

  const resolvedApk = useMemo(() => {
    if (releaseInfo?.available) {
      return {
        available: true,
        url: directApkUrl,
        fileName: releaseInfo.fileName || 'tahaddi-al-fizya.apk',
        versionName: releaseInfo.versionName || '1.0.0',
        sizeBytes: releaseInfo.sizeBytes || 0,
        uploadedAtMs: releaseInfo.uploadedAtMs || 0,
        notes: releaseInfo.notes || '',
        originLabel: 'الخادم المحلي / السحابي',
      };
    }
    if (githubRelease?.apkAsset) {
      return {
        available: true,
        url: githubRelease.apkAsset.downloadUrl,
        fileName: githubRelease.apkAsset.name,
        versionName: githubRelease.versionName,
        sizeBytes: githubRelease.apkAsset.sizeBytes,
        uploadedAtMs: githubRelease.apkAsset.updatedAtMs || githubRelease.publishedAtMs,
        notes: savedReleaseConfig?.notes || githubRelease.notes,
        originLabel: `GitHub Releases (${githubRelease.repoSlug})`,
      };
    }
    if (staticApkInfo) {
      return {
        available: true,
        url: staticApkInfo.url,
        fileName: 'tahaddi-al-fizya.apk',
        versionName: '1.0.0',
        sizeBytes: staticApkInfo.sizeBytes,
        uploadedAtMs: 0,
        notes: savedReleaseConfig?.notes || 'نسخة تطبيق تحدي الفيزياء المرفوعة على الاستضافة (Android APK)',
        originLabel: 'استضافة الموقع المباشرة',
      };
    }
    const manualApk = (savedReleaseConfig?.apkUrl || '').trim();
    if (manualApk.startsWith('https://')) {
      return {
        available: true,
        url: manualApk,
        fileName: 'tahaddi-al-fizya.apk',
        versionName: '1.0.0',
        sizeBytes: 0,
        uploadedAtMs: 0,
        notes: savedReleaseConfig?.notes || '',
        originLabel: 'رابط تنزيل مباشر',
      };
    }
    return null;
  }, [releaseInfo, directApkUrl, githubRelease, staticApkInfo, savedReleaseConfig]);

  const resolvedWindows = useMemo(() => {
    if (githubRelease?.windowsAsset) {
      return {
        url: githubRelease.windowsAsset.downloadUrl,
        fileName: githubRelease.windowsAsset.name,
        versionName: githubRelease.versionName,
        sizeBytes: githubRelease.windowsAsset.sizeBytes,
      };
    }
    const manualWin = (savedReleaseConfig?.windowsUrl || '').trim();
    if (manualWin.startsWith('https://')) {
      return {
        url: manualWin,
        fileName: 'Istijwabi-Supervisor-Setup.exe',
        versionName: '1.0.0',
        sizeBytes: 0,
      };
    }
    return null;
  }, [githubRelease, savedReleaseConfig]);

  const handleSaveGitHubReleaseConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !user.emailVerified) {
      onNotify('يرجى تسجيل الدخول بحساب المشرف أولاً.', 'error');
      return;
    }

    const rawRepo = githubRepoInput.trim();
    const normalizedRepo = rawRepo ? normalizeGitHubRepoInput(rawRepo) : '';
    if (rawRepo && !normalizedRepo) {
      onNotify('صيغة مستودع GitHub غير صحيحة. مثال: username/tahaddi-al-fizya', 'error');
      return;
    }

    const cleanApkUrl = directApkUrlInput.trim();
    if (cleanApkUrl && !cleanApkUrl.startsWith('https://')) {
      onNotify('رابط APK المباشر يجب أن يبدأ بـ https://', 'error');
      return;
    }

    const cleanWinUrl = directWindowsUrlInput.trim();
    if (cleanWinUrl && !cleanWinUrl.startsWith('https://')) {
      onNotify('رابط نسخة ويندوز المباشر يجب أن يبدأ بـ https://', 'error');
      return;
    }

    setIsSavingRemoteConfig(true);
    try {
      if (normalizedRepo) {
        await fetchLatestGitHubReleaseAssets(normalizedRepo).catch((err) => {
          onNotify(
            err instanceof Error
              ? `${err.message} (سيتم حفظ الرابط ويمكنك رفع الـ Release لاحقًا)`
              : 'لم يتم العثور على Release بعد، تم حفظ المستودع.',
            'error'
          );
        });
      }

      await setDoc(doc(db, 'appReleaseConfig', 'public'), {
        githubRepo: normalizedRepo,
        apkUrl: cleanApkUrl,
        windowsUrl: cleanWinUrl,
        notes: remoteNotesInput.trim().slice(0, 300),
        updatedAt: serverTimestamp(),
      });

      onNotify('تم حفظ إعدادات التوزيع السحابي (GitHub Releases / الروابط المباشرة) بنجاح!');
      await fetchReleaseInfo();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذر حفظ إعدادات التوزيع.', 'error');
    } finally {
      setIsSavingRemoteConfig(false);
    }
  };

  const handleCopyText = async (val: string, label: string) => {
    try {
      await navigator.clipboard.writeText(val);
      onNotify(`تم نسخ ${label} بنجاح!`);
    } catch {
      onNotify('تعذر النسخ التلقائي، انسخ الرابط يدوياً.', 'error');
    }
  };

  const handleUploadApk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !user.emailVerified) {
      onNotify('يجب تسجيل الدخول بحساب المشرف لرفع نسخة جديدة.', 'error');
      return;
    }
    if (!selectedFile) {
      onNotify('يرجى اختيار ملف APK أولاً.', 'error');
      return;
    }
    if (
      !selectedFile.name.toLowerCase().endsWith('.apk') &&
      !selectedFile.name.toLowerCase().endsWith('.zip')
    ) {
      onNotify('يرجى اختيار ملف بصيغة .apk أو .zip فقط.', 'error');
      return;
    }

    try {
      const token = await user.getIdToken();
      const params = new URLSearchParams({
        fileName: selectedFile.name,
        version: versionInput.trim() || '1.0.0',
        notes: notesInput.trim(),
      });
      const targetUrl = resolveApiUrl(`/api/app-release/upload?${params.toString()}`);

      setUploadProgress(0);

      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', targetUrl, true);
        xhr.setRequestHeader('Authorization', `Bearer ${token}`);
        xhr.setRequestHeader('Content-Type', 'application/octet-stream');

        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable && ev.total > 0) {
            setUploadProgress(Math.min(99, Math.round((ev.loaded / ev.total) * 100)));
          }
        };

        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            try {
              const parsed = JSON.parse(xhr.responseText) as {
                ok?: boolean;
                release?: AppReleaseInfo;
              };
              if (parsed.release) {
                setReleaseInfo(parsed.release);
              }
            } catch {
              // ignore parse
            }
            setUploadProgress(100);
            resolve();
          } else {
            let errMsg = 'تعذر رفع ملف التطبيق.';
            try {
              const errJson = JSON.parse(xhr.responseText) as { error?: string };
              if (errJson.error) errMsg = errJson.error;
            } catch {
              // ignore
            }
            reject(new Error(errMsg));
          }
        };

        xhr.onerror = () => reject(new Error('انقطع الاتصال أثناء رفع ملف APK.'));
        xhr.send(selectedFile);
      });

      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      onNotify('تم رفع ملف تطبيق تحدي الفيزياء وتحديث رابط التحميل بنجاح!');
      void fetchReleaseInfo();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذر رفع الملف.';
      onNotify(msg, 'error');
    } finally {
      setTimeout(() => setUploadProgress(null), 700);
    }
  };

  const handleDeleteUploaded = async () => {
    if (!user || !user.emailVerified) return;
    setIsDeleting(true);
    try {
      const token = await user.getIdToken();
      const resp = await fetch(resolveApiUrl('/api/app-release'), {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!resp.ok) {
        const errJson = (await resp.json().catch(() => ({}))) as { error?: string };
        throw new Error(errJson.error || 'تعذر حذف النسخة المرفوعة.');
      }
      const data = (await resp.json()) as { release?: AppReleaseInfo };
      if (data.release) setReleaseInfo(data.release);
      onNotify('تمت إزالة النسخة المرفوعة والرجوع إلى النسخة الافتراضية.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذر الحذف.', 'error');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className={isEmbeddedModal ? 'space-y-4' : 'max-w-3xl mx-auto w-full py-4 px-3 space-y-4'} dir="rtl">
      {!isEmbeddedModal && onBackHome && (
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white dark:bg-[#171D29] border border-[#DADCE0] dark:border-[#2C3548] text-xs font-bold text-[#3949AB] dark:text-[#A4B7FF]"
          >
            <ArrowRight size={14} />
            <span>العودة</span>
          </button>
          <span className="text-xs font-bold text-[#5F6368] dark:text-[#8F99AD]">
            مركز توزيع تطبيق تحدي الفيزياء
          </span>
        </div>
      )}

      {/* Download Card */}
      <Card className="p-4 sm:p-5 bg-white dark:bg-[#171D29] border border-[#E0E2EC] dark:border-[#2C3548] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#E0E2EC] dark:border-[#2C3548]">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-[#E6F4EA] dark:bg-[#0F2E24] text-[#0F766E] dark:text-[#6EE7B7] flex items-center justify-center shrink-0">
              <Smartphone size={24} />
            </div>
            <div>
              <h2 className="text-lg font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                تحميل تطبيق «تحدي الفيزياء»
              </h2>
              <p className="text-xs text-[#5F6368] dark:text-[#8F99AD]">
                رابط موحّد لتحميل أحدث نسخة من التطبيق وتوزيعها على التلاميذ
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            icon={RefreshCw}
            onClick={() => void fetchReleaseInfo()}
            disabled={isLoading}
          >
            تحديث
          </Button>
        </div>

        {isLoading ? (
          <div className="py-8 text-center text-xs font-bold text-[#5F6368] dark:text-[#8F99AD]">
            جاري التحقق من نسخة التطبيق المتاحة...
          </div>
        ) : resolvedApk || resolvedWindows ? (
          <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-4 items-center">
            <div className="space-y-3">
              {resolvedApk && (
                <div className="p-3 rounded-2xl bg-[#F8FAFD] dark:bg-[#131924] border border-[#E0E2EC] dark:border-[#2C3548] space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#5F6368] dark:text-[#8F99AD]">مصدر التنزيل:</span>
                    <span className="font-black text-[#3949AB] dark:text-[#A4B7FF]" dir="auto">
                      {resolvedApk.originLabel}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#5F6368] dark:text-[#8F99AD]">اسم الملف:</span>
                    <span className="font-black text-[#1F1F1F] dark:text-[#E6EAF2]" dir="ltr">
                      {resolvedApk.fileName}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#5F6368] dark:text-[#8F99AD]">الإصدار والحجم:</span>
                    <span className="font-bold text-[#0F766E] dark:text-[#6EE7B7]" dir="ltr">
                      v{resolvedApk.versionName}
                      {resolvedApk.sizeBytes > 0 ? ` · ${formatBytes(resolvedApk.sizeBytes)}` : ''}
                    </span>
                  </div>
                  {resolvedApk.uploadedAtMs > 0 && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#5F6368] dark:text-[#8F99AD]">تاريخ التحديث:</span>
                      <span className="font-bold text-[#1F1F1F] dark:text-[#E6EAF2]">
                        {formatDateAr(resolvedApk.uploadedAtMs)}
                      </span>
                    </div>
                  )}
                  {resolvedApk.notes && (
                    <p className="pt-1 border-t border-[#E0E2EC] dark:border-[#2C3548] text-[#444746] dark:text-[#B6C0D2] font-medium">
                      {resolvedApk.notes}
                    </p>
                  )}
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                {resolvedApk && (
                  <a
                    href={resolvedApk.url}
                    download={resolvedApk.fileName || 'tahaddi-al-fizya.apk'}
                    target={resolvedApk.url.startsWith('https://') ? '_blank' : undefined}
                    rel={resolvedApk.url.startsWith('https://') ? 'noopener noreferrer' : undefined}
                    className="flex-1 min-w-[200px] inline-flex items-center justify-center gap-2 px-4 py-3 rounded-2xl bg-[#0F766E] hover:bg-[#0D655E] text-white font-black text-sm shadow-sm transition-colors"
                  >
                    <Download size={18} />
                    <span>تحميل تطبيق التلميذ (APK)</span>
                  </a>
                )}
                {resolvedWindows && (
                  <a
                    href={resolvedWindows.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 min-w-[200px] inline-flex items-center justify-center gap-2 px-4 py-3 rounded-2xl bg-[#B91C1C] hover:bg-[#991B1B] text-white font-black text-sm shadow-sm transition-colors"
                  >
                    <Monitor size={18} />
                    <span>
                      تحميل تطبيق المشرف للويندوز ({resolvedWindows.sizeBytes > 0 ? formatBytes(resolvedWindows.sizeBytes) : 'EXE'})
                    </span>
                  </a>
                )}
                <Button
                  type="button"
                  variant="secondary"
                  icon={Copy}
                  onClick={() => void handleCopyText(portalUrl, 'رابط صفحة التحميل والرفع')}
                >
                  نسخ رابط الصفحة
                </Button>
                {resolvedApk && (
                  <Button
                    type="button"
                    variant="ghost"
                    icon={Copy}
                    onClick={() => void handleCopyText(resolvedApk.url, 'رابط التحميل المباشر للملف')}
                  >
                    نسخ رابط APK المباشر
                  </Button>
                )}
              </div>

              <div className="p-2.5 rounded-xl bg-[#EEF2FA] dark:bg-[#1E2534] text-[11px] font-bold text-[#1A237E] dark:text-[#DCE2FF] leading-relaxed">
                <strong>أجهزة Android:</strong> بعد تحميل ملف APK افتحه واسمح بالتثبيت من المتصفح.
                <br />
                <strong>أجهزة iPhone:</strong> افتح رابط التطبيق (
                <a
                  href={studentWebAppUrl}
                  className="underline text-[#0F766E] dark:text-[#6EE7B7]"
                >
                  تحدي الفيزياء
                </a>
                ) في Safari ثم اختر «مشاركة ← إضافة إلى الشاشة الرئيسية».
              </div>
            </div>

            <div className="flex flex-col items-center gap-1.5 p-3 rounded-2xl bg-white border border-[#E0E2EC] mx-auto">
              <QRCodeSVG value={portalUrl} size={138} level="M" includeMargin />
              <span className="text-[10px] font-bold text-[#444746]">امسح لتحميل التطبيق</span>
            </div>
          </div>
        ) : (
          <div className="p-5 rounded-2xl bg-[#FFF3E0] dark:bg-[#2F2112] border border-[#FFCC80] dark:border-[#66461E] text-center space-y-2">
            <FileArchive size={28} className="mx-auto text-[#E65100] dark:text-[#FFB74D]" />
            <p className="text-sm font-black text-[#7A3800] dark:text-[#FFCC80]">
              لا يوجد رابط تنزيل مفعّل بعد على الاستضافة السحابية
            </p>
            <p className="text-xs text-[#7A3800]/90 dark:text-[#FFCC80]/90">
              {githubLookupError
                ? githubLookupError
                : 'يمكن للمشرف ربط مستودع GitHub Releases أدناه (مجانًا حتى 2 GB للملف) أو رفع ملف APK محليًا.'}
            </p>
          </div>
        )}
      </Card>

      {/* Supervisor Cloud Releases (GitHub Releases + Direct HTTPS Links) */}
      <Card className="p-4 sm:p-5 bg-white dark:bg-[#171D29] border border-[#E0E2EC] dark:border-[#2C3548] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Link2 size={18} className="text-[#0F766E] dark:text-[#6EE7B7]" />
            <div>
              <h3 className="text-sm sm:text-base font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                ربط التنزيل عبر GitHub Releases (الأفضل لاستضافة Netlify)
              </h3>
              <p className="text-[11px] font-bold text-[#5F6368] dark:text-[#8F99AD]">
                يسحب آخر إصدار من ملفات APK وWindows EXE تلقائيًا عبر GitHub API دون الضغط على Netlify.
              </p>
            </div>
          </div>
          {githubRelease?.releasePageUrl && (
            <a
              href={githubRelease.releasePageUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#E6F4EA] dark:bg-[#0F2E24] text-[#0F766E] dark:text-[#6EE7B7] text-xs font-black"
            >
              <ExternalLink size={12} />
              <span>آخر إصدار v{githubRelease.versionName}</span>
            </a>
          )}
        </div>

        {isSupervisorSignedIn && (
          <form onSubmit={handleSaveGitHubReleaseConfig} className="space-y-3 pt-2 border-t border-[#E0E2EC] dark:border-[#2C3548]">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-xs font-bold text-[#444746] dark:text-[#B6C0D2]">
                  مستودع GitHub (مثال: username/tahaddi-al-fizya)
                </label>
                <Input
                  value={githubRepoInput}
                  onChange={(e) => setGithubRepoInput(e.target.value)}
                  placeholder="username/tahaddi-al-fizya"
                  dir="ltr"
                  maxLength={120}
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-bold text-[#444746] dark:text-[#B6C0D2]">
                  ملاحظات تظهر للتلميذ (اختياري)
                </label>
                <Input
                  value={remoteNotesInput}
                  onChange={(e) => setRemoteNotesInput(e.target.value)}
                  placeholder="مثال: يتضمن التحديات الستة الجديدة"
                  maxLength={300}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-xs font-bold text-[#444746] dark:text-[#B6C0D2]">
                  رابط APK مباشر بديل (اختياري — https://)
                </label>
                <Input
                  value={directApkUrlInput}
                  onChange={(e) => setDirectApkUrlInput(e.target.value)}
                  placeholder="https://github.com/.../tahaddi-al-fizya.apk"
                  dir="ltr"
                  maxLength={500}
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-bold text-[#444746] dark:text-[#B6C0D2]">
                  رابط Windows EXE مباشر بديل (اختياري — https://)
                </label>
                <Input
                  value={directWindowsUrlInput}
                  onChange={(e) => setDirectWindowsUrlInput(e.target.value)}
                  placeholder="https://github.com/.../Istijwabi-Supervisor-Setup-1.0.0.exe"
                  dir="ltr"
                  maxLength={500}
                />
              </div>
            </div>

            <div className="p-2.5 rounded-xl bg-[#F8FAFD] dark:bg-[#131924] border border-[#E0E2EC] dark:border-[#2C3548] text-[11px] text-[#444746] dark:text-[#B6C0D2] leading-relaxed">
              <strong>خطوات التفعيل السريعة على GitHub:</strong> أنشئ مستودعًا عامًا في GitHub، ثم من تبويب <strong>Releases ← Draft a new release</strong> اسحب وأفلت الملفين <code>tahaddi-al-fizya.apk</code> و<code>Istijwabi-Supervisor-Setup-1.0.0.exe</code> وانشر الإصدار، ثم ضع اسم المستودع أعلاه واضغط حفظ.
            </div>

            <div className="flex justify-end">
              <Button
                type="submit"
                icon={CheckCircle2}
                disabled={isSavingRemoteConfig}
              >
                {isSavingRemoteConfig ? 'جاري الفحص والحفظ...' : 'فحص وحفظ رابط GitHub Releases'}
              </Button>
            </div>
          </form>
        )}
      </Card>

      {/* Supervisor Upload Section (Local Express Server) */}
      <Card className="p-4 sm:p-5 bg-white dark:bg-[#171D29] border border-[#E0E2EC] dark:border-[#2C3548] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck size={18} className="text-[#3949AB] dark:text-[#A4B7FF]" />
            <h3 className="text-sm sm:text-base font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
              رفع ملف APK مباشرة للخادم المحلي (للمشرف)
            </h3>
          </div>
          {!isSupervisorSignedIn ? (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              icon={LogIn}
              onClick={() => void signInSupervisorWithGoogle()}
            >
              دخول المشرف للرفع والربط
            </Button>
          ) : (
            <button
              type="button"
              onClick={() => setShowUploadPanel((v) => !v)}
              className="px-3 py-1.5 rounded-full bg-[#EEF2FA] dark:bg-[#252E52] text-[#3949AB] dark:text-[#A4B7FF] text-xs font-black"
            >
              {showUploadPanel ? 'إخفاء نموذج الرفع المحلي' : 'فتح نموذج الرفع المحلي'}
            </button>
          )}
        </div>

        {(isEmbeddedModal || showUploadPanel) && isSupervisorSignedIn && (
          <form onSubmit={handleUploadApk} className="space-y-3 pt-2 border-t border-[#E0E2EC] dark:border-[#2C3548]">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-xs font-bold text-[#444746] dark:text-[#B6C0D2]">
                  اختر ملف التطبيق (.apk)
                </label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".apk,.zip,application/vnd.android.package-archive"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                  className="block w-full text-xs text-[#444746] dark:text-[#B6C0D2] file:ml-2 file:py-2 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-black file:bg-[#3949AB] file:text-white hover:file:bg-[#303F9F]"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-bold text-[#444746] dark:text-[#B6C0D2]">
                  رقم الإصدار
                </label>
                <Input
                  value={versionInput}
                  onChange={(e) => setVersionInput(e.target.value)}
                  placeholder="مثال: 1.2.0"
                  maxLength={32}
                  dir="ltr"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-bold text-[#444746] dark:text-[#B6C0D2]">
                ملاحظات التحديث (اختياري)
              </label>
              <Input
                value={notesInput}
                onChange={(e) => setNotesInput(e.target.value)}
                placeholder="مثال: نسخة تحدي الفيزياء المحدثة مع ميزة الحظر والرسالة الترحيبية"
                maxLength={300}
              />
            </div>

            {uploadProgress !== null && (
              <div className="space-y-1">
                <div className="w-full h-2.5 rounded-full bg-[#E0E2EC] dark:bg-[#2C3548] overflow-hidden">
                  <div
                    className="h-full bg-[#0F766E] transition-all duration-200"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
                <p className="text-[11px] font-bold text-[#0F766E] dark:text-[#6EE7B7]">
                  جاري رفع التطبيق: {uploadProgress}%
                </p>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] font-bold text-[#5F6368] dark:text-[#8F99AD]">
                رابط المشاركة الثابت للرفع والتحميل:{' '}
                <span className="font-mono text-[#3949AB] dark:text-[#A4B7FF]" dir="ltr">
                  {portalUrl}
                </span>
              </div>

              <div className="flex items-center gap-2">
                {releaseInfo?.source === 'uploaded' && (
                  <Button
                    type="button"
                    variant="danger"
                    size="sm"
                    icon={Trash2}
                    disabled={isDeleting || uploadProgress !== null}
                    onClick={() => void handleDeleteUploaded()}
                  >
                    {isDeleting ? 'جاري الحذف...' : 'حذف النسخة المرفوعة'}
                  </Button>
                )}
                <Button
                  type="submit"
                  icon={uploadProgress === 100 ? CheckCircle2 : Upload}
                  disabled={!selectedFile || uploadProgress !== null}
                >
                  {uploadProgress !== null ? 'جاري الرفع...' : 'رفع ونشر التطبيق الآن'}
                </Button>
              </div>
            </div>
          </form>
        )}
      </Card>
    </div>
  );
};
