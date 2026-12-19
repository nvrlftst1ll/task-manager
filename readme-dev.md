# Task Manager

> **Руководство для пользователей — в [`readme-users.md`](readme-users.md)**:
> возможности, установка из исходников за три шага, первые шаги, горячие
> клавиши, данные и FAQ — без команд разработки. Этот файл — документация
> для разработки (быстрый старт, команды, CI/CD, структура).

Кроссплатформенный менеджер задач для настольных ОС (Windows / macOS / Linux):
канбан-доска с пользовательскими столбцами, архив выполненных задач по тегам,
Markdown в описаниях, локальная авторизация по почте с отдельными профилями,
два языка интерфейса (Русский/English), системные уведомления о дедлайнах,
тёмная/светлая тема, шесть цветовых профилей и редактор своих тем, выбор
шрифта интерфейса (7 семейств, четыре встроены в приложение — работают
без установки в системе), тема применяется до первого пейнта (без
вспышки), анимации открытия/закрытия всех оверлеев (модалки, списки
селектов, календарь, поповеры, тосты; отключаются системным
«уменьшить движение»), полноэкранный режим (F11), пикер цветов
с поддержкой HEX и RGB, горячие клавиши и кастомный title bar.

**Стек:** Electron 33 · React 18 · TypeScript 5 · Zustand · better-sqlite3 (через IPC) ·
Vite 8 · @dnd-kit · react-markdown · esbuild · ESLint + Prettier · Vitest 5 +
Playwright + fast-check (фаззинг).

Рядом с приложением лежит визуальная документация пользовательских сценариев
в двух форматах: **`user-flow.html`** — блок-схема на чистом HTML + CSS (открывается
в любом браузере, а также из меню приложения: Справка → Открыть схему User Flow) и
**`user-flow.drawio`** — та же схема из 10 сценариев в формате draw.io / diagrams.net
(редактируемые фигуры и стрелки, легенда, шина переходов от Главного экрана).

---

## Быстрый старт

Требования: Node.js ≥ 20.19 (см. `.nvmrc` — 20), npm. Сборка нативного модуля
better-sqlite3 происходит автоматически при установке (postinstall →
electron-builder install-app-deps); при проблемах см. раздел «Нативный модуль» ниже.

```bash
npm install     # зависимости + пересборка better-sqlite3 под Electron
npm run dev     # запуск в dev-режиме (Vite + esbuild watch + Electron)
```

Все команды продублированы make-таргетами (единая точка входа,
методология Based v1.1.4): `make install`, `make dev` и далее по таблице
«Команды» ниже — npm-варианты дают Windows-совместимость.

Dev-режим — это три параллельных процесса:

1. **vite** — dev-сервер renderer на `localhost:5173` (HMR);
2. **esbuild --watch** — компиляция `electron/main.ts` и `electron/preload.ts` в `dist-electron/`;
3. **electron** — стартует после готовности Vite (`wait-on tcp:5173`) и загружает
   `VITE_DEV_SERVER_URL`. Изменения renderer применяются мгновенно; изменения
   main/preload требуют перезапуска `npm run dev`.

Можно разрабатывать интерфейс и вовсе без Electron — `npm run dev:renderer` запускает
только Vite: приложение автоматически переключится на localStorage-адаптер с демо-данными
(демо-задачи создаются для каждого вошедшего профиля).

## Возможности (v1.5.0)

- **Профили и вход по почте** — регистрация/вход (email + пароль, пароли — SHA-256 с солью);
  каждому профилю — свои задачи; профили хранятся в localStorage, данные задач — в SQLite.
  Профиль-чип в title bar: аватар с инициалами, email, выход.
- **Канбан с настраиваемыми столбцами** — создание столбцов (название + цвет из 5),
  переименование, удаление с переносом задач; drag & drop задач между любыми столбцами
  (мышь и клавиатура: Space/стрелки); **перетаскивание самих столбцов** — порядок
  меняется грип-ручкой в заголовке и сохраняется в БД; смена цвета существующего
  столбца свотчами в меню «⋮».
- **Меню столбца с архивацией** — в меню «⋮» каждого столбца: переименовать, сменить
  цвет, **архивировать выполненные** (все задачи столбца или только с выбранным
  тегом; для не-выполненных столбцов пункт поясняет ограничение), удалить. Окно
  архива: группировка по тегам, поиск, возврат на доску, удаление навсегда.
- **Markdown в описаниях** — рендер в деталях (заголовки, списки, чек-листы, код,
  таблицы, цитаты, ссылки), предпросмотр прямо в форме; в карточках — чистый
  сниппет и бейдж прогресса чек-листа «☑ 2/5». **Чек-листы интерактивны**: клик
  по чекбоксу переключает пункт и сохраняет задачу (Space с клавиатуры). Ссылки
  открываются в системном браузере; сырой HTML не рендерится.
- **Цвета тегов** — 8-цветная палитра (emerald/amber/rose/teal/slate/orange/purple/
  pink); клик по чипу тега в деталях открывает палитру, выбор сохраняется за
  профилем (SQLite, таблица `tag_colors`); без явного выбора цвет детерминирован
  по хешу тега. Цветные чипы — на карточках, в деталях, форме, архиве и меню.
- **Color picker с HEX и RGB** — единый пикер для тегов и столбцов: визуальная
  область «насыщенность/яркость» и ползунок оттенка (HSV), текстовые поля HEX и
  R/G/B, живущие поверх общего драйфта и синхронизированные между собой (ввод
  `rgb(52, 168, 83)` и запись без решётки тоже принимаются); пресеты-свотчи
  применяются сразу; клавиатура: стрелки двигают курсоры, Enter коммитит поле.
- **Три цветовых профиля** — готовые палитры Color Hunt поверх базовой темы:
  «Графит» (светлый монохром, #f7f7f7/#eeeeee/#393e46/#929aab), «Лес» (тёмный
  оливковый, #181c14/#3c3d37/#697565/#ecdfcc) и «Океан» (тёмный сине-стальный,
  #27374d/#526d82/#9db2bf/#dde6ed). Выбор карточками со свотчами в настройках,
  профиль закрепляет базовый режим (светлый/тёмный) независимо от настройки
  темы и ОС; персистентность в SQLite (`colorProfile` в настройках).
- **Полноэкранный режим** — F11 (пункт «Во весь экран» в меню «Вид»): шапка
  полностью скрывается, доска занимает весь экран; в углу появляется кнопка
  выхода, при входе — тост-подсказка. Состояние окна рассылается по IPC
  (`window:state`: maximized/fullscreen).
- **FAB** — плавающая кнопка «новая задача» в правом нижнем углу.
- **Адаптивная доска** — вертикальный скролл внутри столбцов, горизонтальный — при
  переполнении столбцами; контент никогда не прячется под FAB.
- **Прокрутка столбцов колесом мыши** — колесо над заголовком столбца или над
  исчерпанным списком задач уезжает в горизонтальную прокрутку доски; пока
  под курсором есть непрокрученные задачи — колесо работает по-старому
  (вертикально). Тачпад-жесты по deltaX не перехватываются. Чистые предикаты —
  `src/lib/boardScroll.ts`, слушатель — нативный `addEventListener('wheel',
  { passive: false })` на `.board` (React-синтетика регистрирует wheel как
  passive и не даёт preventDefault).
- **Настройки в модальном окне** — кнопка-шестерёнка в сайдбаре, на экране входа — в шапке (или Ctrl+,):
  тема (светлая/тёмная/системная), цветовой профиль, свои темы (редактор
  шести цветов + эффекты столбцов + градиенты; создание стартует с текущего
  оформления, применение — кликом по карточке), шрифт интерфейса (7 семейств
  с превью; Roboto, Inter, JetBrains Mono и Monaspace Neon встроены в
  приложение), язык (Русский/English), уведомления и порог дедлайна, экспорт
  задач в JSON, сброс данных профиля, восстановление настроек по умолчанию,
  блок «О приложении» (версия/лицензия + копирование диагностики для
  баг-репорта). Модальные окна держат фокус-трап и возвращают фокус
  на триггер при закрытии.
- **Анимации оверлеев (v1.21.0)** — модалки, попапы селектов, календарь,
  меню столбца, палитры и тосты открываются и закрываются плавно
  (входные анимации были и раньше, закрытие раньше было мгновенным);
  растворяющийся оверлей прозрачен для ввода, закрывающийся диалог
  скрывается из accessibility-дерева, при системной настройке
  «уменьшить движение» всё появляется/исчезает мгновенно.
- Поиск и фильтры (текст, столбец, приоритет, тег, дата), системные уведомления
  о дедлайнах, онбординг (персональный), тосты, горячие клавиши Ctrl+N/Ctrl+F/Ctrl+,

## Команды

Единая точка входа — `Makefile` (методология Based v1.1.4). Порядок
CI-таргетов совпадает с шагами пайплайна: `install → lint → audit →
test → fuzz-ci → build`. npm-эквиваленты — для Windows.

### CI-порядок (те же команды, что в `.github/workflows/build.yml`)

| Make | npm | Что делает |
|---|---|---|
| `make install` | `npm install` | зависимости + пересборка better-sqlite3 под Electron |
| `make lint` | `npm run lint` | ESLint (ts/tsx, предупреждения = ошибки) |
| `make audit` | `npm run audit` | аудит производственного дерева зависимостей (Critical/High — падение) |
| `make test` | `npm test` | unit-тесты + регрессия фаззинга (Vitest) |
| `make fuzz-ci` | `npm run fuzz:ci` | фаззинг CI-режима: 100 итераций, seed 42, time-box 30 с/таргет |
| `make build` | `npm run build` | прод-сборка: esbuild (main/preload) + Vite (renderer) |

### Локальные таргеты

| Make | npm | Что делает |
|---|---|---|
| `make dev` | `npm run dev` | разработка (Vite + esbuild watch + Electron) |
| `make fuzz` | `npm run fuzz` | глубокий фаззинг: 1000 итераций, seed 1337 |
| `make clean` | — | очистка dist/dist-electron/release/coverage/кэшей |

### Дополнительные

| Make | npm | Что делает |
|---|---|---|
| `make typecheck` | `npm run typecheck` | tsc для renderer и electron-кода |
| `make test-coverage` | `npm run test:coverage` | unit + регрессия с отчётом покрытия (порог 80%) |
| `make test-integration` | `npm run test:integration` | интеграционные тесты SQLite (пересборка под Node — см. ниже) |
| `make test-e2e` | `npm run test:e2e` | E2E Playwright: сборка + запуск приложения |
| `make dist` | `npm run dist` | установщики для текущей ОС (electron-builder → `release/`) |
| — | `npm run dist:win` | Windows-установщик NSIS (`.exe`, electron-builder `--win --publish never`) |
| — | `npm run dist:linux` | Linux-установщик AppImage (electron-builder `--linux --publish never`) |
| — | `npm run dist:mac` | macOS-установщики dmg x64 + arm64 (electron-builder `--mac --publish never`) |
| `make format` | `npm run format` | Prettier |

Платформенные `dist:*` собирают установщик под целевую ОС (macOS-сборку
надёжнее запускать на macOS); `--publish never` — как в CI, без публикации.

Покрытие: фактические ~89% (statements 89.2 / branches 88.4 / functions
85.0 / lines 89.7), порог в vitest.config.ts — 80% (ADR-005); падение
ниже порога роняет `make test-coverage`. Фаззинг: 37 property-свойств
на чистых функциях (fast-check), контрпримеры — в `tests/regression/`
(находка ERR-017); ночной глубокий прогон — `fuzz-nightly.yml`.

### Нюанс: интеграционные тесты и нативный модуль

`better-sqlite3` — нативный модуль с одним бинарником. После
`npm install` он собран под Electron (это делает postinstall), поэтому тесты
под обычным Node его загрузить не могут. Скрипт `test:integration` сам
выполняет `npm rebuild better-sqlite3` (сборка под текущий Node) и затем
запускает тесты. После прогона верните бинарник под Electron:

```bash
npx electron-builder install-app-deps
```

E2E-тесты (`tests/e2e`) запускаются только локально: им нужен собранный
`dist/` и дисплей. Drag & drop в автоматизации проверен частично —
каналы смены статуса (кнопки в деталях задачи) покрыты e2e, само
перетаскивание проверяется вручную (см. `testlog.md`).

## Переменные окружения

Приложение работает без `.env`. Единственная переменная —
`VITE_DEV_SERVER_URL` (устанавливается скриптом `dev:electron` автоматически,
см. `.env.example`).

## Структура проекта

```
task-manager/
├─ electron/               # main-процесс Electron
│  ├─ main.ts              # инициализация, жизненный цикл
│  ├─ preload.ts           # contextBridge: безопасный IPC-мост
│  └─ ipc/                 # windows, database, settings,
│                          # notifications, menu, repositories
├─ src/                    # renderer (React 18)
│  ├─ components/          # TitleBar, KanbanBoard, TaskColumn, TaskCard,
│  │                       # AuthScreen, ArchiveModal, SettingsModal,
│  │                       # ColumnFormModal, ColorPicker, Fab, Markdown,
│  │                       # формы, Toast…
│  ├─ pages/               # BoardPage
│  ├─ store/               # Zustand: tasks, columns, settings,
│  │                       # session, ui
│  ├─ hooks/               # useHotkeys, useTheme, usePopoverFlip,
│  │                       # useClosing (exit-анимации, v1.21.0)
│  ├─ lib/                 # validation, filters, api, format, archive,
│  │                       # markdown, auth, i18n, fab, color, theme,
│  │                       # tags, columns, localStorageApi
│  ├─ types/               # общие типы (Task, BoardColumn, Settings, TaskApi)
│  ├─ assets/fonts/        # встроенные шрифты (19 woff2, v1.21.0):
│  │                       # Roboto/Inter/JetBrains Mono/Monaspace Neon
│  ├─ styles/global.css    # темы light/dark на CSS-переменных + @font-face
│  ├─ App.tsx
│  └─ main.tsx
├─ tests/                  # unit / integration / e2e
├─ .github/workflows/      # CI (lint → typecheck → тесты → сборка)
├─ user-flow.html          # Часть 1: блок-схема user flow (HTML + CSS)
├─ user-flow.drawio        # Часть 1: та же схема для diagrams.net / drawio
├─ task manager.fig        # бинарный экспорт макета Figma
├─ figma/                  # плагин-генератор макета (13 экранов) + токены
├─ context/                # devlog, context, dialog, errors, testlog,
│                          # architecture-decisions, handoff
└─ package.json, vite.config.ts, tsconfig*.json, eslint, prettier
```

## CI/CD

`.github/workflows/build.yml` — пайплайн из шести задач (подробные
комментарии — в самом файле):

| Задача | Что делает | Когда |
|---|---|---|
| `quality` | ESLint (`make lint`) → typecheck (renderer + electron) → аудит prod-дерева (`make audit`) → unit + регрессия (`make test`) → фаззинг CI-режима (`make fuzz-ci`) | каждый push/PR в `main` |
| `integration` | пересборка better-sqlite3 под Node → тесты репозиториев (in-memory SQLite) | каждый push/PR в `main` |
| `build` | Vite (renderer) + esbuild (main), артефакт `app-dist` | после quality + integration |
| `e2e` | Playwright запускает Electron в xvfb (CI-флаги `--no-sandbox --disable-gpu`) | после build |
| `package` | electron-builder: AppImage / NSIS .exe / dmg (x64 + arm64) на матрице Linux–Windows–macOS (пин macos-15) | только по тегам `v*.*.*` |
| `release` | черновик GitHub Release со всеми установщиками (для macOS — два dmg) | после package |

Нюансы: зависимости фиксирует `package-lock.json` (кэш — по его хэшу);
там, где Electron не запускается, установка идёт с `--ignore-scripts`;
нативный better-sqlite3 пересобирается под нужный ABI (Node — integration,
Electron — e2e и упаковка); устаревшие прогоны ВЕТОК отменяет
concurrency-группа, теги — никогда (дорогая упаковка не сбрасывается
ожиданием в очереди).

**Упаковка запускается только по тегу или чекбоксу.** Обычный push/PR и
ручной запуск (Actions → Run workflow) без галочки «Собрать установщики»
пропускают jobs `package` и `release` — в графе прогона они будут серыми
(skipped). Это не ошибка и не «остановка» — так задумано: собирать три
установщика на каждый коммит слишком дорого.

Релиз: `git tag v1.6.0 && git push --tags` → установщики появятся
в черновике релиза (для macOS — `*-x64.dmg` и `*-arm64.dmg`),
публикация — вручную. Альтернатива без тега:
Actions → Run workflow → включить «Собрать установщики» → установщики
появятся как артефакты прогона (без создания релиза).

**Если macOS-задание упало с «The job was not acquired by Runner of
type hosted even after multiple attempts»** — это дефицит ёмкости
GitHub Actions (уведомление «…macOS arm64 runners may experience
longer queue times»), а не ошибка кода: job снимается до первого
шага, логов нет. Лечится кнопкой **«Re-run failed jobs»** на странице
прогона — перезапустится только упавшая матрица, успешные Linux/
Windows не пересобираются. Workflow закреплён за macos-15 (не
«latest») именно для сокращения очереди; теги от concurrency-группы
не отменяются.

## Файлы проекта (методология Based v1.1.4)

- `devlog.md` — история версий и изменений;
- `context.md` — архитектура, схема БД и модулей (Mermaid);
- `testlog.md` — журнал прогонов тестов (enum «Тип» по v1.1.4);
- `errors.md` — журнал ошибок: источник, причина, полное решение
  (ERR-001…018, включая находку фаззинга ERR-017);
- `dialog.md` — внутренний журнал диалога разработки (не нужен для
  работы приложения, полезен для аудита);
- `CHANGELOG.md` — история релизов (Keep a Changelog);
- `architecture-decisions.md` — ADR-001…009 (стек, IPC+двойной ABI,
  Makefile, порог покрытия, гейт аудита, 2px-сетка, фаззинг);
- `MANIFEST.md` — таблица полноты поставки (40 путей);
- `handoff.md` — передача проекта: что сделано/не сделано, первые шаги;
- `Makefile` — единая точка входа (CI + локальные таргеты);
- `docs/design-tokens.md` — дизайн-токены и маппинг миграции (ui-design);
- `.nvmrc` — версия Node (20); `fixtures/`, `tests/regression/`,
  `tests/fuzz/` — фикстуры, регрессия и фаззинг;
- `LICENSE` (MIT), `CONTRIBUTING.md`, `.env.example`.

## Данные

- **Задачи** — SQLite: `app.getPath('userData')/task-manager.db`
  (Windows: `%APPDATA%/task-manager`, macOS: `~/Library/Application Support/task-manager`,
  Linux: `~/.config/task-manager`). Каждая задача привязана к профилю
  (`owner_id`); колонки/архив — там же (`columns`, `archived`). Схема мигрирует
  идемпотентно при запуске — старые базы обновляются без потери данных.
- **Профили** — localStorage браузера/Electron (`tm:users`, `tm:session`):
  email, отображаемое имя, хэш пароля (SHA-256 + соль) и персональный флаг
  онбординга. Экспорт задач профиля в JSON — в настройках.

## Перенос дизайна в Figma

Папка `figma/` — кит переноса дизайна в Figma. REST API Figma умеет
только читать (создавать файлы и писать слои извне нельзя), поэтому
запись оформлена плагином:

- `plugin/` — плагин **Task Manager — Design Generator**: создайте новый
  пустой файл Figma, подключите папку как плагин (Plugins → Development →
  New Plugin) и запустите — он нарисует 7 экранов (доска light/dark,
  модалки, настройки, онбординг, UI-кит) auto-layout'ом с токенами из
  `global.css`; файл и станет отдельным файлом с дизайном;
- `design-tokens.json` — токены в формате Tokens Studio (наборы
  `light` / `dark` / `core`), импорт через плагин Tokens Studio;
- для Части 1: `user-flow.html` импортируется плагином html.to.design,
  а `user-flow.drawio` открывается в draw.io напрямую (File → Open From →
  Device) и экспортируется оттуда в PNG/SVG/PDF или в Figma как изображение.

Пошаговая инструкция — в `figma/README.md`.
