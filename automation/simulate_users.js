#!/usr/bin/env node
'use strict';
/**
 * ShiftPay — sanal kullanıcı ordusu
 * Her sanal çalışanın bir işyeri var: pay_engine2.js (bağımsız motor) onun gerçek bordrosunu keser, PDF metni gibi yazar.
 * Uygulamanın gerçek kodu bu metinleri okur, öğrenir, tahmin eder. Bir yıl (Temmuz 2026 – Haziran 2027) oynatılır:
 * zam, hafta 53, yıl geçişi, bayram ödemesi (aynı bordroda / ayrı bordroda), park ek bordrosu, haftayı baştan yazan düzeltme,
 * geç ya da karışık sırayla yükleme, unutulan vardiya, iki cihaz eşitlemesi.
 *
 *   node automation/simulate_users.js [kişi sayısı=60] [tohum=1] [--html eski.html] [--v]
 * Kişisel veri içermez; bütün rakamlar uydurmadır.
 */
const fs = require('fs');
const E = require('./pay_engine2.js');
const { makeSandbox } = require('./app_sandbox.js');

const argv = process.argv.slice(2), hi = argv.indexOf('--html'), htmlText = hi >= 0 ? fs.readFileSync(argv[hi + 1], 'utf8') : undefined;
const nums = argv.filter((a, i) => /^\d+$/.test(a) && (hi < 0 || i !== hi + 1)).map(Number), PEOPLE = nums[0] || 60, SEED = nums[1] || 1, VERB = argv.includes('--v');

let R = 1;
const rnd = () => { R = (R + 0x6D2B79F5) | 0; let t = Math.imul(R ^ (R >>> 15), 1 | R); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = a => a[Math.floor(rnd() * a.length)], chance = p => rnd() < p;
const day = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
const r2 = v => Math.round(v * 100) / 100;
const money = v => { const [i, f] = Math.abs(v).toFixed(2).split('.'); return (v < 0 ? '-' : '') + i.replace(/\B(?=(\d{3})+$)/g, '.') + ',' + f; };
const hhmm = min => { const m = Math.round(min); return Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0'); };
const dmy = iso => iso.split('-').reverse().join('-');

const problems = {}, stats = { weeks: 0, slips: 0, engine: 0, forecast: [], forecastLate: [], slipGap: [] };
const drift = v => { stats.drift = Math.max(stats.drift || 0, v); return v > (+process.env.SHIFTPAY_DRIFT || 0.15); }; /* yalnız kötüleşme sayılır (yeni bordroyla sıfıra yaklaşması iyileşmedir); 15 kuruşa kadar yuvarlama kabul */
function bad(kind, who, info) { const p = problems[kind] = problems[kind] || { n: 0, who: new Set(), ex: [] }; p.n++; p.who.add(who); if (p.ex.length < 3) p.ex.push('#' + who + ' ' + info); }

/* ---------- Bordro ofisi ---------- */
function slipText(o) {
  const L = o.L, h = o.h, K = o.K, rt = money(K.rate), top = ['Loonspecificatie'], tab = ['Omschrijving R T'];
  if (h.n) top.push(`Loon normale uren ${hhmm(h.n)} ${rt} ${money(L.wN)}`);
  if (h.i) top.push(`Loon onregelmatige uren ${hhmm(h.i)} à 150,00% ${rt} ${money(L.wI)}`);
  if (h.o) top.push(`Loon overwerkuren ${hhmm(h.o)} à 185,00% ${rt} ${money(L.wO)}`);
  if (o.hol) top.push(`Loon feestdagen ${hhmm(o.hol.min)} ${rt} ${money(o.hol.amt)}`);
  const row = (n, v, neg) => { if (v) tab.push(`${n} ${money(neg ? -v : v)}`); };
  row('Loon normale uren 7T', L.wN); row('Loon onregelmatige uren 7T', L.wI); row('Loon overwerkuren 7T', L.wO); if (o.hol) row('Loon feestdagen 7T', o.hol.amt);
  row('Vakantiedagen 7T', L.vacPay); row('Vakantiegeld 7T', L.vacGeld); row('Belaste ADV-toeslag X 7B', L.advPay); row('Pensioencompensatie 7T', L.pensComp);
  row('ET-uitruil huisvesting 7T', L.housingGross, 1); tab.push('Totaal bruto loon ' + money(L.gross));
  row('PAWW', L.paww, 1); row('Premie AZV', L.azv, 1); row('StiPP', L.stipp, 1); row('WIA-hiaat', L.wia, 1);
  row('Loonheffingen (Week wit) T', L.lbT, 1); row('Loonheffingen (bijz. beloningen wit) B', L.lbB, 1); row('Gediff. premie Whk', L.whk, 1);
  tab.push('Netto loon ' + money(L.netLoon)); row('Inhouding ET-uitruil huisvesting', L.housingNet, 1); row('Chauffeursvergoeding', L.driver);
  row('Inhouding nutsvoorzieningen', L.utilities, 1); row('Inhouding verzekeringen', L.insurance, 1); row('Inhoudinge aanvullende verzekering', L.extraIns, 1);
  if (o.park) row('Paid Parking', o.park);
  tab.push('Netto te betalen ' + money(o.pay));
  return [[`Periode: ${dmy(o.ws)} t/m ${dmy(day(o.ws, 6))}`, 'Nummer loonspecificatie : ' + o.num, 'Datum verloning : ' + dmy(o.date)].concat(top, tab),
    ['52 - Uitzendbedrijven ' + money(o.cum.gross), '52 - 1 ' + money(o.cum.gross) + ' ' + money(o.cum.tax), 'Inhouding verzekeringen Z&Z ' + money(o.cum.ins), 'Te betalen € ' + money(o.paid)]];
}

function makePerson(id, D) {
  const house = pick(['company', 'company', 'company', 'monthly', 'none']), ins = chance(0.75);
  const K = Object.assign({}, D, { rate: pick([14.71, 14.99, 15.4, 16.05, 17.2, 18.63]), vacPayPct: pick([0, 0.0182, 0.0182]), otWeekH: pick([45, 45, 45, 40, 0]),
    housingTotal: house === 'company' ? pick([147.35, 128.1, 161]) : 0, insurance: ins ? pick([38.01, 36.4]) : 0, extraIns: ins && chance(0.25) ? 6.35 : 0, driverDay: pick([5, 5, 7.5]), customIn: 0, customOut: 0 });
  K.housingGross = house === 'company' ? pick([86.71, 80]) : 0; K.utilities = house === 'company' ? 12.5 : 0;
  const startW = day('2026-07-06', 7 * Math.floor(rnd() * 14)), weeks = 30 + Math.floor(rnd() * 20);
  return { id, K, house, ins, startW, weeks, days: pick([4, 5, 5, 5, 6]), style: pick(['morning', 'late', 'mix', 'mix']), sunday: chance(0.45), drives: chance(0.35), raise: pick([1, 1.03, 1.047]),
    hol: pick(['none', 'same', 'apart', 'apart']), park: chance(0.3), redo: chance(0.35), forget: chance(0.2), late: chance(0.4), order: chance(0.4) ? 'mixed' : 'normal', knowsRate: chance(0.5) };
}
const HOLS = ['2026-12-25', '2027-01-01', '2027-03-29', '2027-04-27', '2027-05-06', '2027-05-17'];

function live(P, D) {
  const { sp } = makeSandbox(P.id % 2 ? 'tr' : 'en', '2026-07-06', htmlText), st0 = { entries: [], slips: {}, settings: { housingMode: P.house }, ui: {}, updated: 1 };
  if (P.house !== 'company') Object.assign(st0.settings, { utilities: 0 }); if (P.house === 'monthly') Object.assign(st0.settings, { rentMonthly: 520, rentDay: 1 }); if (P.house === 'none') Object.assign(st0.settings, { homeRent: 600 });
  if (!P.ins) st0.settings.insurance = 0; if (P.knowsRate) st0.settings.rate = P.K.rate; if (P.K.driverDay !== 5 && P.id % 2) st0.settings.driverDay = P.K.driverDay; /* v189: ötekiler ayarına yazmaz, bordrodan öğrenilir */
  sp.setState(st0);
  const guard = (what, fn) => { try { return fn(); } catch (e) { bad('Çökme: ' + what, P.id, String(e && e.stack || e).split('\n').slice(0, 2).join(' ')); } };
  const truth = {}, books = {}, queue = [], recorded = {}, cumAt = {}; let num = 1000 + P.id * 100, uid = 0;
  const K0 = Object.assign({}, P.K);

  const issue = (ws, kind, h, K, x) => { /* bordroyu keser, yıl defterine işler */
    const s = { ws, kind, date: x.date, h, K, L: x.L, x, pay: x.pay, paid: x.paid === undefined ? x.pay : x.paid, hol: x.hol, park: x.park };
    queue.push(s); stats.slips++; return s;
  };
  const print = upTo => queue.filter(s => !s.text && s.date <= upTo).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).forEach(s => { /* numara ve yıl toplamı ödeme tarihi sırasıyla */
    const x = s.x, L = s.L, y = s.date.slice(0, 4), B = books[y] = books[y] || { gross: 0, tax: 0, ins: 0 };
    B.gross = r2(B.gross + (x.dGross === undefined ? L.gross : x.dGross)); B.tax = r2(B.tax + (x.dTax === undefined ? L.lbT + L.lbB : x.dTax)); B.ins = r2(B.ins + (x.dIns === undefined ? L.insurance : x.dIns));
    s.num = ++num; s.cum = Object.assign({}, B); s.text = slipText(s);
  });

  for (let i = 0; i < P.weeks; i++) {
    const ws = day(P.startW, 7 * i), K = Object.assign({}, K0, { taxYear: +day(ws, 10).slice(0, 4) }); if (ws >= '2027-01-04') K.rate = r2(K0.rate * P.raise);
    const real = [], idx = [0, 1, 2, 3, 4, 5].sort(() => rnd() - 0.5).slice(0, P.sunday ? P.days - 1 : P.days); if (P.sunday) idx.push(6);
    if (!(chance(0.05))) idx.sort().forEach(d => {
      const date = day(ws, d); if (HOLS.includes(date)) return;
      const late = P.style === 'late' || (P.style === 'mix' && i % 2);
      real.push({ id: 's' + P.id + '_' + (++uid), date, type: 'shift', shift: late ? 'late' : 'morning', start: late ? pick(['14:30', '14:30', '15:15']) : '06:00', end: late ? pick(['23:00', '00:00', '23:47', '22:00']) : pick(['14:30', '15:00', '14:12']), breakMin: 30, driver: P.drives && chance(0.6), u: 1 });
    });
    const H = E.weekHours(real, K); truth[ws] = { real, K, H };
    /* kullanıcı: vardiyaları girer (bazıları bir vardiyayı unutur) */
    const S = sp.getState(); real.forEach((e, j) => { if (P.forget && j === 0 && chance(0.15)){ truth[ws].forgot = 1; return; } S.entries.push(Object.assign({}, e)); });
    const today = day(ws, 7); guard('haftayı açma', () => { sp.setToday(today); if (i % 4 === 0) sp.renderAll(); });
    /* iki motor: bordrosuz haftada uygulamanın kendi ayarlarıyla */
    for (const mode of ['done', 'all']) guard('hesap', () => {
      const w = sp.weekResult(ws, mode); if (w.slip) return; const Sx = sp.SETw(ws), b = E.payslip(E.weekHours(sp.weekEntries(ws, mode), Sx), Sx); stats.engine++;
      const want = r2(b.payable + (w.est.calib || 0)); if (w.t.any && Math.abs(w.est.payable - want) > 0.021) bad('İki motor farklı', P.id, `${ws} ${mode} ${w.est.payable} / ${want}`);
      Object.values(w.est).forEach(v => { if (typeof v === 'number' && !isFinite(v)) bad('NaN/sonsuz', P.id, ws); });
    });
    stats.weeks++;
    if (H.any) {
      const L = E.payslip(H, K), pd = day(ws, 10), hd = HOLS.filter(d => d >= ws && d <= day(ws, 6)).length;
      const w0 = guard('tahmin', () => sp.weekResult(ws, 'done')); /* bordrodan önceki tahmin */
      let known = Object.keys(sp.getState().slips).length;
      if (w0 && !w0.slip && !truth[ws].forgot && P.house !== 'monthly' && hd === 0 && known >= 3) { const wk = +(sp.SETw(ws).wkHomeDeduct || 0), e = r2(w0.est.payable + wk - L.payable); (ws >= '2027-01-04' && P.raise > 1 && !Object.keys(sp.getState().slips).some(w => w >= '2027-01-04') ? stats.forecastLate : stats.forecast).push(e); truth[ws].fe = e; }
      if (hd && P.hol === 'same') { /* bayram ödemesi aynı bordroda: normal saat gibi vergilenir */
        const L2 = E.payslip(Object.assign({}, H, { n: H.n + 480 * hd }), Object.assign({}, K)), amt = r2(480 * hd / 60 * K.rate); L2.wN = r2(L2.wN - amt);
        issue(ws, 'main', H, K, { date: pd, L: L2, pay: L2.payable, hol: { min: 480 * hd, amt } }); truth[ws].holPay = 1;
      } else if (P.redo && H.n >= 600 && chance(0.12)) { /* önce eksik saatli bordro, sonra haftayı baştan yazan bordro */
        const H1 = Object.assign({}, H, { n: H.n - 480 }), L1 = E.payslip(H1, K); issue(ws, 'main', H1, K, { date: pd, L: L1, pay: L1.payable });
        issue(ws, 'redo', H, K, { date: day(pd, 7), L, pay: L.payable, paid: r2(L.payable - L1.payable), dGross: r2(L.gross - L1.gross), dTax: r2(L.lbT + L.lbB - L1.lbT - L1.lbB), dIns: 0 }); truth[ws].redo = 1;
      } else issue(ws, 'main', H, K, { date: pd, L, pay: L.payable });
      truth[ws].pay = truth[ws].holPay ? queue[queue.length - 1].pay : L.payable; truth[ws].regular = L.payable; truth[ws].extra = truth[ws].holPay ? r2(truth[ws].pay - L.payable) : 0; truth[ws].exH = 8 * hd;
      if (hd && P.hol === 'apart') { const Kh = Object.assign({}, K, { housingTotal: 0, housingGross: 0, utilities: 0, insurance: 0, extraIns: 0, vacPayPct: 0, taxYear: +day(pd, 8).slice(0, 4) }), Hh = { n: 480 * hd, i: 0, o: 0, vac: 0, drv: 0, any: true }, Lh = E.payslip(Hh, Kh); const amt = Lh.wN; Lh.wN = 0;
        issue(ws, 'hol', { n: 0, i: 0, o: 0 }, Kh, { date: day(pd, 8), L: Lh, pay: Lh.payable, hol: { min: 480 * hd, amt } }); truth[ws].apart = Lh.payable; truth[ws].pay = r2(truth[ws].pay + Lh.payable); truth[ws].extra = Lh.payable; }
      if (P.park && chance(0.2)) { const pk = pick([20, 35.5]), Z = { gross: 0, netLoon: 0, lbT: 0, lbB: 0, insurance: 0 }; issue(ws, 'park', { n: 0, i: 0, o: 0 }, K, { date: day(pd, 7), L: Z, pay: pk, park: pk }); truth[ws].parkPay = pk; truth[ws].pay = r2(truth[ws].pay + pk); }
    }
    /* perşembe: tarihi gelen bordrolar yüklenir */
    const now = day(ws, 10); print(i === P.weeks - 1 ? '9999' : now); let due = queue.filter(s => !s.done && s.date <= now && !(P.late && chance(P.order === 'mixed' ? 0.85 : 0.5) && i < P.weeks - 1)); if (P.order === 'mixed') due = due.sort(() => rnd() - 0.5);
    if (i === P.weeks - 1) due = queue.filter(s => !s.done);
    due.forEach(s => { s.done = 1; upload(sp, s, guard); });
    guard('eşitleme', () => { if (!due.length || i % 3) return; const A = sp.getState(), J = JSON.stringify(A.slips), M = sp.mergeStates(JSON.parse(JSON.stringify(A)), JSON.parse(JSON.stringify(A)));
      Object.keys(A.slips).forEach(w => { if (Math.abs((M.slips[w] || {}).payable - A.slips[w].payable) > 0.005) bad('Eşitlemede bordro tutarı değişti', P.id, w); }); if (JSON.stringify(A.slips) !== J) bad('Eşitleme veriyi bozdu', P.id, ws); });
    due.forEach(s => { const g = guard('fark', () => sp.slipGap(s.ws)); if (g) recorded[s.ws] = { d: g.d, parts: (sp.getState().slips[s.ws].parts || []).length }; });
  }

  /* ---------- Yıl sonu denetimi ---------- */
  if (process.env.WHO === String(P.id)) console.log('AYRINTI', Object.keys(truth).filter(w => truth[w].fe !== undefined && Math.abs(truth[w].fe) > 1.2).map(w => w + ':' + truth[w].fe).join(' '), Object.keys(truth).map(w => { const x = sp.getState().slips[w]; return x ? w.slice(2) + ' ' + x.payable + ' h' + (x.hours.norm + x.hours.irr + x.hours.over).toFixed(1) + '/v' + (+x.hours.vac || 0).toFixed(2) + (x.hol ? ' HOL' + JSON.stringify(x.hol.map(q => q.n)) + JSON.stringify((x.addOn || []).map(a => [a.num, a.payable])) : '') : w + ' yok'; }).slice(-14), sp.ugAvgPayInfo().rawWk, JSON.stringify({ P, set: Object.fromEntries(Object.entries(sp.getState().settings).filter(([k]) => !/lineModel|chk|auto$|lock/.test(k))) }));
  const S = sp.getState(), last = day(P.startW, 7 * P.weeks + 20); guard('son ekran', () => { sp.setToday(last); sp.renderAll(); sp.renderSettings(); });
  Object.keys(truth).forEach(ws => {
    const T = truth[ws], x = S.slips[ws]; if (!T.H.any) return; if (!x) { bad('Bordro kaydı yok', P.id, ws); return; }
    const kinds = queue.filter(q => q.ws === ws).map(q => q.kind + (q.ord ? '@' + q.ord : '')).join('+');
    if (Math.abs(x.payable - T.pay) > 0.011) bad('Haftanın toplamı yanlış', P.id, `${ws} [${kinds}] uygulama ${x.payable}, gerçek ${T.pay}`);
    const hh = x.hours, all = (hh.norm + hh.irr + hh.over) * 60, want = T.H.n + T.H.i + T.H.o; if (Math.abs(all - want) > 3) bad('Bordrodan okunan saat yanlış', P.id, `${ws} [${kinds}] ${(all / 60).toFixed(2)} / ${(want / 60).toFixed(2)}`);
    const g = guard('fark', () => sp.slipGap(ws)), rec = recorded[ws]; if (g && rec && P.house !== 'monthly' && !T.holPay && !T.apart && !T.forgot && rec.parts === (x.parts || []).length && drift(Math.abs(g.d) - Math.abs(rec.d))) bad('Eski haftanın farkı sonradan değişti', P.id, `${ws} ${rec.d} → ${g.d}`);
    if (g && !T.forgot && !T.holPay && !T.apart && P.house !== 'monthly') { stats.slipGap.push(g.d); if (Math.abs(g.d) > 1) bad('Vardiyalar doğru ama bordro farkı var', P.id, `${ws} [${kinds}] ${g.d}`); }
  });
  Object.keys(books).forEach(y => { const b = S.ytdByYear && S.ytdByYear[y], B = books[y]; if (!b || !b.asOf) { bad('Yıl toplamı yok', P.id, y); return; } if (Math.abs(b.gross - B.gross) > 0.011 || Math.abs(b.tax - B.tax) > 0.011) bad('Yıl toplamı yanlış', P.id, `${y} uygulama ${b.gross}, gerçek ${B.gross}`); });
  /* v191: gelir gider özeti — kazanılan − kesilen = net; haftalar, aylar ve yıl aynı toplamı verir; brüt ve vergi bağımsız defterle tutar */
  guard('gelir gider özeti', () => {
    const all = sp.allWeekListX(), ys = [...new Set(all.map(q => sp.payYrOf(q.w, S.slips[q.w])).concat(Object.keys(books)))]; let G = 0, V = 0;
    ys.forEach(y => { const aw = sp.yrWeeks(y, all), D = sp.sgData(y, aw, all), sum = (l, k) => r2(l.reduce((s, q) => s + q.o[k], 0)); G += D.y.gross; V += D.y.tax;
      /* v194: her yıl kendi defteriyle tutar (ocakta yatan fark ve ek bordro yeni yıla yazılır) */
      const eY = aw.filter(q => !q.slip), B = books[y] || { gross: 0, tax: 0 }; [['gross', 'brüt'], ['tax', 'vergi']].forEach(([k, ad]) => { const want = r2(B[k] + eY.reduce((s, q) => s + q.p[k], 0)); if (Math.abs(D.y[k] - want) > 0.05) bad('Özet: yılın ' + ad + ' toplamı defterle tutmuyor', P.id, `${y} ${D.y[k]} / ${want}`); });
      [D.y].concat(D.m.map(q => q.o), D.w.map(q => q.o)).forEach(o => { if (Math.abs(sp.sgIn(o) - sp.sgOut(o) - o.net) > 0.006) bad('Özet: kazanılan − kesilen net değil', P.id, `${y} ${sp.sgIn(o)} − ${sp.sgOut(o)} ≠ ${o.net}`); });
      ['gross', 'tax', 'rent', 'ins', 'net', 'park'].forEach(k => { if (Math.abs(sum(D.w, k) - D.y[k]) > 0.006) bad('Özet: haftalar yılı vermiyor', P.id, `${y} ${k}`); if (P.house !== 'none' && Math.abs(sum(D.m, k) - D.y[k]) > 0.006) bad('Özet: aylar yılı vermiyor', P.id, `${y} ${k} ${sum(D.m, k)} / ${D.y[k]}`); });
    });
    const est = all.filter(q => !q.slip), bG = r2(Object.values(books).reduce((s, q) => s + q.gross, 0) + est.reduce((s, q) => s + q.p.gross, 0)), bT = r2(Object.values(books).reduce((s, q) => s + q.tax, 0) + est.reduce((s, q) => s + q.p.tax, 0));
    if (Math.abs(G - bG) > 0.05) bad('Özet: brüt defterle tutmuyor', P.id, `${r2(G)} / ${bG}`); if (Math.abs(V - bT) > 0.05) bad('Özet: vergi defterle tutmuyor', P.id, `${r2(V)} / ${bT}`);
  });
  /* tatilde çalışmayana ödenen bayram ücreti, o hafta eksik kalan saat kadar olağan gelirdir; fazlası tek seferliktir */
  const hrs = w => (truth[w].H.n + truth[w].H.i + truth[w].H.o) / 60, plainW = Object.keys(truth).filter(w => truth[w].H.any && !truth[w].extra).sort().slice(-8).map(hrs).sort((a, b) => a - b), usual = plainW[Math.floor(plainW.length / 2)] || 40;
  Object.keys(truth).forEach(w => { const T = truth[w]; if (T.extra) T.regular = r2(T.regular + T.extra * Math.max(0, Math.min(1, (usual - hrs(w)) / T.exH))); });
  guard('birikim', () => { const inf = sp.ugAvgPayInfo(), ks = Object.keys(truth).filter(w => truth[w].H.any).sort().slice(-8), v = ks.map(w => truth[w].regular).sort((a, b) => a - b), med = v[Math.floor(v.length / 2)], keep = v.filter(a => a <= med * 1.35 && a >= med * 0.5), avg = keep.reduce((a, b) => a + b, 0) / keep.length; if (P.house !== 'none' && P.house !== 'monthly' && !P.forget && Math.abs(inf.rawWk - avg) > Math.max(8, avg * 0.05)) bad('Birikim ortalaması gerçekten uzak', P.id, `${inf.rawWk} / ${avg.toFixed(2)} (bayram: ${P.hol})`); });
}
let upN = 0;
function upload(sp, s, guard) {
  guard('bordro yükleme', () => {
    s.ord = ++upN; const r = sp.parseSlipPages(s.text); if (r.err) { bad('Bordro okunamadı', 0, r.err); return; }
    sp.applySlip(r); try { sp.healSlipDriver(r.ws); } catch (e) {} sp.drvFromSlip(r.ws); const b = +sp.SETw().driverDay || 0; sp.autoFromSlips(false); if (Math.abs((+sp.SETw().driverDay || 0) - b) >= 0.01) sp.drvFromSlip(r.ws);
  });
}

const D = makeSandbox('tr', '2026-07-06', htmlText).sp.DEFAULTS, t0 = Date.now();
for (let id = 1; id <= PEOPLE; id++) { R = SEED * 100003 + id * 7919; upN = 0; live(makePerson(id, D), D); }
const q = (a, p) => { const s = a.map(Math.abs).sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(2) : '-'; };
console.log(`Sanal ordu: ${PEOPLE} çalışan, ${stats.weeks} hafta, ${stats.slips} bordro, ${stats.engine} çift motor karşılaştırması (${((Date.now() - t0) / 1000).toFixed(0)} sn)`);
console.log(`Bordro gelmeden önceki tahmin hatası (€): ortanca ${q(stats.forecast, 0.5)} · %90 ${q(stats.forecast, 0.9)} · en çok ${q(stats.forecast, 1)} (${stats.forecast.length} hafta)`);
console.log(`Zamdan sonra, zamlı bordro gelene kadar: ortanca ${q(stats.forecastLate, 0.5)} · en çok ${q(stats.forecastLate, 1)} (${stats.forecastLate.length} hafta)`);
console.log(`Bordrolu haftada fark (€): ortanca ${q(stats.slipGap, 0.5)} · %99 ${q(stats.slipGap, 0.99)} · en çok ${q(stats.slipGap, 1)} · sonradan kötüleşme en çok ${(stats.drift || 0).toFixed(2)}`);
const ks = Object.keys(problems).sort((a, b) => problems[b].n - problems[a].n);
ks.forEach(k => { const p = problems[k]; console.log(`[SORUN] ${k}: ${p.n} kez, ${p.who.size} kişide`); (VERB ? p.ex : p.ex.slice(0, 2)).forEach(x => console.log('    ' + x)); });
if (!ks.length) console.log('[OK] Sorun bulunmadı');
process.exit(ks.length ? 1 : 0);
