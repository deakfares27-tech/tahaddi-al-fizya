import { LiveSession } from '../types';

export type SpeedStage = 'initial' | 'accelerating' | 'turbo';

export interface QuestionTimeBudget {
  /** Allowed seconds for this specific question index */
  durationSeconds: number;
  /** Initial duration configured for question #1 */
  initialSeconds: number;
  /** Minimum floor duration for the final question */
  minSeconds: number;
  /** Seconds reduced compared to question #1 (0 on Q1 or when speed mode is off) */
  reductionFromStart: number;
  /** Seconds reduced compared to the immediately preceding question */
  reductionFromPrev: number;
  /** Qualitative pacing stage for accessible UI feedback */
  stage: SpeedStage;
  /** Whether progressive speed challenge is active on this session */
  isSpeedChallenge: boolean;
}

export const SPEED_MIN_DURATION_OPTIONS = [5, 8, 10, 12, 15] as const;

/**
 * Computes the safe minimum question duration floor for a given starting duration.
 */
export function clampSpeedMinDuration(
  initialSeconds: number,
  requestedMinSeconds?: number
): number {
  const safeStart = Math.max(10, Math.min(120, Math.round(initialSeconds || 20)));
  const maxAllowedMin = Math.max(5, safeStart - 3);
  const fallback = Math.min(8, maxAllowedMin);
  const candidate =
    typeof requestedMinSeconds === 'number' && Number.isFinite(requestedMinSeconds)
      ? Math.round(requestedMinSeconds)
      : fallback;
  return Math.max(5, Math.min(maxAllowedMin, candidate));
}

/**
 * Computes the allowed duration (in seconds) for a specific question index (0-based)
 * under Speed Challenge Mode. Decreases linearly from initialSeconds on Q1 down to
 * minSeconds on the final question.
 */
export function computeQuestionDurationSeconds(
  initialSeconds: number,
  questionIndex: number,
  totalQuestions: number,
  speedChallenge?: boolean,
  speedMinDurationSeconds?: number
): number {
  const safeStart = Math.max(10, Math.min(120, Math.round(initialSeconds || 20)));
  if (!speedChallenge || totalQuestions <= 1) {
    return safeStart;
  }

  const safeMin = clampSpeedMinDuration(safeStart, speedMinDurationSeconds);
  const clampedIndex = Math.max(0, Math.min(totalQuestions - 1, questionIndex));
  const progress = clampedIndex / (totalQuestions - 1);
  const computed = Math.round(safeStart - progress * (safeStart - safeMin));
  return Math.max(safeMin, Math.min(safeStart, computed));
}

/**
 * Returns complete pacing metadata for a question in a LiveSession.
 */
export function getSessionQuestionTimeBudget(
  session: Pick<
    LiveSession,
    'questionDurationSeconds' | 'speedChallenge' | 'speedMinDurationSeconds' | 'questions'
  >,
  questionIndex: number
): QuestionTimeBudget {
  const totalQuestions = Math.max(1, session.questions?.length || 1);
  const initialSeconds = Math.max(
    10,
    Math.min(120, Math.round(session.questionDurationSeconds || 20))
  );
  const isSpeedChallenge = Boolean(session.speedChallenge);
  const minSeconds = isSpeedChallenge
    ? clampSpeedMinDuration(initialSeconds, session.speedMinDurationSeconds)
    : initialSeconds;

  const durationSeconds = computeQuestionDurationSeconds(
    initialSeconds,
    questionIndex,
    totalQuestions,
    isSpeedChallenge,
    minSeconds
  );

  const prevDuration =
    questionIndex > 0
      ? computeQuestionDurationSeconds(
          initialSeconds,
          questionIndex - 1,
          totalQuestions,
          isSpeedChallenge,
          minSeconds
        )
      : durationSeconds;

  const progress = totalQuestions > 1 ? Math.max(0, Math.min(1, questionIndex / (totalQuestions - 1))) : 0;
  let stage: SpeedStage = 'initial';
  if (isSpeedChallenge) {
    if (progress >= 0.67) {
      stage = 'turbo';
    } else if (progress >= 0.34) {
      stage = 'accelerating';
    }
  }

  return {
    durationSeconds,
    initialSeconds,
    minSeconds,
    reductionFromStart: Math.max(0, initialSeconds - durationSeconds),
    reductionFromPrev: Math.max(0, prevDuration - durationSeconds),
    stage,
    isSpeedChallenge,
  };
}

/**
 * Builds 3 sample checkpoints (first, middle, last) to preview the progressive time ramp
 * in the supervisor setup UI.
 */
export function buildSpeedCurvePreview(
  initialSeconds: number,
  minSeconds: number,
  totalQuestions: number
): Array<{ questionNumber: number; seconds: number }> {
  const count = Math.max(2, totalQuestions);
  const clampedMin = clampSpeedMinDuration(initialSeconds, minSeconds);
  const midIndex = Math.floor((count - 1) / 2);
  const indices = Array.from(new Set([0, midIndex, count - 1])).sort((a, b) => a - b);

  return indices.map((idx) => ({
    questionNumber: idx + 1,
    seconds: computeQuestionDurationSeconds(initialSeconds, idx, count, true, clampedMin),
  }));
}
