/** Передавання бази файлом: зберегти, перевірити збережене, додати файл з іншого пристрою. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { CoreError } from '../../core/src/index.ts';
import { getLocal, guest, loadFile, theKeys, theVault, makeFile, markSaved, peers, setLocal, syncState, useStore, type Saved } from './store.ts';
import { plural, when } from './domain.ts';
import { sha256, toHex, type Bytes } from '../../core/src/bytes.ts';
import { Btn, Empty, Link, Sec } from './ui.tsx';
import { takeFiles, useIncoming } from './incoming.ts';
import { useUnlocked } from './lock.ts';
import { guests, isShared, makeBackFile, takeBackFile, takeGuestFile, unsent, sharesOf, wasSent } from './guest.ts';
import { GuestFile } from './share.tsx';
import { readBackup } from '../../core/src/index.ts';

export const readFile = async (f: File): Promise<Bytes> => new Uint8Array(await f.arrayBuffer());
export function explain(e: unknown): string {
  const code = e instanceof CoreError ? e.code : '';
  const text: Record<string, string> = {
    'not-container': 'Це не файл бази. Потрібен файл із закінченням .prtb або .prtb.txt.', damaged: 'Файл пошкоджено або завантажено не повністю. Збережіть його ще раз.',
    'wrong-vault': 'Це файл іншої бази. Об\'єднати можна лише копії однієї бази.', 'wrong-secret': 'Пароль не підходить.', 'bad-recovery-key': 'У ключі відновлення є друкарська помилка.',
    conflict: 'Цей файл старіший за той, що вже додано. Попросіть новий.', 'unsupported-version': 'Файл створено новішою версією застосунку. Оновіть застосунок.', invalid: 'Вміст файлу не відповідає формату.',
  };
  return text[code] ?? 'Не вдалося прочитати файл.';
}

interface Ready {
  file: File;
  saved: Saved;
}

const phone = () => matchMedia('(pointer: coarse)').matches;
/**
 * Chrome ділиться лише файлами з власного переліку розширень, .prtb серед них немає, тож navigator.share() його відхиляє.
 * Тому там той самий файл має назву .prtb.txt. Safari на iPhone приймає будь-яке розширення.
 */
const forShare = (f: File): File => (/Chrome\//.test(navigator.userAgent) ? new File([f], `${f.name}.txt`, { type: 'text/plain' }) : f);
const canShare = (f: File): boolean => !!navigator.canShare?.({ files: [forShare(f)] });

/** Готовий файл: на комп'ютері завантажується одразу, на телефоні його можна передати через «Поділитися». */
export function SaveFile({ label, make, onSaved, primary }: { label: string; make: () => Promise<{ bytes: Bytes; name: string }>; onSaved: () => Promise<unknown>; primary?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState<File | null>(null);
  const [msg, say] = useState('');
  const download = async (f: File) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(f);
    a.download = f.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
    setReady(null);
    await onSaved();
    say(`Файл ${f.name} передано браузеру для завантаження.`);
  };
  const share = async (f: File) => {
    try {
      await navigator.share({ files: [forShare(f)] });
      setReady(null);
      await onSaved();
      say('Файл передано.');
    } catch (e) {
      say(e instanceof Error && e.name === 'AbortError' ? 'Меню закрито, файл не передано.' : 'Браузер не відкрив меню «Поділитися». Натисніть «Завантажити».');
    }
  };
  const start = async () => {
    setBusy(true);
    say('');
    try {
      const { bytes, name } = await make();
      const f = new File([bytes], name, { type: 'application/octet-stream' });
      if (phone() && canShare(f)) setReady(f);
      else await download(f);
    } catch {
      say('Не вдалося створити файл. Повторіть.');
    }
    setBusy(false);
  };
  return (
    <>
      <div class="a-cs">{ready ? <><Btn onClick={() => void share(ready)}>Поділитися файлом</Btn><Btn second onClick={() => void download(ready)}>Завантажити</Btn></>
        : <Btn second={!primary} off={busy} onClick={() => void start()}>{busy ? 'Готую файл…' : label}</Btn>}</div>
      {msg && <p role="status">{msg}</p>}
    </>
  );
}

export function FileOut({ primary }: { primary?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState<Ready | null>(null);
  const [msg, say] = useState('');
  const check = useRef<HTMLInputElement>(null);
  useStore();
  const { saved } = syncState();
  const download = async (r: Ready) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(r.file);
    a.download = r.file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
    await markSaved(r.saved);
    setReady(null);
    say(`Файл ${r.file.name} передано браузеру для завантаження. Щоб переконатися, що він записався, виберіть його кнопкою «Перевірити файл».`);
  };
  // Меню відкривається лише просто з натискання, тому файл уже має бути готовий.
  const share = async (r: Ready) => {
    say('');
    try {
      await navigator.share({ files: [forShare(r.file)] });
      await markSaved(r.saved);
      setReady(null);
      say('Файл передано. Щоб переконатися, що він зберігся повністю, виберіть його кнопкою «Перевірити файл».');
    } catch (e) {
      // Скасоване меню не є збереженням, тож стан не змінюється.
      const name = e instanceof DOMException || e instanceof Error ? e.name : '';
      say(name === 'AbortError' ? 'Меню закрито, файл не передано.' : `Браузер не відкрив меню «Поділитися» (${name || 'невідома помилка'}). Натисніть «Завантажити» і передайте файл із завантажень.`);
    }
  };
  const make = async () => {
    setBusy(true);
    say('');
    try {
      const { bytes, name, saved: s } = await makeFile();
      const r = { file: new File([bytes], name, { type: 'application/octet-stream' }), saved: s };
      if (!phone()) await download(r);
      else say('Файл готовий.');
      if (canShare(r.file)) setReady(r);
      else if (phone()) await download(r);
    } catch {
      say('Не вдалося створити файл. Повторіть.');
    } finally {
      setBusy(false);
    }
  };
  const verify = async (f?: File) => {
    if (!f || !saved) return;
    const ok = toHex(sha256(await readFile(f))) === saved.hash;
    if (ok) await markSaved({ ...saved, checked: true });
    say(ok ? 'Файл збігається з записаним, його можна передавати.' : 'Це не останній збережений файл або він пошкоджений.');
  };
  return (
    <>
      <div class="a-cs">
        {ready && phone() ? <><Btn onClick={() => void share(ready)}>Поділитися файлом</Btn><Btn second onClick={() => void download(ready)}>Завантажити</Btn></>
          : <Btn second={!primary} off={busy} onClick={() => void make()}>{busy ? 'Готую файл…' : 'Зберегти базу у файл'}</Btn>}
        {ready && !phone() && <Btn second onClick={() => void share(ready)}>Поділитися файлом</Btn>}
        {saved && !saved.checked && !(ready && phone()) && <Btn second onClick={() => check.current?.click()}>Перевірити файл</Btn>}
        <input ref={check} type="file" hidden data-role="check" onChange={(e) => { const t = e.currentTarget; void verify(t.files?.[0]).then(() => (t.value = '')); }} />
      </div>
      {msg && <p role="status">{msg}</p>}
    </>
  );
}

export function FileIn() {
  const [msg, say] = useState('');
  const [bad, setBad] = useState(false);
  const load = async (files: File[]) => {
    if (!files.length) return;
    let [added, photos, dup] = [0, 0, 0];
    const errors: string[] = [];
    const notes: string[] = [];
    say('Читаю файл…');
    for (const f of files) {
      try {
        const bytes = await readFile(f);
        if (isShared(bytes)) {
          if (guest()) {
            if (readBackup(bytes).vault.vaultId !== theVault().vaultId) throw new CoreError('wrong-vault', '');
            notes.push(`Дані оновлено. Доступних записів: ${await takeGuestFile(theKeys(), bytes)}.`);
          } else {
            const x = await takeBackFile(bytes);
            notes.push([`${x.who}: ${x.added ? `додано ${plural(x.added, 'зміну', 'зміни', 'змін')}` : 'нових змін немає'}.`, x.clash > 0 && `Суперечать вашим: ${x.clash}. Виберіть значення у вкладці «Потребує дії».`, x.refused > 0 && `Не прийнято, бо доступу до редагування немає або протокол уже затверджено: ${x.refused}.`].filter(Boolean).join(' '));
          }
          continue;
        }
        for (const r of await loadFile(bytes)) {
          if (!r.ok) errors.push(explain(new CoreError(r.code, '')));
          else {
            added += r.added;
            photos += r.type === 'blob' ? r.blobs : 0;
            dup += r.duplicates;
            for (const p of r.problems) errors.push(p.code === 'clock-ahead' ? 'Годинник іншого пристрою поспішає більш ніж на 10 хвилин. Перевірте час.' : 'Історії пристроїв розходяться: можливо, один із них відновлено зі старої копії.');
          }
        }
      } catch (e) {
        errors.push(explain(e));
      }
    }
    setBad(errors.length > 0);
    say([...new Set(errors), ...notes, added || photos ? `Додано ${plural(added, 'зміну', 'зміни', 'змін')}${photos ? ` і ${photos} фото` : ''}.` : dup ? 'Нових змін у файлі немає.' : ''].filter(Boolean).join(' '));
  };
  // Файл, з яким систему попросили відкрити LIMS, додається сам, але не під екраном PIN-коду.
  const n = useIncoming();
  const unlocked = useUnlocked();
  const status = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (n && unlocked) void load(takeFiles()).then(() => status.current?.scrollIntoView({ block: 'center' }));
  }, [n, unlocked]);
  return (
    <>
      <div class="a-cs"><label class="a-b a-b2 a-file"><input type="file" multiple data-role="import" onChange={(e) => { const t = e.currentTarget; void load([...(t.files ?? [])]).then(() => (t.value = '')); }} />Додати файл з іншого пристрою</label></div>
      {msg && <p ref={status} role="status" class={bad ? 'n-e' : ''}>{msg}</p>}
    </>
  );
}

/** Обмін для людини, якій надали окремі записи: її правки й нові дані від власника. */
function GuestExchange() {
  useStore();
  const g = guest()!;
  const n = new Set(unsent().map((c) => c.id)).size;
  return (
    <>
      <Sec title="Мої зміни"><div class="a-box a-pad">
        <div class="a-rt"><strong>{n ? `${plural(n, 'запис', 'записи', 'записів')} не передано` : 'Непереданих змін немає'}</strong></div>
        <SaveFile primary label="Зберегти зміни у файл" make={async () => { const x = await makeBackFile(theKeys()); last.sent = x.sent; return x; }} onSaved={() => wasSent(last.sent)} />
        <p>Передайте файл тому, хто надав вам доступ. У файлі лише ваші зміни, його зашифровано.</p>
      </div></Sec>
      <Sec title="Оновлення даних"><div class="a-box a-pad"><FileIn /><p>Дані від {when(g.at)}. Новий файл замінює їх. Ваші непередані зміни залишаться, якщо редагування цих записів досі дозволено.</p></div></Sec>
    </>
  );
}
const last: { sent: Record<string, string> } = { sent: {} };

export const Exchange = () => (guest() ? <GuestExchange /> : <FullExchange />);
function FullExchange() {
  const v = useStore();
  const s = syncState();
  const [list, set] = useState<Awaited<ReturnType<typeof peers>>>([]);
  useEffect(() => void peers().then(set), [v]);
  const people = guests();
  const names = getLocal<Record<string, string>>('devices', {});
  const steps: [string, boolean][] = [['На пристрої', true], ['У файлі', !s.unsaved && !!s.saved], ['Файл перевірено', !s.unsaved && (!!s.saved?.checked || (s.total > 0 && s.received === s.total))], ['Отримано іншим', s.total > 0 && s.received === s.total]];
  return (
    <>
      <Sec title="Мої зміни"><div class="a-box a-pad">
        <div class="a-rt"><strong>{s.unsaved ? `${plural(s.unsaved, 'запис', 'записи', 'записів')} не передано` : s.saved ? 'Усі зміни є у файлі' : 'Змін ще немає'}</strong>
          <span>{s.unsaved && s.oldest ? `Найдавніша зміна: ${when(s.oldest)}. ` : ''}{s.saved ? `Останній файл: ${when(s.saved.at)}.` : 'Базу ще не зберігали у файл.'}</span></div>
        <ol class="a-st">{steps.map(([n, on]) => <li key={n} data-on={on ? 'yes' : undefined}>{n}</li>)}</ol>
        <FileOut primary />
        <p>Файл містить усю базу з фото й зашифрований паролем бази.{people.length > 0 && ' Людям із доступом до окремих записів він не підійде.'}</p>
      </div></Sec>
      {people.length > 0 && <Sec title="Файли для людей із доступом"><div class="a-box">
        {people.map((p) => (
          <div class="a-pad x-line" key={p.id}>
            {sharesOf(p).length || p.f.given ? <GuestFile p={p} /> : <p>{p.f.name}: записів ще не надано. Відкрийте запис і виберіть у меню «⋯» «Надати доступ».</p>}
            {p.f.given && <p>Останній файл: {when(p.f.given)}.</p>}
          </div>
        ))}
        <p class="a-pad">Кожен файл відкриває пароль тієї людини, для якої його збережено.</p>
      </div></Sec>}
      <Sec title="Зміни з іншого пристрою"><div class="a-box a-pad"><FileIn /><p>Записи об'єднуються, ваші зміни не зникають. Щоб обидва пристрої мали однакові дані, передайте файли в обидва боки.</p></div></Sec>
      <Sec title="Пристрої"><div class="a-box">
        {list.map((p, i) => (
          <div class="a-row" key={p.device}><span class="a-rt"><strong>{names[p.device] ?? `Інший пристрій ${i + 1}`}</strong><span>{p.at ? `Останній файл від нього: ${when(p.at)}` : 'Файлів від нього ще не було, є лише його зміни'}</span><span>{p.ackAt ? `Підтвердив ваші зміни: ${when(p.ackAt)}` : 'Ваших змін ще не підтвердив'}</span></span>
            <Rename value={names[p.device] ?? ''} onSave={(n) => void setLocal('devices', { ...names, [p.device]: n })} /></div>
        ))}
        {!list.length && <Empty>Інших пристроїв ще немає. На іншому пристрої відкрийте застосунок і виберіть «Відкрити базу з файлу».</Empty>}
      </div></Sec>
    </>
  );
}
function Rename({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [t, set] = useState<string | null>(null);
  if (t === null) return <Link onClick={() => set(value)}>Назвати</Link>;
  return <span class="a-act"><input class="a-find" aria-label="Назва пристрою" value={t} onInput={(e) => set(e.currentTarget.value)} /><Link onClick={() => { if (t.trim()) onSave(t.trim()); set(null); }}>Зберегти</Link></span>;
}
