import React, { useEffect, useRef } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from '../firebase';
import {
  LeaderboardEntry,
  LiveSession,
  SessionParticipant,
} from '../types';
import { isTeamBasedLiveMode } from './LiveChallengeWidgets';
import { getCachedStudentAchievement } from '../utils/studentAchievements';
import {
  buildAndFoldSpeedDuelPairs,
  ChallengeMoveDoc,
  computeBossMaxHp,
  foldBossRaidMoves,
  foldPointHeistMoves,
  foldRelayChainMoves,
  foldTerritoryMoves,
  isNewChallengeMode,
} from '../utils/challengeModes';
import {
  extractFirestoreMillis,
  getServerNowMs,
  syncServerClockOffset,
} from '../utils/serverTime';

export interface SessionRuntimeState {
  participants: SessionParticipant[];
  countdownRemaining: number;
  autoLaunchRemaining: number | null;
}

interface LiveSessionOrchestratorProps {
  session: LiveSession;
  userId: string;
  onParticipantsChange: (sessionId: string, participants: SessionParticipant[]) => void;
  onCountdownTick: (sessionId: string, remaining: number) => void;
  onAutoLaunchTick: (sessionId: string, remaining: number | null) => void;
  onStartCountdown: (sessionId: string) => void | boolean | Promise<void | boolean>;
  onActivateQuiz: (sessionId: string) => void | Promise<void>;
  onFinishSession: (sessionId: string) => void | Promise<void>;
  onSessionAccessLost?: (sessionId: string) => void;
}

const MAX_AUTO_LAUNCH_PAST_GRACE_MS = 60_000;

/**
 * Headless per-session orchestrator that runs independently for EVERY confirmed open live room:
 * - Subscribes to that session's participants (throttled for 500+ students)
 * - Runs scheduled auto-launch countdown (waiting -> countdown), ignoring stale expired timestamps
 * - Runs synchronized pre-start countdown (countdown -> active)
 * - Publishes compact O(1) summary/leaderboard document for students
 * - Auto-finishes the session when all joined students complete the quiz
 */
export const LiveSessionOrchestrator: React.FC<LiveSessionOrchestratorProps> = ({
  session,
  userId,
  onParticipantsChange,
  onCountdownTick,
  onAutoLaunchTick,
  onStartCountdown,
  onActivateQuiz,
  onFinishSession,
  onSessionAccessLost,
}) => {
  const sessionId = session.sessionId;
  const latestParticipantsRef = useRef<SessionParticipant[]>([]);
  const latestMovesRef = useRef<ChallengeMoveDoc[]>([]);
  const participantsThrottleRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const summaryPublishTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const arenaPublishTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSummaryPublishedAtRef = useRef<number>(0);
  const lastArenaPublishedAtRef = useRef<number>(0);
  const lastSummarySignatureRef = useRef<string>('');
  const lastArenaSignatureRef = useRef<string>('');
  const countdownTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const autoActivatedRef = useRef<boolean>(false);
  const autoLaunchTriggeredRef = useRef<boolean>(false);
  const autoFinishTriggeredRef = useRef<boolean>(false);
  const statusRef = useRef<LiveSession['status']>(session.status);
  statusRef.current = session.status;

  useEffect(() => {
    void syncServerClockOffset();
  }, []);

  // Keep latest callbacks in refs so timers never re-trigger needlessly
  const callbacksRef = useRef({
    onParticipantsChange,
    onCountdownTick,
    onAutoLaunchTick,
    onStartCountdown,
    onActivateQuiz,
    onFinishSession,
    onSessionAccessLost,
  });
  callbacksRef.current = {
    onParticipantsChange,
    onCountdownTick,
    onAutoLaunchTick,
    onStartCountdown,
    onActivateQuiz,
    onFinishSession,
    onSessionAccessLost,
  };

  const publishSummaryLeaderboard = async (list: SessionParticipant[], force = false) => {
    if (!userId || !sessionId) return;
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
        ...(p.gender ? { g: (p.gender === 'female' ? 'f' : 'm') as 'm' | 'f' } : {}),
        ...(typeof p.livesLeft === 'number' ? { lv: p.livesLeft } : {}),
        ...(typeof p.eliminated === 'boolean' ? { el: p.eliminated } : {}),
        ...(ach && ach.goldStars > 0 ? { gs: ach.goldStars } : {}),
        ...(ach && ach.silverStars > 0 ? { ss: ach.silverStars } : {}),
        ...(typeof p.bestStreak === 'number' && p.bestStreak > 0 ? { bs: p.bestStreak } : {}),
      };
    });

    const signature = `${sorted.length}:${finishedCount}:${rankings
      .slice(0, 24)
      .map((r) => `${r.id}-${r.tid ?? ''}-${r.g ?? ''}-${r.s}-${r.a}-${r.lv ?? ''}-${r.el ? 1 : 0}`)
      .join('|')}`;
    if (!force && signature === lastSummarySignatureRef.current) return;

    lastSummarySignatureRef.current = signature;
    lastSummaryPublishedAtRef.current = Date.now();
    try {
      await setDoc(doc(db, 'liveSessions', sessionId, 'summary', 'leaderboard'), {
        sessionId,
        totalCount: sorted.length,
        finishedCount,
        rankings,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      // Log without crashing sibling concurrent rooms if this session was deleted remotely
      console.warn(`Summary publish skipped for liveSessions/${sessionId}:`, error);
    }
  };

  const publishArenaSummary = async (
    list: SessionParticipant[],
    moves: ChallengeMoveDoc[],
    force = false
  ) => {
    const mode = session.gameMode || 'classic';
    if (!userId || !sessionId || !isNewChallengeMode(mode) || mode === 'spot_bug') return;

    const sortedMoves = [...moves].sort(
      (a, b) => extractFirestoreMillis(a.createdAt, 0) - extractFirestoreMillis(b.createdAt, 0)
    );

    let payload: Record<string, unknown> = {
      sessionId,
      mode,
      updatedAt: serverTimestamp(),
    };
    let sig = `${mode}:${list.length}:${sortedMoves.length}`;

    if (mode === 'point_heist') {
      const folded = foldPointHeistMoves(list, sortedMoves);
      payload = {
        ...payload,
        heistScores: folded.heistScores,
        heistShields: folded.shields,
        heistFeed: folded.feed,
      };
      sig += `:${folded.feed[0]?.id || ''}:${list.reduce((s, p) => s + p.score, 0)}`;
    } else if (mode === 'territory_grid') {
      const folded = foldTerritoryMoves(sortedMoves);
      payload = {
        ...payload,
        gridCells: folded.gridCells,
        lineWinners: folded.lineWinners,
      };
      sig += `:${Object.keys(folded.gridCells).length}:${sortedMoves[sortedMoves.length - 1]?.moveId || ''}`;
    } else if (mode === 'boss_raid') {
      const maxHp = computeBossMaxHp(list.length, session.bossMaxHp);
      const folded = foldBossRaidMoves(list, sortedMoves, maxHp);
      payload = {
        ...payload,
        bossHp: folded.bossHp,
        bossMaxHp: folded.bossMaxHp,
        bossDamageTotal: folded.bossDamageTotal,
        bossHits: folded.bossHits,
      };
      sig += `:${folded.bossHp}:${folded.bossDamageTotal}`;
      if (
        folded.bossHp <= 0 &&
        statusRef.current === 'active' &&
        list.length > 0 &&
        !autoFinishTriggeredRef.current
      ) {
        autoFinishTriggeredRef.current = true;
        void callbacksRef.current.onFinishSession(sessionId);
      }
    } else if (mode === 'speed_duel') {
      const pairs = buildAndFoldSpeedDuelPairs(list, sortedMoves, session.duelClockSeconds || 60);
      payload = {
        ...payload,
        duelPairs: pairs,
      };
      sig += `:${pairs.map((p) => `${p.turnCount}-${p.winnerUid || ''}`).join(',')}`;
    } else if (mode === 'relay_chain') {
      const relayTeams = foldRelayChainMoves(list, sortedMoves);
      payload = {
        ...payload,
        relayTeams,
      };
      sig += `:${Object.values(relayTeams)
        .map((t) => `${t.completedLocks}-${t.stageIndex}`)
        .join(',')}`;
    }

    if (!force && sig === lastArenaSignatureRef.current) return;
    lastArenaSignatureRef.current = sig;
    lastArenaPublishedAtRef.current = Date.now();
    try {
      await setDoc(doc(db, 'liveSessions', sessionId, 'summary', 'arena'), payload);
    } catch (error) {
      console.warn(`Arena summary publish skipped for liveSessions/${sessionId}:`, error);
    }
  };

  const scheduleArenaSummaryPublish = (list: SessionParticipant[], moves: ChallengeMoveDoc[]) => {
    const mode = session.gameMode;
    if (!isNewChallengeMode(mode) || mode === 'spot_bug') return;
    const elapsed = Date.now() - lastArenaPublishedAtRef.current;
    if (elapsed >= 600) {
      void publishArenaSummary(list, moves, false);
    } else if (!arenaPublishTimerRef.current) {
      arenaPublishTimerRef.current = setTimeout(() => {
        arenaPublishTimerRef.current = null;
        void publishArenaSummary(latestParticipantsRef.current, latestMovesRef.current, false);
      }, 600 - elapsed);
    }
  };

  // 1) Participants subscription (stable per sessionId; does not resubscribe on status change)
  useEffect(() => {
    if (!userId || !sessionId) return;
    let isDisposed = false;

    const participantsQuery = query(
      collection(db, 'liveSessions', sessionId, 'participants'),
      where('sessionId', '==', sessionId)
    );
    let isFirstSnapshot = true;

    const handleListUpdate = (list: SessionParticipant[]) => {
      if (isDisposed) return;
      callbacksRef.current.onParticipantsChange(sessionId, list);

      const currentStatus = statusRef.current;
      const finishedCount = list.reduce((acc, p) => acc + (p.finished ? 1 : 0), 0);
      const fastSummaryNeeded =
        isTeamBasedLiveMode(session.gameMode) ||
        session.gameMode === 'point_heist' ||
        session.gameMode === 'boss_raid' ||
        session.gameMode === 'speed_duel';
      if (currentStatus === 'finished') {
        void publishSummaryLeaderboard(list, false);
      } else if (
        currentStatus === 'waiting' ||
        (currentStatus === 'active' && (finishedCount > 0 || fastSummaryNeeded))
      ) {
        const minIntervalMs = fastSummaryNeeded ? 1500 : 5000;
        const elapsed = Date.now() - lastSummaryPublishedAtRef.current;
        if (elapsed >= minIntervalMs) {
          void publishSummaryLeaderboard(list, false);
        } else if (!summaryPublishTimerRef.current) {
          summaryPublishTimerRef.current = setTimeout(() => {
            summaryPublishTimerRef.current = null;
            if (!isDisposed) {
              void publishSummaryLeaderboard(latestParticipantsRef.current, false);
            }
          }, minIntervalMs - elapsed);
        }
      }

      // Auto-finish when all joined participants finished
      if (
        currentStatus === 'active' &&
        list.length > 0 &&
        list.every((p) => p.finished) &&
        !autoFinishTriggeredRef.current
      ) {
        autoFinishTriggeredRef.current = true;
        void callbacksRef.current.onFinishSession(sessionId);
      }

      if (currentStatus === 'active' || currentStatus === 'finished') {
        scheduleArenaSummaryPublish(list, latestMovesRef.current);
      }
    };

    const unsubParticipants = onSnapshot(
      participantsQuery,
      (snap) => {
        if (isDisposed) return;
        const list = snap.docs.map((d) => d.data() as SessionParticipant);
        latestParticipantsRef.current = list;

        if (isFirstSnapshot || list.length <= 20) {
          isFirstSnapshot = false;
          if (participantsThrottleRef.current) {
            clearTimeout(participantsThrottleRef.current);
            participantsThrottleRef.current = null;
          }
          handleListUpdate(list);
          return;
        }

        if (!participantsThrottleRef.current) {
          participantsThrottleRef.current = setTimeout(() => {
            participantsThrottleRef.current = null;
            if (!isDisposed) {
              handleListUpdate(latestParticipantsRef.current);
            }
          }, 400);
        }
      },
      (error) => {
        if (isDisposed) return;
        const code = (error as { code?: string })?.code || '';
        console.warn(`Participants listener closed for liveSessions/${sessionId}:`, error);
        // If parent session was deleted or is no longer accessible, detach gracefully instead of crashing sibling rooms
        if (code === 'permission-denied') {
          callbacksRef.current.onSessionAccessLost?.(sessionId);
        }
      }
    );

    return () => {
      isDisposed = true;
      unsubParticipants();
      if (participantsThrottleRef.current) {
        clearTimeout(participantsThrottleRef.current);
        participantsThrottleRef.current = null;
      }
      if (summaryPublishTimerRef.current) {
        clearTimeout(summaryPublishTimerRef.current);
        summaryPublishTimerRef.current = null;
      }
    };
  }, [userId, sessionId]);

  // 1b) Challenge moves subscription for interactive arena modes
  useEffect(() => {
    const mode = session.gameMode;
    if (
      !userId ||
      !sessionId ||
      !isNewChallengeMode(mode) ||
      mode === 'spot_bug' ||
      (session.status !== 'active' && session.status !== 'finished')
    ) {
      return;
    }

    let isDisposed = false;
    const movesQuery = query(
      collection(db, 'liveSessions', sessionId, 'challengeMoves'),
      where('sessionId', '==', sessionId)
    );

    const unsubMoves = onSnapshot(
      movesQuery,
      (snap) => {
        if (isDisposed) return;
        const moves = snap.docs.map((d) => d.data() as ChallengeMoveDoc);
        latestMovesRef.current = moves;
        scheduleArenaSummaryPublish(latestParticipantsRef.current, moves);
      },
      (error) => {
        if (!isDisposed) {
          console.warn(`Challenge moves listener closed for liveSessions/${sessionId}:`, error);
        }
      }
    );

    return () => {
      isDisposed = true;
      unsubMoves();
      if (arenaPublishTimerRef.current) {
        clearTimeout(arenaPublishTimerRef.current);
        arenaPublishTimerRef.current = null;
      }
    };
  }, [userId, sessionId, session.gameMode, session.status]);

  // Reset autoFinish guard & publish final summary when status transitions
  useEffect(() => {
    if (session.status !== 'active') {
      autoFinishTriggeredRef.current = false;
    }
    if (session.status === 'active' || session.status === 'finished') {
      void publishArenaSummary(latestParticipantsRef.current, latestMovesRef.current, true);
    }
    if (session.status === 'finished' && latestParticipantsRef.current.length > 0) {
      void publishSummaryLeaderboard(latestParticipantsRef.current, false);
    }
  }, [session.status]);

  // 2) Synchronized pre-start countdown orchestrator (countdown -> active)
  useEffect(() => {
    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }

    if (session.status !== 'countdown') {
      autoActivatedRef.current = false;
      callbacksRef.current.onCountdownTick(sessionId, 0);
      return;
    }

    const totalSec = session.countdownSeconds || 5;
    const serverNowAtEffect = getServerNowMs();
    let startedAtMs = serverNowAtEffect;
    if (session.countdownStartedAt) {
      const serverMs = extractFirestoreMillis(session.countdownStartedAt, serverNowAtEffect);
      if (Math.abs(serverNowAtEffect - serverMs) < 15000) {
        startedAtMs = serverMs;
      }
    }

    const tick = () => {
      const elapsedSec = Math.max(0, Math.floor((getServerNowMs() - startedAtMs) / 1000));
      const rem = Math.max(0, totalSec - elapsedSec);
      callbacksRef.current.onCountdownTick(sessionId, rem);

      if (rem === 0 && !autoActivatedRef.current) {
        autoActivatedRef.current = true;
        if (countdownTimerRef.current) {
          clearInterval(countdownTimerRef.current);
          countdownTimerRef.current = null;
        }
        void callbacksRef.current.onActivateQuiz(sessionId);
      }
    };

    tick();
    countdownTimerRef.current = setInterval(tick, 200);

    return () => {
      if (countdownTimerRef.current) {
        clearInterval(countdownTimerRef.current);
        countdownTimerRef.current = null;
      }
    };
  }, [sessionId, session.status, session.countdownSeconds, session.countdownStartedAt]);

  // 3) Scheduled auto-launch timer (waiting + autoLaunchAtMs -> countdown)
  useEffect(() => {
    autoLaunchTriggeredRef.current = false;
    if (session.status !== 'waiting' || !session.autoLaunchAtMs || session.autoLaunchAtMs <= 0) {
      callbacksRef.current.onAutoLaunchTick(sessionId, null);
      return;
    }

    const targetMs = session.autoLaunchAtMs;
    // Ignore stale expired scheduled times from older sessions (> 60s in the past)
    if (getServerNowMs() - targetMs > MAX_AUTO_LAUNCH_PAST_GRACE_MS) {
      callbacksRef.current.onAutoLaunchTick(sessionId, null);
      return;
    }

    let isDisposed = false;
    let interval: ReturnType<typeof setInterval> | null = null;

    const updateRemaining = () => {
      const rem = Math.max(0, Math.ceil((targetMs - getServerNowMs()) / 1000));
      callbacksRef.current.onAutoLaunchTick(sessionId, rem);
      if (rem === 0 && !autoLaunchTriggeredRef.current) {
        autoLaunchTriggeredRef.current = true;
        void (async () => {
          try {
            const started = await callbacksRef.current.onStartCountdown(sessionId);
            if (started === false && !isDisposed) {
              if (interval) {
                clearInterval(interval);
                interval = null;
              }
              try {
                await updateDoc(doc(db, 'liveSessions', sessionId), {
                  autoLaunchAtMs: 0,
                  updatedAt: serverTimestamp(),
                });
              } catch (err) {
                console.warn(`Failed to clear autoLaunchAtMs for liveSessions/${sessionId}:`, err);
              } finally {
                if (!isDisposed) {
                  callbacksRef.current.onAutoLaunchTick(sessionId, null);
                  autoLaunchTriggeredRef.current = false;
                }
              }
            }
          } catch (err) {
            console.warn(`Scheduled auto-launch failed for liveSessions/${sessionId}:`, err);
            if (!isDisposed) {
              autoLaunchTriggeredRef.current = false;
            }
          }
        })();
      }
    };

    updateRemaining();
    interval = setInterval(updateRemaining, 250);
    return () => {
      isDisposed = true;
      if (interval) {
        clearInterval(interval);
        interval = null;
      }
    };
  }, [sessionId, session.status, session.autoLaunchAtMs]);

  return null;
};
