import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { GRADE_LEVEL_LABELS, OnlineExam, OnlineExamFileType, OnlineExamSubmission } from '../types';

export const EXAM_CHUNK_SIZE = 380_000; // safely below 450,000 rule limit & 1MB doc limit
export const MAX_EXAM_CHUNKS = 24;
export const MAX_PDF_UPLOAD_BYTES = 5.5 * 1024 * 1024; // ~5.5MB -> ~7.3MB base64 <= 20 chunks
export const MAX_DOCX_UPLOAD_BYTES = 10 * 1024 * 1024;

export interface ParsedExamUpload {
  fileName: string;
  fileType: OnlineExamFileType;
  payloadString: string;
  chunks: string[];
}

export function splitStringIntoChunks(raw: string, chunkSize = EXAM_CHUNK_SIZE): string[] {
  if (!raw) return [];
  const chunks: string[] = [];
  for (let i = 0; i < raw.length; i += chunkSize) {
    chunks.push(raw.slice(i, i + chunkSize));
  }
  return chunks;
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const blockSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += blockSize) {
    const slice = bytes.subarray(i, i + blockSize);
    parts.push(String.fromCharCode(...slice));
  }
  return btoa(parts.join(''));
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const clean = base64.includes(',') ? base64.split(',').pop() || '' : base64;
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function base64ToBlob(base64: string, mimeType: string): Blob {
  const bytes = base64ToUint8Array(base64);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy.buffer], { type: mimeType });
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  return arrayBufferToBase64(buffer);
}

/**
 * Sanitizes HTML produced by Word import or the student rich-text editor while
 * preserving formatting, colors, fonts, tables, superscripts/subscripts, inline SVG shapes, and data-URL images.
 */
const ALLOWED_HTML_TAGS = new Set([
  'div',
  'p',
  'span',
  'br',
  'b',
  'strong',
  'i',
  'em',
  'u',
  's',
  'sub',
  'sup',
  'ul',
  'ol',
  'li',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'th',
  'td',
  'img',
  'h1',
  'h2',
  'h3',
  'h4',
  'blockquote',
  'pre',
  'code',
  'hr',
]);

const DROP_SUBTREE_TAGS = new Set([
  'script',
  'style',
  'iframe',
  'object',
  'embed',
  'link',
  'meta',
  'base',
  'form',
  'input',
  'button',
  'textarea',
  'select',
  'option',
  'foreignobject',
  'template',
  'noscript',
]);

const ALLOWED_SVG_TAGS = new Set([
  'svg',
  'g',
  'path',
  'circle',
  'ellipse',
  'rect',
  'line',
  'polyline',
  'polygon',
  'text',
  'tspan',
  'defs',
  'marker',
]);

const ALLOWED_SVG_ATTRS = new Set([
  'viewbox',
  'width',
  'height',
  'xmlns',
  'd',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'points',
  'fill',
  'stroke',
  'stroke-width',
  'stroke-dasharray',
  'stroke-linecap',
  'stroke-linejoin',
  'opacity',
  'fill-opacity',
  'stroke-opacity',
  'transform',
  'font-size',
  'font-weight',
  'font-family',
  'text-anchor',
  'dominant-baseline',
  'dx',
  'dy',
  'id',
  'orient',
  'markerwidth',
  'markerheight',
  'refx',
  'refy',
  'marker-end',
  'marker-start',
  'dir',
  'class',
]);

const ALLOWED_CSS_PROPS = new Set([
  'color',
  'background-color',
  'font-weight',
  'font-style',
  'font-size',
  'font-family',
  'text-decoration',
  'text-align',
  'direction',
  'border',
  'border-collapse',
  'border-color',
  'border-width',
  'border-style',
  'padding',
  'margin',
  'width',
  'max-width',
  'height',
  'vertical-align',
  'white-space',
  'line-height',
  'display',
]);

function sanitizeCssStyle(rawStyle: string): string {
  const safeDecls: string[] = [];
  rawStyle.split(';').forEach((decl) => {
    const colonIdx = decl.indexOf(':');
    if (colonIdx <= 0) return;
    const prop = decl.slice(0, colonIdx).trim().toLowerCase();
    const val = decl.slice(colonIdx + 1).trim();
    if (!ALLOWED_CSS_PROPS.has(prop) || !val) return;
    if (/url\s*\(|expression\s*\(|javascript:|vbscript:|@import|-moz-binding|behavior\s*:/i.test(val)) {
      return;
    }
    if (/^[#a-zA-Z0-9\s.,()%+\-"'_]+$/.test(val)) {
      safeDecls.push(`${prop}: ${val}`);
    }
  });
  return safeDecls.join('; ');
}

function sanitizeSvgElementTree(svgRoot: Element, targetDoc: Document): SVGElement | null {
  const rebuildSvg = (node: Node): Node | null => {
    if (node.nodeType === Node.TEXT_NODE) {
      return targetDoc.createTextNode(node.textContent || '');
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return null;
    const el = node as Element;
    const tag = el.tagName.toLowerCase();
    if (DROP_SUBTREE_TAGS.has(tag) || !ALLOWED_SVG_TAGS.has(tag)) {
      return null;
    }
    const cleanEl = targetDoc.createElementNS('http://www.w3.org/2000/svg', tag);
    Array.from(el.attributes).forEach((attr) => {
      const name = attr.name.toLowerCase();
      const val = attr.value.trim();
      if (!ALLOWED_SVG_ATTRS.has(name)) return;
      if (name === 'marker-end' || name === 'marker-start') {
        if (/^url\(#[-_a-zA-Z0-9]+\)$/.test(val)) {
          cleanEl.setAttribute(attr.name, val);
        }
        return;
      }
      if (/url\s*\(|expression\s*\(|javascript:|vbscript:|data:/i.test(val)) return;
      cleanEl.setAttribute(attr.name, val);
    });
    Array.from(el.childNodes).forEach((child) => {
      const rebuilt = rebuildSvg(child);
      if (rebuilt) cleanEl.appendChild(rebuilt);
    });
    return cleanEl;
  };

  const rebuilt = rebuildSvg(svgRoot);
  return rebuilt && rebuilt.nodeType === Node.ELEMENT_NODE ? (rebuilt as SVGElement) : null;
}

function sanitizeImgDataUrl(rawSrc: string, targetDoc: Document): string | null {
  const val = rawSrc.replace(/[\u0000-\u0020]+/g, '').trim();
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-zA-Z0-9+/=]+$/i.test(val)) {
    return val;
  }
  const svgUtf8Match = rawSrc.trim().match(/^data:image\/svg\+xml(?:;charset=[^,;]+)?,(.*)$/i);
  const svgB64Match = rawSrc.trim().match(/^data:image\/svg\+xml;base64,([a-zA-Z0-9+/=\s]+)$/i);
  let svgText = '';
  try {
    if (svgUtf8Match) {
      svgText = decodeURIComponent(svgUtf8Match[1]);
    } else if (svgB64Match) {
      svgText = atob(svgB64Match[1].replace(/\s+/g, ''));
    } else {
      return null;
    }
  } catch {
    return null;
  }
  if (!svgText || svgText.length > 200_000) return null;
  const xmlParser = new DOMParser();
  const svgDoc = xmlParser.parseFromString(svgText, 'image/svg+xml');
  const root = svgDoc.documentElement;
  if (!root || root.tagName.toLowerCase() !== 'svg' || svgDoc.querySelector('parsererror')) {
    return null;
  }
  const cleanSvg = sanitizeSvgElementTree(root, targetDoc);
  if (!cleanSvg) return null;
  const serialized = new XMLSerializer().serializeToString(cleanSvg);
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(serialized)}`;
}

/**
 * Strictly sanitizes HTML produced by Word import or the student rich-text editor
 * using an allowlist DOM rebuilder while preserving safe formatting, colors, tables,
 * superscripts/subscripts, safe inline SVG shapes, and validated image data URLs.
 */
export function sanitizeExamHtml(rawHtml: string): string {
  if (!rawHtml || typeof document === 'undefined') return '';
  const parser = new DOMParser();
  const parsed = parser.parseFromString(`<div>${rawHtml}</div>`, 'text/html');
  const sourceRoot = parsed.body.firstElementChild;
  if (!sourceRoot) return '';

  const outDoc = document.implementation.createHTMLDocument('');
  const outRoot = outDoc.createElement('div');

  const appendSanitized = (srcNode: Node, destParent: Node) => {
    if (srcNode.nodeType === Node.TEXT_NODE) {
      destParent.appendChild(outDoc.createTextNode(srcNode.textContent || ''));
      return;
    }
    if (srcNode.nodeType !== Node.ELEMENT_NODE) return;

    const el = srcNode as Element;
    const tag = el.tagName.toLowerCase();

    if (DROP_SUBTREE_TAGS.has(tag)) return;

    if (tag === 'svg') {
      const cleanSvg = sanitizeSvgElementTree(el, outDoc);
      if (cleanSvg) destParent.appendChild(cleanSvg);
      return;
    }

    if (tag === 'font') {
      const span = outDoc.createElement('span');
      const color = (el.getAttribute('color') || '').trim();
      const styleParts: string[] = [];
      if (/^[#a-zA-Z0-9(),.\s%-]+$/.test(color) && !/url\(|expression\(/i.test(color)) {
        styleParts.push(`color: ${color}`);
      }
      const safeInlineStyle = sanitizeCssStyle(el.getAttribute('style') || '');
      if (safeInlineStyle) styleParts.push(safeInlineStyle);
      if (styleParts.length > 0) span.setAttribute('style', styleParts.join('; '));
      Array.from(el.childNodes).forEach((child) => appendSanitized(child, span));
      destParent.appendChild(span);
      return;
    }

    if (!ALLOWED_HTML_TAGS.has(tag)) {
      Array.from(el.childNodes).forEach((child) => appendSanitized(child, destParent));
      return;
    }

    const cleanEl = outDoc.createElement(tag);

    const dir = el.getAttribute('dir');
    if (dir && /^(rtl|ltr|auto)$/i.test(dir.trim())) {
      cleanEl.setAttribute('dir', dir.trim().toLowerCase());
    }

    const align = el.getAttribute('align');
    if (align && /^(left|right|center|justify)$/i.test(align.trim())) {
      cleanEl.setAttribute('align', align.trim().toLowerCase());
    }

    const safeStyle = sanitizeCssStyle(el.getAttribute('style') || '');
    if (safeStyle) {
      cleanEl.setAttribute('style', safeStyle);
    }

    if (tag === 'td' || tag === 'th') {
      const colspan = el.getAttribute('colspan');
      const rowspan = el.getAttribute('rowspan');
      if (colspan && /^\d{1,2}$/.test(colspan.trim())) cleanEl.setAttribute('colspan', colspan.trim());
      if (rowspan && /^\d{1,2}$/.test(rowspan.trim())) cleanEl.setAttribute('rowspan', rowspan.trim());
    }

    if (tag === 'img') {
      const rawSrc = el.getAttribute('src') || '';
      const cleanSrc = sanitizeImgDataUrl(rawSrc, outDoc);
      if (!cleanSrc) return;
      cleanEl.setAttribute('src', cleanSrc);
      const alt = el.getAttribute('alt');
      if (alt) cleanEl.setAttribute('alt', alt.slice(0, 200));
      const w = el.getAttribute('width');
      const h = el.getAttribute('height');
      if (w && /^\d{1,4}(?:px|%)?$/.test(w.trim())) cleanEl.setAttribute('width', w.trim());
      if (h && /^\d{1,4}(?:px|%)?$/.test(h.trim())) cleanEl.setAttribute('height', h.trim());
      destParent.appendChild(cleanEl);
      return;
    }

    Array.from(el.childNodes).forEach((child) => appendSanitized(child, cleanEl));
    destParent.appendChild(cleanEl);
  };

  Array.from(sourceRoot.childNodes).forEach((child) => appendSanitized(child, outRoot));
  return outRoot.innerHTML;
}

export function extractPlainTextFromHtml(html: string): string {
  if (!html || typeof document === 'undefined') return '';
  const div = document.createElement('div');
  div.innerHTML = html;
  return (div.textContent || div.innerText || '').replace(/\s+/g, ' ').trim();
}

/**
 * Parses an uploaded PDF or Word (.docx) exam file into chunked payload ready for Firestore.
 */
export async function parseUploadedExamFile(file: File): Promise<ParsedExamUpload> {
  const lower = file.name.toLowerCase();
  const isPdf = lower.endsWith('.pdf') || file.type === 'application/pdf';
  const isDocx =
    lower.endsWith('.docx') ||
    file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const isLegacyDoc = lower.endsWith('.doc') && !isDocx;

  if (isLegacyDoc) {
    throw new Error(
      'صيغة Word القديمة (.doc) غير مدعومة مباشرة. يرجى حفظ الملف بصيغة .docx أو PDF ثم رفعه.'
    );
  }

  if (!isPdf && !isDocx) {
    throw new Error('يرجى اختيار ملف اختبار بصيغة PDF (.pdf) أو Word (.docx) فقط.');
  }

  if (isPdf) {
    if (file.size > MAX_PDF_UPLOAD_BYTES) {
      throw new Error('حجم ملف PDF كبير جداً (الحد الأقصى 5.5 ميغابايت). يرجى ضغط الملف ثم المحاولة.');
    }
    const buffer = await file.arrayBuffer();
    const base64 = arrayBufferToBase64(buffer);
    const chunks = splitStringIntoChunks(base64);
    if (chunks.length === 0 || chunks.length > MAX_EXAM_CHUNKS) {
      throw new Error('تعذر تقسيم ملف PDF (الحجم يتجاوز الحد المسموح).');
    }
    return {
      fileName: file.name.slice(0, 160),
      fileType: 'pdf',
      payloadString: base64,
      chunks,
    };
  }

  // Word (.docx)
  if (file.size > MAX_DOCX_UPLOAD_BYTES) {
    throw new Error('حجم ملف Word كبير جداً (الحد الأقصى 10 ميغابايت).');
  }
  const arrayBuffer = await file.arrayBuffer();
  const mammothMod = await import('mammoth');
  const mammoth = mammothMod.default || mammothMod;
  const result = await mammoth.convertToHtml(
    { arrayBuffer },
    {
      includeDefaultStyleMap: true,
    }
  );
  const sanitized = sanitizeExamHtml(result.value || '');
  if (!sanitized.trim()) {
    throw new Error('لم يتم العثور على محتوى مقروء داخل ملف Word. تأكد أن الملف غير فارغ.');
  }
  const chunks = splitStringIntoChunks(sanitized);
  if (chunks.length === 0 || chunks.length > MAX_EXAM_CHUNKS) {
    throw new Error('محتوى ملف Word كبير جداً بعد التحويل (يتجاوز الحد المسموح).');
  }
  return {
    fileName: file.name.slice(0, 160),
    fileType: 'docx',
    payloadString: sanitized,
    chunks,
  };
}

export async function uploadExamChunks(examId: string, chunks: string[]): Promise<void> {
  for (let i = 0; i < chunks.length; i++) {
    await setDoc(doc(db, 'onlineExams', examId, 'chunks', `chunk_${i}`), {
      examId,
      chunkIndex: i,
      data: chunks[i],
    });
  }
}

export async function fetchExamPayload(examId: string, totalChunks: number): Promise<string> {
  const count = Math.max(1, Math.min(25, totalChunks));
  const reads = Array.from({ length: count }, (_, i) =>
    getDoc(doc(db, 'onlineExams', examId, 'chunks', `chunk_${i}`))
  );
  const snaps = await Promise.all(reads);
  const parts: string[] = [];
  for (let i = 0; i < snaps.length; i++) {
    const snap = snaps[i];
    if (!snap.exists()) {
      throw new Error('بعض أجزاء ملف الاختبار غير مكتملة على الخادم.');
    }
    const d = snap.data() as { data?: string };
    parts.push(d.data || '');
  }
  return parts.join('');
}

export async function uploadSubmissionPdfChunks(
  examId: string,
  submissionId: string,
  pdfBlob: Blob
): Promise<number> {
  const base64 = await blobToBase64(pdfBlob);
  const chunks = splitStringIntoChunks(base64);
  if (chunks.length === 0 || chunks.length > MAX_EXAM_CHUNKS) {
    throw new Error('حجم ملف PDF المُنشأ يتجاوز الحد المسموح للتخزين السحابي.');
  }
  for (let i = 0; i < chunks.length; i++) {
    await setDoc(
      doc(db, 'onlineExams', examId, 'submissions', submissionId, 'pdfChunks', `chunk_${i}`),
      {
        examId,
        submissionId,
        chunkIndex: i,
        data: chunks[i],
      }
    );
  }
  return chunks.length;
}

export async function fetchSubmissionPdfBlob(
  examId: string,
  submissionId: string,
  pdfChunksCount: number
): Promise<Blob | null> {
  if (!pdfChunksCount || pdfChunksCount <= 0) return null;
  const count = Math.min(25, pdfChunksCount);
  const snaps = await Promise.all(
    Array.from({ length: count }, (_, i) =>
      getDoc(doc(db, 'onlineExams', examId, 'submissions', submissionId, 'pdfChunks', `chunk_${i}`))
    )
  );
  const parts: string[] = [];
  for (const snap of snaps) {
    if (!snap.exists()) return null;
    const d = snap.data() as { data?: string };
    parts.push(d.data || '');
  }
  const combined = parts.join('');
  if (!combined) return null;
  return base64ToBlob(combined, 'application/pdf');
}

export function downloadBlobAsFile(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function escapeHtmlText(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDurationArabic(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m} د و ${s} ث`;
}

/**
 * Generates a crisp multi-page A4 RTL Arabic PDF from a student's exam submission.
 * Renders inside an isolated hidden iframe with standard HEX/RGB styles (zero Tailwind oklch issues)
 * so Arabic shaping, tables, colors, superscripts/subscripts, symbols, SVGs, and drawings look identical.
 */
export async function generateSubmissionPdfBlob(params: {
  exam: Pick<OnlineExam, 'examId' | 'title' | 'level' | 'supervisorName' | 'durationMinutes' | 'sections'>;
  submission: Pick<
    OnlineExamSubmission,
    'fullName' | 'className' | 'email' | 'answers' | 'autoSubmitted' | 'timeSpentSeconds' | 'grade' | 'maxGrade' | 'teacherFeedback'
  >;
}): Promise<Blob> {
  const { exam, submission } = params;
  const nowStr = new Date().toLocaleString('ar-DZ', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

  const sectionsHtml = submission.answers
    .map((ans, idx) => {
      const matchedSec = exam.sections.find((s) => s.id === ans.sectionId);
      const ptsBadge = matchedSec?.maxPoints
        ? `<span style="font-size:12px;font-weight:700;color:#1A237E;background:#E8EAF6;padding:3px 10px;border-radius:999px;">${matchedSec.maxPoints} نقاط</span>`
        : '';
      const safeBody = sanitizeExamHtml(ans.html || '').trim();
      const bodyMarkup = safeBody
        ? safeBody
        : '<p style="color:#757575;font-style:italic;margin:0;">لم يكتب التلميذ إجابة في هذا التمرين.</p>';

      return `
        <div data-pdf-block="section" style="margin-bottom:14px;border:1.5px solid #CBD5E1;border-radius:12px;overflow:hidden;background:#FFFFFF;">
          <div style="background:#F1F5F9;padding:10px 14px;border-bottom:1px solid #CBD5E1;display:flex;justify-content:space-between;align-items:center;">
            <div style="font-size:15px;font-weight:800;color:#0F172A;">
              ${idx + 1}. ${escapeHtmlText(ans.sectionTitle)}
            </div>
            ${ptsBadge}
          </div>
          <div class="answer-body" style="padding:14px 16px;font-size:14px;line-height:1.85;color:#111827;min-height:60px;">
            ${bodyMarkup}
          </div>
        </div>
      `;
    })
    .join('');

  const gradeSectionHtml =
    typeof submission.grade === 'number'
      ? `
        <div data-pdf-block="grade" style="margin-top:8px;padding:12px 16px;border-radius:12px;background:#ECFDF5;border:1.5px solid #6EE7B7;color:#065F46;">
          <div style="font-size:15px;font-weight:800;">
            العلامة الممنوحة: ${submission.grade} / ${submission.maxGrade || 20}
          </div>
          ${
            submission.teacherFeedback
              ? `<div style="margin-top:6px;font-size:13px;font-weight:600;">ملاحظة الأستاذ: ${escapeHtmlText(submission.teacherFeedback)}</div>`
              : ''
          }
        </div>
      `
      : '';

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.left = '-10000px';
  iframe.style.top = '0';
  iframe.style.width = '794px'; // A4 width at 96 DPI
  iframe.style.height = '1200px';
  iframe.style.border = '0';
  iframe.style.visibility = 'hidden';
  document.body.appendChild(iframe);

  try {
    const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!iframeDoc) {
      throw new Error('تعذر تهيئة محرك تصدير PDF.');
    }

    iframeDoc.open();
    iframeDoc.write(`<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 28px 32px;
      width: 794px;
      background: #FFFFFF;
      color: #111827;
      font-family: 'Cairo', 'Tajawal', 'Tahoma', 'Arial', sans-serif;
      direction: rtl;
    }
    .answer-body table {
      width: 100%;
      border-collapse: collapse;
      margin: 10px 0;
    }
    .answer-body th, .answer-body td {
      border: 1px solid #475569;
      padding: 6px 8px;
      text-align: right;
    }
    .answer-body th {
      background: #F1F5F9;
      font-weight: 700;
    }
    .answer-body img {
      max-width: 100%;
      height: auto;
      display: block;
      margin: 8px auto;
      border-radius: 6px;
    }
    .answer-body svg {
      max-width: 100%;
      height: auto;
      vertical-align: middle;
    }
    .answer-body sup { font-size: 0.72em; vertical-align: super; }
    .answer-body sub { font-size: 0.72em; vertical-align: sub; }
    .answer-body ul, .answer-body ol { padding-right: 22px; margin: 6px 0; }
    .answer-body p { margin: 4px 0; }
  </style>
</head>
<body>
  <div id="pdf-root">
    <div data-pdf-block="header" style="border-bottom:2.5px solid #1A237E;padding-bottom:14px;margin-bottom:16px;background:#FFFFFF;">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;">
        <div>
          <div style="font-size:12px;font-weight:700;color:#3949AB;margin-bottom:4px;">
            ورقة إجابة اختبار إلكتروني — ${escapeHtmlText(GRADE_LEVEL_LABELS[exam.level])}
          </div>
          <h1 style="margin:0;font-size:20px;font-weight:900;color:#0F172A;">
            ${escapeHtmlText(exam.title)}
          </h1>
        </div>
        <div style="text-align:left;font-size:11px;color:#475569;font-weight:700;">
          <div>رمز الاختبار: ${escapeHtmlText(exam.examId)}</div>
          <div>الأستاذ: ${escapeHtmlText(exam.supervisorName)}</div>
          <div>التاريخ: ${escapeHtmlText(nowStr)}</div>
        </div>
      </div>
      <div style="margin-top:12px;padding:10px 14px;border-radius:10px;background:#F8FAFC;border:1px solid #CBD5E1;display:flex;flex-wrap:wrap;justify-content:space-between;gap:10px;font-size:13px;font-weight:700;color:#1E293B;">
        <div>الاسم واللقب: <span style="color:#1A237E;">${escapeHtmlText(submission.fullName)}</span></div>
        <div>القسم: <span style="color:#1A237E;">${escapeHtmlText(submission.className)}</span></div>
        <div>المدة المستغرقة: <span>${escapeHtmlText(formatDurationArabic(submission.timeSpentSeconds))}</span></div>
        <div>طريقة الإرسال: <span style="color:${submission.autoSubmitted ? '#B45309' : '#047857'};">${submission.autoSubmitted ? 'تلقائي عند انتهاء الوقت' : 'تسليم يدوي'}</span></div>
      </div>
    </div>

    ${sectionsHtml}
    ${gradeSectionHtml}

    <div data-pdf-block="footer" style="margin-top:12px;padding-top:10px;border-top:1px dashed #CBD5E1;text-align:center;font-size:11px;color:#64748B;background:#FFFFFF;">
      تم إنشاء هذه الورقة تلقائياً وإرسالها إلكترونياً وبصيغة PDF إلى المشرف.
    </div>
  </div>
</body>
</html>`);
    iframeDoc.close();

    // Wait briefly for fonts & images inside the iframe to settle
    await new Promise((resolve) => setTimeout(resolve, 180));

    const rootEl = iframeDoc.getElementById('pdf-root') || iframeDoc.body;
    const totalHeight = Math.max(rootEl.scrollHeight + 56, 400);
    iframe.style.height = `${totalHeight}px`;

    const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
      import('html2canvas'),
      import('jspdf'),
    ]);

    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    const pageWidthMm = pdf.internal.pageSize.getWidth();
    const pageHeightMm = pdf.internal.pageSize.getHeight();
    const marginXMm = 8;
    const marginYMm = 8;
    const contentWidthMm = pageWidthMm - marginXMm * 2;
    const usableHeightMm = pageHeightMm - marginYMm * 2;

    const blocks = Array.from(rootEl.querySelectorAll<HTMLElement>('[data-pdf-block]'));
    const renderTargets = blocks.length > 0 ? blocks : [iframeDoc.body];

    let cursorYMm = marginYMm;
    let hasContentOnCurrentPage = false;

    for (const blockEl of renderTargets) {
      const blockHeightPx = Math.max(blockEl.offsetHeight, blockEl.scrollHeight, 20);
      const canvas = await html2canvas(blockEl, {
        scale: 1.6,
        useCORS: true,
        backgroundColor: '#FFFFFF',
        windowWidth: 794,
        windowHeight: blockHeightPx + 16,
      });

      const blockHeightMm = (canvas.height * contentWidthMm) / Math.max(1, canvas.width);

      // Keep intact blocks whole on one page whenever they fit inside a single A4 page
      if (blockHeightMm <= usableHeightMm) {
        if (hasContentOnCurrentPage && cursorYMm + blockHeightMm > pageHeightMm - marginYMm) {
          pdf.addPage();
          cursorYMm = marginYMm;
          hasContentOnCurrentPage = false;
        }
        const imgData = canvas.toDataURL('image/jpeg', 0.86);
        pdf.addImage(
          imgData,
          'JPEG',
          marginXMm,
          cursorYMm,
          contentWidthMm,
          blockHeightMm,
          undefined,
          'FAST'
        );
        cursorYMm += blockHeightMm + 3;
        hasContentOnCurrentPage = true;
        continue;
      }

      // Tall block (> 1 full page): start cleanly on a fresh page if space is tight, then slice per page
      if (hasContentOnCurrentPage && cursorYMm > marginYMm + 18) {
        pdf.addPage();
        cursorYMm = marginYMm;
        hasContentOnCurrentPage = false;
      }

      const pxPerMm = canvas.width / contentWidthMm;
      let srcY = 0;
      while (srcY < canvas.height) {
        const remainingMm = pageHeightMm - marginYMm - cursorYMm;
        const maxSlicePx = Math.max(20, Math.floor(remainingMm * pxPerMm));
        const sliceHeightPx = Math.min(canvas.height - srcY, maxSlicePx);
        const sliceHeightMm = sliceHeightPx / pxPerMm;

        const sliceCanvas = document.createElement('canvas');
        sliceCanvas.width = canvas.width;
        sliceCanvas.height = sliceHeightPx;
        const sliceCtx = sliceCanvas.getContext('2d');
        if (sliceCtx) {
          sliceCtx.fillStyle = '#FFFFFF';
          sliceCtx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
          sliceCtx.drawImage(
            canvas,
            0,
            srcY,
            canvas.width,
            sliceHeightPx,
            0,
            0,
            canvas.width,
            sliceHeightPx
          );
          const sliceImg = sliceCanvas.toDataURL('image/jpeg', 0.86);
          pdf.addImage(
            sliceImg,
            'JPEG',
            marginXMm,
            cursorYMm,
            contentWidthMm,
            sliceHeightMm,
            undefined,
            'FAST'
          );
        }

        srcY += sliceHeightPx;
        if (srcY < canvas.height) {
          pdf.addPage();
          cursorYMm = marginYMm;
          hasContentOnCurrentPage = false;
        } else {
          cursorYMm += sliceHeightMm + 3;
          hasContentOnCurrentPage = true;
        }
      }
    }

    return pdf.output('blob');
  } finally {
    if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
  }
}
