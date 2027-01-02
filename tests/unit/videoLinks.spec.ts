// ============================================================
// [START: Unit-тесты видеоссылок (v1.39.0)]
// Парсинг YouTube (все формы адресов), прямые http-ссылки на
// видеофайлы, URL встраивания и миниатюры. Чистые функции из
// src/lib/videoLinks.ts — без DOM.
// ============================================================
import { describe, expect, it } from 'vitest';
import {
  httpHost,
  isHttpVideoUrl,
  parseYouTubeId,
  youTubeEmbedUrl,
  youTubeThumbUrl,
} from '../../src/lib/videoLinks';

describe('parseYouTubeId — все формы адресов YouTube', () => {
  it('watch?v= на всех хостах', () => {
    expect(parseYouTubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(parseYouTubeId('https://m.youtube.com/watch?v=dQw4w9WgXcQ&t=1s')).toBe('dQw4w9WgXcQ');
    expect(parseYouTubeId('https://music.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
  });

  it('youtu.be/, /shorts/, /embed/, /live/', () => {
    expect(parseYouTubeId('https://youtu.be/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(parseYouTubeId('https://www.youtube.com/shorts/abc123XYZ_-')).toBe('abc123XYZ_-');
    expect(parseYouTubeId('https://www.youtube.com/embed/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(parseYouTubeId('https://www.youtube.com/live/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
  });

  it('не-YouTube и мусор — null (без ложных срабатываний)', () => {
    expect(parseYouTubeId('https://vimeo.com/12345')).toBeNull();
    expect(parseYouTubeId('https://example.com/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(parseYouTubeId('https://www.youtube.com/')).toBeNull();
    expect(parseYouTubeId('не ссылка')).toBeNull();
    expect(parseYouTubeId('ftp://youtube.com/watch?v=x')).toBeNull();
    // плейлист без id видео
    expect(parseYouTubeId('https://www.youtube.com/playlist?list=PL123')).toBeNull();
  });

  it('короткие/длинные «id» отбрасываются', () => {
    expect(parseYouTubeId('https://youtu.be/abc')).toBeNull();
    expect(parseYouTubeId('https://youtu.be/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')).toBeNull();
  });
});

describe('isHttpVideoUrl — прямые ссылки на видеофайлы', () => {
  it('расширения видео на http(s)', () => {
    expect(isHttpVideoUrl('https://example.com/clip.mp4')).toBe(true);
    expect(isHttpVideoUrl('http://example.com/clip.WEBM')).toBe(true);
    expect(isHttpVideoUrl('https://cdn.example.com/a/b/movie.mkv?token=1')).toBe(true);
  });

  it('страницы и прочие файлы — false', () => {
    expect(isHttpVideoUrl('https://example.com/')).toBe(false);
    expect(isHttpVideoUrl('https://example.com/page.html')).toBe(false);
    expect(isHttpVideoUrl('https://youtube.com/watch?v=x')).toBe(false);
    expect(isHttpVideoUrl('ftp://example.com/clip.mp4')).toBe(false);
    expect(isHttpVideoUrl('не url')).toBe(false);
  });
});

describe('URL встраивания и миниатюры', () => {
  it('embed: /embed/<id>?autoplay=1&rel=0', () => {
    expect(youTubeEmbedUrl('dQw4w9WgXcQ')).toBe(
      'https://www.youtube.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0',
    );
  });

  it('миниатюра: i.ytimg.com/vi/<id>/hqdefault.jpg', () => {
    expect(youTubeThumbUrl('abc123')).toBe('https://i.ytimg.com/vi/abc123/hqdefault.jpg');
  });
});

describe('httpHost — хост http(s)-ссылки', () => {
  it('нижний регистр, без порта', () => {
    expect(httpHost('https://WWW.Example.COM/x')).toBe('www.example.com');
    expect(httpHost('http://example.com:8080/x')).toBe('example.com');
  });

  it('не-http(s) и мусор — null', () => {
    expect(httpHost('javascript:alert(1)')).toBeNull();
    expect(httpHost('пример')).toBeNull();
  });
});
// ============================================================
// [END: Unit-тесты видеоссылок]
// ============================================================
