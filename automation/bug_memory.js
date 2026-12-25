#!/usr/bin/env node
'use strict';
/**
 * ShiftPay — hata hafızası
 * Çözülmüş her bordro/hesap hatası burada uydurma rakamlarla kalıcı bir teste dönüşür; aynı hata bir daha gelirse yayın durur.
 *   node automation/bug_memory.js [--html eski.html] [--v]            bütün kayıtları dene (CI ve gece nöbeti)
 *   node automation/bug_memory.js --ekle paket.json "kısa ad" [--yaz] bildirim paketinden (calcj) kişisel rakamlar çıkarılmış taslak üretir
 * GİZLİLİK: repo herkese açıktır. Taslakta saat ücreti, araç eki, kira, sigorta ve ek satır tutarları sabit uydurma değerlerle değiştirilir; paketin kendisi repoya konmaz.
 * Kayıtlar: automation/bug_memory.json — alanların anlamı dosyanın "aciklama" bölümünde.
 */
const fs = require('fs'), path = require('path'), E = require('./pay_engine2.js'), { makeSandbox } = require('./app_sandbox.js');
const argv = process.argv.slice(2), hi = argv.indexOf('--html'), htmlText = hi >= 0 ? fs.readFileSync(argv[hi + 1], 'utf8') : undefined, VERB = argv.includes('--v'), FILE = path.join(__dirname, 'bug_memory.json');
const day = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); }, dmy = i => i.split('-').reverse().join('-');
const r2 = v => Math.round(v * 100) / 100, money = v => { const [i, f] = Math.abs(v).toFixed(2).split('.'); return (v < 0 ? '-' : '') + i.replace(/\B(?=(\d{3})+$)/g, '.') + ',' + f; }, hh = m => { m = Math.round(m); return Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0'); };

/* Uydurma kişi: bütün kayıtlar aynı rakamları kullanır */
const KISI = { rate: 16.05, vacPayPct: 0.0182, housingTotal: 147.35, housingGross: 86.71, utilities: 12.5, insurance: 38.01, extraIns: 6.35, driverDay: 5, otWeekH: 45, customIn: 0, customOut: 0 };

function slipText(o) {
  const L = o.L, h = o.h, rt = money(o.K.rate), top = ['Loonspecificatie'], tab = ['Omschrijving R T'], row = (n, v, neg) => { if (v) tab.push(`${n} ${money(neg ? -v : v)}`); }, ex = s => o.x.forEach(q => { if (q[1] === s) tab.push(`${q[0]} ${money(q[2])}`); });
  if (h.n) top.push(`Loon normale uren ${hh(h.n)} ${rt} ${money(L.wN)}`); if (h.i) top.push(`Loon onregelmatige uren ${hh(h.i)} à 150,00% ${rt} ${money(L.wI)}`); if (h.o) top.push(`Loon overwerkuren ${hh(h.o)} à 185,00% ${rt} ${money(L.wO)}`);
  row('Loon normale uren 7T', L.wN); row('Loon onregelmatige uren 7T', L.wI); row('Loon overwerkuren 7T', L.wO); ex('bruto'); row('Vakantiedagen 7T', L.vacPay); row('Vakantiegeld 7T', L.vacGeld); row('Belaste ADV-toeslag X 7B', L.advPay); row('Pensioencompensatie 7T', L.pensComp); row('ET-uitruil huisvesting 7T', L.housingGross, 1);
  tab.push('Totaal bruto loon ' + money(L.gross)); row('PAWW', L.paww, 1); row('Premie AZV', L.azv, 1); row('StiPP', L.stipp, 1); row('WIA-hiaat', L.wia, 1); ex('ded'); row('Loonheffingen (Week wit) T', L.lbT, 1); row('Loonheffingen (bijz. beloningen wit) B', L.lbB, 1); row('Gediff. premie Whk', L.whk, 1); tab.push('Netto loon ' + money(L.netLoon));
  row('Inhouding ET-uitruil huisvesting', L.housingNet, 1); row(o.arac || 'Chauffeursvergoeding', L.driver); row('Inhouding nutsvoorzieningen', L.utilities, 1); row('Inhouding verzekeringen', L.insurance, 1); row('Inhoudinge aanvullende verzekering', L.extraIns, 1); ex('net'); tab.push('Netto te betalen ' + money(o.pay));
  return [[`Periode: ${dmy(o.ws)} t/m ${dmy(day(o.ws, 6))}`, 'Nummer loonspecificatie : ' + o.num, 'Datum verloning : ' + dmy(o.date)].concat(top, tab), ['52 - Uitzendbedrijven ' + money(o.cum.g), '52 - 1 ' + money(o.cum.w) + ' ' + money(o.cum.t), 'Vakantiedagen 7IB 10,49777% ' + hh(o.bal) + ' ' + hh(o.bal) + ' ' + hh(o.bal), 'Te betalen € ' + money(o.paid === undefined ? o.pay : o.paid)]];
}
/** Bir kaydı baştan oynatır; hata listesini döndürür */
function play(c, lang) {
  const err = [], bad = m => err.push(m), { sp } = makeSandbox(lang, c.basla || '2026-10-05', htmlText), K = Object.assign({}, sp.DEFAULTS, KISI, c.kisi || {}), S0 = Object.assign({ housingMode: 'company' }, c.ayar || {});
  sp.setState({ entries: [], slips: {}, settings: S0, ui: {}, updated: 1 }); const cum = { g: 0, w: 0, t: 0 }, gaps = {}, pre = [], real$ = [], B = c.basla || '2026-10-05'; let bal = 80 * 60, num = 100;
  const put = o => { const r = sp.parseSlipPages(slipText(o)); if (r.err) { bad('bordro okunamadı: ' + r.err); return null; } sp.applySlip(r); try { sp.healSlipDriver(r.ws); } catch (e) {} sp.drvFromSlip(r.ws); const d0 = +sp.SETw().driverDay || 0; sp.autoFromSlips(false); if (Math.abs((+sp.SETw().driverDay || 0) - d0) >= 0.01) sp.drvFromSlip(r.ws); return r; };
  c.hafta.forEach((w, i) => {
    const ws = day(B, 7 * i), real = (w.gun || []).map((g, j) => g && ({ id: 'h' + i + '_' + j, date: day(ws, g[4] === undefined ? j : g[4]), type: 'shift', shift: g[0] >= '12:00' ? 'late' : 'morning', start: g[0], end: g[1], breakMin: g[2] === undefined ? 30 : g[2], driver: !!g[3], u: 1 })).filter(Boolean);
    const gir = w.gir || {}; real.forEach((e, j) => { if ((gir.eksik || []).includes(j)) return; const z = Object.assign({}, e); if (gir.mola !== undefined) z.breakMin = gir.mola; if (gir.arac !== undefined) z.driver = gir.arac; sp.getState().entries.push(z); });
    sp.setToday(day(ws, 8)); pre[i] = sp.weekResult(ws, 'done').est.payable; if (w.bordro === 0) return;
    const h = Object.assign({}, E.weekHours(real, K)); h.vac = (w.tatil || 0) * 60 + Math.round((h.n + h.i + h.o) * K.vacPayPct); h.any = true; const x = w.satir || [], xw = x.filter(q => q[3] === 'ucret').reduce((a, q) => a + q[2], 0); let L = Object.assign({}, E.payslip(xw ? Object.assign({}, h, { n: h.n + xw / K.rate * 60 }) : h, K, { noAutoVac: true })), plus = 0; if (xw) L.wN = r2(L.wN - xw); /* 'ucret': tatil parası ve prim bu satırdan da hesaplanır */
    x.forEach(q => { if (q[3] === 'ucret') return; if (q[1] === 'bruto') { const t = r2(q[2] * 0.37); L.gross = r2(L.gross + q[2]); L.lbB = r2(L.lbB + t); L.netLoon = r2(L.netLoon + q[2] - t); L.payable = r2(L.payable + q[2] - t); } else { plus = r2(plus + q[2]); if (q[1] === 'ded') L.netLoon = r2(L.netLoon + q[2]); } });
    if (w.arac !== undefined) { L.payable = r2(L.payable - L.driver + w.arac); L.driver = w.arac; }
    const pay = r2(L.payable + plus); cum.g += L.gross; cum.w += L.netLoon + L.lbT + L.lbB + L.whk; cum.t += L.lbT + L.lbB; bal -= h.vac; sp.setToday(day(ws, 10));
    put({ ws, num: ++num, date: day(ws, 10), h, K, L, x, pay, cum, bal, arac: w.aracAdi }); let total = pay;
    (w.ek || []).forEach(q => { const Z = {}; Object.keys(L).forEach(k => { Z[k] = 0; }); total = r2(total + q[2]); put({ ws, num: ++num, date: day(ws, 17), h: { n: 0, i: 0, o: 0 }, K, L: Z, x: [q], pay: q[2], cum, bal }); });
    const sl = sp.getState().slips[ws]; if (!sl || Math.abs(sl.payable - total) > 0.011) bad(`${i}. hafta hesaba yatan ${sl && sl.payable}, olması gereken ${total}`);
    real$[i] = total; const g = sp.slipGap(ws); gaps[ws] = g ? g.d : null; [sp.gapWhyHTML(ws), JSON.stringify(sp.slipDiagnose(ws) || '')].forEach(t => { if (/undefined|NaN/.test(t || '')) bad(`${i}. hafta açıklaması bozuk`); });
  });
  /* her kayıtta geçerli genel kurallar: eski haftanın farkı sonradan büyümez, eşitleme bordroyu değiştirmez */
  Object.keys(gaps).forEach(ws => { const g = sp.slipGap(ws); if (g && gaps[ws] !== null && Math.abs(g.d) - Math.abs(gaps[ws]) > 0.15) bad(`${ws} farkı sonradan büyüdü: ${gaps[ws]} → ${g.d}`); });
  const A = JSON.parse(JSON.stringify(sp.getState())), M = sp.mergeStates(A, JSON.parse(JSON.stringify(A))); Object.keys(A.slips).forEach(w => { if (Math.abs((M.slips[w] || {}).payable - A.slips[w].payable) > 0.005) bad('eşitleme bordroyu değiştirdi: ' + w); });
  (c.bekle || []).forEach(b => {
    const ws = b.h === undefined ? '' : day(B, 7 * b.h), id = `${b.h === undefined ? '' : b.h + '. hafta '}`;
    if (b.fark !== undefined) { const g = sp.slipGap(ws); if (!g || Math.abs(g.d) > b.fark) bad(`${id}bordro farkı ${g && g.d}, en çok ${b.fark} olmalı`); }
    if (b.sebep) { const t = (sp.gapWhyHTML(ws) + ' ' + JSON.stringify(sp.slipDiagnose(ws) || '')).replace(/<[^>]+>/g, ' '); if (!new RegExp(b.sebep, 'i').test(t)) bad(`${id}farkın sebebinde "${b.sebep}" yok: ${t.replace(/\s+/g, ' ').slice(0, 160)}`); }
    if (b.sebepYok) { const t = (sp.gapWhyHTML(ws) + ' ' + JSON.stringify(sp.slipDiagnose(ws) || '')).replace(/<[^>]+>/g, ' '); if (new RegExp(b.sebepYok, 'i').test(t)) bad(`${id}farkın sebebinde "${b.sebepYok}" olmamalı`); }
    if (b.tahminGibi !== undefined) { const d = r2(pre[b.h] - pre[b.tahminGibi]); if (Math.abs(d) > (b.pay || 0.6)) bad(`${id}tahmini ${b.tahminGibi}. haftadan ${d} saptı (aynı vardiyalar)`); }
    if (b.tahmin !== undefined) { const d = r2(pre[b.h] - real$[b.h]); if (!(Math.abs(d) <= b.tahmin)) bad(`${id}bordrodan önceki tahmin ${d} saptı, en çok ${b.tahmin} olmalı`); }
    if (b.araclı !== undefined) { const n = sp.getState().entries.filter(e => e.driver && e.date >= ws && e.date <= day(ws, 6)).length; if (n !== b.araclı) bad(`${id}araçlı gün ${n}, olması gereken ${b.araclı}`); }
    if (b.yilYatan) Object.keys(b.yilYatan).forEach(y => { const o = sp.sgData(y, sp.yrWeeks(y)).y, v = r2(o.net + o.park); if (Math.abs(v - b.yilYatan[y]) > 0.011) bad(`${y} yılında yatan ${v}, olması gereken ${b.yilYatan[y]}`); });
    if (b.tatil !== undefined) { const u = sp.vacUse ? sp.vacUse(ws) : null; if (!u || Math.abs(u.ex - b.tatil) > 0.05) bad(`${id}kullanılan tatil saati ${u && u.ex}, olması gereken ${b.tatil}`); }
  });
  return err;
}
/* ---------- Paketten taslak ---------- */
function anon(pack, ad) {
  const st = pack.settings || {}, W = Object.keys(pack.slips || {}).concat(pack.ws || []).filter((w, i, a) => a.indexOf(w) === i).sort(), first = W[0], Q = m => { const [a, b] = m.split(':').map(Number), t = Math.round((a * 60 + b) / 15) * 15; return hh(((t % 1440) + 1440) % 1440).padStart(5, '0'); }, MAG = [7.5, 12, 25, 40, 75, 120];
  const per = +st.driverDay > 0 && Math.abs(+st.driverDay - 5) > 0.01 ? 7.5 : 5, dOld = +st.driverDay > 0 ? +st.driverDay : 5;
  const amt = a => { const k = Math.abs(a) / dOld; if (k >= 1 && k <= 7 && Math.abs(k - Math.round(k)) < 0.01) return Math.sign(a) * Math.round(k) * per; return Math.sign(a) * MAG.reduce((p, q) => Math.abs(q - Math.abs(a)) < Math.abs(p - Math.abs(a)) ? q : p); };
  const hafta = []; for (let w = first; w <= W[W.length - 1]; w = day(w, 7)) {
    const x = pack.slips[w], es = (pack.entries || []).filter(e => e.type === 'shift' && e.date >= w && e.date <= day(w, 6)).sort((a, b) => a.date < b.date ? -1 : 1), o = { gun: es.map(e => [Q(e.start), Q(e.end), +e.breakMin || 30, e.driver ? 1 : 0, Math.round((Date.parse(e.date) - Date.parse(w)) / 864e5)]) };
    if (!es.length && x && x.hours) { const t = (x.hours.norm || 0) + (x.hours.irr || 0) + (x.hours.over || 0), n = Math.max(1, Math.min(6, Math.round(t / 8))); o.gun = Array.from({ length: t > 0 ? n : 0 }, () => ['08:00', Q(hh(480 + 30 + t / n * 60)), 30, 0]); }
    if (!x) o.bordro = 0; else { const ot = (x.other || []).filter(q => q && q.l && Math.abs(q.a) >= 0.5).map(q => [String(q.l).replace(/[\d.,€]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 40), q.s || 'net', amt(q.a)]); if (ot.length) o.satir = ot; const hr = x.hours || {}, wk = (hr.norm || 0) + (hr.irr || 0) + (hr.over || 0), v = (hr.vac || 0) - wk * 0.0182; if (v >= 0.25) o.tatil = Math.round(v * 4) / 4; }
    hafta.push(o);
  }
  const kisi = {}; if (per !== 5) kisi.driverDay = per; if (st.housingMode && st.housingMode !== 'company') Object.assign(kisi, { housingTotal: 0, housingGross: 0, utilities: 0 }); if (st.insMode === 'self') Object.assign(kisi, { insurance: 0, extraIns: 0 });
  const ayar = {}; ['housingMode', 'driverAns', 'driverMode', 'insMode', 'advMode'].forEach(k => { if (typeof st[k] === 'string') ayar[k] = st[k]; });
  return { id: 'taslak-' + (pack.app || '').replace(/[^\w-]/g, ''), ad, basla: first, kisi, ayar, hafta, bekle: [{ h: W.indexOf(pack.ws) >= 0 ? Math.round((Date.parse(pack.ws) - Date.parse(first)) / 6048e5) : hafta.length - 1, fark: 1 }] };
}
const ei = argv.indexOf('--ekle');
if (ei >= 0) {
  let p = JSON.parse(fs.readFileSync(argv[ei + 1], 'utf8')); if (p.calcj) p = JSON.parse(p.calcj); const c = anon(p, argv[ei + 2] || 'adsız'), out = JSON.stringify(c);
  /* gizlilik kontrolü: paketteki kuruşlu tutarların hiçbiri taslakta geçmemeli (sabit uydurma değerler hariç) */
  const okv = new Set(['7.5', '12', '25', '40', '75', '120', '0.0182'].concat(Object.values(KISI).map(String))), src = new Set((JSON.stringify([p.settings, p.slips]).match(/\d+\.\d+/g) || []).filter(v => !okv.has(v))), leak = (out.match(/\d+\.\d+/g) || []).filter(v => src.has(v) && !/^\d+\.(25|5|75)$/.test(v));
  if (leak.length) { console.error('[DUR] Taslakta kişisel tutar kaldı, yazılmadı.'); process.exit(1); }
  const e = play(c, 'tr'); console.log(JSON.stringify(c, null, 1)); console.log(e.length ? '\nBu taslak şu an hata veriyor (düzeltmeden önce beklenen durum): ' + e[0] : '\nBu taslak şu an geçiyor. Hatayı gerçekten yakaladığını düzeltmeden önceki sürümle dene: --html eski.html');
  if (argv.includes('--yaz')) { const J = JSON.parse(fs.readFileSync(FILE, 'utf8')); J.kayit.push(c); fs.writeFileSync(FILE, JSON.stringify(J, null, 1) + '\n'); console.log('bug_memory.json dosyasına eklendi; "id", "ad" ve "bekle" alanlarını elle tamamla.'); }
  process.exit(0);
}
const J = JSON.parse(fs.readFileSync(FILE, 'utf8')), LG = ['tr', 'en', 'nl', 'pl', 'bg']; let fails = 0; const t0 = Date.now(), ids = {};
J.kayit.forEach((c, i) => { if (ids[c.id]) { fails++; console.log('[HATA] aynı kimlik iki kez: ' + c.id); } ids[c.id] = 1; let e; try { e = play(c, 'tr'); if (!e.length) e = play(c, LG[1 + i % 4]); } catch (x) { e = ['çöktü: ' + String(x && x.stack || x).split('\n').slice(0, 2).join(' ')]; } if (e.length) { fails++; console.log(`[HATA GERİ GELDİ] ${c.id} — ${c.ad}\n    ` + e.slice(0, VERB ? 9 : 2).join('\n    ')); } else if (VERB) console.log('[OK] ' + c.id); });
console.log(`Hata hafızası: ${J.kayit.length} kayıt (${((Date.now() - t0) / 1000).toFixed(0)} sn)`); if (!fails) console.log('[OK] Eski hataların hiçbiri geri gelmedi'); process.exitCode = fails ? 1 : 0;
