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
// мыши, выход из профиля. Drag & drop проверяется вручную (см. readme,
// раздел «Тесты»). Локально этот файл НЕ запускается — держим код
// логически корректным под текущую структуру доски.
// ============================================================
import { test, expect } from '@playwright/test';
import { _electron as electron } from 'playwright';
import type { ElectronApplication, Page } from 'playwright';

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

  // Профиль вошёл: чип профиля в шапке, доска (пустое состояние) на месте
  await expect(window.locator('.titlebar__profile')).toBeVisible({ timeout: 5000 });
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

  // Карточка появилась в столбце To Do (data-column-id вместо классов статуса)
  const todoColumn = window.locator("[data-column-id='todo']");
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
  // Селект столбца в стиле shadcn: триггер-кнопка → пункт списка
  await window.getByLabel('Столбец задачи').click();
  await window.getByRole('option', { name: 'Done', exact: true }).click();
  // Задача выполнена (в isDone-столбце) → в деталях появляется «В архив»
  await window.getByRole('button', { name: 'В архив', exact: true }).click();

  // Задача ушла с доски
  await expect(window.locator('.task-card', { hasText: uniqueTitle })).toHaveCount(0, {
    timeout: 5000,
  });

  // Открываем архив: задача в списке (без тегов — группа «Без тегов»)
  await window.getByRole('button', { name: 'Архив' }).click();
  const archivedRow = window.locator('.archive__row', { hasText: uniqueTitle });
  await expect(archivedRow).toBeVisible({ timeout: 5000 });

  // Возвращаем задачу на доску — она появляется в столбце Done
  await archivedRow.getByRole('button', { name: /^Вернуть задачу/ }).click();
  await expect(window.locator("[data-column-id='done']").getByText(uniqueTitle)).toBeVisible({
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
  await window.getByLabel('Столбец задачи').click();
  await window.getByRole('option', { name: 'Done', exact: true }).click();
  await window.keyboard.press('Escape'); // закрываем детали — дальше работаем с доской
  const doneColumn = window.locator("[data-column-id='done']");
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
  await dialog.getByRole('button', { name: `#${uniqueTag}` }).click();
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
  await dialog.getByRole('button', { name: `#${uniqueTag}` }).click();
  await dialog.locator('.cp__hex-input').fill('#34c759');
  await dialog.getByRole('button', { name: 'Выбрать' }).click();
  const customChip = dialog.locator('.tag-chip--custom');
  await expect(customChip).toBeVisible();
  await expect(customChip).toHaveAttribute('style', /--chip-color:\s*#34c759/);
  await window.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0, { timeout: 5000 });

  // Цвет столбца: меню «⋮» To Do → бирюзовый свотч → класс доски меняется
  const todoColumn = window.locator("[data-column-id='todo']");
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
    await expect
      .poll(() => dialog.locator('.ct-card').count())
      .toBeLessThan(1);
  }

  // Радио-карточка «Тёмная» применяется немедленно: data-theme на <html>
  await dialog.getByRole('radio', { name: 'Тёмная' }).click();
  await expect(window.locator('html')).toHaveAttribute('data-theme', 'dark');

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
    await expect
      .poll(() => dialog.locator('.ct-card').count())
      .toBeLessThan(1);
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
  await expect(dialog.getByText('1.20.0')).toBeVisible();
  await dialog.getByRole('tab', { name: 'Внешний вид' }).click();
  await expect(dialog.locator('.pv__stage')).toBeVisible();

  // Кнопка «копия» на карточке профиля «Ледник»: редактор создания
  // открывается с именем-подсказкой и клоном палитры ледника
  await dialog.getByRole('button', { name: 'Скопировать тему «Ледник»' }).click();
  const editor = window.getByRole('dialog', { name: 'Новая тема' });
  await expect(editor).toBeVisible({ timeout: 5000 });
  await expect(editor.getByLabel('Название')).toHaveValue('Ледник (копия)');

  // Сохраняем клон без правок: тема применяется немедленно
  // (data-profile=custom, как у любой своей темы)
  await editor.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await expect(window.locator('html')).toHaveAttribute('data-profile', 'custom');
  await expect(editor).toHaveCount(0, { timeout: 5000 });

  // Сетка квадратных карточек: клон появился и активен; карточка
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

  // Курсор над заголовком первого столбца (вне .board-col__list):
  // вертикального потребителя нет — колесо обязано уйти в доску.
  // mouse.wheel диспатчит настоящее событие через CDP — слушатель
  // в KanbanBoard получает его и перенаправляет дельту в scrollLeft
  await window.mouse.move(boardBox.x + 120, boardBox.y + 16);
  await window.mouse.wheel(0, 600);
  await expect
    .poll(() => board.evaluate((el) => el.scrollLeft))
    .toBeGreaterThan(0);

  // Обратное направление откатывает доску влево. Точное значение
  // зависит от clamp у правого края (дельта могла упереться в max),
  // поэтому сравниваем со значением ДО отката, а не с нулём
  const scrolled = await board.evaluate((el) => el.scrollLeft);
  await window.mouse.wheel(0, -600);
  await expect
    .poll(() => board.evaluate((el) => el.scrollLeft))
    .toBeLessThan(scrolled);

  await app.close();
});

test('выход из профиля возвращает на экран входа', async () => {
  const app = await launchApp();
  const window = await mainWindow(app);
  await window.waitForLoadState('domcontentloaded');

  const email = await signInAndOnboard(window);

  // Чип профиля открывает дропдаун с данными профиля
  await expect(window.locator('.titlebar__profile')).toBeVisible({ timeout: 5000 });
  await window.locator('.titlebar__profile').click();
  await expect(window.locator('.titlebar__profile-dropdown')).toBeVisible();

  // «Выйти» закрывает сессию — приложение возвращается к экрану входа
  await window.getByRole('menuitem', { name: 'Выйти' }).click();
  await expect(window.locator('.auth-card')).toBeVisible({ timeout: 5000 });
  // чип профиля скрыт, FAB на экране входа нет
  await expect(window.locator('.titlebar__profile')).toHaveCount(0);
  await expect(window.getByRole('button', { name: 'Создать задачу', exact: true })).toHaveCount(0);

  // Повторный вход тем же профилем снова открывает доску (когда профиль
  // создан этим прогоном; при восстановленной сессии почта неизвестна —
  // этот шаг пропускается)
  if (email !== null) {
    await window.getByPlaceholder('например, anna@example.com').fill(email);
    await window.getByPlaceholder('Не меньше 6 символов').fill('e2e-password');
    await window.getByRole('button', { name: 'Войти' }).click();
    await expect(window.locator('.auth-card')).toHaveCount(0, { timeout: 5000 });
    await expect(window.locator('.titlebar__profile')).toBeVisible({ timeout: 5000 });
  }

  await app.close();
});
// ============================================================
// [END: E2E-тесты]
// ============================================================
