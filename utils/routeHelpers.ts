export type AppView =
  | 'home'
  | 'quiz'
  | 'students'
  | 'questions'
  | 'analytics'
  | 'riddle'
  | 'live_host'
  | 'live_student'
  | 'student_app'
  | 'online_exam_host'
  | 'online_exam_student'
  | 'challenges'
  | 'download'
  | 'desktop_auth';

export function extractSessionCodeFromUrl(
  searchStr: string,
  hashStr: string,
  pathnameStr: string
): string {
  try {
    const searchParams = new URLSearchParams(searchStr);
    const fromSearch =
      searchParams.get('session') || searchParams.get('code') || searchParams.get('room');
    if (fromSearch && fromSearch.trim()) {
      return fromSearch.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    }

    if (hashStr) {
      const normalizedHash = hashStr.startsWith('#') ? hashStr.slice(1) : hashStr;
      const hashQuery = normalizedHash.includes('?')
        ? normalizedHash.slice(normalizedHash.indexOf('?') + 1)
        : normalizedHash;
      const hashParams = new URLSearchParams(hashQuery);
      const fromHash =
        hashParams.get('session') || hashParams.get('code') || hashParams.get('room');
      if (fromHash && fromHash.trim()) {
        return fromHash.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
      }
    }

    const pathMatch = pathnameStr.match(/\/(?:join|session)\/([a-zA-Z0-9_-]{4,64})\/?$/i);
    if (pathMatch && pathMatch[1]) {
      return pathMatch[1].toUpperCase();
    }
    return '';
  } catch {
    return '';
  }
}

export function extractExamCodeFromUrl(
  searchStr: string,
  hashStr: string,
  pathnameStr: string
): string {
  try {
    const searchParams = new URLSearchParams(searchStr);
    const fromSearch = searchParams.get('exam');
    if (fromSearch && fromSearch.trim()) {
      return fromSearch.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    }

    const maybeCode =
      searchParams.get('code') || searchParams.get('session') || searchParams.get('room');
    if (maybeCode && /^EX[A-Z0-9]{4,}$/i.test(maybeCode.trim())) {
      return maybeCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    }

    if (hashStr) {
      const normalizedHash = hashStr.startsWith('#') ? hashStr.slice(1) : hashStr;
      const hashQuery = normalizedHash.includes('?')
        ? normalizedHash.slice(normalizedHash.indexOf('?') + 1)
        : normalizedHash;
      const hashParams = new URLSearchParams(hashQuery);
      const fromHash = hashParams.get('exam');
      if (fromHash && fromHash.trim()) {
        return fromHash.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
      }
      const hashCode = hashParams.get('code') || hashParams.get('session');
      if (hashCode && /^EX[A-Z0-9]{4,}$/i.test(hashCode.trim())) {
        return hashCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
      }
    }

    const pathMatch = pathnameStr.match(/\/exam\/([a-zA-Z0-9_-]{4,64})\/?$/i);
    if (pathMatch && pathMatch[1]) {
      return pathMatch[1].toUpperCase();
    }
    return '';
  } catch {
    return '';
  }
}

export function getInitialExamParam(): string {
  if (typeof window === 'undefined') return '';
  return extractExamCodeFromUrl(
    window.location.search,
    window.location.hash,
    window.location.pathname
  );
}

export function isStudentEntryRoute(
  searchStr: string,
  hashStr: string,
  pathnameStr: string
): boolean {
  if (extractSessionCodeFromUrl(searchStr, hashStr, pathnameStr)) return true;
  try {
    const searchParams = new URLSearchParams(searchStr);
    if (searchParams.get('mode') === 'student' || searchParams.get('join') === '1') return true;
    if (/^\/(?:join|student)\/?$/i.test(pathnameStr)) return true;
  } catch {
    // ignore
  }
  return false;
}

export function getInitialSessionParam(): string {
  if (typeof window === 'undefined') return '';
  return extractSessionCodeFromUrl(
    window.location.search,
    window.location.hash,
    window.location.pathname
  );
}

function checkCapacitorNative(): boolean {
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

export function isDeveloperHostname(): boolean {
  if (typeof window === 'undefined') return true;
  if (checkCapacitorNative()) return false;
  const host = window.location.hostname.toLowerCase();
  return host === 'localhost' || host === '127.0.0.1' || host.startsWith('ais-dev-');
}

export function isPublicStudentDomain(): boolean {
  if (typeof window === 'undefined') return false;
  if (isDeveloperHostname()) return false;
  try {
    const searchParams = new URLSearchParams(window.location.search);
    if (searchParams.get('mode') === 'teacher') {
      return false;
    }
  } catch {
    // ignore storage errors
  }
  return true;
}

export type StudentNotificationTab = 'notifications' | 'messages' | 'polls';

export function extractStudentTabFromUrl(
  searchStr: string,
  hashStr = ''
): StudentNotificationTab | undefined {
  const normalizeTab = (raw: string | null): StudentNotificationTab | undefined => {
    const val = (raw || '').trim().toLowerCase();
    if (val === 'notifications' || val === 'messages' || val === 'polls') {
      return val;
    }
    return undefined;
  };
  try {
    const fromSearch = normalizeTab(new URLSearchParams(searchStr).get('tab'));
    if (fromSearch) return fromSearch;
    if (hashStr) {
      const normalizedHash = hashStr.startsWith('#') ? hashStr.slice(1) : hashStr;
      const hashQuery = normalizedHash.includes('?')
        ? normalizedHash.slice(normalizedHash.indexOf('?') + 1)
        : normalizedHash;
      const fromHash = normalizeTab(new URLSearchParams(hashQuery).get('tab'));
      if (fromHash) return fromHash;
    }
  } catch {
    // ignore
  }
  return undefined;
}

export function getInitialStudentTabParam(): StudentNotificationTab | undefined {
  if (typeof window === 'undefined') return undefined;
  return extractStudentTabFromUrl(window.location.search, window.location.hash);
}

export function isLiveJoinEntryRoute(searchStr: string, pathnameStr: string): boolean {
  try {
    const searchParams = new URLSearchParams(searchStr);
    if (searchParams.get('join') === '1') return true;
    if (/^\/join\/?$/i.test(pathnameStr)) return true;
  } catch {
    // ignore
  }
  return false;
}

export function isStudentAppEntryRoute(searchStr: string, pathnameStr: string): boolean {
  try {
    const searchParams = new URLSearchParams(searchStr);
    if (
      searchParams.get('student_app') === '1' ||
      searchParams.get('app') === 'student' ||
      searchParams.get('mode') === 'student'
    ) {
      return true;
    }
    if (/^\/student\/?$/i.test(pathnameStr)) return true;
  } catch {
    // ignore
  }
  return false;
}

export function isDesktopAuthRoute(searchStr: string): boolean {
  try {
    return new URLSearchParams(searchStr).get('desktop_auth') === '1';
  } catch {
    return false;
  }
}

export function getInitialIsDesktopAuthRoute(): boolean {
  if (typeof window === 'undefined') return false;
  return isDesktopAuthRoute(window.location.search);
}

export function isDownloadAppRoute(searchStr: string, pathnameStr: string): boolean {
  try {
    const searchParams = new URLSearchParams(searchStr);
    if (searchParams.get('download') === '1' || searchParams.get('apk') === '1') {
      return true;
    }
    if (/^\/(?:download|apk)\/?$/i.test(pathnameStr)) {
      return true;
    }
  } catch {
    // ignore
  }
  return false;
}

export function getInitialIsDownloadRoute(): boolean {
  if (typeof window === 'undefined') return false;
  return isDownloadAppRoute(window.location.search, window.location.pathname);
}

export function getInitialIsStudentAppRoute(): boolean {
  if (typeof window === 'undefined') return false;
  if (getInitialIsDownloadRoute()) return false;
  if (getInitialSessionParam() || getInitialExamParam()) return false;
  if (isLiveJoinEntryRoute(window.location.search, window.location.pathname)) return false;
  return (
    isStudentAppEntryRoute(window.location.search, window.location.pathname) ||
    isPublicStudentDomain()
  );
}

export function getInitialIsStudentRoute(): boolean {
  if (typeof window === 'undefined') return false;
  if (getInitialIsDownloadRoute()) return false;
  return (
    isStudentEntryRoute(
      window.location.search,
      window.location.hash,
      window.location.pathname
    ) || isPublicStudentDomain()
  );
}
