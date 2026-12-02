import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Eye,
  FlaskConical,
  Lightbulb,
  RotateCcw,
  Timer,
  Trophy,
} from 'lucide-react';
import {
  CHEMICAL_EQUATIONS,
  ChemicalEquationItem,
  DIFFICULTY_LABELS,
  computeEquationBalance,
} from '../../data/chemicalEquations';
import { GRADE_LEVEL_LABELS } from '../../types';
import { Button, Card } from '../UI';
import { TimeUrgencyGlow, getTimeUrgencyLevel } from '../TimeUrgencyGlow';
import { AtomBalanceGrid, EquationCoefficientsBuilder } from './ChemicalEquationShared';

interface EquationBalancingChallengeProps {
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

type DiffFilter = 'all' | ChemicalEquationItem['difficulty'];

export const EquationBalancingChallenge: React.FC<EquationBalancingChallengeProps> = ({
  onNotify,
}) => {
  const [diffFilter, setDiffFilter] = useState<DiffFilter>('all');
  const [timedMode, setTimedMode] = useState<boolean>(false);
  const [eqIndex, setEqIndex] = useState<number>(0);

  const filteredEquations = useMemo(() => {
    if (diffFilter === 'all') return CHEMICAL_EQUATIONS;
    return CHEMICAL_EQUATIONS.filter((e) => e.difficulty === diffFilter);
  }, [diffFilter]);

  const equation = filteredEquations[eqIndex % Math.max(1, filteredEquations.length)] || CHEMICAL_EQUATIONS[0];

  const [reactantCoeffs, setReactantCoeffs] = useState<number[]>(() =>
    equation.reactants.map(() => 1)
  );
  const [productCoeffs, setProductCoeffs] = useState<number[]>(() =>
    equation.products.map(() => 1)
  );
  const [showHint, setShowHint] = useState<boolean>(false);
  const [statusFeedback, setStatusFeedback] = useState<{
    kind: 'success' | 'simplify' | 'error';
    message: string;
  } | null>(null);
  const [solvedIds, setSolvedIds] = useState<string[]>([]);
  const [revealedIds, setRevealedIds] = useState<string[]>([]);
  const [streak, setStreak] = useState<number>(0);
  const [score, setScore] = useState<number>(0);
  const [timer, setTimer] = useState<number>(60);

  // Sync coefficient arrays whenever equation changes
  useEffect(() => {
    setReactantCoeffs(equation.reactants.map(() => 1));
    setProductCoeffs(equation.products.map(() => 1));
    setShowHint(false);
    setStatusFeedback(null);
    setTimer(equation.difficulty === 'hard' ? 90 : equation.difficulty === 'medium' ? 60 : 45);
  }, [equation.id]);

  useEffect(() => {
    if (!timedMode || statusFeedback?.kind === 'success') return;
    if (timer <= 0) {
      setStatusFeedback({
        kind: 'error',
        message: 'انتهى الوقت! يمكنك إظهار الحل النموذجي أو الانتقال للمعادلة التالية.',
      });
      setStreak(0);
      return;
    }
    const id = setTimeout(() => setTimer((t) => t - 1), 1000);
    return () => clearTimeout(id);
  }, [timedMode, timer, statusFeedback?.kind]);

  const balance = useMemo(
    () => computeEquationBalance(equation, reactantCoeffs, productCoeffs),
    [equation, reactantCoeffs, productCoeffs]
  );

  const updateCoeff = (side: 'reactant' | 'product', idx: number, delta: number) => {
    setStatusFeedback(null);
    if (side === 'reactant') {
      setReactantCoeffs((prev) =>
        prev.map((v, i) => (i === idx ? Math.max(1, Math.min(20, v + delta)) : v))
      );
    } else {
      setProductCoeffs((prev) =>
        prev.map((v, i) => (i === idx ? Math.max(1, Math.min(20, v + delta)) : v))
      );
    }
  };

  const resetCoeffs = () => {
    setReactantCoeffs(equation.reactants.map(() => 1));
    setProductCoeffs(equation.products.map(() => 1));
    setStatusFeedback(null);
  };

  const revealSolution = () => {
    setReactantCoeffs(equation.reactants.map((sp) => sp.solution));
    setProductCoeffs(equation.products.map((sp) => sp.solution));
    setRevealedIds((prev) => (prev.includes(equation.id) ? prev : [...prev, equation.id]));
    setStreak(0);
    setStatusFeedback({
      kind: 'simplify',
      message: 'تم عرض المعاملات الستوكيومترية النموذجية. لاحظ تساوي عدد الذرّات في الجدول أدناه!',
    });
  };

  const handleCheck = () => {
    if (!balance.isBalanced) {
      setStreak(0);
      setStatusFeedback({
        kind: 'error',
        message: 'المعادلة غير متوازنة بعد — راجع عدّاد الذرّات لكل عنصر بين المتفاعلات والنواتج.',
      });
      return;
    }

    if (!balance.isSimplest) {
      setStatusFeedback({
        kind: 'simplify',
        message: `الذرّات متوازنة، لكن يمكن تبسيط جميع المعاملات بالقسمة على ${balance.commonDivisor} للحصول على أبسط أعداد صحيحة!`,
      });
      return;
    }

    const usedReveal = revealedIds.includes(equation.id);
    if (usedReveal) {
      setStatusFeedback({
        kind: 'success',
        message: 'المعادلة متوازنة تماماً! (تم عرض الحل النموذجي مسبقاً لذا لا تُحتسب نقاط أو سلسلة).',
      });
      return;
    }

    const alreadySolved = solvedIds.includes(equation.id);
    const pts = equation.difficulty === 'hard' ? 30 : equation.difficulty === 'medium' ? 20 : 15;
    if (!alreadySolved) {
      setSolvedIds((prev) => [...prev, equation.id]);
      setScore((s) => s + pts);
      setStreak((st) => st + 1);
      onNotify(`أحسنت! معادلة متوازنة بأبسط معاملات (+${pts} نقطة)`);
    }
    setStatusFeedback({
      kind: 'success',
      message: alreadySolved
        ? 'ممتاز! المعادلة متوازنة تماماً وبأبسط معاملات صحيحة.'
        : `أحسنت! موازنة مثالية وفق مبدأ انحفاظ الذرّات (+${pts} نقطة).`,
    });
  };

  const goNextEquation = () => {
    setEqIndex((i) => (i + 1) % Math.max(1, filteredEquations.length));
  };

  return (
    <div className="h-full min-h-0 flex flex-col gap-1.5 sm:gap-3 overflow-hidden">
      <TimeUrgencyGlow
        level={getTimeUrgencyLevel(timer, 60, {
          active: timedMode && !balance.isSimplest,
          warningAt: 20,
          criticalAt: 10,
          finalAt: 5,
        })}
      />
      {/* Top Lab Control Bar */}
      <Card className="shrink-0 p-2 sm:p-3.5 bg-white dark:bg-[#171D29] flex flex-wrap items-center justify-between gap-1.5 sm:gap-2.5">
        <div className="flex items-center gap-1 sm:gap-1.5 overflow-x-auto">
          {(['all', 'easy', 'medium', 'hard'] as DiffFilter[]).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => {
                setDiffFilter(d);
                setEqIndex(0);
              }}
              className={`px-2 py-1 sm:px-3 sm:py-1.5 rounded-full text-[10px] sm:text-xs font-bold border transition-colors whitespace-nowrap ${
                diffFilter === d
                  ? 'bg-[#00695C] text-white border-[#00695C]'
                  : 'bg-[#F8FAFD] dark:bg-[#131924] text-[#444746] dark:text-[#B6C0D2] border-[#DADCE0] dark:border-[#39445C] hover:border-[#00695C]/50'
              }`}
            >
              {d === 'all' ? `الكل (${CHEMICAL_EQUATIONS.length})` : DIFFICULTY_LABELS[d]}
            </button>
          ))}

          <button
            type="button"
            onClick={() => setTimedMode((t) => !t)}
            className={`px-2 py-1 sm:px-3 sm:py-1.5 rounded-full text-[10px] sm:text-xs font-bold border transition-colors inline-flex items-center gap-1 whitespace-nowrap ${
              timedMode
                ? 'bg-[#E65100] text-white border-[#E65100]'
                : 'bg-[#F8FAFD] dark:bg-[#131924] text-[#444746] dark:text-[#B6C0D2] border-[#DADCE0] dark:border-[#39445C]'
            }`}
          >
            <Timer size={12} />
            <span>{timedMode ? `${timer}s` : 'حر'}</span>
          </button>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 text-[11px] sm:text-xs font-bold text-[#444746] dark:text-[#B6C0D2] font-mono tabular-nums">
          <span className="flex items-center gap-1 text-[#00695C] dark:text-[#6EE7B7]">
            <Trophy size={13} /> {score} ن
          </span>
          <span>·</span>
          <span>{solvedIds.length}/{CHEMICAL_EQUATIONS.length}</span>
          <span className="hidden sm:inline">·</span>
          <span className="hidden sm:inline">السلسلة: {streak}</span>
        </div>
      </Card>

      {/* Main 2-Zone Lab Layout */}
      <div className="flex-1 min-h-0 flex flex-col lg:grid lg:grid-cols-12 gap-1.5 sm:gap-3 overflow-hidden">
        {/* Interactive Equation Stage (8 cols on desktop, full single-screen card on mobile) */}
        <Card className="flex-1 min-h-0 lg:col-span-8 flex flex-col justify-between p-2.5 sm:p-5 bg-white dark:bg-[#171D29] gap-2 sm:gap-4 overflow-hidden">
          <div className="flex-1 min-h-0 flex flex-col gap-2 sm:gap-4 overflow-y-auto custom-scroll">
            <div className="shrink-0 flex items-start justify-between gap-2 pb-1.5 sm:pb-3 border-b border-[#E0E2EC] dark:border-[#2C3548]">
              <div className="min-w-0">
                <p className="text-[10px] sm:text-xs font-bold text-[#00695C] dark:text-[#6EE7B7] truncate">
                  معادلة {(eqIndex % filteredEquations.length) + 1}/{filteredEquations.length} ·{' '}
                  {GRADE_LEVEL_LABELS[equation.level]} · {DIFFICULTY_LABELS[equation.difficulty]}
                </p>
                <h2 className="text-sm sm:text-lg md:text-xl font-black text-[#1F1F1F] dark:text-[#E6EAF2] mt-0.5 truncate">
                  {equation.title}
                </h2>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowHint((h) => !h)}
                  className="px-2 py-1 sm:px-3 sm:py-1.5 rounded-full text-[11px] sm:text-xs font-bold border border-[#DADCE0] dark:border-[#39445C] bg-[#FFF3E0] dark:bg-[#2F2112] text-[#7A3800] dark:text-[#FFCC80] inline-flex items-center gap-1 hover:opacity-90"
                >
                  <Lightbulb size={13} /> تلميح
                </button>
                <button
                  type="button"
                  onClick={revealSolution}
                  className="px-2 py-1 sm:px-3 sm:py-1.5 rounded-full text-[11px] sm:text-xs font-bold border border-[#DADCE0] dark:border-[#39445C] bg-[#F8FAFD] dark:bg-[#131924] text-[#444746] dark:text-[#B6C0D2] inline-flex items-center gap-1 hover:border-[#3949AB]"
                >
                  <Eye size={13} /> الحل
                </button>
              </div>
            </div>

            {showHint && (
              <div className="shrink-0 px-2.5 py-1.5 sm:px-4 sm:py-2.5 rounded-xl sm:rounded-2xl bg-[#FFF3E0] dark:bg-[#2F2112] border border-[#FFCC80] dark:border-[#66461E] text-[11px] sm:text-xs md:text-sm font-bold text-[#7A3800] dark:text-[#FFCC80] flex items-start gap-1.5">
                <Lightbulb size={14} className="shrink-0 mt-0.5" />
                <span>{equation.hint}</span>
              </div>
            )}

            {/* Interactive LTR Chemical Equation Builder */}
            <EquationCoefficientsBuilder
              equation={equation}
              reactantCoeffs={reactantCoeffs}
              productCoeffs={productCoeffs}
              onAdjustCoeff={updateCoeff}
              highlightBalanced={balance.isSimplest}
              variant="lab"
            />

            {/* Compact Mobile Inline Atom-Balance Grid (< lg) so everything fits in 1 screen! */}
            <div className="lg:hidden">
              <AtomBalanceGrid rows={balance.rows} layout="compact-grid" />
            </div>

            {statusFeedback && (
              <div
                className={`shrink-0 px-3 py-2 sm:px-4 sm:py-3 rounded-xl sm:rounded-2xl border text-[11px] sm:text-xs md:text-sm font-bold flex items-center gap-2 animate-pop-success ${
                  statusFeedback.kind === 'success'
                    ? 'bg-[#E6F4EA] dark:bg-[#0F2E24] border-[#A8DAB5] dark:border-[#1E5641] text-[#00553B] dark:text-[#86EFAC]'
                    : statusFeedback.kind === 'simplify'
                    ? 'bg-[#FFF3E0] dark:bg-[#2F2112] border-[#FFCC80] dark:border-[#66461E] text-[#7A3800] dark:text-[#FFCC80]'
                    : 'bg-[#FFDAD6] dark:bg-[#3B171B] border-[#F2B8B5] dark:border-[#692B31] text-[#8C1D18] dark:text-[#FFB4AB]'
                }`}
              >
                {statusFeedback.kind === 'success' ? (
                  <CheckCircle2 size={16} className="shrink-0" />
                ) : (
                  <AlertTriangle size={16} className="shrink-0" />
                )}
                <span>{statusFeedback.message}</span>
              </div>
            )}
          </div>

          <div className="shrink-0 pt-2 sm:pt-3 border-t border-[#E0E2EC] dark:border-[#2C3548] flex items-center justify-between gap-1.5 sm:gap-2">
            <Button variant="secondary" size="sm" icon={RotateCcw} onClick={resetCoeffs}>
              <span className="hidden sm:inline">إعادة ضبط (1)</span>
              <span className="sm:hidden">ضبط</span>
            </Button>
            <div className="flex items-center gap-1.5 sm:gap-2">
              <Button variant="success" size="sm" icon={CheckCircle2} onClick={handleCheck}>
                تحقق
              </Button>
              <Button size="sm" icon={ArrowRight} onClick={goNextEquation}>
                التالية
              </Button>
            </div>
          </div>
        </Card>

        {/* Desktop Live Atom-Balance Visualizer (4 cols) */}
        <Card className="hidden lg:flex lg:col-span-4 p-4 bg-white dark:bg-[#171D29] flex-col justify-between gap-3">
          <div className="space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-[#E0E2EC] dark:border-[#2C3548]">
              <h3 className="text-sm font-black text-[#1F1F1F] dark:text-[#E6EAF2] flex items-center gap-1.5">
                <FlaskConical size={16} className="text-[#00695C] dark:text-[#6EE7B7]" />
                <span>ميزان الذرّات المباشر</span>
              </h3>
              <span
                className={`text-xs font-black flex items-center gap-1 ${
                  balance.isBalanced
                    ? 'text-[#006C4C] dark:text-[#86EFAC]'
                    : 'text-[#C2410C] dark:text-[#FDBA74]'
                }`}
              >
                {balance.isBalanced ? (
                  <>
                    <CheckCircle2 size={14} /> متوازنة
                  </>
                ) : (
                  <>
                    <AlertTriangle size={14} /> غير متوازنة
                  </>
                )}
              </span>
            </div>

            <AtomBalanceGrid rows={balance.rows} layout="detailed-stack" />
          </div>

          <p className="text-[11px] text-[#747775] dark:text-[#8F99AD] pt-2 border-t border-[#E0E2EC] dark:border-[#2C3548] leading-relaxed">
            مبدأ انحفاظ الذرّات: يجب أن يكون عدد ذرّات كل عنصر في المتفاعلات مساوياً لعدده في النواتج بأبسط أعداد صحيحة.
          </p>
        </Card>
      </div>
    </div>
  );
};
