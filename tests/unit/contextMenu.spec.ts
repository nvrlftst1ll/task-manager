// ============================================================
// [START: Unit-тесты контекстного меню (v1.33.0)]
// Две зоны: чистая геометрия placeContextMenu (src/lib) —
// базовое положение у курсора, прижатие к правому краю, раскрытие
// вверх у нижнего края, клиппинг в маленьком вьюпорте; и шаблон
// нативного меню правки buildInputMenuTemplate (electron/ipc) —
// локализация RU/EN и маппинг editFlags в доступность пунктов.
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
} from '../../src/lib/contextMenu';
import { buildInputMenuTemplate, INPUT_MENU_LABELS } from '../../electron/ipc/contextMenu';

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
// ============================================================
// [END: Unit-тесты контекстного меню]
// ============================================================
