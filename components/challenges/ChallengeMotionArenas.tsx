import React, { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Flame, Users } from 'lucide-react';
export { playTorchFxSound, playTugSound } from '../../utils/soundEffects';

// ============================================================================
// 1. ILLUSTRATED TUG-OF-WAR VISUAL ARENA (WITH ANIMATED PULLING CHARACTERS)
// ============================================================================

export interface TugOfWarVisualStageProps {
  /** Normalized shift in [-1, 1]. Positive shifts RIGHT (Team A/Right wins); negative shifts LEFT (Team B/Left wins). */
  normalizedShift: number;
  rightTeamLabel: string;
  leftTeamLabel: string;
  rightColor?: string;
  rightLightColor?: string;
  leftColor?: string;
  leftLightColor?: string;
  /** Increment to trigger reactive heave, dust puffs, and spark burst */
  pullNonce?: number;
  lastPullSide?: 'right' | 'left' | null;
  isPowerPull?: boolean;
  calloutText?: string;
  winnerSide?: 'right' | 'left' | null;
  winThreshold?: number;
  compact?: boolean;
  /** Optional per-character genders for the 3 pullers on each side */
  rightGenders?: Array<'male' | 'female'>;
  leftGenders?: Array<'male' | 'female'>;
}

/**
 * Derives a 3-character gender lineup ['male' | 'female', ...] for a Tug-of-War team
 * from either an explicit forced gender (e.g. gender_battle mode) or actual member counts.
 */
export function derivePullerGenders(
  maleCount: number,
  femaleCount: number,
  forcedGender?: 'male' | 'female' | null
): Array<'male' | 'female'> {
  if (forcedGender === 'female') return ['female', 'female', 'female'];
  if (forcedGender === 'male') return ['male', 'male', 'male'];
  const total = maleCount + femaleCount;
  if (total <= 0) return ['male', 'male', 'male'];
  if (femaleCount === total) return ['female', 'female', 'female'];
  if (maleCount === total) return ['male', 'male', 'male'];
  const femaleSlots = Math.max(1, Math.min(2, Math.round((femaleCount / total) * 3)));
  if (femaleSlots === 2) return ['female', 'male', 'female'];
  return ['male', 'female', 'male'];
}

interface PullerConfig {
  offsetX: number;
  skin: string;
  hair: string;
  heightScale: number;
  delayMs: number;
  jerseyNum: string;
  femaleStyle: 'hijab' | 'ponytail';
}

const LEFT_PULLERS: PullerConfig[] = [
  { offsetX: 162, skin: '#F4C7A1', hair: '#27272A', heightScale: 1.0, delayMs: 0, jerseyNum: '1', femaleStyle: 'hijab' },
  { offsetX: 218, skin: '#DFAC84', hair: '#451A03', heightScale: 0.96, delayMs: 140, jerseyNum: '2', femaleStyle: 'ponytail' },
  { offsetX: 274, skin: '#F7D5B8', hair: '#1E293B', heightScale: 1.03, delayMs: 260, jerseyNum: '3', femaleStyle: 'hijab' },
];

const RIGHT_PULLERS: PullerConfig[] = [
  { offsetX: 566, skin: '#DFAC84', hair: '#1E293B', heightScale: 1.03, delayMs: 60, jerseyNum: '1', femaleStyle: 'hijab' },
  { offsetX: 622, skin: '#F7D5B8', hair: '#451A03', heightScale: 0.96, delayMs: 180, jerseyNum: '2', femaleStyle: 'ponytail' },
  { offsetX: 678, skin: '#F4C7A1', hair: '#27272A', heightScale: 1.0, delayMs: 300, jerseyNum: '3', femaleStyle: 'hijab' },
];

const TugPullerFigure: React.FC<{
  side: 'left' | 'right';
  cfg: PullerConfig;
  gender: 'male' | 'female';
  shirtColor: string;
  accentColor: string;
  isSurging: boolean;
  isStumbling: boolean;
  isCelebrating: boolean;
  isStraining: boolean;
}> = ({
  side,
  cfg,
  gender,
  shirtColor,
  accentColor,
  isSurging,
  isStumbling,
  isCelebrating,
  isStraining,
}) => {
  // Base coordinates assume a puller on the LEFT side facing RIGHT (pulling toward -X, leaning back to -X).
  // For the RIGHT side, we mirror horizontally around x=0 using scale(-1, 1)!
  const mirrorX = side === 'right' ? -1 : 1;
  const isFemale = gender === 'female';
  const animClass = isCelebrating
    ? 'tug-celebrate'
    : isSurging
    ? side === 'right'
      ? 'tug-surge-right'
      : 'tug-surge-left'
    : side === 'right'
    ? 'tug-heave-right'
    : 'tug-heave-left';

  const stumbleTilt = isStumbling ? (side === 'right' ? -7 : 7) : 0;

  return (
    <g transform={`translate(${cfg.offsetX}, 136)`}>
      {/* Ground Contact Shadow */}
      <ellipse cx="0" cy="4" rx="22" ry="5" fill="rgba(15, 23, 42, 0.16)" />

      {/* Animated Character Body */}
      <g
        className={animClass}
        style={{
          animationDelay: isSurging ? '0ms' : `${cfg.delayMs}ms`,
        }}
      >
        <g transform={`scale(${mirrorX * cfg.heightScale}, ${cfg.heightScale}) rotate(${stumbleTilt})`}>
          {/* Back Leg (braced back) */}
          <path
            d="M -6 -24 L -18 -4 L -24 -2"
            stroke={isFemale ? '#1E293B' : '#1E293B'}
            strokeWidth={isFemale ? '6.4' : '7'}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
          {/* Back Sneaker */}
          <path
            d="M -26 -2 L -14 -2"
            stroke="#FFFFFF"
            strokeWidth="5"
            strokeLinecap="round"
          />
          <path
            d="M -25 -3 L -16 -3"
            stroke={shirtColor}
            strokeWidth="3"
            strokeLinecap="round"
          />

          {/* Front Leg (planted forward against turf) */}
          <path
            d="M 2 -24 L 15 -4 L 22 -2"
            stroke={isFemale ? '#334155' : '#334155'}
            strokeWidth={isFemale ? '6.8' : '7.5'}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
          {/* Front Sneaker */}
          <path
            d="M 14 -2 L 26 -2"
            stroke="#FFFFFF"
            strokeWidth="5"
            strokeLinecap="round"
          />
          <path
            d="M 15 -3 L 24 -3"
            stroke={shirtColor}
            strokeWidth="3"
            strokeLinecap="round"
          />

          {/* Lower Garment: Athletic Shorts (male) vs Modest Flared Sport Tunic/Skirt (female) */}
          {isFemale ? (
            <path
              d="M -13 -31 L 10 -31 L 15 -16 L -17 -16 Z"
              fill={shirtColor}
              stroke="#FFFFFF"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
          ) : (
            <path d="M -11 -30 L 9 -30 L 11 -20 L -11 -20 Z" fill="#1E293B" />
          )}

          {/* Back Arm (behind torso, gripping rope or cheering) */}
          {isCelebrating ? (
            <path
              d="M -8 -54 L -22 -74"
              stroke={isFemale && cfg.femaleStyle === 'hijab' ? accentColor : cfg.skin}
              strokeWidth="6"
              strokeLinecap="round"
            />
          ) : (
            <path
              d="M -6 -52 L 10 -44 L 22 -49"
              stroke={isFemale && cfg.femaleStyle === 'hijab' ? accentColor : cfg.skin}
              strokeWidth="5.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          )}

          {/* Leaned-Back Jersey Torso */}
          <path
            d={
              isFemale
                ? 'M -16 -58 C -14 -64, -2 -64, 4 -56 L 10 -29 L -13 -29 Z'
                : 'M -17 -58 C -15 -64, -2 -64, 4 -56 L 9 -29 L -11 -29 Z'
            }
            fill={shirtColor}
            stroke="#FFFFFF"
            strokeWidth="1.5"
          />
          {/* Diagonal Sport Stripe */}
          <path d="M -14 -53 L 5 -43 L 7 -37 L -13 -47 Z" fill={accentColor} opacity="0.55" />

          {/* Head (Male short hair + headband OR Female sport hijab / flowing ponytail + ribbon) */}
          <g transform="translate(-10, -72)">
            {isFemale ? (
              cfg.femaleStyle === 'hijab' ? (
                <>
                  {/* Sport Hijab Back Drape & Shoulder Wrap */}
                  <path
                    d="M -14 -2 C -16 -14, -4 -17, 6 -13 C 12 -10, 13 -3, 11 4 C 10 11, 4 14, -4 15 C -12 16, -16 10, -14 -2 Z"
                    fill={shirtColor}
                    stroke="#FFFFFF"
                    strokeWidth="1.4"
                  />
                  {/* Hijab Flowing Tail Behind */}
                  <path
                    d="M -12 3 C -20 9, -20 18, -12 20 C -6 17, -6 10, -8 6 Z"
                    fill={accentColor}
                    stroke={shirtColor}
                    strokeWidth="1.2"
                  />
                  {/* Face opening */}
                  <circle cx="3" cy="1" r="9.6" fill={cfg.skin} />
                  {/* Inner soft white under-scarf rim */}
                  <path
                    d="M -4 -7 C -8 -2, -7 6, -1 10"
                    stroke="#FFFFFF"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    fill="none"
                  />
                  {/* Eye with subtle eyelash */}
                  <circle cx="6.8" cy="0" r="1.5" fill="#0F172A" />
                  <path d="M 5.6 -1.8 L 8.2 -1.2" stroke="#0F172A" strokeWidth="1.1" strokeLinecap="round" />
                  {/* Rosy cheek accent */}
                  <circle cx="4.8" cy="3.6" r="1.8" fill="#FDA4AF" opacity="0.55" />
                </>
              ) : (
                <>
                  {/* Long Flowing Ponytail Behind Head */}
                  <path
                    d="M -10 -3 C -22 -4, -27 7, -23 17 C -19 15, -16 9, -11 7 Z"
                    fill={cfg.hair}
                  />
                  {/* Ribbon / Scrunchie tying ponytail */}
                  <circle cx="-11.5" cy="-1" r="3.4" fill={accentColor} stroke="#FFFFFF" strokeWidth="1" />
                  <path d="M -13 1 L -18 5" stroke={shirtColor} strokeWidth="2.2" strokeLinecap="round" />
                  {/* Hair Top & Side Bangs */}
                  <circle cx="0" cy="-2" r="12.5" fill={cfg.hair} />
                  {/* Face */}
                  <circle cx="2" cy="1.2" r="10.6" fill={cfg.skin} />
                  {/* Hair Bangs Sweep */}
                  <path
                    d="M -9 -5 Q 2 -11 11 -4 Q 4 -6 -6 -1 Z"
                    fill={cfg.hair}
                  />
                  {/* Sporty Ribbon Headband */}
                  <path
                    d="M -9 -5 Q 1 -10 10 -4"
                    stroke={accentColor}
                    strokeWidth="3.2"
                    strokeLinecap="round"
                    fill="none"
                  />
                  {/* Eye with eyelash */}
                  <circle cx="6.8" cy="0.2" r="1.5" fill="#0F172A" />
                  <path d="M 5.6 -1.6 L 8.2 -1.0" stroke="#0F172A" strokeWidth="1.1" strokeLinecap="round" />
                  {/* Rosy cheek accent */}
                  <circle cx="4.8" cy="3.8" r="1.8" fill="#FDA4AF" opacity="0.55" />
                </>
              )
            ) : (
              <>
                {/* Male Hair Back/Top */}
                <circle cx="0" cy="-2" r="12.5" fill={cfg.hair} />
                {/* Face */}
                <circle cx="1.5" cy="1" r="11" fill={cfg.skin} />
                {/* Athletic Headband */}
                <path
                  d="M -9 -4 Q 1 -8 11 -3"
                  stroke={shirtColor}
                  strokeWidth="4"
                  strokeLinecap="round"
                  fill="none"
                />
                {/* Focused Eye facing center */}
                <circle cx="6.5" cy="0" r="1.6" fill="#0F172A" />
              </>
            )}

            {/* Determined / Cheering Mouth */}
            {isCelebrating ? (
              <path
                d="M 3 5 Q 7 9 10 5"
                stroke="#7F1D1D"
                strokeWidth="1.8"
                strokeLinecap="round"
                fill="none"
              />
            ) : (
              <line
                x1="4"
                y1="5.5"
                x2="9"
                y2="5"
                stroke="#7F1D1D"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            )}
          </g>

          {/* Front Arm (reaching forward onto rope at y = -48, i.e. 136 - 48 = 88) */}
          {isCelebrating ? (
            <path
              d="M 2 -53 L 18 -76"
              stroke={isFemale && cfg.femaleStyle === 'hijab' ? shirtColor : cfg.skin}
              strokeWidth="6.5"
              strokeLinecap="round"
            />
          ) : (
            <>
              <path
                d="M -4 -52 L 10 -43 L 26 -48"
                stroke={isFemale && cfg.femaleStyle === 'hijab' ? shirtColor : cfg.skin}
                strokeWidth="6.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
              {/* Gripping Hand / Wristband on the rope */}
              <circle cx="26" cy="-48" r="4.5" fill={cfg.skin} stroke="#1E293B" strokeWidth="1" />
              <circle cx="21" cy="-48" r="4" fill={cfg.skin} stroke="#1E293B" strokeWidth="1" />
            </>
          )}

          {/* Strain Sweat Drop when actively pulling */}
          {isStraining && !isCelebrating && (
            <path
              d="M -24 -76 C -26 -72, -22 -70, -24 -67"
              stroke="#38BDF8"
              strokeWidth="2.4"
              strokeLinecap="round"
              fill="none"
            />
          )}
        </g>
      </g>
    </g>
  );
};

export const TugOfWarVisualStage: React.FC<TugOfWarVisualStageProps> = ({
  normalizedShift,
  rightTeamLabel,
  leftTeamLabel,
  rightColor = '#3949AB',
  rightLightColor = '#8FA4FF',
  leftColor = '#00695C',
  leftLightColor = '#4FD8B9',
  pullNonce = 0,
  lastPullSide = null,
  isPowerPull = false,
  calloutText,
  winnerSide = null,
  winThreshold,
  compact = false,
  rightGenders,
  leftGenders,
}) => {
  const [burstKey, setBurstKey] = useState<number>(0);
  const [showBurst, setShowBurst] = useState<boolean>(false);

  useEffect(() => {
    if (pullNonce <= 0) return;
    setBurstKey(pullNonce);
    setShowBurst(true);
    const t = setTimeout(() => setShowBurst(false), 1150);
    return () => clearTimeout(t);
  }, [pullNonce]);

  const clampedShift = Math.max(-1, Math.min(1, normalizedShift));
  const translatePx = clampedShift * 115;

  const isRightSurging = showBurst && lastPullSide === 'right';
  const isLeftSurging = showBurst && lastPullSide === 'left';

  return (
    <div
      key={isPowerPull && showBurst ? `shake-${burstKey}` : 'steady'}
      className={`relative w-full rounded-2xl bg-gradient-to-b from-[#F4F7FC] via-[#EEF3FA] to-[#E4ECF7] dark:from-[#121926] dark:via-[#111722] dark:to-[#0C111A] border border-[#D8DFEC] dark:border-[#283347] overflow-hidden ${
        isPowerPull && showBurst ? 'tug-arena-shake' : ''
      }`}
      dir="ltr"
    >
      {/* Floating Callout Pill on Pull Event */}
      {showBurst && (calloutText || isPowerPull) && (
        <div
          key={`callout-${burstKey}`}
          className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 z-20 tug-callout-rise"
          dir="rtl"
        >
          <span
            className={`px-3 py-1 rounded-full text-[11px] sm:text-xs font-black shadow-md text-white whitespace-nowrap ${
              isPowerPull
                ? 'bg-[#D97706]'
                : lastPullSide === 'right'
                ? 'bg-[#3949AB]'
                : 'bg-[#00695C]'
            }`}
          >
            {calloutText || (isPowerPull ? 'سحبة خارقة ×2!' : 'شدّ قوي!')}
          </span>
        </div>
      )}

      <svg
        viewBox="0 0 840 164"
        className={`w-full ${compact ? 'h-[72px] sm:h-24' : 'h-24 sm:h-34'} select-none block`}
        role="img"
        aria-label={`ساحة شد الحبل بين ${rightTeamLabel} و${leftTeamLabel}`}
      >
        <defs>
          <linearGradient id="tugGroundGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#94A3B8" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#64748B" stopOpacity="0.34" />
          </linearGradient>
          <linearGradient id="tugRopeGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#F59E0B" />
            <stop offset="55%" stopColor="#B45309" />
            <stop offset="100%" stopColor="#78350F" />
          </linearGradient>
        </defs>

        {/* Subtle Stadium Horizon Arch */}
        <path
          d="M 0 138 Q 420 126 840 138 L 840 164 L 0 164 Z"
          fill="url(#tugGroundGrad)"
        />
        <line
          x1="0"
          y1="138"
          x2="840"
          y2="138"
          stroke="currentColor"
          className="text-slate-300 dark:text-slate-700"
          strokeWidth="1.5"
        />

        {/* Left Team Win Zone */}
        <rect
          x="10"
          y="16"
          width="112"
          height="122"
          rx="14"
          fill={leftColor}
          fillOpacity="0.11"
        />
        <line
          x1="122"
          y1="16"
          x2="122"
          y2="138"
          stroke={leftColor}
          strokeWidth="2.5"
          strokeDasharray="6 4"
        />
        {/* Left Goal Flag */}
        <line x1="28" y1="22" x2="28" y2="54" stroke={leftColor} strokeWidth="2.5" strokeLinecap="round" />
        <polygon points="28,23 50,29 28,36" fill={leftColor} opacity="0.88" />

        {/* Right Team Win Zone */}
        <rect
          x="718"
          y="16"
          width="112"
          height="122"
          rx="14"
          fill={rightColor}
          fillOpacity="0.12"
        />
        <line
          x1="718"
          y1="16"
          x2="718"
          y2="138"
          stroke={rightColor}
          strokeWidth="2.5"
          strokeDasharray="6 4"
        />
        {/* Right Goal Flag */}
        <line x1="812" y1="22" x2="812" y2="54" stroke={rightColor} strokeWidth="2.5" strokeLinecap="round" />
        <polygon points="812,23 790,29 812,36" fill={rightColor} opacity="0.88" />

        {/* Center Danger Line & Pit Marker */}
        <ellipse cx="420" cy="142" rx="34" ry="7" fill="#DC2626" fillOpacity="0.14" />
        <line
          x1="420"
          y1="12"
          x2="420"
          y2="144"
          stroke="#94A3B8"
          strokeWidth="2"
          strokeDasharray="5 4"
        />

        {/* Optional Step Progress Dots */}
        {winThreshold &&
          Array.from({ length: winThreshold * 2 + 1 }, (_, i) => {
            const stepVal = i - winThreshold;
            const cx = 420 + (stepVal / winThreshold) * 115;
            return (
              <circle
                key={stepVal}
                cx={cx}
                cy="152"
                r={stepVal === 0 ? 4 : 3}
                fill={
                  stepVal === 0
                    ? '#64748B'
                    : stepVal > 0
                    ? rightColor
                    : leftColor
                }
                opacity={stepVal === 0 ? 0.8 : 0.55}
              />
            );
          })}

        {/* Moving Rope + 6 Animated Characters + Center Flag Knot */}
        <g
          style={{
            transform: `translateX(${translatePx}px)`,
            transition: 'transform 560ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          {/* Braided Rope Shadow */}
          <line
            x1="125"
            y1="91"
            x2="715"
            y2="91"
            stroke="rgba(15, 23, 42, 0.18)"
            strokeWidth="10"
            strokeLinecap="round"
          />

          {/* Main Braided Rope */}
          <line
            x1="125"
            y1="88"
            x2="715"
            y2="88"
            stroke="url(#tugRopeGrad)"
            strokeWidth="9.5"
            strokeLinecap="round"
          />
          <line
            x1="130"
            y1="88"
            x2="710"
            y2="88"
            stroke="#FEF3C7"
            strokeWidth="2.8"
            strokeDasharray="9 8"
            strokeLinecap="round"
            opacity="0.85"
          />
          {/* Rope End Knots */}
          <circle cx="125" cy="88" r="6" fill="#92400E" />
          <circle cx="715" cy="88" r="6" fill="#92400E" />

          {/* Left Team (3 Pullers facing Right, pulling Left) */}
          {LEFT_PULLERS.map((cfg, idx) => (
            <TugPullerFigure
              key={`L-${cfg.offsetX}-${isLeftSurging ? burstKey : 0}`}
              side="left"
              cfg={cfg}
              gender={leftGenders?.[idx] || 'male'}
              shirtColor={leftColor}
              accentColor={leftLightColor}
              isSurging={isLeftSurging}
              isStumbling={isRightSurging}
              isCelebrating={winnerSide === 'left'}
              isStraining={isLeftSurging || clampedShift < -0.25}
            />
          ))}

          {/* Right Team (3 Pullers facing Left, pulling Right) */}
          {RIGHT_PULLERS.map((cfg, idx) => (
            <TugPullerFigure
              key={`R-${cfg.offsetX}-${isRightSurging ? burstKey : 0}`}
              side="right"
              cfg={cfg}
              gender={rightGenders?.[idx] || 'male'}
              shirtColor={rightColor}
              accentColor={rightLightColor}
              isSurging={isRightSurging}
              isStumbling={isLeftSurging}
              isCelebrating={winnerSide === 'right'}
              isStraining={isRightSurging || clampedShift > 0.25}
            />
          ))}

          {/* Reactive Dust Clouds Under Feet on Pull */}
          {showBurst && lastPullSide === 'left' && (
            <g key={`dust-l-${burstKey}`}>
              {[150, 212, 268].map((dx, idx) => (
                <g key={dx} className="tug-dust-puff" style={{ animationDelay: `${idx * 45}ms` }}>
                  <circle cx={dx} cy="134" r="6" fill="#CBD5E1" opacity="0.85" />
                  <circle cx={dx + 8} cy="131" r="4.5" fill="#E2E8F0" opacity="0.8" />
                </g>
              ))}
            </g>
          )}
          {showBurst && lastPullSide === 'right' && (
            <g key={`dust-r-${burstKey}`}>
              {[572, 628, 688].map((dx, idx) => (
                <g key={dx} className="tug-dust-puff" style={{ animationDelay: `${idx * 45}ms` }}>
                  <circle cx={dx} cy="134" r="6" fill="#CBD5E1" opacity="0.85" />
                  <circle cx={dx - 8} cy="131" r="4.5" fill="#E2E8F0" opacity="0.8" />
                </g>
              ))}
            </g>
          )}

          {/* Center Crimson Ribbon Flag & Knot */}
          <g transform="translate(420, 88)">
            <g className="tug-flag-wave">
              <path d="M 0 0 L -11 32 L 0 24 L 11 32 Z" fill="#DC2626" />
              <path d="M 0 0 L -5 24 L 0 19 L 5 24 Z" fill="#FCA5A5" opacity="0.5" />
            </g>
            <circle cx="0" cy="0" r="10.5" fill="#DC2626" stroke="#FFFFFF" strokeWidth="3" />
            <circle cx="0" cy="0" r="3.5" fill="#FEF2F2" />

            {/* Tension Sparks / Power-Pull Burst around Knot */}
            {showBurst && (
              <g key={`sparks-${burstKey}`} className="tug-dust-puff">
                <line x1="-20" y1="-16" x2="-30" y2="-24" stroke={isPowerPull ? '#F59E0B' : '#EF4444'} strokeWidth="3" strokeLinecap="round" />
                <line x1="20" y1="-16" x2="30" y2="-24" stroke={isPowerPull ? '#F59E0B' : '#EF4444'} strokeWidth="3" strokeLinecap="round" />
                <line x1="0" y1="-20" x2="0" y2="-32" stroke="#FBBF24" strokeWidth="3" strokeLinecap="round" />
                {isPowerPull && (
                  <>
                    <circle cx="-24" cy="12" r="3.5" fill="#F59E0B" />
                    <circle cx="24" cy="12" r="3.5" fill="#F59E0B" />
                    <circle cx="0" cy="-36" r="4" fill="#F59E0B" />
                  </>
                )}
              </g>
            )}
          </g>

          {/* Victory Confetti Stars above Winning Team */}
          {winnerSide && (
            <g>
              {(winnerSide === 'right' ? [565, 622, 680] : [160, 218, 275]).map((cx, idx) => (
                <g
                  key={cx}
                  className="tug-celebrate"
                  style={{ animationDelay: `${idx * 120}ms` }}
                >
                  <circle cx={cx} cy="28" r="4.5" fill="#F59E0B" />
                  <circle cx={cx + 14} cy="38" r="3" fill={winnerSide === 'right' ? rightColor : leftColor} />
                  <circle cx={cx - 14} cy="36" r="3" fill="#10B981" />
                </g>
              ))}
            </g>
          )}
        </g>
      </svg>
    </div>
  );
};

// ============================================================================
// 2. ANIMATED PASS-THE-TORCH SVG FLAME, EMBERS & RELAY TRACK
// ============================================================================

export type TorchHeatStage = 'calm' | 'warm' | 'critical' | 'out';

interface AnimatedTorchSvgProps {
  stage: TorchHeatStage;
  /** Remaining fuse fraction in [0, 1]. Drives visible shrinking of the torch body & flame! */
  fuseRatio?: number;
  size?: 'sm' | 'md' | 'lg';
  passNonce?: number;
  penaltyNonce?: number;
  penaltyLabel?: string;
}

export const AnimatedTorchSvg: React.FC<AnimatedTorchSvgProps> = ({
  stage,
  fuseRatio = 1,
  size = 'lg',
  passNonce = 0,
  penaltyNonce = 0,
  penaltyLabel = '-2ث',
}) => {
  const [swooshActive, setSwooshActive] = useState(false);
  const [shakeActive, setShakeActive] = useState(false);

  useEffect(() => {
    if (passNonce <= 0) return;
    setSwooshActive(true);
    const t = setTimeout(() => setSwooshActive(false), 520);
    return () => clearTimeout(t);
  }, [passNonce]);

  useEffect(() => {
    if (penaltyNonce <= 0) return;
    setShakeActive(true);
    const t = setTimeout(() => setShakeActive(false), 620);
    return () => clearTimeout(t);
  }, [penaltyNonce]);

  const dimClass =
    size === 'sm' ? 'w-12 h-12' : size === 'md' ? 'w-20 h-20' : 'w-32 h-32';

  const clampedRatio = stage === 'out' ? 0 : Math.max(0.04, Math.min(1, fuseRatio));
  // Visible burning fuel column height inside the torch top (shrinks from 26px down to 2px)
  const fuelMaxHeight = 26;
  const fuelHeight = stage === 'out' ? 0 : Math.max(2, clampedRatio * fuelMaxHeight);
  const fuelTopY = 74 - fuelHeight; // base of cup rim sits at y=74
  // Flame visibly shrinks from 1.05x down to 0.42x and drops down as the fuel burns down!
  const flameScale = 0.42 + clampedRatio * 0.63;

  const outerAnim =
    stage === 'critical'
      ? 'torch-flame-outer-critical'
      : stage === 'warm'
      ? 'torch-flame-outer-warm'
      : 'torch-flame-outer-calm';

  const innerAnim =
    stage === 'critical'
      ? 'torch-flame-inner-critical'
      : stage === 'warm'
      ? 'torch-flame-inner-warm'
      : 'torch-flame-inner-calm';

  const outerFill =
    stage === 'critical' ? '#DC2626' : stage === 'warm' ? '#EA580C' : '#F97316';
  const midFill =
    stage === 'critical' ? '#F97316' : stage === 'warm' ? '#F59E0B' : '#FBBF24';
  const coreFill = stage === 'critical' ? '#FEF08A' : '#FEF9C3';
  const haloColor =
    stage === 'critical'
      ? 'rgba(220, 38, 38, 0.34)'
      : stage === 'warm'
      ? 'rgba(234, 88, 12, 0.28)'
      : 'rgba(245, 158, 11, 0.22)';

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 ${dimClass} ${
        shakeActive ? 'torch-penalty-shake' : swooshActive ? 'torch-pass-swoosh' : ''
      }`}
    >
      {/* Floating Penalty Badge on Wrong Answer */}
      {shakeActive && (
        <span
          key={`pen-${penaltyNonce}`}
          className="pointer-events-none absolute -top-2 right-0 z-20 px-2 py-0.5 rounded-full bg-[#DC2626] text-white text-[11px] font-black shadow-md tug-callout-rise tabular-nums"
        >
          {penaltyLabel}
        </span>
      )}

      <svg
        viewBox="0 0 120 138"
        className="w-full h-full overflow-visible select-none"
        role="img"
        aria-label={stage === 'out' ? 'شعلة منطفئة' : 'شعلة مشتعلة تتناقص تدريجياً'}
      >
        {/* Pulsing Heat Aura Rings (shrinks & tracks top of fuel) */}
        {stage !== 'out' && (
          <>
            <circle
              cx="60"
              cy={fuelTopY - 12 * flameScale}
              r={14 + 16 * clampedRatio}
              fill={haloColor}
              className="torch-heat-ring"
              style={{ animationDuration: stage === 'critical' ? '0.65s' : stage === 'warm' ? '1.05s' : '1.5s' }}
            />
            {stage === 'critical' && (
              <circle
                cx="60"
                cy={fuelTopY - 8}
                r="20"
                fill="none"
                stroke="#EF4444"
                strokeWidth="2.5"
                className="torch-heat-ring"
                style={{ animationDuration: '0.65s', animationDelay: '0.28s' }}
              />
            )}
          </>
        )}

        {/* Pass-Swoosh Golden Spark Ring */}
        {swooshActive && (
          <g className="tug-dust-puff">
            <circle cx="32" cy="36" r="4" fill="#FBBF24" />
            <circle cx="88" cy="34" r="4" fill="#FBBF24" />
            <circle cx="60" cy="10" r="4.5" fill="#F59E0B" />
            <circle cx="42" cy="20" r="3" fill="#FDE047" />
            <circle cx="78" cy="20" r="3" fill="#FDE047" />
          </g>
        )}

        {/* Wooden / Bronze Torch Handle */}
        <path
          d="M 52 90 L 68 90 L 64 132 C 63.5 135, 56.5 135, 56 132 Z"
          fill="#78350F"
          stroke="#451A03"
          strokeWidth="2"
        />
        {/* Handle Grip Wraps */}
        <line x1="54" y1="102" x2="66" y2="100" stroke="#B45309" strokeWidth="3" strokeLinecap="round" />
        <line x1="55" y1="112" x2="65" y2="110" stroke="#B45309" strokeWidth="3" strokeLinecap="round" />
        <line x1="56" y1="122" x2="64" y2="120" stroke="#B45309" strokeWidth="3" strokeLinecap="round" />

        {/* Metallic Torch Bowl & Rim */}
        <path
          d="M 40 78 L 80 78 L 71 92 L 49 92 Z"
          fill="#B45309"
          stroke="#78350F"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <rect x="37" y="73" width="46" height="7" rx="3.5" fill="#F59E0B" stroke="#92400E" strokeWidth="1.5" />

        {/* Burning Fuel / Wax Fuse Column (visibly shrinks down into the bowl!) */}
        {stage !== 'out' && (
          <g>
            <rect
              x="47"
              y={fuelTopY}
              width="26"
              height={fuelHeight}
              rx="4"
              fill="#FDE68A"
              stroke="#D97706"
              strokeWidth="1.6"
              style={{ transition: 'y 220ms linear, height 220ms linear' }}
            />
            {/* Glowing hot charred top rim */}
            <rect
              x="46"
              y={fuelTopY - 1}
              width="28"
              height="3.5"
              rx="1.75"
              fill={stage === 'critical' ? '#DC2626' : '#EA580C'}
              style={{ transition: 'y 220ms linear' }}
            />
          </g>
        )}

        {/* Flame OR Smoke */}
        {stage === 'out' ? (
          <g>
            {/* Burnt-out coal tip */}
            <ellipse cx="60" cy="73" rx="12" ry="3.5" fill="#475569" />
            {/* Curling Smoke Puffs */}
            <circle cx="56" cy="58" r="8" fill="#94A3B8" className="torch-smoke" />
            <circle
              cx="64"
              cy="48"
              r="10"
              fill="#CBD5E1"
              className="torch-smoke"
              style={{ animationDelay: '0.45s' }}
            />
            <circle
              cx="58"
              cy="40"
              r="7"
              fill="#94A3B8"
              className="torch-smoke"
              style={{ animationDelay: '0.9s' }}
            />
          </g>
        ) : (
          <g
            style={{
              transform: `translate(60px, ${fuelTopY}px) scale(${flameScale}) translate(-60px, -60px)`,
              transition: 'transform 220ms linear',
            }}
          >
            {/* Outer Flame Tongue */}
            <path
              d="M 60 11 C 74 26, 84 42, 79 56 C 75 63, 45 63, 41 56 C 36 42, 46 26, 60 11 Z"
              fill={outerFill}
              className={outerAnim}
            />
            {/* Middle Flame Tongue */}
            <path
              d="M 60 22 C 70 33, 75 45, 72 56 C 69 61, 51 61, 48 56 C 45 45, 50 33, 60 22 Z"
              fill={midFill}
              className={innerAnim}
            />
            {/* White-Hot Core */}
            <path
              d="M 60 36 C 66 43, 68 50, 66 57 C 64 60, 56 60, 54 57 C 52 50, 54 43, 60 36 Z"
              fill={coreFill}
              className={outerAnim}
            />

            {/* Rising Animated Sparks / Embers */}
            {[
              { cx: 46, cy: 36, ex: '-10px', delay: '0s', r: 2.6 },
              { cx: 74, cy: 38, ex: '12px', delay: '0.35s', r: 2.4 },
              { cx: 60, cy: 26, ex: '4px', delay: '0.7s', r: 2.8 },
              { cx: 52, cy: 30, ex: '-6px', delay: '1.05s', r: 2.0 },
              ...(stage !== 'calm'
                ? [
                    { cx: 68, cy: 28, ex: '15px', delay: '0.18s', r: 2.5 },
                    { cx: 44, cy: 42, ex: '-14px', delay: '0.52s', r: 2.3 },
                  ]
                : []),
            ].map((ember, idx) => (
              <circle
                key={idx}
                cx={ember.cx}
                cy={ember.cy}
                r={ember.r}
                fill={idx % 2 === 0 ? '#FDE047' : '#FB923C'}
                className="torch-ember"
                style={
                  {
                    animationDelay: ember.delay,
                    animationDuration: stage === 'critical' ? '0.75s' : '1.25s',
                    '--ember-x': ember.ex,
                  } as React.CSSProperties
                }
              />
            ))}
          </g>
        )}
      </svg>
    </div>
  );
};

interface TorchRelayStripProps {
  previousName?: string;
  currentName: string;
  nextName?: string;
  passNonce: number;
  stage: TorchHeatStage;
}

export const TorchRelayStrip: React.FC<TorchRelayStripProps> = ({
  previousName,
  currentName,
  nextName,
  passNonce,
  stage,
}) => {
  return (
    <div className="w-full rounded-2xl bg-[#F8FAFD] dark:bg-[#131924] border border-[#E0E2EC] dark:border-[#2C3548] p-2.5 flex items-center justify-between gap-2 text-xs">
      {/* Previous Survivor */}
      <div className="flex-1 min-w-0 flex flex-col items-center text-center opacity-75">
        <span className="text-[10px] font-bold text-[#006C4C] dark:text-[#6EE7B7] inline-flex items-center gap-0.5">
          <CheckCircle2 size={11} /> نجا
        </span>
        <span className="font-bold text-[#444746] dark:text-[#B6C0D2] truncate max-w-full">
          {previousName || '—'}
        </span>
      </div>

      <ArrowLeft size={14} className="text-[#D97706] shrink-0 opacity-70" />

      {/* Current Torch Holder */}
      <div
        key={`holder-${passNonce}`}
        className={`flex-[1.3] min-w-0 px-2.5 py-1.5 rounded-xl border text-center torch-pass-swoosh ${
          stage === 'critical'
            ? 'bg-[#FEE2E2] dark:bg-[#3B171B] border-[#EF4444] text-[#991B1B] dark:text-[#FCA5A5]'
            : 'bg-[#FFF3E0] dark:bg-[#332012] border-[#F59E0B] text-[#9A3412] dark:text-[#FDE68A]'
        }`}
      >
        <span className="text-[10px] font-black inline-flex items-center gap-0.5">
          <Flame size={11} className="fill-current" /> يحمل الشعلة
        </span>
        <p className="font-black text-xs sm:text-sm truncate">{currentName}</p>
      </div>

      <ArrowLeft size={14} className="text-[#94A3B8] shrink-0 opacity-70" />

      {/* Next in Queue */}
      <div className="flex-1 min-w-0 flex flex-col items-center text-center opacity-80">
        <span className="text-[10px] font-bold text-[#5F6368] dark:text-[#9AA5B8] inline-flex items-center gap-0.5">
          <Users size={11} /> التالي
        </span>
        <span className="font-bold text-[#1F1F1F] dark:text-[#E6EAF2] truncate max-w-full">
          {nextName || '—'}
        </span>
      </div>
    </div>
  );
};
