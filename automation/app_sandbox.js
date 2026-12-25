'use strict';
/** Ortak test ortamı: index.html'deki gerçek kodu sahte bir sayfada çalıştırır (adversarial_audit.js ve simulate_users.js kullanır). */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

/* ---------- Lightweight DOM Shim for Full Card Rendering ---------- */
function makeSandbox(initLang, initDateIso, htmlText) {
  const html = htmlText || fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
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
  scriptRx.lastIndex = Math.max(0, html.indexOf('<body>')); /* v163: head'deki görünüm betiği motor değildir */
  while ((m = scriptRx.exec(html))) scripts.push(m[1]);
  if (scripts.length < 2) throw new Error('Expected at least 2 inline scripts in index.html');

  // Instrument the main app IIFE to export internal functions for adversarial white-box + DOM testing
  const hook = `
  window.__SP__ = { gapWhy: gapWhy, yrWeeks: typeof yrWeeks === 'undefined' ? undefined : yrWeeks, wkSplit: typeof wkSplit === 'undefined' ? undefined : wkSplit, slipLate: typeof slipLate === 'undefined' ? undefined : slipLate, jaarNums: typeof jaarNums === 'undefined' ? undefined : jaarNums, bkApplyFile: function(nw){ BK_PEND = { nw: normalize(nw) }; bkApplyPending('replace'); }, bkRestoreObj: typeof bkRestore === 'undefined' ? undefined : function(o){ bkCache = [{ d: today, json: JSON.stringify(o) }]; bkAsk = 0; bkRestore(0); },  sgData: typeof sgData === 'undefined' ? undefined : sgData, sgIn: typeof sgIn === 'undefined' ? undefined : sgIn, sgOut: typeof sgOut === 'undefined' ? undefined : sgOut, sgAct: typeof sgAct === 'undefined' ? undefined : sgAct, SG: typeof SG === 'undefined' ? undefined : SG, payYrOf: typeof payYrOf === 'undefined' ? undefined : payYrOf, allWeekListX: typeof allWeekList === 'undefined' ? undefined : allWeekList, wipeCardHTML: typeof wipeCardHTML === 'undefined' ? undefined : wipeCardHTML, drvDayPer: typeof drvDayPer === 'undefined' ? undefined : drvDayPer, drvRefit: typeof drvRefit === 'undefined' ? undefined : drvRefit, drvStamp: typeof drvStamp === 'undefined' ? undefined : drvStamp, slipFullKeysX: typeof slipFullKeys === 'undefined' ? undefined : slipFullKeys, vacUse: typeof vacUse === 'undefined' ? undefined : vacUse, vacYearHTML: typeof vacYearHTML === 'undefined' ? undefined : vacYearHTML, jaarIs: typeof jaarIs === 'undefined' ? undefined : jaarIs, jaarParse: typeof jaarParse === 'undefined' ? undefined : jaarParse, jaarFromPages: typeof jaarFromPages === 'undefined' ? undefined : jaarFromPages, jaarTax: typeof jaarTax === 'undefined' ? undefined : jaarTax, jaarPut: typeof jaarPut === 'undefined' ? undefined : jaarPut, jaarMine: typeof jaarMine === 'undefined' ? undefined : jaarMine, jaarRefund: typeof jaarRefund === 'undefined' ? undefined : jaarRefund, jaarCmpHTML: typeof jaarCmpHTML === 'undefined' ? undefined : jaarCmpHTML, jaarRefHTML: typeof jaarRefHTML === 'undefined' ? undefined : jaarRefHTML, jaarDatesHTML: typeof jaarDatesHTML === 'undefined' ? undefined : jaarDatesHTML, renderJaar: typeof renderJaar === 'undefined' ? undefined : renderJaar, jaarNum: typeof jaarNum === 'undefined' ? undefined : jaarNum, JR: typeof JR === 'undefined' ? undefined : JR,
    mergeSlip: mergeSlip, mergeStates: mergeStates, healSlipAddOn: healSlipAddOn, ugOnceDue: ugOnceDue, ugItemWeeklyAt: ugItemWeeklyAt, slipDiagnose: slipDiagnose, renderNyNote: renderNyNote, tourSteps: tourSteps, tourBtnHTML: tourBtnHTML, parseSlipPages: parseSlipPages, splitSlipPages: splitSlipPages, holNoticeHTML: holNoticeHTML, holsIn: holsIn, holSplit: holSplit, oneOffLb: oneOffLb, slipRates: slipRates, SETw: SET, healSlipDriver: healSlipDriver, drvFromSlip: drvFromSlip, holGross: holGross, gapWhyF: gapWhy, gapWhyH: gapWhyHTML,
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
    autoFromSlips: autoFromSlips, applySlip: applySlip, slipSig: slipSig, gapWhyHTML: gapWhyHTML, slipSettle: slipSettle, drvFromSlip: drvFromSlip, parseSlipPages: parseSlipPages, splitSlipPages: splitSlipPages,
    rateAskInfo: rateAskInfo, holUpcoming: holUpcoming, nlHolidays: nlHolidays,
    ugDurTxt: ugDurTxt, ugRunTrack: ugRunTrack, ugSimulate: ugSimulate, ugAvgPayInfo: ugAvgPayInfo,
    userGoalObj: userGoalObj, ugDeadlineCalc: ugDeadlineCalc,
    tx: tx, L: L, pct: pct,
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

module.exports = { makeSandbox };
