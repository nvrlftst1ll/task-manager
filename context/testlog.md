# Testlog — журнал тестирования Task Manager

Все прогоны ниже выполнены реально в песочнице (Node 24, npm 11, Linux).
E2E-тесты Playwright требуют дисплей и Electron-бинарник — запускаются
локально по инструкции из readme (раздел «Тесты»).

Формат: Дата | Тип | Компонент | Вводные данные | Ожидание | Факт | Статус

| Дата | Тип | Компонент | Вводные данные | Ожидание | Факт | Статус |
|---|---|---|---|---|---|---|
| 2026-11-22 | Unit (раунд 1) | тест-раннер vitest | `npx vitest run tests/unit` | тесты выполняются | падение раннера: подхватился родительский postcss.config.mjs (Invalid PostCSS Plugin) | FAIL |
| 2026-11-22 | Unit (раунд 2) | тест-раннер vitest | фикс: `css.postcss.plugins: []` в vitest.config.ts | тесты выполняются | раннер работает | PASS |
| 2026-11-22 | Unit | `src/lib/validation.ts` — validateTaskForm, assertTaskInput, normalizeTags, toTaskInput | 25 параметризованных проверок: корректные входы, границы (ровно/больше 200 символов; 10/11 тегов), некорректные входы (null, число, массив, пустое название, неверные enum, сломанная дата, дубли тегов) | ошибки полей формируются, некорректный вход отклоняется с русским сообщением | 25/25 прошли | PASS |
| 2026-11-22 | Unit | `src/lib/filters.ts` — filterTasks, sortTasks, collectTags, hasActiveFilters | 23 проверки: поиск по названию/описанию/тегам без учёта регистра, фильтры статус/приоритет/тег/дата (сегодня/7 дней/просроченные, даты генерируются относительно «сейчас»), сортировка (nulls-last, tie-break по createdAt, без мутации) | фильтрация и сортировка соответствуют правилам | 23/23 прошли | PASS |
| 2026-11-22 | Unit | `src/lib/localStorageApi.ts` | 13 проверок: CRUD, частичный update, удаление отсутствующей, отклонение некорректных входов, persistence между «перезапусками», дефолты и валидация настроек, ensureSeed однократно (хранилище — Map-заглушка) | полный контракт TaskApi на фолбэке | 13/13 прошли | PASS |
| 2026-11-22 | Typecheck (раунд 1) | весь проект | `tsc -p tsconfig.json` + `tsc -p tsconfig.electron.json` | 0 ошибок | 8 ошибок: нет типов better-sqlite3 (4), CSS не экспортирован из @dnd-kit/core (1), в KeyboardCodes нет поля end (1), каскадные (2) | FAIL |
| 2026-11-22 | Typecheck (раунд 2) | весь проект | фикс: `@types/better-sqlite3`, импорт CSS из `@dnd-kit/utilities`, добавлен `end` в keyboardCodes | 0 ошибок | renderer: 0, electron: 0 | PASS |
| 2026-11-22 | Lint (раунд 1) | весь проект | `eslint . --ext .ts,.tsx --max-warnings 0` | 0 ошибок/предупреждений | ESLint ушёл в flat-режим из-за родительского конфига: Invalid option '--ext' | FAIL |
| 2026-11-22 | Lint (раунд 2) | весь проект | фикс: `cross-env ESLINT_USE_FLAT_CONFIG=false` в скрипте lint | 0 ошибок/предупреждений | exit 0 | PASS |
| 2026-11-22 | Integration (подготовка) | better-sqlite3 (нативный модуль) | `npm rebuild better-sqlite3` (prebuild под локальный Node) | модуль загружается под Node | смоук: `new Database(':memory:')`, CREATE/INSERT/SELECT — ок | PASS |
| 2026-11-22 | Integration (раунд 1) | `electron/ipc/repositories.ts` — TaskRepository, SettingsRepository | 13 проверок на in-memory SQLite: CRUD-цикл, JSON-теги, update отсутствующей, server-side валидация, findWithDeadlines, сортировка list, настройки write/read + валидация патчей | репозитории работают поверх реального SQLite | 12/13: ожидание дубликатов тегов не учло нормализацию в assertTaskInput (дубли убираются — это ожидаемое поведение) | FAIL (дефект теста, не кода) |
| 2026-11-22 | Integration (раунд 2) | `electron/ipc/repositories.ts` | фикс ожидания теста (теги дедуплицируются) | 13/13 | 13/13 прошли | PASS |
| 2026-11-22 | Build | renderer | `npx vite build` | прод-сборка без ошибок | 72 модуля; index 0.63 kB, css 16.25 kB, js 224.04 kB (gzip 72.89 kB) | PASS |
| 2026-11-22 | Build | main/preload | `npm run compile:electron` (esbuild) | бандлы CJS собраны | main.js 25.1 kB, preload.js 1.3 kB | PASS |
| 2026-11-22 | Manual (браузер) | renderer-приложение целиком | vite dev (браузерный режим, localStorage-фолбэк): онбординг → выбор темы → «Начать работу» → Ctrl+N → пустой сабмит → ошибка поля → заполнение (название + тег) → создание → Ctrl+F → поиск → клик по карточке → детали → смена статуса → Esc | каждый шаг отрабатывает, состояние переживает перезагрузку | всё подтверждено: ошибка валидации «Укажите название задачи», задача появилась в To Do, поиск оставил 2 карточки (совпадение в описании другой задачи — корректно), задача переехала в In Progress, данных в localStorage; ошибок консоли нет (agent-browser errors/console чисты) | PASS |
| 2026-11-22 | Manual (браузер) | user-flow.html (Часть 1) | десктоп 1920px и мобильный 390px | читаемая схема; на <900px — одна колонка | VLM-проверка скриншота: ромбы читабельны, стрелки и слияния корректны, наложений нет; mobile: grid = 1 колонка, ветви column. Замечание по подписям обратных петель — исправлено («возврат к форме: …») | PASS |
| 2026-11-22 | E2E | Playwright + Electron | `tests/e2e/app.spec.ts` | запуск приложения, онбординг, создание задачи, поиск | **не запускались в песочнице** (нет дисплея и Electron-бинарника); код готов к локальному запуску: `npm run test:e2e`; каналы сценариев дополнительно закрыты ручной браузерной проверкой renderer и integration-тестами SQL-слоя | LOCAL-ONLY |
| 2026-11-22 | CI-конфиг | `.github/workflows/build.yml` | расширение из одного job до пайплайна из 6 задач (quality → integration → build → e2e/xvfb → package-матрица → release), валидация синтаксиса | YAML синтаксически корректен, схема задач согласована со скриптами package.json | PyYAML safe_load: OK; скрипты из workflow существуют (`lint`, `typecheck`, `test`, `build`) | PASS |
| 2026-11-22 | CI-симуляция (раунд 1) | весь путь jobs quality + integration + build | `npm install --ignore-scripts` → `npm run typecheck` → `npm run lint` → `npm test` → `npm rebuild better-sqlite3` → `npx vitest run tests/integration` → `npm run build` | все шаги зелёные, как будет на CI | typecheck 0/0, ESLint 0, unit 61/61, integration 13/13; esbuild: main.js 25.2 kB + preload.js 1.3 kB; vite: 72 модуля, js 224.04 kB (gzip 72.89), css 16.25 kB | PASS |
| 2026-11-22 | CI-симуляция (раунд 2) | smoke нативного модуля | `node -e` с require('better-sqlite3') после `npm rebuild` | модуль загружается под текущий Node | `:memory:` + CREATE/INSERT/SELECT — ок | PASS |
| 2026-11-22 | E2E (CI-режим) | `tests/e2e/app.spec.ts` + `electron/main.ts` | запуск с `CI=true`: флаги `--no-sandbox --disable-gpu --disable-dev-shm-usage` + `app.disableHardwareAcceleration()` | headless-запуск Electron в xvfb становится возможным | спека собирается (typecheck/lint зелёные); фактический прогон выполнят jobs e2e/package на GitHub Actions — в песочнице нет дисплея и Electron-бинарника | CI-READY |
| 2026-11-22 | CI-диагностика | jobs package/release прогона `workflow_dispatch` | разбор скриншота пользователя (VLM): quality 24s, integration 17s, build 19s, e2e 33s — зелёные; package и release — серые (skipped) | объяснить «остановку на упаковке» | падения нет: ручной запуск с ветки main не проходит if-условие `startsWith(github.ref, 'refs/tags/v')` — упаковка по дизайну теговая. e2e в xvfb подтверждён зелёным на реальном CI | DIAGNOSED |
| 2026-11-22 | CI-конфиг (раунд 2) | `on.workflow_dispatch.inputs.package` + if job package + шаг libfuse2 | чекбокс «Собрать установщики» форсирует упаковку без тега; Linux-шаг ставит libfuse2/libfuse2t64 | YAML валиден, условие срабатывает на dispatch с чекбоксом и на тег, обычный push/PR — пропуск | PyYAML safe_load: OK; проверены условия package.if / release.if; jobs не пострадали | PASS |
| 2026-11-22 | Figma API | интеграция Figma | FIGMA_GET_CURRENT_USER | подключение работает, инструменты интеграции доступны | аккаунт Ser (seregagorskiy74517@gmail.com); все инструменты — только чтение, записи/создания файлов в API нет (зафиксировано в figma/README.md) | DIAGNOSED |
| 2026-11-22 | Figma-кит (раунд 1) | `figma/plugin/code.js` | `node --check` + вычитка | синтаксис и логика корректны | найдены: перепутанный порядок аргументов boardScreen в 2 модалках, лишний divider в AL-футере, лишняя скобка в column() | FAIL (исправлено) |
| 2026-11-22 | Figma-кит (раунд 2) | `figma/plugin/code.js` | сухой прогон на мок-объекте Figma Plugin API (стабы всех методов API, NaN-валидация цветов, проверка resize > 0) | 7 экранов строятся, плагин корректно завершается | 7/7 экранов (1440x900, UI-кит 1180x820), 681 узел, 0 NaN, 0 ошибок; уведомление «Готово» | PASS |
| 2026-11-22 | Figma-кит | `figma/design-tokens.json`, `figma/plugin/manifest.json` | JSON-валидация + сверка значений с src/styles/global.css | оба файла валидны, палитры совпадают с приложением | light/dark: по 21 цвету + тени + статусы; core: 8 групп; manifest: figma-only, dynamic-page | PASS |
| 2026-11-23 | drawio-схема (Часть 1) | `user-flow.drawio` | генератор (структурные проверки) → xml.dom.minidom → SVG-превью → agent-browser скриншот → VLM | структурная и визуальная валидация схемы user flow в формате draw.io | 185 mxCell (8 карточек, 64 узла, 72 ребра, легенда); 0 дублей id, 0 битых рёбер, 0 перекрытий узлов, узлы в границах карточек и страницы; XML well-formed; VLM: колонки/подписи Да-Нет/петли возврата/шина/легенда читаемы, наложений нет (правка раунда 2: позиционируемые label-подписи петель) | PASS |
| 2026-12-01 | Unit (Task 1) | динамические столбцы: validation/filters/localStorageApi | CRUD колонок, уникальность названий, миграция старых задач без columnId, фильтр по столбцу | контракт columns.* на обоих бэкендах | расширены: 105 passed на момент задачи | PASS |
| 2026-12-01 | Integration (Task 1) | `repositories.ts` — columns + миграция | миграция старой схемы (status → column_id), запрет удаления done/последнего, перенос задач, create с кастомным columnId | динамические столбцы поверх SQLite | 34 passed (вкл. ERR-008: порядок индекса после ALTER) | PASS |
| 2026-12-01 | Unit (Task 2) | `src/lib/archive.ts` + localStorageApi | группировка по тегам (мульти-теги, сортировки, «Без тегов», поиск), полный архивный цикл адаптера, archiveDone с тегом | логика архива выполненных | 136 unit суммарно (28 новых archive-тестов) | PASS |
| 2026-12-01 | Integration (Task 2) | `repositories.ts` — archive/restore/archiveDone | архивный CRUD-цикл, регистронезависимый тег, невыполненные не трогаются, findWithDeadlines исключает архив, миграция колонок archived/archived_at | архив поверх SQLite | 49 passed (+15) | PASS |
| 2026-12-01 | Unit (Task 3) | `src/lib/markdown.ts` — markdownToPlain | 18 кейсов: снятие разметки всех видов, fenced-код, иммутабельность | чистый сниппет для карточки | 154 unit суммарно; XSS-проверка рендером (`<script>`, `<img onerror>` → текст) | PASS |
| 2026-12-01 | Unit (Task 4) | `src/lib/fab.ts` — isFabVisible | 6 проверок видимости (настройки/онбординг/загрузка) | управляемая видимость FAB | 160 unit суммарно; e2e-тест FAB добавлен | PASS |
| 2026-12-01 | Build (Task 5) | раскладка доски (CSS) | цепочка высот app-shell → board, горизонтальный скролл, паддинг под FAB | адаптивные столбцы без потери контента | CSS 25.29 kB (gzip 5.27); разметка/DnD не менялись | PASS |
| 2026-12-01 | Unit (Task 6) | `src/lib/auth.ts` | 22 теста: векторы SHA-256 NIST («abc», «»), signUp/signIn, дубль email, битая сессия, детерминизм avatarColor | локальная авторизация | 195 unit суммарно | PASS |
| 2026-12-01 | Integration (Task 6) | `repositories.ts` — owner_id | миграция (→ 'local'), изоляция list/listArchived, archive/restore/remove чужого → ошибка, findWithDeadlines по владельцу | изоляция задач по профилям | 57 passed (+7) | PASS |
| 2026-12-01 | Unit (Task 7) | `src/lib/i18n.ts` | 17 тестов: паритет ключей ru/en (210/210), подстановка {param} | переводимость интерфейса | 223 unit суммарно | PASS |
| 2026-12-01 | Integration (Task 7) | `repositories.ts` — language + deleteAll | language write/read (валидное/невалидное), deleteAll: изоляция по владельцу, архив удалён, возврат числа | настройки-модал + язык | 64 passed (+8) | PASS |
| 2026-12-01 | Итоговый прогон фича-пака | весь проект | `npm run typecheck` → `npm run lint` → `npm test` → `npm run test:integration` → `npm run build` | накопленное состояние после 7 задач | typecheck 0/0 (renderer + electron), ESLint 0, unit 223/223 (8 файлов), integration 64/64, build: esbuild + vite OK (js 450.31 kB / gzip 140.02 kB, css 28.50 kB) | PASS |
| 2026-12-01 | E2E (обновление) | `tests/e2e/app.spec.ts` | 10 сценариев: signInAndOnboard-хелпер, CRUD, поиск, markdown, FAB, создание столбца, архивация+возврат, настройки (шестерёнка → смена темы), выход → экран входа | консистентность автотестов с новым UI | код готов к CI; в песочнице без дисплея/Electron-бинарника не запускались (язык по умолчанию 'ru' — русские локаторы сохранены) | CI-READY |
| 2026-12-02 | E2E (фикс ERR-012 + локальный прогон) | `tests/e2e/app.spec.ts` — taskFormSubmitButton | скоуп сабмита формы в диалог «Новая задача» (strict-mode конфликт имён с FAB, 5 тестов), окружение идентично CI: Xvfb 1280x1024x24 + CI=true (--no-sandbox/--disable-gpu) | зелёный e2e в GitHub Actions после падения джобы | 10/10 за 10.7s (все 5 упавших прошли); typecheck + ESLint 0/0 | PASS |

## Итог

- Unit: 223/223 (8 файлов: auth, fab, filters, archive, markdown,
  validation, localStorageApi, i18n).
- Integration: 64/64 (реальный SQLite, in-memory; миграции трёх
  поколений схемы: column_id, archived/archived_at, owner_id).
- Typecheck: 0 ошибок (renderer + electron).
- ESLint: 0 ошибок/предупреждений.
- Прод-сборка renderer и main-процесса: успешна
  (js 450.31 kB / gzip 140.02 kB; css 28.50 kB).
- Ручная браузерная проверка UI: базовые сценарии зелёные, консоль
  чистая (раунды 1.0.0); после фича-пака каналы закрыты
  unit/integration-тестами.
- E2E Playwright: 10/10 локально в CI-подобном окружении (Xvfb +
  CI-флаги) после фикса ERR-012 — конфликт имён «Создать задачу»
  между FAB и сабмитом формы снят скоупом по диалогу формы.
- CI: полный путь quality → integration → build подтверждён локально;
  e2e (xvfb) и упаковка (матрица ОС) настроены на GitHub Actions
  (см. context.md, раздел CI/CD).
