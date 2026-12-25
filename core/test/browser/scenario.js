// Виконується і на сторінці, і в service worker у справжньому Chrome.
import * as core from '/protocols-core.js';

const DB = 'browser-check';
const ID = '33333333-3333-4333-8333-333333333333';

/** Приватна папка браузера: той самий інтерфейс, що й у вибраної папки, але без запиту дозволу. */
const folder = async () => new core.HandleFolder(await navigator.storage.getDirectory());
const timed = async (work) => { const t = performance.now(); const value = await work(); return [value, Math.round(performance.now() - t)]; };

export const steps = {
  /** Папка на диску, яку сторінка отримала через перетягування. */
  async adopt(handle) {
    const target = new core.HandleFolder(handle);
    const { vault, keys } = await core.createVault('пароль для папки');
    await core.placeVault(target, vault);
    const db = await core.Replica.open('disk', keys);
    await core.rememberFolder(db, handle);
    await db.write('protocol', ID, { a: 'диск' });
    await db.addBlob(new Uint8Array([1, 2, 3]));
    const report = await new core.DirectSync(db, target).sync();
    db.close();
    return { writeError: report.writeError && String(report.writeError), written: report.written, device: db.device };
  },
  async permission(options) {
    const db = await core.Replica.open('disk');
    const state = await core.folderPermission(await core.recallFolder(db), options);
    db.close();
    return state;
  },
  /** Синхронізація із запам'ятованою папкою. */
  async disk(value) {
    const db = await core.Replica.open('disk');
    if (value) await db.write('protocol', ID, { a: value });
    const sync = new core.DirectSync(db, new core.HandleFolder(await core.recallFolder(db)));
    const [report, ms] = await timed(() => sync.sync());
    const missing = report.writeError || report.readErrors.length ? 0 : await sync.requeueMissing();
    db.close();
    return {
      ms, missing, written: report.written.length, imported: report.imported.length, rejected: report.rejected.map((r) => r.code),
      errors: [...report.readErrors.map((e) => String(e.error)), ...(report.writeError ? [String(report.writeError)] : [])],
    };
  },
  /** Нове сховище на сторінці. */
  async create() {
    const [{ vault, keys }, kdfMs] = await timed(() => core.createVault('пароль для браузера'));
    await core.placeVault(await folder(), vault);
    const db = await core.Replica.open(DB, keys);
    await db.write('protocol', ID, { a: 'сторінка' });
    const { name } = await db.addBlob(new Uint8Array([1, 2, 3]));
    const report = await new core.DirectSync(db, await folder()).sync();
    if (report.writeError) throw report.writeError;
    db.close();
    return { kdfMs, written: report.written.length, device: db.device, photo: name };
  },
  /** Та сама база без пароля: ключі збережено як неекспортовані. */
  async reopen(value) {
    const db = await core.Replica.open(DB);
    if (value) await db.write('protocol', ID, { a: value });
    const report = await new core.DirectSync(db, await folder()).sync();
    if (report.writeError) throw report.writeError;
    const view = await db.get('protocol', ID);
    const { changes } = await core.deliverySummary(db);
    db.close();
    return { device: db.device, a: view.fields.a.value, changes, written: report.written.length, extractable: db.keys.encryption.extractable };
  },
  /** Час роботи з великим журналом. */
  async load(protocols, fields) {
    const { keys } = await core.createVault('пароль для браузера', { kdf: 'pbkdf2-sha256' });
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('load', { create: true });
    const target = new core.HandleFolder(root);
    const [a, b] = [await core.Replica.open('load-a', keys), await core.Replica.open('load-b', keys)];
    const [, writeMs] = await timed(async () => {
      for (let i = 0; i < protocols; i++) {
        const values = {};
        for (let f = 0; f < fields; f++) values[`values.параметр-${f}`] = { value: Math.round(Math.random() * 1e5) / 100, unit: 'мм' };
        await a.write('protocol', crypto.randomUUID(), values);
      }
    });
    const [, pushMs] = await timed(() => new core.DirectSync(a, target).sync());
    const snapshot = await target.read(`знімки/${a.device}.chg`);
    const [report, pullMs] = await timed(() => core.importFile(b, 'x', snapshot));
    const [list, listMs] = await timed(() => b.list('protocol'));
    if (report.added !== protocols * fields || list.length !== protocols) throw new Error('load mismatch');
    await b.write('protocol', list[0].id, { 'values.параметр-0': 1 });
    const [, repeatMs] = await timed(() => new core.DirectSync(b, target).sync());
    a.close(); b.close();
    return { changes: report.added, snapshotMB: +(snapshot.length / 1e6).toFixed(2), writeMs, pushMs, importMs: pullMs, listMs, nextSyncMs: repeatMs };
  },
};
