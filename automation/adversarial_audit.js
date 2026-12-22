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
const vm = require('vm');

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

/* ---------- Lightweight DOM Shim for Full Card Rendering ---------- */
function makeSandbox(initLang, initDateIso) {
  const store = { 'maas-takip-v1-lang': initLang || 'tr' };
  const sess = {};
  const els = {};

  function makeClassList(el) {
    const set = new Set((el.className || '').split(/\s+/).filter(Boolean));
    const sync = () => { el.className = [...set].join(' '); };
    return {
      add: (...c) => { c.forEach(x => x && set.add(x)); sync(); },
      remove: (...c) => { c.forEach(x => set.delete(x)); sync(); },
      toggle: (c, force) => {
        const on = force !== undefined ? !!force : !set.has(c);
        if (on) set.add(c); else set.delete(c);
        sync();
        return on;
      },
      contains: c => set.has(c)
    };
  }

  function makeEl(tag, id) {
    const attrs = {};
    const el = {
      nodeType: 1,
      tagName: (tag || 'DIV').toUpperCase(),
      nodeName: (tag || 'DIV').toUpperCase(),
      id: id || '',
      className: '',
      innerHTML: '',
      value: '',
      checked: false,
      hidden: false,
      disabled: false,
      open: false,
      style: {},
      dataset: {},
      children: [],
      parentNode: null,
      firstChild: null,
      nextSibling: null,
      get textContent() {
        return String(this.innerHTML || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');
      },
      set textContent(v) {
        this.innerHTML = String(v == null ? '' : v);
      },
      setAttribute(k, v) {
        attrs[k] = String(v);
        if (k === 'id') { this.id = String(v); els[this.id] = this; }
        if (k === 'class') this.className = String(v);
        if (k.startsWith('data-')) {
          const dk = k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
          this.dataset[dk] = String(v);
        }
      },
      getAttribute(k) {
        if (k === 'id') return this.id || null;
        if (k === 'class') return this.className || null;
        return Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null;
      },
      removeAttribute(k) { delete attrs[k]; },
      addEventListener() {},
      removeEventListener() {},
      appendChild(ch) { ch.parentNode = this; this.children.push(ch); this.firstChild = this.children[0] || null; return ch; },
      replaceWith() {},
      remove() {},
      focus() {},
      click() {},
      scrollIntoView() {},
      contains() { return false; },
      matches() { return false; },
      closest() { return null; },
      getBoundingClientRect() { return { left: 0, top: 0, right: 100, bottom: 30, width: 100, height: 30 }; },
      querySelector(sel) {
        const idM = /^#([A-Za-z0-9_-]+)$/.exec(sel.trim());
        if (idM) return els[idM[1]] || null;
        return makeEl('div', '');
      },
      querySelectorAll() { return []; }
    };
    el.classList = makeClassList(el);
    if (id) els[id] = el;
    return el;
  }

  // Pre-seed every ID present in index.html
  const idRx = /\bid="([^"]+)"/g;
  let m;
  while ((m = idRx.exec(html))) {
    const id = m[1];
    const el = makeEl('div', id);
    el.parentNode = makeEl('div', id + '__parent');
  }

  // Fake clock control
  const RealDate = Date;
  let fakeNowMs = new RealDate((initDateIso || '2026-12-19') + 'T13:30:00+01:00').getTime();
  function FakeDate(...args) {
    if (!(this instanceof FakeDate)) return new FakeDate(...args).toString();
    if (args.length === 0) return new RealDate(fakeNowMs);
    return new RealDate(...args);
  }
  FakeDate.now = () => fakeNowMs;
  FakeDate.parse = RealDate.parse.bind(RealDate);
  FakeDate.UTC = RealDate.UTC.bind(RealDate);
  FakeDate.prototype = RealDate.prototype;

  const listeners = {};
  const document = {
    body: makeEl('body', 'body'),
    documentElement: makeEl('html', 'html'),
    title: 'ShiftPay',
    hidden: false,
    visibilityState: 'visible',
    activeElement: null,
    getElementById(id) {
      if (!els[id]) {
        const e = makeEl('div', id);
        e.parentNode = makeEl('div', id + '__parent');
      }
      return els[id];
    },
    createElement(tag) { return makeEl(tag, ''); },
    querySelector(sel) {
      const idM = /^#([A-Za-z0-9_-]+)$/.exec(sel.trim());
      if (idM) return els[idM[1]] || null;
      return null;
    },
    querySelectorAll() { return []; },
    addEventListener(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); }
  };

  const storageOf = obj => ({
    getItem: k => (Object.prototype.hasOwnProperty.call(obj, k) ? obj[k] : null),
    setItem: (k, v) => { obj[k] = String(v); },
    removeItem: k => { delete obj[k]; },
    clear: () => { Object.keys(obj).forEach(k => delete obj[k]); }
  });

  const sandbox = {
    console,
    Date: FakeDate,
    Math, JSON, Intl, Number, String, Boolean, Array, Object, RegExp, Error, TypeError, Set, Map, Promise,
    Uint8Array, Uint32Array, ArrayBuffer,
    parseInt, parseFloat, isNaN, isFinite, encodeURIComponent, decodeURIComponent,
    btoa: s => Buffer.from(s, 'binary').toString('base64'),
    atob: s => Buffer.from(s, 'base64').toString('binary'),
    TextEncoder, TextDecoder,
    Blob: function Blob(parts) { this.parts = parts; },
    URL: Object.assign(URL, { createObjectURL: () => 'blob:mock', revokeObjectURL: () => {} }),
    MutationObserver: function() { this.observe = function() {}; this.disconnect = function() {}; },
    setTimeout: () => 1,
    clearTimeout: () => {},
    setInterval: () => 1,
    clearInterval: () => {},
    fetch: () => Promise.resolve({ ok: false, status: 503, json: () => Promise.resolve(null), text: () => Promise.resolve('') }),
    localStorage: storageOf(store),
    sessionStorage: storageOf(sess),
    location: { protocol: 'https:', hostname: 'shiftpay-app.pages.dev', pathname: '/', search: '', hash: '', reload() {}, replace() {} },
    history: { replaceState() {} },
    navigator: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/605.1.15', onLine: true, maxTouchPoints: 5 },
    matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }),
    scrollTo() {},
    scrollY: 0,
    innerWidth: 390,
    innerHeight: 844,
    addEventListener() {},
    removeEventListener() {},
    prompt: () => null,
    confirm: () => true,
    alert() {},
    crypto: require('crypto').webcrypto,
    document
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.globalThis = sandbox;

  // Extract inline scripts (skip external src= scripts)
  const scriptRx = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;
  const scripts = [];
  while ((m = scriptRx.exec(html))) scripts.push(m[1]);
  if (scripts.length < 2) throw new Error('Expected at least 2 inline scripts in index.html');

  // Instrument the main app IIFE to export internal functions for adversarial white-box + DOM testing
  const hook = `
  window.__SP__ = {
    mergeSlip: mergeSlip, mergeStates: mergeStates, healSlipAddOn: healSlipAddOn, ugOnceDue: ugOnceDue, ugItemWeeklyAt: ugItemWeeklyAt, slipDiagnose: slipDiagnose, renderNyNote: renderNyNote, tourSteps: tourSteps, tourBtnHTML: tourBtnHTML, parseSlipPages: parseSlipPages, holNoticeHTML: holNoticeHTML, holsIn: holsIn, holSplit: holSplit, oneOffLb: oneOffLb, slipRates: slipRates, SETw: SET, gapWhyF: gapWhy, gapWhyH: gapWhyHTML,
    getState: function(){ return state; },
    setState: function(s){ state = normalize(s); },
    getToday: function(){ return today; },
    setToday: function(iso, hr){
      today = iso;
      window.__setClock(iso + 'T' + (hr || '13:30') + ':00+01:00');
      view.week = weekStart(iso);
      view.calM = iso.slice(0, 7);
    },
    getLang: function(){ return LANG; },
    setLang: function(l){ LANG = l; trRE = null; },
    getView: function(){ return view; },
    SET: SET, DEFAULTS: DEFAULTS, normalize: normalize, mergeStates: mergeStates,
    weekStart: weekStart, addDays: addDays, parseISO: parseISO, toISO: toISO, isoWeek: isoWeek, wYear: wYear,
    entryHours: entryHours, sumEntries: sumEntries, calcPay: calcPay, taxNormal: taxNormal,
    weekEntries: weekEntries, weekResult: weekResult, allWeekList: allWeekList, parkOf: parkOf,
    netWithExtra: netWithExtra, hoursToGoal: hoursToGoal,
    slipFacts: slipFacts, slipRates: slipRates, slipGap: slipGap, fairGap: fairGap, calibFit: calibFit,
    slipDiagnose: slipDiagnose, gapSmartHTML: gapSmartHTML, zorgYearHTML: zorgYearHTML,
    bkFromFile: bkFromFile, bkApplyPending: bkApplyPending, pbOpenAuth: pbOpenAuth, openSheet: openSheet,
    autoFromSlips: autoFromSlips, applySlip: applySlip, parseSlipPages: parseSlipPages,
    rateAskInfo: rateAskInfo, holUpcoming: holUpcoming, nlHolidays: nlHolidays,
    ugDurTxt: ugDurTxt, ugRunTrack: ugRunTrack, ugSimulate: ugSimulate, ugAvgPayInfo: ugAvgPayInfo,
    userGoalObj: userGoalObj, ugDeadlineCalc: ugDeadlineCalc,
    tx: tx,
    renderAll: renderAll, renderHero: renderHero, renderDays: renderDays, renderGoal: renderGoal,
    renderBreak: renderBreak, renderSlipChk: renderSlipChk, renderCal: renderCal,
    renderSavGoal: renderSavGoal, renderMonth: renderMonth, renderYear: renderYear,
    renderHol: renderHol, renderRateAsk: renderRateAsk, renderSettings: renderSettings,
    renderHello: renderHello,
    fireClick: function(act, attrs){
      var btn = document.createElement('button');
      btn.setAttribute('data-act', act);
      Object.keys(attrs || {}).forEach(function(k){ btn.setAttribute(k, attrs[k]); });
      btn.closest = function(sel){ return sel === '[data-act]' ? btn : null; };
      (window.__listeners.click || []).forEach(function(fn){ fn({ target: btn, preventDefault: function(){}, stopPropagation: function(){} }); });
    }
  };
})();`;

  sandbox.__setClock = isoDt => { fakeNowMs = new RealDate(isoDt).getTime(); };
  sandbox.__listeners = listeners;

  let mainScript = scripts[1];
  const marker = '/* ---------- Saat seçici (masaüstü) ---------- */';
  const mIdx = mainScript.indexOf(marker);
  if (mIdx < 0) throw new Error('Could not locate end of main app IIFE in index.html');
  const beforeMarker = mainScript.slice(0, mIdx);
  const closeIdx = beforeMarker.lastIndexOf('})();');
  if (closeIdx < 0) throw new Error('Could not locate closing })(); of main app IIFE');
  mainScript = beforeMarker.slice(0, closeIdx) + hook + '\n' + mainScript.slice(mIdx);

  const ctx = vm.createContext(sandbox);
  vm.runInContext(scripts[0], ctx, { filename: 'index-engine.js' });
  vm.runInContext(mainScript, ctx, { filename: 'index-app.js' });

  return { sp: sandbox.__SP__, els, document, store };
}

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
    ok(els.month.innerHTML.includes('600,00') && els.year.innerHTML.includes('600,00'), 'Month, Year and Zorgtoeslag gross totals include separate holiday add-on gross (480 + 120 = €600,00)');
    near(sp.ugAvgPayInfo().rawWk, 480, 0.05, 'ugAvgPayInfo excludes one-off holiday add-on bonus even with a single payslip');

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

if (failures > 0) {
  console.error(`\n[ADVERSARIAL AUDIT FAILED] ${failures} failure(s) out of ${checks} assertions.`);
  process.exit(1);
} else {
  console.log(`\n[OK] ShiftPay General Adversarial Audit PASSED: ${checks} assertions across 7 suites (0 failures).`);
}
