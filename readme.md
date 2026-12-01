# Task Manager

Кроссплатформенный менеджер задач для настольных ОС (Windows / macOS / Linux):
канбан-доска с пользовательскими столбцами, архив выполненных задач по тегам,
Markdown в описаниях, локальная авторизация по почте с отдельными профилями,
два языка интерфейса (Русский/English), системные уведомления о дедлайнах,
тёмная/светлая тема, горячие клавиши и кастомный title bar.

**Стек:** Electron 33 · React 18 · TypeScript 5 · Zustand · better-sqlite3 (через IPC) ·
Vite 5 · @dnd-kit · react-markdown · esbuild · ESLint + Prettier · Vitest + Playwright.

Рядом с приложением лежит визуальная документация пользовательских сценариев
в двух форматах: **`user-flow.html`** — блок-схема на чистом HTML + CSS (открывается
в любом браузере, а также из меню приложения: Справка → Открыть схему User Flow) и
**`user-flow.drawio`** — та же схема из 8 сценариев в формате draw.io / diagrams.net
(редактируемые фигуры и стрелки, легенда, шина переходов от Главного экрана).

---

## Быстрый старт

Требования: Node.js ≥ 18, npm. Сборка нативного модуля лучше-sqlite3 происходит
автоматически при установке (postinstall → electron-builder install-app-deps);
при проблемах см. раздел «Нативный модуль» ниже.

```bash
npm install     # зависимости + пересборка better-sqlite3 под Electron
npm run dev     # запуск в dev-режиме (Vite + esbuild watch + Electron)
```

Dev-режим — это три параллельных процесса:

1. **vite** — dev-сервер renderer на `localhost:5173` (HMR);
2. **esbuild --watch** — компиляция `electron/main.ts` и `electron/preload.ts` в `dist-electron/`;
3. **electron** — стартует после готовности Vite (`wait-on tcp:5173`) и загружает
   `VITE_DEV_SERVER_URL`. Изменения renderer применяются мгновенно; изменения
   main/preload требуют перезапуска `npm run dev`.

Можно разрабатывать интерфейс и вовсе без Electron — `npm run dev:renderer` запускает
только Vite: приложение автоматически переключится на localStorage-адаптер с демо-данными
(демо-задачи создаются для каждого вошедшего профиля).

## Возможности (v1.4.0)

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
- **FAB** — плавающая кнопка «новая задача» в правом нижнем углу.
- **Адаптивная доска** — вертикальный скролл внутри столбцов, горизонтальный — при
  переполнении столбцами; контент никогда не прячется под FAB.
- **Настройки в модальном окне** — кнопка-шестерёнка в title bar (или Ctrl+,):
  тема (светлая/тёмная/системная), язык интерфейса (Русский/English), уведомления
  и порог дедлайна, экспорт задач в JSON, сброс данных профиля.
- Поиск и фильтры (текст, столбец, приоритет, тег, дата), системные уведомления
  о дедлайнах, онбординг (персональный), тосты, горячие клавиши Ctrl+N/Ctrl+F/Ctrl+,

## Остальные команды

| Команда | Что делает |
|---|---|
| `npm run lint` | ESLint (ts/tsx, предупреждения = ошибки) |
| `npm run format` | Prettier |
| `npm run typecheck` | tsc для renderer и для electron-кода |
| `npm test` | Unit-тесты (Vitest) |
| `npm run test:integration` | Интеграционные тесты SQLite (см. ниже) |
| `npm run test:e2e` | E2E Playwright: сборка + запуск приложения |
| `npm run build` | Прод-сборка: esbuild (main/preload) + vite build |
| `npm run start` | `build` + запуск собранного приложения |
| `npm run dist` | Установщики (electron-builder → папка `release/`) |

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
│  │                       # ColumnFormModal, Fab, Markdown, формы, Toast…
│  ├─ pages/               # BoardPage
│  ├─ store/               # Zustand: tasks, columns, settings,
│  │                       # session, ui
│  ├─ hooks/               # useHotkeys, useTheme
│  ├─ lib/                 # validation, filters, api, format, archive,
│  │                       # markdown, auth, i18n, fab, localStorageApi
│  ├─ types/               # общие типы (Task, BoardColumn, Settings, TaskApi)
│  ├─ styles/global.css    # темы light/dark на CSS-переменных
│  ├─ App.tsx
│  └─ main.tsx
├─ tests/                  # unit / integration / e2e
├─ .github/workflows/      # CI (lint → typecheck → тесты → сборка)
├─ user-flow.html          # Часть 1: блок-схема user flow (HTML + CSS)
├─ user-flow.drawio        # Часть 1: та же схема для diagrams.net / drawio
└─ package.json, vite.config.ts, tsconfig*.json, eslint, prettier
```

## CI/CD

`.github/workflows/build.yml` — пайплайн из шести задач (подробные
комментарии — в самом файле):

| Задача | Что делает | Когда |
|---|---|---|
| `quality` | ESLint → typecheck (renderer + electron) → unit-тесты | каждый push/PR в `main` |
| `integration` | пересборка better-sqlite3 под Node → тесты репозиториев (in-memory SQLite) | каждый push/PR в `main` |
| `build` | Vite (renderer) + esbuild (main), артефакт `app-dist` | после quality + integration |
| `e2e` | Playwright запускает Electron в xvfb (CI-флаги `--no-sandbox --disable-gpu`) | после build |
| `package` | electron-builder: AppImage / NSIS .exe / .dmg на матрице Linux–Windows–macOS | только по тегам `v*.*.*` |
| `release` | черновик GitHub Release со всеми установщиками | после package |

Нюансы: зависимости фиксирует `package-lock.json` (кэш — по его хэшу);
там, где Electron не запускается, установка идёт с `--ignore-scripts`;
нативный better-sqlite3 пересобирается под нужный ABI (Node — integration,
Electron — e2e и упаковка); устаревшие прогоны отменяет concurrency-группа.

**Упаковка запускается только по тегу или чекбоксу.** Обычный push/PR и
ручной запуск (Actions → Run workflow) без галочки «Собрать установщики»
пропускают jobs `package` и `release` — в графе прогона они будут серыми
(skipped). Это не ошибка и не «остановка» — так задумано: собирать три
установщика на каждый коммит слишком дорого.

Релиз: `git tag v1.1.0 && git push --tags` → три установщика появятся
в черновике релиза, публикация — вручную. Альтернатива без тега:
Actions → Run workflow → включить «Собрать установщики» → установщики
появятся как артефакты прогона (без создания релиза).

## Файлы проекта (методология Based)

- `devlog.md` — история версий и изменений;
- `context.md` — архитектура, схема БД и модулей (Mermaid);
- `testlog.md` — журнал прогонов тестов (что и где реально запускалось);
- `errors.md` — журнал ошибок: суть, причина, полное решение (Based v1.1.1);
- `dialog.md` — внутренний журнал диалога разработки (не нужен для работы
  приложения, полезен для аудита);
- `.env.example` — перечень переменных окружения.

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
