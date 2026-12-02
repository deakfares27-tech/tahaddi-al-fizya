import React, { useMemo, useState } from 'react';
import { GoogleAuthProvider, signInWithPopup } from 'firebase/auth';
import { CheckCircle2, Loader2, LogIn, ShieldCheck } from 'lucide-react';
import { auth, googleProvider } from '../firebaseAuth';
import { Button, Card } from './UI';

export const DesktopAuthBridge: React.FC = () => {
  const [status, setStatus] = useState<'idle' | 'signing_in' | 'redirecting' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = useState('');

  const { callbackUrl, nonce, isValid } = useMemo(() => {
    if (typeof window === 'undefined') {
      return { callbackUrl: '', nonce: '', isValid: false };
    }
    const params = new URLSearchParams(window.location.search);
    const rawCb = (params.get('callback') || '').trim();
    const rawNonce = (params.get('nonce') || '').trim();
    const cbOk = /^http:\/\/127\.0\.0\.1:\d{2,5}\/callback$/.test(rawCb);
    const nonceOk = /^[a-f0-9]{16,128}$/i.test(rawNonce);
    return {
      callbackUrl: rawCb,
      nonce: rawNonce,
      isValid: cbOk && nonceOk,
    };
  }, []);

  const submitFormBackToDesktop = (fields: Record<string, string>) => {
    const form = document.createElement('form');
    form.method = 'POST';
    form.action = callbackUrl;
    form.style.display = 'none';
    for (const [k, v] of Object.entries(fields)) {
      const input = document.createElement('input');
      input.type = 'hidden';
      input.name = k;
      input.value = v;
      form.appendChild(input);
    }
    document.body.appendChild(form);
    form.submit();
  };

  const handleStartGoogleLogin = async () => {
    if (!isValid) return;
    setStatus('signing_in');
    setErrorMsg('');
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const cred = GoogleAuthProvider.credentialFromResult(result);
      const idToken = cred?.idToken || '';
      const accessToken = cred?.accessToken || '';
      if (!idToken && !accessToken) {
        throw new Error('لم يتمكن المتصفح من استخراج رمز المصادقة من Google.');
      }
      setStatus('redirecting');
      submitFormBackToDesktop({
        nonce,
        idToken,
        accessToken,
      });
    } catch (err) {
      setStatus('error');
      const rawCode = (err as { code?: string })?.code || '';
      if (rawCode === 'auth/popup-closed-by-user') {
        setErrorMsg('تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية.');
      } else if (rawCode === 'auth/popup-blocked') {
        setErrorMsg('المتصفح منع النافذة المنبثقة. اسمح بالنوافذ المنبثقة ثم اضغط مرة أخرى.');
      } else {
        setErrorMsg(
          err instanceof Error && err.message
            ? err.message
            : 'تعذر تسجيل الدخول بحساب Google. حاول مجدداً.'
        );
      }
    }
  };

  return (
    <div
      className="min-h-screen flex items-center justify-center bg-[#F3F6FC] dark:bg-[#0F141D] p-4"
      dir="rtl"
    >
      <Card className="w-full max-w-md p-6 text-center space-y-4 bg-white dark:bg-[#171D29]">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-[#E8EAF6] dark:bg-[#252E52] text-[#3949AB] dark:text-[#A4B7FF] flex items-center justify-center">
          {status === 'redirecting' ? (
            <CheckCircle2 size={28} className="text-[#006C4C]" />
          ) : (
            <ShieldCheck size={28} />
          )}
        </div>

        <h1 className="text-xl font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
          ربط قاعدة البيانات لتطبيق المشرف
        </h1>

        {!isValid ? (
          <p className="text-xs font-bold text-[#BA1A1A] dark:text-[#FFB4AB]">
            رابط الربط غير صالح أو منتهي الصلاحية. يرجى الضغط على «ربط قاعدة البيانات» داخل تطبيق المشرف من جديد.
          </p>
        ) : status === 'redirecting' ? (
          <div className="space-y-2">
            <Loader2 size={24} className="mx-auto animate-spin text-[#006C4C]" />
            <p className="text-sm font-bold text-[#006C4C] dark:text-[#86EFAC]">
              تم تسجيل الدخول بنجاح! جاري إرسال التصريح إلى تطبيق المشرف على ويندوز...
            </p>
          </div>
        ) : (
          <>
            <p className="text-xs sm:text-sm text-[#444746] dark:text-[#B6C0D2] leading-relaxed">
              اضغط على الزر أدناه لاختيار حسابك في Google وإكمال ربط قاعدة البيانات بأمان داخل تطبيق سطح المكتب.
            </p>

            {errorMsg && (
              <div className="p-3 rounded-xl bg-[#FFDAD6] dark:bg-[#3B171B] text-xs font-bold text-[#93000A] dark:text-[#FFB4AB]">
                {errorMsg}
              </div>
            )}

            <Button
              fullWidth
              size="lg"
              icon={LogIn}
              disabled={status === 'signing_in'}
              onClick={() => void handleStartGoogleLogin()}
            >
              {status === 'signing_in'
                ? 'جاري تسجيل الدخول...'
                : 'تسجيل الدخول بحساب Google الآن'}
            </Button>
          </>
        )}
      </Card>
    </div>
  );
};
