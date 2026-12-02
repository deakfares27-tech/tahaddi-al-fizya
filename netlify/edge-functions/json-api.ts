interface EdgeGeoInfo {
  country?: { code?: string; name?: string };
  city?: string;
}

interface EdgeContext {
  requestId?: string;
  geo?: EdgeGeoInfo;
  server?: { region?: string };
  site?: { id?: string; name?: string; url?: string };
}

interface EdgeConfig {
  path: string | string[];
  method?: string | string[];
}

const APK_FILE_NAME = 'tahaddi-al-fizya.apk';
const APK_PUBLIC_PATH = '/downloads/tahaddi-al-fizya.apk';

async function checkStaticApkAvailability(origin: string): Promise<{
  available: boolean;
  sizeBytes: number;
}> {
  try {
    const headRes = await fetch(new URL(APK_PUBLIC_PATH, origin), {
      method: 'HEAD',
    });
    const contentType = (headRes.headers.get('content-type') || '').toLowerCase();
    const contentLen = Number(headRes.headers.get('content-length') || '0');
    const isApkMime =
      contentType.includes('android.package-archive') ||
      contentType.includes('octet-stream') ||
      contentType.includes('zip');
    if (headRes.ok && isApkMime && contentLen > 100_000) {
      return { available: true, sizeBytes: contentLen };
    }
  } catch {
    // ignore fetch check failure
  }
  return { available: false, sizeBytes: 0 };
}

export default async (request: Request, context: EdgeContext): Promise<Response> => {
  const url = new URL(request.url);
  const pathname = url.pathname.replace(/\/+$/, '') || '/';

  if (pathname === '/api/health') {
    return Response.json(
      {
        ok: true,
        runtime: 'netlify-edge',
        region: context.server?.region ?? null,
        country: context.geo?.country?.code ?? null,
        requestId: context.requestId ?? null,
        serverNowMs: Date.now(),
      },
      { headers: { 'cache-control': 'no-store' } }
    );
  }

  if (pathname === '/api/time') {
    return Response.json(
      { serverNowMs: Date.now() },
      { headers: { 'cache-control': 'no-store' } }
    );
  }

  if (pathname === '/api/app-release/info') {
    const apk = await checkStaticApkAvailability(url.origin);
    return Response.json(
      {
        available: apk.available,
        source: apk.available ? 'builtin' : 'none',
        fileName: APK_FILE_NAME,
        sizeBytes: apk.sizeBytes,
        versionName: apk.available ? '1.0.0' : '',
        notes: apk.available
          ? 'نسخة تطبيق تحدي الفيزياء المدمجة (Android APK)'
          : 'لتفعيل رابط تحميل APK المباشر على Netlify، ارفع ملف dist/ عبر Git أو netlify deploy --prod.',
        uploadedAtMs: apk.available ? Date.now() : 0,
        downloadPath: APK_PUBLIC_PATH,
      },
      { headers: { 'cache-control': 'no-store' } }
    );
  }

  if (pathname === '/api/app-release/download' || pathname === '/download-apk') {
    const apk = await checkStaticApkAvailability(url.origin);
    if (!apk.available) {
      return Response.json(
        { error: 'ملف APK غير مرفوع بعد على خادم CDN الحالي.' },
        { status: 404, headers: { 'cache-control': 'no-store' } }
      );
    }
    return Response.redirect(new URL(APK_PUBLIC_PATH, url.origin), 302);
  }

  return Response.json({ error: 'Endpoint not found.' }, { status: 404 });
};

export const config: EdgeConfig = {
  path: [
    '/api/health',
    '/api/time',
    '/api/app-release/info',
    '/api/app-release/download',
    '/download-apk',
  ],
  method: 'GET',
};
