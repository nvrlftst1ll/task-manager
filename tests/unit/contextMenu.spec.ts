// ============================================================
// [START: Unit-тесты контекстного меню (v1.33.0, v1.38.0)]
// Четыре зоны: чистая геометрия placeContextMenu (src/lib) —
// базовое положение у курсора, прижатие к правому краю, раскрытие
// вверх у нижнего края, клиппинг в маленьком вьюпорте; приоритет
// текстового выделения shouldPreferTextMenu (v1.38.0); шаблон
// нативного меню правки buildInputMenuTemplate (electron/ipc) —
// локализация RU/EN и маппинг editFlags в доступность пунктов;
// шаблон меню выделения buildTextMenuTemplate (v1.38.0).
// electron мокается по прецеденту windowBlurResize.spec.
// ============================================================
import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  Menu: { buildFromTemplate: (template: unknown[]) => ({ template }) },
}));

import {
  CONTEXT_MENU_CURSOR_GAP,
  CONTEXT_MENU_VIEWPORT_MARGIN,
  placeContextMenu,
  shouldPreferTextMenu,
  type TextMenuProbe,
} from '../../src/lib/contextMenu';
import {
  buildInputMenuTemplate,
  buildTextMenuTemplate,
  INPUT_MENU_LABELS,
} from '../../electron/ipc/contextMenu';

const flags = (canCopy: boolean) => ({
  canUndo: false,
  canRedo: false,
  canCut: false,
  canCopy,
  canPaste: false,
  canDelete: false,
  canSelectAll: false,
  canEditRichly: false,
});

describe('placeContextMenu — геометрия у курсора', () => {
  it('базовое положение: левый край у курсора, верх на GAP ниже', () => {
    const result = placeContextMenu(100, 100, 200, 300, 1280, 800);
    expect(result).toEqual({ left: 100, top: 100 + CONTEXT_MENU_CURSOR_GAP });
  });

  it('у правого края меню прижимается левым краем к окну', () => {
    const result = placeContextMenu(1200, 100, 200, 300, 1280, 800);
    expect(result.left).toBe(1280 - CONTEXT_MENU_VIEWPORT_MARGIN - 200);
    expect(result.top).toBe(100 + CONTEXT_MENU_CURSOR_GAP);
  });

  it('у нижнего края меню раскрывается вверх от курсора', () => {
    const result = placeContextMenu(100, 700, 200, 300, 1280, 800);
    // вниз не помещается: 704 + 300 > 800 − 8 → низ на GAP выше курсора
    expect(result.top).toBe(700 - CONTEXT_MENU_CURSOR_GAP - 300);
    expect(result.left).toBe(100);
  });

  it('у правого нижнего угла работают оба прижатия одновременно', () => {
    const result = placeContextMenu(1200, 700, 200, 300, 1280, 800);
    expect(result).toEqual({
      left: 1280 - CONTEXT_MENU_VIEWPORT_MARGIN - 200,
      top: 700 - CONTEXT_MENU_CURSOR_GAP - 300,
    });
  });

  it('меню больше вьюпорта ложится в верхний левый угол с отступом', () => {
    const result = placeContextMenu(10, 10, 400, 900, 300, 200);
    expect(result).toEqual({
      left: CONTEXT_MENU_VIEWPORT_MARGIN,
      top: CONTEXT_MENU_VIEWPORT_MARGIN,
    });
  });

  it('курсор у левого верхнего края (0;0) — меню вписывается с отступом', () => {
    const result = placeContextMenu(0, 0, 200, 300, 1280, 800);
    expect(result).toEqual({
      left: CONTEXT_MENU_VIEWPORT_MARGIN,
      top: CONTEXT_MENU_VIEWPORT_MARGIN + CONTEXT_MENU_CURSOR_GAP,
    });
  });

  it('отрицательные координаты курсора (синтетика) не уводят меню за край', () => {
    const result = placeContextMenu(-40, -120, 200, 300, 1280, 800);
    expect(result).toEqual({
      left: CONTEXT_MENU_VIEWPORT_MARGIN,
      top: CONTEXT_MENU_VIEWPORT_MARGIN + CONTEXT_MENU_CURSOR_GAP,
    });
  });

  it('нулевые размеры не ломают геометрию', () => {
    const result = placeContextMenu(100, 100, 0, 0, 1280, 800);
    expect(result).toEqual({ left: 100, top: 100 + CONTEXT_MENU_CURSOR_GAP });
  });

  it('координаты округляются до целых пикселей', () => {
    const result = placeContextMenu(100.7, 99.2, 200, 300, 1280, 800);
    expect(Number.isInteger(result.left)).toBe(true);
    expect(Number.isInteger(result.top)).toBe(true);
  });
});

describe('buildInputMenuTemplate — нативное меню полей ввода', () => {
  const allEnabled = {
    canUndo: true,
    canRedo: true,
    canCut: true,
    canCopy: true,
    canPaste: true,
    canDelete: true,
    canSelectAll: true,
    canEditRichly: true,
  };
  const allDisabled = {
    canUndo: false,
    canRedo: false,
    canCut: false,
    canCopy: false,
    canPaste: false,
    canDelete: false,
    canSelectAll: false,
    canEditRichly: false,
  };

  it('подписи локализуются языком приложения', () => {
    const ru = buildInputMenuTemplate(allEnabled, 'ru');
    const en = buildInputMenuTemplate(allEnabled, 'en');
    expect(ru.map((item) => item.label)).toContain('Вставить');
    expect(en.map((item) => item.label)).toContain('Paste');
  });

  it('editFlags выключают недоступные пункты', () => {
    const template = buildInputMenuTemplate(allDisabled, 'ru');
    for (const item of template) {
      if (item.type !== 'separator') {
        expect(item.enabled, `пункт ${item.label}`).toBe(false);
      }
    }
  });

  it('порядок фиксирован: undo/redo | cut/copy/paste | selectAll', () => {
    const template = buildInputMenuTemplate(allEnabled, 'en');
    const roles = template.map((item) => item.role ?? 'separator');
    expect(roles).toEqual([
      'undo',
      'redo',
      'separator',
      'cut',
      'copy',
      'paste',
      'separator',
      'selectAll',
    ]);
  });

  it('словарь подписей покрывает оба языка полностью', () => {
    expect(Object.keys(INPUT_MENU_LABELS).sort()).toEqual(['en', 'ru']);
    for (const labels of Object.values(INPUT_MENU_LABELS)) {
      for (const label of Object.values(labels)) {
        expect(label.length).toBeGreaterThan(0);
      }
    }
  });
});
describe('shouldPreferTextMenu — приоритет выделения (v1.38.0)', () => {
  it('выделение непусто и клик внутри него — меню текста', () => {
    const probe: TextMenuProbe = { selectionText: 'Название задачи', targetInSelection: true };
    expect(shouldPreferTextMenu(probe)).toBe(true);
  });

  it('выделение есть, но клик мимо — тематическое меню цели', () => {
    const probe: TextMenuProbe = { selectionText: 'Название задачи', targetInSelection: false };
    expect(shouldPreferTextMenu(probe)).toBe(false);
  });

  it('клик по элементу выделения, но текст «пустой» (пробелы) — не текстовое меню', () => {
    const probe: TextMenuProbe = { selectionText: '   \n\t  ', targetInSelection: true };
    expect(shouldPreferTextMenu(probe)).toBe(false);
  });

  it('пустая строка выделения — не текстовое меню', () => {
    const probe: TextMenuProbe = { selectionText: '', targetInSelection: true };
    expect(shouldPreferTextMenu(probe)).toBe(false);
  });

  it('текст с крайними пробелами — значим (trim, не обнуление)', () => {
    const probe: TextMenuProbe = { selectionText: '  цена  ', targetInSelection: true };
    expect(shouldPreferTextMenu(probe)).toBe(true);
  });

  it('инвариант: true ⇔ оба условия (перебор комбинаций)', () => {
    const texts = ['задача', '', '  \n '];
    const inSel = [true, false];
    for (const selectionText of texts) {
      for (const targetInSelection of inSel) {
        const result = shouldPreferTextMenu({ selectionText, targetInSelection });
        expect(result).toBe(selectionText.trim() !== '' && targetInSelection);
      }
    }
  });
});

describe('buildTextMenuTemplate — меню выделения на не-редактируемом тексте (v1.38.0)', () => {
  it('единственный пункт — Копировать, доступность из editFlags', () => {
    const enabled = buildTextMenuTemplate(flags(true), 'ru');
    expect(enabled).toHaveLength(1);
    expect(enabled[0]).toMatchObject({ role: 'copy', label: 'Копировать', enabled: true });

    const disabled = buildTextMenuTemplate(flags(false), 'ru');
    expect(disabled[0]).toMatchObject({ role: 'copy', enabled: false });
  });

  it('подписи локализуются языком приложения', () => {
    expect(buildTextMenuTemplate(flags(true), 'ru')[0].label).toBe('Копировать');
    expect(buildTextMenuTemplate(flags(true), 'en')[0].label).toBe('Copy');
  });

  it('роли cut/paste в меню выделения не попадают (не-редактируемый текст)', () => {
    const roles = buildTextMenuTemplate(flags(true), 'ru').map((item) => item.role);
    expect(roles).toEqual(['copy']);
  });
});
// ============================================================
// [END: Unit-тесты контекстного меню]
// ============================================================
