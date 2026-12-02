import { resolveApiUrl } from './apiClient';

let cachedOffsetMs = 0;
let lastSyncedPerfMs = -Infinity;
let inFlightSyncPromise: Promise<number> | null = null;

const SYNC_TTL_MS = 5 * 60_000;

/**
 * Synchronizes local clock offset against `/api/time` using an RTT-adjusted midpoint
 * estimate. Safe offline: never throws and preserves the previous offset on failure.
 */
export async function syncServerClockOffset(force = false): Promise<number> {
  if (typeof window === 'undefined' || typeof fetch !== 'function') {
    return cachedOffsetMs;
  }

  const perfNow =
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : Date.now();

  if (!force && lastSyncedPerfMs > -Infinity && perfNow - lastSyncedPerfMs < SYNC_TTL_MS) {
    return cachedOffsetMs;
  }

  if (inFlightSyncPromise) {
    return inFlightSyncPromise;
  }

  inFlightSyncPromise = (async () => {
    try {
      const t0 = Date.now();
      const res = await fetch(resolveApiUrl('/api/time'), {
        method: 'GET',
        cache: 'no-store',
        signal: typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal ? AbortSignal.timeout(4000) : undefined,
      });
      const t1 = Date.now();
      if (!res.ok) return cachedOffsetMs;
      const data = (await res.json()) as { serverNowMs?: unknown };
      if (
        typeof data.serverNowMs !== 'number' ||
        !Number.isFinite(data.serverNowMs) ||
        data.serverNowMs < 1_700_000_000_000
      ) {
        return cachedOffsetMs;
      }
      const rttHalf = Math.max(0, Math.round((t1 - t0) / 2));
      cachedOffsetMs = Math.round(data.serverNowMs + rttHalf - t1);
      lastSyncedPerfMs =
        typeof performance !== 'undefined' && typeof performance.now === 'function'
          ? performance.now()
          : Date.now();
      return cachedOffsetMs;
    } catch {
      return cachedOffsetMs;
    } finally {
      inFlightSyncPromise = null;
    }
  })();

  return inFlightSyncPromise;
}

export function getServerNowMs(): number {
  return Date.now() + cachedOffsetMs;
}

export function getCachedServerClockOffsetMs(): number {
  return cachedOffsetMs;
}

/**
 * Computes a server-aligned timestamp in milliseconds from an ISO/numeric value or
 * Firestore Timestamp, falling back to `fallbackMs ?? getServerNowMs()`.
 */
export function extractFirestoreMillis(ts: unknown, fallbackMs?: number): number {
  if (typeof ts === 'number' && Number.isFinite(ts) && ts > 0) {
    return ts;
  }
  if (ts && typeof ts === 'object') {
    const obj = ts as { toMillis?: () => number; seconds?: number; nanoseconds?: number };
    if (typeof obj.toMillis === 'function') {
      const val = obj.toMillis();
      if (Number.isFinite(val) && val > 0) return val;
    }
    if (typeof obj.seconds === 'number' && Number.isFinite(obj.seconds) && obj.seconds > 0) {
      const extraMs =
        typeof obj.nanoseconds === 'number' && Number.isFinite(obj.nanoseconds)
          ? Math.floor(obj.nanoseconds / 1_000_000)
          : 0;
      return obj.seconds * 1000 + extraMs;
    }
  }
  return fallbackMs !== undefined ? fallbackMs : getServerNowMs();
}

/**
 * Helper used by unit tests to adjust or reset internal clock offset state cleanly.
 */
export function _setServerClockOffsetForTest(offsetMs: number): void {
  cachedOffsetMs = Number.isFinite(offsetMs) ? Math.round(offsetMs) : 0;
  lastSyncedPerfMs =
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : Date.now();
}
