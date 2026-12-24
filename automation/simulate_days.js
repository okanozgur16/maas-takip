#!/usr/bin/env node
'use strict';
/**
 * ShiftPay — özel gün askerleri (24/31 Aralık ve bayram haftası)
 * 24 Aralık akşamı (17:00 / 18:00 sonrası ya da bütün gün) %150/%185/%200 ödenirse, iş erken biterse, bitiş saati uygulamada düzeltilmemişse,
 * 25–26 Aralık ayrıca ödenirse ya da para ocakta ayrı bordroyla / sonraki haftanın bordrosunda gelirse uygulama farkın sebebini doğru buluyor mu?
 *   node automation/simulate_days.js [--html eski.html] [--v] [--hizli]
 * Bordrolar bağımsız ikinci motorla kesilir. Kişisel veri içermez, bütün rakamlar uydurmadır. Yalnız test aracıdır, uygulamaya girmez.
 */
const fs = require('fs'), E = require('./pay_engine2.js'), { makeSandbox } = require('./app_sandbox.js');
const argv = process.argv.slice(2), hi = argv.indexOf('--html'), htmlText = hi >= 0 ? fs.readFileSync(argv[hi + 1], 'utf8') : undefined, VERB = argv.includes('--v'), FAST = argv.includes('--hizli');
const day = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
const r2 = v => Math.round(v * 100) / 100, dmy = iso => iso.split('-').reverse().join('-'), mm = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const money = v => { const [i, f] = Math.abs(v).toFixed(2).split('.'); return (v < 0 ? '-' : '') + i.replace(/\B(?=(\d{3})+$)/g, '.') + ',' + f; };
const hhmm = m => { m = Math.round(m); return Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0'); };
const problems = {}, bad = (k, i) => { const p = problems[k] = problems[k] || { n: 0, ex: [] }; p.n++; if (p.ex.length < 12) p.ex.push(i); };
const SB = {}, LG = ['tr', 'en', 'nl', 'pl', 'bg'];
let SOL = 0, SLIPS = 0, SURE = 0, TIE = 0;

/* saat → bordro metni. h: {n,i,o} dakika; s200: %200 dakika; ex: [ad, dakika|0, yüzde|0, brüt] */
function slip(ws, num, K, h, s200, ex, cum) {
  const rt = K.rate, sp = r2(s200 / 60 * 2 * rt), exG = r2(ex.reduce((a, q) => a + q[3], 0)), L = E.payslip(Object.assign({ vac: 0, drv: 0, any: true }, h, { n: h.n + s200 * 2 }), K);
  L.wN = r2(h.n / 60 * rt); L.wI = r2(L.wI + sp); if (exG) { const t = r2(exG * 0.37); L.gross = r2(L.gross + exG); L.lbB = r2(L.lbB + t); L.netLoon = r2(L.netLoon + exG - t); L.payable = r2(L.payable + exG - t); }
  const top = ['Loonspecificatie'], tab = ['Omschrijving R T'], row = (n, v, neg) => { if (v) tab.push(`${n} ${money(neg ? -v : v)}`); };
  if (h.n) top.push(`Loon normale uren ${hhmm(h.n)} ${money(rt)} ${money(L.wN)}`); if (h.i) top.push(`Loon onregelmatige uren ${hhmm(h.i)} à 150,00% ${money(rt)} ${money(r2(h.i / 60 * rt * 1.5))}`);
  if (s200) top.push(`Loon onregelmatige uren ${hhmm(s200)} à 200,00% ${money(rt)} ${money(sp)}`); if (h.o) top.push(`Loon overwerkuren ${hhmm(h.o)} à 185,00% ${money(rt)} ${money(L.wO)}`);
  ex.forEach(q => { if (q[1]) top.push(`${q[0]} ${hhmm(q[1])} à ${q[2]},00% ${money(rt)} ${money(q[3])}`); });
  row('Loon normale uren 7T', L.wN); row('Loon onregelmatige uren 7T', L.wI); row('Loon overwerkuren 7T', L.wO); ex.forEach(q => row(q[0] + ' 7T', q[3])); row('Vakantiedagen 7T', L.vacPay); row('Vakantiegeld 7T', L.vacGeld); row('Belaste ADV-toeslag X 7B', L.advPay); row('Pensioencompensatie 7T', L.pensComp);
  row('ET-uitruil huisvesting 7T', L.housingGross, 1); tab.push('Totaal bruto loon ' + money(L.gross)); row('PAWW', L.paww, 1); row('Premie AZV', L.azv, 1); row('StiPP', L.stipp, 1); row('WIA-hiaat', L.wia, 1);
  row('Loonheffingen (Week wit) T', L.lbT, 1); row('Loonheffingen (bijz. beloningen wit) B', L.lbB, 1); row('Gediff. premie Whk', L.whk, 1); tab.push('Netto loon ' + money(L.netLoon)); row('Inhouding ET-uitruil huisvesting', L.housingNet, 1);
  row('Inhouding nutsvoorzieningen', L.utilities, 1); row('Inhouding verzekeringen', L.insurance, 1); tab.push('Netto te betalen ' + money(L.payable)); cum.g = r2(cum.g + L.gross); cum.t = r2(cum.t + L.lbT + L.lbB); SLIPS++;
  return { L, pages: [[`Periode: ${dmy(ws)} t/m ${dmy(day(ws, 6))}`, 'Nummer loonspecificatie : ' + num, 'Datum verloning : ' + dmy(num % 100 === 77 ? day(ws, 18) : day(ws, 10))].concat(top, tab), ['52 - Uitzendbedrijven ' + money(cum.g), '52 - 1 ' + money(cum.g) + ' ' + money(cum.t), 'Te betalen € ' + money(L.payable)]] };
}
/* bordro gerçeği: vardiyanın dakikalarını T'den sonra zamlı sayar; mola önce zamsız kısımdan düşer (bi=1: zamlı kısımdan) */
function real(e, T, pct, bi) {
  const s = mm(e.start); let en = mm(e.end); if (en <= s) en += 1440; const o = { n: 0, i: 0, o: 0, s: 0 }, late = e.shift === 'late'; let b = 30;
  for (let m = s; m < en; m++) { const z = T !== null && m >= T; if (z) o[pct === 150 ? 'i' : pct === 185 ? 'o' : 's']++; else if (late && m >= 1320) o.i++; else o.n++; }
  for (const k of (bi ? ['s', 'o', 'i', 'n'] : ['n', 'i', 'o', 's'])) { const t = Math.min(b, o[k]); o[k] -= t; b -= t; } return o;
}
function run(c, lang) {
  const W52 = c.w53 ? '2026-12-28' : '2026-12-21';
  const { sp } = SB[lang] = SB[lang] || makeSandbox(lang, '2026-11-23', htmlText); sp.setToday('2026-11-23');
  const K = Object.assign({}, sp.DEFAULTS, { rate: c.rate || 15.4, vacPayPct: 0.0182, housingTotal: 147.35, housingGross: 86.71, utilities: 12.5, insurance: 38.01, extraIns: 0, customIn: 0, customOut: 0, taxYear: 2026 }), cum = { g: 0, t: 0 };
  sp.setState({ entries: [], slips: {}, settings: { housingMode: 'company', driverAns: 'no', driverMode: 'off' }, ui: {}, updated: 1 });
  const put = (ws, es) => sp.getState().entries.push(...es), feed = (p, ws) => { const r = sp.parseSlipPages(p); if (r.err) { bad('Bordro okunamadı', c.id + ' ' + r.err); return null; } sp.applySlip(r); try { sp.healSlipDriver(r.ws); } catch (e) {} sp.drvFromSlip(r.ws); sp.autoFromSlips(false); return r; };
  const mk = (ws, d, late, en, x) => Object.assign({ id: ws + d, date: day(ws, d), type: 'shift', shift: late ? 'late' : 'morning', start: late ? '14:30' : '06:00', end: en || (late ? '00:00' : '15:00'), breakMin: 30, u: 1 }, x || {});
  for (let i = 0; i < 4; i++) { const ws = day('2026-11-23', 7 * i), es = [0, 1, 2, 3].map(d => mk(ws, d, (i + (c.late ? 0 : 1)) % 2 === 0)); put(ws, es); const h = E.weekHours(es, K); sp.setToday(day(ws, 9)); feed(slip(ws, 500 + i, K, { n: h.n, i: h.i, o: h.o }, 0, [], cum).pages, ws); }
  /* 52. hafta */
  const seq = [], n0 = [0, 1, 2].map(d => mk(W52, d, c.late)), eve = mk(W52, 3, c.late, c.end), h26 = c.w26 ? mk(W52, 5, c.late, c.late ? '22:00' : '14:30') : null, t = { n: 0, i: 0, o: 0, s: 0 }, addT = o => { seq.unshift(o); Object.keys(t).forEach(k => { t[k] += o[k]; }); };
  n0.forEach(e => addT(real(e, null))); const inWk = c.pay === 'hafta'; addT(real(eve, inWk ? c.T : null, c.pct, c.bi)); if (h26) addT(real(h26, inWk && c.p26 ? 0 : null, c.p26)); if (inWk && c.off === 'saat') t.n += 480;
  const ent = n0.concat([Object.assign({}, eve, { end: c.typed || c.end })]).concat(h26 ? [h26] : []); (c.wrong || []).forEach(w => { ent[w.i] = Object.assign({}, ent[w.i], w.x); }); if (c.brk) ent.forEach((e, i) => { ent[i] = Object.assign({}, e, { breakMin: c.brk }); }); put(W52, ent);
  const paid0 = inWk && c.off === 'saat' ? 480 : 0, tot = t.n + t.i + t.o + t.s - paid0; let x = Math.max(0, tot - 2700); for (const o of seq) { x -= Math.min(x, o.s + o.o); for (const k of ['i', 'n']) { const v = Math.min(x, o[k]); t[k] -= v; t.o += v; x -= v; } } /* haftanın son saatleri %185 olur */
  const z = real(eve, c.T, 200, c.bi).s, rt = K.rate, ex = inWk && c.off === 'satir' ? [['Feestdag', 480, 100, r2(8 * rt)]] : [];
  sp.setToday(day(W52, 3), '12:00'); const note = sp.holNoticeHTML(W52, sp.SETw(W52)); sp.setToday(day(W52, 10)); const r = feed(slip(W52, 504, c.w53 ? Object.assign({}, K, { taxYear: 2027 }) : K, { n: t.n, i: t.i, o: t.o }, t.s, ex, cum).pages, W52); if (!r) return null;
  const out = { note, z, t, sp, g: sp.gapWhy ? sp.gapWhy(W52) : null, why: sp.gapWhyHTML(W52), dg: sp.slipDiagnose(W52), gap: sp.slipGap(W52), st: sp.getState() };
  if (!inWk) {
    const a = r2(z / 60 * rt), nm = c.nm || 'Toeslag feestdagen', line = [[nm, c.tab ? 0 : z, 100, a]];
    if (c.pay === 'ek') { sp.setToday('2027-01-08'); const p = slip(W52, 577, Object.assign({}, K, { housingTotal: 0, housingGross: 0, utilities: 0, insurance: 0 }), { n: 0, i: 0, o: 0 }, 0, line, cum); feed(p.pages, W52); out.ws2 = W52; }
    else { const ws = day(W52, 7), es = [0, 1, 2].map(d => mk(ws, d, c.late)); put(ws, es); const h = E.weekHours(es, K); sp.setToday('2027-01-07'); feed(slip(ws, 505, Object.assign({}, K, { taxYear: 2027 }), { n: h.n, i: h.i, o: h.o }, c.p200 ? z : 0, c.p200 ? [] : line, cum).pages, ws); out.ws2 = ws; }
    out.why2 = sp.gapWhyHTML(out.ws2); out.dg2 = sp.slipDiagnose(out.ws2);
  }
  /* sonraki normal hafta tahmini: özel gün hiçbir ayarı bozmamalı */
  const ws3 = '2027-01-11', es3 = [0, 1, 2, 3].map(d => mk(ws3, d, c.late)); put(ws3, es3); sp.setToday('2027-01-17'); out.next = sp.weekResult(ws3, 'done').est.payable; const q = sp.getState().settings; out.set = JSON.stringify([q.rate, q.mIrr, q.mOver, q.otWeekH, q.adv, q.breakMin, q.vacPayPct && r2(q.vacPayPct * 1000)]); return out;
}
const txt = h => String(h || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '), D24 = { tr: '24 Ara', en: '24 Dec', nl: '24 dec', pl: '24 gru', bg: '24 дек' }, D31 = { tr: '31 Ara', en: '31 Dec', nl: '31 dec', pl: '31 gru', bg: '31 дек' }, junk = /undefined|NaN|\[object|null/;
const PLAN = []; let id = 0; const add = c => { c.id = '#' + (++id) + ' ' + ['late', 'T', 'pct', 'end', 'typed', 'w26', 'p26', 'off', 'pay', 'bi', 'brk', 'nm', 'tab', 'p200', 'rate', 'w53'].filter(k => c[k] !== undefined && c[k] !== '' && c[k] !== 0 && c[k] !== false).map(k => k + '=' + c[k]).join(' ') + (c.wrong ? ' yanlış=' + JSON.stringify(c.wrong) : ''); PLAN.push(c); };
for (const T of [1080, 1020, 0]) for (const pct of [150, 185, 200]) for (const end of ['00:00', '20:00', '20:15', '20:30', '22:30']) for (const typed of (end === '00:00' ? [''] : ['', '00:00'])) for (const [w26, p26] of [[0, 0], [1, 0], [1, pct], [1, 200]]) for (const off of ['', 'saat', 'satir']) for (const bi of (T ? [0, 1] : [0])) add({ late: true, T, pct, end, typed, w26, p26, off, bi, pay: 'hafta' });
for (const pct of [150, 185, 200]) for (const [w26, p26] of [[0, 0], [1, pct]]) for (const off of ['', 'saat', 'satir']) add({ late: false, T: 0, pct, end: '15:00', w26, p26, off, pay: 'hafta' });
for (const T of [1080, 1020, 0]) for (const pct of [150, 200]) for (const brk of [45, 15]) for (const end of ['00:00', '20:15']) add({ late: true, T, pct, end, brk, pay: 'hafta' });
for (const T of [1080, 1020, 0]) for (const end of ['00:00', '20:15', '20:30']) for (const pay of ['ek', 'sonraki']) for (const [nm, tab, p200] of [['Toeslag feestdagen', 0, 0], ['Kerst toeslag', 1, 0], ['Nabetaling toeslag', 1, 0], ['', 0, 1]]) { if (p200 && pay === 'ek') continue; for (const w26 of [0, 1]) add({ late: true, T, pct: 200, end, pay, nm, tab, p200, w26, p26: 0 }); }
/* 31 Aralık haftası (ödeme yeni yılda) */
for (const T of [1080, 1020, 0]) for (const pct of [150, 185, 200]) for (const end of ['00:00', '20:15', '22:30']) for (const typed of (end === '00:00' ? [''] : ['', '00:00'])) for (const off of ['', 'saat', 'satir']) add({ late: true, T, pct, end, typed, w26: 0, p26: 0, off, pay: 'hafta', w53: 1 });
for (const i of [0, 1, 2]) for (const j of [1, 2, 3]) for (const [a, b] of [['23:00', '15:00'], ['23:30', '14:00'], ['00:30', '15:15'], ['22:00', '13:30'], ['00:45', '14:45']]) if (i < j) for (const w53 of [0, 1]) add({ late: true, T: null, pct: 0, end: '00:00', w26: 0, p26: 0, off: '', pay: 'hafta', wrong: [{ i, x: { end: a } }, { i: j, x: { start: b } }], ctl: 1, w53 });
/* kontrol: zam yok; giriş doğru ya da başka günlerde hatalı → 24 Aralık'a zam uydurulmamalı */
for (const late of [true, false]) for (const w26 of [0, 1]) for (const i of [0, 1, 2]) for (const dm of [-90, -60, -45, -30, -15, 15, 30, 45, 60]) for (const f of ['start', 'end']) { const base = f === 'start' ? (late ? 870 : 360) : (late ? 1440 : 900), v = ((base + dm) % 1440 + 1440) % 1440; add({ late, T: null, pct: 0, end: late ? '00:00' : '15:00', w26, p26: 0, off: '', pay: 'hafta', wrong: [{ i, x: { [f]: String(Math.floor(v / 60)).padStart(2, '0') + ':' + String(v % 60).padStart(2, '0') } }], ctl: 1 }); }
for (const late of [true, false]) for (const w26 of [0, 1]) for (const rate of [14.99, 15.4, 16.05]) add({ late, T: null, pct: 0, end: late ? '00:00' : '15:00', w26, p26: 0, off: '', pay: 'hafta', rate, ctl: 2 });
for (const end of ['20:00', '20:15', '20:30']) add({ late: true, T: null, pct: 0, end, typed: '00:00', w26: 0, pay: 'hafta', ctl: 3 });

const t0 = Date.now(), twin = {};
PLAN.forEach((c, ix) => {
  if (FAST && ix % 5 && !c.ctl) return; const lang = LG[ix % 5]; let o; try { o = run(c, lang); } catch (e) { bad('Çökme', c.id + ' ' + String(e.message).slice(0, 200)); return; } if (!o) return; SOL++;
  const g = o.g, ev = g && g.eve, w = txt(o.why), all = [w, txt(o.why2), o.dg ? txt(o.dg.title + ' ' + o.dg.body + ' ' + o.dg.act) : '', o.dg2 ? txt(o.dg2.title + ' ' + o.dg2.body + ' ' + o.dg2.act) : '', txt(o.note)].join(' | ');
  if (junk.test(all)) bad('Bozuk metin', c.id + ' ' + all.match(/.{30}(undefined|NaN|\[object|null).{30}/)); if (lang !== 'tr' && /[ğışİĞŞ]/.test(all.replace(/§/g, ''))) bad('Türkçe kalıntı', c.id + ' ' + lang + ' ' + all.slice(0, 200));
  const tw = [c.late, c.rate].join(), T0 = twin[tw] = twin[tw] || run({ late: c.late, T: null, pct: 0, end: c.late ? '00:00' : '15:00', w26: 0, pay: 'hafta', rate: c.rate, id: 'ikiz' }, 'tr');
  if (Math.abs(o.next - T0.next) > 1) bad('Sonraki tahmin değişti', c.id + ` ${o.next} / ${T0.next}`); if (o.set !== T0.set) bad('Öğrenilen ayar değişti', c.id + ' ' + o.set + ' / ' + T0.set);
  if (htmlText !== undefined && ev === undefined && !c.ctl) { if (c.T !== null && c.pay === 'hafta' && !w.includes((c.w53 ? D31 : D24)[lang])) bad('Eski sürüm: 24 Aralık hiç anılmadı', c.id); return; }
  if (c.ctl === 1) { if (ev && ev.o) bad('KONTROL: olmayan zam yazıldı', c.id + ' ' + w); return; }
  if (c.ctl === 2) { if (ev || Math.abs(o.gap.d) > 1) bad('KONTROL: normal haftada fark/özel gün', c.id + ' ' + w); if (c.late && !(o.dg && /📅/.test(o.dg.title))) bad('Gelmeyen ek ücret hatırlatılmadı', c.id); return; }
  if (c.ctl === 3) { if (!ev || !ev.ch || ev.o || ev.to !== c.end) bad('Erken bitiş bulunamadı', c.id + ' ' + w); return; }
  if (c.pay === 'hafta') {
    const k = c.pct === 150 ? 'irr' : c.pct === 185 ? 'over' : 'sp', ot = o.t.n + o.t.i + o.t.o + o.t.s >= 2700, A = ev && ev.alt;
    if (A && A.o && A.o.T === c.T && A.o.k === k && Math.abs(A.z * 60 - o.z) <= 2 && !!A.hp === !!(c.w26 && c.p26)) { TIE++; return; } /* iki açıklama da aynı saatleri veriyor, ikisi de yazılı */
    if (!ev || !ev.o) return bad(ot ? '45 saat üstü haftada bulunamadı' : 'Zam bulunamadı', c.id + ' ' + w);
    if (ev.o.T !== c.T || ev.o.k !== k || Math.abs(ev.z * 60 - o.z) > 2) return bad('Yanlış açıklama', c.id + ` → T=${ev.o.T} ${ev.o.k} z=${hhmm(ev.z * 60)} (olması gereken ${hhmm(o.z)}) ` + w);
    if ((c.typed || c.end) !== c.end ? ev.to !== c.end : ev.ch) bad('Bitiş saati yanlış', c.id + ' → ' + ev.to); if (!!ev.hp !== !!(c.w26 && c.p26)) bad('26 Aralık yanlış', c.id + ' hp=' + ev.hp + ' ' + w); if (!!ev.op !== (c.off === 'saat')) bad('25 Aralık yanlış', c.id + ' op=' + ev.op);
    const s = Object.values(ev.fx).reduce((a, v) => a + v, 0); if (Math.abs(s - ev.tot) > 0.03) bad('Parçalar toplamı tutmuyor', c.id + ` ${s} / ${ev.tot}`); if (ev.fx.eve <= 0) bad('Zam etkisi eksi', c.id + ' ' + ev.fx.eve); if (c.off !== 'satir' && Math.abs(g.d - ev.tot) > Math.max(6, Math.abs(ev.tot) * 0.12)) bad('Farkın kalanı büyük', c.id + ` fark ${g.d}, açıklanan ${ev.tot}`);
    if (!all.split(' | ').slice(0, 3).join(' ').includes((c.w53 ? D31 : D24)[lang])) bad('Metinde gün yok', c.id + ' ' + w); if (o.gap.big) bad('Gereksiz ayar uyarısı', c.id); SURE++;
  } else {
    const w2 = txt(o.why2) + ' ' + (o.dg2 ? txt(o.dg2.body) : ''); if (!w2.includes(D24[lang])) bad('Sonradan gelen ödeme 24 Aralık’a bağlanmadı', c.id + ' ' + w2); else if (c.T && !w2.includes(c.T === 1080 ? '18:00' : '17:00')) bad('Sonradan gelen ödeme: saat bulunamadı', c.id + ' ' + w2); else SURE++;
  }
});
console.log(`Özel gün askerleri: ${SOL} asker, ${SLIPS} bordro, ${SURE} tam açıklama, ${TIE} iki açıklamaya da uyan (${((Date.now() - t0) / 1000).toFixed(0)} sn)`);
Object.keys(problems).sort((a, b) => problems[b].n - problems[a].n).forEach(k => { console.log(`[BULGU] ${k}: ${problems[k].n} kez`); problems[k].ex.slice(0, VERB ? 12 : 2).forEach(x => console.log('    ' + x)); });
if (!Object.keys(problems).length) console.log('[OK] Sorun bulunmadı');
process.exitCode = Object.keys(problems).length ? 1 : 0;
