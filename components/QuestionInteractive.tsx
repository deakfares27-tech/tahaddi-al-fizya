import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  FolderKanban,
  Link2,
  ListOrdered,
  RotateCcw,
  SearchCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import {
  LiveSessionQuestion,
  Question,
  QuestionType,
  QUESTION_TYPE_LABELS,
  RevealedQuestionSolution,
  SealedAnswerSubmissionPayload,
} from '../types';
import { Badge, Button } from './UI';

type AnyQuizQuestion = Question | LiveSessionQuestion;

interface BankToken {
  uid: string;
  text: string;
}

interface QuestionInteractiveProps {
  question: AnyQuizQuestion;
  isAnswered: boolean;
  selectedOption: number | null;
  hiddenOptions?: number[];
  revealedSolution?: RevealedQuestionSolution | null;
  isVerifying?: boolean;
  onSubmitAnswer: (optionIndex: number, isCorrectOverride?: boolean) => void;
  onSubmitSealedPayload?: (payload: SealedAnswerSubmissionPayload) => void | Promise<void>;
}

const PAIR_COLORS = [
  {
    badge: 'bg-[#3949AB] text-white',
    ring: 'border-[#3949AB] bg-[#E8EAF6] dark:bg-[#252E52] text-[#1A237E] dark:text-[#DCE2FF]',
  },
  {
    badge: 'bg-[#00695C] text-white',
    ring: 'border-[#00695C] bg-[#E0F2F1] dark:bg-[#0F2E28] text-[#004D40] dark:text-[#80CBC4]',
  },
  {
    badge: 'bg-[#E65100] text-white',
    ring: 'border-[#E65100] bg-[#FFF3E0] dark:bg-[#332412] text-[#5D2900] dark:text-[#FFCC80]',
  },
  {
    badge: 'bg-[#5E35B1] text-white',
    ring: 'border-[#5E35B1] bg-[#EDE7F6] dark:bg-[#281E42] text-[#311B92] dark:text-[#D1C4E9]',
  },
  {
    badge: 'bg-[#0277BD] text-white',
    ring: 'border-[#0277BD] bg-[#E1F5FE] dark:bg-[#112A3E] text-[#01579B] dark:text-[#7DD3FC]',
  },
  {
    badge: 'bg-[#AD1457] text-white',
    ring: 'border-[#AD1457] bg-[#FCE4EC] dark:bg-[#3B1829] text-[#880E4F] dark:text-[#F8BBD0]',
  },
];

function deterministicShuffle<T>(items: T[], seed: number): T[] {
  const arr = [...items];
  let state = Math.abs(seed || 1) + 17;
  for (let i = arr.length - 1; i > 0; i--) {
    state = (state * 1664525 + 1013904223) % 4294967296;
    const j = state % (i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export const QuestionTypeBadge: React.FC<{ type?: QuestionType | 'equation_balance' }> = ({
  type = 'mcq',
}) => {
  if (type === 'equation_balance') {
    return <Badge color="green">موازنة معادلة كيميائية</Badge>;
  }
  const colorMap: Record<QuestionType, 'indigo' | 'green' | 'amber' | 'slate' | 'red'> = {
    mcq: 'slate',
    true_false: 'green',
    matching: 'indigo',
    drag_fill: 'amber',
    drag_word: 'indigo',
    classify: 'green',
    ordering: 'amber',
    find_error: 'red',
  };
  return <Badge color={colorMap[type] || 'slate'}>{QUESTION_TYPE_LABELS[type] || QUESTION_TYPE_LABELS.mcq}</Badge>;
};

export const QuestionCompactPreview: React.FC<{ question: AnyQuizQuestion }> = ({ question }) => {
  if (question.type === 'equation_balance') {
    return (
      <p className="text-xs font-bold text-[#006C4C] dark:text-[#6EE7B7] mt-1">
        معادلة كيميائية تفاعلية للموازنة
      </p>
    );
  }
  const qType: QuestionType = question.type || 'mcq';

  if (qType === 'matching' && question.pairs && question.pairs.length > 0) {
    return (
      <div className="grid grid-cols-1 gap-1.5 mt-2">
        {question.pairs.map((pair, idx) => (
          <div
            key={idx}
            className="flex flex-wrap items-center justify-between gap-2 text-xs px-3 py-1.5 rounded-xl bg-[#EEF2FA] dark:bg-[#1E2534] border border-[#DADCE0] dark:border-[#283144]"
          >
            <span className="font-bold text-[#1A237E] dark:text-[#DCE2FF]">{pair.left}</span>
            <span className="text-[#3949AB] dark:text-[#A4B7FF] font-black">↔</span>
            <span className="text-[#1F1F1F] dark:text-[#E6EAF2] font-medium">{pair.right}</span>
          </div>
        ))}
      </div>
    );
  }

  if (qType === 'drag_fill') {
    const tokens = question.correctTokens || [];
    const parts = (question.fillTemplate || '').split('___');
    return (
      <div className="mt-2 space-y-1.5">
        <p className="text-xs md:text-sm text-[#1F1F1F] dark:text-[#E6EAF2] leading-relaxed bg-[#FFF8F1] dark:bg-[#2F2113] border border-[#FFCC80]/60 rounded-xl px-3 py-2">
          {parts.map((part, idx) => (
            <React.Fragment key={idx}>
              <span>{part}</span>
              {idx < parts.length - 1 && (
                <span className="inline-block mx-1 px-2 py-0.5 rounded-md bg-[#E6F4EA] dark:bg-[#0F2E24] text-[#00553B] dark:text-[#86EFAC] font-black text-xs border border-[#A8DAB5] dark:border-[#1E5641]">
                  {tokens[idx] || '___'}
                </span>
              )}
            </React.Fragment>
          ))}
        </p>
        {question.distractorTokens && question.distractorTokens.length > 0 && (
          <p className="text-[11px] text-[#444746] dark:text-[#B6C0D2]">
            كلمات مموّهة: {question.distractorTokens.join(' · ')}
          </p>
        )}
      </div>
    );
  }

  if (qType === 'drag_word') {
    const tokens = question.correctTokens || [];
    return (
      <div className="mt-2 space-y-1.5">
        <div
          className="flex flex-wrap items-center gap-1.5 bg-[#E6F4EA]/70 border border-[#A8DAB5] dark:border-[#1E5641] rounded-xl px-3 py-2"
          dir={question.ltrTokens ? 'ltr' : 'rtl'}
        >
          {tokens.map((tok, idx) => (
            <span
              key={idx}
              className="px-2.5 py-0.5 rounded-lg bg-[#006C4C] text-white font-bold text-xs"
            >
              {tok}
            </span>
          ))}
        </div>
        {question.distractorTokens && question.distractorTokens.length > 0 && (
          <div className="flex flex-wrap items-center gap-1 text-[11px] text-[#444746] dark:text-[#B6C0D2]">
            <span>مموّهات:</span>
            {question.distractorTokens.map((tok, idx) => (
              <span key={idx} className="px-2 py-0.5 rounded-md bg-[#EEF2FA] dark:bg-[#1E2534] text-[#444746] dark:text-[#B6C0D2]">
                {tok}
              </span>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (qType === 'classify' && question.categories && question.categories.length > 0) {
    const items = question.classifyItems || [];
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 mt-2">
        {question.categories.map((cat, cIdx) => {
          const catItems = items.filter((it) => it.categoryIndex === cIdx);
          return (
            <div
              key={cIdx}
              className="rounded-xl bg-[#EEF2FA] dark:bg-[#1E2534] border border-[#DADCE0] dark:border-[#283144] px-3 py-2 space-y-1"
            >
              <p className="text-xs font-black text-[#1A237E] dark:text-[#DCE2FF]">{cat}</p>
              <div className="flex flex-wrap gap-1">
                {catItems.map((it, idx) => (
                  <span
                    key={idx}
                    className="text-[11px] px-2 py-0.5 rounded-lg bg-white dark:bg-[#171D29] border border-[#C5CAE9] dark:border-[#3F4D82] text-[#1F1F1F] dark:text-[#E6EAF2] font-semibold"
                  >
                    {it.text}
                  </span>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  if (qType === 'ordering' && question.orderItems && question.orderItems.length > 0) {
    return (
      <div className="mt-2 space-y-1">
        {question.orderDirectionLabel && (
          <p className="text-[11px] font-bold text-[#7A3500] dark:text-[#FFCC80]">{question.orderDirectionLabel}</p>
        )}
        <div className="space-y-1">
          {question.orderItems.map((step, idx) => (
            <div
              key={idx}
              className="flex items-center gap-2 text-xs px-2.5 py-1.5 rounded-xl bg-[#FFF8F1] dark:bg-[#2F2113] border border-[#FFCC80]/60 text-[#1F1F1F] dark:text-[#E6EAF2]"
            >
              <span className="w-5 h-5 rounded-md bg-[#E65100] text-white font-black text-[11px] flex items-center justify-center shrink-0">
                {idx + 1}
              </span>
              <span className="font-semibold">{step}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (qType === 'find_error' && question.errorSegments && question.errorSegments.length > 0) {
    const errIdx = question.errorIndex ?? 0;
    const correctFix =
      question.correctionOptions?.[question.correctCorrectionIndex ?? 0] || '';
    return (
      <div className="mt-2 space-y-1.5">
        <div
          className="flex flex-wrap items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F8FAFD] dark:bg-[#131924] border border-[#DADCE0] dark:border-[#283144]"
          dir={question.ltrTokens ? 'ltr' : 'rtl'}
        >
          {question.errorSegments.map((seg, idx) => (
            <span
              key={idx}
              className={`px-2 py-0.5 rounded-lg text-xs font-bold ${
                idx === errIdx
                  ? 'bg-[#FFDAD6] dark:bg-[#3B171B] text-[#93000A] dark:text-[#FFB4AB] border border-[#F2B8B5] dark:border-[#692B31] line-through'
                  : 'bg-white dark:bg-[#171D29] text-[#1F1F1F] dark:text-[#E6EAF2] border border-[#E0E2EC] dark:border-[#2C3548]'
              }`}
            >
              {seg}
            </span>
          ))}
        </div>
        {correctFix && (
          <p className="text-xs font-bold text-[#00553B] dark:text-[#86EFAC] bg-[#E6F4EA] dark:bg-[#0F2E24] border border-[#A8DAB5] dark:border-[#1E5641] rounded-lg px-2.5 py-1 inline-block">
            التصحيح: {correctFix}
          </p>
        )}
      </div>
    );
  }

  if (qType === 'true_false') {
    return (
      <div className="grid grid-cols-2 gap-1.5 mt-2">
        {['صحيح', 'خطأ'].map((label, idx) => (
          <div
            key={idx}
            className={`text-xs md:text-sm px-3 py-1.5 rounded-xl border text-center ${
              idx === question.correctAnswer
                ? 'bg-[#E6F4EA] dark:bg-[#0F2E24] text-[#00553B] dark:text-[#86EFAC] border-[#A8DAB5] dark:border-[#1E5641] font-bold'
                : 'bg-[#F8FAFD] dark:bg-[#131924] text-[#747775] dark:text-[#8F99AD] border-[#E0E2EC] dark:border-[#2C3548]'
            }`}
          >
            {idx === question.correctAnswer && '✓ '}
            {label}
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 mt-2">
      {question.options.map((opt, idx) => (
        <div
          key={idx}
          className={`text-xs md:text-sm px-3 py-1.5 rounded-xl border ${
            idx === question.correctAnswer
              ? 'bg-[#E6F4EA] dark:bg-[#0F2E24] text-[#00553B] dark:text-[#86EFAC] border-[#A8DAB5] dark:border-[#1E5641] font-bold'
              : 'bg-[#F8FAFD] dark:bg-[#131924] text-[#444746] dark:text-[#B6C0D2] border-[#E0E2EC] dark:border-[#2C3548]'
          }`}
        >
          {idx === question.correctAnswer && '✓ '}
          {opt}
        </div>
      ))}
    </div>
  );
};

export const QuestionInteractive: React.FC<QuestionInteractiveProps> = React.memo(({
  question,
  isAnswered,
  selectedOption,
  hiddenOptions,
  revealedSolution,
  isVerifying = false,
  onSubmitAnswer,
  onSubmitSealedPayload,
}) => {
  const qType: QuestionType =
    question.type && question.type !== 'equation_balance' ? question.type : 'mcq';
  const liveQuestion = question as LiveSessionQuestion;
  const isSealedMode = Boolean(
    liveQuestion.isSealed && liveQuestion.sealedAnswer && onSubmitSealedPayload
  );
  const resolvedCorrectAnswer = revealedSolution?.correctAnswer ?? question.correctAnswer;
  const effectiveDisabled = isAnswered || isVerifying;

  // Matching state: maps leftIdx -> rightOrigIdx
  const [activeLeftIdx, setActiveLeftIdx] = useState<number | null>(0);
  const [leftToRight, setLeftToRight] = useState<Record<number, number>>({});
  const [draggedLeftIdx, setDraggedLeftIdx] = useState<number | null>(null);

  // Drag fill / Drag word slots
  const [slots, setSlots] = useState<(BankToken | null)[]>([]);
  const [dragPayload, setDragPayload] = useState<
    { from: 'bank'; token: BankToken } | { from: 'slot'; slotIdx: number; token: BankToken } | null
  >(null);

  // Classify state: maps itemOrigIdx -> categoryIdx
  const [classifyMap, setClassifyMap] = useState<Record<number, number>>({});
  const [activeClassifyItemIdx, setActiveClassifyItemIdx] = useState<number | null>(null);
  const [draggedClassifyIdx, setDraggedClassifyIdx] = useState<number | null>(null);

  // Ordering state: array of { origIdx, text }
  const [orderList, setOrderList] = useState<Array<{ origIdx: number; text: string }>>([]);
  const [draggedOrderPos, setDraggedOrderPos] = useState<number | null>(null);

  // Find Error state
  const [pickedErrorSegIdx, setPickedErrorSegIdx] = useState<number | null>(null);
  const [pickedCorrectionIdx, setPickedCorrectionIdx] = useState<number | null>(null);

  const shuffledClassifyItems = useMemo(() => {
    const items = question.classifyItems || [];
    if (items.length > 0) {
      const indexed: Array<{ text: string; categoryIndex: number; origIdx: number }> = items.map(
        (it, origIdx) => ({ ...it, origIdx })
      );
      if (indexed.length <= 1) return indexed;
      let shuffled = deterministicShuffle<{ text: string; categoryIndex: number; origIdx: number }>(
        indexed,
        question.id * 29 + 11
      );
      if (shuffled.every((it, idx) => it.origIdx === idx)) {
        shuffled = [...shuffled.slice(1), shuffled[0]];
      }
      return shuffled;
    }
    const sealedPool = liveQuestion.classifyPool || [];
    return sealedPool.map((text, origIdx) => ({
      text,
      categoryIndex: -1,
      origIdx,
    }));
  }, [question.id, question.classifyItems, liveQuestion.classifyPool]);

  const initialShuffledOrder = useMemo(() => {
    const items = question.orderItems || [];
    if (items.length > 0) {
      const indexed: Array<{ origIdx: number; text: string }> = items.map((text, origIdx) => ({
        origIdx,
        text,
      }));
      if (indexed.length <= 1) return indexed;
      let shuffled = deterministicShuffle<{ origIdx: number; text: string }>(
        indexed,
        question.id * 41 + 19
      );
      if (shuffled.every((it, idx) => it.origIdx === idx)) {
        shuffled = [...shuffled.slice(1), shuffled[0]];
      }
      return shuffled;
    }
    const sealedOrderPool = liveQuestion.orderPool || [];
    return sealedOrderPool.map((text, origIdx) => ({
      origIdx,
      text,
    }));
  }, [question.id, question.orderItems, liveQuestion.orderPool]);

  const shuffledCorrectionOptions = useMemo(() => {
    const opts = question.correctionOptions || [];
    const indexed: Array<{ origIdx: number; text: string }> = opts.map((text, origIdx) => ({
      origIdx,
      text,
    }));
    if (indexed.length <= 1) return indexed;
    return deterministicShuffle<{ origIdx: number; text: string }>(indexed, question.id * 23 + 5);
  }, [question.id, question.correctionOptions]);

  const matchingLeftItems = useMemo(() => {
    if (question.pairs && question.pairs.length > 0) {
      return question.pairs.map((p) => p.left);
    }
    return liveQuestion.matchingLeftItems || [];
  }, [question.pairs, liveQuestion.matchingLeftItems]);

  const shuffledRightPairs = useMemo(() => {
    const pairs = question.pairs || [];
    if (pairs.length > 0) {
      if (pairs.length <= 1) {
        return pairs.map((p, idx) => ({ right: p.right, origIdx: idx }));
      }
      const items: Array<{ right: string; origIdx: number }> = pairs.map((p, idx) => ({
        right: p.right,
        origIdx: idx,
      }));
      let shuffled = deterministicShuffle<{ right: string; origIdx: number }>(
        items,
        question.id * 31 + 7
      );
      if (shuffled.every((item, idx) => item.origIdx === idx)) {
        shuffled = [...shuffled.slice(1), shuffled[0]];
      }
      return shuffled;
    }
    const sealedPool = liveQuestion.matchingRightPool || [];
    return sealedPool.map((right, idx) => ({ right, origIdx: idx }));
  }, [question.id, question.pairs, liveQuestion.matchingRightPool]);

  const bankTokens = useMemo<BankToken[]>(() => {
    const correct = question.correctTokens || [];
    const distractors = question.distractorTokens || [];
    if (correct.length > 0 || distractors.length > 0) {
      const all: BankToken[] = [...correct, ...distractors].map((text, idx) => ({
        uid: `${question.id}-tok-${idx}`,
        text,
      }));
      let shuffled = deterministicShuffle(all, question.id * 17 + 13);
      if (shuffled.length > 1 && shuffled.every((t, idx) => t.uid === all[idx].uid)) {
        shuffled = [...shuffled.slice(1), shuffled[0]];
      }
      return shuffled;
    }
    const sealedPool = liveQuestion.fillTokenPool || [];
    return sealedPool.map((text, idx) => ({
      uid: `${question.id}-tok-${idx}`,
      text,
    }));
  }, [question.id, question.correctTokens, question.distractorTokens, liveQuestion.fillTokenPool]);

  const targetSlotCount = useMemo(() => {
    if (qType === 'drag_fill') {
      const blanks = Math.max(0, (question.fillTemplate || '').split('___').length - 1);
      return blanks || liveQuestion.blankCount || (question.correctTokens?.length ?? 0);
    }
    if (qType === 'drag_word') {
      return liveQuestion.blankCount ?? (question.correctTokens?.length ?? 0);
    }
    return 0;
  }, [qType, question.fillTemplate, question.correctTokens, liveQuestion.blankCount]);

  useEffect(() => {
    setActiveLeftIdx(0);
    setLeftToRight({});
    setDraggedLeftIdx(null);
    setDragPayload(null);
    setSlots(Array.from({ length: targetSlotCount }, () => null));
    setClassifyMap({});
    setActiveClassifyItemIdx(shuffledClassifyItems[0]?.origIdx ?? null);
    setDraggedClassifyIdx(null);
    setOrderList(initialShuffledOrder);
    setDraggedOrderPos(null);
    setPickedErrorSegIdx(null);
    setPickedCorrectionIdx(null);
  }, [question.id, targetSlotCount, shuffledClassifyItems, initialShuffledOrder]);

  // --- 0. STANDARD MCQ ---
  if (qType === 'mcq') {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 sm:gap-2.5 my-auto overflow-y-auto custom-scroll py-0.5 sm:py-1">
        {question.options.map((opt, idx) => {
          const isEliminatedByLifeline = !isAnswered && !!hiddenOptions?.includes(idx);
          let style =
            'bg-[#F8FAFD] dark:bg-[#131924] hover:bg-[#E8EAF6]/60 border-[#DADCE0] dark:border-[#283144] hover:border-[#3949AB]/50 text-[#1F1F1F] dark:text-[#E6EAF2]';
          const isSelected = selectedOption === idx;
          const isCorrect = idx === resolvedCorrectAnswer;

          if (isEliminatedByLifeline) {
            style =
              'opacity-25 line-through bg-[#F1F3F4] dark:bg-[#131924] border-dashed border-[#DADCE0] dark:border-[#283144] text-[#747775] dark:text-[#8F99AD] cursor-not-allowed';
          } else if (isAnswered) {
            if (isCorrect) {
              style =
                'bg-[#E6F4EA] dark:bg-[#0F2E24] border-[#006C4C] text-[#003825] dark:text-[#A7F3D0] ring-1 ring-[#006C4C]';
            } else if (isSelected && !isCorrect) {
              style = 'bg-[#FFDAD6] dark:bg-[#3B171B] border-[#BA1A1A] text-[#410002] dark:text-[#FFDAD6]';
            } else {
              style = 'opacity-50 bg-[#F8FAFD] dark:bg-[#131924] border-[#E0E2EC] dark:border-[#2C3548] text-[#747775] dark:text-[#8F99AD]';
            }
          } else if (isSelected) {
            style = 'bg-[#E8EAF6] dark:bg-[#252E52] border-[#3949AB] text-[#1A237E] dark:text-[#DCE2FF]';
          }

          return (
            <button
              key={idx}
              type="button"
              disabled={effectiveDisabled || isEliminatedByLifeline}
              onClick={() => {
                if (isSealedMode && onSubmitSealedPayload) {
                  void onSubmitSealedPayload({ selectedOption: idx });
                } else {
                  onSubmitAnswer(idx, idx === question.correctAnswer);
                }
              }}
              className={`md-ripple w-full min-h-[42px] sm:min-h-[52px] px-3 py-2 sm:p-3.5 text-right rounded-xl sm:rounded-2xl border-2 font-bold transition-all duration-150 flex items-center justify-between gap-2 text-xs sm:text-sm md:text-base leading-snug md-elevation-1 ${style}`}
            >
              <span>{opt}</span>
              {isAnswered && isCorrect && (
                <Check size={16} className="text-[#006C4C] dark:text-[#6EE7B7] shrink-0" />
              )}
              {isAnswered && isSelected && !isCorrect && (
                <XCircle size={16} className="text-[#BA1A1A] dark:text-[#FF8A80] shrink-0" />
              )}
            </button>
          );
        })}
      </div>
    );
  }

  // --- 1. TRUE / FALSE ---
  if (qType === 'true_false') {
    const tfOptions =
      question.options && question.options.length >= 2 ? question.options.slice(0, 2) : ['صحيح', 'خطأ'];

    return (
      <div className="grid grid-cols-2 gap-2 sm:gap-3 my-auto py-1 sm:py-2">
        {tfOptions.map((label, idx) => {
          const isSelected = selectedOption === idx;
          const isCorrect = idx === resolvedCorrectAnswer;
          const isTrueCard = idx === 0;
          let style = isTrueCard
            ? 'bg-[#E6F4EA]/60 hover:bg-[#E6F4EA] dark:hover:bg-[#164234] border-[#A8DAB5] dark:border-[#1E5641] text-[#003825] dark:text-[#A7F3D0]'
            : 'bg-[#FFDAD6]/45 hover:bg-[#FFDAD6]/80 border-[#F2B8B5] dark:border-[#692B31] text-[#410002] dark:text-[#FFDAD6]';

          if (isAnswered) {
            if (isCorrect) {
              style =
                'bg-[#E6F4EA] dark:bg-[#0F2E24] border-[#006C4C] text-[#003825] dark:text-[#A7F3D0] ring-2 ring-[#006C4C]/35';
            } else if (isSelected && !isCorrect) {
              style = 'bg-[#FFDAD6] dark:bg-[#3B171B] border-[#BA1A1A] text-[#410002] dark:text-[#FFDAD6]';
            } else {
              style = 'opacity-45 bg-[#F8FAFD] dark:bg-[#131924] border-[#E0E2EC] dark:border-[#2C3548] text-[#747775] dark:text-[#8F99AD]';
            }
          }

          return (
            <button
              key={idx}
              type="button"
              disabled={effectiveDisabled}
              onClick={() => {
                if (isSealedMode && onSubmitSealedPayload) {
                  void onSubmitSealedPayload({ selectedOption: idx });
                } else {
                  onSubmitAnswer(idx, idx === question.correctAnswer);
                }
              }}
              className={`md-ripple p-3.5 sm:p-5 md:p-6 rounded-2xl sm:rounded-[22px] border-2 font-black text-base sm:text-lg md:text-xl transition-all duration-150 flex items-center justify-center gap-2 sm:gap-3 md-elevation-1 ${style}`}
            >
              <span
                className={`w-8 h-8 sm:w-10 sm:h-10 rounded-full flex items-center justify-center text-white shrink-0 ${
                  isTrueCard ? 'bg-[#006C4C]' : 'bg-[#BA1A1A]'
                }`}
              >
                {isTrueCard ? <Check size={18} /> : <XCircle size={18} />}
              </span>
              <span>{label}</span>
            </button>
          );
        })}
      </div>
    );
  }

  // --- 2. MATCHING PAIRS ---
  if (qType === 'matching') {
    const pairs = question.pairs || [];
    const totalPairs = matchingLeftItems.length;
    const pairedCount = Object.keys(leftToRight).length;
    const allPaired = totalPairs > 0 && pairedCount === totalPairs;

    const assignPair = (leftIdx: number, rightOrigIdx: number) => {
      if (effectiveDisabled) return;
      setLeftToRight((prev) => {
        const next: Record<number, number> = {};
        Object.entries(prev).forEach(([lKey, rVal]) => {
          const lNum = Number(lKey);
          const rNum = Number(rVal);
          if (rNum !== rightOrigIdx && lNum !== leftIdx) {
            next[lNum] = rNum;
          }
        });
        next[leftIdx] = rightOrigIdx;

        // Auto-select next unpaired left item for rapid tapping
        const nextUnpaired = matchingLeftItems.findIndex((_, idx) => !(idx in next));
        setActiveLeftIdx(nextUnpaired >= 0 ? nextUnpaired : null);
        return next;
      });
    };

    const handleConfirmMatching = () => {
      if (!allPaired || effectiveDisabled) return;
      if (isSealedMode && onSubmitSealedPayload) {
        const matchingSelections: Record<string, string> = {};
        matchingLeftItems.forEach((leftLabel, lIdx) => {
          const rOrigIdx = leftToRight[lIdx];
          const foundRight = shuffledRightPairs.find((item) => item.origIdx === rOrigIdx);
          matchingSelections[leftLabel] = foundRight?.right || '';
        });
        void onSubmitSealedPayload({ matchingSelections });
        return;
      }
      const isCorrect = pairs.every((_, idx) => leftToRight[idx] === idx);
      onSubmitAnswer(isCorrect ? 1 : 0, isCorrect);
    };

    const getAssignedLeftForRight = (rightOrigIdx: number): number | null => {
      const entry = Object.entries(leftToRight).find(([, rVal]) => rVal === rightOrigIdx);
      return entry ? Number(entry[0]) : null;
    };

    return (
      <div className="flex-1 min-h-0 flex flex-col justify-between gap-1.5 sm:gap-3 overflow-y-auto custom-scroll py-0.5 sm:py-1">
        <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs text-[#1A237E] dark:text-[#DCE2FF] bg-[#E8EAF6] dark:bg-[#252E52] border border-[#C5CAE9] dark:border-[#3F4D82] rounded-xl sm:rounded-2xl px-2.5 py-1.5 sm:px-3.5 sm:py-2">
          <span className="font-bold flex items-center gap-1.5 truncate">
            <Link2 size={13} className="shrink-0" />
            <span className="sm:hidden">اضغط للربط بين العمودين</span>
            <span className="hidden sm:inline">اسحب العبارة من اليمين نحو ما يناسبها في اليسار أو اضغط للربط بينهما</span>
          </span>
          {!isAnswered && pairedCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setLeftToRight({});
                setActiveLeftIdx(0);
              }}
              className="text-[#3949AB] dark:text-[#A4B7FF] font-bold hover:underline flex items-center gap-1 shrink-0"
            >
              <RotateCcw size={12} /> مسح
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-1.5 sm:gap-2.5">
          {/* Right Column in RTL (Left array items) */}
          <div className="space-y-1.5 sm:space-y-2">
            {matchingLeftItems.map((leftLabel, lIdx) => {
              const color = PAIR_COLORS[lIdx % PAIR_COLORS.length];
              const isPaired = lIdx in leftToRight;
              const isActive = !effectiveDisabled && activeLeftIdx === lIdx;
              const selectedRightText =
                shuffledRightPairs.find((r) => r.origIdx === leftToRight[lIdx])?.right || '';
              const isPairCorrect =
                isAnswered &&
                (revealedSolution?.pairs
                  ? revealedSolution.pairs.some(
                      (p) => p.left === leftLabel && p.right === selectedRightText
                    )
                  : leftToRight[lIdx] === lIdx);

              let cardStyle = isPaired
                ? color.ring
                : isActive
                ? 'border-[#3949AB] bg-[#E8EAF6] dark:bg-[#252E52] ring-2 ring-[#3949AB]/25 text-[#1A237E] dark:text-[#DCE2FF]'
                : 'border-[#DADCE0] dark:border-[#283144] bg-white dark:bg-[#171D29] hover:border-[#3949AB]/60 text-[#1F1F1F] dark:text-[#E6EAF2]';

              if (isAnswered) {
                cardStyle = isPairCorrect
                  ? 'border-[#006C4C] bg-[#E6F4EA] dark:bg-[#0F2E24] text-[#003825] dark:text-[#A7F3D0]'
                  : 'border-[#BA1A1A] bg-[#FFDAD6] dark:bg-[#3B171B] text-[#410002] dark:text-[#FFDAD6]';
              }

              return (
                <button
                  key={lIdx}
                  type="button"
                  disabled={effectiveDisabled}
                  draggable={!effectiveDisabled}
                  onDragStart={() => {
                    setDraggedLeftIdx(lIdx);
                    setActiveLeftIdx(lIdx);
                  }}
                  onDragEnd={() => setDraggedLeftIdx(null)}
                  onClick={() => setActiveLeftIdx(lIdx)}
                  className={`md-ripple w-full p-1.5 sm:p-2.5 md:p-3 rounded-xl sm:rounded-2xl border-2 text-right font-bold text-[11px] sm:text-xs md:text-sm transition-all flex items-center justify-between gap-1.5 sm:gap-2 ${cardStyle}`}
                >
                  <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                    <span
                      className={`w-5 h-5 sm:w-6 sm:h-6 rounded-md sm:rounded-lg flex items-center justify-center text-[10px] sm:text-xs font-black shrink-0 ${color.badge}`}
                    >
                      {lIdx + 1}
                    </span>
                    <span className="leading-snug">{leftLabel}</span>
                  </div>
                  {isAnswered && (
                    isPairCorrect ? (
                      <Check size={14} className="text-[#006C4C] dark:text-[#6EE7B7] shrink-0" />
                    ) : (
                      <XCircle size={14} className="text-[#BA1A1A] dark:text-[#FF8A80] shrink-0" />
                    )
                  )}
                </button>
              );
            })}
          </div>

          {/* Left Column in RTL (Shuffled Right targets) */}
          <div className="space-y-1.5 sm:space-y-2">
            {shuffledRightPairs.map((item) => {
              const assignedLeft = getAssignedLeftForRight(item.origIdx);
              const color =
                assignedLeft !== null ? PAIR_COLORS[assignedLeft % PAIR_COLORS.length] : null;
              const assignedLeftLabel =
                assignedLeft !== null ? matchingLeftItems[assignedLeft] : '';
              const resolvedTrueLeftIdx = revealedSolution?.pairs
                ? revealedSolution.pairs.findIndex((p) => p.right === item.right)
                : item.origIdx;
              const isMatchedRight =
                isAnswered &&
                (revealedSolution?.pairs
                  ? Boolean(
                      assignedLeftLabel &&
                        revealedSolution.pairs.some(
                          (p) => p.left === assignedLeftLabel && p.right === item.right
                        )
                    )
                  : assignedLeft === item.origIdx);

              let targetStyle = color
                ? color.ring
                : activeLeftIdx !== null
                ? 'border-dashed border-[#3949AB]/50 bg-[#F8FAFD] dark:bg-[#131924] hover:bg-[#E8EAF6]/60 text-[#1F1F1F] dark:text-[#E6EAF2]'
                : 'border-[#DADCE0] dark:border-[#283144] bg-white dark:bg-[#171D29] text-[#1F1F1F] dark:text-[#E6EAF2]';

              if (isAnswered) {
                targetStyle = isMatchedRight
                  ? 'border-[#006C4C] bg-[#E6F4EA] dark:bg-[#0F2E24] text-[#003825] dark:text-[#A7F3D0]'
                  : 'border-[#BA1A1A] bg-[#FFDAD6] dark:bg-[#3B171B] text-[#410002] dark:text-[#FFDAD6]';
              }

              return (
                <button
                  key={item.origIdx}
                  type="button"
                  disabled={effectiveDisabled}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (draggedLeftIdx !== null) {
                      assignPair(draggedLeftIdx, item.origIdx);
                      setDraggedLeftIdx(null);
                    }
                  }}
                  onClick={() => {
                    if (activeLeftIdx !== null) {
                      assignPair(activeLeftIdx, item.origIdx);
                    } else if (assignedLeft !== null) {
                      setLeftToRight((prev) => {
                        const copy = { ...prev };
                        delete copy[assignedLeft];
                        return copy;
                      });
                      setActiveLeftIdx(assignedLeft);
                    }
                  }}
                  className={`md-ripple w-full p-1.5 sm:p-2.5 md:p-3 rounded-xl sm:rounded-2xl border-2 text-right font-semibold text-[11px] sm:text-xs md:text-sm transition-all flex items-center justify-between gap-1.5 sm:gap-2 ${targetStyle}`}
                >
                  <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                    {color && assignedLeft !== null ? (
                      <span
                        className={`w-5 h-5 sm:w-6 sm:h-6 rounded-md sm:rounded-lg flex items-center justify-center text-[10px] sm:text-xs font-black shrink-0 ${color.badge}`}
                      >
                        {assignedLeft + 1}
                      </span>
                    ) : (
                      <span className="w-5 h-5 sm:w-6 sm:h-6 rounded-md sm:rounded-lg border border-dashed border-[#747775]/50 flex items-center justify-center text-[10px] text-[#747775] dark:text-[#8F99AD] shrink-0">
                        ؟
                      </span>
                    )}
                    <span className="leading-snug">{item.right}</span>
                  </div>
                  {isAnswered && !isMatchedRight && resolvedTrueLeftIdx >= 0 && (
                    <span className="text-[10px] sm:text-[11px] font-black text-[#00553B] dark:text-[#86EFAC] bg-[#E6F4EA] dark:bg-[#0F2E24] border border-[#A8DAB5] dark:border-[#1E5641] px-1.5 py-0.5 rounded-md shrink-0">
                      #{resolvedTrueLeftIdx + 1}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {!isAnswered && (
          <div className="shrink-0 pt-0.5">
            <Button
              fullWidth
              size="sm"
              disabled={!allPaired || effectiveDisabled}
              onClick={handleConfirmMatching}
              icon={Check}
            >
              تأكيد الربط ({pairedCount}/{totalPairs})
            </Button>
          </div>
        )}
      </div>
    );
  }

  // --- 2B. CLASSIFY CARDS INTO CATEGORY BOXES ---
  if (qType === 'classify') {
    const categories = question.categories || [];
    const totalItems = shuffledClassifyItems.length;
    const assignedCount = Object.keys(classifyMap).length;
    const allAssigned = totalItems > 0 && assignedCount === totalItems;
    const unassignedItems = shuffledClassifyItems.filter((it) => !(it.origIdx in classifyMap));

    const CATEGORY_STYLES = [
      {
        header: 'bg-[#3949AB] text-white',
        box: 'border-[#9FA8DA] dark:border-[#4B5A94] bg-[#E8EAF6]/45',
        activeBox: 'border-[#3949AB] bg-[#E8EAF6]/80 ring-2 ring-[#3949AB]/25',
      },
      {
        header: 'bg-[#006C4C] text-white',
        box: 'border-[#80CBC4] dark:border-[#1E5D50] bg-[#E0F2F1]/45',
        activeBox: 'border-[#006C4C] bg-[#E0F2F1]/80 ring-2 ring-[#006C4C]/25',
      },
      {
        header: 'bg-[#E65100] text-white',
        box: 'border-[#FFCC80] dark:border-[#66461E] bg-[#FFF3E0]/45',
        activeBox: 'border-[#E65100] bg-[#FFF3E0]/80 ring-2 ring-[#E65100]/25',
      },
      {
        header: 'bg-[#6A1B9A] text-white',
        box: 'border-[#CE93D8] dark:border-[#533370] bg-[#F3E5F5]/45',
        activeBox: 'border-[#6A1B9A] bg-[#F3E5F5]/80 ring-2 ring-[#6A1B9A]/25',
      },
    ];

    const assignToCategory = (itemOrigIdx: number, catIdx: number) => {
      if (isAnswered) return;
      setClassifyMap((prev) => {
        const next = { ...prev, [itemOrigIdx]: catIdx };
        const nextUnassigned = shuffledClassifyItems.find((it) => !(it.origIdx in next));
        setActiveClassifyItemIdx(nextUnassigned ? nextUnassigned.origIdx : null);
        return next;
      });
    };

    const unassignItem = (itemOrigIdx: number) => {
      if (isAnswered) return;
      setClassifyMap((prev) => {
        const copy = { ...prev };
        delete copy[itemOrigIdx];
        return copy;
      });
      setActiveClassifyItemIdx(itemOrigIdx);
    };

    const handleConfirmClassify = () => {
      if (!allAssigned || effectiveDisabled) return;
      if (isSealedMode && onSubmitSealedPayload) {
        const classifyAssignments: Record<string, number> = {};
        shuffledClassifyItems.forEach((it) => {
          classifyAssignments[it.text] = classifyMap[it.origIdx];
        });
        void onSubmitSealedPayload({ classifyAssignments });
        return;
      }
      const isCorrect = shuffledClassifyItems.every(
        (it) => classifyMap[it.origIdx] === it.categoryIndex
      );
      onSubmitAnswer(isCorrect ? 1 : 0, isCorrect);
    };

    return (
      <div className="flex-1 min-h-0 flex flex-col justify-between gap-1.5 sm:gap-3 overflow-y-auto custom-scroll py-0.5 sm:py-1">
        <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs text-[#004D40] dark:text-[#80CBC4] bg-[#E0F2F1] dark:bg-[#0F2E28] border border-[#80CBC4] dark:border-[#1E5D50] rounded-xl sm:rounded-2xl px-2.5 py-1.5 sm:px-3.5 sm:py-2">
          <span className="font-bold flex items-center gap-1.5 truncate">
            <FolderKanban size={13} className="shrink-0" />
            <span className="sm:hidden">اضغط على البطاقة ثم الصندوق المناسب</span>
            <span className="hidden sm:inline">اسحب كل بطاقة إلى الصندوق المناسب (أو اضغط على البطاقة ثم الصندوق)</span>
          </span>
          {!isAnswered && assignedCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setClassifyMap({});
                setActiveClassifyItemIdx(shuffledClassifyItems[0]?.origIdx ?? null);
              }}
              className="text-[#006C4C] dark:text-[#6EE7B7] font-bold hover:underline flex items-center gap-1 shrink-0"
            >
              <RotateCcw size={12} /> إعادة
            </button>
          )}
        </div>

        {/* Unassigned Cards Tray */}
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (draggedClassifyIdx !== null) {
              unassignItem(draggedClassifyIdx);
              setDraggedClassifyIdx(null);
            }
          }}
          className="p-2 sm:p-3 rounded-xl sm:rounded-2xl bg-[#F8FAFD] dark:bg-[#131924] border border-[#DADCE0] dark:border-[#283144] min-h-[42px] sm:min-h-[60px]"
        >
          {unassignedItems.length === 0 ? (
            <p className="text-[11px] sm:text-xs text-[#006C4C] dark:text-[#6EE7B7] font-bold text-center py-0.5">
              ✓ تم توزيع جميع البطاقات — أكّد الإجابة الآن
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5 sm:gap-2 justify-center">
              {unassignedItems.map((it) => {
                const isSelected = activeClassifyItemIdx === it.origIdx;
                return (
                  <button
                    key={it.origIdx}
                    type="button"
                    disabled={isAnswered}
                    draggable={!isAnswered}
                    onDragStart={() => {
                      setDraggedClassifyIdx(it.origIdx);
                      setActiveClassifyItemIdx(it.origIdx);
                    }}
                    onDragEnd={() => setDraggedClassifyIdx(null)}
                    onClick={() => setActiveClassifyItemIdx(it.origIdx)}
                    className={`md-ripple px-2.5 py-1.5 sm:px-3.5 sm:py-2 rounded-xl border-2 font-bold text-[11px] sm:text-xs md:text-sm transition-all cursor-grab active:cursor-grabbing ${
                      isSelected
                        ? 'bg-[#3949AB] border-[#3949AB] text-white md-elevation-2 scale-[1.03]'
                        : 'bg-white dark:bg-[#171D29] border-[#C4C7C5] dark:border-[#39445C] text-[#1F1F1F] dark:text-[#E6EAF2] hover:border-[#3949AB] dark:hover:border-[#8FA4FF] md-elevation-1'
                    }`}
                  >
                    {it.text}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Category Boxes (2 cols side-by-side even on phones!) */}
        <div
          className={`grid gap-1.5 sm:gap-2.5 ${
            categories.length === 3
              ? 'grid-cols-2 sm:grid-cols-3'
              : 'grid-cols-2'
          }`}
        >
          {categories.map((catName, cIdx) => {
            const theme = CATEGORY_STYLES[cIdx % CATEGORY_STYLES.length];
            const placed = shuffledClassifyItems.filter(
              (it) => classifyMap[it.origIdx] === cIdx
            );
            const isTargetReady = !isAnswered && activeClassifyItemIdx !== null;

            return (
              <div
                key={cIdx}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (draggedClassifyIdx !== null) {
                    assignToCategory(draggedClassifyIdx, cIdx);
                    setDraggedClassifyIdx(null);
                  }
                }}
                onClick={() => {
                  if (activeClassifyItemIdx !== null && !isAnswered) {
                    assignToCategory(activeClassifyItemIdx, cIdx);
                  }
                }}
                className={`rounded-xl sm:rounded-2xl border-2 overflow-hidden transition-all flex flex-col min-h-[78px] sm:min-h-[120px] ${
                  isTargetReady ? `${theme.activeBox} cursor-pointer` : theme.box
                }`}
              >
                <div
                  className={`px-2.5 py-1.5 sm:px-3.5 sm:py-2 font-black text-[11px] sm:text-xs md:text-sm flex items-center justify-between gap-1 ${theme.header}`}
                >
                  <span className="truncate">{catName}</span>
                  <span className="text-[10px] sm:text-[11px] bg-white/20 px-1.5 sm:px-2 py-0.5 rounded-full shrink-0">
                    {placed.length}
                  </span>
                </div>
                <div className="p-1.5 sm:p-2.5 flex-1 flex flex-wrap content-start gap-1 sm:gap-1.5">
                  {placed.length === 0 ? (
                    <span className="text-[10px] sm:text-[11px] text-[#747775] dark:text-[#8F99AD] font-semibold m-auto text-center">
                      {isTargetReady ? 'اضغط للوضع هنا' : 'اسحب هنا'}
                    </span>
                  ) : (
                    placed.map((it) => {
                      const resolvedCategoryIdx =
                        revealedSolution?.classifyItems?.find((c) => c.text === it.text)
                          ?.categoryIndex ?? it.categoryIndex;
                      const isItemRight = isAnswered && resolvedCategoryIdx === cIdx;
                      return (
                        <button
                          key={it.origIdx}
                          type="button"
                          disabled={effectiveDisabled}
                          draggable={!effectiveDisabled}
                          onDragStart={(e) => {
                            e.stopPropagation();
                            setDraggedClassifyIdx(it.origIdx);
                          }}
                          onDragEnd={() => setDraggedClassifyIdx(null)}
                          onClick={(e) => {
                            e.stopPropagation();
                            unassignItem(it.origIdx);
                          }}
                          className={`px-2 py-1 sm:px-2.5 sm:py-1.5 rounded-lg sm:rounded-xl border text-[11px] sm:text-xs font-bold flex items-center gap-1 transition-all text-right ${
                            isAnswered
                              ? isItemRight
                                ? 'bg-[#E6F4EA] dark:bg-[#0F2E24] border-[#006C4C] text-[#003825] dark:text-[#A7F3D0]'
                                : 'bg-[#FFDAD6] dark:bg-[#3B171B] border-[#BA1A1A] text-[#410002] dark:text-[#FFDAD6]'
                              : 'bg-white dark:bg-[#171D29] border-[#C4C7C5] dark:border-[#39445C] text-[#1F1F1F] dark:text-[#E6EAF2] hover:border-[#BA1A1A] md-elevation-1'
                          }`}
                        >
                          <span>{it.text}</span>
                          {isAnswered &&
                            (isItemRight ? (
                              <Check size={12} className="text-[#006C4C] dark:text-[#6EE7B7] shrink-0" />
                            ) : (
                              resolvedCategoryIdx >= 0 && (
                                <span className="text-[10px] bg-[#006C4C] text-white px-1 py-0.5 rounded-md shrink-0">
                                  {categories[resolvedCategoryIdx]}
                                </span>
                              )
                            ))}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {!isAnswered && (
          <div className="shrink-0 pt-0.5">
            <Button fullWidth size="sm" disabled={!allAssigned} onClick={handleConfirmClassify} icon={Check}>
              تأكيد التصنيف ({assignedCount}/{totalItems})
            </Button>
          </div>
        )}
      </div>
    );
  }

  // --- 2C. SEQUENTIAL ORDERING (STEPS OR PHYSICAL VALUES) ---
  if (qType === 'ordering') {
    const correctOrder = revealedSolution?.orderItems ?? question.orderItems ?? [];

    const moveItem = (fromIdx: number, toIdx: number) => {
      if (effectiveDisabled || toIdx < 0 || toIdx >= orderList.length || fromIdx === toIdx) return;
      setOrderList((prev) => {
        const next = [...prev];
        const [moved] = next.splice(fromIdx, 1);
        next.splice(toIdx, 0, moved);
        return next;
      });
    };

    const handleConfirmOrder = () => {
      if (effectiveDisabled || orderList.length === 0) return;
      if (isSealedMode && onSubmitSealedPayload) {
        void onSubmitSealedPayload({
          orderedItems: orderList.map((item) => item.text),
        });
        return;
      }
      const isCorrect = orderList.every(
        (item, idx) => item.text.trim() === (correctOrder[idx] || '').trim()
      );
      onSubmitAnswer(isCorrect ? 1 : 0, isCorrect);
    };

    return (
      <div className="flex-1 min-h-0 flex flex-col justify-between gap-1.5 sm:gap-3 overflow-y-auto custom-scroll py-0.5 sm:py-1">
        <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs text-[#7A3500] dark:text-[#FFCC80] bg-[#FFF3E0] dark:bg-[#332412] border border-[#FFCC80] dark:border-[#66461E] rounded-xl sm:rounded-2xl px-2.5 py-1.5 sm:px-3.5 sm:py-2">
          <span className="font-bold flex items-center gap-1.5 truncate">
            <ListOrdered size={13} className="shrink-0" />
            <span className="truncate">
              {question.orderDirectionLabel ||
                'رتّب البطاقات بالتسلسل الصحيح باستخدام الأسهم'}
            </span>
          </span>
          {!isAnswered && (
            <button
              type="button"
              onClick={() => setOrderList(initialShuffledOrder)}
              className="text-[#E65100] dark:text-[#FFB74D] font-bold hover:underline flex items-center gap-1 shrink-0"
            >
              <RotateCcw size={12} /> إعادة
            </button>
          )}
        </div>

        <div className="space-y-1.5 sm:space-y-2">
          {orderList.map((item, idx) => {
            const isSlotRight =
              isAnswered && item.text.trim() === (correctOrder[idx] || '').trim();
            return (
              <div
                key={item.origIdx}
                draggable={!isAnswered}
                onDragStart={() => setDraggedOrderPos(idx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (draggedOrderPos !== null) {
                    moveItem(draggedOrderPos, idx);
                    setDraggedOrderPos(null);
                  }
                }}
                onDragEnd={() => setDraggedOrderPos(null)}
                className={`px-2 py-1.5 sm:p-2.5 md:p-3 rounded-xl sm:rounded-2xl border-2 flex items-center justify-between gap-2 transition-all ${
                  isAnswered
                    ? isSlotRight
                      ? 'bg-[#E6F4EA] dark:bg-[#0F2E24] border-[#006C4C] text-[#003825] dark:text-[#A7F3D0]'
                      : 'bg-[#FFDAD6] dark:bg-[#3B171B] border-[#BA1A1A] text-[#410002] dark:text-[#FFDAD6]'
                    : draggedOrderPos === idx
                    ? 'bg-[#E8EAF6] dark:bg-[#252E52] border-[#3949AB] scale-[1.01] md-elevation-2'
                    : 'bg-white dark:bg-[#171D29] border-[#DADCE0] dark:border-[#283144] hover:border-[#3949AB]/60 text-[#1F1F1F] dark:text-[#E6EAF2] md-elevation-1 cursor-grab active:cursor-grabbing'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-6 h-6 sm:w-7 sm:h-7 rounded-lg sm:rounded-xl font-black text-[11px] sm:text-xs flex items-center justify-center shrink-0 ${
                      isAnswered
                        ? isSlotRight
                          ? 'bg-[#006C4C] text-white'
                          : 'bg-[#BA1A1A] text-white'
                        : 'bg-[#3949AB] text-white'
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <span className="font-bold text-xs sm:text-xs md:text-sm leading-snug">{item.text}</span>
                </div>

                {!isAnswered ? (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveItem(idx, idx - 1)}
                      className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl bg-[#EEF2FA] dark:bg-[#1E2534] hover:bg-[#3949AB] hover:text-white text-[#1A237E] dark:text-[#DCE2FF] disabled:opacity-30 disabled:pointer-events-none flex items-center justify-center transition-colors"
                      aria-label="تحريك للأعلى"
                    >
                      <ArrowUp size={14} />
                    </button>
                    <button
                      type="button"
                      disabled={idx === orderList.length - 1}
                      onClick={() => moveItem(idx, idx + 1)}
                      className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl bg-[#EEF2FA] dark:bg-[#1E2534] hover:bg-[#3949AB] hover:text-white text-[#1A237E] dark:text-[#DCE2FF] disabled:opacity-30 disabled:pointer-events-none flex items-center justify-center transition-colors"
                      aria-label="تحريك للأسفل"
                    >
                      <ArrowDown size={14} />
                    </button>
                  </div>
                ) : (
                  <div className="shrink-0">
                    {isSlotRight ? (
                      <Check size={16} className="text-[#006C4C] dark:text-[#6EE7B7]" />
                    ) : (
                      <span className="text-[10px] sm:text-[11px] font-black bg-[#006C4C] text-white px-1.5 py-0.5 rounded-lg">
                        #
                        {(correctOrder.findIndex((c) => c.trim() === item.text.trim()) >= 0
                          ? correctOrder.findIndex((c) => c.trim() === item.text.trim())
                          : item.origIdx) + 1}
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {!isAnswered && (
          <div className="shrink-0 pt-0.5">
            <Button fullWidth size="sm" onClick={handleConfirmOrder} icon={Check}>
              تأكيد الترتيب
            </Button>
          </div>
        )}
      </div>
    );
  }

  // --- 2D. FIND & CORRECT THE ERROR ---
  if (qType === 'find_error') {
    const segments = question.errorSegments || [];
    const trueErrorIdx = revealedSolution?.errorIndex ?? question.errorIndex ?? -1;
    const trueFixIdx =
      revealedSolution?.correctCorrectionIndex ?? question.correctCorrectionIndex ?? -1;
    const trueFixText =
      isAnswered && trueFixIdx >= 0 ? question.correctionOptions?.[trueFixIdx] || '' : '';

    const handleConfirmFindError = () => {
      if (effectiveDisabled || pickedErrorSegIdx === null || pickedCorrectionIdx === null) return;
      if (isSealedMode && onSubmitSealedPayload) {
        void onSubmitSealedPayload({
          selectedErrorIndex: pickedErrorSegIdx,
          selectedCorrectionIndex: pickedCorrectionIdx,
        });
        return;
      }
      const isCorrect =
        pickedErrorSegIdx === trueErrorIdx && pickedCorrectionIdx === trueFixIdx;
      onSubmitAnswer(isCorrect ? 1 : 0, isCorrect);
    };

    return (
      <div className="flex-1 min-h-0 flex flex-col justify-between gap-1.5 sm:gap-3 overflow-y-auto custom-scroll py-0.5 sm:py-1">
        <div className="hidden sm:flex items-center justify-between gap-2 text-xs text-[#93000A] dark:text-[#FFB4AB] bg-[#FFDAD6]/65 border border-[#F2B8B5] dark:border-[#692B31] rounded-2xl px-3.5 py-2">
          <span className="font-bold flex items-center gap-1.5">
            <SearchCheck size={14} />
            1) انقر على الجزء الخاطئ في العبارة أو المعادلة، 2) ثم اختر تصحيحه المناسب
          </span>
        </div>

        {/* Clickable Equation / Statement Segments */}
        <div className="p-2.5 sm:p-4 md:p-5 rounded-xl sm:rounded-2xl bg-[#EEF2FA] dark:bg-[#1E2534] border border-[#C5CAE9] dark:border-[#3F4D82] space-y-1.5 sm:space-y-2.5">
          <p className="text-[11px] font-bold text-[#444746] dark:text-[#B6C0D2]">
            {pickedErrorSegIdx === null
              ? '1) اضغط على الجزء الخاطئ:'
              : 'الجزء المحدد (يمكنك تغييره):'}
          </p>
          <div
            className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2"
            dir={question.ltrTokens ? 'ltr' : 'rtl'}
          >
            {segments.map((seg, idx) => {
              const isPicked = pickedErrorSegIdx === idx;
              const isActualError = idx === trueErrorIdx;
              const isOperator = seg === '+' || seg === '→' || seg === '=';

              let segStyle =
                'bg-white dark:bg-[#171D29] border-[#C4C7C5] dark:border-[#39445C] text-[#1F1F1F] dark:text-[#E6EAF2] hover:border-[#BA1A1A] hover:bg-[#FFDAD6]/35';
              if (isAnswered) {
                if (isActualError) {
                  segStyle = 'bg-[#FFDAD6] dark:bg-[#3B171B] border-[#BA1A1A] text-[#410002] dark:text-[#FFDAD6] ring-2 ring-[#BA1A1A]/30';
                } else if (isPicked && !isActualError) {
                  segStyle = 'bg-[#FFF3E0] dark:bg-[#332412] border-[#E65100] text-[#7A3500] dark:text-[#FFCC80]';
                } else {
                  segStyle = 'bg-white/75 dark:bg-[#171D29]/80 border-[#E0E2EC] dark:border-[#2C3548] text-[#747775] dark:text-[#8F99AD]';
                }
              } else if (isPicked) {
                segStyle =
                  'bg-[#BA1A1A] border-[#BA1A1A] text-white md-elevation-2 scale-[1.04]';
              } else if (isOperator) {
                segStyle = 'bg-[#E8EAF6] dark:bg-[#252E52] border-[#C5CAE9] dark:border-[#3F4D82] text-[#1A237E] dark:text-[#DCE2FF]';
              }

              return (
                <button
                  key={idx}
                  type="button"
                  disabled={isAnswered}
                  onClick={() => setPickedErrorSegIdx(idx)}
                  className={`md-ripple px-2.5 py-1.5 sm:px-3.5 sm:py-2 rounded-xl border-2 font-black text-xs sm:text-sm md:text-base transition-all ${segStyle}`}
                >
                  <span className={isAnswered && isActualError ? 'line-through' : ''}>{seg}</span>
                  {isAnswered && isActualError && trueFixText && (
                    <span className="inline-block mx-1 px-1.5 py-0.5 rounded-lg bg-[#006C4C] text-white text-[11px] font-black">
                      ✓ {trueFixText}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Correction Choices */}
        <div className="p-2.5 sm:p-3.5 rounded-xl sm:rounded-2xl bg-[#F8FAFD] dark:bg-[#131924] border border-[#DADCE0] dark:border-[#283144] space-y-1.5 sm:space-y-2.5">
          <div className="flex items-center gap-1.5 text-[11px] sm:text-xs font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
            <AlertTriangle size={13} className="text-[#E65100] dark:text-[#FFB74D] shrink-0" />
            <span className="truncate">
              {pickedErrorSegIdx === null
                ? '2) اختر الجزء الخاطئ أولاً لتفعيل التصحيح:'
                : `2) اختر التصحيح بدل «${segments[pickedErrorSegIdx]}»:`}
            </span>
          </div>

          <div
            className="grid grid-cols-3 gap-1.5 sm:gap-2"
            dir={question.ltrTokens ? 'ltr' : 'rtl'}
          >
            {shuffledCorrectionOptions.map((opt) => {
              const isSelectedFix = pickedCorrectionIdx === opt.origIdx;
              const isRightFix = opt.origIdx === trueFixIdx;

              let optStyle =
                pickedErrorSegIdx === null
                  ? 'opacity-50 bg-[#F8FAFD] dark:bg-[#131924] border-[#E0E2EC] dark:border-[#2C3548] text-[#747775] dark:text-[#8F99AD]'
                  : isSelectedFix
                  ? 'bg-[#3949AB] border-[#3949AB] text-white md-elevation-2'
                  : 'bg-white dark:bg-[#171D29] border-[#C4C7C5] dark:border-[#39445C] text-[#1F1F1F] dark:text-[#E6EAF2] hover:border-[#3949AB] dark:hover:border-[#8FA4FF] hover:bg-[#E8EAF6]/60';

              if (isAnswered) {
                if (isRightFix) {
                  optStyle = 'bg-[#E6F4EA] dark:bg-[#0F2E24] border-[#006C4C] text-[#003825] dark:text-[#A7F3D0] ring-1 ring-[#006C4C]';
                } else if (isSelectedFix && !isRightFix) {
                  optStyle = 'bg-[#FFDAD6] dark:bg-[#3B171B] border-[#BA1A1A] text-[#410002] dark:text-[#FFDAD6]';
                } else {
                  optStyle = 'opacity-45 bg-[#F8FAFD] dark:bg-[#131924] border-[#E0E2EC] dark:border-[#2C3548] text-[#747775] dark:text-[#8F99AD]';
                }
              }

              return (
                <button
                  key={opt.origIdx}
                  type="button"
                  disabled={isAnswered || pickedErrorSegIdx === null}
                  onClick={() => setPickedCorrectionIdx(opt.origIdx)}
                  className={`md-ripple px-2 py-2 sm:px-3.5 sm:py-2.5 rounded-xl border-2 font-bold text-[11px] sm:text-xs md:text-sm transition-all flex items-center justify-center gap-1 text-center ${optStyle}`}
                >
                  <span>{opt.text}</span>
                  {isAnswered && isRightFix && (
                    <Check size={14} className="text-[#006C4C] dark:text-[#6EE7B7] shrink-0" />
                  )}
                  {isAnswered && isSelectedFix && !isRightFix && (
                    <XCircle size={14} className="text-[#BA1A1A] dark:text-[#FF8A80] shrink-0" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {!isAnswered && (
          <div className="shrink-0">
            <Button
              fullWidth
              size="sm"
              disabled={pickedErrorSegIdx === null || pickedCorrectionIdx === null}
              onClick={handleConfirmFindError}
              icon={Check}
            >
              تأكيد اكتشاف الخطأ وتصحيحه
            </Button>
          </div>
        )}
      </div>
    );
  }

  // --- 3 & 4. DRAG TO FILL BLANK / DRAG WORD OR LETTERS ---
  const usedUids = new Set(slots.filter((s): s is BankToken => s !== null).map((s) => s.uid));
  const availableBank = bankTokens.filter((t) => !usedUids.has(t.uid));
  const correctTokens = revealedSolution?.correctTokens ?? question.correctTokens ?? [];
  const allFilled = targetSlotCount > 0 && slots.every((s) => s !== null);

  const placeTokenInSlot = (token: BankToken, targetIdx: number) => {
    if (isAnswered) return;
    setSlots((prev) => {
      const next = [...prev];
      // Remove if already present elsewhere
      const existingIdx = next.findIndex((s) => s?.uid === token.uid);
      if (existingIdx >= 0) {
        const displaced = next[targetIdx];
        next[targetIdx] = token;
        next[existingIdx] = displaced;
      } else {
        next[targetIdx] = token;
      }
      return next;
    });
  };

  const handleTapBankToken = (token: BankToken) => {
    if (isAnswered) return;
    const firstEmpty = slots.findIndex((s) => s === null);
    if (firstEmpty >= 0) {
      placeTokenInSlot(token, firstEmpty);
    }
  };

  const handleTapSlot = (slotIdx: number) => {
    if (isAnswered || !slots[slotIdx]) return;
    setSlots((prev) => {
      const next = [...prev];
      next[slotIdx] = null;
      return next;
    });
  };

  const handleConfirmDrag = () => {
    if (!allFilled || effectiveDisabled) return;
    if (isSealedMode && onSubmitSealedPayload) {
      void onSubmitSealedPayload({
        fillSelectedTokens: slots.map((s) => s?.text || ''),
      });
      return;
    }
    let isCorrect = false;
    if (qType === 'drag_word' && question.ordered === false) {
      const expectedSorted = [...correctTokens].map((s) => s.trim()).sort();
      const placedSorted = slots.map((s) => (s?.text || '').trim()).sort();
      isCorrect =
        expectedSorted.length === placedSorted.length &&
        expectedSorted.every((val, i) => val === placedSorted[i]);
    } else {
      isCorrect = correctTokens.every(
        (expected, idx) => (slots[idx]?.text || '').trim() === expected.trim()
      );
    }
    onSubmitAnswer(isCorrect ? 1 : 0, isCorrect);
  };

  if (qType === 'drag_fill') {
    const templateParts = (question.fillTemplate || '').split('___');
    return (
      <div className="flex-1 min-h-0 flex flex-col justify-between gap-1.5 sm:gap-3 overflow-y-auto custom-scroll py-0.5 sm:py-1">
        <div className="p-2.5 sm:p-4 md:p-5 rounded-xl sm:rounded-2xl bg-[#EEF2FA] dark:bg-[#1E2534] border border-[#C5CAE9] dark:border-[#3F4D82] text-[#1F1F1F] dark:text-[#E6EAF2] text-sm sm:text-base md:text-lg font-bold leading-relaxed sm:leading-loose">
          {templateParts.map((part, idx) => {
            const slotTok = slots[idx] || null;
            const expectedText = correctTokens[idx] || '';
            const isSlotRight =
              isAnswered && slotTok !== null && slotTok.text.trim() === expectedText.trim();

            return (
              <React.Fragment key={idx}>
                <span>{part}</span>
                {idx < templateParts.length - 1 && (
                  <span
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (dragPayload) {
                        placeTokenInSlot(dragPayload.token, idx);
                        setDragPayload(null);
                      }
                    }}
                    onClick={() => handleTapSlot(idx)}
                    draggable={!isAnswered && !!slotTok}
                    onDragStart={() => {
                      if (slotTok) setDragPayload({ from: 'slot', slotIdx: idx, token: slotTok });
                    }}
                    className={`inline-flex items-center gap-1 mx-1 px-2 py-0.5 sm:px-3 sm:py-1 rounded-lg sm:rounded-xl border-2 min-w-[74px] sm:min-w-[92px] justify-center align-middle transition-all cursor-pointer select-none text-xs sm:text-sm md:text-base ${
                      isAnswered
                        ? isSlotRight
                          ? 'bg-[#E6F4EA] dark:bg-[#0F2E24] border-[#006C4C] text-[#003825] dark:text-[#A7F3D0] font-black'
                          : 'bg-[#FFDAD6] dark:bg-[#3B171B] border-[#BA1A1A] text-[#410002] dark:text-[#FFDAD6] font-black'
                        : slotTok
                        ? 'bg-[#3949AB] border-[#3949AB] text-white md-elevation-1 hover:bg-[#303F9F]'
                        : 'bg-white dark:bg-[#171D29] border-dashed border-[#3949AB]/50 text-[#3949AB] dark:text-[#A4B7FF] hover:border-[#3949AB] dark:hover:border-[#8FA4FF]'
                    }`}
                  >
                    <span>{slotTok ? slotTok.text : `فراغ ${idx + 1}`}</span>
                    {isAnswered && !isSlotRight && (
                      <span className="text-[11px] bg-[#006C4C] text-white px-1.5 py-0.5 rounded-md mr-1">
                        ✓ {expectedText}
                      </span>
                    )}
                  </span>
                )}
              </React.Fragment>
            );
          })}
        </div>

        {/* Word Bank */}
        <div className="space-y-1.5 sm:space-y-2 bg-[#F8FAFD] dark:bg-[#131924] p-2.5 sm:p-3.5 rounded-xl sm:rounded-2xl border border-[#DADCE0] dark:border-[#283144]">
          <div className="flex items-center justify-between text-[11px] sm:text-xs text-[#444746] dark:text-[#B6C0D2]">
            <span className="font-bold flex items-center gap-1">
              <Sparkles size={12} className="text-[#3949AB] dark:text-[#A4B7FF]" />
              اضغط على الكلمة لملء الفراغ:
            </span>
            {!isAnswered && usedUids.size > 0 && (
              <button
                type="button"
                onClick={() => setSlots(Array.from({ length: targetSlotCount }, () => null))}
                className="text-[#3949AB] dark:text-[#A4B7FF] font-bold hover:underline flex items-center gap-1"
              >
                <RotateCcw size={12} /> إعادة
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5 sm:gap-2">
            {availableBank.length === 0 ? (
              <span className="text-[11px] sm:text-xs text-[#747775] dark:text-[#8F99AD] font-semibold py-0.5">
                تم استخدام جميع البطاقات — اضغط على أي كلمة لإرجاعها
              </span>
            ) : (
              availableBank.map((token) => (
                <button
                  key={token.uid}
                  type="button"
                  disabled={isAnswered}
                  draggable={!isAnswered}
                  onDragStart={() => setDragPayload({ from: 'bank', token })}
                  onDragEnd={() => setDragPayload(null)}
                  onClick={() => handleTapBankToken(token)}
                  className="md-ripple px-2.5 py-1.5 sm:px-3.5 sm:py-2 rounded-xl bg-white dark:bg-[#171D29] border border-[#C4C7C5] dark:border-[#39445C] hover:border-[#3949AB] dark:hover:border-[#8FA4FF] hover:bg-[#E8EAF6]/60 text-[#1F1F1F] dark:text-[#E6EAF2] font-bold text-xs sm:text-sm md-elevation-1 transition-all cursor-grab active:cursor-grabbing"
                >
                  {token.text}
                </button>
              ))
            )}
          </div>
        </div>

        {!isAnswered && (
          <div className="shrink-0">
            <Button fullWidth size="sm" disabled={!allFilled} onClick={handleConfirmDrag} icon={Check}>
              تأكيد الإجابة
            </Button>
          </div>
        )}
      </div>
    );
  }

  // --- 4. DRAG WORD / LETTERS TO ANSWER BOX ---
  const isOrdered = question.ordered !== false;
  const expectedSetCounts = new Map<string, number>();
  correctTokens.forEach((t) => {
    const key = t.trim();
    expectedSetCounts.set(key, (expectedSetCounts.get(key) || 0) + 1);
  });

  return (
    <div className="flex-1 min-h-0 flex flex-col justify-between gap-1.5 sm:gap-3 overflow-y-auto custom-scroll py-0.5 sm:py-1">
      {/* Answer Drop Tray */}
      <div className="p-2.5 sm:p-3.5 md:p-4 rounded-xl sm:rounded-2xl bg-[#EEF2FA] dark:bg-[#1E2534] border border-[#C5CAE9] dark:border-[#3F4D82] space-y-1.5 sm:space-y-2.5">
        <div className="flex items-center justify-between text-[11px] sm:text-xs">
          <span className="font-black text-[#1A237E] dark:text-[#DCE2FF]">
            {isOrdered
              ? 'منطقة تكوين الإجابة بالترتيب:'
              : `صندوق الإجابات (${usedUids.size}/${targetSlotCount}):`}
          </span>
          {!isAnswered && usedUids.size > 0 && (
            <button
              type="button"
              onClick={() => setSlots(Array.from({ length: targetSlotCount }, () => null))}
              className="text-[#3949AB] dark:text-[#A4B7FF] font-bold hover:underline flex items-center gap-1"
            >
              <RotateCcw size={12} /> إفراغ
            </button>
          )}
        </div>

        <div
          className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2.5"
          dir={question.ltrTokens ? 'ltr' : 'rtl'}
        >
          {slots.map((slotTok, idx) => {
            let slotOk = false;
            if (isAnswered && slotTok) {
              if (isOrdered) {
                slotOk = slotTok.text.trim() === (correctTokens[idx] || '').trim();
              } else {
                slotOk = expectedSetCounts.has(slotTok.text.trim());
              }
            }

            return (
              <button
                key={idx}
                type="button"
                disabled={isAnswered}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragPayload) {
                    placeTokenInSlot(dragPayload.token, idx);
                    setDragPayload(null);
                  }
                }}
                draggable={!isAnswered && !!slotTok}
                onDragStart={() => {
                  if (slotTok) setDragPayload({ from: 'slot', slotIdx: idx, token: slotTok });
                }}
                onClick={() => handleTapSlot(idx)}
                className={`md-ripple min-w-[52px] sm:min-w-[64px] px-3 py-1.5 sm:px-4 sm:py-2.5 rounded-xl border-2 font-black text-sm sm:text-base md:text-lg transition-all flex items-center justify-center gap-1.5 ${
                  isAnswered
                    ? slotOk
                      ? 'bg-[#E6F4EA] dark:bg-[#0F2E24] border-[#006C4C] text-[#003825] dark:text-[#A7F3D0]'
                      : 'bg-[#FFDAD6] dark:bg-[#3B171B] border-[#BA1A1A] text-[#410002] dark:text-[#FFDAD6]'
                    : slotTok
                    ? 'bg-[#3949AB] border-[#3949AB] text-white md-elevation-1 hover:bg-[#303F9F]'
                    : 'bg-white dark:bg-[#171D29] border-dashed border-[#3949AB]/50 text-[#3949AB]/60 hover:border-[#3949AB] dark:hover:border-[#8FA4FF]'
                }`}
              >
                {slotTok ? slotTok.text : isOrdered ? idx + 1 : '؟'}
              </button>
            );
          })}
        </div>

        {isAnswered && (
          <div className="pt-1.5 border-t border-[#C5CAE9] dark:border-[#3F4D82] flex flex-wrap items-center justify-center gap-1.5 text-[11px] sm:text-xs">
            <span className="font-bold text-[#444746] dark:text-[#B6C0D2]">الإجابة الصحيحة:</span>
            <div className="flex flex-wrap gap-1" dir={question.ltrTokens ? 'ltr' : 'rtl'}>
              {correctTokens.map((tok, idx) => (
                <span
                  key={idx}
                  className="px-2 py-0.5 rounded-lg bg-[#006C4C] text-white font-black"
                >
                  {tok}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Draggable Word / Letter Pool */}
      <div className="p-2.5 sm:p-3.5 rounded-xl sm:rounded-2xl bg-[#F8FAFD] dark:bg-[#131924] border border-[#DADCE0] dark:border-[#283144] space-y-1.5 sm:space-y-2">
        <p className="text-[11px] sm:text-xs font-bold text-[#444746] dark:text-[#B6C0D2] flex items-center gap-1.5">
          <Sparkles size={12} className="text-[#3949AB] dark:text-[#A4B7FF]" />
          اضغط على الكلمات أو الرموز للاختيار:
        </p>
        <div
          className="flex flex-wrap justify-center gap-1.5 sm:gap-2"
          dir={question.ltrTokens ? 'ltr' : 'rtl'}
        >
          {availableBank.map((token) => (
            <button
              key={token.uid}
              type="button"
              disabled={isAnswered}
              draggable={!isAnswered}
              onDragStart={() => setDragPayload({ from: 'bank', token })}
              onDragEnd={() => setDragPayload(null)}
              onClick={() => handleTapBankToken(token)}
              className="md-ripple px-3 py-1.5 sm:px-4 sm:py-2 rounded-xl bg-white dark:bg-[#171D29] border border-[#C4C7C5] dark:border-[#39445C] hover:border-[#3949AB] dark:hover:border-[#8FA4FF] hover:bg-[#E8EAF6]/60 text-[#1F1F1F] dark:text-[#E6EAF2] font-black text-xs sm:text-sm md:text-base md-elevation-1 transition-all cursor-grab active:cursor-grabbing"
            >
              {token.text}
            </button>
          ))}
        </div>
      </div>

      {!isAnswered && (
        <div className="shrink-0">
          <Button fullWidth size="sm" disabled={!allFilled} onClick={handleConfirmDrag} icon={Check}>
            تأكيد الإجابة
          </Button>
        </div>
      )}
    </div>
  );
});
