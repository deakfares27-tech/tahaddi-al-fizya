import React from 'react';

export interface SpinWheelSlice {
  id: string;
  label: string;
  color: string;
  highlighted?: boolean;
}

export interface SpinWheelSvgProps {
  slices: SpinWheelSlice[];
  rotationDeg: number;
  isSpinning: boolean;
  spinDurationSec?: number;
  transitionTiming?: string;
  wrapperClassName?: string;
  pointerColor?: string;
  showPointerPin?: boolean;
  outerRimColor?: string;
  rimRingColor?: string;
  showRimPegs?: boolean;
  textOrientation?: 'tangential' | 'radial';
  fontSize?: number | string;
  hubContent?: React.ReactNode;
  centerOverlay?: React.ReactNode;
  ariaLabel?: string;
}

export function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

export function describeWheelSlice(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number
): string {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArc = endAngle - startAngle <= 180 ? '0' : '1';
  return `M ${cx} ${cy} L ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 0 ${end.x} ${end.y} Z`;
}

export function computeTargetWheelRotation(
  currentRotationDeg: number,
  sliceIndex: number,
  totalSlices: number,
  extraTurns = 5
): number {
  const safeCount = Math.max(1, totalSlices);
  const sliceAngle = 360 / safeCount;
  const centerAngle = (sliceIndex + 0.5) * sliceAngle;
  const targetMod = (360 - (centerAngle % 360) + 360) % 360;
  const currentMod = ((currentRotationDeg % 360) + 360) % 360;
  const deltaMod = (targetMod - currentMod + 360) % 360;
  return currentRotationDeg + extraTurns * 360 + deltaMod;
}

export const SpinWheelSvg: React.FC<SpinWheelSvgProps> = ({
  slices,
  rotationDeg,
  isSpinning,
  spinDurationSec = 3,
  transitionTiming = 'cubic-bezier(0.12, 0.88, 0.16, 1)',
  wrapperClassName = 'relative w-44 h-44 sm:w-64 sm:h-64 flex items-center justify-center',
  pointerColor = '#DC2626',
  showPointerPin = false,
  outerRimColor = '#1F2937',
  rimRingColor,
  showRimPegs = false,
  textOrientation = 'tangential',
  fontSize,
  hubContent,
  centerOverlay,
  ariaLabel = 'عجلة دوارة تفاعلية',
}) => {
  const cx = 180;
  const cy = 180;
  const radius = 152;
  const sliceCount = Math.max(1, slices.length);
  const sliceAngle = 360 / sliceCount;
  const resolvedFontSize =
    fontSize ?? (sliceCount > 10 ? '10.5' : sliceCount > 8 ? '11.5' : sliceCount > 6 ? '12' : '13');

  return (
    <div className={wrapperClassName}>
      {/* Fixed Top Pointer (12 o'clock) */}
      <div className="absolute -top-2.5 left-1/2 -translate-x-1/2 z-20 drop-shadow-md">
        <svg width={showPointerPin ? '34' : '24'} height={showPointerPin ? '36' : '22'} viewBox="0 0 34 36" aria-hidden="true">
          <polygon
            points="17,34 4,6 30,6"
            fill={pointerColor}
            stroke="#FFFFFF"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          {showPointerPin && <circle cx="17" cy="9" r="4" fill="#92400E" />}
        </svg>
      </div>

      <svg
        viewBox="0 0 360 360"
        className="w-full h-full drop-shadow-lg select-none"
        role="img"
        aria-label={ariaLabel}
      >
        <circle cx={cx} cy={cy} r={radius + 11} fill={outerRimColor} />
        {rimRingColor && (
          <circle cx={cx} cy={cy} r={radius + 5} fill="none" stroke={rimRingColor} strokeWidth="3" />
        )}

        {/* Rotating Wheel Body */}
        <g
          style={{
            transformOrigin: `${cx}px ${cy}px`,
            transform: `rotate(${rotationDeg}deg)`,
            transition: isSpinning ? `transform ${spinDurationSec}s ${transitionTiming}` : 'none',
          }}
        >
          {slices.map((slice, idx) => {
            const startAngle = idx * sliceAngle;
            const endAngle = startAngle + sliceAngle;
            const midAngle = startAngle + sliceAngle / 2;
            const pathD =
              sliceCount === 1
                ? `M ${cx} ${cy - radius} A ${radius} ${radius} 0 1 1 ${cx - 0.01} ${cy - radius} Z`
                : describeWheelSlice(cx, cy, radius, startAngle, endAngle);

            const textPos = polarToCartesian(cx, cy, radius * 0.66, midAngle);
            const radialMidDeg = midAngle - 90;

            return (
              <g key={`${slice.id}-${idx}`}>
                <path
                  d={pathD}
                  fill={slice.color}
                  stroke="#FFFFFF"
                  strokeWidth="2.2"
                  opacity={slice.highlighted === false ? 0.94 : 1}
                />
                {slice.highlighted && (
                  <path
                    d={pathD}
                    fill="rgba(250, 204, 21, 0.25)"
                    stroke="#FACC15"
                    strokeWidth="3.2"
                  />
                )}
                {textOrientation === 'radial' ? (
                  <text
                    x={cx + radius * 0.62}
                    y={cy}
                    fill="#FFFFFF"
                    fontSize={resolvedFontSize}
                    fontWeight="900"
                    textAnchor="middle"
                    dominantBaseline="middle"
                    transform={`rotate(${radialMidDeg}, ${cx}, ${cy})`}
                  >
                    {slice.label}
                  </text>
                ) : (
                  <text
                    x={textPos.x}
                    y={textPos.y}
                    fill="#FFFFFF"
                    fontSize={resolvedFontSize}
                    fontWeight="800"
                    textAnchor="middle"
                    dominantBaseline="middle"
                    transform={`rotate(${midAngle}, ${textPos.x}, ${textPos.y})`}
                  >
                    {slice.label}
                  </text>
                )}
              </g>
            );
          })}

          {showRimPegs &&
            Array.from({ length: Math.min(24, Math.max(8, sliceCount)) }).map((_, i, arr) => {
              const rad = (((i * 360) / arr.length - 90) * Math.PI) / 180;
              return (
                <circle
                  key={`peg-${i}`}
                  cx={cx + (radius + 5) * Math.cos(rad)}
                  cy={cy + (radius + 5) * Math.sin(rad)}
                  r="2.6"
                  fill="#FEF08A"
                />
              );
            })}
        </g>

        {hubContent ?? (
          <>
            <circle cx={cx} cy={cy} r="28" fill="#FFFFFF" stroke="#1F2937" strokeWidth="4" />
            <circle cx={cx} cy={cy} r="10" fill="#3949AB" />
          </>
        )}
      </svg>

      {centerOverlay}
    </div>
  );
};
