// ============================================================
// [START: Живая проверка последовательности запуска (v1.26.1)]
// Не входит в CI-набор: запускает собранное приложение под Xvfb и
// проверяет «разгон запуска» — фикс подвисания анимаций заставки и
// появления главного окна:
//  1. Заставка показывается первой
//  2. Главное окно НАЧИНАЕТ грузить страницу только после показа
//     заставки (+SPLASH_HEADSTART_MS пауза) — гейт очереди загрузки
//  3. Reveal не раньше SPLASH_MIN_MS от старта заставки
//  4. Заставка закрывается ПОЗЖЕ показа главного окна (~120 мс) —
//     compositor-переходы разнесены по кадрам
//  5. Интерфейс приложения (.app-shell) отрендерен
// Дополнительно пишет информационные метрики: количество кадров
// анимации заставки и максимальную паузу между кадрами.
// Запуск: npm run build && node tests/e2e/verify-startup.mjs (Xvfb :99)
// ============================================================
import { _electron as electron } from 'playwright';

const CI_ARGS = ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'];

const t0 = Date.now();
const app = await electron.launch({ args: ['.', ...CI_ARGS] });

/** Вехи запуска, мс от старта процесса. */
const timeline = {
  splashShown: null, // заставка стала видимой
  mainLoadStart: null, // главное окно начало грузить index.html
  mainVisible: null, // reveal: главное окно показано
  splashGone: null, // заставка закрыта
};
const errors = [];
let frames = [];
let splashPage = null;
let mainPage = null;
let mainShell = 0;

/** Снимок окон: URL страницы + видимость каждого окна. */
async function snapshot() {
  try {
    return await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()
        .filter((w) => !w.isDestroyed())
        .map((w) => ({ url: w.webContents.getURL(), visible: w.isVisible() })),
    );
  } catch {
    return [];
  }
}

/** Запуск завершён, когда окно показано И заставка ушла. */
const finished = () =>
  timeline.splashShown !== null && timeline.mainVisible !== null && timeline.splashGone !== null;

const deadline = Date.now() + 30000;
let lastFrameRead = 0;
while (!finished() && Date.now() < deadline) {
  const t = Date.now() - t0;
  const wins = await snapshot();

  const splashWin = wins.find((w) => w.url.includes('splash.html'));
  const mainWin = wins.find((w) => w.url.includes('index.html'));

  if (splashWin?.visible && timeline.splashShown === null) timeline.splashShown = t;
  if (mainWin && timeline.mainLoadStart === null) timeline.mainLoadStart = t;
  if (mainWin?.visible && timeline.mainVisible === null) timeline.mainVisible = t;
  if (timeline.splashShown !== null && !splashWin && timeline.splashGone === null) {
    timeline.splashGone = t;
  }

  // Ручки страниц (появляются, когда окна начинают грузить URL)
  if (!splashPage || !mainPage) {
    for (const page of app.windows()) {
      const url = page.url();
      if (url.includes('splash.html')) splashPage = page;
      if (url.includes('index.html')) mainPage = page;
    }
  }
  // Регистратор кадров заставки: rAF-таймстампы живут на странице,
  // срез забираем, пока окно не закрылось
  if (splashPage && !splashPage.isClosed() && Date.now() - lastFrameRead > 120) {
    lastFrameRead = Date.now();
    try {
      await splashPage.evaluate(() => {
        if (!window.__rafFrames) {
          window.__rafFrames = [];
          const loop = (ts) => {
            window.__rafFrames.push(ts);
            requestAnimationFrame(loop);
          };
          requestAnimationFrame(loop);
        }
      });
      const cur = await splashPage.evaluate(() => window.__rafFrames.slice());
      if (cur.length > frames.length) frames = cur;
    } catch {
      // окно закрывается — срез уже не снять, не критично
    }
  }
  await new Promise((resolve) => setTimeout(resolve, 25));
}

// Ошибки консоли главного окна (после reveal)
if (mainPage && !mainPage.isClosed()) {
  mainPage.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  mainShell = await mainPage.locator('.app-shell').count().catch(() => 0);
}
await new Promise((resolve) => setTimeout(resolve, 700));

// Финальный срез кадров, если заставка по какой-то причине ещё жива
if (splashPage && !splashPage.isClosed()) {
  try {
    const cur = await splashPage.evaluate(() => window.__rafFrames.slice());
    if (cur.length > frames.length) frames = cur;
  } catch {
    // окно уже закрывается
  }
}

const report = [];
const check = (name, ok, detail) => {
  report.push(`${ok ? 'PASS' : 'FAIL'} — ${name}${detail ? ` (${detail})` : ''}`);
};

// Метрики плавности заставки: пауза между соседними кадрами
let maxGap = 0;
let gapsOver50 = 0;
if (frames.length > 2) {
  for (let i = 1; i < frames.length; i++) {
    const gap = frames[i] - frames[i - 1];
    if (gap > maxGap) maxGap = gap;
    if (gap > 50) gapsOver50++;
  }
}

check('Заставка показана', timeline.splashShown !== null, `t=${timeline.splashShown}мс`);
check(
  'Гейт: главное окно грузится после показа заставки (+150мс headstart)',
  timeline.mainLoadStart !== null &&
    timeline.splashShown !== null &&
    timeline.mainLoadStart >= timeline.splashShown + 100,
  `splashShown=${timeline.splashShown}, mainLoadStart=${timeline.mainLoadStart}, разница=${timeline.mainLoadStart - timeline.splashShown}мс`,
);
check(
  'Минимум заставки ~1000мс до reveal',
  timeline.mainVisible !== null && timeline.mainVisible >= 950,
  `mainVisible=${timeline.mainVisible}мс`,
);
check(
  'Staggered close: заставка уходит ПОЗЖЕ показа окна (~120мс)',
  timeline.mainVisible !== null &&
    timeline.splashGone !== null &&
    timeline.splashGone - timeline.mainVisible >= 40 &&
    timeline.splashGone - timeline.mainVisible <= 400,
  `mainVisible=${timeline.mainVisible}, splashGone=${timeline.splashGone}, задержка=${timeline.splashGone - timeline.mainVisible}мс`,
);
check('Интерфейс приложения отрендерен (.app-shell)', mainShell > 0, `count=${mainShell}`);

console.log(
  `INFO — кадры заставки: ${frames.length} шт, макс. пауза ${maxGap}мс, пауз >50мс: ${gapsOver50}`,
);
if (errors.length > 0) console.log('INFO — ошибки консоли main:', JSON.stringify(errors.slice(0, 5)));

console.log(report.join('\n'));
const failed = report.filter((r) => r.startsWith('FAIL')).length;
console.log(`\nИтого: ${report.length - failed}/${report.length} проверок прошло`);
await app.close();
process.exit(failed ? 1 : 0);
// ============================================================
// [END: Живая проверка последовательности запуска (v1.26.1)]
// ============================================================
