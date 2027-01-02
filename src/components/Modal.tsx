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
// v1.21.0: выходная анимация — при закрытии окно остаётся в DOM
// на 160 мс с классами overlay--closing/modal--closing (fade-out,
// см. useClosing) и размонтируется после неё. Содержимое — снапшот
// последнего открытого рендера: вызывающие стороны гасят children
// по open («{open && <TaskForm/>}»), без снапшота окно схлопывалось
// бы в пустую рамку на время анимации.
// v1.26.5: children перемонтируются на КАЖДОМ новом открытии —
// тело обёрнуто во Fragment с ключом-счётчиком сессий. Раньше
// повторное открытие в середине exit-анимации (узел ещё в DOM с
// aria-hidden) НЕ размонтировало прошлый инстанс: React
// переиспользовал компонент между снапшотом и новым children, и
// draft-состояние (имя/цвета редактора тем, поля формы задачи)
// пережидало закрытие — CI-флек e2e «настройки v1.20.0»: второй
// клон «Ледник» открывался с именем первого («Ледник (копия)»
// вместо «(копия 2)»). Ключ меняется только на переходе false→true:
// живые обновления children внутри одной сессии рендерятся как
// прежде (состояние сохраняется), снапшот закрытия — тоже.
// ============================================================
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useClosing } from '../hooks/useClosing';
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

/** Длительность выходной анимации (CSS: overlay-out/modal-out 0.15s). */
const MODAL_EXIT_MS = 160;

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

  // Выходная анимация (v1.21.0): узел держится в DOM в фазе closing
  const { mounted, closing } = useClosing(open, MODAL_EXIT_MS);

  // Ключ-счётчик сессий открытия (v1.26.5): растёт на каждом переходе
  // open false→true — «adjusting state when a prop changes» прямо в
  // рендере (как фазы в useClosing). Fragment с этим ключом вокруг
  // body: новая сессия = новый ключ = обязательное ПЕРЕМОНТИРОВАНИЕ
  // children. Без него повторное открытие в середине exit-анимации
  // переиспользовало бы прошлый инстанс — см. комментарий сверху.
  const [session, setSession] = useState(0);
  const prevOpenRef = useRef(open);
  if (prevOpenRef.current !== open) {
    prevOpenRef.current = open;
    if (open) setSession((n) => n + 1);
  }

  // Снапшот содержимого: пока окно открыто — актуальные children;
  // в фазе закрытия рендерится последний открытый вариант
  const lastChildren = useRef(children);
  if (open) lastChildren.current = children;

  // Esc закрывает окно; слушатель вешается только пока окно открыто.
  // v1.39.0: реагирует только ВЕРХНИЙ модал стека — окно просмотра
  // поверх деталей закрывается само, не утаскивая детали (раньше у
  // каждого окна был свой слушатель и Esc закрывал всё разом;
  // вложенные диалоги обходили это ручным dismissible={false})
  useEffect(() => {
    if (!open || !dismissible) return;
    const handler = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      const dialog = dialogRef.current;
      if (dialog !== null && openModalStack[openModalStack.length - 1] !== dialog) {
        // Не верхнее окно — Esc принадлежит тому, что сверху
        return;
      }
      onClose();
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
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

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

  // Содержимое: при открытии — живые children, при закрытии — снапшот
  const body = open ? children : lastChildren.current;

  if (!mounted) return null;

  return createPortal(
    <div
      className={closing ? 'overlay overlay--closing' : 'overlay'}
      onMouseDown={(event) => {
        // Закрытие только по клику именно по фону, не по содержимому;
        // в фазе выхода клики по растворяющемуся оверлею игнорируем
        if (closing) return;
        if (dismissible && event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className={
          (className ? `modal ${className}` : 'modal') + (closing ? ' modal--closing' : '')
        }
        role="dialog"
        aria-modal="true"
        aria-label={title}
        // Закрывающийся диалог уже не существует для скринридеров:
        // содержимое — снапшот, фокус возвращён триггеру (160 мс fade)
        aria-hidden={closing || undefined}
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
        <div className="modal__body">
          {/* v1.26.5: ключ сессии гарантирует, что каждый НОВЫЙ цикл
              открытия монтирует children с нуля (draft-состояние форм
              не переживает закрытие), а внутри одной сессии children
              обновляются обычным reconciliation */}
          <Fragment key={session}>{body}</Fragment>
        </div>
      </div>
    </div>,
    document.body,
  );
}
// ============================================================
// [END: Базовое модальное окно]
// ============================================================
