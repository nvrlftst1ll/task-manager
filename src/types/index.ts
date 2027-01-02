// ============================================================
// [START: Общие типы приложения]
// Файл используется и renderer-процессом (src/**), и main-процессом
// (electron/**), и preload. Поэтому он не должен импортировать
// ничего платформо-зависимого.
// ============================================================

/** Цвет столбца канбан-доски (маркер и полоска в заголовке). */
export type ColumnColor = 'emerald' | 'amber' | 'rose' | 'teal' | 'slate';

/**
 * Цвет тега. Шире столбцовой палитры: все ColumnColor плюс три
 * тёплых/нейтральных расширения (синий и индиго в палитре проекта
 * запрещены). Раскладка чипа тега: точка + подложка + текст.
 */
export type TagColor = ColumnColor | 'orange' | 'purple' | 'pink';

/** Кастомный hex-цвет столбца/тега: `#rrggbb` (нормализуется при записи). */
export type HexColor = `#${string}`;

/** Значение цвета столбца: именованный пресет или кастомный hex. */
export type ColumnColorValue = ColumnColor | HexColor;

/** Значение цвета тега: именованный пресет или кастомный hex. */
export type TagColorValue = TagColor | HexColor;

/** Приоритет задачи. */
export type Priority = 'low' | 'medium' | 'high';

/** Формат файла задачи в экспортном архиве (v1.25.0, диалог экспорта). */
export type ExportFormat = 'markdown' | 'json';

/** Режим темы оформления. */
export type ThemeMode = 'light' | 'dark' | 'system';

/**
 * Цветовой профиль: готовая палитра поверх базовой темы.
 * Профиль ≠ тема: 'default' следует настройке theme (light/dark/
 * system), 'graphite' закрепляет светлый режим (data-theme='light'),
 * 'forest'/'ocean' — тёмный (data-theme='dark'); 'glacier' (Ледник —
 * светлый Jira-подобный интерфейс по скриншоту-референсу: белый,
 * холодно-серый фон и синий акцент) и 'sandstone' (Песчаник — светлый
 * тёплый Linear-подобный интерфейс: кремово-серый фон, почти чёрный
 * акцент) закрепляют светлый режим; 'rosegold' (Розовое золото —
 * светлый тёплый интерфейс по теме, собранной пользователем в
 * редакторе: персиковый фон, стеклянные столбцы и градиентный
 * сайдбар) тоже закрепляет светлый; переопределение палитры
 * переменных — селектором [data-profile='...'] в global.css.
 */
export type ColorProfile =
  'default' | 'graphite' | 'forest' | 'ocean' | 'glacier' | 'sandstone' | 'rosegold';

/**
 * Цвета пользовательской темы: шесть обязательных поверхностей,
 * остальные переменные (границы, вторичный текст, акцент, оверлей)
 * вычисляются из них (см. customThemeCssVars в src/lib/theme.ts).
 * Все значения — канонические `#rrggbb` (нормализуются при записи).
 *
 * v1.22.0 — десять опциональных слотов «тонкой настройки»: их
 * отсутствие (undefined) означает «Авто» — слот выводится из
 * базовых шести (кнопки = карточки, окна = модалки, обводки =
 * производные границы). Темы, сохранённые до v1.22.0, открываются
 * со всеми слотами в «Авто» — вид неотличим от прежнего.
 * v1.24.0 — одиннадцатый слот sidebar (фон сайдбара, «Авто» =
 * цвет карточек); в редакторе живёт во вкладке «Сайдбар».
 */
export interface CustomThemeColors {
  /** Фон приложения (CSS-переменная --bg). */
  appBg: HexColor;
  /** Столбцы задач (--column-bg). */
  columns: HexColor;
  /** Карточки задач (--panel). */
  cards: HexColor;
  /** Цвет шрифта/текста (--text). */
  font: HexColor;
  /** Модальные окна (--modal-bg). */
  modals: HexColor;
  /** Списки/дропдауны (--list-bg). */
  lists: HexColor;
  /** Кнопки (--btn-bg); «Авто» — цвет карточек. */
  buttons?: HexColor;
  /** Окно деталей задачи (--task-detail-bg); «Авто» — цвет модалок. */
  taskDetail?: HexColor;
  /** Окно создания/правки карточки (--card-form-bg); «Авто» — модалки. */
  cardForm?: HexColor;
  /** Окно настроек (--settings-bg); «Авто» — модалки. */
  settingsWindow?: HexColor;
  /** Обводки модальных окон (--outline-window); «Авто» — производная граница. */
  windowOutline?: HexColor;
  /** Обводка столбцов (--outline-column); «Авто» — производная граница. */
  columnOutline?: HexColor;
  /** Обводка кнопок (--outline-btn); «Авто» — производная сильная граница. */
  buttonOutline?: HexColor;
  /** Обводка карточек (--outline-card); «Авто» — производная граница. */
  cardOutline?: HexColor;
  /** Тост уведомлений (--toast-bg); «Авто» — цвет модалок. */
  toast?: HexColor;
  /** Title bar (--titlebar-bg); «Авто» — прежняя производная фона. */
  titleBar?: HexColor;
  /** Фон сайдбара (--sidebar-bg); «Авто» — цвет карточек (v1.24.0). */
  sidebar?: HexColor;
}

/** Пользовательская тема оформления (создаётся в настройках). */
export interface CustomTheme {
  id: string;
  name: string;
  colors: CustomThemeColors;
  /**
   * Эффекты фона столбцов (v1.19.0): прозрачность и размытие.
   * Отсутствует у тем, созданных раньше, — непрозрачный столбец
   * без размытия (как в предыдущих версиях).
   */
  columnEffects?: ColumnBackgroundEffects;
  /** Градиент фона приложения вместо сплошного цвета (v1.19.0). */
  appBgGradient?: SurfaceGradient;
  /**
   * Эффекты фона приложения (v1.28.0): прозрачность и размытие —
   * «стеклянный» фон окна, как у столбцов/сайдбара. Прозрачность
   * раскрывает фон окна: на Windows 10 (прозрачное окно) сквозь
   * него виден рабочий стол. Отсутствует у тем, созданных раньше,
   * — непрозрачный фон без размытия.
   */
  appBgEffects?: SurfaceEffects;
  /** Градиент фона столбцов вместо сплошного цвета (v1.19.0). */
  columnGradient?: SurfaceGradient;
  /**
   * Эффекты фона сайдбара (v1.24.0): прозрачность и размытие —
   * «стеклянный» сайдбар, как у столбцов. Отсутствует у тем,
   * созданных раньше, — непрозрачный сайдбар без размытия.
   */
  sidebarEffects?: SurfaceEffects;
  /** Градиент фона сайдбара вместо сплошного цвета (v1.24.0). */
  sidebarGradient?: SurfaceGradient;
  createdAt: string;
}

/**
 * Эффекты фона поверхности (прозрачность + размытие): создают
 * «стеклянный» (glassmorphism) вид — сквозь полупрозрачный фон
 * под ним проступает размытый фон приложения. v1.24.0: тип
 * обобщён со столбцов на любые поверхности (сайдбар); прежнее
 * имя ColumnBackgroundEffects сохранено как синоним.
 */
export interface SurfaceEffects {
  /** Прозрачность фона поверхности, 0–100 (%): 100 — непрозрачно. */
  opacity: number;
  /** Размытие фона под поверхностью, 0–30 (px, backdrop-filter). */
  blur: number;
}

/** Прежнее имя эффектов столбцов (v1.19.0) — синоним SurfaceEffects. */
export type ColumnBackgroundEffects = SurfaceEffects;

/** Линейный градиент поверхности: второй цвет + угол (первый — базовый цвет поверхности). */
export interface SurfaceGradient {
  /** Второй цвет градиента (первый — настроенный цвет поверхности). */
  to: HexColor;
  /** Угол линии градиента, 0–360°. */
  angle: number;
}

/** Значения эффектов поверхности по умолчанию: непрозрачно, без размытия. */
export const DEFAULT_SURFACE_EFFECTS: SurfaceEffects = {
  opacity: 100,
  blur: 0,
};

/** Эффекты столбцов по умолчанию (синоним v1.19.0). */
export const DEFAULT_COLUMN_EFFECTS: SurfaceEffects = DEFAULT_SURFACE_EFFECTS;

/** Эффекты сайдбара по умолчанию (v1.24.0): непрозрачно, без размытия. */
export const DEFAULT_SIDEBAR_EFFECTS: SurfaceEffects = DEFAULT_SURFACE_EFFECTS;

/** Эффекты фона приложения по умолчанию (v1.28.0): непрозрачно, без размытия. */
export const DEFAULT_APP_BG_EFFECTS: SurfaceEffects = DEFAULT_SURFACE_EFFECTS;

/**
 * Черновик темы для живого предпросмотра в редакторе: цвета
 * плюс эффекты/градиенты; null-поля — соответствующая настройка
 * выключена (превью применяется useTheme без сохранения).
 */
export interface CustomThemeDraft {
  colors: CustomThemeColors;
  columnEffects: ColumnBackgroundEffects | null;
  appBgGradient: SurfaceGradient | null;
  appBgEffects: SurfaceEffects | null;
  columnGradient: SurfaceGradient | null;
  sidebarEffects: SurfaceEffects | null;
  sidebarGradient: SurfaceGradient | null;
}

/**
 * Данные для создания/обновления пользовательской темы: id
 * генерирует бэкенд при создании, при обновлении передаётся явно.
 * Эффекты и градиенты опциональны: отсутствие = выключено.
 */
export interface CustomThemeInput {
  id?: string;
  name: string;
  colors: CustomThemeColors;
  columnEffects?: ColumnBackgroundEffects;
  appBgGradient?: SurfaceGradient;
  appBgEffects?: SurfaceEffects;
  columnGradient?: SurfaceGradient;
  sidebarEffects?: SurfaceEffects;
  sidebarGradient?: SurfaceGradient;
}

/**
 * Порядок ключей БАЗОВЫХ (обязательных) цветов темы. Тип — узкое
 * объединение литералов (без опциональных слотов v1.22.0): формы
 * и словари красят ровно эти шесть строк.
 */
export const CUSTOM_THEME_COLOR_KEYS = [
  'appBg',
  'columns',
  'cards',
  'font',
  'modals',
  'lists',
] as const;

/** Тип ключа базового цвета (six required surfaces). */
export type CustomThemeBaseColorKey = (typeof CUSTOM_THEME_COLOR_KEYS)[number];

/**
 * Порядок опциональных слотов v1.22.0/v1.24.0 (валидация входа
 * API): окна → кнопки и обводки → уведомления и шапка → сайдбар.
 * Порядок в РЕДАКТОРЕ задаётся группами/вкладками — не этим списком.
 */
export const CUSTOM_THEME_SLOT_KEYS = [
  'taskDetail',
  'cardForm',
  'settingsWindow',
  'windowOutline',
  'buttons',
  'buttonOutline',
  'columnOutline',
  'cardOutline',
  'toast',
  'titleBar',
  'sidebar',
] as const;

/** Тип ключа опционального слота (для форм и подсказок). */
export type CustomThemeSlotKey = (typeof CUSTOM_THEME_SLOT_KEYS)[number];

/** Язык интерфейса (перевод строк словарём src/lib/i18n.ts). */
export type Language = 'ru' | 'en';

// ============================================================
// [START: Реестр шрифтов интерфейса (app-default-components)]
// Единый источник семейств для селектора в настройках и токенов.
// Компоненты читают только --font-sans — хардкод стеков в вёрстке
// запрещён (ui-design: «область действия шрифтов»).
// ============================================================

/** Ключи доступных семейств шрифта интерфейса (настройки). */
export type FontFamily =
  | 'system'
  | 'segoe'
  | 'roboto'
  | 'inter'
  | 'sf-pro'
  | 'monaspace'
  | 'jetbrains'
  | 'openmono'
  | 'product-sans'
  | 'plex-sans'
  | 'youtube-marquee';

/** Порядок семейств в селекторе настроек. */
export const FONT_FAMILIES: readonly FontFamily[] = [
  'system',
  'segoe',
  'roboto',
  'inter',
  'sf-pro',
  'monaspace',
  'jetbrains',
  'openmono',
  'product-sans',
  'plex-sans',
  'youtube-marquee',
] as const;

/** CSS-стеки семейств: каждое с явным фолбэком на системное (шрифт может быть не установлен — рендер не ломается). */
export const FONT_STACKS: Record<FontFamily, string> = {
  system: "'Segoe UI', system-ui, -apple-system, Roboto, 'Helvetica Neue', Arial, sans-serif",
  segoe: "'Segoe UI', 'Segoe UI Variable', system-ui, sans-serif",
  roboto: "Roboto, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif",
  inter: "Inter, 'Segoe UI', system-ui, sans-serif",
  'sf-pro':
    "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'SF Pro Display', 'Helvetica Neue', sans-serif",
  monaspace: "'Monaspace Neon', 'JetBrains Mono', 'Segoe UI', ui-monospace, monospace",
  jetbrains: "'JetBrains Mono', 'Monaspace Neon', 'Segoe UI', ui-monospace, monospace",
  openmono: "OpenMono, 'JetBrains Mono', 'Segoe UI', ui-monospace, monospace",
  'product-sans': "'Product Sans', 'Segoe UI', system-ui, sans-serif",
  'plex-sans': "'IBM Plex Sans Variable', 'Segoe UI', system-ui, sans-serif",
  'youtube-marquee': "'YouTube Marquee', 'Segoe UI', system-ui, sans-serif",
};
// ============================================================
// [END: Реестр шрифтов интерфейса]
// ============================================================

/**
 * Столбец канбан-доски. Дефолтные три столбца создаёт миграция БД,
 * пользовательские — репозиторий через columns.create.
 * createdAt — строка ISO 8601 для нативного JSON-сериализации.
 */
export interface BoardColumn {
  id: string;
  title: string;
  /** Порядковый номер на доске (сортировка по возрастанию). */
  position: number;
  /** Цвет столбца: именованный пресет либо кастомный `#rrggbb`. */
  color: ColumnColorValue;
  /**
   * Семантика «выполнено». True только у дефолтного столбца Done —
   * задачи в нём не участвуют в уведомлениях о дедлайнах.
   */
  isDone: boolean;
  createdAt: string;
}

/**
 * Задача (доменная модель). Даты — строки ISO 8601 для нативного
 * JSON-сериализации. columnId ссылается на BoardColumn.id,
 * boardId — на Board.id (v1.25.0: доски в папках сайдбара).
 * archived вынесен из доски: архивная задача не участвует в поиске,
 * фильтрах, счётчиках и уведомлениях о дедлайнах.
 */
export interface Task {
  id: string;
  title: string;
  /** Пустая строка допустима (описание необязательно). */
  description: string;
  /** Дедлайн в ISO 8601 либо null, если не задан. */
  deadline: string | null;
  priority: Priority;
  /** Теги-метки; хранятся в SQLite как JSON-строка. */
  tags: string[];
  /** Столбец доски, в котором находится задача. */
  columnId: string;
  /** Доска задачи (v1.25.0); задачи старых баз бэкфиллятся дефолтной доской владельца. */
  boardId: string;
  /**
   * Владелец задачи — id профиля из lib/auth. 'local' — задачи,
   * созданные до появления авторизации (бэкфилл миграции).
   */
  ownerId: string;
  createdAt: string;
  updatedAt: string;
  /** Задача убрана с доски в архив (SQLite: archived INTEGER 0/1). */
  archived: boolean;
  /** Момент архивации в ISO 8601 либо null, если задача не в архиве. */
  archivedAt: string | null;
  /**
   * Момент мягкого удаления в корзину (ISO) либо null/undefined —
   * задача на доске/в архиве (v1.37.0). В списках живых задач
   * отфильтрована на стороне хранилища; поле читается только
   * корзиной, поэтому у конструкций вне хранилища опционально.
   */
  deletedAt?: string | null;
}

/**
 * Данные формы создания/редактирования без служебных полей.
 * archived/archivedAt сюда не входят: перевод в архив и возврат —
 * отдельные операции API (archive/restore), а не поля формы.
 * ownerId также не входит: владельца проставляет уровень API из
 * аргумента (tasks.create(input, ownerId)), а не форма. boardId
 * (v1.25.0) опционален: его подставляет стор из активной доски;
 * отсутствие означает дефолтную доску владельца (бэкенд).
 */
export type TaskInput = Omit<
  Task,
  'id' | 'createdAt' | 'updatedAt' | 'archived' | 'archivedAt' | 'ownerId' | 'boardId'
> & {
  /** Доска задачи; undefined — дефолтная доска владельца. */
  boardId?: string;
};

/** Данные для создания пользовательского столбца. */
export interface ColumnInput {
  title: string;
  /** Цвет нового столбца: именованный пресет либо кастомный hex. */
  color: ColumnColorValue;
}

// ------------------------------------------------------------
// Доски, папки и вложения (v1.25.0)
// ------------------------------------------------------------

/** Максимальный размер одного вложения задачи, байт (10 МБ). */
export const MAX_ATTACHMENT_SIZE = 10 * 1024 * 1024;

/** Название доски, создаваемой владельцу по умолчанию (v1.25.0). */
export const DEFAULT_BOARD_NAME = 'Мои задачи';

/**
 * Папка с досками в сайдбаре (v1.25.0; вложенность папок — v1.26.2).
 * Принадлежит владельцу — профили не видят папки друг друга; доски
 * «в корне» сайдбара имеют folderId = null; папки верхнего уровня —
 * parentId = null, вложенные — parentId родительской папки.
 */
export interface BoardFolder {
  id: string;
  /** Владелец (id профиля). */
  ownerId: string;
  /** Родительская папка либо null — верхний уровень сайдбара. */
  parentId: string | null;
  name: string;
  /** Порядок среди соседей того же уровня (сортировка по возрастанию). */
  position: number;
  createdAt: string;
  /** Мягкое удаление в корзину (v1.37.0): null/undefined — живая папка. */
  deletedAt?: string | null;
}

/** Доска задач (v1.25.0): канбан-доска внутри папки или в корне сайдбара. */
export interface Board {
  id: string;
  /** Владелец (id профиля). */
  ownerId: string;
  /** Папка BoardFolder.id либо null — корень сайдбара. */
  folderId: string | null;
  name: string;
  /** Порядок внутри папки/корня (сортировка по возрастанию). */
  position: number;
  createdAt: string;
  /** Мягкое удаление в корзину (v1.37.0): null/undefined — живая доска. */
  deletedAt?: string | null;
}

/** Данные для создания папки досек (parentId — создать внутри папки). */
export interface BoardFolderInput {
  name: string;
  /** Родительская папка (null/undefined — верхний уровень). */
  parentId?: string | null;
}

/** Данные для создания доски; folderId опционален (null — корень). */
export interface BoardInput {
  name: string;
  folderId?: string | null;
}

/** Вложение задачи (v1.25.0): файл/картинка/скриншот (метаданные без данных). */
export interface TaskAttachment {
  id: string;
  /** Задача-владелец вложения. */
  taskId: string;
  /** Исходное имя файла (для списка и экспорта). */
  name: string;
  /** MIME-тип (image/png, application/pdf, …). */
  mime: string;
  /** Размер данных, байт. */
  size: number;
  createdAt: string;
}

/**
 * Прочитанный локальный файл (v1.39.0): путь из описания задачи →
 * данные для окна просмотра.
 */
export interface LocalFileData {
  /** Абсолютный путь, из которого прочитан файл. */
  path: string;
  name: string;
  mime: string;
  size: number;
  /** данные:application/…;base64,… */
  dataUrl: string;
  /** Сырые байты (текстовые файлы декодирует renderer). */
  bytes: Uint8Array;
}

/** Данные для добавления вложения: байты файла + метаданные. */
export interface TaskAttachmentInput {
  /**
   * Заранее сгенерированный id: markdown-ссылки attachment:<id> в
   * описании задачи ссылаются на него ещё до загрузки файла.
   */
  id?: string;
  name: string;
  mime: string;
  /** Бинарные данные файла (≤ MAX_ATTACHMENT_SIZE байт). */
  data: Uint8Array;
}

/** Настройки приложения (персистятся в SQLite, таблица settings). */
export interface Settings {
  theme: ThemeMode;
  /**
   * Цветовой профиль: готовая палитра поверх базовой темы.
   * 'default' — прежнее поведение (следует theme), 'graphite' —
   * светлый монохром, 'forest'/'ocean' — тёмные палитры,
   * 'glacier'/'sandstone' — светлые палитры по референсам,
   * 'rosegold' — светлый тёплый профиль по теме пользователя
   * (персиковый фон, стеклянные столбцы, градиентный сайдбар).
   * Выбор профиля закрепляет базовый режим (data-theme), настройка
   * theme сохраняется и вернётся в силу при выборе 'default'.
   */
  colorProfile: ColorProfile;
  /**
   * id активной пользовательской темы либо null. Непустое значение
   * перекрывает цветовой профиль: useTheme применяет цвета темы
   * инлайн-переменными на <html> (data-profile='custom'), базовый
   * режим (data-theme) вычисляется из яркости фона темы.
   */
  activeCustomThemeId: string | null;
  /** Язык интерфейса: словарь ru/en в src/lib/i18n.ts. */
  language: Language;
  /** Семейство шрифта интерфейса (реестр FONT_STACKS, токен --font-sans). */
  fontFamily: FontFamily;
  /**
   * Форма гауссова размытия фона окна (v1.30.1): 'compat' — надёжная
   * прямоугольная заливка DWM (Windows 10), 'rounded' — Composition-
   * размытие формы окна. Управляет только способом отрисовки уже
   * включённого размытия темы (сила — слайдер в редакторе тем).
   */
  blurShape: BlurShape;
  notificationsEnabled: boolean;
  /** Порог, за который начинают приходить уведомления о дедлайне. */
  deadlineThresholdHours: 1 | 6 | 12 | 24;
  /**
   * Срок хранения корзины (v1.37.0): 'off' — удалять безвозвратно,
   * '7d'/'14d'/'30d'/'6m'/'12m' — дни/месяцы до автоматической
   * чистки. Настройка общая для приложения, содержимое корзины —
   * у каждого профиля своё.
   */
  trashRetention: TrashRetention;
  /** Пройден ли онбординг (показывается только при первом запуске). */
  onboarded: boolean;
}

/** Состояние окна, рассылаемое main-процессом в renderer. */
export interface WindowState {
  maximized: boolean;
  /** Окно в полноэкранном режиме (F11): шапка скрыта, доска занимает весь экран. */
  fullscreen: boolean;
  /**
   * Углы окна скругляет CSS (v1.23.0): main создал прозрачное окно
   * (Windows 10 — единственная платформа с прямыми углами у frameless).
   * Win11/macOS скругляет система, Linux остаётся с прямыми углами —
   * тогда false, и класс window-rounded не вешается вовсе.
   */
  rounded: boolean;
}

/** Действия меню приложения, приходящие в renderer по IPC. */
export type MenuAction =
  'new-task' | 'focus-search' | 'open-settings' | 'theme-light' | 'theme-dark';

// ------------------------------------------------------------
// Справочники значений
// ------------------------------------------------------------

/**
 * Срок хранения корзины (v1.37.0): 'off' — удалять безвозвратно,
 * остальные — окно хранения до автоматической чистки.
 */
export type TrashRetention = 'off' | '7d' | '14d' | '30d' | '6m' | '12m';

/** Разрешённые значения срока хранения (порядок — как в настройках). */
export const TRASH_RETENTIONS: readonly TrashRetention[] = ['off', '7d', '14d', '30d', '6m', '12m'];

/** Дефолтный срок хранения — 30 дней (запрос пользователя). */
export const DEFAULT_TRASH_RETENTION: TrashRetention = '30d';

export const COLUMN_COLORS: readonly ColumnColor[] = [
  'emerald',
  'amber',
  'rose',
  'teal',
  'slate',
] as const;

/**
 * Палитра цветов тегов: все цвета столбцов + orange/purple/pink.
 * Порядок фиксирует индексацию детерминированного дефолта
 * (см. pickDefaultTagColor в src/lib/tags.ts) — менять порядок
 * нельзя, иначе цвета «поедут» у ещё не настроенных тегов.
 */
export const TAG_COLORS: readonly TagColor[] = [
  'emerald',
  'amber',
  'rose',
  'teal',
  'slate',
  'orange',
  'purple',
  'pink',
] as const;

/**
 * Дефолтные столбцы доски. id совпадают со значениями статуса
 * старой схемы (до динамических столбцов) — это упрощает миграцию:
 * column_id существующих задач бэкфиллится из колонки status.
 */
export interface DefaultColumnDef {
  id: string;
  title: string;
  position: number;
  color: ColumnColor;
  isDone: boolean;
}

export const DEFAULT_COLUMNS: readonly DefaultColumnDef[] = [
  { id: 'todo', title: 'To Do', position: 0, color: 'slate', isDone: false },
  { id: 'in_progress', title: 'In Progress', position: 1, color: 'amber', isDone: false },
  { id: 'done', title: 'Done', position: 2, color: 'emerald', isDone: true },
] as const;

/** id дефолтных столбцов (для проверки «пользовательских» столбцов). */
export const DEFAULT_COLUMN_IDS: readonly string[] = DEFAULT_COLUMNS.map((c) => c.id);

export const PRIORITIES: readonly Priority[] = ['low', 'medium', 'high'] as const;

export const LANGUAGES: readonly Language[] = ['ru', 'en'] as const;

/**
 * Форма гауссова размытия фона окна (v1.30.1). 'compat' — прямоугольная
 * DWM-политика ACCENT_ENABLE_BLURBEHIND (путь v1.29.1, подтверждённо
 * работает на Windows 10; при включённом размытии окно становится
 * прямогоугольным — заливка совпадает с формой окна, клиньев в углах
 * нет). 'rounded' — Windows.UI.Composition с клипом скруглённого
 * прямоугольника (haze, путь v1.30.0): размытие повторяет дугу
 * окна 20px; если Composition-слой на сборке пользователя не
 * рисует (репорт «блюр снова слетел», ERR-030), размытие может не
 * появиться — переключение на 'compat' возвращает его.
 */
export type BlurShape = 'compat' | 'rounded';

/** Справочник форм размытия фона (порядок = порядок селектора). */
export const BLUR_SHAPES: readonly BlurShape[] = ['compat', 'rounded'] as const;

/** Справочник цветовых профилей (порядок = порядок карточек в настройках). */
export const COLOR_PROFILES: readonly ColorProfile[] = [
  'default',
  'graphite',
  'forest',
  'ocean',
  'glacier',
  'sandstone',
  'rosegold',
] as const;

/**
 * Базовый режим (data-theme на <html>), закрепляемый профилем:
 * graphite/glacier/sandstone/rosegold — светлый, forest/ocean —
 * тёмные. Записи для 'default' нет: он следует настройке theme
 * (см. resolveThemeMode в src/lib/theme.ts). Живёт в types, чтобы
 * использовать без React (репозитории, тесты, main-процесс).
 */
export const PROFILE_BASE_THEME: Record<Exclude<ColorProfile, 'default'>, 'light' | 'dark'> = {
  graphite: 'light',
  forest: 'dark',
  ocean: 'dark',
  glacier: 'light',
  sandstone: 'light',
  rosegold: 'light',
};

/** Язык интерфейса по умолчанию (до загрузки настроек и для новых баз). */
export const DEFAULT_LANGUAGE: Language = 'ru';

export const DEADLINE_THRESHOLDS: readonly Settings['deadlineThresholdHours'][] = [
  1, 6, 12, 24,
] as const;

/** Значение настроек по умолчанию (используется и main-процессом). */
export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  colorProfile: 'default',
  activeCustomThemeId: null,
  language: DEFAULT_LANGUAGE,
  fontFamily: 'system',
  blurShape: 'compat',
  notificationsEnabled: true,
  deadlineThresholdHours: 24,
  trashRetention: DEFAULT_TRASH_RETENTION,
  onboarded: false,
};

// ------------------------------------------------------------
// Контракт preload-моста (contextBridge)
// ------------------------------------------------------------

/**
 * API, доступный renderer-процессу через window.taskApi.
 * Внутри Electron реализуется preload-скриптом; при разработке
 * в обычном браузере — localStorage-адаптером (см. src/lib/localStorageApi.ts).
 * window и menu опциональны: в браузерном фолбэке их нет.
 */
/**
 * Элемент корзины (v1.37.0): удалённая задача/доска/папка.
 * Имя — title задачи или name доски/папки на момент удаления.
 */
export interface TrashEntry {
  kind: 'task' | 'board' | 'folder';
  id: string;
  /** Владелец (id профиля) — корзина у каждого профиля своя. */
  ownerId: string;
  /** Отображаемое имя (заголовок задачи / название доски или папки). */
  name: string;
  /** Момент удаления (ISO). */
  deletedAt: string;
}

export interface TaskApi {
  platform: string;
  /**
   * Прочитанный локальный файл (v1.39.0): путь из описания задачи →
   * данные для окна просмотра. bytes — для текста (UTF-8 решает
   * renderer), dataUrl — для картинок/медиа/pdf.
   */
  // (тип LocalFileData объявлен рядом с TaskAttachment)
  /**
   * Сигнал «renderer готов» для splash-экрана: main закрывает
   * заставку и показывает главное окно (IPC-канал 'app-ready').
   * Реализуется только preload'ом Electron; браузерный фолбэк
   * (localStorageApi) метода не имеет, поэтому поле опционально —
   * в App.tsx вызов идёт через optional chaining:
   * window.taskApi?.appReady?.().
   */
  appReady?(): void;
  tasks: {
    /**
     * НЕархивированные задачи указанного владельца (доска).
     * boardId (v1.25.0) опционален: без него — задачи всех досок
     * владельца (обратная совместимость, наблюдатель дедлайнов).
     */
    list(ownerId: string, boardId?: string): Promise<Task[]>;
    /** Создаёт задачу; ownerId проставляется на уровне API, не в форме. */
    create(input: TaskInput, ownerId: string): Promise<Task>;
    /** Обновляет задачу ВЛАДЕЛЬЦА (чужая — «не найдена», security-check SEC-004). */
    update(id: string, patch: Partial<TaskInput>, ownerId: string): Promise<Task>;
    /** Удаляет задачу (только принадлежащую владельцу). */
    remove(id: string, ownerId: string): Promise<boolean>;
    /** Архивные задачи владельца, новые сверху (для окна архива). */
    listArchived(ownerId: string): Promise<Task[]>;
    /** Убирает задачу владельца с доски в архив (осознанное действие). */
    archive(id: string, ownerId: string): Promise<Task>;
    /**
     * Архивирует все выполненные (в isDone-столбце) неархивированные
     * задачи владельца; при непустом tag — только задачи с этим тегом
     * (сравнение тегов без учёта регистра). Возвращает число
     * заархивированных.
     */
    archiveDone(tag: string | undefined, ownerId: string): Promise<number>;
    /**
     * Архивирует неархивированные задачи владельца в КОНКРЕТНОМ
     * столбце (массовая архивация из меню «⋮» столбца); при непустом
     * tag — только задачи с этим тегом (сравнение тегов без учёта
     * регистра). Возвращает число заархивированных. Столбец обязан
     * существовать (иначе ошибка).
     */
    archiveDoneInColumn(
      columnId: string,
      tag: string | undefined,
      ownerId: string,
    ): Promise<number>;
    /** Возвращает архивную задачу владельца на доску (в её столбец). */
    restore(id: string, ownerId: string): Promise<Task>;
    /**
     * Полное удаление ВСЕХ задач владельца, включая архив
     * («сброс данных» в настройках). Возвращает число удалённых
     * задач (0 — удалять было нечего, это не ошибка).
     */
    deleteAll(ownerId: string): Promise<number>;
  };
  session: {
    /**
     * Сообщает main-процессу id активного профиля: наблюдатель
     * уведомлений о дедлайнах фильтрует задачи по этому владельцу
     * (IPC-канал 'session:owner'; в localStorage-адаптере — no-op
     * с запоминанием значения).
     */
    setOwner(ownerId: string): Promise<void>;
  };
  /** Папки и доски сайдбара (v1.25.0). */
  boards: {
    /** Список папок и досок владельца (+ сид дефолтной доски при пустоте). */
    list(ownerId: string): Promise<{ folders: BoardFolder[]; boards: Board[] }>;
    createFolder(ownerId: string, input: BoardFolderInput): Promise<BoardFolder>;
    renameFolder(id: string, name: string): Promise<BoardFolder>;
    /**
     * Удаляет папку СО ВСЕМ СОДЕРЖИМЫМ (v1.37.0): при включённой
     * корзине папка, её вложенные папки, доски и задачи мягко
     * удаляются в корзину (восстановление возвращает поддерево);
     * при «удалять безвозвратно» — удаляются навсегда.
     */
    removeFolder(id: string): Promise<void>;
    createBoard(ownerId: string, input: BoardInput): Promise<Board>;
    renameBoard(id: string, name: string): Promise<Board>;
    /** Переносит доску в папку (folderId = null — в корень). */
    moveBoard(id: string, folderId: string | null): Promise<Board>;
    /** Переносит папку в другую папку (parentId = null — в корень). */
    moveFolder(id: string, parentId: string | null): Promise<BoardFolder>;
    /**
     * Удаляет доску вместе с её задачами и вложениями (v1.37.0):
     * при включённой корзине — мягко (доска и задачи в корзине,
     * восстановление возвращает всё), иначе — навсегда.
     */
    removeBoard(id: string, ownerId: string): Promise<void>;
  };
  /**
   * Корзина удалённых задач/досок/папок (v1.37.0). Содержимое у
   * каждого профиля своё (ownerId); срок хранения — настройка
   * settings.trashRetention (меняется во вкладке «Данные»).
   */
  trash: {
    /**
     * Элементы корзины владельца (новые сверху). Перед выдачей
     * хранилище вычищает просроченные (по settings.trashRetention).
     */
    list(ownerId: string): Promise<TrashEntry[]>;
    /**
     * Восстанавливает элемент: задача — на свою доску (если доска
     * сама в корзине — восстанавливается и она с папками-предками),
     * доска — со своими задачами, папка — со всем поддеревом.
     * Конфликт имени с живым элементом решается суффиксом « (2)».
     */
    restore(kind: TrashEntry['kind'], id: string, ownerId: string): Promise<void>;
    /** Удаляет элемент из корзины НАВСЕГДА (задача — с вложениями). */
    purge(kind: TrashEntry['kind'], id: string, ownerId: string): Promise<void>;
    /** Очищает корзину владельца; возвращает число удалённых элементов. */
    empty(ownerId: string): Promise<number>;
  };
  /** Вложения задач (v1.25.0): файлы, картинки, скриншоты из буфера. */
  attachments: {
    /** Метаданные вложений задачи (без бинарных данных). */
    list(taskId: string): Promise<TaskAttachment[]>;
    /** Добавляет вложение; задача обязана существовать. */
    add(taskId: string, input: TaskAttachmentInput): Promise<TaskAttachment>;
    remove(id: string): Promise<void>;
    /** data:-URL данных вложения (превью картинок, рендер markdown). */
    dataUrl(id: string): Promise<string>;
    /**
     * Перезаписывает данные существующего вложения (v1.39.0 —
     * сохранение правок текстового файла из окна просмотра): имя
     * и MIME сохраняются, size пересчитывается по данным.
     */
    updateData(id: string, data: Uint8Array): Promise<TaskAttachment>;
  };
  /**
   * Локальные файлы по пути (v1.39.0): чтение файла с компьютера
   * для окна просмотра (путь из описания задачи). Только в
   * Electron-режиме — браузерный фолбэк не имеет доступа к диску.
   */
  files?: {
    /** Прочитать файл по пути/файловой ссылке; null — не файл/нет доступа. */
    read(path: string): Promise<LocalFileData | null>;
  };
  /** Экспорт задач/досок в zip-архив (v1.25.0): .json/.md + папка files/. */
  export: {
    /**
     * Собирает архив и предлагает сохранить его системным диалогом
     * (в браузерном фолбэке — скачивание). Возвращает путь к файлу
     * либо null, если пользователь отменил сохранение.
     */
    run(payload: {
      kind: 'board' | 'task';
      id: string;
      ownerId: string;
      format: ExportFormat;
    }): Promise<string | null>;
  };
  columns: {
    /**
     * Столбцы КОНКРЕТНОЙ доски (v1.42.0): у каждой доски свой
     * набор — создание/переименование/порядок одной доски не
     * трогают другие. Доски без столбцов не бывает: создаётся
     * доска — сеются дефолтные столбцы.
     */
    list(boardId: string): Promise<BoardColumn[]>;
    /** Создаёт столбец на доске (заголовок уникален в её пределах). */
    create(boardId: string, input: ColumnInput): Promise<BoardColumn>;
    rename(id: string, title: string): Promise<BoardColumn>;
    /**
     * Меняет цвет СУЩЕСТВУЮЩЕГО столбца (палитра COLUMN_COLORS или
     * кастомный `#rrggbb`, секция «Цвет» в меню «⋮» столбца).
     * Возвращает обновлённый столбец; неверный цвет/несуществующий
     * столбец — ошибка.
     */
    setColor(id: string, color: ColumnColorValue): Promise<BoardColumn>;
    /**
     * Пересчитывает position столбцов ДОСКИ по порядку orderedIds
     * (0..n-1) в одной транзакции. Набор id обязан точно совпадать
     * с набором столбцов этой доски (пропуск/лишний id — ошибка).
     * Возвращает столбцы, отсортированные по новому position.
     */
    reorder(boardId: string, orderedIds: string[]): Promise<BoardColumn[]>;
    /**
     * Удаляет столбец. Если в нём есть задачи, обязательно передать
     * moveToColumnId — задачи транзакционно переедут туда.
     */
    remove(id: string, moveToColumnId?: string): Promise<void>;
  };
  tags: {
    /**
     * Сохранённые цвета тегов владельца: только ЯВНЫЕ override'ы
     * (Record тег → TagColorValue — именованный пресет или hex).
     * Отсутствие записи = детерминированный дефолт
     * pickDefaultTagColor (см. src/lib/tags.ts).
     */
    colors(ownerId: string): Promise<Record<string, TagColorValue>>;
    /**
     * Устанавливает явный override цвета тега владельца (палитра
     * TAG_COLORS либо кастомный `#rrggbb`). РЕШЕНИЕ: строка
     * хранится всегда, отдельной операции «сбросить цвет» в UI v1
     * нет — модель простая и предсказуемая на обоих бэкендах.
     */
    setColor(ownerId: string, tag: string, color: TagColorValue): Promise<void>;
  };
  settings: {
    getAll(): Promise<Settings>;
    set(patch: Partial<Settings>): Promise<Settings>;
  };
  customThemes: {
    /** Все сохранённые пользовательские темы (новые сверху). */
    list(): Promise<CustomTheme[]>;
    /**
     * Создаёт тему (id генерирует бэкенд) либо обновляет
     * существующую по input.id (отсутствующий id — ошибка).
     * Возвращает сохранённую тему с canonical-цветами.
     */
    save(input: CustomThemeInput): Promise<CustomTheme>;
    /**
     * Удаляет тему. Если удалена активная тема, бэкенд сбрасывает
     * settings.activeCustomThemeId в null. Возвращает оставшийся
     * список тем (для обновления стора без перечитывания).
     */
    remove(id: string): Promise<CustomTheme[]>;
  };
  window?: {
    minimize(): void;
    /**
     * Текущее состояние окна (v1.23.0): начальное значение для
     * useWindowShape (класс скругления window-rounded) до первых
     * событий maximize/unmaximize. Реализуется только preload'ом
     * Electron; браузерный фолбэк объекта window не имеет вовсе.
     */
    getState(): Promise<WindowState>;
    toggleMaximize(): void;
    /** Переключает полноэкранный режим окна (F11, кнопка .fullscreen-exit). */
    toggleFullscreen(): void;
    close(): void;
    /**
     * Гауссово размытие рабочего стола за полупрозрачным фоном
     * (v1.29.0, Windows 10): значение blur активной темы/живого
     * предпросмотра пересылается main-процессу при каждом применении
     * темы — DWM рисует размытие за окном (CSS backdrop-filter этого
     * не может: за .app-shell нет пикселей окна). Реализуется только
     * preload'ом Electron; браузерный фолбэк метода не имеет.
     */
    setBackgroundBlur?(blurPx: number): void;
    /**
     * Форма размытия фона окна (v1.30.1): 'compat'/'rounded'. Пересылается
     * main-процессу сразу при смене настройки — окно переключает способ
     * отрисовки без перезапуска. Реализуется только preload'ом Electron.
     */
    setBackgroundBlurShape?(shape: BlurShape): void;
    onStateChange(cb: (state: WindowState) => void): () => void;
  };
  menu?: {
    onAction(cb: (action: MenuAction) => void): () => void;
  };
  /**
   * Внутренние уведомления о дедлайнах (v1.22.0): наблюдатель
   * main-процесса при срабатывании дублирует событие в renderer —
   * приложение показывает тост в текущей цветовой теме рядом с
   * системным уведомлением ОС. Реализуется только preload'ом
   * Electron; в браузерном фолбэке наблюдателя нет — поле опционально.
   */
  notifications?: {
    onDeadline(cb: (info: DeadlineNotification) => void): () => void;
  };
}

/** Полезная нагрузка внутреннего уведомления о дедлайне (v1.22.0). */
export interface DeadlineNotification {
  /** id задачи — для перехода/диагностики. */
  taskId: string;
  /** Название задачи. */
  title: string;
  /** Дедлайн в ISO 8601. */
  deadline: string;
  /** Дедлайн уже просрочен (против «скоро наступит»). */
  isOverdue: boolean;
}

declare global {
  interface Window {
    taskApi?: TaskApi;
  }
}
// ============================================================
// [END: Общие типы приложения]
// ============================================================
