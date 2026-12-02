import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { StudentAchievement } from '../types';

const achievementCache = new Map<string, StudentAchievement | null>();

export function getCachedStudentAchievement(uid: string): StudentAchievement | null | undefined {
  return achievementCache.get(uid);
}

export async function fetchStudentAchievement(
  uid: string,
  forceRefresh = false
): Promise<StudentAchievement | null> {
  if (!uid || !/^[a-zA-Z0-9_\-]{1,128}$/.test(uid)) return null;
  if (!forceRefresh && achievementCache.has(uid)) {
    return achievementCache.get(uid) ?? null;
  }
  try {
    const snap = await getDoc(doc(db, 'studentAchievements', uid));
    const data = snap.exists() ? (snap.data() as StudentAchievement) : null;
    achievementCache.set(uid, data);
    return data;
  } catch (err) {
    console.warn('[studentAchievements] Failed to fetch achievement for', uid, err);
    return null;
  }
}

export async function fetchStudentAchievementsMap(
  uids: string[],
  forceRefresh = false
): Promise<Record<string, StudentAchievement>> {
  const unique = Array.from(
    new Set(uids.filter((id) => !!id && /^[a-zA-Z0-9_\-]{1,128}$/.test(id)))
  ).slice(0, 80);

  const entries = await Promise.all(
    unique.map(async (uid) => {
      const data = await fetchStudentAchievement(uid, forceRefresh);
      return [uid, data] as const;
    })
  );

  const result: Record<string, StudentAchievement> = {};
  for (const [uid, data] of entries) {
    if (data) result[uid] = data;
  }
  return result;
}

export interface GrantAchievementInput {
  uid: string;
  fullName: string;
  sessionId: string;
  sessionTitle: string;
  awardType: 'champion' | 'runner_up';
}

export async function grantTournamentAchievement({
  uid,
  fullName,
  sessionId,
  sessionTitle,
  awardType,
}: GrantAchievementInput): Promise<StudentAchievement | null> {
  if (!uid || !/^[a-zA-Z0-9_\-]{1,128}$/.test(uid)) return null;
  if (!sessionId || !/^[a-zA-Z0-9_\-]{4,64}$/.test(sessionId)) return null;

  const safeName = (fullName || 'تلميذ متميز').trim().slice(0, 80) || 'تلميذ متميز';
  const safeTitle = (sessionTitle || 'بطولة العجلة الإقصائية').trim().slice(0, 120) || 'بطولة العجلة الإقصائية';

  const ref = doc(db, 'studentAchievements', uid);
  try {
    const existingSnap = await getDoc(ref);
    const existing = existingSnap.exists() ? (existingSnap.data() as StudentAchievement) : null;

    const prevGold = existing?.goldStars ?? 0;
    const prevSilver = existing?.silverStars ?? 0;

    const nextGold = awardType === 'champion' ? Math.min(500, prevGold + 1) : prevGold;
    const nextSilver = awardType === 'runner_up' ? Math.min(500, prevSilver + 1) : prevSilver;

    const payload: StudentAchievement = {
      uid,
      fullName: safeName.length >= 2 ? safeName : `${safeName} .`,
      goldStars: nextGold,
      goldCups: nextGold,
      silverStars: nextSilver,
      silverCups: nextSilver,
      lastSessionId: sessionId,
      lastTitle: safeTitle,
      lastAwardType: awardType,
      updatedAt: serverTimestamp(),
    };

    await setDoc(ref, payload);
    achievementCache.set(uid, payload);
    return payload;
  } catch (err) {
    console.error('[studentAchievements] Failed to grant achievement:', err);
    return null;
  }
}
