// ============================================================
// [START: Unit-тесты окна просмотра файлов (v1.39.0)]
// Три чистые библиотеки: классификация файлов (fileKinds),
// локальные пути и политика чтения (localFiles), геометрия
// лайтбокса (imageViewer). Видеоссылки (videoLinks) — в соседнем
// videoLinks.spec.ts: там URL-парсинг, здесь — файлы и зум.
// ============================================================
import { describe, expect, it } from 'vitest';
import { baseName, classifyFileKind, fileExtension, isViewableKind } from '../../src/lib/fileKinds';
import {
  linkifyLocalPaths,
  localFilePolicy,
  LOCAL_FILE_URL_PREFIX,
  resolveLocalFilePath,
} from '../../src/lib/localFiles';
import {
  fitScale,
  IMAGE_MAX_SCALE,
  IMAGE_MIN_SCALE,
  rotateStep,
  rotatedSize,
  zoomStep,
} from '../../src/lib/imageViewer';

describe('classifyFileKind — чем открывать файл', () => {
  it('MIME — первоисточник: image/, video/, audio/, pdf, text/', () => {
    expect(classifyFileKind('file.bin', 'image/png')).toBe('image');
    expect(classifyFileKind('file.bin', 'video/mp4')).toBe('video');
    expect(classifyFileKind('file.bin', 'audio/mpeg')).toBe('audio');
    expect(classifyFileKind('file.bin', 'application/pdf')).toBe('pdf');
    expect(classifyFileKind('file.bin', 'text/plain')).toBe('text');
    expect(classifyFileKind('file.bin', 'application/json')).toBe('text');
  });

  it('расширение — фолбэк для octet-stream и пустого MIME', () => {
    expect(classifyFileKind('photo.PNG', 'application/octet-stream')).toBe('image');
    expect(classifyFileKind('clip.mp4', '')).toBe('video');
    expect(classifyFileKind('report.pdf', '')).toBe('pdf');
    expect(classifyFileKind('notes.txt', '')).toBe('text');
    expect(classifyFileKind('README.md', 'application/octet-stream')).toBe('text');
    expect(classifyFileKind('setup.exe', '')).toBe('other');
    expect(classifyFileKind('archive.zip', 'application/zip')).toBe('other');
  });

  it('fileExtension: без точки-начала, в нижнем регистре', () => {
    expect(fileExtension('a.TXT')).toBe('txt');
    expect(fileExtension('.bashrc')).toBe(''); // dotfile — не расширение
    expect(fileExtension('noext')).toBe('');
    expect(fileExtension('a.')).toBe('');
  });

  it('baseName режет и Windows-, и Unix-разделители', () => {
    expect(baseName('/home/user/clip.mp4')).toBe('clip.mp4');
    expect(baseName('C:\\Videos\\demo.mp4')).toBe('demo.mp4');
    expect(baseName('demo.mp4')).toBe('demo.mp4');
  });

  it('isViewableKind: всё кроме other открывается в окне', () => {
    for (const kind of ['image', 'video', 'audio', 'pdf', 'text'] as const) {
      expect(isViewableKind(kind)).toBe(true);
    }
    expect(isViewableKind('other')).toBe(false);
  });
});

describe('resolveLocalFilePath — распознавание путей', () => {
  it('Windows-диск, Unix-абсолютный, ~, UNC', () => {
    expect(resolveLocalFilePath('C:\\Videos\\demo.mp4')).toBe('C:\\Videos\\demo.mp4');
    expect(resolveLocalFilePath('D:/clips/a.webm')).toBe('D:/clips/a.webm');
    expect(resolveLocalFilePath('/home/user/clip.mp4')).toBe('/home/user/clip.mp4');
    expect(resolveLocalFilePath('~/Movies/demo.mp4')).toBe('~/Movies/demo.mp4');
    expect(resolveLocalFilePath('\\\\server\\share\\demo.mp4')).toBe('\\\\server\\share\\demo.mp4');
  });

  it('file:///-URL декодируется', () => {
    expect(resolveLocalFilePath('file:///home/user/my%20clip.mp4')).toBe('/home/user/my clip.mp4');
    expect(resolveLocalFilePath('file:///C:/Videos/demo.mp4')).toBe('C:/Videos/demo.mp4');
  });

  it('localfile:-маркер (рендерные ссылки) декодируется', () => {
    const encoded = encodeURIComponent('/home/user/clip.mp4');
    expect(resolveLocalFilePath(LOCAL_FILE_URL_PREFIX + encoded)).toBe('/home/user/clip.mp4');
  });

  it('не пути: относительные имена, URL-схемы, каталоги', () => {
    expect(resolveLocalFilePath('demo.mp4')).toBeNull();
    expect(resolveLocalFilePath('https://youtube.com/watch?v=x')).toBeNull();
    expect(resolveLocalFilePath('/home/user/')).toBeNull(); // без расширения
    expect(resolveLocalFilePath('')).toBeNull();
  });
});

describe('localFilePolicy — вид и лимит чтения', () => {
  it('просматриваемые расширения получают политику, exe — null', () => {
    expect(localFilePolicy('clip.mp4')?.kind).toBe('video');
    expect(localFilePolicy('photo.png')?.kind).toBe('image');
    expect(localFilePolicy('doc.pdf')?.kind).toBe('pdf');
    expect(localFilePolicy('notes.txt')?.kind).toBe('text');
    expect(localFilePolicy('setup.exe')).toBeNull();
    expect(localFilePolicy('data.zip')).toBeNull();
  });

  it('лимиты: текст ≤ медиа, MIME по расширению', () => {
    const text = localFilePolicy('notes.txt');
    const video = localFilePolicy('clip.mp4');
    const image = localFilePolicy('photo.png');
    expect(text).not.toBeNull();
    expect(video).not.toBeNull();
    expect(image).not.toBeNull();
    if (text && video && image) {
      expect(text.maxBytes).toBeLessThanOrEqual(image.maxBytes);
      expect(image.maxBytes).toBeLessThanOrEqual(video.maxBytes);
      expect(text.mime).toBe('text/plain');
      expect(video.mime).toBe('video/mp4');
      expect(image.mime).toBe('image/png');
    }
  });
});

describe('linkifyLocalPaths — пути становятся ссылками (только рендер)', () => {
  it('голый Unix-путь оборачивается в markdown-ссылку', () => {
    const source = 'Смотри /home/user/clip.mp4 до пятницы';
    const rendered = linkifyLocalPaths(source);
    expect(rendered).toBe(
      'Смотри [/home/user/clip.mp4](localfile:%2Fhome%2Fuser%2Fclip.mp4) до пятницы',
    );
  });

  it('Windows-путь тоже', () => {
    const rendered = linkifyLocalPaths('видео C:\\clips\\demo.mp4 тут');
    expect(rendered).toBe('видео [C:\\clips\\demo.mp4](localfile:C%3A%5Cclips%5Cdemo.mp4) тут');
  });

  it('код-фенсы и инлайн-код не затрагиваются', () => {
    const fenced = '```\n/home/user/clip.mp4\n```';
    expect(linkifyLocalPaths(fenced)).toBe(fenced);
    const inline = 'путь `/home/user/clip.mp4` в коде';
    expect(linkifyLocalPaths(inline)).toBe(inline);
  });

  it('существующие ссылки не двойной линкфикации', () => {
    const source = '[клип](/home/user/clip.mp4)';
    expect(linkifyLocalPaths(source)).toBe(source);
  });

  it('голые URL не рвутся на части (граница слева)', () => {
    // Регрессия живого зонда: «s:» в «https:» распознавалось как
    // диск Windows, и URL превращался в «http[ссылка]s://…»
    const httpsUrl = 'Демо: https://example.com/demo.mp4 тут';
    expect(linkifyLocalPaths(httpsUrl)).toBe(httpsUrl);
    const withPort = 'Видео http://media.local:8080/clip.mp4 готово';
    expect(linkifyLocalPaths(withPort)).toBe(withPort);
  });

  it('текст без путей проходит как есть', () => {
    const source = 'просто текст и / слеш';
    expect(linkifyLocalPaths(source)).toBe(source);
  });
});

describe('imageViewer — геометрия лайтбокса', () => {
  it('zoomStep: мультипликативный шаг ×1.25 симметричен вокруг 100%', () => {
    expect(zoomStep(1, 1)).toBe(1.25);
    expect(zoomStep(1.25, -1)).toBe(1);
    expect(zoomStep(1, -1)).toBeCloseTo(0.8, 4);
    expect(zoomStep(0.8, 1)).toBe(1);
  });

  it('zoomStep зажат в границах MIN…MAX', () => {
    expect(zoomStep(IMAGE_MIN_SCALE, -1)).toBe(IMAGE_MIN_SCALE);
    expect(zoomStep(IMAGE_MAX_SCALE, 1)).toBe(IMAGE_MAX_SCALE);
    expect(zoomStep(IMAGE_MAX_SCALE, -1)).toBeCloseTo(6.4, 4);
  });

  it('rotateStep нормализует в [0; 360)', () => {
    expect(rotateStep(0, 1)).toBe(90);
    expect(rotateStep(90, 1)).toBe(180);
    expect(rotateStep(0, -1)).toBe(270);
    expect(rotateStep(270, 1)).toBe(0);
    expect(rotateStep(180, -1)).toBe(90);
  });

  it('rotatedSize меняет стороны местами на 90°/270°', () => {
    expect(rotatedSize(800, 600, 90)).toEqual({ width: 600, height: 800 });
    expect(rotatedSize(800, 600, 270)).toEqual({ width: 600, height: 800 });
    expect(rotatedSize(800, 600, 0)).toEqual({ width: 800, height: 600 });
    expect(rotatedSize(800, 600, 180)).toEqual({ width: 800, height: 600 });
  });

  it('fitScale вписывает большую картинку и не растягивает маленькую', () => {
    // padding=32: (800−32)/2000 = 0.384 — ширина ограничивает
    expect(fitScale(2000, 1000, 800, 600)).toBeCloseTo(0.384, 4);
    expect(fitScale(1000, 2000, 800, 600)).toBeCloseTo((600 - 32) / 2000, 4);
    expect(fitScale(100, 50, 800, 600)).toBe(1);
    expect(fitScale(0, 0, 800, 600)).toBe(1);
  });
});
// ============================================================
// [END: Unit-тесты окна просмотра файлов]
// ============================================================
