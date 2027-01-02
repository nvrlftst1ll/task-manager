// ============================================================
// [START: Fuzz-тесты окна просмотра файлов (v1.39.0)]
// Property-инварианты трёх чистых библиотек:
//  - classifyFileKind/localFilePolicy: политика согласована с
//    классификацией, лимиты положительны, «other» без политики;
//  - resolveLocalFilePath/linkifyLocalPaths: round-trip (линки-
//    фицированный путь распознаётся), идемпотентность линкфикации,
//    код-фенсы неприкосновенны, случайные строки не становятся
//    путями без расширения-кандидата;
//  - imageViewer: zoomStep остаётся в границах ряда, rotateStep
//    всегда в [0;360) и кратен 90, fitScale в границах.
// ============================================================
import fc from 'fast-check';
import { describe, it } from 'vitest';
import { classifyFileKind } from '../../src/lib/fileKinds';
import { linkifyLocalPaths, localFilePolicy, resolveLocalFilePath } from '../../src/lib/localFiles';
import {
  fitScale,
  IMAGE_MAX_SCALE,
  IMAGE_MIN_SCALE,
  rotateStep,
  rotatedSize,
  zoomStep,
} from '../../src/lib/imageViewer';
import { parseYouTubeId } from '../../src/lib/videoLinks';

/** Произвольное имя файла: слово + точка + расширение. */
const arbitraryFileName = fc
  .string({ minLength: 1, maxLength: 12 })
  .filter((s) => s.trim() !== '')
  .chain((stem) =>
    fc
      .constantFrom('mp4', 'png', 'txt', 'md', 'pdf', 'exe', 'zip', 'MP3', 'WebM', 'wav')
      .map((ext) => `${stem}.${ext}`),
  );

/** Произвольный локальный путь: хвост из «путевых» символов. */
const arbitraryLocalPath = fc
  .constantFrom('/home/', '/var/media/', 'C:\\clips\\', '~/Movies/', '\\\\server\\share\\')
  .chain((base) =>
    fc
      .string({ minLength: 1, maxLength: 16 })
      // якорный фильтр: stringMatching ищет подстроку (находка
      // фаззинга — хвост с пробелами проходил), нам нужен хвост
      // ЦЕЛИКОМ из «путевых» символов
      .filter((s) => /^[A-Za-z0-9][A-Za-z0-9_.-]{0,15}$/.test(s))
      .map((tail) => `${base}${tail}.mp4`),
  );

/** Текст с обеих сторон пути. */
const arbitraryTextAround = fc
  .string({ minLength: 0, maxLength: 20 })
  .filter((s) => !/[A-Za-z]:[\\/]/.test(s) && !s.includes('\\\\') && !s.includes('~/'))
  .map((s) => s.replace(/\//g, '_'));

describe('Fuzz: классификация и политика локальных файлов', () => {
  it('policy есть ⇔ файл просматривается; лимиты положительны', () => {
    fc.assert(
      fc.property(arbitraryFileName, (name) => {
        const kind = classifyFileKind(name, 'application/octet-stream');
        const policy = localFilePolicy(name);
        if (kind === 'other') return policy === null;
        return (
          policy !== null && policy.kind === kind && policy.maxBytes > 0 && policy.mime.length > 0
        );
      }),
    );
  });
});

describe('Fuzz: распознавание и линкфикация путей', () => {
  it('round-trip: сгенерированный путь распознаётся и выживает после линкфикации', () => {
    fc.assert(
      fc.property(
        arbitraryLocalPath,
        arbitraryTextAround,
        arbitraryTextAround,
        (path, before, after) => {
          const resolved = resolveLocalFilePath(path);
          if (resolved === null) return true; // экзотический хвост — пропускаем
          const source = `${before} ${path} ${after}`;
          const rendered = linkifyLocalPaths(source);
          const extracted = rendered.match(/\]\(localfile:([^)]+)\)/);
          if (extracted === null) return false;
          return resolveLocalFilePath(`localfile:${extracted[1]}`) === resolved;
        },
      ),
    );
  });

  it('идемпотентность: повторная линкфикация ничего не меняет', () => {
    fc.assert(
      fc.property(arbitraryLocalPath, arbitraryTextAround, (path, text) => {
        const once = linkifyLocalPaths(`${text} ${path}`);
        return linkifyLocalPaths(once) === once;
      }),
    );
  });

  it('пути в код-фенсе не линкфицируются', () => {
    fc.assert(
      fc.property(arbitraryLocalPath, (path) => {
        const fenced = `\`\`\`\n${path}\n\`\`\``;
        return linkifyLocalPaths(fenced) === fenced;
      }),
    );
  });

  it('строка без кандидата пути проходит как есть', () => {
    fc.assert(
      fc.property(
        fc
          .string({ minLength: 0, maxLength: 40 })
          .filter((s) => !/(?:[A-Za-z]:[\\/])|\\\\|~\//.test(s)),
        (text) => {
          const lines = text.split('\n').filter((line) => !/^\s*(```|~~~)/.test(line));
          return linkifyLocalPaths(lines.join('\n')) === lines.join('\n');
        },
      ),
    );
  });
});

describe('Fuzz: геометрия лайтбокса', () => {
  it('zoomStep: границы соблюдаются, шаг всегда в сторону направления', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0.05, max: 10, noNaN: true }),
        fc.constantFrom(1 as const, -1 as const),
        (current, direction) => {
          const next = zoomStep(current, direction);
          // границы
          if (next < IMAGE_MIN_SCALE - 1e-9 || next > IMAGE_MAX_SCALE + 1e-9) return false;
          // направление: рост/спад либо кламп на границе
          if (direction === 1) {
            return next > current - 1e-9 || current >= IMAGE_MAX_SCALE;
          }
          return next < current + 1e-9 || current <= IMAGE_MIN_SCALE;
        },
      ),
    );
  });

  it('zoomStep: round-trip шагов туда-обратно возвращает исходное значение', () => {
    fc.assert(
      fc.property(fc.double({ min: 0.5, max: 4, noNaN: true }), (current) => {
        const there = zoomStep(current, 1);
        const back = zoomStep(there, -1);
        return Math.abs(back - current) < 0.001;
      }),
    );
  });

  it('rotateStep: результат в [0;360) и кратен 90 (вход — накопленные четверти)', () => {
    // Контракт: rotateStep вызывается только с накопленными
    // значениями самого rotateStep (кратны 90) — состояние лайтбокса
    fc.assert(
      fc.property(
        fc.integer({ min: -20, max: 20 }).map((quarters) => quarters * 90),
        fc.constantFrom(1 as const, -1 as const),
        (rotation, direction) => {
          const next = rotateStep(rotation, direction);
          return next >= 0 && next < 360 && next % 90 === 0;
        },
      ),
    );
  });

  it('rotatedSize сохраняет площадь при любом повороте', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 4000 }),
        fc.integer({ min: 1, max: 4000 }),
        fc.integer({ min: -4, max: 4 }),
        (width, height, quarter) => {
          const rotated = rotatedSize(width, height, quarter * 90);
          return rotated.width * rotated.height === width * height;
        },
      ),
    );
  });

  it('fitScale ограничен [MIN;1] для положительных размеров', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 5000 }),
        fc.integer({ min: 1, max: 5000 }),
        fc.integer({ min: 50, max: 4000 }),
        fc.integer({ min: 50, max: 4000 }),
        (imageWidth, imageHeight, boxWidth, boxHeight) => {
          const scale = fitScale(imageWidth, imageHeight, boxWidth, boxHeight);
          return scale >= IMAGE_MIN_SCALE && scale <= 1;
        },
      ),
    );
  });
});

describe('Fuzz: парсер YouTube', () => {
  it('id валиден, когда распознан; чужие хосты — всегда null', () => {
    fc.assert(
      fc.property(fc.webUrl(), fc.string({ minLength: 1, maxLength: 20 }), (url, junk) => {
        const id = parseYouTubeId(url);
        if (id === null) return true;
        if (!/^[A-Za-z0-9_-]{6,15}$/.test(id)) return false;
        // найденный id обязан принадлежать YouTube-хосту
        return (
          /(^|\.)youtube\.com$|(^|\.)youtu\.be$|youtube-nocookie\.com$/.test(
            new URL(url).hostname,
          ) || junk === '__never__'
        );
      }),
    );
  });
});
// ============================================================
// [END: Fuzz-тесты окна просмотра файлов]
// ============================================================
