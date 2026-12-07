# Handoff — передача проекта Task Manager (v1.14.0)

> Назначение: передача проекта человеку — что уже работает, что осталось,
> где риски и с чего начать. Дата передачи: 2026-12-08. Детали — `readme.md`
> (запуск), `context.md` (архитектура), `errors.md` (ERR-001…ERR-022),
> `testlog.md` (прогоны), `MANIFEST.md` (полнота поставки).

## Что сделано

- **Приложение 1.7.0 полнофункционально**: канбан с настраиваемыми столбцами,
  drag&drop задач и столбцов (мышь + клавиатура), теги с цветами (8 палитра +
  HEX/RGB-пикер), Markdown с интерактивными чек-листами, фильтры и поиск,
  архив выполненных по тегам, полноэкранный режим (F11), три цветовых профиля,
  прокрутка столбцов колесом мыши, RU/EN (210 ключей i18n), локальные профили
  с входом по почте, системные уведомления о дедлайнах, тёмная/светлая тема.
- **Тесты 4 уровней, все зелёные**: unit 393 (13 файлов) + regression 3
  (контрпримеры фаззинга), integration 94 (реальный SQLite, in-memory),
  e2e 14 (Playwright + Electron, Xvfb + CI=true), fuzz 37 свойств (fast-check,
  100 итераций в CI / 1000 в глубоком режиме). Порог покрытия 80% при
  фактических ~89% (ADR-005).
- **CI**: 6 джоб в `.github/workflows/build.yml` (quality → integration →
  build → e2e → package → release) + ночной глубокий фаззинг
  (`fuzz-nightly.yml`, 03:20 UTC). Упаковка — по тегам `v*.*.*` или чекбоксу
  «Собрать установщики»: AppImage / NSIS .exe / dmg (x64 + arm64), черновик
  GitHub Release.
- **Документация полная**: readme, context (Mermaid, схема БД), CHANGELOG,
  architecture-decisions (ADR-001…009), errors, testlog, devlog, dialog,
  MANIFEST, user-flow (html + drawio), Figma-кит.

## Что не сделано

| Пункт | Детали | Где описано |
|---|---|---|
| Миграция Electron 33 → 45 | 3 high-находки полного аудита (ERR-018); обе умеренные по CVSS, локальный вектор (ASAR-bypass требует локальный доступ; AppleScript-инъекция — API `moveToApplicationsFolder` в приложении не вызывается). 12 мажоров: нужна отдельная регрессия e2e и пересборка better-sqlite3 под новый ABI | errors.md «Известные проблемы», ADR-006 |
| `tar < 8.0.2` (high) в цепочке electron-builder | Инструментальная зависимость распаковки при сборке, в рантайм и prod-дерево (asar) не попадает; фикс требует tar 8 (breaking API) под app-builder-lib — ждать апстрима electron-builder | errors.md «Известные проблемы» |
| Drag&drop в e2e не автоматизирован | Синтетика CDP не покрывает DnD-жесты; каналы смены столбца закрыты e2e через кнопки в деталях, само перетаскивание — ручная проверка | ADR-009, readme.md, testlog.md |
| Серверные сообщения на русском | Ошибки валидации/репозиториев слоя main не переведены при смене языка — осознанное решение (зафиксировано в `src/lib/i18n.ts`) | errors.md «Известные проблемы» |
| Prettier-форматирование 14 старых файлов | `make format` отформатирует, но diffs не связаны с фичами — отложено до отдельного коммита стиля | errors.md «Известные проблемы» |
| Pre-commit hooks | Требуют git-репозиторий; поставка — ZIP без `.git` (husky невозможен) — см. «Первые шаги» | ADR-008 |
| Toast/Modal на самописных компонентах | pick-ui-library рекомендует Sonner (тосты) и base-ui (модалки); текущие реализации проходят a11y-требования (role=status, aria-live, aria-modal, Esc, focus) и покрыты тестами — замена отложена как осознанный компромисс (риск 487 тестов и Figma-синхронизации 62/62) | devlog 1.8.0 |

## Известные проблемы и риски

- **Двойной ABI better-sqlite3** (главный нюанс): после `npm install` модуль
  собран под Electron (postinstall → `electron-builder install-app-deps`).
  `make test-integration` сам пересобирает его под Node (`npm rebuild
  better-sqlite3`); после прогона вернуть Electron-сборку: `npx
  electron-builder install-app-deps`. Подробнее — readme.md, раздел
  «Нативный модуль».
- Миграция Electron 33→45 (см. таблицу выше) — при её выполнении обязателен
  полный ручной прогон e2e-сценариев и повторный `npm audit`.
- F11-акселераторы и физический drag&drop недоступны CDP-синтетике (ERR-015) —
  эти пути проверяются руками после изменений меню/DnD.
- Дефицит macOS-раннеров GitHub Actions: job Package может ждать очередь
  десятки минут; при отмене до первого шага — «Re-run failed jobs» (ERR-016).
- Профили пользователей в localStorage: сброс данных браузера/профиля Electron
  теряет учётные записи (задачи в SQLite остаются без владельца).

## Первые шаги

1. `git init` (поставка — ZIP без репозитория; после этого можно добавить
   husky + lint-staged: линтер + быстрые unit до коммита).
2. `npm install` — зависимости + пересборка better-sqlite3 под Electron.
3. `make test` → `make fuzz-ci` → `make build` — убедиться, что всё зелёное.
4. Релиз: `git tag v1.7.0 && git push --tags` — установщики появятся в
   черновике GitHub Release (публикация вручную).

## Ветка CI

**`main`** — триггеры: push и pull_request в `main`; теги `v*.*.*` запускают
упаковку (package → release); ручной запуск с чекбоксом «Собрать установщики»
собирает установщики без тега.

## Команды

CI-порядок (совпадает со шагами build.yml):

| Команда | Назначение |
|---|---|
| `make install` | Установка зависимостей (+ postinstall: better-sqlite3 под Electron) |
| `make lint` | ESLint, предупреждения считаются ошибками |
| `make audit` | Аудит производственного дерева (`--omit=dev --audit-level=high`, 0 уязвимостей) |
| `make test` | Unit-тесты + регрессия фаззинга (Vitest) |
| `make fuzz-ci` | Фаззинг CI-режима: 100 итераций, seed 42, time-box 30 с/таргет |
| `make build` | Прод-сборка: esbuild (main/preload) + Vite (renderer) |

Локальные:

| Команда | Назначение |
|---|---|
| `make dev` | Разработка: Vite + esbuild watch + Electron (hot-reload) |
| `make fuzz` | Глубокий фаззинг: 1000 итераций, seed 1337 |
| `make clean` | Очистка dist / dist-electron / release / coverage и кэшей |

Дополнительные:

| Команда | Назначение |
|---|---|
| `make typecheck` | tsc для renderer и electron-конфигов |
| `make test-integration` | SQLite-тесты (сам пересобирает better-sqlite3 под Node) |
| `make test-e2e` | Playwright: сборка + запуск Electron (нужен дисплей) |
| `make test-coverage` | Unit-тесты с отчётом покрытия, порог 80% |
| `make dist` | Установщики electron-builder → `release/` |
| `make format` | Prettier |

## Секреты

Не требуются: приложение полностью локальное, без внешних сервисов и ключей.
`.env.example` описывает единственную опциональную переменную
`VITE_DEV_SERVER_URL` (ставится скриптом `dev:electron` автоматически).


## Использованные скиллы (чек-лист Based v1.1.5, гейт 7.5)

Заполнен по результатам аудита v1.14.0 (2026-12-08), выполненного по
новой версии прикреплённого скилла Based v1.1.5. Формат обязателен:
статус ✅ / Н/П, место применения, артефакты/результат.

| Скилл | Статус | Где применялся | Артефакты / результат |
|---|---|---|---|
| `ui-design` | ✅ | global.css (токены, контраст), types/palettes.ts (реестры), витрина | Токены `--font-sans`/`--font-mono`/`--danger-contrast`/`--hue-wheel`; 4 хардкод-стека мигрированы; контраст-фиксы ERR-020 (1.9–2.6:1 → ≥4.5:1); дедупликация палитр (lib/palettes.ts); витрина lang=ru + метаданные. Инвентаризация ADR-007/docs/design-tokens.md признана образцовой — не перезаписывалась |
| `security-check.md` | ✅ | electron/ (IPC, окна, меню), src/lib/auth.ts, repositories.ts, npm audit | AUDIT-режим: 0 Critical/High; SQLi/XSS/CSP/SSRF/path-traversal — not vulnerable (достижимость проверена). Исправлены SEC-002/004/006/007/008; SEC-001/003/005 — принятые риски с обоснованием: ADR-003 дополнен, errors.md «Известные проблемы», ERR-020…022 |
| `perfomance-review.md` | ✅ | format.ts, KanbanBoard/TaskCard/TaskColumn, filters.ts, сторы, SQLite-слой | Замеры до/после (bun+Node, медианы): Intl 0.064→0.0010 мс (~64×), ре-рендер доски 26→0.37 мс (~70×) — ERR-022; «не проблема»-список подтверждает чистоту SQLite/dnd-kit/zustand; testlog.md (строка «производительность») |
| `AppBuilder` | ✅ | сквозные ограничения генерации при правках v1.14.0 | Маркеры блоков [START/END] во всех затронутых файлах; JSDoc на новых функциях (dateTimeFormat, writeThemeCache, constantTimeEquals, resetSettings, diagnosticsReport и др.); try/catch на внешних вызовах (clipboard, localStorage-кэш); 0 заглушек/TODO в выдаче (греп-проверка) |
| `app-default-components` | ✅ | SettingsModal, Modal.tsx, useTheme, index.html, settingsStore | Реализованы: селектор шрифта (7 семейств, превью, персист, pre-paint), тема до первого пейнта (ERR-021), About (версия из сборки, лицензия, автор) + копирование диагностики, сброс настроек (без онбординга), фокус-трап + возврат фокуса. Н/П-обоснование: GitHub-ссылка — приватный ZIP-проект без публичного репозитория (ADR-008); диагностика-кнопка покрывает интент feedback без мёртвых ссылок |

Примечания: скиллы `pick-ui-library` / `unslop-ui` из состава ui-design
применялись ранее (1.8.0, ERR-019 — unslop-проход; Toast/Modal —
осознанный компромисс, задокументирован в devlog 1.8.0 и «Что не
сделано»); в v1.14.0 новые библиотеки не вводились (стек важнее,
ui-design принцип 8). Дублирующая строка-ссылка — в `MANIFEST.md`.
