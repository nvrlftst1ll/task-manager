// ============================================================
// [START: Информация о сборке приложения]
// Версия инжектится Vite (define __APP_VERSION__ из package.json) —
// тот же источник, что у electron app.getVersion() в меню «О приложении».
// Автор/лицензия — из package.json (единственный источник метаданных).
// ============================================================

/** Версия приложения из package.json (инжект Vite на этапе сборки). */
export const APP_VERSION: string =
  typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.0.0';

/** Лицензия проекта (см. LICENSE). */
export const APP_LICENSE = 'MIT';

/** Автор (package.json → author; v1.22.0 — nvrlftst1ll inc.). */
export const APP_AUTHOR = 'nvrlftst1ll inc.';

/** Публичный репозиторий проекта — кнопка GitHub в «О приложении». */
export const APP_REPOSITORY = 'https://github.com/nvrlftst1ll/task-manager';

/**
 * Диагностическая строка для баг-репорта: версия, платформа,
 * окружение. Подставляется в буфер обмена кнопкой «Скопировать
 * информацию для баг-репорта» в настройках (app-default-components:
 * feedback с версией и платформой).
 * @returns многострочная строка с метаданными сборки
 */
export function diagnosticsReport(): string {
  const lines = [
    `Task Manager ${APP_VERSION}`,
    `Лицензия: ${APP_LICENSE}`,
    `Платформа: ${typeof navigator !== 'undefined' ? navigator.platform : 'unknown'}`,
    `Окружение: ${typeof navigator !== 'undefined' ? navigator.userAgent : 'unknown'}`,
  ];
  return lines.join('\n');
}
// ============================================================
// [END: Информация о сборке приложения]
// ============================================================
