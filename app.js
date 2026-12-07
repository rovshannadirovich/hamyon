/* Ҳамён — асосий мантиқ: сақлаш, қулф (PIN + биометрия), дашборд, операциялар, SMS қабул қилиш */
{
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const P = window.HamyonParser;
const N = window.HamyonNative || null; // Android иловаси ичида ишлаганда
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const CAT = {};
P.CATS.out.forEach(([id, n, c]) => CAT[id] = { id, n, c, dir: 'out' });
P.CATS.in.forEach(([id, n, c]) => CAT[id] = { id, n, c, dir: 'in' });
const catOf = id => CAT[id] || CAT.boshqa;

const MON = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
const WD = ['якшанба', 'душанба', 'сешанба', 'чоршанба', 'пайшанба', 'жума', 'шанба'];
const WDS = ['Ду', 'Се', 'Чо', 'Па', 'Жу', 'Ша', 'Як'];

/* ---------- Сақлаш (IndexedDB, бўлмаса — хотира) ---------- */
const DB = {
  db: null, mem: { tx: new Map(), kv: new Map() },
  async open() {
    try {
      this.db = await new Promise((res, rej) => {
        const r = indexedDB.open('hamyon', 1);
        r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('tx', { keyPath: 'id' }); d.createObjectStore('kv'); };
        r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
      });
    } catch (e) { this.db = null; }
    try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) {}
  },
  st(name, mode) { return this.db.transaction(name, mode).objectStore(name); },
  rq(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); },
  async all() { return this.db ? this.rq(this.st('tx', 'readonly').getAll()) : [...this.mem.tx.values()]; },
  async put(t) { if (!this.db) { this.mem.tx.set(t.id, t); return; } return this.rq(this.st('tx', 'readwrite').put(t)); },
  async putMany(a) {
    if (!this.db) { a.forEach(t => this.mem.tx.set(t.id, t)); return; }
    await new Promise((res, rej) => { const tr = this.db.transaction('tx', 'readwrite'); const s = tr.objectStore('tx'); a.forEach(t => s.put(t)); tr.oncomplete = res; tr.onerror = () => rej(tr.error); });
  },
  async del(id) { if (!this.db) { this.mem.tx.delete(id); return; } return this.rq(this.st('tx', 'readwrite').delete(id)); },
  async clear() { if (!this.db) { this.mem.tx.clear(); return; } return this.rq(this.st('tx', 'readwrite').clear()); },
  async get(k) { return this.db ? this.rq(this.st('kv', 'readonly').get(k)) : this.mem.kv.get(k); },
  async set(k, v) { if (!this.db) { this.mem.kv.set(k, v); return; } return this.rq(this.st('kv', 'readwrite').put(v, k)); }
};

/* ---------- Ҳолат ---------- */
const S = {
  txs: [], set: { rate: 12000, lockMin: 1, rules: {} },
  period: 'month', anchor: new Date(), cur: 'UZS', view: 'dash',
  fdir: 'all', fcat: '', q: '', unlocked: false, hiddenAt: 0, pending: null, lastAdded: []
};
const saveSet = () => DB.set('settings', S.set);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/* ---------- Формат ---------- */
function fmt(v, cur, sign) {
  const a = Math.abs(v);
  const s = cur === 'USD'
    ? '$' + a.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : Math.round(a).toLocaleString('ru-RU').replace(/[  ]/g, ' ') + ' сўм';
  return (sign && v < 0 ? '−' : sign && v > 0 ? '+' : '') + s;
}
function short(v, cur) {
  if (cur === 'USD') return '$' + (v >= 1000 ? (v / 1000).toFixed(1) + 'k' : Math.round(v));
  if (v >= 1e6) return (v / 1e6).toFixed(v >= 1e7 ? 0 : 1).replace('.', ',') + ' млн';
  if (v >= 1e3) return Math.round(v / 1e3) + ' минг';
  return String(Math.round(v));
}
const pad2 = n => String(n).padStart(2, '0');
const hm = ts => { const d = new Date(ts); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); };
const dayKey = ts => { const d = new Date(ts); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); };
function dayTitle(ts) {
  const d = new Date(ts), t = new Date(); t.setHours(0, 0, 0, 0);
  const diff = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - t) / 864e5);
  const base = d.getDate() + ' ' + MON[d.getMonth()];
  return diff === 0 ? 'Бугун, ' + base : diff === -1 ? 'Кеча, ' + base : base + ', ' + WD[d.getDay()];
}
const localInput = ts => { const d = new Date(ts); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + 'T' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()); };

/* ---------- Давр ---------- */
function range(p, anchor) {
  const a = new Date(anchor); let s, e;
  if (p === 'day') { s = new Date(a.getFullYear(), a.getMonth(), a.getDate()); e = new Date(s); e.setDate(e.getDate() + 1); }
  else if (p === 'week') { s = new Date(a.getFullYear(), a.getMonth(), a.getDate()); s.setDate(s.getDate() - (s.getDay() + 6) % 7); e = new Date(s); e.setDate(e.getDate() + 7); }
  else { s = new Date(a.getFullYear(), a.getMonth(), 1); e = new Date(a.getFullYear(), a.getMonth() + 1, 1); }
  return { s: s.getTime(), e: e.getTime() };
}
function shiftAnchor(p, a, k) {
  const d = new Date(a);
  if (p === 'day') d.setDate(d.getDate() + k);
  else if (p === 'week') d.setDate(d.getDate() + 7 * k);
  else { d.setDate(1); d.setMonth(d.getMonth() + k); }
  return d;
}
function plabel() {
  const { s, e } = range(S.period, S.anchor), a = new Date(s), b = new Date(e - 1);
  if (S.period === 'day') return dayTitle(s) + (a.getFullYear() !== new Date().getFullYear() ? ' ' + a.getFullYear() : '');
  if (S.period === 'week') return a.getMonth() === b.getMonth()
    ? a.getDate() + '–' + b.getDate() + ' ' + MON[a.getMonth()]
    : a.getDate() + ' ' + MON[a.getMonth()] + ' – ' + b.getDate() + ' ' + MON[b.getMonth()];
  const m = MON[a.getMonth()];
  return m[0].toUpperCase() + m.slice(1) + ' ' + a.getFullYear();
}
const inRange = (t, r) => t.ts >= r.s && t.ts < r.e;

/* ---------- Ҳисоб-китоб ---------- */
function sums(list, cur) {
  let o = 0, i = 0;
  list.forEach(t => { if (t.cur !== cur) return; if (t.dir === 'out') o += t.amount; else i += t.amount; });
  return { o, i, n: i - o };
}
function buckets(r, list, cur) {
  let n, label, idx;
  if (S.period === 'day') { n = 24; idx = t => new Date(t.ts).getHours(); label = k => k % 6 === 0 ? pad2(k) + ':00' : ''; }
  else if (S.period === 'week') { n = 7; idx = t => (new Date(t.ts).getDay() + 6) % 7; label = k => WDS[k]; }
  else { n = new Date(new Date(r.s).getFullYear(), new Date(r.s).getMonth() + 1, 0).getDate(); idx = t => new Date(t.ts).getDate() - 1; label = k => (k === 0 || (k + 1) % 5 === 0) ? String(k + 1) : ''; }
  const o = Array(n).fill(0), i = Array(n).fill(0);
  list.forEach(t => { if (t.cur !== cur) return; const k = idx(t); if (k >= 0 && k < n) (t.dir === 'out' ? o : i)[k] += t.amount; });
  return { o, i, n, label };
}

/* ---------- Чизиш: дашборд ---------- */
let trendData = null;
function drawTrend() {
  const svg = $('#trend'); if (!trendData || !svg.clientWidth) return;
  const W = svg.clientWidth, H = svg.clientHeight, b = trendData, pb = 22, pt = 18;
  const max = Math.max(1, ...b.o, ...b.i);
  const step = W / b.n, bw = Math.max(1.5, Math.min(14, step * 0.36)), gap = Math.min(2, step * 0.06);
  let g = '';
  [0.5, 1].forEach(f => { const y = pt + (H - pt - pb) * (1 - f); g += `<line x1="0" x2="${W}" y1="${y}" y2="${y}" stroke="#3a342e" stroke-dasharray="2 4"/><text x="${W}" y="${y - 5}" text-anchor="end" fill="#8f877e" font-size="11">${esc(short(max * f, S.cur))}</text>`; });
  const nowIdx = (() => { const r = range(S.period, S.anchor), t = Date.now(); if (t < r.s || t >= r.e) return -1; const d = new Date(t); return S.period === 'day' ? d.getHours() : S.period === 'week' ? (d.getDay() + 6) % 7 : d.getDate() - 1; })();
  for (let k = 0; k < b.n; k++) {
    const cx = step * k + step / 2;
    const ho = (H - pt - pb) * b.o[k] / max, hi = (H - pt - pb) * b.i[k] / max;
    if (b.o[k] > 0) g += `<rect x="${cx - bw - gap / 2}" y="${H - pb - ho}" width="${bw}" height="${Math.max(ho, 1.5)}" rx="${Math.min(3, bw / 2)}" fill="#ef6a4f"><title>${esc(fmt(b.o[k], S.cur))}</title></rect>`;
    if (b.i[k] > 0) g += `<rect x="${cx + gap / 2}" y="${H - pb - hi}" width="${bw}" height="${Math.max(hi, 1.5)}" rx="${Math.min(3, bw / 2)}" fill="#62b4d3"><title>${esc(fmt(b.i[k], S.cur))}</title></rect>`;
    const L = W < 360 && S.period === 'month' ? ((k === 0 || (k + 1) % 10 === 0) ? String(k + 1) : '') : b.label(k);
    if (L) g += `<text x="${cx}" y="${H - 5}" text-anchor="middle" fill="${k === nowIdx ? '#f1ede8' : '#8f877e'}" font-size="11" font-weight="${k === nowIdx ? 700 : 400}">${esc(L)}</text>`;
  }
  g += `<line x1="0" x2="${W}" y1="${H - pb}" y2="${H - pb}" stroke="#4a433c"/>`;
  svg.innerHTML = g;
}
const ro = new ResizeObserver(drawTrend);
ro.observe($('#trendFig'));

function catRows(list, dir, total) {
  const m = {};
  list.forEach(t => { if (t.cur === S.cur && t.dir === dir) m[t.cat] = (m[t.cat] || 0) + t.amount; });
  const rows = Object.entries(m).sort((a, b) => b[1] - a[1]);
  if (!rows.length) return `<div class="muted">Бу даврда ${dir === 'out' ? 'чиқим' : 'кирим'} йўқ</div>`;
  const top = rows[0][1];
  return rows.map(([id, v]) => { const c = catOf(id); return `<button class="crow" data-cat="${esc(id)}"><span class="nm"><i style="background:${c.c}"></i>${esc(c.n)}</span><span class="am num">${esc(fmt(v, S.cur))}<span class="pc">${Math.round(v / total * 100)}%</span></span><span class="bar"><b style="width:${(v / top * 100).toFixed(1)}%;background:${c.c}"></b></span></button>`; }).join('');
}

function renderDash() {
  const r = range(S.period, S.anchor), list = S.txs.filter(t => inRange(t, r));
  const pr = range(S.period, shiftAnchor(S.period, S.anchor, -1)), plist = S.txs.filter(t => inRange(t, pr));
  const s = sums(list, S.cur), ps = sums(plist, S.cur);
  $('#kOut').textContent = fmt(s.o, S.cur);
  $('#kIn').textContent = fmt(s.i, S.cur);
  const kn = $('#kNet'); kn.textContent = fmt(s.n, S.cur, true); kn.className = 'v num' + (s.n < 0 ? ' neg' : s.n > 0 ? ' in' : '');
  const pname = { day: 'кечагига', week: 'ўтган ҳафтага', month: 'ўтган ойга' }[S.period];
  if (ps.o > 0) { const d = (s.o - ps.o) / ps.o * 100; $('#kDelta').innerHTML = `${esc(pname[0].toUpperCase() + pname.slice(1))} нисбатан <b>${d > 0 ? '+' : ''}${Math.round(d)}%</b> (${esc(fmt(ps.o, S.cur))})`; }
  else $('#kDelta').textContent = list.length ? 'Олдинги даврда чиқим бўлмаган' : '';
  const oc = S.cur === 'UZS' ? 'USD' : 'UZS', os = sums(list, oc);
  const rate = +S.set.rate || 0;
  let alt = '';
  if (os.o || os.i) alt += (oc === 'USD' ? 'Долларда' : 'Сўмда') + `: чиқим ${fmt(os.o, oc)}, кирим ${fmt(os.i, oc)}.`;
  if (rate && (os.o || os.i)) {
    const tot = S.cur === 'UZS' ? s.o + os.o * rate : s.o + os.o / rate;
    alt += ` Жами чиқим ${S.cur === 'UZS' ? 'сўмда' : 'долларда'}: ${fmt(tot, S.cur)} (курс ${rate.toLocaleString('ru-RU').replace(/ /g, ' ')}).`;
  }
  $('#kAlt').textContent = alt;
  trendData = buckets(r, list, S.cur); drawTrend();

  $('#emptyAll').classList.toggle('hide', S.txs.length > 0);
  if (N) $('#emptyText').textContent = "Созламалар → «Автоматик йиғиш» бўлимида рухсат беринг. Шундан сўнг банк SMS'лари ва Telegram'даги HUMO/Uzcard хабарлари ўзи қўшилади.";
  ['#catCard', '#p2pCard', '#inCard', '#topCard'].forEach(id => $(id).classList.toggle('hide', S.txs.length === 0));
  $('#cats').innerHTML = catRows(list, 'out', s.o || 1);
  $('#incats').innerHTML = catRows(list, 'in', s.i || 1);
  const po = list.filter(t => t.cur === S.cur && t.cat === 'p2p'), pi = list.filter(t => t.cur === S.cur && t.cat === 'p2pin');
  const sm = a => a.reduce((x, t) => x + t.amount, 0);
  $('#p2p').innerHTML = `<div><div class="muted">Юборилган · ${po.length} та</div><div class="v o num">${esc(fmt(sm(po), S.cur))}</div></div><div><div class="muted">Қабул қилинган · ${pi.length} та</div><div class="v i num">${esc(fmt(sm(pi), S.cur))}</div></div>`;
  const tm = {};
  list.forEach(t => { if (t.cur !== S.cur || t.dir !== 'out' || !t.merchant || t.cat === 'p2p') return; const k = t.merchant.toUpperCase(); tm[k] = tm[k] || { v: 0, n: 0, c: t.cat }; tm[k].v += t.amount; tm[k].n++; });
  const tops = Object.entries(tm).sort((a, b) => b[1].v - a[1].v).slice(0, 5);
  $('#top').innerHTML = tops.length ? tops.map(([k, o]) => `<div class="crow"><span class="nm"><i style="background:${catOf(o.c).c}"></i>${esc(k)}</span><span class="am num">${esc(fmt(o.v, S.cur))}<span class="pc">${o.n} марта</span></span></div>`).join('') : '<div class="muted">Бу даврда маълумот йўқ</div>';
  $('#installCard').classList.toggle('hide', !deferredInstall || S.txs.length === 0);
}

/* ---------- Операциялар рўйхати ---------- */
function renderOps(flashIds) {
  const r = range(S.period, S.anchor), q = S.q.trim().toLowerCase();
  let list = S.txs.filter(t => inRange(t, r));
  if (S.fdir === 'out' || S.fdir === 'in') list = list.filter(t => t.dir === S.fdir);
  if (S.fdir === 'p2p') list = list.filter(t => t.cat === 'p2p' || t.cat === 'p2pin');
  if (S.fcat) list = list.filter(t => t.cat === S.fcat);
  if (q) list = list.filter(t => [t.merchant, catOf(t.cat).n, t.note, t.card, String(t.amount), t.raw].join(' ').toLowerCase().includes(q));
  list.sort((a, b) => b.ts - a.ts);
  const fc = $('#fcat');
  fc.classList.toggle('hide', !S.fcat);
  if (S.fcat) fc.textContent = catOf(S.fcat).n + '  ✕';
  if (!list.length) { $('#list').innerHTML = `<div class="card empty"><h2>Операция топилмади</h2><p>Бошқа даврни танланг ёки «+» орқали SMS қўшинг.</p></div>`; return; }
  let html = '', cur = '', grp = [];
  const flush = () => {
    if (!grp.length) return;
    const net = {}; grp.forEach(t => net[t.cur] = (net[t.cur] || 0) + (t.dir === 'out' ? -t.amount : t.amount));
    html += `<div class="day"><span>${esc(dayTitle(grp[0].ts))}</span><span class="num">${Object.entries(net).map(([c, v]) => esc(fmt(v, c, true))).join(' · ')}</span></div>`;
    html += grp.map((t, i) => { const c = catOf(t.cat); const title = t.merchant || c.n; return `<button class="tx${i === grp.length - 1 ? ' last' : ''}${flashIds && flashIds.includes(t.id) ? ' flash' : ''}" data-id="${esc(t.id)}"><span class="ic" style="background:${c.c}">${esc(title.trim()[0] ? title.trim()[0].toUpperCase() : '·')}</span><span><div class="t">${esc(title)}</div><div class="s">${esc([t.merchant ? c.n : '', t.card ? '*' + t.card : '', hm(t.ts), t.src === 'demo' ? 'намуна' : t.src === 'telegram' ? 'Telegram' : ''].filter(Boolean).join(' · '))}</div></span><span class="a num ${t.dir === 'in' ? 'i' : 'o'}">${esc(fmt(t.dir === 'out' ? -t.amount : t.amount, t.cur, true))}</span></button>`; }).join('');
    grp = [];
  };
  list.forEach(t => { const k = dayKey(t.ts); if (k !== cur) { flush(); cur = k; } grp.push(t); });
  flush();
  $('#list').innerHTML = html;
}

function renderNative() {
  const card = $('#nativeCard');
  if (!N) return;
  $('#webAutoCard').classList.add('hide');
  card.classList.remove('hide');
  let st = {};
  try { st = JSON.parse(N.status()); } catch (e) {}
  const on = '<span class="ok">Ёқилган ✓</span>';
  card.innerHTML = `<h2>Автоматик йиғиш</h2>
    <div class="srow"><span><b>Бильдиришномалар</b><div class="muted">SMS ва Telegram'даги HUMO, CardXabar ва банк ботлари</div></span>${st.notif ? on : '<button class="btn sm primary" data-n="notif">Рухсат бериш</button>'}</div>
    <div class="srow"><span><b>SMS</b><div class="muted">Янги банк SMS'ини тўлиқ матни билан олиш</div></span>${st.sms ? on : '<button class="btn sm primary" data-n="sms">Рухсат бериш</button>'}</div>
    <div class="srow"><span><b>Эски SMS'лар</b><div class="muted">Охирги 90 кундаги банк SMS'ларини қўшиш</div></span><button class="btn sm line" data-n="import">Импорт</button></div>
    <div class="field" style="margin-top:12px"><label for="senders">Қўшимча жўнатувчилар (вергул билан)</label><input id="senders" type="text" autocomplete="off" placeholder="Масалан: MyBank, 4400" value="${esc(st.senders || '')}"></div>
    <details class="raw"><summary>«Рухсат бериш» ишламаса</summary><p>Android 13 ва ундан янгиларида: Созламалар → Иловалар → Ҳамён → ⋮ (юқори ўнг бурчак) → «Чекланган созламаларга рухсат бериш». Сўнг қайтиб, «Рухсат бериш»ни яна босинг.</p><button class="btn sm line" data-n="app">Илова созламаларини очиш</button></details>
    <p class="muted">Telegram'да бот хабари ўқилиши учун бильдиришномада хабар матни кўринадиган бўлсин. Банкка алоқаси йўқ чатлар ва бир марталик кодли SMS'лар ҳисобга олинмайди.</p>`;
  $('#senders').onchange = e => { try { N.setSenders(e.target.value); toast('Сақланди'); } catch (er) {} };
}
function renderSet() {
  renderNative();
  $('#rate').value = S.set.rate || '';
  $('#lockMin').value = String(S.set.lockMin);
  $('#bioToggle').textContent = S.set.bio ? 'Ўчириш' : 'Ёқиш';
  $('#bioToggle').disabled = !bioAvail && !S.set.bio;
  if (!bioAvail && !S.set.bio) $('#bioToggle').textContent = 'Мавжуд эмас';
  const rules = Object.entries(S.set.rules || {});
  $('#rules').innerHTML = rules.length ? rules.map(([k, v]) => `<div class="rule"><span><b>${esc(k.toUpperCase())}</b> → ${esc(catOf(v).n)}</span><button data-rule="${esc(k)}" aria-label="Қоидани ўчириш">×</button></div>`).join('') : '<div class="muted">Операция тоифасини ўзгартирганда «доим шу тоифа» белгиланса, қоида шу ерда пайдо бўлади.</div>';
  $('#demoDel').classList.toggle('hide', !S.txs.some(t => t.src === 'demo'));
  $('#installRow').classList.toggle('hide', !deferredInstall);
}

function render(flashIds) {
  $('#plabel').textContent = plabel();
  $('#next').disabled = range(S.period, S.anchor).e > Date.now();
  $$('.seg button').forEach(b => b.setAttribute('aria-pressed', b.dataset.p === S.period));
  $$('.curs .chip').forEach(b => b.setAttribute('aria-pressed', b.dataset.c === S.cur));
  $$('#fdir .chip[data-f]').forEach(b => b.setAttribute('aria-pressed', b.dataset.f === S.fdir));
  $$('.bnav button[data-v]').forEach(b => { if (b.dataset.v === S.view) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  $('#v-dash').classList.toggle('hide', S.view !== 'dash');
  $('#v-ops').classList.toggle('hide', S.view !== 'ops');
  $('#v-set').classList.toggle('hide', S.view !== 'set');
  if (S.view === 'dash') renderDash();
  if (S.view === 'ops') renderOps(flashIds);
  if (S.view === 'set') renderSet();
}

/* ---------- Toast ---------- */
let toastTimer;
function toast(msg, act, fn) {
  $('#toastMsg').textContent = msg;
  const b = $('#toastAct');
  b.classList.toggle('hide', !act); b.textContent = act || ''; b.onclick = () => { $('#toast').classList.add('hide'); fn && fn(); };
  $('#toast').classList.remove('hide');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => $('#toast').classList.add('hide'), act ? 6500 : 3000);
}

/* ---------- Қўшиш ---------- */
async function addTxs(arr, src) {
  const known = new Set(S.txs.map(t => t.hash).filter(Boolean));
  const fresh = arr.filter(t => !t.hash || !known.has(t.hash)).map(t => ({ id: uid(), ts: t.ts, amount: t.amount, cur: t.cur, dir: t.dir, cat: t.cat, merchant: t.merchant || '', card: t.card || '', note: t.note || '', src: t.src || src || 'sms', raw: t.raw || '', hash: t.hash || '' }));
  if (!fresh.length) return [];
  await DB.putMany(fresh);
  S.txs.push(...fresh);
  S.lastAdded = fresh.map(t => t.id);
  return fresh;
}
async function undoLast() {
  for (const id of S.lastAdded) await DB.del(id);
  S.txs = S.txs.filter(t => !S.lastAdded.includes(t.id)); S.lastAdded = [];
  render(); toast('Бекор қилинди');
}
function focusAdded(fresh) {
  if (!fresh.length) return;
  const newest = fresh.reduce((a, b) => a.ts > b.ts ? a : b);
  S.anchor = new Date(newest.ts); S.view = 'ops'; S.fdir = 'all'; S.fcat = ''; S.q = ''; $('#q').value = '';
  render(fresh.map(t => t.id));
}
async function ingestText(text, fromShare) {
  const parsed = P.parseMany(text, { rules: S.set.rules });
  if (!parsed.length) return false;
  const fresh = await addTxs(parsed, 'sms');
  if (!fresh.length) { toast(parsed.length > 1 ? 'Бу хабарлар аввал қўшилган' : 'Бу хабар аввал қўшилган'); return true; }
  focusAdded(fresh);
  const t = fresh[0];
  toast(fresh.length === 1 ? `${t.dir === 'out' ? '−' : '+'}${fmt(t.amount, t.cur)} · ${catOf(t.cat).n}` : `${fresh.length} та операция қўшилди`, 'Бекор қилиш', undoLast);
  return true;
}

/* ---------- Варақлар (sheets) ---------- */
function openSheet(id) { $('#scrim').classList.remove('hide'); $(id).classList.remove('hide'); }
function closeSheets() { $('#scrim').classList.add('hide'); $$('.sheet').forEach(s => s.classList.add('hide')); }
$('#scrim').onclick = closeSheets;

function catOptions(dir, sel) {
  return P.CATS[dir].map(([id, n]) => `<option value="${id}"${id === sel ? ' selected' : ''}>${esc(n)}</option>`).join('');
}
function txForm(t, isNew, px) {
  return `<div class="dirs"><button type="button" data-d="out" aria-pressed="${t.dir === 'out'}">Чиқим</button><button type="button" data-d="in" aria-pressed="${t.dir === 'in'}">Кирим</button></div>
  <div class="two"><div class="field"><label for="${px}fAmt">Сумма</label><input id="${px}fAmt" name="amount" type="number" inputmode="decimal" step="0.01" min="0" required value="${t.amount || ''}"></div>
  <div class="field"><label for="${px}fCur">Валюта</label><select id="${px}fCur" name="cur"><option value="UZS"${t.cur === 'UZS' ? ' selected' : ''}>Сўм</option><option value="USD"${t.cur === 'USD' ? ' selected' : ''}>Доллар</option></select></div></div>
  <div class="field"><label for="${px}fCat">Тоифа</label><select id="${px}fCat" name="cat">${catOptions(t.dir, t.cat)}</select></div>
  <div class="field"><label for="${px}fMer">Дўкон / шахс</label><input id="${px}fMer" name="merchant" type="text" value="${esc(t.merchant)}" placeholder="Масалан: KORZINKA"></div>
  <div class="field"><label for="${px}fTs">Сана ва вақт</label><input id="${px}fTs" name="ts" type="datetime-local" value="${localInput(t.ts)}"></div>
  <div class="field"><label for="${px}fNote">Изоҳ</label><input id="${px}fNote" name="note" type="text" value="${esc(t.note)}"></div>
  ${!isNew ? `<label class="chk"><input type="checkbox" name="rule"> Шу дўкондаги барча операцияларга доим шу тоифа</label>` : ''}
  ${t.raw ? `<details class="raw"><summary>Асл хабар матни</summary><pre>${esc(t.raw)}</pre></details>` : ''}
  <div class="row"><button class="btn primary" type="submit">Сақлаш</button>${!isNew ? '<button class="btn danger" type="button" data-delete>Ўчириш</button>' : ''}</div>
  <div class="confirm hide" data-confirm><span class="muted" style="flex-basis:100%">Операция ўчирилсинми?</span><button class="btn primary sm" type="button" data-yes>Ҳа, ўчириш</button><button class="btn line sm" type="button" data-no>Йўқ</button></div>`;
}
function bindForm(form, t, onSave, onDelete) {
  const px = form.id; form.innerHTML = txForm(t, !onDelete, px);
  let dir = t.dir;
  $$('.dirs button', form).forEach(b => b.onclick = () => {
    dir = b.dataset.d; $$('.dirs button', form).forEach(x => x.setAttribute('aria-pressed', x === b));
    $('[name=cat]', form).innerHTML = catOptions(dir, dir === t.dir ? t.cat : (dir === 'out' ? 'boshqa' : 'boshqa_in'));
  });
  form.onsubmit = e => {
    e.preventDefault();
    const fd = new FormData(form), amount = parseFloat(String(fd.get('amount')).replace(',', '.'));
    if (!(amount > 0)) { $('[name=amount]', form).focus(); return; }
    const ts = fd.get('ts') ? new Date(fd.get('ts')).getTime() : Date.now();
    onSave({ dir, amount, cur: fd.get('cur'), cat: fd.get('cat'), merchant: String(fd.get('merchant') || '').trim(), note: String(fd.get('note') || '').trim(), ts: isNaN(ts) ? Date.now() : ts, rule: fd.get('rule') === 'on' });
  };
  if (onDelete) {
    $('[data-delete]', form).onclick = () => $('[data-confirm]', form).classList.remove('hide');
    $('[data-no]', form).onclick = () => $('[data-confirm]', form).classList.add('hide');
    $('[data-yes]', form).onclick = onDelete;
  }
}

function openAdd(tab, text) {
  setTab(tab || 'sms');
  $('#smsText').value = text || '';
  $('#pv').innerHTML = '';
  bindForm($('#tMan'), { dir: 'out', amount: '', cur: 'UZS', cat: 'oziq', merchant: '', note: '', ts: Date.now() }, async v => {
    const fresh = await addTxs([{ ...v, src: 'manual' }], 'manual');
    closeSheets(); focusAdded(fresh); toast('Сақланди', 'Бекор қилиш', undoLast);
  });
  openSheet('#addSheet');
  if (text) parsePreview();
}
function setTab(t) {
  $$('.tabs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.t === t));
  $('#tSms').classList.toggle('hide', t !== 'sms'); $('#tMan').classList.toggle('hide', t !== 'man');
}
$$('.tabs button').forEach(b => b.onclick = () => setTab(b.dataset.t));

let preview = [];
function parsePreview() {
  const text = $('#smsText').value;
  preview = P.parseMany(text, { rules: S.set.rules });
  const known = new Set(S.txs.map(t => t.hash));
  if (!preview.length) { $('#pv').innerHTML = `<p class="muted">Хабардан сумма топилмади. Матнда сумма ва валюта (UZS, сўм, USD) борлигини текширинг ёки «Қўлда» бўлимидан қўшинг.</p>`; return; }
  $('#pv').innerHTML = `<div class="pv">${preview.map((t, i) => {
    const dup = known.has(t.hash);
    return `<div class="pvi"><input type="checkbox" data-i="${i}" ${dup ? '' : 'checked'} aria-label="Танлаш"><div><div class="h"><span>${esc(t.merchant || catOf(t.cat).n)}</span><span class="num ${t.dir === 'out' ? 'o' : 'i'}">${esc(fmt(t.dir === 'out' ? -t.amount : t.amount, t.cur, true))}</span></div><div class="muted">${esc(dayTitle(t.ts))}, ${hm(t.ts)}${t.card ? ' · *' + esc(t.card) : ''}${t.kind === 'p2p' ? ' · P2P' : ''}</div></div><select data-ci="${i}" aria-label="Тоифа">${catOptions(t.dir, t.cat)}</select>${dup ? '<div class="dup">Аввал қўшилган</div>' : ''}</div>`;
  }).join('')}</div><button class="btn primary" id="pvSave" style="width:100%">Танланганларни сақлаш</button>`;
  $$('#pv select').forEach(s => s.onchange = () => preview[+s.dataset.ci].cat = s.value);
  $('#pvSave').onclick = async () => {
    const pick = $$('#pv input[type=checkbox]').filter(c => c.checked).map(c => preview[+c.dataset.i]);
    if (!pick.length) { toast('Ҳеч нарса танланмаган'); return; }
    const known2 = new Set(S.txs.map(t => t.hash));
    const items = pick.map(t => known2.has(t.hash) ? { ...t, hash: t.hash + '_' + uid() } : t);
    const fresh = await addTxs(items, 'sms');
    closeSheets(); focusAdded(fresh);
    toast(`${fresh.length} та операция қўшилди`, 'Бекор қилиш', undoLast);
  };
}
$('#parseBtn').onclick = parsePreview;
$('#pasteBtn').onclick = async () => {
  try {
    const t = N ? N.clipboard() : await navigator.clipboard.readText();
    if (!t) { toast('Буфер бўш'); return; }
    $('#smsText').value = t; parsePreview();
  } catch (e) { toast('Буферга рухсат берилмади — матнни узоқ босиб қўйинг'); $('#smsText').focus(); }
};

function openEdit(id) {
  const t = S.txs.find(x => x.id === id); if (!t) return;
  bindForm($('#editForm'), t, async v => {
    const oldCat = t.cat;
    Object.assign(t, { dir: v.dir, amount: v.amount, cur: v.cur, cat: v.cat, merchant: v.merchant, note: v.note, ts: v.ts, edited: true });
    await DB.put(t);
    let extra = 0;
    if (v.rule && t.merchant) {
      const key = t.merchant.toLowerCase();
      S.set.rules[key] = v.cat; await saveSet();
      for (const x of S.txs) if (x !== t && x.dir === t.dir && x.merchant && x.merchant.toLowerCase().includes(key) && x.cat !== v.cat) { x.cat = v.cat; await DB.put(x); extra++; }
    }
    closeSheets(); render();
    toast(extra ? `Сақланди, яна ${extra} та операция янгиланди` : (oldCat !== v.cat ? 'Тоифа ўзгартирилди' : 'Сақланди'));
  }, async () => {
    await DB.del(t.id); S.txs = S.txs.filter(x => x.id !== t.id);
    closeSheets(); render();
    toast('Ўчирилди', 'Қайтариш', async () => { await DB.put(t); S.txs.push(t); render(); });
  });
  openSheet('#editSheet');
}

/* ---------- Эски версияда нотўғри аниқланган йўналишларни асл хабар матнидан қайта ҳисоблаш ---------- */
async function migrate() {
  if ((S.set.migr || 0) >= 2) return;
  const changed = [];
  for (const t of S.txs) {
    if (!t.raw || t.edited || t.src === 'demo' || t.src === 'manual') continue;
    const r = P.parseOne(t.raw, { rules: S.set.rules, now: new Date(t.ts) });
    if (r && r.dir !== t.dir) { t.dir = r.dir; t.cat = r.cat; changed.push(t); }
  }
  if (changed.length) await DB.putMany(changed);
  S.set.migr = 2; await saveSet();
}

/* ---------- Android: фонда тўпланган хабарларни қабул қилиш ---------- */
let polling = false;
async function nativePoll() {
  if (!N || !S.unlocked || polling) return;
  polling = true;
  try {
    let items = [];
    try { items = JSON.parse(N.peek() || '[]'); } catch (e) { items = []; }
    if (!Array.isArray(items) || !items.length) return;
    const parsed = [], unparsed = [];
    let shared = false;
    for (const it of items) {
      const txt = String(it && it.text || '');
      const r = P.parseMany(txt, { rules: S.set.rules, now: new Date(+it.ts || Date.now()) });
      if (it.src === 'share') shared = true;
      if (r.length) r.forEach(x => { x.src = it.src === 'telegram' ? 'telegram' : 'sms'; parsed.push(x); });
      else if (it.src === 'share') unparsed.push(txt);
    }
    const fresh = parsed.length ? await addTxs(parsed) : [];
    N.ack(items.length);
    if (fresh.length) {
      if (shared) focusAdded(fresh); else render();
      const t = fresh[0];
      toast(fresh.length === 1 ? `${t.dir === 'out' ? '−' : '+'}${fmt(t.amount, t.cur)} · ${catOf(t.cat).n}` : `${fresh.length} та янги операция қўшилди`, 'Бекор қилиш', undoLast);
    } else if (shared && parsed.length) toast('Бу хабар аввал қўшилган');
    if (unparsed.length) openAdd('sms', unparsed.join('\n\n'));
  } finally { polling = false; }
}
window.hamyonNativePoll = nativePoll;
window.hamyonNativeResume = () => setTimeout(() => { if (S.unlocked && S.view === 'set') renderSet(); nativePoll(); }, 250);
window.hamyonNativeChanged = () => { if (S.unlocked && S.view === 'set') renderSet(); };
window.hamyonBack = () => {
  if (!$('#lock').classList.contains('hide')) return false;
  if (!$('#scrim').classList.contains('hide')) { closeSheets(); return true; }
  if (S.view !== 'dash') { S.view = 'dash'; render(); return true; }
  return false;
};

/* ---------- Навигация ва ҳодисалар ---------- */
$$('.seg button').forEach(b => b.onclick = () => { S.period = b.dataset.p; S.anchor = new Date(); render(); });
$('#prev').onclick = () => { S.anchor = shiftAnchor(S.period, S.anchor, -1); render(); };
$('#next').onclick = () => { S.anchor = shiftAnchor(S.period, S.anchor, 1); render(); };
$$('.curs .chip').forEach(b => b.onclick = () => { S.cur = b.dataset.c; render(); });
$$('.bnav button[data-v]').forEach(b => b.onclick = () => { S.view = b.dataset.v; render(); window.scrollTo(0, 0); });
document.addEventListener('click', e => {
  const add = e.target.closest('[data-open-add]'); if (add) { openAdd('sms'); return; }
  const c = e.target.closest('button[data-cat]'); if (c) { S.fcat = c.dataset.cat; S.fdir = 'all'; S.view = 'ops'; render(); window.scrollTo(0, 0); return; }
  const tx = e.target.closest('button.tx'); if (tx) { openEdit(tx.dataset.id); return; }
  const ins = e.target.closest('[data-install]'); if (ins && deferredInstall) { deferredInstall.prompt(); deferredInstall = null; render(); return; }
  const nb = e.target.closest('button[data-n]');
  if (nb && N) {
    const k = nb.dataset.n;
    if (k === 'notif') N.openNotificationAccess();
    else if (k === 'sms') N.requestSms();
    else if (k === 'app') N.openAppSettings();
    else if (k === 'import') {
      const n = N.importInbox(90);
      if (n < 0) toast('Аввал SMS учун рухсат беринг');
      else { toast(n ? `${n} та банк SMS'и топилди, қўшилмоқда…` : 'Янги банк SMS топилмади'); nativePoll(); }
    }
    return;
  }
  const rl = e.target.closest('button[data-rule]'); if (rl) { delete S.set.rules[rl.dataset.rule]; saveSet(); render(); }
});
$$('#fdir .chip[data-f]').forEach(b => b.onclick = () => { S.fdir = b.dataset.f; render(); });
$('#fcat').onclick = () => { S.fcat = ''; render(); };
$('#q').oninput = e => { S.q = e.target.value; renderOps(); };
$('#rate').onchange = e => { const v = parseFloat(e.target.value); S.set.rate = v > 0 ? v : 0; saveSet(); };
$('#lockMin').onchange = e => { S.set.lockMin = +e.target.value; saveSet(); };

/* Намуна маълумот */
$('#demoBtn').onclick = async () => {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const M = [['KORZINKA', 'oziq', 25e3, 260e3], ['MAKRO', 'oziq', 30e3, 180e3], ['EVOS', 'kafe', 30e3, 90e3], ['MAX WAY', 'kafe', 25e3, 75e3], ['YANDEX GO', 'transport', 12e3, 60e3], ['METAN AGNKS', 'yoqilgi', 30e3, 70e3], ['APTEKA 999', 'soglik', 15e3, 140e3], ['BEELINE', 'aloqa', 50e3, 50e3], ['UZUM MARKET', 'kiyim', 90e3, 600e3]];
  const out = [], now = Date.now();
  for (let d = 0; d < 40; d++) {
    const day = new Date(now - d * 864e5);
    const n = 1 + Math.floor(rnd() * 3);
    for (let k = 0; k < n; k++) {
      const m = M[Math.floor(rnd() * M.length)];
      const ts = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 8 + Math.floor(rnd() * 13), Math.floor(rnd() * 60)).getTime();
      if (ts > now) continue;
      out.push({ ts, amount: Math.round((m[2] + rnd() * (m[3] - m[2])) / 500) * 500, cur: 'UZS', dir: 'out', cat: m[1], merchant: m[0], card: '4417' });
    }
    if (d % 9 === 3) out.push({ ts: day.getTime() - 3600e3, amount: Math.round(100 + rnd() * 900) * 1000, cur: 'UZS', dir: 'out', cat: 'p2p', merchant: 'Карта *1122', card: '4417' });
    if (d % 13 === 5) out.push({ ts: day.getTime() - 7200e3, amount: Math.round(50 + rnd() * 400) * 1000, cur: 'UZS', dir: 'in', cat: 'p2pin', merchant: 'ALISHER K.', card: '4417' });
  }
  [0, 1].forEach(k => { const d = new Date(); d.setMonth(d.getMonth() - k, 1); d.setHours(9, 0, 0, 0); if (d.getTime() <= now) out.push({ ts: d.getTime(), amount: 9500000, cur: 'UZS', dir: 'in', cat: 'maosh', merchant: 'Иш ҳақи', card: '4417' }); });
  [3, 18, 33].forEach(k => out.push({ ts: now - k * 864e5, amount: 15.49, cur: 'USD', dir: 'out', cat: 'kongil', merchant: 'NETFLIX.COM', card: '5566' }));
  out.push({ ts: now - 6 * 864e5, amount: 42.8, cur: 'USD', dir: 'out', cat: 'kiyim', merchant: 'ALIEXPRESS', card: '5566' });
  out.push({ ts: now - 11 * 864e5, amount: 300, cur: 'USD', dir: 'in', cat: 'p2pin', merchant: 'Карта *3344', card: '5566' });
  out.push({ ts: now - 20 * 864e5, amount: 480000, cur: 'UZS', dir: 'out', cat: 'kommunal', merchant: 'HUDUDGAZ', card: '4417' });
  await addTxs(out.map(t => ({ ...t, hash: 'demo' + uid() })), 'demo');
  S.lastAdded = []; render(); toast('Намуна маълумот юкланди. Созламаларда ўчириш мумкин.');
};
$('#demoDel').onclick = async () => {
  const ids = S.txs.filter(t => t.src === 'demo').map(t => t.id);
  for (const id of ids) await DB.del(id);
  S.txs = S.txs.filter(t => t.src !== 'demo'); render(); toast('Намуна маълумот ўчирилди');
};

/* Захира */
$('#backup').onclick = () => {
  const data = JSON.stringify({ app: 'hamyon', v: 1, at: new Date().toISOString(), txs: S.txs, rules: S.set.rules, rate: S.set.rate });
  if (N) { try { N.saveFile('hamyon-zaxira-' + dayKey(Date.now()) + '.json', data); } catch (e) { toast('Сақлаб бўлмади'); } return; }
  try {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
    a.download = 'hamyon-zaxira-' + dayKey(Date.now()) + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast('Захира файли юклаб олинди');
  } catch (e) { toast('Юклаб олиб бўлмади'); }
};
$('#restore').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const d = JSON.parse(await f.text());
    if (!d || !Array.isArray(d.txs)) throw 0;
    const have = new Set(S.txs.map(t => t.id));
    const add = d.txs.filter(t => t && t.id && !have.has(t.id) && t.amount > 0 && (t.cur === 'UZS' || t.cur === 'USD') && (t.dir === 'in' || t.dir === 'out'));
    await DB.putMany(add); S.txs.push(...add);
    if (d.rules && typeof d.rules === 'object') { Object.assign(S.set.rules, d.rules); }
    if (d.rate > 0 && !S.set.rate) S.set.rate = d.rate;
    await saveSet(); render(); toast(`${add.length} та операция тикланди`);
  } catch (err) { toast('Файлни ўқиб бўлмади'); }
  e.target.value = '';
};
$('#wipe').onclick = () => $('#wipeConfirm').classList.remove('hide');
$('#wipeNo').onclick = () => $('#wipeConfirm').classList.add('hide');
$('#wipeYes').onclick = async () => { await DB.clear(); S.txs = []; $('#wipeConfirm').classList.add('hide'); render(); toast('Барча операциялар ўчирилди'); };

/* ---------- Ўрнатиш ---------- */
let deferredInstall = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; if (S.unlocked) render(); });

/* ---------- Қулф: PIN ва биометрия ---------- */
let bioAvail = false;
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
async function sha(s) {
  try { const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return b64(h); }
  catch (e) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return 'x' + h; }
}
async function bioRegister() {
  if (N) {
    if (!N.canBio()) throw new Error('no-bio');
    S.set.bio = { native: true };
    if (!(await bioCheck())) { delete S.set.bio; throw new Error('cancel'); }
    await saveSet(); return;
  }
  const cred = await navigator.credentials.create({ publicKey: {
    challenge: crypto.getRandomValues(new Uint8Array(32)), rp: { name: 'Ҳамён' },
    user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'hamyon', displayName: 'Ҳамён' },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
    authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
    timeout: 60000, attestation: 'none' } });
  S.set.bio = { id: b64(cred.rawId) }; await saveSet();
}
async function bioCheck() {
  if (!S.set.bio) return false;
  if (N) return new Promise(res => { window.__hamyonBio = ok => { window.__hamyonBio = null; res(!!ok); }; try { N.bio(); } catch (e) { res(false); } });
  try {
    await navigator.credentials.get({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)), allowCredentials: [{ type: 'public-key', id: unb64(S.set.bio.id), transports: ['internal'] }], userVerification: 'required', timeout: 60000 } });
    return true;
  } catch (e) { return false; }
}

async function bioUnlock(auto) {
  if (!S.set.bio || S.unlocked) return;
  if (await bioCheck()) unlock();
  else if (!auto) lockMsg('Биометрия тасдиқланмади. PIN-кодни киритинг', true);
}
let pin = '', mode = 'unlock', firstPin = '', fails = 0, waitUntil = 0;
function lockMsg(t, err) { const m = $('#lockMsg'); m.textContent = t; m.classList.toggle('err', !!err); }
function dots() { $$('#dots i').forEach((d, i) => d.classList.toggle('on', i < pin.length)); }
function shake() { const d = $('#dots'); d.classList.remove('shake'); void d.offsetWidth; d.classList.add('shake'); }
function showLock(m) {
  mode = m; pin = ''; dots(); S.unlocked = false;
  $('#lock').classList.remove('hide'); $('#bioAsk').classList.add('hide'); $('#pad').classList.remove('hide'); $('#dots').classList.remove('hide');
  closeSheets();
  $('#bioBtn').style.visibility = (m === 'unlock' && S.set.bio) ? 'visible' : 'hidden';
  if (m === 'setup') lockMsg('Иловани ҳимоялаш учун 4 рақамли PIN-код ўйлаб топинг');
  else if (m === 'change') lockMsg('Янги PIN-кодни киритинг');
  else lockMsg('PIN-кодни киритинг');
}
async function unlock() {
  S.unlocked = true; fails = 0;
  $('#lock').classList.add('hide'); $('#app').classList.remove('hide');
  render();
  nativePoll();
  if (S.pending) {
    const t = S.pending; S.pending = null;
    const ok = await ingestText(t, true);
    if (!ok) openAdd('sms', t);
  }
}
async function onPinDone() {
  if (mode === 'unlock') {
    if (await sha(S.set.salt + pin) === S.set.pinHash) { unlock(); return; }
    fails++; pin = ''; dots(); shake();
    if (fails >= 5) { waitUntil = Date.now() + 30000; fails = 0; lockMsg('Кўп марта хато. 30 сониядан сўнг уриниб кўринг', true); }
    else lockMsg('PIN нотўғри. Яна уриниб кўринг', true);
    return;
  }
  if (!firstPin) { firstPin = pin; pin = ''; dots(); lockMsg('PIN-кодни яна бир марта киритинг'); return; }
  if (pin !== firstPin) { firstPin = ''; pin = ''; dots(); shake(); lockMsg('PIN-кодлар мос келмади. Қайтадан бошланг', true); return; }
  S.set.salt = b64(crypto.getRandomValues(new Uint8Array(16)));
  S.set.pinHash = await sha(S.set.salt + pin); firstPin = ''; pin = '';
  await saveSet();
  if (mode === 'change') { toast('PIN-код алмаштирилди'); unlock(); return; }
  if (bioAvail) { $('#pad').classList.add('hide'); $('#dots').classList.add('hide'); $('#bioAsk').classList.remove('hide'); lockMsg('Иловани бармоқ изи ёки юз билан очишни хоҳлайсизми?'); }
  else unlock();
}
$('#pad').onclick = async e => {
  const b = e.target.closest('button'); if (!b) return;
  const k = b.dataset.k;
  if (Date.now() < waitUntil) { lockMsg('Кутинг: ' + Math.ceil((waitUntil - Date.now()) / 1000) + ' сония', true); return; }
  if (k === 'del') { pin = pin.slice(0, -1); dots(); return; }
  if (k === 'bio') { bioUnlock(false); return; }
  if (pin.length >= 4) return;
  pin += k; dots();
  if (pin.length === 4) setTimeout(onPinDone, 120);
};
document.addEventListener('keydown', e => {
  if ($('#lock').classList.contains('hide') || $('#pad').classList.contains('hide')) return;
  if (/^\d$/.test(e.key)) $(`#pad [data-k="${e.key}"]`).click();
  else if (e.key === 'Backspace') $('#pad [data-k="del"]').click();
});
$('#bioYes').onclick = async () => { try { await bioRegister(); toast('Биометрия ёқилди'); } catch (e) { toast('Биометрияни ёқиб бўлмади'); } unlock(); };
$('#bioNo').onclick = () => unlock();
$('#lockNow').onclick = () => { showLock('unlock'); $('#app').classList.add('hide'); };
$('#pinChange').onclick = () => { firstPin = ''; showLock('change'); $('#app').classList.add('hide'); };
$('#bioToggle').onclick = async () => {
  if (S.set.bio) { delete S.set.bio; await saveSet(); toast('Биометрия ўчирилди'); render(); return; }
  try { await bioRegister(); toast('Биометрия ёқилди'); } catch (e) { toast('Биометрияни ёқиб бўлмади'); }
  render();
};
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { S.hiddenAt = Date.now(); return; }
  if (S.unlocked && S.set.pinHash && Date.now() - S.hiddenAt >= (S.set.lockMin || 0) * 60000) { showLock('unlock'); $('#app').classList.add('hide'); bioUnlock(true); }
});

/* ---------- Ишга тушириш ---------- */
(async () => {
  await DB.open();
  const st = await DB.get('settings').catch(() => null);
  if (st) S.set = Object.assign(S.set, st);
  S.set.rules = S.set.rules || {};
  S.txs = await DB.all().catch(() => []);
  try { await migrate(); } catch (e) {}
  try { bioAvail = N ? !!N.canBio() : !!(window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); } catch (e) { bioAvail = false; }
  if (S.set.bio && (N ? !S.set.bio.native : !S.set.bio.id)) delete S.set.bio;
  // «Улашиш» орқали келган матн
  const qp = new URLSearchParams(location.search);
  const shared = [qp.get('title'), qp.get('text'), qp.get('url')].filter(Boolean).join('\n').trim();
  if (shared) { S.pending = shared; try { history.replaceState(null, '', location.pathname); } catch (e) {} }
  if (!S.set.pinHash) showLock('setup');
  else { showLock('unlock'); if (S.set.bio) setTimeout(() => bioUnlock(true), 300); }
  if (N) setInterval(() => { if (!document.hidden) nativePoll(); }, 5000);
  try { if (!N && 'serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {}); } catch (e) {}
})();
}
