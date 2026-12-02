import {
  doc,
  Firestore,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  isTwoTeamArenaMode,
  LeaderboardEntry,
  LiveSession,
  SessionParticipant,
} from '../types';
import { getCachedStudentAchievement } from './studentAchievements';

export function isBotParticipantRecord(p: Pick<SessionParticipant, 'isBot' | 'participantId'>): boolean {
  return Boolean(p.isBot || p.participantId.startsWith('bot_'));
}

export interface BotTickComputation {
  answeredDelta: number;
  elapsedMs: number;
  isCorrect: boolean;
  pointsEarned: number;
  nextAnswered: number;
  nextCorrect: number;
  nextScore: number;
  nextIndex: number;
  nextTotalTimeMs: number;
  isFinished: boolean;
}

export function computeNextBotStep(
  bot: Pick<
    SessionParticipant,
    'answeredCount' | 'correctCount' | 'score' | 'currentIndex' | 'totalTimeMs'
  >,
  session: Pick<LiveSession, 'gameMode' | 'questionDurationSeconds' | 'questions'>,
  randomFn: () => number = Math.random
): BotTickComputation {
  const totalQuestions = Math.max(1, session.questions?.length || 1);
  const durationSec = Math.max(8, session.questionDurationSeconds || 20);
  const prevAnswered = Math.max(0, Math.floor(bot.answeredCount || 0));
  const prevCorrect = Math.max(0, Math.floor(bot.correctCount || 0));
  const prevScore = Math.max(0, Math.floor(bot.score || 0));
  const prevIndex = Math.max(0, Math.floor(bot.currentIndex || 0));
  const prevTimeMs = Math.max(0, Math.floor(bot.totalTimeMs || 0));

  const maxSimMs = Math.min(11000, Math.round(durationSec * 650));
  const minSimMs = Math.max(500, Math.min(2500, Math.round(maxSimMs * 0.4)));
  const elapsedMs = Math.max(
    500,
    minSimMs + Math.floor(randomFn() * Math.max(800, maxSimMs - minSimMs))
  );
  const isCorrect = randomFn() < 0.72;
  const pointsEarned = isCorrect
    ? isTwoTeamArenaMode(session.gameMode) && elapsedMs <= durationSec * 400
      ? 20
      : 10
    : 0;

  const nextAnswered = Math.min(totalQuestions, prevAnswered + 1);
  const answeredDelta = Math.max(0, nextAnswered - prevAnswered);
  const nextCorrect = Math.min(
    nextAnswered,
    prevCorrect + (answeredDelta > 0 && isCorrect ? 1 : 0)
  );
  const nextScore = Math.min(6000, prevScore + (answeredDelta > 0 ? pointsEarned : 0));
  const nextIndex = Math.min(totalQuestions, Math.max(prevIndex + answeredDelta, nextAnswered));
  const nextTotalTimeMs = Math.min(3600000, prevTimeMs + (answeredDelta > 0 ? elapsedMs : 0));
  const isFinished = nextAnswered >= totalQuestions;

  return {
    answeredDelta,
    elapsedMs: answeredDelta > 0 ? elapsedMs : 0,
    isCorrect: answeredDelta > 0 ? isCorrect : false,
    pointsEarned: answeredDelta > 0 ? pointsEarned : 0,
    nextAnswered,
    nextCorrect,
    nextScore,
    nextIndex,
    nextTotalTimeMs,
    isFinished,
  };
}

export async function runSupervisorBotTick(params: {
  db: Firestore;
  sessions: LiveSession[];
  participantsBySession: Record<string, SessionParticipant[]>;
  nextActionMsMap: Record<string, number>;
  inFlightSet: Set<string>;
  onError?: (sessionId: string, err: unknown) => void;
}): Promise<void> {
  const { db, sessions, participantsBySession, nextActionMsMap, inFlightSet, onError } = params;
  const now = Date.now();
  const activeList = sessions.filter(
    (s) => s.status === 'active' && Array.isArray(s.questions) && s.questions.length > 0
  );
  const activeIds = new Set(activeList.map((s) => s.sessionId));

  Object.keys(nextActionMsMap).forEach((key) => {
    const sid = key.split(':')[0];
    if (!activeIds.has(sid)) {
      delete nextActionMsMap[key];
    }
  });

  for (const sess of activeList) {
    const list = participantsBySession[sess.sessionId] || [];
    const bots = list.filter((p) => isBotParticipantRecord(p) && !p.finished);

    for (const bot of bots) {
      const key = `${sess.sessionId}:${bot.participantId}`;
      if (inFlightSet.has(key)) continue;

      const scheduledMs = nextActionMsMap[key];
      if (!scheduledMs) {
        // First bot action happens quickly (1.2s - 2.6s after quiz becomes active)
        nextActionMsMap[key] = now + 1200 + Math.floor(Math.random() * 1400);
        continue;
      }
      if (now < scheduledMs) continue;

      const step = computeNextBotStep(bot, sess);
      inFlightSet.add(key);
      nextActionMsMap[key] = Date.now() + 2600 + Math.floor(Math.random() * 2800);

      const updatePayload: Record<string, unknown> = {
        score: step.nextScore,
        correctCount: step.nextCorrect,
        answeredCount: step.nextAnswered,
        currentIndex: step.nextIndex,
        totalTimeMs: step.nextTotalTimeMs,
        finished: step.isFinished,
        updatedAt: serverTimestamp(),
      };
      if (step.isFinished) {
        updatePayload.finishedAt = serverTimestamp();
      }

      void updateDoc(
        doc(db, 'liveSessions', sess.sessionId, 'participants', bot.participantId),
        updatePayload
      )
        .catch((err) => {
          console.error('[BotSimulation] Failed updating bot answer:', sess.sessionId, bot.participantId, err);
          onError?.(sess.sessionId, err);
        })
        .finally(() => {
          inFlightSet.delete(key);
        });
    }
  }
}

export async function publishCompactSessionSummary(
  db: Firestore,
  sessionId: string,
  list: SessionParticipant[]
): Promise<void> {
  if (!sessionId) return;
  const sorted = [...list].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if ((b.livesLeft ?? 0) !== (a.livesLeft ?? 0)) return (b.livesLeft ?? 0) - (a.livesLeft ?? 0);
    if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
    return a.totalTimeMs - b.totalTimeMs;
  });
  const finishedCount = sorted.reduce((acc, p) => acc + (p.finished ? 1 : 0), 0);
  const rankings: LeaderboardEntry[] = sorted.slice(0, 600).map((p) => {
    const ach = getCachedStudentAchievement(p.uid || p.participantId);
    return {
      id: p.participantId,
      n: (p.fullName || '').slice(0, 60),
      c: (p.className || '').slice(0, 40),
      s: p.score,
      k: p.correctCount,
      a: p.answeredCount,
      t: p.totalTimeMs,
      f: p.finished,
      ...(p.teamId ? { tid: p.teamId.slice(0, 64) } : {}),
      ...(p.teamName ? { tm: p.teamName.slice(0, 60) } : {}),
      ...(p.gender ? { g: p.gender === 'female' ? ('f' as const) : ('m' as const) } : {}),
      ...(typeof p.livesLeft === 'number' ? { lv: p.livesLeft } : {}),
      ...(typeof p.eliminated === 'boolean' ? { el: p.eliminated } : {}),
      ...(ach && ach.goldStars > 0 ? { gs: ach.goldStars } : {}),
      ...(ach && ach.silverStars > 0 ? { ss: ach.silverStars } : {}),
    };
  });

  await setDoc(doc(db, 'liveSessions', sessionId, 'summary', 'leaderboard'), {
    sessionId,
    totalCount: sorted.length,
    finishedCount,
    rankings,
    updatedAt: serverTimestamp(),
  });
}
