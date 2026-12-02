import React from 'react';
import { CheckCircle2, Minus, Plus, XCircle } from 'lucide-react';
import {
  AtomBalanceRow,
  ChemicalEquationItem,
  splitFormulaTokens,
} from '../../data/chemicalEquations';

export const ChemicalFormulaDisplay: React.FC<{
  formula: string;
  sizeClassName?: string;
  subClassName?: string;
}> = ({
  formula,
  sizeClassName = 'text-lg md:text-2xl',
  subClassName = 'text-[0.68em] font-extrabold text-[#3949AB] dark:text-[#A4B7FF]',
}) => {
  const tokens = splitFormulaTokens(formula);
  return (
    <span className={`font-mono font-black tracking-tight text-[#1F1F1F] dark:text-[#E6EAF2] ${sizeClassName}`}>
      {tokens.map((tok, i) =>
        tok.isSub ? (
          <sub key={i} className={subClassName}>
            {tok.text}
          </sub>
        ) : (
          <span key={i}>{tok.text}</span>
        )
      )}
    </span>
  );
};

interface EquationCoefficientsBuilderProps {
  equation: ChemicalEquationItem;
  reactantCoeffs: number[];
  productCoeffs: number[];
  onAdjustCoeff: (side: 'reactant' | 'product', index: number, delta: number) => void;
  disabled?: boolean;
  highlightBalanced?: boolean;
  maxCoeff?: number;
  variant?: 'lab' | 'live';
}

export const EquationCoefficientsBuilder: React.FC<EquationCoefficientsBuilderProps> = ({
  equation,
  reactantCoeffs,
  productCoeffs,
  onAdjustCoeff,
  disabled = false,
  highlightBalanced = false,
  maxCoeff = 20,
  variant = 'lab',
}) => {
  const isLab = variant === 'lab';
  return (
    <div
      dir="ltr"
      className={
        isLab
          ? `shrink-0 p-2 sm:p-4 md:p-6 rounded-xl sm:rounded-2xl border-2 transition-colors flex flex-wrap items-center justify-center gap-1.5 sm:gap-3 md:gap-4 ${
              highlightBalanced
                ? 'bg-[#E6F4EA]/70 dark:bg-[#0F2E24]/70 border-[#006C4C] dark:border-[#4FD8B9]'
                : 'bg-[#F8FAFD] dark:bg-[#111722] border-[#E0E2EC] dark:border-[#2C3548]'
            }`
          : 'p-2 sm:p-3.5 rounded-2xl bg-[#F8FAFD] dark:bg-[#131924] border border-[#DADCE0] dark:border-[#283144] flex flex-wrap items-center justify-center gap-1.5 sm:gap-3'
      }
    >
      {/* Reactants */}
      {equation.reactants.map((sp, idx) => {
        const val = reactantCoeffs[idx] || 1;
        return (
          <React.Fragment key={`r-${sp.formula}-${idx}`}>
            {idx > 0 && (
              <span
                className={
                  isLab
                    ? 'text-base sm:text-xl md:text-2xl font-black text-[#747775] dark:text-[#8F99AD]'
                    : 'text-sm sm:text-lg font-black text-[#5F6368] dark:text-[#9AA5B8]'
                }
              >
                +
              </span>
            )}
            <div
              className={
                isLab
                  ? 'flex items-center gap-1 sm:gap-1.5 bg-white dark:bg-[#171D29] border border-[#DADCE0] dark:border-[#39445C] rounded-xl sm:rounded-2xl px-1.5 py-1 sm:px-2.5 sm:py-2 md-elevation-1'
                  : 'flex items-center gap-1 sm:gap-1.5 px-1.5 py-1 sm:px-2.5 sm:py-2 rounded-xl sm:rounded-2xl bg-white dark:bg-[#171D29] border border-[#C5CAE9] dark:border-[#3F4D82]'
              }
            >
              <div className="flex flex-col items-center gap-0.5 sm:gap-1">
                <button
                  type="button"
                  disabled={disabled || val >= maxCoeff}
                  onClick={() => onAdjustCoeff('reactant', idx, 1)}
                  aria-label={`زيادة معامل ${sp.formula}`}
                  className={
                    isLab
                      ? 'w-6 h-5 sm:w-7 sm:h-7 rounded-md sm:rounded-lg bg-[#E8EAF6] dark:bg-[#252E52] hover:bg-[#3949AB] hover:text-white text-[#1A237E] dark:text-[#DCE2FF] flex items-center justify-center transition-colors disabled:opacity-35'
                      : 'w-6 h-5 sm:w-7 sm:h-6 rounded-md sm:rounded-lg bg-[#3949AB] text-white flex items-center justify-center disabled:opacity-35 hover:bg-[#283593] transition-colors'
                  }
                >
                  <Plus size={12} />
                </button>
                <span
                  className={
                    isLab
                      ? 'w-6 sm:w-8 text-center font-mono tabular-nums font-black text-sm sm:text-lg text-[#3949AB] dark:text-[#A4B7FF] leading-tight'
                      : 'text-sm sm:text-base font-black font-mono tabular-nums text-[#1A237E] dark:text-[#DCE2FF] leading-none'
                  }
                >
                  {val}
                </span>
                <button
                  type="button"
                  disabled={disabled || val <= 1}
                  onClick={() => onAdjustCoeff('reactant', idx, -1)}
                  aria-label={`إنقاص معامل ${sp.formula}`}
                  className={
                    isLab
                      ? 'w-6 h-5 sm:w-7 sm:h-7 rounded-md sm:rounded-lg bg-[#EEF2FA] dark:bg-[#1E2534] hover:bg-[#3949AB] hover:text-white text-[#444746] dark:text-[#B6C0D2] flex items-center justify-center transition-colors disabled:opacity-35'
                      : 'w-6 h-5 sm:w-7 sm:h-6 rounded-md sm:rounded-lg bg-[#EEF2FA] dark:bg-[#1E2534] text-[#1F1F1F] dark:text-[#E6EAF2] border border-[#C4C7C5] dark:border-[#39445C] flex items-center justify-center disabled:opacity-35 hover:bg-[#E0E2EC] dark:hover:bg-[#2B354A] transition-colors'
                  }
                >
                  <Minus size={12} />
                </button>
              </div>
              <div className="px-0.5 sm:px-1.5">
                <ChemicalFormulaDisplay
                  formula={sp.formula}
                  sizeClassName={isLab ? 'text-sm sm:text-lg md:text-2xl' : 'text-sm sm:text-xl'}
                  subClassName={
                    isLab
                      ? 'text-[0.68em] font-extrabold text-[#3949AB] dark:text-[#A4B7FF]'
                      : 'text-[0.72em] font-black'
                  }
                />
              </div>
            </div>
          </React.Fragment>
        );
      })}

      {/* Reaction Arrow */}
      <span
        className={
          isLab
            ? 'text-lg sm:text-2xl md:text-3xl font-black text-[#00695C] dark:text-[#6EE7B7] px-0.5 sm:px-1'
            : 'text-base sm:text-xl font-black text-[#3949AB] dark:text-[#A4B7FF] px-0.5 sm:px-1'
        }
      >
        →
      </span>

      {/* Products */}
      {equation.products.map((sp, idx) => {
        const val = productCoeffs[idx] || 1;
        return (
          <React.Fragment key={`p-${sp.formula}-${idx}`}>
            {idx > 0 && (
              <span
                className={
                  isLab
                    ? 'text-base sm:text-xl md:text-2xl font-black text-[#747775] dark:text-[#8F99AD]'
                    : 'text-sm sm:text-lg font-black text-[#5F6368] dark:text-[#9AA5B8]'
                }
              >
                +
              </span>
            )}
            <div
              className={
                isLab
                  ? 'flex items-center gap-1 sm:gap-1.5 bg-white dark:bg-[#171D29] border border-[#DADCE0] dark:border-[#39445C] rounded-xl sm:rounded-2xl px-1.5 py-1 sm:px-2.5 sm:py-2 md-elevation-1'
                  : 'flex items-center gap-1 sm:gap-1.5 px-1.5 py-1 sm:px-2.5 sm:py-2 rounded-xl sm:rounded-2xl bg-white dark:bg-[#171D29] border border-[#A8DAB5] dark:border-[#1E5641]'
              }
            >
              <div className="flex flex-col items-center gap-0.5 sm:gap-1">
                <button
                  type="button"
                  disabled={disabled || val >= maxCoeff}
                  onClick={() => onAdjustCoeff('product', idx, 1)}
                  aria-label={`زيادة معامل ${sp.formula}`}
                  className={
                    isLab
                      ? 'w-6 h-5 sm:w-7 sm:h-7 rounded-md sm:rounded-lg bg-[#E0F2F1] dark:bg-[#0F2E28] hover:bg-[#00695C] hover:text-white text-[#004D40] dark:text-[#6EE7B7] flex items-center justify-center transition-colors disabled:opacity-35'
                      : 'w-6 h-5 sm:w-7 sm:h-6 rounded-md sm:rounded-lg bg-[#006C4C] text-white flex items-center justify-center disabled:opacity-35 hover:bg-[#00553B] transition-colors'
                  }
                >
                  <Plus size={12} />
                </button>
                <span
                  className={
                    isLab
                      ? 'w-6 sm:w-8 text-center font-mono tabular-nums font-black text-sm sm:text-lg text-[#00695C] dark:text-[#6EE7B7] leading-tight'
                      : 'text-sm sm:text-base font-black font-mono tabular-nums text-[#00553B] dark:text-[#86EFAC] leading-none'
                  }
                >
                  {val}
                </span>
                <button
                  type="button"
                  disabled={disabled || val <= 1}
                  onClick={() => onAdjustCoeff('product', idx, -1)}
                  aria-label={`إنقاص معامل ${sp.formula}`}
                  className={
                    isLab
                      ? 'w-6 h-5 sm:w-7 sm:h-7 rounded-md sm:rounded-lg bg-[#EEF2FA] dark:bg-[#1E2534] hover:bg-[#00695C] hover:text-white text-[#444746] dark:text-[#B6C0D2] flex items-center justify-center transition-colors disabled:opacity-35'
                      : 'w-6 h-5 sm:w-7 sm:h-6 rounded-md sm:rounded-lg bg-[#EEF2FA] dark:bg-[#1E2534] text-[#1F1F1F] dark:text-[#E6EAF2] border border-[#C4C7C5] dark:border-[#39445C] flex items-center justify-center disabled:opacity-35 hover:bg-[#E0E2EC] dark:hover:bg-[#2B354A] transition-colors'
                  }
                >
                  <Minus size={12} />
                </button>
              </div>
              <div className="px-0.5 sm:px-1.5">
                <ChemicalFormulaDisplay
                  formula={sp.formula}
                  sizeClassName={isLab ? 'text-sm sm:text-lg md:text-2xl' : 'text-sm sm:text-xl'}
                  subClassName={
                    isLab
                      ? 'text-[0.68em] font-extrabold text-[#3949AB] dark:text-[#A4B7FF]'
                      : 'text-[0.72em] font-black'
                  }
                />
              </div>
            </div>
          </React.Fragment>
        );
      })}
    </div>
  );
};

interface AtomBalanceGridProps {
  rows: AtomBalanceRow[];
  layout?: 'compact-grid' | 'detailed-stack';
  showIcons?: boolean;
}

export const AtomBalanceGrid: React.FC<AtomBalanceGridProps> = ({
  rows,
  layout = 'compact-grid',
  showIcons = false,
}) => {
  const isStack = layout === 'detailed-stack';
  return (
    <div
      className={
        isStack
          ? 'space-y-2.5'
          : 'grid grid-cols-2 lg:grid-cols-3 gap-1.5 sm:gap-2'
      }
    >
      {rows.map((row) => {
        const maxVal = Math.max(1, row.left, row.right);
        return (
          <div
            key={row.symbol}
            className={
              isStack
                ? `p-3 rounded-2xl border transition-colors space-y-2 ${
                    row.balanced
                      ? 'bg-[#E6F4EA]/60 dark:bg-[#0F2E24]/60 border-[#A8DAB5] dark:border-[#1E5641]'
                      : 'bg-[#F8FAFD] dark:bg-[#131924] border-[#E0E2EC] dark:border-[#2C3548]'
                  }`
                : `p-1.5 sm:p-2.5 rounded-xl border text-[11px] sm:text-xs space-y-1 sm:space-y-1.5 ${
                    row.balanced
                      ? 'bg-[#E6F4EA]/70 dark:bg-[#0F2E24]/70 border-[#A8DAB5] dark:border-[#1E5641]'
                      : 'bg-[#FFF5F4]/80 dark:bg-[#2B1417]/70 border-[#F2B8B5] dark:border-[#692B31]'
                  }`
            }
          >
            <div className="flex items-center justify-between gap-1 text-xs font-bold">
              <span className="font-black text-[#1F1F1F] dark:text-[#E6EAF2] truncate">
                {isStack ? (
                  <>
                    {row.nameAr}{' '}
                    <span className="font-mono font-black text-[#3949AB] dark:text-[#A4B7FF]">
                      ({row.symbol})
                    </span>
                  </>
                ) : (
                  <>
                    <span className="font-mono text-[#3949AB] dark:text-[#A4B7FF]">{row.symbol}</span>{' '}
                    <span className="hidden sm:inline font-bold text-[#444746] dark:text-[#B6C0D2]">
                      ({row.nameAr})
                    </span>
                  </>
                )}
              </span>
              <span
                className={`inline-flex items-center gap-0.5 font-black text-[10px] sm:text-[11px] shrink-0 ${
                  row.balanced
                    ? 'text-[#006C4C] dark:text-[#6EE7B7]'
                    : isStack
                    ? 'text-[#C2410C] dark:text-[#FDBA74]'
                    : 'text-[#BA1A1A] dark:text-[#FFB4AB]'
                }`}
              >
                {showIcons &&
                  (row.balanced ? <CheckCircle2 size={12} /> : <XCircle size={12} />)}
                <span>
                  {isStack ? (row.balanced ? 'متوازن =' : 'مختلف ≠') : row.balanced ? '=' : '≠'}
                </span>
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5 sm:gap-2 text-[10px] sm:text-[11px] font-mono tabular-nums">
              <div className={isStack ? 'space-y-1' : ''}>
                <div className="flex justify-between text-[#3949AB] dark:text-[#A4B7FF]">
                  <span className="truncate font-sans font-bold">
                    {isStack ? 'المتفاعلات' : 'متف'}
                  </span>
                  <span className="font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                    {row.left}
                  </span>
                </div>
                <div
                  className={`${
                    isStack ? 'h-2' : 'h-1 sm:h-1.5'
                  } rounded-full bg-black/10 dark:bg-white/10 mt-0.5 overflow-hidden`}
                >
                  <div
                    className="h-full rounded-full bg-[#3949AB] dark:bg-[#8FA4FF] transition-all duration-200"
                    style={{ width: `${Math.round((row.left / maxVal) * 100)}%` }}
                  />
                </div>
              </div>

              <div className={isStack ? 'space-y-1' : ''}>
                <div className="flex justify-between text-[#006C4C] dark:text-[#6EE7B7]">
                  <span className="truncate font-sans font-bold">
                    {isStack ? 'النواتج' : 'نواتج'}
                  </span>
                  <span className="font-black text-[#1F1F1F] dark:text-[#E6EAF2]">
                    {row.right}
                  </span>
                </div>
                <div
                  className={`${
                    isStack ? 'h-2' : 'h-1 sm:h-1.5'
                  } rounded-full bg-black/10 dark:bg-white/10 mt-0.5 overflow-hidden`}
                >
                  <div
                    className="h-full rounded-full bg-[#00695C] dark:bg-[#4FD8B9] transition-all duration-200"
                    style={{ width: `${Math.round((row.right / maxVal) * 100)}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};
