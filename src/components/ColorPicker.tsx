// ============================================================
// [START: Color picker — визуальный выбор + 5 форматов ввода]
// Универсальный пикер: область насыщенность/яркость + ползунок
// оттенка (HSV) и текстовые поля, живущие поверх общего драйфта.
// Формат полей переключается вкладками: HEX | RGB | HSL | LCH |
// OKLCH; поля синхронизированы — SV/hue пересчитывают все зеркала,
// коммит поля пересчитывает HSV и канонический hex. Пресеты
// передаёт вызывающая сторона (TAG_COLORS/COLUMN_COLORS/подсказки
// редактора тем) — клик по пресету применяется немедленно и
// закрывает пикер (onDone). Сам компонент НЕ позиционируется:
// рендерится обычным блоком в попапах/меню.
// ============================================================
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  clampChannel,
  colorToHex,
  formatHsl,
  formatLch,
  formatOklch,
  formatRgb,
  hexToRgb,
  hslToRgb,
  hsvToRgb,
  isCustomColor,
  lchToRgb,
  oklchToRgb,
  parseColorText,
  rgbToHex,
  rgbToHsl,
  rgbToHsv,
  rgbToLch,
  rgbToOklch,
} from '../lib/color';
import type { TagColor } from '../types';
import { useTranslation } from '../lib/i18n';

interface ColorPickerProps {
  /** Текущее значение (именованный пресет или #rrggbb). */
  value: string;
  /** Пресеты (TAG_COLORS/COLUMN_COLORS/подсказки); рендерятся свотчами над областью выбора. */
  presets: readonly string[];
  /** Выбор цвета: именованный пресет либо #rrggbb. */
  onChange: (color: string) => void;
  /** Закрыть пикер (вызывается после применения). */
  onDone: () => void;
}

/** Формат текстовых полей. */
type PickerFormat = 'hex' | 'rgb' | 'hsl' | 'lch' | 'oklch';
/** Трёхполевые форматы (все, кроме hex). */
type TripleFormat = Exclude<PickerFormat, 'hex'>;

const FORMATS: readonly PickerFormat[] = ['hex', 'rgb', 'hsl', 'lch', 'oklch'];

/** Зеркала-тройки для трёхполевых форматов (канонические числа). */
interface HslMirror {
  h: number;
  s: number;
  l: number;
}
interface LchMirror {
  l: number;
  c: number;
  h: number;
}

/**
 * Драйфт пикера: HSV — источник истины визуальной части; r/g/b и
 * hex — точные канонические зеркала; hsl/lch/oklch — зеркала
 * полной точности (для коммитов полей), их отображения
 * округляются только на выводе. Тексты полей допускают
 * промежуточный ввод: коммит живого числа НЕ переписывает текст
 * редактируемого поля (иначе «0.15» превратилось бы в «0» после
 * ввода «0.») — нормализация происходит на blur.
 */
interface ColorDraft {
  h: number;
  s: number;
  v: number;
  /** Точные каналы драйфта (целые 0..255). */
  r: number;
  g: number;
  b: number;
  /** Канонический hex драйфта (`#rrggbb`, нижний регистр). */
  hex: string;
  /** HSL-зеркало: h 0..360, s/l 0..100. */
  hsl: HslMirror;
  /** LCH-зеркало (D50): l 0..100, c 0..~150, h 0..360. */
  lch: LchMirror;
  /** OKLCH-зеркало (Oklab): l 0..1, c 0..~0.4, h 0..360. */
  oklch: LchMirror;
  /** Текст HEX-поля без решётки (свободный ввод пользователя). */
  hexText: string;
  /** Тексты трёхполевых форматов (свободный ввод). */
  texts: Record<TripleFormat, [string, string, string]>;
  /** Неверный текст HEX-поля: красная рамка, значение не применяется. */
  hexInvalid: boolean;
}

/** Шаг клавиатурного изменения насыщенности/яркости (2%). */
const SV_KEYBOARD_STEP = 0.02;
/** Шаг клавиатурного изменения оттенка (в градусах). */
const HUE_KEYBOARD_STEP = 3;

/** Клампит значение в 0..1. */
const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

/** Отображение HSL: целые (CSS-стиль hsl(210, 40%, 96%)). */
function displayHsl(m: HslMirror): [string, string, string] {
  return [String(Math.round(m.h)), String(Math.round(m.s)), String(Math.round(m.l))];
}

/** Отображение LCH: 2 знака после запятой. */
function displayLch(m: LchMirror): [string, string, string] {
  return [m.l.toFixed(2), m.c.toFixed(2), m.h.toFixed(2)];
}

/** Отображение OKLCH: L в процентах (1 знак), C — 3 знака, H — 1 знак. */
function displayOklch(m: LchMirror): [string, string, string] {
  return [(m.l * 100).toFixed(1), m.c.toFixed(3), m.h.toFixed(1)];
}

/**
 * Канонические тексты полей из зеркал драйфта — то, что blur
 * возвращает пользовательскому тексту (округлённое отображение).
 */
function canonicalTextFor(prev: ColorDraft, fmt: TripleFormat): [string, string, string] {
  if (fmt === 'rgb') return [String(prev.r), String(prev.g), String(prev.b)];
  if (fmt === 'hsl') return displayHsl(prev.hsl);
  if (fmt === 'lch') return displayLch(prev.lch);
  return displayOklch(prev.oklch);
}

/**
 * Строит консистентный драйфт из каналов RGB: все зеркала и тексты
 * пересчитываются из канонического цвета.
 */
function draftFromRgbChannels(r: number, g: number, b: number): ColorDraft {
  const rr = clampChannel(r);
  const gg = clampChannel(g);
  const bb = clampChannel(b);
  const hex = rgbToHex(rr, gg, bb);
  const hsv = rgbToHsv({ r: rr, g: gg, b: bb });
  const hsl = rgbToHsl({ r: rr, g: gg, b: bb });
  const lch = rgbToLch({ r: rr, g: gg, b: bb });
  const oklch = rgbToOklch({ r: rr, g: gg, b: bb });
  return {
    h: hsv.h,
    s: hsv.s,
    v: hsv.v,
    r: rr,
    g: gg,
    b: bb,
    hex,
    hsl,
    lch,
    oklch,
    hexText: hex.slice(1),
    texts: {
      rgb: [String(rr), String(gg), String(bb)],
      hsl: displayHsl(hsl),
      lch: displayLch(lch),
      oklch: displayOklch(oklch),
    },
    hexInvalid: false,
  };
}

/** Строит консистентный драйфт из HSV (зеркала — из hsvToRgb-каналов). */
function draftFromHsv(h: number, s: number, v: number): ColorDraft {
  const { r, g, b } = hsvToRgb({ h, s, v });
  return draftFromRgbChannels(r, g, b);
}

/** Строит драйфт из канонического hex. */
function draftFromHex(hex: string): ColorDraft {
  // hex приходит из colorToHex/parseColorText — всегда валиден;
  // фолбэк подстраховывает прямой вызов извне
  const rgb = hexToRgb(hex) ?? { r: 100, g: 116, b: 139 };
  return draftFromRgbChannels(rgb.r, rgb.g, rgb.b);
}

/** Текущее значение (пресет или hex) → начальный драйфт. */
function draftFromValue(value: string): ColorDraft {
  return draftFromHex(colorToHex(value));
}

/** Спецификация одного поля трёхполевого формата. */
interface FieldSpec {
  /** Подпись внутри поля (латинская буква + единица). */
  label: string;
  /** Ключ i18n для aria-label. */
  ariaKey:
    | 'colorPicker.red'
    | 'colorPicker.green'
    | 'colorPicker.blue'
    | 'colorPicker.hueLabel'
    | 'colorPicker.saturationLabel'
    | 'colorPicker.lightnessLabel'
    | 'colorPicker.chromaLabel';
  min: number;
  max: number;
  step: number;
}

/** Спецификации полей по форматам (порядок — как в CSS-записи). */
const FIELD_SPECS: Record<TripleFormat, readonly FieldSpec[]> = {
  rgb: [
    { label: 'R', ariaKey: 'colorPicker.red', min: 0, max: 255, step: 1 },
    { label: 'G', ariaKey: 'colorPicker.green', min: 0, max: 255, step: 1 },
    { label: 'B', ariaKey: 'colorPicker.blue', min: 0, max: 255, step: 1 },
  ],
  hsl: [
    { label: 'H°', ariaKey: 'colorPicker.hueLabel', min: 0, max: 360, step: 1 },
    { label: 'S%', ariaKey: 'colorPicker.saturationLabel', min: 0, max: 100, step: 1 },
    { label: 'L%', ariaKey: 'colorPicker.lightnessLabel', min: 0, max: 100, step: 1 },
  ],
  lch: [
    { label: 'L', ariaKey: 'colorPicker.lightnessLabel', min: 0, max: 100, step: 0.01 },
    { label: 'C', ariaKey: 'colorPicker.chromaLabel', min: 0, max: 150, step: 0.01 },
    { label: 'H°', ariaKey: 'colorPicker.hueLabel', min: 0, max: 360, step: 0.01 },
  ],
  oklch: [
    { label: 'L%', ariaKey: 'colorPicker.lightnessLabel', min: 0, max: 100, step: 0.1 },
    { label: 'C', ariaKey: 'colorPicker.chromaLabel', min: 0, max: 0.4, step: 0.001 },
    { label: 'H°', ariaKey: 'colorPicker.hueLabel', min: 0, max: 360, step: 0.1 },
  ],
};

/** Диапазоны клампа для коммитов (индекс поля → значение в системе формата). */
const CLAMPERS: Record<TripleFormat, readonly ((n: number) => number)[]> = {
  rgb: [(n) => clampChannel(n), (n) => clampChannel(n), (n) => clampChannel(n)],
  hsl: [
    (n) => Math.min(360, Math.max(0, n)),
    (n) => Math.min(100, Math.max(0, n)),
    (n) => Math.min(100, Math.max(0, n)),
  ],
  lch: [
    (n) => Math.min(100, Math.max(0, n)),
    (n) => Math.min(150, Math.max(0, n)),
    (n) => ((Math.min(360, Math.max(0, n)) % 360) + 360) % 360,
  ],
  oklch: [
    (n) => Math.min(100, Math.max(0, n)),
    (n) => Math.min(0.4, Math.max(0, n)),
    (n) => ((Math.min(360, Math.max(0, n)) % 360) + 360) % 360,
  ],
};

/**
 * Применяет новое значение одного поля формата: остальные
 * компоненты берутся из зеркал полной точности. Текст
 * редактируемого поля сохраняется как есть (нормализация — blur).
 */
function applyFieldValue(prev: ColorDraft, format: TripleFormat, index: 0 | 1 | 2, value: number): ColorDraft {
  if (format === 'rgb') {
    const channels: [number, number, number] = [prev.r, prev.g, prev.b];
    channels[index] = clampChannel(value);
    return draftFromRgbChannels(channels[0], channels[1], channels[2]);
  }
  if (format === 'hsl') {
    const mirror: [number, number, number] = [prev.hsl.h, prev.hsl.s, prev.hsl.l];
    mirror[index] = CLAMPERS.hsl[index](value);
    const rgb = hslToRgb({ h: mirror[0], s: mirror[1], l: mirror[2] });
    return draftFromRgbChannels(rgb.r, rgb.g, rgb.b);
  }
  if (format === 'lch') {
    const mirror: [number, number, number] = [prev.lch.l, prev.lch.c, prev.lch.h];
    mirror[index] = CLAMPERS.lch[index](value);
    const rgb = lchToRgb({ l: mirror[0], c: mirror[1], h: mirror[2] });
    return draftFromRgbChannels(rgb.r, rgb.g, rgb.b);
  }
  const mirror: [number, number, number] = [prev.oklch.l, prev.oklch.c, prev.oklch.h];
  // поле L — в процентах, зеркало хранит 0..1
  mirror[index] = index === 0 ? CLAMPERS.oklch[0](value) / 100 : CLAMPERS.oklch[index](value);
  const rgb = oklchToRgb({ l: mirror[0], c: mirror[1], h: mirror[2] });
  return draftFromRgbChannels(rgb.r, rgb.g, rgb.b);
}

/** Универсальный пикер цвета: пресеты + SV + hue + 5 форматов полей. */
export function ColorPicker({ value, presets, onChange, onDone }: ColorPickerProps) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<ColorDraft>(() => draftFromValue(value));
  const [format, setFormat] = useState<PickerFormat>('hex');
  const hexInputRef = useRef<HTMLInputElement | null>(null);

  // Внешнее значение могло измениться, пока пикер открыт (другое окно,
  // оптимистичный стор) — перечитываем драйфт; правки пользователя
  // не сбрасываем, если цвет не изменился
  useEffect(() => {
    const hex = colorToHex(value);
    setDraft((prev) => (prev.hex === hex ? prev : draftFromHex(hex)));
  }, [value]);

  /**
   * Применяет новый HSV: пересчитывает hex и текстовые зеркала.
   * Функциональный апдейт — drag между ре-рендерами не теряет h.
   */
  const applyHsv = (h: number, s: number, v: number) => {
    setDraft((prev) =>
      prev.h === h && prev.s === s && prev.v === v ? prev : draftFromHsv(h, s, v),
    );
  };

  /**
   * Коммит текста HEX-поля: parseColorText (hex, rgb(), hsl(),
   * lch(), oklch() — с решёткой и без); мусор помечает поле
   * красной рамкой без применения.
   */
  const commitHex = () => {
    setDraft((prev) => {
      const parsed = parseColorText(prev.hexText);
      if (parsed === null) return { ...prev, hexInvalid: true };
      const rgb = hexToRgb(parsed) ?? { r: 100, g: 116, b: 139 };
      return draftFromRgbChannels(rgb.r, rgb.g, rgb.b);
    });
  };

  /**
   * Коммит поля трёхполевого формата: живое число применяется
   * сразу (клампится), но текст редактируемого поля НЕ
   * нормализуется — иначе ввод десятичных («0.» → «0») ломается.
   */
  const commitField = (fmt: TripleFormat, index: 0 | 1 | 2, raw: string) => {
    setDraft((prev) => {
      const texts = { ...prev.texts } as ColorDraft['texts'];
      const triple = [...prev.texts[fmt]] as [string, string, string];
      triple[index] = raw;
      texts[fmt] = triple;
      const textOnly: ColorDraft = { ...prev, texts };
      if (raw.trim() === '') return textOnly;
      const num = Number(raw);
      if (!Number.isFinite(num)) return textOnly;
      const next = applyFieldValue(prev, fmt, index, num);
      // сохраняем пользовательский текст редактируемого поля
      const nextTexts = { ...next.texts } as ColorDraft['texts'];
      const nextTriple = [...next.texts[fmt]] as [string, string, string];
      nextTriple[index] = raw;
      nextTexts[fmt] = nextTriple;
      return { ...next, texts: nextTexts };
    });
  };

  /**
   * Blur поля: возвращает тексту каноническое отображение из
   * зеркал (чинит пустой/нечисловой ввод и округляет число).
   */
  const normalizeField = (fmt: TripleFormat, index: 0 | 1 | 2) => {
    setDraft((prev) => {
      const canonical = canonicalTextFor(prev, fmt)[index];
      if (prev.texts[fmt][index] === canonical) return prev;
      const texts = { ...prev.texts } as ColorDraft['texts'];
      const triple = [...prev.texts[fmt]] as [string, string, string];
      triple[index] = canonical;
      texts[fmt] = triple;
      return { ...prev, texts };
    });
  };

  /** Пересчёт SV из указателя над областью (v растёт кверху). */
  const updateSvFromPointer = (event: ReactPointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    setDraft((prev) => {
      const s = clamp01((event.clientX - rect.left) / rect.width);
      const v = clamp01(1 - (event.clientY - rect.top) / rect.height);
      return prev.s === s && prev.v === v ? prev : draftFromHsv(prev.h, s, v);
    });
  };

  /** Пересчёт оттенка из указателя над дорожкой hue. */
  const updateHueFromPointer = (event: ReactPointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width === 0) return;
    setDraft((prev) => {
      const h = Math.round(clamp01((event.clientX - rect.left) / rect.width) * 360) % 360;
      return prev.h === h ? prev : draftFromHsv(h, prev.s, prev.v);
    });
  };

  const handleSvPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    // Захват указателя: pointermove продолжает приходить на область
    // даже за её пределами (drag за пределы не «отлипает»)
    event.currentTarget.setPointerCapture(event.pointerId);
    updateSvFromPointer(event);
  };

  const handleSvPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    // Активный drag (кнопка/касание зажаты); обычный hover игнорируем
    if (event.buttons === 0) return;
    updateSvFromPointer(event);
  };

  const handleHuePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    updateHueFromPointer(event);
  };

  const handleHuePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.buttons === 0) return;
    updateHueFromPointer(event);
  };

  /** Клавиатура SV-области: стрелки двигают s (L/R) и v (U/D) на 2%. */
  const handleSvKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    let s = draft.s;
    let v = draft.v;
    let handled = true;
    switch (event.key) {
      case 'ArrowLeft':
        s = clamp01(s - SV_KEYBOARD_STEP);
        break;
      case 'ArrowRight':
        s = clamp01(s + SV_KEYBOARD_STEP);
        break;
      case 'ArrowUp':
        v = clamp01(v + SV_KEYBOARD_STEP);
        break;
      case 'ArrowDown':
        v = clamp01(v - SV_KEYBOARD_STEP);
        break;
      default:
        handled = false;
    }
    if (handled) {
      event.preventDefault();
      applyHsv(draft.h, s, v);
    }
  };

  /** Клавиатура hue-дорожки: стрелки ±3°, Home/End — край спектра. */
  const handleHueKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    let h = draft.h;
    let handled = true;
    switch (event.key) {
      case 'ArrowLeft':
      case 'ArrowDown':
        h = (h - HUE_KEYBOARD_STEP + 360) % 360;
        break;
      case 'ArrowRight':
      case 'ArrowUp':
        h = (h + HUE_KEYBOARD_STEP) % 360;
        break;
      case 'Home':
        h = 0;
        break;
      case 'End':
        h = 360 - HUE_KEYBOARD_STEP;
        break;
      default:
        handled = false;
    }
    if (handled) {
      event.preventDefault();
      applyHsv(h, draft.s, draft.v);
    }
  };

  /**
   * «Выбрать»: применяет драйфт. Незакоммиченный, но валидный текст
   * HEX-поля тоже применяется (клик по кнопке минуя Enter/blur);
   * мусор в поле игнорируется — визуальный цвет и есть драйфт.
   */
  const handleApply = () => {
    const parsed = parseColorText(draft.hexText);
    onChange(parsed ?? draft.hex);
    onDone();
  };

  /**
   * Подпись пресета: именованный пресет — ключ словаря color.*,
   * hex-пресет (подсказки редактора тем) — сам hex в верхнем
   * регистре. Свотч стилизуется --cp-color через colorToHex —
   * он понимает и пресеты, и hex.
   */
  const presetLabel = (preset: string): string =>
    isCustomColor(preset) ? preset.toUpperCase() : t(`color.${preset as TagColor}`);

  const valueIsCustom = value.startsWith('#');

  /** Тултип HEX-поля: цвет во всех форматах (по строке на формат). */
  const hexTooltip = [
    formatRgb(draft.hex),
    formatHsl(draft.hex),
    formatLch(draft.hex),
    formatOklch(draft.hex),
  ]
    .filter(Boolean)
    .join('\n');

  return (
    <div className="cp">
      {/* Пресеты над областью выбора + индикатор «Свой цвет»:
          клик по пресету (именованный или hex-подсказка редактора
          тем) применяется сразу и закрывает пикер */}
      <div className="cp__presets" role="group" aria-label={t('tags.pickColor')}>
        {presets.map((preset) => (
          <button
            key={preset}
            type="button"
            className={`cp-preset${preset === value ? ' cp-preset--active' : ''}`}
            aria-pressed={preset === value}
            aria-label={presetLabel(preset)}
            title={presetLabel(preset)}
            style={{ '--cp-color': colorToHex(preset) } as CSSProperties}
            onClick={() => {
              onChange(preset);
              onDone();
            }}
          />
        ))}
        {/* Кастомный свотч-индикатор: активен, когда value — hex;
            клик раскрывает формат HEX и фокусирует поле ввода */}
        <button
          type="button"
          className={`cp-preset cp-preset--custom${valueIsCustom ? ' cp-preset--active' : ''}`}
          aria-pressed={valueIsCustom}
          aria-label={t('color.custom')}
          title={t('color.custom')}
          onClick={() => {
            setFormat('hex');
            requestAnimationFrame(() => hexInputRef.current?.focus());
          }}
        />
      </div>

      {/* Область насыщенность/яркость: фон — два наложения градиентов
          поверх чистого оттенка (h обновляется инлайн) */}
      <div
        className="cp__sv"
        tabIndex={0}
        aria-label={t('colorPicker.svAria')}
        style={{
          background: `linear-gradient(to top, #000, rgba(0, 0, 0, 0)), linear-gradient(to right, #fff, rgba(255, 255, 255, 0)), hsl(${Math.round(draft.h)} 100% 50%)`,
        }}
        onPointerDown={handleSvPointerDown}
        onPointerMove={handleSvPointerMove}
        onKeyDown={handleSvKeyDown}
      >
        <span
          className="cp__sv-cursor"
          style={{ left: `${draft.s * 100}%`, top: `${(1 - draft.v) * 100}%` }}
          aria-hidden="true"
        />
      </div>

      {/* Ползунок оттенка: курсор-«палец» поверх радужной дорожки */}
      <div
        className="cp__hue"
        role="slider"
        tabIndex={0}
        aria-label={t('colorPicker.hueAria')}
        aria-valuemin={0}
        aria-valuemax={360}
        aria-valuenow={Math.round(draft.h)}
        onPointerDown={handleHuePointerDown}
        onPointerMove={handleHuePointerMove}
        onKeyDown={handleHueKeyDown}
      >
        <span
          className="cp__hue-cursor"
          style={{ left: `${(draft.h / 360) * 100}%` }}
          aria-hidden="true"
        />
      </div>

      {/* Предпросмотр цвета (v1.22.0): слева — исходное значение
          (цвет на момент открытия), справа — текущий драйфт; живой
          отклик до применения, доступно — role img с двумя метками */}
      <div
        className="cp__preview"
        role="img"
        aria-label={t('colorPicker.previewAria', {
          from: colorToHex(value).toUpperCase(),
          to: draft.hex.toUpperCase(),
        })}
      >
        <span className="cp__preview-old" style={{ background: colorToHex(value) }} />
        <span className="cp__preview-arrow" aria-hidden="true">
          →
        </span>
        <span className="cp__preview-new" style={{ background: draft.hex }} />
      </div>

      {/* Переключатель формата полей */}
      <div className="cp__formats" role="radiogroup" aria-label={t('colorPicker.formatLabel')}>
        {FORMATS.map((fmt) => (
          <button
            key={fmt}
            type="button"
            role="radio"
            aria-checked={format === fmt}
            className={`cp-format${format === fmt ? ' cp-format--active' : ''}`}
            onClick={() => setFormat(fmt)}
          >
            {fmt.toUpperCase()}
          </button>
        ))}
      </div>

      {format === 'hex' ? (
        <>
          {/* HEX-поле: префикс «#», моно-шрифт; Enter/blur коммитит,
              мусор — красная рамка без применения. Свободный текст
              понимает и функциональные записи (rgb/hsl/lch/oklch) */}
          <div className="cp__fields">
            <label className={`cp__hex${draft.hexInvalid ? ' cp__hex--invalid' : ''}`}>
              <span className="cp__hex-prefix" aria-hidden="true">
                #
              </span>
              <input
                ref={hexInputRef}
                className="cp__hex-input"
                type="text"
                value={draft.hexText}
                aria-label={t('colorPicker.hexLabel')}
                title={hexTooltip}
                spellCheck={false}
                autoComplete="off"
                maxLength={40}
                onChange={(event) => {
                  // ввод сбрасывает прежнюю невалидность — проверим на коммите
                  setDraft((prev) => ({ ...prev, hexText: event.target.value, hexInvalid: false }));
                }}
                onBlur={commitHex}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    // внутри <form> Enter обязан коммитить поле, а не сабмитить
                    event.preventDefault();
                    commitHex();
                  }
                }}
              />
            </label>
            {draft.hexInvalid && <span className="cp__error">{t('colorPicker.invalid')}</span>}
          </div>
        </>
      ) : (
        <div
          className="cp__channels"
          role="group"
          aria-label={format === 'rgb' ? t('colorPicker.rgbLabel') : format === 'hsl' ? t('colorPicker.hslLabel') : format === 'lch' ? t('colorPicker.lchLabel') : t('colorPicker.oklchLabel')}
        >
          {FIELD_SPECS[format].map((spec, index) => {
            const idx = index as 0 | 1 | 2;
            return (
              <label className="cp__channel" key={spec.label}>
                <span className="cp__channel-label" aria-hidden="true">
                  {spec.label}
                </span>
                <input
                  className="cp__channel-input"
                  type="number"
                  min={spec.min}
                  max={spec.max}
                  step={spec.step}
                  value={draft.texts[format][idx]}
                  aria-label={t(spec.ariaKey)}
                  onChange={(event) => commitField(format, idx, event.target.value)}
                  onBlur={() => normalizeField(format, idx)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') event.preventDefault();
                  }}
                />
              </label>
            );
          })}
        </div>
      )}

      <button type="button" className="btn btn--primary cp__apply" onClick={handleApply}>
        {t('colorPicker.apply')}
      </button>
    </div>
  );
}
// ============================================================
// [END: Color picker — визуальный выбор + 5 форматов ввода]
// ============================================================
