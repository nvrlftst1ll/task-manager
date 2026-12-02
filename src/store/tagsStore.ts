// ============================================================
// [START: Стор цветов тегов (Zustand) + персистентность через IPC]
// Карта ЯВНЫХ override'ов цветов тегов текущего владельца
// (Record тег → TagColorValue — именованный пресет или кастомный
// hex). Отсутствие записи — детерминированный дефолт
// pickDefaultTagColor (чистая логика src/lib/tags.ts), его стор
// не хранит. Загрузка — один раз при активации профиля
// (эффект в App), setColor — оптимистично с откатом и тостом
// при ошибке (паттерн reorder в columnsStore / moveTask).
// ============================================================
import { create } from 'zustand';
import type { TagColorValue } from '../types';
import { getTaskApi } from '../lib/api';
import { getCurrentLanguage, t } from '../lib/i18n';
import { useUiStore } from './uiStore';

interface TagsState {
  /** Сохранённые владельцем цвета тегов (текущий профиль). */
  tagColors: Record<string, TagColorValue>;
  /** Загружает цвета тегов владельца (при активации профиля). */
  load: (ownerId: string) => Promise<void>;
  /**
   * Устанавливает цвет тега владельца: оптимистичное обновление,
   * подтверждение ответом API; при ошибке — тост и откат к прежней
   * карте (ошибка пробрасывается вызывающему).
   */
  setColor: (ownerId: string, tag: string, color: TagColorValue) => Promise<void>;
  /** Сброс при выходе из профиля (следующий вход загрузит свои). */
  reset: () => void;
}

export const useTagsStore = create<TagsState>()((set, get) => ({
  tagColors: {},

  load: async (ownerId) => {
    try {
      const tagColors = await getTaskApi().tags.colors(ownerId);
      set({ tagColors });
    } catch (error) {
      // Не блокируем интерфейс: чипы покажут дефолтные цвета,
      // ошибка логируется и сообщается тостом
      console.error('[tags] ошибка загрузки цветов:', error);
      const message = t(getCurrentLanguage(), 'toast.tagColorsLoadFailed');
      useUiStore.getState().showToast(message, 'error');
    }
  },

  setColor: async (ownerId, tag, color) => {
    const previous = get().tagColors;
    // Оптимистично: палитра в деталях уже закрылась, чип перекрасился
    // мгновенно; при ошибке откат и тост
    set((s) => ({ tagColors: { ...s.tagColors, [tag]: color } }));
    try {
      await getTaskApi().tags.setColor(ownerId, tag, color);
    } catch (error) {
      console.error('[tags] ошибка сохранения цвета:', error);
      const message = t(getCurrentLanguage(), 'toast.tagColorFailed');
      useUiStore.getState().showToast(message, 'error');
      set({ tagColors: previous });
      throw error;
    }
  },

  reset: () => set({ tagColors: {} }),
}));
// ============================================================
// [END: Стор цветов тегов]
// ============================================================
