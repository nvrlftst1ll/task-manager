// ============================================================
// [START: Нативное контекстное меню правки текста (v1.33.0, v1.38.0)]
// Правый клик в поле ввода (текстовые поля форм, поиск, textarea
// описания) открывает нативное меню правки ОС: Отменить/Повторить/
// Вырезать/Копировать/Вставить/Выделить всё. Подписи локализуются
// языком настроек приложения (RU/EN), доступность пунктов — из
// editFlags Chromium (в пустом поле «Копировать» выключено, в
// readonly — «Вставить» и т.п.).
//
// v1.38.0: правый клик ВНУТРИ непустого выделения на НЕ-
// редактируемом тексте (название задачи на карточке и в деталях,
// область описания в рендере Markdown) открывает меню выделения —
// «Копировать» (как в браузерах: клик по выделению даёт меню
// текста, мимо — меню элемента). Решение принимает renderer
// (prefersTextMenu, src/lib/contextMenu.ts): тематические цели
// (карточки/столбцы/сайдбар/фон) при клике по выделению НЕ
// гасят событие — оно доходит сюда с selectionText.
//
// Прочие не-редактируемые цели сюда не доходят: renderer
// открывает свои тематические меню и подавляет системное (см.
// ContextMenu.tsx). Если событие всё же дошло без выделения
// (не перехвачено), дефолтное меню Chromium гасится — страховка
// от «Reload/Back» на случай пропуска в renderer.
// ============================================================
import {
  Menu,
  type BrowserWindow,
  type ContextMenuParams,
  type MenuItemConstructorOptions,
} from 'electron';
import type { Language } from '../../src/types';

/** Ключи пунктов меню правки (порядок фиксирован шаблоном). */
type InputMenuAction = 'undo' | 'redo' | 'cut' | 'copy' | 'paste' | 'selectAll';

/** Локализованные подписи пунктов меню правки по языку приложения. */
export const INPUT_MENU_LABELS: Record<Language, Record<InputMenuAction, string>> = {
  ru: {
    undo: 'Отменить',
    redo: 'Повторить',
    cut: 'Вырезать',
    copy: 'Копировать',
    paste: 'Вставить',
    selectAll: 'Выделить всё',
  },
  en: {
    undo: 'Undo',
    redo: 'Redo',
    cut: 'Cut',
    copy: 'Copy',
    paste: 'Paste',
    selectAll: 'Select All',
  },
};

/**
 * Собирает шаблон меню правки (чистая функция — покрывается
 * unit-тестами без Electron, прецедент windowBlurResize.spec).
 * Роли Electron выполняют системные действия (вставка из буфера
 * ОС недоступна renderer'у), подписи и доступность — наши.
 * @param editFlags флаги редактируемости цели (ContextMenuParams)
 * @param language язык интерфейса приложения
 * @returns шаблон для Menu.buildFromTemplate
 */
export function buildInputMenuTemplate(
  editFlags: ContextMenuParams['editFlags'],
  language: Language,
): MenuItemConstructorOptions[] {
  const labels = INPUT_MENU_LABELS[language] ?? INPUT_MENU_LABELS.ru;
  return [
    { role: 'undo', label: labels.undo, enabled: editFlags.canUndo },
    { role: 'redo', label: labels.redo, enabled: editFlags.canRedo },
    { type: 'separator' },
    { role: 'cut', label: labels.cut, enabled: editFlags.canCut },
    { role: 'copy', label: labels.copy, enabled: editFlags.canCopy },
    { role: 'paste', label: labels.paste, enabled: editFlags.canPaste },
    { type: 'separator' },
    { role: 'selectAll', label: labels.selectAll, enabled: editFlags.canSelectAll },
  ];
}

/**
 * Шаблон меню непустого выделения на не-редактируемом тексте
 * (чистая функция — unit-тестами, как buildInputMenuTemplate):
 * «Копировать» с доступностью из editFlags. Роли cut/paste к
 * не-редактируемому тексту не применимы — как в браузерах.
 * @param editFlags флаги редактируемости цели (ContextMenuParams)
 * @param language язык интерфейса приложения
 * @returns шаблон для Menu.buildFromTemplate
 */
export function buildTextMenuTemplate(
  editFlags: ContextMenuParams['editFlags'],
  language: Language,
): MenuItemConstructorOptions[] {
  const labels = INPUT_MENU_LABELS[language] ?? INPUT_MENU_LABELS.ru;
  return [{ role: 'copy', label: labels.copy, enabled: editFlags.canCopy }];
}

/**
 * Подключает нативное меню правки к главному окну.
 * @param win главное окно приложения
 * @param getLanguage поставщик текущего языка настроек (читается
 *        на каждом правом клике — смена языка применяется сразу,
 *        паттерн наблюдателя дедлайнов createSettingsReader)
 */
export function setupInputContextMenu(win: BrowserWindow, getLanguage: () => Language): void {
  win.webContents.on('context-menu', (event, params) => {
    if (params.isEditable) {
      Menu.buildFromTemplate(buildInputMenuTemplate(params.editFlags, getLanguage())).popup({
        window: win,
      });
      return;
    }
    // v1.38.0: клик внутри выделения на не-редактируемом тексте —
    // меню выделения («Копировать»). selectionText Chromium
    // не пуст только когда клик попал в выделение (клик мимо
    // схлопывает его) — поэтому двойных меню с тематическими
    // не бывает даже теоретически
    if (typeof params.selectionText === 'string' && params.selectionText.trim() !== '') {
      Menu.buildFromTemplate(buildTextMenuTemplate(params.editFlags, getLanguage())).popup({
        window: win,
      });
      return;
    }
    // Страховка: не-редактируемая цель без своего меню — гасим
    // системное меню Chromium, ничего не показывая
    event.preventDefault();
  });
}
// ============================================================
// [END: Нативное контекстное меню полей ввода]
// ============================================================
