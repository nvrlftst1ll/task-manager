// ============================================================
// [START: Стор пользовательских тем (Zustand)]
// Список тем живёт в SQLite (через IPC)/localStorage и приходит
// из customThemes.list. save/remove обновляют массив по ответу
// бэкенда. Отдельное поле preview — живой предпросмотр редактора
// тем: пока редактор открыт, useTheme применяет preview вместо
// сохранённой активной темы (очищается при закрытии/сохранении).
// Тосты переводятся словарём i18n через getCurrentLanguage()
// (actions стора выполняются вне React).
// ============================================================
import { create } from 'zustand';
import type { CustomTheme, CustomThemeDraft, CustomThemeInput } from '../types';
import { getTaskApi } from '../lib/api';
import { getCurrentLanguage, t } from '../lib/i18n';
import { useUiStore } from './uiStore';

interface CustomThemesState {
  themes: CustomTheme[];
  loaded: boolean;
  /**
   * Драйфт живого предпросмотра из редактора тем либо null:
   * цвета + эффекты столбцов + градиенты. НЕ сохраняется:
   * сбрасывается при закрытии редактора.
   */
  preview: CustomThemeDraft | null;
  load: () => Promise<void>;
  save: (input: CustomThemeInput) => Promise<CustomTheme>;
  remove: (id: string) => Promise<void>;
  setPreview: (draft: CustomThemeDraft | null) => void;
}

export const useCustomThemesStore = create<CustomThemesState>()((set, get) => ({
  themes: [],
  loaded: false,
  preview: null,

  load: async () => {
    try {
      const themes = await getTaskApi().customThemes.list();
      set({ themes, loaded: true });
    } catch (error) {
      console.error('[custom-themes] ошибка загрузки:', error);
      // Пустой список: встроенные профили остаются доступны
      set({ loaded: true });
      useUiStore
        .getState()
        .showToast(t(getCurrentLanguage(), 'toast.customThemesLoadFailed'), 'error');
    }
  },

  save: async (input) => {
    // Валидация на уровне редактора; здесь реакция на ошибку API
    const theme = await getTaskApi().customThemes.save(input);
    const themes = await getTaskApi().customThemes.list();
    set({ themes });
    return theme;
  },

  remove: async (id) => {
    try {
      const themes = await getTaskApi().customThemes.remove(id);
      set({ themes });
    } catch (error) {
      console.error('[custom-themes] ошибка удаления:', error);
      useUiStore
        .getState()
        .showToast(t(getCurrentLanguage(), 'toast.customThemeDeleteFailed'), 'error');
      throw error;
    }
  },

  setPreview: (draft) => {
    if (get().preview === draft) return;
    set({ preview: draft });
  },
}));
// ============================================================
// [END: Стор пользовательских тем]
// ============================================================
