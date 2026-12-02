import React, { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import {
  FileText,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Download,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { OnlineExamFileType } from '../types';
import {
  base64ToBlob,
  base64ToUint8Array,
  downloadBlobAsFile,
  sanitizeExamHtml,
} from '../utils/onlineExamStorage';

interface ExamDocumentViewerProps {
  fileName: string;
  fileType: OnlineExamFileType;
  payload: string;
  loading?: boolean;
  error?: string;
}

function destroyPdfDocSafely(doc: PDFDocumentProxy | null): void {
  if (!doc) return;
  const destroyable = doc as unknown as { destroy?: () => Promise<void> | void };
  if (typeof destroyable.destroy === 'function') {
    Promise.resolve(destroyable.destroy()).catch(() => {});
  }
}

export const ExamDocumentViewer: React.FC<ExamDocumentViewerProps> = ({
  fileName,
  fileType,
  payload,
  loading = false,
  error = '',
}) => {
  const [zoom, setZoom] = useState<number>(1);
  const [pdfPageCount, setPdfPageCount] = useState<number>(0);
  const [pdfDocVersion, setPdfDocVersion] = useState<number>(0);
  const [pdfRenderError, setPdfRenderError] = useState<string>('');
  const [isRenderingPdf, setIsRenderingPdf] = useState<boolean>(false);

  const pdfContainerRef = useRef<HTMLDivElement | null>(null);
  const pdfDocRef = useRef<PDFDocumentProxy | null>(null);
  const activeRenderTasksRef = useRef<RenderTask[]>([]);

  // 1) Parse the PDF document ONCE per payload change and destroy on unmount/change
  useEffect(() => {
    if (fileType !== 'pdf' || !payload || loading) {
      if (pdfDocRef.current) {
        destroyPdfDocSafely(pdfDocRef.current);
        pdfDocRef.current = null;
      }
      setPdfPageCount(0);
      return;
    }

    let cancelled = false;
    let loadingTask: { destroy: () => Promise<void> | void; promise: Promise<PDFDocumentProxy> } | null =
      null;
    let loadedDoc: PDFDocumentProxy | null = null;

    setIsRenderingPdf(true);
    setPdfRenderError('');

    const loadPdfDocument = async () => {
      try {
        const [pdfjsLib, workerMod] = await Promise.all([
          import('pdfjs-dist'),
          import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
        ]);
        if (cancelled) return;
        pdfjsLib.GlobalWorkerOptions.workerSrc = workerMod.default;
        const bytes = base64ToUint8Array(payload);
        loadingTask = pdfjsLib.getDocument({ data: bytes });
        loadedDoc = await loadingTask.promise;
        if (cancelled) {
          destroyPdfDocSafely(loadedDoc);
          return;
        }
        if (pdfDocRef.current && pdfDocRef.current !== loadedDoc) {
          destroyPdfDocSafely(pdfDocRef.current);
        }
        pdfDocRef.current = loadedDoc;
        setPdfPageCount(loadedDoc.numPages);
        setPdfDocVersion((v) => v + 1);
      } catch (err) {
        if (!cancelled) {
          console.error('[ExamDocumentViewer] PDF load error:', err);
          setPdfRenderError('تعذر فتح ملف PDF. يمكنك تحميل الملف الأصلي وفتحه مباشرة.');
          setIsRenderingPdf(false);
        }
      }
    };

    void loadPdfDocument();

    return () => {
      cancelled = true;
      activeRenderTasksRef.current.forEach((t) => {
        try {
          t.cancel();
        } catch {
          // ignore
        }
      });
      activeRenderTasksRef.current = [];
      if (loadingTask) {
        try {
          void loadingTask.destroy();
        } catch {
          // ignore
        }
      }
      if (loadedDoc) {
        destroyPdfDocSafely(loadedDoc);
      }
      if (pdfDocRef.current) {
        destroyPdfDocSafely(pdfDocRef.current);
        pdfDocRef.current = null;
      }
    };
  }, [fileType, payload, loading]);

  // 2) Render pages from the cached PDFDocumentProxy when zoom or doc version changes
  useEffect(() => {
    const pdfDoc = pdfDocRef.current;
    if (fileType !== 'pdf' || !pdfDoc || loading || pdfDocVersion === 0) return;

    let cancelled = false;
    activeRenderTasksRef.current.forEach((t) => {
      try {
        t.cancel();
      } catch {
        // ignore
      }
    });
    activeRenderTasksRef.current = [];

    setIsRenderingPdf(true);
    setPdfRenderError('');

    const renderCachedPages = async () => {
      const container = pdfContainerRef.current;
      if (!container) return;

      try {
        const deviceScale = Math.min(window.devicePixelRatio || 1.5, 2);
        const containerWidth = container.clientWidth || 620;
        const fragment = document.createDocumentFragment();
        const pendingPages: Array<{ canvas: HTMLCanvasElement; pageNum: number }> = [];

        // Clear container once before streaming rendered canvases cleanly
        container.innerHTML = '';

        for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
          if (cancelled) return;
          const page = await pdfDoc.getPage(pageNum);
          if (cancelled) return;

          const baseViewport = page.getViewport({ scale: 1 });
          const targetCssWidth = Math.max(320, Math.min(820, containerWidth - 24));
          const fitScale = (targetCssWidth / baseViewport.width) * zoom;
          const renderViewport = page.getViewport({ scale: fitScale * deviceScale });

          const pageWrapper = document.createElement('div');
          pageWrapper.className =
            'bg-white rounded-xl shadow-sm border border-[#DADCE0] overflow-hidden mb-3 mx-auto';
          pageWrapper.style.width = `${Math.round(baseViewport.width * fitScale)}px`;
          pageWrapper.style.maxWidth = '100%';

          const canvas = document.createElement('canvas');
          canvas.width = Math.round(renderViewport.width);
          canvas.height = Math.round(renderViewport.height);
          canvas.style.width = '100%';
          canvas.style.height = 'auto';
          canvas.style.display = 'block';

          const ctx = canvas.getContext('2d');
          if (ctx) {
            const renderTask = page.render({ canvasContext: ctx, viewport: renderViewport, canvas });
            activeRenderTasksRef.current.push(renderTask);
            await renderTask.promise;
          }
          if (cancelled) return;

          pageWrapper.appendChild(canvas);
          container.appendChild(pageWrapper);
          pendingPages.push({ canvas, pageNum });
        }
        void fragment;
        void pendingPages;
      } catch (err: unknown) {
        const errName =
          err && typeof err === 'object' && 'name' in err
            ? String((err as { name?: unknown }).name)
            : '';
        if (!cancelled && errName !== 'RenderingCancelledException') {
          console.error('[ExamDocumentViewer] PDF page render error:', err);
          setPdfRenderError('تعذر عرض صفحات ملف PDF. يمكنك تحميل الملف الأصلي وفتحه مباشرة.');
        }
      } finally {
        if (!cancelled) {
          setIsRenderingPdf(false);
        }
      }
    };

    void renderCachedPages();

    return () => {
      cancelled = true;
      activeRenderTasksRef.current.forEach((t) => {
        try {
          t.cancel();
        } catch {
          // ignore
        }
      });
      activeRenderTasksRef.current = [];
    };
  }, [fileType, zoom, pdfDocVersion, loading]);

  const handleDownloadOriginal = () => {
    if (!payload) return;
    if (fileType === 'pdf') {
      const blob = base64ToBlob(payload, 'application/pdf');
      downloadBlobAsFile(blob, fileName || 'exam.pdf');
    } else {
      const safeTitle = (fileName || 'exam')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
      const htmlDoc = `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${safeTitle}</title></head><body style="font-family:Cairo,Tahoma,sans-serif;padding:24px;line-height:1.8;">${sanitizeExamHtml(payload)}</body></html>`;
      const blob = new Blob([htmlDoc], { type: 'text/html;charset=utf-8' });
      downloadBlobAsFile(blob, `${(fileName || 'exam').replace(/\.docx$/i, '')}.html`);
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0 bg-[#F4F6FB] dark:bg-[#111722] rounded-2xl border border-[#DADCE0] dark:border-[#283144] overflow-hidden">
      {/* Document Toolbar */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-white dark:bg-[#171D29] border-b border-[#E0E2EC] dark:border-[#2C3548]">
        <div className="flex items-center gap-2 min-w-0">
          <FileText size={16} className="text-[#3949AB] dark:text-[#A4B7FF] shrink-0" />
          <span className="text-xs font-black text-[#1F1F1F] dark:text-[#E6EAF2] truncate max-w-[200px]">
            {fileName || 'موضوع الاختبار'}
          </span>
          <span className="text-[11px] font-bold text-[#5F6368] dark:text-[#8F99AD] tabular-nums shrink-0">
            {fileType === 'pdf'
              ? pdfPageCount > 0
                ? `· PDF (${pdfPageCount} ${pdfPageCount === 1 ? 'صفحة' : 'صفحات'})`
                : '· PDF'
              : '· Word'}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.7, Number((z - 0.15).toFixed(2))))}
            title="تصغير"
            className="p-1.5 rounded-lg hover:bg-[#EEF2FA] dark:hover:bg-[#252E40] text-[#444746] dark:text-[#B6C0D2] transition-colors"
          >
            <ZoomOut size={15} />
          </button>
          <span className="text-[11px] font-bold text-[#444746] dark:text-[#B6C0D2] tabular-nums w-10 text-center">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.8, Number((z + 0.15).toFixed(2))))}
            title="تكبير"
            className="p-1.5 rounded-lg hover:bg-[#EEF2FA] dark:hover:bg-[#252E40] text-[#444746] dark:text-[#B6C0D2] transition-colors"
          >
            <ZoomIn size={15} />
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            title="حجم افتراضي"
            className="p-1.5 rounded-lg hover:bg-[#EEF2FA] dark:hover:bg-[#252E40] text-[#444746] dark:text-[#B6C0D2] transition-colors"
          >
            <RotateCcw size={14} />
          </button>
          {payload && (
            <button
              type="button"
              onClick={handleDownloadOriginal}
              title="تحميل نسخة من الموضوع"
              className="p-1.5 rounded-lg hover:bg-[#EEF2FA] dark:hover:bg-[#252E40] text-[#3949AB] dark:text-[#A4B7FF] transition-colors"
            >
              <Download size={15} />
            </button>
          )}
        </div>
      </div>

      {/* Document Content Area */}
      <div className="flex-1 min-h-0 overflow-auto custom-scroll p-3">
        {loading ? (
          <div className="h-full min-h-[220px] flex flex-col items-center justify-center gap-2 text-[#5F6368] dark:text-[#8F99AD]">
            <Loader2 size={28} className="animate-spin text-[#3949AB] dark:text-[#A4B7FF]" />
            <span className="text-xs font-bold">جاري تحميل موضوع الاختبار...</span>
          </div>
        ) : error ? (
          <div className="h-full min-h-[220px] flex flex-col items-center justify-center gap-2 text-[#BA1A1A] dark:text-[#FF8A80] text-center p-4">
            <AlertCircle size={28} />
            <p className="text-xs font-bold">{error}</p>
          </div>
        ) : fileType === 'pdf' ? (
          <div className="relative">
            {isRenderingPdf && (
              <div className="flex items-center justify-center gap-2 py-6 text-xs font-bold text-[#3949AB] dark:text-[#A4B7FF]">
                <Loader2 size={18} className="animate-spin" />
                <span>جاري تجهيز صفحات الاختبار...</span>
              </div>
            )}
            {pdfRenderError && (
              <div className="p-4 rounded-xl bg-[#FFDAD6] dark:bg-[#3B171B] text-[#93000A] dark:text-[#FFB4AB] text-xs font-bold text-center">
                {pdfRenderError}
              </div>
            )}
            <div ref={pdfContainerRef} className="w-full" />
          </div>
        ) : (
          <div
            className="mx-auto bg-white text-[#111827] rounded-xl shadow-sm border border-[#DADCE0] p-5 md:p-7 origin-top transition-transform [&_table]:w-full [&_table]:border-collapse [&_table]:my-3 [&_th]:border [&_th]:border-[#94A3B8] [&_th]:bg-[#F1F5F9] [&_th]:p-2 [&_td]:border [&_td]:border-[#94A3B8] [&_td]:p-2 [&_img]:max-w-full [&_img]:h-auto [&_img]:my-2 [&_h1]:text-xl [&_h1]:font-black [&_h2]:text-lg [&_h2]:font-bold [&_h3]:text-base [&_h3]:font-bold [&_p]:leading-relaxed [&_p]:my-1.5 [&_ul]:list-disc [&_ul]:pr-5 [&_ol]:list-decimal [&_ol]:pr-5"
            dir="rtl"
            style={{
              fontSize: `${Math.round(15 * zoom)}px`,
            }}
            dangerouslySetInnerHTML={{ __html: sanitizeExamHtml(payload) }}
          />
        )}
      </div>
    </div>
  );
};
