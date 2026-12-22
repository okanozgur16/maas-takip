'use strict';
/**
 * ShiftPay — ikinci, bağımsız hesap motoru (yalnız DENETİM içindir; uygulamaya yüklenmez, kimsenin tahminini değiştirmez).
 *
 * index.html'den kod almaz; aynı bordro kurallarını başka bir yöntemle hesaplar:
 *   • para: kayan noktalı sayı yerine BigInt kesirler, her bordro satırı kuruşa bir kez yuvarlanır
 *   • vardiya: dakika dakika saymak yerine zaman aralıklarının kesişimi
 *   • haftalık fazla mesai: sondan geri almak yerine haftayı baştan doldurup sınırı aşanı ayırmak
 *   • vergi: nokta arası değer bulmak yerine dilim dilim marjinal oranların toplamı
 * İki motor kuruşu kuruşuna tutmuyorsa ikisinden birinde hata vardır.
 */

/* ---------- Kesir ---------- */
const gcd = (a, b) => { a = a < 0n ? -a : a; while (b) [a, b] = [b, a % b]; return a || 1n; };
class Q {
  constructor(n, d = 1n) { if (d < 0n) { n = -n; d = -d; } const g = gcd(n, d); this.n = n / g; this.d = d / g; }
  static of(v) {
    if (v instanceof Q) return v;
    let s = Number.isInteger(v) ? String(v) : (+v || 0).toFixed(12);
    const neg = s[0] === '-'; if (neg) s = s.slice(1);
    const [i, f = ''] = s.split('.');
    const n = BigInt(i + f), d = 10n ** BigInt(f.length);
    return new Q(neg ? -n : n, d);
  }
  add(o) { o = Q.of(o); return new Q(this.n * o.d + o.n * this.d, this.d * o.d); }
  sub(o) { o = Q.of(o); return new Q(this.n * o.d - o.n * this.d, this.d * o.d); }
  mul(o) { o = Q.of(o); return new Q(this.n * o.n, this.d * o.d); }
  div(o) { o = Q.of(o); return new Q(this.n * o.d, this.d * o.n); }
  lt(o) { return this.sub(o).n < 0n; }
  pos() { return this.n > 0n ? this : Q0; }
  min(o) { o = Q.of(o); return this.lt(o) ? this : o; }
  cent() { /* kuruşa, yarım yukarı */ const t = this.n * 200n + this.d, dd = this.d * 2n; let q = t / dd; if (t < 0n && t % dd !== 0n) q -= 1n; return new Q(q, 100n); }
  num() { return Number(this.n * 1000000000n / this.d) / 1e9; }
}
const Q0 = new Q(0n);
const sum = (...a) => a.reduce((s, x) => s.add(x), Q0);

/* ---------- Vardiya → dakika kovaları (%100 / %150 / %185) ---------- */
const mins = t => { const [h, m] = String(t).split(':'); return +h * 60 + (+m || 0); };
const isSunday = iso => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)).getUTCDay() === 0; };
function shiftBuckets(e, K) {
  if (e.type === 'manual') return [(+e.h100 || 0) * 60, (+e.h150 || 0) * 60, (+e.h185 || 0) * 60];
  if (e.type !== 'shift') return [0, 0, 0];
  const from = mins(e.start); let to = mins(e.end); if (to <= from) to += 1440;
  const night = e.shift === 'late' ? Math.max(0, to - Math.max(from, mins(K.cutoff))) : 0, day = to - from - night;
  const b = isSunday(e.date) ? [0, day, night] : [day, night, 0];
  let rest = (e.breakMin === undefined || e.breakMin === null || e.breakMin === '') ? +K.breakMin : +e.breakMin;
  return b.map(v => { const x = Math.min(v, rest); rest -= x; return v - x; });
}
function weekHours(list, K) {
  const cap = (+K.otWeekH || 0) > 0 ? +K.otWeekH * 60 : Infinity;
  const rows = list.map((e, i) => ({ e, i, b: shiftBuckets(e, K), k: (e.date || '') + ' ' + (e.start || '99:99') }))
    .sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : b.i - a.i));
  const out = [0, 0, 0]; let used = 0;
  for (const r of rows) r.b.forEach((v, c) => { const fit = Math.min(v, Math.max(0, cap - used)); out[c] += fit; out[2] += v - fit; used += v; });
  const vac = list.reduce((s, e) => s + (e.type === 'vacation' ? (+e.hours || 0) * 60 : 0), 0);
  const drv = list.reduce((s, e) => s + (e.type === 'shift' && e.driver ? 1 : e.type === 'manual' ? +e.driverDays || 0 : 0), 0);
  return { n: out[0], i: out[1], o: out[2], vac, drv, any: out[0] + out[1] + out[2] + vac > 0 };
}

/* ---------- Haftalık vergi ---------- */
const CURVE = [[0, 0], [416.61, 25.58], [498.95, 29.88], [545.85, 45.69], [558.5, 49.88], [578.05, 56.83], [592.47, 62.44], [604.61, 67.29], [630.97, 77.35], [663.6, 90.23], [703.09, 105.52], [706.04, 106.31]];
const ABOVE = [[706.04, 0.3871], [747.75, 0.4051]];
const YEAR = {
  2026: { br: [[0, 0.3575], [38883, 0.3756], [78426, 0.495]], ahk: 3115, ahkFrom: 29736, ahkOff: 0.06398, ak: [[0, 0.08324], [11965, 0.31009], [25845, 0.0195]], akTop: 45592, akMax: 5685 },
  2027: { br: [[0, 0.3584], [39337, 0.3802], [80819, 0.495]], ahk: 3164, ahkFrom: 30910, ahkOff: 0.0634, ak: [[0, 0.08273], [12438, 0.30297], [26865, 0.01869]], akTop: 47784, akMax: 5791 }
};
const marginal = (x, steps, end) => steps.reduce((s, [from, rate], i) => {
  const to = i + 1 < steps.length ? Q.of(steps[i + 1][0]) : (end === undefined ? x : Q.of(end));
  return s.add(x.min(to).sub(from).pos().mul(rate));
}, Q0);
function yearTax(week, Y) {
  const A = week.mul(56.16), t = marginal(A, Y.br);
  const ahk = Q.of(Y.ahk).sub(A.sub(Y.ahkFrom).pos().mul(Y.ahkOff)).pos();
  const ak = Q.of(Y.akTop).lt(A) ? Q.of(Y.akMax).sub(A.sub(Y.akTop).mul(0.0651)).pos() : marginal(A, Y.ak, Y.akTop);
  return t.sub(ahk).sub(ak).pos().div(56.16);
}
function weekTax(base, payYear) {
  if (!Q0.lt(base)) return Q0;
  let t = Q0;
  for (let i = 1; i < CURVE.length; i++) {
    const [x0, y0] = CURVE[i - 1], [x1, y1] = CURVE[i];
    t = t.add(base.min(x1).sub(x0).pos().mul(Q.of(y1).sub(y0).div(Q.of(x1).sub(x0))));
  }
  t = t.add(marginal(base, ABOVE));
  let cap = 0.3575;
  if (payYear >= 2027) { const d = yearTax(base, YEAR[2027]).sub(yearTax(base, YEAR[2026])); t = t.add(d.lt(-8) ? -8 : Q.of(8).lt(d) ? 8 : d); cap = 0.3584; }
  return t.pos().min(base.mul(cap)).cent();
}

/* ---------- Bordro ---------- */
/** h: weekHours() sonucu; K: kişinin koşulları (uygulamadaki ayar adlarıyla); opt.noAutoVac: tatil saati bordrodan geliyorsa */
function payslip(h, K, opt) {
  const o = opt || {}, H = m => Q.of(m).div(60), N = H(h.n), I = H(h.i), O = H(h.o), rate = Q.of(K.rate), all = N.add(I).add(O), base = N.add(I);
  const c = q => q.cent();
  const wN = c(N.mul(rate).mul(K.mNormal)), wI = c(I.mul(rate).mul(K.mIrr)), wO = c(O.mul(rate).mul(K.mOver));
  const vacPay = c(H(h.vac).add(o.noAutoVac ? 0 : all.mul(+K.vacPayPct || 0)).mul(rate));
  const adv = c((K.advMode === 'cap45' ? all.min(45) : base).mul(K.adv));
  const work = sum(wN, wI, wO), vacGeld = c(sum(work, vacPay, adv).mul(K.vacPct));
  const basic = c(base.mul(rate)), pens = basic.sub(K.franchise).pos().cent(), pensComp = c(pens.mul(K.pensComp));
  const before = sum(work, vacPay, vacGeld, adv, pensComp);
  /* ET-regeling: kiranın brütten değişen kısmı, tatil ödemesi + düzensizlik zammı + fazla mesai zammıyla sınırlı */
  const etT = vacPay.add(Q.of(K.mIrr).sub(1).mul(rate).mul(I)), etO = Q.of(K.mOver).sub(1).mul(rate).mul(O).mul(Q.of(1).sub(0.0912));
  const swap = h.any ? c(Q.of(K.housingGross).min(etT.add(etO))) : Q0, swapB = swap.sub(etT).pos();
  const gross = before.sub(swap).cent();
  const paww = c(gross.pos().mul(K.paww)), azv = c(basic.mul(K.azv)), stipp = c(pens.mul(K.stipp));
  const W = gross.sub(paww).sub(azv).sub(stipp).div(Q.of(1).add(K.wia)).cent().pos(), wia = c(W.mul(K.wia));
  const bRaw = wO.add(adv).sub(swapB), prem = sum(paww, azv, stipp, wia);
  const special = bRaw.sub(Q0.lt(gross) ? prem.mul(bRaw).div(gross) : 0).cent().pos(), table = W.sub(special).cent().pos();
  const lbT = weekTax(table, +K.taxYear || 0), lbB = c(special.mul(K.bTaxRate)), whk = c(W.mul(K.whk));
  const net = sum(W).sub(lbT).sub(lbB).sub(whk);
  const f = v => (h.any ? c(Q.of(+v || 0)) : Q0);
  const housingNet = h.any ? c(Q.of(K.housingTotal).sub(swap)) : Q0, driver = h.any ? c(Q.of(h.drv).mul(K.driverDay)) : Q0;
  const utilities = f(K.utilities), insurance = f(K.insurance), extraIns = f(K.extraIns), inn = f(K.customIn), out = f(K.customOut);
  const payable = net.sub(housingNet).add(driver).sub(utilities).sub(insurance).sub(extraIns).add(inn).sub(out);
  const r = { wN, wI, wO, vacPay, vacGeld, advPay: adv, pensComp, housingGross: swap, gross, paww, azv, stipp, wia, lbT, lbB, whk, netLoon: net, housingNet, driver, utilities, insurance, extraIns, customIn: inn, customOut: out, payable };
  Object.keys(r).forEach(k => { r[k] = r[k].num(); });
  r.hours = { norm: h.n / 60, irr: h.i / 60, over: h.o / 60, vac: h.vac / 60 };
  return r;
}
module.exports = { Q, shiftBuckets, weekHours, weekTax, payslip };
