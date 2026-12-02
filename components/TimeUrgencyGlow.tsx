import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTheme } from '../utils/theme';

export type TimeUrgencyLevel = 'none' | 'warning' | 'critical' | 'final';

const URGENCY_RANK: Record<TimeUrgencyLevel, number> = {
  none: 0,
  warning: 1,
  critical: 2,
  final: 3,
};

export function maxTimeUrgency(a: TimeUrgencyLevel, b: TimeUrgencyLevel): TimeUrgencyLevel {
  return URGENCY_RANK[a] >= URGENCY_RANK[b] ? a : b;
}

export function getTimeUrgencyLevel(
  remainingSeconds: number,
  totalSeconds: number,
  options?: {
    active?: boolean;
    warningAt?: number;
    criticalAt?: number;
    finalAt?: number;
  }
): TimeUrgencyLevel {
  const active = options?.active ?? true;
  if (!active || remainingSeconds <= 0) return 'none';

  const safeTotal = Math.max(1, totalSeconds);
  const finalAt = options?.finalAt ?? 3;
  const criticalAt = options?.criticalAt ?? 5;
  const warningAt =
    options?.warningAt ?? Math.min(10, Math.max(criticalAt + 3, Math.ceil(safeTotal * 0.35)));

  if (remainingSeconds <= finalAt) return 'final';
  if (remainingSeconds <= criticalAt) return 'critical';
  if (remainingSeconds <= warningAt) return 'warning';
  return 'none';
}

interface TimeUrgencyGlowProps {
  level: TimeUrgencyLevel;
}

/**
 * Dual-layer atmospheric background & perimeter edge glow that smoothly escalates
 * (amber -> crimson -> intense final pulse) as a challenge timer runs low.
 * - Background layer renders inside #urgency-bg-slot (directly behind cards & header)
 * - Perimeter edge vignette renders around screen edges with a 100% transparent center
 *   so mobile single-screen layouts also show the glow clearly without harming legibility.
 */
export const TimeUrgencyGlow: React.FC<TimeUrgencyGlowProps> = ({ level }) => {
  const { isDark } = useTheme();
  const [bgSlot, setBgSlot] = useState<HTMLElement | null>(null);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    setBgSlot(document.getElementById('urgency-bg-slot'));
  }, []);

  if (level === 'none' || typeof document === 'undefined') {
    return null;
  }

  const animClass =
    level === 'final'
      ? 'urgency-glow-final'
      : level === 'critical'
      ? 'urgency-glow-critical'
      : 'urgency-glow-warning';

  // Calibrated light & dark palettes so cards/text stay crisp while the urgency mood is unmistakable
  const palette = isDark
    ? {
        warning: {
          backdrop:
            'radial-gradient(ellipse 95% 75% at 50% 0%, rgba(245, 158, 11, 0.24) 0%, rgba(217, 119, 6, 0.12) 45%, rgba(15, 20, 29, 0) 80%), radial-gradient(ellipse 90% 65% at 50% 100%, rgba(234, 88, 12, 0.22) 0%, rgba(15, 20, 29, 0) 72%)',
          vignette:
            'inset 0 0 38px 6px rgba(245, 158, 11, 0.28), inset 0 0 84px 12px rgba(234, 88, 12, 0.16)',
          ring: 'rgba(251, 191, 36, 0.34)',
        },
        critical: {
          backdrop:
            'radial-gradient(ellipse 95% 80% at 50% 0%, rgba(239, 68, 68, 0.34) 0%, rgba(220, 38, 38, 0.18) 46%, rgba(15, 20, 29, 0) 82%), radial-gradient(ellipse 95% 70% at 50% 100%, rgba(225, 29, 72, 0.3) 0%, rgba(15, 20, 29, 0) 76%)',
          vignette:
            'inset 0 0 46px 10px rgba(239, 68, 68, 0.42), inset 0 0 110px 18px rgba(185, 28, 28, 0.24)',
          ring: 'rgba(248, 113, 113, 0.5)',
        },
        final: {
          backdrop:
            'radial-gradient(ellipse 100% 85% at 50% 0%, rgba(239, 68, 68, 0.46) 0%, rgba(220, 38, 38, 0.24) 48%, rgba(15, 20, 29, 0) 84%), radial-gradient(ellipse 100% 80% at 50% 100%, rgba(249, 115, 22, 0.34) 0%, rgba(220, 38, 38, 0.22) 40%, rgba(15, 20, 29, 0) 78%)',
          vignette:
            'inset 0 0 58px 14px rgba(239, 68, 68, 0.56), inset 0 0 130px 24px rgba(220, 38, 38, 0.32)',
          ring: 'rgba(252, 165, 165, 0.68)',
        },
      }[level]
    : {
        warning: {
          backdrop:
            'radial-gradient(ellipse 95% 75% at 50% 0%, rgba(245, 158, 11, 0.28) 0%, rgba(251, 191, 36, 0.14) 48%, rgba(243, 246, 252, 0) 82%), radial-gradient(ellipse 90% 65% at 50% 100%, rgba(234, 88, 12, 0.24) 0%, rgba(243, 246, 252, 0) 75%)',
          vignette:
            'inset 0 0 34px 6px rgba(245, 158, 11, 0.32), inset 0 0 76px 10px rgba(234, 88, 12, 0.16)',
          ring: 'rgba(217, 119, 6, 0.38)',
        },
        critical: {
          backdrop:
            'radial-gradient(ellipse 95% 80% at 50% 0%, rgba(220, 38, 38, 0.32) 0%, rgba(239, 68, 68, 0.16) 48%, rgba(243, 246, 252, 0) 84%), radial-gradient(ellipse 95% 70% at 50% 100%, rgba(225, 29, 72, 0.28) 0%, rgba(243, 246, 252, 0) 78%)',
          vignette:
            'inset 0 0 44px 10px rgba(220, 38, 38, 0.42), inset 0 0 100px 16px rgba(220, 38, 38, 0.22)',
          ring: 'rgba(220, 38, 38, 0.52)',
        },
        final: {
          backdrop:
            'radial-gradient(ellipse 100% 85% at 50% 0%, rgba(220, 38, 38, 0.42) 0%, rgba(239, 68, 68, 0.22) 50%, rgba(243, 246, 252, 0) 86%), radial-gradient(ellipse 100% 80% at 50% 100%, rgba(234, 88, 12, 0.34) 0%, rgba(220, 38, 38, 0.2) 45%, rgba(243, 246, 252, 0) 80%)',
          vignette:
            'inset 0 0 54px 14px rgba(220, 38, 38, 0.54), inset 0 0 124px 22px rgba(185, 28, 28, 0.28)',
          ring: 'rgba(185, 28, 28, 0.68)',
        },
      }[level];

  const backdropLayer = (
    <div
      aria-hidden="true"
      className={`fixed inset-0 pointer-events-none transition-opacity duration-300 ${animClass}`}
      style={{
        background: palette.backdrop,
      }}
    />
  );

  const edgeVignetteLayer = (
    <div
      aria-hidden="true"
      className={`fixed inset-0 pointer-events-none z-[35] transition-opacity duration-300 ${animClass}`}
      style={{
        boxShadow: palette.vignette,
        border: `2px solid ${palette.ring}`,
      }}
    />
  );

  return (
    <>
      {bgSlot ? createPortal(backdropLayer, bgSlot) : null}
      {createPortal(edgeVignetteLayer, document.body)}
    </>
  );
};
