// Нейросеть: признаки текста -> скрытый слой (tanh) -> softmax. Без библиотек.
function features(text) {
  const words = text.toLowerCase().replace(/ё/g, 'е').match(/[\p{L}\p{N}]+/gu) || [];
  const out = [];
  for (const w of words) {
    out.push(w);
    const s = `_${w}_`;
    for (let i = 0; i + 3 <= s.length; i++) out.push('#' + s.slice(i, i + 3));
  }
  return out;
}

function encode(model, text) {
  model.index ||= new Map(model.vocab.map((f, i) => [f, i]));
  const ids = [...new Set(features(text).map(f => model.index.get(f)).filter(i => i !== undefined))];
  return { ids, v: ids.length ? 1 / Math.sqrt(ids.length) : 0 };
}

function createModel(samples, hidden) {
  const vocab = [...new Set(samples.flatMap(s => features(s.text)))];
  const labels = [...new Set(samples.map(s => s.label))];
  const rnd = () => (Math.random() - 0.5) * 0.5;
  const matrix = (r, c) => Array.from({ length: r }, () => Array.from({ length: c }, rnd));
  return { vocab, labels, W1: matrix(vocab.length, hidden), b1: Array(hidden).fill(0),
           W2: matrix(hidden, labels.length), b2: Array(labels.length).fill(0) };
}

function forward(m, x) {
  const h = m.b1.map((b, j) => Math.tanh(x.ids.reduce((a, i) => a + m.W1[i][j] * x.v, b)));
  const z = m.b2.map((b, k) => h.reduce((a, v, j) => a + v * m.W2[j][k], b));
  const max = Math.max(...z);
  const e = z.map(v => Math.exp(v - max));
  const sum = e.reduce((a, b) => a + b, 0);
  return { h, p: e.map(v => v / sum) };
}

// Одна эпоха стохастического градиентного спуска, возвращает среднюю ошибку
function trainEpoch(m, set, lr) {
  let loss = 0;
  const order = [...set].sort(() => Math.random() - 0.5);
  for (const { x, y } of order) {
    const { h, p } = forward(m, x);
    loss -= Math.log(p[y] + 1e-9);
    const d2 = p.map((v, k) => v - (k === y ? 1 : 0));
    const d1 = h.map((v, j) => (1 - v * v) * d2.reduce((a, d, k) => a + d * m.W2[j][k], 0));
    h.forEach((v, j) => d2.forEach((d, k) => m.W2[j][k] -= lr * d * v));
    d2.forEach((d, k) => m.b2[k] -= lr * d);
    d1.forEach((d, j) => {
      m.b1[j] -= lr * d;
      for (const i of x.ids) m.W1[i][j] -= lr * d * x.v;
    });
  }
  return loss / set.length;
}
