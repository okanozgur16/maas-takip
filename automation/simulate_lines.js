#!/usr/bin/env node
'use strict';
/**
 * ShiftPay — bordro satırı askerleri
 * Bordroda daha önce hiç görülmemiş satırlar (ceza, avans, prim, hacizler, depozito, iade…) çıkınca uygulama ne yapıyor?
 * Her asker: 8 haftalık çalışma + bağımsız motorun kestiği bordrolar + bir "sürpriz satır". Aynı çalışanın sürprizsiz ikizi (kontrol) ile karşılaştırılır.
 *   node automation/simulate_lines.js [tekrar=2] [--html eski.html] [--v]
 * Kişisel veri içermez; bütün rakamlar uydurmadır. Yalnız test aracıdır, uygulamaya girmez.
 */
const fs = require('fs');
const E = require('./pay_engine2.js');
const { makeSandbox } = require('./app_sandbox.js');
const argv = process.argv.slice(2), hi = argv.indexOf('--html'), htmlText = hi >= 0 ? fs.readFileSync(argv[hi + 1], 'utf8') : undefined;
const REP = +(argv.find((a, i) => /^\d+$/.test(a) && (hi < 0 || i !== hi + 1)) || 2), VERB = argv.includes('--v');
const day = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
const r2 = v => Math.round(v * 100) / 100, dmy = iso => iso.split('-').reverse().join('-');
const money = v => { const [i, f] = Math.abs(v).toFixed(2).split('.'); return (v < 0 ? '-' : '') + i.replace(/\B(?=(\d{3})+$)/g, '.') + ',' + f; };
const hhmm = m => { m = Math.round(m); return Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0'); };

/* [satır adı, bölüm (net/bruto/ded), tutar] */
const LINES = [
  ['Boete verkeersovertreding', 'net', -45], ['CJIB boete', 'net', -119], ['Verrekening voorschot', 'net', -100], ['Uitbetaling voorschot', 'net', 100], ['Loonbeslag', 'net', -75], ['Borg huisvesting', 'net', -50],
  ['Schade huisvesting', 'net', -80], ['Schoonmaakkosten', 'net', -25], ['Inhouding sleutel', 'net', -15], ['Inhouding fiets', 'net', -7.5], ['Reiskostenvergoeding', 'net', 23.4], ['Kilometervergoeding onbelast', 'net', 18.9],
  ['Kledingvergoeding', 'net', 30], ['Maaltijdvergoeding', 'net', 12], ['Terugbetaling borg', 'net', 150], ['Correctie huur', 'net', 36.84], ['Administratiekosten', 'net', -5], ['WKR kerstpakket', 'net', 40], ['Inhouding persoonlijke lening', 'net', -60], ['Parkeerboete', 'net', -72.3],
  ['Bonus', 'bruto', 75], ['Eindejaarsuitkering', 'bruto', 180], ['Ziekengeld', 'bruto', 62], ['Koudetoeslag', 'bruto', 14.4], ['Prestatietoeslag', 'bruto', 25], ['Nabetaling loon', 'bruto', 48], ['Uitbetaling vakantiegeld', 'bruto', 420], ['Uitbetaling vakantiedagen', 'bruto', 123.2], ['Kort verzuim', 'bruto', 31], ['Loonsverhoging met terugwerkende kracht', 'bruto', 37.7],
  ['Personeelsfonds', 'ded', -1.5], ['Vakbondscontributie', 'ded', -4.4], ['Aanvullend pensioen', 'ded', -6.2]
];
/* satırın yazılış biçimi */
const FORMS = {
  normal: (n, v) => `${n} ${money(v)}`,
  eksiSonda: (n, v) => `${n} ${money(Math.abs(v))}${v < 0 ? '-' : ''}`,
  euro: (n, v) => `${n} € ${money(v)}`,
  tarihli: (n, v) => `${n} 12-11-2026 ${money(v)}`,
  donem: (n, v) => `${n} wk 46 ${money(v)}`,
  adetli: (n, v) => `${n} 1,00 ${money(v)} ${money(v)}`,
  kucuk: (n, v) => `${n.toLowerCase()} ${money(v)}`
};
/* hangi haftalarda çıkıyor (0–7) */
const WHEN = { tekSefer: [5], herHafta: [2, 3, 4, 5, 6, 7], bitti: [1, 2, 3, 4], taksit: [2, 4, 6] };

function slipText(o) {
  const L = o.L, h = o.h, K = o.K, rt = money(K.rate), top = ['Loonspecificatie'], tab = ['Omschrijving R T'];
  if (h.n) top.push(`Loon normale uren ${hhmm(h.n)} ${rt} ${money(L.wN)}`); if (h.i) top.push(`Loon onregelmatige uren ${hhmm(h.i)} à 150,00% ${rt} ${money(L.wI)}`); if (h.o) top.push(`Loon overwerkuren ${hhmm(h.o)} à 185,00% ${rt} ${money(L.wO)}`);
  const row = (n, v, neg) => { if (v) tab.push(`${n} ${money(neg ? -v : v)}`); }, ex = s => { if (o.x && o.x.s === s) tab.push(o.x.t); };
  row('Loon normale uren 7T', L.wN); row('Loon onregelmatige uren 7T', L.wI); row('Loon overwerkuren 7T', L.wO); ex('bruto'); row('Vakantiedagen 7T', L.vacPay); row('Vakantiegeld 7T', L.vacGeld); row('Belaste ADV-toeslag X 7B', L.advPay); row('Pensioencompensatie 7T', L.pensComp);
  row('ET-uitruil huisvesting 7T', L.housingGross, 1); tab.push('Totaal bruto loon ' + money(L.gross)); row('PAWW', L.paww, 1); row('Premie AZV', L.azv, 1); row('StiPP', L.stipp, 1); row('WIA-hiaat', L.wia, 1); ex('ded');
  row('Loonheffingen (Week wit) T', L.lbT, 1); row('Loonheffingen (bijz. beloningen wit) B', L.lbB, 1); row('Gediff. premie Whk', L.whk, 1); tab.push('Netto loon ' + money(r2(L.netLoon + (o.x && o.x.s === 'ded' ? o.x.v : 0)))); row('Inhouding ET-uitruil huisvesting', L.housingNet, 1);
  row('Inhouding nutsvoorzieningen', L.utilities, 1); row('Inhouding verzekeringen', L.insurance, 1); ex('net'); tab.push('Netto te betalen ' + money(o.pay));
  return [[`Periode: ${dmy(o.ws)} t/m ${dmy(day(o.ws, 6))}`, 'Nummer loonspecificatie : ' + o.num, 'Datum verloning : ' + dmy(day(o.ws, 10))].concat(top, tab), ['52 - Uitzendbedrijven ' + money(o.cum.g), '52 - 1 ' + money(o.cum.g) + ' ' + money(o.cum.t), 'Te betalen € ' + money(o.pay)]];
}
const problems = {}, bad = (k, w, i) => { const p = problems[k] = problems[k] || { n: 0, ex: [], who: {} }; p.n++; p.who[w] = (p.who[w] || 0) + 1; if (p.ex.length < 40) p.ex.push(w + ' — ' + i); };
let SOL = 0, SLIPS = 0;

function run(seed, line, form, when, lang) {
  const { sp } = makeSandbox(lang, '2026-09-07', htmlText), D = sp.DEFAULTS, K = Object.assign({}, D, { rate: [14.99, 15.4, 16.05][seed % 3], vacPayPct: 0.0182, housingTotal: 147.35, housingGross: 86.71, utilities: 12.5, insurance: 38.01, extraIns: 0, customIn: 0, customOut: 0, taxYear: 2026 });
  sp.setState({ entries: [], slips: {}, settings: { housingMode: 'company' }, ui: {}, updated: 1 }); const cum = { g: 0, t: 0 }, out = { est: [], sp, rows: [] };
  for (let i = 0; i < 9; i++) {
    const ws = day('2026-09-07', 7 * i), es = []; for (let d = 0; d < 5; d++) { const late = (i + seed) % 2; es.push({ id: 'z' + i + d, date: day(ws, d), type: 'shift', shift: late ? 'late' : 'morning', start: late ? '14:30' : '06:00', end: late ? '23:00' : ['14:30', '15:00'][(d + seed) % 2], breakMin: 30, driver: false, u: 1 }); }
    sp.getState().entries.push(...es); sp.setToday(day(ws, 7)); out.est.push(sp.weekResult(ws, 'done').est.payable); if (i === 8) break;
    const h = E.weekHours(es, K), hit = line && WHEN[when].includes(i); let L = E.payslip(h, K), v = hit ? line[2] : 0, x = null;
    if (hit) { x = { s: line[1], v, t: FORMS[form](line[0], v) }; if (line[1] === 'bruto') { const tm = h.n + h.i + h.o, xm = v / K.rate * 60; L = E.payslip(Object.assign({}, h, { n: h.n + xm }), Object.assign({}, K, { vacPayPct: K.vacPayPct * tm / (tm + xm) })); L.wN = r2(L.wN - v); /* prim izin saati kazandırmaz */ } }
    const pay = r2(L.payable + (hit && line[1] !== 'bruto' ? v : 0)); cum.g = r2(cum.g + L.gross); cum.t = r2(cum.t + L.lbT + L.lbB); SLIPS++;
    const r = sp.parseSlipPages(slipText({ ws, h, K, L, pay, x, cum, num: 500 + i })); if (r.err) { bad('Bordro okunamadı', line[0] + '/' + form, r.err); return out; }
    if (hit) out.rows.push({ ws, r: JSON.parse(JSON.stringify(r)), pay });
    sp.applySlip(r); try { sp.healSlipDriver(r.ws); } catch (e) {} sp.drvFromSlip(r.ws); sp.autoFromSlips(false);
    if (Math.abs(sp.getState().slips[ws].payable - pay) > 0.011) bad('Hesaba yatan yanlış', line ? line[0] + '/' + form : 'kontrol', `${sp.getState().slips[ws].payable} / ${pay}`);
    if (hit) { sp.setToday(day(ws, 10)); let w = ''; try { w = (sp.gapWhyHTML(ws) || '').replace(/<[^>]+>/g, ' '); } catch (e) { bad('Çökme', line[0], String(e).slice(0, 120)); } const g = sp.slipGap(ws); out.rows[out.rows.length - 1].why = w; out.rows[out.rows.length - 1].gap = g ? g.d : null; }
  }
  return out;
}
const ctrl = {}, t0 = Date.now(); const LG = ['tr', 'en', 'nl', 'pl'];
for (let seed = 0; seed < REP; seed++) for (const line of LINES) for (const form of Object.keys(FORMS)) for (const when of (form === 'normal' ? Object.keys(WHEN) : ['tekSefer', 'herHafta'])) {
  const C = ctrl[seed] = ctrl[seed] || run(seed, null, null, null, 'tr'), o = run(seed, line, form, when, LG[SOL++ % 4]), id = `${line[0]} (${line[1]})`; if (!o.rows.length) continue;
  o.rows.forEach((x, j) => {
    const f = (x.r.slip.other || []).filter(q => q.s === line[1] && Math.abs(Math.abs(q.a) - Math.abs(line[2])) < 0.006), known = !f.length && ['extraTravel', 'driver', 'park'].some(k => Math.abs(Math.abs(+(x.r.slip.lines || {})[k] || 0) - Math.abs(line[2])) < 0.006);
    if (!f.length && !known) bad('Satır okunmadı', `${id}`, `${form}: ${JSON.stringify((x.r.slip.other || []).map(q => [q.l, q.a, q.s]))}`);
    else if (f.length && Math.sign(f[0].a) !== Math.sign(line[2])) bad('İşaret ters okundu (kesinti gelir sanıldı)', `${id}`, `${form}: ${f[0].a}`);
    if (when === 'tekSefer' && x.gap !== null && Math.abs(x.gap) > 1 && !x.why.toLowerCase().includes(line[0].toLowerCase().slice(0, 10))) bad('Fark var ama sebebinde satır adı yok', id, `${form}: fark ${x.gap} · ${x.why.replace(/\s+/g, ' ').slice(0, 140)}`);
  });
  const sh = i => r2(o.est[i] - C.est[i]);
  if (when === 'tekSefer') { if (Math.abs(sh(6)) > 0.05 || Math.abs(sh(8)) > 0.05) bad('Tek seferlik satır sonraki tahmini bozdu', id, `${form}: +1 hafta ${sh(6)}, +3 hafta ${sh(8)}`); }
  if (when === 'herHafta' && line[1] !== 'bruto' && Math.abs(sh(8) - line[2]) > 0.6) bad('Her hafta gelen satır tahmine girmedi', id, `${form}: 6 bordro sonra kayma ${sh(8)}, beklenen ${line[2]}`);
  if (when === 'herHafta' && line[1] === 'bruto' && !(sh(8) > line[2] * 0.4 && sh(8) < line[2])) bad('Her hafta gelen brüt satır tahmine girmedi', id, `${form}: kayma ${sh(8)}, brüt ${line[2]}`);
  if (when === 'bitti' && Math.abs(sh(8)) > 0.6) bad('Biten satır tahminde kaldı', id, `${form}: bittikten 3 bordro sonra ${sh(8)}`);
}
console.log(`Satır askerleri: ${SOL} asker, ${SLIPS} bordro, ${LINES.length} satır türü × ${Object.keys(FORMS).length} yazılış (${((Date.now() - t0) / 1000).toFixed(0)} sn)`);
const ks = Object.keys(problems).sort((a, b) => problems[b].n - problems[a].n);
ks.forEach(k => { const p = problems[k]; console.log(`[BULGU] ${k}: ${p.n} kez · ${Object.entries(p.who).sort((a, b) => b[1] - a[1]).slice(0, VERB ? 40 : 6).map(a => a[0] + ' ×' + a[1]).join(', ')}`); p.ex.slice(0, VERB ? 8 : 2).forEach(x => console.log('    ' + x)); });
if (!ks.length) console.log('[OK] Sorun bulunmadı');
