# MANIFEST — Task Manager (v1.42.0)

> Назначение: таблица «файл / папка → назначение → этап» для проверки полноты
> поставки за 10 секунд (методология Based v1.1.5, Этап 7). Столбец «Этап» —
> этап методологии, на котором артефакт появляется. Существование каждого пути
> проверено `ls` по факту (2026-12-02, актуализация 2026-12-24: v1.26.5
> добавил tests/e2e/verify-closing-race.mjs — регрессионная проверка ERR-027;
> v1.30.2 — правки только существующих файлов: SettingsModal/icons/i18n/
> global.css/appInfo — кнопка GitHub в «О приложении»; актуализация 2026-12-30:
> v1.30.3 — tests/unit/windowBlurResize.spec.ts, тесты синхронизации размытия
> при live-resize (ERR-031); удалён непрошеный src/pages/SettingsPage.tsx —
> левый артефакт вне поставки, ломавший typecheck; v1.31.1 — правки
> только существующих файлов: TaskFormModal/i18n/global.css — кнопка
> копирования описания; новый e2e-тест в tests/e2e/app.spec.ts;
> v1.32.0 — окно редактора тем 80% с предпросмотром: правки только
> существующих файлов — CustomThemeEditorModal.tsx (раскладка
> половин + сцена), i18n.ts (ключ предпросмотра), global.css
> (.ct-editor-modal/.ctp-*), app.spec.ts и verify-sidebar-theme.mjs
> (проверки раскладки); актуализация 2027-01-01: v1.32.1 — кнопка
> копирования описания в окне «Детали задачи», правки только
> существующих файлов — TaskDetailModal.tsx/i18n.ts (ключ
> detail.copyDescription), tests/unit/i18n.spec.ts (requiredKeys),
> app.spec.ts (новый e2e-тест) и verify-copy-button.mjs (секция
> v1.32.1; ERR-032 — допуск зазора); v1.33.0 — контекстные меню
> по правой кнопке (полный набор): НОВЫЕ файлы —
> src/components/ContextMenu.tsx (портал-примитив + ContextMenuItems),
> src/store/contextMenuStore.ts, src/lib/contextMenu.ts
> (placeContextMenu), electron/ipc/contextMenu.ts (нативное меню
> полей ввода), tests/unit/contextMenu.spec.ts,
> tests/fuzz/contextMenu.fuzz.spec.ts (ERR-033),
> tests/e2e/verify-context-menu.mjs; правки существующих —
> TaskCard/TaskColumn (извлечение ColumnMenuBody)/AppSidebar/
> KanbanBoard/App/i18n/global.css/main.ts (подключение),
> tests/fuzz/tags.fuzz.spec.ts (ERR-034), app.spec.ts (новый
> e2e-тест; ERR-035 — грейс на скролл в ContextMenu.tsx);
> v1.33.1 — фикс центровки крестика закрытия модалов (ERR-036):
> правки только существующих файлов — global.css (button
> { padding: 0 } в ресете), app.spec.ts (новый e2e-тест
> центровки), новый tests/e2e/verify-close-cross.mjs;
> v1.34.0 — черновик незакрытой формы создания задачи:
> НОВЫЕ файлы — src/lib/draftTask.ts (чистая сборка значений),
> tests/unit/draftTask.spec.ts, tests/fuzz/draftTask.fuzz.spec.ts,
> tests/e2e/verify-draft-autosave.mjs; правки существующих —
> TaskFormModal.tsx (registerDiscard + discardForm + useCallback
> у syncAttachments), i18n.ts (draft.*/toast.draft*),
> i18n.spec.ts (requiredKeys), app.spec.ts (новый e2e-тест);
> v1.35.0 — защита правок редактирования (диалог «Несохранённые
> изменения»): НОВЫЙ tests/e2e/verify-edit-guard.mjs; правки
> существующих — draftTask.ts (hasUnsavedEdits),
> TaskFormModal.tsx (persistForm + confirmDiscard), i18n.ts
> (editGuard.*), draftTask.spec/draftTask.fuzz/i18n.spec,
> app.spec.ts (новый e2e-тест); v1.36.0 — код-блоки Markdown:
> НОВЫЕ файлы — src/lib/clipboard.ts (общий хелпер буфера),
> tests/unit/markdownCodeBlock.spec.ts,
> tests/e2e/verify-code-blocks.mjs; правки существующих —
> Markdown.tsx (CodeBlock: шапка с языком и копированием,
> чистые хелперы), TaskFormModal.tsx (Tab в поле описания),
> global.css (.markdown__codeblock-*), i18n.ts
> (markdown.*/toast.code*), markdown.fuzz (+2 свойства),
> app.spec.ts (новый e2e-тест); актуализация 2027-01-01 (v1.37.0):
> корзина удалённых задач/досок/папок со сроком хранения —
> НОВЫЕ файлы — src/lib/trash.ts (чистая логика: окна сроков,
> остаток дней, суффикс имён), src/store/trashStore.ts,
> src/components/TrashModal.tsx (окно корзины),
> tests/unit/trash.spec.ts, tests/fuzz/trash.fuzz.spec.ts,
> tests/e2e/verify-trash.mjs; правки существующих —
> types/index.ts (TrashRetention/TrashEntry, deletedAt, trash в
> TaskApi), electron/ipc/repositories.ts (deleted_at + индексы +
> фильтры живых списков, TrashRepository, purgeTrashForAllOwners,
> getFirstBoard только живые), database.ts (trash:* каналы,
> retention-aware удаления, purgeTrashAtStartup), settings.ts
> (чистка при 'off'), main.ts (стартовая чистка), preload.ts
> (мост trash + типизация контрактом TaskApi — ERR-038),
> localStorageApi.ts (зеркало корзины), uiStore/sessionStore/
> tasksStore/boardsStore/settingsStore, AppSidebar (кнопка с
> бейджем), SettingsModal (вкладка «Данные»), ConfirmDialog/
> BoardDeleteConfirm/ArchiveModal (честные тексты/тосты),
> App.tsx, global.css (.trash__kind/.trash__days), i18n.ts
> (RU/EN), i18n.spec/localStorageApi.spec/repositories.spec
> (полные сравнения настроек + корзина), app.spec.ts (+2 e2e);
> актуализация 2027-01-02 (v1.38.0): контекстное меню правки при
> работе с текстом — правки только существующих файлов:
> src/lib/contextMenu.ts (чистое ядро shouldPreferTextMenu +
> DOM-клей textMenuProbe/prefersTextMenu), ContextMenu.tsx
> (ловец подавления пропускает клики по выделению), TaskCard/
> TaskColumn/KanbanBoard/AppSidebar (тематические обработчики
> уступают выделению), electron/ipc/contextMenu.ts
> (buildTextMenuTemplate + ветка selectionText),
> tests/unit/contextMenu.spec.ts (+9),
> tests/fuzz/contextMenu.fuzz.spec.ts (+3), tests/e2e/app.spec.ts
> (+1 e2e с инспекцией шаблонов в main-процессе); НОВЫЙ файл —
> tests/e2e/verify-text-menu.mjs (12 пунктов).
> Актуализация 2027-01-02: v1.39.0 — окно просмотра файлов
> (вложения: картинки/текст/pdf/видео; правка текста с сохранением;
> карточки-плееры YouTube/прямых ссылок; локальные пути в описании):
> НОВЫЕ файлы — src/lib/fileKinds.ts, src/lib/localFiles.ts,
> src/lib/videoLinks.ts, src/lib/imageViewer.ts, src/store/viewerStore.ts,
> src/components/viewer/ (ViewerModal, ImageViewer, TextViewer,
> MediaViewer, VideoCard), electron/ipc/files.ts,
> tests/unit/fileViewers.spec.ts, tests/unit/videoLinks.spec.ts,
> tests/fuzz/viewers.fuzz.spec.ts, tests/e2e/verify-file-viewers.mjs;
> правки существующих — Markdown (MediaTaskContext, VideoCard,
> localfile-ссылки), TaskDetailModal, AttachmentsField, Modal
> (Esc только верхней модалки, ERR-041), App, icons, i18n,
> global.css, index.html (CSP), electron main/windows/preload/
> database/repositories, localStorageApi, sessionStore,
> app.spec.ts (+e2e), integration-спека (+2 updateData).
> Актуализация 2027-01-02 (v1.40.0): «настоящая» встроенная тёмная
> тема — правки только существующих файлов: global.css (блок
> [data-theme='dark'] — нейтральная палитра + новый слотный блок
> [data-theme='dark']:not([data-profile])), src/lib/palettes.ts
> (BASE_DARK_CLONE_COLORS + baseThemeCloneExtras), src/lib/appPalette.ts
> (DEFAULT_APP_PALETTE/BASE_PALETTES), SettingsModal.tsx (перенос
> эффекта 60% в клон), app.spec.ts (+e2e); НОВЫЕ файлы —
> tests/unit/builtInDarkTheme.spec.ts (контракт: CSS-литералы =
> customThemeCssVars), tests/e2e/verify-dark-theme.mjs (11 пунктов).
> Актуализация 2027-01-02 (v1.41.0): подложка модалок — правки
> только существующих файлов: src/lib/theme.ts (режимная формула
> overlay: тёмная база — чёрная вуаль, ERR-043), global.css
> (--overlay литерал тёмной темы + блюр подложки 2px→4px),
> tests/unit/customTheme.spec.ts (+1 направление вуали),
> tests/unit/builtInDarkTheme.spec.ts, tests/e2e/app.spec.ts и
> tests/e2e/verify-dark-theme.mjs (обновлены ожидания); НОВЫЙ файл —
> tests/e2e/verify-modal-backdrop.mjs (8 пунктов с пиксельными
> Актуализация 2027-01-02 (v1.42.0): столбцы в разрезе досок —
> правки существующих файлов: electron/ipc/repositories.ts (columns.board_id,
> миграция migrateColumnsPerBoard с ERR-044, seedBoardColumns, изоляция
> ColumnRepository, assertColumnOnBoard, чистка столбцов при удалении
> досок), electron/ipc/database.ts (payload boardId), electron/ipc/export.ts
> (ColumnRepository.get), electron/preload.ts, src/types/index.ts (контракт
> columns), src/lib/localStorageApi.ts (карта tm:columns-by-board + миграция),
> src/store/columnsStore.ts (boardId), src/App.tsx (эффект на activeBoardId),
> src/components/TaskFormModal.tsx (первый столбец доски), тесты
> unit/integration/e2e (локаторы по заголовкам); НОВЫЙ файл —
> tests/e2e/verify-board-columns.mjs (11 пунктов).
> пробами: тёмная/светлая/реконструкция темы пользователя).

> **Чек-лист использования скиллов (Based v1.1.5, гейт 7.5):** заполнен в
> `handoff.md`, раздел «Использованные скиллы» — 5/5 применены
> (`ui-design`, `security-check.md`, `perfomance-review.md`, `AppBuilder`,
> `app-default-components`).

| Файл / папка | Назначение | Этап |
|---|---|---|
| `.github/workflows/build.yml` | CI: 6 джоб (quality → integration → build → e2e → package → release); порядок шагов — install → lint → audit → test → fuzz-ci → build; триггеры: push/PR в main, теги `v*.*.*`, ручной запуск с чекбоксом «Собрать установщики» | 3 |
| `.github/workflows/fuzz-nightly.yml` | Ночной глубокий фаззинг: 1000 итераций/свойство, cron 03:20 UTC + `workflow_dispatch` — **создан ✓** (условная строка v1.1.4) | 3, 6 |
| `.nvmrc` | Версия рантайма: Node 20 (engines: >= 20.19) | 1 |
| `package.json` | Манифест зависимостей и npm-скриптов (дубликат Makefile-команд для Windows); конфиг electron-builder; зависимости + koffi (FFI для DWM-размытия v1.29.0 — бинарные пакеты @koromix/koffi-*, без node-gyp; asarUnpack) | 1 |
| `package-lock.json` | Lock-файл: точные версии, кэш и аудит в CI | 1 |
| `Makefile` | Единая точка входа: CI-таргеты `install / lint / audit / test / fuzz-ci / build`, локальные `dev / fuzz / clean`, дополнительные `typecheck / test-integration / test-e2e / test-coverage / dist / format` | 1 |
| `.env.example` | Переменные окружения (единственная — `VITE_DEV_SERVER_URL`, опциональна) | 1 |
| `.gitignore` | Исключения: node_modules, dist, dist-electron, release, .env, логи, отчёты тестов | 1 |
| `.eslintrc.cjs` | Конфиг ESLint (ts/tsx, предупреждения = ошибки) | 1 |
| `.prettierrc` | Конфиг Prettier | 1 |
| `vite.config.ts` | Сборка renderer (Vite; define `__APP_VERSION__` из package.json) | 1 |
| `public/theme-bootstrap.js` | Тема/шрифт до первого пейнта: слепок `tm:theme-cache` применяется до CSS-бандла (ERR-021) | 1 |
| `public/splash.html` | Статическая страница заставки: пульсирующий градиентный логотип (чистый CSS, без ассетов); в dev отдаётся Vite как /splash.html, в проде копируется в dist/ и грузится loadFile (v1.17.0) | 1 |
| `src/lib/palettes.ts` | Единый источник палитр-превью (профили + подсказки редактора тем) | 1 |
| `src/lib/appInfo.ts` | Версия/лицензия/автор из сборки + диагностика для баг-репорта; APP_REPOSITORY — URL GitHub для кнопки в «О приложении» (v1.30.2) | 1 |
| `src/lib/boardsTree.ts` | Функции дерева папок сайдбара v1.26.2: путь папки («Работа / Проекты») и проверка вложенности (запрет циклов при переносе) | 1 |
| `vitest.config.ts` | Unit/integration/regression-прогоны Vitest; порог покрытия 80% (ADR-005) | 1, 5 |
| `vitest.fuzz.config.ts` | Фаззинг-прогоны (fast-check; 100/1000 итераций, seed 42/1337) | 6 |
| `playwright.config.ts` | E2E-конфиг Playwright (Electron) | 5 |
| `tsconfig.json`, `tsconfig.electron.json` | TypeScript: renderer и electron-код | 1 |
| `electron/native/haze-blur/` | Vendored npm-пакет скруглённого размытия (MIT, haze 0.4.0): index.js/index.d.ts + bin/x64/haze.dll — file:-зависимость, koffi FFI; asarUnpack для DLL (v1.30.0, ERR-029) | 4 |
| `electron/` | Main-процесс: `main.ts`, `preload.ts` (contextBridge, sandbox), `ipc/` (database, settings, repositories, notifications, menu, windows, windowBlur — размытие за окном с формой compat/rounded и журналом bg-blur.log, v1.29.0–v1.30.1; contextMenu — нативное меню правки полей ввода RU/EN, v1.33.0; files — чтение локальных файлов для окна просмотра: белый список видов, лимиты 8/32/64 МБ, v1.39.0) | 1–5 |
| `electron/ipc/files.ts` | IPC files:read v1.39.0: resolveLocalFilePath → политика (белый список видов, лимиты 8/32/64 МБ) → stat/размер → readFile → dataUrl+bytes; русские ошибки («не найден», «не файл», «больше N МБ») | 1, 5 |
| `src/` | Renderer (React 18): `components/` (включая AppSidebar — v1.22.0), `store/` (Zustand), `lib/` (чистая логика), `pages/`, `hooks/` (useHotkeys, usePopoverFlip, useTheme, useClosing — v1.21.0, useDeadlineToast — v1.22.0, useWindowShape — v1.23.0), `styles/global.css`, `types/`, `assets/fonts/` (43 woff2: Roboto/Inter/JetBrains Mono/Monaspace Neon v1.21.0 + OpenMono/Product Sans/IBM Plex Sans Variable/YouTube Marquee v1.27.0), `App.tsx`, `main.tsx` | 1–5 |
| `index.html` | Точка входа renderer для Vite | 1 |
| `tests/unit/` | Unit-тесты: 24 файла (последний прогон v1.42.0: unit+регрессия 599/599 — столбцы localStorage-фолбэка в разрезе досок: изоляция, cross-board запреты, миграция общего ключа, v1.42.0) | 5 |
| `tests/integration/` | Integration-тесты SQLite-репозиториев: 130 тестов (in-memory, ABI Node; v1.37.0 — +16 сценариев TrashRepository: каскады, восстановление, чистка по сроку, изоляция, миграция) | 5 |
| `tests/e2e/` | E2E-сценарии Playwright: 31 тест (Xvfb + CI=true; v1.42.0 — столбцы в разрезе досок: свой набор, изоляция кастомного столбца и задач) + `verify-*.mjs` живые проверки (…, board-columns — v1.42.0: 11 пунктов — uuid-наборы/изоляция/перенос/чистка/персистентность; modal-backdrop — v1.41.0: 8) | 5 |
| `tests/fuzz/` | Property-тесты fast-check: 74 свойства (…, viewers — политика чтения⇔видимость, round-trip пути, идемпотентность линкфикации, зум/поворот/fit, v1.39.0) + `fuzz.setup.ts` | 6 |
| `tests/regression/` | Контрпримеры фаззинга: `tags-prototype-key.spec.ts` (3 теста, ERR-017) | 6 |
| `fixtures/` | Тестовые данные и seed (`.gitkeep`; наполняется по мере необходимости) | 1–6 |
| `figma/` | Кит переноса дизайна: `design-tokens.json` (Tokens Studio, light/dark/core + 5 профилей), `plugin/` (manifest.json + code.js — генератор 13 экранов v1.22.0), `export/` (скриптовый конвейер регенерации `.fig`: мок Figma API + движок auto-layout + Kiwi-сериализация, см. figma/export/README.md), `README.md` (инструкция переноса) | 4 |
| `user-flow.html` | Блок-схема user flow, 10 сценариев (HTML + CSS, адаптив, accessibility-расшифровка) | 4 |
| `user-flow.drawio` | Та же схема в формате draw.io / diagrams.net (обновлена до v1.21.0: узел «Свои темы» в настройках) | 4 |
| `task manager.fig` | Бинарный экспорт макета Figma v1.22.0: 13 экранов (темы, профили, сайдбар, пикеры, настройки, редактор темы, полноэкранный, онбординг, UI-кит), 2 675 узлов; регенерируется `npm run build` в `figma/export/` или реэкспортом из Figma Desktop | 4 |
| `context/` | Журналы и архитектура поставки: `devlog.md` (версии 0.1.0 → 1.23.1), `context.md` (Mermaid-архитектура, места доработок), `dialog.md` (append-only аудит), `errors.md` (ERR-001…ERR-018), `testlog.md` (прогоны), `architecture-decisions.md` (ADR-001…ADR-009), `handoff.md` (передача проекта) | 1–7 |
| `readme.md` | Описание, быстрый старт, команды, нюанс двойного ABI, CI/CD, структура | 4 |
| `readme-users.md` | Руководство для конечных пользователей (v1.26.3): возможности, установка из исходников, первые шаги, горячие клавиши, данные и FAQ; без команд разработки | 4 |
| `docs/screenshots/` | Скриншоты живого приложения для `readme-users.md` (v1.26.3, 6 файлов): герой-доска «Розовое золото», окно задачи, редактор тем, сетка профилей, тёмная «Океан», иконка; сняты Playwright+Xvfb, пост-обработка скруглением и градиентными подложками | 4 |
| `scripts/make-readme-shots.py` | Пост-обработка сырых скриншотов в showcase-карточки (Pillow): радиус 28px, тень, градиентные подложки | 4 |
| `tests/e2e/readme-shots.mjs` | Сценарий снятия скриншотов: запуск собранного приложения, демо-профиль, наполнение через `window.taskApi`, смена тем | 4 |
| `tests/e2e/verify-closing-race.mjs` | Регрессионная проверка ERR-027 (v1.26.5): синтетический клик клона темы посреди exit-фазы закрытия модалки — имя нового диалога «(копия 2)», не от переиспользованного инстанса | 5 |
| `tests/e2e/verify-code-blocks.mjs` | Живая проверка код-блоков v1.36.0 (13 пунктов): шапка с меткой языка и кнопкой копирования, посимвольная сверка буфера, смена иконки, пустой блок disabled, инлайн-код без шапки, Tab/Shift+Tab в редакторе | 5 |
| `src/lib/trash.ts` | Чистая логика корзины v1.37.0: окна хранения (trashRetentionMs), моменты чистки (trashExpiry), остаток дней (trashDaysLeft, ceil), суффикс имён при восстановлении (uniqueRestoredName), плюрализация «дней» — unit + fuzz | 1, 5 |
| `src/lib/fileKinds.ts` | Чистая классификация файлов для просмотра v1.39.0: по имени и MIME — image/video/audio/pdf/text/other (MIME первичен, расширение — фолбэк для локальных путей и octet-stream); fileExtension/baseName | 1, 5 |
| `src/lib/localFiles.ts` | Чистое ядро локальных путей v1.39.0: resolveLocalFilePath (Windows/UNC/Unix/~/file:///localfile:), политика чтения (вид + лимиты 8/32/64 МБ + MIME по расширению), linkifyLocalPaths для рендера (граница слева против разрыва URL — ERR-039/040; фенсы, инлайн-код и ссылки не трогаются, идемпотентно) | 1, 5 |
| `src/lib/videoLinks.ts` | Чистое ядро видеоссылок v1.39.0: parseYouTubeId (watch?v=, youtu.be, shorts, embed, live, music.), isHttpVideoUrl (прямые mp4/webm/…), embed/thumb URL — unit + fuzz | 1, 5 |
| `src/lib/imageViewer.ts` | Чистая геометрия лайтбокса v1.39.0: мультипликативный зум ×1.25 (симметричен вокруг 100% — асимметрия первого дизайна поймана e2e), поворот кратно 90°, fitScale «вписать в окно», размеры при повороте | 1, 5 |
| `src/store/trashStore.ts` | Стор корзины (Zustand, v1.37.0): список владельца, refresh() для бейджа сайдбара (зовут tasksStore/boardsStore после удалений), restore/purge/empty с тостами | 5 |
| `src/store/viewerStore.ts` | Стор окна просмотра (Zustand, v1.39.0): ViewerTarget (вложение по kind+id, локальный путь, video-url, youtube), attachmentRevision для перечитывания списка вложений после сохранения текста, reset при выходе из профиля | 5 |
| `src/components/TrashModal.tsx` | Окно корзины v1.37.0: видовой чип, дата, «осталось: N дн.», восстановить/удалить навсегда/очистить корзину с вложенными подтверждениями (паттерн архива) | 5 |
| `src/components/viewer/ViewerModal.tsx` | Окно просмотра v1.39.0: грузит данные по адресу (вложения из БД, локальные через files:read), раскладывает на просмотрщики; UTF-8 strict с lossy-фолбэком; ошибки канала — человеческим текстом без префикса IPC | 5 |
| `src/components/viewer/ImageViewer.tsx` | Лайтбокс v1.39.0: зум кнопками/колесом/клавишами, поворот, «вписать», листание всех картинок задачи (←/→, счётчик «N / M») | 5 |
| `src/components/viewer/TextViewer.tsx` | Текстовый просмотр v1.39.0: правка с Tab, счётчик символов, предпросмотр markdown, «Сохранить» = attachments.updateData; локальные файлы — только чтение | 5 |
| `src/components/viewer/MediaViewer.tsx` | Плееры v1.39.0: <video>/<audio> для вложений и прямых ссылок, YouTube iframe (embed), pdf через встроенный просмотрщик Chromium | 5 |
| `src/components/viewer/VideoCard.tsx` | Карточка-плеер в описании v1.39.0: YouTube и прямые медиа-ссылки — превью i.ytimg.com с фолбэком, кнопка воспроизведения, клик открывает окно просмотра | 5 |
| `tests/e2e/verify-trash.mjs` | Живая проверка корзины v1.37.0 (18 пунктов): честный диалог и тост, бейдж, «удалить навсегда», поддерево папки и восстановление, «очистить корзину», вкладка «Данные» и режим «безвозвратно» | 5 |
| `tests/e2e/verify-text-menu.mjs` | Живая проверка меню правки текста v1.38.0 (12 пунктов): подмена Menu.buildFromTemplate в main-процессе — шаблоны полей ввода, выделение на карточке/в деталях/в Markdown, тематические меню без побочных нативных, языки EN/RU | 5 |
| `tests/e2e/verify-dark-theme.mjs` | Живая проверка тёмной темы v1.40.0 (11 пунктов): палитра на <html> (15 переменных), полупрозрачный столбец 60%, окно создания #191919, primary-кнопка монохром, лес/океан без протечек слотов, клон «Стандарта» с эффектом 60% (ERR-042) | 5 |
| `tests/e2e/verify-modal-backdrop.mjs` | Живая проверка подложки модалок v1.41.0 (8 пунктов, ПИКСЕЛЬНЫЕ пробы): тёмная — чёрная вуаль rgba(0,0,0,0.45) + блюр 4px + фон за окном rgb(17,17,17) (было rgb(133–140) на скриншоте задачи); светлая — прежняя чернильная; реконструкция темы пользователя (customThemes.save → reload → активация) — вуаль чёрная (ERR-043) | 5 |
| `tests/e2e/verify-board-columns.mjs` | Живая проверка столбцов досок v1.42.0 (11 пунктов): дефолтная тройка с uuid, свой набор новой доски без пересечений, столбец/задача одной доски невидимы на другой, одинаковые названия на разных досках, reorder без протечек, перенос при удалении внутри доски, чистка столбцов при удалении доски, персистентность | 5 |
| `tests/e2e/verify-file-viewers.mjs` | Живая проверка просмотра файлов v1.39.0 (22 пункта): txt правка/сохранение/переоткрытие/Esc-стек, md-предпросмотр, лайтбокс (зум/колесо/поворот/листание/счётчик), видео-вложение, YouTube карточка→iframe, mp4→video, локальный путь read-only, несуществующий путь, zip некликабелен | 5 |
| `tests/e2e/verify-edit-guard.mjs` | Живая проверка защиты правок v1.35.0 (13 пунктов): диалог «Несохранённые изменения» при Esc/оверлее/крестике, три кнопки диалога, Esc-в-диалоге, без правок — сразу, «Отмена», регресс черновика создания | 5 |
| `tests/e2e/verify-draft-autosave.mjs` | Живая проверка черновика v1.34.0 (11 пунктов): Esc/оверлей/крестик сохраняют черновик с тегом «черновик», «Отмена» и пустые формы — нет, дедуп тега case-insensitive, fallback-название, перелив вложением | 5 |
| `tests/e2e/verify-close-cross.mjs` | Живая проверка центровки иконок квадратных кнопок v1.33.1 (ERR-036, 7 пунктов): крестик закрытия модалов (dx=dy=6.00, SVG-природа, padding 0), грип столбца, меню «⋮», шестерёнка сайдбара, GitHub-кнопка | 5 |
| `tests/e2e/verify-context-menu.mjs` | Живая проверка контекстных меню v1.33.0 (21 пункт): геометрия у курсора, составы меню карточки/столбца/доски/фона, пикер «Свой цвет» внутри меню, прижатие к краю в минимальном окне, подавление системного меню, поле ввода | 5 |
| `tests/e2e/verify-bg-effects.mjs` | Живая проверка эффектов фона приложения (v1.28.0): слайдеры вкладки «Фон», живой предпросмотр (--bg-surface/--bg-blur/backdrop-filter .app-shell), сохранение+активация, переоткрытие редактора; v1.30.1 — проводка настройки blurShape и тихий IPC на не-Win10; v1.30.3 — burst-ресайзы setBounds из главного процесса: окно живо, эффекты/IPC не сброшены | 5 |
| `CHANGELOG.md` | История релизов 1.0.0 → 1.30.3 (Keep a Changelog 1.1.0) | 1, 4 |
| `MANIFEST.md` | Полнота поставки (этот файл) | 7 |
| `LICENSE` | Лицензия MIT | 1 |
| `CONTRIBUTING.md` | Правила контрибьюции | 1 |

## Условные строки (не создаются)

| Файл / папка | Статус |
|---|---|
| `api.md` | не создаётся: REST-бэкенда нет (IPC-мост `TaskApi` описан в `context.md`) |
| `scripts/` | создан v1.26.3: единственный файл `make-readme-shots.py` — пост-обработка скриншотов (Pillow), не build-команда; Windows-совместимость build-команд по-прежнему npm-скриптами (ADR-004 не затронут) |
| `.husky/` / pre-commit | не создаётся: поставка — ZIP без `.git`, hooks отложены до git init (ADR-008) |
| `docs/design-tokens.md` | Дизайн-токены: типографика, сетка отступов 2px, радиусы, профили обводок, тени, маппинг «старое → новое» (создан при токенизации v1.7.0) | ui-design |

## Проверка полноты (10 секунд)

В корне проекта выполнить (пустой вывод = поставка полна):

```bash
for p in .github/workflows/build.yml .github/workflows/fuzz-nightly.yml \
  .nvmrc package.json package-lock.json Makefile .env.example .gitignore \
  .eslintrc.cjs .prettierrc vite.config.ts vitest.config.ts vitest.fuzz.config.ts \
  playwright.config.ts tsconfig.json tsconfig.electron.json index.html \
  electron src tests figma fixtures user-flow.html user-flow.drawio \
  "task manager.fig" context readme.md readme-users.md \
  CHANGELOG.md MANIFEST.md LICENSE \
  CONTRIBUTING.md docs/screenshots scripts/make-readme-shots.py \
  tests/e2e/readme-shots.mjs tests/e2e/verify-closing-race.mjs \
  tests/e2e/verify-fonts.mjs tests/e2e/verify-bg-effects.mjs; do [ -e "$p" ] || echo "ОТСУТСТВУЕТ: $p"; done
```

**Счётчик:** 47 путей в таблице существуют (проверено `ls`, 2026-12-02, перепроверено 2026-12-14: v1.26.3 добавил readme-users.md, docs/screenshots/, scripts/make-readme-shots.py, tests/e2e/readme-shots.mjs; v1.26.5 — tests/e2e/verify-closing-race.mjs, регрессионная проверка ERR-027; v1.27.0 — tests/e2e/verify-fonts.mjs, живая проверка шрифтового реестра; v1.28.0 — tests/e2e/verify-bg-effects.mjs, живая проверка эффектов фона приложения);
из условных строк не созданы 2 (api.md, .husky/); scripts/ (v1.26.3) и docs/design-tokens.md реализованы.
Внутренности папок: `ls electron src tests figma` — файлы соответствуют колонке
«Назначение» (актуализация 2027-01-02, v1.39.0: electron — 14 .ts (ipc: 12) + native/haze-blur — 6 файлов vendored-библиотеки; src — 134, из них 43 woff2 в assets/fonts; tests — 54; figma — 14; fixtures — `.gitkeep`).
Генерируемые каталоги `node_modules/`, `dist/`, `dist-electron/`, `coverage/`
(и `release/` после `make dist`) в поставку не входят — исключены `.gitignore`.
