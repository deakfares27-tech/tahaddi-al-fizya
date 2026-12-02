import { Capacitor, registerPlugin } from '@capacitor/core';
import type { StudentDevicePlatform } from '../types';

interface DeviceIdentityNativeResult {
  androidId?: string;
  manufacturer?: string;
  model?: string;
  brand?: string;
  sdkInt?: number;
}

interface DeviceIdentityNativePlugin {
  getDeviceIdentity(): Promise<DeviceIdentityNativeResult>;
}

const DeviceIdentityNative = registerPlugin<DeviceIdentityNativePlugin>('DeviceIdentity');

export interface StudentDeviceIdentity {
  deviceId: string;
  platform: StudentDevicePlatform;
  deviceLabel: string;
}

const WEB_DEVICE_STORAGE_KEY = 'istijwabi_device_id_v1';
const IDB_DB_NAME = 'istijwabi_device_store';
const IDB_STORE_NAME = 'meta';
const IDB_KEY_NAME = 'device_id';
const CACHE_NAME = 'istijwabi-device-cache-v1';
const CACHE_URL = '/__istijwabi_device_id__';

let cachedIdentityPromise: Promise<StudentDeviceIdentity> | null = null;

function fallbackDeterministicHex(input: string): string {
  // Pure JS multi-seed FNV-1a (5 x 32-bit = 40 hex chars) fallback for non-secure HTTP contexts
  const seeds = [
    0x811c9dc5,
    0x9e3779b1,
    0x85ebca6b,
    0xc2b2ae35,
    0x27d4eb2f,
  ];
  return seeds
    .map((seed, laneIdx) => {
      let hash = seed >>> 0;
      const salted = `${laneIdx}:${input}:${laneIdx * 31 + 7}`;
      for (let i = 0; i < salted.length; i += 1) {
        hash ^= salted.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193) >>> 0;
      }
      return hash.toString(16).padStart(8, '0');
    })
    .join('');
}

async function computeStableHashHex(input: string): Promise<string> {
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    try {
      const encoded = new TextEncoder().encode(input);
      const digest = await window.crypto.subtle.digest('SHA-256', encoded);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('')
        .slice(0, 40);
    } catch {
      // fall through to deterministic JS hash
    }
  }
  return fallbackDeterministicHex(input);
}

function generateRandomDeviceId(): string {
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    const bytes = new Uint8Array(20);
    window.crypto.getRandomValues(bytes);
    const hex = Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return `dev_${hex}`;
  }
  const randomSeed = `${Date.now()}_${Math.random()}_${Math.random()}_${navigator.userAgent || ''}`;
  return `dev_${fallbackDeterministicHex(randomSeed)}`;
}

function isValidDeviceId(raw: unknown): raw is string {
  return typeof raw === 'string' && /^dev_[a-f0-9]{16,80}$/i.test(raw.trim());
}

async function readIdbDeviceId(): Promise<string | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) return null;
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_DB_NAME, 1);
      req.onupgradeneeded = () => {
        try {
          if (!req.result.objectStoreNames.contains(IDB_STORE_NAME)) {
            req.result.createObjectStore(IDB_STORE_NAME);
          }
        } catch {
          // ignore
        }
      };
      req.onsuccess = () => {
        try {
          const db = req.result;
          const tx = db.transaction(IDB_STORE_NAME, 'readonly');
          const store = tx.objectStore(IDB_STORE_NAME);
          const getReq = store.get(IDB_KEY_NAME);
          getReq.onsuccess = () => {
            const val = getReq.result;
            db.close();
            resolve(isValidDeviceId(val) ? val.trim() : null);
          };
          getReq.onerror = () => {
            db.close();
            resolve(null);
          };
        } catch {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeIdbDeviceId(deviceId: string): Promise<void> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) return;
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_DB_NAME, 1);
      req.onupgradeneeded = () => {
        try {
          if (!req.result.objectStoreNames.contains(IDB_STORE_NAME)) {
            req.result.createObjectStore(IDB_STORE_NAME);
          }
        } catch {
          // ignore
        }
      };
      req.onsuccess = () => {
        try {
          const db = req.result;
          const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
          tx.objectStore(IDB_STORE_NAME).put(deviceId, IDB_KEY_NAME);
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => {
            db.close();
            resolve();
          };
        } catch {
          resolve();
        }
      };
      req.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function readCacheStorageDeviceId(): Promise<string | null> {
  if (typeof window === 'undefined' || !('caches' in window)) return null;
  try {
    const cache = await window.caches.open(CACHE_NAME);
    const resp = await cache.match(CACHE_URL);
    if (!resp) return null;
    const text = (await resp.text()).trim();
    return isValidDeviceId(text) ? text : null;
  } catch {
    return null;
  }
}

async function writeCacheStorageDeviceId(deviceId: string): Promise<void> {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  try {
    const cache = await window.caches.open(CACHE_NAME);
    await cache.put(CACHE_URL, new Response(deviceId, { headers: { 'Content-Type': 'text/plain' } }));
  } catch {
    // ignore
  }
}

function buildWebDeviceLabel(platform: StudentDevicePlatform): string {
  if (typeof navigator === 'undefined') return 'متصفح الويب';
  const ua = navigator.userAgent || '';
  if (platform === 'ios' || /iPhone|iPad|iPod/i.test(ua)) {
    return /iPad/i.test(ua) ? 'iPad (Safari/App)' : 'iPhone (Safari/App)';
  }
  if (/Android/i.test(ua)) {
    const match = ua.match(/Android[^;]*;\s*([^)]+?)\s*(?:Build|\))/i);
    const model = match && match[1] ? match[1].trim().slice(0, 48) : 'هاتف Android';
    return `Web · ${model}`;
  }
  if (/Windows/i.test(ua)) return 'متصفح Windows';
  if (/Macintosh|Mac OS/i.test(ua)) return 'متصفح Mac';
  return 'متصفح الويب';
}

export async function getStudentDeviceIdentity(): Promise<StudentDeviceIdentity> {
  if (cachedIdentityPromise) return cachedIdentityPromise;

  cachedIdentityPromise = (async (): Promise<StudentDeviceIdentity> => {
    if (typeof window === 'undefined') {
      return {
        deviceId: 'dev_0000000000000000',
        platform: 'web',
        deviceLabel: 'Server/SSR',
      };
    }

    const platformRaw = Capacitor.isNativePlatform() ? Capacitor.getPlatform() : 'web';
    const platform: StudentDevicePlatform =
      platformRaw === 'android' ? 'android' : platformRaw === 'ios' ? 'ios' : 'web';

    // 1. Hardware-backed persistent ID on Android native (persists across APK uninstall + reinstall)
    if (platform === 'android') {
      try {
        const nativeRes = await DeviceIdentityNative.getDeviceIdentity();
        const androidId = (nativeRes?.androidId || '').trim().toLowerCase();
        const manufacturer = (nativeRes?.manufacturer || '').trim();
        const model = (nativeRes?.model || '').trim();
        const deviceLabel = [manufacturer, model].filter(Boolean).join(' ').trim().slice(0, 100)
          ? `Android · ${[manufacturer, model].filter(Boolean).join(' ').trim().slice(0, 90)}`
          : 'تطبيق Android';

        if (androidId.length >= 4) {
          const digest = await computeStableHashHex(`istijwabi-android-hw:${androidId}`);
          const deviceId = `dev_${digest}`;
          try {
            window.localStorage.setItem(WEB_DEVICE_STORAGE_KEY, deviceId);
          } catch {
            // ignore
          }
          return {
            deviceId,
            platform: 'android',
            deviceLabel,
          };
        }
      } catch {
        // fall through to persistent web/storage ID if plugin call fails
      }
    }

    // 2. Multi-layer persistent installation ID across localStorage + IndexedDB + CacheStorage
    let storedId: string | null = null;
    try {
      const fromLs = window.localStorage.getItem(WEB_DEVICE_STORAGE_KEY);
      if (isValidDeviceId(fromLs)) storedId = fromLs.trim();
    } catch {
      // ignore
    }

    if (!storedId) {
      storedId = await readIdbDeviceId();
    }
    if (!storedId) {
      storedId = await readCacheStorageDeviceId();
    }
    if (!storedId) {
      storedId = generateRandomDeviceId();
    }

    try {
      window.localStorage.setItem(WEB_DEVICE_STORAGE_KEY, storedId);
    } catch {
      // ignore
    }
    await Promise.all([writeIdbDeviceId(storedId), writeCacheStorageDeviceId(storedId)]);

    return {
      deviceId: storedId,
      platform,
      deviceLabel: buildWebDeviceLabel(platform),
    };
  })();

  return cachedIdentityPromise;
}

export interface StrictStudentIdentityValidation {
  ok: true;
  fullName: string;
  className: string;
  gender: 'male' | 'female';
}

export interface StrictStudentIdentityError {
  ok: false;
  error: string;
}

export function validateStrictStudentIdentity(input: {
  fullName: string;
  className: string;
  gender: string;
}): StrictStudentIdentityValidation | StrictStudentIdentityError {
  const cleanName = input.fullName.trim().replace(/\s+/g, ' ').slice(0, 80);
  const cleanClass = input.className.trim().slice(0, 60);

  if (cleanName.length < 4) {
    return {
      ok: false,
      error: 'يرجى إدخال الاسم واللقب الحقيقيين (كلمتين على الأقل)، وإلا فلن تُقبل في التحديات.',
    };
  }

  const words = cleanName.split(/\s+/).filter(Boolean);
  const letterWords = words.filter((w) => /\p{L}[\p{L}\p{M}]{1,}/u.test(w));
  const hasRealLetters = /\p{L}/u.test(cleanName);
  if (words.length < 2 || letterWords.length < 2 || !hasRealLetters) {
    return {
      ok: false,
      error: 'يجب إدخال الاسم واللقب كاملَين بحروف صحيحة (كلمتين على الأقل)، وفي حال عكس ذلك فلن يُقبل دخولك في التحديات.',
    };
  }

  if (!cleanClass || cleanClass.length < 1) {
    return {
      ok: false,
      error: 'يرجى إدخال أو اختيار القسم الدراسي الصحيح.',
    };
  }

  if (input.gender !== 'male' && input.gender !== 'female') {
    return {
      ok: false,
      error: 'يرجى تحديد الجنس (ذكر أو أنثى) قبل المتابعة.',
    };
  }

  return {
    ok: true,
    fullName: cleanName,
    className: cleanClass,
    gender: input.gender,
  };
}
