// ============================================================
// [START: Color picker — визуальный выбор + HEX/RGB]
// Кастомный цвет для тегов и столбцов: область насыщенность/
// яркость + ползунок оттенка (HSV) и текстовые поля, живущие
// поверх общего драйфта. Поля синхронизированы: SV/hue пересчитывают
// hex и R/G/B, коммит HEX/RGB пересчитывает HSV. Пресеты передаёт
// вызывающая сторона (TAG_COLORS/COLUMN_COLORS) — клик по пресету
// применяется немедленно и закрывает пикер (onDone). Сам компонент
// НЕ позиционируется: рендерится обычным блоком в попапах/меню.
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
  formatRgb,
  hexToRgb,
  hsvToRgb,
  isCustomColor,
  parseColorText,
  rgbToHex,
  rgbToHsv,
} from '../lib/color';
import type { TagColor } from '../types';
import { useTranslation } from '../lib/i18n';

interface ColorPickerProps {
  /** Текущее значение (именованный пресет или #rrggbb). */
  value: string;
  /** Пресеты (TAG_COLORS или COLUMN_COLORS); рендерятся свотчами над областью выбора. */
  presets: readonly string[];
  /** Выбор цвета: именованный пресет либо #rrggbb. */
  onChange: (color: string) => void;
  /** Закрыть пикер (вызывается после применения). */
  onDone: () => void;
}

/**
 * Драйфт пикера: HSV — источник истины визуальной части; r/g/b и
 * hex — точные канонические зеркала (хранятся явно, без HSV-круга:
 * ввод «100» не должен превращаться в «99» после round-trip).
 * Текстовые поля допускают промежуточный ввод; hexText хранится
 * БЕЗ решётки: префикс «#» рендерится рядом.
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
  /** Текст HEX-поля без решётки (свободный ввод пользователя). */
  hexText: string;
  rText: string;
  gText: string;
  bText: string;
  /** Неверный текст HEX-поля: красная рамка, значение не применяется. */
  hexInvalid: boolean;
}

/** Шаг клавиатурного изменения насыщенности/яркости (2%). */
const SV_KEYBOARD_STEP = 0.02;
/** Шаг клавиатурного изменения оттенка (в градусах). */
const HUE_KEYBOARD_STEP = 3;

/** Клампит значение в 0..1. */
const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

/** Строит консистентный драйфт из HSV (зеркала — из hsvToRgb). */
function draftFromHsv(h: number, s: number, v: number): ColorDraft {
  return draftFromRgb(hsvToRgb({ h, s, v }), { h, s, v });
}

/**
 * Строит драйфт из каналов RGB: r/g/b, hex и тексты — точные
 * значения; HSV для визуальных курсоров передаётся опционально
 * (иначе считается через rgbToHsv).
 */
function draftFromRgb(
  rgb: { r: number; g: number; b: number },
  hsv?: { h: number; s: number; v: number },
): ColorDraft {
  const hex = rgbToHex(rgb.r, rgb.g, rgb.b);
  const { h, s, v } = hsv ?? rgbToHsv(rgb);
  return {
    h,
    s,
    v,
    r: rgb.r,
    g: rgb.g,
    b: rgb.b,
    hex,
    hexText: hex.slice(1),
    rText: String(rgb.r),
    gText: String(rgb.g),
    bText: String(rgb.b),
    hexInvalid: false,
  };
}

/** Строит драйфт из канонического hex. */
function draftFromHex(hex: string): ColorDraft {
  // hex приходит из colorToHex/parseColorText — всегда валиден;
  // фолбэк подстраховывает прямой вызов извне
  return draftFromRgb(hexToRgb(hex) ?? { r: 100, g: 116, b: 139 });
}

/** Текущее значение (пресет или hex) → начальный драйфт. */
function draftFromValue(value: string): ColorDraft {
  return draftFromHex(colorToHex(value));
}

/** Универсальный пикер цвета: пресеты + SV + hue + HEX/RGB. */
export function ColorPicker({ value, presets, onChange, onDone }: ColorPickerProps) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<ColorDraft>(() => draftFromValue(value));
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
   * Коммит текста HEX-поля: parseColorText (в т.ч. rgb(...) и ввод
   * без решётки); мусор помечает поле красной рамкой без применения.
   */
  const commitHex = () => {
    setDraft((prev) => {
      const parsed = parseColorText(prev.hexText);
      if (parsed === null) return { ...prev, hexInvalid: true };
      return draftFromRgb(hexToRgb(parsed) ?? { r: 100, g: 116, b: 139 });
    });
  };

  /**
   * Коммит канала RGB: число клампится в 0..255 и применяется;
   * пустой/нечисловой текст — просто текст (значение не меняется).
   */
  const commitChannel = (channel: 'r' | 'g' | 'b', raw: string) => {
    setDraft((prev) => {
      const textOnly: ColorDraft =
        channel === 'r'
          ? { ...prev, rText: raw }
          : channel === 'g'
            ? { ...prev, gText: raw }
            : { ...prev, bText: raw };
      if (raw.trim() === '') return textOnly;
      const num = Number(raw);
      if (!Number.isFinite(num)) return textOnly;
      // точные каналы драйфта — без HSV-круга
      const next =
        channel === 'r'
          ? { ...prev, r: clampChannel(num) }
          : channel === 'g'
            ? { ...prev, g: clampChannel(num) }
            : { ...prev, b: clampChannel(num) };
      return draftFromRgb(next);
    });
  };

  /**
   * Blur канала: возвращает тексту каноническое значение (чинит
   * пустой/нечисловой ввод, потерянный после onChange).
   */
  const normalizeChannelText = (channel: 'r' | 'g' | 'b') => {
    setDraft((prev) => {
      if (channel === 'r')
        return prev.rText === String(prev.r) ? prev : { ...prev, rText: String(prev.r) };
      if (channel === 'g')
        return prev.gText === String(prev.g) ? prev : { ...prev, gText: String(prev.g) };
      return prev.bText === String(prev.b) ? prev : { ...prev, bText: String(prev.b) };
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
            клик фокусирует поле HEX (ввод своего цвета) */}
        <button
          type="button"
          className={`cp-preset cp-preset--custom${valueIsCustom ? ' cp-preset--active' : ''}`}
          aria-pressed={valueIsCustom}
          aria-label={t('color.custom')}
          title={t('color.custom')}
          onClick={() => hexInputRef.current?.focus()}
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

      <div className="cp__fields">
        {/* HEX-поле: префикс «#», моно-шрифт; Enter/blur коммитит,
            мусор — красная рамка без применения */}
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
            title={formatRgb(draft.hex)}
            spellCheck={false}
            autoComplete="off"
            maxLength={24}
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

        {/* Три канала RGB: подпись внутри поля, ввод клампится */}
        <div className="cp__rgb" role="group" aria-label={t('colorPicker.rgbLabel')}>
          <label className="cp__rgb-field">
            <span className="cp__rgb-label" aria-hidden="true">
              R
            </span>
            <input
              className="cp__rgb-input"
              type="number"
              min={0}
              max={255}
              value={draft.rText}
              aria-label={t('colorPicker.red')}
              onChange={(event) => commitChannel('r', event.target.value)}
              onBlur={() => normalizeChannelText('r')}
              onKeyDown={(event) => {
                if (event.key === 'Enter') event.preventDefault();
              }}
            />
          </label>
          <label className="cp__rgb-field">
            <span className="cp__rgb-label" aria-hidden="true">
              G
            </span>
            <input
              className="cp__rgb-input"
              type="number"
              min={0}
              max={255}
              value={draft.gText}
              aria-label={t('colorPicker.green')}
              onChange={(event) => commitChannel('g', event.target.value)}
              onBlur={() => normalizeChannelText('g')}
              onKeyDown={(event) => {
                if (event.key === 'Enter') event.preventDefault();
              }}
            />
          </label>
          <label className="cp__rgb-field">
            <span className="cp__rgb-label" aria-hidden="true">
              B
            </span>
            <input
              className="cp__rgb-input"
              type="number"
              min={0}
              max={255}
              value={draft.bText}
              aria-label={t('colorPicker.blue')}
              onChange={(event) => commitChannel('b', event.target.value)}
              onBlur={() => normalizeChannelText('b')}
              onKeyDown={(event) => {
                if (event.key === 'Enter') event.preventDefault();
              }}
            />
          </label>
        </div>
      </div>

      <button type="button" className="btn btn--primary cp__apply" onClick={handleApply}>
        {t('colorPicker.apply')}
      </button>
    </div>
  );
}
// ============================================================
// [END: Color picker — визуальный выбор + HEX/RGB]
// ============================================================
