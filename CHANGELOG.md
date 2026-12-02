# CHANGELOG — Task Manager

> Назначение: история заметных изменений релизов в формате
> [Keep a Changelog 1.1.0](https://keepachangelog.com/ru/1.1.0/), версии — по
> [SemVer](https://semver.org/lang/ru/). Детали каждой версии — в `devlog.md`,
> разбор ошибок (ERR-XXX) — в `errors.md`, прогоны — в `testlog.md`.

## [1.6.0] - 2026-12-02

### Added

- Прокрутка столбцов доски колесом мыши: колесо над заголовком столбца, зазором
  или исчерпанным (доскролленным) списком задач уезжает в горизонтальную
  прокрутку доски; тачпад-жесты по deltaX не перехватываются. Чистые предикаты —
  `src/lib/boardScroll.ts`, слушатель — нативный `wheel` (passive: false) на `.board`.
- User Flow v1.6.0: `user-flow.html` и `user-flow.drawio` доведены до 10 сценариев
  (вход/регистрация, Markdown и теги, фильтры, настройки, полноэкранный режим,
  архив); drawio — 250 mxCell, структурные проверки генератора зелёные.
- Figma-кит v1.6.0: 12 экранов (Board трёх цветовых профилей, Color Picker,
  Board Fullscreen); `figma/design-tokens.json` дополнен наборами
  graphite/forest/ocean ($themes).

### Changed

- E2E: тест «колесо мыши прокручивает столбцы доски по горизонтали» (создание
  столбцов до переполнения, wheel ±600 через CDP, относительное сравнение из-за
  clamp у правого края).

## [1.5.1] - 2026-12-02

### Fixed

- Упаковка macOS в CI (прогон #10): job «Package (macos-latest — dmg)» отменялся
  до первого шага из-за дефицита arm64-раннеров GitHub — закреплено за
  `macos-15`, теги исключены из concurrency-отмены, dmg собирается для x64 и
  arm64 из одного задания; добавлена инструкция ретрая «Re-run failed jobs»
  (ERR-016).

## [1.5.0] - 2026-12-02

### Added

- Полноэкранный режим (F11): пункт «Во весь экран» в меню «Вид», IPC-канал
  `window:toggle-fullscreen` и рассылка `window:state`; шапка скрывается, в углу —
  кнопка выхода, при входе — тост-подсказка «F11 для выхода».
- Color picker с HEX и RGB для тегов и столбцов: SV-область и hue-ползунок (HSV),
  текстовые поля HEX и R/G/B поверх общего драйфта, пресеты, клавиатура (стрелки,
  Home/End); чистая логика — `src/lib/color.ts`, guards на границах API.
- Три цветовых профиля — «Графит», «Лес», «Океан» (палитры Color Hunt):
  «поверхностные» CSS-переменные через `[data-profile]` + color-mix, профиль
  закрепляет базовый режим темы; разрешение — `src/lib/theme.ts`, выбор в
  настройках, персистентность `colorProfile` в SQLite и localStorage-фолбэке.

## [1.4.0] - 2026-12-02

### Added

- Перетаскивание столбцов drag & drop: грип-ручка в заголовке, мышь и клавиатура
  (Space/стрелки), «призрак» в DragOverlay; транзакционная перезапись `position`
  (`columns.reorder`) с валидацией набора id.
- Архивация из меню «⋮» каждого столбца: «Все выполненные (N)» + пункты по тегам
  (для isDone-столбца), для пустого — неактивный пункт, для не-done — disabled
  с пояснением; новый API
  `tasks.archiveDoneInColumn(columnId, tag, ownerId)` (старый `archiveDone`
  сохранён).
- Интерактивные чек-листы Markdown: клик/Space переключает `[ ]`↔`[x] прямо в
  тексте описания с сохранением задачи; чистые функции `toggleCheckboxAt` /
  `countCheckboxes` / `checkboxProgress` (fenced-код исключается); бейдж «☑ 2/5»
  на карточке.
- Цвета тегов и столбцов: 8-цветная палитра, таблица `tag_colors` (PK
  owner_id+tag, дефолт — детерминированный хеш тега), единый компонент `TagChip`;
  смена цвета существующего столбца свотчами в меню (`columns.setColor`).

## [1.3.0] - 2026-12-01

### Added

- Динамические столбцы: создание (название + цвет из 5), переименование,
  удаление с переносом задач (Done и последний защищены); `Task.status` →
  `Task.columnId`, идемпотентная миграция старых баз (бэкфилл `column_id`).
- Архив выполненных задач: массовая архивация (всех или по тегу), окно архива с
  группировкой по тегам, поиск, возврат на доску, удаление навсегда; архив
  невидим доске, счётчикам, фильтрам и наблюдателю дедлайнов.
- Markdown в описаниях (react-markdown + remark-gfm): рендер в деталях, табы
  «Редактор | Предпросмотр» в форме, сниппет в карточке; сырой HTML не
  рендерится, ссылки — только http/https в системном браузере.
- FAB — плавающая кнопка «новая задача» (анимация с уважением
  prefers-reduced-motion, тосты поднимаются над кнопкой).
- Адаптивные столбцы: вертикальный скролл внутри столбца, горизонтальный — доски;
  заголовки видны, контент не прячется под FAB.
- Локальная авторизация по почте: экран входа/регистрации, пароли
  SHA-256(salt + password) (проверено векторами NIST), изоляция задач по
  `owner_id`, наблюдатель уведомлений фильтрует по активному профилю.
- Модальные настройки + два языка: секции темы, языка (Русский/English),
  уведомлений и порога дедлайна, экспорт JSON, «опасная зона» удаления данных
  профиля; i18n — 210 ключей ru/en с типизированным паритетом.

### Changed

- Контракт `TaskApi` расширен (`columns.*`, архивные методы, `session.setOwner`) —
  синхронно в preload, IPC и localStorage-адаптере; `SettingsPage` удалён.

### Fixed

- Падение e2e-джобы в CI: локатор «Создать задачу» конфликтовал в strict-режиме
  с FAB — скоуп сабмита по диалогу формы (ERR-012).

## [1.2.1] - 2026-11-23

### Added

- `user-flow.drawio` — схема Части 1 в нативном формате draw.io: 8 карточек, 64
  узла, 72 ребра, шина переходов от Главного экрана, позиционируемые подписи
  петель возврата, палитра 1:1 с `user-flow.html`; несжатый XML mxGraph,
  редактируется в diagrams.net / drawio Desktop / VS Code.

## [1.2.0] - 2026-11-22

### Added

- Figma-кит переноса дизайна (`figma/`): плагин-генератор 7 экранов auto-layout'ом
  с токенами из global.css; `design-tokens.json` в формате Tokens Studio (наборы
  light/dark/core, переключение через $themes); `README.md` с тремя способами
  переноса (плагин, Tokens Studio, html.to.design). REST API Figma доступен
  только на чтение — запись оформлена локальным плагином.

## [1.1.0] - 2026-11-22

### Added

- CI развёрнут в пайплайн из 6 задач (`build.yml`): `quality` (ESLint → typecheck →
  unit) → `integration` (better-sqlite3 под Node, in-memory SQLite) → `build`
  (Vite + esbuild, артефакт `app-dist`) → `e2e` (Playwright + Electron в xvfb) →
  `package` (по тегам `v*.*.*`: AppImage / NSIS .exe / .dmg) → `release` (черновик
  GitHub Release); кэши node_modules/Electron/electron-builder по хэшу lock-файла,
  concurrency-группа, таймауты на каждую задачу.
- CI-режим main-процесса: при `CI=true` отключается аппаратное ускорение (headless
  дисплей); macOS-упаковка без подписи (`CSC_IDENTITY_AUTO_DISCOVERY=false`).
- Ручной запуск с чекбоксом «Собрать установщики» (упаковка без тега) и защитная
  установка libfuse2 для AppImage на Ubuntu 24.04 (ERR-005).

### Changed

- E2E-спека: единая точка запуска `launchApp()` с CI-флагами
  (`--no-sandbox --disable-gpu --disable-dev-shm-usage`); `package-lock.json`
  закоммичен — CI ставит точные версии.

## [1.0.0] - 2026-11-22

### Added

- Канбан-доска To Do / In Progress / Done с @dnd-kit (PointerSensor +
  KeyboardSensor, DragOverlay, оптимистичная смена статуса с откатом).
- CRUD-формы с двухслойной валидацией (renderer — подсветка полей; main — строгая
  проверка входа `assertTaskInput`).
- Поиск и фильтры (текст, статус, приоритет, тег, дата: сегодня/7 дней/просроченные);
  тёмная/светлая/системная тема на CSS-переменных с сохранением в SQLite; онбординг;
  горячие клавиши Ctrl+N / Ctrl+F / Ctrl+,; тосты; диалог удаления; детали задачи
  со сменой статуса.
- Main-процесс: frameless-окно с кастомным title bar, preload (contextBridge +
  sandbox, без nodeIntegration), SQLite-репозитории поверх better-sqlite3,
  наблюдатель дедлайнов → системные уведомления, меню, single-instance lock.
- Браузерный фолбэк: localStorage-адаптер с демо-данными (`npm run dev:renderer`).
- `user-flow.html` — блок-схема 8 пользовательских сценариев (HTML + CSS,
  адаптив < 900px, accessibility-расшифровка).
- Тесты трёх уровней (unit / integration на in-memory SQLite / e2e Playwright) и
  CI `.github/workflows/build.yml`; документация: readme.md, context.md,
  testlog.md, dialog.md, .env.example.

## [1.7.0] - 2026-12-02

### Added
- Фаззинг (Этап 6 методологии Based): `tests/fuzz/` — 37 property-свойств
  на чистых функциях (цветовые конвертации, прокрутка доски, теги,
  Markdown, валидация, порядок столбцов, форматирование дат); CI-режим
  100 итераций/seed 42, глубокий 1000/seed 1337; ночное расписание
  `fuzz-nightly.yml`.
- `make fuzz` / `make fuzz-ci` / `make audit` и вся CI-цепочка через
  единые Makefile-таргеты; шаги `audit` и `fuzz` в CI.
- Порог покрытия 80% в vitest.config.ts (факт ~89%).
- Артефакты поставки: `CHANGELOG.md`, `MANIFEST.md`, `handoff.md`,
  `architecture-decisions.md` (ADR-001…009), `LICENSE`, `CONTRIBUTING.md`,
  `.nvmrc`, `fixtures/`, `tests/regression/`, `docs/design-tokens.md`.
- Дизайн-токены в `global.css`: шкалы типографики (7 ступеней), радиусов,
  2px-сетка отступов, фокус-тени — 355 замен, магические числа сняты.

### Fixed
- **ERR-017** (найдено фаззингом): тег «toString»/«constructor»/«__proto__»
  без override получал унаследованную функцию Object.prototype вместо
  цвета — чтение карты только через own-property; регрессия в
  `tests/regression/`.

### Changed
- Тулчейн (ERR-018, аудит): vitest 5.1.2, vite 8.4.1, esbuild 0.28,
  electron-builder 26.18, @types/node 24 — закрыто 18 из 32 находок
  аудита, включая 4 critical в тестовом раннере; `make audit` гейтит
  производственное дерево (0 уязвимостей).
- `errors.md` приведён к формату v1.1.4 («Источник»/«Статус», enum
  с фиксированным регистром); `testlog.md` — enum «Тип».
- Figma-кит и `figma/design-tokens.json` синхронизированы со шкалой
  v1.7.0 (дробные размеры и radius 9 сняты).

### Security
- Гейт `make audit` в CI: производственное дерево зависимостей чисто;
  план миграции Electron 33→45 (3 high, локальный вектор) — в
  `handoff.md` (ERR-018, ADR-006).


