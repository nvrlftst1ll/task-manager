// ============================================================
// [START: Смоук-спек настроек с финальными скриншотами (v1.20.0)]
// Прогоняет живые сценарии вкладки «Внешний вид»: предпросмотр,
// светлая/тёмная темы, клонирование профиля «Ледник», сохранение
// клона (сетка квадратных карточек) и вкладка «Резервное
// копирование». Снимки пишет в test-results/ — артефакты для
// визуального ревью (VLM); assertions гарантируют, что потоки
// работают. В конце удаляет сохранённую тему — не оставляет
// состояния app.spec (та дополняется самовосстановлением).
// Запуск: как обычный e2e (npm run test:e2e) либо локально в Xvfb:
// DISPLAY=:99 CI=true npx playwright test tests/e2e/screenshot.spec.ts
// ============================================================
import { test, expect } from '@playwright/test';
import type { ElectronApplication, Page } from 'playwright';
import { _electron as electron } from 'playwright';

const CI_ARGS = process.env.CI ? ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'] : [];

async function launchApp(): Promise<ElectronApplication> {
  return electron.launch({ args: ['.', ...CI_ARGS] });
}

async function mainWindow(app: ElectronApplication): Promise<Page> {
  const byUrl = (page: Page) => page.url().includes('index.html');
  const deadline = Date.now() + 30_000;
  for (;;) {
    const found = app.windows().find(byUrl);
    if (found) return found;
    if (Date.now() > deadline) throw new Error('Главное окно не появилось за 30 с');
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

async function signInAndOnboard(window: Page): Promise<void> {
  const emailField = window.getByPlaceholder('например, anna@example.com');
  if (await emailField.isVisible({ timeout: 3000 }).catch(() => false)) {
    await window.getByRole('tab', { name: 'Регистрация' }).click();
    const email = `shot-${Date.now()}@test.local`;
    await emailField.fill(email);
    await window.getByPlaceholder('Не меньше 6 символов').fill('e2e-password');
    await window.getByPlaceholder('Повторите пароль').fill('e2e-password');
    await window.getByRole('button', { name: 'Создать профиль' }).click();
    await window.locator('.auth-card').waitFor({ state: 'detached', timeout: 5000 });
  }
  const startButton = window.getByRole('button', { name: 'Начать работу' });
  if (await startButton.isVisible({ timeout: 3000 }).catch(() => false)) {
    await startButton.click();
  }
}

test('screenshot v1.20.0: снимки модала настроек', async () => {
  const app = await launchApp();
  const window = await mainWindow(app);
  await window.waitForLoadState('domcontentloaded');
  await signInAndOnboard(window);

  await window.getByRole('button', { name: 'Настройки' }).click();
  const dialog = window.getByRole('dialog', { name: 'Настройки' });
  await dialog.waitFor({ state: 'visible', timeout: 5000 });
  await window.waitForTimeout(400);

  // 1. Внешний вид, светлая тема (default), верх: предпросмотр
  await dialog.locator('.settings-pane').evaluate((el) => {
    el.scrollTop = 0;
  });
  await window.waitForTimeout(200);
  await dialog.screenshot({ path: 'test-results/shot-1-appearance-light.png' });

  // 2. Прокрутка вниз: темы, профили с кнопкой «копия»
  await dialog.locator('.settings-pane').evaluate((el) => {
    el.scrollTop = el.scrollHeight * 0.45;
  });
  await window.waitForTimeout(200);
  await dialog.screenshot({ path: 'test-results/shot-2-themes-profiles.png' });

  // 3. Тёмная базовая тема — та же вкладка (радио «Тёмная»)
  await dialog.getByRole('radio', { name: 'Тёмная' }).click();
  await dialog.locator('.settings-pane').evaluate((el) => {
    el.scrollTop = 0;
  });
  await window.waitForTimeout(250);
  await dialog.screenshot({ path: 'test-results/shot-3-appearance-dark.png' });
  await dialog.getByRole('radio', { name: 'Системная' }).click();

  // 4. Клон «Ледника» и сохранение — сетка квадратных карточек
  await dialog.getByRole('button', { name: 'Скопировать тему «Ледник»' }).click();
  const editor = window.getByRole('dialog', { name: 'Новая тема' });
  await editor.waitFor({ state: 'visible', timeout: 5000 });
  await window.waitForTimeout(300);
  await editor.screenshot({ path: 'test-results/shot-4-clone-editor.png' });
  await editor.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await editor.waitFor({ state: 'detached', timeout: 5000 });
  await window.waitForTimeout(300);
  await dialog.locator('.ct-grid').scrollIntoViewIfNeeded();
  await window.waitForTimeout(200);
  await dialog.screenshot({ path: 'test-results/shot-5-ct-grid.png' });

  // 5. Вкладка «Резервное копирование» (сайдбар на тёмном лесе не нужен — светлая база)
  await dialog.getByRole('tab', { name: 'Резервное копирование' }).click();
  await window.waitForTimeout(200);
  await dialog.screenshot({ path: 'test-results/shot-6-backup.png' });

  // 6. Чистим за собой: удаляем сохранённую тему — иначе она
  // закрепит базовый режим и сломает data-theme в app.spec
  await dialog.getByRole('tab', { name: 'Внешний вид' }).click();
  const activeCard = dialog.locator('.ct-card').first();
  await activeCard.getByRole('button', { name: 'Удалить тему?' }).click();
  const confirmDelete = window.getByRole('dialog', { name: 'Удалить тему?' });
  await confirmDelete.getByRole('button', { name: 'Удалить', exact: true }).click();
  await expect(dialog.locator('.ct-card')).toHaveCount(0, { timeout: 5000 });

  await app.close();
});
