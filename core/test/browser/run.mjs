// Перевірка ядра у справжньому Chrome: `npm run test:browser`.
import assert from 'node:assert/strict';
import { cleanup, withPage } from './harness.mjs';

try {
  let device;
  await withPage(async ({ onPage, inWorker, version }) => {
    const created = await onPage('create');
    device = created.device;
    assert.equal(created.written, 3); // фото, журнал, знімок
    console.log(`${version}: сховище створено на сторінці, Argon2id ${created.kdfMs} мс`);
    assert.deepEqual(await inWorker('reopen', 'service worker'), { device, a: 'service worker', changes: [0, 0, 2, 0], written: 2, extractable: false });
    assert.equal((await onPage('reopen')).a, 'service worker');
    const together = await Promise.all([onPage('reopen', 'p'), inWorker('reopen', 'w'), onPage('reopen', 'q')]);
    assert.ok(together.every((r) => r.device === device));
    assert.deepEqual((await onPage('reopen')).changes, [0, 0, 5, 0]);
    console.log('service worker працює з тією самою базою; одночасна робота зі сторінкою номерів не губить');
  });
  await withPage(async ({ onPage, inWorker }) => {
    assert.equal((await onPage('reopen')).device, device);
    assert.equal((await inWorker('reopen')).device, device);
    console.log('після перезапуску браузера база відкривається без пароля');
    console.log('навантаження:', JSON.stringify(await onPage('load', Number(process.env.PROTOCOLS ?? 100), 100)));
  });
} finally {
  cleanup();
}
