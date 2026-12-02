import React, { useEffect, useRef, useState } from 'react';
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  AlignRight,
  AlignCenter,
  AlignLeft,
  List,
  ListOrdered,
  Superscript,
  Subscript,
  Table2,
  Shapes,
  Palette,
  Highlighter,
  Undo2,
  Redo2,
  ArrowLeftRight,
  PenTool,
  Sigma,
  Parentheses,
  Eraser,
  X,
  Check,
  Trash2,
  Circle,
  Square,
  Minus,
  MoveUpRight,
  Type,
  Plus,
} from 'lucide-react';
import { Button } from './UI';
import { sanitizeExamHtml } from '../utils/onlineExamStorage';

interface RichScienceEditorProps {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  disabled?: boolean;
  minHeightClass?: string;
}

type PopoverKind =
  | null
  | 'color'
  | 'highlight'
  | 'brackets'
  | 'arrows'
  | 'symbols'
  | 'table'
  | 'shapes';

type DrawTool = 'pen' | 'line' | 'arrow' | 'rect' | 'circle' | 'text' | 'eraser';

const FONT_FAMILIES = [
  { label: 'Cairo (افتراضي)', value: 'Cairo, sans-serif' },
  { label: 'Tajawal', value: 'Tajawal, Cairo, sans-serif' },
  { label: 'Amiri (تقليدي)', value: 'Amiri, Georgia, serif' },
  { label: 'Tahoma', value: 'Tahoma, sans-serif' },
  { label: 'Arial', value: 'Arial, sans-serif' },
  { label: 'أحادي (معادلات)', value: '"Courier New", monospace' },
];

const FONT_SIZES = [
  { label: '12', value: '12px' },
  { label: '14', value: '14px' },
  { label: '16', value: '16px' },
  { label: '18', value: '18px' },
  { label: '22', value: '22px' },
  { label: '26', value: '26px' },
];

const TEXT_COLORS = [
  '#111827',
  '#1A237E',
  '#DC2626',
  '#059669',
  '#D97706',
  '#7C3AED',
  '#0284C7',
  '#BE185D',
  '#475569',
];

const HIGHLIGHT_COLORS = [
  { label: 'بدون', value: 'transparent' },
  { label: 'أصفر', value: '#FEF08A' },
  { label: 'أخضر', value: '#BBF7D0' },
  { label: 'أزرق', value: '#BAE6FD' },
  { label: 'وردي', value: '#FBCFE8' },
  { label: 'برتقالي', value: '#FED7AA' },
];

const BRACKET_ITEMS = [
  { label: '(  )', insert: '( )', title: 'أقواس دائرية' },
  { label: '[  ]', insert: '[ ]', title: 'عارضتان' },
  { label: '{  }', insert: '{ }', title: 'حاضنتان' },
  { label: '⟨  ⟩', insert: '⟨ ⟩', title: 'أقواس زاوية' },
  { label: '|  |', insert: '| |', title: 'قيمة مطلقة' },
  { label: '(aq)', insert: '(aq)', title: 'محلول مائي' },
  { label: '(s)', insert: '(s)', title: 'حالة صلبة' },
  { label: '(l)', insert: '(l)', title: 'حالة سائلة' },
  { label: '(g)', insert: '(g)', title: 'حالة غازية' },
];

const ARROW_ITEMS = [
  { label: '→', title: 'سهم يمين (تفاعل)' },
  { label: '←', title: 'سهم يسار' },
  { label: '↑', title: 'سهم للأعلى (تصاعد غاز)' },
  { label: '↓', title: 'سهم للأسفل (راسب)' },
  { label: '↔', title: 'سهم ثنائي الاتجاه' },
  { label: '⇌', title: 'سهم تفاعل عكوس' },
  { label: '⇒', title: 'يستلزم يمين' },
  { label: '⇐', title: 'يستلزم يسار' },
  { label: '↗', title: 'سهم مائل للأعلى يمين' },
  { label: '↘', title: 'سهم مائل للأسفل يمين' },
  { label: '↖', title: 'سهم مائل للأعلى يسار' },
  { label: '↙', title: 'سهم مائل للأسفل يسار' },
  { label: 'F⃗', title: 'شعاع القوة F' },
  { label: 'P⃗', title: 'شعاع الثقل P' },
  { label: 'R⃗', title: 'شعاع رد الفعل R' },
  { label: 'T⃗', title: 'شعاع التوتر T' },
];

const SYMBOL_GROUPS: Array<{ title: string; items: string[] }> = [
  {
    title: 'عمليات ورياضيات',
    items: ['+', '−', '×', '÷', '=', '≠', '≈', '≤', '≥', '±', '√', '∞', '°', '%', '∆', '∑', 'π'],
  },
  {
    title: 'فيزياء ووحدات',
    items: [
      'Ω',
      'µ',
      'λ',
      'α',
      'β',
      'γ',
      'ρ',
      'θ',
      'φ',
      '°C',
      'm/s',
      'm/s²',
      'km/h',
      'N',
      'J',
      'W',
      'V',
      'A',
      'Hz',
      'kWh',
      'g/cm³',
    ],
  },
  {
    title: 'كيمياء وشوارد',
    items: [
      'H₂O',
      'CO₂',
      'O₂',
      'H₂',
      'Fe²⁺',
      'Fe³⁺',
      'Cu²⁺',
      'Zn²⁺',
      'Cl⁻',
      'SO₄²⁻',
      'H₃O⁺',
      'OH⁻',
      'Na⁺',
      'NO₃⁻',
    ],
  },
];

interface ShapeTemplate {
  id: string;
  label: string;
  group: 'geometry' | 'physics';
  svg: string;
}

const SHAPE_TEMPLATES: ShapeTemplate[] = [
  {
    id: 'rect',
    label: 'مستطيل / مربع',
    group: 'geometry',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="72" viewBox="0 0 120 72"><rect x="8" y="8" width="104" height="56" rx="4" fill="#EEF2FF" stroke="#1A237E" stroke-width="2.5"/></svg>`,
  },
  {
    id: 'circle',
    label: 'دائرة',
    group: 'geometry',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="84" height="84" viewBox="0 0 84 84"><circle cx="42" cy="42" r="34" fill="#ECFDF5" stroke="#047857" stroke-width="2.5"/></svg>`,
  },
  {
    id: 'triangle',
    label: 'مثلث',
    group: 'geometry',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="104" height="86" viewBox="0 0 104 86"><polygon points="52,8 96,78 8,78" fill="#FEF3C7" stroke="#B45309" stroke-width="2.5"/></svg>`,
  },
  {
    id: 'axes',
    label: 'معلم متعامد (X/Y)',
    group: 'geometry',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="150" height="120" viewBox="0 0 150 120"><line x1="20" y1="100" x2="140" y2="100" stroke="#1E293B" stroke-width="2"/><polygon points="142,100 134,96 134,104" fill="#1E293B"/><line x1="20" y1="100" x2="20" y2="14" stroke="#1E293B" stroke-width="2"/><polygon points="20,10 16,18 24,18" fill="#1E293B"/><text x="132" y="114" font-size="11" fill="#1E293B" font-weight="bold">x</text><text x="8" y="20" font-size="11" fill="#1E293B" font-weight="bold">y</text><text x="8" y="113" font-size="10" fill="#475569">0</text></svg>`,
  },
  {
    id: 'force_right',
    label: 'شعاع قوة →',
    group: 'geometry',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="44" viewBox="0 0 120 44"><line x1="12" y1="26" x2="98" y2="26" stroke="#DC2626" stroke-width="3"/><polygon points="108,26 95,19 95,33" fill="#DC2626"/><text x="52" y="15" font-size="13" fill="#DC2626" font-weight="bold">F</text></svg>`,
  },
  {
    id: 'force_down',
    label: 'شعاع ثقل ↓',
    group: 'geometry',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="54" height="106" viewBox="0 0 54 106"><circle cx="24" cy="14" r="4" fill="#1E293B"/><line x1="24" y1="14" x2="24" y2="88" stroke="#1D4ED8" stroke-width="3"/><polygon points="24,98 17,85 31,85" fill="#1D4ED8"/><text x="34" y="58" font-size="13" fill="#1D4ED8" font-weight="bold">P</text></svg>`,
  },
  {
    id: 'battery',
    label: 'عمود كهربائي',
    group: 'physics',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="110" height="54" viewBox="0 0 110 54"><line x1="8" y1="27" x2="46" y2="27" stroke="#0F172A" stroke-width="2.5"/><line x1="46" y1="10" x2="46" y2="44" stroke="#0F172A" stroke-width="2.5"/><line x1="60" y1="18" x2="60" y2="36" stroke="#0F172A" stroke-width="5"/><line x1="60" y1="27" x2="102" y2="27" stroke="#0F172A" stroke-width="2.5"/><text x="32" y="16" font-size="13" fill="#DC2626" font-weight="bold">+</text><text x="68" y="17" font-size="14" fill="#1D4ED8" font-weight="bold">−</text></svg>`,
  },
  {
    id: 'lamp',
    label: 'مصباح توهج',
    group: 'physics',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="110" height="58" viewBox="0 0 110 58"><line x1="6" y1="29" x2="36" y2="29" stroke="#0F172A" stroke-width="2.5"/><circle cx="55" cy="29" r="19" fill="#FEF9C3" stroke="#0F172A" stroke-width="2.5"/><line x1="42" y1="16" x2="68" y2="42" stroke="#0F172A" stroke-width="2.2"/><line x1="68" y1="16" x2="42" y2="42" stroke="#0F172A" stroke-width="2.2"/><line x1="74" y1="29" x2="104" y2="29" stroke="#0F172A" stroke-width="2.5"/></svg>`,
  },
  {
    id: 'switch_open',
    label: 'قاطعة مفتوحة',
    group: 'physics',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="110" height="52" viewBox="0 0 110 52"><line x1="8" y1="34" x2="36" y2="34" stroke="#0F172A" stroke-width="2.5"/><circle cx="36" cy="34" r="3.5" fill="#0F172A"/><line x1="36" y1="34" x2="72" y2="14" stroke="#0F172A" stroke-width="2.5"/><circle cx="74" cy="34" r="3.5" fill="#0F172A"/><line x1="74" y1="34" x2="102" y2="34" stroke="#0F172A" stroke-width="2.5"/></svg>`,
  },
  {
    id: 'resistor',
    label: 'مقاومة (R)',
    group: 'physics',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="52" viewBox="0 0 120 52"><line x1="6" y1="26" x2="30" y2="26" stroke="#0F172A" stroke-width="2.5"/><rect x="30" y="14" width="60" height="24" fill="#F8FAFC" stroke="#0F172A" stroke-width="2.5"/><text x="55" y="31" font-size="13" fill="#0F172A" font-weight="bold">R</text><line x1="90" y1="26" x2="114" y2="26" stroke="#0F172A" stroke-width="2.5"/></svg>`,
  },
  {
    id: 'ammeter',
    label: 'أمبيرمتر (A)',
    group: 'physics',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="110" height="58" viewBox="0 0 110 58"><line x1="6" y1="29" x2="36" y2="29" stroke="#0F172A" stroke-width="2.5"/><circle cx="55" cy="29" r="19" fill="#E0F2FE" stroke="#0369A1" stroke-width="2.5"/><text x="49" y="35" font-size="16" fill="#0369A1" font-weight="bold">A</text><line x1="74" y1="29" x2="104" y2="29" stroke="#0F172A" stroke-width="2.5"/></svg>`,
  },
  {
    id: 'voltmeter',
    label: 'فولطمتر (V)',
    group: 'physics',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="110" height="58" viewBox="0 0 110 58"><line x1="6" y1="29" x2="36" y2="29" stroke="#0F172A" stroke-width="2.5"/><circle cx="55" cy="29" r="19" fill="#F3E8FF" stroke="#7E22CE" stroke-width="2.5"/><text x="49" y="35" font-size="16" fill="#7E22CE" font-weight="bold">V</text><line x1="74" y1="29" x2="104" y2="29" stroke="#0F172A" stroke-width="2.5"/></svg>`,
  },
];

function svgToDataUrl(svgString: string): string {
  const encoded = encodeURIComponent(svgString)
    .replace(/'/g, '%27')
    .replace(/"/g, '%22');
  return `data:image/svg+xml;charset=utf-8,${encoded}`;
}

export const RichScienceEditor: React.FC<RichScienceEditorProps> = ({
  value,
  onChange,
  placeholder = 'اكتب إجابتك هنا باستخدام أدوات التنسيق والرموز والجداول والأشكال...',
  disabled = false,
  minHeightClass = 'min-h-[210px]',
}) => {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const isInternalChangeRef = useRef<boolean>(false);

  const [openPopover, setOpenPopover] = useState<PopoverKind>(null);
  const [fontFamily, setFontFamily] = useState<string>(FONT_FAMILIES[0].value);
  const [fontSize, setFontSize] = useState<string>('16px');
  const [customColor, setCustomColor] = useState<string>('#1A237E');
  const [tableRows, setTableRows] = useState<number>(3);
  const [tableCols, setTableCols] = useState<number>(3);
  const [tableHeader, setTableHeader] = useState<boolean>(true);
  const [hoverGrid, setHoverGrid] = useState<{ r: number; c: number } | null>(null);

  // Freehand Drawing Modal State
  const [isDrawModalOpen, setIsDrawModalOpen] = useState<boolean>(false);
  const [drawTool, setDrawTool] = useState<DrawTool>('pen');
  const [drawColor, setDrawColor] = useState<string>('#1A237E');
  const [drawWidth, setDrawWidth] = useState<number>(3);
  const [drawTextLabel, setDrawTextLabel] = useState<string>('');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef<boolean>(false);
  const startPtRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const snapshotBeforeDragRef = useRef<ImageData | null>(null);
  const drawHistoryRef = useRef<ImageData[]>([]);

  // Keep DOM synchronized with external value (e.g. switching exercise tabs)
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    if (isInternalChangeRef.current) {
      isInternalChangeRef.current = false;
      return;
    }
    const clean = sanitizeExamHtml(value || '');
    if (el.innerHTML !== clean) {
      el.innerHTML = clean;
    }
  }, [value]);

  const saveSelection = () => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !editorRef.current) return;
    const range = sel.getRangeAt(0);
    if (editorRef.current.contains(range.commonAncestorContainer)) {
      savedRangeRef.current = range.cloneRange();
    }
  };

  const restoreSelection = () => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    const sel = window.getSelection();
    if (!sel) return;
    if (savedRangeRef.current && el.contains(savedRangeRef.current.commonAncestorContainer)) {
      sel.removeAllRanges();
      sel.addRange(savedRangeRef.current);
    } else {
      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
      savedRangeRef.current = range.cloneRange();
    }
  };

  const emitChange = () => {
    const el = editorRef.current;
    if (!el) return;
    isInternalChangeRef.current = true;
    onChange(el.innerHTML);
  };

  const execCommandSafe = (command: string, commandVal?: string) => {
    if (disabled) return;
    restoreSelection();
    document.execCommand(command, false, commandVal);
    saveSelection();
    emitChange();
  };

  const applyInlineStyleSpan = (styleProp: 'fontSize' | 'fontFamily', styleVal: string) => {
    if (disabled) return;
    restoreSelection();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);

    if (range.collapsed) {
      const span = document.createElement('span');
      span.style[styleProp] = styleVal;
      span.innerHTML = '&#8203;';
      range.insertNode(span);
      const nextRange = document.createRange();
      nextRange.setStart(span.firstChild!, 1);
      nextRange.collapse(true);
      sel.removeAllRanges();
      sel.addRange(nextRange);
    } else {
      const extracted = range.extractContents();
      const span = document.createElement('span');
      span.style[styleProp] = styleVal;
      span.appendChild(extracted);
      range.insertNode(span);
      const nextRange = document.createRange();
      nextRange.selectNodeContents(span);
      sel.removeAllRanges();
      sel.addRange(nextRange);
    }
    saveSelection();
    emitChange();
  };

  const insertHtmlAtCursor = (html: string) => {
    if (disabled) return;
    restoreSelection();
    document.execCommand('insertHTML', false, html);
    saveSelection();
    emitChange();
  };

  const insertTextOrBracket = (text: string, placeCursorInside = false) => {
    if (disabled) return;
    restoreSelection();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    range.deleteContents();

    if (placeCursorInside && text.includes(' ')) {
      const [openPart, closePart] = text.split(' ');
      const openNode = document.createTextNode(openPart);
      const closeNode = document.createTextNode(closePart);
      range.insertNode(closeNode);
      range.insertNode(openNode);
      const nextRange = document.createRange();
      nextRange.setStartAfter(openNode);
      nextRange.collapse(true);
      sel.removeAllRanges();
      sel.addRange(nextRange);
    } else {
      const node = document.createTextNode(text);
      range.insertNode(node);
      const nextRange = document.createRange();
      nextRange.setStartAfter(node);
      nextRange.collapse(true);
      sel.removeAllRanges();
      sel.addRange(nextRange);
    }
    saveSelection();
    emitChange();
  };

  const insertTable = (rows: number, cols: number, withHeader: boolean) => {
    const safeRows = Math.max(1, Math.min(12, rows));
    const safeCols = Math.max(1, Math.min(10, cols));
    let html =
      '<table style="width:100%;border-collapse:collapse;margin:10px 0;direction:rtl;"><tbody>';
    for (let r = 0; r < safeRows; r++) {
      html += '<tr>';
      for (let c = 0; c < safeCols; c++) {
        if (withHeader && r === 0) {
          html += `<th style="border:1px solid #64748B;background:#EEF2FA;color:#1E293B;padding:6px 8px;font-weight:700;text-align:right;">عمود ${c + 1}</th>`;
        } else {
          html +=
            '<td style="border:1px solid #64748B;padding:6px 8px;min-width:48px;text-align:right;">&nbsp;</td>';
        }
      }
      html += '</tr>';
    }
    html += '</tbody></table><p><br/></p>';
    insertHtmlAtCursor(html);
    setOpenPopover(null);
  };

  const addRowToCurrentTable = () => {
    restoreSelection();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    let node: Node | null = sel.anchorNode;
    let table: HTMLTableElement | null = null;
    while (node && node !== editorRef.current) {
      if (node.nodeName === 'TABLE') {
        table = node as HTMLTableElement;
        break;
      }
      node = node.parentNode;
    }
    if (!table || table.rows.length === 0) return;
    const cols = table.rows[0].cells.length;
    const newRow = table.insertRow(-1);
    for (let c = 0; c < cols; c++) {
      const cell = newRow.insertCell(-1);
      cell.setAttribute('style', 'border:1px solid #64748B;padding:6px 8px;min-width:48px;text-align:right;');
      cell.innerHTML = '&nbsp;';
    }
    emitChange();
  };

  const addColToCurrentTable = () => {
    restoreSelection();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    let node: Node | null = sel.anchorNode;
    let table: HTMLTableElement | null = null;
    while (node && node !== editorRef.current) {
      if (node.nodeName === 'TABLE') {
        table = node as HTMLTableElement;
        break;
      }
      node = node.parentNode;
    }
    if (!table || table.rows.length === 0) return;
    Array.from(table.rows).forEach((row, rIdx) => {
      const isHeaderRow = rIdx === 0 && row.cells[0]?.tagName === 'TH';
      const cell = document.createElement(isHeaderRow ? 'th' : 'td');
      cell.setAttribute(
        'style',
        isHeaderRow
          ? 'border:1px solid #64748B;background:#EEF2FA;color:#1E293B;padding:6px 8px;font-weight:700;text-align:right;'
          : 'border:1px solid #64748B;padding:6px 8px;min-width:48px;text-align:right;'
      );
      cell.innerHTML = isHeaderRow ? `عمود ${row.cells.length + 1}` : '&nbsp;';
      row.appendChild(cell);
    });
    emitChange();
  };

  const insertShapeTemplate = (tpl: ShapeTemplate) => {
    const dataUrl = svgToDataUrl(tpl.svg);
    const html = `<img src="${dataUrl}" alt="${tpl.label}" style="display:inline-block;vertical-align:middle;margin:6px;max-width:100%;height:auto;" />&nbsp;`;
    insertHtmlAtCursor(html);
    setOpenPopover(null);
  };

  const setParagraphDirection = (dir: 'rtl' | 'ltr') => {
    if (disabled) return;
    restoreSelection();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (range.collapsed) {
      insertHtmlAtCursor(
        `<div dir="${dir}" style="direction:${dir};text-align:${dir === 'ltr' ? 'left' : 'right'};">&#8203;</div>`
      );
    } else {
      const extracted = range.extractContents();
      const div = document.createElement('div');
      div.setAttribute('dir', dir);
      div.style.direction = dir;
      div.style.textAlign = dir === 'ltr' ? 'left' : 'right';
      div.appendChild(extracted);
      range.insertNode(div);
      saveSelection();
      emitChange();
    }
  };

  // --- MINI FREEHAND DRAWING CANVAS ---
  useEffect(() => {
    if (!isDrawModalOpen) return;
    const timer = setTimeout(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      // Light grid lines for neat physics diagrams
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1;
      for (let x = 24; x < canvas.width; x += 24) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, canvas.height);
        ctx.stroke();
      }
      for (let y = 24; y < canvas.height; y += 24) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(canvas.width, y);
        ctx.stroke();
      }
      drawHistoryRef.current = [ctx.getImageData(0, 0, canvas.width, canvas.height)];
    }, 30);
    return () => clearTimeout(timer);
  }, [isDrawModalOpen]);

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) * canvas.width) / rect.width,
      y: ((e.clientY - rect.top) * canvas.height) / rect.height,
    };
  };

  const drawArrowHead = (
    ctx: CanvasRenderingContext2D,
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    size: number
  ) => {
    const angle = Math.atan2(toY - fromY, toX - fromX);
    ctx.beginPath();
    ctx.moveTo(toX, toY);
    ctx.lineTo(
      toX - size * Math.cos(angle - Math.PI / 6),
      toY - size * Math.sin(angle - Math.PI / 6)
    );
    ctx.lineTo(
      toX - size * Math.cos(angle + Math.PI / 6),
      toY - size * Math.sin(angle + Math.PI / 6)
    );
    ctx.closePath();
    ctx.fill();
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const pt = getCanvasPoint(e);
    if (drawTool === 'text') {
      const label = drawTextLabel.trim();
      if (!label) return;
      ctx.save();
      ctx.fillStyle = drawColor;
      ctx.font = 'bold 18px Cairo, Tahoma, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, pt.x, pt.y);
      ctx.restore();
      drawHistoryRef.current.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
      return;
    }

    canvas.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;
    startPtRef.current = pt;
    snapshotBeforeDragRef.current = ctx.getImageData(0, 0, canvas.width, canvas.height);

    if (drawTool === 'pen' || drawTool === 'eraser') {
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = drawTool === 'eraser' ? '#FFFFFF' : drawColor;
      ctx.lineWidth = drawTool === 'eraser' ? drawWidth * 4 : drawWidth;
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const pt = getCanvasPoint(e);
    if (drawTool === 'pen' || drawTool === 'eraser') {
      ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
      return;
    }

    if (snapshotBeforeDragRef.current) {
      ctx.putImageData(snapshotBeforeDragRef.current, 0, 0);
    }

    const { x: sx, y: sy } = startPtRef.current;
    ctx.save();
    ctx.strokeStyle = drawColor;
    ctx.fillStyle = drawColor;
    ctx.lineWidth = drawWidth;
    ctx.lineCap = 'round';

    if (drawTool === 'line') {
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
    } else if (drawTool === 'arrow') {
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
      drawArrowHead(ctx, sx, sy, pt.x, pt.y, Math.max(10, drawWidth * 3.5));
    } else if (drawTool === 'rect') {
      ctx.strokeRect(sx, sy, pt.x - sx, pt.y - sy);
    } else if (drawTool === 'circle') {
      const rx = (pt.x - sx) / 2;
      const ry = (pt.y - sy) / 2;
      ctx.beginPath();
      ctx.ellipse(sx + rx, sy + ry, Math.abs(rx), Math.abs(ry), 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  };

  const handleCanvasPointerUp = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      drawHistoryRef.current.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
      if (drawHistoryRef.current.length > 25) {
        drawHistoryRef.current.shift();
      }
    }
  };

  const handleCanvasUndo = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || drawHistoryRef.current.length <= 1) return;
    drawHistoryRef.current.pop();
    const prev = drawHistoryRef.current[drawHistoryRef.current.length - 1];
    if (prev) ctx.putImageData(prev, 0, 0);
  };

  const handleCanvasClear = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    for (let x = 24; x < canvas.width; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvas.height);
      ctx.stroke();
    }
    for (let y = 24; y < canvas.height; y += 24) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
      ctx.stroke();
    }
    drawHistoryRef.current = [ctx.getImageData(0, 0, canvas.width, canvas.height)];
  };

  const handleInsertDrawing = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    insertHtmlAtCursor(
      `<div style="margin:8px 0;text-align:center;"><img src="${dataUrl}" alt="رسم توضيحي" style="max-width:100%;max-height:300px;border:1px solid #CBD5E1;border-radius:10px;display:inline-block;" /></div><p><br/></p>`
    );
    setIsDrawModalOpen(false);
  };

  const togglePopover = (kind: PopoverKind) => {
    saveSelection();
    setOpenPopover((curr) => (curr === kind ? null : kind));
  };

  const toolBtnClass =
    'p-1.5 rounded-lg text-[#334155] dark:text-[#CBD5E1] hover:bg-[#E8EAF6] dark:hover:bg-[#252E52] hover:text-[#1A237E] dark:hover:text-[#DCE2FF] transition-colors disabled:opacity-40 inline-flex items-center justify-center gap-1 text-xs font-bold shrink-0';

  return (
    <div className="flex flex-col rounded-2xl border border-[#C4C7C5] dark:border-[#39445C] bg-white dark:bg-[#171D29] overflow-visible">
      {/* Rich Formatting & Scientific Toolbar */}
      <div className="relative z-20 p-2 bg-[#F8FAFD] dark:bg-[#131924] border-b border-[#E0E2EC] dark:border-[#2C3548] rounded-t-2xl space-y-1.5">
        {/* Row 1: Font Family, Size, Core Formatting, Colors, Alignment, Lists */}
        <div className="flex flex-wrap items-center gap-1">
          <select
            aria-label="نوع الخط"
            disabled={disabled}
            value={fontFamily}
            onMouseDown={saveSelection}
            onChange={(e) => {
              setFontFamily(e.target.value);
              applyInlineStyleSpan('fontFamily', e.target.value);
            }}
            className="h-8 px-2 rounded-lg bg-white dark:bg-[#171D29] border border-[#C4C7C5] dark:border-[#39445C] text-xs font-bold text-[#1F1F1F] dark:text-[#E6EAF2] outline-none"
          >
            {FONT_FAMILIES.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>

          <select
            aria-label="حجم الخط"
            disabled={disabled}
            value={fontSize}
            onMouseDown={saveSelection}
            onChange={(e) => {
              setFontSize(e.target.value);
              applyInlineStyleSpan('fontSize', e.target.value);
            }}
            className="h-8 px-2 rounded-lg bg-white dark:bg-[#171D29] border border-[#C4C7C5] dark:border-[#39445C] text-xs font-bold text-[#1F1F1F] dark:text-[#E6EAF2] outline-none tabular-nums"
          >
            {FONT_SIZES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}px
              </option>
            ))}
          </select>

          <span className="w-px h-5 bg-[#DADCE0] dark:bg-[#2C3548] mx-0.5" />

          <button
            type="button"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execCommandSafe('bold')}
            title="عريض (Bold)"
            className={toolBtnClass}
          >
            <Bold size={15} />
          </button>
          <button
            type="button"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execCommandSafe('italic')}
            title="مائل (Italic)"
            className={toolBtnClass}
          >
            <Italic size={15} />
          </button>
          <button
            type="button"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execCommandSafe('underline')}
            title="تسطير (Underline)"
            className={toolBtnClass}
          >
            <Underline size={15} />
          </button>
          <button
            type="button"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execCommandSafe('strikeThrough')}
            title="يتوسطه خط"
            className={toolBtnClass}
          >
            <Strikethrough size={15} />
          </button>

          <span className="w-px h-5 bg-[#DADCE0] dark:bg-[#2C3548] mx-0.5" />

          {/* Text Color Popover Trigger */}
          <button
            type="button"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => togglePopover('color')}
            title="لون الخط"
            className={`${toolBtnClass} ${openPopover === 'color' ? 'bg-[#E8EAF6] dark:bg-[#252E52]' : ''}`}
          >
            <Palette size={15} style={{ color: customColor }} />
            <span className="hidden sm:inline">لون</span>
          </button>

          {/* Highlight Popover Trigger */}
          <button
            type="button"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => togglePopover('highlight')}
            title="تظليل النص"
            className={`${toolBtnClass} ${openPopover === 'highlight' ? 'bg-[#E8EAF6] dark:bg-[#252E52]' : ''}`}
          >
            <Highlighter size={15} />
            <span className="hidden sm:inline">تظليل</span>
          </button>

          <span className="w-px h-5 bg-[#DADCE0] dark:bg-[#2C3548] mx-0.5" />

          {/* Superscript & Subscript */}
          <button
            type="button"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execCommandSafe('superscript')}
            title="أس علوي (مثل m² أو Fe²⁺)"
            className={`${toolBtnClass} bg-white dark:bg-[#171D29] border border-[#DADCE0] dark:border-[#2C3548] px-2`}
          >
            <Superscript size={15} />
            <span>أس أعلى</span>
          </button>
          <button
            type="button"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execCommandSafe('subscript')}
            title="أس سفلي (مثل H₂O أو U₁)"
            className={`${toolBtnClass} bg-white dark:bg-[#171D29] border border-[#DADCE0] dark:border-[#2C3548] px-2`}
          >
            <Subscript size={15} />
            <span>أس أسفل</span>
          </button>

          <span className="w-px h-5 bg-[#DADCE0] dark:bg-[#2C3548] mx-0.5" />

          {/* Alignment & Lists */}
          <button
            type="button"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execCommandSafe('justifyRight')}
            title="محاذاة لليمين"
            className={toolBtnClass}
          >
            <AlignRight size={15} />
          </button>
          <button
            type="button"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execCommandSafe('justifyCenter')}
            title="توسيط"
            className={toolBtnClass}
          >
            <AlignCenter size={15} />
          </button>
          <button
            type="button"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execCommandSafe('justifyLeft')}
            title="محاذاة لليسار"
            className={toolBtnClass}
          >
            <AlignLeft size={15} />
          </button>
          <button
            type="button"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execCommandSafe('insertUnorderedList')}
            title="قائمة نقطية"
            className={toolBtnClass}
          >
            <List size={15} />
          </button>
          <button
            type="button"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execCommandSafe('insertOrderedList')}
            title="قائمة مرقمة"
            className={toolBtnClass}
          >
            <ListOrdered size={15} />
          </button>
          <button
            type="button"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setParagraphDirection('rtl')}
            title="اتجاه عربي (يمين إلى يسار)"
            className={toolBtnClass}
          >
            RTL
          </button>
          <button
            type="button"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setParagraphDirection('ltr')}
            title="اتجاه معادلات لاتينية (يسار إلى يمين)"
            className={toolBtnClass}
          >
            LTR
          </button>
        </div>

        {/* Row 2: Brackets, Arrows, Symbols, Tables, Shapes & Freehand Draw, Undo/Redo */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#E0E2EC]/70 dark:border-[#2C3548]/70">
          <button
            type="button"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => togglePopover('brackets')}
            className={`${toolBtnClass} bg-white dark:bg-[#171D29] border border-[#DADCE0] dark:border-[#2C3548] px-2.5 ${
              openPopover === 'brackets' ? 'border-[#3949AB] text-[#3949AB]' : ''
            }`}
          >
            <Parentheses size={14} />
            <span>الأقواس</span>
          </button>

          <button
            type="button"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => togglePopover('arrows')}
            className={`${toolBtnClass} bg-white dark:bg-[#171D29] border border-[#DADCE0] dark:border-[#2C3548] px-2.5 ${
              openPopover === 'arrows' ? 'border-[#3949AB] text-[#3949AB]' : ''
            }`}
          >
            <ArrowLeftRight size={14} />
            <span>الأسهم</span>
          </button>

          <button
            type="button"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => togglePopover('symbols')}
            className={`${toolBtnClass} bg-white dark:bg-[#171D29] border border-[#DADCE0] dark:border-[#2C3548] px-2.5 ${
              openPopover === 'symbols' ? 'border-[#3949AB] text-[#3949AB]' : ''
            }`}
          >
            <Sigma size={14} />
            <span>رموز علمية</span>
          </button>

          <button
            type="button"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => togglePopover('table')}
            className={`${toolBtnClass} bg-white dark:bg-[#171D29] border border-[#DADCE0] dark:border-[#2C3548] px-2.5 ${
              openPopover === 'table' ? 'border-[#3949AB] text-[#3949AB]' : ''
            }`}
          >
            <Table2 size={14} />
            <span>جدول</span>
          </button>

          <button
            type="button"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => togglePopover('shapes')}
            className={`${toolBtnClass} bg-white dark:bg-[#171D29] border border-[#DADCE0] dark:border-[#2C3548] px-2.5 ${
              openPopover === 'shapes' ? 'border-[#3949AB] text-[#3949AB]' : ''
            }`}
          >
            <Shapes size={14} />
            <span>أشكال ودارات</span>
          </button>

          <button
            type="button"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              saveSelection();
              setOpenPopover(null);
              setIsDrawModalOpen(true);
            }}
            className={`${toolBtnClass} bg-[#E8EAF6] dark:bg-[#252E52] text-[#1A237E] dark:text-[#DCE2FF] border border-[#C5CAE9] dark:border-[#3F4D82] px-2.5`}
          >
            <PenTool size={14} />
            <span>لوحة رسم</span>
          </button>

          <div className="mr-auto flex items-center gap-0.5">
            <button
              type="button"
              disabled={disabled}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execCommandSafe('undo')}
              title="تراجع"
              className={toolBtnClass}
            >
              <Undo2 size={14} />
            </button>
            <button
              type="button"
              disabled={disabled}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execCommandSafe('redo')}
              title="إعادة"
              className={toolBtnClass}
            >
              <Redo2 size={14} />
            </button>
            <button
              type="button"
              disabled={disabled}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execCommandSafe('removeFormat')}
              title="مسح التنسيق"
              className={toolBtnClass}
            >
              <Eraser size={14} />
            </button>
          </div>
        </div>

        {/* Active Popover Panels */}
        {openPopover === 'color' && (
          <div className="p-2.5 rounded-xl bg-white dark:bg-[#171D29] border border-[#C5CAE9] dark:border-[#3F4D82] shadow-md flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold text-[#444746] dark:text-[#B6C0D2]">لون النص:</span>
            {TEXT_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setCustomColor(c);
                  execCommandSafe('foreColor', c);
                  setOpenPopover(null);
                }}
                className="w-6 h-6 rounded-full border border-slate-300 dark:border-slate-600 transition-transform hover:scale-110"
                style={{ backgroundColor: c }}
                aria-label={`لون ${c}`}
              />
            ))}
            <input
              type="color"
              value={customColor}
              onChange={(e) => {
                setCustomColor(e.target.value);
                execCommandSafe('foreColor', e.target.value);
              }}
              className="w-7 h-7 rounded cursor-pointer border-0"
              title="اختيار لون مخصص"
            />
            <button
              type="button"
              onClick={() => setOpenPopover(null)}
              className="mr-auto p-1 text-[#747775]"
              aria-label="إغلاق"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {openPopover === 'highlight' && (
          <div className="p-2.5 rounded-xl bg-white dark:bg-[#171D29] border border-[#C5CAE9] dark:border-[#3F4D82] shadow-md flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold text-[#444746] dark:text-[#B6C0D2]">تظليل النص:</span>
            {HIGHLIGHT_COLORS.map((h) => (
              <button
                key={h.label}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  execCommandSafe('hiliteColor', h.value);
                  setOpenPopover(null);
                }}
                className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-600 text-xs font-bold text-[#111827]"
                style={{ backgroundColor: h.value === 'transparent' ? '#FFFFFF' : h.value }}
              >
                {h.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setOpenPopover(null)}
              className="mr-auto p-1 text-[#747775]"
              aria-label="إغلاق"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {openPopover === 'brackets' && (
          <div className="p-2.5 rounded-xl bg-white dark:bg-[#171D29] border border-[#C5CAE9] dark:border-[#3F4D82] shadow-md space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black text-[#1A237E] dark:text-[#DCE2FF]">
                إدراج الأقواس والحالات الفيزيائية:
              </span>
              <button type="button" onClick={() => setOpenPopover(null)} className="p-0.5 text-[#747775]">
                <X size={14} />
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5" dir="ltr">
              {BRACKET_ITEMS.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  title={item.title}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    insertTextOrBracket(item.insert, item.insert.includes(' '));
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-[#F8FAFD] dark:bg-[#131924] border border-[#DADCE0] dark:border-[#39445C] hover:border-[#3949AB] font-mono text-sm font-black text-[#1F1F1F] dark:text-[#E6EAF2]"
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {openPopover === 'arrows' && (
          <div className="p-2.5 rounded-xl bg-white dark:bg-[#171D29] border border-[#C5CAE9] dark:border-[#3F4D82] shadow-md space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black text-[#1A237E] dark:text-[#DCE2FF]">
                إدراج الأسهم والأشعة (يمين، يسار، أعلى، أسفل):
              </span>
              <button type="button" onClick={() => setOpenPopover(null)} className="p-0.5 text-[#747775]">
                <X size={14} />
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5" dir="ltr">
              {ARROW_ITEMS.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  title={item.title}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => insertTextOrBracket(` ${item.label} `)}
                  className="min-w-[36px] px-2.5 py-1.5 rounded-lg bg-[#F8FAFD] dark:bg-[#131924] border border-[#DADCE0] dark:border-[#39445C] hover:border-[#3949AB] text-base font-black text-[#1F1F1F] dark:text-[#E6EAF2]"
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {openPopover === 'symbols' && (
          <div className="p-2.5 rounded-xl bg-white dark:bg-[#171D29] border border-[#C5CAE9] dark:border-[#3F4D82] shadow-md space-y-2.5 max-h-56 overflow-y-auto custom-scroll">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black text-[#1A237E] dark:text-[#DCE2FF]">
                الرموز العلمية والفيزيائية والكيميائية:
              </span>
              <button type="button" onClick={() => setOpenPopover(null)} className="p-0.5 text-[#747775]">
                <X size={14} />
              </button>
            </div>
            {SYMBOL_GROUPS.map((grp) => (
              <div key={grp.title} className="space-y-1">
                <div className="text-[10px] font-bold text-[#5F6368] dark:text-[#8F99AD]">
                  {grp.title}
                </div>
                <div className="flex flex-wrap gap-1" dir="ltr">
                  {grp.items.map((sym) => (
                    <button
                      key={sym}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => insertTextOrBracket(sym)}
                      className="px-2 py-1 rounded-lg bg-[#F8FAFD] dark:bg-[#131924] border border-[#DADCE0] dark:border-[#39445C] hover:border-[#3949AB] text-xs font-bold text-[#1F1F1F] dark:text-[#E6EAF2]"
                    >
                      {sym}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {openPopover === 'table' && (
          <div className="p-3 rounded-xl bg-white dark:bg-[#171D29] border border-[#C5CAE9] dark:border-[#3F4D82] shadow-md space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black text-[#1A237E] dark:text-[#DCE2FF]">
                رسم وإدراج جدول في الإجابة:
              </span>
              <button type="button" onClick={() => setOpenPopover(null)} className="p-0.5 text-[#747775]">
                <X size={14} />
              </button>
            </div>

            {/* Interactive visual grid */}
            <div className="flex flex-wrap items-start gap-4">
              <div>
                <div className="grid grid-cols-6 gap-1 w-fit" dir="ltr">
                  {Array.from({ length: 30 }).map((_, idx) => {
                    const r = Math.floor(idx / 6) + 1;
                    const c = (idx % 6) + 1;
                    const active = hoverGrid && r <= hoverGrid.r && c <= hoverGrid.c;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onMouseEnter={() => setHoverGrid({ r, c })}
                        onMouseLeave={() => setHoverGrid(null)}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => insertTable(r, c, tableHeader)}
                        className={`w-5 h-5 rounded border transition-colors ${
                          active
                            ? 'bg-[#3949AB] border-[#3949AB]'
                            : 'bg-[#F8FAFD] dark:bg-[#131924] border-[#C4C7C5] dark:border-[#39445C]'
                        }`}
                        title={`${r} صفوف × ${c} أعمدة`}
                      />
                    );
                  })}
                </div>
                <p className="text-[10px] font-bold text-[#5F6368] dark:text-[#8F99AD] mt-1 tabular-nums">
                  {hoverGrid ? `${hoverGrid.r} صفوف × ${hoverGrid.c} أعمدة` : 'مرر واختر أبعاد الجدول'}
                </p>
              </div>

              <div className="flex-1 min-w-[190px] space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold">
                  <label className="flex items-center gap-1">
                    <span>صفوف:</span>
                    <input
                      type="number"
                      min={1}
                      max={12}
                      value={tableRows}
                      onChange={(e) => setTableRows(Math.max(1, Math.min(12, Number(e.target.value) || 2)))}
                      className="w-14 px-2 py-1 rounded-lg border border-[#C4C7C5] dark:border-[#39445C] bg-[#F8FAFD] dark:bg-[#131924] text-center tabular-nums"
                    />
                  </label>
                  <label className="flex items-center gap-1">
                    <span>أعمدة:</span>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={tableCols}
                      onChange={(e) => setTableCols(Math.max(1, Math.min(10, Number(e.target.value) || 2)))}
                      className="w-14 px-2 py-1 rounded-lg border border-[#C4C7C5] dark:border-[#39445C] bg-[#F8FAFD] dark:bg-[#131924] text-center tabular-nums"
                    />
                  </label>
                </div>
                <label className="flex items-center gap-1.5 text-xs font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={tableHeader}
                    onChange={(e) => setTableHeader(e.target.checked)}
                    className="accent-[#3949AB]"
                  />
                  <span>تضمين صف عناوين ملوّن</span>
                </label>
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    icon={Plus}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => insertTable(tableRows, tableCols, tableHeader)}
                  >
                    إدراج الجدول
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={addRowToCurrentTable}
                  >
                    + صف
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={addColToCurrentTable}
                  >
                    + عمود
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}

        {openPopover === 'shapes' && (
          <div className="p-2.5 rounded-xl bg-white dark:bg-[#171D29] border border-[#C5CAE9] dark:border-[#3F4D82] shadow-md space-y-2 max-h-60 overflow-y-auto custom-scroll">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black text-[#1A237E] dark:text-[#DCE2FF]">
                إدراج أشكال هندسية ورموز دارات كهربائية:
              </span>
              <button type="button" onClick={() => setOpenPopover(null)} className="p-0.5 text-[#747775]">
                <X size={14} />
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {SHAPE_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => insertShapeTemplate(tpl)}
                  className="p-2 rounded-xl bg-[#F8FAFD] dark:bg-[#131924] border border-[#DADCE0] dark:border-[#39445C] hover:border-[#3949AB] flex flex-col items-center gap-1 transition-colors"
                >
                  <img
                    src={svgToDataUrl(tpl.svg)}
                    alt={tpl.label}
                    className="h-9 w-auto object-contain bg-white rounded px-1"
                  />
                  <span className="text-[10px] font-bold text-[#1F1F1F] dark:text-[#E6EAF2] text-center leading-tight">
                    {tpl.label}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Editable Content Surface */}
      <div className="relative flex-1">
        <div
          ref={editorRef}
          contentEditable={!disabled}
          suppressContentEditableWarning
          dir="rtl"
          onInput={emitChange}
          onKeyUp={saveSelection}
          onMouseUp={saveSelection}
          onBlur={saveSelection}
          data-placeholder={placeholder}
          className={`w-full ${minHeightClass} p-4 text-[#111827] dark:text-[#E6EAF2] bg-white dark:bg-[#171D29] rounded-b-2xl outline-none leading-relaxed text-[15px] empty:before:content-[attr(data-placeholder)] empty:before:text-[#94A3B8] empty:before:pointer-events-none [&_table]:w-full [&_table]:border-collapse [&_table]:my-2 [&_th]:border [&_th]:border-[#64748B] [&_td]:border [&_td]:border-[#64748B] [&_th]:p-1.5 [&_td]:p-1.5 [&_ul]:list-disc [&_ul]:pr-5 [&_ol]:list-decimal [&_ol]:pr-5 ${
            disabled ? 'opacity-70 cursor-not-allowed bg-[#F8FAFD] dark:bg-[#131924]' : ''
          }`}
        />
      </div>

      {/* Interactive Freehand & Geometry Drawing Canvas Modal */}
      {isDrawModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/60">
          <div className="w-full max-w-2xl bg-white dark:bg-[#171D29] rounded-3xl border border-[#DADCE0] dark:border-[#2C3548] shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
            <div className="px-4 py-3 border-b border-[#E0E2EC] dark:border-[#2C3548] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <PenTool size={18} className="text-[#3949AB] dark:text-[#A4B7FF]" />
                <h3 className="text-sm font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                  لوحة رسم الأشكال والمخططات (دارات، قوى، أشعة...)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsDrawModalOpen(false)}
                className="p-1.5 rounded-full hover:bg-[#EEF2FA] dark:hover:bg-[#252E40]"
                aria-label="إغلاق لوحة الرسم"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-3 bg-[#F8FAFD] dark:bg-[#131924] border-b border-[#E0E2EC] dark:border-[#2C3548] flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'pen', label: 'قلم حر', icon: PenTool },
                  { id: 'line', label: 'خط', icon: Minus },
                  { id: 'arrow', label: 'سهم', icon: MoveUpRight },
                  { id: 'rect', label: 'مستطيل', icon: Square },
                  { id: 'circle', label: 'دائرة', icon: Circle },
                  { id: 'text', label: 'نص', icon: Type },
                  { id: 'eraser', label: 'ممحاة', icon: Eraser },
                ] as const
              ).map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setDrawTool(t.id)}
                    className={`px-2.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1 border transition-colors ${
                      drawTool === t.id
                        ? 'bg-[#3949AB] text-white border-[#3949AB]'
                        : 'bg-white dark:bg-[#171D29] text-[#1F1F1F] dark:text-[#E6EAF2] border-[#DADCE0] dark:border-[#39445C]'
                    }`}
                  >
                    <Icon size={13} />
                    <span>{t.label}</span>
                  </button>
                );
              })}

              <div className="flex items-center gap-1 mr-auto">
                {['#111827', '#1A237E', '#DC2626', '#059669', '#D97706'].map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setDrawColor(c)}
                    className={`w-6 h-6 rounded-full border-2 ${
                      drawColor === c ? 'border-[#3949AB] scale-110' : 'border-white dark:border-slate-700'
                    }`}
                    style={{ backgroundColor: c }}
                    aria-label={`لون الرسم ${c}`}
                  />
                ))}
                <select
                  value={drawWidth}
                  onChange={(e) => setDrawWidth(Number(e.target.value))}
                  aria-label="سمك الخط"
                  className="px-1.5 py-1 rounded-lg bg-white dark:bg-[#171D29] border border-[#C4C7C5] dark:border-[#39445C] text-xs font-bold"
                >
                  <option value={2}>رفيع</option>
                  <option value={3}>متوسط</option>
                  <option value={5}>عريض</option>
                </select>
              </div>
            </div>

            {drawTool === 'text' && (
              <div className="px-3 py-2 bg-[#EEF2FA] dark:bg-[#1E2534] border-b border-[#C5CAE9] dark:border-[#3F4D82] flex items-center gap-2">
                <span className="text-xs font-bold text-[#1A237E] dark:text-[#DCE2FF] shrink-0">
                  النص المراد وضعه (انقر داخل اللوحة):
                </span>
                <input
                  type="text"
                  value={drawTextLabel}
                  onChange={(e) => setDrawTextLabel(e.target.value)}
                  placeholder="مثال: +  أو  L1  أو  F = 5N"
                  className="flex-1 px-2.5 py-1 rounded-lg bg-white dark:bg-[#131924] border border-[#C5CAE9] dark:border-[#3F4D82] text-xs font-bold outline-none"
                />
              </div>
            )}

            <div className="p-3 bg-[#EEF2FA] dark:bg-[#0F1420] flex justify-center overflow-auto">
              <canvas
                ref={canvasRef}
                width={620}
                height={340}
                onPointerDown={handleCanvasPointerDown}
                onPointerMove={handleCanvasPointerMove}
                onPointerUp={handleCanvasPointerUp}
                className="bg-white rounded-xl border border-[#CBD5E1] shadow-sm touch-none max-w-full cursor-crosshair"
              />
            </div>

            <div className="px-4 py-3 border-t border-[#E0E2EC] dark:border-[#2C3548] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Button type="button" variant="secondary" size="sm" icon={Undo2} onClick={handleCanvasUndo}>
                  تراجع
                </Button>
                <Button type="button" variant="danger" size="sm" icon={Trash2} onClick={handleCanvasClear}>
                  مسح اللوحة
                </Button>
              </div>
              <div className="flex items-center gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={() => setIsDrawModalOpen(false)}>
                  إلغاء
                </Button>
                <Button type="button" variant="primary" size="sm" icon={Check} onClick={handleInsertDrawing}>
                  إدراج الرسم في الإجابة
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
