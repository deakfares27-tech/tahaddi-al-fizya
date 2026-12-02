import { User as FirebaseUser } from 'firebase/auth';
import {
  extractSessionCodeFromUrl,
  extractStudentTabFromUrl,
  type StudentNotificationTab,
} from './routeHelpers';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { db } from '../firebase';
import {
  GradeLevel,
  LiveGameMode,
  StudentPushSubscription,
  TwoTeamArenaMode,
  getLiveGameModeDisplayLabel,
} from '../types';

const ADMIN_SUPERVISOR_EMAIL = 'faresphysique27@gmail.com';

export function isPushAdminUser(user: FirebaseUser | null): user is FirebaseUser {
  return Boolean(
    user &&
      user.emailVerified &&
      typeof user.email === 'string' &&
      user.email.trim().toLowerCase() === ADMIN_SUPERVISOR_EMAIL
  );
}

export async function ensureAppPushVapidConfig(
  user: FirebaseUser | null
): Promise<{ publicKey: string } | null> {
  if (!isPushAdminUser(user)) return null;

  try {
    const publicRef = doc(db, 'appPushConfig', 'public');
    const [publicSnap, idToken] = await Promise.all([
      getDoc(publicRef),
      user.getIdToken(),
    ]);

    const res = await fetch('/api/push/ensure-config', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
    });

    if (res.ok) {
      const generated = (await res.json()) as { publicKey?: string };
      const pub = (generated.publicKey || '').trim();
      if (pub.length >= 60) {
        if (!publicSnap.exists() || String(publicSnap.data()?.publicKey || '').trim() !== pub) {
          await setDoc(publicRef, {
            publicKey: pub,
            updatedAt: serverTimestamp(),
          });
        }
        return { publicKey: pub };
      }
    }

    if (publicSnap.exists()) {
      const existingPub = String(publicSnap.data()?.publicKey || '').trim();
      if (existingPub.length >= 60) {
        return { publicKey: existingPub };
      }
    }

    return null;
  } catch (err) {
    console.warn('[pushSync] Failed to ensure VAPID config:', err);
    return null;
  }
}

export interface PushSessionDescriptor {
  sessionId: string;
  title: string;
  level: GradeLevel;
  gameMode?: LiveGameMode;
  arenaTheme?: TwoTeamArenaMode;
}

export async function dispatchChallengeWebPush(
  user: FirebaseUser | null,
  sessions: PushSessionDescriptor[]
): Promise<{
  sent: number;
  totalTargets: number;
  fcmConfigMissing?: boolean;
  fcmTargets?: number;
}> {
  if (!isPushAdminUser(user) || sessions.length === 0) {
    return { sent: 0, totalTargets: 0 };
  }

  try {
    const [vapidConfig, idToken] = await Promise.all([
      ensureAppPushVapidConfig(user),
      user.getIdToken(),
    ]);
    if (!vapidConfig?.publicKey) {
      return { sent: 0, totalTargets: 0 };
    }

    const uniqueLevels = Array.from(new Set(sessions.map((s) => s.level))).slice(0, 4);
    if (uniqueLevels.length === 0) {
      return { sent: 0, totalTargets: 0 };
    }

    const subsSnap = await getDocs(
      query(
        collection(db, 'studentPushSubscriptions'),
        where('level', 'in', uniqueLevels)
      )
    );

    const allSubs = subsSnap.docs
      .map((d) => d.data() as StudentPushSubscription)
      .filter((s) =>
        Boolean(
          s.uid &&
            ((s.endpoint && s.p256dh && s.auth) ||
              (typeof s.fcmToken === 'string' && s.fcmToken.length >= 20))
        )
      );

    if (allSubs.length === 0) {
      return { sent: 0, totalTargets: 0 };
    }

    let totalSent = 0;
    let totalTargets = 0;
    let fcmConfigMissing = false;
    let fcmTargets = 0;
    const expiredUids = new Set<string>();

    await Promise.all(
      sessions.map(async (target) => {
        const matchingSubs = allSubs.filter((s) => s.level === target.level);
        if (matchingSubs.length === 0) return;

        totalTargets += matchingSubs.length;
        const modeLabel =
          getLiveGameModeDisplayLabel(target.gameMode, target.arenaTheme) || 'تحدٍّ مباشر';

        const webSubs = matchingSubs
          .filter((s) => Boolean(s.endpoint && s.p256dh && s.auth))
          .map((s) => ({
            uid: s.uid,
            endpoint: s.endpoint as string,
            p256dh: s.p256dh as string,
            auth: s.auth as string,
          }));
        const fcmTokens = matchingSubs
          .filter((s) => typeof s.fcmToken === 'string' && s.fcmToken.length >= 20)
          .map((s) => ({
            uid: s.uid,
            token: s.fcmToken as string,
          }));

        const resp = await fetch('/api/push/send', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            sessionId: target.sessionId,
            title: `تحدٍّ فيزيائي مفتوح: ${target.title}`,
            body: `${modeLabel} · الرمز: ${target.sessionId} — اضغط للدخول فوراً`,
            url: `/?student_app=1&session=${encodeURIComponent(target.sessionId)}`,
            subscriptions: webSubs,
            fcmTokens,
          }),
        });

        if (!resp.ok) return;
        const result = (await resp.json()) as {
          sent?: number;
          fcmConfigMissing?: boolean;
          fcmTargets?: number;
          expiredUserIds?: string[];
        };
        totalSent += Number(result.sent || 0);
        if (result.fcmConfigMissing) fcmConfigMissing = true;
        fcmTargets += Number(result.fcmTargets || 0);
        if (Array.isArray(result.expiredUserIds)) {
          result.expiredUserIds.forEach((uid) => expiredUids.add(uid));
        }
      })
    );

    if (expiredUids.size > 0) {
      await Promise.all(
        Array.from(expiredUids).map((uid) =>
          deleteDoc(doc(db, 'studentPushSubscriptions', uid)).catch(() => null)
        )
      );
    }

    return { sent: totalSent, totalTargets, fcmConfigMissing, fcmTargets };
  } catch (err) {
    console.warn('[pushSync] Failed to dispatch web push:', err);
    return { sent: 0, totalTargets: 0 };
  }
}

export interface CustomWebPushPayload {
  title: string;
  body: string;
  targetLevel: 'all' | GradeLevel | 'direct';
  targetUid?: string;
  url?: string;
  tag?: string;
  sessionId?: string;
  tab?: StudentNotificationTab;
}

function resolveCustomPushTab(payload: CustomWebPushPayload): StudentNotificationTab {
  if (
    payload.tab === 'notifications' ||
    payload.tab === 'messages' ||
    payload.tab === 'polls'
  ) {
    return payload.tab;
  }
  if (payload.url) {
    try {
      const parsed = new URL(payload.url, 'https://localhost');
      const fromUrl = extractStudentTabFromUrl(parsed.search, parsed.hash);
      if (fromUrl) return fromUrl;
    } catch {
      const fromUrl = extractStudentTabFromUrl(payload.url, '');
      if (fromUrl) return fromUrl;
    }
  }
  const tag = (payload.tag || '').trim().toLowerCase();
  if (tag.startsWith('poll_') || payload.title.includes('استفتاء')) {
    return 'polls';
  }
  if (tag.startsWith('msg_') && !payload.title.includes('إشعار')) {
    return 'messages';
  }
  return 'notifications';
}

function resolveCustomPushSessionId(payload: CustomWebPushPayload): string {
  const raw = typeof payload.sessionId === 'string' ? payload.sessionId.trim() : '';
  if (raw) {
    const cleaned = raw.toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (cleaned.length >= 4 && !/^(STUDENT[-_]?ALERT|CHALLENGE[-_]?)/i.test(cleaned)) {
      return cleaned;
    }
  }
  if (payload.url) {
    try {
      const parsed = new URL(payload.url, 'https://localhost');
      const fromUrl = extractSessionCodeFromUrl(parsed.search, parsed.hash, parsed.pathname);
      if (fromUrl) return fromUrl;
    } catch {
      const fromUrl = extractSessionCodeFromUrl('', '', payload.url);
      if (fromUrl) return fromUrl;
    }
  }
  return '';
}

function buildCustomPushUrl(
  rawUrl: string | undefined,
  sessionId: string,
  tab: StudentNotificationTab
): string {
  const base = rawUrl && rawUrl.trim().startsWith('/') && !rawUrl.trim().startsWith('//')
    ? rawUrl.trim()
    : '/?student_app=1';
  try {
    const parsed = new URL(base, 'https://localhost');
    if (sessionId && !parsed.searchParams.get('session')) {
      parsed.searchParams.set('session', sessionId);
    } else if (!sessionId && !parsed.searchParams.get('tab')) {
      parsed.searchParams.set('tab', tab);
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return sessionId
      ? `/?student_app=1&session=${encodeURIComponent(sessionId)}`
      : `/?student_app=1&tab=${encodeURIComponent(tab)}`;
  }
}

export async function dispatchCustomWebPush(
  user: FirebaseUser | null,
  payload: CustomWebPushPayload
): Promise<{ sent: number; totalTargets: number }> {
  if (!isPushAdminUser(user)) {
    return { sent: 0, totalTargets: 0 };
  }

  try {
    const [vapidConfig, idToken] = await Promise.all([
      ensureAppPushVapidConfig(user),
      user.getIdToken(),
    ]);
    if (!vapidConfig?.publicKey) {
      return { sent: 0, totalTargets: 0 };
    }

    const isValidSub = (s: StudentPushSubscription | null | undefined): s is StudentPushSubscription =>
      Boolean(
        s &&
          s.uid &&
          ((s.endpoint && s.p256dh && s.auth) ||
            (typeof s.fcmToken === 'string' && s.fcmToken.length >= 20))
      );

    let matchingSubs: StudentPushSubscription[] = [];
    if (payload.targetLevel === 'direct' && payload.targetUid) {
      const subSnap = await getDoc(doc(db, 'studentPushSubscriptions', payload.targetUid));
      if (subSnap.exists()) {
        const sub = subSnap.data() as StudentPushSubscription;
        if (isValidSub(sub)) {
          matchingSubs = [sub];
        }
      }
    } else {
      const levelsToQuery: GradeLevel[] =
        payload.targetLevel === 'all' || payload.targetLevel === 'direct'
          ? ['1am', '2am', '3am', '4am']
          : [payload.targetLevel];
      const subsSnap = await getDocs(
        query(
          collection(db, 'studentPushSubscriptions'),
          where('level', 'in', levelsToQuery)
        )
      );
      matchingSubs = subsSnap.docs
        .map((d) => d.data() as StudentPushSubscription)
        .filter(isValidSub);
    }

    if (matchingSubs.length === 0) {
      return { sent: 0, totalTargets: 0 };
    }

    const webSubs = matchingSubs
      .filter((s) => Boolean(s.endpoint && s.p256dh && s.auth))
      .map((s) => ({
        uid: s.uid,
        endpoint: s.endpoint as string,
        p256dh: s.p256dh as string,
        auth: s.auth as string,
      }));
    const fcmTokens = matchingSubs
      .filter((s) => typeof s.fcmToken === 'string' && s.fcmToken.length >= 20)
      .map((s) => ({
        uid: s.uid,
        token: s.fcmToken as string,
      }));

    const resolvedSessionId = resolveCustomPushSessionId(payload);
    const resolvedTab = resolveCustomPushTab(payload);
    const resolvedUrl = buildCustomPushUrl(payload.url, resolvedSessionId, resolvedTab);

    const resp = await fetch('/api/push/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        sessionId: resolvedSessionId,
        tab: resolvedTab,
        title: payload.title,
        body: payload.body,
        url: resolvedUrl,
        subscriptions: webSubs,
        fcmTokens,
      }),
    });

    if (!resp.ok) {
      return { sent: 0, totalTargets: matchingSubs.length };
    }

    const result = (await resp.json()) as {
      sent?: number;
      expiredUserIds?: string[];
    };

    if (Array.isArray(result.expiredUserIds) && result.expiredUserIds.length > 0) {
      await Promise.all(
        result.expiredUserIds.map((uid) =>
          deleteDoc(doc(db, 'studentPushSubscriptions', uid)).catch(() => null)
        )
      );
    }

    return {
      sent: Number(result.sent || 0),
      totalTargets: matchingSubs.length,
    };
  } catch (err) {
    console.warn('[pushSync] Failed to dispatch custom web push:', err);
    return { sent: 0, totalTargets: 0 };
  }
}

