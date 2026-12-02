import React, { useEffect, useState } from 'react';
import { TwoTeamArenaMode } from '../../types';

export interface TeamArenaMeta {
  id: TwoTeamArenaMode;
  title: string;
  shortTitle: string;
  subtitle: string;
  metaTag: string;
  actionVerb: string;
  powerActionVerb: string;
  unitLabel: string;
  waitingHint: string;
  studentHint: string;
  defaultTeamA: string;
  defaultTeamB: string;
  accentHex: string;
  accentBg: string;
  accentText: string;
}

export const TEAM_ARENA_META: Record<TwoTeamArenaMode, TeamArenaMeta> = {
  tug_of_war: {
    id: 'tug_of_war',
    title: 'تحدي شدّ الحبل',
    shortTitle: 'شدّ الحبل',
    subtitle: 'مواجهة حماسية بين فريقين مع حبل تفاعلي ينسحب نحو الفريق المجيب بسرعة ودقة.',
    metaTag: 'فريق ضد فريق · سحبة مزدوجة للإجابة السريعة',
    actionVerb: 'شدّ',
    powerActionVerb: 'سحبة خارقة',
    unitLabel: 'نقطة سحب',
    waitingHint: 'أنت تشدّ الحبل لصالح',
    studentHint: 'كل إجابة صحيحة تسحب الحبل (+10 نقاط) والإجابة السريعة تمنح سحبة مضاعفة!',
    defaultTeamA: 'فريق الذرة',
    defaultTeamB: 'فريق الطاقة',
    accentHex: '#3949AB',
    accentBg: 'bg-[#E8EAF6] dark:bg-[#252E52]',
    accentText: 'text-[#3949AB] dark:text-[#A4B7FF]',
  },
  rocket_race: {
    id: 'rocket_race',
    title: 'سباق الصواريخ الفضائي',
    shortTitle: 'سباق الصواريخ',
    subtitle: 'منصتا إطلاق فضائيتان: كل إجابة صحيحة تشحن الوقود وترفع الصاروخ نحو المدار مع دفعة توربو للسرعة.',
    metaTag: 'سباق نحو المدار · دفعة توربو للإجابة السريعة',
    actionVerb: 'دفع صاروخي',
    powerActionVerb: 'دفعة توربو',
    unitLabel: 'كم ارتفاع',
    waitingHint: 'أنت تطلق صاروخ',
    studentHint: 'كل إجابة صحيحة تشعل المحركات وترفع صاروخ فريقك نحو المدار الفضائي!',
    defaultTeamA: 'صاروخ النجم',
    defaultTeamB: 'صاروخ المجرة',
    accentHex: '#0284C7',
    accentBg: 'bg-[#E0F2FE] dark:bg-[#122B3E]',
    accentText: 'text-[#0369A1] dark:text-[#7DD3FC]',
  },
  balance_scale: {
    id: 'balance_scale',
    title: 'معركة الميزان الفيزيائي',
    shortTitle: 'معركة الميزان',
    subtitle: 'ميزان فيزيائي بكفّتين: كل إجابة صحيحة تُسقط كتلة عيارية في كفّة فريقك لترجيح الميزان بفيزياء حيّة.',
    metaTag: 'كتل عيارية حيّة · ترجيح الكفة بالفارق',
    actionVerb: 'كتلة +',
    powerActionVerb: 'كتلة مضاعفة +',
    unitLabel: 'غرام',
    waitingHint: 'أنت ترجّح كفّة',
    studentHint: 'كل إجابة صحيحة تضيف كتلة عيارية جديدة إلى كفّة ميزان فريقك لترجيحها!',
    defaultTeamA: 'كفّة البروتون',
    defaultTeamB: 'كفّة الإلكترون',
    accentHex: '#B45309',
    accentBg: 'bg-[#FEF3C7] dark:bg-[#332510]',
    accentText: 'text-[#B45309] dark:text-[#FCD34D]',
  },
  rowing_race: {
    id: 'rowing_race',
    title: 'سباق القوارب والتجديف',
    shortTitle: 'سباق القوارب',
    subtitle: 'قاربان متنافسان في نهر متموّج بطاقم مجدّفين (ذكور/إناث) تزداد سرعتهم مع كل إجابة صحيحة.',
    metaTag: 'طاقم مجدّفين تفاعلي · تيار سريع للسرعة',
    actionVerb: 'تجديف قوي',
    powerActionVerb: 'تيار توربو',
    unitLabel: 'متر',
    waitingHint: 'أنت تجدّف في قارب',
    studentHint: 'كل إجابة صحيحة تسرّع تجديف طاقم قاربك وتقرّبه من خط النهاية!',
    defaultTeamA: 'قارب الموج',
    defaultTeamB: 'قارب التيار',
    accentHex: '#0D9488',
    accentBg: 'bg-[#CCFBF1] dark:bg-[#102E2A]',
    accentText: 'text-[#0F766E] dark:text-[#5EEAD4]',
  },
  tower_builder: {
    id: 'tower_builder',
    title: 'بناء البرج الفيزيائي',
    shortTitle: 'بناء البرج',
    subtitle: 'سباق هندسي لرفع أطول برج نحو السحاب؛ كل إجابة صحيحة تضيف طابقاً مضيئاً جديداً لبرج فريقك.',
    metaTag: 'بناء طابق بطابق · راية النصر في القمة',
    actionVerb: 'طابق جديد',
    powerActionVerb: 'طابقان سريعان',
    unitLabel: 'طابق',
    waitingHint: 'أنت تبني برج',
    studentHint: 'كل إجابة صحيحة تضيف طابقاً جديداً لبرج فريقك نحو السحاب!',
    defaultTeamA: 'برج النور',
    defaultTeamB: 'برج القوة',
    accentHex: '#7C3AED',
    accentBg: 'bg-[#EDE9FE] dark:bg-[#271E45]',
    accentText: 'text-[#6D28D9] dark:text-[#C4B5FD]',
  },
  circuit_rush: {
    id: 'circuit_rush',
    title: 'شحن الدارة وإضاءة المدينة',
    shortTitle: 'شحن الدارة',
    subtitle: 'دارتان كهربائيتان متقابلتان: كل إجابة صحيحة تدفع تياراً كهربائياً لشحن البطارية وإضاءة مدينتك بالكامل.',
    metaTag: 'نبضات كهربائية حيّة · إضاءة المدينة 100%',
    actionVerb: 'شحنة كهربائية',
    powerActionVerb: 'فولتية قصوى',
    unitLabel: '% شحن',
    waitingHint: 'أنت تشحن دارة',
    studentHint: 'كل إجابة صحيحة ترفع شدة التيار الكهربائي وتضيء مباني مدينة فريقك!',
    defaultTeamA: 'دارة التوتر',
    defaultTeamB: 'دارة الشدة',
    accentHex: '#D97706',
    accentBg: 'bg-[#FEF3C7] dark:bg-[#332411]',
    accentText: 'text-[#B45309] dark:text-[#FBBF24]',
  },
  mountain_climb: {
    id: 'mountain_climb',
    title: 'تسلّق القمة ورفع الراية',
    shortTitle: 'تسلّق القمة',
    subtitle: 'مساران متقابلان نحو قمة جبل ثلجي: يتسلّق أبطال كل فريق نحو القمة لغرس راية الانتصار.',
    metaTag: 'متسلّقون تفاعليون · سباق غرس الراية',
    actionVerb: 'صعود',
    powerActionVerb: 'قفزة نحو القمة',
    unitLabel: 'متر ارتفاع',
    waitingHint: 'أنت تتسلّق الجبل مع',
    studentHint: 'كل إجابة صحيحة ترفع فريقك خطوة إضافية نحو قمة الجبل لغرس الراية!',
    defaultTeamA: 'فريق القمة',
    defaultTeamB: 'فريق النسور',
    accentHex: '#059669',
    accentBg: 'bg-[#D1FAE5] dark:bg-[#0F2E23]',
    accentText: 'text-[#047857] dark:text-[#6EE7B7]',
  },
  penalty_shootout: {
    id: 'penalty_shootout',
    title: 'ركلات الترجيح الفيزيائية',
    shortTitle: 'ركلات الترجيح',
    subtitle: 'مواجهة كروية حماسية: كل إجابة صحيحة تسدّد كرة متقنة في الشباك لتسجيل هدف لفريقك!',
    metaTag: 'تسديدات وأهداف حيّة · شباك وحارس متحرك',
    actionVerb: 'هدف!',
    powerActionVerb: 'هدف صاروخي!',
    unitLabel: 'هدف',
    waitingHint: 'أنت تسدّد لصالح',
    studentHint: 'كل إجابة صحيحة تسجل هدفاً في شباك المنافس، والسرعة تمنح هدفاً مزدوجاً!',
    defaultTeamA: 'نسور الميدان',
    defaultTeamB: 'نجوم الشباك',
    accentHex: '#16A34A',
    accentBg: 'bg-[#DCFCE7] dark:bg-[#112E1B]',
    accentText: 'text-[#15803D] dark:text-[#86EFAC]',
  },
};

export interface TeamArenaStageProps {
  mode: Exclude<TwoTeamArenaMode, 'tug_of_war'>;
  rightLabel: string;
  leftLabel: string;
  rightColor: string;
  leftColor: string;
  rightScore: number;
  leftScore: number;
  rightCorrect?: number;
  leftCorrect?: number;
  maxScoreTarget?: number;
  rightGenders?: Array<'male' | 'female'>;
  leftGenders?: Array<'male' | 'female'>;
  surgeNonce: number;
  surgeSide: 'right' | 'left' | null;
  isPowerSurge?: boolean;
  calloutText?: string;
  winner?: 'right' | 'left' | 'tie' | null;
  compact?: boolean;
  isDark?: boolean;
}

const ARENA_CSS = `
@keyframes arena-flame-flicker {
  0%, 100% { transform: scaleY(0.92) scaleX(0.96); opacity: 0.92; }
  50% { transform: scaleY(1.18) scaleX(1.06); opacity: 1; }
}
@keyframes arena-wave-slide {
  0% { transform: translateX(0px); }
  100% { transform: translateX(-48px); }
}
@keyframes arena-oar-row {
  0%, 100% { transform: rotate(-16deg); }
  50% { transform: rotate(22deg); }
}
@keyframes arena-electron-flow {
  0% { stroke-dashoffset: 36; }
  100% { stroke-dashoffset: 0; }
}
@keyframes penalty-striker-run-right {
  0% { transform: translate(0px, 0px); }
  10% { transform: translate(22px, -3px); }
  20% { transform: translate(44px, 0px); }
  28% { transform: translate(56px, -2px); }
  36% { transform: translate(58px, 0px); }
  72% { transform: translate(58px, 0px); }
  80% { transform: translate(58px, -7px); }
  88% { transform: translate(58px, 0px); }
  94% { transform: translate(58px, -4px); }
  100% { transform: translate(58px, 0px); }
}
@keyframes penalty-striker-run-left {
  0% { transform: translate(0px, 0px); }
  10% { transform: translate(-22px, -3px); }
  20% { transform: translate(-44px, 0px); }
  28% { transform: translate(-56px, -2px); }
  36% { transform: translate(-58px, 0px); }
  72% { transform: translate(-58px, 0px); }
  80% { transform: translate(-58px, -7px); }
  88% { transform: translate(-58px, 0px); }
  94% { transform: translate(-58px, -4px); }
  100% { transform: translate(-58px, 0px); }
}
@keyframes penalty-leg-kick {
  0%, 10% { transform: rotate(0deg); }
  16% { transform: rotate(-22deg); }
  26% { transform: rotate(52deg); }
  33% { transform: rotate(-64deg); }
  42% { transform: rotate(-46deg); }
  54%, 100% { transform: rotate(0deg); }
}
@keyframes penalty-leg-stride {
  0% { transform: rotate(0deg); }
  10% { transform: rotate(24deg); }
  20% { transform: rotate(-18deg); }
  28%, 100% { transform: rotate(0deg); }
}
@keyframes penalty-arm-celebrate {
  0%, 26% { transform: rotate(0deg); }
  33% { transform: rotate(26deg); }
  48% { transform: rotate(0deg); }
  72% { transform: rotate(-16deg); }
  80%, 96% { transform: rotate(-135deg); }
  100% { transform: rotate(-122deg); }
}
@keyframes penalty-ball-flight-left {
  0%, 31% { transform: translate(0px, 0px) scale(1); }
  33% { transform: translate(-4px, -2px) scale(1.16, 0.84); }
  50% { transform: translate(-134px, -42px) scale(0.96); }
  66% { transform: translate(-236px, -26px) scale(0.84); }
  74% { transform: translate(-268px, -18px) scale(0.76, 0.86); }
  82% { transform: translate(-256px, -4px) scale(0.78); }
  90%, 100% { transform: translate(-260px, 14px) scale(0.76); }
}
@keyframes penalty-ball-flight-right {
  0%, 31% { transform: translate(0px, 0px) scale(1); }
  33% { transform: translate(4px, -2px) scale(1.16, 0.84); }
  50% { transform: translate(134px, -42px) scale(0.96); }
  66% { transform: translate(236px, -26px) scale(0.84); }
  74% { transform: translate(268px, -18px) scale(0.76, 0.86); }
  82% { transform: translate(256px, -4px) scale(0.78); }
  90%, 100% { transform: translate(260px, 14px) scale(0.76); }
}
@keyframes penalty-ball-shadow-left {
  0%, 31% { transform: translate(0px, 0px) scale(1); opacity: 0.34; }
  50% { transform: translate(-134px, 0px) scale(0.56); opacity: 0.16; }
  66% { transform: translate(-236px, 0px) scale(0.68); opacity: 0.22; }
  74% { transform: translate(-268px, 2px) scale(0.72); opacity: 0.24; }
  90%, 100% { transform: translate(-260px, 12px) scale(0.76); opacity: 0.32; }
}
@keyframes penalty-ball-shadow-right {
  0%, 31% { transform: translate(0px, 0px) scale(1); opacity: 0.34; }
  50% { transform: translate(134px, 0px) scale(0.56); opacity: 0.16; }
  66% { transform: translate(236px, 0px) scale(0.68); opacity: 0.22; }
  74% { transform: translate(268px, 2px) scale(0.72); opacity: 0.24; }
  90%, 100% { transform: translate(260px, 12px) scale(0.76); opacity: 0.32; }
}
@keyframes penalty-ball-spin-left {
  0%, 31% { transform: rotate(0deg); }
  75% { transform: rotate(-680deg); }
  92%, 100% { transform: rotate(-760deg); }
}
@keyframes penalty-ball-spin-right {
  0%, 31% { transform: rotate(0deg); }
  75% { transform: rotate(680deg); }
  92%, 100% { transform: rotate(760deg); }
}
@keyframes penalty-kick-impact {
  0%, 30% { transform: scale(0.2); opacity: 0; }
  33% { transform: scale(1.15); opacity: 1; }
  46% { transform: scale(1.7); opacity: 0; }
  100% { transform: scale(1.7); opacity: 0; }
}
@keyframes penalty-trail-flash {
  0%, 32% { opacity: 0; stroke-dashoffset: 300; }
  44% { opacity: 0.88; stroke-dashoffset: 150; }
  68% { opacity: 0.78; stroke-dashoffset: 0; }
  84%, 100% { opacity: 0; stroke-dashoffset: -40; }
}
@keyframes penalty-gk-dive-left {
  0%, 42% { transform: translate(0px, 0px) rotate(0deg); }
  62% { transform: translate(-10px, 16px) rotate(-52deg); }
  85%, 100% { transform: translate(-12px, 18px) rotate(-58deg); }
}
@keyframes penalty-gk-dive-right {
  0%, 42% { transform: translate(0px, 0px) rotate(0deg); }
  62% { transform: translate(10px, 16px) rotate(52deg); }
  85%, 100% { transform: translate(12px, 18px) rotate(58deg); }
}
@keyframes penalty-net-bulge-left {
  0%, 72% { transform: scaleX(1); }
  77% { transform: scaleX(1.22); }
  84% { transform: scaleX(0.96); }
  90% { transform: scaleX(1.06); }
  100% { transform: scaleX(1); }
}
@keyframes penalty-net-bulge-right {
  0%, 72% { transform: scaleX(1); }
  77% { transform: scaleX(1.22); }
  84% { transform: scaleX(0.96); }
  90% { transform: scaleX(1.06); }
  100% { transform: scaleX(1); }
}
@keyframes penalty-net-glow {
  0%, 72% { opacity: 0; }
  77% { opacity: 0.58; }
  90% { opacity: 0.34; }
  100% { opacity: 0; }
}
@keyframes penalty-goal-flash {
  0%, 72% { opacity: 0; transform: translateY(6px) scale(0.75); }
  79% { opacity: 1; transform: translateY(-2px) scale(1.08); }
  93% { opacity: 1; transform: translateY(-4px) scale(1); }
  100% { opacity: 0; transform: translateY(-8px) scale(0.95); }
}
@keyframes arena-callout-pop {
  0% { transform: translate(-50%, 6px) scale(0.82); opacity: 0; }
  18% { transform: translate(-50%, 0px) scale(1.04); opacity: 1; }
  82% { transform: translate(-50%, -2px) scale(1); opacity: 1; }
  100% { transform: translate(-50%, -10px) scale(0.96); opacity: 0; }
}
@keyframes arena-star-twinkle {
  0%, 100% { opacity: 0.35; }
  50% { opacity: 0.95; }
}
@keyframes arena-climb-bob {
  0%, 100% { transform: translateY(0px); }
  50% { transform: translateY(-2.5px); }
}
.arena-flame { transform-box: fill-box; transform-origin: center top; animation: arena-flame-flicker 0.32s ease-in-out infinite; }
.arena-wave { animation: arena-wave-slide 2.8s linear infinite; }
.arena-oar { transform-box: fill-box; transform-origin: center top; animation: arena-oar-row 0.85s ease-in-out infinite; }
.arena-electron { stroke-dasharray: 6 12; animation: arena-electron-flow 1.1s linear infinite; }
.arena-star { animation: arena-star-twinkle 2.4s ease-in-out infinite; }
.arena-climber { animation: arena-climb-bob 1.2s ease-in-out infinite; }
.arena-callout { animation: arena-callout-pop 1.55s cubic-bezier(0.16, 1, 0.3, 1) forwards; }
@media (prefers-reduced-motion: reduce) {
  .arena-flame, .arena-wave, .arena-oar, .arena-electron, .arena-star, .arena-climber {
    animation: none !important;
  }
}
`;

// Reusable mini character head/torso (male or female with hijab/ponytail) for Rowing, Climbing, Penalty arenas
const MiniCharacterSprite: React.FC<{
  x: number;
  y: number;
  shirtColor: string;
  gender: 'male' | 'female';
  femaleVariant?: 'hijab' | 'ponytail';
  facing?: 'left' | 'right';
  scale?: number;
}> = ({ x, y, shirtColor, gender, femaleVariant = 'hijab', facing = 'right', scale = 1 }) => {
  const dir = facing === 'right' ? 1 : -1;
  return (
    <g transform={`translate(${x}, ${y}) scale(${dir * scale}, ${scale})`}>
      {/* Torso */}
      {gender === 'female' ? (
        <path
          d="M-6,4 L6,4 L8,18 L-8,18 Z"
          fill={shirtColor}
          stroke="#FFFFFF"
          strokeWidth="1.2"
        />
      ) : (
        <rect
          x="-6"
          y="4"
          width="12"
          height="14"
          rx="4"
          fill={shirtColor}
          stroke="#FFFFFF"
          strokeWidth="1.2"
        />
      )}
      {/* Head */}
      <circle cx="0" cy="-3" r="6" fill="#F6C39B" stroke="#8D5A38" strokeWidth="0.9" />
      {gender === 'female' ? (
        femaleVariant === 'hijab' ? (
          <>
            <path
              d="M-6.5,-2 C-7,-10 7,-10 6.5,-2 C7,2 5,5.5 0,6 C-5,5.5 -7,2 -6.5,-2 Z"
              fill={shirtColor}
              opacity="0.95"
            />
            <circle cx="1.2" cy="-2.8" r="4.1" fill="#F6C39B" />
            <circle cx="2.7" cy="-3.4" r="0.8" fill="#1E293B" />
            <path d="M1.2,-0.6 Q2.5,0.6 3.7,-0.4" fill="none" stroke="#9A3412" strokeWidth="0.9" strokeLinecap="round" />
          </>
        ) : (
          <>
            <path d="M-6,-4 C-6,-10 6,-10 6,-4 C4,-6 -4,-6 -6,-4 Z" fill="#3B2314" />
            <path d="M-5.5,-3 C-10,-2 -10.5,4 -7,6.5 C-5,4.5 -5,0 -5.5,-3 Z" fill="#3B2314" />
            <circle cx="-5.5" cy="-2.8" r="1.5" fill={shirtColor} />
            <circle cx="2.3" cy="-3.3" r="0.8" fill="#1E293B" />
            <path d="M1,-0.5 Q2.3,0.7 3.5,-0.3" fill="none" stroke="#9A3412" strokeWidth="0.9" strokeLinecap="round" />
          </>
        )
      ) : (
        <>
          <path d="M-6,-4.5 C-5.5,-10 5.5,-10 6,-4.5 C3.5,-6.5 -3.5,-6.5 -6,-4.5 Z" fill="#1E293B" />
          <circle cx="2.4" cy="-3.3" r="0.85" fill="#1E293B" />
          <path d="M1,-0.5 Q2.3,0.6 3.5,-0.3" fill="none" stroke="#7C2D12" strokeWidth="0.9" strokeLinecap="round" />
        </>
      )}
    </g>
  );
};

// Full-body articulated student soccer player (striker with kicking leg & goalkeeper with gloves/dive)
const PenaltyPlayerSprite: React.FC<{
  x: number;
  y: number;
  shirtColor: string;
  gender: 'male' | 'female';
  femaleVariant?: 'hijab' | 'ponytail';
  facing: 'left' | 'right';
  role: 'striker' | 'goalkeeper';
  isKicking?: boolean;
  isDiving?: boolean;
  scale?: number;
}> = ({
  x,
  y,
  shirtColor,
  gender,
  femaleVariant = 'hijab',
  facing,
  role,
  isKicking = false,
  isDiving = false,
  scale = 1.05,
}) => {
  const dir = facing === 'right' ? 1 : -1;
  const runAnim = isKicking
    ? facing === 'right'
      ? 'penalty-striker-run-right 1.55s cubic-bezier(0.22, 1, 0.36, 1) forwards'
      : 'penalty-striker-run-left 1.55s cubic-bezier(0.22, 1, 0.36, 1) forwards'
    : undefined;
  const diveAnim = isDiving
    ? facing === 'right'
      ? 'penalty-gk-dive-left 1.55s cubic-bezier(0.16, 1, 0.3, 1) forwards'
      : 'penalty-gk-dive-right 1.55s cubic-bezier(0.16, 1, 0.3, 1) forwards'
    : undefined;

  return (
    <g transform={`translate(${x}, ${y})`}>
      <g style={runAnim ? { animation: runAnim } : diveAnim ? { animation: diveAnim } : undefined}>
        {/* Ground shadow under player */}
        <ellipse cx="0" cy="29" rx="11" ry="3.2" fill="rgba(0,0,0,0.24)" />

        <g transform={`scale(${dir * scale}, ${scale})`}>
          {/* Back Arm */}
          <g transform="translate(-3, -2)">
            <g
              style={
                isKicking
                  ? { animation: 'penalty-arm-celebrate 1.55s ease-in-out forwards' }
                  : undefined
              }
            >
              <line
                x1="0"
                y1="0"
                x2={role === 'goalkeeper' ? 7 : -5}
                y2={role === 'goalkeeper' ? -5 : 9}
                stroke={shirtColor}
                strokeWidth="3.6"
                strokeLinecap="round"
              />
              <circle
                cx={role === 'goalkeeper' ? 8 : -5.5}
                cy={role === 'goalkeeper' ? -6 : 9.5}
                r={role === 'goalkeeper' ? 2.8 : 2}
                fill={role === 'goalkeeper' ? '#FEF08A' : '#F6C39B'}
                stroke={role === 'goalkeeper' ? '#0F172A' : 'none'}
                strokeWidth={role === 'goalkeeper' ? 0.8 : 0}
              />
            </g>
          </g>

          {/* Standing / Back Leg */}
          <g transform="translate(-2.5, 12)">
            <g
              style={
                isKicking
                  ? { animation: 'penalty-leg-stride 1.55s ease-in-out forwards' }
                  : undefined
              }
            >
              <line x1="0" y1="0" x2="-1.5" y2="12" stroke="#F8FAFC" strokeWidth="3.8" strokeLinecap="round" />
              <line x1="-1.5" y1="7" x2="-1.5" y2="13.5" stroke={shirtColor} strokeWidth="3.8" strokeLinecap="round" />
              {/* Soccer cleat */}
              <path d="M-3.5,13.5 L3.5,13.5 C4.8,13.5 5,16 3.2,16 L-3.5,16 Z" fill="#0F172A" />
            </g>
          </g>

          {/* Shorts */}
          <rect x="-6.5" y="8" width="13" height="6.5" rx="2.2" fill="#0F172A" />

          {/* Jersey Torso */}
          {gender === 'female' ? (
            <path
              d="M-6,-5 L6,-5 L7.8,10.5 L-7.8,10.5 Z"
              fill={shirtColor}
              stroke="#FFFFFF"
              strokeWidth="1.2"
            />
          ) : (
            <rect
              x="-6.2"
              y="-5"
              width="12.4"
              height="14.5"
              rx="3.8"
              fill={shirtColor}
              stroke="#FFFFFF"
              strokeWidth="1.2"
            />
          )}
          {/* Jersey sport stripe */}
          <line x1="-4.5" y1="2.2" x2="4.5" y2="2.2" stroke="#FFFFFF" strokeWidth="1.4" opacity="0.7" />

          {/* Articulated Kicking / Front Leg (pivots at hip 2,12) */}
          <g transform="translate(2.5, 12)">
            <g
              style={
                isKicking
                  ? { animation: 'penalty-leg-kick 1.55s cubic-bezier(0.22, 1, 0.36, 1) forwards' }
                  : undefined
              }
            >
              <line x1="0" y1="0" x2="1.5" y2="12" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" />
              <line x1="1.2" y1="7" x2="1.5" y2="13.5" stroke={shirtColor} strokeWidth="4" strokeLinecap="round" />
              {/* Soccer cleat with white stripe */}
              <path d="M-1.5,13.5 L6.2,13.5 C7.5,13.5 7.5,16 5.6,16 L-1.8,16 Z" fill="#0F172A" />
              <line x1="1" y1="14.7" x2="4.5" y2="14.7" stroke="#FFFFFF" strokeWidth="0.9" />
            </g>
          </g>

          {/* Front Arm */}
          <g transform="translate(3, -2)">
            <g
              style={
                isKicking
                  ? { animation: 'penalty-arm-celebrate 1.55s ease-in-out forwards' }
                  : undefined
              }
            >
              <line
                x1="0"
                y1="0"
                x2={role === 'goalkeeper' ? 8 : 5}
                y2={role === 'goalkeeper' ? -2 : 8.5}
                stroke={shirtColor}
                strokeWidth="3.6"
                strokeLinecap="round"
              />
              <circle
                cx={role === 'goalkeeper' ? 9 : 5.5}
                cy={role === 'goalkeeper' ? -2.5 : 9}
                r={role === 'goalkeeper' ? 2.8 : 2}
                fill={role === 'goalkeeper' ? '#FEF08A' : '#F6C39B'}
                stroke={role === 'goalkeeper' ? '#0F172A' : 'none'}
                strokeWidth={role === 'goalkeeper' ? 0.8 : 0}
              />
            </g>
          </g>

          {/* Head */}
          <circle cx="0" cy="-12.5" r="6.3" fill="#F6C39B" stroke="#8D5A38" strokeWidth="0.9" />
          {gender === 'female' ? (
            femaleVariant === 'hijab' ? (
              <>
                <path
                  d="M-6.8,-11.5 C-7.3,-19.8 7.3,-19.8 6.8,-11.5 C7.3,-7.2 5.2,-3.6 0,-3.2 C-5.2,-3.6 -7.3,-7.2 -6.8,-11.5 Z"
                  fill={shirtColor}
                  opacity="0.96"
                />
                <circle cx="1.3" cy="-12.3" r="4.3" fill="#F6C39B" />
                <circle cx="2.9" cy="-13" r="0.85" fill="#1E293B" />
                <path d="M1.3,-10 Q2.7,-8.8 4,-9.8" fill="none" stroke="#9A3412" strokeWidth="0.9" strokeLinecap="round" />
              </>
            ) : (
              <>
                <path d="M-6.3,-13.5 C-6.3,-19.8 6.3,-19.8 6.3,-13.5 C4.2,-15.6 -4.2,-15.6 -6.3,-13.5 Z" fill="#3B2314" />
                <path d="M-5.8,-12.5 C-10.4,-11.5 -11,-5 -7.2,-2.6 C-5.2,-4.6 -5.2,-9.5 -5.8,-12.5 Z" fill="#3B2314" />
                <circle cx="-5.8" cy="-12.3" r="1.5" fill={shirtColor} />
                <circle cx="2.5" cy="-12.8" r="0.85" fill="#1E293B" />
                <path d="M1.1,-9.9 Q2.5,-8.7 3.8,-9.7" fill="none" stroke="#9A3412" strokeWidth="0.9" strokeLinecap="round" />
              </>
            )
          ) : (
            <>
              <path d="M-6.3,-14 C-5.8,-19.8 5.8,-19.8 6.3,-14 C3.7,-16.1 -3.7,-16.1 -6.3,-14 Z" fill="#1E293B" />
              <circle cx="2.6" cy="-12.8" r="0.9" fill="#1E293B" />
              <path d="M1.1,-9.9 Q2.5,-8.7 3.8,-9.7" fill="none" stroke="#7C2D12" strokeWidth="0.9" strokeLinecap="round" />
            </>
          )}
        </g>
      </g>
    </g>
  );
};

const DEFAULT_CREW: Array<'male' | 'female'> = ['male', 'male', 'male'];

export const TeamVisualArenaStage: React.FC<TeamArenaStageProps> = ({
  mode,
  rightLabel,
  leftLabel,
  rightColor,
  leftColor,
  rightScore,
  leftScore,
  rightCorrect,
  leftCorrect,
  maxScoreTarget = 120,
  rightGenders = DEFAULT_CREW,
  leftGenders = DEFAULT_CREW,
  surgeNonce,
  surgeSide,
  isPowerSurge = false,
  calloutText,
  winner = null,
  compact = false,
  isDark = false,
}) => {
  const [activeSurge, setActiveSurge] = useState<'right' | 'left' | null>(null);
  const [replayNonce, setReplayNonce] = useState(0);

  useEffect(() => {
    if (surgeNonce <= 0 || !surgeSide) return;
    setActiveSurge(surgeSide);
  }, [surgeNonce, surgeSide]);

  // Auto-play the winning goal shot once when viewing a finished penalty shootout result
  useEffect(() => {
    if (mode !== 'penalty_shootout') return;
    if (winner !== 'right' && winner !== 'left') return;
    setReplayNonce((n) => n + 1);
    setActiveSurge(winner);
  }, [mode, winner]);

  const triggerPenaltyReplay = () => {
    if (mode !== 'penalty_shootout') return;
    const side: 'right' | 'left' =
      surgeSide ||
      (winner === 'right' || winner === 'left'
        ? winner
        : leftScore > rightScore
        ? 'left'
        : 'right');
    setReplayNonce((n) => n + 1);
    setActiveSurge(side);
  };

  useEffect(() => {
    if (!activeSurge) return;
    const duration = mode === 'penalty_shootout' ? 1750 : 1350;
    const t = setTimeout(() => setActiveSurge(null), duration);
    return () => clearTimeout(t);
  }, [activeSurge, surgeNonce, replayNonce, mode]);

  const safeTarget = Math.max(40, maxScoreTarget, rightScore, leftScore);
  const rightRatio = Math.max(0, Math.min(1, rightScore / safeTarget));
  const leftRatio = Math.max(0, Math.min(1, leftScore / safeTarget));
  const svgHeightClass = compact
    ? 'h-[88px] sm:h-[144px]'
    : 'h-[140px] sm:h-[214px]';

  // Compute callout badge if active
  const showCallout = !!activeSurge && !!calloutText;

  return (
    <div className="relative w-full overflow-hidden rounded-[18px] border border-[#DADCE0] dark:border-[#2C3548] select-none">
      <style>{ARENA_CSS}</style>

      {showCallout && (
        <div
          key={surgeNonce}
          className="arena-callout pointer-events-none absolute top-2.5 left-1/2 z-20 px-3 py-1 rounded-full text-xs font-black text-white shadow-md whitespace-nowrap"
          style={{
            backgroundColor: activeSurge === 'right' ? rightColor : leftColor,
          }}
        >
          {isPowerSurge ? '⚡ ' : ''}
          {calloutText}
        </div>
      )}

      {/* 1. ROCKET LAUNCH RACE */}
      {mode === 'rocket_race' && (() => {
        const rightY = 166 - rightRatio * 116;
        const leftY = 166 - leftRatio * 116;
        const rightKm = Math.round(rightRatio * 100);
        const leftKm = Math.round(leftRatio * 100);
        return (
          <svg
            viewBox="0 0 600 220"
            className={`w-full block ${svgHeightClass}`}
            preserveAspectRatio="xMidYMid meet"
          >
            <defs>
              <linearGradient id="rocket-sky" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={isDark ? '#070D1D' : '#0B1736'} />
                <stop offset="65%" stopColor={isDark ? '#102247' : '#1A3668'} />
                <stop offset="100%" stopColor={isDark ? '#1B3459' : '#3B82F6'} />
              </linearGradient>
            </defs>
            <rect width="600" height="220" fill="url(#rocket-sky)" />

            {/* Twinkling stars */}
            {[
              [45, 24], [115, 42], [190, 18], [265, 36], [335, 22], [415, 44],
              [488, 20], [552, 38], [80, 74], [302, 68], [520, 72], [230, 88],
            ].map(([sx, sy], i) => (
              <circle
                key={i}
                cx={sx}
                cy={sy}
                r={i % 3 === 0 ? 1.8 : 1.1}
                fill="#FFFFFF"
                className="arena-star"
                style={{ animationDelay: `${(i % 5) * 0.45}s` }}
              />
            ))}

            {/* Orbit finish line */}
            <line x1="36" y1="34" x2="564" y2="34" stroke="#FCD34D" strokeWidth="1.5" strokeDasharray="6 5" opacity="0.85" />
            <text x="300" y="25" textAnchor="middle" fill="#FDE68A" fontSize="11" fontWeight="900">
              خط المدار الفضائي (100 كم)
            </text>

            {/* Altitude guide ticks */}
            {[50, 108, 166].map((gy, idx) => (
              <g key={gy} opacity="0.35">
                <line x1="276" y1={gy} x2="324" y2={gy} stroke="#CBD5E1" strokeWidth="1" strokeDasharray="3 3" />
                <text x="300" y={gy - 3} textAnchor="middle" fill="#E2E8F0" fontSize="9" fontWeight="700">
                  {idx === 0 ? '100 km' : idx === 1 ? '50 km' : '0 km'}
                </text>
              </g>
            ))}

            {/* Ground & launch pads */}
            <rect x="0" y="192" width="600" height="28" fill={isDark ? '#182235' : '#334155'} />
            <rect x="130" y="186" width="84" height="10" rx="3" fill="#64748B" />
            <rect x="386" y="186" width="84" height="10" rx="3" fill="#64748B" />

            {/* Left Rocket (Team B) */}
            <g
              style={{
                transform: `translate(172px, ${leftY}px)`,
                transition: 'transform 520ms cubic-bezier(0.16, 1, 0.3, 1)',
              }}
            >
              {/* Exhaust flame */}
              <g className="arena-flame" transform="translate(0, 20)">
                <path
                  d={activeSurge === 'left' ? 'M-11,0 Q0,36 11,0 Z' : 'M-7,0 Q0,20 7,0 Z'}
                  fill="#F97316"
                />
                <path
                  d={activeSurge === 'left' ? 'M-6,0 Q0,24 6,0 Z' : 'M-4,0 Q0,12 4,0 Z'}
                  fill="#FEF08A"
                />
              </g>
              {/* Fins */}
              <path d="M-12,8 L-21,21 L-10,18 Z" fill={leftColor} />
              <path d="M12,8 L21,21 L10,18 Z" fill={leftColor} />
              {/* Body */}
              <path d="M0,-24 C10,-14 13,2 12,18 L-12,18 C-13,2 -10,-14 0,-24 Z" fill="#F8FAFC" stroke={leftColor} strokeWidth="2.2" />
              <path d="M0,-24 C5,-18 9,-11 10,-6 L-10,-6 C-9,-11 -5,-18 0,-24 Z" fill={leftColor} />
              <circle cx="0" cy="3" r="5" fill="#0F172A" stroke="#CBD5E1" strokeWidth="1.5" />
              <circle cx="1.2" cy="1.8" r="1.4" fill="#7DD3FC" />
              {/* Telemetry */}
              <text x="0" y="47" textAnchor="middle" fill="#FFFFFF" fontSize="11" fontWeight="900">
                {leftKm} km
              </text>
            </g>

            {/* Right Rocket (Team A) */}
            <g
              style={{
                transform: `translate(428px, ${rightY}px)`,
                transition: 'transform 520ms cubic-bezier(0.16, 1, 0.3, 1)',
              }}
            >
              <g className="arena-flame" transform="translate(0, 20)">
                <path
                  d={activeSurge === 'right' ? 'M-11,0 Q0,36 11,0 Z' : 'M-7,0 Q0,20 7,0 Z'}
                  fill="#F97316"
                />
                <path
                  d={activeSurge === 'right' ? 'M-6,0 Q0,24 6,0 Z' : 'M-4,0 Q0,12 4,0 Z'}
                  fill="#FEF08A"
                />
              </g>
              <path d="M-12,8 L-21,21 L-10,18 Z" fill={rightColor} />
              <path d="M12,8 L21,21 L10,18 Z" fill={rightColor} />
              <path d="M0,-24 C10,-14 13,2 12,18 L-12,18 C-13,2 -10,-14 0,-24 Z" fill="#F8FAFC" stroke={rightColor} strokeWidth="2.2" />
              <path d="M0,-24 C5,-18 9,-11 10,-6 L-10,-6 C-9,-11 -5,-18 0,-24 Z" fill={rightColor} />
              <circle cx="0" cy="3" r="5" fill="#0F172A" stroke="#CBD5E1" strokeWidth="1.5" />
              <circle cx="1.2" cy="1.8" r="1.4" fill="#7DD3FC" />
              <text x="0" y="47" textAnchor="middle" fill="#FFFFFF" fontSize="11" fontWeight="900">
                {rightKm} km
              </text>
            </g>

            {/* Pad labels */}
            <text x="172" y="211" textAnchor="middle" fill="#F1F5F9" fontSize="11" fontWeight="800">
              {leftLabel}
            </text>
            <text x="428" y="211" textAnchor="middle" fill="#F1F5F9" fontSize="11" fontWeight="800">
              {rightLabel}
            </text>
          </svg>
        );
      })()}

      {/* 2. BALANCE SCALE BATTLE */}
      {mode === 'balance_scale' && (() => {
        const diff = rightScore - leftScore;
        const scaleRange = Math.max(40, (rightScore + leftScore) * 0.55);
        // Positive diff means right pan is heavier -> clockwise tilt (+deg)
        const tiltDeg = Math.max(-16, Math.min(16, (diff / scaleRange) * 16));
        const rad = (tiltDeg * Math.PI) / 180;
        const beamHalf = 158;
        const pivotX = 300;
        const pivotY = 78;
        const rightEndX = pivotX + beamHalf * Math.cos(rad);
        const rightEndY = pivotY + beamHalf * Math.sin(rad);
        const leftEndX = pivotX - beamHalf * Math.cos(rad);
        const leftEndY = pivotY - beamHalf * Math.sin(rad);
        const rightBlocks = Math.min(8, Math.max(0, Math.round(rightScore / 10)));
        const leftBlocks = Math.min(8, Math.max(0, Math.round(leftScore / 10)));

        const renderWeights = (count: number, color: string) => {
          const items = [];
          for (let i = 0; i < count; i++) {
            const col = i % 4;
            const row = Math.floor(i / 4);
            const bx = -33 + col * 18;
            const by = -15 - row * 15;
            items.push(
              <g key={i} transform={`translate(${bx}, ${by})`}>
                <rect x="0" y="0" width="15" height="13" rx="2.5" fill={color} stroke="#FFFFFF" strokeWidth="1" />
                <text x="7.5" y="9.5" textAnchor="middle" fill="#FFFFFF" fontSize="6.5" fontWeight="900">
                  10g
                </text>
              </g>
            );
          }
          return items;
        };

        return (
          <svg
            viewBox="0 0 600 220"
            className={`w-full block ${svgHeightClass}`}
            preserveAspectRatio="xMidYMid meet"
          >
            <rect width="600" height="220" fill={isDark ? '#121826' : '#F8FAFC'} />
            {/* Lab bench */}
            <rect x="0" y="190" width="600" height="30" fill={isDark ? '#1E293B' : '#E2E8F0'} />
            <line x1="0" y1="190" x2="600" y2="190" stroke={isDark ? '#334155' : '#CBD5E1'} strokeWidth="2" />

            {/* Central Brass Pillar */}
            <rect x="255" y="182" width="90" height="12" rx="4" fill="#B45309" />
            <rect x="293" y="72" width="14" height="114" rx="4" fill="#D97706" />
            {/* Degree Gauge Arc */}
            <path d="M276,94 A26,26 0 0,0 324,94" fill="none" stroke={isDark ? '#64748B' : '#94A3B8'} strokeWidth="2" />
            <line
              x1={pivotX}
              y1={pivotY}
              x2={pivotX + Math.sin(-rad) * 28}
              y2={pivotY + Math.cos(-rad) * 28}
              stroke="#DC2626"
              strokeWidth="2.5"
              strokeLinecap="round"
            />

            {/* Tilting Balance Beam */}
            <line
              x1={leftEndX}
              y1={leftEndY}
              x2={rightEndX}
              y2={rightEndY}
              stroke="#B45309"
              strokeWidth="7"
              strokeLinecap="round"
            />
            <circle cx={pivotX} cy={pivotY} r="9" fill="#F59E0B" stroke="#78350F" strokeWidth="2.5" />

            {/* Left Pan (Team B) */}
            <g transform={`translate(${leftEndX}, ${leftEndY})`}>
              <line x1="0" y1="0" x2="-36" y2="56" stroke="#94A3B8" strokeWidth="1.6" />
              <line x1="0" y1="0" x2="36" y2="56" stroke="#94A3B8" strokeWidth="1.6" />
              <g transform="translate(0, 56)">
                {renderWeights(leftBlocks, leftColor)}
                <path d="M-44,0 L44,0 L34,12 L-34,12 Z" fill={leftColor} stroke="#FFFFFF" strokeWidth="1.2" />
                <text x="0" y="25" textAnchor="middle" fill={isDark ? '#E2E8F0' : '#1E293B'} fontSize="11" fontWeight="900">
                  {leftLabel} ({leftScore}g)
                </text>
              </g>
            </g>

            {/* Right Pan (Team A) */}
            <g transform={`translate(${rightEndX}, ${rightEndY})`}>
              <line x1="0" y1="0" x2="-36" y2="56" stroke="#94A3B8" strokeWidth="1.6" />
              <line x1="0" y1="0" x2="36" y2="56" stroke="#94A3B8" strokeWidth="1.6" />
              <g transform="translate(0, 56)">
                {renderWeights(rightBlocks, rightColor)}
                <path d="M-44,0 L44,0 L34,12 L-34,12 Z" fill={rightColor} stroke="#FFFFFF" strokeWidth="1.2" />
                <text x="0" y="25" textAnchor="middle" fill={isDark ? '#E2E8F0' : '#1E293B'} fontSize="11" fontWeight="900">
                  {rightLabel} ({rightScore}g)
                </text>
              </g>
            </g>

            {/* Balance Status Readout */}
            <text x="300" y="26" textAnchor="middle" fill={isDark ? '#FCD34D' : '#92400E'} fontSize="12" fontWeight="900">
              {diff === 0
                ? 'توازن تام (0°)'
                : diff > 0
                ? `ترجيح نحو ${rightLabel} (+${diff}g)`
                : `ترجيح نحو ${leftLabel} (+${Math.abs(diff)}g)`}
            </text>
          </svg>
        );
      })()}

      {/* 3. ROWING BOAT RACE */}
      {mode === 'rowing_race' && (() => {
        // Boats move from right (start x=495) toward left finish line (x=72) — natural RTL progression!
        const rightBoatX = 485 - rightRatio * 365;
        const leftBoatX = 485 - leftRatio * 365;

        const renderBoat = (
          bx: number,
          by: number,
          color: string,
          label: string,
          scoreVal: number,
          crew: Array<'male' | 'female'>,
          surging: boolean
        ) => (
          <g
            style={{
              transform: `translate(${bx}px, ${by}px)`,
              transition: 'transform 520ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          >
            {/* Wake spray */}
            <path
              d={surging ? 'M54,10 Q74,4 94,12 M58,16 Q78,13 96,19' : 'M52,12 Q68,8 80,14'}
              fill="none"
              stroke="#E0F2FE"
              strokeWidth={surging ? '2.8' : '1.8'}
              strokeLinecap="round"
              opacity="0.85"
            />
            {/* Crew of 3 rowers (male or female!) */}
            {[-22, 0, 22].map((cx, i) => (
              <MiniCharacterSprite
                key={i}
                x={cx}
                y={-12}
                shirtColor={color}
                gender={crew[i] || 'male'}
                femaleVariant={i % 2 === 0 ? 'hijab' : 'ponytail'}
                facing="left"
                scale={0.84}
              />
            ))}
            {/* Hull */}
            <path d="M-54,6 L48,6 L38,18 L-38,18 Z" fill={color} stroke="#FFFFFF" strokeWidth="1.8" />
            {/* Animated Oars */}
            {[-20, 2, 24].map((ox, i) => (
              <line
                key={i}
                x1={ox}
                y1="6"
                x2={ox + 8}
                y2="24"
                stroke="#FEF3C7"
                strokeWidth="2.4"
                strokeLinecap="round"
                className="arena-oar"
                style={{ animationDelay: `${i * 0.12}s` }}
              />
            ))}
            {/* Team label floating beside */}
            <text x="0" y="-30" textAnchor="middle" fill="#FFFFFF" fontSize="10.5" fontWeight="900">
              {label} · {scoreVal}م
            </text>
          </g>
        );

        return (
          <svg
            viewBox="0 0 600 220"
            className={`w-full block ${svgHeightClass}`}
            preserveAspectRatio="xMidYMid meet"
          >
            <defs>
              <linearGradient id="river-water" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={isDark ? '#0B3B54' : '#0284C7'} />
                <stop offset="100%" stopColor={isDark ? '#082A3D' : '#0369A1'} />
              </linearGradient>
            </defs>
            <rect width="600" height="220" fill="url(#river-water)" />

            {/* Moving waves */}
            <g className="arena-wave" opacity="0.24">
              {[36, 98, 152, 198].map((wy) => (
                <path
                  key={wy}
                  d={`M-48,${wy} q12,-5 24,0 t24,0 t24,0 t24,0 t24,0 t24,0 t24,0 t24,0 t24,0 t24,0 t24,0 t24,0 t24,0 t24,0 t24,0 t24,0 t24,0 t24,0 t24,0 t24,0 t24,0 t24,0 t24,0 t24,0 t24,0 t24,0 t24,0 t24,0`}
                  fill="none"
                  stroke="#BAE6FD"
                  strokeWidth="2"
                />
              ))}
            </g>

            {/* Lane divider buoys */}
            <line x1="40" y1="114" x2="575" y2="114" stroke="#E0F2FE" strokeWidth="1.5" strokeDasharray="8 8" opacity="0.7" />

            {/* Finish Line on Left */}
            <line x1="68" y1="16" x2="68" y2="206" stroke="#FCD34D" strokeWidth="3" strokeDasharray="6 6" />
            <rect x="34" y="10" width="68" height="18" rx="9" fill="#F59E0B" />
            <text x="68" y="22.5" textAnchor="middle" fill="#1E293B" fontSize="9.5" fontWeight="900">
              خط النهاية
            </text>

            {/* Top Lane = Team A (Right) */}
            {renderBoat(rightBoatX, 74, rightColor, rightLabel, rightScore, rightGenders, activeSurge === 'right')}
            {/* Bottom Lane = Team B (Left) */}
            {renderBoat(leftBoatX, 168, leftColor, leftLabel, leftScore, leftGenders, activeSurge === 'left')}
          </svg>
        );
      })()}

      {/* 4. TOWER BUILDER */}
      {mode === 'tower_builder' && (() => {
        const maxFloors = 12;
        const rightFloors = Math.min(maxFloors, Math.max(0, Math.round(rightRatio * maxFloors)));
        const leftFloors = Math.min(maxFloors, Math.max(0, Math.round(leftRatio * maxFloors)));
        const floorH = 12;
        const baseY = 190;

        const renderTower = (
          cx: number,
          floors: number,
          color: string,
          label: string,
          surging: boolean,
          isWinner: boolean
        ) => {
          const blocks = [];
          for (let i = 0; i < floors; i++) {
            const fy = baseY - (i + 1) * floorH;
            blocks.push(
              <g key={i}>
                <rect
                  x={cx - 42}
                  y={fy}
                  width="84"
                  height={floorH - 1.5}
                  rx="2"
                  fill={color}
                  stroke="#FFFFFF"
                  strokeWidth="0.9"
                />
                {/* Lit windows */}
                {[-28, -10, 8, 26].map((wx) => (
                  <rect key={wx} x={cx + wx - 4} y={fy + 3} width="8" height="5" rx="1" fill="#FEF08A" opacity="0.9" />
                ))}
              </g>
            );
          }
          const topY = baseY - floors * floorH;
          return (
            <g>
              {/* Foundation */}
              <rect x={cx - 52} y={baseY} width="104" height="10" rx="3" fill={isDark ? '#334155' : '#64748B'} />
              {blocks}
              {/* Spire / Flag on top */}
              <line x1={cx} y1={topY} x2={cx} y2={topY - 18} stroke="#F8FAFC" strokeWidth="2.2" />
              <path
                d={`M${cx},${topY - 18} L${cx + 18},${topY - 13} L${cx},${topY - 8} Z`}
                fill={isWinner ? '#F59E0B' : color}
              />
              {surging && (
                <circle cx={cx} cy={topY - 6} r="14" fill="none" stroke="#FDE047" strokeWidth="2.5" opacity="0.85" />
              )}
              <text x={cx} y={topY - 24} textAnchor="middle" fill={isDark ? '#F1F5F9' : '#0F172A'} fontSize="11" fontWeight="900">
                {floors} طابق
              </text>
              <text x={cx} y="213" textAnchor="middle" fill={isDark ? '#E2E8F0' : '#1E293B'} fontSize="11" fontWeight="900">
                {label}
              </text>
            </g>
          );
        };

        return (
          <svg
            viewBox="0 0 600 220"
            className={`w-full block ${svgHeightClass}`}
            preserveAspectRatio="xMidYMid meet"
          >
            <defs>
              <linearGradient id="tower-sky" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={isDark ? '#12182D' : '#DBEAFE'} />
                <stop offset="100%" stopColor={isDark ? '#1E293B' : '#F8FAFC'} />
              </linearGradient>
            </defs>
            <rect width="600" height="220" fill="url(#tower-sky)" />
            {/* Target Cloud Height */}
            <line x1="36" y1="44" x2="564" y2="44" stroke={isDark ? '#94A3B8' : '#64748B'} strokeWidth="1.4" strokeDasharray="6 5" />
            <text x="300" y="34" textAnchor="middle" fill={isDark ? '#CBD5E1' : '#334155'} fontSize="10.5" fontWeight="900">
              هدف السحاب ({maxFloors} طابقاً)
            </text>

            {/* Ground */}
            <rect x="0" y="198" width="600" height="22" fill={isDark ? '#0F172A' : '#E2E8F0'} />

            {renderTower(178, leftFloors, leftColor, leftLabel, activeSurge === 'left', winner === 'left')}
            {renderTower(422, rightFloors, rightColor, rightLabel, activeSurge === 'right', winner === 'right')}
          </svg>
        );
      })()}

      {/* 5. CIRCUIT POWER RUSH */}
      {mode === 'circuit_rush' && (() => {
        const rightPct = Math.round(rightRatio * 100);
        const leftPct = Math.round(leftRatio * 100);

        const renderCircuitSide = (
          isRightSide: boolean,
          pct: number,
          color: string,
          label: string,
          surging: boolean
        ) => {
          const offsetX = isRightSide ? 316 : 24;
          const litBuildings = Math.round((pct / 100) * 5);
          return (
            <g transform={`translate(${offsetX}, 20)`}>
              {/* Panel */}
              <rect
                x="0"
                y="0"
                width="260"
                height="180"
                rx="14"
                fill={isDark ? '#111827' : '#0F172A'}
                stroke={surging ? '#FACC15' : color}
                strokeWidth={surging ? '2.8' : '1.6'}
              />
              {/* Battery Bank */}
              <rect x="14" y="64" width="38" height="66" rx="6" fill="#1E293B" stroke="#94A3B8" strokeWidth="1.6" />
              <rect x="26" y="58" width="14" height="6" rx="2" fill="#94A3B8" />
              <rect
                x="18"
                y={126 - Math.max(4, (pct / 100) * 58)}
                width="30"
                height={Math.max(4, (pct / 100) * 58)}
                rx="3"
                fill={color}
              />
              <text x="33" y="146" textAnchor="middle" fill="#F8FAFC" fontSize="10.5" fontWeight="900">
                {pct}%
              </text>

              {/* Wire with animated electron pulses */}
              <path d="M52,97 L106,97 L106,62 L134,62" fill="none" stroke="#475569" strokeWidth="4" strokeLinecap="round" />
              {pct > 0 && (
                <path
                  d="M52,97 L106,97 L106,62 L134,62"
                  fill="none"
                  stroke="#FDE047"
                  strokeWidth="3"
                  strokeLinecap="round"
                  className="arena-electron"
                />
              )}

              {/* Giant Filament Bulb */}
              <g transform="translate(154, 58)">
                {pct > 15 && (
                  <circle
                    cx="0"
                    cy="0"
                    r={16 + (pct / 100) * 14}
                    fill="#FDE047"
                    opacity={0.12 + (pct / 100) * 0.35}
                  />
                )}
                <circle
                  cx="0"
                  cy="0"
                  r="14"
                  fill={pct > 0 ? '#FEF08A' : '#334155'}
                  opacity={pct > 0 ? 0.35 + (pct / 100) * 0.65 : 1}
                  stroke="#FACC15"
                  strokeWidth="1.6"
                />
                <rect x="-6" y="13" width="12" height="7" rx="2" fill="#94A3B8" />
              </g>

              {/* Mini City Skyline lighting up */}
              {[
                { x: 112, w: 22, h: 42 },
                { x: 138, w: 24, h: 56 },
                { x: 166, w: 20, h: 36 },
                { x: 190, w: 26, h: 64 },
                { x: 220, w: 24, h: 48 },
              ].map((b, idx) => {
                const isLit = idx < litBuildings;
                return (
                  <g key={idx}>
                    <rect
                      x={b.x}
                      y={152 - b.h}
                      width={b.w}
                      height={b.h}
                      rx="2"
                      fill={isLit ? '#334155' : '#1E293B'}
                      stroke={isLit ? color : '#334155'}
                      strokeWidth="1"
                    />
                    {[0, 1, 2].map((row) =>
                      152 - b.h + 8 + row * 12 < 144 ? (
                        <g key={row}>
                          <rect
                            x={b.x + 4}
                            y={152 - b.h + 7 + row * 12}
                            width="5"
                            height="6"
                            rx="1"
                            fill={isLit ? '#FDE047' : '#0F172A'}
                          />
                          <rect
                            x={b.x + b.w - 9}
                            y={152 - b.h + 7 + row * 12}
                            width="5"
                            height="6"
                            rx="1"
                            fill={isLit ? '#FDE047' : '#0F172A'}
                          />
                        </g>
                      ) : null
                    )}
                  </g>
                );
              })}

              {/* Label */}
              <text x="130" y="170" textAnchor="middle" fill="#F8FAFC" fontSize="11" fontWeight="900">
                {label}
              </text>
            </g>
          );
        };

        return (
          <svg
            viewBox="0 0 600 220"
            className={`w-full block ${svgHeightClass}`}
            preserveAspectRatio="xMidYMid meet"
          >
            <rect width="600" height="220" fill={isDark ? '#0A0F1A' : '#1E293B'} />
            {renderCircuitSide(false, leftPct, leftColor, leftLabel, activeSurge === 'left')}
            {renderCircuitSide(true, rightPct, rightColor, rightLabel, activeSurge === 'right')}
          </svg>
        );
      })()}

      {/* 6. MOUNTAIN CLIMB */}
      {mode === 'mountain_climb' && (() => {
        // Right trail climbs from (520, 186) -> summit (316, 48)
        const rightCx = 520 - rightRatio * 204;
        const rightCy = 186 - rightRatio * 138;
        // Left trail climbs from (80, 186) -> summit (284, 48)
        const leftCx = 80 + leftRatio * 204;
        const leftCy = 186 - leftRatio * 138;
        const flagColor =
          winner === 'right' || (rightScore > leftScore && rightScore > 0)
            ? rightColor
            : winner === 'left' || (leftScore > rightScore && leftScore > 0)
            ? leftColor
            : '#94A3B8';

        return (
          <svg
            viewBox="0 0 600 220"
            className={`w-full block ${svgHeightClass}`}
            preserveAspectRatio="xMidYMid meet"
          >
            <defs>
              <linearGradient id="mtn-sky" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={isDark ? '#0F1B33' : '#BAE6FD'} />
                <stop offset="100%" stopColor={isDark ? '#1E293B' : '#F0F9FF'} />
              </linearGradient>
            </defs>
            <rect width="600" height="220" fill="url(#mtn-sky)" />

            {/* Mountain body */}
            <polygon points="40,206 300,36 560,206" fill={isDark ? '#334155' : '#64748B'} />
            <polygon points="300,36 392,206 560,206" fill={isDark ? '#263348' : '#475569'} />
            {/* Snow cap */}
            <polygon points="300,36 244,74 272,82 300,68 326,84 356,74" fill="#F8FAFC" />

            {/* Left & Right climbing trails */}
            <line x1="80" y1="194" x2="284" y2="54" stroke={leftColor} strokeWidth="2.6" strokeDasharray="5 5" opacity="0.85" />
            <line x1="520" y1="194" x2="316" y2="54" stroke={rightColor} strokeWidth="2.6" strokeDasharray="5 5" opacity="0.85" />

            {/* Summit Flagpole */}
            <line x1="300" y1="36" x2="300" y2="12" stroke={isDark ? '#F8FAFC' : '#1E293B'} strokeWidth="2.5" />
            <path d="M300,12 L324,18 L300,24 Z" fill={flagColor} />

            {/* Left Climber (Team B) */}
            <g
              style={{
                transform: `translate(${leftCx}px, ${leftCy}px)`,
                transition: 'transform 520ms cubic-bezier(0.16, 1, 0.3, 1)',
              }}
            >
              <g className="arena-climber">
                <MiniCharacterSprite
                  x={0}
                  y={-6}
                  shirtColor={leftColor}
                  gender={leftGenders[0] || 'male'}
                  femaleVariant="hijab"
                  facing="right"
                  scale={1}
                />
              </g>
            </g>

            {/* Right Climber (Team A) */}
            <g
              style={{
                transform: `translate(${rightCx}px, ${rightCy}px)`,
                transition: 'transform 520ms cubic-bezier(0.16, 1, 0.3, 1)',
              }}
            >
              <g className="arena-climber">
                <MiniCharacterSprite
                  x={0}
                  y={-6}
                  shirtColor={rightColor}
                  gender={rightGenders[0] || 'male'}
                  femaleVariant="hijab"
                  facing="left"
                  scale={1}
                />
              </g>
            </g>

            {/* Ground strip & labels */}
            <rect x="0" y="198" width="600" height="22" fill={isDark ? '#14532D' : '#15803D'} />
            <text x="120" y="213" textAnchor="middle" fill="#FFFFFF" fontSize="11" fontWeight="900">
              {leftLabel} ({Math.round(leftRatio * 1000)}م)
            </text>
            <text x="480" y="213" textAnchor="middle" fill="#FFFFFF" fontSize="11" fontWeight="900">
              {rightLabel} ({Math.round(rightRatio * 1000)}م)
            </text>
          </svg>
        );
      })()}

      {/* 7. PENALTY SHOOTOUT */}
      {mode === 'penalty_shootout' && (() => {
        const rightGoals =
          typeof rightCorrect === 'number' && rightCorrect > 0
            ? rightCorrect
            : Math.round(rightScore / 10);
        const leftGoals =
          typeof leftCorrect === 'number' && leftCorrect > 0
            ? leftCorrect
            : Math.round(leftScore / 10);
        const shotKey = `${surgeNonce}-${replayNonce}`;
        const kickingRightToLeft = activeSurge === 'right';
        const kickingLeftToRight = activeSurge === 'left';

        return (
          <svg
            viewBox="0 0 600 220"
            className={`w-full block ${svgHeightClass} cursor-pointer`}
            preserveAspectRatio="xMidYMid meet"
            onClick={triggerPenaltyReplay}
            role="img"
            aria-label="ملعب ركلات الترجيح الفيزيائية"
          >
            {/* Stadium Pitch Stripes */}
            <rect width="600" height="220" fill={isDark ? '#14532D' : '#16A34A'} />
            {[0, 120, 240, 360, 480].map((px) => (
              <rect key={px} x={px} y="0" width="60" height="220" fill={isDark ? '#166534' : '#22C55E'} opacity="0.45" />
            ))}

            {/* Pitch Lines, Penalty Boxes & Center Circle */}
            <rect x="60" y="46" width="480" height="142" fill="none" stroke="#FFFFFF" strokeWidth="1.5" opacity="0.35" />
            <rect x="60" y="70" width="66" height="94" fill="none" stroke="#FFFFFF" strokeWidth="1.5" opacity="0.42" />
            <rect x="474" y="70" width="66" height="94" fill="none" stroke="#FFFFFF" strokeWidth="1.5" opacity="0.42" />
            <line x1="300" y1="46" x2="300" y2="188" stroke="#FFFFFF" strokeWidth="2" opacity="0.58" />
            <circle cx="300" cy="128" r="30" fill="none" stroke="#FFFFFF" strokeWidth="2" opacity="0.58" />
            <circle cx="300" cy="134" r="3.2" fill="#FFFFFF" opacity="0.8" />

            {/* === BACK LAYER OF LEFT GOAL (behind the ball so ball enters INSIDE the net!) === */}
            <g transform="translate(60, 113)">
              <g
                key={`left-net-${shotKey}`}
                style={
                  kickingRightToLeft
                    ? { animation: 'penalty-net-bulge-left 1.55s ease-out forwards' }
                    : undefined
                }
              >
                {/* Net interior pocket */}
                <path
                  d="M0,-47 L-42,-43 L-42,43 L0,47 Z"
                  fill="rgba(255,255,255,0.16)"
                  stroke="rgba(255,255,255,0.55)"
                  strokeWidth="1.6"
                />
                {/* Golden goal glow inside net */}
                <path
                  d="M-2,-45 L-40,-41 L-40,41 L-2,45 Z"
                  fill="#FACC15"
                  opacity="0"
                  style={
                    kickingRightToLeft
                      ? { animation: 'penalty-net-glow 1.55s ease-out forwards' }
                      : undefined
                  }
                />
                {/* Horizontal & vertical net mesh */}
                {[-32, -16, 0, 16, 32].map((ny) => (
                  <line key={`lh-${ny}`} x1="-42" y1={ny} x2="0" y2={ny} stroke="#FFFFFF" strokeWidth="0.85" opacity="0.5" />
                ))}
                {[-32, -21, -10].map((nx) => (
                  <line key={`lv-${nx}`} x1={nx} y1="-44" x2={nx} y2="44" stroke="#FFFFFF" strokeWidth="0.85" opacity="0.45" />
                ))}
              </g>
            </g>

            {/* === BACK LAYER OF RIGHT GOAL (behind the ball so ball enters INSIDE the net!) === */}
            <g transform="translate(540, 113)">
              <g
                key={`right-net-${shotKey}`}
                style={
                  kickingLeftToRight
                    ? { animation: 'penalty-net-bulge-right 1.55s ease-out forwards' }
                    : undefined
                }
              >
                {/* Net interior pocket */}
                <path
                  d="M0,-47 L42,-43 L42,43 L0,47 Z"
                  fill="rgba(255,255,255,0.16)"
                  stroke="rgba(255,255,255,0.55)"
                  strokeWidth="1.6"
                />
                {/* Golden goal glow inside net */}
                <path
                  d="M2,-45 L40,-41 L40,41 L2,45 Z"
                  fill="#FACC15"
                  opacity="0"
                  style={
                    kickingLeftToRight
                      ? { animation: 'penalty-net-glow 1.55s ease-out forwards' }
                      : undefined
                  }
                />
                {/* Horizontal & vertical net mesh */}
                {[-32, -16, 0, 16, 32].map((ny) => (
                  <line key={`rh-${ny}`} x1="0" y1={ny} x2="42" y2={ny} stroke="#FFFFFF" strokeWidth="0.85" opacity="0.5" />
                ))}
                {[10, 21, 32].map((nx) => (
                  <line key={`rv-${nx}`} x1={nx} y1="-44" x2={nx} y2="44" stroke="#FFFFFF" strokeWidth="0.85" opacity="0.45" />
                ))}
              </g>
            </g>

            {/* Left Goalkeeper (Team B - dives when Team A shoots left) */}
            <PenaltyPlayerSprite
              key={`lgk-${shotKey}`}
              x={78}
              y={114}
              shirtColor={leftColor}
              gender={leftGenders[1] || leftGenders[0] || 'male'}
              femaleVariant="ponytail"
              facing="right"
              role="goalkeeper"
              isDiving={kickingRightToLeft}
              scale={0.96}
            />

            {/* Right Goalkeeper (Team A - dives when Team B shoots right) */}
            <PenaltyPlayerSprite
              key={`rgk-${shotKey}`}
              x={522}
              y={114}
              shirtColor={rightColor}
              gender={rightGenders[1] || rightGenders[0] || 'male'}
              femaleVariant="ponytail"
              facing="left"
              role="goalkeeper"
              isDiving={kickingLeftToRight}
              scale={0.96}
            />

            {/* Left Striker (Team B - runs up & kicks right toward Right Goal) */}
            <PenaltyPlayerSprite
              key={`lstriker-${shotKey}`}
              x={226}
              y={113}
              shirtColor={leftColor}
              gender={leftGenders[0] || 'male'}
              femaleVariant="hijab"
              facing="right"
              role="striker"
              isKicking={kickingLeftToRight}
              scale={1.05}
            />

            {/* Right Striker (Team A - runs up & kicks left toward Left Goal) */}
            <PenaltyPlayerSprite
              key={`rstriker-${shotKey}`}
              x={374}
              y={113}
              shirtColor={rightColor}
              gender={rightGenders[0] || 'male'}
              femaleVariant="hijab"
              facing="left"
              role="striker"
              isKicking={kickingRightToLeft}
              scale={1.05}
            />

            {/* Curved Shot Motion Trail */}
            {kickingRightToLeft && (
              <path
                key={`trail-l-${shotKey}`}
                d="M 300 134 Q 168 78 36 116"
                fill="none"
                stroke="#FEF08A"
                strokeWidth="4"
                strokeLinecap="round"
                strokeDasharray="160 180"
                style={{ animation: 'penalty-trail-flash 1.55s ease-out forwards' }}
              />
            )}
            {kickingLeftToRight && (
              <path
                key={`trail-r-${shotKey}`}
                d="M 300 134 Q 432 78 564 116"
                fill="none"
                stroke="#FEF08A"
                strokeWidth="4"
                strokeLinecap="round"
                strokeDasharray="160 180"
                style={{ animation: 'penalty-trail-flash 1.55s ease-out forwards' }}
              />
            )}

            {/* Kick Impact Starburst right at ball contact (300, 134) */}
            {(kickingRightToLeft || kickingLeftToRight) && (
              <g transform="translate(300, 134)">
                <g
                  key={`impact-${shotKey}`}
                  style={{ animation: 'penalty-kick-impact 1.55s ease-out forwards' }}
                >
                  <circle cx="0" cy="0" r="13" fill="none" stroke="#FEF08A" strokeWidth="2.4" />
                  {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
                    <line
                      key={deg}
                      x1="0"
                      y1="-10"
                      x2="0"
                      y2="-19"
                      stroke="#FFFFFF"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      transform={`rotate(${deg})`}
                    />
                  ))}
                </g>
              </g>
            )}

            {/* Ball Ground Shadow (tracks ball across the pitch!) */}
            <g transform="translate(300, 143)">
              <ellipse
                key={`ball-shadow-${shotKey}`}
                cx="0"
                cy="0"
                rx="8.5"
                ry="2.8"
                fill="rgba(0,0,0,0.34)"
                style={
                  kickingRightToLeft
                    ? { animation: 'penalty-ball-shadow-left 1.55s cubic-bezier(0.22, 1, 0.36, 1) forwards' }
                    : kickingLeftToRight
                    ? { animation: 'penalty-ball-shadow-right 1.55s cubic-bezier(0.22, 1, 0.36, 1) forwards' }
                    : undefined
                }
              />
            </g>

            {/* Soccer Ball (outer static anchor avoids CSS/SVG transform override!) */}
            <g transform="translate(300, 134)">
              <g
                key={`ball-flight-${shotKey}`}
                style={
                  kickingRightToLeft
                    ? { animation: 'penalty-ball-flight-left 1.55s cubic-bezier(0.22, 1, 0.36, 1) forwards' }
                    : kickingLeftToRight
                    ? { animation: 'penalty-ball-flight-right 1.55s cubic-bezier(0.22, 1, 0.36, 1) forwards' }
                    : undefined
                }
              >
                <g
                  style={
                    kickingRightToLeft
                      ? { animation: 'penalty-ball-spin-left 1.55s ease-out forwards' }
                      : kickingLeftToRight
                      ? { animation: 'penalty-ball-spin-right 1.55s ease-out forwards' }
                      : undefined
                  }
                >
                  <circle cx="0" cy="0" r="9" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1.5" />
                  <polygon points="0,-4.2 4,-1.3 2.5,3.4 -2.5,3.4 -4,-1.3" fill="#0F172A" />
                  <line x1="0" y1="-4.2" x2="0" y2="-8.6" stroke="#0F172A" strokeWidth="1" />
                  <line x1="4" y1="-1.3" x2="8.2" y2="-2.8" stroke="#0F172A" strokeWidth="1" />
                  <line x1="-4" y1="-1.3" x2="-8.2" y2="-2.8" stroke="#0F172A" strokeWidth="1" />
                  <line x1="2.5" y1="3.4" x2="5.4" y2="7.2" stroke="#0F172A" strokeWidth="1" />
                  <line x1="-2.5" y1="3.4" x2="-5.4" y2="7.2" stroke="#0F172A" strokeWidth="1" />
                </g>
              </g>
            </g>

            {/* === FRONT GOALPOSTS (in front of the ball so ball clearly passes INSIDE the net!) === */}
            {/* Left Goal front posts & top/bottom crossbar */}
            <path d="M18,70 L60,66 L60,160 L18,156" fill="none" stroke="#FFFFFF" strokeWidth="3.2" strokeLinejoin="round" />
            <line x1="60" y1="66" x2="60" y2="160" stroke="#FFFFFF" strokeWidth="3.6" />
            {/* Right Goal front posts & top/bottom crossbar */}
            <path d="M582,70 L540,66 L540,160 L582,156" fill="none" stroke="#FFFFFF" strokeWidth="3.2" strokeLinejoin="round" />
            <line x1="540" y1="66" x2="540" y2="160" stroke="#FFFFFF" strokeWidth="3.6" />

            {/* Floating "هدف!" Celebration Burst over the Scored Goal */}
            {kickingRightToLeft && (
              <g transform="translate(52, 56)">
                <g
                  key={`goal-badge-l-${shotKey}`}
                  style={{ animation: 'penalty-goal-flash 1.55s ease-out forwards' }}
                >
                  <rect x="-26" y="-11" width="52" height="20" rx="10" fill="#FACC15" stroke="#FFFFFF" strokeWidth="1.5" />
                  <text x="0" y="3" textAnchor="middle" fill="#0F172A" fontSize="11" fontWeight="900">
                    هدف! ⚽
                  </text>
                </g>
              </g>
            )}
            {kickingLeftToRight && (
              <g transform="translate(548, 56)">
                <g
                  key={`goal-badge-r-${shotKey}`}
                  style={{ animation: 'penalty-goal-flash 1.55s ease-out forwards' }}
                >
                  <rect x="-26" y="-11" width="52" height="20" rx="10" fill="#FACC15" stroke="#FFFFFF" strokeWidth="1.5" />
                  <text x="0" y="3" textAnchor="middle" fill="#0F172A" fontSize="11" fontWeight="900">
                    هدف! ⚽
                  </text>
                </g>
              </g>
            )}

            {/* Scoreboard strip */}
            <rect x="130" y="10" width="340" height="32" rx="16" fill="rgba(15, 23, 42, 0.88)" />
            <text x="196" y="30" textAnchor="middle" fill="#FFFFFF" fontSize="11.5" fontWeight="900">
              {leftLabel}
            </text>
            <rect x="262" y="15" width="76" height="22" rx="11" fill="#FACC15" />
            <text x="282" y="30" textAnchor="middle" fill="#0F172A" fontSize="12.5" fontWeight="900" direction="ltr">
              {leftGoals}
            </text>
            <text x="300" y="30" textAnchor="middle" fill="#0F172A" fontSize="12.5" fontWeight="900">
              -
            </text>
            <text x="318" y="30" textAnchor="middle" fill="#0F172A" fontSize="12.5" fontWeight="900" direction="ltr">
              {rightGoals}
            </text>
            <text x="404" y="30" textAnchor="middle" fill="#FFFFFF" fontSize="11.5" fontWeight="900">
              {rightLabel}
            </text>

            {/* Bottom Goal indicators */}
            <text x="150" y="206" textAnchor="middle" fill="#F0FDF4" fontSize="11" fontWeight="800">
              {leftGoals} هدف ({leftScore} نقطة)
            </text>
            <text x="450" y="206" textAnchor="middle" fill="#F0FDF4" fontSize="11" fontWeight="800">
              {rightGoals} هدف ({rightScore} نقطة)
            </text>
          </svg>
        );
      })()}
    </div>
  );
};
