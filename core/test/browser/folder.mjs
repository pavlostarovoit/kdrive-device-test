// Адаптер папки у справжньому Chrome зі справжньою папкою на диску: `npm run test:folder`.
// Потрібні Xvfb і python-xlib. Системне вікно вибору замінено перетягуванням папки на сторінку:
// сторінка отримує такий самий FileSystemDirectoryHandle.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cleanup, withPage } from './harness.mjs';

const folder = mkdtempSync(join(tmpdir(), 'Protocols-'));
const output = mkdtempSync(join(tmpdir(), 'out-'));
const password = crypto.randomUUID();
const press = (...keys) => execFileSync('python3', [join(import.meta.dirname, 'press.py'), ...keys]);
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const window = { headless: false, args: ['--window-size=1000,800', '--window-position=0,0'] };

/** Запускає `ask` на сторінці після натискання й погоджується на запит дозволу. */
async function allow(page, ask, ...next) {
  await page.mouse.click(300, 300);
  await page.evaluate(`void (window.answer = (${ask})())`);
  await pause(1500);
  press('Tab', 'Return');
  if (next.length) {
    await pause(1000);
    press(...next);
  }
  return page.evaluate(() => Promise.race([window.answer, new Promise((r) => setTimeout(() => r('timeout'), 5000))]));
}

try {
  await withPage(async ({ page, onPage, inWorker, version }) => {
    await page.evaluate(() => {
      addEventListener('dragover', (e) => e.preventDefault());
      addEventListener('drop', (e) => {
        e.preventDefault();
        window.folder = e.dataTransfer.items[0].getAsFileSystemHandle();
      });
    });
    const devtools = await page.createCDPSession();
    const data = { items: [], files: [folder], dragOperationsMask: 1 };
    for (const type of ['dragEnter', 'dragOver', 'drop']) await devtools.send('Input.dispatchDragEvent', { type, x: 300, y: 300, data });
    assert.equal(await allow(page, async () => (await window.folder).requestPermission({ mode: 'readwrite' })), 'granted');

    const created = await page.evaluate(async (p) => (await import('/scenario.js')).steps.adopt(await window.folder, p), password);
    assert.equal(created.writeError, undefined);
    const onDisk = readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((p) => statSync(join(folder, p)).isFile());
    assert.deepEqual(onDisk.sort(), [...created.written, 'vault.json'].sort()); // тимчасових файлів не лишилося
    console.log(`${version}: сховище створено в папці на диску`);
    // Засіб читання без застосунку лежить поза репозиторієм.
    const reader = join(import.meta.dirname, '../../tools/read_vault.py');
    if (existsSync(reader)) {
      execFileSync('python3', [reader, folder, output], { input: `${password}\n` });
      assert.equal(JSON.parse(readFileSync(join(output, 'state.json')))[0].fields.a, 1);
      console.log('Python його читає');
    }

    assert.deepEqual(await inWorker('disk', 'service worker').then(({ ms, ...r }) => r), { missing: 0, written: 2, imported: 0, rejected: [], errors: [] });
    console.log('service worker пише в ту саму папку');

    const journal = join(folder, 'devices', created.device, '00000001.chg');
    writeFileSync(journal, readFileSync(journal).subarray(0, 50));
    assert.equal((await onPage('disk')).missing, 1);
    const repaired = await onPage('disk');
    assert.deepEqual([repaired.missing, repaired.errors], [0, []]);
    console.log('пошкоджений файл журналу виявлено й передано повторно');

    mkdirSync(join(folder, 'обмін'), { recursive: true });
    const sample = join(folder, 'devices', created.device, '00000002.chg');
    for (let i = 0; i < 500; i++) copyFileSync(sample, join(folder, 'обмін', `копія (${i}).chg`));
    const [first, second] = [await onPage('disk'), await onPage('disk')];
    assert.equal(first.imported, 500);
    assert.equal(second.imported, 0);
    console.log(`500 нових файлів прочитано за ${first.ms} мс, повторний перегляд — ${second.ms} мс`);
  }, window);

  await withPage(async ({ page, onPage }) => {
    assert.equal(await onPage('permission'), 'prompt');
    const denied = await onPage('disk', 'без дозволу');
    assert.ok(denied.errors.length && !denied.written);
    // Після перезапуску Chrome спершу пропонує відновити доступ («Allow this time / on every visit»).
    // Натиснути ці кнопки на віртуальному екрані надійно не вдається, тому вікно закривається,
    // а доступ надає повторний звичайний запит. Постійний дозвіл цим тестом не перевіряється.
    const ask = async () => (await import('/scenario.js')).steps.permission({ ask: true });
    assert.equal(await allow(page, ask, '281,327'), 'prompt');
    assert.equal(await allow(page, ask), 'granted');
    assert.deepEqual((await onPage('disk', 'після перезапуску')).errors, []);
    console.log('після перезапуску папку відновлено без повторного вибору, дозвіл надано знову');
  }, window);
} finally {
  cleanup();
  rmSync(folder, { recursive: true, force: true });
  rmSync(output, { recursive: true, force: true });
}
