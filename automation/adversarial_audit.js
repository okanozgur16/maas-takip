#!/usr/bin/env node
/**
 * ShiftPay General Adversarial Behavioral, Time-Travel, Bilingual & Payroll Invariance Audit
 * ------------------------------------------------------------------------------------------
 * Runs inside Node (zero external dependencies) on EVERY CI push (and locally via
 * `node automation/adversarial_audit.js`).
 *
 * Unlike a narrow syntax or single-call smoke test, this harness executes the REAL inline
 * JavaScript of `index.html` across:
 *   1. 200+ payroll & overtime math combinations (algebraic consistency, NaN/Infinity guard,
 *      2026 vs 2027 tax boundary, company/monthly/private housing, driver/calib/custom lines)
 *   2. Historical PDF payslip immutability (locking wages via Settings or #rateAsk on any date,
 *      legacy pre-v140 locks without rateSetW, mid-month raises, calibFit non-corruption)
 *   3. 7-day-of-week + Year-Rollover (2026 -> 2027, Week 53 2026-12-28) + Public-Holiday matrix
 *      across ALL rendered cards (Hero, Days, Goal, Break, SlipChk, Cal, SavGoal, Month, Year,
 *      HolAsk, RateAsk, Settings, Hello) under empty, shifts-only, single-slip, and multi-year states
 *   4. Savings Payday (Thursday) & Duration grammar invariants across 0..400 days & Mon-Sun
 *   5. Monthly Summary <-> Year Totals cross-card reconciliation & cross-year YTD isolation
 *   6. Planbition user-edit protection (`holNo`, `toggleOff`, `toggleCancel`)
 *   7. General "Komik Hata" & Bilingual (TR + EN) output linter across all rendered HTML
 *      (duplicate words like "sonra sonra" / "in in", "Bugün sonra" / "in Today", "1 wks",
 *      NaN / undefined / [object Object], double signs, and Turkish leaks in English mode)
 */

'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const HTML_PATH = path.join(ROOT, 'index.html');
const html = fs.readFileSync(HTML_PATH, 'utf8');

let failures = 0;
let checks = 0;
function ok(cond, msg) {
  checks++;
  if (!cond) {
    failures++;
    console.error('  [FAIL] ' + msg);
  }
}
function eq(a, b, msg) {
  checks++;
  if (a !== b) {
    failures++;
    console.error(`  [FAIL] ${msg} (expected ${JSON.stringify(b)}, got ${JSON.stringify(a)})`);
  }
}
function near(a, b, tol, msg) {
  checks++;
  if (!Number.isFinite(a) || !Number.isFinite(b) || Math.abs(a - b) > tol) {
    failures++;
    console.error(`  [FAIL] ${msg} (expected ${b} ± ${tol}, got ${a})`);
  }
}

const { makeSandbox } = require('./app_sandbox.js');

console.log('=== ShiftPay General Adversarial Audit ===');

/* --------------------------------------------------------------------------
 * SUITE 0: 7-File Version Sync, Duplicate HTML IDs & I18N_EN Integrity
 * -------------------------------------------------------------------------- */
console.log('[0/7] 7-file version sync, HTML ID uniqueness & I18N_EN Turkish-character guard...');
{
  const appVerM = /APP_VER\s*=\s*'([^']+)'/.exec(html);
  ok(!!appVerM, 'APP_VER found in index.html');
  const ver = appVerM ? appVerM[1] : '';
  const vj = JSON.parse(fs.readFileSync(path.join(ROOT, 'version.json'), 'utf8'));
  eq(vj.v, ver, 'version.json matches APP_VER');
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  ok(sw.includes(ver), 'sw.js CACHE includes APP_VER');
  for (const docFile of ['README.md', 'CLAUDE.md', 'AI-CONTEXT.md', 'AI-HANDOFF.md']) {
    const p = path.join(ROOT, docFile);
    if (fs.existsSync(p)) ok(fs.readFileSync(p, 'utf8').includes(ver), `${docFile} includes active version ${ver}`);
  }
  const staticHtml = html.replace(/<script[\s\S]*?<\/script>/gi, '');
  const seenIds = new Set(), dupIds = [];
  let idM;
  const idScan = /\sid="([^"]+)"/g;
  while ((idM = idScan.exec(staticHtml))) {
    if (seenIds.has(idM[1])) dupIds.push(idM[1]);
    seenIds.add(idM[1]);
  }
  eq(dupIds.length, 0, 'Zero duplicate HTML element IDs in index.html');
  const i18nM = /var I18N_EN = (\{[\s\S]*?\});\s*\r?\n/.exec(html);
  ok(!!i18nM, 'I18N_EN dictionary parses cleanly');
  if (i18nM) {
    const dict = JSON.parse(i18nM[1]);
    const badKeys = Object.keys(dict).filter(k => /[ğşıİöüçĞŞÖÜÇ]/.test(dict[k]));
    eq(badKeys.length, 0, 'Zero Turkish characters in I18N_EN English values');
  }
}

const { sp, els } = makeSandbox('tr', '2026-12-19');

/* --------------------------------------------------------------------------
 * SUITE 1: 200+ Core Payroll Engine Invariants & Algebraic Sanity
 * -------------------------------------------------------------------------- */
console.log('[1/7] Core payroll engine matrix (200+ combinations, 2026/2027 tax, housing, overtime)...');
{
  const rates = [13.68, 14.99, 15.40, 16.50, 19.25];
  const hoursCases = [
    { norm: 0, irr: 0, over: 0, vacH: 0, driverDays: 0, any: false },
    { norm: 8, irr: 0, over: 0, vacH: 0, driverDays: 1, any: true },
    { norm: 38, irr: 0, over: 0, vacH: 0, driverDays: 5, any: true },
    { norm: 32, irr: 8, over: 4, vacH: 0, driverDays: 5, any: true },
    { norm: 40, irr: 6, over: 7, vacH: 8, driverDays: 6, any: true },
    { norm: 0, irr: 0, over: 0, vacH: 38, driverDays: 0, any: true, noAutoVac: true }
  ];
  const housingCases = [
    { housingMode: 'company', housingTotal: 147.35, housingGross: 86.71, utilities: 12.5, insurance: 38.01 },
    { housingMode: 'none', housingTotal: 0, housingGross: 0, utilities: 0, insurance: 0, customOut: 195 },
    { housingMode: 'monthly', housingTotal: 520, housingGross: 0, utilities: 10, insurance: 36.5 }
  ];
  const taxYears = [2026, 2027];
  let combos = 0;
  for (const r of rates) {
    for (const hc of hoursCases) {
      for (const ho of housingCases) {
        for (const ty of taxYears) {
          const S = Object.assign({}, sp.DEFAULTS, {
            rate: r, taxYear: ty, advMode: combos % 2 ? 'cap45' : 'non185',
            driverDay: 5, extraIns: combos % 3 === 0 ? 4.2 : 0, customIn: combos % 4 === 0 ? 15 : 0,
            customOut: ho.customOut || 0, calibAdj: combos % 5 === 0 ? -3.5 : 0, calibSlope: 0
          }, ho);
          const p = sp.calcPay(hc, S);
          combos++;
          for (const k of ['gross', 'tax', 'netLoon', 'payable']) {
            ok(Number.isFinite(p[k]), `calcPay finite ${k} on combo #${combos}`);
          }
          if (!hc.any) {
            eq(p.payable, 0, 'Empty week payable must be 0');
            eq(p.gross, 0, 'Empty week gross must be 0');
          } else {
            ok(p.tax >= 0 && p.tax <= Math.max(0, p.gross) + 0.05, `Tax bounds valid on combo #${combos}`);
            const expPayable = Math.round((p.netLoon - p.housingNet - p.utilities - p.insurance - p.extraIns + p.driver + p.customIn - p.customOut + (p.calib || 0)) * 100) / 100;
            near(p.payable, expPayable, 0.02, `Algebraic payable identity on combo #${combos}`);
          }
        }
      }
    }
  }
  // Verify otWeekH (45h threshold -> 185%) consistency across sumEntries, netWithExtra, hoursToGoal
  const wTest = '2026-11-16';
  const entries45 = [0, 1, 2, 3, 4, 5].map(i => ({
    id: 'sh' + i, type: 'shift', shift: 'morning', date: sp.addDays(wTest, i), start: '06:00', end: '15:30', breakMin: 30, driver: false
  })); // 6 x 9h = 54h -> 45h norm + 9h over (185%)
  const S45 = Object.assign({}, sp.DEFAULTS, { otWeekH: 45, driverDay: 0 });
  const sum45 = sp.sumEntries(entries45, S45);
  eq(sum45.norm, 45, 'otWeekH=45 caps norm at 45h');
  eq(sum45.over, 9, 'otWeekH=45 promotes excess 9h to 185% over');
  const base5 = sp.sumEntries(entries45.slice(0, 5), S45); // 45h exact
  const nwe = sp.netWithExtra(base5, 4, S45);
  const direct49 = sp.calcPay(sp.sumEntries(entries45.slice(0, 5).concat([{ id: 'x', type: 'shift', shift: 'morning', date: sp.addDays(wTest, 5), start: '06:00', end: '10:30', breakMin: 30 }]), S45), S45).payable;
  near(nwe, direct49, 0.02, 'netWithExtra above 45h matches sumEntries 185% promotion');
}

/* --------------------------------------------------------------------------
 * SUITE 2: Historical PDF Payslip Immutability & Wage Lock Safety
 * -------------------------------------------------------------------------- */
console.log('[2/7] Historical PDF payslip immutability across wage changes & legacy locks...');
{
  function makePdfSlip(ws, wkNum, rate, normH, datePaid) {
    const S0 = Object.assign({}, sp.DEFAULTS, { rate, housingTotal: 147.35, housingGross: 86.71, utilities: 12.5, insurance: 38.01, driverDay: 5, taxYear: +datePaid.slice(0, 4) });
    const p = sp.calcPay({ norm: normH, irr: 0, over: 0, vacH: 0, driverDays: 5, count: 5, any: true, noAutoVac: true }, S0);
    return {
      week: wkNum, source: 'pdf', num: wkNum, date: datePaid, rate, rateFound: true,
      hours: { norm: normH, irr: 0, over: 0, vac: 0 }, vacAccH: 3.5,
      lines: {
        wN: Math.round(normH * rate * 100) / 100, wI: 0, wO: 0, leer: 0, vacPay: 0,
        vacGeld: p.vacGeld, advPay: p.advPay, pensComp: p.pensComp, housingGross: p.housingGross,
        gross: p.gross, paww: p.paww, azv: p.azv, stipp: p.stipp, wia: p.wia,
        lbT: p.tax, lbB: 0, whk: p.whk, netLoon: p.netLoon, housingNet: p.housingNet,
        driver: 25, utilities: 12.5, insurance: 38.01, extraIns: 0, extraTravel: 18.4,
        payable: Math.round((p.payable + 18.4) * 100) / 100
      },
      payable: Math.round((p.payable + 18.4) * 100) / 100,
      corr: [], other: [], parts: [{ num: wkNum, date: datePaid, paid: Math.round((p.payable + 18.4) * 100) / 100 }]
    };
  }

  const weeks26 = [
    ['2026-11-16', 47, 15.40, 40, '2026-11-26'],
    ['2026-11-23', 48, 15.40, 38, '2026-12-03'],
    ['2026-11-30', 49, 15.40, 42, '2026-12-10'],
    ['2026-12-07', 50, 15.40, 40, '2026-12-17']
  ];
  const entries = [];
  const slips = {};
  for (const [ws, wn, rt, nh, dp] of weeks26) {
    slips[ws] = makePdfSlip(ws, wn, rt, nh, dp);
    for (let d = 0; d < 5; d++) {
      const shH = nh / 5;
      const endH = 6 + shH + 0.5;
      const eh = String(Math.floor(endH)).padStart(2, '0') + ':' + String(Math.round((endH % 1) * 60)).padStart(2, '0');
      entries.push({ id: `e_${ws}_${d}`, type: 'shift', shift: 'morning', date: sp.addDays(ws, d), start: '06:00', end: eh, breakMin: 30, driver: true });
    }
  }

  sp.setToday('2026-12-19');
  sp.setState({ v: 3, settings: { rate: 15.40, driverAns: 'yes', driverMode: 'on' }, entries, slips, ytd: { asOf: '2026-12-07', gross: 28500, tax: 3400, ins: 1850, vacBal: 64 } });
  sp.autoFromSlips(false);
  const baselineGaps = weeks26.map(([ws]) => sp.slipGap(ws).d);

  // Scenario A: Legacy pre-v140 locked rate (lock.rate=1, NO rateSetW) with higher wage
  sp.getState().settings.rate = 17.25;
  sp.getState().settings.lock = { rate: 1 };
  delete sp.getState().settings.rateSetW;
  weeks26.forEach(([ws], idx) => {
    eq(sp.slipGap(ws).d, baselineGaps[idx], `Legacy lock.rate without rateSetW must not shift historical slipGap for ${ws}`);
  });

  // Scenario B: Jan 20, 2027 user enters new wage €16.80 via #rateAsk after Week 1 (2027-01-04) was still paid at €15.40
  sp.setToday('2027-01-20');
  sp.getState().slips['2027-01-04'] = makePdfSlip('2027-01-04', 1, 15.40, 40, '2027-01-14');
  for (let d = 0; d < 5; d++) {
    sp.getState().entries.push({ id: `e_2027_${d}`, type: 'shift', shift: 'morning', date: sp.addDays('2027-01-04', d), start: '06:00', end: '14:30', breakMin: 30, driver: true });
  }
  const w1GapBefore = sp.slipGap('2027-01-04').d;
  els.rateAskIn.value = '16,80';
  sp.fireClick('rateSave');
  eq(sp.getState().settings.rate, 16.80, 'rateSave updates settings.rate for future weeks');
  eq(sp.getState().settings.rateSetW, '2027-01-18', 'rateSave sets rateSetW to weekStart(today), not backdated to Jan 4');
  eq(sp.slipGap('2027-01-04').d, w1GapBefore, 'Week 1 (2027-01-04) PDF slip keeps its own €15.40 rate after Jan 20 rateSave');
  sp.autoFromSlips(false);
  eq(sp.getState().settings.rate, 16.80, 'autoFromSlips keeps locked future rate €16.80');
  ok(!sp.getState().settings.calib, 'calibFit does not invent fake calibration from wage lock difference');
}

/* --------------------------------------------------------------------------
 * SUITE 3: Savings Payday (Mon-Sun) & Duration Grammar Matrix (0..400 days)
 * -------------------------------------------------------------------------- */
console.log('[3/7] Savings payday (Mon-Sun) & bilingual duration grammar (0..400 days)...');
{
  // Test all 7 days of a week (Mon Dec 14 .. Sun Dec 20) when savedAt is stale ('2026-12-01')
  const weekDays = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20'];
  for (const dIso of weekDays) {
    sp.setToday(dIso);
    const tr = sp.ugRunTrack(1000, 1200, 250, 450, [], false, '2026-12-01');
    ok(tr.dateIso >= dIso, `ugRunTrack target date (${tr.dateIso}) must never be in the past on ${dIso}`);
    if (dIso <= '2026-12-17') {
      eq(tr.dateIso, '2026-12-17', `Mon-Thu (${dIso}) with un-updated savings targets this week's Thursday`);
    } else {
      eq(tr.dateIso, '2026-12-24', `Fri-Sun (${dIso}) with un-updated savings must NOT count past Thursday Dec 17 as deposited`);
    }
  }
  // If user updates savings ON Thursday Dec 17, first future deposit is next Thursday Dec 24
  sp.setToday('2026-12-17');
  const trUpdatedThu = sp.ugRunTrack(1250, 1450, 250, 450, [], false, '2026-12-17');
  eq(trUpdatedThu.dateIso, '2026-12-24', 'Updating savings on payday Thursday advances next deposit to next Thursday');

  // Test ugDurTxt & full rendered SavGoal sentences across 0..90 days in TR and EN
  for (const lang of ['tr', 'en']) {
    sp.setLang(lang);
    for (const d of [0, 1, 2, 5, 6, 7, 8, 14, 21, 45]) {
      const txt = sp.ugDurTxt(d);
      ok(!/sonra\s+sonra|in\s+in\b|\b1\s+wks\b|\b1\s+days\b/i.test(txt), `ugDurTxt(${d}) clean in ${lang}: "${txt}"`);
    }
  }
}

/* --------------------------------------------------------------------------
 * SUITE 4: Year Rollover (2026 -> 2027, Week 53) & Monthly <-> Yearly Reconciliation
 * -------------------------------------------------------------------------- */
console.log('[4/7] Year rollover (2026 -> 2027, Week 53) & Monthly <-> Yearly reconciliation...');
{
  sp.setLang('tr');
  sp.setToday('2026-12-19');
  const sRoll = {
    v: 3,
    settings: { rate: 15.40, housingMode: 'company', driverMode: 'on', driverAns: 'yes' },
    entries: [
      { id: 'w52a', type: 'shift', shift: 'morning', date: '2026-12-21', start: '06:00', end: '14:30', breakMin: 30, driver: true },
      { id: 'w53a', type: 'shift', shift: 'morning', date: '2026-12-28', start: '06:00', end: '14:30', breakMin: 30, driver: true }
    ],
    slips: {},
    ytd: { asOf: '2026-12-14', gross: 31200, tax: 3820, ins: 1976.52, vacBal: 72 }
  };
  sp.setState(sRoll);

  // Week 52 (2026-12-21) is paid 2026-12-31 -> 2026; Week 53 (2026-12-28) is paid 2027-01-07 -> 2027
  eq(sp.wYear('2026-12-21'), '2026', 'Week 52 (paid Dec 31, 2026) belongs to 2026');
  eq(sp.wYear('2026-12-28'), '2027', 'Week 53 (paid Jan 7, 2027) belongs to 2027 matching Monthly Summary & taxYear');

  // Apply Week 53 (2027) slip with no cumulative insurance line -> must NOT leak 2026 ins (€1976.52) into 2027 YTD, and must preserve 2026 YTD!
  sp.applySlip({
    ws: '2026-12-28',
    slip: {
      week: 53, source: 'pdf', num: 1, date: '2027-01-07', rate: 16.00, rateFound: true,
      hours: { norm: 8, irr: 0, over: 0, vac: 0 }, vacAccH: 0.87,
      lines: { wN: 128, wI: 0, wO: 0, leer: 0, vacPay: 0, vacGeld: 10.66, advPay: 0, pensComp: 0, housingGross: 0, gross: 138.66, paww: 0, azv: 0, stipp: 0, wia: 0, lbT: 10, lbB: 0, whk: 0, netLoon: 128.66, housingNet: 0, driver: 5, utilities: 0, insurance: 0, extraIns: 0, extraTravel: 0, payable: 133.66 },
      payable: 133.66, corr: [], other: [], parts: [{ num: 1, date: '2027-01-07', paid: 133.66 }]
    },
    cum: { gross: 138.66, tax: 10 } // Note: cum.ins intentionally undefined!
  });

  const stAfter = sp.getState();
  eq(stAfter.ytdByYear['2026'].gross, 31200, '2026 YTD gross preserved in ytdByYear after first 2027 payslip');
  eq(stAfter.ytdByYear['2027'].ins, 0, '2026 cumulative insurance must NOT leak into 2027 YTD when cum.ins is absent');
  eq(stAfter.ytd.ins, 0, 'Active 2027 state.ytd.ins must reset to 0, not inherit 2026 €1976.52');

  // Jump to Jan 10, 2027: Year Totals must expose year switcher with both 2026 and 2027!
  sp.setToday('2027-01-10');
  sp.renderYear();
  const yrHtml27 = els.year.innerHTML;
  ok(yrHtml27.includes('data-act="yrSel"') && yrHtml27.includes('data-v="2026"') && yrHtml27.includes('data-v="2027"'), 'Year switcher renders both 2026 and 2027 buttons in Jan 2027');
  sp.fireClick('yrSel', { 'data-v': '2026' });
  ok(els.year.innerHTML.includes('2026 toplamları') && els.year.innerHTML.includes('31.200,00'), 'Switching to 2026 in Jan 2027 displays preserved 2026 totals');

  // Also test brand-new user with zero payslips (ytd.asOf === '') entering shifts -> renderYear must never crash or output NaN
  sp.setState({
    v: 3, settings: {}, ytd: { asOf: '', gross: 0, tax: 0, ins: 0, vacBal: 0 }, slips: {},
    entries: [{ id: 'n1', type: 'shift', shift: 'morning', date: '2027-01-05', start: '06:00', end: '14:30', breakMin: 30 }]
  });
  sp.getView().yrSel = '';
  sp.renderYear();
  ok(!/NaN|undefined/.test(els.year.textContent), 'Brand-new user with shifts and no payslips renders Year Totals cleanly without NaN');
}

/* --------------------------------------------------------------------------
 * SUITE 5: Holiday Card & Planbition User-Edit Protection
 * -------------------------------------------------------------------------- */
console.log('[5/7] Public holiday card (Christmas, New Year’s Eve, Good Friday) & Planbition protection...');
{
  sp.setLang('tr');
  sp.setToday('2026-12-20');
  sp.setState({ v: 3, settings: {}, entries: [], slips: {} });
  sp.renderHol();
  ok(els.holAsk.innerHTML.includes('Noel 1. gün'), 'Christmas card appears on Dec 20');

  // Clicking "Hayır, izinliyim" (holNo) must stamp userEdited: true and u > 0
  sp.fireClick('holNo', { 'data-date': '2026-12-25' });
  const offEntry = sp.getState().entries.find(e => e.date === '2026-12-25' && e.type === 'off');
  ok(!!(offEntry && offEntry.userEdited === true && offEntry.u > 0), 'holNo marks day-off entry with userEdited:true and timestamp u so Planbition respects it');

  // On Dec 30, if Dec 25/26/Jan 1 already have entries, only Dec 31 (Oudejaarsdag, official:false) is shown -> must NOT show contradictory public-holiday extra-pay footer!
  sp.setToday('2026-12-30');
  sp.setState({
    v: 3, settings: {}, slips: {},
    entries: [{ id: 'ny1', type: 'off', date: '2027-01-01', userEdited: true, u: 1 }]
  });
  sp.renderHol();
  ok(els.holAsk.innerHTML.includes('Yılbaşı gecesi'), 'Dec 31 New Year’s Eve card renders on Dec 30');
  ok(!els.holAsk.innerHTML.includes('Resmî tatilde çalışırsan ek ücret'), 'Dec 31 non-holiday card does not show contradictory public-holiday extra-pay footer');

  // v147 checks: (a) Backup UI has zero raw JSON <textarea>, (b) slipDiagnose catches 2h missing hours & stays quiet when matching, (c) Zorgtoeslag card shows both slip & estimate gross, (d) Planbition modal uses masked password
  sp.fireClick('setTab', { 'data-v': 'bk' });
  ok(!/<textarea/i.test(els.setBody.innerHTML) && els.setBody.innerHTML.includes('bkDownload') && els.setBody.innerHTML.includes('bkFile'), 'Backup tab renders clean card without raw JSON textareas');

  sp.setToday('2026-12-19');
  const S0d = Object.assign({}, sp.DEFAULTS, { rate: 15.40, housingTotal: 147.35, housingGross: 86.71, utilities: 12.5, insurance: 38.01, driverDay: 5 });
  const p38 = sp.calcPay({ norm: 38, irr: 0, over: 0, vacH: 0, driverDays: 5, count: 5, any: true, noAutoVac: true }, S0d);
  sp.setState({
    v: 3,
    settings: { rate: 15.40, driverMode: 'on', driverAns: 'yes' },
    entries: [0, 1, 2, 3, 4].map(i => ({ id: 'd' + i, type: 'shift', shift: 'morning', date: sp.addDays('2026-12-07', i), start: '06:00', end: '14:30', breakMin: 30, driver: true })), // 5 x 8h = 40h logged!
    slips: {
      '2026-12-07': {
        week: 50, source: 'pdf', num: 50, date: '2026-12-17', rate: 15.40, rateFound: true,
        hours: { norm: 38, irr: 0, over: 0, vac: 0 }, vacAccH: 3.5, // 38h on payslip -> 2:00h missing!
        lines: { wN: 585.2, wI: 0, wO: 0, leer: 0, vacPay: 0, vacGeld: p38.vacGeld, advPay: p38.advPay, pensComp: p38.pensComp, housingGross: p38.housingGross, gross: p38.gross, paww: p38.paww, azv: p38.azv, stipp: p38.stipp, wia: p38.wia, lbT: p38.tax, lbB: 0, whk: p38.whk, netLoon: p38.netLoon, housingNet: p38.housingNet, driver: 25, utilities: 12.5, insurance: 38.01, extraIns: 0, extraTravel: 0, payable: p38.payable },
        payable: p38.payable, corr: [], other: [], parts: [{ num: 50, date: '2026-12-17', paid: p38.payable }]
      }
    },
    ytd: { asOf: '2026-12-07', gross: 39200, tax: 4100, ins: 1900, vacBal: 50 }
  });
  const diag2h = sp.slipDiagnose('2026-12-07');
  ok(!!(diag2h && diag2h.lvl === 'bad' && /2:00/.test(diag2h.title) && /ofis/i.test(diag2h.act)), 'slipDiagnose flags 2:00 missing hours with office guidance');

  // Matching 38h week -> slipDiagnose returns null (quiet, no clutter, even when vacPayPct is unlearned!)
  sp.getState().entries[4].end = '12:30'; // 4x8 + 6 = 38h exact %100
  eq(sp.slipDiagnose('2026-12-07'), null, 'slipDiagnose stays silent when logged hours & pay match the payslip');

  // Same 38h total, but Sunday 6h (%150) logged while payslip paid all 38h at 100% -> slipDiagnose flags rate-band mismatch!
  sp.getState().entries[4].date = '2026-12-13'; // Sunday! 6h at 150%, total still 38h
  const diagBand = sp.slipDiagnose('2026-12-07');
  ok(!!(diagBand && diagBand.lvl === 'warn' && /150/.test(diagBand.body)), 'slipDiagnose flags missing 150% rate band when total hours match');

  // Add an unslipped week in 2026 after 2026-12-07 -> Zorgtoeslag card shows both slip gross (39.200) and higher estimated gross, plus near-limit warning!
  sp.getState().entries.push({ id: 'w51x', type: 'shift', shift: 'morning', date: '2026-12-14', start: '06:00', end: '14:30', breakMin: 30, driver: true });
  sp.renderYear();
  ok(els.year.innerHTML.includes('Zorgtoeslag') && els.year.innerHTML.includes('39.200,00') && els.year.innerHTML.includes('40.857,00'), 'Year Totals renders Zorgtoeslag card with payslip gross, estimate gross, and 2026 official limit');

  // Over-limit Zorgtoeslag state (> €40.857) -> renders 'bad' alert class & Mijn Toeslagen advice
  sp.getState().ytd.gross = 41500;
  sp.getState().ytdByYear['2026'].gross = 41500;
  sp.renderYear();
  ok(els.year.innerHTML.includes('zorg-box bad') && els.year.innerHTML.includes('Mijn Toeslagen'), 'Zorgtoeslag card switches to red warning when annual gross exceeds limit');

  // Empty year -> Zorgtoeslag card hidden (zero clutter)
  sp.setState({ v: 3, settings: {}, entries: [], slips: {} });
  sp.renderYear();
  ok(!els.year.innerHTML.includes('zorg-box'), 'Zorgtoeslag card stays hidden when no shifts or payslips exist');

  // v148 checks across all tabs:
  // (1) Birikimim: totalCash=0 never mentions "ana birikimine (€0,00)" or renders duplicate main-vault ring; inline quick-add (+€100 & subtract) + 2-step reset stamp savedAt=today; weeklySave=0 is respected without blaming expenses
  sp.setToday('2026-12-19', '13:30');
  sp.setState({
    v: 3,
    settings: {
      rate: 15.40,
      userGoal: { title: 'Tatil', targetAmt: 1500, totalCash: 0, saved: 500, weeklySave: 200, period: 'week', savedAt: '2026-12-01', items: [] }
    },
    entries: [], slips: {}
  });
  sp.renderSavGoal(true);
  ok(els.ug_out.innerHTML.includes('savg-hero') && els.ug_out.innerHTML.includes('savg-kpis'), 'Birikimim renders modern result-first Hero KPI dashboard');
  ok(!/ana birikimine/i.test(els.ug_out.innerHTML) && !els.ug_out.innerHTML.includes('savg-mini-leg'), 'Birikimim hides redundant main-savings text & dual ring when totalCash is 0');
  sp.fireClick('ugAdd');
  ok(els.savGoal.innerHTML.includes('savg-qadd'), '+ Birikime Ekle opens inline quick-add bar without window.prompt');
  sp.fireClick('ugQuickAdd', { 'data-v': '100' });
  eq(sp.getState().settings.userGoal.saved, 600, 'ugQuickAdd +€100 increments saved to €600');
  eq(sp.getState().settings.userGoal.savedAt, '2026-12-19', 'ugQuickAdd stamps savedAt = today');
  sp.fireClick('ugAdd');
  els.ug_add_in.value = '50';
  sp.fireClick('ugAddApply', { 'data-m': 'sub' });
  eq(sp.getState().settings.userGoal.saved, 550, 'ugAddApply subtract deducts €50 cleanly');
  sp.fireClick('ugReset');
  sp.fireClick('ugResetYes');
  eq(sp.getState().settings.userGoal.saved, 0, '2-step inline ugResetYes resets saved to €0');
  eq(sp.getState().settings.userGoal.savedAt, '2026-12-19', 'ugResetYes stamps savedAt = today');

  // weeklySave = 0 should show paused message, NOT "Giderler Geliri Aşıyor"
  sp.getState().settings.userGoal.weeklySave = 0;
  sp.renderSavGoal(true);
  eq(sp.userGoalObj().weeklySave, 0, 'userGoalObj preserves explicit weeklySave = 0');
  ok(els.ug_out.innerHTML.includes('Birikim Hızı €0 Seçili') && !els.ug_out.innerHTML.includes('Giderler'), 'weeklySave=0 shows paused message instead of falsely blaming expenses');

  // When totalCash > saved (e.g. 2000 vs 500), dual-ring & protected main savings badge DO appear
  sp.getState().settings.userGoal.totalCash = 2000;
  sp.getState().settings.userGoal.saved = 500;
  sp.getState().settings.userGoal.weeklySave = 200;
  sp.renderSavGoal(true);
  ok(els.ug_out.innerHTML.includes('savg-mini-leg') && els.ug_out.innerHTML.includes('1.500,00'), 'Birikimim shows dual ring and €1.500 protected main savings when totalCash > saved');

  // v149: birikimden fazlasını düşmek toplam paradan yalnız gerçek düşüşü alır
  sp.getState().settings.userGoal = { title: 'T', targetAmt: 3000, totalCash: 3000, saved: 1000, weeklySave: 200, period: 'week', savedAt: '2026-12-19', items: [] };
  sp.renderSavGoal(true); sp.fireClick('ugAdd'); els.ug_add_in.value = '1500'; sp.fireClick('ugAddApply', { 'data-m': 'sub' });
  eq(sp.getState().settings.userGoal.saved, 0, 'oversized subtract clamps saved to 0');
  eq(sp.getState().settings.userGoal.totalCash, 2000, 'oversized subtract lowers totalCash only by the amount really removed');
  // v149: tarihsiz tek seferlik kalem maaş gününden önceki güncellemelerde (7 gün × 7 gün) kaybolmaz ve tam bir kez sayılır
  for (let a = 0; a < 7; a++) for (let b = 0; b < 14; b++) {
    const added = sp.addDays('2026-12-28', a), cut = sp.addDays(added, b), it = { active: true, amt: 500, freq: 'once', kind: 'out', until: '', added };
    let pay = sp.addDays(added, 1); while (new Date(pay + 'T12:00:00Z').getUTCDay() !== 4) pay = sp.addDays(pay, 1);
    let pc = sp.addDays(cut, 1); while (new Date(pc + 'T12:00:00Z').getUTCDay() !== 4) pc = sp.addDays(pc, 1);
    let sum = 0; for (let w = 0; w < 10; w++) sum += sp.ugItemWeeklyAt(it, sp.addDays(pc, w * 7 - 6), w, cut);
    eq(sum, cut < pay ? 500 : 0, `undated one-time item added ${added}, savings updated ${cut}`);
  }
  // v149: ek bordro birleştirme (ayrı bayram bordrosu, park, haftayı baştan yazan ek bordro, tekrar yükleme, eşitleme)
  {
    const S = (num, pay, paid, wN, h, x) => ({ num, source: 'pdf', payable: pay, hours: { norm: h, irr: 0, over: 0, vac: 0 }, lines: Object.assign({ wN, wI: 0, wO: 0, vacPay: 0, leer: 0, driver: 0, extraTravel: 0, payable: pay }, x || {}), corr: [], other: [], notes: [], parts: [{ num, date: '', paid }] });
    const main = S(41, 480, 480, 600, 40), hol = S(42, 95, 95, 120, 8), park = S(43, 50, 50, 0, 0, { extraTravel: 50 });
    const m1 = sp.mergeSlip(main, hol), all = sp.mergeSlip(m1, park);
    for (const [n, m, p, h] of [['main+holiday', m1, 575, 40], ['holiday first', sp.mergeSlip(hol, main), 575, 40], ['holiday re-upload', sp.mergeSlip(m1, hol), 575, 40], ['main re-upload', sp.mergeSlip(m1, main), 575, 40], ['sync same', sp.mergeSlip(m1, m1), 575, 40], ['+park', all, 625, 40], ['sync all', sp.mergeSlip(sp.mergeSlip(all, all), all), 625, 40], ['restated extra replaces', sp.mergeSlip(main, S(42, 560, 80, 720, 48)), 560, 48]]) {
      eq(m.payable, p, 'mergeSlip payable: ' + n); eq(m.lines.payable, p, 'mergeSlip lines.payable: ' + n); eq(m.hours.norm, h, 'mergeSlip hours: ' + n);
    }
    const bad = JSON.parse(JSON.stringify(sp.mergeSlip(main, park))); bad.payable = bad.lines.payable = 630; bad.lines.extraTravel = 150;
    const keep = sp.getState().slips; sp.getState().slips = { '2026-12-07': bad, '2026-12-14': JSON.parse(JSON.stringify(all)) };
    ok(sp.healSlipAddOn('2026-12-07') && bad.payable === 530 && bad.lines.extraTravel === 50, 'healSlipAddOn repairs repeatedly synced add-on exactly');
    ok(!sp.healSlipAddOn('2026-12-07') && !sp.healSlipAddOn('2026-12-14'), 'healSlipAddOn leaves correct slips untouched');
    sp.getState().slips = keep;
  }

  // v156: ikinci bağımsız motor, ek bordro sırası, yıl toplamının yılı, fazla mesai ve tatil saati öğrenme
  {
    const E2 = require('./pay_engine2.js'); let seed = 11, worst = 0, wrongH = 0; const rn = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648, pk = a => a[Math.floor(rn() * a.length)];
    for (let k = 0; k < 1500; k++) {
      const S = Object.assign({}, sp.DEFAULTS, { rate: pk([14.71, 14.99, 16.27, 19.9]), advMode: pk(['non185', 'cap45']), otWeekH: pk([0, 40, 45]), vacPayPct: pk([0, 0.0182]), taxYear: pk([2026, 2027]), housingTotal: 147.35, housingGross: pk([0, 86.71]), extraIns: pk([0, 6.3]), customIn: pk([0, 12.5]), customOut: pk([0, 20]) }), L = [];
      for (let d = 21; d < 28; d++) { if (rn() < 0.25) continue; const late = rn() < 0.5; L.push({ type: 'shift', shift: late ? 'late' : 'morning', date: '2026-12-' + d, start: late ? pk(['14:30', '22:00']) : pk(['06:00', '05:45']), end: late ? pk(['23:00', '00:00', '06:00', '01:17']) : pk(['14:30', '15:12']), breakMin: pk([30, 45, 0]), driver: rn() < 0.4 }); }
      const t = sp.sumEntries(L, S), h = E2.weekHours(L, S), a = sp.calcPay(t, S), b = E2.payslip(h, S);
      if (Math.abs(t.norm * 60 - h.n) + Math.abs(t.irr * 60 - h.i) + Math.abs(t.over * 60 - h.o) > 1e-6) wrongH++;
      worst = Math.max(worst, Math.abs(a.payable - b.payable), Math.abs(a.gross - b.gross));
    }
    eq(wrongH, 0, 'two engines agree on hours'); ok(worst <= 0.021, 'two engines agree within 2 cents (' + worst.toFixed(3) + ')');
    const st = sp.getState(), keep = JSON.stringify([st.entries, st.slips, st.ytd, st.ytdByYear || {}, st.settings]);
    const mk = (num, date, pay, h, x) => Object.assign({ num, date, source: 'pdf', rate: 15, rateFound: true, payable: pay, hours: { norm: h, irr: 0, over: 0, vac: 0 }, lines: { wN: h * 15, wI: 0, wO: 0, vacPay: 0, leer: 0, driver: 0, extraTravel: 0, gross: h * 15, lbT: 0, lbB: 0, netLoon: pay, payable: pay }, corr: [], other: [], notes: [], parts: [{ num, date, paid: pay }] }, x || {});
    const M = () => mk(41, '2026-12-31', 480, 40), H = () => mk(43, '2027-01-08', 95, 8, { hol: [{ l: 'Loon feestdagen', h: 8, pct: 100, a: 120, w: 0, n: 43 }] }), H0 = () => { const q = H(); q.lines.wN = 0; q.hours.norm = 0; return q; }, K = () => { const q = mk(44, '2027-01-14', 50, 0); q.lines.extraTravel = 50; q.lines.netLoon = 0; return q; };
    for (const hol of [H, H0]) for (const o of [[M, hol, K], [M, K, hol], [hol, M, K], [K, M, hol], [hol, K, M], [K, hol, M]]) {
      const r = o.map(f => f()).reduce((a, b) => sp.mergeSlip(a, b)), n = (hol === H ? 'H' : 'F') + o.map(f => f().num).join('-');
      eq(r.payable, 625, 'upload order keeps the week total ' + n); eq(r.hours.norm, 40, 'upload order keeps hours ' + n); eq((r.addOn || []).length, 2, 'both extra payslips kept ' + n);
      eq(sp.mergeSlip(r, r).payable, 625, 'sync of the same week adds nothing ' + n);
    }
    const run = arr => { st.entries = []; st.slips = {}; st.ytd = { asOf: '', gross: 0, tax: 0, ins: 0, vacBal: 0 }; st.ytdByYear = {}; arr.forEach(q => sp.applySlip(JSON.parse(JSON.stringify(q)))); return st.ytdByYear; };
    const A = { ws: '2026-12-21', slip: M(), cum: { gross: 24600, tax: 2460 } }, B = { ws: '2026-12-28', slip: mk(42, '2027-01-07', 480, 40), cum: { gross: 600, tax: 60 } }, C = { ws: '2026-12-21', slip: H(), cum: { gross: 720, tax: 70 } };
    for (const o of [[A, B, C], [A, C, B], [C, A, B], [B, C, A], [C, B, A]]) { const y = run(o), n = o.map(q => q.slip.num).join('-'); eq(y['2026'].gross, 24600, 'old year total untouched by a payslip paid in January ' + n); eq(y['2027'].gross, 720, 'new year total from the newest payslip ' + n); eq(y['2027'].asOf, '2026-12-28', 'new year total covers week 53 ' + n); eq(st.ytd.gross, 720, 'latest total ' + n); }
    const N = sp.normalize(JSON.parse(JSON.stringify(st))); eq(N.ytdByYear['2026'].gross, 24600, 'reload keeps the old year total'); const Z = sp.mergeStates(JSON.parse(JSON.stringify(st)), JSON.parse(JSON.stringify(st))); eq(Z.ytdByYear['2026'].gross + Z.ytdByYear['2027'].gross, 25320, 'sync keeps both year totals');
    /* pazar gecesi zaten %185: "fazla mesai yok" diye öğrenilmez */
    const old = JSON.parse(keep); st.settings = Object.assign({}, old[4]); delete st.settings.otWeekH; delete st.settings.lock;
    st.entries = [0, 1, 2, 3, 6].map(i => ({ id: 'ot' + i, date: sp.addDays('2026-11-02', i), type: 'shift', shift: 'late', start: '14:30', end: i === 6 ? '00:30' : '00:15', breakMin: 30, u: 1 }));
    const t0 = sp.sumEntries(st.entries, sp.SETw('2026-11-02')), q1 = mk(30, '2026-11-12', 700, 0); q1.hours = { norm: t0.norm, irr: t0.irr, over: t0.over, vac: 0 }; st.slips = { '2026-11-02': q1 };
    ok(t0.norm + t0.irr + t0.over > 45.3, 'overtime scenario is above the limit'); sp.autoFromSlips(false); ok(st.settings.otWeekH === undefined || st.settings.otWeekH === 45, 'weekly overtime limit is not switched off by Sunday-night hours');
    [st.entries, st.slips, st.ytd, st.ytdByYear, st.settings] = JSON.parse(keep);
  }

  // v155: uygulama turu — adımlar iki dilde dolu, sekmeler geçerli, hedef düğme/kart adları sayfada var
  {
    const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');
    for (const l of ['tr', 'en']){
      sp.setLang(l); const T = sp.tourSteps(); eq(T.length, 8, 'tour has 8 steps ' + l);
      T.forEach((x, i) => {
        ok(x.t && x.p && /^(wk|brk|yr)$/.test(x.s) && x.q.length > 0, 'tour step ' + (i + 1) + ' complete ' + l);
        if (l === 'en') ok(!/[ğşıİöüçĞŞÖÜÇ]/.test(x.t + x.p), 'tour step ' + (i + 1) + ' EN has no Turkish');
        const m = /data-act="(\w+)"|#(\w+)$/.exec(x.q[x.q.length - 1]); if (m) ok(src.includes(m[1] ? 'data-act="' + m[1] + '"' : 'id="' + m[2] + '"'), 'tour step ' + (i + 1) + ' target exists');
      });
      ok(/tourStart/.test(sp.tourBtnHTML()), 'tour button ' + l);
    }
    sp.setLang('tr');
  }

  // v153: yılbaşı notu yalnız 21 Aralık 2026 – 8 Ocak 2027 arasında, TR+EN, ✕ ile kapanır
  {
    const ny = () => { sp.renderNyNote(); return els.nyNote; };
    for (const [d, on] of [['2026-12-20', 0], ['2026-12-21', 1], ['2026-12-31', 1], ['2027-01-01', 1], ['2027-01-04', 1], ['2027-01-08', 1], ['2027-01-09', 0], ['2027-12-25', 0]]) for (const l of ['tr', 'en']){
      sp.setToday(d); sp.setLang(l); const e = ny(); eq(!e.hidden && /nyClose/.test(e.innerHTML), !!on, 'new year note ' + d + ' ' + l);
      if (on && l === 'en') ok(!/[ğşıİöüçĞŞÖÜÇ]/.test(e.innerHTML), 'new year note EN has no Turkish');
    }
    sp.setLang('tr'); sp.setToday('2026-12-22'); ny(); sp.fireClick('nyClose'); eq(ny().hidden, true, 'new year note closes with X');
    sp.setToday('2026-12-19');
  }

  // v150: resmî tatil haftası — hangi günler sayılır, kart metni (TR+EN), bordrodan algılama, öğrenme ve saat koruması
  {
    const J = a => sp.holsIn(a).map(h => h.d).join(',');
    eq(J('2026-12-21'), '2026-12-25,2026-12-26', 'holsIn Christmas week'); eq(J('2026-12-28'), '2027-01-01', 'holsIn week 53 crosses year, 31 Dec excluded'); eq(J('2026-12-07'), '', 'holsIn normal week empty');
    const st = sp.getState(), keep = { e: st.entries, s: st.slips }, sh = d => ({ id: 'h' + d, date: d, type: 'shift', shift: 'morning', start: '06:00', end: '14:30', breakMin: 30, u: 1 });
    const es = []; for (let w = 1; w <= 14; w++) for (let i = 0; i < 5; i++) es.push(sh(sp.addDays('2026-12-21', -7 * w + i)));
    const wk = [0, 1, 2, 3].map(i => sh(sp.addDays('2026-12-21', i)));
    const box = l => { sp.setLang(l); const h = sp.holNoticeHTML('2026-12-21', sp.SETw('2026-12-21')); sp.setLang('tr'); return h; };
    const slip = (num, pay, h, det, tab) => [['Periode: 21-12-2026 t/m 27-12-2026', 'Nummer loonspecificatie : ' + num, 'Loon normale uren ' + h + ':00 15,00 ' + (h * 15) + ',00'].concat(det, ['Omschrijving R T', 'Loon normale uren 7T ' + (h * 15) + ',00 ' + (h * 15) + ',00'], tab, ['Netto loon ' + pay + ',00', 'Netto te betalen ' + pay + ',00']), ['Te betalen € ' + pay + ',00']];
    st.slips = {}; st.entries = es.concat(wk);
    let b = box('tr'); ok(/hol-note/.test(b) && /normal ücretle ödenmesi beklenir/.test(b) && /ödenmeyebilir \(son 13 haftada 0 kez\)/.test(b), 'holiday card: off + regular Friday / irregular Saturday');
    st.entries = es.concat(wk, [sh('2026-12-26')]); b = box('tr'); ok(/%200 ödenirse net/.test(b), 'holiday card: worked day mentions 200%');
    st.entries = wk; ok(/O gün düzenli çalışıyorsan/.test(box('tr')), 'holiday card: short history makes no claim');
    st.entries = []; for (const l of ['tr', 'en']){ b = box(l); ok(/hol-note/.test(b) && !/NaN|undefined|null|≈/.test(b), 'holiday card without entries is clean: ' + l); }
    for (const e of [[], wk, es.concat(wk), es.concat(wk, [sh('2026-12-26')])]){ st.entries = e; ok(!/[ğşıİöüçĞŞÖÜÇ]/.test(box('en').replace(/<[^>]+>/g, '')), 'holiday card EN has no Turkish'); }
    st.entries = es.concat(wk, [sh('2026-12-26')]);
    const r = sp.parseSlipPages(slip(41, 700, 32, ['Loon onregelmatige uren 8:00 à 200,00% 15,00 240,00'], ['Loon onregelmatige uren 7T 240,00 240,00']));
    ok(!r.err && r.slip.hol && r.slip.hol.length === 1, '200% line in holiday week detected as holiday pay'); eq(r.slip.hours.norm + r.slip.hours.irr, 40, '200% holiday hours counted as real hours');
    const q = { wN: 480, wI: 240, wO: 0 }; sp.holSplit(r.slip, q); eq(q.wN + q.wI + q.holPay, 720, 'holSplit keeps the total'); eq(q.holPay, 120, 'holSplit separates the extra part');
    eq(sp.slipRates(r.slip, sp.SETw('2026-12-21')).mIrr, null, 'irregular multiplier is not learned from a holiday week');
    sp.setToday('2027-01-20');
    r.slip.source = 'pdf'; st.slips = { '2026-12-21': r.slip }; ok(sp.gapWhyF('2026-12-21').holC > 0 && /Bayram ödemesi/.test(sp.gapWhyH('2026-12-21')), 'gap explanation names holiday pay'); sp.setToday('2026-12-22'); eq(box('tr'), '', 'holiday card hidden once a payslip exists'); sp.setToday('2027-01-20');
    const n0 = sp.parseSlipPages(slip(41, 480, 32, [], [])); ok(!n0.err && !n0.slip.hol, 'normal payslip has no holiday pay'); n0.slip.source = 'pdf';
    const h1 = { num: 42, source: 'pdf', rate: 15, payable: 95, hours: { norm: 8, irr: 0, over: 0, vac: 0 }, lines: { wN: 120, payable: 95, netLoon: 95 }, corr: [], other: [], notes: [], parts: [{ num: 42, date: '', paid: 95 }], hol: [{ l: 'Loon feestdagen', h: 8, pct: 100, a: 120, w: 0, n: 42 }] };
    const m = sp.mergeSlip(n0.slip, h1), m2 = sp.mergeSlip(m, m), m3 = sp.mergeSlip(m, h1);
    for (const [n, x] of [['add', m], ['sync', m2], ['re-upload', m3]]){ eq(x.payable, 575, 'separate holiday payslip total: ' + n); eq(x.hours.norm, 32, 'separate holiday payslip hours: ' + n); eq(x.hol.length, 1, 'separate holiday payslip once: ' + n); }
    st.entries = es.concat(wk); st.slips = { '2026-12-21': m }; const g = sp.gapWhyF('2026-12-21'), S0 = sp.weekResult('2026-12-21', 'done'); eq(S0.est.customIn, 0, 'separate holiday payslip stays out of the estimate');
    st.slips = { '2026-12-21': n0.slip }; eq(sp.weekResult('2026-12-21', 'done').est.payable, S0.est.payable, 'estimate identical with and without the separate holiday payslip');
    ok(sp.oneOffLb('Ek bordro (bayram ödeneği)') && sp.oneOffLb('Loon feestdagen') && !sp.oneOffLb('Reiskosten'), 'one-off labels are not learned as weekly income');
    ok(sp.oneOffLb('2e Paasdag') && sp.oneOffLb('Hemelvaartsdag') && sp.oneOffLb('2e Pinksterdag') && sp.oneOffLb('Koningsdag'), 'all Dutch public holiday keywords recognized as one-off');

    // v152 (a): holNoticeHTML distinguishes unlogged holiday ("henüz vardiya girilmedi") vs explicitly marked off ("çalışmıyorsun (izinli)")
    sp.setToday('2026-12-22');
    st.slips = {};
    st.entries = wk;
    ok(/henüz vardiya girilmedi/.test(box('tr')) && /no shift logged yet/.test(box('en')), 'holNoticeHTML shows unlogged phrasing when holiday has no entry yet');
    st.entries = wk.concat([{ id: 'off_xmas', date: '2026-12-25', type: 'off', userEdited: true, u: 2 }]);
    ok(/çalışmıyorsun \(izinli\)/.test(box('tr')) && /you are off\./.test(box('en')), 'holNoticeHTML shows off phrasing once day is marked off');

    // v152 (b): Single payslip with unworked holiday lines (no "à", "1e/2e Kerstdag", decimal hours, + summed Omschrijving line + ET housingGross + parking add-on)
    const xmasPages = [
      [
        'Periode: 21-12-2026 t/m 27-12-2026',
        'Tijdvak: Week 52',
        'Nummer loonspecificatie : 52',
        'Datum verloning : 31-12-2026',
        'Loon normale uren 32:00 15,00 480,00',
        '1e Kerstdag 8,00 100,00% 15,00 120,00',
        '2e Kerstdag 8:00 15,00 120,00',
        'Omschrijving R T',
        'Loon normale uren 7T 480,00 480,00',
        'Loon feestdagen 7T 240,00 240,00',
        'Vakantiegeld 57,60',
        'Belaste ADV-toeslag 43,20',
        'ET-uitruil huisvesting -132,00',
        'Totaal bruto loon 688,80',
        'Loonheffingen (Week wit) -88,80',
        'Netto loon 600,00',
        'Inhouding ET-uitruil huisvesting -15,35',
        'Inhouding verzekeringen -38,01',
        'Netto te betalen 546,64'
      ],
      ['Te betalen € 546,64']
    ];
    const rx = sp.parseSlipPages(xmasPages);
    ok(!rx.err && rx.slip && rx.slip.hol && rx.slip.hol.length === 2, '1e/2e Kerstdag (decimal + no-à) parsed without double-counting summed Loon feestdagen 240,00');
    eq(rx.slip.hours.norm, 32, 'unworked 100% holiday lines do not inflate worked norm hours (stays 32h)');
    const park53 = {
      week: 52, source: 'pdf', num: 53, date: '2026-12-31', rate: 15, rateFound: false,
      hours: { norm: 0, irr: 0, over: 0, vac: 0 }, vacAccH: null,
      lines: { wN: 0, wI: 0, wO: 0, leer: 0, vacPay: 0, vacGeld: 0, advPay: 0, pensComp: 0, housingGross: 0, gross: 0, paww: 0, azv: 0, stipp: 0, wia: 0, lbT: 0, lbB: 0, whk: 0, netLoon: 0, housingNet: 0, driver: 0, utilities: 0, insurance: 0, extraIns: 0, extraTravel: 45, payable: 45 },
      payable: 45, corr: [], other: [], notes: [], parts: [{ num: 53, date: '2026-12-31', paid: 45 }]
    };
    const rxWithPark = sp.mergeSlip(rx.slip, park53);
    sp.setToday('2027-01-10');
    st.entries = es.concat(wk);
    st.slips = { '2026-12-21': rxWithPark };
    sp.getView().week = '2026-12-21';
    sp.renderHero();
    sp.renderBreak();
    ok(els.brk.innerHTML.includes('Bayram ödemesi') && els.brk.innerHTML.includes('240,00') && els.hero.innerHTML.includes('Bayram ödemesi'), 'holSplit surfaces €240,00 unworked holiday pay in both Hero and Break despite ET housingGross');
    const gx = sp.gapWhyF('2026-12-21'), sgx = sp.slipGap('2026-12-21');
    ok(gx && gx.holC > 100 && sgx && !sgx.big, 'parking add-on alongside main-slip holiday pay preserves holC and does not trigger false slipGap.big warning');

    // v152 (c): Separate holiday add-on payslip renders as "Ek bordro (bayram ödeneği)" in Break (NOT "Düzeltme ve mahsup"), counts in Month/Year/Zorgtoeslag gross, and does not inflate ugAvgPayInfo
    const hAdd = {
      week: 52, num: 42, source: 'pdf', date: '2026-12-31', rate: 15, rateFound: true, payable: 95,
      hours: { norm: 8, irr: 0, over: 0, vac: 0 },
      lines: { wN: 120, wI: 0, wO: 0, vacPay: 0, leer: 0, gross: 120, lbT: 0, lbB: 25, netLoon: 95, driver: 0, extraTravel: 0, payable: 95 },
      corr: [], other: [], notes: [], parts: [{ num: 42, date: '2026-12-31', paid: 95 }],
      hol: [{ l: 'Feestdag 100%', h: 8, pct: 100, a: 120, w: 0, n: 42 }]
    };
    n0.slip.date = '2026-12-31';
    n0.slip.lines.gross = 480;
    n0.slip.lines.lbT = 0;
    n0.slip.lines.lbB = 0;
    const mSep = sp.mergeSlip(n0.slip, hAdd);
    st.slips = { '2026-12-21': mSep };
    st.ytd = { asOf: '', gross: 0, tax: 0, ins: 0, vacBal: 0 };
    st.ytdByYear = {};
    sp.getView().week = '2026-12-21';
    sp.getView().yrSel = '2026';
    sp.renderBreak();
    sp.renderMonth();
    sp.renderYear();
    ok(els.brk.innerHTML.includes('Ek bordro (bayram ödeneği)') && !els.brk.innerHTML.includes('Düzeltme ve mahsup'), 'separate holiday add-on renders as "Ek bordro (bayram ödeneği)" instead of "Düzeltme ve mahsup"');
    ok(sp.sgData('2026', sp.allWeekListX()).w.find((q) => q.k === '2026-12-21').o.gross === 600 && els.year.innerHTML.includes('600,00'), 'Week, Month, Year and Zorgtoeslag gross totals include separate holiday add-on gross (480 + 120 = €600,00)');
    /* v156: haftada 32 saat çalışılmış + 8 saat bayram = olağan 40 saat → bayram parası eksik günün yerine geçer, ortalamadan düşülmez; hafta zaten 40 saatse fazladandır, düşülür */
    near(sp.ugAvgPayInfo().rawWk, 575, 0.05, 'holiday pay that replaces a missed day stays in the average');
    { const full = JSON.parse(JSON.stringify(mSep)); full.hours.norm = 40; st.slips = { '2026-12-21': full }; near(sp.ugAvgPayInfo().rawWk, 480, 0.05, 'holiday pay on top of a full week is excluded from the average'); st.slips = { '2026-12-21': mSep }; }

    // Also verify real parseSlipPages -> mergeSlip when separate holiday payslip uses "Feestdag 100%" (wN=0, wages=0) instead of "Loon normale uren"
    const hAddParsed = sp.parseSlipPages([
      [
        'Periode: 21-12-2026 t/m 27-12-2026',
        'Nummer loonspecificatie : 44',
        'Datum verloning : 31-12-2026',
        'Feestdag 100% 8:00 15,00 120,00',
        'Omschrijving R T',
        'Feestdag 100% 7T 120,00 120,00',
        'Totaal bruto loon 120,00',
        'Loonheffingen (bijz. tarief) -25,00',
        'Netto loon 95,00',
        'Netto te betalen 95,00'
      ],
      ['Te betalen € 95,00']
    ]);
    ok(!hAddParsed.err && hAddParsed.slip.hol && hAddParsed.slip.hol.length === 1, 'Feestdag 100% separate payslip parsed cleanly');
    const mSepParsed = sp.mergeSlip(n0.slip, hAddParsed.slip);
    st.slips = { '2026-12-21': mSepParsed };
    sp.renderBreak();
    ok(els.brk.innerHTML.includes('Ek bordro (bayram ödeneği)') && !els.brk.innerHTML.includes('Düzeltme ve mahsup'), 'parsed Feestdag 100% separate payslip (wN=0) also renders as "Ek bordro (bayram ödeneği)"');

    sp.setToday('2026-12-19');
    delete sp.getView().yrSel;
    st.entries = keep.e; st.slips = keep.s;
  }

  // (2) Tab 1: openSheet on today at 13:30 with morning (06:00 -> fPlanned=false), switching shiftType to late (14:30 -> fPlanned=true automatically!)
  sp.openSheet({ date: '2026-12-19', shift: 'morning', tab: 'shift' });
  eq(els.fPlanned.checked, false, 'Morning shift at 13:30 starts with fPlanned=false');
  sp.fireClick('shiftType', { 'data-v': 'late' });
  eq(els.fPlanned.checked, true, 'Switching to late shift (14:30) at 13:30 auto-ticks fPlanned=true');

  // (3) Tab 1: renderGoal respects custom breakMin on planned shifts matching Hero (Planlı dahil)
  sp.setState({
    v: 3,
    settings: { rate: 15.40, goalNet: 500, breakMin: 30, driverMode: 'off', driverAns: 'no' },
    entries: [
      { id: 'p_nb', type: 'shift', shift: 'late', date: '2026-12-20', start: '14:30', end: '23:00', breakMin: 0, planned: true }
    ],
    slips: {}
  });
  sp.getState().ui.mode = 'all';
  sp.renderHero();
  sp.renderGoal();
  const heroAllPay = sp.weekResult('2026-12-14', 'all').p.payable;
  const heroFmt = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'EUR' }).format(heroAllPay);
  ok(els.goal.innerHTML.includes(heroFmt), `renderGoal planned net matches Hero (Planlı dahil) ${heroFmt} when planned shift has custom breakMin=0`);

  // (4) Tab 2: renderBreak uses historical slipFacts (e.g. slip adv €1,35, not future settings adv €1,85)
  const S_old = Object.assign({}, sp.DEFAULTS, { rate: 14.99, adv: 1.35, driverDay: 5 });
  const pOld = sp.calcPay({ norm: 40, irr: 0, over: 0, vacH: 0, driverDays: 0, count: 5, any: true, noAutoVac: true }, S_old);
  sp.setState({
    v: 3,
    settings: { rate: 16.50, adv: 1.85, lock: { rate: 1, adv: 0 } },
    entries: [],
    slips: {
      '2026-11-16': {
        week: 47, source: 'pdf', num: 47, date: '2026-11-26', rate: 14.99, rateFound: true,
        hours: { norm: 40, irr: 0, over: 0, vac: 0 }, vacAccH: 3.5,
        lines: { wN: 599.6, wI: 0, wO: 0, leer: 0, vacPay: 0, vacGeld: pOld.vacGeld, advPay: 54.00, pensComp: pOld.pensComp, housingGross: pOld.housingGross, gross: pOld.gross, paww: pOld.paww, azv: pOld.azv, stipp: pOld.stipp, wia: pOld.wia, lbT: pOld.tax, lbB: 0, whk: pOld.whk, netLoon: pOld.netLoon, housingNet: pOld.housingNet, driver: 0, utilities: 12.5, insurance: 38.01, extraIns: 0, extraTravel: 0, payable: pOld.payable },
        payable: pOld.payable, corr: [], other: [], parts: [{ num: 47, date: '2026-11-26', paid: pOld.payable }]
      }
    }
  });
  sp.getView().week = '2026-11-16';
  sp.renderBreak();
  ok(els.brk.innerHTML.includes('1,35') && !els.brk.innerHTML.includes('1,85'), 'renderBreak displays historical payslip ADV rate (€1,35) instead of future settings ADV (€1,85)');

  // (5) Tab 3: Calendar selected day renders tappable edit button for logged shift
  sp.setState({
    v: 3, settings: {}, slips: {},
    entries: [{ id: 'cal_e1', type: 'shift', shift: 'morning', date: '2026-12-19', start: '06:00', end: '14:30', breakMin: 30 }]
  });
  sp.fireClick('calToggle');
  sp.fireClick('calDay', { 'data-d': '2026-12-19' });
  ok(els.cal.innerHTML.includes('data-act="edit"') && els.cal.innerHTML.includes('data-id="cal_e1"'), 'Calendar day detail renders directly tappable shift edit row');

  // (6) v157/v158: Week 53 YTD rollover renders "Hafta 1" (never "Hafta 54") and Wednesday Datum verloning (06-01-2027) maps YTD asOf to Week 53 (2026-12-28)
  sp.setToday('2027-01-08');
  sp.setState({ v: 3, settings: { rate: 15 }, entries: [], slips: {} });
  // Separate holiday add-on for Week 52 issued on Wednesday 06-01-2027 whose 2027 cumulative gross (720) already covers Week 53 (600) + add-on (120)
  sp.applySlip({
    ws: '2026-12-21',
    slip: {
      week: 52, source: 'pdf', num: 2, date: '2027-01-06', rate: 15, rateFound: true,
      hours: { norm: 8, irr: 0, over: 0, vac: 0 }, vacAccH: null,
      lines: { wN: 0, wI: 0, wO: 0, leer: 0, vacPay: 0, vacGeld: 0, advPay: 0, pensComp: 0, housingGross: 0, gross: 120, paww: 0, azv: 0, stipp: 0, wia: 0, lbT: 0, lbB: 25, whk: 0, netLoon: 95, housingNet: 0, driver: 0, utilities: 0, insurance: 0, extraIns: 0, extraTravel: 0, payable: 95 },
      payable: 95, corr: [], other: [{ l: 'Feestdag 100%', a: 120, s: 'bruto' }], parts: [{ num: 2, date: '2027-01-06', paid: 95 }],
      hol: [{ l: 'Feestdag 100%', h: 8, pct: 100, a: 120, w: 0, n: 2 }]
    },
    cum: { gross: 720, tax: 95, ins: 38.01, vacBal: 40 },
    warn: []
  });
  eq(sp.getState().ytdByYear['2027'].asOf, '2026-12-28', 'Wednesday 06-01-2027 Datum verloning maps 2027 YTD asOf to Week 53 (2026-12-28), preventing Week 53 double-count');
  sp.getView().yrSel = '2027';
  sp.renderYear();
  ok(els.year.innerHTML.includes('Hafta 53 bordrosu') && !els.year.innerHTML.includes('Hafta 54'), 'renderYear after Week 53 YTD names week 53 and never a non-existent "Hafta 54"');
  delete sp.getView().yrSel;
  sp.setToday('2026-12-19');
}

/* --------------------------------------------------------------------------
 * SUITE 6 & 7: Full Multi-Date, Multi-State Render Matrix + Bilingual Text Linter
 * -------------------------------------------------------------------------- */
console.log('[6/7] Rendering all cards across dates, states, and languages (TR + EN)...');
console.log('[7/7] General "Komik Hata", NaN/undefined & English-mode Turkish leak linter...');
{
  // Allowed Turkish reduplications (legitimate Turkish grammar, never bugs)
  const ALLOWED_DUP_TR = new Set(['satır', 'gün', 'tek', 'ay', 'dilim', 'yavaş', 'adım', 'birer', 'ikişer']);
  const ALLOWED_DUP_EN = new Set(['that', 'had']);
  const TR_CHARS = /[ğşıİöüçĞŞÖÜÇ]/;
  // Proper nouns / Dutch payroll terms / language switcher button allowed to appear in EN DOM
  const stripAllowedProperNouns = s => s
    .replace(/Türkçe/g, '')
    .replace(/Carrière/g, '')
    .replace(/İnternet/g, ''); // only if inside user-entered custom names, not default EN UI

  const CARD_IDS = ['hero', 'days', 'goal', 'brk', 'slipChk', 'cal', 'savGoal', 'ug_out', 'month', 'year', 'holAsk', 'rateAsk', 'hello', 'nyNote', 'setBody'];
  const DATES = ['2026-12-17', '2026-12-19', '2026-12-24', '2026-12-28', '2027-01-05', '2027-03-25'];

  function buildRichState(anchorDate) {
    return {
      v: 3,
      settings: {
        rate: 15.80, driverAns: 'yes', driverMode: 'on', goalNet: 520,
        userGoal: {
          title: 'aba', targetAmt: 2000, totalCash: 1500, saved: 1760, weeklySave: 260,
          period: 'week', incl: true, savedAt: anchorDate, deadline: '2027-01-15',
          items: [
            { id: 'i1', kind: 'out', name: '', amt: 80, freq: 'week', until: '2027-02-01', active: true },
            { id: 'i2', kind: 'in', name: '', amt: 50, freq: 'once', until: '2026-12-26', active: true }
          ]
        }
      },
      entries: [
        { id: 'r1', type: 'shift', shift: 'morning', date: '2026-12-14', start: '06:00', end: '14:30', breakMin: 30, driver: true },
        { id: 'r2', type: 'shift', shift: 'late', date: '2026-12-15', start: '14:30', end: '23:00', breakMin: 30, driver: true },
        { id: 'r3', type: 'shift', shift: 'morning', date: '2026-12-19', start: '06:00', end: '15:00', breakMin: 30, driver: true },
        { id: 'r4', type: 'shift', shift: 'late', date: '2026-12-22', start: '14:30', end: '23:00', breakMin: 30, driver: true, planned: true },
        { id: 'r5', type: 'shift', shift: 'morning', date: '2026-12-29', start: '06:00', end: '14:30', breakMin: 30, driver: true }
      ],
      slips: {
        '2026-12-07': {
          week: 50, source: 'pdf', num: 50, date: '2026-12-17', rate: 15.40, rateFound: true,
          hours: { norm: 38, irr: 2, over: 0, vac: 0 }, vacAccH: 3.8,
          lines: { wN: 585.2, wI: 46.2, wO: 0, leer: 0, vacPay: 0, vacGeld: 52.6, advPay: 17.2, pensComp: 10, housingGross: 86.71, gross: 624.49, paww: 0.6, azv: 3.1, stipp: 9.2, wia: 3.0, lbT: 72.4, lbB: 6.1, whk: 3.0, netLoon: 527.09, housingNet: 60.64, driver: 25, utilities: 12.5, insurance: 38.01, extraIns: 0, extraTravel: 20, payable: 460.94 },
          payable: 460.94, corr: [], other: [], parts: [{ num: 50, date: '2026-12-17', paid: 460.94 }]
        }
      },
      ytd: { asOf: '2026-12-07', gross: 29400, tax: 3510, ins: 1890, vacBal: 61.5 }
    };
  }

  function translateRenderedHtmlToEn(rawHtml) {
    // Mirrors browser DOM text-node translation via tx() while respecting translate="no" blocks
    const cleanNoTr = String(rawHtml || '').replace(/<([a-z0-9]+)\b[^>]*\btranslate="no"[^>]*>[\s\S]*?<\/\1>/gi, ' ');
    return cleanNoTr.replace(/>([^<]+)</g, (_, txt) => {
      const dec = txt.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');
      return '>' + sp.tx(dec) + '<';
    });
  }

  function htmlToSegmentedText(h) {
    // Keep inline formatting tags seamless, put a segment separator at block/element boundaries so separate labels don't glue together
    return String(h || '')
      .replace(/<\/?(b|strong|i|em|u)\b[^>]*>/gi, '')
      .replace(/<[^>]+>/g, ' | ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"');
  }

  function lintRenderedText(txt, ctxLabel, lang) {
    const clean = txt.replace(/\s+/g, ' ').trim();
    if (!clean) return;

    // 1. Runtime corruption tokens
    ok(!/\bNaN\b|\bundefined\b|\[object Object\]/i.test(clean), `No NaN/undefined/[object] in ${ctxLabel}`);
    ok(!/[+−-]\s*[+−-]€|€\s*NaN/.test(clean), `No double sign (+-€ / --€) in ${ctxLabel}`);

    // 2. Funny broken time/duration phrases
    ok(!/\b(Bugün|Yarın)\s+sonra\b/i.test(clean), `No "Bugün/Yarın sonra" in ${ctxLabel}: "${clean.slice(0, 180)}"`);
    ok(!/\bin\s+(Today|Tomorrow)\b|\bin\s+in\s+\d/i.test(clean), `No "in Today / in in X" in ${ctxLabel}: "${clean.slice(0, 180)}"`);
    ok(!/(?:^|[\s(|])1\s+(wks|days|hrs)\b/.test(clean), `No plural mismatch ("1 wks/days/hrs") in ${ctxLabel}: "${clean.slice(0, 180)}"`);

    // 3. Consecutive duplicate word detector within actual sentences ("5 gün sonra sonra", "in in 1 day", "the the", etc.)
    const dupRx = /(?:^|\s)([A-Za-zÀ-ÖØ-öø-ÿĀ-žğşıİöüçĞŞÖÜÇ]{2,})\s+\1(?=\s|[.,;:!?)]|$)/giu;
    let dm;
    while ((dm = dupRx.exec(clean))) {
      const w = dm[1].toLocaleLowerCase(lang === 'tr' ? 'tr-TR' : 'en-US');
      const allow = lang === 'tr' ? ALLOWED_DUP_TR : ALLOWED_DUP_EN;
      ok(allow.has(w), `Duplicate consecutive word "${dm[0].trim()}" in ${ctxLabel}`);
    }

    // 4. In English mode, check for untranslated Turkish characters leaking onto UI
    if (lang === 'en') {
      const enCheck = stripAllowedProperNouns(clean);
      if (TR_CHARS.test(enCheck)) {
        const badFrag = enCheck.split(/\s+/).filter(w => TR_CHARS.test(w)).slice(0, 5).join(', ');
        ok(false, `Turkish characters leaked in EN mode (${ctxLabel}): [${badFrag}]`);
      }
      ok(!/\bSonra sor\b|\bKutsal\b|\bİzinli\b|\bÇalışıyor\b/i.test(enCheck), `Untranslated Turkish phrase leaked in EN mode (${ctxLabel})`);
    }
  }

  for (const lang of ['tr', 'en']) {
    sp.setLang(lang);
    for (const dIso of DATES) {
      for (const mode of ['empty', 'rich_week', 'rich_month_today_hit']) {
        sp.setToday(dIso);
        if (mode === 'empty') {
          sp.setState({ v: 3, settings: {}, entries: [], slips: {} });
        } else {
          const st = buildRichState(mode === 'rich_month_today_hit' ? sp.addDays(dIso, -7) : '2026-12-01');
          if (mode === 'rich_month_today_hit') {
            st.settings.userGoal.period = 'month';
            st.settings.userGoal.saved = 1950; // hits on very first payday (days = 0 on Thursday!)
          }
          sp.setState(st);
        }

        let threw = null;
        try {
          sp.renderAll();
          sp.renderHol();
          sp.renderRateAsk();
          sp.renderHello();
          for (const setTab of ['pay', 'home', 'ded', 'shift', 'bk', 'sync', 'ntf']) {
            sp.fireClick('setTab', { 'data-v': setTab });
            const rawH = els.setBody.innerHTML;
            const enH = lang === 'en' ? translateRenderedHtmlToEn(rawH) : rawH;
            lintRenderedText(htmlToSegmentedText(enH), `Settings[${setTab}] @ ${dIso} (${mode}, ${lang})`, lang);
          }
        } catch (err) {
          threw = err;
        }
        ok(!threw, `Render matrix clean @ ${dIso} (${mode}, ${lang})` + (threw ? ': ' + threw.stack : ''));

        for (const cid of CARD_IDS) {
          if (cid === 'setBody') continue;
          const rawH = (els[cid] && els[cid].innerHTML) || '';
          const enH = lang === 'en' ? translateRenderedHtmlToEn(rawH) : rawH;
          lintRenderedText(htmlToSegmentedText(enH), `Card[#${cid}] @ ${dIso} (${mode}, ${lang})`, lang);
        }
      }
    }
  }
}

// v159: tema yalnız görünümdür; bildirimler, sekmeler ve kartlar aynı sırada kalır
{
  const body = html.slice(html.indexOf('<body>'));
  const order = ['id="hello"', 'id="nyNote"', 'id="pwaBanner"', 'id="holAsk"', 'id="rateAsk"', 'id="maasSubBar"', 'id="secBanner"', 'id="hero"', 'id="goal"', 'id="month"', 'id="brk"', 'id="cal"', 'id="slipChk"', 'id="savGoal"', 'id="year"', 'id="days"'].map((k) => body.indexOf(k));
  ok(order.every((x, i) => x > 0 && (!i || x > order[i - 1])), 'v159: cards and notices keep their order');
  const tabs = body.slice(body.indexOf('id="maasSubTabs"'), body.indexOf('id="secBanner"'));
  ok(/data-v="wk"[\s\S]*data-v="brk"[\s\S]*data-v="yr"/.test(tabs) && (tabs.match(/class="lic"/g) || []).length === 6, 'v159: three tabs with line icons');
  ok(['Haftalık Plan', 'Haftalık Döküm', 'Takvim, Aylık & Birikim'].every((k) => html.includes('"' + k + '": "')), 'v159: tab names translated without emoji');
}
// v161: Felemenkçe eksiksiz mi? (her L çağrısında nl, REL'de nl, ekranda Türkçe kalıntı yok)
{
  const relM = /var REL = (\[[\s\S]*?\n\]);/.exec(html.replace(/\r\n/g, '\n'));
  const REL = require('vm').runInNewContext(relM[1]);
  ok(REL.every((r) => Array.isArray(r.nl) && r.nl.length === r.en.length && r.nl.every((x, i) => (/^\[\w+\]/.exec(x) || [''])[0] === (/^\[\w+\]/.exec(r.en[i]) || [''])[0])), 'v161: REL notes have Dutch text with the same tags');
  const nlM = /var I18N_NL = (\{[\s\S]*?\});\s*\r?\n/.exec(html); const NLD = require('vm').runInNewContext('(' + nlM[1] + ')');
  ok(Object.keys(NLD).length > 800 && Object.values(NLD).every((v) => !/[ğĞşŞıİçÇ]/.test(v)), 'v161: Dutch dictionary has no Turkish letters');
  // L( çağrılarında üst düzey virgül say: en az 3 argüman
  const code = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n'); let two = [];
  for (const m of code.matchAll(/(?<![\w$.])L\(/g)) { if (code.slice(m.index - 9, m.index) === 'function ') continue; let i = m.index + 2, d = 1, q = '', n = 1; for (; i < code.length && d; i++) { const c = code[i]; if (q) { if (c === '\\') i++; else if (c === q) q = ''; } else if (c === "'" || c === '"' || c === '`') q = c; else if (c === '(' || c === '[' || c === '{') d++; else if (c === ')' || c === ']' || c === '}') d--; else if (c === ',' && d === 1) n++; } if (n < 4) two.push(code.slice(m.index, m.index + 70)); }
  eq(two.length, 0, 'v162: every L() has Dutch and Polish text' + (two.length ? ' -> ' + two.slice(0, 3).join(' | ') : ''));
  const N = makeSandbox('nl', '2026-12-22');
  ok(N.sp.L('a', 'b', 'c') === 'c' && N.sp.L('a', 'b') === 'b' && N.sp.tx('Haftalık Plan') === 'Weekplan' && N.sp.pct(1.5) === '150%', 'v161: Dutch mode uses Dutch text');
  const nlTexts = Object.values(NLD).concat(REL.flatMap((r) => r.nl), [...code.matchAll(/, '((?:[^'\\]|\\.)*)'\)/g)].map((m) => m[1]).filter((v) => /\b(de|het|een|je|per|niet|van|voor)\b/i.test(v)));
  const clash = nlTexts.filter((v) => N.sp.tx(v) !== v); eq(clash.length, 0, 'v161: Dutch text is not translated twice' + (clash.length ? ' -> ' + clash.slice(0, 3).join(' | ') : ''));
  ok(N.sp.L('', '', 'laatste 1 weken') === 'laatste 1 week' && N.sp.L('', '', 'laatste 51 weken') === 'laatste 51 weken' && N.sp.L('', '', '2 dagen, 1 dagen') === '2 dagen, 1 dag', 'v161: Dutch singular');
  const plM = /var I18N_PL = (\{[\s\S]*?\});\s*\r?\n/.exec(html); const PLD = require('vm').runInNewContext('(' + plM[1] + ')');
  ok(Object.keys(NLD).every((k) => PLD[k] !== undefined) && Object.values(PLD).every((v) => !/[ğĞşŞıİçÇüÜöÖ]/.test(v)), 'v162: Polish dictionary is complete, no Turkish letters');
  ok(REL.every((r) => Array.isArray(r.pl) && r.pl.length === r.en.length), 'v162: REL notes have Polish text');
  const P = makeSandbox('pl', '2026-12-22'); const plC = Object.values(PLD).concat(REL.flatMap((r) => r.pl)).filter((v) => P.sp.tx(v) !== v && P.sp.tx(v) !== P.sp.L('', '', '', v)); eq(plC.length, 0, 'v162: Polish text is not translated twice' + (plC.length ? ' -> ' + plC.slice(0, 3).join(' | ') : ''));
  eq(['1 zmian', '2 zmian', '5 zmian', '12 zmian', '22 zmian', 'z ostatnich 3 pasków', '1 dni', '8:32 zmian'].map((x) => P.sp.L('', '', '', x)).join('|'), '1 zmiana|2 zmiany|5 zmian|12 zmian|22 zmiany|z ostatnich 3 pasków|1 dzień|8:32 zmian', 'v162: Polish plurals');
  const EN2 = makeSandbox('en', '2026-12-22'); ok(EN2.sp.tx('Not now') === 'Not now' && EN2.sp.tx('Not') === 'Note' && EN2.sp.tx('Per 24') === 'Thu 24', 'v161: "Not now" stays English');
}
// v163: Modern / Eski tasarım: ayrı stil bloğu, çizimden önce uygulanır, seçim kalıcı, veriye dokunmaz
{
  const h = html.replace(/\r\n/g, '\n'), a = h.indexOf('<style>'), b = h.indexOf('<style id="cssModern">'), body = h.indexOf('<body>');
  const base = h.slice(a, b), mod = h.slice(b, h.indexOf('</style>', b)), boot = h.slice(h.indexOf('</style>', b), body);
  ok(a > 0 && b > a && body > b && /localStorage\.getItem\('maas-takip-v1-look'\) === 'old'\) lookApply\(true\)/.test(boot), 'v163: look is applied before first paint');
  ok(!/--sil|--pane|cssModern/.test(base) && mod.includes('--sil-top') && mod.includes('--pane'), 'v163: modern theme lives only in cssModern');
  const used = [...new Set([...base.matchAll(/var\((--f\d+)\)/g)].map((m) => m[1]))];
  ok(used.length === 7 && used.every((v) => new RegExp(v + ':1[01](\\.\\d)?px').test(base) && mod.includes(v + ':12px')), 'v163: small text sizes defined for both looks');
  ok((base.match(/\{/g) || []).length === (base.match(/\}/g) || []).length && (mod.match(/\{/g) || []).length === (mod.match(/\}/g) || []).length, 'v163: braces balanced in both style blocks');
  const { sp } = makeSandbox('tr', '2026-12-22');
  const before = JSON.stringify(sp.state);
  sp.fireClick('look', { 'data-v': 'old' }); sp.fireClick('look', { 'data-v': 'new' });
  eq(JSON.stringify(sp.state), before, 'v163: switching the look does not touch user data');
  ok(/setItem\(LS \+ '-look', LOOK\)/.test(h) && (h.match(/class="emj"/g) || []).length === 6, 'v163: choice is saved, both icon sets present');
}
// v164: eşitlemeyle gelen bordro da yüklenmiş gibi işlenir (başka adla yatan araç eki iki kez sayılmaz, ayarlar güncellenir)
{
  for (const lang of ['tr', 'en', 'nl', 'pl', 'bg']) for (const paidDays of [3, 5, 6]) for (const label of ['Vergoedingen onbelast WKR', 'Chauffeursvergoeding extra']) {
    const { sp } = makeSandbox(lang, '2026-12-23'); const ws = '2026-12-14';
    const ents = [0, 1, 2, 3, 4, 5].map((i) => ({ id: 'e' + i, date: sp.addDays(ws, i), type: 'shift', shift: 'morning', start: '06:00', end: '13:30', breakMin: 30, driver: true, userEdited: true, u: 5 }));
    sp.setState({ entries: ents, slips: {}, settings: { rate: 15, driverAns: 'yes', driverMode: 'on', driverDay: 5 }, ui: {}, updated: 10 });
    const e = sp.calcPay({ norm: 42, irr: 0, over: 0, vacH: 0, driverDays: 0, count: 6, any: true, noAutoVac: true }, sp.SET(ws));
    const drv = paidDays * 5, pay = Math.round((e.payable + drv) * 100) / 100;
    const slip = { week: 51, source: 'pdf', num: 9, date: '2026-12-23', rate: 15, rateFound: true, u: 50, payable: pay, corr: [], hours: { norm: 42, irr: 0, over: 0, vac: 0 }, parts: [{ num: 9, date: '2026-12-23', paid: pay }],
      lines: { wN: 630, wI: 0, wO: 0, gross: e.gross, netLoon: e.netLoon, housingNet: e.housingNet, housingGross: e.housingGross, utilities: e.utilities, insurance: e.insurance, extraIns: 0, extraTravel: 0, driver: 0, payable: pay }, other: [{ l: label, a: drv, s: 'net' }] };
    const prev = sp.slipSig(), rem = JSON.parse(JSON.stringify(sp.getState())); rem.slips[ws] = slip; rem.updated = 60;
    sp.setState(sp.mergeStates(sp.getState(), rem));
    ok(sp.slipSettle(prev) === true, `v164: synced payslip is processed at once (${label}, ${paidDays} days)`);
    const st = sp.getState(), x = st.slips[ws];
    eq(x.lines.driver, drv, 'v164: allowance under another name becomes the vehicle allowance'); eq((x.other || []).length, 0, 'v164: and is not counted again as other income');
    { // kontrol: aynı bordro araç eki kendi adıyla gelse fark ne ise o olmalı
      const C = makeSandbox(lang, '2026-12-23').sp, ok2 = JSON.parse(JSON.stringify(slip)); ok2.lines.driver = drv; ok2.other = [];
      C.setState({ entries: JSON.parse(JSON.stringify(ents)), slips: {}, settings: { rate: 15, driverAns: 'yes', driverMode: 'on', driverDay: 5 }, ui: {}, updated: 10 });
      const cr = JSON.parse(JSON.stringify(C.getState())), cp = C.slipSig(); cr.slips[ws] = ok2; cr.updated = 60; C.setState(C.mergeStates(C.getState(), cr)); C.drvFromSlip(ws); C.slipSettle(cp);
      near(sp.slipGap(ws).d, C.slipGap(ws).d, 0.011, 'v164: gap equals a payslip with a normal allowance line');
    }
    eq(st.settings.autoAt, 'Hafta 51', 'v164: settings follow the synced payslip'); ok(st.setU > 0, 'v164: settings change is stamped for sync');
    eq(x.drvMiss ? x.drvMiss.n : 0, paidDays < 6 ? 6 : 0, 'v164: unpaid car days are remembered');
    const dg = sp.slipDiagnose(ws); eq(!!(dg && /🚗/.test(dg.title)), paidDays < 6, 'v164: unpaid car days notice'); if (dg) ok(!/NaN|undefined/.test(dg.title + dg.body + dg.act), 'v164: notice text is clean');
    eq(sp.slipSettle(sp.slipSig()), false, 'v164: unchanged payslips are left alone'); const js = JSON.stringify(st.slips); sp.slipSettle({}); eq(JSON.stringify(sp.getState().slips), js, 'v164: processing twice changes nothing');
  }
  const merges = (html.match(/state = (?:normalize\(mergeStates\(|merged;)/g) || []).length, settles = (html.match(/slipSettle\(ps\d/g) || []).length;
  ok(merges >= 6 && settles === merges + 1, `v164: every merge path settles payslips (${merges} merges + restore, ${settles} calls)`);
}
// v165: mola bordrodan farklı girildiyse farkın sebebi olarak gösterilir; mola sebep değilse suçlanmaz
{
  const mk = (lang, brks, paidBrk, o) => {
    o = o || {}; const { sp, els } = makeSandbox(lang, '2026-12-23'), ws = '2026-12-14';
    const ends = o.ends || ['15:00', '14:30', '14:30', '14:30', '15:00', '23:00'], starts = ['06:00', '06:00', '06:15', '06:00', '06:00', '14:45'];
    const wk = (w, bs) => bs.map((b, i) => ({ id: w + i, date: sp.addDays(w, i), type: 'shift', shift: i === 5 ? 'late' : 'morning', start: starts[i], end: ends[i], breakMin: b, u: 5 }));
    const slipOf = (w, num, bs, extraMin) => {
      const S = sp.SET(w), l = wk(w, bs); if (extraMin) l[1] = Object.assign({}, l[1], { end: sp.addMin(l[1].end, extraMin) });
      const m = sp.sumEntries(l, S), e = sp.calcPay(m, S);
      return { week: sp.isoWeek(w), source: 'pdf', num, date: sp.addDays(w, 9), rate: 15, rateFound: true, u: 50, payable: e.payable, corr: [], other: [], hours: { norm: m.norm, irr: m.irr, over: m.over, vac: Math.round((m.norm + m.irr + m.over) * (S.vacPayPct || 0) * 60) / 60 }, parts: [{ num, date: sp.addDays(w, 9), paid: e.payable }], lines: { gross: e.gross, netLoon: e.netLoon, housingNet: e.housingNet, housingGross: e.housingGross, utilities: e.utilities, insurance: e.insurance, extraIns: 0, extraTravel: 0, driver: 0, payable: e.payable } };
    };
    sp.addMin = (t, d) => { const q = t.split(':'), m = +q[0] * 60 + +q[1] + d; return ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + (m % 60)).slice(-2); };
    sp.setState({ entries: [], slips: {}, settings: { rate: 15, driverAns: 'no', driverMode: 'off', breakMin: o.setBrk || 30 }, ui: {}, updated: 10 });
    const slips = { [ws]: slipOf(ws, 9, brks.map(() => paidBrk), o.extra) }; let entries = wk(ws, brks);
    if (o.proven){ slips['2026-12-07'] = slipOf('2026-12-07', 8, brks); entries = entries.concat(wk('2026-12-07', brks)); }
    sp.setState({ entries, slips, settings: { rate: 15, driverAns: 'no', driverMode: 'off', breakMin: o.setBrk || 30 }, ui: {}, updated: 10 });
    const before = JSON.stringify(sp.getState()), d = sp.slipDiagnose(ws), h = sp.gapWhyHTML(ws); eq(JSON.stringify(sp.getState()), before, 'v165: diagnosis does not touch data');
    return { d, h, sp, ws };
  };
  for (const lang of ['tr', 'en', 'nl', 'pl', 'bg']) {
    for (const [brks, paid, n, extra] of [[[45, 45, 45, 45, 45, 45], 30, 6, 0], [[45, 48, 30, 45, 45, 45], 30, 5, 20], [[0, 0, 0, 0, 0, 0], 30, 6, 0], [[15, 15, 30, 30, 30, 30], 30, 2, 0]]) {
      const r = mk(lang, brks, paid, { extra }), tx = r.d ? r.d.title + ' ' + r.d.body + ' ' + r.d.act : '';
      ok(/☕/.test(tx) && /☕/.test(r.h), `v165: ${lang} break named as the cause (${brks.join('/')})`);
      ok(tx.includes(String(n)) && tx.includes('30') && !/NaN|undefined|\+−|−−|\+-|--/.test((tx + r.h).replace(/<[^>]+>/g, '')), `v165: ${lang} break text is clean: ${tx.replace(/<[^>]+>/g, '').slice(0, 160)}`);
      if (lang !== 'tr') ok(!/[ğĞşŞıİ]/.test(tx + r.h.replace(/Ara|Pzt|Sal|Çar/g, '')), `v165: ${lang} break text has no Turkish`);
    }
    const s1 = mk(lang, [75, 30, 30, 30, 30, 30], 30); ok(s1.d && /☕/.test(s1.d.title), 'v165: a single different break is found too');
  }
  ok(!/☕/.test((mk('tr', [30, 30, 30, 30, 30, 30], 45).d || { title: '' }).title), 'v165: standard breaks are not blamed');
  ok(!/☕/.test((mk('tr', [45, 45, 45, 45, 45, 45], 60).d || { title: '' }).title), 'v165: break is not blamed when 30 min makes it worse');
  ok(!/☕/.test((mk('tr', [45, 45, 45, 45, 45, 45], 45).d || { title: '' }).title), 'v165: matching breaks are not blamed');
  ok(!/☕/.test((mk('tr', [45, 45, 45, 45, 45, 45], 45, { proven: true, extra: 75 }).d || { title: '' }).title), 'v165: breaks proven by another payslip are not blamed');
  ok(/☕/.test((mk('tr', [30, 30, 30, 30, 30, 30], 45, { setBrk: 45 }).d || { title: '' }).title), 'v165: works for people whose unpaid break is 45 min');
}
// v166: üst manzara ve maaş kartı çizimleri geçerli, üç tema bloğunda da var, kart çizimi değişmedi
{
  const pick = (re) => [...html.matchAll(re)].map((m) => decodeURIComponent(m[1]));
  const top = pick(/--sil-top:url\('data:image\/svg\+xml,(.*?)'\)/g), phone = [(/<svg class="skyph" id="skyPh"[\s\S]*?<\/svg>/.exec(html) || [''])[0]], card = pick(/--sil:url\('data:image\/svg\+xml,(.*?)'\)/g);
  ok(top.length === 3 && card.length === 3 && top[1] === top[2] && card[1] === card[2], 'v166: both pictures exist for light, dark and auto dark');
  for (const s of top.concat(phone, card)) ok(/^<svg /.test(s) && /<\/svg>$/.test(s) && (s.match(/<g[ >]/g) || []).length === (s.match(/<\/g>/g) || []).length && !/NaN|undefined|<script|https?:\/\/(?!www\.w3\.org)/.test(s) && s.length < 16000, 'v166: picture is valid, small and self-contained');
  ok(phone[0].length > 2000 && /@media \(max-width:480px\)\{:root\{--sil-top:none!important;--mx:355px\}\.skyph\{display:block\}\}/.test(html) && !/--sil-ph:/.test(html), 'v167/v186: phones have their own picture');
  eq((phone[0].match(/class="sk-[tscrld]3?"/g) || []).sort().join(), 'class="sk-c",class="sk-d",class="sk-l",class="sk-r",class="sk-s",class="sk-s3",class="sk-t"', 'v186: one of each landmark on phones');
  for (const s of top) eq((s.match(/href="#m"/g) || []).length, 1, 'v167: exactly one windmill per picture');
  for (const s of top.concat(phone)) for (const id of [...s.matchAll(/href="#(\w+)"/g)].map((m) => m[1])) ok(s.includes('id="' + id + '"'), 'v166: picture reference #' + id + ' exists');
}
// v169: genel tarama düzeltmeleri (dil satırı, tatil kartı, hedef cümlesi, geri tuşu)
{
  const plain = (h) => h.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');
  const show = (sp, h) => h.replace(/>([^<]+)</g, (m, a) => '>' + sp.tx(a) + '<');
  for (const lang of ['tr', 'en', 'nl', 'pl', 'bg']) for (const [day, n] of [['2026-12-21', 6], ['2026-12-22', 3], ['2026-12-23', 2], ['2026-12-24', 1], ['2026-12-25', 0]]) {
    const { sp, els } = makeSandbox(lang, day);
    const es = []; for (let i = 0; i < 6 - n; i++) es.push({ id: 'g' + i, date: sp.addDays('2026-12-21', i), type: 'shift', shift: 'morning', start: '06:00', end: '12:00', breakMin: 30, u: 5 });
    sp.setState({ entries: es, slips: {}, settings: { rate: 15, driverAns: 'no', driverMode: 'off', goalNet: 500 }, ui: {}, updated: 10 });
    for (const pm of [false, true]) {
      sp.getState().ui.planMode = pm; sp.renderGoal(); const t = plain(show(sp, els.goal.innerHTML));
      ok(!/NaN|undefined|\.\.|\b1 (working days|werkdagen|dni)\b|do celu[^.]*do celu/i.test(t), `v169: ${lang} ${day} goal text is clean: ${t.slice(0, 200)}`);
      if (lang !== 'tr') ok(!/[ğĞşŞıİ]|\b(saat|kaldı|vardiya|çalışma)\b/.test(t), `v169: ${lang} ${day} goal text has no Turkish: ${t.slice(0, 200)}`);
    }
    sp.renderDays(); const dd = plain(show(sp, els.days.innerHTML));
    ok(!/150% (days|dagen|dni)/.test(dd), `v169: ${lang} Sunday tag is singular`);
    ok(!/\d+ [A-Za-zğüşıöçĞÜŞİÖÇ]+ (Yarın|Bugün)/.test(plain(els.holAsk ? els.holAsk.innerHTML : '')), `v169: ${lang} holiday card date order`);
  }
  const NL = makeSandbox('nl', '2026-12-24').sp; ok(NL.tx('Takvim, Aylık & Birikim').length > 5, 'v169: Dutch tab name exists');
  ok(/langrow lg4/.test(html) && /@media \(max-width:480px\)\{[^@]*\.langrow\.lg4 \.seg\{flex:1 1 100%/.test(html), 'v169: language buttons get their own row on phones');
  ok(!/var\(--mut\)/.test(html), 'v169: no undefined colour variable');
  ok(/addEventListener\('popstate'/.test(html) && /history\.pushState\(\{ ov: BKB\.n \}/.test(html) && /navigator\.standalone === true/.test(html), 'v169: back button closes the open window');
}
// v170: yalnız bu bordroda olan brüt/kesinti satırı farkın sebebinde adıyla yazılır; sayılar değişmez
{
  for (const lang of ['tr', 'en', 'nl', 'pl', 'bg']) for (const [lb, sec, a, dNet] of [['Bonus', 'bruto', 75, 45], ['Ziekengeld', 'bruto', 62, 37], ['Personeelsfonds', 'ded', -20, -20], [null, '', 0, -20], ['Bonus', 'bruto', 75, -30], ['1e Kerstdag', 'bruto', 120, 70]]) {
    const { sp } = makeSandbox(lang, '2026-11-20'), ws = '2026-11-09', es = [0, 1, 2, 3, 4].map((i) => ({ id: 'o' + i, date: sp.addDays(ws, i), type: 'shift', shift: 'morning', start: '06:00', end: '14:30', breakMin: 30, u: 5 }));
    sp.setState({ entries: es, slips: {}, settings: { rate: 15, driverAns: 'no', driverMode: 'off' }, ui: {}, updated: 10 });
    const S = sp.SET(ws), m = sp.sumEntries(es, S), e = sp.calcPay(m, S), pay = Math.round((e.payable + dNet) * 100) / 100;
    const slip = { week: sp.isoWeek(ws), source: 'pdf', num: 9, date: sp.addDays(ws, 9), rate: 15, rateFound: true, u: 50, payable: pay, corr: [], other: lb ? [{ l: lb, a, s: sec }] : [], hours: { norm: m.norm, irr: m.irr, over: m.over, vac: Math.round((m.norm + m.irr + m.over) * (S.vacPayPct || 0) * 60) / 60 }, parts: [{ num: 9, date: sp.addDays(ws, 9), paid: pay }], lines: Object.assign({}, e, { netLoon: Math.round((e.netLoon + dNet) * 100) / 100, payable: pay, driver: 0, extraTravel: 0 }) };
    sp.setState({ entries: es, slips: { [ws]: slip }, settings: { rate: 15, driverAns: 'no', driverMode: 'off' }, ui: {}, updated: 10 });
    const before = JSON.stringify(sp.getState()), h = sp.gapWhyHTML(ws), d = sp.slipDiagnose(ws), all = (h + (d ? d.title + d.body + d.act : '')).replace(/<[^>]+>/g, ''); eq(JSON.stringify(sp.getState()), before, 'v170: explanation does not touch data');
    const fit = lb && lb !== '1e Kerstdag' && a * dNet > 0;
    ok(!!(d && /🧾/.test(d.title) && d.body.includes('“' + lb + '”')) === !!fit, `v170: ${lang} ${lb} ${dNet}: extra line named only when it explains the gap: ${d && d.title}`);
    { const g = sp.slipGap(ws); if (Math.abs(dNet) > 40 && lb !== '1e Kerstdag') eq(!!g.big, !fit, `v170: ${lang} ${lb} ${dNet} settings warning only for unexplained gaps`); eq(Math.round(g.d), dNet, 'v170: gap amount is unchanged'); }
    if (fit) ok(h.includes('“' + lb + '”'), `v170: ${lang} ${lb} is named in the reasons`);
    ok(!/NaN|undefined|\+−|−−|\+-|--/.test(all) && (lang === 'tr' || !/[ğĞşŞıİ]/.test(all.replace(/Kas|Pzt|Sal|Çar/g, ''))), `v170: ${lang} text is clean: ${all.slice(0, 200)}`);
  }
}
// v171: bordro okuma ve öğrenme düzeltmeleri
{
  const { sp } = makeSandbox('tr', '2026-12-24'), R2 = (v) => Math.round(v * 100) / 100, m2 = (v) => (v < 0 ? '-' : '') + Math.abs(v).toFixed(2).replace('.', ',');
  const page = (lines, sum, num, d1, d2) => { const net = lines.reduce((a, l) => a + l[1], 0); return [[`Periode: ${d1 || '07-12-2026'} t/m ${d2 || '13-12-2026'}`, `Nummer loonspecificatie : ${num || 9}`, 'Datum verloning : 16-12-2026', 'Loon normale uren 40:00 15,00 600,00', 'Omschrijving R T', 'Loon normale uren 7T 600,00', 'Vakantiegeld 7T 50,00', 'Totaal bruto loon 650,00', 'Loonheffingen (Week wit) T -80,00', 'Netto loon 570,00', 'Inhouding verzekeringen -38,01'].concat(lines.map((l) => l[2] || l[0] + ' ' + m2(l[1])), ['Netto te betalen ' + m2(R2(531.99 + (sum === undefined ? net : sum)))]), ['52 - Uitzendbedrijven 650,00', '52 - 1 650,00 80,00', 'Te betalen € ' + m2(R2(531.99 + net))]]; };
  const read = (pg) => sp.splitSlipPages(pg).map((x) => sp.parseSlipPages(x)), key = (r) => JSON.stringify([r.ws, r.slip, r.cum]);
  const A = page([['Boete', -45]]), want = key(read(A)[0]), p = A[0], ti = 4;
  const J = JSON.stringify, BT = J([{ l: 'Boete', a: -45, s: 'net' }]); eq(J(read(A)[0].slip.other), BT, 'v171: base payslip');
  for (let c = ti; c < p.length; c++) for (const pg of [[p.slice(0, c), p.slice(c).concat(A[1])], [p.slice(0, c), p.slice(c), A[1]], [p.slice(0, c).concat(c > ti ? ['Transporteren 99,00'] : []), p.slice(0, ti + 1).concat(p.slice(Math.max(c, ti + 1))), A[1]]]) { const r = read(pg); eq(r.length, 1, `v171: spilled table is one payslip (${c})`); eq(r[0].err || key(r[0]), want, `v171: table spilled at row ${c} reads the same`); }
  { const B = page([['Bonus netto', 20]], undefined, 10, '14-12-2026', '20-12-2026'), r = read([p.slice(0, 7), p.slice(0, 5).concat(p.slice(7)), A[1]].concat(B)); eq(r.length, 2, 'v171: two payslips in one file'); eq(key(r[0]), want, 'v171: first of two'); eq(r[1].slip.payable, 551.99, 'v171: second of two'); }
  for (const t of ['Boete 45,00-', 'Boete \u221245,00', 'Boete -€ 45,00', 'Boete € -45,00', 'Boete 45,00', 'Boete 45,00 -']) eq(J(read(page([['Boete', -45, t]]))[0].slip.other), BT, 'v171: minus notation ' + t);
  eq(read(page([['Uitbetaling voorschot', 45]]))[0].slip.other[0].a, 45, 'v171: real income keeps its sign');
  eq(read(page([['Boete', 45]], 10))[0].slip.other[0].a, 45, 'v171: sign is not touched when the total does not prove it');
  eq(read(page([['Boete', -45, 'Boete 45,00'], ['Borg', -45, 'Borg 45,00']], -0))[0].slip.other.length, 2, 'v171: ambiguous lines stay');
  for (const [l, ok1] of [['Verrekening voorschot', 1], ['Eindafrekening reserveringen', 1], ['Aanvullend geboorteverlof', 1], ['Netto vergoeding', 1], ['Bankrekening', 0], ['Storting rekening', 0], ['Geboortedatum', 0]]) eq((read(page([[l, -12.3]]))[0].slip.other || []).length, ok1, `v171: line ${l} ${ok1 ? 'is read' : 'stays private'}`);
  /* araç eki yalnız araçla ilgili ya da adı genel satırdan çıkar */
  for (const [l, a, ans, marks, drv] of [['Kledingvergoeding', 30, '', 0, 0], ['Kilometervergoeding onbelast', 20, '', 0, 0], ['Maaltijdvergoeding', 15, 'yes', 5, 0], ['Vergoedingen onbelast WKR', 25, '', 0, 25], ['Vergoedingen onbelast WKR', 25, 'no', 0, 0], ['Reiskostenvergoeding', 25, 'yes', 5, 25], ['Vergoeding bestuurder', 15, '', 0, 15]]) {
    const ws = '2026-12-07', es = [0, 1, 2, 3, 4].map((i) => ({ id: 'k' + i, date: sp.addDays(ws, i), type: 'shift', shift: 'morning', start: '06:00', end: '14:30', breakMin: 30, driver: i < marks, u: 5 }));
    sp.setState({ entries: es, slips: {}, settings: { rate: 15, driverAns: ans || undefined, driverMode: ans === 'no' ? 'off' : 'on' }, ui: {}, updated: 1 }); const r = read(page([[l, a]]))[0]; sp.applySlip(r); sp.healSlipDriver(ws); sp.drvFromSlip(ws);
    const x = sp.getState().slips[ws]; eq(+x.lines.driver || 0, drv, `v171: ${l} ${ans || '-'} vehicle allowance`); if (!drv) { eq(x.other.length, 1, `v171: ${l} stays its own line`); if (ans !== 'yes') eq(sp.getState().entries.filter((e) => e.driver).length, 0, `v171: ${l} marks no car day`); eq(sp.weekResult(ws, 'done').p.driver || 0, 0, `v171: ${l} is not shown as vehicle allowance`); }
  }
  for (const [l, a, ans, left] of [['Kledingvergoeding', 30, '', 0], ['Toeslag mobiliteit', 25, '', 0], ['Kledingvergoeding', 30, 'yes', 5], [null, 0, '', 0]]) {
    const ws = '2026-12-07'; sp.setState({ entries: [0, 1, 2, 3, 4].map((i) => ({ id: 'w' + i, date: sp.addDays(ws, i), type: 'shift', shift: 'morning', start: '06:00', end: '14:30', breakMin: 30, driver: true, u: 5 })), slips: {}, settings: { rate: 15, driverAns: ans || undefined, driverMode: 'on' }, ui: {}, updated: 1 });
    sp.applySlip(read(page(l ? [[l, a]] : []))[0]); sp.healSlipDriver(ws); sp.drvFromSlip(ws); eq(sp.getState().entries.filter((e) => e.driver).length, ans === 'yes' ? (sp.getState().slips[ws].lines.driver ? 5 : left) : left, `v171: ${l} ${ans || '-'} car marks after a payslip without vehicle allowance`);
  }
  /* tek seferlik prim haftası oranları bozmaz; tekrar eden satır öğrenilir */
  const learn = (n) => { sp.setState({ entries: [], slips: {}, settings: { rate: 15, driverAns: 'no', driverMode: 'off' }, ui: {}, updated: 1 }); for (let i = 0; i < 5; i++) { const ws = sp.addDays('2026-11-02', 7 * i), dm = (d) => sp.addDays(ws, d).split('-').reverse().join('-'), r = read(page([], 0, 20 + i, dm(0), dm(6)))[0]; if (n.includes(i)) { r.slip.other = [{ l: 'Bonus', a: 100, s: 'bruto' }]; r.slip.lines.advPay = 40; r.slip.lines.vacGeld = 80; r.slip.lines.gross = 750; } sp.applySlip(r); sp.autoFromSlips(false); } const s = sp.getState().settings; return [s.adv, s.vacPct]; };
  eq(J(learn([4])), J(learn([])), 'v171: a one-off bonus week does not change learned rates'); ok(JSON.stringify(learn([2, 3, 4])) !== JSON.stringify(learn([])), 'v171: a repeating line is learned');
}
// v172: dönen yel değirmenleri
{
  const css = html.slice(html.indexOf('<style id="cssModern">'), html.indexOf('</style>', html.indexOf('<style id="cssModern">'))), base = html.slice(0, html.indexOf('<style id="cssModern">'));
  ok(/\.mill(,\.skyph)?\{display:none\}/.test(base) && /\.mill\{display:block/.test(css), 'v172: windmill blades exist only in the modern design');
  ok(/@media \(prefers-reduced-motion:no-preference\)\{\.mill-top\{animation:millT/.test(css) && (css.match(/animation:mill/g) || []).length === 2, 'v172: no rotation when reduced motion is set');
  eq((css.match(/--mlt:#/g) || []).length, 3, 'v172: blade colours in every theme'); eq((html.match(/id="millTop"/g) || []).length, 1, 'v172: one top windmill');
  for (const s of [...html.matchAll(/--sil(?:-top|-ph):url\('data:image\/svg\+xml,(.*?)'\)/g)].map((m) => decodeURIComponent(m[1]))) ok(!/rotate\(24\)|id="v"/.test(s), 'v172: static blades are removed from the picture');
  for (const lang of ['tr', 'pl', 'bg']) { const { sp, els } = makeSandbox(lang, '2026-12-24'); sp.setState({ entries: [], slips: {}, settings: {}, ui: {}, updated: 1 }); sp.renderHero(); eq((els.hero.innerHTML.match(/mill-hero/g) || []).length, 1, 'v172: the pay card has one turning windmill'); }
}
// v173: bugünü gösteren ok (modern tasarım) yeşil ve parlıyor; eski tasarımdaki ok aynı
{
  const k = html.indexOf('<style id="cssModern">'), css = html.slice(k, html.indexOf('</style>', k)), base = html.slice(0, k);
  ok(/\.dayhead \.d \.tarrow\{position:relative;width:16px;height:19px;font-size:0;color:var\(--good\)/.test(css) && /prefers-reduced-motion:no-preference\)\{\.dayhead \.d \.tarrow\{animation:tmove/.test(css) && !/tglow|\.tarrow[^{]*\{[^}]*(box-shadow|drop-shadow|blur)/.test(css) && (css.match(/--tsh:#/g) || []).length === 3, 'v174: today arrow is green, crisp (no outer glow) and moves only when motion is allowed');
  ok(/\.dayhead \.d \.tarrow\{font-style:normal;color:var\(--accent\);font-size:12px/.test(base), 'v173: old design keeps its arrow');
}
// v175: 24/31 Aralık akşamı ya da bütün gün zamlı ödenirse, iş erken biterse, para sonradan gelirse fark doğru açıklanır; tahmin ve ayarlar değişmez
{
  const { sp } = makeSandbox('tr', '2026-12-24'), W = '2026-12-21', R = 15, eu = v => v.toFixed(2).replace('.', ','), hm = h => { const m = Math.round(h * 60); return Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0'); };
  const sh = (d, st, en) => ({ id: 'e' + d, date: d, type: 'shift', shift: 'late', start: st, end: en, breakMin: 30, u: 1 }), strip = h => String(h).replace(/<[^>]+>/g, '');
  const paper = (ws, num, n, i, o, s2, ex, net) => {
    const top = [`Loon normale uren ${hm(n)} 15,00 ${eu(n * R)}`], wi = i * R * 1.5 + s2 * R * 2, tab = ['Omschrijving R T', `Loon normale uren 7T ${eu(n * R)}`];
    if (i) top.push(`Loon onregelmatige uren ${hm(i)} à 150,00% 15,00 ${eu(i * R * 1.5)}`); if (s2) top.push(`Loon onregelmatige uren ${hm(s2)} à 200,00% 15,00 ${eu(s2 * R * 2)}`); if (o) top.push(`Loon overwerkuren ${hm(o)} à 185,00% 15,00 ${eu(o * R * 1.85)}`);
    if (wi) tab.push(`Loon onregelmatige uren 7T ${eu(wi)}`); if (o) tab.push(`Loon overwerkuren 7T ${eu(o * R * 1.85)}`); (ex || []).forEach(q => { top.push(`${q[0]} ${hm(q[2])} à 100,00% 15,00 ${eu(q[1])}`); tab.push(`${q[0]} 7T ${eu(q[1])}`); });
    const pay = eu(net || Math.round((n * R + wi + o * R * 1.85) * 70) / 100), dm = s => s.split('-').reverse().join('-'); return [[`Periode: ${dm(ws)} t/m ${dm(sp.addDays(ws, 6))}`, 'Nummer loonspecificatie : ' + num].concat(top, tab, ['Netto loon ' + pay, 'Netto te betalen ' + pay]), ['Te betalen € ' + pay]];
  };
  const run = (end, more, p, lang, day) => {
    sp.setLang('tr'); sp.setState({ entries: [0, 1, 2].map(d => sh(sp.addDays(W, d), '14:30', '00:00')).concat([sh('2026-12-24', '14:30', end)], more || []), slips: {}, settings: { housingMode: 'none', insMode: 'self', driverAns: 'no', driverMode: 'off', rate: R }, ui: {}, updated: 1 }); sp.setToday(day || '2026-12-31');
    const r = sp.parseSlipPages(p); ok(!r.err, 'v175 slip parsed: ' + (r.err || '')); r.slip.source = 'pdf'; sp.getState().slips = { [r.ws]: r.slip }; sp.setLang(lang || 'tr'); const g = sp.gapWhy(r.ws), w = strip(sp.gapWhyHTML(r.ws)), d = sp.slipDiagnose(r.ws), all = w + (d ? strip(d.title + d.body + d.act) : '');
    ok(!/NaN|undefined|null/.test(all), 'v175 clean text ' + (lang || 'tr')); if (lang && lang !== 'tr') ok(!/[ğşıİĞŞ]/.test(all), 'v175 no Turkish in ' + lang); sp.setLang('tr'); return { g, w, d, r };
  };
  /* 3 gün × (7:00 + 2:00 gece) = 21 + 6; 24 Aralık 14:30–00:00 = 9:00 saat */
  const LG4 = ['tr', 'en', 'nl', 'pl', 'bg'];
  [[1080, 'irr', 24, 12, 0, 0, 6], [1080, 'sp', 24, 6, 0, 6, 6], [1020, 'over', 23, 6, 7, 0, 7], [0, 'sp', 21, 6, 0, 9, 9], [0, 'irr', 21, 15, 0, 0, 9]].forEach((c, k) => LG4.forEach(l => {
    const o = run('00:00', [], paper(W, 60 + k, c[2], c[3], c[4], c[5]), l), e = o.g && o.g.eve; ok(!!e && !!e.o && e.o.T === c[0] && e.o.k === c[1] && Math.abs(e.z - c[6]) < 0.04 && !e.ch, 'v175 24 Dec extra pay found ' + c.join() + ' ' + l);
    ok(/🎄/.test(o.w) && (!c[0] || o.w.includes(c[0] === 1080 ? '18:00' : '17:00')), 'v175 text names the evening ' + l); if (e) { eq(Math.round(Object.values(e.fx).reduce((a, v) => a + v, 0) * 100), Math.round(e.tot * 100), 'v175 parts add up'); ok(e.fx.eve > 0, 'v175 extra pay is positive'); } ok(!!o.d && /🎄/.test(o.d.title), 'v175 info box');
  }));
  { const o = run('00:00', [], paper(W, 70, 24, 8.25, 0, 0)), e = o.g.eve; ok(!!e && e.ch && e.to === '20:15' && e.o && e.o.T === 1080, 'v175 forgotten early finish + evening pay ' + (e && e.to)); ok(/20:15/.test(o.w) && /gün kartından düzelt/.test(o.d.act), 'v175 asks to fix the end time'); }
  { const o = run('20:15', [], paper(W, 71, 24, 6, 0, 2.25)), e = o.g.eve; ok(!!e && !e.ch && e.o.T === 1080 && Math.abs(e.z - 2.25) < 0.04, 'v175 early finish entered correctly'); }
  { const o = run('00:00', [sh('2026-12-26', '14:30', '22:00')], paper(W, 72, 24, 6, 0, 13)), e = o.g.eve; ok(!!e && e.o && e.o.T === 1080 && e.hp === 'sp', 'v175 24 Dec evening + 26 Dec both at 200%'); }
  { run('00:00', [], paper(W, 73, 28, 8, 0, 0)); const net = sp.weekResult(W, 'done').est.payable, o = run('00:00', [], paper(W, 73, 28, 8, 0, 0, [], net)); eq(o.g.eve || null, null, 'v175 nothing invented when hours match'); ok(!!o.d && /📅/.test(o.d.title) && /ayrı bir bordroyla/.test(o.d.act), 'v175 reminds that extra pay may come later'); const o2 = run('00:00', [], paper(W, 73, 28, 8, 0, 0, [], net), 'tr', '2027-03-01'); ok(!o2.d || !/ayrı bir bordroyla/.test(o2.d.act), 'v175 reminder ends after six weeks'); }
  { const o = run('00:00', [], paper(W, 78, 28.5, 7.5, 0, 0)); ok(!(o.g.eve && o.g.eve.o), 'v175 a small mix-up on two days is not called extra pay'); }
  { const o = run('00:00', [], paper('2026-12-28', 74, 21, 6, 0, 0, [['Toeslag feestdagen', 90, 6]])); ok(Array.isArray(o.r.slip.hol) && o.r.slip.hol.length === 1, 'v175 later holiday line read'); [28, 29, 30].forEach(d => sp.getState().entries.push(sh('2026-12-' + d, '14:30', '00:00'))); const w = strip(sp.gapWhyHTML('2026-12-28')); ok(/24 Ara 18:00 sonrası 6:00 saat/.test(w), 'v175 payment in the next week is linked to 24 Dec: ' + w.slice(0, 160)); }
  { const r = sp.parseSlipPages(paper('2027-01-04', 75, 27, 6, 0, 6)); ok(r.slip.hol && r.slip.hol.length === 1 && Math.abs(r.slip.hours.irr - 6) < 0.03, 'v175 200% hours in a January payslip are not counted as 150% hours'); }
  { run('00:00', [], paper(W, 76, 23, 6, 7, 0)); const b = sp.SETw(W).otWeekH; sp.autoFromSlips(false); eq(sp.SETw(W).otWeekH, b, 'v175 overtime limit is not learned from 24 Dec'); }
  sp.setState({ entries: [0, 1, 2, 3].map(d => sh(sp.addDays(W, d), '14:30', '00:00')), slips: {}, settings: {}, ui: {}, updated: 1 }); sp.setToday('2026-12-24', '12:00'); const e0 = sp.weekResult(W, 'all').est.payable;
  LG4.forEach(l => { sp.setLang(l); const h = strip(sp.holNoticeHTML(W, sp.SETw(W))); ok(/18:00/.test(h) && !/NaN|undefined/.test(h), 'v175 notice mentions the evening ' + l); if (l !== 'tr') ok(!/[ğşıİĞŞ]/.test(h), 'v175 notice no Turkish ' + l); }); sp.setLang('tr'); eq(sp.weekResult(W, 'all').est.payable, e0, 'v175 notice does not change the estimate');
  ok(/oude\?jaar/.test(html) && /oude\?jaar/.test(fs.readFileSync(path.join(__dirname, 'pdf_parser.py'), 'utf8')), 'v175 same holiday words in both payslip readers');
}
// v176: Bulgarca + yakınlaştırma kapalı + hafta/ay okları yerinde kalır
{
  const { sp, els } = makeSandbox('bg', '2026-12-24'), cyr = /[а-яА-Я]/, tr = /[ğşıİĞŞ]/, REL0 = /var REL = \[\s*\{ n: '[\d.]+'[\s\S]*?\n  \{ n: /.exec(html.replace(/\r/g, ''))[0];
  const dict = n => JSON.parse(new RegExp('var ' + n + ' = (\\{.*?\\});\\r?\\n').exec(html)[1]), BG = dict('I18N_BG'), PL = dict('I18N_PL');
  eq(Object.keys(PL).filter(k => !(k in BG)).join(), '', 'v176: every Polish dictionary entry also exists in Bulgarian'); eq(Object.keys(BG).filter(k => tr.test(BG[k])).join(), '', 'v176: no Turkish letters in Bulgarian values');
  sp.setState({ entries: [], slips: {}, settings: {}, ui: {}, updated: 1 }); sp.setToday('2026-12-24'); sp.renderAll(); eq(sp.L('a', 'b', 'c', 'd', 'е'), 'е', 'v176: L picks the fifth text');
  eq(['1 смени', '2 смени', '1 дни', '1 фиша', 'последните 1 седмици', '21 дни', '8:31 смени'].map(x => sp.L('', '', '', '', x)).join('|'), '1 смяна|2 смени|1 ден|1 фиш|последната седмица|21 дни|8:31 смени', 'v176: Bulgarian singular forms');
  ok(sp.nlHolidays(2026).every(h => cyr.test(h.bg)), 'v176: holidays have Bulgarian names'); ok(/bg: \['\[/.test(REL0), 'v176: newest release notes exist in Bulgarian');
  const h = sp.holNoticeHTML('2026-12-21', sp.SETw('2026-12-21')).replace(/<[^>]+>/g, ''); ok(cyr.test(h) && !tr.test(h), 'v176: holiday notice in Bulgarian');
  eq((html.match(/class="flag" data-act="lang"/g) || []).length, 5, 'v176: five language flags'); eq((html.match(/data-act="lang" data-v="bg"/g) || []).length, 2, 'v176: Bulgarian at the top and in Settings'); ok(fs.existsSync(path.join(__dirname, '..', 'fonts', 'onest-cyrillic-wght-normal.woff2')), 'v176: Cyrillic font file exists');
  ok(/html:not\(\.ib-on\):not\(\.zoomed\),html:not\(\.ib-on\):not\(\.zoomed\) body\{touch-action:pan-x pan-y\}/.test(html) && /function ibClose\(\)\{[^\n]*zoomReset\(\)/.test(html), 'v176: page zoom is off except in the photo viewer');
  /* oklar: görünmez satır hep bu haftanın metni; takvimde › "Bugün"den sonra gelir */
  const wk = els['weekLabel'] || sp.els && sp.els.weekLabel; if (wk) ok(/class="wkg"/.test(wk.innerHTML), 'v176: week label keeps a fixed width'); else ok(/<small class="wkg" aria-hidden="true">/.test(html), 'v176: week label keeps a fixed width');
  const cal = html.slice(html.indexOf('<div class="cal-nav">')); ok(cal.indexOf('data-act="calToday"') < cal.indexOf('data-act="calNext"'), 'v176: next-month arrow stays at the edge');
  /* eksik çeviri yayını durdurmaz, yalnız uyarır (Bulgarcada İngilizcesi görünür) */
  let miss = 0; for (const m of html.matchAll(/(^|[^\w.$])L\(/g)) { let i = m.index + m[0].length, d = 1, n = 1, q = ''; const s0 = i; for (; i < html.length && d; i++) { const c = html[i]; if (q) { if (c === '\\') i++; else if (c === q) q = ''; } else if (c === "'" || c === '"' || c === '`') q = c; else if (c === '(' || c === '[' || c === '{') d++; else if (c === ')' || c === ']' || c === '}') d--; else if (c === ',' && d === 1) n++; } if (n === 4 && !/^a, b, c, d/.test(html.slice(s0, s0 + 12))) miss++; }
  if (miss) console.log(`  [UYARI] ${miss} metnin Bulgarcası yok: L('tr','en','nl','pl','bg')`);
}
// v177: "Burayı oku" metni ekrandaki gerçek düğme adlarını kullanır; gizlilik ve bildirim bilgisi doğru
{
  const plain = html.replace(/\r/g, ''), lab = (tr, k) => { const m = new RegExp("L\\('" + tr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + "', '([^']*)', '([^']*)', '([^']*)', '([^']*)'\\)").exec(plain); return m ? { tr, en: m[1], nl: m[2], pl: m[3], bg: m[4] }[k] : 'YOK:' + tr; }, amp = x => x.replace(/&(?!amp;)/g, '&amp;');
  const fn = n => { const i = plain.indexOf('function ' + n + '('); return plain.slice(i, plain.indexOf('\n}\n', i) + 2); };
  for (const l of ['tr', 'en', 'nl', 'pl', 'bg']) {
    const { sp } = makeSandbox(l, '2026-12-25'), T = new Function('LANG', fn('hlSec') + fn('USE_TIPS_SHARED') + fn('HELLO_PRIVACY_LOCAL') + 'return USE_TIPS_SHARED() + HELLO_PRIVACY_LOCAL();')(l), tx = x => l === 'tr' ? x : sp.tx(x);
    for (const x of ['Özet & Birikim', 'Takvim, Aylık & Birikim', 'Şu an çalışıyor']) ok(T.includes(amp(tx(x))) || T.includes(tx(x)), `v177 ${l}: help names the real label "${tx(x)}"`);
    ok(T.includes('<b>' + tx('Döküm') + ' › ' + tx('Bordro kontrolü') + '</b>'), `v177 ${l}: help names the payslip check table`);
    for (const x of ['Fark nereden geliyor?', 'Planlanan vardiyalara göre bildirim', 'Sorun bildir']) ok(T.includes(lab(x, l)), `v177 ${l}: help names "${lab(x, l)}"`);
    ok(T.includes(lab('Ayarlar', l) === 'YOK:Ayarlar' ? tx('Ayarlar') : lab('Ayarlar', l)) && T.includes(lab('Bildirimler', l)), `v177 ${l}: help names Settings and Notifications`);
    ok(/Planbition/.test(T.slice(T.indexOf('🔒'))), `v177 ${l}: privacy covers Planbition`); eq((T.match(/<li>/g) || []).length, (T.match(/<\/li>/g) || []).length, `v177 ${l}: list tags balanced`); eq((T.match(/<b>/g) || []).length, (T.match(/<\/b>/g) || []).length, `v177 ${l}: bold tags balanced`); eq((T.match(/<li>/g) || []).length, 60, `v177 ${l}: same number of items in every language`); if (l !== 'tr') ok(!/[ğşıİĞŞ]/.test(T), `v177 ${l}: no Turkish letters`);
  }
  const card = plain.slice(plain.indexOf('function ntfCardHTML'), plain.indexOf('var OWNER_HASH')); ok(/isOwner\(\) \? L\('Vardiya & Planbition/.test(card) && (card.match(/Planbition/g) || []).length <= 5, 'v177: Planbition alerts are only promised to the owner');
}
// v178: "Burayı oku" adımlarında geçen her düğme/alan adı ekrandaki gerçek etiketle aynı olmalı; Planbition maddesinde "gönderilir" yazmaz
{
  const plain = html.replace(/\r/g, ''), amp = x => x.replace(/&(?!amp;)/g, '&amp;');
  const lab = (tr, k) => { const m = new RegExp("L\\('" + tr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + "', '([^']*)', '([^']*)', '([^']*)', '([^']*)'\\)").exec(plain); return m ? { tr, en: m[1], nl: m[2], pl: m[3], bg: m[4] }[k] : null; };
  const fn = n => { const i = plain.indexOf('function ' + n + '('); return plain.slice(i, plain.indexOf('\n}\n', i) + 2); }, heads = {};
  for (const l of ['tr', 'en', 'nl', 'pl', 'bg']) {
    const { sp } = makeSandbox(l, '2026-12-25'), tx = x => l === 'tr' ? x : sp.tx(x);
    const T = new Function('LANG', fn('hlSec') + fn('USE_TIPS_SHARED') + fn('HELLO_PRIVACY_LOCAL') + 'return USE_TIPS_SHARED() + HELLO_PRIVACY_LOCAL();')(l), bold = [...T.matchAll(/<b>(.*?)<\/b>/g)].map(m => m[1]);
    const has = (x, why) => ok(bold.some(b => b === amp(x) || b.split(' › ').includes(amp(x))), `v178 ${l}: help uses the real ${why} name "${x}"`);
    for (const x of ['Başladım', 'Çıktım', 'Kaydet', 'İzinli', 'İptal', 'Yapılan', 'Planlı dahil', 'Bordro ekle', 'PDF yükle', 'Elle yaz', 'Net hedef (€)', 'Özet & Birikim', 'Takvim, Aylık & Birikim', 'Ayarlar']) has(tx(x), 'screen');
    for (const x of ['📅 Günlük Vardiyalar', '🎯 Haftalık Hedef']) has(tx(x).replace(/^\S+ /, ''), 'card');
    for (const x of ['Sabah', 'Öğle']) has('+ ' + tx(x), 'button');
    for (const x of ['Kaydet ve Getir', 'Fark nereden geliyor?', 'Planlanan vardiyalara göre bildirim', 'Sorun bildir', 'Gönder', 'Yedeği İndir', 'Dosyadan Geri Yükle', 'Birikimim & Hedefim', 'Güncelleme notları']) { const v = lab(x, l); ok(!!v, `v178 ${l}: label "${x}" exists`); if (v) has(v, 'label'); }
    const pb = [...T.matchAll(/<li>(.*?)<\/li>/g)].map(m => m[1]).filter(x => /<b>[^<]*Planbition[^<]*:<\/b>/.test(x));
    eq(pb.length, 1, `v178 ${l}: one Planbition privacy item`); ok(!/gönder|sent |sent\.|gestuurd|wysyłan|изпраща/i.test(pb[0]), `v178 ${l}: Planbition item does not talk about sending`);
    heads[l] = [(T.match(/<h4>/g) || []).length, (T.match(/<ol>/g) || []).length, (T.match(/<p>/g) || []).length].join('/'); eq(heads[l], heads.tr, `v178 ${l}: same topics and steps as Turkish`);
    if (l !== 'tr') ok(!/[ğşıİĞŞ]/.test(T), `v178 ${l}: no Turkish letters`); ok(!/undefined|null|yapay zeka|claude|antigravity/i.test(T), `v178 ${l}: clean text`);
    if (l !== 'tr') ok(!/Hesabı/.test(tx('🔄 Planbition Hesabı')), `v178 ${l}: Planbition window title is translated`);
  }
}
// v179: kullanıcının "Burayı oku" için verdiği metinler aynen durur; her dilde bayram başlığı ve dil/tema/tasarım maddesi vardır
{
  const plain = html.replace(/\r/g, ''), fn = n => { const i = plain.indexOf('function ' + n + '('); return plain.slice(i, plain.indexOf('\n}\n', i) + 2); };
  const H = { tr: '🎄 Bayramlar ve özel günler', en: '🎄 Holidays and special days', nl: '🎄 Feestdagen en bijzondere dagen', pl: '🎄 Święta i dni szczególne', bg: '🎄 Празници и специални дни' };
  for (const l of Object.keys(H)) {
    const T = new Function('LANG', fn('hlSec') + fn('USE_TIPS_SHARED') + 'return USE_TIPS_SHARED();')(l), P = T.replace(/<[^>]+>/g, '');
    ok(T.includes('<h4>' + H[l] + '</h4>') && !/24\/31/.test(P), `v179 ${l}: holiday heading`);
    if (l === 'tr') for (const x of ['Erken çıktın ya da mesaiye mi kaldın? Vardiyaya dokunup çıktığın saati düzelt.', 'Dil: üstteki bayraklardan değişir. Açık/koyu tema: dil bayraklarının yanındaki düğme. Arayüz tasarımı: Ayarlardan değiştirebilirsin.', 'Yeni neler var: sayfanın en altındaki Güncelleme notlarından takip edebilirsin.']) ok(P.includes(x), `v179: user text kept "${x.slice(0, 30)}"`);
  }
}
// v180: "Burayı oku" ana ekran tavsiyesi: ana ekrandan açılınca yok, telefonda var; iPhone'da kaydı olana taşıma uyarısı; 5 dil
{
  const plain = html.replace(/\r/g, ''), fn = n => { const i = plain.indexOf('function ' + n + '('); return plain.slice(i, /^[^\n]*\}\n/.test(plain.slice(i)) ? plain.indexOf('\n', i) : plain.indexOf('\n}\n', i) + 2) + '\n'; };
  const run = (l, o) => new Function('LANG', 'o', "var STANDALONE = true, PWA_PROMPT = o.prompt || null, PWA_TIP_HELP = !!o.help, L = function(a, b, c, d, e){ return { tr: a, en: b, nl: c, pl: d, bg: e }[LANG]; }; function isStandalonePwa(){ return !!o.app; } function pwaEnv(){ return { ios: !!o.ios, android: !!o.android, mobile: !!(o.ios || o.android), inApp: !!o.inApp }; } function pwaReadState(){ return { st: o.st }; } function hasData(){ return !!o.data; } function syncOn(){ return !!o.sync; }" + fn('pwaHelpHtml') + fn('pwaMoveHtml') + fn('pwaTipHTML') + fn('pwaTipInto') + "return { t: pwaTipHTML(), into: pwaTipInto('<h4>a</h4><p>b</p><h4>c</h4>') };")(l, o);
  for (const l of ['tr', 'en', 'nl', 'pl', 'bg']) {
    eq(run(l, { ios: 1, app: 1, data: 1 }).t, '', `v180 ${l}: hidden when opened from the home screen`); eq(run(l, {}).t, '', `v180 ${l}: hidden on a computer that cannot install`);
    const all = [{ ios: 1 }, { ios: 1, help: 1, data: 1 }, { ios: 1, help: 1, data: 1, sync: 1 }, { ios: 1, help: 1 }, { android: 1 }, { android: 1, help: 1, data: 1 }, { android: 1, help: 1, inApp: 1 }, { android: 1, st: 'installed' }, { prompt: {} }].map(o => run(l, o));
    all.forEach((r, n) => { ok(/data-act="pwaInstall" data-src="tip"/.test(r.t) && (r.t.match(/<h4>/g) || []).length === 1 && !/undefined|null/.test(r.t), `v180 ${l}: tip ${n} has one heading and a button`); if (l !== 'tr') ok(!/[ğşıİĞŞ]/.test(r.t), `v180 ${l}: tip ${n} no Turkish letters`); for (const k of ['li', 'ul', 'ol', 'b', 'p']) eq((r.t.match(new RegExp('<' + k + '[ >]', 'g')) || []).length, (r.t.match(new RegExp('</' + k + '>', 'g')) || []).length, `v180 ${l}: tip ${n} <${k}> balanced`); });
    eq(all.map(r => /pwa-move/.test(r.t)).join(), 'false,true,true,false,false,false,false,false,false', `v180 ${l}: moving note only on iPhone with records`); ok(all[1].t !== all[2].t, `v180 ${l}: moving note differs when sync is on`);
    ok(all[0].into.indexOf('id="pwaTip"') > all[0].into.indexOf('<p>b</p>') && all[0].into.indexOf('id="pwaTip"') < all[0].into.indexOf('<h4>c</h4>') && /id="pwaTip" hidden/.test(run(l, { ios: 1, app: 1 }).into), `v180 ${l}: tip sits after the first topic`);
  }
}
// v181: "Burayı oku" en alttan kapatılabilir; aç/kapat tek fonksiyondan geçer
{
  const plain = html.replace(/\r/g, '');
  eq(plain.split("FB_NOTE + hlCloseBtn() + '</div>'").length - 1, 2, 'v181: close button at the end of both help boxes');
  const f = plain.slice(plain.indexOf('function hlCloseBtn(){'), plain.indexOf('function renderHelloLocal(el){'));
  for (const l of ['tr', 'en', 'nl', 'pl', 'bg']) {
    const mk = () => ({ hidden: false, a: {}, c: new Set(['pulse']), setAttribute(k, v) { this.a[k] = v; }, classList: { remove() {}, add() {} }, focus() { this.f = 1; }, getBoundingClientRect: () => ({ top: -2800 }) }), box = mk(), bt = mk(), hello = mk(), sc = [];
    const r = new Function('L', '$', 'document', 'window', 'var READ_NOW = false, READ_OPEN = true;' + f + "return { b: hlCloseBtn(), close: helloTipsClose, set: helloTipsSet, st: function(){ return READ_OPEN; } };")((a, b, c, d, e) => ({ tr: a, en: b, nl: c, pl: d, bg: e })[l], id => ({ helloTipsBox: box, hello })[id], { querySelector: () => bt }, { scrollY: 2973, innerHeight: 844, scrollTo: (x, y) => sc.push(y) });
    ok(/data-act="helloTipsClose"/.test(r.b) && !/undefined/.test(r.b), `v181 ${l}: button`); if (l !== 'tr') ok(!/[ğşıİĞŞ]/.test(r.b), `v181 ${l}: no Turkish letters`);
    r.close(); ok(box.hidden && !r.st() && bt.a['aria-expanded'] === 'false' && sc.join() === '0' && bt.f, `v181 ${l}: closes and returns to the top`); r.set(true); ok(!box.hidden && r.st() && bt.a['aria-expanded'] === 'true', `v181 ${l}: opens again`);
  }
}
// v182: çevrimdışı Kiril fontu + simetrik rateSame + tatil kartı bugün/yarın ve NL tek isim + Python PDF kalıp eşliği
{
  const swTxt = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  ok(swTxt.includes('./fonts/onest-cyrillic-wght-normal.woff2'), 'v182: sw.js caches Cyrillic font for offline Bulgarian');
  const pyTxt = fs.readFileSync(path.join(ROOT, 'automation', 'pdf_parser.py'), 'utf8').replace(/\r/g, '');
  ok(pyTxt.includes('Inhoudinge? aanvullende verzekering') && pyTxt.includes('Wagenvergoeding'), 'v182: pdf_parser.py matches expanded driver and extraIns patterns');
  const { sp: spNl, els: elsNl } = makeSandbox('nl', '2026-12-25');
  spNl.setState({ entries: [], slips: {}, settings: {}, ui: {}, updated: 1 }); spNl.setToday('2026-12-25'); spNl.renderHol();
  const nlHol = elsNl.holAsk.innerHTML;
  eq((nlHol.match(/Eerste Kerstdag/g) || []).length, 1, 'v182: Dutch holiday card does not repeat Eerste Kerstdag twice');
  ok(nlHol.includes('Werk je vandaag?') && nlHol.includes('Werk je morgen?'), 'v182: Dutch holiday card asks today/tomorrow naturally');
  const { sp: spTr, els: elsTr } = makeSandbox('tr', '2026-12-25');
  spTr.setState({ entries: [], slips: {}, settings: {}, ui: {}, updated: 1 }); spTr.setToday('2026-12-25'); spTr.renderHol();
  ok(elsTr.holAsk.innerHTML.includes('Bugün çalışıyor musun?') && elsTr.holAsk.innerHTML.includes('Yarın çalışıyor musun?'), 'v182: Turkish holiday card asks today/tomorrow naturally');
  const rsFn = new Function('return (' + /function rateSame\([^\n]+\}/.exec(html)[0] + ');')();
  eq(rsFn('vacPct', 0.081622, 0.08), false, 'v182: rateSame detects +2.03% upward shift');
  eq(rsFn('vacPct', 0.08, 0.081622), false, 'v182: rateSame symmetrically detects return to 8.00% (no hysteresis trap)');
}
// v184: Genel Çapraz Tuzaklar (tüm yerel font/lib dosyaları sw.js'de, 4 yabancı sözlükte 0 Türkçe harf, JS<->Python SLIP_ROWS eşliği, 5 dilde tekrarsız başlık, mobil Hollanda silüeti koruma kilidi)
{
  const swTxt = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  for (const dir of ['fonts', 'lib']) {
    for (const f of fs.readdirSync(path.join(ROOT, dir))) {
      if (/\.(woff2|js|css|wasm)$/i.test(f)) ok(swTxt.includes(`./${dir}/${f}`), `v184: ${dir}/${f} must be cached in sw.js for offline mode`);
    }
  }
  for (const m of html.matchAll(/(?:url\(['"]?|src=['"]|href=['"])(\.?\/?(?:fonts|lib)\/[^'")?\s]+)/g)) {
    const rel = './' + m[1].replace(/^\.\//, '');
    ok(fs.existsSync(path.join(ROOT, rel.slice(2))) && swTxt.includes(rel), `v184: referenced asset ${rel} exists on disk and in sw.js`);
  }
  for (const dn of ['I18N_EN', 'I18N_NL', 'I18N_PL', 'I18N_BG']) {
    const dm = new RegExp('var ' + dn + ' = (\\{.*?\\});\\r?\\n').exec(html);
    ok(!!dm, `v184: ${dn} exists`);
    const d = JSON.parse(dm[1]);
    eq(Object.keys(d).filter(k => /[ğşıİĞŞ]/.test(d[k])).join(','), '', `v184: zero Turkish letters in ${dn}`);
  }
  const pyTxt = fs.readFileSync(path.join(ROOT, 'automation', 'pdf_parser.py'), 'utf8').replace(/\r/g, '');
  const jsKeys = Array.from(html.slice(html.indexOf('var SLIP_ROWS = ['), html.indexOf('];', html.indexOf('var SLIP_ROWS = ['))).matchAll(/\['([A-Za-z]+)'/g)).map(m => m[1]).join(',');
  const pyKeys = Array.from(pyTxt.slice(pyTxt.indexOf('SLIP_ROWS = ['), pyTxt.indexOf(']\n', pyTxt.indexOf('SLIP_ROWS = ['))).matchAll(/\('([A-Za-z]+)'/g)).map(m => m[1]).join(',');
  eq(jsKeys, pyKeys, 'v184: index.html and pdf_parser.py SLIP_ROWS keys match 1:1');
  ok(/\.weeknav \{ flex: 1 1 0;/.test(html) && /\.weeknav \.label \{ flex: 1 1 0;/.test(html) && /\.top-actions\s*>\s*\.btn-week-pick\s*\{\s*display:\s*block;\s*flex:\s*0\s+0\s+100%/.test(html), 'v184/v186: arrows sit at both ends of the week box and Settings stays on row 2');
  ok(fs.existsSync(path.join(ROOT, 'automation', 'army_100k.js')) && fs.existsSync(path.join(ROOT, '.claude', 'settings.json')) && fs.existsSync(path.join(ROOT, '.claude', 'skills', 'antigravity-mastery', 'SKILL.md')), 'v184: 100k army + Claude Stop hook + Antigravity skill installed');
}
// v186: manzara sayfaya bağlıdır (sabit piksel yok); yer çizgisi ilk kartın üst kenarında, ağaçlar Ayarlar'ın altında; telefonda parçalar üst üste binmez
{
  const k = html.indexOf('<style id="cssModern">'), css = html.slice(k, html.indexOf('</style>', k)).replace(/\r/g, ''), base = html.slice(0, k);
  ok(/var\(--sil-top\) var\(--silx,50%\) calc\(var\(--gy\) - 150px\)/.test(css) && /\.skyph\{[^}]*top:calc\(var\(--gy\) - 150px\)/.test(css) && (css.match(/\.mill-top\{[^}]*\}/g) || []).every(x => !/top:/.test(x) || /top:calc\(var\(--gy\)/.test(x)), 'v186: picture and blades follow the first card, no fixed pixels');
  ok(!/body::before\{background-position:[^;}]*\s-?\d+px,/.test(css), 'v186: no fixed picture offset in media queries'); ok(/\.mill,\.skyph\{display:none\}/.test(base), 'v186: old design has no phone picture');
  for (const v of ['--skb:#', '--skw:.', '--skh:#']) eq(css.split(v).length - 1, 3, `v186: ${v} set for light, dark and auto dark`); eq((html.match(/id="skyPh"/g) || []).length, 1, 'v186: one phone picture');
  const num = (re, t) => { const m = re.exec(t); return m ? m.slice(1).map(Number) : null; };
  const at = q => { const i = css.indexOf(q); return css.slice(i, css.indexOf('}}', i) + 2); }, all = css.slice(css.indexOf('.sk-t{'), css.indexOf('@media (max-width:480px){:root{--sil-top:none'));
  for (const [nm, t, mx, s, s3, wMin] of [['wide', all, num(/--mx:([\d.]+)px/, at('@media (max-width:480px){:root{--sil-top:none'))[0], 1, 1, 385], ['384', at('@media (max-width:384px){:root{--mx'), num(/--mx:([\d.]+)px/, at('@media (max-width:384px){:root{--mx'))[0], 1, 0, 356], ['355', at('@media (max-width:355px){:root{--mx'), num(/--mx:([\d.]+)px/, at('@media (max-width:355px){:root{--mx'))[0], 0, 0, 320]]) {
    const c = num(/\.sk-c\{transform:translateX\(([\d.]+)px/, t)[0], [r, sc] = num(/\.sk-r\{transform:translate\(([\d.]+)px,150px\) scale\(([\d.]+)\)/, t);
    const housesR = s ? 111 + (s3 ? 51 : 32.5) * 1.02 : 78 + 29, churchL = c - 9.5 * .58, churchR = c + 78 * .58, brL = r - 52 * sc, brR = r + 138 * sc, millL = mx - 14.6;
    ok(housesR <= churchL + .5 && churchR <= brL + .5 && brR <= millL + .6 && mx + 14.6 <= wMin - 10, `v186: ${nm} phone picture parts do not overlap (${[housesR, churchL, churchR, brL, brR, millL].map(x => x.toFixed(1)).join(' ')})`);
  }
  const src = html.replace(/\r/g, ''), f = src.slice(src.indexOf('function skyFit(){'), src.indexOf('\n}\n', src.indexOf('function skyFit(){')) + 2);
  for (const [topY, scroll, l, w, wantG, wantT] of [[171.6, 0, 25, 76.7, 172.5, 63.5], [164.4, 0, 25, 80.7, 165.5, 65.5], [-228.4, 400, 25, 105, 172.5, 77.5], [117.1, 0, 1157, 84, 118, 78], [194.6, 0, 25, 20, 195.5, 60]]) {
    const set = {}, el = (o) => Object.assign({ offsetHeight: 10, nextElementSibling: null, getBoundingClientRect: () => ({ top: 0, bottom: 0, left: 0, width: 0 }) }, o);
    const card = el({ getBoundingClientRect: () => ({ top: topY }) }), fixed = el({ fx: 1, nextElementSibling: card }), hid = el({ offsetHeight: 0, nextElementSibling: fixed }), top = el({ nextElementSibling: hid }), btn = el({ getBoundingClientRect: () => ({ left: l, width: w }) });
    new Function('document', 'window', 'getComputedStyle', f + 'skyFit();')({ querySelector: q => /btn-settings/.test(q) ? btn : top, documentElement: { style: { getPropertyValue: () => '', setProperty: (a, b) => { set[a] = b; } } } }, { scrollY: scroll }, e => ({ position: e.fx ? 'fixed' : 'static' }));
    eq(set['--gy'], wantG + 'px', 'v186: ground line sits on the first visible card'); eq(set['--tx'], wantT + 'px', 'v186: trees follow the Settings button');
  }
}
// v187: telefon manzarasının renkleri bilgisayardakiyle aynı (her temada)
{
  const pcs = [...html.matchAll(/--sil-top:url\('data:image\/svg\+xml,(.*?)'\)/g)].map(m => decodeURIComponent(m[1])), all = n => [...html.matchAll(new RegExp('--' + n + ':([^;]+);', 'g'))].map(m => m[1]);
  pcs.forEach((p, i) => { const f = [...p.matchAll(/<g fill="(#\w+)" color/g)].map(m => m[1]); eq([all('skb')[i], all('mlt')[i], all('skl')[i], all('skh')[i], '0' + all('skw')[i]].join(), [f[0], f[1], /<path fill="(#\w+)" d="M0 150/.exec(p)[1], /stop-color="(#\w+)"\/><stop offset="1"[^>]*stop-opacity="0"\/><\/linearGradient><path fill="url\(#n\)"/.exec(p)[1], '0' + /fill-opacity="(\S+?)"/.exec(p)[1]].join(), `v187: phone picture colours match theme block ${i}`); });
}
// v188: jaaropgaaf (okuma, vergi iadesi, karşılaştırma, eşitleme) ve tatil saati (kullanılan/kalan, 40 saate tamamlama)
{
  const V = {
    a: ['Jaaropgave 2026 voor', 'A. Voorbeeld', 'Dorpsstraat 1', 'Burgerservicenummer : 123456782', 'Loon loonbelasting/volksverzekeringen : 24310', 'Ingehouden loonbelasting/premie volksverz. (loonheffing) : 3122', 'Verrekende arbeidskorting : 4801', 'Werkgeversheffing Zorgverzekeringswet : 1500', 'Voorbeeld Personeelsdiensten B.V.', 'TOELICHTING', 'Verrekende arbeidskorting 9999'],
    b: ['JAAROPGAAF 2026', 'Fiscaal loon € 24.310,00', 'Ingehouden loonheffing € 3.122,00', 'Verrekende arbeidskorting € 4.801,00', 'Loonheffingskorting toegepast Ja per 01-01-2026'],
    c: ['Jaaropgaaf', 'Periode 01-01-2026 t/m 31-12-2026', 'Loon voor de loonbelasting/volksverzekeringen (kolom 14) 24.310', 'Ingehouden loonbelasting/premie volksverzekeringen (kolom 15) 3.122', 'Arbeidskorting (kolom 18) 4.801'],
    d: ['Jaaropgaaf over het jaar 2026', 'Loon voor de loonheffingen', '24.310', 'Ingehouden loonheffing', '3.122', 'Verrekende arbeidskorting', '4.801'],
    e: ['Jaaropgave 2026', 'Loon LB/PH 24310,00', 'Loonheffing 3122,00', 'Arbeidskorting 4801,00']
  };
  const day = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); }, dmy = i => i.split('-').reverse().join('-');
  const { sp: S0 } = makeSandbox('tr', '2027-02-10');
  for (const k of Object.keys(V)) { ok(S0.jaarIs([V[k]]), `v188: format ${k} is recognised as jaaropgaaf`); const o = S0.jaarFromPages([V[k]])[0]; eq([o.y, o.lw, o.lh, o.ak].join(), '2026,24310,3122,4801', `v188: format ${k} amounts`); }
  ok(!S0.jaarIs([['Loonspecificatie', 'Periode: 01-06-2026 t/m 07-06-2026', 'Netto te betalen 300,00', 'U ontvangt de jaaropgaaf in januari']]), 'v188: a payslip mentioning jaaropgaaf stays a payslip');
  // resmî formülle elle hesap
  near(S0.jaarTax(2026, 24310, 0, 1).due, 24310 * 0.3575 - 3115 - (996 + 0.31009 * (24310 - 11965)), 0.02, 'v188: 2026 tax'); near(S0.jaarTax(2024, 45000, 0, 1).due, 0.3697 * 45000 - (3362 - 0.0663 * (45000 - 24812)) - (5532 - 0.0651 * (45000 - 39957)), 0.02, 'v188: 2024 tax');
  eq(S0.jaarTax(2025, 20000, 5000, 1).ak, 5000, 'v188: a higher employer arbeidskorting is taken over'); eq(S0.jaarTax(2025, 20000, 9000, 1).ak, 5599, 'v188: but not above the maximum'); eq(S0.jaarTax(2021, 20000, 0, 1), null, 'v188: unknown year gives no estimate');
  for (const y of [2024, 2025, 2026, 2027]) { let last = -1; for (let w = 0; w <= 90000; w += 500) { const d = S0.jaarTax(y, w, 0, 1).due; ok(d >= last - 0.01 && isFinite(d), `v188: ${y} tax rises with income at ${w}`); last = d; ok(S0.jaarTax(y, w, 0, 0.5, false).due >= S0.jaarTax(y, w, 0, 0.5, true).due - 0.01, `v188: ${y} part-year range order at ${w}`); } }
  const txt = o => { const m = v => { const [i, f] = Math.abs(v).toFixed(2).split('.'); return (v < 0 ? '-' : '') + i.replace(/\B(?=(\d{3})+$)/g, '.') + ',' + f; }, L = o.L, hh = v => { const q = Math.round(v * 60); return Math.floor(q / 60) + ':' + String(q % 60).padStart(2, '0'); }, r = (n, v) => v ? [n + ' ' + m(v)] : [];
    return [[`Periode: ${dmy(o.ws)} t/m ${dmy(day(o.ws, 6))}`, 'Nummer loonspecificatie : ' + o.num, 'Datum verloning : ' + dmy(day(o.ws, 10))].concat(o.h ? [`Loon normale uren ${hh(o.h)} ${m(o.rate)} ${m(L.wN)}`] : [], ['Omschrijving R T'], r('Loon normale uren 7T', L.wN), r('Vakantiedagen 7T', L.vacPay), r('Vakantiegeld 7T', L.vacGeld), r('Belaste ADV-toeslag X 7B', L.advPay), r('Pensioencompensatie 7T', L.pensComp), r('ET-uitruil huisvesting 7T', -L.housingGross), ['Totaal bruto loon ' + m(L.gross)], r('PAWW', -L.paww), r('Premie AZV', -L.azv), r('StiPP', -L.stipp), r('WIA-hiaat', -L.wia), r('Loonheffingen (Week wit) T', -L.lbT), r('Loonheffingen (bijz. beloningen wit) B', -L.lbB), r('Gediff. premie Whk', -L.whk), ['Netto loon ' + m(L.netLoon)], r('Inhouding ET-uitruil huisvesting', -L.housingNet), r('Inhouding nutsvoorzieningen', -L.utilities), r('Inhouding verzekeringen', -L.insurance), r('Inhoudinge aanvullende verzekering', -L.extraIns), ['Netto te betalen ' + m(L.payable)]),
      ['52 - Uitzendbedrijven IB en IIB 7 5 59 ' + m(o.cum.g), '52 - 1234.56.789.L01 5 59 ' + m(o.cum.w) + ' ' + m(o.cum.t), 'Vakantiedagen 7IB + IIB 10,49777% ' + o.bal, 'Premie AZV 12,34 Arbeidskorting ' + m(o.cum.k), 'Te betalen € ' + m(L.payable)]]; };
  const E = require('./pay_engine2.js');
  for (const l of ['tr', 'en', 'nl', 'pl', 'bg']) {
    const { sp, els } = makeSandbox(l, '2026-10-05'), K = Object.assign({}, sp.DEFAULTS, { rate: 16.05, vacPayPct: 0.0182, housingTotal: 147.35, housingGross: 86.71 });
    sp.setState({ entries: [], slips: {}, settings: { housingMode: 'company' }, ui: {}, updated: 1 }); const cum = { g: 0, w: 0, t: 0, k: 0 }, pct = [];
    const W = [[37.5, 0, '80:00 4:01 84:01 0:41 83:20', 83 + 20 / 60], [37.5, 0, '83:20 4:01 87:21 87:21', 87.35], [37.5, 0, '87:21 87:21 0:41 86:40', 86 + 40 / 60], [35, 5, '86:40 4:16 90:56 5:38 85:18', 85.3], [0, 20, '85:18 85:18 20:00 65:18', 65.3], [37.5, 0, '1:00 1:00 3:30 -2:30', -2.5]];
    W.forEach(([w, v, bal, left], i) => {
      const ws = day('2026-10-05', 7 * i), es = []; for (let d = 0; d < 5 && w; d++) { const q = 480 + w * 12 + 30; es.push({ id: 'v' + i + d, date: day(ws, d), type: 'shift', shift: 'morning', start: '08:00', end: Math.floor(q / 60) + ':' + String(q % 60).padStart(2, '0') }); }
      sp.getState().entries.push(...es); sp.setToday(day(ws, 10)); const h = Object.assign({}, E.weekHours(es, K)); h.vac = v * 60 + Math.round((h.n + h.i + h.o) * 0.0182); h.any = true; const L = E.payslip(h, K, { noAutoVac: true });
      cum.g += L.gross; cum.w += L.netLoon + L.lbT + L.lbB + L.whk; cum.t += L.lbT + L.lbB; cum.k += 50;
      const r = sp.parseSlipPages(txt({ ws, num: i + 1, L, h: h.n / 60, rate: 16.05, bal, cum })); ok(!r.err, `v188 ${l}: week ${i} payslip is read`); sp.applySlip(r); sp.autoFromSlips(false); pct.push(sp.SETw().vacPayPct);
      near(sp.getState().ytd.vacBal, left, 0.01, `v188 ${l}: week ${i} balance follows the payslip`); near(sp.getState().slips[ws].vacBal, left, 0.01, `v188 ${l}: week ${i} balance is kept with the slip`);
      const u = sp.vacUse(ws); near(u.ex, v, 0.03, `v188 ${l}: week ${i} holiday hours used`); eq(u.to40, i === 3, `v188 ${l}: week ${i} topped up to 40`);
      const dg = v ? sp.slipDiagnose(ws) : null; if (v) ok(dg && /🏖️/.test(dg.title) && !/undefined|NaN/.test(dg.title + dg.body + dg.act), `v188 ${l}: week ${i} explains the holiday hours`);
      if (i === 3) { const g = sp.gapWhyHTML(ws).replace(/<[^>]+>/g, ''); ok(/🏖️/.test(g) && !/35:00[^0-9]+35:00/.test(g), `v188 ${l}: no "35:00 vs 35:00" nonsense`); }
    });
    eq(new Set(pct).size, 1, `v188 ${l}: topping up does not change the learned weekly holiday pay`);
    // karşılaştırma: jaaropgaaf = bordronun yıl toplamı
    const id = sp.jaarPut({ y: 2026, emp: 'Test B.V.', lw: Math.floor(cum.w), lh: Math.ceil(cum.t), ak: 300 }), M = sp.jaarMine(2026); near(M.lw, cum.w, 0.02, `v188 ${l}: year wage from the payslip total`); near(M.lh, cum.t, 0.02, `v188 ${l}: year tax from the payslip total`);
    const same = sp.jaarCmpHTML('2026'); ok(/jr-st ok/.test(same) && !/jr-st warn/.test(same), `v188 ${l}: matching jaaropgaaf is green`);
    sp.jaarPut({ y: 2026, emp: 'Test B.V.', lw: Math.floor(cum.w) + 500, lh: Math.ceil(cum.t) + 60, ak: 300 }, id); ok(/jr-st warn/.test(sp.jaarCmpHTML('2026')), `v188 ${l}: a real difference is shown`); eq(Object.keys(sp.getState().jaar.docs).length, 1, `v188 ${l}: the same employer and year is replaced, not added`);
    sp.jaarPut({ y: 2025, emp: '<b>Kötü</b> B.V.', lw: 20000, lh: 2500 }); sp.jaarPut({ y: 2021, emp: '', lw: 9000, lh: 900 });
    // ekranlar: her yıl, her oturma seçeneği, tarihlerin önü ve arkası
    for (const y of ['2026', '2025', '2021']) for (const m of [null, 'full', 'part']) for (const t of ['2026-12-25', '2027-02-10', '2027-03-15', '2027-04-20', '2027-06-01', '2032-02-01']) {
      const J = sp.getState().jaar; if (m) J.res[y] = { m, a: y + '-02-17', b: y + '-12-31', u: 1 }; else delete J.res[y]; sp.JR.yr = y; sp.setToday(t); sp.renderJaar(); const H = els.jaar.innerHTML, P = H.replace(/<[^>]+>/g, ' ');
      ok(!/undefined|NaN|null|\[object/.test(P) && !/<b>Kötü/.test(H), `v188 ${l} ${y} ${m} ${t}: clean card`); if (l !== 'tr') ok(!/[ğşıİĞŞ]/.test(P.replace(/Kötü/g, '')), `v188 ${l} ${y} ${m} ${t}: no Turkish letters`);
      for (const k of ['div', 'ul', 'li', 'p', 'table', 'details', 'button']) eq((H.match(new RegExp('<' + k + '[ >]', 'g')) || []).length, (H.match(new RegExp('</' + k + '>', 'g')) || []).length, `v188 ${l} ${y} ${m} ${t}: <${k}> balanced`);
      eq(/⛔/.test(H), t > (+y + 5) + '-12-31', `v188 ${l} ${y} ${t}: refund period`);
    }
    // eşitleme: silinen belge geri gelmez, iki cihazın belgeleri birleşir
    const A = JSON.parse(JSON.stringify(sp.getState())), B = JSON.parse(JSON.stringify(A)), k0 = Object.keys(A.jaar.docs)[0]; delete A.jaar.docs[k0]; A.del = Object.assign({}, A.del, { ['jaar:' + k0]: Date.now() + 1e6 }); B.jaar.docs['2024-x'] = { y: 2024, lw: 1000, lh: 10, u: 5 };
    const G = sp.normalize(sp.mergeStates(A, B)); ok(!G.jaar.docs[k0] && G.jaar.docs['2024-x'], `v188 ${l}: sync keeps deletions and merges documents`); ok(!('jaar' in sp.mergeStates({ entries: [], slips: {} }, { entries: [], slips: {} })), `v188 ${l}: nothing is added for users without a jaaropgaaf`);
    sp.setToday('2026-12-25'); sp.renderYear(); const Y = els.year.innerHTML.replace(/<[^>]+>/g, ' '); ok(!/undefined|NaN|-\d+:-/.test(Y), `v188 ${l}: year card with a negative holiday balance is clean`);
  }
}
// v189: günlük araç eki €5 olmayan kişide tutar bordrolardan doğru bulunur; €5 alan kişide hiçbir şey değişmez
{
  const WK = (i) => { const d = new Date(Date.UTC(2026, 7, 31 + 7 * i)); return d.toISOString().slice(0, 10); }, DAY = (w, n) => { const [y, m, d] = w.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
  const mk = (sp, rows, set) => { /* rows: [vardiya sayısı, işaretli günler, ödenen araç eki] */
    const entries = [], slips = {}; rows.forEach(([n, dr, a], i) => { const w = WK(i); for (let j = 0; j < n; j++) entries.push({ id: `${i}_${j}`, date: DAY(w, j), type: 'shift', shift: 'morning', start: '08:00', end: '16:30', breakMin: 30, driver: dr.includes(j), u: 1 });
      slips[w] = { source: 'pdf', num: 100 + i, week: 36 + i, date: DAY(w, 10), rate: 16, rateFound: true, payable: 400 + a, hours: { norm: n * 8, irr: 0, over: 0, vac: 0 }, lines: { wN: n * 128, netLoon: 560, housingNet: 60, housingGross: 87, utilities: 12, insurance: 38, driver: a, payable: 400 + a }, other: [], corr: [], notes: [], parts: [{ num: 100 + i, paid: 400 + a, date: DAY(w, 10) }], drvU: dr.map((j) => DAY(w, j)), u: 5 }; });
    sp.setState({ entries, slips, settings: Object.assign({ housingMode: 'company', driverAns: 'yes', driverMode: 'on' }, set), ui: {}, updated: 1 }); sp.setToday(DAY(WK(rows.length), 3)); };
  const P = (sp) => sp.drvDayPer(sp.slipFullKeysX(), 5, +sp.SETw().driverDay || 5), { sp } = makeSandbox('tr', '2026-12-25');
  const seq = [[5, [1, 3]], [5, [0, 2, 4]], [4, [0, 1, 2, 3]], [5, [2]], [5, [0, 1, 2, 3, 4]], [3, [0, 2]]];
  for (const D of [2.5, 3, 4, 4.5, 6, 6.5, 7.5, 8, 9, 10, 12, 12.5, 15]) for (let from = 0; from <= 2; from++) { mk(sp, seq.slice(from).map(([n, d]) => [n, d, Math.round(d.length * D * 100) / 100])); near(P(sp), D, 0.001, `v189: €${D}/day is found from marks and payslips (${from})`); }
  // €5 alan kişi: doğru işaret, hepsi işaretli, hiç işaret yok, tek tuhaf hafta (ilk, orta, son), eksik ödeme → hep €5
  const five = { 'exact marks': seq.map(([n, d]) => [n, d, d.length * 5]), 'all ticked': seq.map(([n, d]) => [n, [0, 1, 2, 3, 4].slice(0, n), d.length * 5]), 'none ticked': seq.map(([n, d]) => [n, [], d.length * 5]), 'underpaid three weeks': [[5, [0, 1, 2, 3, 4], 20], [5, [0, 1, 2, 3, 4], 20], [5, [0, 1, 2, 3, 4], 20]], 'single payslip 22.50': [[5, [0, 1, 2], 22.5]] };
  for (const pos of [0, 2, 5]) five['odd week ' + pos] = seq.map(([n, d], i) => [n, d, i === pos ? 22.5 : d.length * 5]);
  for (const k of Object.keys(five)) { mk(sp, five[k]); near(P(sp), 5, 0.001, `v189: a €5 driver stays €5 (${k})`); const b = JSON.stringify([sp.getState().settings.driverDay, sp.getState().entries]); sp.autoFromSlips(false); eq(JSON.stringify([sp.getState().settings.driverDay, sp.getState().entries]), b, `v189: nothing is rewritten for a €5 driver (${k})`); }
  // eski sürümün işaretlerini bozduğu kişi: işaret kanıtı yok, tutar vardiya sayısından anlaşılır; geriye dönük toplu ödeme alan €5 kişisi €5 kalır
  mk(sp, [[5, [], 10], [3, [], 20], [5, [], 20], [5, [], 10], [4, [], 30], [4, [], 20]]); near(P(sp), 10, 0.001, 'v189: €10/day is found without marks'); mk(sp, [[5, [], 25], [5, [], 25], [5, [], 10], [5, [], 40], [5, [], 25]]); near(P(sp), 5, 0.001, 'v189: one back payment does not change €5'); mk(sp, [[5, [0, 1, 2, 3, 4], 10], [5, [0, 1, 2, 3, 4], 40], [5, [0, 1, 2, 3, 4], 10], [5, [0, 1, 2, 3, 4], 40], [5, [0, 1, 2, 3, 4], 25]]); near(P(sp), 5, 0.001, 'v189: repeated back payments do not change €5 when the marks fit once');
  // öğrenilince: ayar, araç günleri ve bordro farkı; elle kilitlenen ayara dokunulmaz; eski haftanın kendi tutarı korunur
  mk(sp, seq.map(([n, d]) => [n, d, d.length * 10])); sp.autoFromSlips(false); near(sp.SETw().driverDay, 10, 0.001, 'v189: learned setting'); seq.forEach(([n, d], i) => { const w = WK(i); eq(sp.getState().entries.filter((e) => e.driver && e.date >= w && e.date <= DAY(w, 6)).map((e) => e.date).join(), d.map((j) => DAY(w, j)).join(), `v189: week ${i} keeps the driver days the user ticked`); near(sp.weekResult(w, 'done').est.driver, d.length * 10, 0.005, `v189: week ${i} allowance equals the payslip`); ok(!sp.getState().slips[w].drvMiss, `v189: week ${i} no false "days not paid" note`); });
  const gaps = () => seq.map((_, i) => sp.weekResult(WK(i), 'done').est.driver).join(); let g0 = gaps(); sp.drvStamp(10); sp.getState().settings.driverDay = 6; eq(gaps(), g0, 'v189: a later change of the daily amount does not move payslip weeks'); sp.drvRefit(); eq(gaps().split(',').every((v, i) => Math.abs(v - seq[i][1].length * 10) < 0.01), true, 'v189: refit never leaves a payslip week off');
  mk(sp, seq.map(([n, d]) => [n, d, d.length * 10]), { driverDay: 5, lock: { driverDay: 1 } }); sp.autoFromSlips(false); near(sp.SETw().driverDay, 5, 0.001, 'v189: a manually set amount is never overwritten');
  // aynı bordro yeniden yüklenince kişinin işaretleri ve o haftanın tutarı kaybolmaz
  mk(sp, seq.map(([n, d]) => [n, d, d.length * 7.5])); sp.autoFromSlips(false); { const w = WK(1), re = JSON.parse(JSON.stringify(sp.getState().slips[w])); delete re.drvU; delete re.drvPer; sp.applySlip({ ws: w, slip: re, cum: {} }); const x = sp.getState().slips[w]; eq(x.drvU.length + '|' + x.drvPer, '3|7.5', 'v189: re-upload keeps the evidence'); sp.drvFromSlip(w); near(sp.weekResult(w, 'done').est.driver, 22.5, 0.005, 'v189: re-upload keeps the week'); }
  // eksik ödeme kutusu günlük tutarı ayara bağlar, beş dilde temiz
  for (const l of ['tr', 'en', 'nl', 'pl', 'bg']) { const q = makeSandbox(l, '2026-12-25').sp; mk(q, [[5, [0, 1, 2, 3, 4], 25], [5, [0, 1, 2, 3, 4], 25], [5, [0, 1, 2, 3, 4], 15]]); q.drvFromSlip(WK(2)); const d = q.slipDiagnose(WK(2)); ok(d && /5/.test(d.title) && /3/.test(d.title) && /5[.,]00/.test(d.act) && !/undefined|NaN/.test(d.title + d.body + d.act), `v189 ${l}: short vehicle allowance box`); if (l !== 'tr') ok(!/[ğşıİĞŞ]/.test(d.title + d.body + d.act), `v189 ${l}: no Turkish left`); }
}
// v190: "Tüm verilerimi sil" — önce sunucu sonra cihaz; bütün anahtarlar silinecek önekle başlar; beş dilde kart ve yardım maddesi
{
  const run = html.slice(html.indexOf('async function wipeRun('), html.indexOf("window.addEventListener('storage'")), at = (k) => run.indexOf(k);
  ok(at('await wipeNtf()') > 0 && at('await wipeNtf()') < at('await wipeServer()') && at('await wipeServer()') < at('await wipeLocal()'), 'v190: server records are deleted before the device');
  ok(/if \(!force\)\{[^}]*return; \}/.test(run), 'v190: nothing is deleted when the server cannot be reached');
  for (const f of ['saveLocal', 'commit', 'syncNow', 'syncSoon', 'ntfSync', 'ntfSoon']) { const i = html.search(new RegExp('function ' + f + '\\(')); ok(i > 0 && html.slice(i, i + 160).includes('WIPED'), `v190: ${f} never writes after a wipe`); }
  const keys = [...html.matchAll(/(?:localStorage|sessionStorage)\.setItem\(([^,]+),/g)].map((m) => m[1].trim()), known = { k: 1, FX_LS_KEY: 1, LAYK: 1, OWNER_LS: 1 };
  ok(keys.length > 20 && keys.every((k) => /^LS\b/.test(k) || /^'(maas-takip|shiftpay)/i.test(k) || known[k]), 'v190: every storage key is covered by the wipe: ' + keys.filter((k) => !(/^LS\b/.test(k) || /^'(maas-takip|shiftpay)/i.test(k) || known[k])).join(' '));
  ok(/var FX_LS_KEY = LS \+/.test(html) && /var LAYK = LS \+/.test(html) && /var OWNER_LS = LS \+/.test(html), 'v190: aliased keys use the shared prefix'); eq([...html.matchAll(/indexedDB\.open\('([^']+)'/g)].map((m) => m[1]).join(), 'shiftpay-sec-db', 'v190: the only database is cleared by the wipe');
  for (const l of ['tr', 'en', 'nl', 'pl', 'bg']) { const { sp } = makeSandbox(l, '2026-12-25'), T = sp.wipeCardHTML(); ok(/data-act="wipeOpen"/.test(T) && !/undefined|NaN/.test(T), `v190 ${l}: settings card`); if (l !== 'tr') ok(!/[ğşıİĞŞ]/.test(T), `v190 ${l}: no Turkish letters`); }
}
// v191: gelir gider özeti (yıl/ay/hafta) + haftanın yılı ilk bordrosuna göre + ayda bir kesilen kira bir kez
{
  const DAY = (w, n) => { const [y, m, d] = w.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); }, TX = (h) => h.replace(/<[^>]+>/g, ' ').replace(/ +/g, ' ');
  const money = (v, l) => { const p = Math.abs(v).toFixed(2).split('.'); return p[0].replace(/\B(?=(\d{3})+$)/g, '.') + ',' + p[1]; };
  const shifts = (from, n) => { const e = []; for (let i = 0; i < n; i++) for (let j = 0; j < 5; j++) e.push({ id: i + '_' + j, date: DAY(from, 7 * i + j), type: 'shift', shift: 'morning', start: '08:00', end: j ? '16:30' : '18:00', breakMin: 30, driver: j < 2, u: 1 }); return e; };
  const slip = (w, i, x) => Object.assign({ source: 'pdf', num: 100 + i, week: i, date: DAY(w, 9), rate: 14, rateFound: true, payable: 445.5, vacAccH: 4, hours: { norm: 40, irr: 0, over: 0, vac: 0 }, corr: [], other: [], notes: [], parts: [{ num: 100 + i, paid: 445.5, date: DAY(w, 9) }], u: 5,
    lines: { wN: 560, vacPay: 10, vacGeld: 48, advPay: 40, pensComp: 5, housingGross: 60, gross: 603, paww: 1, azv: 4, stipp: 20, wia: 5, lbT: 50, lbB: 10, whk: 2, netLoon: 511, extraTravel: 30, driver: 10, housingNet: 60, utilities: 10, insurance: 35.5, payable: 445.5 } }, x || {});
  const MODES = { 'company housing': { housingMode: 'company' }, 'own rent monthly': { housingMode: 'none', homeRent: 700, homeIncMode: 'extra', homeExp: [{ n: 'x', a: 83.33 }] }, 'own rent weekly': { housingMode: 'none', homeRent: 700, homeDeductMode: 'weekly' }, 'rent once a month': { housingMode: 'monthly', rentMonthly: 520, rentDay: 1 }, 'own insurance': { housingMode: 'company', insMode: 'self', insMonthly: 157.35 }, 'extra lines': { housingMode: 'company', custom: [{ n: 'a', a: 12.5, kind: 'in' }, { n: 'b', a: 30, kind: 'out' }] } };
  for (const md of Object.keys(MODES)) for (const l of ['tr', 'en', 'nl', 'pl', 'bg']) {
    const { sp, els } = makeSandbox(l, '2026-12-25'), slips = {}; for (let i = 0; i < 9; i++) if (i !== 4) slips[DAY('2026-10-05', 7 * i)] = slip(DAY('2026-10-05', 7 * i), i, i === 6 ? { addOn: [{ num: 900, gross: 25, tax: 9, payable: 14 }], payable: 459.5 } : null); slips[DAY('2026-10-05', 42)].lines.payable = 459.5;
    sp.setState({ entries: shifts('2026-10-05', 12), slips, settings: MODES[md], ui: {}, updated: 1 }); sp.setToday('2026-12-25');
    const aw = sp.allWeekListX(), D = sp.sgData('2026', aw), sum = (L, k) => L.reduce((s, q) => s + q.o[k], 0); eq(D.w.length, 12, `v191 ${md} ${l}: every logged week is listed`);
    [D.y].concat(D.m.map((q) => q.o), D.w.map((q) => q.o)).forEach((o) => near(sp.sgIn(o) - sp.sgOut(o), o.net, 0.006, `v191 ${md} ${l}: earned − deducted = net`)); ['gross', 'tax', 'prem', 'net', 'rent', 'park'].forEach((k) => near(sum(D.w, k), D.y[k], 0.006, `v191 ${md} ${l}: weeks add up to the year (${k})`));
    const wS = D.w.find((q) => q.k === '2026-10-05').o; near(wS.gross, 603, 0.001, `v191 ${md} ${l}: payslip gross`); near(wS.tax, 60, 0.001, `v191 ${md} ${l}: payslip tax`); near(wS.prem, 32, 0.001, `v191 ${md} ${l}: payslip premiums`); near(wS.op + wS.om, 0, 0.006, `v191 ${md} ${l}: nothing is left unexplained in a plain payslip`); const wA = D.w.find((q) => q.k === DAY('2026-10-05', 42)).o; near(wA.gross, 628, 0.001, `v191 ${md} ${l}: extra payslip counted in gross`); near(wA.tax, 69, 0.001, `v191 ${md} ${l}: extra payslip counted in tax`);
    // yıl neti üstteki kutuyla aynı; ay satırları (v192'de kalkan Aylık Özet kartının yerine) burada ayrıca, uygulamadan bağımsız hesaplanan ay toplamlarıyla karşılaştırılır
    for (const v of ['y', 'm', 'w']) { sp.SG.v = v; sp.SG.all = true; sp.SG.open = v === 'm' ? 'm' + D.m[0].k : v === 'w' ? 'w' + D.w[3].k : ''; sp.renderYear(); const H = els.year.innerHTML, T = TX(H); ok(H.includes('id="sgBox"') && !/undefined|NaN|null|\[object/.test(T), `v191 ${md} ${l} ${v}: clean card`); if (l !== 'tr') ok(!/[ğşıİĞŞ]/.test(TX(H.slice(H.indexOf('id="sgBox"'), H.indexOf('class="subhead"')))), `v191 ${md} ${l} ${v}: no Turkish letters`);
      for (const k of ['div', 'span', 'button', 'b', 'small']) eq((H.match(new RegExp('<' + k + '[ >]', 'g')) || []).length, (H.match(new RegExp('</' + k + '>', 'g')) || []).length, `v191 ${md} ${l} ${v}: <${k}> balanced`);
      if (v === 'w') { const lb = [...H.matchAll(/class="sg-t">.*?<small>([^<]*)<\/small>/g)].map((q) => q[1]); eq(lb.length, 12, `v191 ${md} ${l}: every week row has its dates`); ok(lb.every((q) => /^\d{1,2}( [^\s\d,.]{3,4})?–\d{1,2} [^\s\d,.]{3,4} · \d+:\d\d [^\s\d]{2,5}$/.test(q)), `v191 ${md} ${l}: week dates read well (${lb.slice(0, 4).join(' | ')})`); }
      if (v === 'y') { const box = /class="netbox">.*?class="v num">([^<]*)/.exec(H)[1]; ok(box.includes(money(D.y.net, l)), `v191 ${md} ${l}: year net equals the box above (${box} / ${D.y.net})`); } }
    { const S = MODES[md], out = (S.housingMode === 'none' && S.homeDeductMode !== 'weekly' ? S.homeRent + (S.homeExp || []).reduce((a, q) => a + q.a, 0) : 0) + (S.insMode === 'self' ? S.insMonthly : 0), B = {}; aw.forEach((r) => { const k = DAY(r.w, 10).slice(0, 7), b = B[k] || (B[k] = { net: 0, gross: 0, tax: 0, park: 0, min: 0, n: 0, slips: 0 }), pk = sp.parkOf(r.p); b.net += r.p.payable - pk; b.park += pk; b.gross += r.p.gross + (r.p.addOnGross || 0); b.tax += r.p.tax + (r.p.addOnTax || 0); b.min += (r.t.norm + r.t.irr + r.t.over) * 60; b.n++; if (r.slip) b.slips++; });
      const thu = (k) => { let c = 0; for (let d = 1; d <= new Date(+k.slice(0, 4), +k.slice(5), 0).getDate(); d++) if (new Date(Date.UTC(+k.slice(0, 4), +k.slice(5) - 1, d)).getUTCDay() === 4) c++; return c; }; eq(D.m.length, Object.keys(B).length, `v192 ${md} ${l}: one row per pay month`);
      D.m.forEach((q) => { const k = q.k.slice(0, 4) + '-' + String(+q.k.slice(4) + 1).padStart(2, '0'), b = B[k], t = thu(k), hx = out * Math.min(1, b.n / t); near(q.o.net, b.net - hx, 0.011, `v192 ${md} ${l} ${k}: month net`); ['gross', 'tax', 'park'].forEach((f) => near(q.o[f], b[f], 0.006, `v192 ${md} ${l} ${k}: month ${f}`)); near(q.o.min, b.min, 1.5 * b.n, `v192 ${md} ${l} ${k}: month hours`); eq(q.o.slips + '/' + q.o.n, b.slips + '/' + b.n, `v192 ${md} ${l} ${k}: payslip badge`); }); }
  }
  const { sp, els } = makeSandbox('tr', '2027-01-02'), W = '2026-12-14', late = slip(W, 9, { date: '2027-01-01', parts: [{ num: 109, paid: 445.5, date: '2026-12-23' }, { num: 120, paid: 12, date: '2027-01-01' }] });
  eq(sp.payYrOf(W, late), '2026', 'v191: a January extra payslip keeps the December week in 2026'); eq(sp.payYrOf('2026-12-28', slip('2026-12-28', 9)), '2027', 'v191: week 53 is paid in 2027'); eq(sp.payYrOf('2026-12-21', { date: '2027-01-05', parts: [] }), '2027', 'v191: a week whose only payslip is from January counts in 2027'); eq(sp.payYrOf('2026-12-28', null), '2027', 'v191: no payslip → pay day'); eq(sp.payYrOf('2026-12-21', { parts: [{ date: '' }, null] }), '2026', 'v191: broken dates are ignored');
  sp.setState({ entries: [], slips: { [W]: late }, ytdByYear: { 2027: { asOf: '2026-12-21', y: '2027', at: '2027-01-01', num: 120, gross: 22, tax: 9, ins: 0, vacBal: 70 } }, settings: { housingMode: 'company' }, ui: {}, updated: 1 }); sp.renderYear(); ok(/2026 toplamları/.test(els.year.innerHTML), 'v191: the empty new year does not open first');
  sp.setState({ entries: shifts('2026-09-07', 8), slips: {}, settings: { housingMode: 'monthly', rentMonthly: 520, rentDay: 1 }, ui: {}, updated: 1 }); sp.setToday('2026-10-31'); eq(sp.sgData('2026', sp.allWeekListX()).y.rent, 1040, 'v191: rent taken once a month is counted once');
}
// v192: haftalık net grafiği Döküm'de, aylar ve haftalar Gelir gider özetinde (otopark sütunu, bordro rozeti, saat), Aylık Özet kartı yok
{
  const DAY = (w, n) => { const [y, m, d] = w.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); }, TX = (h) => h.replace(/<[^>]+>/g, ' ').replace(/ +/g, ' '), W0 = '2026-10-05';
  const css = html.slice(0, html.indexOf('<body>')), hid = (sub, c) => new RegExp('\\.grid\\[data-sub="' + sub + '"\\] \\[data-card="' + c + '"\\]').test(css);
  ok(hid('wk', 'month') && hid('yr', 'month') && !hid('brk', 'month') && !hid('yr', 'year') && !hid('brk', 'slipChk'), 'v192: the chart is only on the breakdown tab'); ok(/\['month', '[^']*', 'l'\], \['brk', '[^']*', 'l'\], \['slipChk'/.test(html), 'v193: the chart sits right above the breakdown');
  for (const x of ['openWn', 'closeWn', 'ov5', 'renderWeekNets', 'wkSel:', 'view.wkSel', 'Aylık Özet sekmesi', 'Aylık özette maaşından']) ok(!html.includes(x), 'v192: nothing is left of the removed list (' + x + ')');
  { const src = html.slice(html.indexOf('(function(){ var M = layS.maas'), html.indexOf('function laySave(){')), run = (maas) => { const layS = maas ? { maas } : {}, st = {}; new Function('layS', 'localStorage', 'LAYK', src)(layS, { setItem: (k, v) => { st[k] = v; } }, 'L'); return [layS.maas, st]; };
    const o = run({ order: ['hero', 'days', 'brk', 'slipChk', 'cal', 'month', 'year'], col: { month: 'r' }, fold: {} })[0]; eq(o.order.join(), 'hero,days,month,brk,slipChk,cal,year', 'v193: a saved order gets the chart above the breakdown'); eq(o.col.month, undefined, 'v193: and in its own column'); o.order = ['brk', 'month']; eq(run(o)[0].order.join(), 'brk,month', 'v193: the move happens once'); eq(run({ order: ['hero', 'brk', 'month', 'slipChk'], m192: 1 })[0].order.join(), 'hero,month,brk,slipChk', 'v193: also for people who already had v192'); eq(run(null)[0], undefined, 'v192: new users keep the default'); ok(run({ fold: {} })[0].m193 === 1, 'v192: no saved order is fine'); }
  const shifts = (n, skip) => { const e = []; for (let i = 0; i < n; i++) if (i !== skip) for (let j = 0; j < 5; j++) e.push({ id: i + '_' + j, date: DAY(W0, 7 * i + j), type: 'shift', shift: 'morning', start: '08:00', end: '16:30', breakMin: 30, u: 1 }); return e; };
  const slip = (i, pk) => ({ source: 'pdf', num: 100 + i, week: i, date: DAY(W0, 7 * i + 9), rate: 14, rateFound: true, payable: 415.5 + pk, vacAccH: 4, hours: { norm: 40, irr: 0, over: 0, vac: 0 }, corr: [], other: [], notes: [], parts: [{ num: 100 + i, paid: 415.5 + pk, date: DAY(W0, 7 * i + 9) }], u: 5,
    lines: { wN: 560, vacPay: 10, vacGeld: 48, advPay: 40, pensComp: 5, housingGross: 60, gross: 603, paww: 1, azv: 4, stipp: 20, wia: 5, lbT: 50, lbB: 10, whk: 2, netLoon: 511, extraTravel: pk, driver: 10, housingNet: 60, utilities: 10, insurance: 35.5, payable: 415.5 + pk } });
  const lblPk = { tr: 'Otopark', en: 'Parking', nl: 'Parkeren', pl: 'Parking', bg: 'Паркинг' }, cnt = (h, r) => (h.match(r) || []).length;
  for (const l of ['tr', 'en', 'nl', 'pl', 'bg']) for (const withPk of [true, false]) {
    const { sp, els } = makeSandbox(l, '2026-12-25'), slips = {}, tag = `v192 ${l} ${withPk ? 'parking' : 'no parking'}`; for (let i = 0; i < 11; i++) if (i !== 4 && i !== 6) slips[DAY(W0, 7 * i)] = slip(i, withPk && i > 2 ? 60 : 0);
    const cum = { asOf: DAY(W0, 70), y: '2026', at: '2026-12-23', num: 110, gross: 9999, tax: 999, ins: 99, vacBal: 50 };
    sp.setState({ entries: shifts(12, 4), slips, settings: { housingMode: 'company' }, ui: {}, updated: 1, ytd: cum, ytdByYear: { 2026: cum } }); sp.setToday('2026-12-25'); sp.getView().week = DAY(W0, 70);
    sp.getState().slips[DAY(W0, 14)].hours.over = 3; near(sp.sgData('2026', sp.allWeekListX()).w.find((q) => q.k === DAY(W0, 14)).o.min, 43 * 60, 0.5, `${tag}: overtime hours are counted`); delete sp.getState().slips[DAY(W0, 14)].hours.over; sp.getState().slips[DAY(W0, 14)].hours.over = 0;
    const show = (v, open) => { sp.SG.v = v; sp.SG.all = true; sp.SG.open = open || ''; sp.renderYear(); const H = els.year.innerHTML; ok(!/undefined|NaN|null|\[object/.test(TX(H)), `${tag} ${v}: clean`); if (l !== 'tr') ok(!/[ğşıİĞŞ]/.test(TX(H)), `${tag} ${v}: no Turkish letters`); return H; };
    const aw = sp.allWeekListX(), D = sp.sgData('2026', aw, aw);
    for (const v of ['m', 'w']) { const H = show(v), rows = v === 'm' ? D.m : D.w, cells = [...H.matchAll(/class="pkc"><small>([^<]*)<\/small><b class="num">([^<]*)/g)]; eq(cells.length, withPk ? rows.length : 0, `${tag} ${v}: parking column only when parking was paid`); eq(cnt(H, /class="sg-m p4"/g), withPk ? rows.length : 0, `${tag} ${v}: four columns`);
      cells.forEach((c, i) => { eq(c[1], lblPk[l], `${tag} ${v}: label`); const pk = rows[i].o.park; ok(pk > 0 ? /^\+€\d+[.,]00$/.test(c[2]) && c[2].replace(/\D/g, '') === String(Math.round(pk * 100)) : c[2] === '–', `${tag} ${v}: amount ${c[2]} / ${pk}`); }); }
    if (withPk) eq(D.m.reduce((a, q) => a + q.o.park, 0), 60 * 6, `${tag}: months add up to the parking paid`);
    /* rozet: 4. hafta hiç girilmemiş, 6. ve 11. haftanın bordrosu yok */
    const bd = [...show('m').matchAll(/class="mbadge (\w+)">([^<]*)/g)].map((q) => [q[1], q[2]]), want = D.m.map((q) => { const g = q.gap || 0, e = q.o.n - q.o.slips; return !q.o.slips ? 'est' : e || g ? 'warn' : 'ok'; }); eq(bd.map((q) => q[0]).join(), want.join(), `${tag}: badge colours`); eq(D.m.reduce((a, q) => a + (q.gap || 0), 0), 1, `${tag}: one week was never entered`); D.m.forEach((q, i) => { if (q.o.slips) ok(bd[i][1].includes(q.o.slips + '/' + (q.o.n + (q.gap || 0)) + ' '), `${tag}: badge ${bd[i][1]}`); });
    const Y = show('y'); ok(/class="sg-n sg-meta">/.test(Y) && Y.indexOf('sg-meta') < Y.indexOf('sg-cols'), `${tag}: hours and average in the year view`); ok(/9\.999,00/.test(Y), `${tag}: official year total when weeks are missing`); eq(cnt(Y, /class="vl"/g), 1, `${tag}: one holiday-hours row`); ok(!/class="stats"/.test(Y), `${tag}: no repeated money boxes`);
    const Wo = show('w', 'w' + D.w[2].k); ok(Wo.includes('data-act="openWeek" data-w="' + D.w[2].k + '"'), `${tag}: an opened week can be opened in the plan`);
    sp.renderMonth(); const C = els.month.innerHTML; eq(cnt(C, /data-act="wkSel"/g), 11, `${tag}: one bar per week`); eq([...C.matchAll(/class="c[^"]* on" data-act="wkSel" data-w="([^"]*)"/g)].map((q) => q[1]).join(), DAY(W0, 70), `${tag}: the bar of the shown week is lit`); eq(cnt(C, /<i class="pk"><\/i>/g), withPk ? 1 : 0, `${tag}: parking legend only when needed`); const al = [...C.matchAll(/aria-label="([^"]*)"/g)].map((q) => q[1]).join(' '); ok(!/undefined|NaN/.test(TX(C) + al), `${tag}: clean chart`); if (l !== 'tr') ok(!/[ğşıİĞŞ]/.test(TX(C) + al), `${tag}: chart fully translated`);
    sp.getView().week = '2026-01-05'; sp.renderMonth(); ok(!/ on"/.test(els.month.innerHTML), `${tag}: no bar is lit for a week outside the chart`);
    /* yalnız yıl toplamı bilinen kişi (hiç hafta yok) resmî toplamı kaybetmez; bomboş kişi temiz görür */
    sp.setState({ entries: [], slips: {}, settings: {}, ui: {}, updated: 1, ytd: cum, ytdByYear: { 2026: cum } }); const E = show('y'); ok(/id=|class="sg"/.test(E) && /€9\.999,00/.test(E) && /€999,00/.test(E) && /€99,00/.test(E), `${tag}: official totals without any week`); sp.renderMonth(); ok(/empty-day/.test(els.month.innerHTML) && !/class="wk"/.test(els.month.innerHTML), `${tag}: empty chart card`); sp.setState({ entries: [], slips: {}, settings: {}, ui: {}, updated: 1 }); show('y');
  }
}
// v192: jaaropgaaf başvuru tarihleri duruma göre (bütün yıl / yılın bir kısmı / yurt dışı; mektup var / yok)
{
  const MON = { tr: ['Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Aralık'], en: ['March', 'April', 'May', 'June', 'July', 'August', 'December'], nl: ['maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'december'], pl: ['marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'grudnia'], bg: ['март', 'април', 'май', 'юни', 'юли', 'август', 'декември'] };
  for (const l of ['tr', 'en', 'nl', 'pl', 'bg']) {
    const { sp, els } = makeSandbox(l, '2026-12-25'), M = MON[l], rows = (H) => [...H.matchAll(/class="jr-w( me)?"><div class="t"><span>(.*?)<\/span><b>([^<]*)<\/b><\/div>(?:<small>(.*?)<\/small>)?/g)].map((q) => ({ me: !!q[1], d: q[3], n: q[4] || '' })), draw = (t, docs, res) => { sp.setState({ entries: [], slips: {}, settings: {}, ui: {}, updated: 1, jaar: { docs: docs || {}, res: res || {} } }); sp.JR.yr = ''; sp.JR.open = false; sp.setToday(t); sp.renderJaar(); return els.jaar.innerHTML; };
    /* belge eklemeden de görünür; kasımdan itibaren biten yıl, yılbaşından sonra geçen yıl */
    for (const [t, y] of [['2026-10-31', 2025], ['2026-11-01', 2026], ['2026-12-25', 2026], ['2027-02-20', 2026], ['2027-10-31', 2026], ['2027-11-02', 2027]]) { const H = draw(t); ok(H.includes(l === 'tr' ? y + ' yılı için' : String(y)) && rows(H).length >= 6, `v192 ${l} ${t}: dates for ${y} are shown without a document`); }
    let R = rows(draw('2026-12-25')); eq(R.map((q) => q.d).join('|'), [`1 ${M[0]} 2027`, `≈ 1 ${M[2]} 2027`, `1 ${M[0]} 2027`, `30 ${M[1]} 2027`, `31 ${M[5]} 2027`, `31 ${M[6]} 2031`, `13 ${M[4]} 2027`].join('|'), `v192 ${l}: dates for 2026`); ok(R[1].n.includes(`1 ${M[2]} 2026`) && R[3].n.includes(`30 ${M[3]}`), `v192 ${l}: the migration return has its own dates`); ok(R.every((q) => !q.me), `v192 ${l}: nothing is marked before the person chooses`);
    R = rows(draw('2027-03-10')); ok(/^✅/.test(R[0].d) && /^≈/.test(R[1].d) && /^✅/.test(R[2].d), `v192 ${l}: in March the migration return is not shown as open`); R = rows(draw('2027-07-02')); ok(R.slice(0, 3).every((q) => /^✅/.test(q.d)) && R.length === 6 && R[3].n && !R[5].n, `v192 ${l}: in July everything is open`); ok(rows(draw('2027-07-14')).pop().n, `v192 ${l}: a missed payment date is said`);
    const D = { a: { y: 2026, lw: 20000, lh: 2000, u: 1 } }; R = rows(draw('2026-12-25', D, { 2026: { m: 'part', a: '2026-03-01', b: '2026-12-31', u: 1 } })); eq(R.map((q) => +q.me).join(''), '0100000', `v192 ${l}: part of the year is marked`); R = rows(draw('2026-12-25', D, { 2026: { m: 'full', u: 1 } })); eq(R.map((q) => +q.me).join(''), '1000000', `v192 ${l}: all year is marked`);
    const old = draw('2026-12-25', { a: { y: 2025, lw: 20000, lh: 2000, u: 1 } }); ok(/<details class="man jr-how"><summary>🗓️[^<]*2026/.test(old) && rows(old).length === 6 + 7, `v192 ${l}: with only an older document the coming year is folded below`); ok(old.includes(`31 ${M[6]} 2026`), `v192 ${l}: the oldest year still open is named`); ok(!/undefined|NaN/.test(old), `v192 ${l}: clean`);
  }
}
// v193: Döküm'de grafik en üstte ve veri girilen ilk haftadan bugüne bütün haftalar; döküm kartı hangi hafta olduğunu yazar
{
  const DAY = (w, n) => { const [y, m, d] = w.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); }, wkN = { tr: 'Hafta', en: 'Week', nl: 'Week', pl: 'Tydzień', bg: 'Седмица' };
  const shifts = (from, n, x) => { const e = []; for (let i = 0; i < n; i++) for (let j = 0; j < 5; j++) e.push(Object.assign({ id: from + i + '_' + j, date: DAY(from, 7 * i + j), type: 'shift', shift: 'morning', start: '08:00', end: '16:30', breakMin: 30, u: 1 }, x || {})); return e; };
  for (const l of ['tr', 'en', 'nl', 'pl', 'bg']) for (const [n, from] of [[1, '2026-12-14'], [5, '2026-11-16'], [21, '2026-07-27'], [60, '2025-10-27']]) {
    const { sp, els } = makeSandbox(l, '2026-12-25'), tag = `v193 ${l} ${n} weeks`; sp.setState({ entries: shifts(from, n), slips: {}, settings: { housingMode: 'company' }, ui: { mode: 'done' }, updated: 1 }); sp.setToday('2026-12-25'); const sel = DAY(from, 7 * (n - 1)); sp.getView().week = sel;
    const draw = () => { sp.renderMonth(); return els.month.innerHTML; }; let C = draw(), W = [...C.matchAll(/data-act="wkSel" data-w="([^"]*)"/g)].map((q) => q[1]); eq(W.length, n, `${tag}: every week since the first entry has a bar`); eq(W[0], from, `${tag}: starts at the first week with data`); ok(W.every((w, i) => !i || w > W[i - 1]), `${tag}: oldest first`);
    const T = C.replace(/<[^>]+>/g, ' '); ok(!/undefined|NaN/.test(T), `${tag}: clean text`); eq((C.match(/<em>20\d\d<\/em>/g) || []).length, n === 60 ? 2 : 0, `${tag}: years are named only when there is more than one`); if (l !== 'tr') ok(!/[ğşıİĞŞ]/.test(T), `${tag}: translated`); ok(!/yukarı|above|hierboven|powyżej|горе/.test(T), `${tag}: the text points down, not up`);
    for (const k of ['div', 'span', 'button', 'small']) eq((C.match(new RegExp('<' + k + '[ >]', 'g')) || []).length, (C.match(new RegExp('</' + k + '>', 'g')) || []).length, `${tag}: <${k}> balanced`);
    for (const w of [from, sel]) { sp.getView().week = w; sp.renderBreak(); const b = /class="sub brk-w">([^<]*)</.exec(els.brk.innerHTML)[1]; ok(b.startsWith(wkN[l] + ' ' + sp.isoWeek(w) + ' · ') && /\d( \S{3,4})?–\d{1,2} \S{3,4}$/.test(b), `${tag}: the breakdown names its week (${b})`); if (l !== 'tr') ok(!/[ğşıİĞŞ]/.test(b), `${tag}: week name translated`); }
    if (n === 5){ /* planlı dahil: bugünün haftası dökümle aynı tutar; yalnız yapılan: plan görünmez */
      sp.getState().entries.push(...shifts('2026-12-21', 1).map((e, i) => (i > 3 ? Object.assign(e, { planned: true }) : e)), ...shifts('2026-12-28', 1, { planned: true })); sp.getView().week = '2026-12-28'; eq([...draw().matchAll(/data-act="wkSel"/g)].length, 6, `${tag}: a planned week is not shown as earned`);
      sp.getState().ui.mode = 'all'; C = draw(); W = [...C.matchAll(/data-act="wkSel" data-w="([^"]*)"/g)].map((q) => q[1]); eq(W.length, 7, `${tag}: with the plan included the shown week has a bar`); eq(W[6], '2026-12-28', `${tag}: in date order`); const bar = /class="c[^"]* on"[^>]*aria-label="[^"]*?€\s?(-?[\d.,]+)/.exec(C)[1], p = sp.weekResult('2026-12-28', 'all').p; eq(bar.replace(/\D/g, ''), String(Math.round((p.payable - sp.parkOf(p)) * 100)), `${tag}: the bar equals the breakdown`); }
  }
}
// v194: ocakta yatan ek ödeme ocağın yılına yazılır; 31 Aralık bordrosu, yarım ayda özel kira, yedekten dönme, jaaropgaaf'ta "(1)" gibi satır numaraları
{
  const J = (o) => JSON.parse(JSON.stringify(o)), DAY = (w, n) => { const [y, m, d] = w.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); }, C = (v) => Math.round(v * 100) / 100, TX = (h) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  const mk = (num, date, k, o = {}) => { const L = { wN: 560 * k, wI: 0, wO: 0, vacPay: 10 * k, vacGeld: 48 * k, advPay: 40 * k, pensComp: 5 * k, housingGross: 60, gross: C(663 * k - 60), paww: 1 * k, azv: 4 * k, stipp: 20 * k, wia: 5 * k, lbT: 50 * k, lbB: 10 * k, whk: 2 * k, extraTravel: 0, driver: 10, housingNet: 60, utilities: 10, insurance: 35.5, extraIns: 0 }; L.netLoon = C(L.gross - 92 * k); L.payable = C(L.netLoon - 60 + 10 - 45.5); Object.keys(L).forEach((q) => { L[q] = C(L[q]); });
    return Object.assign({ source: 'pdf', num, week: 1, date, rate: 14, rateFound: true, payable: L.payable, vacAccH: 4, hours: { norm: 40 * k, irr: 0, over: 0, vac: 0 }, corr: [], other: [], notes: [], parts: [{ num, paid: o.paid === undefined ? L.payable : o.paid, date }], u: 5, lines: L }, o.x || {}); };
  const small = (num, date, f) => { const L = {}; ['wN', 'wI', 'wO', 'vacPay', 'vacGeld', 'advPay', 'pensComp', 'housingGross', 'gross', 'paww', 'azv', 'stipp', 'wia', 'lbT', 'lbB', 'whk', 'extraTravel', 'driver', 'housingNet', 'utilities', 'insurance', 'extraIns', 'netLoon', 'payable'].forEach((q) => { L[q] = 0; }); Object.assign(L, f); return { source: 'pdf', num, week: 1, date, rate: 14, rateFound: true, payable: L.payable, vacAccH: 0, hours: { norm: f.h || 0, irr: 0, over: 0, vac: 0 }, corr: [], other: [], notes: [], parts: [{ num, paid: L.payable, date }], u: 5, lines: L }; };
  const W = '2026-12-21', D1 = '2026-12-30', D2 = '2027-01-08', main = () => mk(10, D1, 1), full = mk(14, D2, 1.2), diff = C(full.payable - main().payable);
  const KIND = {
    'week rewritten in January': { s: [main(), mk(14, D2, 1.2, { paid: diff })], late: { gross: C(full.lines.gross - main().lines.gross), tax: C(60 * 0.2), net: diff, park: 0, fis: C(full.lines.gross - main().lines.gross - 30 * 0.2) } },
    'separate pay slip in January': { s: [main(), small(14, D2, { wN: 100, gross: 100, lbT: 20, lbB: 17, netLoon: 63, payable: 63 })], late: { gross: 100, tax: 37, net: 63, park: 0 } },
    'parking in January': { s: [main(), small(14, D2, { extraTravel: 40, payable: 40 })], late: { gross: 0, tax: 0, net: 0, park: 40, fis: 0 } },
    'correction in December, extra in January': { s: [main(), mk(12, '2026-12-31', 1.1, { paid: 1 }), small(14, D2, { extraTravel: 40, payable: 40 })], base: mk(12, '2026-12-31', 1.1), late: { gross: 0, tax: 0, net: 0, park: 40 } }
  };
  const perms = (a) => a.length < 2 ? [a] : a.flatMap((x, i) => perms(a.filter((_, j) => j !== i)).map((q) => [x, ...q]));
  for (const [nm, K] of Object.entries(KIND)) for (const l of ['tr', 'en', 'nl', 'pl', 'bg']) for (const [pi, seq] of perms(K.s).entries()) {
    const { sp, els } = makeSandbox(l, '2027-01-20'), tag = `v194 ${nm} ${l} order ${pi}`, slips = {}; for (let i = 1; i < 4; i++) slips[DAY(W, -7 * i)] = mk(10 - i, DAY(D1, -7 * i), 1);
    let m = null; seq.forEach((x) => { m = sp.mergeSlip(m, J(x)); }); slips[W] = m; const set = (st) => { sp.setState({ entries: [], slips: st, settings: { housingMode: 'company' }, ui: {}, updated: 1 }); sp.setToday('2027-01-20'); }; set(slips);
    const all = sp.allWeekListX(), base = K.base || main(), Y = (y) => sp.sgData(y, sp.yrWeeks(y, all), all), a = Y('2026'), b = Y('2027'), T = K.late, wk = all.find((r) => r.w === W).p;
    near(b.y.gross, T.gross, 0.011, `${tag}: gross counts in the year it was paid`); near(b.y.tax, T.tax, 0.011, `${tag}: tax too`); near(b.y.net, T.net, 0.011, `${tag}: net too`); near(b.y.park, T.park, 0.011, `${tag}: parking too`);
    near(a.y.gross, 3 * main().lines.gross + base.lines.gross, 0.011, `${tag}: December keeps its own gross`); near(a.y.net, 3 * main().payable + base.payable, 0.011, `${tag}: December keeps its own net`);
    near(a.y.net + a.y.park + b.y.net + b.y.park, 3 * main().payable + wk.payable, 0.011, `${tag}: nothing is lost or doubled`); near(wk.payable, base.payable + T.net + T.park, 0.011, `${tag}: the week itself still shows everything`);
    for (const [y, D] of [['2026', a], ['2027', b]]) { for (const o of [D.y, ...D.m.map((q) => q.o), ...D.w.map((q) => q.o)]) near(sp.sgIn(o) - sp.sgOut(o), o.net, 0.006, `${tag} ${y}: earned minus costs is net`); ['gross', 'tax', 'net', 'park'].forEach((k) => { near(D.m.reduce((c, q) => c + q.o[k], 0), D.y[k], 0.011, `${tag} ${y}: months add up (${k})`); near(D.w.reduce((c, q) => c + q.o[k], 0), D.y[k], 0.011, `${tag} ${y}: weeks add up (${k})`); }); ok(D.m.every((q) => String(q.y) === y), `${tag} ${y}: no month of another year`); }
    eq([a.y.n, a.y.slips, b.y.n, b.y.slips].join(), '4,4,0,0', `${tag}: the extra payment is not a week`); eq(b.m.map((q) => q.k).join(), '202700', `${tag}: it is in January`);
    if (T.fis !== undefined) { near(sp.jaarMine('2027').lw, T.fis, 0.011, `${tag}: jaaropgaaf 2027`); near(sp.jaarMine('2026').lw, 4 * (main().lines.gross - 30), 0.011, `${tag}: jaaropgaaf 2026`); }
    if (l === 'tr') { sp.getState().settings = Object.assign(sp.getState().settings, { housingMode: 'none', homeRent: 700, insMode: 'self', insMonthly: 150 }); for (const y of ['2026', '2027']) { sp.getView().yrSel = y; sp.SG.v = 'y'; sp.renderYear(); const D = sp.sgData(y, sp.yrWeeks(y), sp.allWeekListX()), box = /netbox">[\s\S]*?class="v num">([^<]*)/.exec(els.year.innerHTML)[1]; eq(box.replace(/[^\d-]/g, ''), D.y.net.toFixed(2).replace('.', ''), `${tag} ${y}: own rent, the green box equals the summary`); near(D.m.reduce((c, q) => c + q.o.n, 0), D.y.n, 0, `${tag} ${y}: weeks`); if (y === '2027') near(D.y.net, T.net, 0.011, `${tag}: no rent is taken from an extra payment`); } sp.getState().settings = { housingMode: 'company' }; }
    /* ekran: beş dil, iki yıl, üç görünüm */
    for (const y of ['2026', '2027']) for (const v of ['y', 'm', 'w']) { sp.getView().yrSel = y; sp.SG.v = v; sp.SG.all = true; sp.SG.open = v === 'w' ? 'w' + W + (y === '2027' ? 'x' : '') : v + (y === '2027' ? '202700' : '202611'); sp.renderYear(); const H = els.year.innerHTML, t = TX(H); ok(!/undefined|NaN|null|Infinity|\[object/.test(t), `${tag} ${y} ${v}: clean text`); if (l !== 'tr') ok(!/[ğşıİĞŞ]/.test(t), `${tag} ${y} ${v}: translated`); if (y === '2027') { ok(!/\b0 (hafta|week|weken|tyg|седмици)/.test(t), `${tag} ${v}: no "0 weeks"`); ok(/ek ödeme|extra payment|nabetaling|dopłata|доплащане/i.test(t), `${tag} ${v}: named as an extra payment`); } else if (v === 'w') ok(t.includes('2027') && /8 (Oca|Jan|jan|sty|яну)/.test(t), `${tag}: the week says where the rest went`); }
    sp.getView().yrSel = ''; sp.renderYear(); ok(els.year.innerHTML.includes('2026 '), `${tag}: a year with only an extra payment does not open first`);
    /* eşitleme ve ikinci yükleme değiştirmez */
    const st = J(sp.getState()), z = sp.normalize(sp.mergeStates(J(st), J(st))); eq(JSON.stringify(z.slips[W]), JSON.stringify(st.slips[W]), `${tag}: sync changes nothing`); let m2 = J(m); K.s.forEach((x) => { m2 = sp.mergeSlip(m2, J(x)); }); near(m2.payable, m.payable, 0.011, `${tag}: uploading again changes nothing`); near(m2.pre.payable, m.pre.payable, 0.011, `${tag}: nor the December part`); ok(!m.pre.pre && !m.pre.notes, `${tag}: small copy`);
    /* eski sürümde birleşmiş kayıt: ek bordronun günü numarasından bulunur */
    if (nm === 'parking in January' || nm === 'separate pay slip in January') { const old = J(slips); delete old[W].pre; set(old); const al = sp.allWeekListX(), q = sp.sgData('2027', sp.yrWeeks('2027', al), al); near(q.y.gross, T.gross, 0.011, `${tag}: also for weeks merged before this version`); near(q.y.park, T.park, 0.011, `${tag}: also their parking`); }
  }
  { /* aynı yılda yatan ek bordro eskisi gibi; bordronun kendi yıl toplamı iki kez sayılmaz */
    const { sp } = makeSandbox('tr', '2026-12-25'), m = sp.mergeSlip(mk(10, '2026-10-14', 1), small(14, '2026-10-29', { extraTravel: 40, payable: 40 })); ok(!m.pre && !sp.slipLate(m), 'v194: an extra payment in the same year stays with its week');
    const Z = makeSandbox('tr', '2027-01-20'), w = Z.sp.mergeSlip(main(), small(14, D2, { wN: 100, gross: 100, lbT: 20, lbB: 17, netLoon: 63, payable: 63 })), y27 = { asOf: '2026-12-28', y: '2027', at: D2, num: 14, gross: 100, tax: 37, ins: 0, vacBal: 0 }, y26 = { asOf: W, y: '2026', at: D1, num: 10, gross: main().lines.gross, tax: 60, ins: 0, vacBal: 0 }; Z.sp.setState({ entries: [], slips: { [W]: w }, settings: {}, ui: {}, updated: 1, ytd: y27, ytdByYear: { 2026: y26, 2027: y27 } }); Z.sp.setToday('2027-01-20');
    for (const [y, g] of [['2027', '100,00'], ['2026', '603,00']]) { Z.sp.getView().yrSel = y; Z.sp.renderYear(); const z = TX(Z.els.year.innerHTML.slice(Z.els.year.innerHTML.indexOf('zorg-box'))); eq((z.match(new RegExp('€' + g, 'g')) || []).length, 2, `v194: Zorgtoeslag ${y} counts it once`); ok(!/henüz yüklenmemiş/.test(Z.els.year.innerHTML), `v194: ${y} totals match the payslip`); } }
  { /* 31 Aralık'ta erken yatan bordro eski yılın aralığında; olağan haftanın ayı perşembeye göre kalır (bordro tarihi çarşamba olsa da) */
    const { sp } = makeSandbox('tr', '2026-01-10'); sp.setState({ entries: [], slips: { '2025-12-15': mk(5, '2025-12-24', 1), '2025-12-22': mk(6, '2025-12-31', 1), '2025-04-21': mk(1, '2025-04-30', 1), '2025-09-15': mk(2, '2025-09-24', 1), '2025-07-21': mk(3, '2025-07-30', 1) }, settings: {}, ui: {}, updated: 1 }); sp.setToday('2026-01-10'); const al = sp.allWeekListX(); eq(sp.sgData('2025', sp.yrWeeks('2025', al), al).m.map((q) => q.k + ':' + q.o.n).join(), '202511:2,202508:1,202506:1,202504:1', 'v194: a payslip of 31 December stays in December, other weeks keep their pay Thursday'); }
  { /* özel kira: yarım ayda girilen hafta kadar; tam ayda bir tam kira */
    const { sp } = makeSandbox('tr', '2026-12-25'), S = {}; S['2026-11-16'] = mk(1, '2026-11-25', 1); for (let i = 0; i < 5; i++) S[DAY('2026-11-23', 7 * i)] = mk(2 + i, DAY('2026-11-23', 7 * i + 9), 1); sp.setState({ entries: [], slips: S, settings: { housingMode: 'none', homeRent: 950, homeDeductMode: 'monthly' }, ui: {}, updated: 1 }); sp.setToday('2026-12-25'); const al = sp.allWeekListX(), D = sp.sgData('2026', sp.yrWeeks('2026', al), al), n0 = al[0].p.payable; near(D.m[1].o.net, n0 - 950 / 4, 0.011, 'v194: one week of a past month pays one week of rent'); near(D.m[0].o.net, 5 * n0 - 950, 0.011, 'v194: a full month pays the whole rent'); ok(Math.abs(D.m[0].o.net + D.m[1].o.net - D.y.net) < 150, 'v194: months and year no longer contradict each other'); }
  { /* yedeğe dönüş, silme kaydı bulutta dururken de kalıcıdır */
    const T0 = Date.parse('2026-12-20T10:00:00Z'), B0 = { entries: [{ id: 'a', date: '2026-12-08', type: 'shift', start: '08:00', end: '16:30', breakMin: 30, u: 100 }], slips: { '2026-12-07': mk(5, '2026-12-16', 1) }, settings: {}, ui: {}, updated: 200, setU: 100, jaar: { docs: { '2025-x': { y: 2025, emp: 'X', lw: 20000, lh: 2000, u: 100 } }, res: { 2025: { m: 'full', u: 100 } } } }, cloud = { entries: [], slips: {}, settings: {}, ui: {}, updated: T0, setU: T0, del: { a: T0, 'slip:2026-12-07': T0, 'jaar:2025-x': T0 }, jaar: { docs: { '2024-y': { y: 2024, emp: 'Y', lw: 9000, lh: 900, u: T0 } }, res: {} } };
    for (const way of ['bkApplyFile', 'bkRestoreObj']) for (const flip of [0, 1]) { const { sp } = makeSandbox('tr', '2026-12-25'); sp.setState(J(cloud)); sp[way](J(B0)); const A = J(sp.getState()), q = sp.normalize(flip ? sp.mergeStates(J(cloud), A) : sp.mergeStates(A, J(cloud))); eq([q.entries.length, Object.keys(q.slips).join(), Object.keys(q.jaar.docs).join(), (q.jaar.res[2025] || {}).m].join('|'), '1|2026-12-07|2025-x|full', `v194: a restored backup survives sync (${way} ${flip})`); } }
  { const { sp } = makeSandbox('tr', '2027-02-10'), H = (a, b, c) => ['Jaaropgaaf 2026', 'Voorbeeld Uitzend B.V.', a, b, c]; for (const x of [H('Loon voor de loonbelasting/volksverzekeringen (1) € 28.450,00', 'Ingehouden loonbelasting/premie volksverzekeringen (2) € 3.210,00', 'Verrekende arbeidskorting (3) € 4.100,00'), H('Fiscaal loon [1] 28.450,00', 'Ingehouden loonheffing [2] 3.210,00', 'Arbeidskorting [12b] 4.100,00'), H('1) Fiscaal loon 1) 28450', '2) Ingehouden loonheffing 2) 3210', '3) Arbeidskorting 3) 4100'), H('Fiscaal loon (kolom 14) 28.450', 'Ingehouden loonheffing (kolom 15) 3.210', 'Arbeidskorting (kolom 18) 4.100')]) { const o = sp.jaarParse(x); eq([o.y, o.lw, o.lh, o.ak].join(), '2026,28450,3210,4100', `v194: line numbers are not amounts (${x[2].slice(0, 40)})`); } }
}
if (failures > 0) {
  console.error(`\n[ADVERSARIAL AUDIT FAILED] ${failures} failure(s) out of ${checks} assertions.`);
  process.exit(1);
} else {
  console.log(`\n[OK] ShiftPay General Adversarial Audit PASSED: ${checks} assertions across 7 suites (0 failures).`);
}
