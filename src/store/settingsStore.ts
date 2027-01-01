// ============================================================
// [START: Стор настроек (Zustand) — тема, язык, уведомления, онбординг]
// Записи оптимистичны с откатом; main-процесс кладёт значения
// в SQLite, поэтому настройки переживают перезапуск. Тосты
// переводятся словарём i18n через getCurrentLanguage() (actions
// стора выполняются вне React — хуки недоступны).
// ВАЖНО: модуль i18n импортирует этот стор (подписка на язык), а
// стор импортирует t/getCurrentLanguage из i18n — циклическая
// зависимость безопасна: обе стороны используют экспорты только
// внутри функций, топ-уровень модулей значений не требует.
// ============================================================
import { create } from 'zustand';
import { DEFAULT_SETTINGS, type Settings } from '../types';
import { getTaskApi } from '../lib/api';
import { getCurrentLanguage, t } from '../lib/i18n';
import { useUiStore } from './uiStore';

interface SettingsState {
  settings: Settings;
  loaded: boolean;
  load: () => Promise<void>;
  update: (patch: Partial<Settings>) => Promise<void>;
  /**
   * Восстанавливает настройки по умолчанию (кроме onboarded —
   * это одноразовое знакомство, а не пользовательская настройка).
   * Данные (задачи/архив/темы) не затрагиваются.
   */
  resetSettings: () => Promise<void>;
}

export const useSettingsStore = create<SettingsState>()((set, get) => ({
  settings: DEFAULT_SETTINGS,
  loaded: false,

  load: async () => {
    try {
      const settings = await getTaskApi().settings.getAll();
      set({ settings, loaded: true });
    } catch (error) {
      console.error('[settings] ошибка загрузки:', error);
      // Работаем на дефолтах, приложение остаётся пригодным к использованию
      set({ loaded: true });
      useUiStore.getState().showToast(t(getCurrentLanguage(), 'toast.settingsLoadFailed'), 'error');
    }
  },

  update: async (patch) => {
    const previous = get().settings;
    set({ settings: { ...previous, ...patch } }); // оптимистично
    try {
      const settings = await getTaskApi().settings.set(patch);
      set({ settings });
    } catch (error) {
      console.error('[settings] ошибка сохранения:', error);
      set({ settings: previous }); // откат
      useUiStore.getState().showToast(t(getCurrentLanguage(), 'toast.settingsSaveFailed'), 'error');
    }
  },

  resetSettings: async () => {
    // Дефолты без onboarded: повторный онбординг — не то, что
    // ожидает пользователь от «сброса настроек» (app-default-
    // components: reset to defaults возвращает настройки, а не
    // первичный опыт). Реализация — обычный update: оптимистично,
    // с откатом и персистом через тот же IPC-канал
    await get().update({
      theme: DEFAULT_SETTINGS.theme,
      colorProfile: DEFAULT_SETTINGS.colorProfile,
      activeCustomThemeId: DEFAULT_SETTINGS.activeCustomThemeId,
      language: DEFAULT_SETTINGS.language,
      fontFamily: DEFAULT_SETTINGS.fontFamily,
      blurShape: DEFAULT_SETTINGS.blurShape,
      notificationsEnabled: DEFAULT_SETTINGS.notificationsEnabled,
      deadlineThresholdHours: DEFAULT_SETTINGS.deadlineThresholdHours,
      trashRetention: DEFAULT_SETTINGS.trashRetention,
    });
    useUiStore.getState().showToast(t(getCurrentLanguage(), 'toast.settingsReset'));
  },
}));
// ============================================================
// [END: Стор настроек]
// ============================================================
