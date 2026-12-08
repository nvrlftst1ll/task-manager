// ============================================================
// [START: Базовое модальное окно]
// Портал в body + оверлей; закрытие по Esc и клику по фону
// (отключается параметром dismissible — для онбординга).
// Фокус-менеджмент (app-default-components): при открытии фокус
// переносится в модал, Tab не уводит фокус за пределы диалога
// (фокус-трап), при закрытии фокус возвращается на триггер.
// Вложенные модалы: работает общий стек — трап активен только у
// верхнего диалога, иначе внешний модал перетягивал бы фокус
// обратно из вложенного.
// ============================================================
import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from '../lib/i18n';
import { IconX } from './icons';

interface ModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  /**
   * Максимальная ширина окна: px-число либо любое CSS-значение
   * (например '80vw' — сеттинги v1.20.0 занимают 80% экрана).
   */
  width?: number | string;
  /** Можно ли закрыть (Esc/клик по фону/крестик). По умолчанию true. */
  dismissible?: boolean;
  /** Дополнительный класс для .modal (например, «settings-modal»). */
  className?: string;
}

/** Стек открытых модалов: трап клавиатуры активен только у верхнего. */
const openModalStack: HTMLDivElement[] = [];

/** Селектор интерактивных элементов фокус-трапа. */
const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function Modal({
  open,
  title,
  onClose,
  children,
  width = 560,
  dismissible = true,
  className,
}: ModalProps) {
  const { t } = useTranslation();
  const dialogRef = useRef<HTMLDivElement | null>(null);

  // Esc закрывает окно; слушатель вешается только пока окно открыто
  useEffect(() => {
    if (!open || !dismissible) return;
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, dismissible, onClose]);

  // Фокус-менеджмент: перенос в диалог при открытии, трап Tab,
  // возврат фокуса на триггер при закрытии
  useEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current;
    if (!dialog) return;

    // Кто открыл модал — туда вернём фокус (кнопка-триггер и т.п.)
    const previouslyFocused = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;

    openModalStack.push(dialog);
    // Фокус на сам диалог (tabIndex -1): не «прыгает» на первый
    // элемент автоматически — стрелки/Tab ведут себя предсказуемо
    dialog.tabIndex = -1;
    dialog.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      // Трап работает только у верхнего модала стека
      if (openModalStack[openModalStack.length - 1] !== dialog) return;
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
      if (focusable.length === 0) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const current = document.activeElement;
      if (event.shiftKey) {
        if (current === first || current === dialog || !dialog.contains(current)) {
          event.preventDefault();
          last.focus();
        }
      } else if (current === last || current === dialog || !dialog.contains(current)) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      const index = openModalStack.lastIndexOf(dialog);
      if (index !== -1) openModalStack.splice(index, 1);
      // Возврат фокуса на триггер (если он ещё в документе)
      if (previouslyFocused && document.contains(previouslyFocused)) {
        previouslyFocused.focus();
      }
    };
  }, [open]);

  if (!open) return null;

  return createPortal(
    <div
      className="overlay"
      onMouseDown={(event) => {
        // Закрытие только по клику именно по фону, не по содержимому
        if (dismissible && event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className={className ? `modal ${className}` : 'modal'}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={{ maxWidth: width }}
      >
        <header className="modal__head">
          <h3 className="modal__title">{title}</h3>
          {dismissible && (
            <button
              type="button"
              className="icon-btn"
              onClick={onClose}
              aria-label={t('common.closeWindow')}
            >
              <IconX size={16} />
            </button>
          )}
        </header>
        <div className="modal__body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
// ============================================================
// [END: Базовое модальное окно]
// ============================================================
