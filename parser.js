/* Ҳамён — банк SMS / Telegram хабарларини таҳлил қилувчи модул.
   HUMO, Uzcard, Click, Payme ва банкларнинг рус, ўзбек (лотин/кирилл) ва инглиз тилидаги
   хабарларидан сумма, валюта, йўналиш, дўкон, карта ва тоифани ажратади. */
(function (root) {
  'use strict';

  var CATS = {
    out: [
      ['oziq', 'Озиқ-овқат', '#3f7d4e'],
      ['kafe', 'Кафе ва ресторан', '#d0742c'],
      ['transport', 'Транспорт ва такси', '#2f6f9f'],
      ['yoqilgi', 'Ёқилғи', '#7a5c3a'],
      ['aloqa', 'Алоқа ва интернет', '#5b5fb0'],
      ['kommunal', 'Коммунал', '#3a8f8a'],
      ['soglik', 'Соғлиқ ва дорихона', '#c2456b'],
      ['kiyim', 'Кийим ва савдо', '#9a4fb0'],
      ['uy', 'Уй-рўзғор', '#8a8a3a'],
      ['talim', 'Таълим', '#2c8fbf'],
      ['kongil', 'Кўнгилочар', '#d9a521'],
      ['p2p', 'P2P ўтказма', '#c8371e'],
      ['naqd', 'Нақд пул ечиш', '#6b6b6b'],
      ['kredit', 'Кредит ва бўлиб тўлаш', '#8c2f39'],
      ['boshqa', 'Бошқа чиқим', '#9c9690']
    ],
    in: [
      ['maosh', 'Иш ҳақи', '#1f6f8b'],
      ['p2pin', 'P2P тушум', '#2f8f5b'],
      ['toldir', 'Ҳисоб тўлдириш', '#4f86c6'],
      ['qaytim', 'Қайтим ва кешбэк', '#6aa84f'],
      ['boshqa_in', 'Бошқа кирим', '#8fa3ad']
    ]
  };

  // Дўкон/хизмат номи бўйича тоифа (кичик ҳарфда қидирилади)
  var MERCHANT_MAP = [
    ['oziq', ['korzinka', 'makro', 'havas', 'baraka', 'carrefour', 'karzinka', 'supermarket', 'mini market', 'minimarket', 'magazin', 'oziq', 'ovqat', 'bozor', 'mini market', 'grocery', 'mega planet', 'diyor', 'nonvoyxona', 'goodzone']],
    ['kafe', ['evos', 'oqtepa', 'kfc', 'max way', 'maxway', 'feed up', 'bellissimo', 'les ailes', 'cafe', 'kafe', 'кафе', 'restoran', 'ресторан', 'restaurant', 'coffee', 'kofe', 'burger', 'pizza', 'lavash', 'choyxona', 'wolt', 'yandex eda', 'yandex.eda', 'express24', 'uzum tezkor', 'safia', 'chopar']],
    ['transport', ['yandex go', 'yandex.go', 'yandex taxi', 'yango', 'mytaxi', 'my taxi', 'taxi', 'такси', 'metro', 'метро', 'atto', 'avtobus', 'uzbekistan airways', 'uzairways', 'railway', 'temir yol', 'temiryo', 'avia', 'parking', 'parkovka']],
    ['yoqilgi', ['azs', 'азс', 'agzs', 'agnks', 'metan', 'propan', 'benzin', 'бензин', 'uzbekneftegaz', 'mustang', 'lukoil', 'neft', 'zapravka']],
    ['aloqa', ['beeline', 'ucell', 'mobiuz', 'uzmobile', 'humans', 'perfectum', 'uztelecom', 'turon telecom', 'sarkor', 'comnet', 'internet', 'интернет', 'mobil aloqa']],
    ['kommunal', ['hududgaz', 'худудгаз', 'gaz', 'elektr', 'электр', 'energosbyt', 'hududiy elektr', 'suvsoz', 'suv', 'vodokanal', 'issiqlik', 'toshissiqquvvat', 'chiqindi', 'mahsustrans', 'kommunal', 'коммунал', 'tshjbb', 'xonadon']],
    ['soglik', ['apteka', 'аптека', 'dorixona', 'дорихона', 'pharm', 'klinika', 'clinic', 'клиника', 'med', 'stomat', 'shifo', 'hospital', 'laboratoriya', 'lab']],
    ['kiyim', ['uzum market', 'uzum.uz', 'wildberries', 'ozon', 'aliexpress', 'zara', 'lc waikiki', 'koton', 'defacto', 'adidas', 'nike', 'mediapark', 'texnomart', 'idea', 'samsung', 'clothes', 'kiyim', 'shoes', 'mall', 'savdo markazi']],
    ['uy', ['hamkor uy', 'ikea', 'stroy', 'qurilish', 'mebel', 'uy jihoz', 'hozmag', 'xo\'jalik', 'xojalik']],
    ['talim', ['maktab', 'school', 'university', 'universitet', 'kontrakt', 'kurs', 'course', 'academy', 'akademiya', 'cambridge', 'it park', 'najot', 'pdp', 'bog\'cha', 'bogcha', 'детский сад', 'kindergarten', 'litsey']],
    ['kongil', ['kino', 'cinema', 'кино', 'netflix', 'spotify', 'youtube', 'apple.com', 'google', 'steam', 'playstation', 'fitnes', 'fitness', 'sport', 'magic city', 'park', 'tour', 'sayohat', 'hotel', 'mehmonxona', 'booking']],
    ['kredit', ['kredit', 'кредит', 'credit', 'qarz', 'muddatli', 'rassrochka', 'рассрочка', 'nasiya', 'zaym', 'mikroqarz', 'loan', 'pogashen', 'погашен']]
  ];

  var RX_OTP = /(^|[^a-zа-яёўқғҳ])(kod|код|code|otp|parol|пароль)([^a-zа-яёўқғҳ]|$)|tasdiqlash|подтвержд|никому не|hech kimga/i;
  var RX_BAL = /(💰|balans|ostatok|dostupno|qoldiq|qoldi|остаток|доступно|баланс|balance|қолдиқ|available|limit)/i;
  var RX_CASH = /(snyat|снят|nalichn|наличн|naqd|нақд|bankomat|банкомат|\batm\b|cash ?withdraw|yechib olindi)/i;
  var RX_P2P = /(perevod|перевод|перевел|perevel|o['ʻ`’]?tkazma|otkazma|ўтказма|\bp2p\b|card2card|karta[- ]?karta|карта[- ]?карт|kartadan kartaga|transfer|o['ʻ`’]?tkazildi|ўтказилди|переведен)/i;
  var RX_IN = /(hisobi o['ʻ`’]?zgardi|ҳисоби ўзгарди|счет изменен|счёт изменён|зачисление зарплат|вам перевел|vam perevel|to['ʻ`’]?ldirish|toldirish|тўлдириш|popolnen|zachislen|postuplen|kirim|кирим|to['ʻ`’]?ldiril|toldiril|тўлдирил|пополн|зачисл|поступ|получен|poluchen|qabul qilindi|qabul|tushdi|tushum|тушди|income|credited|vozvrat|возврат|qaytar|kashb[eэ]k|кешбэк|кэшбэк|cashback|maosh|zarplat|зарплат|ish haqi|refund|received|kelib tushdi)/i;
  var RX_OUT = /(oplat|pokup|spisan|xarid|харид|to['ʻ`’]?lov|tolov|тўлов|yechil|ечил|оплат|покуп|списан|chiqim|чиқим|debit|payment|purchase|platezh|платеж|платёж|otpravlen|отправлен|sent|ushlab qolindi)/i;
  var RX_SALARY = /(hisobi o['ʻ`’]?zgardi|ҳисоби ўзгарди|maosh|zarplat|зарплат|ish haqi|иш ҳақи|oylik|salary)/i;
  var RX_REFUND = /(vozvrat|возврат|qaytar|kashb[eэ]k|кешбэк|кэшбэк|cashback|refund|qaytim)/i;

  var CUR = '(UZS|USD|SUM|SO[\'ʻ`’]?M|SOUM|СУМ|СЎМ|СУММ|сум|сўм|so[\'ʻ`’]?m|\\$|долл\\.?|доллар|dollar)';
  var NUM = '(\\d{1,3}(?:[ \\u00a0\\u202f,.]\\d{3})+(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?)';
  var RX_AMT = new RegExp('(?:' + CUR + '\\s*' + NUM + ')|(?:' + NUM + '\\s*' + CUR + '(?![A-Za-zА-Яа-яЎўҚқҒғҲҳ]))', 'gi');
  var RX_SUMMA = new RegExp('(?:summa|сумма|summasi|миқдор|miqdor|amount)\\s*[:=]?\\s*' + NUM, 'i');

  function toNum(s) {
    s = String(s).replace(/[   ]/g, '');
    var m = s.match(/[.,](\d{1,2})$/);
    var dec = '';
    if (m) { dec = m[1]; s = s.slice(0, -m[0].length); }
    s = s.replace(/[.,]/g, '');
    var v = parseFloat(s + (dec ? '.' + dec : ''));
    return isFinite(v) ? v : NaN;
  }

  function curCode(c) {
    if (!c) return 'UZS';
    c = c.toLowerCase();
    return (c === 'usd' || c === '$' || c.indexOf('долл') === 0 || c === 'dollar') ? 'USD' : 'UZS';
  }

  function findAmount(text) {
    RX_AMT.lastIndex = 0;
    var m, best = null;
    while ((m = RX_AMT.exec(text))) {
      var before = text.slice(Math.max(0, m.index - 28), m.index);
      // охирги сатр ёки нуқтали вергулдан кейинги қисмгина контекст
      before = before.split(/[\n;]/).pop();
      if (RX_BAL.test(before)) continue;
      var cur = m[1] || m[4];
      var num = m[2] || m[3];
      var v = toNum(num);
      if (!(v > 0)) continue;
      var pre = text.slice(Math.max(0, m.index - 3), m.index);
      var sign = /[➕+]\s*$/.test(pre) ? 'in' : /[➖−–]\s*$|(^|\s)-\s*$/.test(pre) ? 'out' : '';
      best = { amount: v, cur: curCode(cur), sign: sign };
      break;
    }
    if (!best) {
      var s = text.match(RX_SUMMA);
      if (s) { var v2 = toNum(s[1]); if (v2 > 0) best = { amount: v2, cur: /usd|\$/i.test(text) ? 'USD' : 'UZS' }; }
    }
    return best;
  }

  // Картадаги қолдиқ: «💰 59.851.036,83 UZS», «Ostatok: 500 000 UZS», «Qoldiq: …»
  function findBalance(text) {
    RX_AMT.lastIndex = 0;
    var m;
    while ((m = RX_AMT.exec(text))) {
      var before = text.slice(Math.max(0, m.index - 28), m.index).split(/[\n;]/).pop();
      if (!RX_BAL.test(before)) continue;
      var v = toNum(m[2] || m[3]);
      if (isFinite(v) && v >= 0) { RX_AMT.lastIndex = 0; return { amount: v, cur: curCode(m[1] || m[4]) }; }
    }
    RX_AMT.lastIndex = 0;
    return null;
  }

  function findDate(text, now) {
    now = now || new Date();
    var m = text.match(/(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{2,4})(?:[ ,T]+(?:в\s*)?(\d{1,2}):(\d{2}))?/);
    var d = null;
    var r = text.match(/(\d{1,2}):(\d{2})(?::\d{2})?\s+(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{2,4})/);
    if (r) {
      var yy = +r[5]; if (yy < 100) yy += 2000;
      d = new Date(yy, +r[4] - 1, +r[3], +r[1], +r[2]);
    } else if (m) {
      var y = +m[3]; if (y < 100) y += 2000;
      d = new Date(y, +m[2] - 1, +m[1], m[4] ? +m[4] : 12, m[5] ? +m[5] : 0);
    } else {
      m = text.match(/(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/);
      if (m) d = new Date(+m[1], +m[2] - 1, +m[3], m[4] ? +m[4] : 12, m[5] ? +m[5] : 0);
    }
    if (d && !isNaN(d) && d.getTime() <= now.getTime() + 864e5 && d.getFullYear() > 2015) return d.getTime();
    var t = text.match(/(?:^|\s)(\d{1,2}):(\d{2})(?::\d{2})?(?:\s|$|;|,)/);
    if (t && +t[1] < 24) {
      var dd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), +t[1], +t[2]);
      if (dd.getTime() > now.getTime() + 6e4) dd.setDate(dd.getDate() - 1);
      return dd.getTime();
    }
    return now.getTime();
  }

  function findCard(text) {
    var m = text.match(/(?:\*|x{2,}|X{2,}|•+|\.{2,})\s?(\d{4})(?!\d)/);
    if (m) return m[1];
    m = text.match(/\b\d{4}\s?\d{2}\*{2,6}\s?(\d{4})\b/);
    return m ? m[1] : '';
  }

  var LABELS = /^(merchant|продавец|savdo nuqtasi|savdo|магазин|место|mesto|получатель|poluchatel|qabul qiluvchi|отправитель|otpravitel|jo['ʻ`’]?natuvchi|tsp|тсп|terminal|терминал|kontragent|контрагент|oluvchi|to|from|payee|описание|izoh|tavsif|nomi)\s*[:\-]\s*/i;
  var RX_LABELED = /(merchant|продавец|savdo|магазин|получатель|poluchatel|qabul qiluvchi|oluvchi|отправитель|otpravitel|jo['ʻ`’]?natuvchi|tsp|тсп|место|mesto|kontragent|контрагент|payee)/i;
  var NOISE = /^(humo|humocard|uzcard|cardxabar|click|payme|uzum|paynet|apelsin|kapitalbank|ipak yo['ʻ`’]?li|hamkorbank|agrobank|xalq banki|nbu|sqb|asakabank|anorbank|tbc|davr ?bank|infinbank|trastbank|aloqabank|poytaxt bank|orient finans|ofb|turonbank|universal bank|apex bank|karta|карта|card|sms|xabar|data|дата|vaqt|время)$/i;
  var NOISE_PREFIX = /^(?:(?:humo|humocard|uzcard|cardxabar|click|payme|uzum|paynet|apelsin|sms|bank|[a-z]+bank)\s*[:\-]\s*)/i;
  var KW_WORD = /^(hisobi|o['ʻ’`]?zgardi|ўзгарди|ҳисоби|ℹ️?|to['ʻ’`]?ldiril\p{L}*|hisob\p{L}*|плат\p{L}*|plat[ei]zh\p{L}*|за|za|at|visa|mastercard|humo|uzcard|вам|vam|перевел\p{L}*|perevel\p{L}*|kredit\p{L}*|кредит\p{L}*|oplat\p{L}*|pokup\p{L}*|spisan\p{L}*|popolnen\p{L}*|perevod\p{L}*|snyat\p{L}*|nalichn\p{L}*|zachislen\p{L}*|оплат\p{L}*|покуп\p{L}*|списан\p{L}*|пополнен\p{L}*|перевод\p{L}*|снят\p{L}*|наличн\p{L}*|зачислен\p{L}*|поступлен\p{L}*|xarid\p{L}*|to['ʻ’`]?lov\p{L}*|o['ʻ’`]?tkazma\p{L}*|o['ʻ’`]?tkazildi|muvaffaqiyatli|успешно|uslug\p{L}*|услуг\p{L}*|xizmat\p{L}*|summa\p{L}*|сумма|karta\p{L}*|карт\p{L}*|card|kartangizga|kelib|tushdi|qabul|qilindi|p2p|payment|purchase|ok|s|na|v|в|на|с|ot|от|po|по|dlya|для|data|дата|vaqt|время|balans|uzs|sum|so['ʻ’`]?m|сум|сўм|usd)$/iu;

  function findMerchant(text) {
    var parts = text.split(/[\n;|]+|,\s+(?=[A-ZА-ЯЎҚҒҲ"«])|\.\s+(?=[A-ZА-ЯЎҚҒҲ"«][a-zа-яўқғҳ'ʻ’A-ZА-ЯЎҚҒҲ]{2,})/);
    var best = '', bestScore = 0, bestLabeled = false;
    for (var i = 0; i < parts.length; i++) {
      var raw = parts[i].trim();
      if (!raw) continue;
      raw = raw.split(RX_BAL)[0].trim();
      if (!raw) continue;
      var labeled = RX_LABELED.test(raw);
      var s = raw.replace(/^\[[^\]]*\]\s*/, '');
      RX_AMT.lastIndex = 0; s = s.replace(RX_AMT, ' '); RX_AMT.lastIndex = 0;
      s = s.replace(/\d{1,2}[.\/-]\d{1,2}[.\/-]\d{2,4}/g, ' ').replace(/\b\d{1,2}:\d{2}(:\d{2})?\b/g, ' ')
           .replace(/\d{4}\s?\d{0,2}\*[\s*]*\d{4}/g, ' ').replace(/(?:\*|x{2,}|•+)\s?\d{4}/gi, ' ')
           .replace(/[^\p{L}\p{N}\s.,'’ʻ`&\-"«»()\/:+]/gu, ' ').replace(/\s{2,}/g, ' ').trim();
      var prev;
      do {
        prev = s;
        s = s.replace(NOISE_PREFIX, '').replace(LABELS, '').replace(/^[\s:,.\-+]+/, '').trim();
      } while (s !== prev);
      s = s.split(/\s+/).filter(function (w) { return !KW_WORD.test(w.replace(/[:.,]+$/, '')); }).join(' ');
      s = s.replace(/^[\s:,.\-+"«]+|[\s:,\-+"»]+$/g, '').replace(/\.$/, function (m0, off) { return /\b[A-ZА-Я]\.$/.test(s) ? '.' : ''; }).trim();
      if (s.length < 2 || s.length > 48) continue;
      if (NOISE.test(s)) continue;
      var letters = (s.match(/[A-Za-zА-Яа-яЎўҚқҒғҲҳ]/g) || []).length;
      if (letters < 2) continue;
      var upper = (s.match(/[A-ZА-ЯЎҚҒҲ]/g) || []).length;
      var digits = (s.match(/\d/g) || []).length;
      var score = letters + upper * 1.5 - digits * 1.2 + (labeled ? 25 : 0);
      if (/\b(ooo|ооо|mchj|xk|чп|ип|llc|ao|ат|aj)\b/i.test(s)) score += 10;
      if (score > bestScore) { bestScore = score; best = s; bestLabeled = labeled; }
    }
    best = best.replace(/\s{2,}/g, ' ');
    return { name: best.length > 40 ? best.slice(0, 40) : best, labeled: bestLabeled };
  }

  function categorize(text, merchant, dir, kind, rules) {
    var lowM = (merchant || '').toLowerCase();
    if (rules && lowM) {
      for (var k in rules) if (rules.hasOwnProperty(k) && lowM.indexOf(k) >= 0) return rules[k];
    }
    if (kind === 'cash') return 'naqd';
    if (dir === 'in') {
      if (kind === 'p2p') return 'p2pin';
      if (RX_SALARY.test(text)) return 'maosh';
      if (RX_REFUND.test(text)) return 'qaytim';
      if (/(popolnen|пополн|to['ʻ`’]?ldiri|toldiri|тўлдири)/i.test(text)) return 'toldir';
      return 'boshqa_in';
    }
    if (kind === 'p2p') return 'p2p';
    var low = (lowM + ' ' + text.toLowerCase());
    for (var i = 0; i < MERCHANT_MAP.length; i++) {
      var list = MERCHANT_MAP[i][1];
      for (var j = 0; j < list.length; j++) {
        var w = list[j];
        if (w.length <= 3 ? new RegExp('(^|[^a-zа-я])' + w + '([^a-zа-я]|$)').test(low) : low.indexOf(w) >= 0) return MERCHANT_MAP[i][0];
      }
    }
    return 'boshqa';
  }

  function hash(s) {
    s = s.replace(/\s+/g, ' ').trim().toLowerCase();
    var h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return 'h' + (h >>> 0).toString(36) + s.length.toString(36);
  }

  function parseOne(text, opts) {
    opts = opts || {};
    var t = String(text).replace(/\r/g, '').replace(/[  ]/g, ' ').trim();
    if (!t) return null;
    if (RX_OTP.test(t)) return null;
    var amt = findAmount(t);
    if (!amt) return null;
    var kind = RX_CASH.test(t) ? 'cash' : (RX_P2P.test(t) ? 'p2p' : 'buy');
    var isIn = RX_IN.test(t), isOut = RX_OUT.test(t);
    var dir;
    if (kind === 'cash') dir = 'out';
    else if (isIn && !isOut) dir = 'in';
    else if (isOut && !isIn) dir = 'out';
    else if (isIn && isOut) {
      // иккаласи ҳам бўлса — биринчи учраган калит сўз ҳал қилади
      var a = t.search(RX_IN), b = t.search(RX_OUT);
      dir = a < b ? 'in' : 'out';
      if (kind === 'p2p' && /(na vashu|на вашу|sizning kartangizga|kartangizga|получен|poluchen|zachisl|зачисл|kelib tushdi|tushdi|qabul)/i.test(t)) dir = 'in';
    } else dir = 'out';
    // Суммадан олдинги ➕ / ➖ белгиси энг ишончли белги
    if (kind !== 'cash' && amt.sign) dir = amt.sign;
    var fm = findMerchant(t), merchant = fm.name;
    if (kind === 'p2p' && !fm.labeled) {
      var cards = t.match(/(?:\*|x{2,}|•+)\s?\d{4}(?!\d)/gi) || [];
      merchant = cards.length > 1 ? 'Карта ' + cards[cards.length - 1].replace(/\s/g, '').replace(/^[x•]+/i, '*') : fm.name;
    }
    var cat = categorize(t, merchant, dir, kind, opts.rules);
    return {
      amount: Math.round(amt.amount * 100) / 100,
      cur: amt.cur,
      dir: dir,
      kind: kind,
      cat: cat,
      merchant: merchant,
      card: findCard(t),
      bal: (function () { var b = findBalance(t); return b ? b.amount : null; })(),
      balCur: (function () { var b = findBalance(t); return b ? b.cur : null; })(),
      ts: findDate(t, opts.now),
      raw: t,
      hash: hash(t)
    };
  }

  function splitMessages(text) {
    var t = String(text).replace(/\r/g, '');
    // Telegram нусхаси: "[07.12.2026 12:30] HUMO: ..." ёки "HUMO, [07.12.2026 12:30]"
    t = t.replace(/\n(?=\s*\[\d{1,2}[.\/]\d{1,2}[.\/]\d{2,4}[ ,]+\d{1,2}:\d{2}\])/g, '\n\n');
    return t.split(/\n\s*\n+/).map(function (s) { return s.trim(); }).filter(Boolean);
  }

  function parseMany(text, opts) {
    var chunks = splitMessages(text), out = [];
    for (var i = 0; i < chunks.length; i++) {
      var r = parseOne(chunks[i], opts);
      if (r) out.push(r);
    }
    return out;
  }

  var api = { CATS: CATS, findBalance: findBalance, parseOne: parseOne, parseMany: parseMany, splitMessages: splitMessages, categorize: categorize, hash: hash, toNum: toNum };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.HamyonParser = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
