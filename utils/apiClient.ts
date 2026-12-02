import { isCapacitorNativeApp } from './capacitorStudentBridge';

const STORAGE_KEY_API_BASE = 'istijwabi_api_base_url_v1';

function normalizeValidApiBaseUrl(rawUrl: string): string {
  const cleaned = rawUrl.trim().replace(/\/+$/, '');
  if (!cleaned) return '';
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol === 'https:') {
      const cleanPath = parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, '');
      return `${parsed.origin}${cleanPath}`;
    }
    if (parsed.protocol === 'http:' && isPrivateOrLocalHostname(parsed.hostname)) {
      const cleanPath = parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, '');
      return `${parsed.origin}${cleanPath}`;
    }
    return '';
  } catch {
    return '';
  }
}

export function getConfiguredApiBaseUrl(): string {
  const metaEnv = (import.meta as { env?: Record<string, unknown> }).env;
  const envUrl = normalizeValidApiBaseUrl(String(metaEnv?.VITE_API_BASE_URL || ''));
  if (envUrl) return envUrl;
  if (typeof window !== 'undefined') {
    try {
      const stored = normalizeValidApiBaseUrl(localStorage.getItem(STORAGE_KEY_API_BASE) || '');
      if (stored) return stored;
    } catch {
      // ignore storage errors
    }
  }
  return '';
}

export function setConfiguredApiBaseUrl(url: string): void {
  if (typeof window === 'undefined') return;
  const cleaned = url.trim().replace(/\/+$/, '');
  try {
    if (!cleaned) {
      localStorage.removeItem(STORAGE_KEY_API_BASE);
    } else {
      const valid = normalizeValidApiBaseUrl(cleaned);
      if (valid) {
        localStorage.setItem(STORAGE_KEY_API_BASE, valid);
      }
    }
  } catch {
    // ignore storage errors
  }
}

export function isPrivateOrLocalHostname(hostname: string): boolean {
  const clean = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!clean) return true;
  if (
    clean === 'localhost' ||
    clean === '127.0.0.1' ||
    clean === '::1' ||
    clean === '0.0.0.0' ||
    clean.endsWith('.local')
  ) {
    return true;
  }
  if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(clean)) return true;
  if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(clean)) return true;
  const m172 = clean.match(/^172\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/);
  if (m172) {
    const second = Number(m172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

export function hasReachableApiForCurrentRuntime(): boolean {
  if (!isCapacitorNativeApp()) return true;
  return Boolean(getConfiguredApiBaseUrl());
}

/**
 * Only seal answers on the server when remote students (including mobile/APK
 * clients on cellular networks) actually have a publicly reachable API server.
 */
export function hasPublicApiServerForRemoteStudents(): boolean {
  const configured = getConfiguredApiBaseUrl();
  if (configured) {
    try {
      const parsed = new URL(configured);
      return !isPrivateOrLocalHostname(parsed.hostname);
    } catch {
      return false;
    }
  }
  if (isCapacitorNativeApp() || typeof window === 'undefined') {
    return false;
  }
  return !isPrivateOrLocalHostname(window.location.hostname);
}

export function resolveApiUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  if (isCapacitorNativeApp()) {
    const base = getConfiguredApiBaseUrl();
    return base ? `${base}${normalizedPath}` : normalizedPath;
  }
  return normalizedPath;
}
