const $ = id => document.getElementById(id);
function store(k, v) {
  try {
    if (v === undefined) return JSON.parse(localStorage.getItem(k));
    localStorage.setItem(k, JSON.stringify(v));
  } catch (e) { return null; }
}
let history = store('chat') || [];
const clean = t => t.toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
function similarity(a, b) {
  const A = new Set(features(a)), B = new Set(features(b));
  const common = [...A].filter(f => B.has(f)).length;
  return common / Math.sqrt(A.size * B.size || 1);
}

function builtin(q) {
  const drob = q.trim().match(/^drob\s*(\d{1,6})(?:\s*\/\s*(\d{1,6}))?$/i);
  if (drob) return fractionInfo(drob[2] ? +drob[1] : 1, +(drob[2] || drob[1]));
  const ask = q.trim().match(/^(?:(?:напиши|нарисуй|покажи|сделай|изобрази|выведи|запиши)(?:те)?\s+(?:мне\s+)?)?дробь\s*(?:drob)?\s*(.*?)[.!]?$/i);
  if (ask) {
    const n = ask[1].match(/^(\d+|\p{L})\s*(?:\/|на|\s)\s*(\d+|\p{L})$/u);
    if (n) return `${n[1]}/${n[2]}`;
    if (/^\d+$/.test(ask[1])) return `1/${ask[1]}`;
    if (!ask[1]) return 'Какую дробь написать? Например: напиши дробь 3/7';
  }
  const t = clean(q);
  if (/(актер|играл).*(человек[ао]? паук)|(человек[ао]? паук).*(актер|играл)/.test(t))
    return 'Человека-паука в трёх главных киносериях играли Тоби Магуайр, Эндрю Гарфилд и Том Холланд.';
  if (/^(даров|дарова|дароу|здаров|здарова|здорово|ку|прив|хеллоу|салют)( бро| всем)?$/.test(t)) return 'Привет! Чем помочь?';
  const MODEL_Q = /^(а |скажи )?(какая (ты|она|у тебя|твоя)( за)? модель|какая модель( (ты|у тебя|ии))?|что (ты|она)? ?за модель|(ты|она) какая модель|на какой модели (ты )?(работаешь|основан)|какой ты моделью являешься|какую модель (ты )?используешь|твоя модель|what model are you)( ты)?$/;
  if (MODEL_Q.test(t)) return `Я InfinityAI Print ${version}.`;
  if (/котор(ый|ое) (сейчас )?(час|время)|сколько (сейчас )?времени/.test(t)) return 'Сейчас ' + new Date().toLocaleTimeString('ru');
  if (/какая (сегодня )?дата|какое (сегодня )?число|какой (сегодня )?день/.test(t))
    return 'Сегодня ' + new Date().toLocaleDateString('ru', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const expr = q.toLowerCase().replace(/сколько будет|посчитай|[=?]/g, '').replace(/,/g, '.').trim();
  if (/^[\d\s.+\-*/()]+$/.test(expr) && /\d\s*[+\-*/]/.test(expr) && !/\*\*|\/\//.test(expr)) {
    try {
      const r = Function(`"use strict"; return (${expr})`)();
      return Number.isFinite(r) ? String(+r.toFixed(10)) : 'Так посчитать нельзя (деление на ноль?).';
    } catch (e) { return 'Не понял пример.'; }
  }
}

function answer(q) {
  const ready = builtin(q);
  if (ready) return ready;
  const exact = PAIRS.find(s => clean(s.text) === clean(q));
  if (exact) return exact.label;
  const fact = lookup(clean(q));
  if (fact) return fact;
  const x = encode(MODEL, q), p = x.ids.length ? forward(MODEL, x).p : [];
  let top = { score: 0, sim: 0 };
  for (const s of PAIRS) {
    const sim = similarity(q, s.text);
    const score = 0.75 * sim + 0.25 * (p[MODEL.labels.indexOf(s.label)] || 0);
    if (score > top.score) top = { score, sim, label: s.label };
  }
  return top.sim >= 0.75 ? top.label : null;
}

function show(who, text) {
  const d = document.createElement('div');
  d.className = 'msg ' + who;
  if (text.startsWith('img:')) {
    const img = document.createElement('img'), note = document.createElement('a');
    note.href = img.src = text.slice(4);
    note.target = '_blank';
    note.textContent = 'Рисую… это может занять до минуты';
    img.alt = 'Сгенерированная картинка';
    img.onload = () => { note.textContent = 'Открыть картинку'; $('log').scrollTop = $('log').scrollHeight; };
    img.onerror = () => { note.textContent = 'Не получилось. Подождите 15 секунд и попросите снова.'; };
    d.append(img, note);
  } else if (who === 'bot') {
    render(d, text);
    d.append(document.createElement('br'));
    tools(d, text);
  } else d.append(math(text));
  $('log').append(d);
  $('log').scrollTop = $('log').scrollHeight;
}

function say(who, text) {
  show(who, text);
  history = [...history, [who, text]].slice(-200);
  saveSession();
  if (who === 'bot' && !text.startsWith('img:') && $('voice').checked && window.speechSynthesis) {
    const u = new SpeechSynthesisUtterance(text.replace(/https?:\/\/\S+|[*`#]/g, ''));
    u.lang = 'ru-RU';
    speechSynthesis.speak(u);
  }
}

// Поиск в русской Википедии по тексту пользователя (ключ не нужен)
async function searchWeb(q) {
  const google = 'https://www.google.com/search?q=' + encodeURIComponent(q);
  const query = q.replace(/^\s*(что такое|кто такой|кто такая|кто такие|расскажи про|расскажи о|найди)\s+/i, '').replace(/[?!]+$/, '');
  const params = new URLSearchParams({
    action: 'query', format: 'json', origin: '*', generator: 'search', gsrsearch: query, gsrlimit: 1,
    prop: 'extracts|info', exintro: 1, explaintext: 1, inprop: 'url'
  });
  try {
    const res = await fetch('https://ru.wikipedia.org/w/api.php?' + params);
    if (!res.ok) throw new Error(res.status);
    const page = Object.values((await res.json()).query?.pages || {})[0];
    if (!page?.extract) return `В Википедии ничего не нашлось.\n${google}`;
    const text = page.extract.length > 700 ? page.extract.slice(0, 700) + '…' : page.extract;
    return `${page.title} (из Википедии)\n${text}\n${page.fullurl}\n${google}`;
  } catch (e) {
    return `Не получилось выйти в интернет. Проверьте подключение.\n${google}`;
  }
}

async function send() {
  const q = $('input').value.trim();
  if (!q || $('send').disabled) return;
  $('input').value = '';
  say('me', q);
  let task;
  if (URL_RE.test(q)) {
    task = async () => {
      const found = await readLink(q);
      return lastPage ? think().catch(() => found) : found;
    };
  } else if (plugins.draw && !isCode(q) && !/дроб/i.test(q) && DRAW.test(q) && !TEXT_TASK.test(q.match(DRAW)[0] + q.replace(DRAW, '').split(' ')[0])) {
    const prompt = q.replace(DRAW, '').trim();
    if (!prompt) return say('bot', 'Что нарисовать? Например: нарисуй рыжего кота в снегу');
    task = () => drawImage(prompt);
  } else {
    const exact = builtin(q) || PAIRS.find(s => clean(s.text) === clean(q))?.label; // только счёт, время и дата
    if (exact) return say('bot', exact);
    task = () => think().catch(async e => {
      const note = `Модель сейчас недоступна (${e.message}). Ответ ниже без размышления.\n`;
      return note + (answer(q) || (q.split(/\s+/).length > 2 || q.includes('?') ? await searchWeb(q) : 'Попробуйте ещё раз через минуту.'));
    });
  }
  $('send').disabled = true;
  const dots = document.createElement('div');
  dots.className = 'msg bot typing';
  dots.innerHTML = '<i></i><i></i><i></i>';
  $('log').append(dots);
  $('log').scrollTop = $('log').scrollHeight;
  try {
    say('bot', await task());
  } finally {
    dots.remove();
    $('send').disabled = false;
  }
}
$('send').onclick = send;
$('solve').onchange = e => { handlePhoto(e.target.files[0], true); e.target.value = ''; };
$('photo').onchange = e => { handlePhoto(e.target.files[0]); e.target.value = ''; };
$('input').onkeydown = e => { if (e.key === 'Enter') send(); };
$('clear').onclick = () => { history = []; store('chat', history); $('log').textContent = ''; };
history.forEach(([w, t]) => show(w, t));
