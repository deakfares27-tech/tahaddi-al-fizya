import { clientsClaim } from 'workbox-core';
import { cleanupOutdatedCaches, precacheAndRoute, type PrecacheEntry } from 'workbox-precaching';
import { registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';

interface PushActionItem {
  action: string;
  title: string;
}

interface ExtendedNotificationOptions extends NotificationOptions {
  renotify?: boolean;
  vibrate?: number[];
  actions?: PushActionItem[];
}

interface SWNotification extends Notification {
  data: {
    url?: string;
    sessionId?: string;
  } | null;
}

interface SWWindowClient {
  url: string;
  focus(): Promise<SWWindowClient>;
  navigate?(url: string): Promise<SWWindowClient | null>;
  postMessage(message: unknown): void;
}

interface SWPushEvent extends Event {
  data: {
    json(): unknown;
    text(): string;
  } | null;
  waitUntil(promise: Promise<unknown>): void;
}

interface SWNotificationEvent extends Event {
  action: string;
  notification: SWNotification;
  waitUntil(promise: Promise<unknown>): void;
}

interface SWGlobal {
  __WB_MANIFEST: Array<PrecacheEntry | string>;
  location: Location;
  skipWaiting(): Promise<void>;
  registration: ServiceWorkerRegistration & {
    showNotification(title: string, options?: ExtendedNotificationOptions): Promise<void>;
  };
  clients: {
    matchAll(options?: { type?: 'window' | 'worker' | 'sharedworker' | 'all'; includeUncontrolled?: boolean }): Promise<SWWindowClient[]>;
    openWindow(url: string): Promise<SWWindowClient | null>;
  };
  addEventListener(type: 'push', listener: (event: SWPushEvent) => void): void;
  addEventListener(type: 'notificationclick', listener: (event: SWNotificationEvent) => void): void;
}

const swSelf = self as unknown as SWGlobal;

void swSelf.skipWaiting();
clientsClaim();
cleanupOutdatedCaches();
precacheAndRoute((self as unknown as SWGlobal).__WB_MANIFEST || []);

registerRoute(
  ({ url }) => url.origin === 'https://fonts.googleapis.com',
  new CacheFirst({
    cacheName: 'google-fonts-cache',
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 }),
    ],
  })
);

registerRoute(
  ({ url }) => url.origin === 'https://fonts.gstatic.com',
  new CacheFirst({
    cacheName: 'gstatic-fonts-cache',
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 }),
    ],
  })
);

function normalizeSameOriginTargetUrl(rawUrl: unknown, sessionId: string): string {
  const fallback = sessionId
    ? `/?student_app=1&session=${encodeURIComponent(sessionId)}`
    : '/?student_app=1';
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return fallback;
  }
  const trimmed = rawUrl.trim();
  if (trimmed.length > 500 || trimmed.startsWith('//') || trimmed.startsWith('/\\') || trimmed.startsWith('\\')) {
    return fallback;
  }
  try {
    const relativeCheck = new URL(trimmed, 'https://example.invalid');
    if (relativeCheck.origin === 'https://example.invalid') {
      return `${relativeCheck.pathname}${relativeCheck.search}${relativeCheck.hash}`;
    }
    const parsed = new URL(trimmed, swSelf.location.origin);
    if (parsed.origin === swSelf.location.origin) {
      return `${parsed.pathname}${parsed.search}${parsed.hash}`;
    }
  } catch {
    // ignore malformed URL
  }
  return fallback;
}

swSelf.addEventListener('push', (event: SWPushEvent) => {
  let payload: Record<string, unknown> = {};
  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = parsed as Record<string, unknown>;
      }
    } catch {
      try {
        const text = event.data.text();
        if (text) {
          payload = { body: text };
        }
      } catch {
        // ignore empty payload
      }
    }
  }

  const sessionId =
    typeof payload.sessionId === 'string'
      ? payload.sessionId.trim().replace(/[^a-zA-Z0-9_-]/g, '')
      : '';
  const title =
    typeof payload.title === 'string' && payload.title.trim()
      ? payload.title.trim()
      : 'تحدٍّ فيزيائي مباشر مفتوح الآن!';
  const body =
    typeof payload.body === 'string' && payload.body.trim()
      ? payload.body.trim()
      : 'اضغط هنا للدخول مباشرة إلى غرفة التحدي.';
  const tag =
    typeof payload.tag === 'string' && payload.tag.trim()
      ? payload.tag.trim()
      : sessionId
      ? `challenge-${sessionId}`
      : 'challenge-invite';
  const targetUrl = normalizeSameOriginTargetUrl(payload.url, sessionId);

  const options: ExtendedNotificationOptions = {
    body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    dir: 'rtl',
    lang: 'ar',
    tag,
    renotify: !sessionId,
    requireInteraction: true,
    vibrate: [240, 120, 240, 120, 320],
    data: {
      url: targetUrl,
      sessionId,
    },
    actions: [
      {
        action: 'join',
        title: 'دخول الغرفة الآن',
      },
    ],
  };

  event.waitUntil(swSelf.registration.showNotification(title, options));
});

swSelf.addEventListener('notificationclick', (event: SWNotificationEvent) => {
  event.notification.close();
  const data = event.notification.data || {};
  const sessionId =
    typeof data.sessionId === 'string'
      ? data.sessionId.trim().replace(/[^a-zA-Z0-9_-]/g, '')
      : '';
  const targetUrl = normalizeSameOriginTargetUrl(data.url, sessionId);
  const fullTargetUrl = new URL(targetUrl, swSelf.location.origin).toString();

  event.waitUntil(
    (async () => {
      const windowClients = await swSelf.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });

      for (const client of windowClients) {
        try {
          const clientUrl = new URL(client.url);
          if (clientUrl.origin === swSelf.location.origin) {
            client.postMessage({
              type: 'OPEN_CHALLENGE_SESSION',
              sessionId,
              url: targetUrl,
            });
            await client.focus();
            if (typeof client.navigate === 'function' && client.url !== fullTargetUrl) {
              await client.navigate(fullTargetUrl).catch(() => null);
            }
            return;
          }
        } catch {
          // continue searching
        }
      }

      await swSelf.clients.openWindow(fullTargetUrl);
    })()
  );
});
