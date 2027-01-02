// ============================================================
// [START: Видеоссылки в описании (v1.39.0)]
// Чистая логика распознавания ссылок на видео: YouTube (все
// формы адресов) и прямые http(s)-ссылки на медиафайлы. Из
// описания задачи такие ссылки рендерятся карточкой-плеером,
// клик открывает окно просмотра. Unit + fuzz.
// ============================================================

/** Известные хосты YouTube (без www/поддоменов m., music. и т.п.). */
const YOUTUBE_HOSTS: ReadonlySet<string> = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
  'youtu.be',
  'www.youtu.be',
]);

/**
 * Хост ссылки в нижнем регистре без порта либо null (битый URL).
 * @param url http(s)-ссылка
 */
export function httpHost(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.hostname.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Идентификатор видео YouTube из любой формы ссылки: watch?v=…,
 * youtu.be/…, /shorts/…, /embed/…, /live/…, music.youtube.com —
 * либо null (не YouTube или без id).
 * @param url ссылка из описания
 */
export function parseYouTubeId(url: string): string | null {
  if (typeof url !== 'string' || url.length === 0) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  const host = parsed.hostname.toLowerCase();
  if (!YOUTUBE_HOSTS.has(host)) return null;
  const id = parsed.searchParams.get('v');
  if (id !== null && /^[A-Za-z0-9_-]{6,15}$/.test(id)) return id;
  // youtu.be/<id>, /shorts/<id>, /embed/<id>, /live/<id>
  const segments = parsed.pathname.split('/').filter((segment) => segment !== '');
  const last = segments[segments.length - 1];
  if (last !== undefined && /^[A-Za-z0-9_-]{6,15}$/.test(last)) {
    if (
      host.endsWith('youtu.be') ||
      segments.includes('shorts') ||
      segments.includes('embed') ||
      segments.includes('live')
    ) {
      return last;
    }
  }
  return null;
}

/** Прямые расширения медиа для http(s)-ссылок. */
const HTTP_VIDEO_EXTENSIONS: ReadonlySet<string> = new Set([
  'mp4',
  'webm',
  'ogv',
  'm4v',
  'mov',
  'mkv',
]);

/**
 * Прямая http(s)-ссылка на видеофайл (… .mp4 и т.п.) — открывается
 * встроенным <video>-плеером.
 * @param url ссылка из описания
 */
export function isHttpVideoUrl(url: string): boolean {
  if (httpHost(url) === null) return false;
  try {
    const pathname = new URL(url).pathname.toLowerCase();
    const dot = pathname.lastIndexOf('.');
    if (dot === -1) return false;
    return HTTP_VIDEO_EXTENSIONS.has(pathname.slice(dot + 1));
  } catch {
    return false;
  }
}

/**
 * URL встраивания YouTube-плеера по идентификатору видео.
 * @param videoId идентификатор из parseYouTubeId
 */
export function youTubeEmbedUrl(videoId: string): string {
  return `https://www.youtube.com/embed/${videoId}?autoplay=1&rel=0`;
}

/**
 * URL миниатюры YouTube (jq — 460×360, для карточки-плеера);
 * грузится из сети — офлайн карточка остаётся без превью.
 * @param videoId идентификатор из parseYouTubeId
 */
export function youTubeThumbUrl(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}
// ============================================================
// [END: Видеоссылки в описании]
// ============================================================
