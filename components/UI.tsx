import React from 'react';
import { LucideIcon } from 'lucide-react';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'tonal' | 'secondary' | 'danger' | 'ghost' | 'success';
  size?: 'sm' | 'md';
  icon?: LucideIcon;
  fullWidth?: boolean;
}

export const Button: React.FC<ButtonProps> = ({
  children,
  variant = 'primary',
  size = 'md',
  icon: Icon,
  fullWidth = false,
  className = '',
  ...props
}) => {
  const sizeStyles =
    size === 'sm'
      ? 'min-h-[36px] py-1.5 px-4 rounded-full gap-2 text-xs sm:text-sm'
      : 'min-h-[44px] py-2.5 px-6 rounded-full gap-2.5 text-sm sm:text-base';

  const baseStyles = `md-ripple relative font-bold tracking-tight transition-all duration-150 active:scale-[0.98] inline-flex items-center justify-center whitespace-nowrap disabled:opacity-45 disabled:pointer-events-none ${sizeStyles}`;

  const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
    primary:
      'bg-[#3949AB] dark:bg-[#4F63D2] hover:bg-[#303F9F] dark:hover:bg-[#5E72E4] text-white md-elevation-1 hover:md-elevation-2',
    tonal:
      'bg-[#E8EAF6] dark:bg-[#252E52] hover:bg-[#DCE0F4] dark:hover:bg-[#2F3B68] text-[#1A237E] dark:text-[#DCE2FF] border border-[#3949AB]/15 dark:border-[#4D5E9E]/50',
    secondary:
      'bg-white dark:bg-[#1E2534] hover:bg-[#F3F6FC] dark:hover:bg-[#273146] text-[#1F1F1F] dark:text-[#E6EAF2] border border-[#C4C7C5] dark:border-[#39445C] hover:border-[#3949AB]/50 dark:hover:border-[#8FA4FF]/60',
    danger:
      'bg-[#FFDAD6] dark:bg-[#3B171B] hover:bg-[#FFCEC8] dark:hover:bg-[#4F2026] text-[#93000A] dark:text-[#FFB4AB] border border-[#BA1A1A]/15 dark:border-[#7B3038]',
    success:
      'bg-[#006C4C] dark:bg-[#05825C] hover:bg-[#00573D] dark:hover:bg-[#07986C] text-white md-elevation-1 hover:md-elevation-2',
    ghost:
      'bg-transparent hover:bg-[#3949AB]/8 dark:hover:bg-[#8FA4FF]/12 text-[#3949AB] dark:text-[#A4B7FF]',
  };

  return (
    <button
      className={`${baseStyles} ${variants[variant]} ${fullWidth ? 'w-full' : ''} ${className}`}
      {...props}
    >
      {Icon && (
        <Icon
          size={size === 'sm' ? 16 : 18}
          className={
            variant === 'primary' || variant === 'success'
              ? 'text-white/95 shrink-0'
              : 'shrink-0'
          }
        />
      )}
      <span>{children}</span>
    </button>
  );
};

export const Card: React.FC<{
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
}> = ({ children, className = '', onClick }) => {
  const hasCustomPadding = /\bp-\d/.test(className);
  const hasCustomBg = /\bbg-/.test(className);
  return (
    <div
      onClick={onClick}
      className={`${
        hasCustomBg ? '' : 'bg-white dark:bg-[#171D29]'
      } rounded-[24px] md-elevation-1 border border-[#E0E2EC] dark:border-[#2C3548] ${
        hasCustomPadding ? '' : 'p-5'
      } ${onClick ? 'md-ripple transition-all duration-150 hover:md-elevation-2' : ''} ${className}`}
    >
      {children}
    </div>
  );
};

export const Input: React.FC<React.InputHTMLAttributes<HTMLInputElement>> = ({
  className = '',
  ...props
}) => (
  <input
    className={`w-full px-4 py-2.5 rounded-[14px] bg-white dark:bg-[#131924] border border-[#C4C7C5] dark:border-[#39445C] hover:border-[#747775] dark:hover:border-[#5D6C8A] focus:border-[#3949AB] dark:focus:border-[#8FA4FF] focus:ring-1 focus:ring-[#3949AB] dark:focus:ring-[#8FA4FF] outline-none transition-colors duration-150 text-[#1F1F1F] dark:text-[#E6EAF2] placeholder:text-[#747775] dark:placeholder:text-[#8F99AD] ${className}`}
    {...props}
  />
);

export const Badge: React.FC<{
  children: React.ReactNode;
  color?: 'indigo' | 'green' | 'red' | 'amber' | 'slate';
}> = ({ children, color = 'slate' }) => {
  const colors = {
    indigo: 'bg-[#E8EAF6] dark:bg-[#252E52] text-[#1A237E] dark:text-[#DCE2FF] border-[#C5CAE9] dark:border-[#3F4D82]',
    green: 'bg-[#E6F4EA] dark:bg-[#0F2E24] text-[#00553B] dark:text-[#86EFAC] border-[#A8DAB5] dark:border-[#1E5641]',
    red: 'bg-[#FFDAD6] dark:bg-[#3B171B] text-[#93000A] dark:text-[#FFB4AB] border-[#F2B8B5] dark:border-[#692B31]',
    amber: 'bg-[#FFF3E0] dark:bg-[#332412] text-[#7A3800] dark:text-[#FFCC80] border-[#FFCC80] dark:border-[#66461E]',
    slate: 'bg-[#EEF2FA] dark:bg-[#1E2534] text-[#444746] dark:text-[#B6C0D2] border-[#DADCE0] dark:border-[#333F56]',
  };
  return (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-xs font-bold border ${colors[color]}`}
    >
      {children}
    </span>
  );
};

export const Modal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  maxWidth?: 'lg' | '2xl' | '3xl';
}> = ({ isOpen, onClose, title, children, maxWidth = '2xl' }) => {
  if (!isOpen) return null;

  const widthClass = {
    lg: 'max-w-lg',
    '2xl': 'max-w-2xl',
    '3xl': 'max-w-3xl',
  }[maxWidth];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-[#1F1F1F]/45 dark:bg-black/70 transition-opacity"
        onClick={onClose}
      />
      <div
        className={`relative bg-white dark:bg-[#171D29] w-full ${widthClass} rounded-[28px] md-elevation-3 border border-[#E0E2EC] dark:border-[#2C3548] overflow-hidden animate-[fade-in_0.2s_cubic-bezier(0.2,0,0,1)] flex flex-col max-h-[88vh]`}
      >
        <div className="bg-white dark:bg-[#171D29] px-6 py-4 flex justify-between items-center border-b border-[#E0E2EC] dark:border-[#2C3548] sticky top-0 z-10">
          <h3 className="text-lg md:text-xl font-extrabold text-[#1F1F1F] dark:text-[#E6EAF2]">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="md-ripple w-10 h-10 flex items-center justify-center hover:bg-[#EEF2FA] dark:hover:bg-[#252E40] rounded-full text-[#444746] dark:text-[#B6C0D2] hover:text-[#1F1F1F] dark:hover:text-[#E6EAF2] transition-colors"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
        </div>
        <div className="p-6 overflow-y-auto custom-scroll text-[#1F1F1F] dark:text-[#E6EAF2]">{children}</div>
      </div>
    </div>
  );
};