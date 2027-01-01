/** Люди й доступи: один перелік усіх людей, а на сторінці людини — записи, які їй надано. */
import { useState } from 'preact/hooks';
import { MIN_PASSWORD_LENGTH } from '../../core/src/index.ts';
import { all, get, isUnsaved, live, me, remove, syncState, useStore, type Rec } from './store.ts';
import { byOrder, plural, THING, when } from './domain.ts';
import { THINGS, type Entity } from './model.ts';
import { describeScope, guests, passwordTaken, setGuestPassword, shareOf, sharesOf } from './guest.ts';
import { Ask, Btn, Chips, Empty, go, Icon, ICONS, Link, Menu, pathOf, Picker, REC_ICON, RecRow, Sec, Text } from './ui.tsx';
import { addPerson, Avatar, badCode, CodeField, EditCode, isCode } from './person.tsx';
import { Level, NewGuest, setShare, strong, TAKEN, WithProtos } from './share.tsx';
import { useActions } from './records.tsx';

const page = (id = '') => go(`/people${id && `/${id}`}`);
const role = (p: Rec): string => {
  if (p.f.guest) return sharesOf(p).length ? `Відкрито: ${plural(sharesOf(p).length, 'запис', 'записи', 'записів')}` : 'Ще нічого не відкрито';
  return [p.id === me()?.id && 'Працює на цьому пристрої', !isCode(p.f.name) && 'Потрібен ID'].filter(Boolean).join(', ');
};

/** Спершу вибирають, що людина бачитиме: від цього залежить, який пароль їй потрібен. */
function NewPerson({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const [sees, setSees] = useState('');
  const [code, setCode] = useState('');
  const bad = badCode(code);
  return (
    <div class="x-idf">
      <div class="n-f"><span>Що бачитиме людина</span><Chips label="Що бачитиме людина" value={sees} opts={[{ v: 'all', name: 'Усю базу' }, { v: 'part', name: 'Окремі записи' }]} onPick={setSees} />
        {sees && <small>{sees === 'all' ? 'Відкриває файл паролем бази й може змінювати все.' : 'Відкриває той самий файл власним паролем і бачить лише те, що ви надасте.'}</small>}</div>
      {sees === 'part' ? <NewGuest onDone={page} onCancel={onCancel} /> : (
        <form class="x-idf" onSubmit={(e) => { e.preventDefault(); if (!bad && sees) void addPerson(code).then(onDone); }}>
          {sees && <CodeField name="ID людини" value={code} onInput={setCode} note="3 символи: літери або цифри" />}
          {[...code].length === 3 && bad && <p role="status" class="n-e">{bad}</p>}
          <div class="a-cs">{sees && <button type="submit" class="a-b" disabled={!!bad}>Додати людину</button>}<Btn second onClick={onCancel}>Скасувати</Btn></div>
        </form>
      )}
    </div>
  );
}

const How = () => (
  <details class="x-how"><summary>Як працює доступ до окремих записів</summary>
    <ul>
      <li>Файл бази один для всіх. Пароль, який вводить людина, визначає, що відкриється: решта бази в її браузер не потрапляє.</li>
      <li>Разом із наданим записом видно те, що до нього прив'язано.</li>
      <li>Зміни людини повертаються окремим файлом. База прийме правки лише до записів із рівнем «Редагування».</li>
      <li>Хто знає пароль бази, бачить усе. Дані, які людина вже отримала, забрати неможливо.</li>
    </ul>
  </details>
);

function PeopleList() {
  const [add, setAdd] = useState(false);
  const row = (p: Rec) => <button type="button" class="a-row" key={p.id} onClick={() => page(p.id)}><Avatar p={p} /><span class="a-rt"><strong>{p.f.name}</strong>{role(p) && <span>{role(p)}</span>}{p.f.guest && isUnsaved(p) && <span data-t="warn">Зміни доступу ще не у файлі</span>}</span><Icon d={ICONS.into} size={24} /></button>;
  const some = guests();
  return (
    <>
      <div class="a-hd"><div class="a-tt"><h1>Люди й доступи</h1>{!add && <div class="a-cs"><Btn onClick={() => setAdd(true)}>+ Додати людину</Btn></div>}</div></div>
      <div class="a-two">
        <div class="a-g">
          {add && <Sec title="Нова людина"><div class="a-box a-pad"><NewPerson onDone={() => setAdd(false)} onCancel={() => setAdd(false)} /></div></Sec>}
          <Sec title="Бачать усю базу"><div class="a-box">{live('person').filter((p) => !p.f.guest).sort(byOrder).map(row)}</div></Sec>
        </div>
        <div class="a-g">
          <Sec title="Бачать лише вибрані записи"><div class="a-box">{some.map(row)}{!some.length && <Empty>Таких людей ще немає. Їм можна відкрити окремі вироби чи протоколи, не показуючи решти бази.</Empty>}</div></Sec>
          <How />
        </div>
      </div>
    </>
  );
}

const KINDS: Entity[] = ['item', 'proto', ...THINGS];
const NAME: Partial<Record<Entity, string>> = { item: THING.item.many, proto: 'Протоколи', lot: THING.lot.many, tool: THING.tool.many, draw: THING.draw.many };
/** Записи, які відкрито людині; кілька додають підряд, не виходячи звідси. */
function Shares({ p }: { p: Rec }) {
  const own = sharesOf(p);
  const [pick, setPick] = useState(!own.length);
  const [kind, setKind] = useState<Entity>('item');
  const [see, setSee] = useState(false);
  const more = describeScope(p).filter((r) => !own.some((x) => x.r.id === r.id));
  return (
    <Sec title={`Що бачить ${p.f.name}`} action={own.length > 0 && <Link onClick={() => setPick(!pick)}>{pick ? 'Готово' : '+ Додати записи'}</Link>}>
      <div class="a-box x-acc">
        {pick && <div class="a-pad x-line">
          <Chips label="Вид запису" value={kind} opts={KINDS.map((v) => ({ v, name: NAME[v]!, icon: v === 'proto' ? ICONS.protos : REC_ICON[v as keyof typeof REC_ICON] }))} onPick={(v) => setKind(v as Entity)} />
          <Picker key={kind} label="Записи для доступу" from={all(kind).filter((r) => !r.f.archived && !shareOf(p, r.id))} onPick={(r) => void setShare(p, r.id, { m: 'view' })} empty="Записів для вибору немає." />
        </div>}
        {own.map(({ r }) => <RecRow plain key={r.id} r={r} extra={<WithProtos p={p} r={r} />} action={<Level p={p} r={r} />} />)}
        {!own.length && <Empty>Виберіть записи, які побачить людина.</Empty>}
        {more.length > 0 && <div class="a-pad x-line x-top"><button type="button" class="a-lk" aria-expanded={see} onClick={() => setSee(!see)}>{see ? 'Сховати прив\'язане' : `І прив'язане до них: ${plural(more.length, 'запис', 'записи', 'записів')}`}</button></div>}
        {see && more.map((r) => <RecRow key={r.id} r={r} onClick={() => go(pathOf(r))} />)}
      </div>
    </Sec>
  );
}

function Person({ p }: { p: Rec }) {
  const a = useActions(p);
  const [act, setAct] = useState<'' | 'id' | 'pass' | 'del'>('');
  const [pass, setPass] = useState('');
  const [msg, say] = useState('');
  const g = !!p.f.guest;
  const mine = p.id === me()?.id;
  const close = () => setAct('');
  const { saved } = syncState();
  const given = sharesOf(p).length > 0;
  const drop = g ? [{ name: 'Видалити', go: () => setAct('del'), del: true }] : mine ? [] : a.menu.filter((m) => m.del);
  const access = (
      <Sec title="Доступ" action={<Menu plain label={`Дії: ${p.f.name}`} items={[{ name: 'Змінити ID', go: () => setAct('id') }, ...(g ? [{ name: 'Змінити пароль', go: () => { setPass(strong()); say(''); setAct('pass'); } }] : []), ...drop]} />}>
        <div class="a-box a-pad">
          {a.notice}
          {act === 'id' && <EditCode p={p} name="ID" onDone={close} onCancel={close} />}
          {act === 'pass' && <div class="x-idf"><Text name="Новий пароль людини" value={pass} onInput={setPass} note={`Щонайменше ${MIN_PASSWORD_LENGTH} символів. Діятиме для наступних файлів бази; раніше збережені відкриває старий.`} />
            <div class="a-cs"><Btn off={[...pass].length < MIN_PASSWORD_LENGTH} onClick={() => void passwordTaken(pass, p.id).then(async (no) => { if (no) return say(TAKEN); await setGuestPassword(p, pass); say('Пароль змінено.'); close(); })}>Змінити пароль</Btn><Btn second onClick={close}>Скасувати</Btn></div></div>}
          {act === 'del' && <Ask title={`Видалити ${p.f.name}?`} text="Змін від цієї людини база більше не прийме. Файл, який вона вже має, у неї лишиться." yes="Видалити" onYes={() => { page(); void remove(p); }} onNo={close} />}
          {msg && <p role="status">{msg}</p>}
          <p>{g ? 'Відкриває файл бази власним паролем. Решти бази з ним не видно.' : `Бачить усю базу, бо відкриває її паролем бази.${mine ? ' Працює на цьому пристрої.' : ''}`}</p>
          {g && given && (isUnsaved(p) ? <div class="n-note"><p>Зміни доступу ще не у файлі. Збережіть базу й передайте файл людині, а пароль повідомте окремо.</p><div class="a-cs"><Btn onClick={() => go('/file')}>Зберегти базу у файл</Btn></div></div>
            : saved && <p>Цей доступ є у файлі від {when(saved.at)}.</p>)}
        </div>
      </Sec>
  );
  return (
    <>
      <div class="a-hd"><div class="a-tt"><div class="x-who"><Avatar p={p} /><div><h1>{p.f.name}</h1><p>{g ? 'Бачить лише вибрані записи' : 'Бачить усю базу'}</p></div></div></div></div>
      {g ? <div class="a-two"><div class="a-g"><Shares p={p} /></div><div class="a-g">{access}<How /></div></div> : <div class="a-td a-one">{access}</div>}
    </>
  );
}

export function People({ id }: { id: string }) {
  useStore();
  const p = id ? get('person', id) : null;
  return p && !p.deleted ? <Person p={p} /> : <PeopleList />;
}
