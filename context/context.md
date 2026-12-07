# Context — архитектура Task Manager

## Общая картина

Приложение построено по процессной модели Electron: **main** (Node.js) владеет
окном, меню и SQLite; **renderer** (React) не имеет доступа к Node и общается
с main только через **preload-мост** (`contextBridge` + `ipcRenderer.invoke`).
Благодаря единому контракту `TaskApi` renderer одинаково работает и с IPC-мостом,
и с localStorage-фолбэком для чисто браузерной разработки.

```mermaid
flowchart LR
  subgraph Renderer["Renderer (React 18, Vite)"]
    UI["Компоненты: TitleBar, AuthScreen,<br/>KanbanBoard, ArchiveModal,<br/>SettingsModal, Fab, Markdown…"]
    Stores["Zustand-сторы: tasks / columns /<br/>settings / session / ui"]
    Lib["lib: validation, filters, archive,<br/>markdown, auth, i18n, format, api"]
    UI --> Stores
    Stores --> Lib
  end

  subgraph Preload["Preload (sandbox, contextBridge)"]
    Bridge["window.taskApi"]
  end

  subgraph Main["Main (Node.js)"]
    IPC["ipcMain.handle:<br/>tasks:*, columns:*, tags:*, settings:*,<br/>session:owner<br/>ipcMain.on: window:*"]
    Repos["repositories.ts<br/>(чистый better-sqlite3)"]
    Watcher["Наблюдатель<br/>дедлайнов (60 с)<br/>фильтр по владельцу"]
    Menu["Меню приложения"]
    Win["BrowserWindow<br/>(frameless)"]
  end

  LS[("localStorage:<br/>tm:users, tm:session<br/>(профили, сессия)")]
  SQLite[("SQLite<br/>task-manager.db")]

  Lib <-->|"window.taskApi"| Bridge
  Bridge <-->|invoke / send| IPC
  IPC --> Repos
  Repos --> SQLite
  Lib <--> LS
  Watcher --> Repos
  Watcher -->|"Notification"| OS["Системные уведомления"]
  Menu -->|"menu:action"| Bridge
  Watcher --> Win
```

Профили и сессии живут в localStorage (renderer), задачи — в SQLite с
привязкой к владельцу (`owner_id`); канал `session:owner` сообщает main-процессу
активного владельца для наблюдателя уведомлений.

## Схема базы данных (SQLite)

```mermaid
erDiagram
  tasks {
    TEXT id PK
    TEXT title
    TEXT description "Markdown; лимит 2000"
    TEXT deadline "ISO 8601 либо NULL"
    TEXT priority "low | medium | high"
    TEXT tags "JSON-массив строк"
    TEXT column_id "FK columns.id"
    INTEGER archived "0/1"
    TEXT archived_at "ISO либо NULL"
    TEXT owner_id "id профиля (localStorage)"
    TEXT created_at
    TEXT updated_at
    TEXT status "легаси-колонка миграции, не читается"
  }
  columns {
    TEXT id PK "todo | in_progress | done | randomUUID"
    TEXT title
    INTEGER position
    TEXT color "emerald|amber|rose|teal|slate"
    INTEGER is_done "1 только у done"
    TEXT created_at
  }
  settings {
    TEXT key PK
    TEXT value
  }
  tag_colors {
    TEXT owner_id PK "FK профиля (localStorage)"
    TEXT tag PK
    TEXT color "emerald|amber|rose|teal|slate|orange|purple|pink"
  }
}
```

Индексы: `idx_tasks_status`, `idx_tasks_deadline`,
`idx_tasks_column_id`, `idx_tasks_owner_id`.
Ключи настроек: `theme`, `language` (ru|en), `notificationsEnabled`,
`deadlineThresholdHours`, `onboarded`.
Миграции идемпотентны (PRAGMA table_info → ALTER + бэкфилл):
`column_id = status`, `archived = 0`, `owner_id = 'local'`;
`tag_colors` создаётся с нуля (CREATE TABLE IF NOT EXISTS, без
бэкфилла — отсутствие записи = дефолтный цвет тега по хешу).

## Ключевые потоки

- **Авторизация.** Экран входа/регистрации (renderer). Профили — в
  localStorage: SHA-256(salt + password), соль на профиль. Задачи в
  SQLite изолированы по `owner_id` — всё API получает id профиля;
  при входе App шлёт `session:owner` (main перенастраивает наблюдатель
  дедлайнов) и загружает задачи профиля. Выход — сброс стор без
  загрузки. Онбординг персональный: `tm:onboarded:<id>`.
- **Столбцы.** Динамические (`columns`, позиция, цвет, `isDone`).
  Удаление непустого столбца — с транзакционным переносом задач;
  done и последний столбцы защищены. DnD: drop в столбец =
  оптимистичная смена `columnId` с откатом при ошибке IPC.
- **Архив.** Задачи в столбце с `isDone` архивируются массово (все
  или по тегу, регистронезависимо) либо поодиночно из деталей;
  `list()` не видит архив, `listArchived()` группируется по тегам
  (чистая `src/lib/archive.ts`); восстановление возвращает задачу
  в её столбец.
- **Markdown.** Описание рендерится react-markdown + remark-gfm
  (без rehype-raw — сырой HTML экранируется); в форме — табы
  «Редактор | Предпросмотр»; в карточке — сниппет через
  `markdownToPlain`. Внешние ссылки: `setWindowOpenHandler` +
  `will-navigate` → `shell.openExternal` (только http/https).
- **Создание/редактирование задачи.** Форма валидируется на клиенте
  (`validateTaskForm`), затем данные уходят в main, где происходит
  строгая проверка (`assertTaskInput`, включая `columnId`) перед
  записью в SQLite. Ошибка main показывается в форме как общая.
- **Уведомления.** main каждую минуту перечитывает настройки и
  незакрытые задачи с дедлайном ТЕКУЩЕГО владельца (не в isDone-столбце,
  не архивные); уведомление один раз на задачу, память сбрасывается
  при изменении/архивации задачи и при `deleteAll`.
- **Тема и язык.** `data-theme` на `<html>` (system слушает
  `prefers-color-scheme`); язык — `settings.language` (ru/en),
  210 ключей в `src/lib/i18n.ts`, хук `useTranslation` для
  компонентов, `getCurrentLanguage()` для сторов; `document.lang`
  синхронизируется; Intl-локали `ru-RU`/`en-US`.
- **Настройки.** Модал (шестерёнка в title bar / Ctrl+, / меню):
  тема, язык, уведомления, порог, экспорт JSON профиля, опасная
  зона — `tasks:delete-all` (весь профиль, включая архив).

## Схема валидации (общая для слоёв)

```mermaid
flowchart TD
  Form["Форма (renderer)<br/>validateTaskForm — подсветка полей"] -->|"TaskInput"| API["Граница API<br/>assertTaskInput (renderer-фолбэк и main)"]
  API -->|"ok"| DB[("SQLite")]
  API -->|"Error с текстом на русском"| Form
```

## Места, которые важно знать при доработках

- Контракт IPC-каналов: `electron/preload.ts` ↔ `electron/ipc/*.ts` — менять
  синхронно во всех трёх реализациях: types/index.ts, preload, database.ts
  и localStorage-адаптер.
- Список каналов: `tasks:list|create|update|delete|list-archived|archive|
  archive-done|archive-done-in-column|restore|delete-all`, `columns:list|
  create|rename|delete|reorder|set-color`, `tags:colors|set-color`,
  `settings:get-all|set`, `session:owner`; события: `window:state`,
  `menu:action`.
- Чистые модули (без electron/DOM): `electron/ipc/repositories.ts`,
  `src/lib/validation.ts`, `src/lib/filters.ts`, `src/lib/archive.ts`,
  `src/lib/markdown.ts`, `src/lib/auth.ts`, `src/lib/i18n.ts`,
  `src/lib/columns.ts` (порядок столбцов), `src/lib/tags.ts` (цвета
  тегов) — расширение логики лучше начинать здесь, оно автоматически
  попадёт под тесты.
- Server-side сообщения (валидация, репозитории) — на русском; UI-строки —
  только через словарь i18n (паритет ru/en проверяется тестом).
- Видимость FAB — единая функция `src/lib/fab.ts` (потребители: App.tsx,
  Toast.tsx).

## CI/CD (`.github/workflows/build.yml`)

```mermaid
flowchart LR
    Q["quality: lint → typecheck → audit → unit+regression → fuzz (make-таргеты)"] --> B["build<br/>Vite + esbuild<br/>артефакт app-dist"]
    I["integration<br/>better-sqlite3 под Node"] --> B
    B --> E["e2e<br/>Electron в xvfb<br/>(Playwright)"]
    E --> P["package — только теги v*.*.*<br/>matrix: Linux / Windows / macOS"]
    P --> R["release<br/>черновик GitHub Release<br/>со всеми установщиками"]
```

Порядок шагов quality (Based v1.1.4, единые make-таргеты):
`install → lint → audit → test → fuzz-ci → build`; ночной глубокий
фаззинг — `.github/workflows/fuzz-nightly.yml` (1000 итераций, seed
1337, cron 03:20 UTC + ручной запуск).

Ключевые решения пайплайна:

- **Два ABI нативного модуля.** better-sqlite3 пересобирается под нужный
  рантайм: `npm rebuild better-sqlite3` (Node, integration) или
  `npx electron-builder install-app-deps` (Electron, e2e/упаковка). Там,
  где Electron не запускается (quality/build), установка идёт с
  `--ignore-scripts` — без скачивания бинарника (~100 МБ) и лишних сборок.
- **Headless-e2e.** При `CI=true` main-процесс вызывает
  `app.disableHardwareAcceleration()`, спека добавляет флаги
  `--no-sandbox --disable-gpu --disable-dev-shm-usage`; рендеринг —
  в виртуальном дисплее xvfb (1280x1024). Локальный запуск не меняется.
- **Аудит и фаззинг в quality.** `make audit` гейтит производственное
  дерево зависимостей (0 уязвимостей; полное обоснование — ADR-006,
  ERR-018); `make fuzz-ci` — 100 итераций property-тестов (seed 42,
  time-box 30 с/таргет), контрпримеры — tests/regression/ (ERR-017).
- **Воспроизводимость и скорость.** `package-lock.json` закоммичен;
  node_modules / Electron / electron-builder кэшируются по его хэшу;
  concurrency-группа отменяет устаревшие прогоны; у каждого job — таймаут.
- **Упаковка только по тегам.** `git tag v1.1.0 && git push --tags`
  запускает матрицу: Linux → AppImage, Windows → NSIS .exe, macOS → .dmg
  (без подписи: `CSC_IDENTITY_AUTO_DISCOVERY=false`); job release собирает
  черновик GitHub Release — публикация вручную после проверки.


## Аудит Based v1.1.5 (v1.14.0, 2026-12-08)

Проверка проекта по новой версии скилла (три субагента):
security-check (0 Crit/High; SEC-002/004/006/007/008 исправлены,
SEC-001/003/005 — принятые риски с ADR-003-дополнением),
perfomance-review (Intl-кэш + memo карточек: ре-рендер доски ~26 мс
→ 0.37 мс @500 задач, замеры в testlog), app-default-components +
ui-design (селектор шрифта через --font-sans, pre-paint тема через
tm:theme-cache + public/theme-bootstrap.js, About/сброс/фокус-трап,
--danger-contrast, lib/palettes.ts). Чек-лист скиллов — handoff.md.
