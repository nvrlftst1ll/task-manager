// ============================================================
// [START: Словарь переводов интерфейса (ru/en)]
// Плоские ключи в camelCase с точкой-разделителем пространства
// имён (common.*, auth.*, board.*, settings.* и т.д.).
// РЕШЕНИЕ О ГРАНИЦЕ ПЕРЕВОДА: server-side сообщения остаются на
// русском — это сообщения assertTaskInput/assertOwnerId и ошибок
// репозиториев/main-процесса (изоморфная валидация src/lib/validation.ts
// и electron/ipc/repositories.ts). Они приходят в UI готовым текстом
// и отображаются как есть. Исключение — lib/auth: модуль живёт только
// в renderer-процессе, поэтому его сообщения формируются через t()
// с текущим языком интерфейса.
// НЕ переводятся: названия дефолтных столбцов (To Do/In Progress/
// Done — пользовательские данные в БД), имена файлов экспорта,
// тексты пользовательских задач и тегов.
// ============================================================
import { useCallback } from 'react';
import { DEFAULT_LANGUAGE, type Language } from '../types';
import { useSettingsStore } from '../store/settingsStore';

// ------------------------------------------------------------
// Словарь «русский» — источник истины состава ключей
// ------------------------------------------------------------

const ru = {
  // Общие кнопки и действия
  'common.cancel': 'Отмена',
  'common.close': 'Закрыть',
  'common.closeWindow': 'Закрыть окно',
  'common.delete': 'Удалить',
  'common.deleting': 'Удаление…',
  'common.save': 'Сохранить',
  'common.saving': 'Сохранение…',
  'common.create': 'Создать',
  'common.rename': 'Переименовать',

  // Кастомный title bar
  'titlebar.browserMode': 'браузерный режим',
  'titlebar.minimize': 'Свернуть окно',
  'titlebar.minimizeShort': 'Свернуть',
  'titlebar.maximize': 'Развернуть окно',
  'titlebar.maximizeShort': 'Развернуть',
  'titlebar.restore': 'Восстановить окно',
  'titlebar.restoreShort': 'Восстановить',
  'titlebar.close': 'Закрыть окно',
  'titlebar.closeShort': 'Закрыть',
  'titlebar.settings': 'Настройки',
  'titlebar.exitFullscreen': 'Выйти из полноэкранного режима',
  // Тост-подсказка при входе в полноэкранный режим (показывает TitleBar)
  'toast.fullscreenEnter': 'Полноэкранный режим — F11 для выхода',

  // Чип профиля в шапке
  'profile.since': 'С нами с {date}',
  'profile.signOut': 'Выйти',

  // Экран входа/регистрации
  'auth.appTitle': 'Менеджер задач',
  'auth.subtitle': 'Войдите или создайте профиль — данные хранятся локально',
  'auth.modeTabs': 'Режим формы',
  'auth.signInTab': 'Вход',
  'auth.signUpTab': 'Регистрация',
  'auth.name': 'Имя',
  'auth.namePlaceholder': 'Как к вам обращаться',
  'auth.email': 'Почта',
  'auth.emailPlaceholder': 'например, anna@example.com',
  'auth.password': 'Пароль',
  'auth.passwordPlaceholder': 'Не меньше 6 символов',
  'auth.confirm': 'Подтверждение пароля',
  'auth.confirmPlaceholder': 'Повторите пароль',
  'auth.createProfile': 'Создать профиль',
  'auth.creatingProfile': 'Создаём профиль…',
  'auth.signInButton': 'Войти',
  'auth.signingIn': 'Входим…',
  'auth.signInFailed': 'Не удалось выполнить вход',
  'auth.passwordsMismatch': 'Пароли не совпадают',

  // Ошибки авторизации (lib/auth — renderer-слой)
  'auth.errorEmail': 'Укажите корректную почту',
  'auth.errorPassword': 'Пароль: не меньше {min} символов',
  'auth.errorName': 'Имя: не больше {max} символов',
  'auth.errorEmailTaken': 'Профиль с такой почтой уже существует',
  'auth.errorInvalidCredentials': 'Неверная почта или пароль',
  'auth.errorWrongOldPassword': 'Старый пароль неверен',
  'auth.errorNoSession': 'Нет активного профиля',

  // Онбординг
  'onboarding.title': 'Добро пожаловать в Task Manager',
  'onboarding.text':
    'Канбан-доска для задач: создавайте карточки, перетаскивайте их между столбцами To\u00A0Do, In\u00A0Progress и Done, добавляйте собственные столбцы и следите за дедлайнами — приложение напомнит о приближающихся системным уведомлением.',
  'onboarding.themeLabel': 'Выберите тему оформления',
  'onboarding.hotkeys': 'Горячие клавиши',
  'onboarding.comboSpaceArrows': 'Space / стрелки',
  'onboarding.hotkeyNewTask': 'новая задача',
  'onboarding.hotkeySearch': 'поиск задач',
  'onboarding.hotkeySettings': 'настройки',
  'onboarding.hotkeyDrag': 'перетаскивание карточки с клавиатуры',
  'onboarding.start': 'Начать работу',

  // Темы оформления и цветовые профили
  'theme.light': 'Светлая',
  'theme.dark': 'Тёмная',
  'theme.system': 'Системная',
  'profile.default': 'Стандарт',
  'profile.graphite': 'Графит',
  'profile.forest': 'Лес',
  'profile.ocean': 'Океан',
  'profile.glacier': 'Ледник',
  'profile.sandstone': 'Песчаник',
  'profile.rosegold': 'Розовое золото',

  // Приоритеты
  'priority.low': 'Низкий',
  'priority.medium': 'Средний',
  'priority.high': 'Высокий',

  // Главный экран — доска
  'board.loading': 'Загрузка задач…',
  'board.emptyTitle': 'Пока нет ни одной задачи',
  'board.emptyText':
    'Создайте первую карточку — она появится в колонке To\u00A0Do. Горячая клавиша:',
  'board.newTask': 'Новая задача',
  'board.nothingFoundTitle': 'Ничего не найдено',
  'board.nothingFoundText': 'Под выбранные фильтры не подходит ни одна задача.',
  'board.resetFilters': 'Сбросить фильтры',
  'board.addColumn': 'Добавить столбец',

  // Панель поиска и фильтров
  'search.placeholder': 'Поиск по названию, описанию, тегам…  (Ctrl+F)',
  'search.label': 'Поиск задач',
  'search.showing': 'Показано: {visible} из {total}',
  'search.reset': 'Сбросить',
  'search.archive': 'Архив',
  'search.openArchive': 'Открыть архив выполненных задач',
  'search.openArchiveCount': 'Открыть архив выполненных задач, {count}',
  'filter.column': 'Фильтр по столбцу',
  'filter.allColumns': 'Все столбцы',
  'filter.priority': 'Фильтр по приоритету',
  'filter.anyPriority': 'Любой приоритет',
  'filter.tag': 'Фильтр по тегу',
  'filter.allTags': 'Все теги',
  'filter.date': 'Фильтр по дате дедлайна',
  'filter.allDates': 'Все даты',
  'filter.today': 'Сегодня',
  'filter.week': 'Следующие 7 дней',
  'filter.overdue': 'Просроченные',

  // Карточка задачи
  'card.overdue': 'Просрочено',
  'card.done': 'Выполнено',
  'card.checklistProgress': 'Чек-лист: {done} из {total} выполнено',

  // Колонка доски и её меню
  'column.aria': 'Колонка {title}',
  'column.menu': 'Меню столбца {title}',
  'column.rename': 'Переименовать',
  'column.deleteTitle': 'Удалить столбец',
  'column.deleteDoneDisabled': 'Столбец Done удалить нельзя',
  'column.deleteLastDisabled': 'Нельзя удалить последний столбец',
  'column.archiveDone': 'Архивировать выполненные',
  'column.archiveAllDone': 'Все выполненные ({count})',
  'column.archiveNotAvailable': 'Архивация недоступна',
  'column.archiveNotAvailableHint':
    'Архивировать можно только выполненные задачи; этот столбец не является столбцом выполненных',
  'column.archiveNothing': 'Нет выполненных задач',
  'column.empty': 'Пусто — перетащите задачи сюда',
  'column.dragHandle': 'Перетащите, чтобы изменить порядок',
  'column.colorSection': 'Цвет',

  // Палитра цветов (свотчи столбцов и тегов)
  'color.emerald': 'Изумрудный',
  'color.amber': 'Янтарный',
  'color.rose': 'Малиновый',
  'color.teal': 'Бирюзовый',
  'color.slate': 'Грифельный',
  'color.orange': 'Оранжевый',
  'color.purple': 'Фиолетовый',
  'color.pink': 'Розовый',
  'color.custom': 'Свой цвет',

  // Пикер кастомного цвета (HEX/RGB/HSL/LCH/OKLCH) в чипах тегов и столбцах
  'colorPicker.hexLabel': 'HEX',
  'colorPicker.rgbLabel': 'RGB',
  'colorPicker.hslLabel': 'HSL',
  'colorPicker.lchLabel': 'LCH',
  'colorPicker.oklchLabel': 'OKLCH',
  'colorPicker.formatLabel': 'Формат цвета',
  'colorPicker.hueAria': 'Оттенок',
  'colorPicker.svAria': 'Насыщенность и яркость',
  'colorPicker.apply': 'Выбрать',
  'colorPicker.invalid': 'Некорректный цвет',
  'colorPicker.red': 'Красный',
  'colorPicker.green': 'Зеленый',
  'colorPicker.blue': 'Синий',
  'colorPicker.hueLabel': 'Оттенок',
  'colorPicker.saturationLabel': 'Насыщенность',
  'colorPicker.lightnessLabel': 'Светлота',
  'colorPicker.chromaLabel': 'Хрома',

  // Цвета тегов (чипы деталей задачи)
  'tags.pickColor': 'Выберите цвет тега',

  // Форма столбца
  'columnForm.newTitle': 'Новый столбец',
  'columnForm.renameTitle': 'Переименование столбца',
  'columnForm.title': 'Название',
  'columnForm.titlePlaceholder': 'Например: Ревью',
  'columnForm.color': 'Цвет',
  'columnForm.colorAria': 'Цвет столбца',
  'columnForm.swatchAria': 'Цвет {color}',
  'columnForm.duplicate': 'Столбец «{title}» уже существует',
  'columnForm.saveFailed': 'Не удалось сохранить столбец',

  // Диалог удаления столбца
  'columnConfirm.title': 'Удалить столбец?',
  'columnConfirm.text': 'Столбец «{title}» будет удалён с доски.',
  'columnConfirm.moveTo': 'Перенести задачи в ({count})',
  'columnConfirm.moveTarget': 'Столбец для переноса задач',

  // Форма задачи
  'taskForm.newTitle': 'Новая задача',
  'taskForm.editTitle': 'Редактирование задачи',
  'taskForm.titleLabel': 'Название *',
  'taskForm.titlePlaceholder': 'Что нужно сделать?',
  'taskForm.description': 'Описание',
  'taskForm.descriptionMode': 'Режим описания',
  'taskForm.editor': 'Редактор',
  'taskForm.preview': 'Предпросмотр',
  'taskForm.descriptionPlaceholder': 'Детали, ссылки, критерии готовности…',
  'taskForm.previewEmpty': 'Пусто — начните печатать в редакторе',
  'taskForm.descriptionCounter': 'Символов: {count} / {max}',
  'taskForm.descriptionOverflowName': 'Описание-продолжение.txt',
  'taskForm.descriptionOverflowToast':
    'Описание длиннее {max} символов — излишек перенесён во вложение «{name}»',
  'taskForm.copyDescription': 'Скопировать описание',
  'taskForm.markdownHint':
    'Markdown: **жирный**, *курсив*, списки, `код`, [ссылка](url), чек-лист - [ ]',
  'taskForm.deadline': 'Дедлайн',
  'taskForm.priority': 'Приоритет',
  'taskForm.column': 'Столбец',
  'taskForm.columnAria': 'Столбец задачи',
  'taskForm.tags': 'Теги ({count}/{max})',
  'taskForm.tagsTooMany': 'Не больше {max} тегов',
  'taskForm.removeTag': 'Удалить тег {tag}',
  'taskForm.tagPlaceholder': 'Добавить тег…',
  'taskForm.tagLabel': 'Новый тег',
  'taskForm.addTag': 'Добавить тег',
  'taskForm.create': 'Создать задачу',
  'taskForm.saveFailed': 'Не удалось сохранить задачу',

  // Пикер даты и времени (календарь дедлайна в форме задачи)
  'dateTimePicker.placeholder': 'Выберите дату и время',
  'dateTimePicker.prevMonth': 'Предыдущий месяц',
  'dateTimePicker.nextMonth': 'Следующий месяц',
  'dateTimePicker.hour': 'Час',
  'dateTimePicker.minute': 'Мин',
  'dateTimePicker.today': 'Сегодня',
  'dateTimePicker.clear': 'Очистить',

  // Детали задачи
  'detail.title': 'Детали задачи',
  'detail.column': 'Столбец',
  'detail.returnToTodo': 'Вернуть в To Do',
  'detail.priority': 'Приоритет',
  'detail.deadline': 'Дедлайн',
  'detail.deadlineNotSet': 'не задан',
  'detail.tags': 'Теги',
  'detail.noTags': 'нет',
  'detail.created': 'Создана',
  'detail.updated': 'Обновлена',
  'detail.description': 'Описание',
  'detail.copyDescription': 'Скопировать описание',
  'detail.archive': 'В архив',
  'detail.edit': 'Редактировать',

  // Контекстное меню (правая кнопка мыши, v1.33.0)
  'ctx.openDetails': 'Открыть детали',
  'ctx.name': 'Контекстное меню',

  // Диалог подтверждения удаления задачи
  'confirm.deleteTaskTitle': 'Удалить задачу?',
  'confirm.deleteTaskText': 'Задача «{title}» будет удалена безвозвратно вместе со всеми данными.',
  'confirm.deleteTaskTrashText':
    'Задача «{title}» будет перемещена в корзину — оттуда её можно восстановить.',

  // Окно архива
  'archive.title': 'Архив выполненных задач',
  'archive.searchPlaceholder': 'Поиск в архиве по названию и тегам…',
  'archive.searchLabel': 'Поиск в архиве',
  'archive.untagged': 'Без тегов',
  'archive.archivedAt': 'архив: {date}',
  'archive.restore': 'Вернуть на доску',
  'archive.restoreAria': 'Вернуть задачу «{title}» на доску',
  'archive.deleteForever': 'Удалить навсегда',
  'archive.deleteForeverAria': 'Удалить задачу «{title}» навсегда',
  'archive.empty': 'Архив пуст — выполняйте задачи и архивируйте их',
  'archive.notFound': 'Ничего не найдено',
  'archive.deleteTitle': 'Удалить навсегда?',
  'archive.deleteText': 'Задача «{title}» будет удалена из архива безвозвратно.',
  // v1.37.0: удаление из архива при включённой корзине — мягкое
  'archive.deleteToTrash': 'Удалить в корзину',
  'archive.deleteToTrashTitle': 'Удалить в корзину?',
  'archive.deleteToTrashText':
    'Задача «{title}» уйдёт из архива в корзину — оттуда её можно восстановить.',
  'archive.deleteToTrashAria': 'Удалить задачу «{title}» в корзину',

  // Окно корзины (v1.37.0)
  'trash.title': 'Корзина',
  'trash.open': 'Открыть корзину',
  'trash.openCount': 'Открыть корзину, элементов: {count}',
  'trash.summary': 'элементов: {count}',
  'trash.empty': 'Корзина пуста — удалённые задачи, доски и папки попадают сюда',
  'trash.kindTask': 'Задача',
  'trash.kindBoard': 'Доска',
  'trash.kindFolder': 'Папка',
  'trash.deletedAt': 'удалено: {date}',
  'trash.daysLeft': 'осталось: {count} {days}',
  'trash.restore': 'Восстановить',
  'trash.restoreAria': 'Восстановить «{name}»',
  'trash.purge': 'Удалить навсегда',
  'trash.purgeAria': 'Удалить «{name}» навсегда',
  'trash.purgeTitle': 'Удалить навсегда?',
  'trash.purgeText':
    'Элемент «{name}» будет удалён из корзины безвозвратно — вместе со всем содержимым, если оно есть.',
  'trash.emptyButton': 'Очистить корзину',
  'trash.emptyTitle': 'Очистить корзину?',
  'trash.emptyText': 'Все элементы корзины ({count}) будут удалены безвозвратно.',

  // Плавающая кнопка (FAB)
  'fab.create': 'Создать задачу',
  'fab.createTitle': 'Создать задачу (Ctrl+N)',

  // Окно настроек
  'settings.title': 'Настройки',
  'settings.appearance': 'Внешний вид',
  'settings.theme': 'Тема оформления',
  'settings.colorProfile': 'Цветовой профиль',
  'settings.colorProfileHint':
    'Готовая палитра поверх базовой темы: «Стандарт» следует настройке темы, «Графит» и «Ледник» закрепляют светлый режим, «Лес» и «Океан» — тёмный. Выбор режима темы всегда возвращает «Стандарт».',
  'settings.language': 'Язык',
  'settings.languageAria': 'Язык интерфейса',
  'settings.languageRu': 'Русский',
  'settings.languageEn': 'English',
  'settings.fontFamily': 'Шрифт интерфейса',
  'settings.fontFamilyAria': 'Шрифт интерфейса',
  'settings.fontHint':
    'Шрифт применяется во всём приложении сразу. Roboto, Inter, JetBrains Mono, Monaspace Neon, OpenMono, Product Sans, IBM Plex Sans и YouTube Marquee встроены в приложение; Segoe UI и SF Pro берутся из системы.',
  'settings.blurShapeSection': 'Размытие фона окна',
  'settings.blurShape': 'Форма размытия',
  'settings.blurShapeAria': 'Форма размытия фона окна',
  'settings.blurShapeCompat': 'Совместимая',
  'settings.blurShapeRounded': 'Скруглённая',
  'settings.blurShapeHint':
    'Способ отрисовки размытия фона темы (сила — слайдер «Размытие фона» в редакторе тем). «Совместимая» — надёжная прямоугольная заливка DWM: размытие работает всегда, при включённом размытии окно становится с прямыми углами (форма окна совпадает с формой заливки — без клиньев в углах). «Скруглённая» повторяет дугу окна; если на вашей сборке Windows размытие при ней пропадает — вернитесь к совместимой. События пишутся в журнал bg-blur.log рядом с базой приложения.',
  'settings.fontSystem': 'Системный',
  'settings.fontSegoe': 'Segoe UI',
  'settings.fontRoboto': 'Roboto',
  'settings.fontInter': 'Inter',
  'settings.fontSfPro': 'SF Pro',
  'settings.fontMonaspace': 'Monaspace Neon',
  'settings.fontJetbrains': 'JetBrains Mono',
  'settings.fontOpenmono': 'OpenMono',
  'settings.fontProductSans': 'Product Sans',
  'settings.fontPlexSans': 'IBM Plex Sans',
  'settings.fontYoutubeMarquee': 'YouTube Marquee',
  'settings.deadlineNotifications': 'Уведомления о дедлайнах',
  'settings.systemNotifications': 'Системные уведомления',
  'settings.systemNotificationsAria': 'Системные уведомления о дедлайнах',
  'settings.remindBefore': 'Напоминать заранее за',
  'settings.thresholdAria': 'Порог напоминания о дедлайне',
  'settings.thresholdHours': '{hours} ч',
  'settings.notificationsHint':
    'Наблюдатель в main-процессе проверяет дедлайны каждую минуту; уведомление приходит один раз на задачу, даже если приложение свёрнуто.',
  'settings.data': 'Данные',
  'settings.dataHint':
    'Задачи хранятся локально: SQLite в main-процессе (в браузере — localStorage).',
  'settings.export': 'Экспортировать задачи в JSON',

  // Смена пароля профиля (секция «Безопасность»)
  'settings.security': 'Безопасность',
  'settings.securityHint':
    'Смена пароля текущего профиля: подтвердите старый пароль и введите новый дважды. Остальные данные профиля не меняются.',
  'settings.passwordOld': 'Старый пароль',
  'settings.passwordNew': 'Новый пароль',
  'settings.passwordRepeat': 'Повторите новый пароль',
  'settings.passwordSubmit': 'Изменить пароль',
  'settings.passwordChanging': 'Меняем пароль…',
  'settings.passwordChangedHint': 'Пароль обновлён — при следующем входе используйте новый.',
  'settings.dangerZone': 'Опасная зона',
  'settings.deleteAll': 'Удалить все задачи',
  'settings.resetSettings': 'Восстановить настройки по умолчанию',
  'settings.resetSettingsHint':
    'Тема, профиль, шрифт, язык и уведомления вернутся к исходным значениям. Задачи, архив и свои темы не затрагиваются.',
  'settings.about': 'О приложении',
  'settings.version': 'Версия',
  'settings.license': 'Лицензия',
  'settings.author': 'Автор',
  'settings.copyDiagnostics': 'Скопировать информацию для баг-репорта',
  'settings.openGitHub': 'Открыть GitHub проекта',

  // Свои темы оформления (конструктор в настройках)
  'settings.customThemes': 'Свои темы',
  'settings.customThemesHint':
    'Тема задаёт цвета фона приложения, столбцов задач, карточек, шрифта, модальных окон и списков. Новая тема создаётся с текущего оформления; сохранённая тема применяется кликом по карточке, карандаш открывает редактор. Кнопка «копия» у встроенного профиля создаёт свою тему на его основе.',
  'settings.createTheme': 'Создать тему',
  'settings.customThemeEmpty': 'Пока нет своих тем — создайте первую или скопируйте встроенную',

  // Сайдбар-вкладки, предпросмотр и клонирование тем (v1.20.0)
  'settings.tabNotifications': 'Уведомления',
  'settings.tabProfile': 'Профиль',
  'settings.tabBackup': 'Резервное копирование',
  // Вкладка «Данные» (v1.37.0): корзина профиля и срок хранения
  'settings.tabData': 'Данные',
  'settings.trashSection': 'Корзина профиля',
  'settings.trashRetention': 'Срок хранения корзины',
  'settings.trashRetentionAria': 'Срок хранения удалённых элементов',
  'settings.trashRetentionOff': 'Удалять безвозвратно',
  'settings.trashRetention7d': '7 дней',
  'settings.trashRetention14d': '14 дней',
  'settings.trashRetention30d': '30 дней',
  'settings.trashRetention6m': '6 месяцев',
  'settings.trashRetention12m': '12 месяцев',
  'settings.trashHint':
    'Удалённые задачи, доски и папки хранятся в корзине вашего профиля. По истечении срока они удаляются безвозвратно.',
  'settings.trashHintOff':
    'При «Удалять безвозвратно» элементы не попадают в корзину — они стираются сразу.',
  'settings.trashOpenHint': 'Вернуть удалённое или вычистить корзину можно в окне корзины.',
  'settings.openTrash': 'Открыть корзину',
  'settings.previewTitle': 'Предпросмотр компонентов',
  'settings.previewHint':
    'Так элементы интерфейса выглядят в текущей теме — предпросмотр меняется вместе с темой, выбранной ниже.',
  'settings.previewColumn': 'В работе',
  'settings.previewTaskTitle': 'Сверстать окно настроек',
  'settings.previewTaskDesc': 'Сайдбар, вкладки и сетка тем',
  'settings.previewTag': 'дизайн',
  'settings.previewDeadline': '12 июня',
  'settings.previewControls': 'Элементы управления',
  'settings.previewToast': 'Задача сохранена',
  'settings.cloneTheme': 'Скопировать тему «{name}»',
  'settings.cloneSuffix': 'копия',
  'settings.themesSection': 'Темы оформления',
  'settings.langFontSection': 'Язык и шрифт',
  'themeEditor.newTitle': 'Новая тема',
  'themeEditor.editTitle': 'Редактирование темы',
  'themeEditor.name': 'Название',
  'themeEditor.namePlaceholder': 'Например, «Рабочая»',
  'themeEditor.colors': 'Цвета',
  'themeEditor.color.appBg': 'Фон приложения',
  'themeEditor.color.columns': 'Столбцы задач',
  'themeEditor.color.cards': 'Карточки',
  'themeEditor.color.font': 'Шрифт',
  'themeEditor.color.modals': 'Модальные окна',
  'themeEditor.color.lists': 'Списки',
  'themeEditor.previewHint':
    'Изменения сразу видны в предпросмотре справа и на доске за окном — «Сохранить» оставляет тему, «Отмена» возвращает прежние цвета.',
  // v1.32.0: правая половина окна редактора — живой предпросмотр
  'themeEditor.preview': 'Предпросмотр',
  'themeEditor.duplicate': 'Тема «{name}» уже существует',
  'themeEditor.saveFailed': 'Не удалось сохранить тему',
  // v1.24.0: вкладки редактора — настройки разложены по
  // поверхностям (цвет + эффекты + градиент в одном месте)
  'themeEditor.tabsLabel': 'Разделы темы',
  'themeEditor.tab.base': 'Основа',
  'themeEditor.tab.background': 'Фон',
  'themeEditor.tab.columns': 'Столбцы',
  'themeEditor.tab.sidebar': 'Сайдбар',
  'themeEditor.tab.details': 'Детали',
  'themeEditor.effects': 'Эффекты столбцов',
  'themeEditor.columnOpacity': 'Прозрачность фона',
  'themeEditor.columnBlur': 'Размытие фона',
  'themeEditor.effectsHint':
    'Прозрачность и размытие работают вместе — полупрозрачный столбец с размытым фоном за ним выглядит «стеклянным».',
  // v1.28.0: эффекты фона приложения — зеркально столбцам/сайдбару
  'themeEditor.bgEffects': 'Эффекты фона',
  'themeEditor.bgOpacity': 'Прозрачность фона',
  'themeEditor.bgBlur': 'Размытие фона',
  'themeEditor.bgEffectsHint':
    'Полупрозрачный фон раскрывает окно — на Windows 10 сквозь него виден рабочий стол. Размытие — по Гауссу: сквозь фон просвечивает размытый рабочий стол (радиус подбирает система); любое значение больше нуля включает размытие, 0 — выключает.',
  'themeEditor.gradientBg': 'Градиент фона',
  'themeEditor.gradientColumns': 'Градиент столбцов',
  'themeEditor.gradientTo': 'Второй цвет',
  'themeEditor.gradientAngle': 'Угол',
  'themeEditor.gradientsHint':
    'Градиент дополняет сплошной цвет: первый цвет — базовый цвет поверхности, настраиваются второй цвет и угол.',
  // v1.24.0: настройки сайдбара — зеркально столбцам
  'themeEditor.sidebarEffects': 'Эффекты сайдбара',
  'themeEditor.sidebarOpacity': 'Прозрачность фона',
  'themeEditor.sidebarBlur': 'Размытие фона',
  'themeEditor.sidebarEffectsHint':
    'Прозрачность и размытие работают вместе — полупрозрачный сайдбар с размытым фоном за ним выглядит «стеклянным».',
  'themeEditor.sidebarGradient': 'Градиент сайдбара',
  'themeEditor.deleteTitle': 'Удалить тему?',
  'themeEditor.deleteText':
    'Тема «{name}» будет удалена безвозвратно. Доска вернётся к выбранному цветовому профилю.',
  'settings.deleteAllTitle': 'Удалить все задачи?',
  'settings.deleteAllText':
    'Все задачи профиля, включая архив, будут удалены безвозвратно. Столбцы доски и настройки останутся.',

  // Тосты (формируются в сторах и компонентах)
  'toast.profileCreated': 'Профиль создан',
  'toast.welcomeBack': 'С возвращением, {name}',
  'toast.signedOut': 'Вы вышли из профиля',
  'toast.taskCreated': 'Задача создана',

  // Черновик незакрытой формы задачи (v1.34.0)
  'draft.tag': 'черновик',
  'draft.defaultTitle': 'Черновик',
  'toast.draftSaved': 'Черновик сохранён — тег «{tag}»',
  'toast.draftSaveFailed': 'Не удалось сохранить черновик',

  // Защита правок: диалог несохранённых изменений (v1.35.0)
  'editGuard.title': 'Несохранённые изменения',
  'editGuard.text': 'Правки задачи «{title}» не сохранены. Сохранить их перед закрытием?',
  'editGuard.discard': 'Выйти без сохранения',
  'editGuard.continue': 'Продолжить редактирование',

  // Код-блоки Markdown: копирование и метка языка (v1.36.0)
  'markdown.copyCodeAria': 'Скопировать код блока',
  'toast.codeCopied': 'Код блока скопирован в буфер обмена',
  'toast.codeCopyFailed': 'Не удалось скопировать код блока',
  'toast.taskUpdated': 'Изменения сохранены',
  'toast.taskDeleted': 'Задача удалена',
  'toast.taskDeleteFailed': 'Не удалось удалить задачу',
  'toast.taskArchived': 'Задача в архиве',
  'toast.archiveFailed': 'Не удалось архивировать задачу',
  'toast.nothingToArchive': 'Нет выполненных задач для архивации',
  'toast.archivedCount': 'Заархивировано: {count} {tasks}',
  'toast.archiveDoneFailed': 'Не удалось архивировать выполненные',
  'toast.taskRestored': 'Задача возвращена на доску',
  'toast.restoreFailed': 'Не удалось вернуть задачу',
  'toast.tasksLoadFailed': 'Не удалось загрузить задачи',
  'toast.moveFailed': 'Не удалось переместить задачу',
  'toast.columnsLoadFailed': 'Не удалось загрузить столбцы',
  'toast.columnsReorderFailed': 'Не удалось изменить порядок столбцов',
  'toast.settingsLoadFailed': 'Не удалось загрузить настройки',
  'toast.settingsSaveFailed': 'Не удалось сохранить настройки',
  'toast.columnCreated': 'Столбец создан',
  'toast.columnRenamed': 'Столбец переименован',
  'toast.columnColorFailed': 'Не удалось изменить цвет столбца',
  'toast.tagColorsLoadFailed': 'Не удалось загрузить цвета тегов',
  'toast.tagColorFailed': 'Не удалось сохранить цвет тега',
  'toast.welcome': 'Добро пожаловать в Task Manager',
  'toast.exportDone': 'Экспорт готов: {file}',
  'toast.exportFailed': 'Не удалось выполнить экспорт',
  'toast.passwordChanged': 'Пароль обновлён',
  'toast.customThemeSaved': 'Тема «{name}» сохранена и применена',
  'toast.customThemeDeleted': 'Тема удалена',
  'toast.settingsReset': 'Настройки восстановлены по умолчанию',
  'toast.diagnosticsCopied': 'Информация для баг-репорта скопирована',
  'toast.descriptionCopied': 'Описание скопировано в буфер обмена',
  'toast.customThemeDeleteFailed': 'Не удалось удалить тему',
  'toast.customThemesLoadFailed': 'Не удалось загрузить свои темы',
  'toast.deleteAllDone': 'Удалено задач: {count}',
  'toast.deleteAllFailed': 'Не удалось удалить задачи',

  // v1.22.0 — внутренние уведомления о дедлайнах (тост в теме)
  'toast.deadlineSoon': 'Скоро дедлайн: «{title}»',
  'toast.deadlineOverdue': 'Просрочен дедлайн: «{title}»',

  // v1.22.0 — сайдбар приложения
  'sidebar.name': 'Панель навигации',
  'sidebar.collapse': 'Свернуть панель',
  'sidebar.expand': 'Развернуть панель',

  // v1.22.0 — вкладка «Горячие клавиши» в настройках
  'settings.tabHotkeys': 'Горячие клавиши',
  'hotkeys.newTask': 'Новая задача',
  'hotkeys.newTaskDesc': 'Открывает форму создания карточки (на macOS — Cmd)',
  'hotkeys.search': 'Поиск задач',
  'hotkeys.searchDesc': 'Фокус в поле поиска по доске (на macOS — Cmd)',
  'hotkeys.settings': 'Настройки',
  'hotkeys.settingsDesc': 'Открывает окно настроек (на macOS — Cmd)',
  'hotkeys.fullscreen': 'Полноэкранный режим',
  'hotkeys.fullscreenDesc': 'Скрывает шапку; доска занимает весь экран',
  'hotkeys.openDetails': 'Детали задачи',
  'hotkeys.openDetailsDesc': 'Когда фокус на карточке (Tab по доске)',
  'hotkeys.kbdDrag': 'Перетаскивание с клавиатуры',
  'hotkeys.kbdDragDesc':
    'Space на карточке — старт, стрелки — перемещение между столбцами, Space — бросить, Esc — отмена',
  'hotkeys.closeWindows': 'Закрыть окно',
  'hotkeys.closeWindowsDesc': 'Esc закрывает модалки, меню и дропдауны',
  'hotkeys.hint':
    'Горячие клавиши работают только на доске вошедшего профиля; Ctrl на macOS заменяется на Cmd.',

  // v1.22.0 — редактор тем: слоты тонкой настройки
  'themeEditor.auto': 'Авто',
  'themeEditor.autoReset': 'Сбросить на «Авто» (вывести из базовых цветов)',
  'themeEditor.groupWindows': 'Окна',
  'themeEditor.groupButtons': 'Кнопки и обводки',
  'themeEditor.groupExtras': 'Уведомления и шапка',
  'themeEditor.slot.buttons': 'Кнопки',
  'themeEditor.slot.taskDetail': 'Окно деталей задачи',
  'themeEditor.slot.cardForm': 'Окно создания карточки',
  'themeEditor.slot.settingsWindow': 'Окно настроек',
  'themeEditor.slot.windowOutline': 'Обводка окон',
  'themeEditor.slot.columnOutline': 'Обводка столбцов',
  'themeEditor.slot.buttonOutline': 'Обводка кнопок',
  'themeEditor.slot.cardOutline': 'Обводка карточек',
  'themeEditor.slot.toast': 'Тост уведомлений',
  'themeEditor.slot.titleBar': 'Title bar',
  'themeEditor.slot.sidebar': 'Фон сайдбара',

  // v1.22.0 — предпросмотр цвета в пикере
  'colorPicker.previewAria': 'Предпросмотр: было {from}, стало {to}',

  // v1.25.0 — редактор профиля
  'profile.edit': 'Редактировать профиль',
  'profile.editTitle': 'Профиль',
  'profile.nickname': 'Никнейм',
  'profile.avatarColor': 'Цвет аватара (без фото)',
  'profile.uploadPhoto': 'Загрузить фото',
  'profile.removePhoto': 'Убрать фото',
  'profile.updateFailed': 'Не удалось сохранить профиль',
  'profile.avatarTooLarge': 'Фото слишком большое — выберите другое',
  'profile.avatarInvalid': 'Выберите файл-картинку',
  'auth.errorNameEmpty': 'Укажите имя',

  // v1.25.0 — дерево досок в сайдбаре
  'sidebar.boards': 'Доски',
  'sidebar.noBoards': 'Создайте первую доску',
  'boards.createBoardTitle': 'Новая доска',
  'boards.renameBoardTitle': 'Переименовать доску',
  'boards.createFolderTitle': 'Новая папка',
  'boards.renameFolderTitle': 'Переименовать папку',
  'boards.nameLabel': 'Название',
  'boards.boardPlaceholder': 'например, Спринт 12',
  'boards.folderPlaceholder': 'например, Работа',
  'boards.folderLabel': 'Папка',
  'boards.withoutFolder': 'Без папки',
  'boards.defaultName': 'Мои задачи',
  'boards.export': 'Экспортировать в архив',
  'boards.moveTo': 'Переместить в «{name}»',
  'boards.moveToRoot': 'Переместить в корень',
  'boards.menuLabel': 'Меню доски «{name}»',
  'boards.folderMenuLabel': 'Меню папки «{name}»',
  'boards.openFolder': 'Раскрыть папку «{name}»',
  'boards.deleteBoardTitle': 'Удалить доску',
  'boards.deleteBoardText':
    'Удалить доску «{name}»? Вместе с ней удалятся все её задачи и вложения — действие необратимо.',
  'boards.deleteFolderTitle': 'Удалить папку',
  'boards.deleteFolderText':
    'Удалить папку «{name}»? Её содержимое (доски и вложенные папки) переедет на уровень выше и останется с задачами.',
  // v1.37.0: подтверждения при включённой корзине
  'boards.deleteBoardTrashText':
    'Удалить доску «{name}»? Вместе с задачами она переместится в корзину — оттуда её можно восстановить.',
  'boards.deleteFolderTrashText':
    'Удалить папку «{name}»? Папка, вложенные папки, доски и их задачи переместятся в корзину целиком — оттуда всё можно восстановить.',
  'boards.deleteFailed': 'Не удалось удалить',
  'boards.moveFailed': 'Не удалось переместить доску',
  'boards.moveFolderFailed': 'Не удалось переместить папку',
  'boards.createFolderIn': 'Новая папка внутри',
  'boards.saveFailed': 'Не удалось сохранить',

  // v1.25.0 — вложения задач
  'taskForm.attachments': 'Вложения ({count})',
  'taskForm.pasteHint':
    'Вставьте скриншот из буфера обмена (Ctrl+V) — в поле описания он появится картинкой в тексте, в поле вложений — файлом. Перетащите файлы сюда же.',
  'attachments.title': 'Вложения ({count})',
  'attachments.add': 'Прикрепить файлы',
  'attachments.empty': 'Файлов нет. Прикрепите кнопкой, перетащите или вставьте из буфера обмена.',
  'attachments.hint':
    'Файлы, картинки и скриншоты — до 10 МБ на файл. Перетащите или вставьте из буфера (Ctrl+V).',
  'attachments.removeLabel': 'Убрать вложение {name}',
  'attachments.openLabel': 'Открыть вложение {name}',
  'detail.export': 'Экспорт',

  // v1.25.0 — экспорт в архив
  'export.taskTitle': 'Экспорт задачи',
  'export.boardTitle': 'Экспорт доски',
  'export.hintTask':
    'Архив «{name}.zip»: файл задачи (Markdown или JSON) и папка files/ с вложениями.',
  'export.hintBoard':
    'Архив «{name}.zip»: папка на каждую задачу (файл Markdown/JSON + files/ с вложениями) и manifest.json со сводкой.',
  'export.format': 'Формат файла задачи',
  'export.formatMd': 'Markdown (.md)',
  'export.formatJson': 'JSON (.json)',
  'export.mdHint': 'Читаемый файл: заголовок, поля списком, описание и вложения.',
  'export.jsonHint': 'Машинночитаемые данные задачи целиком — для бэкапа и переноса.',
  'export.run': 'Сохранить архив',
  'export.running': 'Собираем архив…',
  'export.done': 'Архив сохранён: {file}',
  'export.browserDone': 'Архив скачан: {file}',
  'export.cancelled': 'Экспорт отменён',
  'export.failed': 'Не удалось собрать архив',

  // v1.25.0 — тосты новых фич
  // Окно просмотра файлов (v1.39.0): картинки, текст, pdf, видео
  'viewer.titleFile': 'Просмотр файла',
  'viewer.titleVideo': 'Просмотр видео',
  'viewer.loading': 'Открываю файл…',
  'viewer.openFailed': 'Не удалось открыть файл',
  'viewer.imageMissing': 'Картинка недоступна',
  'viewer.imagePrev': 'Предыдущая картинка',
  'viewer.imagePrevAria': 'Предыдущая картинка',
  'viewer.imageNext': 'Следующая картинка',
  'viewer.imageNextAria': 'Следующая картинка',
  'viewer.zoomIn': 'Приблизить',
  'viewer.zoomInAria': 'Приблизить',
  'viewer.zoomOut': 'Отдалить',
  'viewer.zoomOutAria': 'Отдалить',
  'viewer.fit': 'Вписать в окно',
  'viewer.fitAria': 'Вписать в окно',
  'viewer.rotateLeft': 'Повернуть влево',
  'viewer.rotateLeftAria': 'Повернуть влево на 90°',
  'viewer.rotateRight': 'Повернуть вправо',
  'viewer.rotateRightAria': 'Повернуть вправо на 90°',
  'viewer.textChars': 'символов: {count}',
  'viewer.textPreview': 'Предпросмотр',
  'viewer.textSaved': 'Файл сохранён',
  'viewer.textSaveFailed': 'Не удалось сохранить файл',
  'viewer.textAreaAria': 'Текст файла {name}',
  'viewer.textNotUtf8': 'Файл не в UTF-8 — открыт только для чтения',
  'viewer.localReadOnly': 'Файл с компьютера открыт только для чтения',
  'viewer.localUnsupported':
    'Файлы с компьютера открываются в приложении (Electron), не в браузере',
  'viewer.localNotFound': 'Файл не найден или недоступен для чтения',
  'viewer.videoAria': 'Видео {name}',

  // Видеоссылки в описании (v1.39.0): карточка-плеер
  'markdown.videoTitle': 'Видео: {host}',
  'markdown.videoOpen': 'Смотреть в окне приложения',
  'markdown.videoOpenAria': 'Открыть видео {url} в окне приложения',
  'markdown.videoThumbAlt': 'Превью видео {host}',

  'toast.profileUpdated': 'Профиль обновлён',
  'toast.boardsLoadFailed': 'Не удалось загрузить доски',
  'toast.boardCreated': 'Доска создана',
  'toast.boardRenamed': 'Доска переименована',
  'toast.boardDeleted': 'Доска удалена',
  'toast.boardDeletedSwitched': 'Доска удалена — открыта соседняя',
  'toast.boardDeletedRecreated': 'Последняя доска удалена — создана новая «Мои задачи»',
  'toast.folderCreated': 'Папка создана',
  'toast.folderRenamed': 'Папка переименована',
  'toast.folderDeleted': 'Папка удалена — доски переехали в корень',
  // v1.37.0 — корзина
  'toast.taskTrashed': 'Задача перемещена в корзину',
  'toast.boardTrashed': 'Доска перемещена в корзину',
  'toast.boardTrashedRecreated':
    'Последняя доска перемещена в корзину — создана новая «Мои задачи»',
  'toast.folderTrashed': 'Папка перемещена в корзину',
  'toast.trashLoadFailed': 'Не удалось загрузить корзину',
  'toast.trashRestored': 'Восстановлено из корзины',
  'toast.trashRestoreFailed': 'Не удалось восстановить из корзины',
  'toast.trashPurged': 'Удалено навсегда',
  'toast.trashPurgeFailed': 'Не удалось удалить навсегда',
  'toast.trashEmptied': 'Корзина очищена — удалено: {count}',
  'toast.trashEmptyFailed': 'Не удалось очистить корзину',
  'toast.attachmentReadFailed': 'Не удалось прочитать файл',
  'toast.attachmentSaveFailed': 'Не удалось сохранить вложение',
  'toast.attachmentDeleteFailed': 'Не удалось удалить вложение',
  'toast.attachmentsSaveFailed': 'Задача сохранена, но часть вложений — нет',
  'board.taskCount': 'задач: {count}',
};

/** Ключ перевода: тип гарантирует опечатки на этапе компиляции. */
export type TranslationKey = keyof typeof ru;

// ------------------------------------------------------------
// Словарь «английский» — тип Record<TranslationKey, string>
// гарантирует паритет ключей с русским словарём на компиляции
// ------------------------------------------------------------

const en: Record<TranslationKey, string> = {
  // Common buttons and actions
  'common.cancel': 'Cancel',
  'common.close': 'Close',
  'common.closeWindow': 'Close window',
  'common.delete': 'Delete',
  'common.deleting': 'Deleting…',
  'common.save': 'Save',
  'common.saving': 'Saving…',
  'common.create': 'Create',
  'common.rename': 'Rename',

  // Custom title bar
  'titlebar.browserMode': 'browser mode',
  'titlebar.minimize': 'Minimize window',
  'titlebar.minimizeShort': 'Minimize',
  'titlebar.maximize': 'Maximize window',
  'titlebar.maximizeShort': 'Maximize',
  'titlebar.restore': 'Restore window',
  'titlebar.restoreShort': 'Restore',
  'titlebar.close': 'Close window',
  'titlebar.closeShort': 'Close',
  'titlebar.settings': 'Settings',
  'titlebar.exitFullscreen': 'Exit full screen',
  // Toast hint when entering full screen mode (shown by TitleBar)
  'toast.fullscreenEnter': 'Full screen mode — press F11 to exit',

  // Profile chip in the title bar
  'profile.since': 'Member since {date}',
  'profile.signOut': 'Sign out',

  // Sign in / sign up screen
  'auth.appTitle': 'Task Manager',
  'auth.subtitle': 'Sign in or create a profile — your data is stored locally',
  'auth.modeTabs': 'Form mode',
  'auth.signInTab': 'Sign in',
  'auth.signUpTab': 'Sign up',
  'auth.name': 'Name',
  'auth.namePlaceholder': 'What should we call you',
  'auth.email': 'Email',
  'auth.emailPlaceholder': 'for example, anna@example.com',
  'auth.password': 'Password',
  'auth.passwordPlaceholder': 'At least 6 characters',
  'auth.confirm': 'Confirm password',
  'auth.confirmPlaceholder': 'Repeat the password',
  'auth.createProfile': 'Create profile',
  'auth.creatingProfile': 'Creating profile…',
  'auth.signInButton': 'Sign in',
  'auth.signingIn': 'Signing in…',
  'auth.signInFailed': 'Sign in failed',
  'auth.passwordsMismatch': 'Passwords do not match',

  // Auth errors (lib/auth — renderer layer)
  'auth.errorEmail': 'Enter a valid email',
  'auth.errorPassword': 'Password: at least {min} characters',
  'auth.errorName': 'Name: no more than {max} characters',
  'auth.errorEmailTaken': 'A profile with this email already exists',
  'auth.errorInvalidCredentials': 'Incorrect email or password',
  'auth.errorWrongOldPassword': 'Current password is incorrect',
  'auth.errorNoSession': 'No active profile',

  // Onboarding
  'onboarding.title': 'Welcome to Task Manager',
  'onboarding.text':
    'A kanban board for tasks: create cards, drag them between the To\u00A0Do, In\u00A0Progress and Done columns, add your own columns and keep an eye on deadlines — the app will remind you with a system notification.',
  'onboarding.themeLabel': 'Choose a theme',
  'onboarding.hotkeys': 'Keyboard shortcuts',
  'onboarding.comboSpaceArrows': 'Space / arrows',
  'onboarding.hotkeyNewTask': 'new task',
  'onboarding.hotkeySearch': 'search tasks',
  'onboarding.hotkeySettings': 'settings',
  'onboarding.hotkeyDrag': 'drag a card with the keyboard',
  'onboarding.start': 'Get started',

  // Themes and color profiles
  'theme.light': 'Light',
  'theme.dark': 'Dark',
  'theme.system': 'System',
  'profile.default': 'Default',
  'profile.graphite': 'Graphite',
  'profile.forest': 'Forest',
  'profile.ocean': 'Ocean',
  'profile.glacier': 'Glacier',
  'profile.sandstone': 'Sandstone',
  'profile.rosegold': 'Rose Gold',

  // Priorities
  'priority.low': 'Low',
  'priority.medium': 'Medium',
  'priority.high': 'High',

  // Board screen
  'board.loading': 'Loading tasks…',
  'board.emptyTitle': 'No tasks yet',
  'board.emptyText': 'Create your first card — it will appear in the To\u00A0Do column. Shortcut:',
  'board.newTask': 'New Task',
  'board.nothingFoundTitle': 'Nothing found',
  'board.nothingFoundText': 'No tasks match the selected filters.',
  'board.resetFilters': 'Reset filters',
  'board.addColumn': 'Add column',

  // Search and filters bar
  'search.placeholder': 'Search by title, description, tags…  (Ctrl+F)',
  'search.label': 'Search tasks',
  'search.showing': 'Showing: {visible} of {total}',
  'search.reset': 'Reset',
  'search.archive': 'Archive',
  'search.openArchive': 'Open the archive of completed tasks',
  'search.openArchiveCount': 'Open the archive of completed tasks, {count}',
  'filter.column': 'Filter by column',
  'filter.allColumns': 'All columns',
  'filter.priority': 'Filter by priority',
  'filter.anyPriority': 'Any priority',
  'filter.tag': 'Filter by tag',
  'filter.allTags': 'All tags',
  'filter.date': 'Filter by deadline date',
  'filter.allDates': 'All dates',
  'filter.today': 'Today',
  'filter.week': 'Next 7 days',
  'filter.overdue': 'Overdue',

  // Task card
  'card.overdue': 'Overdue',
  'card.done': 'Done',
  'card.checklistProgress': 'Checklist: {done} of {total} done',

  // Board column and its menu
  'column.aria': 'Column {title}',
  'column.menu': 'Column menu: {title}',
  'column.rename': 'Rename',
  'column.deleteTitle': 'Delete column',
  'column.deleteDoneDisabled': 'The Done column cannot be deleted',
  'column.deleteLastDisabled': 'Cannot delete the last column',
  'column.archiveDone': 'Archive completed',
  'column.archiveAllDone': 'All completed ({count})',
  'column.archiveNotAvailable': 'Archiving unavailable',
  'column.archiveNotAvailableHint':
    'Only completed tasks can be archived; this column is not a completed column',
  'column.archiveNothing': 'No completed tasks',
  'column.empty': 'Empty — drag tasks here',
  'column.dragHandle': 'Drag to reorder',
  'column.colorSection': 'Color',

  // Color palette (column and tag swatches)
  'color.emerald': 'Emerald',
  'color.amber': 'Amber',
  'color.rose': 'Rose',
  'color.teal': 'Teal',
  'color.slate': 'Slate',
  'color.orange': 'Orange',
  'color.purple': 'Purple',
  'color.pink': 'Pink',
  'color.custom': 'Custom color',

  // Custom color picker (HEX/RGB/HSL/LCH/OKLCH) in tag chips and columns
  'colorPicker.hexLabel': 'HEX',
  'colorPicker.rgbLabel': 'RGB',
  'colorPicker.hslLabel': 'HSL',
  'colorPicker.lchLabel': 'LCH',
  'colorPicker.oklchLabel': 'OKLCH',
  'colorPicker.formatLabel': 'Color format',
  'colorPicker.hueAria': 'Hue',
  'colorPicker.svAria': 'Saturation and brightness',
  'colorPicker.apply': 'Apply',
  'colorPicker.invalid': 'Invalid color',
  'colorPicker.red': 'Red',
  'colorPicker.green': 'Green',
  'colorPicker.blue': 'Blue',
  'colorPicker.hueLabel': 'Hue',
  'colorPicker.saturationLabel': 'Saturation',
  'colorPicker.lightnessLabel': 'Lightness',
  'colorPicker.chromaLabel': 'Chroma',

  // Tag colors (chips in task details)
  'tags.pickColor': 'Pick tag color',

  // Column form
  'columnForm.newTitle': 'New column',
  'columnForm.renameTitle': 'Rename column',
  'columnForm.title': 'Title',
  'columnForm.titlePlaceholder': 'For example: Review',
  'columnForm.color': 'Color',
  'columnForm.colorAria': 'Column color',
  'columnForm.swatchAria': 'Color {color}',
  'columnForm.duplicate': 'Column "{title}" already exists',
  'columnForm.saveFailed': 'Failed to save the column',

  // Column deletion dialog
  'columnConfirm.title': 'Delete column?',
  'columnConfirm.text': 'Column "{title}" will be removed from the board.',
  'columnConfirm.moveTo': 'Move tasks to ({count})',
  'columnConfirm.moveTarget': 'Column to move tasks to',

  // Task form
  'taskForm.newTitle': 'New Task',
  'taskForm.editTitle': 'Edit task',
  'taskForm.titleLabel': 'Title *',
  'taskForm.titlePlaceholder': 'What needs to be done?',
  'taskForm.description': 'Description',
  'taskForm.descriptionMode': 'Description mode',
  'taskForm.editor': 'Editor',
  'taskForm.preview': 'Preview',
  'taskForm.descriptionPlaceholder': 'Details, links, acceptance criteria…',
  'taskForm.previewEmpty': 'Empty — start typing in the editor',
  'taskForm.descriptionCounter': 'Characters: {count} / {max}',
  'taskForm.descriptionOverflowName': 'Description continued.txt',
  'taskForm.descriptionOverflowToast':
    'Description is longer than {max} characters — the excess was moved to the "{name}" attachment',
  'taskForm.copyDescription': 'Copy description',
  'taskForm.markdownHint':
    'Markdown: **bold**, *italic*, lists, `code`, [link](url), checklist - [ ]',
  'taskForm.deadline': 'Deadline',
  'taskForm.priority': 'Priority',
  'taskForm.column': 'Column',
  'taskForm.columnAria': 'Task column',
  'taskForm.tags': 'Tags ({count}/{max})',
  'taskForm.tagsTooMany': 'No more than {max} tags',
  'taskForm.removeTag': 'Remove tag {tag}',
  'taskForm.tagPlaceholder': 'Add a tag…',
  'taskForm.tagLabel': 'New tag',
  'taskForm.addTag': 'Add tag',
  'taskForm.create': 'Create task',
  'taskForm.saveFailed': 'Failed to save the task',

  // Date & time picker (deadline calendar in the task form)
  'dateTimePicker.placeholder': 'Pick date and time',
  'dateTimePicker.prevMonth': 'Previous month',
  'dateTimePicker.nextMonth': 'Next month',
  'dateTimePicker.hour': 'Hour',
  'dateTimePicker.minute': 'Min',
  'dateTimePicker.today': 'Today',
  'dateTimePicker.clear': 'Clear',

  // Task details
  'detail.title': 'Task details',
  'detail.column': 'Column',
  'detail.returnToTodo': 'Return to To Do',
  'detail.priority': 'Priority',
  'detail.deadline': 'Deadline',
  'detail.deadlineNotSet': 'not set',
  'detail.tags': 'Tags',
  'detail.noTags': 'none',
  'detail.created': 'Created',
  'detail.updated': 'Updated',
  'detail.description': 'Description',
  'detail.copyDescription': 'Copy description',
  'detail.archive': 'Archive',
  'detail.edit': 'Edit',

  // Context menu (right mouse button, v1.33.0)
  'ctx.openDetails': 'Open details',
  'ctx.name': 'Context menu',

  // Task deletion confirmation dialog
  'confirm.deleteTaskTitle': 'Delete task?',
  'confirm.deleteTaskText': 'Task "{title}" will be permanently deleted along with all its data.',
  'confirm.deleteTaskTrashText':
    'The task “{title}” will be moved to the trash — you can restore it from there.',

  // Archive window
  'archive.title': 'Archive of completed tasks',
  'archive.searchPlaceholder': 'Search the archive by title and tags…',
  'archive.searchLabel': 'Search in the archive',
  'archive.untagged': 'No tags',
  'archive.archivedAt': 'archived: {date}',
  'archive.restore': 'Restore to board',
  'archive.restoreAria': 'Restore task "{title}" to the board',
  'archive.deleteForever': 'Delete forever',
  'archive.deleteForeverAria': 'Delete task "{title}" forever',
  'archive.empty': 'The archive is empty — complete tasks and archive them',
  'archive.notFound': 'Nothing found',
  'archive.deleteTitle': 'Delete forever?',
  'archive.deleteText': 'Task "{title}" will be permanently deleted from the archive.',
  // v1.37.0: deleting from the archive with trash enabled is soft
  'archive.deleteToTrash': 'Move to trash',
  'archive.deleteToTrashTitle': 'Move to trash?',
  'archive.deleteToTrashText':
    'The task “{title}” will move from the archive to the trash — you can restore it from there.',
  'archive.deleteToTrashAria': 'Move the task "{title}" to the trash',

  // Trash window (v1.37.0)
  'trash.title': 'Trash',
  'trash.open': 'Open the trash',
  'trash.openCount': 'Open the trash, items: {count}',
  'trash.summary': 'items: {count}',
  'trash.empty': 'The trash is empty — deleted tasks, boards and folders land here',
  'trash.kindTask': 'Task',
  'trash.kindBoard': 'Board',
  'trash.kindFolder': 'Folder',
  'trash.deletedAt': 'deleted: {date}',
  'trash.daysLeft': '{count} {days} left',
  'trash.restore': 'Restore',
  'trash.restoreAria': 'Restore “{name}”',
  'trash.purge': 'Delete permanently',
  'trash.purgeAria': 'Delete “{name}” permanently',
  'trash.purgeTitle': 'Delete permanently?',
  'trash.purgeText':
    'The item “{name}” will be deleted from the trash permanently — with all its contents, if any.',
  'trash.emptyButton': 'Empty the trash',
  'trash.emptyTitle': 'Empty the trash?',
  'trash.emptyText': 'All items in the trash ({count}) will be deleted permanently.',

  // Floating action button (FAB)
  'fab.create': 'Create task',
  'fab.createTitle': 'Create task (Ctrl+N)',

  // Settings window
  'settings.title': 'Settings',
  'settings.appearance': 'Appearance',
  'settings.theme': 'Theme',
  'settings.colorProfile': 'Color profile',
  'settings.colorProfileHint':
    'A ready-made palette on top of the base theme: Default follows the theme setting; Graphite and Glacier pin light mode; Forest and Ocean pin dark mode. Picking a theme mode always returns to Default.',
  'settings.language': 'Language',
  'settings.languageAria': 'Interface language',
  'settings.languageRu': 'Русский',
  'settings.languageEn': 'English',
  'settings.fontFamily': 'Interface font',
  'settings.fontFamilyAria': 'Interface font',
  'settings.fontHint':
    'The font applies to the whole app immediately. Roboto, Inter, JetBrains Mono, Monaspace Neon, OpenMono, Product Sans, IBM Plex Sans and YouTube Marquee are bundled with the app; Segoe UI and SF Pro come from the system.',
  'settings.blurShapeSection': 'Window background blur',
  'settings.blurShape': 'Blur shape',
  'settings.blurShapeAria': 'Window background blur shape',
  'settings.blurShapeCompat': 'Compatible',
  'settings.blurShapeRounded': 'Rounded',
  'settings.blurShapeHint':
    'How the theme background blur is drawn (strength — the “Background blur” slider in the theme editor). Compatible — the reliable rectangular DWM fill: blur always works, and with blur enabled the window becomes square-cornered (the window shape matches the fill — no corner wedges). Rounded follows the window arc; if blur disappears on your Windows build, switch back to compatible. Events are logged to bg-blur.log next to the app database.',
  'settings.fontSystem': 'System',
  'settings.fontSegoe': 'Segoe UI',
  'settings.fontRoboto': 'Roboto',
  'settings.fontInter': 'Inter',
  'settings.fontSfPro': 'SF Pro',
  'settings.fontMonaspace': 'Monaspace Neon',
  'settings.fontJetbrains': 'JetBrains Mono',
  'settings.fontOpenmono': 'OpenMono',
  'settings.fontProductSans': 'Product Sans',
  'settings.fontPlexSans': 'IBM Plex Sans',
  'settings.fontYoutubeMarquee': 'YouTube Marquee',
  'settings.deadlineNotifications': 'Deadline notifications',
  'settings.systemNotifications': 'System notifications',
  'settings.systemNotificationsAria': 'Deadline system notifications',
  'settings.remindBefore': 'Remind me in advance within',
  'settings.thresholdAria': 'Deadline reminder threshold',
  'settings.thresholdHours': '{hours} h',
  'settings.notificationsHint':
    'The main-process watcher checks deadlines every minute; a notification is sent once per task, even when the app is minimized.',
  'settings.data': 'Data',
  'settings.dataHint':
    'Tasks are stored locally: SQLite in the main process (localStorage in the browser).',
  'settings.export': 'Export tasks to JSON',

  // Profile password change ("Security" section)
  'settings.security': 'Security',
  'settings.securityHint':
    'Change the current profile password: confirm the old one and type the new password twice. Other profile data stays intact.',
  'settings.passwordOld': 'Current password',
  'settings.passwordNew': 'New password',
  'settings.passwordRepeat': 'Repeat new password',
  'settings.passwordSubmit': 'Change password',
  'settings.passwordChanging': 'Changing password…',
  'settings.passwordChangedHint': 'Password updated — use the new one at the next sign-in.',
  'settings.dangerZone': 'Danger zone',
  'settings.deleteAll': 'Delete all tasks',
  'settings.resetSettings': 'Reset settings to defaults',
  'settings.resetSettingsHint':
    'Theme, profile, font, language and notifications return to their defaults. Tasks, archive and custom themes are not affected.',
  'settings.about': 'About',
  'settings.version': 'Version',
  'settings.license': 'License',
  'settings.author': 'Author',
  'settings.copyDiagnostics': 'Copy bug report info',
  'settings.openGitHub': 'Open project on GitHub',

  // Custom themes (settings editor)
  'settings.customThemes': 'Custom themes',
  'settings.customThemesHint':
    'A theme sets colors for the app background, task columns, cards, font, modal windows and lists. A new theme starts from the current look; click a card to apply a saved theme; the pencil opens the editor. The copy button on a built-in profile creates a custom theme based on it.',
  'settings.createTheme': 'Create theme',
  'settings.customThemeEmpty':
    'No custom themes yet — create the first one or copy a built-in theme',

  // Sidebar tabs, preview and theme cloning (v1.20.0)
  'settings.tabNotifications': 'Notifications',
  'settings.tabProfile': 'Profile',
  'settings.tabBackup': 'Backup',
  // “Data” tab (v1.37.0): profile trash and retention
  'settings.tabData': 'Data',
  'settings.trashSection': 'Profile trash',
  'settings.trashRetention': 'Trash retention',
  'settings.trashRetentionAria': 'Retention period for deleted items',
  'settings.trashRetentionOff': 'Delete permanently',
  'settings.trashRetention7d': '7 days',
  'settings.trashRetention14d': '14 days',
  'settings.trashRetention30d': '30 days',
  'settings.trashRetention6m': '6 months',
  'settings.trashRetention12m': '12 months',
  'settings.trashHint':
    'Deleted tasks, boards and folders are kept in your profile trash. When the retention period ends, they are removed permanently.',
  'settings.trashHintOff':
    'With “Delete permanently”, items skip the trash — they are erased immediately.',
  'settings.trashOpenHint': 'Restore deleted items or clean out the trash in the trash window.',
  'settings.openTrash': 'Open the trash',
  'settings.previewTitle': 'Component preview',
  'settings.previewHint':
    'This is how interface elements look in the current theme — the preview changes with the theme chosen below.',
  'settings.previewColumn': 'In progress',
  'settings.previewTaskTitle': 'Build the settings window',
  'settings.previewTaskDesc': 'Sidebar, tabs and a theme grid',
  'settings.previewTag': 'design',
  'settings.previewDeadline': 'Jun 12',
  'settings.previewControls': 'Controls',
  'settings.previewToast': 'Task saved',
  'settings.cloneTheme': 'Copy theme “{name}”',
  'settings.cloneSuffix': 'copy',
  'settings.themesSection': 'Themes',
  'settings.langFontSection': 'Language & font',
  'themeEditor.newTitle': 'New theme',
  'themeEditor.editTitle': 'Edit theme',
  'themeEditor.name': 'Name',
  'themeEditor.namePlaceholder': 'e.g. “Work”',
  'themeEditor.colors': 'Colors',
  'themeEditor.color.appBg': 'App background',
  'themeEditor.color.columns': 'Task columns',
  'themeEditor.color.cards': 'Cards',
  'themeEditor.color.font': 'Font',
  'themeEditor.color.modals': 'Modal windows',
  'themeEditor.color.lists': 'Lists',
  'themeEditor.previewHint':
    'Changes show in the preview on the right and on the board behind this window instantly — Save keeps the theme, Cancel restores the previous colors.',
  'themeEditor.preview': 'Preview',
  'themeEditor.duplicate': 'Theme “{name}” already exists',
  'themeEditor.saveFailed': 'Failed to save theme',
  // v1.24.0: editor tabs — settings grouped per surface
  // (color + effects + gradient in one place)
  'themeEditor.tabsLabel': 'Theme sections',
  'themeEditor.tab.base': 'Base',
  'themeEditor.tab.background': 'Background',
  'themeEditor.tab.columns': 'Columns',
  'themeEditor.tab.sidebar': 'Sidebar',
  'themeEditor.tab.details': 'Details',
  'themeEditor.effects': 'Column effects',
  'themeEditor.columnOpacity': 'Background opacity',
  'themeEditor.columnBlur': 'Background blur',
  'themeEditor.effectsHint':
    'Opacity and blur work together — a semi-transparent column over a blurred backdrop looks glassy.',
  // v1.28.0: app background effects — mirrors columns/sidebar
  'themeEditor.bgEffects': 'Background effects',
  'themeEditor.bgOpacity': 'Background opacity',
  'themeEditor.bgBlur': 'Background blur',
  'themeEditor.bgEffectsHint':
    'A semi-transparent background reveals the window — on Windows 10 the desktop shows through. The blur is Gaussian: a blurred desktop glows through the background (the radius is picked by the system); any value above zero turns the blur on, 0 turns it off.',
  'themeEditor.gradientBg': 'Background gradient',
  'themeEditor.gradientColumns': 'Column gradient',
  'themeEditor.gradientTo': 'Second color',
  'themeEditor.gradientAngle': 'Angle',
  'themeEditor.gradientsHint':
    'A gradient extends the solid color: the first color is the surface base, the second color and angle are adjustable.',
  // v1.24.0: sidebar settings mirror the columns
  'themeEditor.sidebarEffects': 'Sidebar effects',
  'themeEditor.sidebarOpacity': 'Background opacity',
  'themeEditor.sidebarBlur': 'Background blur',
  'themeEditor.sidebarEffectsHint':
    'Opacity and blur work together — a semi-transparent sidebar over a blurred backdrop looks glassy.',
  'themeEditor.sidebarGradient': 'Sidebar gradient',
  'themeEditor.deleteTitle': 'Delete theme?',
  'themeEditor.deleteText':
    'Theme “{name}” will be deleted permanently. The board returns to the selected color profile.',
  'settings.deleteAllTitle': 'Delete all tasks?',
  'settings.deleteAllText':
    'All tasks of the profile, including the archive, will be permanently deleted. Board columns and settings will remain.',

  // Toasts (produced by stores and components)
  'toast.profileCreated': 'Profile created',
  'toast.welcomeBack': 'Welcome back, {name}',
  'toast.signedOut': 'You are signed out',
  'toast.taskCreated': 'Task created',

  // Draft of a dismissed task form (v1.34.0)
  'draft.tag': 'draft',
  'draft.defaultTitle': 'Draft',
  'toast.draftSaved': 'Draft saved — tagged "{tag}"',
  'toast.draftSaveFailed': 'Failed to save draft',

  // Edit protection: unsaved changes dialog (v1.35.0)
  'editGuard.title': 'Unsaved changes',
  'editGuard.text': 'Your edits to "{title}" are not saved. Save them before closing?',
  'editGuard.discard': 'Close without saving',
  'editGuard.continue': 'Keep editing',

  // Markdown code blocks: copy button and language label (v1.36.0)
  'markdown.copyCodeAria': 'Copy block code',
  'toast.codeCopied': 'Block code copied to clipboard',
  'toast.codeCopyFailed': 'Failed to copy block code',
  'toast.taskUpdated': 'Changes saved',
  'toast.taskDeleted': 'Task deleted',
  'toast.taskDeleteFailed': 'Failed to delete the task',
  'toast.taskArchived': 'Task archived',
  'toast.archiveFailed': 'Failed to archive the task',
  'toast.nothingToArchive': 'No completed tasks to archive',
  'toast.archivedCount': 'Archived: {count} {tasks}',
  'toast.archiveDoneFailed': 'Failed to archive completed tasks',
  'toast.taskRestored': 'Task restored to the board',
  'toast.restoreFailed': 'Failed to restore the task',
  'toast.tasksLoadFailed': 'Failed to load tasks',
  'toast.moveFailed': 'Failed to move the task',
  'toast.columnsLoadFailed': 'Failed to load columns',
  'toast.columnsReorderFailed': 'Failed to reorder columns',
  'toast.settingsLoadFailed': 'Failed to load settings',
  'toast.settingsSaveFailed': 'Failed to save settings',
  'toast.columnCreated': 'Column created',
  'toast.columnRenamed': 'Column renamed',
  'toast.columnColorFailed': 'Failed to change the column color',
  'toast.tagColorsLoadFailed': 'Failed to load tag colors',
  'toast.tagColorFailed': 'Failed to save the tag color',
  'toast.welcome': 'Welcome to Task Manager',
  'toast.exportDone': 'Export ready: {file}',
  'toast.exportFailed': 'Export failed',
  'toast.passwordChanged': 'Password updated',
  'toast.customThemeSaved': 'Theme “{name}” saved and applied',
  'toast.customThemeDeleted': 'Theme deleted',
  'toast.settingsReset': 'Settings restored to defaults',
  'toast.diagnosticsCopied': 'Bug report info copied',
  'toast.descriptionCopied': 'Description copied to clipboard',
  'toast.customThemeDeleteFailed': 'Failed to delete theme',
  'toast.customThemesLoadFailed': 'Failed to load custom themes',
  'toast.deleteAllDone': 'Tasks deleted: {count}',
  'toast.deleteAllFailed': 'Failed to delete tasks',

  // v1.22.0 — in-app deadline notifications (themed toast)
  'toast.deadlineSoon': 'Deadline approaching: “{title}”',
  'toast.deadlineOverdue': 'Deadline overdue: “{title}”',

  // v1.22.0 — app sidebar
  'sidebar.name': 'Navigation panel',
  'sidebar.collapse': 'Collapse panel',
  'sidebar.expand': 'Expand panel',

  // v1.22.0 — Keyboard shortcuts tab in settings
  'settings.tabHotkeys': 'Keyboard shortcuts',
  'hotkeys.newTask': 'New task',
  'hotkeys.newTaskDesc': 'Opens the card creation form (Cmd on macOS)',
  'hotkeys.search': 'Search tasks',
  'hotkeys.searchDesc': 'Focuses the board search field (Cmd on macOS)',
  'hotkeys.settings': 'Settings',
  'hotkeys.settingsDesc': 'Opens the settings window (Cmd on macOS)',
  'hotkeys.fullscreen': 'Fullscreen mode',
  'hotkeys.fullscreenDesc': 'Hides the title bar; the board takes the whole screen',
  'hotkeys.openDetails': 'Task details',
  'hotkeys.openDetailsDesc': 'When focus is on a card (Tab across the board)',
  'hotkeys.kbdDrag': 'Keyboard drag & drop',
  'hotkeys.kbdDragDesc':
    'Space on a card starts, arrows move between columns, Space drops, Esc cancels',
  'hotkeys.closeWindows': 'Close window',
  'hotkeys.closeWindowsDesc': 'Esc closes modals, menus and dropdowns',
  'hotkeys.hint':
    'Shortcuts only work on the board of a signed-in profile; Ctrl is replaced with Cmd on macOS.',

  // v1.22.0 — theme editor: fine-tuning slots
  'themeEditor.auto': 'Auto',
  'themeEditor.autoReset': 'Reset to Auto (derive from base colors)',
  'themeEditor.groupWindows': 'Windows',
  'themeEditor.groupButtons': 'Buttons and outlines',
  'themeEditor.groupExtras': 'Notifications and title bar',
  'themeEditor.slot.buttons': 'Buttons',
  'themeEditor.slot.taskDetail': 'Task details window',
  'themeEditor.slot.cardForm': 'Card creation window',
  'themeEditor.slot.settingsWindow': 'Settings window',
  'themeEditor.slot.windowOutline': 'Window outlines',
  'themeEditor.slot.columnOutline': 'Column outlines',
  'themeEditor.slot.buttonOutline': 'Button outlines',
  'themeEditor.slot.cardOutline': 'Card outlines',
  'themeEditor.slot.toast': 'Notification toast',
  'themeEditor.slot.titleBar': 'Title bar',
  'themeEditor.slot.sidebar': 'Sidebar background',

  // v1.22.0 — color preview in the picker
  'colorPicker.previewAria': 'Preview: was {from}, now {to}',

  // v1.25.0 — profile editor
  'profile.edit': 'Edit profile',
  'profile.editTitle': 'Profile',
  'profile.nickname': 'Nickname',
  'profile.avatarColor': 'Avatar color (without photo)',
  'profile.uploadPhoto': 'Upload photo',
  'profile.removePhoto': 'Remove photo',
  'profile.updateFailed': 'Failed to save profile',
  'profile.avatarTooLarge': 'Photo is too large — pick another one',
  'profile.avatarInvalid': 'Pick an image file',
  'auth.errorNameEmpty': 'Enter a name',

  // v1.25.0 — sidebar boards tree
  'sidebar.boards': 'Boards',
  'sidebar.noBoards': 'Create your first board',
  'boards.createBoardTitle': 'New board',
  'boards.renameBoardTitle': 'Rename board',
  'boards.createFolderTitle': 'New folder',
  'boards.renameFolderTitle': 'Rename folder',
  'boards.nameLabel': 'Name',
  'boards.boardPlaceholder': 'e.g. Sprint 12',
  'boards.folderPlaceholder': 'e.g. Work',
  'boards.folderLabel': 'Folder',
  'boards.withoutFolder': 'No folder',
  'boards.defaultName': 'My tasks',
  'boards.export': 'Export to archive',
  'boards.moveTo': 'Move to “{name}”',
  'boards.moveToRoot': 'Move to root',
  'boards.menuLabel': 'Board “{name}” menu',
  'boards.folderMenuLabel': 'Folder “{name}” menu',
  'boards.openFolder': 'Expand folder “{name}”',
  'boards.deleteBoardTitle': 'Delete board',
  'boards.deleteBoardText':
    'Delete board “{name}”? All its tasks and attachments will be deleted too — this cannot be undone.',
  'boards.deleteFolderTitle': 'Delete folder',
  'boards.deleteFolderText':
    'Delete folder “{name}”? Its contents (boards and nested folders) will move one level up and keep their tasks.',
  // v1.37.0: confirmations with trash enabled
  'boards.deleteBoardTrashText':
    'Delete board “{name}”? It will move to the trash with its tasks — you can restore it from there.',
  'boards.deleteFolderTrashText':
    'Delete folder “{name}”? The folder, its nested folders, boards and their tasks will move to the trash as a whole — everything can be restored from there.',
  'boards.deleteFailed': 'Failed to delete',
  'boards.moveFailed': 'Failed to move the board',
  'boards.moveFolderFailed': 'Failed to move the folder',
  'boards.createFolderIn': 'New folder inside',
  'boards.saveFailed': 'Failed to save',

  // v1.25.0 — task attachments
  'taskForm.attachments': 'Attachments ({count})',
  'taskForm.pasteHint':
    'Paste a screenshot from the clipboard (Ctrl+V) — in the description it becomes an inline image, in the attachments field — a file. Drag & drop files here as well.',
  'attachments.title': 'Attachments ({count})',
  'attachments.add': 'Attach files',
  'attachments.empty':
    'No files yet. Attach via the button, drag & drop, or paste from the clipboard.',
  'attachments.hint':
    'Files, images and screenshots — up to 10 MB each. Drag & drop or paste from the clipboard (Ctrl+V).',
  'attachments.removeLabel': 'Remove attachment {name}',
  'attachments.openLabel': 'Open attachment {name}',
  'detail.export': 'Export',

  // v1.25.0 — export to archive
  'export.taskTitle': 'Export task',
  'export.boardTitle': 'Export board',
  'export.hintTask':
    'Archive “{name}.zip”: a task file (Markdown or JSON) and a files/ folder with attachments.',
  'export.hintBoard':
    'Archive “{name}.zip”: a folder per task (Markdown/JSON file + files/ with attachments) and a manifest.json summary.',
  'export.format': 'Task file format',
  'export.formatMd': 'Markdown (.md)',
  'export.formatJson': 'JSON (.json)',
  'export.mdHint': 'A readable file: heading, fields as a list, description and attachments.',
  'export.jsonHint': 'Machine-readable task data — for backups and migration.',
  'export.run': 'Save archive',
  'export.running': 'Building archive…',
  'export.done': 'Archive saved: {file}',
  'export.browserDone': 'Archive downloaded: {file}',
  'export.cancelled': 'Export cancelled',
  'export.failed': 'Failed to build the archive',

  // v1.25.0 — new feature toasts
  // File viewer window (v1.39.0): images, text, pdf, video
  'viewer.titleFile': 'File viewer',
  'viewer.titleVideo': 'Video viewer',
  'viewer.loading': 'Opening the file…',
  'viewer.openFailed': 'Failed to open the file',
  'viewer.imageMissing': 'Image is unavailable',
  'viewer.imagePrev': 'Previous image',
  'viewer.imagePrevAria': 'Previous image',
  'viewer.imageNext': 'Next image',
  'viewer.imageNextAria': 'Next image',
  'viewer.zoomIn': 'Zoom in',
  'viewer.zoomInAria': 'Zoom in',
  'viewer.zoomOut': 'Zoom out',
  'viewer.zoomOutAria': 'Zoom out',
  'viewer.fit': 'Fit to window',
  'viewer.fitAria': 'Fit to window',
  'viewer.rotateLeft': 'Rotate left',
  'viewer.rotateLeftAria': 'Rotate left by 90°',
  'viewer.rotateRight': 'Rotate right',
  'viewer.rotateRightAria': 'Rotate right by 90°',
  'viewer.textChars': 'characters: {count}',
  'viewer.textPreview': 'Preview',
  'viewer.textSaved': 'File saved',
  'viewer.textSaveFailed': 'Failed to save the file',
  'viewer.textAreaAria': 'Text of the file {name}',
  'viewer.textNotUtf8': 'The file is not UTF-8 — opened read-only',
  'viewer.localReadOnly': 'A file from this computer is opened read-only',
  'viewer.localUnsupported':
    'Files from this computer open in the app (Electron), not in the browser',
  'viewer.localNotFound': 'The file was not found or is not readable',
  'viewer.videoAria': 'Video {name}',

  // Video links in descriptions (v1.39.0): player card
  'markdown.videoTitle': 'Video: {host}',
  'markdown.videoOpen': 'Watch in the app window',
  'markdown.videoOpenAria': 'Open the video {url} in the app window',
  'markdown.videoThumbAlt': 'Video thumbnail {host}',

  'toast.profileUpdated': 'Profile updated',
  'toast.boardsLoadFailed': 'Failed to load boards',
  'toast.boardCreated': 'Board created',
  'toast.boardRenamed': 'Board renamed',
  'toast.boardDeleted': 'Board deleted',
  'toast.boardDeletedSwitched': 'Board deleted — switched to another one',
  'toast.boardDeletedRecreated': 'Last board deleted — a new “My tasks” was created',
  'toast.folderCreated': 'Folder created',
  'toast.folderRenamed': 'Folder renamed',
  'toast.folderDeleted': 'Folder deleted — boards moved to the root',
  // v1.37.0 — trash
  'toast.taskTrashed': 'Task moved to the trash',
  'toast.boardTrashed': 'Board moved to the trash',
  'toast.boardTrashedRecreated': 'Last board moved to the trash — a new “My tasks” was created',
  'toast.folderTrashed': 'Folder moved to the trash',
  'toast.trashLoadFailed': 'Failed to load the trash',
  'toast.trashRestored': 'Restored from the trash',
  'toast.trashRestoreFailed': 'Failed to restore from the trash',
  'toast.trashPurged': 'Deleted permanently',
  'toast.trashPurgeFailed': 'Failed to delete permanently',
  'toast.trashEmptied': 'Trash emptied — removed: {count}',
  'toast.trashEmptyFailed': 'Failed to empty the trash',
  'toast.attachmentReadFailed': 'Failed to read the file',
  'toast.attachmentSaveFailed': 'Failed to save the attachment',
  'toast.attachmentDeleteFailed': 'Failed to delete the attachment',
  'toast.attachmentsSaveFailed': 'Task saved, but some attachments were not',
  'board.taskCount': 'tasks: {count}',
};

/** Словари по языкам (индексация языком из Settings.language). */
export const dictionaries: Record<Language, Record<TranslationKey, string>> = { ru, en };

/** Параметры подстановки в шаблон строки перевода. */
export type TranslationParams = Record<string, string | number>;

/**
 * Подставляет параметры вида {name} в шаблон строки перевода.
 * Неизвестное имя параметра остаётся как есть (легко заметить в UI).
 * @param template шаблон с плейсхолдерами {name}
 * @param params значения параметров
 * @returns строка с подставленными значениями
 */
function interpolate(template: string, params: TranslationParams): string {
  return template.replace(/\{(\w+)\}/g, (placeholder, name: string) =>
    name in params ? String(params[name]) : placeholder,
  );
}

/**
 * Чистая функция перевода: строка словаря для языка с подстановкой
 * параметров {param}. Неизвестный ключ (типически невозможен, но
 * защита от динамических ключей) возвращается как есть.
 * @param language язык интерфейса
 * @param key ключ перевода (типизирован по русскому словарю)
 * @param params значения для подстановки вместо {param}
 * @returns переведённая строка
 */
export function t(language: Language, key: TranslationKey, params?: TranslationParams): string {
  const dictionary = dictionaries[language] ?? dictionaries[DEFAULT_LANGUAGE];
  const template = dictionary[key] ?? key;
  return params ? interpolate(template, params) : template;
}

/**
 * Текущий язык интерфейса для не-React контекстов (тосты формируются
 * в actions сторов без хуков). Читает settingsStore.getState() —
 * до загрузки настроек это дефолт 'ru'.
 * @returns язык из settingsStore (дефолт при отсутствии значения)
 */
export function getCurrentLanguage(): Language {
  const language = useSettingsStore.getState().settings.language;
  return dictionaries[language] ? language : DEFAULT_LANGUAGE;
}

/** Переводчик, замкнутый на конкретный язык (результат useTranslation). */
export type Translator = (key: TranslationKey, params?: TranslationParams) => string;

/**
 * Хук перевода для React-компонентов: подписывается на язык из
 * settingsStore, поэтому смена языка в настройках мгновенно
 * перерисовывает весь интерфейс. Возвращает замкнутый t(key, params)
 * с текущим языком и сам язык (для Intl-форматирования дат).
 */
export function useTranslation(): { t: Translator; language: Language } {
  const language = useSettingsStore((s) => s.settings.language);
  const translate = useCallback(
    (key: TranslationKey, params?: TranslationParams) => t(language, key, params),
    [language],
  );
  return { t: translate, language };
}
// ============================================================
// [END: Словарь переводов интерфейса (ru/en)]
// ============================================================
