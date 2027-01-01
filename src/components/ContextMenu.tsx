// ============================================================
// [START: Контекстное меню по правой кнопке мыши (v1.33.0)]
// Примитив-портал в body: открывается в точке курсора, вписывается
// в вьюпорт (placeContextMenu — чистая геометрия), закрывается по
// клику вне, Esc, прокрутке страницы, ресайзу окна и потере фокуса.
// Содержимое приходит из contextMenuStore (снапшот открытия) —
// от простого списка ContextMenuItems (карточка, доска сайдбара,
// фон доски) до составного тела меню столбца (ColumnMenuBody с
// секциями цвета и архивации). Компонент смонтирован всегда и
// дополнительно держит подавление системного Chromium-меню:
// правый клик вне полей ввода не показывает «Reload/Back» —
// поля ввода пропускаются (в Electron их обслуживает нативное
// меню правки из главного процесса, electron/ipc/contextMenu.ts;
// в браузерном фолбэке — меню самого браузера).
// ============================================================
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useClosing } from '../hooks/useClosing';
import { useTranslation } from '../lib/i18n';
import { placeContextMenu, prefersTextMenu } from '../lib/contextMenu';
import { useContextMenuStore } from '../store/contextMenuStore';

/** Длительность exit-анимации меню (CSS: ctx-menu--out 0.13s). */
const CTX_MENU_EXIT_MS = 130;

/**
 * Пункт простого контекстного меню (карточка задачи, строка
 * сайдбара, фон доски): подпись, опциональная иконка, опасный
 * тон, disabled-состояние и разделитель перед пунктом.
 */
export interface ContextMenuItem {
  key: string;
  label: string;
  icon?: ReactNode;
  danger?: boolean;
  disabled?: boolean;
  /** Подсказка-тултип (причина disabled и т.п.). */
  title?: string;
  /** Разделитель над этим пунктом (зона удаления и т.п.). */
  separatorBefore?: boolean;
  onSelect: () => void;
}

/**
 * Рядовой рендер списка пунктов: клик закрывает меню и вызывает
 * действие (паттерн runMenuAction дропдауна столбца). Стили —
 * .ctx-menu__item (зеркало пунктов дропдауна столбца), иконка —
 * в общем слоте .select-option__icon.
 */
export function ContextMenuItems({ items }: { items: ReadonlyArray<ContextMenuItem> }) {
  const close = useContextMenuStore((s) => s.close);
  return (
    <>
      {items.map((item) => (
        <Fragment key={item.key}>
          {item.separatorBefore && <div className="ctx-menu__separator" aria-hidden="true" />}
          <button
            type="button"
            role="menuitem"
            className={`ctx-menu__item${item.danger ? ' ctx-menu__item--danger' : ''}`}
            disabled={item.disabled}
            title={item.title}
            onClick={() => {
              close();
              item.onSelect();
            }}
          >
            {item.icon !== undefined && <span className="select-option__icon">{item.icon}</span>}
            {item.label}
          </button>
        </Fragment>
      ))}
    </>
  );
}

export function ContextMenu() {
  const open = useContextMenuStore((s) => s.open);
  const x = useContextMenuStore((s) => s.x);
  const y = useContextMenuStore((s) => s.y);
  const session = useContextMenuStore((s) => s.session);
  const ariaLabel = useContextMenuStore((s) => s.ariaLabel);
  const content = useContextMenuStore((s) => s.content);
  const close = useContextMenuStore((s) => s.close);
  const { t } = useTranslation();

  // Выходная анимация (паттерн дропдаунов): меню доигрывает fade-out
  const anim = useClosing(open, CTX_MENU_EXIT_MS);

  const menuRef = useRef<HTMLDivElement | null>(null);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);

  // Подавление системного меню Chromium: всё, что не перехватили
  // наши onContextMenu (карточки/столбцы/сайдбар/фон доски) и что
  // не является полем ввода, лишается контекстного меню вовсе —
  // английское «Reload/Back» в кастомном русском приложении
  // выглядит чужим. Слушатель на document: React-обработчики
  // (корень #root) отрабатывают РАНЬШЕ — defaultPrevented здесь
  // означает «наше меню уже открыто»
  useEffect(() => {
    const handler = (event: MouseEvent) => {
      if (event.defaultPrevented) return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        target.closest('input, textarea, [contenteditable="true"], [contenteditable=""]') !== null
      ) {
        // Поля ввода — нативное меню правки (Electron: главный
        // процесс; браузерный фолбэк: меню браузера)
        return;
      }
      // v1.38.0: клик ВНУТРИ непустого выделения — нативное меню
      // текста (Копировать) из главного процесса; браузерный
      // фолбэк покажет своё меню браузера
      if (prefersTextMenu(target)) return;
      event.preventDefault();
    };
    document.addEventListener('contextmenu', handler);
    return () => document.removeEventListener('contextmenu', handler);
  }, []);

  // Позиция: вписываемся в вьюпорт от точки курсора. Пересчёт на
  // изменение размеров контента (раскрытие пикера цвета в меню
  // столбца) — ResizeObserver; окно не двигаем (fixed) — при
  // ресайзе/скролле меню закрывается (эффект ниже), как в ОС
  useLayoutEffect(() => {
    if (!open) return;
    const reposition = () => {
      const menu = menuRef.current;
      if (!menu) return;
      const next = placeContextMenu(
        x,
        y,
        menu.offsetWidth,
        menu.offsetHeight,
        window.innerWidth,
        window.innerHeight,
      );
      setPosition((prev) =>
        prev !== null && prev.left === next.left && prev.top === next.top ? prev : next,
      );
    };
    reposition();
    const observer = new ResizeObserver(reposition);
    if (menuRef.current) observer.observe(menuRef.current);
    return () => observer.disconnect();
  }, [open, x, y]);

  // Закрытие: клик/тач вне меню, Esc, прокрутка страницы (не
  // внутренняя — скролл самого меню не закрывает его), ресайз
  // окна, потеря фокуса (нативное меню/переключение окна)
  useEffect(() => {
    if (!open) return;
    // Грейс-период на скролл (ERR-035): события scroll отложены
    // до следующего кадра — скролл ДО открытия меню (автоскролл
    // к цели у e2e/скринридеров, инерция доски под курсором)
    // доносит своё событие уже ПОСЛЕ открытия и мгновенно гасил
    // только что показанное меню. Первые 250 мс скролл вне меню
    // игнорируем; настоящий скролл пользователя позже закрывает
    // меню, как в ОС
    const openedAt = Date.now();
    const SCROLL_GRACE_MS = 250;
    const handlePointerDown = (event: MouseEvent) => {
      if (menuRef.current && menuRef.current.contains(event.target as Node)) return;
      close();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    const handleScroll = (event: Event) => {
      // Внутренний скролл контейнера меню (список тегов выше
      // 70vh) — не закрывает меню; любой другой уносит контент
      if (
        menuRef.current &&
        event.target instanceof Node &&
        menuRef.current.contains(event.target)
      ) {
        return;
      }
      if (Date.now() - openedAt < SCROLL_GRACE_MS) return;
      close();
    };
    const handleWindowChange = () => close();
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleWindowChange);
    window.addEventListener('blur', handleWindowChange);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleWindowChange);
      window.removeEventListener('blur', handleWindowChange);
    };
  }, [open, x, y, close]);

  // Снапшот содержимого: пока открыто — актуальное; в фазе
  // закрытия рендерится последний открытый вариант (patтерн Modal)
  const lastContent = useRef(content);
  const lastAriaLabel = useRef(ariaLabel);
  if (open) {
    lastContent.current = content;
    lastAriaLabel.current = ariaLabel;
  }

  if (!anim.mounted) return null;

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-label={lastAriaLabel.current !== '' ? lastAriaLabel.current : t('ctx.name')}
      className={`ctx-menu${anim.closing ? ' ctx-menu--out' : ''}`}
      style={
        position === null
          ? { visibility: 'hidden' }
          : { left: `${position.left}px`, top: `${position.top}px` }
      }
    >
      {/* Ключ-сессия: каждое открытие монтирует контент с нуля —
          состояние тел меню (раскрытый пикер) не переезжает на
          другую цель (паттерн Modal v1.26.5) */}
      <Fragment key={session}>{open ? content : lastContent.current}</Fragment>
    </div>,
    document.body,
  );
}
// ============================================================
// [END: Контекстное меню по правой кнопке мыши]
// ============================================================
