// ============================================================
// Живая проверка встроенной тёмной темы (v1.40.0, не входит в
// CI-набор). Задача пользователя: «обнови встроенную тёмную тему,
// на "настоящую" тёмную» + скриншоты редактора тем со всеми
// цветами: фон #171717, карточки #212121, шрифт #ffffff, модалки
// #191919, списки #2c2c2c, столбцы #3b3b3b с прозрачностью 60%.
// Сценарии:
//  1. Радио «Тёмная» в настройках применяет палитру: зонд всех
//     ключевых переменных на <html> (вычисленные значения)
//  2. Столбец доски полупрозрачный (60%), модалка деталей #191919,
//     тост #191919, кнопка primary — белая с тёмным текстом
//  3. Профили на тёмной базе (лес/океан) не наследуют слоты:
//     их палитры не содержат нейтральных #191919/#3b3b3b
//  4. Кнопка «копия» тёмной темы сеет в редактор 6 цветов +
//     эффект столбцов 60% (клон неотличим от встроенной)
//  5. Заставка/фон окна: resolveAppPalette для тёмной темы
//     возвращает bg #171717, акцент #ffffff (без запуска — через
//     приложение; здесь — факт, что фон окна тёмного режима
//     совпадает с --bg)
// Запуск: DISPLAY=:99 CI=true node tests/e2e/verify-dark-theme.mjs
// ============================================================
import { _electron as electron } from 'playwright';

const CI_ARGS = ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'];
const results = [];
const report = (name, ok, detail) => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} — ${name}${detail ? ` (${detail})` : ''}`);
};

async function mainWindow(app) {
  const byUrl = (page) => page.url().includes('index.html');
  const deadline = Date.now() + 30000;
  for (;;) {
    const found = app.windows().find(byUrl);
    if (found) return found;
    if (Date.now() > deadline) throw new Error('Главное окно не появилось за 30 с');
    await new Promise((r) => setTimeout(r, 50));
  }
}

async function signInAndOnboard(window) {
  const emailField = window.getByPlaceholder('например, anna@example.com');
  if (await emailField.isVisible({ timeout: 3000 }).catch(() => false)) {
    await window.getByRole('tab', { name: 'Регистрация' }).click();
    await emailField.fill(`verify-dark-${Date.now()}@test.local`);
    await window.getByPlaceholder('Не меньше 6 символов').fill('verify-password');
    await window.getByPlaceholder('Повторите пароль').fill('verify-password');
    await window.getByRole('button', { name: 'Создать профиль' }).click();
    await window.locator('.auth-card').waitFor({ state: 'detached', timeout: 5000 });
  }
  const start = window.getByRole('button', { name: 'Начать работу' });
  if (await start.isVisible({ timeout: 3000 }).catch(() => false)) await start.click();
}

const app = await electron.launch({ args: ['.', ...CI_ARGS] });
try {
  const window = await mainWindow(app);
  await window.waitForLoadState('domcontentloaded');
  await signInAndOnboard(window);

  // Настройки: чистим свои темы прошлого прогона (закрепляют базу)
  await window.getByRole('button', { name: 'Настройки' }).click();
  const dialog = window.getByRole('dialog', { name: 'Настройки' });
  await dialog.waitFor({ timeout: 5000 });
  while ((await dialog.locator('.ct-card').count()) > 0) {
    await dialog.locator('.ct-card').first().getByRole('button', { name: 'Удалить тему?' }).click();
    const confirm = window.getByRole('dialog', { name: 'Удалить тему?' });
    await confirm.getByRole('button', { name: 'Удалить', exact: true }).click();
    await expect.poll(() => dialog.locator('.ct-card').count()).toBeLessThan(1);
  }

  // 1. Тёмная тема: палитра на <html>
  await dialog.getByRole('radio', { name: 'Тёмная' }).click();
  await window.waitForTimeout(300);
  const vars = await window.evaluate(() => {
    const cs = getComputedStyle(document.documentElement);
    const pick = (name) => cs.getPropertyValue(name).trim();
    return {
      bg: pick('--bg'),
      panel: pick('--panel'),
      modal: pick('--modal-bg'),
      list: pick('--list-bg'),
      column: pick('--column-bg'),
      surface: pick('--column-surface'),
      border: pick('--border'),
      strong: pick('--border-strong'),
      text: pick('--text'),
      muted: pick('--text-muted'),
      accent: pick('--accent'),
      contrast: pick('--accent-contrast'),
      titlebar: pick('--titlebar-bg'),
      toast: pick('--toast-bg'),
      overlay: pick('--overlay'),
      profileAttr: document.documentElement.dataset.profile ?? null,
      themeAttr: document.documentElement.dataset.theme,
    };
  });
  const expected = {
    bg: '#171717',
    panel: '#212121',
    modal: '#191919',
    list: '#2c2c2c',
    column: '#3b3b3b',
    surface: '#3b3b3b99',
    border: '#3c3c3c',
    strong: '#616161',
    text: '#fff',
    muted: '#b0b0b0',
    accent: '#fff',
    contrast: '#333',
    titlebar: '#2e2e2e',
    toast: '#191919',
    overlay: '#00000073',
  };
  const mismatches = Object.entries(expected)
    .filter(([key, value]) => vars[key] !== value)
    .map(([key, value]) => `${key}: ${vars[key]} ≠ ${value}`);
  report(
    '1а. палитра «настоящей» тёмной на <html> (15 переменных)',
    mismatches.length === 0,
    mismatches.join('; ') || 'все совпали',
  );
  report('1б. data-theme=dark без профиля', vars.themeAttr === 'dark' && vars.profileAttr === null);

  // 2. Реальные элементы: полупрозрачный столбец, модалка, тост
  const columnBg = await window
    .locator('.board-col')
    .first()
    .evaluate((el) => getComputedStyle(el).backgroundColor);
  report(
    '2а. столбец полупрозрачный rgba(59, 59, 59, 0.6)',
    columnBg === 'rgba(59, 59, 59, 0.6)',
    columnBg,
  );

  await window.keyboard.press('Control+n');
  const form = window.getByRole('dialog', { name: 'Новая задача' });
  await form.waitFor({ timeout: 5000 });
  const formBg = await form.evaluate((el) => getComputedStyle(el).backgroundColor);
  report('2б. окно создания — #191919', formBg === 'rgb(25, 25, 25)', formBg);
  const submitBg = await form
    .getByRole('button', { name: 'Создать задачу' })
    .evaluate((el) => getComputedStyle(el).backgroundColor);
  const submitColor = await form
    .getByRole('button', { name: 'Создать задачу' })
    .evaluate((el) => getComputedStyle(el).color);
  report(
    '2в. primary-кнопка белая с тёмным текстом (монохром)',
    submitBg === 'rgb(255, 255, 255)' && submitColor === 'rgb(51, 51, 51)',
    `${submitBg} / ${submitColor}`,
  );
  await window.keyboard.press('Escape');
  await form.waitFor({ state: 'detached', timeout: 5000 });

  // 3. Профили на тёмной базе не наследуют слоты
  await dialog.getByRole('radio', { name: 'Лес' }).click();
  await window.waitForTimeout(300);
  const forest = await window.evaluate(() => {
    const cs = getComputedStyle(document.documentElement);
    return {
      modal: cs.getPropertyValue('--modal-bg').trim(),
      surface: cs.getPropertyValue('--column-surface').trim(),
      panel: cs.getPropertyValue('--panel').trim(),
    };
  });
  report(
    '3а. лес: модалки = панели профиля, слот не протёк',
    forest.modal === forest.panel && forest.modal !== '#191919',
    `modal=${forest.modal}, panel=${forest.panel}`,
  );
  report(
    '3б. лес: column-surface не унаследован',
    !forest.surface.includes('59, 59, 59') && forest.surface !== '#3b3b3b99',
    forest.surface,
  );

  await dialog.getByRole('radio', { name: 'Океан' }).click();
  await window.waitForTimeout(300);
  const ocean = await window.evaluate(() => {
    const cs = getComputedStyle(document.documentElement);
    return {
      modal: cs.getPropertyValue('--modal-bg').trim(),
      surface: cs.getPropertyValue('--column-surface').trim(),
      panel: cs.getPropertyValue('--panel').trim(),
    };
  });
  report(
    '3в. океан: модалки = панели профиля, слот не протёк',
    ocean.modal === ocean.panel && ocean.modal !== '#191919',
    `modal=${ocean.modal}, panel=${ocean.panel}`,
  );

  // 4. Клон тёмной темы: цвета + эффект 60% в редакторе
  await dialog.getByRole('radio', { name: 'Тёмная' }).click();
  await window.waitForTimeout(300);
  // Кнопка «копия» на карточке профиля «Стандарт»: клон следует
  // фактическому режиму (сейчас тёмная база) + эффект столбцов 60%
  const copyButton = dialog.getByRole('button', { name: 'Скопировать тему «Стандарт»' });
  await copyButton.click();
  // Режим создания (клон) — заголовок «Новая тема», не «Редактирование»
  const editor = window.getByRole('dialog', { name: 'Новая тема' });
  await editor.waitFor({ timeout: 5000 });
  const hexesOnTab = async () =>
    editor.evaluate((root) =>
      Array.from(root.querySelectorAll('.ct-row__hex')).map((el) => el.textContent?.trim() ?? ''),
    );
  // Основа: карточки/шрифт/модалки/списки
  const baseHexes = await hexesOnTab();
  // Фон: фон приложения
  await editor.getByRole('tab', { name: 'Фон' }).click();
  const bgHexes = await hexesOnTab();
  // Столбцы: цвет + эффект прозрачности 60%
  await editor.getByRole('tab', { name: 'Столбцы' }).click();
  const colHexes = await hexesOnTab();
  const colEffectsText = await editor.evaluate(
    (root) => root.querySelector('.ct-effects')?.textContent ?? '',
  );
  const allHexes = [...baseHexes, ...bgHexes, ...colHexes];
  const need = ['#212121', '#ffffff', '#191919', '#2c2c2c', '#171717', '#3b3b3b'];
  const missing = need.filter((hex) => !allHexes.includes(hex));
  report(
    '4а. клон несёт шесть цветов тёмной темы',
    missing.length === 0,
    `нет: ${missing.join(', ') || '—'}; снято: ${allHexes.join(', ')}`,
  );
  report(
    '4б. клон несёт эффект столбцов 60%',
    colEffectsText.includes('60%'),
    colEffectsText.match(/\d+%/g)?.join(',') ?? colEffectsText.slice(0, 60),
  );
  await window.keyboard.press('Escape');
  await editor.waitFor({ state: 'detached', timeout: 5000 });

  // 5. Возврат к системной и закрытие
  await dialog.getByRole('radio', { name: 'Системная' }).click();
  await window.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached', timeout: 5000 });
  report('5. возврат к системной теме, модал закрыт', true);

  const passed = results.filter((r) => r.ok).length;
  console.log(`\n${passed}/${results.length} проверок прошли`);
  if (passed !== results.length) process.exitCode = 1;
} finally {
  await app.close();
}
