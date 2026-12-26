# protocols-core

Ядро застосунку протоколів: зашифрована папка kDrive як база, журнал змін, злиття, контроль доставки. Без інтерфейсу. Працює на сторінці й у service worker.

- Формат файлів і процедура розшифрування: [docs/FORMAT.md](docs/FORMAT.md)
- Читання даних без застосунку: `python3 tools/read_vault.py ПАПКА РЕЗУЛЬТАТ`

Умовних і реальних даних у репозиторії немає: тести створюють їх під час запуску.

## Команди

```
npm ci
npm run check          # типи, тести, збірка
npm run test:browser   # перевірка у справжньому Chrome (шлях — змінна CHROME)
npm run test:folder    # те саме з папкою на диску; потрібні Xvfb і python-xlib
SCENARIOS=5000 npx vitest run test/sync.test.ts -t випадкові   # довший пошук помилок злиття
```

## Використання

```ts
const { vault, keys, recoveryKey } = await createVault(password); // recoveryKey показати один раз для друку
await placeVault(folder, vault);
// інший пристрій: const keys = await unlockVault((await readVault(folder))!, { password });

const db = await Replica.open('protocols', keys); // наступні запуски: Replica.open('protocols') без пароля
await db.write('protocol', id, { 'поле': значення });
const view = await db.get('protocol', id);        // view.fields[поле].value, .conflict, .heads, .version

// Прямий доступ: ноутбук, Android
await new DirectSync(db, folder).sync();

// iPhone: файл для меню «Поділитися»
const exchange = new FileExchange(db);
const file = await exchange.export();             // далі sent() або cancelled(), потім verify(bytes)
await exchange.import(filesChosenByUser);         // знімки з kDrive

// Без kDrive: уся база одним файлом
const { bytes, hash, seq } = await writeBackup(db, vault);
await importBackup(db, readBackup(bytes));        // зливає, а не замінює

await deliverySummary(db);                        // банер, значок, нагадування
await peerStatus(db);                             // панель «Пристрої»
```

Форма редагування передає `basedOn: { поле: view.fields[поле].version }`. Тоді чужа зміна, що надійшла під час введення, стане видимим конфліктом.

## Папка

```ts
const handle = await pickFolder();                // з обробника натискання; null — скасовано
const folder = new HandleFolder(handle);
await rememberFolder(db, handle);                 // наступний запуск: recallFolder(db)
if ((await folderPermission(handle)) !== 'granted') await folderPermission(handle, { ask: true }); // лише після натискання
```

- **Service worker** може писати в запам'ятовану папку, але не може показати запит дозволу.
- **Двійник «(1)».** Якщо система створила файл під іншим іменем, адаптер перечитує саме його. Для сховища такі файли рівноцінні.
- **Прихований `vault.json`.** Якщо замість нього з'явився `vault (1).json`, створення сховища зупиняється; зайвий файл треба прибрати вручну.
- **`requeueMissing()`** не викликати автоматично: за неповного переліку він передав би все повторно.

**Залишено відкритим до звіту з Android:** `settleDelays` (повторний перелік, типово вимкнено), `timeoutMs` (типово 60 с), частота `sync()` і чи придатний там прямий запис узагалі.

## Модулі

| Файл | Призначення |
|---|---|
| `vault.ts`, `container.ts` | ключі, пароль, шифрування файлів |
| `change.ts`, `hlc.ts`, `canonical.ts` | запис зміни, час, ланцюжок хешів |
| `merge.ts` | правила злиття |
| `packet.ts`, `paths.ts` | вміст і розташування файлів |
| `db.ts`, `replica.ts` | локальна база IndexedDB, читання й запис |
| `importer.ts`, `outbox.ts` | прийом файлів, пакети, знімки, стани доставки |
| `folder.ts`, `handle-folder.ts` | вимоги до папки та адаптер File System Access |
| `backup.ts` | уся база одним файлом: створення, читання, злиття |
| `sync.ts` | пряма синхронізація, обмін файлами |
