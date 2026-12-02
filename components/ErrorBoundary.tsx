import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Button, Card } from './UI';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

interface TypedReactComponent {
  props: ErrorBoundaryProps;
  state: ErrorBoundaryState;
  setState: (next: Partial<ErrorBoundaryState>) => void;
}

const ReactComponentBase = React.Component as unknown as new (
  props: ErrorBoundaryProps
) => TypedReactComponent;

export class ErrorBoundary extends ReactComponentBase {
  state: ErrorBoundaryState = { hasError: false, errorMessage: '' };

  constructor(props: ErrorBoundaryProps) {
    super(props);
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message =
      error instanceof Error
        ? error.message
        : typeof error === 'string'
        ? error
        : 'حدث خطأ غير متوقع في التطبيق';
    return {
      hasError: true,
      errorMessage: message || 'حدث خطأ غير متوقع في التطبيق',
    };
  }

  componentDidCatch(error: Error, info: unknown) {
    console.error('Application ErrorBoundary caught:', error, info);
    const msg = error?.message || '';
    const isStaleChunkOrReactMismatch =
      msg.includes("reading 'useState'") ||
      msg.includes("reading 'useEffect'") ||
      msg.includes("reading 'useMemo'") ||
      msg.includes("reading 'useRef'") ||
      msg.includes("reading 'useContext'") ||
      msg.includes('Failed to fetch dynamically imported module') ||
      msg.includes('Importing a module script failed');
    if (isStaleChunkOrReactMismatch && typeof window !== 'undefined') {
      try {
        const key = 'vite_stale_chunk_reload_at';
        const last = Number(sessionStorage.getItem(key) || '0');
        const now = Date.now();
        if (!last || now - last > 15000) {
          sessionStorage.setItem(key, String(now));
          window.location.reload();
        }
      } catch {
        // ignore storage restrictions
      }
    }
  }

  render() {
    if (this.state.hasError) {
      let friendlyText = 'حدث خطأ غير متوقع أثناء تحميل الواجهة. اضغط لإعادة المحاولة.';
      if (this.state.errorMessage.includes('Quota exceeded')) {
        friendlyText =
          'تم تجاوز حصة القراءة/الكتابة اليومية المجانية لقاعدة البيانات. سيتم تجديد الحصة غداً.';
      } else if (this.state.errorMessage.includes('Missing or insufficient permissions')) {
        friendlyText = 'تعذر إتمام العملية بسبب صلاحيات الوصول في قاعدة البيانات.';
      }

      return (
        <div
          className="min-h-screen h-dvh w-full flex items-center justify-center bg-[#F3F6FC] dark:bg-[#0F141D] p-4 font-sans"
          dir="rtl"
        >
          <Card className="max-w-md w-full text-center space-y-4 p-6">
            <div className="w-14 h-14 mx-auto rounded-full bg-rose-100 dark:bg-[#3B171B] text-rose-600 dark:text-[#FFB4AB] flex items-center justify-center">
              <AlertTriangle size={28} />
            </div>
            <h2 className="text-xl font-black text-slate-800 dark:text-[#E6EAF2]">تنبيه النظام</h2>
            <p className="text-sm text-slate-600 dark:text-[#B6C0D2] leading-relaxed">{friendlyText}</p>
            <Button
              fullWidth
              icon={RotateCcw}
              onClick={() => {
                this.setState({ hasError: false, errorMessage: '' });
                window.location.reload();
              }}
            >
              إعادة تحميل المنصة
            </Button>
          </Card>
        </div>
      );
    }

    return this.props.children;
  }
}
