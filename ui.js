// Сессии, плагины и ключи
const FLAGS = { wiki: 'Википедия', draw: 'Картинки', photo: 'Фото с текстом' };
const plugins = store('plugins2') || { wiki: true, check: false, draw: true, photo: true };
let sessions = store('sessions') || [];
let current;

const make = (tag, text, cls) => Object.assign(document.createElement(tag), { textContent: text || '', className: cls || '' });

function saveSession() {
  current.log = history;
  const first = history.find(h => h[0] === 'me');
  if (first && current.name === 'Новый чат') { current.name = first[1].slice(0, 30); listSessions(); }
  store('sessions', sessions);
}

function open_(s) {
  if ($('send').disabled) return;
  current = s;
  history = s.log;
  lastPage = '';
  $('log').textContent = '';
  history.forEach(([w, t]) => show(w, t));
  listSessions();
}

function newSession() {
  if ($('send').disabled) return;
  sessions.unshift({ name: 'Новый чат', log: [] });
  open_(sessions[0]);
  store('sessions', sessions);
}

function listSessions() {
  $('sessions').textContent = '';
  for (const s of sessions) {
    const row = make('div', '', s === current ? 'item active' : 'item');
    const name = make('button', s.name, 'name'), del = make('button', '✕');
    del.ariaLabel = 'Удалить чат';
    name.onclick = () => open_(s);
    del.onclick = () => {
      if ($('send').disabled) return;
      sessions = sessions.filter(x => x !== s);
      store('sessions', sessions);
      if (!sessions.length) newSession();
      else open_(s === current ? sessions[0] : current);
    };
    row.append(name, del);
    $('sessions').append(row);
  }
}

for (const [id, title] of Object.entries(FLAGS)) {
  const label = make('label', '', 'item'), box = make('input');
  box.type = 'checkbox';
  box.checked = plugins[id];
  box.onchange = () => {
    plugins[id] = box.checked;
    store('plugins2', plugins);
    $('photoBtn').hidden = $('solveBtn').hidden = !plugins.photo;
  };
  label.append(box, ' ' + title);
  $('plugins').append(label);
}

async function api(path, data) {
  const res = await fetch(path, data && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
  if (!res.ok) throw new Error(res.status);
  return res.json();
}

async function listKeys() {
  try {
    const keys = await api('/keys');
    $('keys').textContent = '';
    for (const k of keys) {
      const row = make('div', '', 'item'), del = make('button', 'Удалить');
      del.onclick = () => api('/keys/delete', { id: k.id }).then(listKeys);
      row.append(make('span', k.name, 'name'), del);
      $('keys').append(row);
    }
  } catch (e) {
    $('keys').textContent = 'Ключи работают только через start-infinityai.bat (сервер).';
    $('create').disabled = true;
  }
}

$('create').onclick = async () => {
  const made = await api('/keys', { name: $('keyName').value });
  $('newKey').value = made.key;
  $('newKey').hidden = false;
  $('keyName').value = '';
  listKeys();
};
$('new').onclick = newSession;
$('clear').onclick = () => { if (!$('send').disabled) { history = []; $('log').textContent = ''; saveSession(); } };
$('photoBtn').hidden = $('solveBtn').hidden = !plugins.photo;
if (sessions.length) open_(sessions[0]); else newSession();

// Лимит: 400 единиц на 30 минут. Чем выше усилие, тем больше расход
const LIMIT = 400, WINDOW = 30 * 60 * 1000, COST = { 1: 1, 2: 2, 3: 4 }, UNLOCK = 'bb9cc7a0559ba13f1c6c1ab0762ccc80ad1bee840c8a4cf8c256b5c34ea3abfe'; // хеш, а не сам код
let effort = store('effort2') || 2; // по умолчанию быстрый режим
version = store('version') || '2.0';
let quota = store('quota') || { start: Date.now(), used: 0 };
let unlimited = store('unlimited') === true;

function showLimit() {
  if (Date.now() - quota.start >= WINDOW) { quota = { start: Date.now(), used: 0 }; store('quota', quota); }
  const minutes = Math.ceil((quota.start + WINDOW - Date.now()) / 60000);
  const left = LIMIT - quota.used;
  $('meter').value = unlimited ? 1 : left / LIMIT;
  $('limitTop').textContent = unlimited ? 'Лимит снят ∞' : `Лимит: ${left} из ${LIMIT} (ещё вопросов: ${Math.floor(left / COST[effort])}), сброс через ${minutes} мин.`;
  $('limit').textContent = unlimited ? 'Лимит снят ∞' : `Осталось ${LIMIT - quota.used} из ${LIMIT}. Сброс через ${minutes} мин.`;
}

function spend() {
  showLimit();
  if (unlimited) return true;
  if (quota.used + COST[effort] > LIMIT) {
    show('bot', 'Лимит на это усилие закончился. Выберите усилие ниже или подождите сброса.');
    return false;
  }
  quota.used += COST[effort];
  store('quota', quota);
  showLimit();
  return true;
}

async function unlock(code) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code.trim()));
  if ([...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join('') !== UNLOCK) return false;
  unlimited = true;
  store('unlimited', true);
  showLimit();
  return true;
}

const sendNow = send, photoNow = handlePhoto;
send = function () {
  const q = $('input').value.trim();
  if (!q || $('send').disabled) return;
  const go = () => { if (builtin(q) || spend()) sendNow(); };
  if (!/^\S{20,}$/.test(q)) return go();
  unlock(q).then(ok => { // код не уходит модели
    if (!ok) return go();
    $('input').value = '';
    show('bot', 'Лимит снят.');
  });
};
handlePhoto = function (file, solve) {
  if (file && !$('send').disabled && spend()) return photoNow(file, solve);
};
$('send').onclick = () => send();
$('version').value = version;
$('version').onchange = () => { version = $('version').value; store('version', version); };
$('effort').value = effort;
$('effort').onchange = () => { effort = +$('effort').value; store('effort2', effort); showLimit(); };
$('promoOk').onclick = async () => {
  if (!await unlock($('promo').value)) $('limit').textContent = 'Неверный код.';
  $('promo').value = '';
};
document.querySelectorAll('[data-doc]').forEach(b => { b.onclick = () => $(b.dataset.doc).showModal(); });
$('menu').onclick = () => document.body.classList.toggle('open');
$('log').addEventListener('click', () => document.body.classList.remove('open'));
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
showLimit();
setInterval(showLimit, 30000);

// Файлы, личные инструкции, сохранение чата
{
  const aside = document.querySelector('aside'), row = $('clear').parentElement;
  const box = make('details'), area = make('textarea');
  area.rows = 4;
  area.style.width = '100%';
  area.placeholder = 'Например: отвечай коротко, я учусь в школе';
  area.value = store('instructions') || '';
  area.oninput = () => store('instructions', area.value);
  box.append(make('summary', 'Мои инструкции'), area);
  aside.insertBefore(box, aside.querySelector('[data-doc]'));

  const label = make('label', '📎 Файл', 'btn'), input = make('input');
  input.type = 'file';
  input.hidden = true;
  input.accept = '.txt,.md,.csv,.json,.html,.css,.js,.py,.java,.cpp,.c,.cs';
  input.onchange = async () => {
    const f = input.files[0];
    input.value = '';
    if (!f || $('send').disabled) return;
    if (f.size > 100000) return show('bot', 'Файл слишком большой: нужен текстовый файл до 100 КБ.');
    lastPage = await f.text();
    show('bot', `Файл «${f.name}» прикреплён. Задайте вопрос по нему.` + (lastPage.length > 6000 ? ' Файл длинный, модель увидит только начало.' : ''));
  };
  label.append(input);

  const save = make('button', 'Сохранить чат');
  save.onclick = () => {
    const a = make('a');
    a.href = URL.createObjectURL(new Blob([history.map(([w, t]) => (w === 'me' ? 'Я: ' : 'InfinityAI: ') + t).join('\n\n')], { type: 'text/plain' }));
    a.download = 'chat.txt';
    a.click();
  };
  row.append(label, save);
}
