// ============================================================
// [START: Unit-тесты синхронизации размытия при live-resize (v1.30.3)]
// Проверяется логика syncBackgroundBlurOnResize без DWM (на Linux
// FFI-путь платформенно-выключен — окно-заглушка и электрона-мок
// достаточны, реальные границы Windows-машины покрывает проводка
// verify-bg-effects.mjs):
//  1) выключенное размытие не синхронизируется вовсе;
//  2) burst событий в одном тике — ровно ОДНА ведущая синхрониза-
//     ция + ОДНА отложенная хвостовая (троттлинг ~кадра);
//  3) события, разнесённые дальше интервала, синхронизируют каждое;
//  4) закрытое окно игнорируется тихо (и в хвостовом таймере);
//  5) хвостовая синхронизация отменяется ведущей, размытие успели
//     выключить — таймер не считает пустую синхронизацию.
// Состояние модуля (lastBlurPx/счётчики) живёт в замыкании — каждый
// тест получает свежую копию через vi.resetModules() + dynamic import.
// ============================================================
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BrowserWindow } from 'electron';

// electron в Node-окружении — строка-путь к бинарнику; модуль
// windowBlur трогает его только внутри try/catch (diag), но мок
// детерминированнее: isReady()==false — журнал диагностики молчит.
vi.mock('electron', () => ({
  app: { isReady: () => false, getPath: (name: string) => `/tmp/tm-${name}` },
}));

/** Минимальное окно-заглушка: всё, к чему прикасается windowBlur. */
function fakeWindow(destroyed = false): BrowserWindow {
  return {
    id: 7,
    isDestroyed: () => destroyed,
    isMaximized: () => false,
    isFullScreen: () => false,
    getNativeWindowHandle: () => Buffer.alloc(8),
  } as unknown as BrowserWindow;
}

/** Свежая копия модуля (сброс lastBlurPx/счётчиков/таймеров). */
async function freshModule(): Promise<typeof import('../../electron/ipc/windowBlur')> {
  vi.resetModules();
  return import('../../electron/ipc/windowBlur');
}

describe('syncBackgroundBlurOnResize — синхронизация размытия при live-resize', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('выключенное размытие не синхронизируется', async () => {
    const blur = await freshModule();
    const win = fakeWindow();
    blur.syncBackgroundBlurOnResize(win);
    blur.syncBackgroundBlurOnResize(win);
    blur.syncBackgroundBlurOnResize(win);
    expect(blur.backgroundBlurResizeSyncCount()).toBe(0);
  });

  it('burst в одном тике — ведущая + хвостовая, не 25', async () => {
    const blur = await freshModule();
    const win = fakeWindow();
    blur.applyNativeBackgroundBlur(win, 12); // на Linux FFI нет — lastBlurPx запомнен
    for (let i = 0; i < 25; i += 1) blur.syncBackgroundBlurOnResize(win);
    expect(blur.backgroundBlurResizeSyncCount()).toBe(1); // ведущая
    vi.advanceTimersByTime(16);
    expect(blur.backgroundBlurResizeSyncCount()).toBe(2); // хвостовая
    vi.advanceTimersByTime(1000);
    expect(blur.backgroundBlurResizeSyncCount()).toBe(2); // новых нет
  });

  it('события разнесённые дальше интервала — каждое синхронизирует', async () => {
    const blur = await freshModule();
    const win = fakeWindow();
    blur.applyNativeBackgroundBlur(win, 12);
    for (let i = 0; i < 5; i += 1) {
      vi.advanceTimersByTime(20);
      blur.syncBackgroundBlurOnResize(win);
    }
    expect(blur.backgroundBlurResizeSyncCount()).toBe(5);
    vi.advanceTimersByTime(100);
    expect(blur.backgroundBlurResizeSyncCount()).toBe(5);
  });

  it('null и закрытое окно игнорируются тихо', async () => {
    const blur = await freshModule();
    const win = fakeWindow();
    blur.applyNativeBackgroundBlur(win, 12);
    blur.syncBackgroundBlurOnResize(null);
    blur.syncBackgroundBlurOnResize(fakeWindow(true));
    expect(blur.backgroundBlurResizeSyncCount()).toBe(0);
  });

  it('выключение размытия гасит и хвостовую синхронизацию', async () => {
    const blur = await freshModule();
    const win = fakeWindow();
    blur.applyNativeBackgroundBlur(win, 12);
    blur.syncBackgroundBlurOnResize(win); // ведущая
    vi.advanceTimersByTime(5);
    blur.syncBackgroundBlurOnResize(win); // близко — хвост запланирован
    blur.applyNativeBackgroundBlur(win, 0); // размытие успели выключить
    vi.advanceTimersByTime(16); // хвост стреляет, но размытие выключено
    expect(blur.backgroundBlurResizeSyncCount()).toBe(1);
  });
});
// ============================================================
// [END: Unit-тесты синхронизации размытия при live-resize (v1.30.3)]
// ============================================================
