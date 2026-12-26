/*
 * Перевірка зібраного застосунку у справжньому Chrome: два пристрої, файл бази, робота без мережі.
 *   npm run build && CHROME=/шлях/до/chrome node test/e2e.mjs [папка для знімків екрана]
 */
import { createServer } from 'node:http';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import puppeteer from 'puppeteer-core';

const ROOT = new URL('../../app/', import.meta.url).pathname;
const SHOTS = process.argv[2];
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const server = createServer((q, r) => {
  const p = new URL(q.url, 'http://x').pathname.replace(/^\/repo\/app\//, '');
  try {
    const f = join(ROOT, p || 'index.html');
    r.writeHead(200, { 'content-type': TYPES[extname(f)] ?? 'application/octet-stream' }).end(readFileSync(f));
  } catch {
    r.writeHead(404).end();
  }
});
await new Promise((ok) => server.listen(0, ok));
const URL_ = `http://localhost:${server.address().port}/repo/app/`;
const PASSWORD = 'пароль для перевірки';
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
let failed = 0;
const ok = (name, value) => {
  if (!value) failed += 1;
  console.log(`${value ? '✓' : '✗'} ${name}`);
};

async function device(name, phone) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setViewport(phone ? { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 1 } : { width: 1360, height: 860 });
  page.setDefaultTimeout(15_000);
  page.on('console', (m) => m.type() === 'error' && errors.push(`${name}: ${m.text()}`));
  page.on('pageerror', (e) => errors.push(`${name}: ${e.stack}`));
  const dir = mkdtempSync(join(tmpdir(), 'e2e-'));
  const cdp = await browser.target().createCDPSession();
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', browserContextId: context.id, downloadPath: dir });
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  const d = {
    page, dir, pause,
    // Останній збіг: діалоги й форми розташовано нижче за однойменні кнопки шапки.
    async click(text, sel = 'button, a, label') {
      const h = await page.waitForFunction((t, s) => [...document.querySelectorAll(s)].find((e) => e.offsetParent && !e.disabled && (e.textContent.trim() === t || e.getAttribute('aria-label') === t)), {}, text, sel).catch(() => { throw new Error(`${name}: немає кнопки «${text}» на ${page.url()}`); });
      await h.evaluate((e) => e.scrollIntoView({ block: 'center' }));
      await h.click();
      await pause(120);
    },
    async row(text) {
      const h = await page.waitForFunction((t) => [...document.querySelectorAll('button.a-row, th button')].find((e) => e.offsetParent && (e.querySelector('strong') ?? e).textContent.includes(t)), {}, text).catch(() => { throw new Error(`${name}: немає рядка «${text}» на ${page.url()}`); });
      await h.evaluate((e) => e.scrollIntoView({ block: 'center' }));
      await h.click();
      await pause(150);
    },
    async fill(label, value, n = 0) {
      const h = await page.waitForFunction((t, i) => [...document.querySelectorAll('input, textarea')].filter((e) => e.offsetParent && (e.getAttribute('aria-label') === t || e.closest('label')?.querySelector('span')?.textContent === t || e.placeholder === t))[i], {}, label, n).catch(() => { throw new Error(`${name}: немає поля «${label}» на ${page.url()}`); });
      await h.evaluate((e) => e.scrollIntoView({ block: 'center' }));
      await h.evaluate((e) => e.select?.());
      await h.type(value);
    },
    text: () => page.evaluate(() => document.body.innerText),
    async has(t) {
      return page.waitForFunction((x) => document.body.innerText.toLowerCase().includes(x.toLowerCase()), { timeout: 6000 }, t).then(() => true, () => false);
    },
    async go(path) {
      await page.evaluate((p) => (location.hash = p), path);
      await pause(250);
    },
    async shot(n) {
      if (SHOTS) await page.screenshot({ path: join(SHOTS, `${n}.png`) });
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (wide > 0) ok(`${name}/${n}: сторінка ширша за екран на ${wide}`, false);
    },
    async upload(role, file) {
      const h = await page.waitForSelector(`input[data-role=${role}]`);
      await h.uploadFile(file);
      await pause(400);
    },
    async save() {
      await d.go('/today/sync');
      const before = readdirSync(dir).length;
      await d.click('Зберегти базу у файл');
      for (let i = 0; i < 50 && (readdirSync(dir).length === before || readdirSync(dir).some((f) => f.endsWith('.crdownload'))); i++) await pause(100);
      const files = readdirSync(dir).sort();
      return join(dir, files.at(-1));
    },
    async open(file) {
      await d.go('/today/sync');
      await d.upload('import', file);
      await page.waitForFunction(() => !document.body.innerText.includes('Читаю файл'));
    },
  };
  await page.goto(URL_);
  return d;
}

try {
  const a = await device('ноутбук', false);
  await a.page.waitForSelector('.x-card');
  await a.shot('01-start');
  await a.click('Створити нову базу');
  await a.fill('Прізвище та ініціали', 'Тестова О. О.');
  await a.fill('Пароль бази', PASSWORD);
  await a.fill('Пароль ще раз', PASSWORD);
  await a.click('Створити базу');
  await a.page.waitForSelector('.n-key', { timeout: 60_000 });
  const recovery = await a.page.$eval('.n-key', (e) => e.textContent);
  ok('ключ відновлення показано', /^([0-9A-Z]{4}-){8}[0-9A-Z]{4}$/.test(recovery));
  await a.click('Ключ збережено');
  await a.click('Перейти до застосунку');
  ok('база відкрилася на «Сьогодні»', await a.has('Незавершених записів немає'));
  await a.shot('02-today-empty');

  // складник, потім виріб із ним і фото
  await a.go('/items');
  await a.click('+ Новий виріб');
  await a.click('Деталь');
  await a.fill('Опис', 'Перша деталь');
  await a.click('Створити виріб');
  ok('номер надано за правилом', await a.has('Д-0001'));
  await a.go('/items');
  await a.click('+ Новий виріб');
  await a.click('Вузол');
  await a.fill('Опис', 'Перший вузол');
  const png = join(a.dir, '..', `photo-${Date.now()}.png`);
  const cdata = await a.page.evaluate(() => { const c = document.createElement('canvas'); c.width = 2000; c.height = 1200; const g = c.getContext('2d'); g.fillStyle = '#69c'; g.fillRect(0, 0, 2000, 1200); g.fillStyle = '#333'; g.fillRect(600, 300, 800, 600); return c.toDataURL('image/png').split(',')[1]; });
  writeFileSync(png, Buffer.from(cdata, 'base64'));
  await (await a.page.waitForSelector('input[type=file][accept^=image]')).uploadFile(png);
  await a.page.waitForSelector('.a-pic');
  await a.click('+ Додати');
  await a.row('Д-0001');
  await a.shot('03-item-form');
  await a.click('Створити виріб');
  ok('складник і вузол збережено', (await a.has('ВЗ-0001')) && (await a.has('Встановлено без протоколу')));

  await a.go('/lots');
  await a.click('+ Новий матеріал');
  await a.fill('Назва', 'Матеріал 1');
  await a.fill('Посилання на товар', 'https://example.com/item');
  await a.click('Додати матеріал');
  ok('матеріал збережено', await a.has('example.com'));
  await a.go('/tools');
  await a.click('+ Нове обладнання');
  await a.fill('Назва', 'Прилад 1');
  await a.click('Додати обладнання');
  ok('обладнання збережено', await a.has('ОБ-0001'));

  // чернетка лишається після «Закрити»
  await a.go('/lots');
  await a.click('+ Новий матеріал');
  await a.fill('Назва', 'Недописаний');
  await a.click('Закрити');
  ok('закрита форма стала чернеткою', (await a.has('Недописаний')) && (await a.has('Чернетка')));

  // конструктор: секція про складник
  await a.go('/tpls');
  await a.click('+ Новий шаблон');
  await a.fill('Назва', 'Перевірка вузла');
  await a.click('Випробування');
  await a.click('Вузол');
  await a.click('Приклад на три кроки');
  ok('кроки мають назви', await a.page.$eval('.b-g .x-steps', (e) => e.innerText.includes('Підготовка') && e.innerText.includes('Результат')));
  await a.click('3. Результат', '.b-g:not(.b-pv) .x-steps button');
  await a.click('+ Рішення');
  await a.page.evaluate(() => [...document.querySelectorAll('.b-c')].at(-1).querySelectorAll('.a-ch')[1].click());
  await a.pause(200);
  await a.shot('04-template');
  await a.click('Аркуш A4');
  await a.shot('05-template-a4');
  await a.click('Зберегти шаблон');
  ok('шаблон збережено', await a.has('Редакція 1'));

  // протокол від виробу
  await a.go('/items');
  await a.row('ВЗ-0001');
  await a.click('+ Новий протокол');
  await a.click('Випробування');
  await a.row('Перевірка вузла');
  await a.shot('06-proto-setup');
  await a.click('Почати заповнення');
  ok('протокол відкрито за шаблоном', await a.has('Поверхню перевірено'));
  await a.click('Далі: Робота');
  await a.click('Далі: Результат');
  await a.click('Позначити заповненим');
  ok('незаповнене перелічено', await a.has('Щоб позначити протокол заповненим'));
  await a.shot('07-missing');
  await a.click('1. Підготовка ✓', '.x-steps button').catch(() => a.page.evaluate(() => document.querySelector('.x-steps button').click()));
  await a.pause(200);
  await a.click('Початок: зараз');
  await a.click('Прилад 1: вибрати');
  await a.row('ОБ-0001');
  await a.click('Так');
  await a.click('Усе правильно');
  await a.shot('08-fill');
  await a.click('Далі: Робота');
  await a.click('+ Рядок');
  await a.click('Час: зараз');
  await a.fill('Параметр А, мм', '3,25');
  await a.click('Далі: Результат');
  await a.fill('Розмір А, мм', '10,2');
  await a.fill('Розмір Б, мм', '25');
  ok('відхилення показано', await a.has('Поза допуском'));
  await a.page.evaluate(() => document.querySelectorAll('.x-fill .a-ch[aria-pressed]')[0].click());
  await a.pause(100);
  await a.page.evaluate(() => [...document.querySelectorAll('.x-fill .a-sec')].filter((s) => s.innerText.includes('Деталь'.toUpperCase()) || s.innerText.includes('Деталь'))[0].querySelectorAll('.a-ch')[1].click());
  await a.pause(900);
  await a.page.reload();
  ok('після перезавантаження введене на місці', (await a.has('Розмір А')) && (await a.page.evaluate(() => [...document.querySelectorAll('input')].some((i) => i.value === '10,2'))));
  await a.fill('Висновок', 'Усе гаразд');
  await a.click('Позначити заповненим');
  ok('протокол на перевірці', await a.has('Позначити перевіреним'));
  await a.shot('09-proto');
  await a.click('Усі записи');
  ok('записи видно', (await a.has('25 (поза допуском)')) && (await a.has('3,25')));
  await a.shot('10-records');
  await a.click('Документ A4');
  await a.shot('11-a4');
  if (SHOTS) await a.page.pdf({ path: join(SHOTS, 'a4.pdf'), preferCSSPageSize: true, printBackground: true });
  await a.click('Позначити перевіреним');
  await a.click('Затвердити');
  await a.click('Огляд');
  ok('затверджено, одна людина позначена', (await a.has('Затверджено')) && (await a.has('одна людина')));
  await a.go('/items');
  ok('стани виробів визначено протоколом', (await a.has('Брак')) && (await a.has('Придатний')));
  await a.shot('12-items');
  await a.row('Д-0001');
  ok('результат видно на сторінці складника', await a.has('Перевірено у складі збірки'));
  await a.shot('13-part');

  // порівняння
  await a.go('/settings/safety');
  await a.shot('14-safety');
  await a.click('Додати умовний приклад');
  await a.pause(1500);
  await a.go('/cmp');
  await a.click('+ Нове порівняння');
  await a.fill('Назва', 'Два вузли');
  await a.row('ВЗ-0001');
  await a.row('ВЗ-0002');
  await a.click('Зберегти порівняння');
  ok('порівняння показує значення', (await a.has('10,2')) && (await a.has('Протоколів немає')));
  await a.shot('15-cmp');
  for (const [n, p] of [['16-people', '/settings'], ['17-docs', '/settings/docs'], ['18-sync', '/today/sync'], ['19-news', '/today/news'], ['20-today', '/today']]) {
    await a.go(p);
    await a.shot(n);
  }

  // файл бази й другий пристрій
  const file = await a.save();
  ok('файл бази збережено', file.endsWith('.prtb'));
  await a.upload('check', file);
  ok('збережений файл перевірено', await a.has('Файл збігається'));
  const raw = readFileSync(file).toString('utf8');
  ok('у файлі немає відкритих даних', !raw.includes('Перша деталь') && !raw.includes('Тестова'));

  const b = await device('телефон', true);
  await b.page.waitForSelector('.x-card');
  await b.shot('30-start');
  await b.click('Відкрити базу з файлу');
  await b.upload('open', file);
  await b.fill('Пароль бази', 'неправильний пароль');
  await b.click('Відкрити');
  ok('неправильний пароль відхилено', await b.page.waitForFunction(() => document.body.innerText.includes('Пароль не підходить'), { timeout: 60_000 }).then(() => true, () => false));
  await b.fill('Пароль бази', PASSWORD);
  await b.click('Відкрити');
  await b.page.waitForFunction(() => document.body.innerText.includes('Хто працює'), { timeout: 60_000 });
  await b.fill('Або нова людина', 'Другий В. В.');
  await b.click('Додати й продовжити');
  await b.go('/items');
  ok('другий пристрій бачить вироби', await b.has('ВЗ-0001'));
  await b.shot('31-items');
  await b.row('ВЗ-0001');
  await b.pause(300);
  ok('фото передано', await b.page.$('.a-hi') && await (async () => { await b.page.click('.a-phb'); await b.pause(400); return b.page.$eval('.x-full', (e) => e.src.startsWith('blob:') && e.naturalWidth === 1600); })());
  await b.shot('32-item');

  // незалежні зміни того самого поля
  await b.click('Редагувати');
  await b.fill('Опис', 'Опис з телефона');
  await b.shot('33-item-form');
  await b.click('Зберегти зміни');
  await a.go('/items');
  await a.row('ВЗ-0001');
  await a.click('Редагувати');
  await a.fill('Опис', 'Опис з ноутбука');
  await a.fill('Креслення', 'К-77');
  await a.click('Зберегти зміни');
  await a.open(await b.save());
  await a.go('/today/todo');
  ok('різні значення потребують дії', await a.has('Різні значення з двох пристроїв'));
  await a.shot('21-todo');
  await a.click('Узгодити', '.a-lk');
  await a.shot('22-conflict');
  await a.page.evaluate(() => [...document.querySelectorAll('.a-row')].find((r) => r.innerText.includes('Опис з телефона')).querySelector('.a-lk').click());
  ok('узгоджено', await a.has('Усе узгоджено'));
  await b.open(await a.save());
  await b.go('/items');
  await b.row('ВЗ-0001');
  ok('обидва пристрої однакові', (await b.has('Опис з телефона')) && (await b.has('К-77')));
  await a.open(await b.save());
  await a.go('/today/sync');
  ok('інший пристрій підтвердив зміни', await a.has('Підтвердив ваші зміни'));
  await b.go('/today/sync');
  await b.shot('34-sync');
  for (const [n, p] of [['35-today', '/today'], ['36-news', '/today/news'], ['37-more', '/more'], ['38-docs', '/settings/docs'], ['39-protos', '/protos'], ['40-cmp', '/cmp'], ['45-tpls', '/tpls']]) {
    await b.go(p);
    await b.shot(n);
  }
  await b.go('/protos');
  await b.row('ПР-');
  await b.click('Усі записи');
  await b.shot('41-records');
  await b.click('Документ A4');
  await b.shot('42-a4');
  await b.go('/tpls');
  await b.row('Перевірка вузла');
  await b.click('Редагувати');
  await b.click('Кроки й поля');
  await b.shot('43-template');
  await b.click('Перегляд', '.a-tb button');
  await b.shot('44-template-view');

  // видалення, архів, відновлення
  await a.go('/lots');
  await a.click('Дії: М-0001');
  await a.click('Архівувати', '.a-ml button');
  await a.click('Дії: М-0003');
  await a.click('Видалити', '.a-ml button');
  await a.shot('23-delete');
  await a.click('Видалити', '.n-note button');
  await a.click('Архів', '.a-ch');
  ok('архів', await a.has('М-0001'));
  await a.click('Видалені', '.a-ch');
  ok('видалене можна відновити', await a.has('М-0003'));
  await a.click('Дії: М-0003');
  await a.click('Відновити', '.a-ml button');
  ok('відновлено', !(await a.text()).includes('М-0003'));

  // нова редакція
  await a.go('/protos');
  await a.row('ПР-');
  await a.click('Нова редакція');
  ok('нова редакція зберігає значення', (await a.has('ред. 2')) && (await a.has('Чернетка')));

  // вхід після «Вийти»
  await a.save();
  await a.go('/settings');
  await a.page.click('.a-pb');
  await a.click('Вийти', '.a-ml button');
  await a.click('Вийти', '.n-note button');
  await a.page.reload();
  ok('застосунок закрито паролем', (await a.has('Увійти')) && !(await a.text()).includes('Вироби'));
  await a.shot('24-locked');
  await a.fill('Пароль бази', PASSWORD);
  await a.click('Увійти');
  await a.page.waitForFunction(() => document.body.innerText.includes('Вироби'), { timeout: 60_000 });

  // без мережі
  await a.page.evaluate(() => navigator.serviceWorker.ready);
  await a.pause(800);
  await a.page.reload();
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
  await a.page.reload();
  await a.go('/items');
  ok('без мережі застосунок відкривається', await a.has('ВЗ-0001'));
  await a.click('+ Новий виріб');
  await a.click('Деталь');
  await a.click('Створити виріб');
  ok('без мережі записи зберігаються', await a.has('Д-000'));
  ok('шрифт із кешу', await a.page.evaluate(() => document.fonts.check('16px "IBM Plex Sans Variable"', 'Ї')));
} catch (e) {
  failed += 1;
  console.log('✗', e.stack);
  if (SHOTS) for (const [i, p] of (await Promise.all(browser.browserContexts().map((c) => c.pages()))).flat().entries()) await p.screenshot({ path: join(SHOTS, `fail-${i}.png`) }).catch(() => {});
}
for (const e of new Set(errors)) console.log('консоль:', e);
await browser.close();
server.close();
console.log(failed || errors.length ? `Помилок: ${failed + errors.length}` : 'Усе гаразд');
process.exit(failed || errors.length ? 1 : 0);
