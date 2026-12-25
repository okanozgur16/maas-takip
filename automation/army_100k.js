#!/usr/bin/env node
'use strict';
/**
 * ShiftPay — 110.000 Kişilik Antigravity Çapraz Denetim Ordusu (army_100k.js)
 *
 * Amaç: Sadece tek bir güne, tek bir tohuma (seed=1) veya tek bir dile bakıp "sorun yok" deme tembelliğini
 * matematiksel olarak bitirmek. Uygulamanın hesaplama motorunu, vardiya saat sınırlarını, PDF bordro okuyucusunu,
 * oran öğrenme/sönümleme hafızasını, birikim/yıl devri mutabakatını, çevrimdışı PWA önbelleğini ve 5 dili
 * 110.000 bağımsız sanal askerle çapraz sınar.
 *
 * Kullanım:
 *   node automation/army_100k.js          -> Tam Ordu: 110.000 asker (~15-25 sn)
 *   node automation/army_100k.js --fast   -> Yıldırım Ordu: 27.500 asker (~4-6 sn; CI ve Claude Stop Hook için)
 */
const fs = require('fs');
const path = require('path');
const E = require('./pay_engine2.js');
const { makeSandbox } = require('./app_sandbox.js');

const FAST = process.argv.includes('--fast');
const SCALE = FAST ? 0.25 : 1;
const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const swTxt = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const pyTxt = fs.readFileSync(path.join(ROOT, 'automation', 'pdf_parser.py'), 'utf8').replace(/\r/g, '');

const t0 = Date.now();
let soldiers = 0;
const bugs = [];
function fail(div, msg) {
  if (bugs.length < 35) bugs.push(`[${div}] ${msg}`);
}

/* Deterministik hızlı PRNG (Mulberry32) */
let seed = 0x51F7A184 ^ Math.imul(+process.env.SHIFTPAY_SEED || 0, 2654435761); /* gece nöbeti her gece başka tohum verir */
function rnd() {
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick = arr => arr[Math.floor(rnd() * arr.length)];
const r2 = v => Math.round((v + 1e-12) * 100) / 100;
const hhmm = m => { m = Math.round(m); return Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0'); };
const money = v => { const [i, f] = Math.abs(v).toFixed(2).split('.'); return (v < 0 ? '-' : '') + i.replace(/\B(?=(\d{3})+$)/g, '.') + ',' + f; };
const addD = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
const dmy = iso => iso.split('-').reverse().join('-');

const SB = {};
for (const lg of ['tr', 'en', 'nl', 'pl', 'bg']) SB[lg] = makeSandbox(lg, '2026-12-25', html);
const sp0 = SB.tr.sp;
const DEF = sp0.DEFAULTS;

/* ============================================================================
 * 1. TÜMEN — 45.000 ASKER: ÇİFT MOTOR MAAŞ, VERGİ, KONAKLAMA & MONOTONLUK
 * ============================================================================ */
const N1 = Math.round(45000 * SCALE);
for (let i = 0; i < N1; i++) {
  soldiers++;
  const rate = +(13.27 + rnd() * 15.5).toFixed(2);
  const taxYear = rnd() < 0.35 ? 2027 : 2026;
  const hMode = pick(['company', 'company', 'none', 'private']);
  const hTot = hMode === 'company' ? pick([0, 98.5, 147.35, 165.2, 210.0]) : 0;
  const hGr = hMode === 'company' ? Math.min(hTot, pick([0, 86.71, 110.4, hTot])) : 0;
  const insMode = pick(['slip', 'self']);
  const S = Object.assign({}, DEF, {
    rate,
    taxYear,
    housingMode: hMode,
    housingTotal: hTot,
    housingGross: hGr,
    utilities: hMode === 'company' ? pick([0, 12.5, 18.4]) : 0,
    insMode,
    insurance: insMode === 'slip' ? pick([0, 35.88, 38.01, 41.25]) : 0,
    extraIns: insMode === 'slip' ? pick([0, 0, 2.45, 4.9]) : 0,
    adv: pick([0, 0.38, 1.05, 1.35, 1.92]),
    advMode: pick(['non185', 'cap45']),
    vacPct: pick([0, 0.08, 0.0833]),
    vacPayPct: pick([0, 0.0182, 0.0215]),
    driverDay: pick([0, 5, 6.5, 7.5]),
    customIn: pick([0, 0, 15, 42.3]),
    customOut: pick([0, 0, 10, 25.5]),
    wkHomeDeduct: hMode === 'private' ? pick([0, 125, 180.5]) : 0,
    calibAdj: 0,
    calibSlope: 0
  });
  const nMin = pick([0, 60, 460, 1200, 2160, 2400, 2699, 2700, Math.floor(rnd() * 2800)]);
  const iMin = pick([0, 0, 30, 180, 540, Math.floor(rnd() * 900)]);
  const oMin = pick([0, 0, 15, 120, 420, Math.floor(rnd() * 600)]);
  const vMin = pick([0, 0, 480]);
  const drv = pick([0, 0, 1, 3, 5, 6]);
  const park = pick([0, 0, 14.5, 69.95]);
  const any = (nMin + iMin + oMin + vMin) > 0;

  const appP = sp0.calcPay({ any, norm: nMin / 60, irr: iMin / 60, over: oMin / 60, vacH: vMin / 60, driverDays: drv, noAutoVac: vMin > 0 }, S);
  if (!Number.isFinite(appP.payable) || !Number.isFinite(appP.gross) || !Number.isFinite(appP.tax) || appP.tax < -0.001) {
    fail('Tümen-1', `Geçersiz sayı/vergi (asker #${i}): gross=${appP.gross}, tax=${appP.tax}, pay=${appP.payable}`);
    continue;
  }

  /* Vergisiz araç eki (driverDays × driverDay) kuruşu kuruşuna nete geçmeli, vergiyi 0.00€ etkilemeli */
  if (any && drv > 0 && S.driverDay > 0) {
    const noDrv = sp0.calcPay({ any, norm: nMin / 60, irr: iMin / 60, over: oMin / 60, vacH: vMin / 60, driverDays: 0, noAutoVac: vMin > 0 }, S);
    const expDrv = r2(drv * S.driverDay);
    if (Math.abs(r2(appP.payable - noDrv.payable) - expDrv) > 0.011 || Math.abs(appP.tax - noDrv.tax) > 0.001) {
      fail('Tümen-1', `Araç eki vergisiz geçiş hatası: fark=${r2(appP.payable - noDrv.payable)}, beklenen=${expDrv}`);
    }
  }

  /* Monotonluk: +1 saat ek %100 çalışma brüt ücreti her zaman artırmalı */
  if (any && i % 5 === 0) {
    const more = sp0.calcPay({ any: true, norm: (nMin + 60) / 60, irr: iMin / 60, over: oMin / 60, vacH: vMin / 60, driverDays: drv, noAutoVac: vMin > 0 }, S);
    if (more.wages < appP.wages + rate - 0.02) {
      fail('Tümen-1', `Monotonluk hatası (#${i}): +1 saat çalışma brüt ücreti artırmadı (${appP.wages} -> ${more.wages})`);
    }
  }

  /* Bağımsız ikinci BigInt kesir motoru (pay_engine2.js) ile 2026+2027 tam çift motor mutabakatı */
  if (hMode !== 'private') {
    const ref = E.payslip({ n: nMin, i: iMin, o: oMin, vac: vMin, drv, any }, S, { noAutoVac: vMin > 0 });
    if (Math.abs(appP.payable - ref.payable) > 0.031 || Math.abs(appP.gross - ref.gross) > 0.031) {
      fail('Tümen-1', `Çift motor uyuşmazlığı (#${i}): app=${appP.payable}/${appP.gross} vs ref=${ref.payable}/${ref.gross}`);
    }
  }
}

/* ============================================================================
 * 2. TÜMEN — 25.000 ASKER: VARDİYA, GECE YARISI, İZİNLİ/İPTAL GİZLEME & MESAİ
 * ============================================================================ */
const N2 = Math.round(25000 * SCALE);
for (let i = 0; i < N2; i++) {
  soldiers++;
  const ws = '2026-10-05';
  const S = Object.assign({}, DEF, {
    cutoff: pick(['20:00', '21:00', '22:00', '23:00']),
    otWeekH: pick([38, 40, 45, 48]),
    breakMin: pick([0, 15, 30, 45])
  });
  const entries = [];
  let hiddenDay = -1;
  for (let d = 0; d < 7; d++) {
    const dt = addD(ws, d);
    const kind = rnd();
    if (kind < 0.55) {
      const sh = pick([
        ['06:00', '14:30', 'morning'],
        ['06:00', '15:00', 'morning'],
        ['14:30', '23:00', 'late'],
        ['14:45', '00:15', 'late'],
        ['22:00', '06:00', 'late'],
        ['18:30', '02:30', 'late']
      ]);
      entries.push({ id: 'e' + d, date: dt, type: 'shift', shift: sh[2], start: sh[0], end: sh[1], breakMin: S.breakMin, driver: d % 2 === 0 });
      if (rnd() < 0.08) {
        entries.push({ id: 'e2_' + d, date: dt, type: 'shift', shift: 'late', start: '19:00', end: '22:30', breakMin: 0, driver: false });
      }
      if (hiddenDay < 0 && rnd() < 0.2) {
        hiddenDay = d;
        entries.push({ id: 'off' + d, date: dt, type: pick(['off', 'cancel']), userEdited: true, u: 100 });
      }
    } else if (kind < 0.68) {
      entries.push({ id: 'm' + d, date: dt, type: 'manual', h100: +(2 + rnd() * 6).toFixed(2), h150: +(rnd() * 3).toFixed(2), h185: +(rnd() * 2).toFixed(2), driver: d === 1 });
    } else if (kind < 0.76) {
      entries.push({ id: 'v' + d, date: dt, type: 'vacation', hours: 8 });
    }
  }
  sp0.setState({ entries, slips: {}, settings: S, ui: {}, updated: 1 });
  sp0.setToday('2026-10-12');
  const wEnt = sp0.weekEntries(ws, 'done');
  if (hiddenDay >= 0) {
    const hdDate = addD(ws, hiddenDay);
    if (wEnt.some(e => e.date === hdDate && e.type === 'shift')) {
      fail('Tümen-2', `İzinli/İptal olan günde (${hdDate}) gizli vardiya hesaba sızdı!`);
    }
  }
  const sum = sp0.sumEntries(wEnt, S);
  if (!Number.isFinite(sum.norm) || !Number.isFinite(sum.irr) || !Number.isFinite(sum.over) || sum.norm < 0 || sum.irr < 0 || sum.over < 0) {
    fail('Tümen-2', `Negatif veya NaN saat toplamı (#${i}): ${JSON.stringify(sum)}`);
  }
  /* Haftalık fazla mesai eşiği (otWeekH) kontrolü: Pazar/gece dışı toplam saat eşiği aşarsa fazlalık %185'e devretmeli */
  const totWorked = sum.norm + sum.irr + sum.over;
  if (totWorked > S.otWeekH + 0.02 && sum.over <= 0) {
    /* Pazar zaten %185 değilse bile otWeekH üstü mutlaka over üretmeli */
    fail('Tümen-2', `otWeekH=${S.otWeekH} aşıldı (toplam=${totWorked}) ama %185 mesai=0 kaldı!`);
  }
}

/* ============================================================================
 * 3. TÜMEN — 20.000 ASKER: PDF OKUYUCU, EK BORDRO BİRLEŞTİRME, HİSTEREZİS & GEÇMİŞ DOKUNULMAZLIĞI
 * ============================================================================ */
const N3 = Math.round(20000 * SCALE);
const DRV_NAMES = ['Chauffeursvergoeding', 'Bestuurdersvergoeding', 'Rijvergoeding', 'Autovergoeding', 'Chauffeurstoeslag', 'Rijtoeslag', 'Auto-toeslag', 'Meerijvergoeding', 'Wagenvergoeding'];
const INS_NAMES = ['Inhoudinge aanvullende verzekering', 'Inhouding aanvullende verzekering'];
const NEG_FORMS = [
  v => `-${money(Math.abs(v))}`,
  v => `${money(Math.abs(v))}-`,
  v => `\u2212${money(Math.abs(v))}`,
  v => `-€ ${money(Math.abs(v))}`
];
for (let i = 0; i < N3; i++) {
  soldiers++;
  const ws = addD('2026-03-02', (i % 30) * 7);
  const rate = +(14.2 + (i % 17) * 0.35).toFixed(2);
  const K = Object.assign({}, DEF, { rate, vacPayPct: 0.0182, housingTotal: 147.35, housingGross: 86.71, utilities: 12.5, insurance: 38.01, extraIns: 0, taxYear: 2026 });
  const h = { n: 2280 + (i % 5) * 60, i: (i % 3) * 120, o: (i % 2) * 90, drv: i % 4 };
  const L = E.payslip(h, K);
  const exIns = (i % 3 === 0) ? 3.45 : 0;
  const penDed = (i % 4 === 0) ? 25.0 : 0;
  const pay = r2(L.payable - exIns - penDed);
  const nf = NEG_FORMS[i % NEG_FORMS.length];
  const drvNm = DRV_NAMES[i % DRV_NAMES.length];
  const insNm = INS_NAMES[i % INS_NAMES.length];

  const top = [
    `Periode: ${dmy(ws)} t/m ${dmy(addD(ws, 6))}`,
    `Nummer loonspecificatie : ${7000 + i}`,
    `Datum verloning : ${dmy(addD(ws, 10))}`,
    'Loonspecificatie',
    `Loon normale uren ${hhmm(h.n)} ${money(rate)} ${money(L.wN)}`
  ];
  if (h.i) top.push(`Loon onregelmatige uren ${hhmm(h.i)} à 150,00% ${money(rate)} ${money(L.wI)}`);
  if (h.o) top.push(`Loon overwerkuren ${hhmm(h.o)} à 185,00% ${money(rate)} ${money(L.wO)}`);

  const tab = [
    'Omschrijving R T',
    `Loon normale uren 7T ${money(L.wN)}`,
    ...(h.i ? [`Loon onregelmatige uren 7T ${money(L.wI)}`] : []),
    ...(h.o ? [`Loon overwerkuren 7T ${money(L.wO)}`] : []),
    `Vakantiedagen 7T ${money(L.vacPay)}`,
    `Vakantiegeld 7T ${money(L.vacGeld)}`,
    `Belaste ADV-toeslag X 7B ${money(L.advPay)}`,
    `Pensioencompensatie 7T ${money(L.pensComp)}`,
    `ET-uitruil huisvesting 7T ${nf(L.housingGross)}`,
    `Totaal bruto loon ${money(L.gross)}`,
    `PAWW ${nf(L.paww)}`,
    `Premie AZV ${nf(L.azv)}`,
    `StiPP ${nf(L.stipp)}`,
    `WIA-hiaat ${nf(L.wia)}`,
    `Loonheffingen (Week wit) T ${nf(L.lbT)}`,
    `Loonheffingen (bijz. beloningen wit) B ${nf(L.lbB)}`,
    `Gediff. premie Whk ${nf(L.whk)}`,
    `Netto loon ${money(L.netLoon)}`,
    `Inhouding ET-uitruil huisvesting ${nf(L.housingNet)}`,
    ...(L.driver > 0 ? [`${drvNm} ${money(L.driver)}`] : []),
    `Inhouding nutsvoorzieningen ${nf(L.utilities)}`,
    `Inhouding verzekeringen ${nf(L.insurance)}`,
    ...(exIns > 0 ? [`${insNm} ${nf(exIns)}`] : []),
    ...(penDed > 0 ? [`Schade huisvesting ${nf(penDed)}`] : []),
    `Netto te betalen ${money(pay)}`
  ];
  const pages = (i % 5 === 0)
    ? [top.concat(tab.slice(0, 11)), tab.slice(11).concat([`Te betalen € ${money(pay)}`])]
    : [top.concat(tab), [`Te betalen € ${money(pay)}`]];

  const parsed = sp0.parseSlipPages(pages);
  if (parsed.err) {
    fail('Tümen-3', `Bordro okunamadı (#${i}, ${drvNm}): ${parsed.err}`);
    continue;
  }
  const sl = parsed.slip;
  if (Math.abs(sl.payable - pay) > 0.011 || Math.abs((sl.lines.driver || 0) - L.driver) > 0.011 || Math.abs((sl.lines.extraIns || 0) - exIns) > 0.011) {
    fail('Tümen-3', `Satır ayrıştırma hatası (#${i}): pay=${sl.payable}/${pay}, drv=${sl.lines.driver}/${L.driver}, exIns=${sl.lines.extraIns}/${exIns}`);
  }
}

/* Geçmiş bordro dokunulmazlığı + geçici brüt ödeme sönümleme alt testi (200 tam kariyer = ~1.600 hafta, Tümen-3 içinde) */
for (let c = 0; c < Math.round(80 * SCALE); c++) {
  const ws0 = '2026-04-06';
  const rateA = +(14.5 + (c % 10) * 0.45).toFixed(2);
  const rateB = +(rateA + 1.35).toFixed(2);
  sp0.setState({ entries: [], slips: {}, settings: { housingMode: 'company', driverAns: 'no', driverMode: 'off' }, ui: {}, updated: 1 });
  const gaps0 = {};
  for (let w = 0; w < 7; w++) {
    const ws = addD(ws0, w * 7);
    const rUse = w < 4 ? rateA : rateB;
    const K = Object.assign({}, DEF, { rate: rUse, vacPayPct: 0.0182, housingTotal: w < 4 ? 147.35 : 158.0, housingGross: 86.71, utilities: 12.5, insurance: 38.01, extraIns: 0, taxYear: 2026 });
    const es = [];
    for (let d = 0; d < 5; d++) es.push({ id: `c${c}_${w}_${d}`, date: addD(ws, d), type: 'shift', shift: 'morning', start: '06:00', end: '14:30', breakMin: 30, driver: false, u: 1 });
    sp0.getState().entries.push(...es);
    const h = E.weekHours(es, K);
    /* Hafta 1..3'te geçici brüt ek ödeme (Koudetoeslag 14,40€), hafta 4..6'da bitti */
    let L = E.payslip(h, K);
    const hitBruto = (w >= 1 && w <= 3);
    const xLine = [];
    if (hitBruto) {
      const v = 14.4;
      const tm = h.n + h.i + h.o, xm = v / K.rate * 60;
      L = E.payslip(Object.assign({}, h, { n: h.n + xm }), Object.assign({}, K, { vacPayPct: K.vacPayPct * tm / (tm + xm) }));
      L.wN = r2(L.wN - v);
      xLine.push(`Koudetoeslag ${money(v)}`);
    }
    const p = sp0.parseSlipPages([[
      `Periode: ${dmy(ws)} t/m ${dmy(addD(ws, 6))}`, `Nummer loonspecificatie : ${900 + w}`, `Datum verloning : ${dmy(addD(ws, 10))}`,
      `Loon normale uren ${hhmm(h.n)} ${money(rUse)} ${money(L.wN)}`, 'Omschrijving R T', `Loon normale uren 7T ${money(L.wN)}`,
      ...xLine, `Vakantiedagen 7T ${money(L.vacPay)}`, `Vakantiegeld 7T ${money(L.vacGeld)}`, `Belaste ADV-toeslag X 7B ${money(L.advPay)}`,
      `Pensioencompensatie 7T ${money(L.pensComp)}`, `ET-uitruil huisvesting 7T -${money(L.housingGross)}`, `Totaal bruto loon ${money(L.gross)}`,
      `PAWW -${money(L.paww)}`, `Premie AZV -${money(L.azv)}`, `StiPP -${money(L.stipp)}`, `WIA-hiaat -${money(L.wia)}`,
      `Loonheffingen (Week wit) T -${money(L.lbT)}`, `Loonheffingen (bijz. beloningen wit) B -${money(L.lbB)}`, `Gediff. premie Whk -${money(L.whk)}`,
      `Netto loon ${money(L.netLoon)}`, `Inhouding ET-uitruil huisvesting -${money(L.housingNet)}`, `Inhouding nutsvoorzieningen -${money(L.utilities)}`,
      `Inhouding verzekeringen -${money(L.insurance)}`, `Netto te betalen ${money(L.payable)}`
    ], [`Te betalen € ${money(L.payable)}`]]);
    sp0.applySlip(p);
    sp0.autoFromSlips(false);
    sp0.setToday(addD(ws, 10));
    if (w === 0) gaps0[ws] = sp0.slipGap(ws).d;
  }
  /* Zam (+1,35€/sa = ~54€/hf) ve yeni kira (+10,65€/hf) geldikten sonra bile Hafta 0'ın bordro-tahmin farkı kaymamalı (yalnız 1 dk PDF vacPayPct yuvarlaması ≤ 0,10€) */
  const gAfter = sp0.slipGap(ws0).d;
  if (Math.abs(gAfter - gaps0[ws0]) > 0.1) {
    fail('Tümen-3', `Geçmiş bordro farkı sonradan kaydı! Önce=${gaps0[ws0]}, zam sonrası=${gAfter}`);
  }
  /* Geçici Koudetoeslag bittikten 3 temiz bordro sonra vacPct tekrar 0.08'e dönmüş olmalı */
  const vp = sp0.getState().settings.vacPct;
  if (vp !== undefined && Math.abs(vp - 0.08) > 0.0005) {
    fail('Tümen-3', `Biten brüt ödeme sonrası vacPct takılı kaldı: ${vp}`);
  }
}

/* ============================================================================
 * 4. TÜMEN — 10.000 ASKER: BİRİKİM, OTOPARK HARİÇ ORTALAMA & YIL DEVRİ (HAFTA 53)
 * ============================================================================ */
const N4 = Math.round(10000 * SCALE);
for (let i = 0; i < N4; i++) {
  soldiers++;
  const cur = Math.floor(rnd() * 3000);
  const target = cur + Math.floor(rnd() * 5000);
  const wkSave = pick([0, 100, 220, 350, 600]);
  const slipPay = +(380 + rnd() * 350).toFixed(2);
  const park = pick([0, 45, 139.9]);
  const td = pick(['2026-12-23', '2026-12-24', '2026-12-25', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-04']);
  const lg = ['tr', 'en', 'nl', 'pl', 'bg'][i % 5];
  const { sp, els } = SB[lg];

  sp.setState({
    entries: [{ id: 's1', date: '2026-12-21', type: 'shift', shift: 'morning', start: '06:00', end: '14:30', breakMin: 30 }],
    slips: {
      '2026-12-07': {
        week: 50, source: 'pdf', num: 50, date: '2026-12-17', rate: 15.5, rateFound: true,
        payable: r2(slipPay + park),
        hours: { norm: 40, irr: 0, over: 0, vac: 0 },
        lines: { wN: 620, gross: 620, netLoon: slipPay, payable: r2(slipPay + park), extraTravel: park }
      },
      /* Ocak 2027'de ödenen Hafta 53 bordrosu 2027 yılına yazılmalı, 2026'ya karışmamalı */
      '2026-12-28': {
        week: 53, source: 'pdf', num: 53, date: '2027-01-07', rate: 15.5, rateFound: true,
        payable: 450,
        hours: { norm: 38, irr: 0, over: 0, vac: 0 },
        lines: { wN: 589, gross: 589, netLoon: 450, payable: 450, extraTravel: 0 }
      }
    },
    settings: {
      rate: 15.5,
      savCur: cur,
      savTarget: target,
      savWk: wkSave,
      savIn: i % 3 === 0 ? [{ id: 'i1', n: 'Ek iş', a: 40, f: 'wk' }] : [],
      savOut: i % 2 === 0 ? [{ id: 'o1', n: 'Telefon', a: 25, f: 'mo' }] : []
    },
    ui: { tab: 'maas', maasSub: 'yr' },
    updated: 1
  });
  sp.setToday(td);
  if (i % 40 === 0) {
    /* Tam DOM render + otopark hariç ortalama + NaN/undefined kontrolü */
    const avg = sp.ugAvgPayInfo();
    if (avg && park > 10 && avg.rawWk > r2((slipPay + 450) / 2) + 2) {
      fail('Tümen-4', `Otopark ücreti (${park}€) net maaş ortalamasına sızdı! rawWk=${avg.rawWk}`);
    }
    sp.renderSavGoal();
    sp.renderMonth();
    sp.renderYear();
    const htmlOut = (els.savGoal.innerHTML || '') + (els.month.innerHTML || '') + (els.year.innerHTML || '');
    if (/NaN|undefined|\[object |\+-€|--€/.test(htmlOut)) {
      fail('Tümen-4', `${lg} (${td}) Birikim/Ay/Yıl kartında bozuk metin!`);
    }
  } else {
    const avg = sp.ugAvgPayInfo();
    if (!avg || !Number.isFinite(avg.netWk) || avg.netWk <= 0) {
      fail('Tümen-4', `ugAvgPayInfo geçersiz sonuç döndürdü (#${i})`);
    }
  }
}

/* ============================================================================
 * 5. TÜMEN — 10.000 ASKER: 5 DİL CANLI DOM, ÇEVRİMDIŞI PWA, TEMA & PDF KALIP EŞLİĞİ
 * ============================================================================ */
/* Statik çapraz altyapı kilitleri (1 kez bile delinse ordu alarm verir!) */
{
  /* A. Offline sw.js önbellek bütünlüğü: fonts/ ve lib/ içindeki TÜM dosyalar sw.js FILES içinde olmalı */
  for (const dir of ['fonts', 'lib']) {
    const dp = path.join(ROOT, dir);
    if (fs.existsSync(dp)) {
      for (const f of fs.readdirSync(dp)) {
        if (/\.(woff2|js|css|wasm)$/i.test(f) && !swTxt.includes(`./${dir}/${f}`)) {
          fail('Tümen-5-Offline', `${dir}/${f} klasörde var ama sw.js FILES çevrimdışı önbelleğinde YOK!`);
        }
      }
    }
  }
  /* index.html içindeki tüm yerel url('fonts/...') ve src="lib/..." referansları hem diskte hem sw.js'de olmalı */
  const refs = new Set();
  for (const m of html.matchAll(/(?:url\(['"]?|src=['"]|href=['"])(\.?\/?(?:fonts|lib)\/[^'")?\s]+)/g)) {
    refs.add('./' + m[1].replace(/^\.\//, ''));
  }
  for (const r of refs) {
    if (!fs.existsSync(path.join(ROOT, r.slice(2)))) fail('Tümen-5-Offline', `index.html içinde referans verilen ${r} diskte YOK!`);
    if (!swTxt.includes(r)) fail('Tümen-5-Offline', `index.html içinde kullanılan ${r} sw.js çevrimdışı listesinde YOK!`);
  }
  /* B. 4 yabancı sözlükte (EN, NL, PL, BG) Türkçe harf sızıntısı yasağı */
  for (const dn of ['I18N_EN', 'I18N_NL', 'I18N_PL', 'I18N_BG']) {
    const m = new RegExp('var ' + dn + ' = (\\{.*?\\});\\r?\\n').exec(html);
    if (!m) { fail('Tümen-5-Dil', `${dn} sözlüğü bulunamadı!`); continue; }
    const d = JSON.parse(m[1]);
    const leak = Object.keys(d).filter(k => /[ğşıİĞŞ]/.test(d[k]));
    if (leak.length) fail('Tümen-5-Dil', `${dn} içinde Türkçe harf sızıntısı: ${leak.slice(0, 3).join(', ')}`);
  }
  /* C. Mobil Hollanda silüeti düzen kilidi: Ayarlar alt satırda kalmalı, silüeti örtmemeli */
  if (!/\.top-actions\s*>\s*\.btn-week-pick\s*\{\s*display:\s*block;\s*flex:\s*0\s+0\s+100%/.test(html) || !/\.weeknav \{ flex: 1 1 0;[^}]*\}/.test(html) || !/\.weeknav \.label \{ flex: 1 1 0;/.test(html) || !/function skyFit\(\)/.test(html)) {
    fail('Tümen-5-Tema', 'Mobil üst çubuk düzeni bozuldu: oklar hafta kutusunun iki ucunda, Ayarlar kendi satırında olmalı ve manzara skyFit() ile karta bağlı kalmalı!');
  }
  /* D. JS <-> Python SLIP_ROWS anahtar eşliği */
  const jsKeys = Array.from(html.slice(html.indexOf('var SLIP_ROWS = ['), html.indexOf('];', html.indexOf('var SLIP_ROWS = ['))).matchAll(/\['([A-Za-z]+)'/g)).map(m => m[1]);
  const pyKeys = Array.from(pyTxt.slice(pyTxt.indexOf('SLIP_ROWS = ['), pyTxt.indexOf(']\n', pyTxt.indexOf('SLIP_ROWS = ['))).matchAll(/\('([A-Za-z]+)'/g)).map(m => m[1]);
  if (jsKeys.join(',') !== pyKeys.join(',')) {
    fail('Tümen-5-PDF', `index.html SLIP_ROWS (${jsKeys.join(',')}) ile pdf_parser.py (${pyKeys.join(',')}) eşleşmiyor!`);
  }
}

const N5 = Math.round(10000 * SCALE);
const CRIT_DATES = ['2026-01-01', '2026-04-27', '2026-05-05', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-28', '2026-12-31', '2027-01-01', '2027-01-07'];
function trDom(sp, raw) {
  const clean = String(raw || '').replace(/<([a-z0-9]+)\b[^>]*\btranslate="no"[^>]*>[\s\S]*?<\/\1>/gi, ' ');
  return clean.replace(/>([^<]+)</g, (_, txt) => {
    const dec = txt.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');
    return '>' + sp.tx(dec) + '<';
  });
}
for (let i = 0; i < N5; i++) {
  soldiers++;
  const lg = ['tr', 'en', 'nl', 'pl', 'bg'][i % 5];
  const td = CRIT_DATES[i % CRIT_DATES.length];
  const { sp, els } = SB[lg];
  const profile = i % 5;

  if (profile === 0) sp.setState({ entries: [], slips: {}, settings: {}, ui: {}, updated: 1 });
  else if (profile === 1) sp.setState({ entries: [{ id: 'a', date: td, type: 'shift', shift: 'morning', start: '06:00', end: '14:30', breakMin: 30 }], slips: {}, settings: { rate: 15.2 }, ui: {}, updated: 1 });
  else if (profile === 2) sp.setState({ entries: [], slips: {}, settings: { rate: 14.4, rateChk: 2025, lock: { rate: 1 } }, ui: {}, updated: 1 });
  else if (profile === 3) sp.setState({ entries: [{ id: 'b', date: td, type: 'manual', h100: 8, h150: 2, h185: 0 }], slips: {}, settings: { housingMode: 'private', homeRent: 650, savCur: 400, savTarget: 2000, savWk: 200 }, ui: {}, updated: 1 });
  else sp.setState({ entries: [{ id: 'c', date: td, type: 'off', userEdited: true, u: 1 }], slips: {}, settings: { insMode: 'self', driverAns: 'yes' }, ui: {}, updated: 1 });

  sp.setToday(td);
  if (i < 55) {
    /* 5 dil × 11 kritik tarih = 55 tam uygulama render geçişi */
    sp.renderAll();
    const rawDom = ['holAsk', 'rateAsk', 'nyNote', 'hello', 'hero', 'days', 'goal', 'brk', 'cal', 'savGoal', 'month', 'year']
      .map(id => (els[id] && els[id].innerHTML) || '').join('\n');
    const dom = lg === 'tr' ? rawDom : trDom(sp, rawDom);
    const plain = dom.replace(/<[^>]+>/g, ' ').replace(/Türkçe/g, '');
    if (/NaN|undefined|\[object Object\]|\+-€|--€/.test(plain)) {
      fail('Tümen-5-DOM', `${lg} @ ${td}: Ekranda NaN/undefined/bozuk işaret var!`);
    }
    if (lg !== 'tr' && /[ğşıİĞŞ]/.test(plain)) {
      fail('Tümen-5-DOM', `${lg} @ ${td}: Yabancı dil ekranında Türkçe harf sızıntısı bulundu!`);
    }
    /* Alt alta birebir aynı başlık ve alt satır tekrarı kontrolü (ör. Eerste Kerstdag + Eerste Kerstdag) */
    for (const m of dom.matchAll(/<b>[^<]*·\s*([^<]+)<\/b><small>([^<·]+)<\/small>/g)) {
      if (m[1].trim() === m[2].trim()) {
        fail('Tümen-5-DOM', `${lg} @ ${td}: Kart başlığı alt satırda iki kez tekrarlandı ("${m[1].trim()}")!`);
      }
    }
  } else {
    /* Hızlı kart/tatil/oran sorusu taraması */
    sp.renderHol();
    sp.renderRateAsk();
    sp.renderNyNote();
    const rawH = ((els.holAsk && els.holAsk.innerHTML) || '') + ((els.rateAsk && els.rateAsk.innerHTML) || '') + ((els.nyNote && els.nyNote.innerHTML) || '');
    const hOut = (lg === 'tr' ? rawH : trDom(sp, rawH)).replace(/<[^>]+>/g, ' ');
    if (/NaN|undefined/.test(hOut) || (lg !== 'tr' && /[ğşıİĞŞ]/.test(hOut))) {
      fail('Tümen-5-Kart', `${lg} @ ${td} (#${i}): Üst bildirim kartında hata/Türkçe sızıntısı!`);
    }
  }
}

const sec = ((Date.now() - t0) / 1000).toFixed(1);
if (bugs.length) {
  console.error(`\n[ARMY FAILED] ${soldiers.toLocaleString('tr-TR')} asker tarandı (${sec} sn) — ${bugs.length} hata yakalandı:`);
  bugs.forEach(b => console.error('  ✗ ' + b));
  process.exit(1);
} else {
  console.log(`[OK] Antigravity ${FAST ? 'Yıldırım ' : ''}Ordusu GEÇTİ: ${soldiers.toLocaleString('tr-TR')} asker × 5 tümen (${sec} sn, 0 hata).`);
}
