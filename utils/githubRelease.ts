export interface GitHubReleaseAssetInfo {
  name: string;
  downloadUrl: string;
  sizeBytes: number;
  updatedAtMs: number;
}

export interface GitHubLatestReleaseResult {
  repoSlug: string;
  versionName: string;
  tagName: string;
  notes: string;
  publishedAtMs: number;
  releasePageUrl: string;
  apkAsset: GitHubReleaseAssetInfo | null;
  windowsAsset: GitHubReleaseAssetInfo | null;
}

export interface PublicAppReleaseConfigDoc {
  githubRepo?: string;
  apkUrl?: string;
  windowsUrl?: string;
  notes?: string;
  updatedAt?: unknown;
}

export const DEFAULT_GITHUB_RELEASES_REPO = 'faresphysique27-oss/tahaddi-al-fizya';

/**
 * Normalizes inputs like:
 * - "owner/repo"
 * - "https://github.com/owner/repo"
 * - "https://github.com/owner/repo/releases/latest"
 * into "owner/repo", or returns "" if invalid.
 */
export function normalizeGitHubRepoInput(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';

  const withoutProtocol = trimmed
    .replace(/^https?:\/\/(?:www\.)?github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');

  const parts = withoutProtocol.split('/').filter(Boolean);
  if (parts.length < 2) return '';

  const owner = parts[0];
  const repo = parts[1];
  const slug = `${owner}/${repo}`;
  return /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(slug) ? slug : '';
}

interface RawGitHubAsset {
  name?: string;
  browser_download_url?: string;
  size?: number;
  updated_at?: string;
}

interface RawGitHubRelease {
  tag_name?: string;
  name?: string;
  body?: string;
  html_url?: string;
  published_at?: string;
  assets?: RawGitHubAsset[];
}

export function parseGitHubReleasePayload(
  repoSlug: string,
  payload: RawGitHubRelease
): GitHubLatestReleaseResult {
  const assets = Array.isArray(payload.assets) ? payload.assets : [];

  const toAsset = (raw?: RawGitHubAsset): GitHubReleaseAssetInfo | null => {
    if (!raw || !raw.name || !raw.browser_download_url) return null;
    const ms = raw.updated_at ? Date.parse(raw.updated_at) : NaN;
    return {
      name: raw.name,
      downloadUrl: raw.browser_download_url,
      sizeBytes: typeof raw.size === 'number' && raw.size >= 0 ? raw.size : 0,
      updatedAtMs: Number.isFinite(ms) ? ms : 0,
    };
  };

  const apkRaw = assets.find(
    (a) => typeof a?.name === 'string' && a.name.toLowerCase().endsWith('.apk')
  );

  // Prefer Windows installer / portable .exe over .zip
  const windowsExeRaw =
    assets.find(
      (a) =>
        typeof a?.name === 'string' &&
        a.name.toLowerCase().endsWith('.exe') &&
        a.name.toLowerCase().includes('setup')
    ) ||
    assets.find(
      (a) => typeof a?.name === 'string' && a.name.toLowerCase().endsWith('.exe')
    ) ||
    assets.find(
      (a) =>
        typeof a?.name === 'string' &&
        a.name.toLowerCase().endsWith('.zip') &&
        !a.name.toLowerCase().includes('source')
    );

  const tagName = (payload.tag_name || 'v1.0.0').trim();
  const versionName = tagName.replace(/^v/i, '') || '1.0.0';
  const pubMs = payload.published_at ? Date.parse(payload.published_at) : NaN;

  return {
    repoSlug,
    tagName,
    versionName,
    notes: (payload.body || payload.name || '').trim().slice(0, 300),
    publishedAtMs: Number.isFinite(pubMs) ? pubMs : Date.now(),
    releasePageUrl:
      (payload.html_url || '').trim() || `https://github.com/${repoSlug}/releases/latest`,
    apkAsset: toAsset(apkRaw),
    windowsAsset: toAsset(windowsExeRaw),
  };
}

export async function fetchLatestGitHubReleaseAssets(
  rawRepoInput: string
): Promise<GitHubLatestReleaseResult> {
  const repoSlug = normalizeGitHubRepoInput(rawRepoInput);
  if (!repoSlug) {
    throw new Error('تنسيق مستودع GitHub غير صالح. اكتب الاسم مثل: username/repo');
  }

  const resp = await fetch(`https://api.github.com/repos/${repoSlug}/releases/latest`, {
    headers: { Accept: 'application/vnd.github+json' },
    cache: 'no-store',
  });

  if (resp.status === 404) {
    throw new Error(`لم يتم العثور على إصدار منشور (Release) في المستودع ${repoSlug}.`);
  }
  if (!resp.ok) {
    throw new Error(`تعذر قراءة بيانات الإصدار من GitHub (رمز ${resp.status}).`);
  }

  const json = (await resp.json()) as RawGitHubRelease;
  return parseGitHubReleasePayload(repoSlug, json);
}
