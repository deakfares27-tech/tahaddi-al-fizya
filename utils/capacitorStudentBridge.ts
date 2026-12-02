import {
  extractExamCodeFromUrl,
  extractSessionCodeFromUrl,
  extractStudentTabFromUrl,
  type StudentNotificationTab,
} from './routeHelpers';

export interface NotificationRoomTarget {
  sessionId?: string;
  examId?: string;
  tab?: StudentNotificationTab;
}

const CHALLENGE_CHANNEL_ID = 'challenge_invites';
const POPPED_CHALLENGE_NOTIFS_STORAGE_KEY = 'istijwabi_popped_challenge_notifs_v1';
const MAX_POPPED_CHALLENGE_ENTRIES = 100;
const NON_ROOM_TAG_PATTERN =
  /^(STUDENT[-_]?ALERT|CHALLENGE[-_]?(INVITE|STATUS)|MSG_|POLL_|SUG_|NOTIF)/i;
let channelInitialized = false;
let nextLocalNotificationId = 1;
const poppedChallengeNotifsMemory = new Set<string>();
let poppedChallengeNotifsLoaded = false;

function ensurePoppedChallengeNotifsLoaded(): void {
  if (poppedChallengeNotifsLoaded) return;
  poppedChallengeNotifsLoaded = true;
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const raw = window.localStorage.getItem(POPPED_CHALLENGE_NOTIFS_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      parsed
        .filter((entry): entry is string => typeof entry === 'string' && entry.length > 0)
        .slice(-MAX_POPPED_CHALLENGE_ENTRIES)
        .forEach((entry) => poppedChallengeNotifsMemory.add(entry));
    }
  } catch {
    // ignore storage errors
  }
}

export function claimChallengeNotificationPopup(sessionId: string, pingNonce = 0): boolean {
  const cleanSession =
    typeof sessionId === 'string'
      ? sessionId.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '')
      : '';
  if (!cleanSession) return true;

  const normalizedNonce =
    typeof pingNonce === 'number' && Number.isFinite(pingNonce) && pingNonce >= 0
      ? Math.floor(pingNonce)
      : 0;
  const key = `${cleanSession}:${normalizedNonce}`;

  ensurePoppedChallengeNotifsLoaded();
  if (poppedChallengeNotifsMemory.has(key)) {
    return false;
  }

  poppedChallengeNotifsMemory.add(key);
  if (poppedChallengeNotifsMemory.size > MAX_POPPED_CHALLENGE_ENTRIES) {
    const trimmed = Array.from(poppedChallengeNotifsMemory).slice(-MAX_POPPED_CHALLENGE_ENTRIES);
    poppedChallengeNotifsMemory.clear();
    trimmed.forEach((entry) => poppedChallengeNotifsMemory.add(entry));
  }

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(
        POPPED_CHALLENGE_NOTIFS_STORAGE_KEY,
        JSON.stringify(Array.from(poppedChallengeNotifsMemory).slice(-MAX_POPPED_CHALLENGE_ENTRIES))
      );
    } catch {
      // ignore storage quota errors
    }
  }

  return true;
}

function computeDeterministicNotificationId(key: string): number {
  let hash = 2166136261;
  for (let i = 0; i < key.length; i += 1) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const positive = hash >>> 0;
  return (positive % 1_999_999_000) + 1000;
}

function getNextLocalNotificationId(): number {
  const id = nextLocalNotificationId;
  nextLocalNotificationId = id >= 2_000_000_000 ? 1 : id + 1;
  return id;
}

function normalizeNotificationTab(raw: unknown): StudentNotificationTab | undefined {
  if (typeof raw !== 'string') return undefined;
  const val = raw.trim().toLowerCase();
  if (val === 'notifications' || val === 'messages' || val === 'polls') {
    return val;
  }
  return undefined;
}

function isValidRoomSessionCode(code: string): boolean {
  return Boolean(
    code &&
      code.length >= 4 &&
      !code.startsWith('EX') &&
      !NON_ROOM_TAG_PATTERN.test(code)
  );
}

export function isCapacitorNativeApp(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const cap = (window as unknown as {
      Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string };
    }).Capacitor;
    if (!cap) return false;
    if (typeof cap.isNativePlatform === 'function') {
      return Boolean(cap.isNativePlatform());
    }
    const platform = typeof cap.getPlatform === 'function' ? cap.getPlatform() : '';
    return platform === 'android' || platform === 'ios';
  } catch {
    return false;
  }
}

export function extractRoomTargetFromRaw(
  rawUrl?: unknown,
  rawSessionId?: unknown,
  rawExamId?: unknown,
  rawTab?: unknown
): NotificationRoomTarget | null {
  let tab = normalizeNotificationTab(rawTab);
  let urlExam = '';
  let urlSession = '';

  if (typeof rawUrl === 'string' && rawUrl.trim()) {
    try {
      const parsed = new URL(rawUrl.trim(), 'https://localhost');
      if (!tab) {
        tab = extractStudentTabFromUrl(parsed.search, parsed.hash);
      }
      urlExam = extractExamCodeFromUrl(parsed.search, parsed.hash, parsed.pathname);
      urlSession = extractSessionCodeFromUrl(parsed.search, parsed.hash, parsed.pathname);
    } catch {
      if (!tab) {
        tab = extractStudentTabFromUrl(rawUrl.trim(), '');
      }
      urlExam = extractExamCodeFromUrl('', '', rawUrl.trim());
      urlSession = extractSessionCodeFromUrl('', '', rawUrl.trim());
    }
  }

  const cleanSession =
    typeof rawSessionId === 'string'
      ? rawSessionId.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '')
      : '';
  if (isValidRoomSessionCode(cleanSession)) {
    return tab ? { sessionId: cleanSession, tab } : { sessionId: cleanSession };
  }

  const cleanExam =
    typeof rawExamId === 'string'
      ? rawExamId.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '')
      : '';
  if (cleanExam && cleanExam.length >= 4 && !NON_ROOM_TAG_PATTERN.test(cleanExam)) {
    return tab ? { examId: cleanExam, tab } : { examId: cleanExam };
  }

  if (urlExam && !NON_ROOM_TAG_PATTERN.test(urlExam)) {
    return tab ? { examId: urlExam, tab } : { examId: urlExam };
  }
  if (isValidRoomSessionCode(urlSession)) {
    return tab ? { sessionId: urlSession, tab } : { sessionId: urlSession };
  }

  if (cleanSession.startsWith('EX') && cleanSession.length >= 4) {
    return tab ? { examId: cleanSession, tab } : { examId: cleanSession };
  }
  if (tab) {
    return { tab };
  }
  return null;
}

export async function ensureAndroidChallengeChannel(): Promise<void> {
  if (!isCapacitorNativeApp() || channelInitialized) return;
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    await LocalNotifications.createChannel({
      id: CHALLENGE_CHANNEL_ID,
      name: 'إشعارات التحديات المباشرة',
      description: 'تنبيهات فورية عند فتح غرف المسابقات الفيزيائية المباشرة',
      importance: 5,
      visibility: 1,
      sound: 'default',
      vibration: true,
      lights: true,
      lightColor: '#0F766E',
    });
    channelInitialized = true;
  } catch (err) {
    console.warn('[capacitorStudentBridge] Failed to create notification channel:', err);
  }
}

export async function showCapacitorLocalChallengeNotification(
  title: string,
  body: string,
  sessionIdOrTarget: string | (NotificationRoomTarget & { url?: string }) = '',
  extraOpts?: { examId?: string; url?: string; tab?: StudentNotificationTab }
): Promise<void> {
  if (!isCapacitorNativeApp()) return;
  try {
    await ensureAndroidChallengeChannel();
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    let perm = await LocalNotifications.checkPermissions();
    if (perm.display === 'prompt' || perm.display === 'prompt-with-rationale') {
      perm = await LocalNotifications.requestPermissions();
    }
    if (perm.display !== 'granted') return;

    const rawSession =
      typeof sessionIdOrTarget === 'string'
        ? sessionIdOrTarget
        : sessionIdOrTarget.sessionId || '';
    const rawExam =
      typeof sessionIdOrTarget === 'string'
        ? extraOpts?.examId || ''
        : sessionIdOrTarget.examId || extraOpts?.examId || '';
    const rawTab =
      typeof sessionIdOrTarget === 'string'
        ? extraOpts?.tab
        : sessionIdOrTarget.tab || extraOpts?.tab;
    const rawUrl =
      typeof sessionIdOrTarget === 'string'
        ? extraOpts?.url || ''
        : sessionIdOrTarget.url || extraOpts?.url || '';

    const cleanSessionCandidate = rawSession.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    const cleanSession = isValidRoomSessionCode(cleanSessionCandidate) ? cleanSessionCandidate : '';
    const cleanExamCandidate = rawExam.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    const cleanExam =
      cleanExamCandidate && cleanExamCandidate.length >= 4 && !NON_ROOM_TAG_PATTERN.test(cleanExamCandidate)
        ? cleanExamCandidate
        : '';
    const cleanTab = normalizeNotificationTab(rawTab);

    let resolvedUrl =
      rawUrl && rawUrl.startsWith('/') && !rawUrl.startsWith('//') ? rawUrl : '';
    if (!resolvedUrl) {
      if (cleanExam) {
        resolvedUrl = `/?student_app=1&exam=${encodeURIComponent(cleanExam)}`;
      } else if (cleanSession) {
        resolvedUrl = `/?student_app=1&session=${encodeURIComponent(cleanSession)}`;
      } else if (cleanTab) {
        resolvedUrl = `/?student_app=1&tab=${encodeURIComponent(cleanTab)}`;
      } else {
        resolvedUrl = '/?student_app=1';
      }
    }

    const deterministicKey = cleanSession
      ? `session:${cleanSession}`
      : cleanExam
      ? `exam:${cleanExam}`
      : cleanTab
      ? `tab:${cleanTab}`
      : '';
    const notifId = deterministicKey
      ? computeDeterministicNotificationId(deterministicKey)
      : getNextLocalNotificationId();
    await LocalNotifications.schedule({
      notifications: [
        {
          id: notifId,
          title,
          body,
          channelId: CHALLENGE_CHANNEL_ID,
          smallIcon: 'ic_notification',
          extra: {
            sessionId: cleanSession,
            examId: cleanExam,
            tab: cleanTab || '',
            url: resolvedUrl,
          },
        },
      ],
    });
  } catch (err) {
    console.warn('[capacitorStudentBridge] Local notification failed:', err);
  }
}

export async function registerCapacitorNativePush(options: {
  askPermission: boolean;
}): Promise<{
  token: string;
  permission: 'granted' | 'denied' | 'prompt';
}> {
  if (!isCapacitorNativeApp()) {
    return { token: '', permission: 'denied' };
  }

  await ensureAndroidChallengeChannel();
  const { PushNotifications } = await import('@capacitor/push-notifications');
  const { LocalNotifications } = await import('@capacitor/local-notifications');

  let permStatus = await PushNotifications.checkPermissions();
  if (permStatus.receive === 'prompt' || permStatus.receive === 'prompt-with-rationale') {
    if (!options.askPermission) {
      return { token: '', permission: 'prompt' };
    }
    permStatus = await PushNotifications.requestPermissions();
    await LocalNotifications.requestPermissions().catch(() => null);
  }

  if (permStatus.receive === 'denied') {
    return { token: '', permission: 'denied' };
  }
  if (permStatus.receive !== 'granted') {
    return { token: '', permission: 'prompt' };
  }

  // Ensure local notification permission is also granted on Android 13+
  const localPerm = await LocalNotifications.checkPermissions();
  if (localPerm.display !== 'granted' && options.askPermission) {
    await LocalNotifications.requestPermissions().catch(() => null);
  }

  const token = await new Promise<string>((resolve) => {
    let settled = false;
    let regHandle: { remove: () => Promise<void> } | null = null;
    let errHandle: { remove: () => Promise<void> } | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const settle = (value: string) => {
      if (settled) return;
      settled = true;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      void regHandle?.remove().catch(() => null);
      void errHandle?.remove().catch(() => null);
      resolve(value);
    };

    timer = setTimeout(() => settle(''), 8000);

    void (async () => {
      try {
        regHandle = await PushNotifications.addListener('registration', (regToken) => {
          settle((regToken?.value || '').trim());
        });
        if (settled) {
          void regHandle.remove().catch(() => null);
          return;
        }
        errHandle = await PushNotifications.addListener('registrationError', () => {
          settle('');
        });
        if (settled) {
          void regHandle.remove().catch(() => null);
          void errHandle.remove().catch(() => null);
          return;
        }
        await PushNotifications.register();
      } catch {
        settle('');
      }
    })();
  });

  return { token, permission: 'granted' };
}

export async function setupCapacitorDeepLinksAndNotifications(handlers: {
  onOpenRoom: (target: NotificationRoomTarget) => void;
  onHardwareBack: () => boolean;
}): Promise<() => void> {
  if (!isCapacitorNativeApp()) {
    return () => {};
  }

  const cleanups: Array<() => Promise<void> | void> = [];

  try {
    await ensureAndroidChallengeChannel();
    const [{ App: CapacitorApp }, { PushNotifications }, { LocalNotifications }] =
      await Promise.all([
        import('@capacitor/app'),
        import('@capacitor/push-notifications'),
        import('@capacitor/local-notifications'),
      ]);

    const urlHandle = await CapacitorApp.addListener('appUrlOpen', ({ url }) => {
      const target = extractRoomTargetFromRaw(url);
      if (target) handlers.onOpenRoom(target);
    });
    cleanups.push(() => urlHandle.remove());

    const backHandle = await CapacitorApp.addListener('backButton', () => {
      const handled = handlers.onHardwareBack();
      if (!handled) {
        void CapacitorApp.minimizeApp();
      }
    });
    cleanups.push(() => backHandle.remove());

    const pushRecvHandle = await PushNotifications.addListener(
      'pushNotificationReceived',
      (notification) => {
        const data = (notification?.data || {}) as Record<string, unknown>;
        const target = extractRoomTargetFromRaw(data.url, data.sessionId, data.examId, data.tab);
        const rawUrl = typeof data.url === 'string' ? data.url.trim() : '';
        const parsedPing = Number(data.pingNonce ?? 0);
        const pingNonce = Number.isFinite(parsedPing) && parsedPing >= 0 ? Math.floor(parsedPing) : 0;
        if (target?.sessionId && !claimChallengeNotificationPopup(target.sessionId, pingNonce)) {
          return;
        }
        void showCapacitorLocalChallengeNotification(
          notification.title || 'تحدٍّ فيزيائي مباشر مفتوح الآن!',
          notification.body || 'اضغط للدخول مباشرة إلى غرفة التحدي.',
          {
            sessionId: target?.sessionId || '',
            examId: target?.examId || '',
            tab: target?.tab,
            url: rawUrl,
          }
        );
      }
    );
    cleanups.push(() => pushRecvHandle.remove());

    const pushTapHandle = await PushNotifications.addListener(
      'pushNotificationActionPerformed',
      (action) => {
        const data = (action?.notification?.data || {}) as Record<string, unknown>;
        const target = extractRoomTargetFromRaw(data.url, data.sessionId, data.examId, data.tab);
        if (target) {
          handlers.onOpenRoom(target);
        }
      }
    );
    cleanups.push(() => pushTapHandle.remove());

    const localTapHandle = await LocalNotifications.addListener(
      'localNotificationActionPerformed',
      (action) => {
        const extra = (action?.notification?.extra || {}) as Record<string, unknown>;
        const target = extractRoomTargetFromRaw(extra.url, extra.sessionId, extra.examId, extra.tab);
        if (target) {
          handlers.onOpenRoom(target);
        }
      }
    );
    cleanups.push(() => localTapHandle.remove());

    const launchUrl = await CapacitorApp.getLaunchUrl().catch(() => null);
    if (launchUrl?.url) {
      const target = extractRoomTargetFromRaw(launchUrl.url);
      if (target) handlers.onOpenRoom(target);
    }
  } catch (err) {
    console.warn('[capacitorStudentBridge] Listener setup failed:', err);
  }

  return () => {
    cleanups.forEach((fn) => {
      try {
        void fn();
      } catch {
        // ignore cleanup errors
      }
    });
  };
}
