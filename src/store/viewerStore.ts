// ============================================================
// [START: Стор окна просмотра файлов (Zustand, v1.39.0)]
// Единственный источник «что открыто в окне просмотра»:
// вложение задачи (картинка/текст/pdf/видео по id), локальный
// файл с компьютера (по пути), видеоссылка из описания (YouTube
// или прямой URL). Данные грузит сам ViewerModal — стору достаточно
// адреса. attachmentRevision инкрементится после сохранения
// текста вложения — окно деталей перечитывает список (размер файла).
// ============================================================
import { create } from 'zustand';

/** Что открыто в окне просмотра. */
export type ViewerTarget =
  | { kind: 'image'; taskId: string; attachmentId: string }
  | { kind: 'text'; taskId: string; attachmentId: string }
  | { kind: 'pdf'; taskId: string; attachmentId: string }
  | { kind: 'media'; taskId: string; attachmentId: string }
  | { kind: 'local'; path: string }
  | { kind: 'video-url'; url: string }
  | { kind: 'youtube'; videoId: string; url: string };

interface ViewerState {
  /** Открытое окно просмотра либо null. */
  target: ViewerTarget | null;
  /** Ревизия сохранённых вложений (после правки текста). */
  attachmentRevision: number;
  /** Открыть окно просмотра на цели. */
  open: (target: ViewerTarget) => void;
  /** Закрыть окно (Esc/крестик/клик по фону). */
  close: () => void;
  /** Сообщить о сохранении вложения (детали перечитают список). */
  markAttachmentSaved: () => void;
  /** Сброс без анимаций (выход из профиля). */
  reset: () => void;
}

export const useViewerStore = create<ViewerState>()((set) => ({
  target: null,
  attachmentRevision: 0,

  open: (target) => set({ target }),
  close: () => set({ target: null }),

  markAttachmentSaved: () => set((state) => ({ attachmentRevision: state.attachmentRevision + 1 })),

  reset: () => set({ target: null }),
}));
// ============================================================
// [END: Стор окна просмотра файлов]
// ============================================================
