// ============================================================
// Регрессионная проверка бага v1.26.5 (CI-флек e2e app.spec:543).
// Механизм: закрытие редактора тем — useClosing держит узел в DOM
// с aria-hidden 160 мс (exit-анимация); getByRole исключает
// aria-hidden, поэтому toHaveCount(0) проходит ещё ДО
// размонтирования. Если повторное открытие успевает в это окно,
// Modal (до фикса) переводил фазу closing → open на том же узле и
// переиспользовал инстанс редактора — useState(initial.name)
// хранил имя ПЕРВОГО клона. Проверка кликает «Скопировать тему
// «Ледник»» синтетическим кликом из самой страницы посреди
// exit-фазы и читает имя НОВОГО диалога (не aria-hidden, как
// getByRole в тесте). После фикса (Fragment key по счётчику
// сессий в Modal) редактор монтируется заново — имя «(копия 2)».
// Запуск: DISPLAY=:99 CI=true node tests/e2e/verify-closing-race.mjs
// ============================================================
import { _electron as electron } from 'playwright';
import { rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const USER_DATA = join(homedir(), '.config', 'Task Manager');
const CI_ARGS = ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'];

rmSync(USER_DATA, { recursive: true, force: true });
const app = await electron.launch({ args: ['.', ...CI_ARGS] });
try {
  const win = await (async () => {
    const byUrl = (page) => page.url().includes('index.html');
    const deadline = Date.now() + 30_000;
    for (;;) {
      const found = app.windows().find(byUrl);
      if (found) return found;
      if (Date.now() > deadline) throw new Error('main window not found');
      await new Promise((r) => setTimeout(r, 50));
    }
  })();
  await win.waitForLoadState('domcontentloaded');

  const emailField = win.getByPlaceholder('например, anna@example.com');
  if (await emailField.isVisible({ timeout: 3000 }).catch(() => false)) {
    await win.getByRole('tab', { name: 'Регистрация' }).click();
    await emailField.fill(`synth-${Date.now()}@test.local`);
    await win.getByPlaceholder('Не меньше 6 символов').fill('e2e-password');
    await win.getByPlaceholder('Повторите пароль').fill('e2e-password');
    await win.getByRole('button', { name: 'Создать профиль' }).click();
    await win.locator('.auth-card').waitFor({ state: 'detached', timeout: 5000 });
  }
  const startButton = win.getByRole('button', { name: 'Начать работу' });
  if (await startButton.isVisible({ timeout: 3000 }).catch(() => false)) {
    await startButton.click();
  }

  await win.getByRole('button', { name: 'Настройки' }).click();
  const dialog = win.getByRole('dialog', { name: 'Настройки' });
  await dialog.waitFor({ state: 'visible', timeout: 5000 });
  const editor = win.getByRole('dialog', { name: 'Новая тема' });

  // Клон 1 — как в тесте
  await dialog.getByRole('button', { name: 'Скопировать тему «Ледник»' }).click();
  await editor.waitFor({ state: 'visible', timeout: 5000 });
  const first = await editor.getByLabel('Название').inputValue();
  await editor.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await editor.waitFor({ state: 'detached', timeout: 5000 });
  const savedAt = Date.now();

  // Клон 2 — синтетическим кликом ИЗ СТРАНИЦЫ в середине exit-фазы.
  // Чтение — как у теста: getByRole исключает aria-hidden, значит
  // читаем input диалога БЕЗ aria-hidden (новый, не растворяющийся),
  // и ждём ухода старого узла, чтобы селектор был однозначен.
  const second = await win.evaluate(
    () =>
      new Promise((resolve) => {
        const clickClone = () => {
          const btn = document.querySelector(
            '[aria-label="Скопировать тему «Ледник»"]',
          );
          if (!btn) {
            resolve('кнопка клона не найдена');
            return;
          }
          btn.click();
          setTimeout(() => {
            const input = document.querySelector('.ct-editor:not([aria-hidden]) input.input');
            resolve(input ? input.value : '(редактор не открылся)');
          }, 350);
        };
        // фаза closing идёт ~160 мс — кликаем на 60-й, посреди окна
        setTimeout(clickClone, 60);
      }),
  );

  console.log(
    `\n  first="${first}" (сохранён ${Date.now() - savedAt} мс назад)\n` +
      `  second(синтетический клик в exit-фазе)="${second}"\n` +
      `  ВЕРДИКТ: ${
        second === 'Ледник (копия 2)'
          ? 'ок — редактор смонтировался заново'
          : 'ФЛЕК ПОДТВЕРЖДЁН — имя первого клона застряло в переиспользованном инстансе'
      }`,
  );
  process.exitCode = second === 'Ледник (копия 2)' ? 0 : 1;
} finally {
  await app.close().catch(() => {});
}
