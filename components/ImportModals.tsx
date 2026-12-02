import React, { useState, useRef, useEffect } from 'react';
import {
  Upload,
  FileSpreadsheet,
  FileJson,
  ClipboardPaste,
  Download,
  Check,
  AlertCircle,
  Trash2,
  RefreshCw,
  FolderPlus,
  GraduationCap,
  Sparkles,
} from 'lucide-react';
import { Button, Modal, Badge, Input } from './UI';
import {
  ClassGroup,
  GRADE_LEVEL_LABELS,
  GRADE_LEVEL_LIST,
  GradeLevel,
  QUESTION_TYPE_LABELS,
  Question,
  QuestionType,
  Student,
} from '../types';
import {
  ParsedTableSheet,
  StudentColumnGuess,
  QuestionColumnGuess,
  parseSpreadsheetFile,
  decodeTextBuffer,
  guessStudentColumns,
  extractStudentsFromRows,
  parsePastedStudentText,
  guessQuestionColumns,
  extractQuestionsFromRows,
  parsePastedQuestionsText,
  parseJsonQuestionsBank,
  downloadStudentTemplate,
  downloadQuestionTemplate,
  downloadQuestionJsonTemplate,
} from '../utils/listImport';
import { QuestionCompactPreview, QuestionTypeBadge } from './QuestionInteractive';

interface StudentImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeClass: ClassGroup;
  onImport: (payload: {
    students: Student[];
    level: GradeLevel;
    className: string;
    targetMode: 'new_class' | 'append_current' | 'replace_current';
  }) => void;
}

export const StudentImportModal: React.FC<StudentImportModalProps> = ({
  isOpen,
  onClose,
  activeClass,
  onImport,
}) => {
  const [tab, setTab] = useState<'file' | 'paste'>('file');
  const [selectedLevel, setSelectedLevel] = useState<GradeLevel>(activeClass.level);
  const [className, setClassName] = useState<string>(activeClass.name);
  const [hasCustomName, setHasCustomName] = useState(false);
  const [targetMode, setTargetMode] = useState<'new_class' | 'append_current' | 'replace_current'>(
    'new_class'
  );

  const [sheets, setSheets] = useState<ParsedTableSheet[]>([]);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [colConfig, setColConfig] = useState<StudentColumnGuess | null>(null);
  const [pastedText, setPastedText] = useState('');
  const [previewStudents, setPreviewStudents] = useState<Student[]>([]);
  const [fileName, setFileName] = useState('');
  const [error, setError] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setError('');
      setSelectedLevel(activeClass.level);
      const short = GRADE_LEVEL_LIST.find((g) => g.value === activeClass.level)?.short || '3م';
      setClassName(`${short} جديدة` === className ? className : `${short}1`);
      setHasCustomName(false);
    }
  }, [isOpen, activeClass.level]);

  const handleSelectLevel = (lvl: GradeLevel) => {
    setSelectedLevel(lvl);
    if (!hasCustomName) {
      const short = GRADE_LEVEL_LIST.find((g) => g.value === lvl)?.short || '';
      setClassName(`${short}1`);
    }
  };

  const activeSheet = sheets[activeSheetIdx] ?? null;
  const maxCols = activeSheet
    ? Math.max(...activeSheet.rows.slice(0, 20).map((r) => r.length), 1)
    : 0;

  useEffect(() => {
    if (tab === 'file' && activeSheet && colConfig) {
      setPreviewStudents(extractStudentsFromRows(activeSheet.rows, colConfig));
    }
  }, [tab, activeSheet, colConfig]);

  useEffect(() => {
    if (tab === 'paste') {
      setPreviewStudents(parsePastedStudentText(pastedText));
    }
  }, [tab, pastedText]);

  const handleFile = async (file: File) => {
    setError('');
    try {
      const parsedSheets = await parseSpreadsheetFile(file);
      if (parsedSheets.length === 0 || parsedSheets.every((s) => s.rows.length === 0)) {
        setError('الملف فارغ أو لا يحتوي على بيانات قابلة للقراءة.');
        return;
      }
      setFileName(file.name);
      setSheets(parsedSheets);
      setActiveSheetIdx(0);
      setColConfig(guessStudentColumns(parsedSheets[0].rows));

      // Suggest class name from file name or sheet name if user hasn't edited it
      if (!hasCustomName) {
        const baseFile = file.name.replace(/\.[^.]+$/, '').trim();
        if (baseFile && baseFile.length <= 24) {
          setClassName(baseFile);
        }
      }
    } catch (err) {
      console.error(err);
      setError('تعذر قراءة الملف. تأكد من أن الملف بصيغة Excel (.xlsx / .xls) أو CSV أو TXT صالحة.');
    }
  };

  const handleSheetChange = (idx: number) => {
    setActiveSheetIdx(idx);
    const sheet = sheets[idx];
    if (sheet) {
      setColConfig(guessStudentColumns(sheet.rows));
    }
  };

  const getColLabel = (colIdx: number) => {
    if (!activeSheet) return `العمود ${colIdx + 1}`;
    const headerVal =
      colConfig && colConfig.headerRowIndex >= 0
        ? activeSheet.rows[colConfig.headerRowIndex]?.[colIdx]
        : '';
    const sampleRow =
      colConfig && colConfig.headerRowIndex >= 0
        ? activeSheet.rows[colConfig.headerRowIndex + 1]
        : activeSheet.rows[0];
    const sampleVal = sampleRow?.[colIdx] || '';
    const label = headerVal || sampleVal || `عمود ${colIdx + 1}`;
    return `${colIdx + 1}: ${label.slice(0, 22)}`;
  };

  const existingNames = new Set(activeClass.students.map((s) => s.name.trim()));
  const newUniqueCount =
    targetMode === 'append_current'
      ? previewStudents.filter((s) => !existingNames.has(s.name.trim())).length
      : previewStudents.length;

  const handleConfirmImport = () => {
    if (previewStudents.length === 0) return;
    if (targetMode === 'new_class' && !className.trim()) {
      setError('الرجاء كتابة اسم القسم لحفظ القائمة.');
      return;
    }
    onImport({
      students: previewStudents,
      level: selectedLevel,
      className: className.trim() || activeClass.name,
      targetMode,
    });
    setSheets([]);
    setFileName('');
    setPastedText('');
    setPreviewStudents([]);
    setColConfig(null);
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="تحميل وحفظ قائمة التلاميذ" maxWidth="3xl">
      <div className="space-y-5">
        {/* Step 1: Grade Level & Class Naming */}
        <div className="bg-[#EEF2FA] dark:bg-[#1E2534] border border-[#DADCE0] dark:border-[#283144] rounded-2xl p-4 space-y-4">
          <div className="flex items-center gap-2 text-[#1A237E] dark:text-[#DCE2FF] font-bold text-sm">
            <GraduationCap size={18} className="text-[#3949AB] dark:text-[#A4B7FF]" />
            <span>1. اختر المستوى الدراسي وتسمية القسم</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {GRADE_LEVEL_LIST.map((lvl) => (
              <button
                key={lvl.value}
                type="button"
                onClick={() => handleSelectLevel(lvl.value)}
                className={`md-ripple py-2.5 px-3 rounded-xl text-sm font-bold border transition-all ${
                  selectedLevel === lvl.value
                    ? 'bg-[#3949AB] text-white border-[#3949AB] md-elevation-1'
                    : 'bg-white dark:bg-[#171D29] text-[#1F1F1F] dark:text-[#E6EAF2] border-[#C4C7C5] dark:border-[#39445C] hover:border-[#3949AB]/50 hover:bg-[#F8FAFD] dark:hover:bg-[#1E2534]'
                }`}
              >
                {lvl.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div>
              <label className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2] block mb-1.5">
                اسم القسم (للحفظ)
              </label>
              <Input
                placeholder="مثال: 3م1 أو قسم أ"
                value={className}
                onChange={(e) => {
                  setClassName(e.target.value);
                  setHasCustomName(true);
                }}
              />
            </div>

            <div>
              <label className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2] block mb-1.5">
                طريقة الحفظ
              </label>
              <select
                value={targetMode}
                onChange={(e) =>
                  setTargetMode(
                    e.target.value as 'new_class' | 'append_current' | 'replace_current'
                  )
                }
                className="w-full px-3 py-2.5 rounded-[14px] bg-white dark:bg-[#171D29] border border-[#C4C7C5] dark:border-[#39445C] focus:border-[#3949AB] dark:focus:border-[#8FA4FF] outline-none text-sm font-bold text-[#1F1F1F] dark:text-[#E6EAF2]"
              >
                <option value="new_class">حفظ كقسم جديد ({GRADE_LEVEL_LABELS[selectedLevel]})</option>
                <option value="append_current">إضافة إلى القسم الحالي ({activeClass.name})</option>
                <option value="replace_current">استبدال قائمة القسم الحالي ({activeClass.name})</option>
              </select>
            </div>
          </div>
        </div>

        {/* Step 2: Source Tabs + Template */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex bg-[#EEF2FA] dark:bg-[#1E2534] p-1 rounded-full border border-[#DADCE0] dark:border-[#283144]">
            <button
              type="button"
              onClick={() => setTab('file')}
              className={`md-ripple px-4 py-1.5 rounded-full text-sm font-bold flex items-center gap-2 transition-all ${
                tab === 'file' ? 'bg-white dark:bg-[#171D29] text-[#1A237E] dark:text-[#DCE2FF] md-elevation-1' : 'text-[#444746] dark:text-[#B6C0D2] hover:text-[#1F1F1F] dark:hover:text-[#E6EAF2]'
              }`}
            >
              <FileSpreadsheet size={16} />
              ملف Excel / CSV / TXT
            </button>
            <button
              type="button"
              onClick={() => setTab('paste')}
              className={`md-ripple px-4 py-1.5 rounded-full text-sm font-bold flex items-center gap-2 transition-all ${
                tab === 'paste' ? 'bg-white dark:bg-[#171D29] text-[#1A237E] dark:text-[#DCE2FF] md-elevation-1' : 'text-[#444746] dark:text-[#B6C0D2] hover:text-[#1F1F1F] dark:hover:text-[#E6EAF2]'
              }`}
            >
              <ClipboardPaste size={16} />
              لصق قائمة أسماء
            </button>
          </div>

          <button
            type="button"
            onClick={downloadStudentTemplate}
            className="md-ripple text-sm font-bold text-[#1A237E] dark:text-[#DCE2FF] hover:bg-[#DCE0F4] dark:hover:bg-[#2F3B68] flex items-center gap-1.5 bg-[#E8EAF6] dark:bg-[#252E52] px-4 py-2 rounded-full transition-colors"
          >
            <Download size={16} />
            تحميل نموذج Excel جاهز
          </button>
        </div>

        {error && (
          <div className="p-3.5 bg-[#FFDAD6] dark:bg-[#3B171B] border border-[#F2B8B5] dark:border-[#692B31] rounded-2xl text-[#93000A] dark:text-[#FFB4AB] text-sm font-bold flex items-center gap-2">
            <AlertCircle size={18} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {tab === 'file' ? (
          <div className="space-y-4">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.ods,.csv,.tsv,.txt"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleFile(file);
                e.target.value = '';
              }}
            />

            <div
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                const file = e.dataTransfer.files?.[0];
                if (file) handleFile(file);
              }}
              className={`border-2 border-dashed rounded-2xl p-6 text-center cursor-pointer transition-all ${
                isDragging
                  ? 'border-indigo-500 bg-indigo-50 dark:bg-[#252E52]'
                  : 'border-slate-200 dark:border-[#2C3548] hover:border-indigo-300 dark:hover:border-[#8FA4FF] bg-slate-50/70 dark:bg-[#131924]/80 hover:bg-indigo-50/30 dark:hover:bg-[#252E52]/50'
              }`}
            >
              <Upload className="mx-auto text-indigo-500 dark:text-[#A4B7FF] mb-2" size={32} />
              {fileName ? (
                <div>
                  <p className="font-bold text-slate-800 dark:text-[#E6EAF2]">{fileName}</p>
                  <p className="text-xs text-indigo-600 dark:text-[#A4B7FF] mt-1">اضغط لاختيار ملف آخر</p>
                </div>
              ) : (
                <div>
                  <p className="font-bold text-slate-700 dark:text-[#D1D8E6]">اسحب ملف القائمة هنا أو اضغط للاختيار</p>
                  <p className="text-xs text-slate-400 dark:text-[#7E899E] mt-1">
                    يدعم ملفات Excel (.xlsx, .xls) و CSV (بترميز UTF-8 أو Windows-1256) والملفات النصية (.txt)
                  </p>
                </div>
              )}
            </div>

            {activeSheet && colConfig && (
              <div className="bg-slate-50 dark:bg-[#131924] p-4 rounded-2xl border border-slate-200 dark:border-[#2C3548] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-sm font-bold text-slate-700 dark:text-[#D1D8E6]">إعدادات قراءة الأعمدة</span>
                  {sheets.length > 1 && (
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-500 dark:text-[#8F99AD]">ورقة العمل:</span>
                      <select
                        value={activeSheetIdx}
                        onChange={(e) => handleSheetChange(Number(e.target.value))}
                        className="text-sm bg-white dark:bg-[#171D29] border border-slate-200 dark:border-[#2C3548] rounded-lg px-2.5 py-1.5 font-semibold text-slate-700 dark:text-[#D1D8E6] outline-none"
                      >
                        {sheets.map((s, idx) => (
                          <option key={s.name} value={idx}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="text-xs font-bold text-slate-500 dark:text-[#8F99AD] block mb-1">صيغة الاسم</label>
                    <select
                      value={colConfig.mode}
                      onChange={(e) =>
                        setColConfig({
                          ...colConfig,
                          mode: e.target.value as 'single' | 'split',
                        })
                      }
                      className="w-full text-sm bg-white dark:bg-[#171D29] border border-slate-200 dark:border-[#2C3548] rounded-xl px-3 py-2 font-medium outline-none"
                    >
                      <option value="single">عمود واحد (الاسم الكامل)</option>
                      <option value="split">عمودان (اللقب + الاسم)</option>
                    </select>
                  </div>

                  {colConfig.mode === 'single' ? (
                    <div>
                      <label className="text-xs font-bold text-slate-500 dark:text-[#8F99AD] block mb-1">عمود الاسم</label>
                      <select
                        value={colConfig.nameCol}
                        onChange={(e) =>
                          setColConfig({ ...colConfig, nameCol: Number(e.target.value) })
                        }
                        className="w-full text-sm bg-white dark:bg-[#171D29] border border-slate-200 dark:border-[#2C3548] rounded-xl px-3 py-2 font-medium outline-none"
                      >
                        {Array.from({ length: maxCols }).map((_, idx) => (
                          <option key={idx} value={idx}>
                            {getColLabel(idx)}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <>
                      <div>
                        <label className="text-xs font-bold text-slate-500 dark:text-[#8F99AD] block mb-1">عمود الاسم</label>
                        <select
                          value={colConfig.firstNameCol}
                          onChange={(e) =>
                            setColConfig({ ...colConfig, firstNameCol: Number(e.target.value) })
                          }
                          className="w-full text-sm bg-white dark:bg-[#171D29] border border-slate-200 dark:border-[#2C3548] rounded-xl px-3 py-2 font-medium outline-none"
                        >
                          {Array.from({ length: maxCols }).map((_, idx) => (
                            <option key={idx} value={idx}>
                              {getColLabel(idx)}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="text-xs font-bold text-slate-500 dark:text-[#8F99AD] block mb-1">عمود اللقب</label>
                        <select
                          value={colConfig.lastNameCol}
                          onChange={(e) =>
                            setColConfig({ ...colConfig, lastNameCol: Number(e.target.value) })
                          }
                          className="w-full text-sm bg-white dark:bg-[#171D29] border border-slate-200 dark:border-[#2C3548] rounded-xl px-3 py-2 font-medium outline-none"
                        >
                          {Array.from({ length: maxCols }).map((_, idx) => (
                            <option key={idx} value={idx}>
                              {getColLabel(idx)}
                            </option>
                          ))}
                        </select>
                      </div>
                    </>
                  )}

                  <div>
                    <label className="text-xs font-bold text-slate-500 dark:text-[#8F99AD] block mb-1">عمود الجنس (اختياري)</label>
                    <select
                      value={colConfig.genderCol}
                      onChange={(e) =>
                        setColConfig({ ...colConfig, genderCol: Number(e.target.value) })
                      }
                      className="w-full text-sm bg-white dark:bg-[#171D29] border border-slate-200 dark:border-[#2C3548] rounded-xl px-3 py-2 font-medium outline-none"
                    >
                      <option value={-1}>بدون عمود جنس</option>
                      {Array.from({ length: maxCols }).map((_, idx) => (
                        <option key={idx} value={idx}>
                          {getColLabel(idx)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-[#B6C0D2] cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={colConfig.headerRowIndex >= 0}
                    onChange={(e) =>
                      setColConfig({
                        ...colConfig,
                        headerRowIndex: e.target.checked ? 0 : -1,
                      })
                    }
                    className="rounded text-indigo-600 dark:text-[#A4B7FF]"
                  />
                  تجاهل صف العناوين (الصف {colConfig.headerRowIndex >= 0 ? colConfig.headerRowIndex + 1 : 1})
                </label>
              </div>
            )}
          </div>
        ) : (
          <div>
            <label className="text-sm font-bold text-slate-700 dark:text-[#D1D8E6] block mb-2">
              ألصق قائمة الأسماء هنا (اسم في كل سطر، أو منسوخة مباشرة من Excel)
            </label>
            <textarea
              value={pastedText}
              onChange={(e) => setPastedText(e.target.value)}
              placeholder={"مثال:\nأحمد بن علي\nسارة منصوري\nعمر خالد\nليلى حسن"}
              className="w-full h-36 p-4 rounded-2xl border-2 border-slate-200 dark:border-[#2C3548] focus:border-indigo-500 dark:focus:border-[#8FA4FF] outline-none text-sm resize-none"
            />
          </div>
        )}

        {/* Preview List */}
        {previewStudents.length > 0 && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-bold text-slate-800 dark:text-[#E6EAF2] text-sm">معاينة القائمة المستخرجة</span>
                <Badge color="indigo">{previewStudents.length} تلميذ</Badge>
                <Badge color="slate">{GRADE_LEVEL_LABELS[selectedLevel]}</Badge>
              </div>
            </div>

            <div className="max-h-48 overflow-y-auto custom-scroll border border-slate-200 dark:border-[#2C3548] rounded-2xl divide-y divide-slate-100 dark:divide-[#263042] bg-slate-50/50 dark:bg-[#131924]/70">
              {previewStudents.map((s, idx) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between px-4 py-2 text-sm hover:bg-white dark:hover:bg-[#1E2534] transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-bold text-slate-400 dark:text-[#7E899E] w-6">{idx + 1}</span>
                    <span className="font-semibold text-slate-700 dark:text-[#D1D8E6]">{s.name}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewStudents((prev) =>
                          prev.map((item) =>
                            item.id === s.id
                              ? { ...item, gender: item.gender === 'male' ? 'female' : 'male' }
                              : item
                          )
                        );
                      }}
                      className={`text-xs font-bold px-2.5 py-1 rounded-lg transition-colors ${
                        s.gender === 'female'
                          ? 'bg-pink-50 dark:bg-[#3B1829] text-pink-700 dark:text-[#F8BBD0] border border-pink-100 dark:border-[#6B2747]'
                          : 'bg-blue-50 dark:bg-[#112A3E] text-blue-700 dark:text-[#7DD3FC] border border-blue-100 dark:border-[#1E4668]'
                      }`}
                    >
                      {s.gender === 'female' ? 'أنثى' : 'ذكر'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewStudents((prev) => prev.filter((item) => item.id !== s.id))
                      }
                      className="p-1 text-slate-300 dark:text-[#5D687D] hover:text-rose-500 transition-colors"
                      title="استبعاد"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex justify-end gap-3 pt-2 border-t border-slate-100 dark:border-[#263042]">
          <Button variant="ghost" onClick={onClose}>
            إلغاء
          </Button>
          <Button
            onClick={handleConfirmImport}
            disabled={previewStudents.length === 0}
            icon={
              targetMode === 'new_class'
                ? FolderPlus
                : targetMode === 'replace_current'
                ? RefreshCw
                : Check
            }
          >
            {targetMode === 'new_class'
              ? `حفظ القسم "${className || '...'}" (${previewStudents.length})`
              : targetMode === 'replace_current'
              ? `استبدال بـ (${previewStudents.length}) تلميذ`
              : `إضافة (${newUniqueCount}) تلميذ`}
          </Button>
        </div>
      </div>
    </Modal>
  );
};

interface QuestionImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultLevel: GradeLevel;
  onImport: (imported: Question[], mode: 'append' | 'replace', level: GradeLevel) => void;
}

export const QuestionImportModal: React.FC<QuestionImportModalProps> = ({
  isOpen,
  onClose,
  defaultLevel,
  onImport,
}) => {
  const [tab, setTab] = useState<'json' | 'file' | 'paste'>('json');
  const [importMode, setImportMode] = useState<'append' | 'replace'>('append');
  const [selectedLevel, setSelectedLevel] = useState<GradeLevel>(defaultLevel);
  const [preserveJsonLevels, setPreserveJsonLevels] = useState(true);
  const [sheets, setSheets] = useState<ParsedTableSheet[]>([]);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [colConfig, setColConfig] = useState<QuestionColumnGuess | null>(null);
  const [pastedText, setPastedText] = useState('');
  const [jsonText, setJsonText] = useState('');
  const [previewQuestions, setPreviewQuestions] = useState<Question[]>([]);
  const [previewTypeFilter, setPreviewTypeFilter] = useState<QuestionType | 'all'>('all');
  const [skippedCount, setSkippedCount] = useState(0);
  const [hasExplicitLevels, setHasExplicitLevels] = useState(false);
  const [fileName, setFileName] = useState('');
  const [error, setError] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const jsonFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setError('');
      setSelectedLevel(defaultLevel);
      setPreviewTypeFilter('all');
    }
  }, [isOpen, defaultLevel]);

  const activeSheet = sheets[activeSheetIdx] ?? null;

  useEffect(() => {
    if (tab === 'file' && activeSheet && colConfig) {
      setError('');
      setSkippedCount(0);
      setHasExplicitLevels(false);
      setPreviewQuestions(extractQuestionsFromRows(activeSheet.rows, colConfig));
      setPreviewTypeFilter('all');
    }
  }, [tab, activeSheet, colConfig]);

  useEffect(() => {
    if (tab === 'paste') {
      const trimmed = pastedText.trim();
      if (!trimmed) {
        setError('');
        setSkippedCount(0);
        setHasExplicitLevels(false);
        setPreviewQuestions([]);
        return;
      }
      if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
        try {
          const result = parseJsonQuestionsBank(trimmed);
          setError('');
          setPreviewQuestions(result.questions);
          setSkippedCount(result.skippedCount);
          setHasExplicitLevels(result.hasExplicitLevels);
          setPreviewTypeFilter('all');
        } catch (err) {
          setPreviewQuestions([]);
          setSkippedCount(0);
          setError(err instanceof Error ? err.message : 'تعذر تحليل نص JSON.');
        }
      } else {
        setError('');
        setSkippedCount(0);
        setHasExplicitLevels(false);
        setPreviewQuestions(parsePastedQuestionsText(pastedText));
        setPreviewTypeFilter('all');
      }
    }
  }, [tab, pastedText]);

  useEffect(() => {
    if (tab === 'json') {
      const trimmed = jsonText.trim();
      if (!trimmed) {
        setError('');
        setSkippedCount(0);
        setHasExplicitLevels(false);
        setPreviewQuestions([]);
        return;
      }
      try {
        const result = parseJsonQuestionsBank(trimmed);
        setError('');
        setPreviewQuestions(result.questions);
        setSkippedCount(result.skippedCount);
        setHasExplicitLevels(result.hasExplicitLevels);
        setPreviewTypeFilter('all');
      } catch (err) {
        setPreviewQuestions([]);
        setSkippedCount(0);
        setHasExplicitLevels(false);
        setError(err instanceof Error ? err.message : 'تعذر قراءة ملف JSON.');
      }
    }
  }, [tab, jsonText]);

  const handleJsonFile = async (file: File) => {
    setError('');
    try {
      const buffer = await file.arrayBuffer();
      const decoded = decodeTextBuffer(buffer);
      setFileName(file.name);
      setJsonText(decoded);
      setTab('json');
    } catch (err) {
      console.error(err);
      setError('تعذر قراءة ملف JSON. تأكد من ترميز الملف وصحة تنسيقه.');
    }
  };

  const handleFile = async (file: File) => {
    if (file.name.toLowerCase().endsWith('.json')) {
      await handleJsonFile(file);
      return;
    }
    setError('');
    try {
      const parsedSheets = await parseSpreadsheetFile(file);
      if (parsedSheets.length === 0 || parsedSheets.every((s) => s.rows.length === 0)) {
        setError('الملف فارغ أو لا يحتوي على بيانات قابلة للقراءة.');
        return;
      }
      setFileName(file.name);
      setSheets(parsedSheets);
      setActiveSheetIdx(0);
      setColConfig(guessQuestionColumns(parsedSheets[0].rows));
    } catch (err) {
      console.error(err);
      setError('تعذر قراءة ملف الأسئلة. تأكد من تنسيق Excel أو CSV.');
    }
  };

  const handleOverrideQuestionType = (id: number, nextType: QuestionType) => {
    setPreviewQuestions((prev) =>
      prev.map((q) => {
        if (q.id !== id) return q;
        if (nextType === 'true_false') {
          return {
            ...q,
            type: 'true_false',
            options: ['صحيح', 'خطأ'],
            correctAnswer: q.correctAnswer === 1 ? 1 : 0,
          };
        }
        return { ...q, type: nextType };
      })
    );
  };

  const handleConfirmImport = () => {
    if (previewQuestions.length === 0) return;
    const tagged = previewQuestions.map((q) => ({
      ...q,
      type: q.type || 'mcq',
      level: preserveJsonLevels && q.level ? q.level : selectedLevel,
    }));
    onImport(tagged, importMode, selectedLevel);
    setSheets([]);
    setFileName('');
    setPastedText('');
    setJsonText('');
    setPreviewQuestions([]);
    setSkippedCount(0);
    setHasExplicitLevels(false);
    setPreviewTypeFilter('all');
    setColConfig(null);
    onClose();
  };

  const typeCounts = previewQuestions.reduce<Record<QuestionType, number>>(
    (acc, q) => {
      const t: QuestionType = q.type || 'mcq';
      acc[t] = (acc[t] || 0) + 1;
      return acc;
    },
    {
      mcq: 0,
      true_false: 0,
      matching: 0,
      drag_fill: 0,
      drag_word: 0,
      classify: 0,
      ordering: 0,
      find_error: 0,
    }
  );

  const visiblePreviewQuestions =
    previewTypeFilter === 'all'
      ? previewQuestions
      : previewQuestions.filter((q) => (q.type || 'mcq') === previewTypeFilter);

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="استيراد بنك الأسئلة" maxWidth="3xl">
      <div className="space-y-5">
        <div className="bg-[#FFF8F1] dark:bg-[#2F2113] border border-[#FFCC80]/70 dark:border-[#66461E]/80 rounded-2xl p-3.5 space-y-2.5">
          <span className="text-xs font-bold text-[#7A3800] dark:text-[#FFCC80] block">
            تحديد المستوى الدراسي للأسئلة المستوردة
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {GRADE_LEVEL_LIST.map((lvl) => (
              <button
                key={lvl.value}
                type="button"
                onClick={() => setSelectedLevel(lvl.value)}
                className={`md-ripple py-2 px-3 rounded-xl text-xs font-bold border transition-all ${
                  selectedLevel === lvl.value
                    ? 'bg-[#E65100] text-white border-[#E65100] md-elevation-1'
                    : 'bg-white dark:bg-[#171D29] text-[#1F1F1F] dark:text-[#E6EAF2] border-[#C4C7C5] dark:border-[#39445C] hover:border-[#E65100]/50'
                }`}
              >
                {lvl.label}
              </button>
            ))}
          </div>
          {hasExplicitLevels && (
            <label className="flex items-center gap-2 pt-1 text-xs font-bold text-[#7A3800] dark:text-[#FFCC80] cursor-pointer">
              <input
                type="checkbox"
                checked={preserveJsonLevels}
                onChange={(e) => setPreserveJsonLevels(e.target.checked)}
                className="rounded accent-[#E65100]"
              />
              <span>الاحتفاظ بمستوى كل سؤال المذكور في JSON (واستخدام المستوى المحدد أعلاه عند غيابه)</span>
            </label>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap bg-[#EEF2FA] dark:bg-[#1E2534] p-1 rounded-2xl sm:rounded-full border border-[#DADCE0] dark:border-[#283144] gap-1">
            <button
              type="button"
              onClick={() => setTab('json')}
              className={`md-ripple px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-bold flex items-center gap-1.5 transition-all ${
                tab === 'json' ? 'bg-white dark:bg-[#171D29] text-[#1A237E] dark:text-[#DCE2FF] md-elevation-1' : 'text-[#444746] dark:text-[#B6C0D2]'
              }`}
            >
              <FileJson size={16} />
              ملف JSON (تصنيف آلي)
            </button>
            <button
              type="button"
              onClick={() => setTab('file')}
              className={`md-ripple px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-bold flex items-center gap-1.5 transition-all ${
                tab === 'file' ? 'bg-white dark:bg-[#171D29] text-[#1A237E] dark:text-[#DCE2FF] md-elevation-1' : 'text-[#444746] dark:text-[#B6C0D2]'
              }`}
            >
              <FileSpreadsheet size={16} />
              ملف Excel / CSV
            </button>
            <button
              type="button"
              onClick={() => setTab('paste')}
              className={`md-ripple px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-bold flex items-center gap-1.5 transition-all ${
                tab === 'paste' ? 'bg-white dark:bg-[#171D29] text-[#1A237E] dark:text-[#DCE2FF] md-elevation-1' : 'text-[#444746] dark:text-[#B6C0D2]'
              }`}
            >
              <ClipboardPaste size={16} />
              لصق الأسئلة
            </button>
          </div>

          <button
            type="button"
            onClick={tab === 'json' ? downloadQuestionJsonTemplate : downloadQuestionTemplate}
            className="md-ripple text-xs sm:text-sm font-bold text-[#7A3800] dark:text-[#FFCC80] hover:bg-[#FFE0B2] dark:hover:bg-[#4F3719] flex items-center gap-1.5 bg-[#FFF3E0] dark:bg-[#332412] px-4 py-2 rounded-full transition-colors"
          >
            <Download size={16} />
            {tab === 'json' ? 'تحميل نموذج JSON' : 'تحميل نموذج Excel'}
          </button>
        </div>

        {error && (
          <div className="p-3.5 bg-[#FFDAD6] dark:bg-[#3B171B] border border-[#F2B8B5] dark:border-[#692B31] rounded-2xl text-[#93000A] dark:text-[#FFB4AB] text-sm font-bold flex items-center gap-2">
            <AlertCircle size={18} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {tab === 'json' ? (
          <div className="space-y-3">
            <input
              ref={jsonFileInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleJsonFile(file);
                e.target.value = '';
              }}
            />
            <div
              onClick={() => jsonFileInputRef.current?.click()}
              className="border-2 border-dashed border-[#C4C7C5] dark:border-[#39445C] hover:border-[#3949AB] dark:hover:border-[#8FA4FF] rounded-2xl p-5 text-center cursor-pointer bg-[#F8FAFD] dark:bg-[#131924] hover:bg-[#E8EAF6]/40 dark:hover:bg-[#252E52]/60 transition-all"
            >
              <FileJson className="mx-auto text-[#3949AB] dark:text-[#A4B7FF] mb-2" size={32} />
              {fileName && fileName.toLowerCase().endsWith('.json') ? (
                <div>
                  <p className="font-bold text-[#1F1F1F] dark:text-[#E6EAF2]">{fileName}</p>
                  <p className="text-xs text-[#3949AB] dark:text-[#A4B7FF] mt-1">اضغط لاختيار ملف JSON آخر</p>
                </div>
              ) : (
                <div>
                  <p className="font-bold text-[#1F1F1F] dark:text-[#E6EAF2]">اختر ملف بنك أسئلة بصيغة .json</p>
                  <p className="text-xs text-[#444746] dark:text-[#B6C0D2] mt-1">
                    يتم تصنيف الأسئلة آلياً حسب بنيتها: اختيار من متعدد، صح أم خطأ، ربط عبارات، إكمال فراغات، وسحب كلمات/حروف
                  </p>
                </div>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2]">
                  أو ألصق محتوى JSON مباشرة للمعاينة والتصنيف الفوري:
                </label>
                {jsonText && (
                  <button
                    type="button"
                    onClick={() => {
                      setJsonText('');
                      setFileName('');
                    }}
                    className="text-xs font-bold text-[#BA1A1A] dark:text-[#FF8A80] hover:underline"
                  >
                    مسح المحتوى
                  </button>
                )}
              </div>
              <textarea
                dir="ltr"
                value={jsonText}
                onChange={(e) => setJsonText(e.target.value)}
                placeholder={'{\n  "questions": [\n    { "question": "...", "options": ["...", "..."], "correctAnswer": 0 },\n    { "question": "...", "correctAnswer": true }\n  ]\n}'}
                className="w-full h-32 p-3.5 rounded-2xl border border-[#C4C7C5] dark:border-[#39445C] focus:border-[#3949AB] dark:focus:border-[#8FA4FF] outline-none text-xs font-mono resize-none bg-white dark:bg-[#171D29] text-[#1F1F1F] dark:text-[#E6EAF2]"
              />
            </div>
          </div>
        ) : tab === 'file' ? (
          <div className="space-y-3">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.ods,.csv,.tsv,.txt,.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleFile(file);
                e.target.value = '';
              }}
            />
            <div
              onClick={() => fileInputRef.current?.click()}
              className="border-2 border-dashed border-[#C4C7C5] dark:border-[#39445C] hover:border-[#3949AB] dark:hover:border-[#8FA4FF] rounded-2xl p-6 text-center cursor-pointer bg-[#F8FAFD] dark:bg-[#131924] hover:bg-[#E8EAF6]/40 dark:hover:bg-[#252E52]/60 transition-all"
            >
              <Upload className="mx-auto text-[#E65100] dark:text-[#FFB74D] mb-2" size={32} />
              {fileName ? (
                <div>
                  <p className="font-bold text-[#1F1F1F] dark:text-[#E6EAF2]">{fileName}</p>
                  <p className="text-xs text-[#3949AB] dark:text-[#A4B7FF] mt-1">اضغط لتغيير الملف</p>
                </div>
              ) : (
                <div>
                  <p className="font-bold text-[#1F1F1F] dark:text-[#E6EAF2]">اختر ملف Excel أو CSV للأسئلة</p>
                  <p className="text-xs text-[#444746] dark:text-[#B6C0D2] mt-1">
                    الأعمدة: السؤال | الخيار 1 | الخيار 2 | الخيار 3 | الخيار 4 | رقم الإجابة الصحيحة (1-4)
                  </p>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div>
            <label className="text-xs font-bold text-[#444746] dark:text-[#B6C0D2] block mb-2">
              ألصق الأسئلة بصيغة: السؤال | خيار 1 | خيار 2 | خيار 3 | خيار 4 | رقم الصحيح (من 1 إلى 4) — أو نص JSON
            </label>
            <textarea
              value={pastedText}
              onChange={(e) => setPastedText(e.target.value)}
              placeholder={"ما وحدة قياس القوة؟ | نيوتن | جول | واط | متر | 1\nما رمز الماء؟ | CO2 | H2O | O2 | H2 | 2"}
              className="w-full h-36 p-4 rounded-2xl border border-[#C4C7C5] dark:border-[#39445C] focus:border-[#3949AB] dark:focus:border-[#8FA4FF] outline-none text-sm resize-none bg-white dark:bg-[#171D29] text-[#1F1F1F] dark:text-[#E6EAF2]"
            />
          </div>
        )}

        {previewQuestions.length > 0 && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-[#1F1F1F] dark:text-[#E6EAF2] text-sm flex items-center gap-1.5">
                  <Sparkles size={15} className="text-[#3949AB] dark:text-[#A4B7FF]" />
                  نتائج التصنيف الآلي والمعاينة
                </span>
                <Badge color="indigo">{previewQuestions.length} سؤال</Badge>
                {skippedCount > 0 && (
                  <Badge color="amber">تم تجاوز {skippedCount} عنصر غير مكتمل</Badge>
                )}
              </div>
              <div className="flex items-center gap-1 bg-[#EEF2FA] dark:bg-[#1E2534] p-1 rounded-full border border-[#DADCE0] dark:border-[#283144] text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setImportMode('append')}
                  className={`px-3 py-1 rounded-full transition-all ${
                    importMode === 'append' ? 'bg-white dark:bg-[#171D29] text-[#1A237E] dark:text-[#DCE2FF] md-elevation-1' : 'text-[#444746] dark:text-[#B6C0D2]'
                  }`}
                >
                  إضافة للبنك الحالي
                </button>
                <button
                  type="button"
                  onClick={() => setImportMode('replace')}
                  className={`px-3 py-1 rounded-full transition-all ${
                    importMode === 'replace' ? 'bg-white dark:bg-[#171D29] text-[#BA1A1A] dark:text-[#FF8A80] md-elevation-1' : 'text-[#444746] dark:text-[#B6C0D2]'
                  }`}
                >
                  استبدال الأسئلة الحالية
                </button>
              </div>
            </div>

            {/* Auto-classified pattern summary & filter chips */}
            <div className="flex flex-wrap items-center gap-1.5 bg-[#F8FAFD] dark:bg-[#131924] px-3 py-2 rounded-2xl border border-[#E0E2EC] dark:border-[#2C3548]">
              <button
                type="button"
                onClick={() => setPreviewTypeFilter('all')}
                className={`px-3 py-1 rounded-full text-xs font-bold transition-all ${
                  previewTypeFilter === 'all'
                    ? 'bg-[#3949AB] text-white md-elevation-1'
                    : 'bg-white dark:bg-[#171D29] text-[#444746] dark:text-[#B6C0D2] border border-[#DADCE0] dark:border-[#283144] hover:bg-[#EEF2FA] dark:hover:bg-[#252E40]'
                }`}
              >
                الكل ({previewQuestions.length})
              </button>
              {(Object.keys(QUESTION_TYPE_LABELS) as QuestionType[]).map((tKey) => {
                const cnt = typeCounts[tKey] || 0;
                if (cnt === 0) return null;
                return (
                  <button
                    key={tKey}
                    type="button"
                    onClick={() => setPreviewTypeFilter(tKey)}
                    className={`px-3 py-1 rounded-full text-xs font-bold transition-all ${
                      previewTypeFilter === tKey
                        ? 'bg-[#3949AB] text-white md-elevation-1'
                        : 'bg-white dark:bg-[#171D29] text-[#1A237E] dark:text-[#DCE2FF] border border-[#DADCE0] dark:border-[#283144] hover:bg-[#E8EAF6] dark:hover:bg-[#2F3B68]'
                    }`}
                  >
                    {QUESTION_TYPE_LABELS[tKey]} ({cnt})
                  </button>
                );
              })}
            </div>

            <div className="max-h-60 overflow-y-auto custom-scroll space-y-2.5 border border-[#E0E2EC] dark:border-[#2C3548] rounded-2xl p-3 bg-[#F8FAFD] dark:bg-[#131924]">
              {visiblePreviewQuestions.map((q, idx) => (
                <div key={q.id} className="bg-white dark:bg-[#171D29] p-3.5 rounded-2xl border border-[#E0E2EC] dark:border-[#2C3548] text-sm">
                  <div className="flex flex-wrap items-start justify-between gap-2 mb-1.5">
                    <div className="font-bold text-[#1F1F1F] dark:text-[#E6EAF2] flex-1 min-w-[200px]">
                      {idx + 1}. {q.question}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <QuestionTypeBadge type={q.type} />
                      {q.level && preserveJsonLevels && (
                        <Badge color="slate">{GRADE_LEVEL_LABELS[q.level]}</Badge>
                      )}
                      <select
                        value={q.type || 'mcq'}
                        onChange={(e) =>
                          handleOverrideQuestionType(q.id, e.target.value as QuestionType)
                        }
                        title="تغيير تصنيف النمط يدوياً"
                        className="text-[11px] font-bold bg-[#EEF2FA] dark:bg-[#1E2534] text-[#1A237E] dark:text-[#DCE2FF] border border-[#C4C7C5] dark:border-[#39445C] rounded-lg px-2 py-0.5 outline-none"
                      >
                        {(Object.keys(QUESTION_TYPE_LABELS) as QuestionType[]).map((tKey) => (
                          <option key={tKey} value={tKey}>
                            {QUESTION_TYPE_LABELS[tKey]}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <QuestionCompactPreview question={q} />
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex justify-end gap-3 pt-2 border-t border-[#E0E2EC] dark:border-[#2C3548]">
          <Button variant="ghost" onClick={onClose}>
            إلغاء
          </Button>
          <Button
            onClick={handleConfirmImport}
            disabled={previewQuestions.length === 0}
            icon={Check}
          >
            استيراد ({previewQuestions.length}) سؤال
          </Button>
        </div>
      </div>
    </Modal>
  );
};
