import { Question, QuestionType } from '../types';

export function fisherYatesShuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function groupByTypeShuffled(candidates: Question[]): Map<QuestionType, Question[]> {
  const grouped = new Map<QuestionType, Question[]>();
  candidates.forEach((q) => {
    const t: QuestionType = q.type || 'mcq';
    const list = grouped.get(t);
    if (list) {
      list.push(q);
    } else {
      grouped.set(t, [q]);
    }
  });
  grouped.forEach((list, t) => {
    grouped.set(t, fisherYatesShuffle(list));
  });
  return grouped;
}

function drawBalancedFromCandidates(candidates: Question[], needed: number): Question[] {
  if (needed <= 0 || candidates.length === 0) return [];
  const grouped = groupByTypeShuffled(candidates);
  const picked: Question[] = [];

  while (picked.length < needed && grouped.size > 0) {
    const activeTypes = fisherYatesShuffle(Array.from(grouped.keys()));
    for (const qType of activeTypes) {
      if (picked.length >= needed) break;
      const bucket = grouped.get(qType);
      if (!bucket || bucket.length === 0) {
        grouped.delete(qType);
        continue;
      }
      const nextQ = bucket.pop();
      if (nextQ) picked.push(nextQ);
      if (bucket.length === 0) {
        grouped.delete(qType);
      }
    }
  }

  return fisherYatesShuffle(picked);
}

/**
 * Picks `count` questions balancing randomly across all available QuestionTypes
 * while prioritizing questions that have NOT appeared in earlier rounds.
 */
export function pickBalancedRandomBatch(
  pool: Question[],
  count: number,
  usedIds: number[]
): { selected: Question[]; nextUsedIds: number[]; cycleReset: boolean } {
  if (pool.length === 0 || count <= 0) {
    return { selected: [], nextUsedIds: usedIds, cycleReset: false };
  }

  const targetCount = Math.min(count, pool.length);
  const usedSet = new Set(usedIds);
  const unseen = pool.filter((q) => !usedSet.has(q.id));

  if (unseen.length >= targetCount) {
    const selected = drawBalancedFromCandidates(unseen, targetCount);
    const nextUsedSet = new Set(usedIds);
    selected.forEach((q) => nextUsedSet.add(q.id));
    return {
      selected,
      nextUsedIds: Array.from(nextUsedSet),
      cycleReset: false,
    };
  }

  // Take every remaining unseen question first, then fill the rest from a fresh cycle
  const firstPart = drawBalancedFromCandidates(unseen, unseen.length);
  const firstIds = new Set(firstPart.map((q) => q.id));
  const refillPool = pool.filter((q) => !firstIds.has(q.id));
  const remainingNeeded = targetCount - firstPart.length;
  const secondPart = drawBalancedFromCandidates(refillPool, remainingNeeded);

  const poolIdSet = new Set(pool.map((q) => q.id));
  const preservedOtherIds = usedIds.filter((id) => !poolIdSet.has(id));

  return {
    selected: fisherYatesShuffle([...firstPart, ...secondPart]),
    nextUsedIds: Array.from(
      new Set([
        ...preservedOtherIds,
        ...firstPart.map((q) => q.id),
        ...secondPart.map((q) => q.id),
      ])
    ),
    cycleReset: true,
  };
}

/**
 * Picks a single random unseen question while giving all available QuestionTypes
 * equal random weight and avoiding repeating the exact previous type when possible.
 */
export function pickRandomSingleBalanced(
  pool: Question[],
  askedIds: number[],
  lastType?: QuestionType | null
): { chosen: Question; nextAskedIds: number[]; cycleReset: boolean } {
  const askedSet = new Set(askedIds);
  const unseen = pool.filter((q) => !askedSet.has(q.id));
  const cycleReset = unseen.length === 0;
  const candidates = unseen.length > 0 ? unseen : pool;

  const grouped = groupByTypeShuffled(candidates);
  const allTypes = Array.from(grouped.keys());
  const preferredTypes =
    lastType && allTypes.length > 1 ? allTypes.filter((t) => t !== lastType) : allTypes;

  const chosenType = preferredTypes[Math.floor(Math.random() * preferredTypes.length)];
  const bucket = grouped.get(chosenType) || candidates;
  const chosen = bucket[Math.floor(Math.random() * bucket.length)];

  if (!cycleReset) {
    return {
      chosen,
      nextAskedIds: Array.from(new Set([...askedIds, chosen.id])),
      cycleReset: false,
    };
  }

  // Reset only IDs belonging to the current pool so other levels keep their seen history
  const poolIdSet = new Set(pool.map((q) => q.id));
  const preservedOtherIds = askedIds.filter((id) => !poolIdSet.has(id));
  return {
    chosen,
    nextAskedIds: [...preservedOtherIds, chosen.id],
    cycleReset: true,
  };
}

/**
 * Picks an exact requested number of questions for each QuestionType,
 * prioritizing unseen questions per type and shuffling the final batch.
 */
export function pickCustomPerTypeBatch(
  pool: Question[],
  countsByType: Partial<Record<QuestionType, number>>,
  usedIds: number[],
  maxTotal = 200
): { selected: Question[]; nextUsedIds: number[]; cycleReset: boolean } {
  if (pool.length === 0) {
    return { selected: [], nextUsedIds: usedIds, cycleReset: false };
  }

  const usedSet = new Set(usedIds);
  const nextUsedSet = new Set(usedIds);
  const selected: Question[] = [];
  let anyCycleReset = false;

  const allTypes: QuestionType[] = [
    'mcq',
    'true_false',
    'matching',
    'drag_fill',
    'drag_word',
    'classify',
    'ordering',
    'find_error',
  ];

  for (const qType of allTypes) {
    const remainingCap = Math.max(0, maxTotal - selected.length);
    if (remainingCap === 0) break;

    const requested = Math.max(0, Math.floor(Number(countsByType[qType]) || 0));
    if (requested === 0) continue;

    const typePool = pool.filter((q) => (q.type || 'mcq') === qType);
    if (typePool.length === 0) continue;

    const targetCount = Math.min(requested, typePool.length, remainingCap);
    const unseen = fisherYatesShuffle(typePool.filter((q) => !usedSet.has(q.id)));

    if (unseen.length >= targetCount) {
      const picked = unseen.slice(0, targetCount);
      picked.forEach((q) => {
        selected.push(q);
        nextUsedSet.add(q.id);
      });
    } else {
      anyCycleReset = true;
      const firstPart = unseen;
      const firstIds = new Set(firstPart.map((q) => q.id));
      const refillPool = fisherYatesShuffle(typePool.filter((q) => !firstIds.has(q.id)));
      const secondPart = refillPool.slice(0, targetCount - firstPart.length);

      // Reset seen history only for this type so other types retain their unseen tracking
      typePool.forEach((q) => nextUsedSet.delete(q.id));
      firstPart.forEach((q) => nextUsedSet.add(q.id));
      secondPart.forEach((q) => nextUsedSet.add(q.id));

      selected.push(...firstPart, ...secondPart);
    }
  }

  return {
    selected: fisherYatesShuffle(selected),
    nextUsedIds: Array.from(nextUsedSet),
    cycleReset: anyCycleReset,
  };
}

/**
 * Picks a matched pair of SIMILAR questions (same QuestionType and level, distinct IDs
 * whenever available) for two opposing teams simultaneously, while ensuring neither
 * team repeats questions it has already seen (`مختلفة بالنسبة لنفس الفريق`).
 */
export function pickMatchedQuestionPair(
  pool: Question[],
  teamAAskedIds: number[],
  teamBAskedIds: number[],
  lastType?: QuestionType | null
): {
  questionA: Question;
  questionB: Question;
  nextTeamAAskedIds: number[];
  nextTeamBAskedIds: number[];
  matchedType: QuestionType;
} {
  if (pool.length === 0) {
    throw new Error('pickMatchedQuestionPair: question pool must not be empty');
  }

  if (pool.length === 1) {
    const only = pool[0];
    return {
      questionA: only,
      questionB: only,
      nextTeamAAskedIds: [only.id],
      nextTeamBAskedIds: [only.id],
      matchedType: only.type || 'mcq',
    };
  }

  const askedASet = new Set(teamAAskedIds);
  const askedBSet = new Set(teamBAskedIds);
  const poolIdSet = new Set(pool.map((q) => q.id));

  const unseenA = pool.filter((q) => !askedASet.has(q.id));
  const unseenB = pool.filter((q) => !askedBSet.has(q.id));

  const resetA = unseenA.length === 0;
  const resetB = unseenB.length === 0;
  const candidatesA = resetA ? pool : unseenA;
  const candidatesB = resetB ? pool : unseenB;

  const groupedA = groupByTypeShuffled(candidatesA);
  const groupedB = groupByTypeShuffled(candidatesB);

  // Types where both teams have an unseen question AND can receive distinct questions of the same type
  const matchedTypes = Array.from(groupedA.keys()).filter((t) => {
    const listA = groupedA.get(t) || [];
    const listB = groupedB.get(t) || [];
    if (listA.length === 0 || listB.length === 0) return false;
    return listA.some((qa) => listB.some((qb) => qb.id !== qa.id));
  });

  // Secondary: types where both teams have a question in the overall pool of the same type
  const poolGrouped = groupByTypeShuffled(pool);
  const sameTypePoolTypes = Array.from(poolGrouped.keys()).filter(
    (t) => (poolGrouped.get(t)?.length || 0) >= 2
  );

  let questionA: Question;
  let questionB: Question;

  if (matchedTypes.length > 0) {
    const preferred =
      lastType && matchedTypes.length > 1
        ? matchedTypes.filter((t) => t !== lastType)
        : matchedTypes;
    const chosenType = preferred[Math.floor(Math.random() * preferred.length)];
    const listA = groupedA.get(chosenType) || [];
    const listB = groupedB.get(chosenType) || [];

    // Pick questionA such that listB has at least one distinct counterpart
    const validA = listA.filter((qa) => listB.some((qb) => qb.id !== qa.id));
    questionA = validA[Math.floor(Math.random() * validA.length)] || listA[0];
    const validB = listB.filter((qb) => qb.id !== questionA.id);
    questionB = validB[Math.floor(Math.random() * validB.length)] || listB[0];
  } else if (sameTypePoolTypes.length > 0) {
    // Keep types strictly matched across the two teams, favoring unseen items per team
    const preferred =
      lastType && sameTypePoolTypes.length > 1
        ? sameTypePoolTypes.filter((t) => t !== lastType)
        : sameTypePoolTypes;
    const chosenType = preferred[Math.floor(Math.random() * preferred.length)];
    const typeUnseenA = groupedA.get(chosenType) || [];
    const typeUnseenB = groupedB.get(chosenType) || [];
    const typeAll = poolGrouped.get(chosenType) || pool;

    questionA =
      typeUnseenA[0] || typeAll[Math.floor(Math.random() * typeAll.length)];
    const distinctUnseenB = typeUnseenB.filter((qb) => qb.id !== questionA.id);
    const distinctAllB = typeAll.filter((qb) => qb.id !== questionA.id);
    questionB = distinctUnseenB[0] || distinctAllB[0] || typeAll[0];
  } else {
    // Fallback when pool has only 1 question per type: pick distinct unseen questions
    const shuffledA = fisherYatesShuffle(candidatesA);
    const shuffledB = fisherYatesShuffle(candidatesB);
    questionA = shuffledA[0];
    questionB =
      shuffledB.find((qb) => qb.id !== questionA.id) ||
      pool.find((qb) => qb.id !== questionA.id) ||
      shuffledB[0];
  }

  const nextTeamAAskedIds = resetA
    ? [...teamAAskedIds.filter((id) => !poolIdSet.has(id)), questionA.id]
    : Array.from(new Set([...teamAAskedIds, questionA.id]));

  const nextTeamBAskedIds = resetB
    ? [...teamBAskedIds.filter((id) => !poolIdSet.has(id)), questionB.id]
    : Array.from(new Set([...teamBAskedIds, questionB.id]));

  return {
    questionA,
    questionB,
    nextTeamAAskedIds,
    nextTeamBAskedIds,
    matchedType: questionA.type || 'mcq',
  };
}

function stableSeatHash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/**
 * Computes a deterministic seat rank (0, 1, 2, ...) for a student within their team
 * in multiplayer Tug of War.
 * - Members of the SAME team get distinct seat ranks (0, 1, 2...) -> different questions at the same time.
 * - Opposing teams' seat #k members share the same seat rank -> matched/similar questions at the same time.
 */
export function getTugOfWarSeatOffset(
  sessionId: string,
  participantId: string,
  teamId: string | undefined,
  rankings: Array<{ id: string; tid?: string }> | undefined,
  totalQuestions: number
): number {
  const safeTotal = Math.max(1, totalQuestions);
  if (teamId && rankings && rankings.length > 0) {
    const teamMemberIds = Array.from(
      new Set([
        ...rankings.filter((r) => r.tid === teamId).map((r) => r.id),
        participantId,
      ])
    ).sort();
    const seatIdx = teamMemberIds.indexOf(participantId);
    if (seatIdx >= 0) {
      return seatIdx % safeTotal;
    }
  }
  return stableSeatHash(`${sessionId}:${participantId}`) % safeTotal;
}

/**
 * Maps a student's logical progress step (0..N-1) to a question index using their team seat offset.
 * Visits every question in the session exactly once with zero repeats for the student.
 */
export function getMappedTugQuestionIndex(
  step: number,
  totalQuestions: number,
  seatOffset: number
): number {
  if (totalQuestions <= 0) return 0;
  if (step < 0 || step >= totalQuestions) return step;
  const normalizedOffset = ((seatOffset % totalQuestions) + totalQuestions) % totalQuestions;
  return (step + normalizedOffset) % totalQuestions;
}


