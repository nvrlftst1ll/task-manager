// ============================================================
// [START: Unit-тесты словаря переводов (src/lib/i18n.ts)]
// Проверяется паритет ключей ru/en (тип Record гарантирует его на
// компиляции — тест фиксирует контракт для рантайма), подстановка
// {param}, поведение t с неизвестным ключом и валидность языков.
// ============================================================
import { describe, expect, it } from 'vitest';
import { dictionaries, t, type TranslationKey } from '../../src/lib/i18n';
import { DEFAULT_LANGUAGE, LANGUAGES, type Language } from '../../src/types';

describe('Словарь переводов — паритет ключей', () => {
  it('множества ключей ru и en совпадают', () => {
    const ruKeys = Object.keys(dictionaries.ru).sort();
    const enKeys = Object.keys(dictionaries.en).sort();
    expect(enKeys).toEqual(ruKeys);
  });

  it('нет пустых строк в словарях', () => {
    for (const language of LANGUAGES) {
      for (const [key, value] of Object.entries(dictionaries[language])) {
        expect(value.length > 0, `пустое значение "${key}" (${language})`).toBe(true);
      }
    }
  });

  it('словарь содержит ключи, которые используют компоненты', () => {
    const requiredKeys: TranslationKey[] = [
      'common.cancel',
      'common.close',
      'common.save',
      'auth.signInButton',
      'auth.signUpTab',
      'auth.errorEmail',
      'auth.errorInvalidCredentials',
      'auth.passwordsMismatch',
      'profile.signOut',
      'profile.since',
      'onboarding.start',
      'theme.light',
      'theme.dark',
      'theme.system',
      'priority.low',
      'priority.medium',
      'priority.high',
      'board.newTask',
      'board.addColumn',
      'board.resetFilters',
      'search.placeholder',
      'filter.allColumns',
      'filter.anyPriority',
      'filter.allTags',
      'filter.allDates',
      'card.overdue',
      'card.done',
      'column.rename',
      'column.empty',
      'column.archiveDone',
      'trash.title',
      'trash.open',
      'trash.restore',
      'trash.purge',
      'trash.emptyButton',
      'trash.daysLeft',
      'settings.tabData',
      'settings.trashRetention',
      'settings.trashRetentionOff',
      'settings.openTrash',
      'column.archiveNotAvailable',
      'column.archiveNothing',
      'color.custom',
      'colorPicker.apply',
      'colorPicker.svAria',
      'columnForm.newTitle',
      'columnForm.duplicate',
      'columnConfirm.title',
      'taskForm.newTitle',
      'taskForm.create',
      'taskForm.markdownHint',
      'detail.title',
      'detail.returnToTodo',
      'detail.copyDescription',
      'ctx.openDetails',
      'ctx.name',
      'draft.tag',
      'draft.defaultTitle',
      'toast.draftSaved',
      'editGuard.title',
      'editGuard.discard',
      'editGuard.continue',
      'markdown.copyCodeAria',
      'toast.codeCopied',
      'confirm.deleteTaskTitle',
      'archive.title',
      'archive.restore',
      'archive.deleteForever',
      'archive.untagged',
      'fab.create',
      'fab.createTitle',
      'settings.title',
      'settings.appearance',
      'settings.language',
      'settings.systemNotifications',
      'settings.export',
      'settings.dangerZone',
      'settings.deleteAll',
      'toast.taskCreated',
      'toast.archivedCount',
      'toast.welcomeBack',
      'toast.deleteAllDone',
    ];
    for (const key of requiredKeys) {
      expect(dictionaries.ru[key], `нет ключа "${key}" в ru`).toBeTruthy();
      expect(dictionaries.en[key], `нет ключа "${key}" в en`).toBeTruthy();
    }
  });
});

describe('t — перевод и подстановка параметров', () => {
  it('возвращает строку русского словаря для ru', () => {
    expect(t('ru', 'common.cancel')).toBe('Отмена');
    expect(t('ru', 'board.addColumn')).toBe('Добавить столбец');
  });

  it('возвращает строку английского словаря для en', () => {
    expect(t('en', 'common.cancel')).toBe('Cancel');
    expect(t('en', 'board.addColumn')).toBe('Add column');
  });

  it('подставляет параметры {param} в шаблон', () => {
    expect(t('ru', 'auth.errorPassword', { min: 6 })).toBe('Пароль: не меньше 6 символов');
    expect(t('en', 'auth.errorPassword', { min: 6 })).toBe('Password: at least 6 characters');
    expect(t('ru', 'search.showing', { visible: 3, total: 12 })).toBe('Показано: 3 из 12');
    expect(t('en', 'search.showing', { visible: 3, total: 12 })).toBe('Showing: 3 of 12');
  });

  it('несколько параметров подставляются одновременно', () => {
    expect(t('ru', 'taskForm.tags', { count: 2, max: 10 })).toBe('Теги (2/10)');
    expect(t('en', 'taskForm.tags', { count: 2, max: 10 })).toBe('Tags (2/10)');
  });

  it('неизвестный параметр остаётся плейсхолдером как есть', () => {
    expect(t('ru', 'search.showing', { visible: 1 })).toBe('Показано: 1 из {total}');
  });

  it('без параметров строка возвращается без изменений', () => {
    expect(t('en', 'toast.welcomeBack', undefined)).toBe('Welcome back, {name}');
  });

  it('неизвестный ключ (edge, динамические ключи) возвращается как есть', () => {
    expect(t('ru', 'definitely.not.a.key' as TranslationKey)).toBe('definitely.not.a.key');
    expect(t('en', 'definitely.not.a.key' as TranslationKey)).toBe('definitely.not.a.key');
  });
});

describe('Языки интерфейса — валидность', () => {
  it('дефолтный язык — русский', () => {
    expect(DEFAULT_LANGUAGE).toBe('ru');
  });

  it('поддерживаются ровно ru и en', () => {
    expect([...LANGUAGES]).toEqual(['ru', 'en']);
  });

  it('у каждого языка из LANGUAGES есть словарь', () => {
    for (const language of LANGUAGES as readonly Language[]) {
      expect(Object.keys(dictionaries[language]).length).toBeGreaterThan(0);
    }
  });
});
// ============================================================
// [END: Unit-тесты словаря переводов]
// ============================================================
