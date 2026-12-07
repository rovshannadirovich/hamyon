/* Ҳамён — асосий мантиқ: сақлаш, қулф (PIN + биометрия), дашборд, операциялар, SMS қабул қилиш */
{
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const P = window.HamyonParser;
const N = window.HamyonNative || null; // Android иловаси ичида ишлаганда
const H = window.H = {}; // модуллар (режа, ҳисобот, қоидалар, импорт) учун умумий интерфейс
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
  txs: [], set: { rate: 12000, lockMin: 1, rules: {}, rules2: [], budgets: [], recurring: [], goals: [], debts: [], cardNames: {} },
  period: 'month', anchor: new Date(), cur: 'UZS', view: 'dash',
  fdir: 'all', fcat: '', q: '', flt: { card: '', tag: '', min: '', max: '' }, sel: null,
  unlocked: false, hiddenAt: 0, pending: null, lastAdded: []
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
// Бўлинган операция: асосий тоифа + қисмлар
function parts(t) {
  if (!t.splits || !t.splits.length) return [{ cat: t.cat, amount: t.amount }];
  const sp = t.splits.filter(x => x && x.amount > 0);
  const rest = Math.round((t.amount - sp.reduce((a, x) => a + x.amount, 0)) * 100) / 100;
  return (rest > 0 ? [{ cat: t.cat, amount: rest }] : []).concat(sp.map(x => ({ cat: x.cat, amount: x.amount })));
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
  [0.5, 1].forEach(f => { const y = pt + (H - pt - pb) * (1 - f); g += `<line x1="0" x2="${W}" y1="${y}" y2="${y}" stroke="var(--hl)" stroke-dasharray="2 4"/><text x="${W}" y="${y - 5}" text-anchor="end" fill="rgba(241,237,232,.6)" font-size="11">${esc(short(max * f, S.cur))}</text>`; });
  const nowIdx = (() => { const r = range(S.period, S.anchor), t = Date.now(); if (t < r.s || t >= r.e) return -1; const d = new Date(t); return S.period === 'day' ? d.getHours() : S.period === 'week' ? (d.getDay() + 6) % 7 : d.getDate() - 1; })();
  for (let k = 0; k < b.n; k++) {
    const cx = step * k + step / 2;
    const ho = (H - pt - pb) * b.o[k] / max, hi = (H - pt - pb) * b.i[k] / max;
    if (b.o[k] > 0) g += `<rect x="${cx - bw - gap / 2}" y="${H - pb - ho}" width="${bw}" height="${Math.max(ho, 1.5)}" rx="${Math.min(3, bw / 2)}" fill="var(--ho)"><title>${esc(fmt(b.o[k], S.cur))}</title></rect>`;
    if (b.i[k] > 0) g += `<rect x="${cx + gap / 2}" y="${H - pb - hi}" width="${bw}" height="${Math.max(hi, 1.5)}" rx="${Math.min(3, bw / 2)}" fill="var(--hi)"><title>${esc(fmt(b.i[k], S.cur))}</title></rect>`;
    const L = W < 360 && S.period === 'month' ? ((k === 0 || (k + 1) % 10 === 0) ? String(k + 1) : '') : b.label(k);
    if (L) g += `<text x="${cx}" y="${H - 5}" text-anchor="middle" fill="${k === nowIdx ? '#f1ede8' : 'rgba(241,237,232,.6)'}" font-size="11" font-weight="${k === nowIdx ? 700 : 400}">${esc(L)}</text>`;
  }
  g += `<line x1="0" x2="${W}" y1="${H - pb}" y2="${H - pb}" stroke="var(--hl)"/>`;
  svg.innerHTML = g;
}
const ro = new ResizeObserver(drawTrend);
ro.observe($('#trendFig'));

function catRows(list, dir, total) {
  const m = {};
  list.forEach(t => { if (t.cur === S.cur && t.dir === dir) parts(t).forEach(p => m[p.cat] = (m[p.cat] || 0) + p.amount); });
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
  $('#kNet').textContent = fmt(s.n, S.cur, true);
  $('#kNetLbl').textContent = { day: 'Кун сальдоси', week: 'Ҳафта сальдоси', month: 'Ой сальдоси' }[S.period] + ': кирим − чиқим';
  const hero = $('.hero'), active = s.o > 0 || s.i > 0;
  hero.classList.toggle('pos', active && s.n > 0);
  hero.classList.toggle('neg', active && s.n < 0);
  $('#kState').textContent = !active ? '' : s.n > 0 ? '▲ Даромад харажатдан кўп' : s.n < 0 ? '▼ Харажат даромаддан кўп' : 'Кирим ва чиқим тенг';
  const pname = { day: 'кечагига', week: 'ўтган ҳафтага', month: 'ўтган ойга' }[S.period];
  if (ps.o > 0) { const d = (s.o - ps.o) / ps.o * 100; $('#kDelta').innerHTML = `Чиқим ${esc(pname)} нисбатан <b>${d > 0 ? '+' : ''}${Math.round(d)}%</b> (олдин ${esc(fmt(ps.o, S.cur))})`; }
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
  if (H.dashExtra) try { H.dashExtra(list); } catch (e) { console.error(e); }
}

/* ---------- Операциялар рўйхати ---------- */
function renderOps(flashIds) {
  const r = range(S.period, S.anchor), q = S.q.trim().toLowerCase();
  let list = S.txs.filter(t => inRange(t, r));
  if (S.fdir === 'out' || S.fdir === 'in') list = list.filter(t => t.dir === S.fdir);
  if (S.fdir === 'p2p') list = list.filter(t => t.cat === 'p2p' || t.cat === 'p2pin');
  if (S.fcat) list = list.filter(t => parts(t).some(p => p.cat === S.fcat));
  const f = S.flt;
  if (f.card) list = list.filter(t => t.card === f.card);
  if (f.tag) list = list.filter(t => (t.tags || []).includes(f.tag));
  if (f.min !== '' && +f.min >= 0) list = list.filter(t => t.amount >= +f.min);
  if (f.max !== '' && +f.max > 0) list = list.filter(t => t.amount <= +f.max);
  if (q) list = list.filter(t => [t.merchant, catOf(t.cat).n, t.note, t.card, String(t.amount), t.raw, (t.tags || []).map(x => '#' + x).join(' ')].join(' ').toLowerCase().includes(q));
  const nf = ['card', 'tag', 'min', 'max'].filter(k => f[k] !== '').length;
  $('#fltBtn').textContent = nf ? `Филтр · ${nf}` : 'Филтр';
  $('#fltBtn').setAttribute('aria-pressed', nf > 0);
  $('#selBtn').setAttribute('aria-pressed', !!S.sel);
  renderBulk();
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
    html += grp.map((t, i) => { const c = catOf(t.cat); const title = t.merchant || c.n; const picked = S.sel && S.sel.has(t.id); return `<button class="tx${i === grp.length - 1 ? ' last' : ''}${flashIds && flashIds.includes(t.id) ? ' flash' : ''}${picked ? ' picked' : ''}" data-id="${esc(t.id)}"><span class="ic" style="background:${picked ? 'var(--ink)' : c.c}">${picked ? '✓' : esc(title.trim()[0] ? title.trim()[0].toUpperCase() : '·')}</span><span><div class="t">${esc(title)}</div><div class="s">${esc([t.merchant ? c.n : '', t.splits && t.splits.length ? '÷ ' + parts(t).length + ' тоифа' : '', t.card ? '*' + t.card : '', hm(t.ts), (t.tags || []).map(x => '#' + x).join(' '), t.hasAtt ? '📎' : '', t.src === 'demo' ? 'намуна' : t.src === 'telegram' ? 'Telegram' : ''].filter(Boolean).join(' · '))}</div></span><span class="a num ${t.dir === 'in' ? 'i' : 'o'}">${esc(fmt(t.dir === 'out' ? -t.amount : t.amount, t.cur, true))}</span></button>`; }).join('');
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
  const pill = (cls, t) => `<span class="pill ${cls}">${t}</span>`;
  const row = (title, desc, state, btn) => `<div class="srow"><span><b>${title}</b><div class="muted">${desc}</div></span><span class="tog">${state}${btn}</span></div>`;
  const canPause = typeof N.setPaused === 'function';
  card.innerHTML = `<h2>Автоматик йиғиш</h2>
    ${canPause ? row('Йиғиш ҳолати', st.paused ? 'Янги хабарлар ҳозир қабул қилинмайди' : 'Банк хабарлари фонда қабул қилинмоқда', st.paused ? pill('wait', 'Тўхтатилган') : pill('on', 'Ишламоқда'), st.paused ? '<button class="btn sm primary" data-n="resume">Давом эттириш</button>' : '<button class="btn sm line" data-n="pause">Тўхтатиш</button>') : ''}
    ${row('Бильдиришномалар', "SMS ва Telegram'даги HUMO, CardXabar ва банк ботлари", st.notif ? pill('on', 'Ёқилган') : pill('off', 'Ўчиқ'), st.notif ? '<button class="btn sm line" data-n="notif">Ўчириш</button>' : '<button class="btn sm primary" data-n="notif">Ёқиш</button>')}
    ${row('SMS', "Янги банк SMS'ини тўлиқ матни билан олиш", st.sms ? pill('on', 'Ёқилган') : pill('off', 'Ўчиқ'), st.sms ? '<button class="btn sm line" data-n="app">Ўчириш</button>' : '<button class="btn sm primary" data-n="sms">Ёқиш</button>')}
    ${row("Эски SMS'лар", "Охирги 90 кундаги банк SMS'ларини қўшиш", '', '<button class="btn sm line" data-n="import">Импорт</button>')}
    <p class="muted">Бильдиришнома ва SMS рухсатлари Android созламаларида ёқилади ва ўчирилади — тугма керакли ойнани очади. Вақтинча тўхтатиш учун «Тўхтатиш» тугмаси етарли.</p>
    <div class="field" style="margin-top:12px"><label for="senders">Қўшимча жўнатувчилар (вергул билан)</label><input id="senders" type="text" autocomplete="off" placeholder="Масалан: MyBank, 4400" value="${esc(st.senders || '')}"></div>
    <details class="raw"><summary>«Ёқиш» ишламаса</summary><p>Android 13 ва ундан янгиларида: Созламалар → Иловалар → Ҳамён → ⋮ (юқори ўнг бурчак) → «Чекланган созламаларга рухсат бериш». Сўнг қайтиб, «Ёқиш»ни яна босинг.</p><button class="btn sm line" data-n="app">Илова созламаларини очиш</button></details>
    <p class="muted">Telegram'да бот хабари ўқилиши учун бильдиришномада хабар матни кўринадиган бўлсин. Банкка алоқаси йўқ чатлар ва бир марталик кодли SMS'лар ҳисобга олинмайди.</p>`;
  $('#senders').onchange = e => { try { N.setSenders(e.target.value); toast('Сақланди'); } catch (er) {} };
}
function renderSet() {
  renderNative();
  $('#rate').value = S.set.rate || '';
  $('#lockMin').value = String(S.set.lockMin);
  $('#bioToggle').textContent = S.set.bio ? 'Ўчириш' : 'Ёқиш';
  $('#bioToggle').disabled = false;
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
  $('#v-plan').classList.toggle('hide', S.view !== 'plan');
  $('#v-rep').classList.toggle('hide', S.view !== 'rep');
  $('#periodBar').classList.toggle('hide', S.view === 'set');
  if (S.view === 'dash') renderDash();
  if (S.view === 'ops') renderOps(flashIds);
  if (S.view === 'set') { renderSet(); if (H.renderSetExtra) try { H.renderSetExtra(); } catch (e) { console.error(e); } }
  if (S.view === 'plan' && H.renderPlan) try { H.renderPlan(); } catch (e) { console.error(e); }
  if (S.view === 'rep' && H.renderRep) try { H.renderRep(); } catch (e) { console.error(e); }
  pushWidget();
}

/* ---------- Android бош экран виджети ---------- */
let widgetTimer;
function pushWidget() {
  if (!N || typeof N.setWidget !== 'function') return;
  clearTimeout(widgetTimer);
  widgetTimer = setTimeout(() => {
    try {
      const now = Date.now(), d = range('day', now), m = range('month', now);
      const today = sums(S.txs.filter(t => inRange(t, d)), 'UZS'), month = sums(S.txs.filter(t => inRange(t, m)), 'UZS');
      const w = { today: fmt(today.o, 'UZS'), month: fmt(month.o, 'UZS'), monthIn: fmt(month.i, 'UZS'), budget: H.widgetBudget ? H.widgetBudget() : '' };
      N.setWidget(JSON.stringify(w));
    } catch (e) {}
  }, 400);
}

/* ---------- Кўп танлаш ---------- */
function renderBulk() {
  const bar = $('#bulkBar');
  bar.classList.toggle('hide', !S.sel || S.view !== 'ops');
  if (S.sel) $('#bulkN').textContent = `${S.sel.size} та танланди`;
}
async function bulkApply(cat, tag, del) {
  const ids = S.sel ? [...S.sel] : [];
  if (!ids.length) { toast('Ҳеч нарса танланмаган'); return; }
  if (del) {
    for (const id of ids) { await DB.del(id); try { await DB.set('att:' + id, null); } catch (e) {} }
    S.txs = S.txs.filter(t => !S.sel.has(t.id));
  } else {
    const ch = [];
    for (const t of S.txs) {
      if (!S.sel.has(t.id)) continue;
      if (cat && CAT[cat] && CAT[cat].dir === t.dir) { t.cat = cat; t.edited = true; }
      if (tag) { t.tags = [...new Set([...(t.tags || []), tag])]; }
      ch.push(t);
    }
    await DB.putMany(ch);
  }
  const n = ids.length; S.sel = null; closeSheets(); render();
  toast(del ? `${n} та операция ўчирилди` : `${n} та операция янгиланди`);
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
  let list = arr.filter(t => !t.hash || !known.has(t.hash));
  // Фойдаланувчи қоидалари (автоматик ва импорт қилинган операцияларга)
  if (H.applyRules) list = list.map(t => (['manual', 'demo'].includes(t.src || src) ? t : H.applyRules({ ...t }))).filter(Boolean);
  const fresh = list.map(t => {
    const o = { id: uid(), ts: t.ts, amount: t.amount, cur: t.cur, dir: t.dir, cat: t.cat, merchant: t.merchant || '', card: t.card || '', note: t.note || '', src: t.src || src || 'sms', raw: t.raw || '', hash: t.hash || '' };
    if (t.tags && t.tags.length) o.tags = t.tags;
    if (t.splits && t.splits.length) o.splits = t.splits;
    if (t.bal != null && isFinite(t.bal)) { o.bal = t.bal; o.balCur = t.balCur || t.cur; }
    return o;
  });
  if (!fresh.length) return [];
  await DB.putMany(fresh);
  S.txs.push(...fresh);
  S.lastAdded = fresh.map(t => t.id);
  if (H.afterAdd) setTimeout(() => { try { H.afterAdd(fresh); } catch (e) {} }, 3300);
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
  <div class="field"><label for="${px}fTags">Теглар (вергул билан)</label><input id="${px}fTags" name="tags" type="text" autocomplete="off" value="${esc((t.tags || []).join(', '))}" placeholder="Масалан: оила, сафар"></div>
  <details class="split"${t.splits && t.splits.length ? ' open' : ''}><summary>Бир нечта тоифага бўлиш</summary><div data-splits></div><div class="muted" data-splitinfo></div><button type="button" class="btn sm line" data-addsplit>+ Қисм қўшиш</button></details>
  <div class="field"><span class="lbl">Чек ёки ҳужжат расми</span><div class="att" data-att></div><label class="btn sm line upl">Расм бириктириш<input type="file" accept="image/*" data-attin class="hide"></label></div>
  ${!isNew ? `<label class="chk"><input type="checkbox" name="rule"> Шу дўкондаги барча операцияларга доим шу тоифа</label>` : ''}
  ${t.raw ? `<details class="raw"><summary>Асл хабар матни</summary><pre>${esc(t.raw)}</pre></details>` : ''}
  <div class="row"><button class="btn primary" type="submit">Сақлаш</button>${!isNew ? '<button class="btn danger" type="button" data-delete>Ўчириш</button>' : ''}</div>
  <div class="confirm hide" data-confirm><span class="muted" style="flex-basis:100%">Операция ўчирилсинми?</span><button class="btn primary sm" type="button" data-yes>Ҳа, ўчириш</button><button class="btn line sm" type="button" data-no>Йўқ</button></div>`;
}
function bindForm(form, t, onSave, onDelete) {
  const px = form.id; form.innerHTML = txForm(t, !onDelete, px);
  let dir = t.dir;
  let att = undefined; // undefined — ўзгармади, null — ўчирилди, string — янги расм
  const splitBox = $('[data-splits]', form);
  const splitRow = (c, a) => `<div class="sprow"><select aria-label="Қисм тоифаси">${catOptions(dir, c)}</select><input type="number" inputmode="decimal" step="0.01" min="0" placeholder="Сумма" value="${a || ''}" aria-label="Қисм суммаси"><button type="button" class="x" aria-label="Қисмни ўчириш">×</button></div>`;
  const splitInfo = () => {
    const total = parseFloat(String($('[name=amount]', form).value).replace(',', '.')) || 0;
    const used = $$('.sprow input', form).reduce((a, i) => a + (parseFloat(i.value) || 0), 0);
    const rest = Math.round((total - used) * 100) / 100;
    $('[data-splitinfo]', form).textContent = $$('.sprow', form).length ? (rest >= 0 ? `Асосий тоифага қолади: ${fmt(rest, $('[name=cur]', form).value)}` : 'Қисмлар йиғиндиси суммадан кўп') : '';
  };
  splitBox.innerHTML = (t.splits || []).map(x => splitRow(x.cat, x.amount)).join('');
  $('[data-addsplit]', form).onclick = () => { splitBox.insertAdjacentHTML('beforeend', splitRow(dir === 'out' ? 'boshqa' : 'boshqa_in', '')); splitInfo(); };
  splitBox.onclick = e => { const x = e.target.closest('.x'); if (x) { x.parentElement.remove(); splitInfo(); } };
  form.oninput = splitInfo; splitInfo();
  const attBox = $('[data-att]', form);
  const showAtt = src => { attBox.innerHTML = src ? `<img src="${src}" alt="Бириктирилган расм" data-view><button type="button" class="btn sm danger" data-attdel>Расмни ўчириш</button>` : ''; };
  if (t.id && t.hasAtt) DB.get('att:' + t.id).then(src => { if (att === undefined && src) showAtt(src); }).catch(() => {});
  $('[data-attin]', form).onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { att = await shrinkImage(f); showAtt(att); } catch (er) { toast('Расмни ўқиб бўлмади'); }
    e.target.value = '';
  };
  attBox.onclick = e => {
    if (e.target.closest('[data-attdel]')) { att = null; showAtt(''); return; }
    const im = e.target.closest('img[data-view]'); if (im) { $('#viewerImg').src = im.src; $('#viewer').classList.remove('hide'); }
  };
  $$('.dirs button', form).forEach(b => b.onclick = () => {
    dir = b.dataset.d; $$('.dirs button', form).forEach(x => x.setAttribute('aria-pressed', x === b));
    $('[name=cat]', form).innerHTML = catOptions(dir, dir === t.dir ? t.cat : (dir === 'out' ? 'boshqa' : 'boshqa_in'));
    $$('.sprow select', form).forEach(s => s.innerHTML = catOptions(dir, dir === 'out' ? 'boshqa' : 'boshqa_in'));
  });
  form.onsubmit = e => {
    e.preventDefault();
    const fd = new FormData(form), amount = parseFloat(String(fd.get('amount')).replace(',', '.'));
    if (!(amount > 0)) { $('[name=amount]', form).focus(); return; }
    const ts = fd.get('ts') ? new Date(fd.get('ts')).getTime() : Date.now();
    const splits = $$('.sprow', form).map(r => ({ cat: $('select', r).value, amount: Math.round((parseFloat($('input', r).value) || 0) * 100) / 100 })).filter(x => x.amount > 0);
    if (splits.reduce((a, x) => a + x.amount, 0) > amount + 0.001) { toast('Қисмлар йиғиндиси умумий суммадан ошмаслиги керак'); return; }
    const tags = String(fd.get('tags') || '').split(/[,;#]/).map(x => x.trim().toLowerCase()).filter(Boolean);
    onSave({ dir, amount, cur: fd.get('cur'), cat: fd.get('cat'), merchant: String(fd.get('merchant') || '').trim(), note: String(fd.get('note') || '').trim(), ts: isNaN(ts) ? Date.now() : ts, rule: fd.get('rule') === 'on', tags: [...new Set(tags)], splits, att });
  };
  if (onDelete) {
    $('[data-delete]', form).onclick = () => $('[data-confirm]', form).classList.remove('hide');
    $('[data-no]', form).onclick = () => $('[data-confirm]', form).classList.add('hide');
    $('[data-yes]', form).onclick = onDelete;
  }
}

function shrinkImage(file) {
  return new Promise((res, rej) => {
    const rd = new FileReader();
    rd.onerror = rej;
    rd.onload = () => {
      const im = new Image();
      im.onerror = rej;
      im.onload = () => {
        const k = Math.min(1, 1280 / Math.max(im.width, im.height));
        const c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        res(c.toDataURL('image/jpeg', 0.72));
      };
      im.src = rd.result;
    };
    rd.readAsDataURL(file);
  });
}
async function saveAtt(t, att) {
  if (att === undefined) return;
  if (att) { await DB.set('att:' + t.id, att); t.hasAtt = true; }
  else { try { await DB.set('att:' + t.id, null); } catch (e) {} delete t.hasAtt; }
  await DB.put(t);
}
function openAdd(tab, text) {
  setTab(tab || 'sms');
  $('#smsText').value = text || '';
  $('#pv').innerHTML = '';
  bindForm($('#tMan'), { dir: 'out', amount: '', cur: 'UZS', cat: 'oziq', merchant: '', note: '', ts: Date.now() }, async v => {
    const fresh = await addTxs([{ ...v, src: 'manual' }], 'manual');
    if (fresh[0]) await saveAtt(fresh[0], v.att);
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
    if (v.tags.length) t.tags = v.tags; else delete t.tags;
    if (v.splits.length) t.splits = v.splits; else delete t.splits;
    await DB.put(t);
    await saveAtt(t, v.att);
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
  if ((S.set.migr2 || 0) >= 4) return;
  const changed = [];
  for (const t of S.txs) {
    if (!t.raw || t.edited || t.src === 'demo' || t.src === 'manual') continue;
    const r = P.parseOne(t.raw, { rules: S.set.rules, now: new Date(t.ts) });
    if (r && r.dir !== t.dir) { t.dir = r.dir; t.cat = r.cat; changed.push(t); }
  }
  if (changed.length) await DB.putMany(changed);
  S.set.migr2 = 4; S.set.migr = Math.max(S.set.migr || 0, 2); await saveSet();
}
// 3-версия: эски SMS'лардан карта қолдиқларини тиклаш
async function migrate3() {
  if ((S.set.migr || 0) >= 3) return;
  const changed = [];
  for (const t of S.txs) {
    if (!t.raw || t.bal != null) continue;
    const b = P.findBalance(t.raw);
    if (b) { t.bal = b.amount; t.balCur = b.cur; changed.push(t); }
  }
  if (changed.length) await DB.putMany(changed);
  S.set.migr = 3; await saveSet();
}

/* ---------- Барча сақланган хабарларни қайта таҳлил қилиш ---------- */
async function reanalyze(includeEdited) {
  const changed = [];
  for (const t of S.txs) {
    if (!t.raw || ['manual', 'demo', 'import'].includes(t.src)) continue;
    if (t.edited && !includeEdited) continue;
    let r = P.parseOne(t.raw, { rules: S.set.rules, now: new Date(t.ts) });
    if (!r) continue;
    if (H.applyRules) { r = H.applyRules(r); if (!r) continue; }
    const before = [t.dir, t.cat, t.bal].join('|');
    t.dir = r.dir; t.cat = r.cat;
    if (r.bal != null) { t.bal = r.bal; t.balCur = r.balCur; }
    if (includeEdited) delete t.edited;
    if ([t.dir, t.cat, t.bal].join('|') !== before) changed.push(t);
  }
  if (changed.length) await DB.putMany(changed);
  render();
  toast(changed.length ? `${changed.length} та операция қайта ҳисобланди` : 'Ҳаммаси аллақачон тўғри');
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
  if (!$('#viewer').classList.contains('hide')) { $('#viewer').classList.add('hide'); return true; }
  if (!$('#scrim').classList.contains('hide')) { closeSheets(); return true; }
  if (S.sel) { S.sel = null; renderOps(); return true; }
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
  const tx = e.target.closest('button.tx');
  if (tx) {
    if (S.sel) { const id = tx.dataset.id; S.sel.has(id) ? S.sel.delete(id) : S.sel.add(id); renderOps(); return; }
    openEdit(tx.dataset.id); return;
  }
  const ins = e.target.closest('[data-install]'); if (ins && deferredInstall) { deferredInstall.prompt(); deferredInstall = null; render(); return; }
  const nb = e.target.closest('button[data-n]');
  if (nb && N) {
    const k = nb.dataset.n;
    if (k === 'notif') N.openNotificationAccess();
    else if (k === 'sms') N.requestSms();
    else if (k === 'app') N.openAppSettings();
    else if (k === 'pause' || k === 'resume') { try { N.setPaused(k === 'pause'); } catch (er) {} renderSet(); toast(k === 'pause' ? 'Автоматик йиғиш тўхтатилди' : 'Автоматик йиғиш давом эттирилди'); }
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
$('#openSet').onclick = () => { S.view = 'set'; S.sel = null; render(); window.scrollTo(0, 0); };
$('#selBtn').onclick = () => { S.sel = S.sel ? null : new Set(); renderOps(); };
$('#bulkCancel').onclick = () => { S.sel = null; renderOps(); };
$('#bulkAll').onclick = () => { $$('#list button.tx').forEach(b => S.sel.add(b.dataset.id)); renderOps(); };
$('#bulkEdit').onclick = () => {
  if (!S.sel || !S.sel.size) { toast('Аввал операцияларни танланг'); return; }
  const dirs = new Set(S.txs.filter(t => S.sel.has(t.id)).map(t => t.dir));
  const d = dirs.size === 1 ? [...dirs][0] : null;
  $('#bkCat').innerHTML = '<option value="">— ўзгартирмаслик —</option>' + (d ? catOptions(d, '') : catOptions('out', '') + catOptions('in', ''));
  $('#bkTag').value = ''; $('#bkConfirm').classList.add('hide');
  openSheet('#bulkSheet');
};
$('#bkSave').onclick = () => bulkApply($('#bkCat').value, $('#bkTag').value.trim().toLowerCase().replace(/^#/, ''), false);
$('#bkDel').onclick = () => $('#bkConfirm').classList.remove('hide');
$('#bkNo').onclick = () => $('#bkConfirm').classList.add('hide');
$('#bkYes').onclick = () => bulkApply('', '', true);
$('#fltBtn').onclick = () => {
  const cards = [...new Set(S.txs.map(t => t.card).filter(Boolean))].sort();
  const tags = [...new Set(S.txs.flatMap(t => t.tags || []))].sort();
  $('#flCard').innerHTML = '<option value="">Ҳаммаси</option>' + cards.map(c => `<option value="${esc(c)}"${S.flt.card === c ? ' selected' : ''}>*${esc(c)}${S.set.cardNames[c] ? ' · ' + esc(S.set.cardNames[c]) : ''}</option>`).join('');
  $('#flTag').innerHTML = '<option value="">Ҳаммаси</option>' + tags.map(c => `<option value="${esc(c)}"${S.flt.tag === c ? ' selected' : ''}>#${esc(c)}</option>`).join('');
  $('#flMin').value = S.flt.min; $('#flMax').value = S.flt.max;
  openSheet('#fltSheet');
};
$('#flApply').onclick = () => { S.flt = { card: $('#flCard').value, tag: $('#flTag').value, min: $('#flMin').value, max: $('#flMax').value }; closeSheets(); renderOps(); };
$('#flReset').onclick = () => { S.flt = { card: '', tag: '', min: '', max: '' }; closeSheets(); renderOps(); };
$('#viewer').onclick = () => $('#viewer').classList.add('hide');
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
      out.push({ ts, amount: Math.round((m[2] + rnd() * (m[3] - m[2])) / 500) * 500, cur: 'UZS', dir: 'out', cat: m[1], merchant: m[0], card: '4417', bal: Math.round(3e6 + rnd() * 6e6), balCur: 'UZS' });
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
  const x = S.set;
  const data = JSON.stringify({ app: 'hamyon', v: 2, at: new Date().toISOString(), txs: S.txs, rules: x.rules, rate: x.rate, rules2: x.rules2, budgets: x.budgets, recurring: x.recurring, goals: x.goals, debts: x.debts, cardNames: x.cardNames, cardOff: x.cardOff });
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
    ['rules2', 'budgets', 'recurring', 'goals', 'debts'].forEach(k => {
      if (!Array.isArray(d[k])) return;
      const ids = new Set(S.set[k].map(o => o.id));
      d[k].forEach(o => { if (o && o.id && !ids.has(o.id)) S.set[k].push(o); });
    });
    if (d.cardNames && typeof d.cardNames === 'object') S.set.cardNames = Object.assign({}, d.cardNames, S.set.cardNames);
    if (d.cardOff && typeof d.cardOff === 'object') S.set.cardOff = Object.assign({}, d.cardOff, S.set.cardOff);
    if (d.rate > 0 && !S.set.rate) S.set.rate = d.rate;
    await saveSet(); render(); toast(`${add.length} та операция тикланди`);
  } catch (err) { toast('Файлни ўқиб бўлмади'); }
  e.target.value = '';
};
$('#reparse').onclick = () => $('#reparseBox').classList.toggle('hide');
$('#reparseGo').onclick = async () => { $('#reparseBox').classList.add('hide'); await reanalyze($('#reparseAll').checked); };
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
  if (!bioAvail) { toast('Телефонда бармоқ изи ёки юз танитиш созланмаган. Аввал уни Android созламаларида ёқинг'); return; }
  try { await bioRegister(); toast('Биометрия ёқилди'); } catch (e) { toast('Биометрияни ёқиб бўлмади'); }
  render();
};
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { S.hiddenAt = Date.now(); return; }
  if (S.unlocked && S.set.pinHash && Date.now() - S.hiddenAt >= (S.set.lockMin || 0) * 60000) { showLock('unlock'); $('#app').classList.add('hide'); bioUnlock(true); }
});

/* ---------- Модуллар учун интерфейс ---------- */
Object.assign(H, { S, DB, P, N, $, $$, esc, fmt, short, CAT, catOf, catOptions, parts, range, shiftAnchor, inRange, sums,
  render, toast, openSheet, closeSheets, uid, saveSet, dayKey, dayTitle, hm, pad2, MON, WD, WDS, localInput, addTxs, focusAdded, undoLast, saveBlob });

// Файлни сақлаш: Android'да улашиш ойнаси, браузерда юклаб олиш
function saveBlob(name, content, mime) {
  if (N) { try { N.saveFile(name, content); return true; } catch (e) { toast('Сақлаб бўлмади'); return false; } }
  try {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], { type: mime || 'application/octet-stream' }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    return true;
  } catch (e) { toast('Юклаб олиб бўлмади'); return false; }
}

/* ---------- Ишга тушириш ---------- */
(async () => {
  await DB.open();
  const st = await DB.get('settings').catch(() => null);
  if (st) S.set = Object.assign(S.set, st);
  S.set.rules = S.set.rules || {};
  ['rules2', 'budgets', 'recurring', 'goals', 'debts'].forEach(k => { if (!Array.isArray(S.set[k])) S.set[k] = []; });
  S.set.cardNames = S.set.cardNames || {};
  S.set.cardOff = S.set.cardOff || {};
  S.txs = await DB.all().catch(() => []);
  try { await migrate(); await migrate3(); } catch (e) {}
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

/* ===================== Кенгайтирилган қоидалар ===================== */
{
const H = window.H;
const { S, $, $$, esc, CAT, catOf, catOptions, toast, openSheet, closeSheets, uid, saveSet, render, DB } = H;

const FIELDS = [
  ['text', 'Хабар матни'], ['merchant', 'Дўкон / шахс'], ['amount', 'Сумма'],
  ['card', 'Карта (охирги 4 рақам)'], ['cur', 'Валюта (UZS/USD)'], ['dir', 'Йўналиш (out/in)'], ['src', 'Манба (sms/telegram)']
];
const OPS = [
  ['contains', 'ичида бор'], ['not', 'ичида йўқ'], ['eq', 'тенг'], ['gt', 'катта'], ['lt', 'кичик'], ['re', 'regex']
];

function fieldVal(t, f) {
  if (f === 'text') return String(t.raw || '') + ' ' + String(t.merchant || '');
  if (f === 'amount') return +t.amount || 0;
  return String(t[f] == null ? '' : t[f]);
}
function testCond(t, c) {
  const v = fieldVal(t, c.f), want = c.v == null ? '' : String(c.v);
  if (c.op === 'gt') return +v > parseFloat(want);
  if (c.op === 'lt') return +v < parseFloat(want);
  if (c.op === 'eq') return c.f === 'amount' ? Math.abs(+v - parseFloat(want)) < 0.005 : String(v).toLowerCase() === want.toLowerCase();
  if (c.op === 're') { try { return new RegExp(want, 'i').test(String(v)); } catch (e) { return false; } }
  const has = String(v).toLowerCase().includes(want.toLowerCase());
  return c.op === 'not' ? !has : has;
}
function matches(t, r) {
  const cs = (r.conds || []).filter(c => c && c.f);
  if (!cs.length) return false;
  return r.match === 'any' ? cs.some(c => testCond(t, c)) : cs.every(c => testCond(t, c));
}
// Қоидаларни кетма-кет қўллайди. null қайтса — операция ҳисобга олинмайди.
function applyRules(t) {
  for (const r of S.set.rules2 || []) {
    if (r.off || !matches(t, r)) continue;
    const a = r.act || {};
    if (a.ignore) return null;
    if (a.dir === 'in' || a.dir === 'out') {
      if (t.dir !== a.dir) { t.dir = a.dir; if (!a.cat || CAT[a.cat].dir !== a.dir) t.cat = a.dir === 'out' ? 'boshqa' : 'boshqa_in'; }
    }
    if (a.cat && CAT[a.cat] && CAT[a.cat].dir === t.dir) t.cat = a.cat;
    if (a.merchant) t.merchant = a.merchant;
    if (a.tag) t.tags = [...new Set([...(t.tags || []), a.tag])];
  }
  return t;
}
H.applyRules = applyRules;

function describe(r) {
  const cs = (r.conds || []).map(c => `${(FIELDS.find(x => x[0] === c.f) || [, c.f])[1].toLowerCase()} ${(OPS.find(x => x[0] === c.op) || [, c.op])[1]} «${c.v}»`).join(r.match === 'any' ? ' ЁКИ ' : ' ВА ');
  const a = r.act || {}, acts = [];
  if (a.ignore) acts.push('ҳисобга олмаслик');
  if (a.dir) acts.push(a.dir === 'out' ? 'чиқим деб белгилаш' : 'кирим деб белгилаш');
  if (a.cat) acts.push('тоифа: ' + catOf(a.cat).n);
  if (a.merchant) acts.push('ном: ' + a.merchant);
  if (a.tag) acts.push('#' + a.tag);
  return `Агар ${cs} → ${acts.join(', ') || '—'}`;
}

function renderRules2() {
  const box = $('#rules2');
  if (!box) return;
  const list = S.set.rules2 || [];
  box.innerHTML = (list.length ? list.map(r => `<div class="rule2${r.off ? ' off' : ''}"><div><b>${esc(r.name || 'Қоида')}</b><div class="muted">${esc(describe(r))}</div></div><div class="rbtn"><button class="btn sm line" data-r2edit="${esc(r.id)}">Таҳрир</button><button class="btn sm line" data-r2tog="${esc(r.id)}">${r.off ? 'Ёқиш' : 'Ўчириш'}</button></div></div>`).join('')
    : '<div class="muted">Масалан: «Агар матнда <i>kod</i> бўлса — ҳисобга олмаслик» ёки «Агар дўкон <i>EVOS</i> ва сумма 100 000 дан катта бўлса — #меҳмон тегини қўшиш».</div>')
    + `<div class="row" style="margin-top:12px"><button class="btn primary sm" data-r2new>+ Янги қоида</button>${list.length ? '<button class="btn line sm" data-r2apply>Мавжуд операцияларга қўллаш</button>' : ''}</div>`;
}

function condRow(c) {
  c = c || { f: 'text', op: 'contains', v: '' };
  return `<div class="cond"><select data-cf aria-label="Майдон">${FIELDS.map(([k, n]) => `<option value="${k}"${k === c.f ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select><select data-cop aria-label="Шарт">${OPS.map(([k, n]) => `<option value="${k}"${k === c.op ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select><input data-cv type="text" aria-label="Қиймат" value="${esc(c.v)}" placeholder="Қиймат"><button type="button" class="x" aria-label="Шартни ўчириш">×</button></div>`;
}

function openRule(id) {
  const r = (S.set.rules2 || []).find(x => x.id === id) || { id: '', name: '', match: 'all', conds: [{ f: 'text', op: 'contains', v: '' }], act: {} };
  const a = r.act || {};
  $('#gTitle').textContent = r.id ? 'Қоидани таҳрирлаш' : 'Янги қоида';
  $('#gBody').innerHTML = `<form id="ruleForm">
    <div class="field"><label for="rlName">Номи</label><input id="rlName" type="text" value="${esc(r.name)}" placeholder="Масалан: Кодли SMS'лар"></div>
    <div class="field"><span class="lbl">Шартлар</span><div class="tabs mini"><button type="button" data-m="all" aria-pressed="${r.match !== 'any'}">Ҳаммаси (ВА)</button><button type="button" data-m="any" aria-pressed="${r.match === 'any'}">Бирортаси (ЁКИ)</button></div><div id="conds">${(r.conds || []).map(condRow).join('')}</div><button type="button" class="btn sm line" id="addCond">+ Шарт қўшиш</button></div>
    <div class="field"><span class="lbl">Амаллар</span>
      <label class="chk"><input type="checkbox" id="acIgn"${a.ignore ? ' checked' : ''}> Ҳисобга олмаслик (сақламаслик)</label>
      <label for="acDir" class="sub">Йўналиш</label><select id="acDir"><option value="">— ўзгартирмаслик —</option><option value="out"${a.dir === 'out' ? ' selected' : ''}>Чиқим</option><option value="in"${a.dir === 'in' ? ' selected' : ''}>Кирим</option></select>
      <label for="acCat" class="sub">Тоифа</label><select id="acCat"><option value="">— ўзгартирмаслик —</option><optgroup label="Чиқим">${catOptions('out', a.cat)}</optgroup><optgroup label="Кирим">${catOptions('in', a.cat)}</optgroup></select>
      <label for="acMer" class="sub">Номни алмаштириш</label><input id="acMer" type="text" value="${esc(a.merchant || '')}" placeholder="Масалан: Ижара">
      <label for="acTag" class="sub">Тег қўшиш</label><input id="acTag" type="text" value="${esc(a.tag || '')}" placeholder="Масалан: иш">
    </div>
    <div class="row"><button class="btn primary" type="submit">Сақлаш</button>${r.id ? '<button class="btn danger" type="button" id="rlDel">Ўчириш</button>' : ''}</div>
  </form>`;
  let match = r.match === 'any' ? 'any' : 'all';
  $$('#gBody [data-m]').forEach(b => b.onclick = () => { match = b.dataset.m; $$('#gBody [data-m]').forEach(x => x.setAttribute('aria-pressed', x === b)); });
  $('#addCond').onclick = () => $('#conds').insertAdjacentHTML('beforeend', condRow());
  $('#conds').onclick = e => { const x = e.target.closest('.x'); if (x) x.parentElement.remove(); };
  if ($('#rlDel')) $('#rlDel').onclick = async () => { S.set.rules2 = S.set.rules2.filter(x => x.id !== r.id); await saveSet(); closeSheets(); render(); toast('Қоида ўчирилди'); };
  $('#ruleForm').onsubmit = async e => {
    e.preventDefault();
    const conds = $$('#conds .cond').map(d => ({ f: $('[data-cf]', d).value, op: $('[data-cop]', d).value, v: $('[data-cv]', d).value.trim() })).filter(c => c.v !== '');
    if (!conds.length) { toast('Камида битта шарт киритинг'); return; }
    const act = {};
    if ($('#acIgn').checked) act.ignore = true;
    if ($('#acDir').value) act.dir = $('#acDir').value;
    if ($('#acCat').value) act.cat = $('#acCat').value;
    if ($('#acMer').value.trim()) act.merchant = $('#acMer').value.trim();
    if ($('#acTag').value.trim()) act.tag = $('#acTag').value.trim().toLowerCase().replace(/^#/, '');
    if (!Object.keys(act).length) { toast('Камида битта амал танланг'); return; }
    const o = { id: r.id || uid(), name: $('#rlName').value.trim() || 'Қоида', match, conds, act, off: r.off };
    const i = S.set.rules2.findIndex(x => x.id === o.id);
    if (i >= 0) S.set.rules2[i] = o; else S.set.rules2.push(o);
    await saveSet(); closeSheets(); render(); toast('Қоида сақланди');
  };
  openSheet('#gSheet');
}

async function applyToExisting() {
  const changed = [], ignored = [];
  for (const t of S.txs) {
    if (t.edited || t.src === 'manual' || t.src === 'demo') continue;
    const before = JSON.stringify([t.dir, t.cat, t.merchant, t.tags]);
    const copy = applyRules({ ...t, tags: t.tags ? [...t.tags] : undefined });
    if (!copy) { ignored.push(t); continue; }
    if (JSON.stringify([copy.dir, copy.cat, copy.merchant, copy.tags]) !== before) {
      Object.assign(t, { dir: copy.dir, cat: copy.cat, merchant: copy.merchant });
      if (copy.tags && copy.tags.length) t.tags = copy.tags;
      changed.push(t);
    }
  }
  if (changed.length) await DB.putMany(changed);
  render();
  toast(`${changed.length} та операция янгиланди` + (ignored.length ? `. «Ҳисобга олмаслик» қоидасига ${ignored.length} таси мос келди — уларни Операциялар бўлимида кўп танлаб ўчиришингиз мумкин` : ''));
}

document.addEventListener('click', e => {
  const b = e.target.closest('[data-r2new],[data-r2edit],[data-r2tog],[data-r2apply]');
  if (!b) return;
  if (b.hasAttribute('data-r2new')) openRule('');
  else if (b.dataset.r2edit) openRule(b.dataset.r2edit);
  else if (b.dataset.r2tog) { const r = S.set.rules2.find(x => x.id === b.dataset.r2tog); if (r) { r.off = !r.off; saveSet(); render(); } }
  else if (b.hasAttribute('data-r2apply')) applyToExisting();
});

const prevSet = H.renderSetExtra;
H.renderSetExtra = () => { if (prevSet) prevSet(); renderRules2(); };
}

/* ===================== Режа: бюджет, обуналар, мақсадлар, қарзлар ===================== */
{
const H = window.H;
const { S, $, $$, esc, fmt, CAT, catOf, catOptions, parts, range, inRange, toast, openSheet, closeSheets, uid, saveSet, render, dayTitle, MON, pad2 } = H;
let tab = 'budget';
const DAY = 864e5;
const startOfDay = ts => { const d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); };
const dateInput = ts => { const d = new Date(ts); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); };
const parseDate = v => { if (!v) return null; const [y, m, d] = v.split('-').map(Number); return new Date(y, m - 1, d, 12).getTime(); };
const shortDate = ts => { const d = new Date(ts); return d.getDate() + ' ' + MON[d.getMonth()]; };
const num = v => { const x = parseFloat(String(v).replace(/\s/g, '').replace(',', '.')); return isFinite(x) ? x : 0; };
const curSel = (id, v) => `<select id="${id}"><option value="UZS"${v !== 'USD' ? ' selected' : ''}>Сўм</option><option value="USD"${v === 'USD' ? ' selected' : ''}>Доллар</option></select>`;
const bar = (pct, warn) => `<div class="prog${warn ? ' ' + warn : ''}"><b style="width:${Math.min(100, Math.max(0, pct)).toFixed(1)}%"></b></div>`;

/* ---------- Бюджет ---------- */
function budgetName(b) { return b.cat ? catOf(b.cat).n : 'Барча чиқимлар'; }
function spent(b, at) {
  const r = range(b.period === 'week' ? 'week' : 'month', at);
  let s = 0;
  for (const t of S.txs) {
    if (t.dir !== 'out' || t.cur !== b.cur || !inRange(t, r)) continue;
    for (const p of parts(t)) if (!b.cat || p.cat === b.cat) s += p.amount;
  }
  return { s, r };
}
function budgetRow(b, at, compact) {
  const { s, r } = spent(b, at), pct = b.limit ? s / b.limit * 100 : 0;
  const warn = pct >= 100 ? 'over' : pct >= 80 ? 'warn' : '';
  const now = Date.now(), left = b.limit - s;
  let extra = '';
  if (now >= r.s && now < r.e && left > 0) {
    const days = Math.max(1, Math.ceil((r.e - now) / DAY));
    extra = ` · кунига ${fmt(left / days, b.cur)} гача`;
  }
  return `<div class="bud"${compact ? '' : ` data-bedit="${esc(b.id)}" role="button" tabindex="0"`}><div class="bh"><span><i style="background:${b.cat ? catOf(b.cat).c : 'var(--ink)'}"></i>${esc(budgetName(b))}</span><span class="pct${warn ? ' ' + warn : ''}">${Math.round(pct)}%</span></div>${bar(pct, warn)}<div class="bm num">${esc(fmt(s, b.cur))} / ${esc(fmt(b.limit, b.cur))} <small>${b.period === 'week' ? 'ҳафталик' : 'ойлик'}</small></div><div class="muted">${left >= 0 ? `Қолди: ${esc(fmt(left, b.cur))}` : `Лимитдан ${esc(fmt(-left, b.cur))} ошди`}${esc(extra)}</div></div>`;
}
function openBudget(id) {
  const b = S.set.budgets.find(x => x.id === id) || { id: '', cat: '', limit: '', cur: S.cur, period: 'month' };
  $('#gTitle').textContent = b.id ? 'Бюджетни таҳрирлаш' : 'Янги бюджет';
  $('#gBody').innerHTML = `<form id="bf">
    <div class="field"><label for="bCat">Тоифа</label><select id="bCat"><option value="">Барча чиқимлар</option>${catOptions('out', b.cat)}</select></div>
    <div class="two"><div class="field"><label for="bLim">Лимит</label><input id="bLim" type="number" inputmode="decimal" min="0" step="0.01" required value="${b.limit}"></div><div class="field"><label for="bCur">Валюта</label>${curSel('bCur', b.cur)}</div></div>
    <div class="field"><label for="bPer">Давр</label><select id="bPer"><option value="month"${b.period !== 'week' ? ' selected' : ''}>Ойлик</option><option value="week"${b.period === 'week' ? ' selected' : ''}>Ҳафталик</option></select></div>
    <div class="row"><button class="btn primary" type="submit">Сақлаш</button>${b.id ? '<button class="btn danger" type="button" id="bDel">Ўчириш</button>' : ''}</div></form>`;
  $('#bf').onsubmit = async e => {
    e.preventDefault();
    const o = { id: b.id || uid(), cat: $('#bCat').value, limit: num($('#bLim').value), cur: $('#bCur').value, period: $('#bPer').value };
    if (!(o.limit > 0)) { toast('Лимитни киритинг'); return; }
    const i = S.set.budgets.findIndex(x => x.id === o.id);
    if (i >= 0) S.set.budgets[i] = o; else S.set.budgets.push(o);
    await saveSet(); closeSheets(); render(); toast('Бюджет сақланди');
  };
  if ($('#bDel')) $('#bDel').onclick = async () => { S.set.budgets = S.set.budgets.filter(x => x.id !== b.id); await saveSet(); closeSheets(); render(); toast('Бюджет ўчирилди'); };
  openSheet('#gSheet');
}

/* ---------- Обуналар ва такрорий тўловлар ---------- */
function addPeriod(ts, p, k) {
  const d = new Date(ts); k = k || 1;
  if (p === 'week') d.setDate(d.getDate() + 7 * k);
  else if (p === 'year') d.setFullYear(d.getFullYear() + k);
  else d.setMonth(d.getMonth() + k);
  return d.getTime();
}
function lastMatch(item) {
  if (!item.match) return null;
  let best = null;
  for (const t of S.txs) if (t.dir === 'out' && t.merchant && t.merchant.toLowerCase().includes(item.match) && (!best || t.ts > best.ts)) best = t;
  return best;
}
function nextDue(item) {
  const last = lastMatch(item), today = startOfDay(Date.now());
  if (last) return { due: addPeriod(last.ts, item.period), last };
  let due = item.start || today;
  while (due < today) due = addPeriod(due, item.period);
  return { due, last: null };
}
function monthly(item) { return item.period === 'week' ? item.amount * 52 / 12 : item.period === 'year' ? item.amount / 12 : item.amount; }
function detectSubs() {
  const since = Date.now() - 400 * DAY, groups = {};
  for (const t of S.txs) {
    if (t.dir !== 'out' || !t.merchant || t.ts < since || t.cat === 'p2p' || t.cat === 'naqd') continue;
    const k = t.merchant.toLowerCase() + '|' + t.cur;
    (groups[k] = groups[k] || []).push(t);
  }
  const known = new Set(S.set.recurring.map(r => r.match + '|' + r.cur));
  const dismissed = new Set(S.set.subDismiss || []);
  const out = [];
  for (const [k, list] of Object.entries(groups)) {
    if (list.length < 2 || known.has(k) || dismissed.has(k)) continue;
    list.sort((a, b) => a.ts - b.ts);
    const gaps = []; for (let i = 1; i < list.length; i++) gaps.push((list[i].ts - list[i - 1].ts) / DAY);
    gaps.sort((a, b) => a - b);
    const med = gaps[Math.floor(gaps.length / 2)];
    const period = med >= 26 && med <= 35 ? 'month' : med >= 6 && med <= 8 ? 'week' : med >= 350 && med <= 380 ? 'year' : '';
    if (!period) continue;
    const am = list.map(t => t.amount), mx = Math.max(...am), mn = Math.min(...am);
    if (mn <= 0 || mx / mn > 1.25) continue;
    const last = list[list.length - 1];
    out.push({ key: k, name: last.merchant, match: last.merchant.toLowerCase(), amount: last.amount, cur: last.cur, cat: last.cat, period, n: list.length });
  }
  return out;
}
const PER = { month: 'ойлик', week: 'ҳафталик', year: 'йиллик' };
function subRow(item) {
  const { due, last } = nextDue(item), today = startOfDay(Date.now());
  const days = Math.round((startOfDay(due) - today) / DAY);
  const st = days < 0 ? `<span class="tag over">${-days} кун кечикди</span>` : days === 0 ? '<span class="tag warn">бугун</span>' : days <= 3 ? `<span class="tag warn">${days} кундан сўнг</span>` : `<span class="tag">${esc(shortDate(due))}</span>`;
  return `<div class="li" data-sedit="${esc(item.id)}" role="button" tabindex="0"><div><b>${esc(item.name)}</b><div class="muted">${esc(PER[item.period])} · ${esc(catOf(item.cat).n)}${last ? ' · охиргиси ' + esc(shortDate(last.ts)) : ''}</div></div><div class="re"><span class="num">${esc(fmt(item.amount, item.cur))}</span>${st}</div></div>`;
}
function openSub(id, pre) {
  const r = S.set.recurring.find(x => x.id === id) || Object.assign({ id: '', name: '', match: '', amount: '', cur: S.cur, cat: 'aloqa', period: 'month', start: Date.now() }, pre || {});
  $('#gTitle').textContent = r.id ? 'Обунани таҳрирлаш' : 'Янги обуна / такрорий тўлов';
  $('#gBody').innerHTML = `<form id="sf">
    <div class="field"><label for="sName">Номи</label><input id="sName" type="text" required value="${esc(r.name)}" placeholder="Масалан: Интернет, Netflix"></div>
    <div class="two"><div class="field"><label for="sAmt">Сумма</label><input id="sAmt" type="number" inputmode="decimal" min="0" step="0.01" required value="${r.amount}"></div><div class="field"><label for="sCur">Валюта</label>${curSel('sCur', r.cur)}</div></div>
    <div class="two"><div class="field"><label for="sPer">Давр</label><select id="sPer">${Object.entries(PER).map(([k, n]) => `<option value="${k}"${k === r.period ? ' selected' : ''}>${n}</option>`).join('')}</select></div><div class="field"><label for="sStart">Кейинги тўлов санаси</label><input id="sStart" type="date" value="${dateInput(nextDue(r).due)}"></div></div>
    <div class="field"><label for="sCat">Тоифа</label><select id="sCat">${catOptions('out', r.cat)}</select></div>
    <div class="field"><label for="sMatch">SMS'даги дўкон номи (тўлов автоматик белгиланиши учун)</label><input id="sMatch" type="text" value="${esc(r.match)}" placeholder="Масалан: netflix, beeline"></div>
    <div class="row"><button class="btn primary" type="submit">Сақлаш</button>${r.id ? '<button class="btn danger" type="button" id="sDel">Ўчириш</button>' : ''}</div></form>`;
  $('#sf').onsubmit = async e => {
    e.preventDefault();
    const o = { id: r.id || uid(), name: $('#sName').value.trim(), amount: num($('#sAmt').value), cur: $('#sCur').value, period: $('#sPer').value, cat: $('#sCat').value, match: $('#sMatch').value.trim().toLowerCase(), start: parseDate($('#sStart').value) || Date.now() };
    if (!o.name || !(o.amount > 0)) { toast('Ном ва суммани киритинг'); return; }
    const i = S.set.recurring.findIndex(x => x.id === o.id);
    if (i >= 0) S.set.recurring[i] = o; else S.set.recurring.push(o);
    await saveSet(); closeSheets(); render(); toast('Сақланди');
  };
  if ($('#sDel')) $('#sDel').onclick = async () => { S.set.recurring = S.set.recurring.filter(x => x.id !== r.id); await saveSet(); closeSheets(); render(); toast('Ўчирилди'); };
  openSheet('#gSheet');
}
function upcoming(days) {
  const lim = startOfDay(Date.now()) + days * DAY;
  return S.set.recurring.map(r => ({ r, d: nextDue(r).due })).filter(x => x.d <= lim).sort((a, b) => a.d - b.d);
}

/* ---------- Мақсадлар ---------- */
const saved = g => (g.deposits || []).reduce((a, d) => a + d.amount, 0);
function goalRow(g) {
  const sv = saved(g), pct = g.target ? sv / g.target * 100 : 0, left = g.target - sv;
  let plan = '';
  if (g.deadline && left > 0) {
    const months = Math.max(1, Math.ceil((g.deadline - Date.now()) / (30.4 * DAY)));
    plan = g.deadline < Date.now() ? ' · муддат ўтди' : ` · ойига ${fmt(left / months, g.cur)} керак`;
  }
  return `<div class="goal"><div class="bh"><span><b>${esc(g.name)}</b>${g.deadline ? `<small>${esc(shortDate(g.deadline))} гача</small>` : ''}</span><button class="lnk" data-gedit="${esc(g.id)}">Таҳрир</button></div>${bar(pct, pct >= 100 ? 'done' : '')}<div class="muted">${esc(fmt(sv, g.cur))} / ${esc(fmt(g.target, g.cur))} · ${Math.round(pct)}%${esc(plan)}</div>
    <div class="inl"><input type="number" inputmode="decimal" min="0" step="0.01" placeholder="Сумма" aria-label="Жамғармага қўшиладиган сумма" data-gamt="${esc(g.id)}"><button class="btn sm ink" data-gadd="${esc(g.id)}">+ Қўшиш</button><button class="btn sm line" data-gsub="${esc(g.id)}">− Олиш</button></div></div>`;
}
function openGoal(id) {
  const g = S.set.goals.find(x => x.id === id) || { id: '', name: '', target: '', cur: S.cur, deadline: null, deposits: [] };
  $('#gTitle').textContent = g.id ? 'Мақсадни таҳрирлаш' : 'Янги жамғарма мақсади';
  $('#gBody').innerHTML = `<form id="gf">
    <div class="field"><label for="gName">Номи</label><input id="gName" type="text" required value="${esc(g.name)}" placeholder="Масалан: Таътил, машина"></div>
    <div class="two"><div class="field"><label for="gT">Мақсад суммаси</label><input id="gT" type="number" inputmode="decimal" min="0" step="0.01" required value="${g.target}"></div><div class="field"><label for="gCur">Валюта</label>${curSel('gCur', g.cur)}</div></div>
    <div class="field"><label for="gD">Муддат (ихтиёрий)</label><input id="gD" type="date" value="${g.deadline ? dateInput(g.deadline) : ''}"></div>
    <div class="row"><button class="btn primary" type="submit">Сақлаш</button>${g.id ? '<button class="btn danger" type="button" id="gDel">Ўчириш</button>' : ''}</div></form>`;
  $('#gf').onsubmit = async e => {
    e.preventDefault();
    const o = Object.assign({}, g, { id: g.id || uid(), name: $('#gName').value.trim(), target: num($('#gT').value), cur: $('#gCur').value, deadline: parseDate($('#gD').value) });
    if (!o.name || !(o.target > 0)) { toast('Ном ва суммани киритинг'); return; }
    const i = S.set.goals.findIndex(x => x.id === o.id);
    if (i >= 0) S.set.goals[i] = o; else S.set.goals.push(o);
    await saveSet(); closeSheets(); render(); toast('Мақсад сақланди');
  };
  if ($('#gDel')) $('#gDel').onclick = async () => { S.set.goals = S.set.goals.filter(x => x.id !== g.id); await saveSet(); closeSheets(); render(); toast('Мақсад ўчирилди'); };
  openSheet('#gSheet');
}

/* ---------- Қарзлар ---------- */
const paid = d => (d.pays || []).reduce((a, p) => a + p.amount, 0);
const remain = d => Math.round((d.amount - paid(d)) * 100) / 100;
function debtRow(d) {
  const rm = remain(d), done = rm <= 0, pct = d.amount ? paid(d) / d.amount * 100 : 0;
  const overdue = !done && d.due && d.due < startOfDay(Date.now());
  return `<div class="goal${done ? ' closed' : ''}"><div class="bh"><span><b>${esc(d.person)}</b><small>${d.kind === 'lent' ? 'сизга қарздор' : 'сиз қарздорсиз'}</small></span><button class="lnk" data-dedit="${esc(d.id)}">Таҳрир</button></div>${bar(pct, done ? 'done' : overdue ? 'over' : '')}<div class="muted">${done ? 'Тўлиқ қайтарилган' : `Қолди: ${esc(fmt(rm, d.cur))} / ${esc(fmt(d.amount, d.cur))}`}${d.due && !done ? ` · ${overdue ? 'муддати ўтган' : 'муддат'}: ${esc(shortDate(d.due))}` : ''}${d.note ? ' · ' + esc(d.note) : ''}</div>
    ${done ? '' : `<div class="inl"><input type="number" inputmode="decimal" min="0" step="0.01" placeholder="Қайтарилган сумма" aria-label="Қайтарилган сумма" data-damt="${esc(d.id)}"><button class="btn sm ink" data-dpay="${esc(d.id)}">Тўлов қўшиш</button></div>`}</div>`;
}
function openDebt(id, kind) {
  const d = S.set.debts.find(x => x.id === id) || { id: '', person: '', kind: kind || 'lent', amount: '', cur: S.cur, ts: Date.now(), due: null, note: '', pays: [] };
  $('#gTitle').textContent = d.id ? 'Қарзни таҳрирлаш' : 'Янги қарз';
  $('#gBody').innerHTML = `<form id="df">
    <div class="dirs"><button type="button" data-k="lent" aria-pressed="${d.kind === 'lent'}">Мен бердим</button><button type="button" data-k="borrowed" aria-pressed="${d.kind === 'borrowed'}">Мен олдим</button></div>
    <div class="field"><label for="dP">Ким</label><input id="dP" type="text" required value="${esc(d.person)}" placeholder="Исм"></div>
    <div class="two"><div class="field"><label for="dA">Сумма</label><input id="dA" type="number" inputmode="decimal" min="0" step="0.01" required value="${d.amount}"></div><div class="field"><label for="dCur">Валюта</label>${curSel('dCur', d.cur)}</div></div>
    <div class="two"><div class="field"><label for="dT">Сана</label><input id="dT" type="date" value="${dateInput(d.ts)}"></div><div class="field"><label for="dDue">Қайтариш муддати</label><input id="dDue" type="date" value="${d.due ? dateInput(d.due) : ''}"></div></div>
    <div class="field"><label for="dN">Изоҳ</label><input id="dN" type="text" value="${esc(d.note)}"></div>
    <div class="row"><button class="btn primary" type="submit">Сақлаш</button>${d.id ? '<button class="btn danger" type="button" id="dDel">Ўчириш</button>' : ''}</div></form>`;
  let k = d.kind;
  $$('#df [data-k]').forEach(b => b.onclick = () => { k = b.dataset.k; $$('#df [data-k]').forEach(x => x.setAttribute('aria-pressed', x === b)); });
  $('#df').onsubmit = async e => {
    e.preventDefault();
    const o = Object.assign({}, d, { id: d.id || uid(), kind: k, person: $('#dP').value.trim(), amount: num($('#dA').value), cur: $('#dCur').value, ts: parseDate($('#dT').value) || Date.now(), due: parseDate($('#dDue').value), note: $('#dN').value.trim() });
    if (!o.person || !(o.amount > 0)) { toast('Исм ва суммани киритинг'); return; }
    const i = S.set.debts.findIndex(x => x.id === o.id);
    if (i >= 0) S.set.debts[i] = o; else S.set.debts.push(o);
    await saveSet(); closeSheets(); render(); toast('Қарз сақланди');
  };
  if ($('#dDel')) $('#dDel').onclick = async () => { S.set.debts = S.set.debts.filter(x => x.id !== d.id); await saveSet(); closeSheets(); render(); toast('Ўчирилди'); };
  openSheet('#gSheet');
}

/* ---------- Режа саҳифаси ---------- */
function renderPlan() {
  const v = $('#v-plan');
  $$('#planTabs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.pt === tab));
  $('#periodBar').classList.toggle('hide', tab !== 'budget');
  let h = '';
  if (tab === 'budget') {
    const bs = S.set.budgets;
    h += `<div class="card"><h2>Бюджетлар</h2>${bs.length ? bs.map(b => budgetRow(b, S.anchor)).join('') : '<div class="muted">Тоифалар бўйича ойлик ёки ҳафталик лимит қўйинг. 80% ва 100% га етганда огоҳлантираман.</div>'}<div class="row" style="margin-top:12px"><button class="btn primary sm" data-bnew>+ Бюджет қўшиш</button></div></div>`;
  } else if (tab === 'subs') {
    const list = S.set.recurring.slice().sort((a, b) => nextDue(a).due - nextDue(b).due);
    const tot = {}; list.forEach(r => tot[r.cur] = (tot[r.cur] || 0) + monthly(r));
    h += `<div class="card"><h2>Обуналар ва доимий тўловлар</h2>${list.length ? list.map(subRow).join('') + `<div class="muted" style="margin-top:10px">Ойига тахминан: ${Object.entries(tot).map(([c, v]) => esc(fmt(v, c))).join(' + ')}</div>` : '<div class="muted">Интернет, телефон, ижара, Netflix каби доимий тўловларни қўшинг — муддати яқинлашганда дашбордда кўрасиз.</div>'}<div class="row" style="margin-top:12px"><button class="btn primary sm" data-snew>+ Қўшиш</button></div></div>`;
    const det = detectSubs();
    if (det.length) h += `<div class="card"><h2>Аниқланган такрорий тўловлар</h2><div class="muted" style="margin-bottom:8px">Операциялар тарихидан топилди</div>${det.map((d, i) => `<div class="li"><div><b>${esc(d.name)}</b><div class="muted">${esc(PER[d.period])} · ${d.n} марта · ${esc(catOf(d.cat).n)}</div></div><div class="re"><span class="num">${esc(fmt(d.amount, d.cur))}</span><span class="acts"><button class="btn sm primary" data-sdet="${i}">Қўшиш</button><button class="btn sm line" data-sdis="${esc(d.key)}">Эмас</button></span></div></div>`).join('')}</div>`;
    H._det = det;
  } else if (tab === 'goals') {
    h += `<div class="card"><h2>Жамғарма мақсадлари</h2>${S.set.goals.length ? S.set.goals.map(goalRow).join('') : '<div class="muted">Масалан: «Таътил — 10 000 000 сўм, июлгача». Ҳар ойда қанча четга олиш кераклигини ҳисоблаб бераман.</div>'}<div class="row" style="margin-top:12px"><button class="btn primary sm" data-gnew>+ Мақсад қўшиш</button></div></div>`;
  } else {
    const open = S.set.debts.filter(d => remain(d) > 0), closed = S.set.debts.filter(d => remain(d) <= 0);
    const sum = kind => { const m = {}; open.filter(d => d.kind === kind).forEach(d => m[d.cur] = (m[d.cur] || 0) + remain(d)); return Object.entries(m).map(([c, v]) => fmt(v, c)).join(' + ') || '0'; };
    h += `<div class="card"><h2>Қарзлар</h2><div class="p2p"><div><div class="muted">Сизга қарздорлар</div><div class="v i num">${esc(sum('lent'))}</div></div><div><div class="muted">Сизнинг қарзингиз</div><div class="v o num">${esc(sum('borrowed'))}</div></div></div>
      <div class="row" style="margin:12px 0"><button class="btn primary sm" data-dnew="lent">+ Мен бердим</button><button class="btn line sm" data-dnew="borrowed">+ Мен олдим</button></div>
      ${open.map(debtRow).join('') || '<div class="muted">Очиқ қарзлар йўқ</div>'}
      ${closed.length ? `<details class="raw"><summary>Ёпилган қарзлар (${closed.length})</summary>${closed.map(debtRow).join('')}</details>` : ''}</div>`;
  }
  $('#planBody').innerHTML = h;
}
H.renderPlan = renderPlan;
// Таҳлил модули учун: берилган оралиқдаги кутилаётган доимий тўловлар
H.recurringIn = (s, e) => {
  const out = [];
  for (const r of S.set.recurring) {
    let d = nextDue(r).due, guard = 0;
    while (d < s && guard++ < 600) d = addPeriod(d, r.period);
    while (d < e && guard++ < 1200) { out.push({ r, d }); d = addPeriod(d, r.period); }
  }
  return out;
};

/* ---------- Дашборд қўшимчалари ---------- */
const prevDash = H.dashExtra;
H.dashExtra = list => {
  if (prevDash) prevDash(list);
  const box = $('#dashPlan'); if (!box) return;
  let h = '';
  const bs = S.set.budgets.filter(b => b.cur === S.cur);
  if (bs.length) {
    const rows = bs.map(b => ({ b, p: spent(b, S.anchor).s / b.limit })).sort((a, b) => b.p - a.p).slice(0, 4);
    h += `<div class="card"><h2>Бюджетлар</h2>${rows.map(x => budgetRow(x.b, S.anchor, true)).join('')}<button class="lnk" data-goplan="budget">Барчаси →</button></div>`;
  }
  const up = upcoming(7);
  if (up.length) h += `<div class="card"><h2>Яқин тўловлар</h2>${up.map(x => subRow(x.r)).join('')}</div>`;
  const od = S.set.debts.filter(d => remain(d) > 0 && d.due && d.due <= startOfDay(Date.now()) + 3 * DAY);
  if (od.length) h += `<div class="card"><h2>Қарз муддатлари</h2>${od.map(debtRow).join('')}</div>`;
  box.innerHTML = h;
};
H.widgetBudget = () => {
  const b = S.set.budgets.find(x => !x.cat && x.cur === 'UZS') || S.set.budgets.find(x => x.cur === 'UZS');
  if (!b) return '';
  const s = spent(b, Date.now()).s;
  return `${budgetName(b)}: қолди ${fmt(Math.max(0, b.limit - s), 'UZS')}`;
};

/* ---------- Бюджет огоҳлантиришлари ---------- */
H.afterAdd = fresh => {
  const msgs = [];
  for (const b of S.set.budgets) {
    const rel = fresh.filter(t => t.dir === 'out' && t.cur === b.cur);
    if (!rel.length) continue;
    const { s, r } = spent(b, Date.now());
    let add = 0;
    rel.forEach(t => { if (inRange(t, r)) parts(t).forEach(p => { if (!b.cat || p.cat === b.cat) add += p.amount; }); });
    if (!add) continue;
    const before = (s - add) / b.limit, now = s / b.limit;
    if (before < 1 && now >= 1) msgs.push(`«${budgetName(b)}» бюджети тугади: ${fmt(s, b.cur)} / ${fmt(b.limit, b.cur)}`);
    else if (before < 0.8 && now >= 0.8) msgs.push(`«${budgetName(b)}» бюджетининг ${Math.round(now * 100)}% сарфланди`);
  }
  if (msgs.length) H.toast('⚠️ ' + msgs.join('. '), 'Кўриш', () => { tab = 'budget'; S.view = 'plan'; render(); });
};

/* ---------- Ҳодисалар ---------- */
document.addEventListener('click', async e => {
  const t = e.target;
  const pt = t.closest('#planTabs button'); if (pt) { tab = pt.dataset.pt; renderPlan(); return; }
  const gp = t.closest('[data-goplan]'); if (gp) { tab = gp.dataset.goplan; S.view = 'plan'; render(); window.scrollTo(0, 0); return; }
  if (t.closest('[data-bnew]')) { openBudget(''); return; }
  const be = t.closest('[data-bedit]'); if (be) { openBudget(be.dataset.bedit); return; }
  if (t.closest('[data-snew]')) { openSub(''); return; }
  const se = t.closest('[data-sedit]'); if (se) { openSub(se.dataset.sedit); return; }
  const sd = t.closest('[data-sdet]'); if (sd) { const d = (H._det || [])[+sd.dataset.sdet]; if (d) openSub('', { name: d.name, match: d.match, amount: d.amount, cur: d.cur, cat: d.cat, period: d.period }); return; }
  const sx = t.closest('[data-sdis]'); if (sx) { S.set.subDismiss = [...(S.set.subDismiss || []), sx.dataset.sdis]; await saveSet(); renderPlan(); return; }
  if (t.closest('[data-gnew]')) { openGoal(''); return; }
  const ge = t.closest('[data-gedit]'); if (ge) { openGoal(ge.dataset.gedit); return; }
  const ga = t.closest('[data-gadd],[data-gsub]');
  if (ga) {
    const id = ga.dataset.gadd || ga.dataset.gsub, g = S.set.goals.find(x => x.id === id), inp = $(`[data-gamt="${CSS.escape(id)}"]`);
    const v = num(inp && inp.value);
    if (!g || !(v > 0)) { toast('Суммани киритинг'); return; }
    g.deposits = [...(g.deposits || []), { ts: Date.now(), amount: ga.dataset.gadd ? v : -v }];
    await saveSet(); renderPlan(); toast(ga.dataset.gadd ? 'Жамғармага қўшилди' : 'Жамғармадан олинди');
    return;
  }
  const dn = t.closest('[data-dnew]'); if (dn) { openDebt('', dn.dataset.dnew); return; }
  const de = t.closest('[data-dedit]'); if (de) { openDebt(de.dataset.dedit); return; }
  const dp = t.closest('[data-dpay]');
  if (dp) {
    const d = S.set.debts.find(x => x.id === dp.dataset.dpay), inp = $(`[data-damt="${CSS.escape(dp.dataset.dpay)}"]`);
    const v = num(inp && inp.value);
    if (!d || !(v > 0)) { toast('Суммани киритинг'); return; }
    d.pays = [...(d.pays || []), { ts: Date.now(), amount: Math.min(v, remain(d)) }];
    await saveSet(); render(); toast(remain(d) <= 0 ? 'Қарз тўлиқ ёпилди' : 'Тўлов қўшилди');
  }
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  const el = e.target.closest('[data-bedit],[data-sedit]');
  if (el) el.click();
});
}

/* ===================== Ҳисоботлар ва карталар ===================== */
{
const H = window.H;
const { S, $, $$, esc, fmt, short, catOf, parts, range, inRange, sums, render, saveSet, toast, MON, WDS, pad2 } = H;
const DAY = 864e5;
const toUZS = (v, cur) => cur === 'USD' ? v * (+S.set.rate || 0) : v;
const ago = ts => { const m = Math.round((Date.now() - ts) / 6e4); return m < 60 ? `${Math.max(1, m)} дақ. олдин` : m < 1440 ? `${Math.round(m / 60)} соат олдин` : `${Math.round(m / 1440)} кун олдин`; };

/* ---------- Карталар ---------- */
function cardsInfo() {
  const m = {};
  for (const t of S.txs) {
    if (!t.card || t.bal == null || !isFinite(t.bal)) continue;
    const c = (m[t.card] = m[t.card] || { card: t.card, hist: [] });
    c.hist.push({ ts: t.ts, bal: t.bal, cur: t.balCur || t.cur });
  }
  return Object.values(m).map(c => {
    c.hist.sort((a, b) => a.ts - b.ts);
    const last = c.hist[c.hist.length - 1];
    return Object.assign(c, { bal: last.bal, cur: last.cur, ts: last.ts, name: S.set.cardNames[c.card] || '', off: !!(S.set.cardOff || {})[c.card] });
  }).sort((a, b) => toUZS(b.bal, b.cur) - toUZS(a.bal, a.cur));
}
function spark(hist, w, h) {
  const pts = hist.slice(-40);
  if (pts.length < 2) return '';
  const vals = pts.map(p => p.bal), mn = Math.min(...vals), mx = Math.max(...vals), sp = mx - mn || 1;
  const t0 = pts[0].ts, t1 = pts[pts.length - 1].ts, ts = t1 - t0 || 1;
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${((p.ts - t0) / ts * w).toFixed(1)},${(h - 2 - (p.bal - mn) / sp * (h - 4)).toFixed(1)}`).join('');
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>`;
}

/* ---------- Дашборд: карталар тасмаси ---------- */
const prevDash = H.dashExtra;
H.dashExtra = list => {
  if (prevDash) prevDash(list);
  const box = $('#dashCards'); if (!box) return;
  const cs = cardsInfo().filter(c => !c.off);
  if (!cs.length) { box.innerHTML = ''; return; }
  box.innerHTML = `<div class="cstrip" role="list">${cs.map(c => `<button class="cchip" role="listitem" data-gorep><span class="cn">${esc(c.name || 'Карта')} <span class="muted">*${esc(c.card)}</span></span><span class="cb num">${esc(fmt(c.bal, c.cur))}</span><span class="muted">${esc(ago(c.ts))}</span></button>`).join('')}</div>`;
};

/* ---------- Ҳисобот саҳифаси ---------- */
let rFrom = null, rTo = null;
const dIn = ts => { const d = new Date(ts); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); };
const dParse = (v, end) => { if (!v) return null; const [y, m, d] = v.split('-').map(Number); return end ? new Date(y, m - 1, d + 1).getTime() : new Date(y, m - 1, d).getTime(); };

function monthsBack(n) {
  const out = [], now = new Date();
  for (let k = n - 1; k >= 0; k--) {
    const s = new Date(now.getFullYear(), now.getMonth() - k, 1), e = new Date(now.getFullYear(), now.getMonth() - k + 1, 1);
    out.push({ s: s.getTime(), e: e.getTime(), label: MON[s.getMonth()].slice(0, 3) });
  }
  return out;
}

function renderOverview() {
  const allCards = cardsInfo(), cs = allCards.filter(c => !c.off), offs = allCards.filter(c => c.off), rate = +S.set.rate || 0;
  let h = '';

  // Карталар
  const tot = {}; cs.forEach(c => tot[c.cur] = (tot[c.cur] || 0) + c.bal);
  const stale = c => Date.now() - c.ts > 45 * 864e5;
  const cardRow = c => `<div class="cardrow${c.off ? ' off' : ''}"><div class="cl"><input class="cname" type="text" value="${esc(c.name)}" placeholder="Карта номи" aria-label="Карта *${esc(c.card)} номи" data-cname="${esc(c.card)}"><div class="muted">*${esc(c.card)} · охирги хабар ${esc(ago(c.ts))}</div>${!c.off && stale(c) ? '<div class="tag warn">45 кундан бери хабар йўқ — карта алмашганми?</div>' : ''}</div><div class="cr"><span class="num b">${esc(fmt(c.bal, c.cur))}</span>${c.off ? '' : spark(c.hist, 90, 28)}</div><button class="btn sm ctog ${c.off ? 'primary' : 'line'}" data-ctog="${esc(c.card)}">${c.off ? 'Фаоллаштириш' : 'Нофаол қилиш'}</button></div>`;
  h += `<div class="card"><h2>Карталар ва қолдиқлар</h2>${allCards.length ? (cs.map(cardRow).join('') || '<div class="muted">Фаол карта йўқ</div>')
    + (cs.length ? `<div class="totrow"><span>Жами (фаол карталар)</span><span class="num">${Object.entries(tot).map(([c, v]) => esc(fmt(v, c))).join(' + ')}</span></div>` : '')
    + (offs.length ? `<details class="raw"><summary>Нофаол карталар (${offs.length}) — жами суммага қўшилмайди</summary>${offs.map(cardRow).join('')}</details>` : '')
    + '<p class="muted" style="margin:10px 0 0">Карта қайта чиқарилган ёки ёпилган бўлса, «Нофаол қилиш»ни босинг: эски қолдиқ жами суммага, соф бойликка ва дашбордга қўшилмайди. Операциялар тарихи сақланиб қолади.</p>'
    : '<div class="muted">Банк хабарларидаги қолдиқ (💰, Qoldiq, Остаток) ўқилгандан сўнг карталар шу ерда пайдо бўлади.</div>'}</div>`;

  // Соф бойлик
  const debts = S.set.debts || [];
  const rem = d => d.amount - (d.pays || []).reduce((a, p) => a + p.amount, 0);
  const lent = debts.filter(d => d.kind === 'lent').reduce((a, d) => a + toUZS(Math.max(0, rem(d)), d.cur), 0);
  const borrowed = debts.filter(d => d.kind === 'borrowed').reduce((a, d) => a + toUZS(Math.max(0, rem(d)), d.cur), 0);
  const cardsUZS = cs.reduce((a, c) => a + toUZS(c.bal, c.cur), 0);
  const nw = cardsUZS + lent - borrowed;
  h += `<div class="card"><h2>Соф бойлик</h2><div class="nw num">${esc(fmt(nw, 'UZS'))}</div><div class="muted">Карталар ${esc(fmt(cardsUZS, 'UZS'))} + сизга қарзлар ${esc(fmt(lent, 'UZS'))} − сизнинг қарзларингиз ${esc(fmt(borrowed, 'UZS'))}${cs.some(c => c.cur === 'USD') ? ` · доллар курси ${rate}` : ''}</div><div class="fig sm" id="nwFig"><svg id="nwSvg" role="img" aria-label="Карталардаги жами қолдиқ динамикаси"></svg></div></div>`;

  // Пул оқими
  h += `<div class="card"><h2>Пул оқими — охирги 12 ой <small>${S.cur === 'USD' ? 'доллар' : 'сўм'}</small></h2><div class="fig" id="cfFig"><svg id="cfSvg" role="img" aria-label="Ойлик кирим ва чиқим"></svg></div><div class="legend dark"><span><i style="background:var(--out)"></i>Чиқим</span><span><i style="background:var(--in)"></i>Кирим</span><span><i class="ln"></i>Фарқ</span></div></div>`;

  // Иссиқлик харитаси
  const a = new Date(S.anchor), ms = new Date(a.getFullYear(), a.getMonth(), 1), dim = new Date(a.getFullYear(), a.getMonth() + 1, 0).getDate();
  const day = Array(dim).fill(0);
  S.txs.forEach(t => { if (t.dir !== 'out' || t.cur !== S.cur) return; const d = new Date(t.ts); if (d.getFullYear() === ms.getFullYear() && d.getMonth() === ms.getMonth()) day[d.getDate() - 1] += t.amount; });
  const mx = Math.max(1, ...day), lead = (ms.getDay() + 6) % 7;
  const cells = Array(lead).fill('<span class="hc e"></span>').concat(day.map((v, i) => {
    const k = v ? 0.15 + 0.85 * Math.sqrt(v / mx) : 0;
    return `<button class="hc" data-hday="${i + 1}" style="--k:${k.toFixed(2)}" aria-label="${i + 1}: ${esc(fmt(v, S.cur))}"><span>${i + 1}</span></button>`;
  }));
  const top3 = day.map((v, i) => [v, i + 1]).filter(x => x[0] > 0).sort((p, q) => q[0] - p[0]).slice(0, 3);
  h += `<div class="card"><h2>Иссиқлик харитаси <small>${esc(MON[ms.getMonth()])} ${ms.getFullYear()}</small></h2><div class="heat">${WDS.map(w => `<span class="hw">${w}</span>`).join('')}${cells.join('')}</div><div class="muted" style="margin-top:8px">${top3.length ? 'Энг кўп сарфланган кунлар: ' + top3.map(([v, d]) => `${d}-${esc(MON[ms.getMonth()])} — ${esc(fmt(v, S.cur))}`).join('; ') : 'Бу ойда чиқим йўқ'}. Кунни босинг — операциялар очилади.</div></div>`;

  // Ихтиёрий оралиқ
  const today = new Date();
  if (rFrom == null) { rFrom = new Date(today.getFullYear(), today.getMonth(), 1).getTime(); rTo = today.getTime(); }
  const r = { s: dParse(dIn(rFrom)), e: dParse(dIn(rTo), true) };
  const list = S.txs.filter(t => inRange(t, r)), sm = sums(list, S.cur);
  const cm = {}; list.forEach(t => { if (t.cur === S.cur && t.dir === 'out') parts(t).forEach(p => cm[p.cat] = (cm[p.cat] || 0) + p.amount); });
  const rows = Object.entries(cm).sort((p, q) => q[1] - p[1]), topv = rows.length ? rows[0][1] : 1;
  const days = Math.max(1, Math.round((r.e - r.s) / DAY));
  h += `<div class="card"><h2>Ихтиёрий оралиқ</h2><div class="two"><div class="field"><label for="rFrom">Бошланиши</label><input id="rFrom" type="date" value="${dIn(rFrom)}"></div><div class="field"><label for="rTo">Тугаши</label><input id="rTo" type="date" value="${dIn(rTo)}"></div></div>
    <div class="p2p"><div><div class="muted">Чиқим</div><div class="v o num">${esc(fmt(sm.o, S.cur))}</div></div><div><div class="muted">Кирим</div><div class="v i num">${esc(fmt(sm.i, S.cur))}</div></div></div>
    <div class="muted" style="margin:8px 0 4px">Фарқ: ${esc(fmt(sm.n, S.cur, true))} · кунига ўртача чиқим ${esc(fmt(sm.o / days, S.cur))} · ${list.length} та операция</div>
    ${rows.map(([id, v]) => { const c = catOf(id); return `<div class="crow"><span class="nm"><i style="background:${c.c}"></i>${esc(c.n)}</span><span class="am num">${esc(fmt(v, S.cur))}<span class="pc">${Math.round(v / (sm.o || 1) * 100)}%</span></span><span class="bar"><b style="width:${(v / topv * 100).toFixed(1)}%;background:${c.c}"></b></span></div>`; }).join('')}</div>`;

  $('#repContent').innerHTML = h;
  requestAnimationFrame(drawRep);
}

/* ---------- Ҳисобот: ички бўлимлар ---------- */
let repTab = 'forecast';
const REP_TABS = [['forecast', 'Прогноз'], ['year', '12 ой'], ['over', 'Карталар']];
function renderRep() {
  $('#repBody').innerHTML = `<div class="subtabs" id="repTabs" role="group" aria-label="Ҳисобот бўлимлари">${REP_TABS.map(([k, n]) => `<button data-rt="${k}" aria-pressed="${repTab === k}">${n}</button>`).join('')}</div>
    <div class="curs rcur" role="group" aria-label="Ҳисобот валютаси"><button class="chip" data-rc="UZS" aria-pressed="${S.cur === 'UZS'}">Сўм</button><button class="chip" data-rc="USD" aria-pressed="${S.cur === 'USD'}">Доллар</button></div>
    <div id="repContent"></div>`;
  $('#periodBar').classList.toggle('hide', repTab !== 'over');
  if (repTab === 'over') renderOverview();
  else if (H.renderAnalytics) H.renderAnalytics(repTab, $('#repContent'));
}
H.renderRep = renderRep;
H.setRepTab = t => { repTab = t; };

function drawRep() {
  const cf = $('#cfSvg'), nwS = $('#nwSvg');
  if (cf && cf.clientWidth) {
    const W = cf.clientWidth, Hh = cf.clientHeight, pb = 22, pt = 14, ms = monthsBack(12);
    const data = ms.map(m => { const l = S.txs.filter(t => inRange(t, m)); return sums(l, S.cur); });
    const mx = Math.max(1, ...data.map(d => Math.max(d.o, d.i)));
    const step = W / 12, bw = Math.max(2, Math.min(12, step * 0.3)), y = v => pt + (Hh - pt - pb) * (1 - v / mx);
    let g = `<line x1="0" x2="${W}" y1="${y(0)}" y2="${y(0)}" stroke="var(--line)"/><text x="${W}" y="${pt - 2}" text-anchor="end" font-size="11" fill="var(--mute)">${esc(short(mx, S.cur))}</text>`;
    const pts = [];
    data.forEach((d, i) => {
      const cx = step * i + step / 2;
      if (d.o) g += `<rect x="${cx - bw - 1}" y="${y(d.o)}" width="${bw}" height="${y(0) - y(d.o)}" rx="2" fill="var(--out)"><title>${esc(fmt(d.o, S.cur))}</title></rect>`;
      if (d.i) g += `<rect x="${cx + 1}" y="${y(d.i)}" width="${bw}" height="${y(0) - y(d.i)}" rx="2" fill="var(--in)"><title>${esc(fmt(d.i, S.cur))}</title></rect>`;
      pts.push([cx, y(Math.max(0, d.n))]);
      if (W >= 360 || i % 2 === 0) g += `<text x="${cx}" y="${Hh - 5}" text-anchor="middle" font-size="11" fill="var(--mute)">${esc(ms[i].label)}</text>`;
    });
    g += `<path d="${pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ',' + p[1].toFixed(1)).join('')}" fill="none" stroke="var(--ink)" stroke-width="1.6" stroke-dasharray="3 3"/>`;
    cf.innerHTML = g;
  }
  if (nwS && nwS.clientWidth) {
    const W = nwS.clientWidth, Hh = nwS.clientHeight, cs = cardsInfo().filter(c => !c.off), all = monthsBack(12);
    if (!cs.length) { nwS.innerHTML = ''; return; }
    const allVals = all.map(m => cs.reduce((a, c) => { let b = null; for (const p of c.hist) { if (p.ts < m.e) b = p; else break; } return a + (b ? toUZS(b.bal, b.cur) : 0); }, 0));
    // Қолдиқ маълумоти бўлмаган бошланғич ойларни кўрсатмаймиз
    const first = Math.max(0, allVals.findIndex(v => v > 0));
    const ms = all.slice(first), vals = allVals.slice(first), n = vals.length;
    const mx = Math.max(1, ...vals), mn = Math.min(...vals), sp = mx - mn || 1, step = W / Math.max(n, 2);
    const y = v => 6 + (Hh - 28) * (1 - (v - mn) / sp);
    let g = `<path d="${vals.map((v, i) => (i ? 'L' : 'M') + (step * i + step / 2).toFixed(1) + ',' + y(v).toFixed(1)).join('')}" fill="none" stroke="var(--in)" stroke-width="2"/>`;
    vals.forEach((v, i) => { g += `<circle cx="${step * i + step / 2}" cy="${y(v)}" r="2.5" fill="var(--in)"><title>${esc(ms[i].label)}: ${esc(fmt(v, 'UZS'))}</title></circle>`; if (n <= 7 || W >= 360 || i % 2 === 0) g += `<text x="${step * i + step / 2}" y="${Hh - 4}" text-anchor="middle" font-size="11" fill="var(--mute)">${esc(ms[i].label)}</text>`; });
    if (n === 1) g += `<text x="${W / 2}" y="${(Hh - 20) / 2}" text-anchor="middle" font-size="12" fill="var(--mute)">Динамика бир неча ойдан сўнг кўринади</text>`;
    nwS.innerHTML = g;
  }
}
const ro = new ResizeObserver(() => { if (S.view === 'rep') drawRep(); });
ro.observe(document.body);

document.addEventListener('change', async e => {
  const n = e.target.closest('[data-cname]');
  if (n) { const v = n.value.trim(); if (v) S.set.cardNames[n.dataset.cname] = v; else delete S.set.cardNames[n.dataset.cname]; await saveSet(); toast('Карта номи сақланди'); return; }
  if (e.target.id === 'rFrom' || e.target.id === 'rTo') {
    const f = dParse($('#rFrom').value), t = dParse($('#rTo').value);
    if (f && t && f <= t) { rFrom = f; rTo = t; renderRep(); } else toast('Санани тўғри танланг');
  }
});
document.addEventListener('click', e => {
  const ct = e.target.closest('[data-ctog]');
  if (ct) {
    const k = ct.dataset.ctog; S.set.cardOff = S.set.cardOff || {};
    if (S.set.cardOff[k]) delete S.set.cardOff[k]; else S.set.cardOff[k] = true;
    saveSet(); renderRep(); toast(S.set.cardOff[k] ? `*${k} нофаол қилинди — қолдиғи ҳисобга олинмайди` : `*${k} фаоллаштирилди`);
    return;
  }
  const rc = e.target.closest('[data-rc]'); if (rc) { S.cur = rc.dataset.rc; renderRep(); return; }
  const rt = e.target.closest('[data-rt]'); if (rt) { repTab = rt.dataset.rt; renderRep(); return; }
  if (e.target.closest('[data-gorep]')) { repTab = 'over'; S.view = 'rep'; render(); window.scrollTo(0, 0); return; }
  const d = e.target.closest('[data-hday]');
  if (d) { const a = new Date(S.anchor); S.anchor = new Date(a.getFullYear(), a.getMonth(), +d.dataset.hday, 12); S.period = 'day'; S.view = 'ops'; render(); window.scrollTo(0, 0); }
});
}

/* ===================== Импорт ва экспорт ===================== */
{
const H = window.H;
const { S, P, $, $$, esc, fmt, catOf, range, inRange, toast, openSheet, closeSheets, addTxs, focusAdded, undoLast, saveBlob, dayKey, pad2 } = H;

/* ---------- CSV экспорт ---------- */
function csvCell(v) { v = String(v == null ? '' : v); return /[;"\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
function exportCsv(all) {
  const r = range(S.period, S.anchor);
  const list = S.txs.filter(t => all || inRange(t, r)).sort((a, b) => a.ts - b.ts);
  if (!list.length) { toast('Экспорт учун операция йўқ'); return; }
  const head = ['Сана', 'Вақт', 'Йўналиш', 'Сумма', 'Валюта', 'Тоифа', 'Дўкон / шахс', 'Карта', 'Теглар', 'Изоҳ', 'Манба'];
  const rows = list.map(t => {
    const d = new Date(t.ts);
    const amt = (t.dir === 'out' ? -t.amount : t.amount).toFixed(2).replace('.', ',');
    return [d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()), pad2(d.getHours()) + ':' + pad2(d.getMinutes()), t.dir === 'out' ? 'Чиқим' : 'Кирим', amt, t.cur, catOf(t.cat).n, t.merchant, t.card ? '*' + t.card : '', (t.tags || []).join(', '), t.note, t.src].map(csvCell).join(';');
  });
  const name = 'hamyon-' + (all ? 'hammasi' : dayKey(r.s)) + '.csv';
  if (saveBlob(name, '﻿' + [head.join(';')].concat(rows).join('\r\n'), 'text/csv;charset=utf-8')) toast(`${list.length} та операция экспорт қилинди`);
}

/* ---------- Ёрдамчилар ---------- */
function parseAmount(s) {
  s = String(s == null ? '' : s).trim();
  if (!s) return NaN;
  const neg = /^\(.*\)$/.test(s) || /^[-−–]/.test(s) || /[-−]$/.test(s);
  const v = P.toNum(s.replace(/[^\d.,\s]/g, '').trim());
  return neg ? -v : v;
}
function parseDateAny(s) {
  s = String(s || '').trim();
  let m;
  if ((m = s.match(/^(\d{4})(\d{2})(\d{2})(\d{2})?(\d{2})?/)) && !/[-./]/.test(s.slice(0, 8))) return new Date(+m[1], +m[2] - 1, +m[3], m[4] ? +m[4] : 12, m[5] ? +m[5] : 0).getTime();
  if ((m = s.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?/))) return new Date(+m[1], +m[2] - 1, +m[3], m[4] ? +m[4] : 12, m[5] ? +m[5] : 0).getTime();
  if ((m = s.match(/^(\d{1,2})[-./](\d{1,2})[-./'](\d{2,4})(?:[ ,T]+(\d{1,2}):(\d{2}))?/))) {
    let a = +m[1], b = +m[2], y = +m[3]; if (y < 100) y += 2000;
    let d = a, mo = b;
    if (s.includes('/') && a <= 12 && b > 12) { d = b; mo = a; } // АҚШ шакли: ой/кун
    return new Date(y, mo - 1, d, m[4] ? +m[4] : 12, m[5] ? +m[5] : 0).getTime();
  }
  const t = Date.parse(s);
  return isNaN(t) ? NaN : t;
}
function splitCsv(text) {
  const first = text.split(/\r?\n/).find(l => l.trim()) || '';
  const delim = [';', '\t', ','].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; continue; }
    if (ch === '"') q = true;
    else if (ch === delim) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); if (row.some(c => c.trim())) rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  row.push(cell); if (row.some(c => c.trim())) rows.push(row);
  return rows;
}
function mkTx(ts, signed, desc, cur, extraCat) {
  if (!isFinite(ts) || !isFinite(signed) || !signed) return null;
  const dir = signed < 0 ? 'out' : 'in', text = String(desc || '').trim();
  const kind = /(perevod|перевод|p2p|o['ʻ’]?tkazma|ўтказма|transfer|card2card)/i.test(text) ? 'p2p' : /(snyat|снят|наличн|naqd|atm|банкомат)/i.test(text) ? 'cash' : 'buy';
  let cat = P.categorize(text, text, dir, kind, S.set.rules);
  if (extraCat) { const f = Object.values(H.CAT).find(c => c.dir === dir && c.n.toLowerCase() === String(extraCat).toLowerCase()); if (f) cat = f.id; }
  return { ts, amount: Math.round(Math.abs(signed) * 100) / 100, cur: /usd|\$/i.test(cur || '') ? 'USD' : 'UZS', dir, cat, merchant: text.slice(0, 40), raw: text, src: 'import', hash: P.hash('imp|' + dayKey(ts) + '|' + signed + '|' + text) };
}

/* ---------- OFX / QIF ---------- */
function parseOfx(text) {
  const cur = (text.match(/<CURDEF>\s*([A-Z]{3})/i) || [])[1] || 'UZS';
  return text.split(/<STMTTRN>/i).slice(1).map(b => {
    const g = tag => { const m = b.match(new RegExp('<' + tag + '>\\s*([^<\\r\\n]*)', 'i')); return m ? m[1].trim() : ''; };
    return mkTx(parseDateAny(g('DTPOSTED')), parseAmount(g('TRNAMT')), [g('NAME'), g('MEMO')].filter(Boolean).join(' — '), cur);
  }).filter(Boolean);
}
function parseQif(text) {
  return text.split(/^\^\s*$/m).map(rec => {
    const f = {}; rec.split(/\r?\n/).forEach(l => { if (l.length > 1 && !l.startsWith('!')) f[l[0]] = (f[l[0]] ? f[l[0]] + ' ' : '') + l.slice(1).trim(); });
    if (!f.D || !(f.T || f.U)) return null;
    return mkTx(parseDateAny(f.D.replace("'", '/')), parseAmount(f.T || f.U), [f.P, f.M].filter(Boolean).join(' — '), '', f.L);
  }).filter(Boolean);
}

/* ---------- CSV: устунларни мослаш ---------- */
const GUESS = {
  date: /(date|дата|sana|сана|время|time|posted)/i,
  amount: /(amount|сумма|summa|miqdor|миқдор|sum\b)/i,
  desc: /(desc|описан|назнач|payee|name|merchant|tavsif|тавсиф|дўкон|контраг|izoh|изоҳ|memo|note|comment)/i,
  debit: /(debit|расход|chiqim|чиқим|списан|withdraw|out)/i,
  credit: /(credit|приход|kirim|кирим|зачисл|deposit|in\b)/i,
  cur: /(currency|валюта|valyuta|cur)/i,
  cat: /(category|категор|toifa|тоифа)/i
};
function openCsvMap(rows, name) {
  const head = rows[0], body = rows.slice(1);
  const pick = re => { const i = head.findIndex(h => re.test(h)); return i; };
  const g = { date: pick(GUESS.date), amount: pick(GUESS.amount), desc: pick(GUESS.desc), debit: pick(GUESS.debit), credit: pick(GUESS.credit), cur: pick(GUESS.cur), cat: pick(GUESS.cat) };
  if (g.debit === g.amount) g.debit = -1;
  if (g.credit === g.amount) g.credit = -1;
  const opt = (sel, req) => (req ? '' : '<option value="-1">— йўқ —</option>') + head.map((h, i) => `<option value="${i}"${i === sel ? ' selected' : ''}>${esc(h || ('Устун ' + (i + 1)))} — ${esc(String(body[0] && body[0][i] || '').slice(0, 18))}</option>`).join('');
  $('#gTitle').textContent = 'Импорт: устунларни мослаш';
  $('#gBody').innerHTML = `<form id="mapF"><p class="muted">${esc(name)} · ${body.length} та қатор</p>
    <div class="field"><label for="mDate">Сана</label><select id="mDate">${opt(g.date, true)}</select></div>
    <div class="field"><label for="mAmt">Сумма (манфий — чиқим)</label><select id="mAmt">${opt(g.amount)}</select></div>
    <div class="two"><div class="field"><label for="mDeb">Ёки: чиқим устуни</label><select id="mDeb">${opt(g.debit)}</select></div><div class="field"><label for="mCre">Кирим устуни</label><select id="mCre">${opt(g.credit)}</select></div></div>
    <div class="field"><label for="mDesc">Тавсиф / дўкон</label><select id="mDesc">${opt(g.desc)}</select></div>
    <div class="two"><div class="field"><label for="mCur">Валюта устуни</label><select id="mCur">${opt(g.cur)}</select></div><div class="field"><label for="mCurD">Ёки ҳаммаси</label><select id="mCurD"><option value="UZS">Сўм</option><option value="USD">Доллар</option></select></div></div>
    <div class="field"><label for="mCat">Тоифа устуни (ихтиёрий)</label><select id="mCat">${opt(g.cat)}</select></div>
    <label class="chk"><input type="checkbox" id="mAllOut"> Барча суммалар — чиқим (белгисиз бўлса)</label>
    <button class="btn primary" type="submit" style="width:100%">Импорт қилиш</button></form>`;
  $('#mapF').onsubmit = async e => {
    e.preventDefault();
    const v = id => +$(id).value, c = { date: v('#mDate'), amount: v('#mAmt'), debit: v('#mDeb'), credit: v('#mCre'), desc: v('#mDesc'), cur: v('#mCur'), cat: v('#mCat') };
    const allOut = $('#mAllOut').checked, curD = $('#mCurD').value;
    if (c.amount < 0 && c.debit < 0 && c.credit < 0) { toast('Сумма устунини танланг'); return; }
    const list = body.map(r => {
      let signed;
      if (c.amount >= 0) { signed = parseAmount(r[c.amount]); if (allOut && signed > 0) signed = -signed; }
      else { const d = Math.abs(parseAmount(r[c.debit])) || 0, k = Math.abs(parseAmount(r[c.credit])) || 0; signed = k - d; }
      return mkTx(parseDateAny(r[c.date]), signed, c.desc >= 0 ? r[c.desc] : '', c.cur >= 0 ? r[c.cur] : curD, c.cat >= 0 ? r[c.cat] : '');
    }).filter(Boolean);
    await finish(list, body.length);
  };
  openSheet('#gSheet');
}
async function finish(list, total) {
  if (!list.length) { toast('Файлдан операция топилмади'); return; }
  const fresh = await addTxs(list, 'import');
  closeSheets();
  if (fresh.length) { focusAdded(fresh); toast(`${fresh.length} та операция импорт қилинди` + (total && total > fresh.length ? ` (${total - fresh.length} таси ўтказилди)` : ''), 'Бекор қилиш', undoLast); }
  else toast('Бу операциялар аввал импорт қилинган');
}
async function importFile(f) {
  const text = await f.text();
  const name = f.name || 'файл';
  if (/<STMTTRN>/i.test(text) || /\.(ofx|qfx)$/i.test(name)) return finish(parseOfx(text));
  if (/^!Type:/im.test(text) || /\.qif$/i.test(name)) return finish(parseQif(text));
  if (/^\s*\{/.test(text)) { toast('Бу захира нусха файли — «Захирадан тиклаш» тугмасидан фойдаланинг'); return; }
  const rows = splitCsv(text.replace(/^﻿/, ''));
  if (rows.length < 2) { toast('Файлни ўқиб бўлмади'); return; }
  openCsvMap(rows, name);
}

/* ---------- Созламалар картаси ---------- */
function renderIo() {
  const box = $('#ioCard'); if (!box) return;
  box.innerHTML = `<h2>Импорт ва экспорт</h2>
    <div class="srow"><span><b>CSV экспорт</b><div class="muted">Excel ва Google Sheets'да очилади</div></span><span class="acts"><button class="btn sm line" data-exp="cur">Жорий давр</button><button class="btn sm line" data-exp="all">Ҳаммаси</button></span></div>
    <div class="srow"><span><b>Импорт</b><div class="muted">Банк кўчирмаси: CSV, Excel'дан сақланган CSV, OFX/QFX, QIF, Firefly III, GnuCash ва бошқа иловалар экспорти</div></span><label class="btn sm primary upl">Файл танлаш<input type="file" id="impFile" accept=".csv,.txt,.tsv,.ofx,.qfx,.qif" class="hide"></label></div>
    <details class="raw"><summary>Бошқа телефонга кўчириш</summary><p>Маълумотлар фақат шу телефонда сақланади ва ҳеч қаерга юборилмайди. Бошқа қурилмага ўтказиш учун «Захира нусха олиш» тугмасини босинг, файлни ўзингизга (масалан, Telegram'даги «Избранное»га) юборинг ва янги қурилмада «Захирадан тиклаш» орқали очинг.</p></details>`;
  $('#impFile').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (f) { try { await importFile(f); } catch (er) { toast('Файлни ўқиб бўлмади'); } } };
}
document.addEventListener('click', e => { const b = e.target.closest('[data-exp]'); if (b) exportCsv(b.dataset.exp === 'all'); });
const prevSet = H.renderSetExtra;
H.renderSetExtra = () => { if (prevSet) prevSet(); renderIo(); };
H._io = { parseDateAny, parseAmount, splitCsv, parseOfx, parseQif };
}

/* ===================== Таҳлил: гибрид прогноз ва 12 ойлик динамика =====================
   Модель (телефонда, офлайн):
   1) Доимий тўловлар — «Обуналар» рўйхатидан, кутилаётган санаси бўйича (Actual Budget'даги каби).
   2) Ўзгарувчан харажатлар — ҳар бир тоифа учун ойлик қатор, экспоненциал силлиқлаш
      (охирги ойларга кўпроқ вазн). 12 ойлик тарих бўлса — ўтган йилнинг шу ойи мавсумийлик сифатида.
   3) Жорий ой — ойнинг ўтган кунларидаги сарф суръати тарихий даража билан аралаштирилади.
   4) Ишонч оралиғи — ҳар бир тоифанинг ўтган хатоларидан (80%).                                    */
{
const H = window.H;
const { S, $, esc, fmt, catOf, parts, render, MON } = H;
const DAY = 864e5;
const ALPHA = 0.45;
const Z80 = 1.28;

const mIdx = ts => { const d = new Date(ts); return d.getFullYear() * 12 + d.getMonth(); };
const mStart = i => new Date(Math.floor(i / 12), i % 12, 1).getTime();
const mDays = i => new Date(Math.floor(i / 12), i % 12 + 1, 0).getDate();
const mName = i => MON[i % 12] + ' ' + Math.floor(i / 12);
const mShort = i => MON[i % 12].slice(0, 3);
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
const sdev = a => { if (a.length < 2) return 0; const m = mean(a); return Math.sqrt(mean(a.map(x => (x - m) ** 2))); };
const pct = (a, b) => b > 0 ? Math.round((a - b) / b * 100) : null;

/* ---------- Маълумотни ойлар бўйича йиғиш ---------- */
function recurringMatch(t, recs) {
  if (t.dir !== 'out' || !t.merchant) return false;
  const m = t.merchant.toLowerCase();
  return recs.some(r => r.match && r.cur === t.cur && m.includes(r.match));
}
function collect(cur) {
  const recs = (S.set.recurring || []).filter(r => r.cur === cur);
  const cats = {}, fixed = {}, income = {}, total = {};
  let first = Infinity;
  for (const t of S.txs) {
    if (t.cur !== cur) continue;
    const k = mIdx(t.ts);
    first = Math.min(first, k);
    if (t.dir === 'in') { income[k] = (income[k] || 0) + t.amount; continue; }
    total[k] = (total[k] || 0) + t.amount;
    if (recurringMatch(t, recs)) { fixed[k] = (fixed[k] || 0) + t.amount; continue; }
    for (const p of parts(t)) (cats[p.cat] = cats[p.cat] || {})[k] = (cats[p.cat][k] || 0) + p.amount;
  }
  return { first, cats, fixed, income, total, recs };
}
const series = (map, from, to) => { const a = []; for (let k = from; k <= to; k++) a.push((map && map[k]) || 0); return a; };

/* ---------- Экспоненциал силлиқлаш ---------- */
function smooth(xs) {
  if (!xs.length) return { level: 0, sd: 0 };
  let L = mean(xs.slice(0, Math.min(3, xs.length)));
  const errs = [];
  for (const x of xs) { errs.push(x - L); L = ALPHA * x + (1 - ALPHA) * L; }
  const sd = errs.length > 1 ? Math.sqrt(mean(errs.map(e => e * e))) : L * 0.4;
  return { level: Math.max(0, L), sd };
}
// Ўтган йилнинг шу ойи бўйича мавсумий коэффициент (камида 12 ой тарих бўлса)
// Мавсумий прогноз: охирги 12 ой ўртачаси × ўтган йил шу ойнинг нисбати.
// Натижа силлиқланган даража билан аралаштирилади (65% / 35%).
function seasonal(map, target, first, last) {
  const ly = target - 12;
  if (ly < first || last - first + 1 < 12) return null;
  const base = mean(series(map, last - 11, last));
  if (!(base > 0)) return null;
  const s = Math.min(3, Math.max(0.3, (map[ly] || 0) / base));
  return { s, base };
}
const blend = (level, se) => se ? 0.65 * se.base * se.s + 0.35 * level : level;

/* ---------- Прогноз ---------- */
function forecast(cur) {
  const now = Date.now(), ci = mIdx(now), D = collect(cur);
  if (!isFinite(D.first)) return null;
  const lastFull = ci - 1, n = Math.max(0, lastFull - D.first + 1);
  const dim = mDays(ci), elapsed = Math.max(1, (now - mStart(ci)) / DAY), frac = Math.min(1, elapsed / dim);
  const rows = [];
  let varNext = 0, varCurRest = 0, var2 = 0;
  for (const [cat, map] of Object.entries(D.cats)) {
    const xs = n ? series(map, D.first, lastFull) : [];
    const sm = smooth(xs);
    const mtd = map[ci] || 0;
    // жорий ой: ўтган кунлар суръати + тарихий даража
    const hist = n ? sm.level : (frac > 0 ? mtd / frac : mtd);
    const rate = frac * (mtd / elapsed) + (1 - frac) * (hist / dim);
    const curProj = mtd + rate * Math.max(0, dim - elapsed);
    // кейинги ой: тарих + (ой ярмидан ўтган бўлса) жорий ой прогнози
    const xs2 = frac >= 0.4 ? xs.concat([curProj]) : xs;
    const sm2 = xs2.length ? smooth(xs2) : { level: curProj, sd: curProj * 0.5 };
    const se = seasonal(map, ci + 1, D.first, lastFull);
    const next = Math.max(0, blend(sm2.level, se));
    const sf = sm2.level > 0 ? next / sm2.level : 1;
    if (next < 1 && curProj < 1) continue;
    const last3 = series(map, lastFull - 2, lastFull), prev3 = series(map, lastFull - 5, lastFull - 3);
    rows.push({ cat, next, curProj, mtd, sd: sm2.sd * Math.max(1, sf), sf: se ? se.s : 1, lastMonth: n ? (map[lastFull] || 0) : null, avg3: n ? mean(last3.slice(-Math.min(3, n))) : null, trend: n >= 6 ? pct(mean(last3), mean(prev3)) : null, ly: map[ci + 1 - 12] || 0 });
    varNext += next; varCurRest += Math.max(0, curProj - mtd); var2 += (sm2.sd * Math.max(1, sf)) ** 2;
  }
  rows.sort((a, b) => b.next - a.next);
  // доимий тўловлар
  const nextS = mStart(ci + 1), nextE = mStart(ci + 2);
  const fixedNextList = H.recurringIn ? H.recurringIn(nextS, nextE).filter(x => x.r.cur === cur) : [];
  const fixedNext = fixedNextList.reduce((a, x) => a + x.r.amount, 0);
  const fixedCurRest = H.recurringIn ? H.recurringIn(now, mStart(ci + 1)).filter(x => x.r.cur === cur).reduce((a, x) => a + x.r.amount, 0) : 0;
  const spentCur = D.total[ci] || 0;
  let sd = Math.sqrt(var2);
  if (n < 3) sd *= 1.5;
  const nextTotal = varNext + fixedNext;
  const incXs = n ? series(D.income, D.first, lastFull) : [];
  const incNext = incXs.length ? smooth(incXs).level : (D.income[ci] || 0);
  return {
    n, ci, frac, rows, fixedNext, fixedNextList, spentCur,
    curEnd: spentCur + varCurRest + fixedCurRest,
    next: nextTotal, low: Math.max(fixedNext, nextTotal - Z80 * sd), high: nextTotal + Z80 * sd,
    incNext, incCur: D.income[ci] || 0, backtest: backtest(D, lastFull)
  };
}
// Ўтган ойларда модель қанчалик адашганини текшириш (умумий чиқим бўйича)
function backtest(D, lastFull) {
  const errs = [];
  for (let k = Math.max(D.first + 2, lastFull - 5); k <= lastFull; k++) {
    const xs = series(D.total, D.first, k - 1), act = D.total[k] || 0;
    if (xs.length < 2 || act <= 0) continue;
    const pred = blend(smooth(xs).level, seasonal(D.total, k, D.first, k - 1));
    errs.push(Math.abs(pred - act) / act);
  }
  return errs.length >= 2 ? { mape: Math.round(mean(errs) * 100), k: errs.length } : null;
}
function confidence(n) {
  if (n === 0) return ['Жуда кам маълумот', 'Ҳали тўлиқ ой йўқ — фақат жорий ой суръати асосида. Эски SMS\'ларни импорт қилсангиз, прогноз аниқлашади.'];
  if (n < 3) return ['Кам маълумот', `${n} ойлик тарих бор. 3 ойдан сўнг прогноз анча ишончли бўлади.`];
  if (n < 6) return ['Ўртача ишончлилик', `${n} ойлик тарих асосида.`];
  return ['Яхши ишончлилик', `${n} ойлик тарих асосида${n >= 12 ? ', мавсумийлик ҳисобга олинган' : ''}.`];
}

/* ---------- Прогноз саҳифаси ---------- */
function renderForecast(box) {
  const cur = S.cur, f = forecast(cur);
  if (!f) { box.innerHTML = '<div class="card empty"><h2>Маълумот йўқ</h2><p>Прогноз учун камида бир неча операция керак.</p></div>'; return; }
  const [cl, cd] = confidence(f.n);
  const nm = mName(f.ci + 1), cm = mName(f.ci);
  const net = f.incNext - f.next;
  let h = `<div class="card fc"><div class="muted">${esc(nm[0].toUpperCase() + nm.slice(1))} учун кутилаётган чиқим</div>
    <div class="fcbig num">≈ ${esc(fmt(f.next, cur))}</div>
    <div class="fcrange num">${esc(fmt(f.low, cur))} — ${esc(fmt(f.high, cur))} <small>(80% эҳтимол)</small></div>
    <div class="fcbar"><i style="left:${(f.low / f.high * 100).toFixed(1)}%;width:${(100 - f.low / f.high * 100).toFixed(1)}%"></i><b style="left:${(f.next / f.high * 100).toFixed(1)}%"></b></div>
    <div class="fcgrid"><div><div class="muted">Доимий тўловлар</div><div class="num v">${esc(fmt(f.fixedNext, cur))}</div></div><div><div class="muted">Ўзгарувчан</div><div class="num v">${esc(fmt(f.next - f.fixedNext, cur))}</div></div><div><div class="muted">Кутилаётган кирим</div><div class="num v i">${esc(fmt(f.incNext, cur))}</div></div><div><div class="muted">Тахминий сальдо</div><div class="num v ${net >= 0 ? 'i' : 'o'}">${esc(fmt(net, cur, true))}</div></div></div>
    <div class="conf"><span class="tag ${f.n >= 6 ? 'ok' : f.n >= 3 ? '' : 'warn'}">${esc(cl)}</span> <span class="muted">${esc(cd)}</span></div>
    ${f.backtest ? `<div class="muted" style="margin-top:6px">Текширув: ўтган ${f.backtest.k} ойда модел ўртача ±${f.backtest.mape}% адашган.</div>` : ''}</div>`;

  h += `<div class="card"><h2>Бу ой охиригача <small>${esc(cm)}</small></h2>
    <div class="fcgrid two2"><div><div class="muted">Ҳозиргача сарфланди</div><div class="num v">${esc(fmt(f.spentCur, cur))}</div></div><div><div class="muted">Ой охирида тахминан</div><div class="num v o">${esc(fmt(f.curEnd, cur))}</div></div></div>
    <div class="prog"><b style="width:${Math.min(100, f.spentCur / (f.curEnd || 1) * 100).toFixed(1)}%"></b></div>
    <div class="muted">Ойнинг ${Math.round(f.frac * 100)}% ўтди. Ҳисоб: шу ойдаги кунлик сарф суръати + одатдаги даражангиз + ҳали тўланмаган доимий тўловлар.</div></div>`;

  if (f.fixedNextList.length) h += `<div class="card"><h2>Кутилаётган доимий тўловлар</h2>${f.fixedNextList.sort((a, b) => a.d - b.d).map(x => `<div class="li"><div><b>${esc(x.r.name)}</b><div class="muted">${new Date(x.d).getDate()}-${esc(MON[new Date(x.d).getMonth()])} · ${esc(catOf(x.r.cat).n)}</div></div><span class="num">${esc(fmt(x.r.amount, cur))}</span></div>`).join('')}</div>`;

  if (f.rows.length) {
    const top = f.rows[0].next || 1;
    h += `<div class="card"><h2>Тоифалар бўйича прогноз</h2><div class="muted" style="margin-bottom:6px">${esc(nm)} учун, ҳар бир тоифа нимага асосланганини босиб кўринг</div>${f.rows.slice(0, 12).map(r => {
      const c = catOf(r.cat);
      const tr = r.trend == null ? '' : `<span class="trend ${r.trend > 5 ? 'up' : r.trend < -5 ? 'down' : ''}">${r.trend > 5 ? '↑' : r.trend < -5 ? '↓' : '→'} ${r.trend > 0 ? '+' : ''}${r.trend}%</span>`;
      const why = [r.avg3 != null ? `охирги ойлар ўртачаси ${fmt(r.avg3, cur)}` : 'фақат жорий ой суръати', r.lastMonth != null ? `ўтган ой ${fmt(r.lastMonth, cur)}` : '', f.frac >= 0.4 ? `бу ой тахминан ${fmt(r.curProj, cur)}` : '', r.sf !== 1 ? `ўтган йил шу ойда ${fmt(r.ly, cur)} (одатдагидан ×${r.sf.toFixed(2)})` : ''].filter(Boolean).join(' · ');
      return `<details class="fcrow"><summary><span class="nm"><i style="background:${c.c}"></i>${esc(c.n)}</span><span class="am num">≈ ${esc(fmt(r.next, cur))} ${tr}</span><span class="bar"><b style="width:${(r.next / top * 100).toFixed(1)}%;background:${c.c}"></b></span></summary><div class="muted why">${esc(why)}</div></details>`;
    }).join('')}</div>`;
  }
  h += `<details class="raw card"><summary>Прогноз қандай ҳисобланади?</summary><p>Гибрид модел ишлатилади. Доимий тўловлар (Режа → Обуналар) кутилаётган санаси бўйича тўлиқ қўшилади. Ўзгарувчан харажатлар ҳар бир тоифа учун алоҳида экспоненциал силлиқлаш билан ҳисобланади: охирги ойларга кўпроқ вазн берилади. 12 ойлик тарих тўплангач, ўтган йилнинг шу ойи мавсумийлик сифатида қўшилади. Жорий ой ўртасидан ўтган бўлса, бу ойнинг суръати ҳам ҳисобга олинади. Оралиқ ҳар бир тоифанинг ўтган ойлардаги хатосидан олинади. Ҳамма ҳисоб телефонда бажарилади, маълумот ҳеч қаерга юборилмайди.</p></details>`;
  box.innerHTML = h;
}

/* ---------- 12 ойлик таҳлил ---------- */
function renderYear(box) {
  const cur = S.cur, now = Date.now(), ci = mIdx(now), D = collect(cur);
  if (!isFinite(D.first)) { box.innerHTML = '<div class="card empty"><h2>Маълумот йўқ</h2><p>Операциялар тўпланганда бу ерда 12 ойлик таҳлил пайдо бўлади.</p></div>'; return; }
  const from = Math.max(D.first, ci - 11), months = []; for (let k = from; k <= ci; k++) months.push(k);
  // тоифалар бўйича (доимий тўловлар ҳам ўз тоифасига қайтарилади)
  const catM = {}, merch = {};
  for (const t of S.txs) {
    if (t.cur !== cur || t.dir !== 'out') continue;
    const k = mIdx(t.ts); if (k < from || k > ci) continue;
    for (const p of parts(t)) (catM[p.cat] = catM[p.cat] || {})[k] = (catM[p.cat][k] || 0) + p.amount;
    if (t.merchant && t.cat !== 'p2p') { const m = t.merchant.toUpperCase(); merch[m] = merch[m] || { v: 0, n: 0, c: t.cat }; merch[m].v += t.amount; merch[m].n++; }
  }
  const tot = Object.entries(catM).map(([cat, m]) => ({ cat, m, sum: months.reduce((a, k) => a + (m[k] || 0), 0) })).filter(x => x.sum > 0).sort((a, b) => b.sum - a.sum);
  const all = tot.reduce((a, x) => a + x.sum, 0) || 1;
  const full = months.filter(k => k < ci);
  const trendOf = m => { if (full.length < 6) return null; const l3 = full.slice(-3).map(k => m[k] || 0), p3 = full.slice(-6, -3).map(k => m[k] || 0); return pct(mean(l3), mean(p3)); };
  const trTag = t => t == null ? '' : `<span class="trend ${t > 5 ? 'up' : t < -5 ? 'down' : ''}">${t > 5 ? '↑' : t < -5 ? '↓' : '→'} ${t > 0 ? '+' : ''}${t}%</span>`;
  const span = `${mName(from)} — ${mName(ci)}`;
  let h = `<div class="card"><h2>Энг кўп харажат қилинган тоифалар <small>${esc(span)}</small></h2>`;
  const top = tot[0] ? tot[0].sum : 1;
  h += tot.slice(0, 10).map((x, i) => { const c = catOf(x.cat); return `<button class="crow" data-cat="${esc(x.cat)}"><span class="nm"><b class="rk">${i + 1}</b><i style="background:${c.c}"></i>${esc(c.n)}</span><span class="am num">${esc(fmt(x.sum, cur))}<span class="pc">${Math.round(x.sum / all * 100)}%</span></span><span class="bar"><b style="width:${(x.sum / top * 100).toFixed(1)}%;background:${c.c}"></b></span><span class="sub muted">ойига ўртача ${esc(fmt(x.sum / months.length, cur))} ${trTag(trendOf(x.m))}</span></button>`; }).join('') || '<div class="muted">Чиқим йўқ</div>';
  h += `<div class="muted" style="margin-top:8px">Тренд — охирги 3 ой олдинги 3 ой билан солиштирилган (6 ойлик тарих бўлганда кўрсатилади).</div></div>`;

  // Умумий ойлик динамика
  const mt = months.map(k => tot.reduce((a, x) => a + (x.m[k] || 0), 0));
  const mx = Math.max(1, ...mt), av = mean(full.map(k => mt[months.indexOf(k)]));
  h += `<div class="card"><h2>Ойлик чиқим динамикаси</h2><div class="mbars big">${mt.map((v, i) => `<div class="mc${months[i] === ci ? ' now' : ''}" title="${esc(mName(months[i]))}: ${esc(fmt(v, cur))}"><i style="height:${(v / mx * 100).toFixed(1)}%"></i><span>${esc(mShort(months[i]))}</span></div>`).join('')}${av > 0 ? `<div class="avgl" style="bottom:${(av / mx * 100).toFixed(1)}%"><span>ўртача ${esc(fmt(av, cur))}</span></div>` : ''}</div>
    <div class="muted">Энг кўп: ${esc(mName(months[mt.indexOf(Math.max(...mt))]))} — ${esc(fmt(Math.max(...mt), cur))}. Жорий ой ҳали тугамаган.</div></div>`;

  // Тоифалар динамикаси (кичик графиклар)
  h += `<div class="card"><h2>Тоифалар динамикаси</h2><div class="smg">${tot.slice(0, 8).map(x => { const c = catOf(x.cat), vals = months.map(k => x.m[k] || 0), m2 = Math.max(1, ...vals); return `<div class="sm"><div class="smh"><span><i style="background:${c.c}"></i>${esc(c.n)}</span>${trTag(trendOf(x.m))}</div><div class="mbars">${vals.map((v, i) => `<div class="mc" title="${esc(mName(months[i]))}: ${esc(fmt(v, cur))}"><i style="height:${(v / m2 * 100).toFixed(1)}%;background:${c.c}"></i></div>`).join('')}</div><div class="smf muted"><span>${esc(mShort(months[0]))}–${esc(mShort(ci))}</span><span class="num">жами ${esc(H.short(x.sum, cur))}</span></div></div>`; }).join('')}</div></div>`;

  // Одатдан ташқари ойлар
  const anom = [];
  for (const x of tot) {
    const vals = full.map(k => x.m[k] || 0); if (vals.length < 4) continue;
    const m = mean(vals), sd = sdev(vals);
    full.forEach(k => { const v = x.m[k] || 0; if (v > m + 2 * sd && v > 1.5 * m && v > 0) anom.push({ cat: x.cat, k, v, ratio: v / m }); });
  }
  anom.sort((a, b) => b.ratio - a.ratio);
  if (anom.length) h += `<div class="card"><h2>Одатдан ташқари ойлар</h2>${anom.slice(0, 6).map(a => `<div class="li"><div><b>${esc(catOf(a.cat).n)}</b><div class="muted">${esc(mName(a.k))}</div></div><div class="re"><span class="num">${esc(fmt(a.v, cur))}</span><span class="tag warn">одатдагидан ${a.ratio.toFixed(1)} баробар</span></div></div>`).join('')}</div>`;

  // Дўконлар
  const tm = Object.entries(merch).sort((a, b) => b[1].v - a[1].v).slice(0, 10);
  if (tm.length) { const t0 = tm[0][1].v; h += `<div class="card"><h2>12 ойда энг кўп пул кетган жойлар</h2>${tm.map(([k, o]) => `<div class="crow"><span class="nm"><i style="background:${catOf(o.c).c}"></i>${esc(k)}</span><span class="am num">${esc(fmt(o.v, cur))}<span class="pc">${o.n} марта</span></span><span class="bar"><b style="width:${(o.v / t0 * 100).toFixed(1)}%;background:${catOf(o.c).c}"></b></span></div>`).join('')}</div>`; }
  box.innerHTML = h;
}

H.renderAnalytics = (tab, box) => { if (tab === 'year') renderYear(box); else renderForecast(box); };
H._forecast = forecast;

/* ---------- Дашборд: қисқа прогноз ---------- */
const prevDash = H.dashExtra;
H.dashExtra = list => {
  if (prevDash) prevDash(list);
  const box = $('#dashFc'); if (!box) return;
  let f = null; try { f = forecast(S.cur); } catch (e) {}
  if (!f || (!f.next && !f.curEnd)) { box.innerHTML = ''; return; }
  const nm = mName(f.ci + 1);
  box.innerHTML = `<button class="card fcmini" data-gofc><div class="fcm"><div><div class="muted">Бу ой охирида</div><div class="num v">≈ ${esc(fmt(f.curEnd, S.cur))}</div></div><div><div class="muted">${esc(nm[0].toUpperCase() + nm.slice(1))} прогнози</div><div class="num v">≈ ${esc(fmt(f.next, S.cur))}</div></div></div><span class="lnk">Батафсил прогноз →</span></button>`;
};
document.addEventListener('click', e => {
  if (e.target.closest('[data-gofc]')) { if (H.setRepTab) H.setRepTab('forecast'); S.view = 'rep'; render(); window.scrollTo(0, 0); }
});
}
