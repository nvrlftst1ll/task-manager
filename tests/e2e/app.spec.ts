// ============================================================
// [START: E2E-тесты (Playwright + Electron)]
// Запускаются ЛОКАЛЬНО (нужен дисплей и собранное приложение):
//   npm run test:e2e   (= npm run build && npx playwright test)
// и НА CI (GitHub Actions, job e2e): приложение стартует в
// виртуальном дисплее xvfb, при этом CI=true добавляет флаги
// --no-sandbox / --disable-gpu (без них headless-запуск падает).
// Покрытие: запуск, авторизация, онбординг, создание задачи, FAB,
// поиск, создание столбца, цвета (тег из палитры в деталях +
// столбец из меню «⋮»), настройки (шестерёнка + смена темы; v1.20.0 —
// сайдбар-вкладки, клон профиля в свою тему, сетка квадратных
// карточек), полноэкранный режим (F11), прокрутка столбцов колесом
// мыши, выход из профиля; v1.31.1 — кнопка копирования описания
// (реальный буфер обмена читается из главного процесса, включая
// перелив за лимит 10000); v1.32.1 — та же кнопка в деталях задачи
// (буфер получает исходный Markdown-текст поля); v1.33.0 —
// контекстные меню по правой кнопке (карточка, столбец, доска
// сайдбара, фон доски; поля ввода уходят нативному меню main —
// его содержимое ОС-уровня, проверяется руками); v1.34.0 —
// черновик незакрытой формы создания (тег «черновик»); v1.35.0 —
// диалог несохранённых правок при редактировании; v1.36.0 —
// код-блоки Markdown (метка языка + копирование) и Tab в поле
// описания. Drag & drop проверяется вручную (см. readme,
// раздел «Тесты»). Локально этот файл НЕ запускается — держим код
// логически корректным под текущую структуру доски.
// ============================================================
import { test, expect } from '@playwright/test';
import { _electron as electron } from 'playwright';
import type { ElectronApplication, Page } from 'playwright';
import * as fs from 'node:fs';

// На CI Electron работает в xvfb: сандбокс и GPU недоступны
const CI_ARGS = process.env.CI ? ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'] : [];

/** Единая точка запуска приложения для всех тестов. */
async function launchApp(): Promise<ElectronApplication> {
  return electron.launch({ args: ['.', ...CI_ARGS] });
}

/**
 * Главное окно приложения — страница index.html, не окно заставки
 * (splash.html, v1.17.0). firstWindow() здесь недетерминирован:
 * при старте создаются два окна почти одновременно, и драйвер
 * Playwright добавляет их в случайном порядке. Выбираем окно по
 * URL (dev — localhost…/index.html, прод — file://…/dist/index.html),
 * опрашивая список окон: у только что созданного окна url() ещё
 * about:blank, поэтому подписка на событие 'window' могла бы
 * повиснуть — опрос надёжнее.
 * @param app запущенное приложение
 */
async function mainWindow(app: ElectronApplication): Promise<Page> {
  const byUrl = (page: Page) => page.url().includes('index.html');
  const deadline = Date.now() + 30_000;
  for (;;) {
    const found = app.windows().find(byUrl);
    if (found) return found;
    if (Date.now() > deadline) {
      throw new Error('Главное окно приложения (index.html) не появилось за 30 с');
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

/**
 * Проходит локальную авторизацию и онбординг. Идемпотентен: если сессия
 * уже восстановлена из userData (повторный прогон в том же окружении),
 * регистрация пропускается; если онбординг для профиля уже пройден
 * (или профиль унаследовал глобальный флаг), модалка не трогается.
 * @param window первое окно приложения
 * @returns почта зарегистрированного профиля либо null, если сессия
 *          была восстановлена (почта профиля прогону неизвестна)
 */
async function signInAndOnboard(window: Page): Promise<string | null> {
  // Экран входа показывается только без активной сессии
  const emailField = window.getByPlaceholder('например, anna@example.com');
  if (await emailField.isVisible({ timeout: 3000 }).catch(() => false)) {
    // Регистрация: уникальная почта на каждый прогон
    await window.getByRole('tab', { name: 'Регистрация' }).click();
    const email = `user-${Date.now()}-${Math.random().toString(16).slice(2, 6)}@test.local`;
    await emailField.fill(email);
    await window.getByPlaceholder('Не меньше 6 символов').fill('e2e-password');
    await window.getByPlaceholder('Повторите пароль').fill('e2e-password');
    await window.getByRole('button', { name: 'Создать профиль' }).click();

    // Профиль активирован — карточка входа уходит из DOM
    await expect(window.locator('.auth-card')).toHaveCount(0, { timeout: 5000 });
    await completeOnboarding(window);
    return email;
  }

  await completeOnboarding(window);
  return null;
}

/** Прогоняет онбординг, если модалка показывается для профиля. */
async function completeOnboarding(window: Page): Promise<void> {
  const startButton = window.getByRole('button', { name: 'Начать работу' });
  if (await startButton.isVisible({ timeout: 3000 }).catch(() => false)) {
    await startButton.click();
  }
}

/**
 * Кнопка отправки формы создания задачи, скоупится в диалог
 * «Новая задача». Без скоупа строгий режим Playwright находит ДВЕ
 * кнопки «Создать задачу»: сабмит формы и FAB (aria-label) — FAB
 * остаётся в DOM под оверлеем модалки, getByRole не фильтрует по
 * видимости (ERR-010/ERR-012). Скоуп по dialog выделяет сабмит
 * однозначно и не зависит от остальных окон приложения.
 */
function taskFormSubmitButton(window: Page) {
  return window
    .getByRole('dialog', { name: 'Новая задача' })
    .getByRole('button', { name: 'Создать задачу' });
}

test('приложение запускается и показывает кастомный title bar', async () => {
  const app = await launchApp();
  const window = await mainWindow(app);
  await window.waitForLoadState('domcontentloaded');

  await expect(window.locator('.titlebar__title')).toHaveText('Task Manager');

  await app.close();
});

test('регистрация нового профиля с уникальной почтой открывает доску', async () => {
  const app = await launchApp();
  const window = await mainWindow(app);
  await window.waitForLoadState('domcontentloaded');

  await signInAndOnboard(window);

  // Профиль вошёл: чип профиля в сайдбаре (v1.22.0), пустое состояние на месте
  await expect(window.locator('.sidebar-profile')).toBeVisible({ timeout: 5000 });
  await expect(window.locator('.auth-card')).toHaveCount(0);

  await app.close();
});

test('онбординг (первый запуск) → создание задачи → карточка в To Do', async () => {
  const app = await launchApp();
  const window = await mainWindow(app);
  await window.waitForLoadState('domcontentloaded');

  await signInAndOnboard(window);

  // Пустое состояние → кнопка создания
  const newTaskButton = window.getByRole('button', { name: 'Новая задача', exact: true });
  if (await newTaskButton.isVisible({ timeout: 3000 }).catch(() => false)) {
    await newTaskButton.click();
  } else {
    // задачи уже есть (повторный прогон) — открываем форму хоткеем
    await window.keyboard.press('Control+n');
  }

  const uniqueTitle = `E2E-задача-${Date.now()}`;
  await window.getByPlaceholder('Что нужно сделать?').fill(uniqueTitle);
  await taskFormSubmitButton(window).click();

  // Карточка появилась в столбце To Do (v1.42.0: id столбцов доски
  // — uuid, локатор по заголовку столбца)
  const todoColumn = window.locator('.board-col', { hasText: 'To Do' });
  await expect(todoColumn.getByText(uniqueTitle)).toBeVisible({ timeout: 5000 });

  await app.close();
});

test('FAB открывает форму создания задачи', async () => {
  const app = await launchApp();
  const window = await mainWindow(app);
  await window.waitForLoadState('domcontentloaded');

  await signInAndOnboard(window);

  // После онбординга FAB виден в правом нижнем углу — в том числе
  // на пустой доске (кнопка empty-state «Новая задача» — отдельный
  // сценарий, она остаётся на месте)
  const fab = window.getByRole('button', { name: 'Создать задачу', exact: true });
  await expect(fab).toBeVisible({ timeout: 5000 });

  // Клик по FAB открывает модальную форму (тот же селектор поля,
  // что и в тестах через Ctrl+N). Локатор вычисляем ДО открытия
  // формы: у кнопки отправки формы то же доступное имя
  // «Создать задачу» — после открытия появился бы неоднозначный матч
  await fab.click();
  await expect(window.getByPlaceholder('Что нужно сделать?')).toBeVisible({ timeout: 5000 });

  // Форму закрываем — FAB остаётся на доске: модалка лишь
  // перекрывала его оверлеем, а не размонтировала
  await window.keyboard.press('Escape');
  await expect(window.getByPlaceholder('Что нужно сделать?')).toHaveCount(0);
  await expect(fab).toBeVisible({ timeout: 5000 });

  await app.close();
});

test('поиск фильтрует доску', async () => {
  const app = await launchApp();
  const window = await mainWindow(app);
  await window.waitForLoadState('domcontentloaded');

  await signInAndOnboard(window);

  const uniqueTitle = `E2E-поиск-${Date.now()}`;
  await window.keyboard.press('Control+n');
  await window.getByPlaceholder('Что нужно сделать?').fill(uniqueTitle);
  await taskFormSubmitButton(window).click();
  await expect(window.getByText(uniqueTitle).first()).toBeVisible({ timeout: 5000 });

  // Ctrl+F → поиск: находим свою задачу
  await window.keyboard.press('Control+f');
  await window.getByPlaceholder(/Поиск по названию/).fill(uniqueTitle);
  await expect(window.locator('.task-card')).toHaveCount(1, { timeout: 5000 });

  await app.close();
});

test('создание пользовательского столбца через плитку «Добавить столбец»', async () => {
  const app = await launchApp();
  const window = await mainWindow(app);
  await window.waitForLoadState('domcontentloaded');

  await signInAndOnboard(window);

  // Если задач нет — создаём одну, чтобы доска с плиткой была видна
  const newTaskButton = window.getByRole('button', { name: 'Новая задача', exact: true });
  if (await newTaskButton.isVisible({ timeout: 3000 }).catch(() => false)) {
    await newTaskButton.click();
    await window.getByPlaceholder('Что нужно сделать?').fill(`E2E-столбец-${Date.now()}`);
    await taskFormSubmitButton(window).click();
    await expect(window.locator('.task-card').first()).toBeVisible({ timeout: 5000 });
  }

  const uniqueColumn = `E2E-столбец-${Date.now()}`;
  await window.locator('.board-add').click();
  await window.getByPlaceholder('Например: Ревью').fill(uniqueColumn);
  await window.getByRole('button', { name: 'Создать', exact: true }).click();

  // Новый столбец появился в конце доски с уникальным названием
  const createdColumn = window.locator('.board-col', { hasText: uniqueColumn });
  await expect(createdColumn).toBeVisible({ timeout: 5000 });
  await expect(createdColumn.locator('.board-col__empty')).toBeVisible();

  await app.close();
});

test('архивация выполненной задачи и возврат из архива', async () => {
  const app = await launchApp();
  const window = await mainWindow(app);
  await window.waitForLoadState('domcontentloaded');

  await signInAndOnboard(window);

  // Создаём задачу, открываем детали и переносим в столбец Done
  const uniqueTitle = `E2E-архив-${Date.now()}`;
  await window.keyboard.press('Control+n');
  await window.getByPlaceholder('Что нужно сделать?').fill(uniqueTitle);
  await taskFormSubmitButton(window).click();
  await expect(window.locator('.task-card', { hasText: uniqueTitle })).toBeVisible({
    timeout: 5000,
  });

  await window.locator('.task-card', { hasText: uniqueTitle }).first().click();
  // Селект столбца в стиле shadcn: триггер-кнопка → пункт списка.
  // Скоупим по диалогу деталей: у закрывающейся формы задачи
  // (выходная анимация v1.21.0) такой же aria-label у селекта столбца
  await window.getByRole('dialog', { name: 'Детали задачи' }).getByLabel('Столбец задачи').click();
  await window.getByRole('option', { name: 'Done', exact: true }).click();
  // Задача выполнена (в isDone-столбце) → в деталях появляется «В архив»
  await window.getByRole('button', { name: 'В архив', exact: true }).click();

  // Задача ушла с доски
  await expect(window.locator('.task-card', { hasText: uniqueTitle })).toHaveCount(0, {
    timeout: 5000,
  });

  // Открываем архив: задача в списке (без тегов — группа «Без тегов»).
  // Точное имя (aria-label тулбара): у закрывающегося модала деталей
  // (v1.21.0 — выходная анимация 160 мс) кнопка «В архив» ещё в DOM
  // и substring-матч «Архив» ловил бы строгую неоднозначность
  await window.getByRole('button', { name: 'Открыть архив' }).click();
  const archivedRow = window.locator('.archive__row', { hasText: uniqueTitle });
  await expect(archivedRow).toBeVisible({ timeout: 5000 });

  // Возвращаем задачу на доску — она появляется в столбце Done
  await archivedRow.getByRole('button', { name: /^Вернуть задачу/ }).click();
  await expect(
    window.locator('.board-col', { hasText: 'Done' }).getByText(uniqueTitle),
  ).toBeVisible({
    timeout: 5000,
  });

  // Закрываем окно архива
  await window.getByRole('button', { name: 'Закрыть', exact: true }).click();

  await app.close();
});

test('массовая архивация выполненных из меню столбца', async () => {
  const app = await launchApp();
  const window = await mainWindow(app);
  await window.waitForLoadState('domcontentloaded');

  await signInAndOnboard(window);

  // Создаём задачу и переносим её в столбец Done через детали
  const uniqueTitle = `E2E-меню-архив-${Date.now()}`;
  await window.keyboard.press('Control+n');
  await window.getByPlaceholder('Что нужно сделать?').fill(uniqueTitle);
  await taskFormSubmitButton(window).click();
  await expect(window.locator('.task-card', { hasText: uniqueTitle })).toBeVisible({
    timeout: 5000,
  });

  await window.locator('.task-card', { hasText: uniqueTitle }).first().click();
  // Селект столбца в стиле shadcn: триггер-кнопка → пункт списка
  // (скоуп по диалогу деталей — см. тест архивации выше)
  await window.getByRole('dialog', { name: 'Детали задачи' }).getByLabel('Столбец задачи').click();
  await window.getByRole('option', { name: 'Done', exact: true }).click();
  await window.keyboard.press('Escape'); // закрываем детали — дальше работаем с доской
  const doneColumn = window.locator('.board-col', { hasText: 'Done' });
  await expect(doneColumn.getByText(uniqueTitle)).toBeVisible({ timeout: 5000 });

  // Меню «⋮» столбца Done → «Все выполненные (N)». N считаем по факту:
  // сессия профиля восстанавливается из userData, и в Done могут
  // остаться задачи предыдущих тестов (например, возвращённая из
  // архива в тесте выше) — пункт обязан показывать фактическое число
  const doneCount = await doneColumn.locator('.task-card').count();
  await doneColumn.getByRole('button', { name: 'Меню столбца Done' }).click();
  await doneColumn.getByRole('menuitem', { name: `Все выполненные (${doneCount})` }).click();

  // Задача ушла с доски в архив — карточки больше нет
  await expect(window.locator('.task-card', { hasText: uniqueTitle })).toHaveCount(0, {
    timeout: 5000,
  });

  await app.close();
});

test('markdown-описание рендерится в деталях как разметка, а не сырой текст', async () => {
  const app = await launchApp();
  const window = await mainWindow(app);
  await window.waitForLoadState('domcontentloaded');

  await signInAndOnboard(window);

  // Создаём задачу с Markdown-описанием: инлайн-разметка + чек-лист
  const uniqueTitle = `E2E-markdown-${Date.now()}`;
  await window.keyboard.press('Control+n');
  await window.getByPlaceholder('Что нужно сделать?').fill(uniqueTitle);
  await window
    .getByPlaceholder('Детали, ссылки, критерии готовности…')
    .fill('**жирный** и `код`\n\n- [ ] первый\n- [ ] второй');
  await taskFormSubmitButton(window).click();

  // Открываем детали по клику на карточку
  await window.locator('.task-card', { hasText: uniqueTitle }).first().click();

  // Разметка отрендерена элементами: strong и инлайн-код,
  // сырых символов ** и ` в деталях нет
  const descBlock = window.locator('.detail__desc');
  await expect(descBlock.locator('strong')).toHaveText('жирный');
  await expect(descBlock.locator('.markdown__code')).toHaveText('код');
  await expect(descBlock).not.toContainText('**');

  // Чек-боксы чек-листа интерактивны: клик переключает маркер [ ]/[x]
  // в описании (updateTask → модал перерисовывается с новым текстом —
  // чек-бокс визуально включается, модал не закрывается и не
  // перемонтируется). nth вместо first там, где важен порядок
  const checkboxes = descBlock.locator('.markdown__checkbox');
  await expect(checkboxes).toHaveCount(2);
  await expect(checkboxes.first()).not.toBeChecked();

  // Включаем первый: [ ] → [x], второй остаётся выключенным
  await checkboxes.first().click();
  await expect(checkboxes.first()).toBeChecked();
  await expect(checkboxes.nth(1)).not.toBeChecked();

  // Выключаем обратно: полный цикл [ ] → [x] → [ ] персистится
  await checkboxes.first().click();
  await expect(checkboxes.first()).not.toBeChecked();

  await app.close();
});

test('кнопка копирования под полем описания кладёт текст в буфер (v1.31.1)', async () => {
  const app = await launchApp();
  const window = await mainWindow(app);
  await window.waitForLoadState('domcontentloaded');

  await signInAndOnboard(window);

  // Пустое описание — копировать нечего: кнопка под правым нижним
  // углом поля отключена
  await window.keyboard.press('Control+n');
  const form = window.getByRole('dialog', { name: 'Новая задача' });
  const copyButton = form.getByRole('button', { name: 'Скопировать описание' });
  await expect(copyButton).toBeVisible();
  await expect(copyButton).toBeDisabled();

  // Описание с уникальным текстом — кнопка активируется
  await window.getByPlaceholder('Что нужно сделать?').fill(`E2E-копия-${Date.now()}`);
  const description = `План вылета ${Date.now()}`;
  await window.getByPlaceholder('Детали, ссылки, критерии готовности…').fill(description);
  await expect(copyButton).toBeEnabled();

  // Клик — тост успеха; главный процесс видит текст в буфере
  await copyButton.click();
  await expect(
    window.locator('.toast--success', { hasText: 'Описание скопировано в буфер обмена' }),
  ).toBeVisible();
  expect(await app.evaluate(({ clipboard }) => clipboard.readText())).toBe(description);

  // Перелив за лимит (v1.31.0) копируется целиком: поле держит
  // 10000 символов, излишек уехал в «Описание-продолжение.txt» —
  // буфер обязан вернуть весь вставленный текст, а не обрезанное
  // поле (проверка тоста повторно опущена: он уже показан выше)
  const longText = `Л${'а'.repeat(11998)}!`;
  await window.getByPlaceholder('Детали, ссылки, критерии готовности…').fill(longText);
  await expect(
    window.locator('.toast--info', { hasText: 'Описание-продолжение.txt' }),
  ).toBeVisible();
  await copyButton.click();
  expect(await app.evaluate(({ clipboard }) => clipboard.readText())).toBe(longText);

  await app.close();
});

test('кнопка копирования описания в деталях задачи кладёт текст в буфер (v1.32.1)', async () => {
  const app = await launchApp();
  const window = await mainWindow(app);
  await window.waitForLoadState('domcontentloaded');
  await signInAndOnboard(window);

  // Задача с Markdown-описанием: кнопка в деталях обязана положить
  // в буфер ИСХОДНЫЙ текст поля (с маркерами ** и чек-листами),
  // а не отрендеренную разметку
  const uniqueTitle = `E2E-детали-копия-${Date.now()}`;
  await window.keyboard.press('Control+n');
  await window.getByPlaceholder('Что нужно сделать?').fill(uniqueTitle);
  const description = `План вылета **${Date.now()}**\n\n- [ ] первый\n- [x] второй`;
  await window.getByPlaceholder('Детали, ссылки, критерии готовности…').fill(description);
  await taskFormSubmitButton(window).click();
  await expect(window.locator('.task-card', { hasText: uniqueTitle })).toBeVisible({
    timeout: 5000,
  });

  // Детали: кнопка видна под блоком описания (блок рендерится только
  // на непустом описании — отдельного состояния «отключена» нет)
  await window.locator('.task-card', { hasText: uniqueTitle }).first().click();
  const dialog = window.getByRole('dialog', { name: 'Детали задачи' });
  const copyButton = dialog.getByRole('button', { name: 'Скопировать описание' });
  await expect(copyButton).toBeVisible();

  // Клик — тост успеха; главный процесс читает из буфера исходник
  await copyButton.click();
  await expect(
    window.locator('.toast--success', { hasText: 'Описание скопировано в буфер обмена' }),
  ).toBeVisible();
  expect(await app.evaluate(({ clipboard }) => clipboard.readText())).toBe(description);

  await app.close();
});

test('контекстное меню по правой кнопке: карточка, столбец, сайдбар, фон доски (v1.33.0)', async () => {
  const app = await launchApp();
  const window = await mainWindow(app);
  await window.waitForLoadState('domcontentloaded');
  await signInAndOnboard(window);

  // Задача на доске
  const uniqueTitle = `E2E-ctx-${Date.now()}`;
  await window.keyboard.press('Control+n');
  await window.getByPlaceholder('Что нужно сделать?').fill(uniqueTitle);
  await taskFormSubmitButton(window).click();
  const card = window.locator('.task-card', { hasText: uniqueTitle });
  await expect(card).toBeVisible({ timeout: 5000 });

  // 1. Правый клик по карточке: меню быстрых действий у курсора.
  // В To Do задача не выполнена — пункта «В архив» нет
  await card.first().click({ button: 'right' });
  const ctx = window.locator('.ctx-menu');
  await expect(ctx).toBeVisible();
  await expect(ctx.getByRole('menuitem', { name: 'Открыть детали' })).toBeVisible();
  await expect(ctx.getByRole('menuitem', { name: 'Редактировать' })).toBeVisible();
  await expect(ctx.getByRole('menuitem', { name: 'Экспорт' })).toBeVisible();
  await expect(ctx.getByRole('menuitem', { name: 'Удалить', exact: true })).toBeVisible();
  await expect(ctx.getByRole('menuitem', { name: 'В архив' })).toHaveCount(0);

  // «Открыть детали» открывает окно деталей этой задачи
  await ctx.getByRole('menuitem', { name: 'Открыть детали' }).click();
  const details = window.getByRole('dialog', { name: 'Детали задачи' });
  await expect(details).toBeVisible();
  await expect(details.locator('.detail__title')).toHaveText(uniqueTitle);
  await window.keyboard.press('Escape');
  await expect(details).toHaveCount(0, { timeout: 5000 });

  // 2. Правый клик по столбцу: то же тело, что у «⋮» (действия,
  // секции цвета и архивации) — проверяем действия и свотчи
  await window.locator('.board-col__head').first().click({ button: 'right' });
  await expect(ctx.getByRole('menuitem', { name: 'Переименовать' })).toBeVisible();
  await expect(ctx.locator('.board-col__swatches .board-col__swatch')).toHaveCount(6);
  await ctx.getByRole('menuitem', { name: 'Переименовать' }).click();
  const renameColumn = window.getByRole('dialog', { name: 'Переименование столбца' });
  await expect(renameColumn).toBeVisible();
  await window.keyboard.press('Escape');
  await expect(renameColumn).toHaveCount(0, { timeout: 5000 });

  // 3. Правый клик по доске в сайдбаре: пункты мини-меню «⋮»
  await window.locator('.sidebar-board').first().click({ button: 'right' });
  await expect(ctx.getByRole('menuitem', { name: 'Переименовать' })).toBeVisible();
  await ctx.getByRole('menuitem', { name: 'Переименовать' }).click();
  const renameBoard = window.getByRole('dialog', { name: 'Переименовать доску' });
  await expect(renameBoard).toBeVisible();
  await window.keyboard.press('Escape');
  await expect(renameBoard).toHaveCount(0, { timeout: 5000 });

  // 4. Правый клик по фону доски (клик мимо столбцов — плитка
  // «Добавить столбец»): меню создания
  await window.locator('.board-add').click({ button: 'right' });
  await expect(ctx.getByRole('menuitem', { name: 'Новая задача' })).toBeVisible();
  await expect(ctx.getByRole('menuitem', { name: 'Добавить столбец' })).toBeVisible();
  await ctx.getByRole('menuitem', { name: 'Новая задача' }).click();
  const newTaskForm = window.getByRole('dialog', { name: 'Новая задача' });
  await expect(newTaskForm).toBeVisible();
  await window.keyboard.press('Escape');
  await expect(newTaskForm).toHaveCount(0, { timeout: 5000 });

  // 5. Esc закрывает открытое меню (после exit-анимации узла нет)
  await card.first().click({ button: 'right' });
  await expect(ctx).toBeVisible();
  await window.keyboard.press('Escape');
  await expect(ctx).toHaveCount(0, { timeout: 5000 });

  // 6. Правый клик по полю поиска НЕ открывает наше меню: поля
  // ввода обслуживает нативное меню правки главного процесса
  // (Electron). Само нативное меню — уровень ОС; его шаблон
  // (роли/подписи/доступность) инспектирует тест v1.38.0 ниже,
  // здесь — только отсутствие нашего .ctx-menu.
  // Выполняется последним: нативный popup держит ввод в xvfb
  await window.getByPlaceholder('Поиск по названию, описанию, тегам…  (Ctrl+F)').click({
    button: 'right',
  });
  await expect(ctx).toHaveCount(0, { timeout: 2000 });

  await app.close();
});

test('нативное меню правки текста: поля ввода и выделение (v1.38.0)', async () => {
  const app = await launchApp();
  const window = await mainWindow(app);
  await window.waitForLoadState('domcontentloaded');
  await signInAndOnboard(window);

  // Нативное меню живёт на уровне ОС (DOM его не видит) —
  // инспектируем шаблон в main-процессе: подменяем
  // Menu.buildFromTemplate записью шаблонов (роли/подписи/
  // доступность), pop-up остаётся настоящим
  await app.evaluate(({ Menu }) => {
    const orig = Menu.buildFromTemplate;
    // Запись живёт в globalThis (НЕ в замыкании): resetMenuLog
    // подменяет массив — патч перечитывает ссылку на каждом вызове
    Menu.buildFromTemplate = (template) => {
      const holder = globalThis as Record<string, unknown>;
      const log = (holder.__menuLog ?? []) as Array<Array<Record<string, unknown>>>;
      log.push(
        template.map((item) => ({
          role: item.role,
          label: item.label,
          enabled: item.enabled,
          type: item.type,
        })),
      );
      holder.__menuLog = log;
      return orig.call(Menu, template);
    };
  });
  const readMenuLog = () =>
    app.evaluate(
      () => (globalThis as { __menuLog?: Array<Array<Record<string, unknown>>> }).__menuLog ?? [],
    );
  const resetMenuLog = () =>
    app.evaluate(() => {
      ((globalThis as Record<string, unknown>).__menuLog as unknown[]) = [];
    });

  // 1. Пустое поле поиска: полный набор правки, всё недоступно
  await window.getByPlaceholder(/Поиск по названию/).click({ button: 'right' });
  await window.waitForTimeout(300);
  let log = await readMenuLog();
  expect(log).toHaveLength(1);
  expect(log[0].map((item) => item.role ?? item.type)).toEqual([
    'undo',
    'redo',
    'separator',
    'cut',
    'copy',
    'paste',
    'separator',
    'selectAll',
  ]);
  expect(log[0].map((item) => item.label)).toContain('Копировать');
  await resetMenuLog();

  // 2. Заголовок в форме с выделением: вырезать/копировать/выделить доступны
  await window.keyboard.press('Control+n');
  await window.getByRole('dialog', { name: 'Новая задача' }).waitFor({ timeout: 5000 });
  const titleField = window.getByPlaceholder('Что нужно сделать?');
  await titleField.fill('Проверяем меню правки текста');
  await titleField.selectText();
  await titleField.click({ button: 'right' });
  await window.waitForTimeout(300);
  log = await readMenuLog();
  expect(log).toHaveLength(1);
  const byRole = (role: string) => log[0].find((item) => item.role === role);
  expect(byRole('cut')).toMatchObject({ enabled: true });
  expect(byRole('copy')).toMatchObject({ enabled: true });
  expect(byRole('selectAll')).toMatchObject({ enabled: true });
  await window.keyboard.press('Escape');
  await window
    .getByRole('dialog', { name: 'Новая задача' })
    .waitFor({ state: 'detached', timeout: 5000 });
  await resetMenuLog();

  // 3. ВЫДЕЛЕННОЕ НАЗВАНИЕ ЗАДАЧИ НА КАРТОЧКЕ: меню текста, не карточки
  const cardTitle = window.locator('.task-card').first().locator('h4');
  await window.evaluate(() => {
    const title = document.querySelector('.task-card h4');
    if (title === null) throw new Error('нет заголовка карточки');
    const range = document.createRange();
    range.selectNodeContents(title);
    const selection = document.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  });
  await cardTitle.click({ button: 'right' });
  await window.waitForTimeout(300);
  log = await readMenuLog();
  // тематическое меню карточки НЕ открылось, нативное — построено
  await expect(window.locator('.ctx-menu')).toHaveCount(0);
  expect(log).toHaveLength(1);
  expect(log[0]).toHaveLength(1);
  expect(log[0][0]).toMatchObject({ role: 'copy', label: 'Копировать', enabled: true });
  await resetMenuLog();

  // 4. Сняли выделение: правый клик по карточке — наше меню, нативного нет
  await window.evaluate(() => document.getSelection()?.removeAllRanges());
  await window.locator('.task-card').first().click({ button: 'right' });
  await expect(window.locator('.ctx-menu')).toBeVisible();
  log = await readMenuLog();
  expect(log).toHaveLength(0); // выделения нет — main ничего не строит
  await window.keyboard.press('Escape');
  await expect(window.locator('.ctx-menu')).toHaveCount(0);

  // 5. Заголовок в окне деталей (не-редактируемый) с выделением
  await window.locator('.task-card').first().click();
  const details = window.getByRole('dialog', { name: 'Детали задачи' });
  await expect(details).toBeVisible({ timeout: 5000 });
  await window.evaluate(() => {
    const title = document.querySelector('.detail__title');
    if (title === null) throw new Error('нет заголовка деталей');
    const range = document.createRange();
    range.selectNodeContents(title);
    const selection = document.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  });
  await window.locator('.detail__title').click({ button: 'right' });
  await window.waitForTimeout(300);
  log = await readMenuLog();
  expect(log).toHaveLength(1);
  expect(log[0][0]).toMatchObject({ role: 'copy', label: 'Копировать' });

  await app.close();
});

test('просмотр файлов: вложения, текст с правкой, картинки, YouTube (v1.39.0)', async () => {
  const app = await launchApp();
  const window = await mainWindow(app);
  await window.waitForLoadState('domcontentloaded');
  await signInAndOnboard(window);

  // Локальный файл для сценария «путь в описании»: тест живёт в
  // Node — создаём настоящий файл в песочнице обычным fs
  const localDir = `/tmp/e2e-viewer-${Date.now()}`;
  const localPath = `${localDir}/note.txt`;
  fs.mkdirSync(localDir, { recursive: true });
  fs.writeFileSync(localPath, 'Текст из файла на компьютере', 'utf-8');

  // Задача с YouTube-ссылкой и путём в описании; вложения кладём
  // напрямую через API (две картинки + текстовый файл)
  const uniqueTitle = `E2E-просмотр-${Date.now()}`;
  await window.keyboard.press('Control+n');
  await window.getByRole('dialog', { name: 'Новая задача' }).waitFor({ timeout: 5000 });
  await window.getByPlaceholder('Что нужно сделать?').fill(uniqueTitle);
  await window
    .getByPlaceholder('Детали, ссылки, критерии готовности…')
    .fill(
      `Видео с ревью: https://www.youtube.com/watch?v=dQw4w9WgXcQ\nЛокальная заметка: ${localPath}`,
    );
  await taskFormSubmitButton(window).click();
  await window.locator('.task-card', { hasText: uniqueTitle }).waitFor({ timeout: 5000 });

  // Вложения через API: минимальные PNG (1×1) + текстовый файл
  await window.evaluate(async (title) => {
    const api = window.taskApi;
    const ownerId = localStorage.getItem('tm:session');
    const tasks = await api.tasks.list(ownerId);
    const task = tasks.find((item) => item.title === title);
    if (!task) throw new Error('задача не найдена');
    const pngBase64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const png = Uint8Array.from(atob(pngBase64), (c) => c.charCodeAt(0));
    await api.attachments.add(task.id, { name: 'первая.png', mime: 'image/png', data: png });
    await api.attachments.add(task.id, { name: 'вторая.png', mime: 'image/png', data: png });
    const text = new TextEncoder().encode('версия один');
    await api.attachments.add(task.id, { name: 'заметка.txt', mime: 'text/plain', data: text });
  }, uniqueTitle);

  // Детали задачи
  await window.locator('.task-card', { hasText: uniqueTitle }).first().click();
  const details = window.getByRole('dialog', { name: 'Детали задачи' });
  await details.waitFor({ timeout: 5000 });

  // 1. Карточка-плеер вместо голой YouTube-ссылки; клик открывает
  //    окно просмотра с iframe-плеером
  const videoCard = details.locator('.video-card__button').first();
  await expect(videoCard).toBeVisible();
  await expect(videoCard.locator('.video-card__title')).toContainText('youtube.com');
  await videoCard.click();
  const videoViewer = window.getByRole('dialog', { name: 'Просмотр видео' });
  await expect(videoViewer).toBeVisible({ timeout: 5000 });
  await expect(videoViewer.locator('iframe[src*="youtube.com/embed"]')).toBeVisible();
  await window.keyboard.press('Escape');
  await videoViewer.waitFor({ state: 'detached', timeout: 5000 });

  // 2. Текстовое вложение: правка + сохранение + перечитывание
  const textRow = details
    .locator('.attachments__item--viewable', { hasText: 'заметка.txt' })
    .first();
  await textRow.click();
  const fileViewer = window.getByRole('dialog', { name: 'Просмотр файла' });
  await expect(fileViewer).toBeVisible({ timeout: 5000 });
  const textArea = fileViewer.locator('textarea');
  await expect(textArea).toHaveValue('версия один');
  await textArea.fill('версия два — с правками');
  await fileViewer.getByRole('button', { name: 'Сохранить' }).click();
  await expect(window.locator('.toast--success', { hasText: 'Файл сохранён' })).toBeVisible();
  await window.keyboard.press('Escape');
  await fileViewer.waitFor({ state: 'detached', timeout: 5000 });

  // 3. Картинки: лайтбокс с листанием, зумом и поворотом
  await textRow.scrollIntoViewIfNeeded();
  const imageRow = details
    .locator('.attachments__item--viewable', { hasText: 'первая.png' })
    .first();
  await imageRow.click();
  await expect(fileViewer).toBeVisible({ timeout: 5000 });
  const stage = fileViewer.locator('.viewer__stage');
  await expect(stage).toBeVisible();
  // Лайтбокс открывается НА кликнутой картинке. Порядок двух PNG
  // в списке недетерминирован (одинаковый created_at → id ASC),
  // поэтому счётчик проверяем форматом, картинку — по имени
  await expect(fileViewer.locator('.viewer__name')).toContainText('первая.png');
  await expect(fileViewer.locator('.viewer__counter')).toHaveText(/[12] \/ 2/);
  await expect(fileViewer.locator('.viewer__zoom-value')).toHaveText('100%');
  // зум: процент меняется, кнопка «отдалить» активируется
  await fileViewer.getByRole('button', { name: 'Приблизить' }).click();
  await expect(fileViewer.locator('.viewer__zoom-value')).not.toHaveText('100%');
  await fileViewer.getByRole('button', { name: 'Отдалить' }).click();
  await expect(fileViewer.locator('.viewer__zoom-value')).toHaveText('100%');
  // поворот: transform картинки получает rotate(90deg)
  await fileViewer.getByRole('button', { name: 'Повернуть вправо' }).click();
  await expect(fileViewer.locator('.viewer__image')).toHaveCSS('transform', /matrix/);
  // листание: циклично — вперёд ко второй картинке, назад — возврат
  await fileViewer.getByRole('button', { name: 'Следующая картинка' }).click();
  await expect(fileViewer.locator('.viewer__name')).toContainText('вторая.png');
  await fileViewer.locator('.viewer__nav--prev').click();
  await expect(fileViewer.locator('.viewer__name')).toContainText('первая.png');
  await window.keyboard.press('Escape');
  await fileViewer.waitFor({ state: 'detached', timeout: 5000 });

  // 4. Путь в описании: клик по линкфицированному пути открывает
  //    файл с компьютера (только чтение)
  const localLink = details.locator('.markdown__local-file', { hasText: 'note.txt' });
  await expect(localLink).toBeVisible();
  await localLink.click();
  await expect(fileViewer).toBeVisible({ timeout: 5000 });
  await expect(fileViewer.locator('textarea')).toHaveValue('Текст из файла на компьютере');
  await expect(fileViewer.getByRole('button', { name: 'Сохранить' })).toHaveCount(0);
  await window.keyboard.press('Escape');
  await fileViewer.waitFor({ state: 'detached', timeout: 5000 });

  await app.close();
});

test('крестик кнопки закрытия модала отцентрован точно (v1.33.1)', async () => {
  const app = await launchApp();
  const window = await mainWindow(app);
  await window.waitForLoadState('domcontentloaded');
  await signInAndOnboard(window);

  // Форма задачи: крестик закрытия — IconX SVG в .modal__head
  await window.keyboard.press('Control+n');
  await window.getByRole('dialog', { name: 'Новая задача' }).waitFor({ timeout: 5000 });

  // Геометрия: SVG-иконка центрирована в кнопке симметрично по обеим
  // осям. До фикса (ERR-036) UA-паддинг Chromium «1px 6px» сужал
  // контент-бокс до 14px, «safe center» grid прижимал иконку 16px
  // к левому краю: отступ слева был 7px против 5px справа
  const geometry = await window.evaluate(() => {
    const btn = document.querySelector('.modal__head .icon-btn');
    const svg = btn?.querySelector('svg');
    if (!btn || !svg) return null;
    document.querySelectorAll('.modal').forEach((m) => (m.style.animation = 'none'));
    const b = btn.getBoundingClientRect();
    const s = svg.getBoundingClientRect();
    return {
      dx: s.x - b.x,
      dy: s.y - b.y,
      expectedDx: (b.width - s.width) / 2,
      expectedDy: (b.height - s.height) / 2,
      padding: getComputedStyle(btn).padding,
    };
  });
  expect(geometry).not.toBeNull();
  expect(geometry!.dx).toBeCloseTo(geometry!.expectedDx, 1);
  expect(geometry!.dy).toBeCloseTo(geometry!.expectedDy, 1);
  // UA-паддинг сброшен глобально (button { padding: 0 }, ERR-036)
  expect(geometry!.padding).toBe('0px');

  await app.close();
});

test('черновик: Esc при создании сохраняет задачу с тегом «черновик» (v1.34.0)', async () => {
  const app = await launchApp();
  const window = await mainWindow(app);
  await window.waitForLoadState('domcontentloaded');
  await signInAndOnboard(window);

  // Сколько задач было до эксперимента (сид мог создать свои)
  const cardsBefore = await window.locator('.task-card').count();

  // Пустая форма + Esc — черновика нет: сохранять нечего
  await window.keyboard.press('Control+n');
  await window.getByRole('dialog', { name: 'Новая задача' }).waitFor({ timeout: 5000 });
  await window.keyboard.press('Escape');
  await window
    .getByRole('dialog', { name: 'Новая задача' })
    .waitFor({ state: 'detached', timeout: 5000 });
  await window.waitForTimeout(400);
  expect(await window.locator('.task-card').count()).toBe(cardsBefore);

  // Форма с контентом + Esc — задача автоматически сохраняется:
  // название, описание, пользовательский тег + тег «черновик»
  const draftTitle = `E2E-черновик-${Date.now()}`;
  await window.keyboard.press('Control+n');
  await window.getByRole('dialog', { name: 'Новая задача' }).waitFor({ timeout: 5000 });
  await window.getByPlaceholder('Что нужно сделать?').fill(draftTitle);
  await window
    .getByPlaceholder('Детали, ссылки, критерии готовности…')
    .fill('Мысль, которую страшно потерять');
  await window.getByPlaceholder('Добавить тег…').fill('идея');
  await window.keyboard.press('Enter');
  await window.keyboard.press('Escape');

  // Форма закрылась; тост подтверждает автосохранение
  await window
    .getByRole('dialog', { name: 'Новая задача' })
    .waitFor({ state: 'detached', timeout: 5000 });
  await expect(
    window.locator('.toast--success', { hasText: 'Черновик сохранён — тег «черновик»' }),
  ).toBeVisible();

  // Задача на доске в To Do: карточка с чипом тега «черновик»
  const draftCard = window.locator('.task-card', { hasText: draftTitle });
  await expect(draftCard).toBeVisible({ timeout: 5000 });
  await expect(draftCard.locator('.tag-chip', { hasText: 'черновик' })).toBeVisible();
  await expect(draftCard.locator('.tag-chip', { hasText: 'идея' })).toBeVisible();

  // Пользовательский тег не дублируется при повторном сохранении
  // (в деталях): тегов у задачи ровно два
  await draftCard.first().click();
  const draftDetails = window.getByRole('dialog', { name: 'Детали задачи' });
  await expect(draftDetails.locator('.tag-chip')).toHaveCount(2);
  await window.keyboard.press('Escape');
  await draftDetails.waitFor({ state: 'detached', timeout: 5000 });

  // Кнопка «Отмена» — осознанный отказ: черновик НЕ создаётся
  await window.keyboard.press('Control+n');
  await window.getByRole('dialog', { name: 'Новая задача' }).waitFor({ timeout: 5000 });
  await window.getByPlaceholder('Что нужно сделать?').fill(`E2E-отмена-${Date.now()}`);
  await window
    .getByRole('dialog', { name: 'Новая задача' })
    .getByRole('button', { name: 'Отмена' })
    .click();
  await window
    .getByRole('dialog', { name: 'Новая задача' })
    .waitFor({ state: 'detached', timeout: 5000 });
  await window.waitForTimeout(400);
  expect(await window.locator('.task-card').count()).toBe(cardsBefore + 1);

  // Описание без названия: черновик сохраняется с подстановкой
  // «Черновик» в названии (крестик закрытия — тот же путь, что Esc).
  // Локатор — по уникальному описанию: hasText регистронезависим,
  // «Черновик» в названии поймал бы и первую задачу этого теста
  const fallbackSnippet = `Только описание ${Date.now()} — без названия`;
  await window.keyboard.press('Control+n');
  await window.getByRole('dialog', { name: 'Новая задача' }).waitFor({ timeout: 5000 });
  await window.getByPlaceholder('Детали, ссылки, критерии готовности…').fill(fallbackSnippet);
  await window
    .getByRole('dialog', { name: 'Новая задача' })
    .getByRole('button', { name: 'Закрыть окно' })
    .click();
  await window
    .getByRole('dialog', { name: 'Новая задача' })
    .waitFor({ state: 'detached', timeout: 5000 });
  const fallbackCard = window.locator('.task-card', {
    hasText: fallbackSnippet,
  });
  await expect(fallbackCard).toBeVisible({ timeout: 5000 });
  // Подстановочное название и тег черновика на месте
  await expect(fallbackCard.locator('.task-card__title')).toHaveText('Черновик');
  await expect(fallbackCard.locator('.tag-chip', { hasText: 'черновик' })).toBeVisible();

  await app.close();
});

test('защита правок: Esc при редактировании спрашивает, а не теряет (v1.35.0)', async () => {
  const app = await launchApp();
  const window = await mainWindow(app);
  await window.waitForLoadState('domcontentloaded');
  await signInAndOnboard(window);

  // Задача с описанием — объект правок
  const title = `E2E-правки-${Date.now()}`;
  await window.keyboard.press('Control+n');
  await window.getByPlaceholder('Что нужно сделать?').fill(title);
  await window
    .getByPlaceholder('Детали, ссылки, критерии готовности…')
    .fill('Первая версия текста');
  await taskFormSubmitButton(window).click();
  const card = window.locator('.task-card', { hasText: title });
  await expect(card).toBeVisible({ timeout: 5000 });

  // Открыть редактирование из деталей
  const openEdit = async () => {
    await card.first().click();
    const details = window.getByRole('dialog', { name: 'Детали задачи' });
    await details.getByRole('button', { name: 'Редактировать' }).click();
    return window.getByRole('dialog', { name: 'Редактирование задачи' });
  };
  const editForm = await openEdit();
  const descField = editForm.getByPlaceholder('Детали, ссылки, критерии готовности…');

  // Правки + Esc → диалог несохранённых изменений (форма жива под ним)
  await descField.fill('Вторая версия — важные правки');
  await window.keyboard.press('Escape');
  const guard = window.getByRole('dialog', { name: 'Несохранённые изменения' });
  await expect(guard).toBeVisible();
  await expect(editForm).toBeVisible();

  // «Продолжить редактирование» — назад к форме, правки на месте
  await guard.getByRole('button', { name: 'Продолжить редактирование' }).click();
  await expect(guard).toHaveCount(0, { timeout: 5000 });
  await expect(editForm).toBeVisible();
  await expect(descField).toHaveValue('Вторая версия — важные правки');

  // Esc → диалог → «Сохранить»: правки применяются, тост обновления
  await window.keyboard.press('Escape');
  await expect(guard).toBeVisible();
  await guard.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await expect(editForm).toHaveCount(0, { timeout: 5000 });
  await expect(window.locator('.toast--success', { hasText: 'Изменения сохранены' })).toBeVisible();
  await card.first().click();
  const details = window.getByRole('dialog', { name: 'Детали задачи' });
  await expect(details.locator('.detail__desc')).toHaveText('Вторая версия — важные правки');

  // «Выйти без сохранения» — исходный (вторая версия) текст цел
  await details.getByRole('button', { name: 'Редактировать' }).click();
  await expect(editForm).toBeVisible();
  await descField.fill('Третья версия — случайные правки');
  await window.keyboard.press('Escape');
  await expect(guard).toBeVisible();
  await guard.getByRole('button', { name: 'Выйти без сохранения' }).click();
  await expect(editForm).toHaveCount(0, { timeout: 5000 });
  await card.first().click();
  await expect(details.locator('.detail__desc')).toHaveText('Вторая версия — важные правки');

  // Без правок Esc закрывает форму сразу — диалога нет
  await details.getByRole('button', { name: 'Редактировать' }).click();
  await expect(editForm).toBeVisible();
  await window.keyboard.press('Escape');
  await expect(editForm).toHaveCount(0, { timeout: 5000 });
  await expect(guard).toHaveCount(0);

  // «Отмена» с правками — осознанный отказ: без диалога, без сохранения
  await card.first().click();
  await details.getByRole('button', { name: 'Редактировать' }).click();
  await expect(editForm).toBeVisible();
  await descField.fill('Четвёртая версия');
  await editForm.getByRole('button', { name: 'Отмена' }).click();
  await expect(editForm).toHaveCount(0, { timeout: 5000 });
  await expect(guard).toHaveCount(0);
  await card.first().click();
  await expect(details.locator('.detail__desc')).toHaveText('Вторая версия — важные правки');

  await app.close();
});

test('код-блоки: метка языка, копирование и Tab в редакторе (v1.36.0)', async () => {
  const app = await launchApp();
  const window = await mainWindow(app);
  await window.waitForLoadState('domcontentloaded');
  await signInAndOnboard(window);

  // Задача с двумя код-блоками: с меткой языка и без
  const uniqueTitle = `E2E-код-блок-${Date.now()}`;
  const jsxCode = 'export const App = () => {\n\treturn <h1>Header</h1>;\n}';
  const description = [
    'Пример кода:',
    '',
    '```jsx',
    jsxCode,
    '```',
    '',
    '```',
    'plain block',
    '```',
  ].join('\n');
  await window.keyboard.press('Control+n');
  await window.getByPlaceholder('Что нужно сделать?').fill(uniqueTitle);
  await window.getByPlaceholder('Детали, ссылки, критерии готовности…').fill(description);
  await taskFormSubmitButton(window).click();
  await expect(window.locator('.task-card', { hasText: uniqueTitle })).toBeVisible({
    timeout: 5000,
  });

  // Детали: у блоков шапки с кнопкой копирования; метка языка —
  // только у первого, ровно как написана в фенсе
  await window.locator('.task-card', { hasText: uniqueTitle }).first().click();
  const details = window.getByRole('dialog', { name: 'Детали задачи' });
  const blocks = details.locator('.markdown__codeblock');
  await expect(blocks).toHaveCount(2);
  await expect(blocks.first().locator('.markdown__codeblock-lang')).toHaveText('jsx');
  await expect(blocks.nth(1).locator('.markdown__codeblock-lang')).toHaveCount(0);
  await expect(blocks.first().locator('.markdown__codeblock-copy')).toBeVisible();

  // Копирование: системный буфер получает ИСХОДНЫЙ код блока —
  // с переводами строк и табуляцией, без рендер-искажений
  await blocks.first().locator('.markdown__codeblock-copy').click();
  await expect(
    window.locator('.toast--success', { hasText: 'Код блока скопирован в буфер обмена' }),
  ).toBeVisible();
  expect(await app.evaluate(({ clipboard }) => clipboard.readText())).toBe(jsxCode);

  // Блок без метки — копируется так же
  await blocks.nth(1).locator('.markdown__codeblock-copy').click();
  expect(await app.evaluate(({ clipboard }) => clipboard.readText())).toBe('plain block');
  await window.keyboard.press('Escape');
  await details.waitFor({ state: 'detached', timeout: 5000 });

  // Tab в редакторе описания: вставляет табуляцию, фокус в поле
  await window.locator('.task-card', { hasText: uniqueTitle }).first().click();
  await details.getByRole('button', { name: 'Редактировать' }).click();
  const editForm = window.getByRole('dialog', { name: 'Редактирование задачи' });
  const descField = editForm.getByPlaceholder('Детали, ссылки, критерии готовности…');
  await expect(editForm).toBeVisible();
  await descField.click();
  await descField.press('Control+End');
  await descField.press('Tab');
  await descField.type('indent');
  const withTab = await descField.inputValue();
  expect(withTab.endsWith('\tindent')).toBe(true);
  // Фокус остался в поле: фокус-трап модала не перехватил Tab
  expect(await window.evaluate(() => document.activeElement?.id)).toBe('task-form-description');

  // Кнопка копирования в ПРЕДПРОСМОТРЕ не отправляет форму
  await editForm.getByRole('tab', { name: 'Предпросмотр' }).click();
  await editForm.locator('.markdown__codeblock-copy').first().click();
  await expect(editForm).toBeVisible();
  await expect(
    window.locator('.toast--success', { hasText: 'Код блока скопирован в буфер обмена' }),
  ).toBeVisible();

  await app.close();
});

test('цвет тега из палитры в деталях и цвет столбца из меню «⋮»', async () => {
  const app = await launchApp();
  const window = await mainWindow(app);
  await window.waitForLoadState('domcontentloaded');
  await signInAndOnboard(window);

  // Задача с уникальным тегом — на доске появляется цветной чип
  const uniqueTitle = `E2E-цвет-${Date.now()}`;
  const uniqueTag = `тег${Date.now() % 100000}`;
  await window.keyboard.press('Control+n');
  await window.getByPlaceholder('Что нужно сделать?').fill(uniqueTitle);
  await window.getByPlaceholder('Добавить тег…').fill(uniqueTag);
  await window.keyboard.press('Enter');
  await taskFormSubmitButton(window).click();
  const card = window.locator('.task-card', { hasText: uniqueTitle });
  await expect(card).toBeVisible({ timeout: 5000 });

  // Детали: клик по чипу тега открывает палитру — выбираем янтарный
  await card.first().click();
  const dialog = window.getByRole('dialog', { name: 'Детали задачи' });
  // v1.22.0: чип тега пишется без решётки — доступное имя = имя тега
  await dialog.getByRole('button', { name: uniqueTag, exact: true }).click();
  await dialog.getByRole('button', { name: 'Янтарный' }).click();
  // чип в деталях перекрасился (класс tag-chip--amber)
  await expect(dialog.locator('.tag-chip--amber')).toBeVisible();

  // Закрываем и открываем детали снова — выбранный цвет сохранился
  await window.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0, { timeout: 5000 });
  await card.first().click();
  await expect(dialog.locator('.tag-chip--amber')).toBeVisible();

  // Кастомный hex: открываем пикер, вводим HEX и применяем «Выбрать»;
  // чип перекрашивается классом tag-chip--custom с инлайн --chip-color
  await dialog.getByRole('button', { name: uniqueTag, exact: true }).click();
  await dialog.locator('.cp__hex-input').fill('#34c759');
  await dialog.getByRole('button', { name: 'Выбрать' }).click();
  const customChip = dialog.locator('.tag-chip--custom');
  await expect(customChip).toBeVisible();
  await expect(customChip).toHaveAttribute('style', /--chip-color:\s*#34c759/);
  await window.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0, { timeout: 5000 });

  // Цвет столбца: меню «⋮» To Do → бирюзовый свотч → класс доски меняется
  const todoColumn = window.locator('.board-col', { hasText: 'To Do' });
  await todoColumn.getByRole('button', { name: 'Меню столбца To Do' }).click();
  await todoColumn.getByRole('menuitemradio', { name: 'Бирюзовый' }).click();
  await expect(todoColumn).toHaveClass(/board-col--teal/);

  await app.close();
});

test('шестерёнка открывает модал настроек, смена темы применяется сразу', async () => {
  const app = await launchApp();
  const window = await mainWindow(app);
  await window.waitForLoadState('domcontentloaded');

  await signInAndOnboard(window);

  // Шестерёнка в title bar открывает модальное окно настроек
  // (доступное имя кнопки — «Настройки», как и заголовок модала)
  await window.getByRole('button', { name: 'Настройки' }).click();
  const dialog = window.getByRole('dialog', { name: 'Настройки' });
  await expect(dialog).toBeVisible({ timeout: 5000 });

  // Самовосстановление состояния: активная своя тема из прошлого
  // прогона закрепляет базовый режим (data-theme считается из её фона)
  // и ломает проверку радио «Тёмная» — удаляем свои темы через UI
  while ((await dialog.locator('.ct-card').count()) > 0) {
    await dialog.locator('.ct-card').first().getByRole('button', { name: 'Удалить тему?' }).click();
    const confirm = window.getByRole('dialog', { name: 'Удалить тему?' });
    await confirm.getByRole('button', { name: 'Удалить', exact: true }).click();
    await expect.poll(() => dialog.locator('.ct-card').count()).toBeLessThan(1);
  }

  // v1.21.0: профиль закрепляет базовый режим (лес — тёмный)…
  await dialog.getByRole('radio', { name: 'Лес' }).click();
  await expect(window.locator('html')).toHaveAttribute('data-profile', 'forest');
  await expect(window.locator('html')).toHaveAttribute('data-theme', 'dark');

  // …а выбор режима темы после профиля применяется: профиль
  // снимается, базовый режим — выбранный (раньше клик по «Тёмная»
  // при активном профиле ничего не менял — фикс v1.21.0)
  await dialog.getByRole('radio', { name: 'Тёмная' }).click();
  await expect(window.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(window.locator('html')).not.toHaveAttribute('data-profile', 'forest');

  // Возврат к системной теме; закрытие модала по Esc
  await dialog.getByRole('radio', { name: 'Системная' }).click();
  await window.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0, { timeout: 5000 });

  await app.close();
});

test('настройки v1.20.0: сайдбар-вкладки, клон профиля в свою тему, сетка квадратных карточек', async () => {
  const app = await launchApp();
  const window = await mainWindow(app);
  await window.waitForLoadState('domcontentloaded');

  await signInAndOnboard(window);

  await window.getByRole('button', { name: 'Настройки' }).click();
  const dialog = window.getByRole('dialog', { name: 'Настройки' });
  await expect(dialog).toBeVisible({ timeout: 5000 });

  // Самовосстановление: удаляем свои темы от прошлых прогонов —
  // иначе подсказка имени клона сдвинется на «(копия 2)» и активная
  // тема закрепит базовый режим
  while ((await dialog.locator('.ct-card').count()) > 0) {
    await dialog.locator('.ct-card').first().getByRole('button', { name: 'Удалить тему?' }).click();
    const confirm = window.getByRole('dialog', { name: 'Удалить тему?' });
    await confirm.getByRole('button', { name: 'Удалить', exact: true }).click();
    await expect.poll(() => dialog.locator('.ct-card').count()).toBeLessThan(1);
  }

  // Сайдбар: активна вкладка «Внешний вид», остальные четыре на месте;
  // на панели — живой предпросмотр компонентов (сцена .pv__stage)
  await expect(dialog.getByRole('tab', { name: 'Внешний вид' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  for (const name of ['Уведомления', 'Профиль', 'Резервное копирование', 'О приложении']) {
    await expect(dialog.getByRole('tab', { name })).toBeVisible();
  }
  await expect(dialog.locator('.pv__stage')).toBeVisible();
  await expect(dialog.locator('.pv .board-col')).toBeVisible();

  // Переключение вкладок: уведомления показывают тумблер/порог,
  // «О приложении» — версию; возврат на «Внешний вид»
  await dialog.getByRole('tab', { name: 'Уведомления' }).click();
  await expect(
    dialog.getByRole('switch', { name: 'Системные уведомления о дедлайнах' }),
  ).toBeVisible();
  await dialog.getByRole('tab', { name: 'О приложении' }).click();
  await expect(dialog.getByText(/^\d+\.\d+\.\d+$/)).toBeVisible();
  await dialog.getByRole('tab', { name: 'Внешний вид' }).click();
  await expect(dialog.locator('.pv__stage')).toBeVisible();

  // Кнопка «копия» на карточке профиля «Ледник»: редактор создания
  // открывается с именем-подсказкой и клоном палитры ледника
  await dialog.getByRole('button', { name: 'Скопировать тему «Ледник»' }).click();
  const editor = window.getByRole('dialog', { name: 'Новая тема' });
  await expect(editor).toBeVisible({ timeout: 5000 });
  await expect(editor.getByLabel('Название')).toHaveValue('Ледник (копия)');

  // v1.32.0: окно редактора — 80% окна приложения и поделено
  // пополам: слева панель редактора, справа сцена живого
  // предпросмотра (мини-окно: шапка, сайдбар, доска, попап, тост).
  // Замер — после входной анимации (modal-in 0.18s со scale(0.98)):
  // в её первом кадре ширина на 2% меньше — 1024*0.02 = 20.5px
  const viewport = await window.evaluate(() => ({
    w: window.innerWidth,
    h: window.innerHeight,
  }));
  await window.waitForTimeout(400);
  const editorBox = await editor.boundingBox();
  expect(editorBox).not.toBeNull();
  expect(Math.abs((editorBox?.width ?? 0) - viewport.w * 0.8)).toBeLessThan(8);
  expect(Math.abs((editorBox?.height ?? 0) - viewport.h * 0.8)).toBeLessThan(8);
  await expect(editor.locator('.ct-editor-pane')).toBeVisible();
  await expect(editor.locator('.ct-preview-pane')).toBeVisible();
  await expect(editor.locator('.ctp')).toBeVisible();
  await expect(editor.locator('.ctp__titlebar')).toBeVisible();
  await expect(editor.locator('.ctp__sidebar')).toBeVisible();
  await expect(editor.locator('.ctp .task-card')).toHaveCount(3);
  await expect(editor.locator('.ctp__dialog')).toBeVisible();
  await expect(editor.locator('.ctp__toast')).toBeVisible();

  // Сохраняем клон без правок: тема НЕ применяется автоматически
  // (v1.21.0 — оформление меняется только явным выбором карточки;
  // data-profile остаётся прежним, не custom)
  await editor.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await expect(editor).toHaveCount(0, { timeout: 5000 });
  await expect(window.locator('html')).not.toHaveAttribute('data-profile', 'custom');

  // Применяем сохранённую тему кликом по карточке сетки — теперь
  // она активна (data-profile=custom, как у любой своей темы)
  await dialog.locator('.ct-card__main').first().click();
  await expect(window.locator('html')).toHaveAttribute('data-profile', 'custom');

  // Сетка квадратных карточек: клон на месте и активен; карточка
  // действительно квадратная (aspect-ratio, допуск на сабпиксели)
  const card = dialog.locator('.ct-card--active');
  await expect(card).toHaveCount(1);
  await expect(card.locator('.ct-card__name')).toHaveText('Ледник (копия)');
  const box = await card.boundingBox();
  expect(box).not.toBeNull();
  expect(Math.abs((box?.width ?? 0) - (box?.height ?? 0))).toBeLessThan(4);

  // Повторное клонирование того же профиля: имя-подсказка избегает
  // коллизии («Ледник (копия 2)») — валидация имени пройдёт сразу
  await dialog.getByRole('button', { name: 'Скопировать тему «Ледник»' }).click();
  await expect(editor.getByLabel('Название')).toHaveValue('Ледник (копия 2)');
  await editor.getByRole('button', { name: 'Отмена', exact: true }).click();
  await expect(editor).toHaveCount(0, { timeout: 5000 });

  // Удаление своей темы: подтверждение, карточек не осталось,
  // активная тема сброшена (data-profile снят с <html>)
  await card.getByRole('button', { name: 'Удалить тему?' }).click();
  const confirm = window.getByRole('dialog', { name: 'Удалить тему?' });
  await expect(confirm).toBeVisible({ timeout: 5000 });
  await confirm.getByRole('button', { name: 'Удалить', exact: true }).click();
  await expect(dialog.locator('.ct-card')).toHaveCount(0, { timeout: 5000 });
  await expect(window.locator('html')).not.toHaveAttribute('data-profile', 'custom');

  // Закрытие настроек по Esc
  await window.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0, { timeout: 5000 });

  await app.close();
});

test('полноэкранный режим: F11 скрывает шапку, кнопка выхода возвращает', async () => {
  const app = await launchApp();
  const window = await mainWindow(app);
  await window.waitForLoadState('domcontentloaded');
  await signInAndOnboard(window);

  // Контракт меню: пункт «Во весь экран» зарегистрирован с акселератором
  // F11 — на реальном десктопе (и в frameless-окне) клавиша срабатывает
  // именно через этот акселератор. Синтетические CDP-нажатия клавиш
  // (window.keyboard.press) до акселераторов меню НЕ доходят — это
  // ограничение автоматизации (ERR-015), поэтому вход в fullscreen
  // выполняется тем же вызовом, что делает пункт меню: setFullScreen.
  const menuContract = await app.evaluate(({ Menu }) => {
    const view = Menu.getApplicationMenu()?.items.find((item) => item.label === 'Вид');
    const fs = view?.submenu?.items.find((item) => item.label === 'Во весь экран');
    return { found: Boolean(fs), accelerator: fs?.accelerator ?? null };
  });
  expect(menuContract.found).toBe(true);
  expect(menuContract.accelerator).toBe('F11');

  // Вход в полноэкранный режим (эквивалент F11/меню): main рассылает
  // window:state → renderer прячет шапку и показывает кнопку выхода.
  // Окно выбираем по URL: при старте есть и окно заставки (splash.html,
  // v1.17.0), а getAllWindows()[0] недетерминирован (какое из двух окон
  // окажется нулевым в списке Electron — случайное между запусками).
  await app.evaluate(({ BrowserWindow }) => {
    const main = BrowserWindow.getAllWindows().find((w) =>
      w.webContents.getURL().includes('index.html'),
    );
    main?.setFullScreen(true);
  });
  await expect
    .poll(() =>
      app.evaluate(({ BrowserWindow }) => {
        const main = BrowserWindow.getAllWindows().find((w) =>
          w.webContents.getURL().includes('index.html'),
        );
        return main?.isFullScreen() ?? false;
      }),
    )
    .toBe(true);

  // Шапка скрыта — вместо неё компактная кнопка выхода в углу
  await expect(window.locator('.titlebar')).toBeHidden();
  await expect(window.locator('.fullscreen-exit')).toBeVisible();

  // Кнопка выхода идёт по реальному пути renderer → IPC
  // (window:toggle-fullscreen) → main.setFullScreen(false)
  await window.locator('.fullscreen-exit').click();
  await expect
    .poll(() =>
      app.evaluate(({ BrowserWindow }) => {
        const main = BrowserWindow.getAllWindows().find((w) =>
          w.webContents.getURL().includes('index.html'),
        );
        return main?.isFullScreen() ?? false;
      }),
    )
    .toBe(false);
  await expect(window.locator('.titlebar')).toBeVisible();

  await app.close();
});

test('колесо мыши прокручивает столбцы доски по горизонтали', async () => {
  const app = await launchApp();
  const window = await mainWindow(app);
  await window.waitForLoadState('domcontentloaded');
  await signInAndOnboard(window);

  // Дефолтных трёх столбцов мало для переполнения: создаём ещё три,
  // чтобы суммарная минимальная ширина (6 × 250px + зазоры) превысила
  // ширину окна и у .board появился настоящий горизонтальный скролл.
  // Считаем столбцы ДО создания: при восстановленной сессии профиль
  // мог накопить столбцы прошлого прогона — тест остаётся идемпотентным
  const columnsBefore = await window.locator('.board-col').count();
  for (let i = 0; i < 3; i += 1) {
    await window.locator('.board-add').click();
    await window.getByPlaceholder('Например: Ревью').fill(`E2E-скролл-${Date.now()}-${i}`);
    await window.getByRole('button', { name: 'Создать', exact: true }).click();
    await expect(window.locator('.board-col')).toHaveCount(columnsBefore + i + 1, {
      timeout: 5000,
    });
  }

  // У доски есть переполнение по горизонтали — иначе колесу некуда ехать
  const board = window.locator('.board');
  const boardBox = await board.boundingBox();
  if (!boardBox) throw new Error('Доска не отрендерилась');
  const overflow = await board.evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(overflow).toBeGreaterThan(0);

  // Клик по .board-add автоскроллит доску вправо (плитка уезжает за
  // край по мере роста числа столбцов) — возвращаем доску к левому
  // краю, чтобы стартовая позиция была детерминированной
  await board.evaluate((el) => {
    el.scrollLeft = 0;
  });

  // v1.22.0: зона столбца включает ЗАГОЛОВОК — колесо над ним скроллит
  // список этого столбца, пока вертикали есть куда ехать. Для
  // детерминированной проверки горизонтального перенаправления
  // предварительно прокручиваем список первого столбца ДО КОНЦА:
  // вертикаль исчерпана — колесо обязано уйти в доску. mouse.wheel
  // диспатчит настоящее событие через CDP — слушатель KanbanBoard
  // получает его и перенаправляет дельту в scrollLeft
  const firstList = window.locator('.board-col__list').first();
  await firstList.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await window.mouse.move(boardBox.x + 120, boardBox.y + 16);
  await window.mouse.wheel(0, 600);
  await expect.poll(() => board.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);

  // Обратное направление откатывает доску влево. Список первого
  // столбца возвращаем к началу (вверх больше некуда) — дельта
  // снова обязана уйти в доску. Точное значение зависит от clamp
  // у правого края (дельта могла упереться в max), поэтому
  // сравниваем со значением ДО отката, а не с нулём
  const scrolled = await board.evaluate((el) => el.scrollLeft);
  await firstList.evaluate((el) => {
    el.scrollTop = 0;
  });
  await window.mouse.wheel(0, -600);
  await expect.poll(() => board.evaluate((el) => el.scrollLeft)).toBeLessThan(scrolled);

  await app.close();
});

test('сайдбар v1.22.0: сворачивание, архив из сайдбара, вкладка хоткеев', async () => {
  const app = await launchApp();
  const window = await mainWindow(app);
  await window.waitForLoadState('domcontentloaded');
  await signInAndOnboard(window);

  // Сайдбар на месте: пункт архива в навигации, профиль в нижнем блоке
  const sidebar = window.locator('.app-sidebar');
  await expect(sidebar).toBeVisible({ timeout: 5000 });
  await expect(window.locator('.sidebar-item', { hasText: 'Архив' })).toBeVisible();
  await expect(window.locator('.sidebar-profile')).toBeVisible();
  await expect(window.locator('.sidebar-gear')).toBeVisible();

  // Свёрнутость: класс-модификатор по кнопке с точным именем
  // («Свернуть/Развернуть панель» —substring-матч ловил бы обе)
  await window.getByRole('button', { name: 'Свернуть панель', exact: true }).click();
  await expect(sidebar).toHaveClass(/app-sidebar--collapsed/);
  await window.getByRole('button', { name: 'Развернуть панель', exact: true }).click();
  await expect(sidebar).not.toHaveClass(/app-sidebar--collapsed/);

  // Архив из сайдбара (aria-label как у прежней кнопки тулбара);
  // закрываем окно по «Закрыть»
  await window.getByRole('button', { name: 'Открыть архив' }).click();
  const archiveDialog = window.getByRole('dialog', { name: 'Архив выполненных задач' });
  await expect(archiveDialog).toBeVisible({ timeout: 5000 });
  await window.getByRole('button', { name: 'Закрыть', exact: true }).click();
  await expect(archiveDialog).toHaveCount(0, { timeout: 5000 });

  // Вкладка «Горячие клавиши» в настройках: 7 строк комбинаций
  await window.getByRole('button', { name: 'Настройки' }).click();
  const dialog = window.getByRole('dialog', { name: 'Настройки' });
  await expect(dialog).toBeVisible({ timeout: 5000 });
  await dialog.getByRole('tab', { name: 'Горячие клавиши' }).click();
  await expect(dialog.locator('.hotkeys__row')).toHaveCount(7);
  await expect(dialog.locator('kbd').first()).toBeVisible();
  await window.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0, { timeout: 5000 });

  await app.close();
});

test('дедлайн-уведомление доносит тост в текущей теме (v1.22.0)', async () => {
  const app = await launchApp();
  const window = await mainWindow(app);
  await window.waitForLoadState('domcontentloaded');
  await signInAndOnboard(window);

  // Задача с близким дедлайном (2 ч < порога 24 ч) через API.
  // Владелец 'local': до первого session:owner наблюдатель смотрит
  // именно этого владельца, и первый тик ПЕРЕЗАПУСКА (до загрузки
  // страницы) уже увидит задачу — событие уйдёт в pending и будет
  // донесено по 'app-ready'
  const title = `E2E-дедлайн-${Date.now()}`;
  await window.evaluate(async (taskTitle) => {
    const api = window.taskApi;
    // v1.42.0: столбцы в разрезе досок — берём первую доску и её To Do
    const { boards } = await api.boards.list('local');
    const columns = await api.columns.list(boards[0].id);
    await api.tasks.create(
      {
        title: taskTitle,
        description: '',
        deadline: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
        priority: 'medium',
        tags: [],
        columnId: columns[0].id,
      },
      'local',
    );
  }, title);
  await app.close();

  // Перезапуск: первый тик опережает загрузку страницы, событие
  // теряется — replayPending по 'app-ready' доносит тост приложению
  const app2 = await launchApp();
  const window2 = await mainWindow(app2);
  await window2.waitForLoadState('domcontentloaded');
  const toast = window2.locator('.toast--info', { hasText: title });
  await expect(toast).toBeVisible({ timeout: 10000 });
  // Тост следует текущей теме: фон из CSS-переменных поверхностей,
  // а не зашитый тёмный #334155 (rgb(51, 65, 85)) прежних версий
  const bg = await toast.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(bg).not.toBe('rgb(51, 65, 85)');
  await expect(toast).toContainText(title);
  await app2.close();
});

test('выход из профиля возвращает на экран входа', async () => {
  const app = await launchApp();
  const window = await mainWindow(app);
  await window.waitForLoadState('domcontentloaded');

  const email = await signInAndOnboard(window);

  // Чип профиля в сайдбаре открывает дропдаун с данными профиля
  await expect(window.locator('.sidebar-profile')).toBeVisible({ timeout: 5000 });
  await window.locator('.sidebar-profile').click();
  await expect(window.locator('.sidebar-profile__dropdown')).toBeVisible();

  // «Выйти» закрывает сессию — приложение возвращается к экрану входа
  await window.getByRole('menuitem', { name: 'Выйти' }).click();
  await expect(window.locator('.auth-card')).toBeVisible({ timeout: 5000 });
  // сайдбар скрыт (нет профиля), FAB на экране входа нет
  await expect(window.locator('.app-sidebar')).toHaveCount(0);
  await expect(window.getByRole('button', { name: 'Создать задачу', exact: true })).toHaveCount(0);

  // Повторный вход тем же профилем снова открывает доску (когда профиль
  // создан этим прогоном; при восстановленной сессии почта неизвестна —
  // этот шаг пропускается)
  if (email !== null) {
    await window.getByPlaceholder('например, anna@example.com').fill(email);
    await window.getByPlaceholder('Не меньше 6 символов').fill('e2e-password');
    await window.getByRole('button', { name: 'Войти' }).click();
    await expect(window.locator('.auth-card')).toHaveCount(0, { timeout: 5000 });
    await expect(window.locator('.sidebar-profile')).toBeVisible({ timeout: 5000 });
  }

  await app.close();
});
test('корзина: задача уезжает в корзину и восстанавливается (v1.37.0)', async () => {
  const app = await launchApp();
  const window = await mainWindow(app);
  await window.waitForLoadState('domcontentloaded');
  await signInAndOnboard(window);

  // Уникальная задача через форму
  await window.keyboard.press('Control+n');
  await window.getByRole('dialog', { name: 'Новая задача' }).waitFor({ timeout: 5000 });
  const uniqueTitle = `E2E-корзина-${Date.now()}`;
  await window.getByPlaceholder('Что нужно сделать?').fill(uniqueTitle);
  await taskFormSubmitButton(window).click();
  const card = window.locator('.task-card', { hasText: uniqueTitle });
  await expect(card).toBeVisible({ timeout: 5000 });

  // Удаление через контекстное меню карточки: при дефолтном сроке
  // (30 дней) диалог обещает корзину, а не безвозвратное удаление
  await card.first().click({ button: 'right' });
  const ctx = window.locator('.ctx-menu');
  await expect(ctx).toBeVisible();
  await ctx.getByRole('menuitem', { name: 'Удалить', exact: true }).click();
  const confirmDialog = window.getByRole('dialog', { name: 'Удалить задачу?' });
  await expect(confirmDialog.getByText('перемещена в корзину')).toBeVisible();
  await confirmDialog.getByRole('button', { name: 'Удалить' }).click();
  await expect(
    window.locator('.toast--success', { hasText: 'Задача перемещена в корзину' }),
  ).toBeVisible();
  await expect(card).toHaveCount(0, { timeout: 5000 });

  // Бейдж корзины в сайдбаре появился (в общем окружении профиль
  // мог быть восстановлен с прошлыми элементами — точное число
  // недетерминировано, поэтому проверяем видимость)
  const trashButton = window.getByRole('button', { name: /Открыть корзину/ });
  await expect(trashButton.locator('.sidebar-item__badge')).toBeVisible();
  await trashButton.click();
  const trashDialog = window.getByRole('dialog', { name: 'Корзина' });
  await expect(trashDialog).toBeVisible({ timeout: 5000 });

  // Строка: имя, метка вида «Задача», дата удаления и остаток дней
  const row = trashDialog.locator('.archive__row', { hasText: uniqueTitle });
  await expect(row).toBeVisible();
  await expect(row.getByText('Задача', { exact: true })).toBeVisible();
  await expect(row.getByText(/осталось: \d+/)).toBeVisible();

  // Восстановление: задача возвращается на доску, её строка уходит
  // из корзины (прочие элементы профиля — не наше дело)
  await row.getByRole('button', { name: `Восстановить «${uniqueTitle}»` }).click();
  await expect(
    window.locator('.toast--success', { hasText: 'Восстановлено из корзины' }),
  ).toBeVisible();
  await expect(card).toBeVisible({ timeout: 5000 });
  await expect(row).toHaveCount(0, { timeout: 5000 });
  await window.keyboard.press('Escape');
  await trashDialog.waitFor({ state: 'detached', timeout: 5000 });

  await app.close();
});

test('вкладка «Данные»: срок «безвозвратно» удаляет задачи мимо корзины (v1.37.0)', async () => {
  const app = await launchApp();
  const window = await mainWindow(app);
  await window.waitForLoadState('domcontentloaded');
  await signInAndOnboard(window);

  // Настройки → вкладка «Данные» (v1.37.0)
  await window.getByRole('button', { name: 'Настройки' }).click();
  const settings = window.getByRole('dialog', { name: 'Настройки' });
  await expect(settings).toBeVisible({ timeout: 5000 });
  await settings.getByRole('tab', { name: 'Данные' }).click();
  await expect(settings.getByText('Срок хранения корзины')).toBeVisible();

  // Дефолт селектора — «30 дней»; переключаем на «Удалять безвозвратно»
  const retentionSelect = settings.getByRole('button', {
    name: 'Срок хранения удалённых элементов',
  });
  await expect(retentionSelect).toContainText('30 дней');
  await retentionSelect.click();
  await window.getByRole('option', { name: 'Удалять безвозвратно' }).click();
  await expect(retentionSelect).toContainText('Удалять безвозвратно');
  await expect(settings.getByText('стираются сразу')).toBeVisible();
  await window.keyboard.press('Escape');
  await settings.waitFor({ state: 'detached', timeout: 5000 });

  // Создаём и удаляем задачу: диалог снова обещает безвозвратность,
  // тост — «Задача удалена» (не «перемещена в корзину»)
  await window.keyboard.press('Control+n');
  await window.getByRole('dialog', { name: 'Новая задача' }).waitFor({ timeout: 5000 });
  const uniqueTitle = `E2E-без-корзины-${Date.now()}`;
  await window.getByPlaceholder('Что нужно сделать?').fill(uniqueTitle);
  await taskFormSubmitButton(window).click();
  const card = window.locator('.task-card', { hasText: uniqueTitle });
  await expect(card).toBeVisible({ timeout: 5000 });

  await card.first().click({ button: 'right' });
  const ctx = window.locator('.ctx-menu');
  await expect(ctx).toBeVisible();
  await ctx.getByRole('menuitem', { name: 'Удалить', exact: true }).click();
  const confirmDialog = window.getByRole('dialog', { name: 'Удалить задачу?' });
  await expect(confirmDialog.getByText('удалена безвозвратно')).toBeVisible();
  await confirmDialog.getByRole('button', { name: 'Удалить' }).click();
  await expect(window.locator('.toast--success', { hasText: 'Задача удалена' })).toBeVisible();
  await expect(card).toHaveCount(0, { timeout: 5000 });

  // Корзина пуста: бейджа нет, окно показывает пустое состояние
  const trashButton = window.getByRole('button', { name: /Открыть корзину/ });
  await expect(trashButton.locator('.sidebar-item__badge')).toHaveCount(0);
  await trashButton.click();
  const trashDialog = window.getByRole('dialog', { name: 'Корзина' });
  await expect(trashDialog).toBeVisible({ timeout: 5000 });
  await expect(trashDialog.getByText('Корзина пуста')).toBeVisible();
  await window.keyboard.press('Escape');
  await trashDialog.waitFor({ state: 'detached', timeout: 5000 });

  // Возвращаем дефолтный срок — следующие прогоны стартуют с 30 дней
  await window.getByRole('button', { name: 'Настройки' }).click();
  await expect(settings).toBeVisible({ timeout: 5000 });
  await settings.getByRole('tab', { name: 'Данные' }).click();
  await retentionSelect.click();
  await window.getByRole('option', { name: '30 дней' }).click();
  await expect(retentionSelect).toContainText('30 дней');
  await window.keyboard.press('Escape');
  await settings.waitFor({ state: 'detached', timeout: 5000 });

  await app.close();
});

test('встроенная тёмная тема v1.40.0: нейтральная палитра, слоты не протекают в профили', async () => {
  const app = await launchApp();
  const window = await mainWindow(app);
  await window.waitForLoadState('domcontentloaded');

  await signInAndOnboard(window);

  // Настройки → «Внешний вид»; самовосстановление: свои темы
  // прошлого прогона закрепили бы базовый режим — убираем их
  await window.getByRole('button', { name: 'Настройки' }).click();
  const dialog = window.getByRole('dialog', { name: 'Настройки' });
  await expect(dialog).toBeVisible({ timeout: 5000 });
  while ((await dialog.locator('.ct-card').count()) > 0) {
    await dialog.locator('.ct-card').first().getByRole('button', { name: 'Удалить тему?' }).click();
    const confirm = window.getByRole('dialog', { name: 'Удалить тему?' });
    await confirm.getByRole('button', { name: 'Удалить', exact: true }).click();
    await expect.poll(() => dialog.locator('.ct-card').count()).toBeLessThan(1);
  }

  // Включаем встроенную тёмную тему
  await dialog.getByRole('radio', { name: 'Тёмная' }).click();
  await expect(window.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(window.locator('html')).not.toHaveAttribute('data-profile');

  // Палитра «настоящей» тёмной (v1.40.0): нейтральный монохром
  // вместо прежней slate-синевы — вычисленные значения на <html>
  const darkVars = await window.evaluate(() => {
    const cs = getComputedStyle(document.documentElement);
    const pick = (name: string) => cs.getPropertyValue(name).trim();
    return {
      bg: pick('--bg'),
      panel: pick('--panel'),
      modalBg: pick('--modal-bg'),
      listBg: pick('--list-bg'),
      columnBg: pick('--column-bg'),
      columnSurface: pick('--column-surface'),
      border: pick('--border'),
      borderStrong: pick('--border-strong'),
      text: pick('--text'),
      accent: pick('--accent'),
      accentContrast: pick('--accent-contrast'),
      titlebar: pick('--titlebar-bg'),
      toastBg: pick('--toast-bg'),
      overlay: pick('--overlay'),
    };
  });
  // Шесть цветов задачи-вложения + производные customThemeCssVars
  expect(darkVars.bg).toBe('#171717');
  expect(darkVars.panel).toBe('#212121');
  expect(darkVars.modalBg).toBe('#191919');
  expect(darkVars.listBg).toBe('#2c2c2c');
  expect(darkVars.columnBg).toBe('#3b3b3b');
  // Chromium приводит rgba() в custom property к hex8-нотации
  // (0.6 → 0x99 альфа-канал)
  expect(darkVars.columnSurface).toBe('#3b3b3b99');
  expect(darkVars.border).toBe('#3c3c3c');
  expect(darkVars.borderStrong).toBe('#616161');
  // Шестизначный hex с повторяющимися парами Chromium сокращает
  // до трёхсимвольной формы в computed custom property
  expect(darkVars.text).toBe('#fff');
  expect(darkVars.accent).toBe('#fff');
  expect(darkVars.accentContrast).toBe('#333');
  expect(darkVars.titlebar).toBe('#2e2e2e');
  expect(darkVars.toastBg).toBe('#191919');
  // Вуаль модалок — чёрная (v1.41.0): белая «засвечивала» фон
  expect(darkVars.overlay).toBe('#00000073'); // 0.45 → 0x73

  // Столбец доски реально полупрозрачный (эффект 60% из темы
  // пользователя), модалка — #191919, а не панель
  const columnBg = await window
    .locator('.board-col')
    .first()
    .evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(columnBg).toBe('rgba(59, 59, 59, 0.6)');

  // Профиль на тёмной базе (лес) не наследует слоты новой темы:
  // модалки леса = его панели, столбцы сплошные — протечка
  // нейтральных #191919/#3b3b3b в оливковую палитру исключена
  await dialog.getByRole('radio', { name: 'Лес' }).click();
  await expect(window.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(window.locator('html')).toHaveAttribute('data-profile', 'forest');
  const forestVars = await window.evaluate(() => {
    const cs = getComputedStyle(document.documentElement);
    const pick = (name: string) => cs.getPropertyValue(name).trim();
    return { modalBg: pick('--modal-bg'), columnSurface: pick('--column-surface') };
  });
  expect(forestVars.modalBg).not.toBe('#191919');
  // column-surface у леса не объявлен: фолбэк --column-bg (panel-alt)
  expect(forestVars.columnSurface).not.toBe('rgba(59, 59, 59, 0.6)');

  // Возврат к системной теме — следующие тесты стартуют чисто
  await dialog.getByRole('radio', { name: 'Системная' }).click();
  await window.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0, { timeout: 5000 });

  await app.close();
});
test('столбцы в разрезе досок: у каждой доски свой набор (v1.42.0)', async () => {
  const app = await launchApp();
  const window = await mainWindow(app);
  await window.waitForLoadState('domcontentloaded');

  await signInAndOnboard(window);

  // Дефолтная доска накапливает столбцы предыдущих тестов прогона
  // (userData переиспользуется) — берём её id для проверки изоляции
  const firstBoardColumns = await window.evaluate(async () => {
    const api = window.taskApi;
    const ownerId = localStorage.getItem('tm:session');
    const { boards } = await api.boards.list(ownerId);
    const columns = await api.columns.list(boards[0].id);
    return {
      boardId: boards[0].id,
      titles: columns.map((c) => c.title),
      ids: columns.map((c) => c.id),
    };
  });
  // id столбцов — свежие uuid, литеральных 'todo'/'done' больше нет
  expect(firstBoardColumns.ids.some((id) => id === 'todo' || id === 'done')).toBe(false);

  // Новая доска через сайдбар: «+» → диалог «Новая доска»
  const secondBoardName = `E2E-доска-${Date.now()}`;
  await window.getByRole('button', { name: 'Новая доска' }).click();
  const boardDialog = window.getByRole('dialog', { name: 'Новая доска' });
  await expect(boardDialog).toBeVisible({ timeout: 5000 });
  await window.getByPlaceholder('например, Спринт 12').fill(secondBoardName);
  await boardDialog.getByRole('button', { name: 'Создать', exact: true }).click();
  await expect(boardDialog).toHaveCount(0, { timeout: 5000 });

  // Переключаемся на новую доску (клик по чипу в сайдбаре)
  await window.locator('.sidebar-board', { hasText: secondBoardName }).click();
  await window.waitForTimeout(300);

  // У второй доски — СВОИ три столбца, id не пересекаются с первой
  const second = await window.evaluate(async (name) => {
    const api = window.taskApi;
    const ownerId = localStorage.getItem('tm:session');
    const { boards } = await api.boards.list(ownerId);
    const board = boards.find((item) => item.name === name);
    const columns = await api.columns.list(board.id);
    return {
      boardId: board.id,
      ids: columns.map((c) => c.id),
      titles: columns.map((c) => c.title),
    };
  }, secondBoardName);
  // свежая доска несёт ровно дефолтный набор (свои три столбца)
  expect(second.titles).toEqual(['To Do', 'In Progress', 'Done']);
  expect(second.ids).toHaveLength(3);
  // и ни один id не совпадает со столбцами первой доски
  expect(second.ids.filter((id) => firstBoardColumns.ids.includes(id))).toEqual([]);

  // Кастомный столбец на второй доске через «+» канбана
  const uniqueColumn = `E2E-ревью-${Date.now()}`;
  await window.locator('.board-add').click();
  await window.getByPlaceholder('Например: Ревью').fill(uniqueColumn);
  await window.getByRole('button', { name: 'Создать', exact: true }).click();
  const createdOnSecond = window.locator('.board-col', { hasText: uniqueColumn });
  await expect(createdOnSecond).toBeVisible({ timeout: 5000 });

  // Задача на второй доске — в её столбце
  const taskTitle = `E2E-своя-${Date.now()}`;
  await window.keyboard.press('Control+n');
  const form = window.getByRole('dialog', { name: 'Новая задача' });
  await form.waitFor({ timeout: 5000 });
  await window.getByPlaceholder('Что нужно сделать?').fill(taskTitle);
  await form.getByRole('button', { name: 'Создать задачу' }).click();
  // задача появилась на ВТОРОЙ доске (в её первом столбце)
  await expect(window.locator('.task-card', { hasText: taskTitle })).toBeVisible({
    timeout: 5000,
  });

  // Возврат на первую доску: ни кастомного столбца, ни задачи
  await window.locator('.sidebar-board').first().click();
  await window.waitForTimeout(300);
  await expect(window.locator('.board-col', { hasText: uniqueColumn })).toHaveCount(0);
  await expect(window.locator('.task-card', { hasText: taskTitle })).toHaveCount(0);
  // столбцы первой доски не изменились (тот же набор id)
  const firstColumnsAfter = await window.evaluate(async (boardId) => {
    const api = window.taskApi;
    return (await api.columns.list(boardId)).map((c) => c.id);
  }, firstBoardColumns.boardId);
  expect(firstColumnsAfter).toEqual(firstBoardColumns.ids);

  await app.close();
});
// ============================================================
// [END: E2E-тесты]
// ============================================================
