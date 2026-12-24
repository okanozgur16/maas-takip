/* ShiftPay Bulut Bildirim & Otomasyon Sunucusu (Cloudflare Worker - %0 AI Token, 7/24 Aktif).
   Görevleri:
   1. Vardiya & tatil bitişi bildirimleri (/api/sync, /api/test, /api/off)
   2. Planbition canlı vardiya ve bölüm çekme + onay bekleyen vardiya bildirimi (/api/planbition)
   3. myHolland canlı PDF bordro çekme (/api/myholland-slips, yalnızca OWNER_TOKEN ile)
   3c. Herkese duyuru (/api/ann herkes okur; /api/announce yalnızca OWNER_TOKEN ile)
   3b. Sorun bildirimleri (/api/report herkes; /api/reports ve /api/report-done yalnızca OWNER_TOKEN ile)
   4. Arka plan zamanlayıcı (Cron): vardiya hatırlatmalarını, tatil bitişini ve Planbition değişikliklerini kontrol edip telefona Push bildirim gönderir. */

const VAPID_PUBLIC = 'BNC8z6r6nw5KHuX-BHUvS_UtDme9G0J8InlDAtPo8mq38-Uz0ugRnoEia5FSJ5POcQOuuKW3IBDUl45T-WVCd_Y';
const SUBJECT = 'https://shiftpay-app.pages.dev/';
const PUSH_HOSTS = [/(^|\.)push\.apple\.com$/, /(^|\.)googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/];
const MAX_USERS = 300;
const RL = new Map();
const RLR = new Map(); /* v110: sorun bildirimi için ayrı, daha sıkı sınır (IP başına saatte 6) */
const MAX_REPORTS = 300;
/* v117: açık bildirim en çok 7 gün tutulur (KV yedek süresi 8 gün); çözülünce / silinince / süresi dolunca fotoğraf, bordro rakamları ve teknik bilgi
   hemen silinir, sahibe yalnızca kısa arşiv kaydı (mesaj, ad, konu, tarih, durum) kalır: KV `ra:<id>` */
const REP_TTL = 8 * 86400, REP_KEEP_MS = 7 * 86400000;
async function repArchive(env, id, x, status) {
  if (x) {
    const a = { t: x.t, text: x.text, name: x.name || '', cat: x.cat || '', ver: x.ver || '', imgs: x.imgs || 0, hadCalc: !!(x.calc || x.calcj), status, at: Date.now() };
    await env.KV.put('ra:' + id, JSON.stringify(a), { expirationTtl: 365 * 86400 });
  }
  await env.KV.delete('r:' + id);
  for (let i = 0; i < 6; i++) { try { await env.KV.delete('ri:' + id + ':' + i); } catch (e) {} }
}
async function repSweep(env, nowMs) {
  let cursor, n = 0;
  do {
    const l = await env.KV.list({ prefix: 'r:', cursor });
    for (const k of l.keys) { const x = await env.KV.get(k.name, 'json'); if (x && nowMs - (x.t || 0) > REP_KEEP_MS) { await repArchive(env, k.name.slice(2), x, 'expired'); n++; } }
    cursor = l.list_complete ? null : l.cursor;
  } while (cursor);
  return n;
}
const PB_API = 'https://planbition.herokuapp.com';
const enc = new TextEncoder();

const b64u = {
  dec(s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; const r = atob(s), o = new Uint8Array(r.length); for (let i = 0; i < r.length; i++) o[i] = r.charCodeAt(i); return o; },
  enc(b) { b = new Uint8Array(b); let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
};
const cat = (...a) => { const n = a.reduce((t, x) => t + x.length, 0), o = new Uint8Array(n); let p = 0; for (const x of a) { o.set(x, p); p += x.length; } return o; };

/* ---------- Web Push (RFC 8291 aes128gcm + VAPID) ---------- */
async function hkdf(ikm, salt, info, bits) {
  const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, bits));
}
async function encryptPayload(sub, text) {
  const uaPub = b64u.dec(sub.keys.p256dh), auth = b64u.dec(sub.keys.auth);
  const asKeys = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', asKeys.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const secret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, asKeys.privateKey, 256));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const ikm = await hkdf(secret, auth, cat(enc.encode('WebPush: info\0'), uaPub, asPub), 256);
  const cek = await hkdf(ikm, salt, enc.encode('Content-Encoding: aes128gcm\0'), 128);
  const nonce = await hkdf(ikm, salt, enc.encode('Content-Encoding: nonce\0'), 96);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, cat(enc.encode(text), new Uint8Array([2]))));
  const rs = new Uint8Array([0, 0, 16, 0]);
  return cat(salt, rs, new Uint8Array([65]), asPub, ct);
}
async function vapidHeader(endpoint, env) {
  const pub = b64u.dec(VAPID_PUBLIC);
  const jwk = { kty: 'EC', crv: 'P-256', x: b64u.enc(pub.slice(1, 33)), y: b64u.enc(pub.slice(33, 65)), d: env.VAPID_PRIVATE.trim() };
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const head = b64u.enc(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = b64u.enc(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: SUBJECT })));
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(head + '.' + body)));
  return 'vapid t=' + head + '.' + body + '.' + b64u.enc(sig) + ', k=' + VAPID_PUBLIC;
}
async function sendPush(sub, payload, env) {
  const body = await encryptPayload(sub, JSON.stringify(payload));
  const r = await fetch(sub.endpoint, { method: 'POST', headers: { Authorization: await vapidHeader(sub.endpoint, env), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '7200', Urgency: 'normal' }, body });
  return r.status;
}

/* ---------- Doğrulama ---------- */
const okEndpoint = (e, env) => { try { const u = new URL(e); return u.protocol === 'https:' && (env.ALLOW_ANY === '1' || PUSH_HOSTS.some(r => r.test(u.hostname))); } catch (x) { return false; } };
const okId = id => typeof id === 'string' && /^[A-Za-z0-9_-]{22,64}$/.test(id);
const okTz = tz => { try { new Intl.DateTimeFormat('en', { timeZone: tz }); return typeof tz === 'string' && tz.length < 64; } catch (e) { return false; } };
const rxD = /^\d{4}-\d{2}-\d{2}$/, rxDT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, rxT = /^([01]\d|2[0-3]):[0-5]\d$/;
function cleanSync(b, env) {
  if (!b || !okId(b.id) || !b.sub || !okEndpoint(b.sub.endpoint, env) || !b.sub.keys || typeof b.sub.keys.p256dh !== 'string' || typeof b.sub.keys.auth !== 'string') return null;
  if (b.sub.keys.p256dh.length > 100 || b.sub.keys.auth.length > 40 || b.sub.endpoint.length > 600 || !okTz(b.tz)) return null;
  const days = Array.isArray(b.days) ? [...new Set(b.days.map(Number).filter(n => n >= 0 && n <= 6))] : [1, 2, 3, 4, 5, 6];
  const plan = (Array.isArray(b.plan) ? b.plan : []).slice(0, 8).filter(p => p && rxD.test(p.d)).map(p => ({ d: p.d, s: p.s ? 1 : 0, e: typeof p.e === 'string' && rxDT.test(p.e) ? p.e : null, b: typeof p.b === 'string' && rxDT.test(p.b) ? p.b : null }));
  return { ve: (typeof b.ve === 'string' && rxD.test(b.ve)) ? b.ve : '', sub: { endpoint: b.sub.endpoint, keys: { p256dh: b.sub.keys.p256dh, auth: b.sub.keys.auth } }, tz: b.tz, lang: ['en', 'nl', 'pl', 'bg'].includes(b.lang) ? b.lang : 'tr', days, at: rxT.test(b.at) ? b.at : '07:00', rel: b.rel ? 1 : 0, plan, own: ownerAuth(b, env) ? 1 : 0 };
}

/* ---------- Zaman ---------- */
function localNow(tz, ms) {
  const f = new Intl.DateTimeFormat('sv-SE', { timeZone: tz, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).format(ms).replace(' ', 'T');
  return f.replace(/T24:/, 'T00:');
}
const addMin = (dt, m) => { const t = Date.UTC(+dt.slice(0, 4), +dt.slice(5, 7) - 1, +dt.slice(8, 10), +dt.slice(11, 13), +dt.slice(14, 16)) + m * 60000; return new Date(t).toISOString().slice(0, 16); };
const addDaysISO = (iso, n) => { const p = iso.split('-').map(Number); const d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + n)); return d.toISOString().slice(0, 10); };

/* ---------- Metinler ---------- */
const TXT = {
  tr: { v: () => ['Tatilin bitti', 'Güncel tatil saatlerin ve doğru hesaplamalar için yeni gelecek bordronu ekle.'], a: ['Vardiyanı ayarla', 'Bugün için vardiya girilmemiş. Vardiyanı ayarla ki tahmin doğru çıksın.'], b: (t, m) => ['Vardiyan ' + (m >= 50 ? '1 saat' : m + ' dk') + ' sonra başlıyor', 'Planlanan vardiyan ' + t + ' gibi başlıyor. Saat değiştiyse uygulamada güncelle.'], e: t => ['Bu saatte mi çıktın?', 'Vardiyan ' + t + ' gibi bitiyordu. Gerçek çıkış saatini güncelle, tahmin doğru çıksın.'], t: ['Deneme bildirimi', 'ShiftPay bildirimleri aktif!'] },
  en: { v: () => ['Your holiday is over', 'Add your next payslip for up-to-date holiday hours and accurate figures.'], a: ['Set your shift', 'No shift is set for today. Set it so your estimate stays accurate.'], b: (t, m) => ['Your shift starts in ' + (m >= 50 ? '1 hour' : m + ' min'), 'Your planned shift starts around ' + t + '. If the time changed, update it in the app.'], e: t => ['Did you leave at this time?', 'Your shift was due to end around ' + t + '. Update the real finishing time so your estimate stays accurate.'], t: ['Test notification', 'ShiftPay notifications are working!'] },
  nl: { v: () => ['Je vakantie is voorbij', 'Voeg je volgende loonstrook toe voor actuele vakantie-uren en juiste bedragen.'], a: ['Vul je dienst in', 'Voor vandaag is geen dienst ingevuld. Vul die in, dan blijft je schatting kloppen.'], b: (t, m) => ['Je dienst begint over ' + (m >= 50 ? '1 uur' : m + ' min'), 'Je geplande dienst begint rond ' + t + '. Is de tijd veranderd, pas die dan aan in de app.'], e: t => ['Ben je op deze tijd gestopt?', 'Je dienst eindigde rond ' + t + '. Vul je echte eindtijd in, dan blijft je schatting kloppen.'], t: ['Testmelding', 'Meldingen van ShiftPay werken!'] },
  pl: { v: () => ['Urlop się skończył', 'Dodaj następny pasek, aby mieć aktualne godziny urlopu i dokładne kwoty.'], a: ['Wpisz zmianę', 'Na dziś nie ma wpisanej zmiany. Wpisz ją, żeby szacunek był dokładny.'], b: (t, m) => ['Zmiana zaczyna się za ' + (m >= 50 ? '1 godz.' : m + ' min'), 'Zaplanowana zmiana zaczyna się około ' + t + '. Jeśli godzina się zmieniła, popraw ją w aplikacji.'], e: t => ['Koniec zmiany o tej godzinie?', 'Zmiana miała się skończyć około ' + t + '. Wpisz prawdziwą godzinę końca, żeby szacunek był dokładny.'], t: ['Powiadomienie testowe', 'Powiadomienia ShiftPay działają!'] },
  bg: { v: () => ['Отпускът ти свърши', 'Добави следващия фиш, за да имаш актуални часове отпуск и точни суми.'], a: ['Въведи смяната си', 'За днес няма въведена смяна. Въведи я, за да е точна прогнозата.'], b: (t, m) => ['Смяната започва след ' + (m >= 50 ? '1 час' : m + ' мин'), 'Планираната смяна започва около ' + t + '. Ако часът е променен, поправи го в приложението.'], e: t => ['Това ли беше краят на смяната?', 'Смяната трябваше да свърши около ' + t + '. Въведи истинския краен час, за да е точна прогнозата.'], t: ['Пробно известие', 'Известията на ShiftPay работят!'] }
};

/* ---------- Karar ---------- */
function due(u, nowMs) {
  const now = localNow(u.tz, nowMs), today = now.slice(0, 10), out = [], sent = u.sent || {};
  const seen = u.up ? localNow(u.tz, u.up) : '';
  const t = u.plan.find(p => p.d === today);
  if (t && !t.s && u.days.includes(new Date(today + 'T12:00:00Z').getUTCDay())) {
    const from = today + 'T' + u.at, to = addMin(from, 360);
    if (now >= from && now <= to && !sent['a' + today] && !(seen && seen >= from)) out.push({ k: 'a' + today, kind: 'a' });
  }
  for (const p of u.plan) {
    if (u.rel && p.b) {
      const bf = addMin(p.b, -60);
      if (now >= bf && now < p.b && !sent['b' + p.b]) out.push({ k: 'b' + p.b, kind: 'b', t: p.b.slice(11), m: Math.max(1, Math.round((Date.parse(p.b + ':00Z') - Date.parse(now + ':00Z')) / 60000)) });
    }
    if (!p.e) continue;
    const from = addMin(p.e, u.rel ? 60 : 10), to = addMin(p.e, 240);
    if (now >= from && now <= to && !sent['e' + p.e] && !(seen && seen >= p.e)) out.push({ k: 'e' + p.e, kind: 'e', t: p.e.slice(11) });
  }
  /* v46: tatil bitişinin ertesi günü (veya 1 gün sonrası) seçili saatte tek bildirim */
  if (u.ve && rxD.test(u.ve)) {
    const d1 = addDaysISO(u.ve, 1), d2 = addDaysISO(u.ve, 2);
    if ((today === d1 || today === d2) && now >= today + 'T' + u.at && !sent['v' + u.ve]) out.push({ k: 'v' + u.ve, kind: 'v', t: '' });
  }
  return out;
}

/* ---------- Planbition Bulut Entegrasyonu (%0 Token) ---------- */
function normalizeDept(day) {
  const clean = (v) => { v = (typeof v === 'string') ? v.replace(/\s+/g, ' ').trim() : ''; return v === '-' ? '' : v; };
  const n1 = clean(day && day.ScheduledName1), n2 = clean(day && day.ScheduledName2);
  if (n1 || n2) return [n1, n2].filter(Boolean).join(' · ').slice(0, 40);
  for (const k of ['ScheduledFunctionName', 'FunctionName', 'SkillName', 'TaskName', 'ActivityName', 'ShiftName']) {
    const v = clean(day && day[k]); if (v) return v.slice(0, 40);
  }
  return clean(day && day.CustomerStructureName) || 'Houdbaar';
}

async function fetchPlanbitionSchedule(user, pass, customer, baseWeek) {
  const authRes = await fetch(PB_API + '/soap/auth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sCustomer: customer || 'Carriere', sUsername: user, sPassword: pass, sLanguage: 'en' })
  });
  const auth = await authRes.json();
  if (!auth || auth.AuthenticationSuccessful !== 'true') {
    const err = (auth && auth.MobileUser && auth.MobileUser.MobileException) || 'Planbition girişi başarısız.';
    return { ok: false, err };
  }
  const personGuid = auth.MobileUser.PersonGuid;
  const dbName = auth.DatabaseName;
  const serverUrl = auth.ServerURL;

  let totalConfirm = 0;
  try {
    const cUrl = `${PB_API}/soap/dashboard_confirm_shifts?serverURL=${encodeURIComponent(serverUrl + '?wsdl')}&sDatabase=${encodeURIComponent(dbName)}&lPersonID=${encodeURIComponent(personGuid)}`;
    const cRes = await fetch(cUrl).then(r => r.json());
    totalConfirm = parseInt((cRes && cRes.DashBoard_ConfirmShiftsResult && cRes.DashBoard_ConfirmShiftsResult.TotalConfirm) || '0', 10) || 0;
  } catch (e) {}

  const w1 = rxD.test(baseWeek || '') ? baseWeek : new Date().toISOString().slice(0, 10);
  const w2 = addDaysISO(w1, 7);
  const shifts = [];
  for (const wk of [w1, w2]) {
    try {
      const wUrl = `${PB_API}/soap/schedule_show_week?serverURL=${encodeURIComponent(serverUrl + '?wsdl')}&sDatabase=${encodeURIComponent(dbName)}&lPersonID=${encodeURIComponent(personGuid)}&dtDayOfWeek=${encodeURIComponent(wk)}`;
      const wRes = await fetch(wUrl).then(r => r.json());
      const days = (wRes && wRes.Schedule_ShowWeekResult && wRes.Schedule_ShowWeekResult.ScheduleDay) || [];
      for (const day of (Array.isArray(days) ? days : [days])) {
        if (!day || !day.ScheduledDate) continue;
        const dDate = String(day.ScheduledDate).split('T')[0];
        const sTime = String(day.ScheduledStartTime || '');
        const eTime = String(day.ScheduledEndTime || '');
        if (sTime && eTime && !sTime.includes('0001-01-01')) {
          const sHm = (sTime.split('T')[1] || '').slice(0, 5);
          const eHm = (eTime.split('T')[1] || '').slice(0, 5);
          if (rxT.test(sHm) && rxT.test(eHm)) {
            shifts.push({
              date: dDate,
              start: sHm,
              end: eHm,
              dept: normalizeDept(day),
              confirmed: day.IsConfirmed === 'true'
            });
          }
        }
      }
    } catch (e) {}
  }
  return { ok: true, shifts, totalConfirm, weeks: [w1, w2] };
}

/* ---------- Giriş noktaları ---------- */
const isAllowedOrigin = (origin, env) => {
  if (!origin) return true;
  if (env.ALLOWED_ORIGIN && origin === env.ALLOWED_ORIGIN) return true;
  return /^https:\/\/(okanozgur16\.github\.io|([a-z0-9-]+\.)?shiftpay(-app)?\.pages\.dev)$/i.test(origin);
};
const cors = (env, req) => {
  const origin = req && req.headers ? req.headers.get('Origin') : '';
  const allow = isAllowedOrigin(origin, env) ? (origin || 'https://shiftpay-app.pages.dev') : 'https://shiftpay-app.pages.dev';
  return { 'Access-Control-Allow-Origin': allow, 'Access-Control-Allow-Methods': 'POST, GET, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Vary': 'Origin' };
};
const json = (o, s, env, req) => new Response(JSON.stringify(o), { status: s || 200, headers: Object.assign({ 'Content-Type': 'application/json' }, cors(env, req)) });

/* Sahip yetkisi: SADECE gizli Cloudflare secret'i env.OWNER_TOKEN ile (sabit zamanlı karşılaştırma). Repoda hiçbir yetki değeri yoktur. */
const ownerAuth = (b, env) => {
  const t = env.OWNER_TOKEN ? String(env.OWNER_TOKEN) : '';
  const g = (b && typeof b.ownerToken === 'string') ? b.ownerToken : '';
  if (!t || t.length < 16 || g.length !== t.length) return false;
  let d = 0;
  for (let i = 0; i < t.length; i++) d |= t.charCodeAt(i) ^ g.charCodeAt(i);
  return d === 0;
};

async function handle(req, env) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(env, req) });
  const url = new URL(req.url);
  if (req.method !== 'POST') return json({ ok: true, name: 'shiftpay-bildirim-ve-otomasyon' }, 200, env, req);
  const origin = req.headers.get('Origin');
  if (origin && !isAllowedOrigin(origin, env)) return json({ ok: false }, 403, env, req);
  /* v42: bildirim kayıt uçları yalnızca izinli bir web sayfasından (Origin başlığı ile) çağrılabilir + isolate başına basit hız sınırı */
  if (req.method === 'POST' && /^\/api\/(sync|off|test|report|report-img|ann)$/.test(new URL(req.url).pathname)) {
    if (!origin) return json({ ok: false }, 403, env, req);
    const ip = req.headers.get('CF-Connecting-IP') || 'x', now = Date.now();
    RL.set(ip, (RL.get(ip) || []).filter(x => now - x < 60000).concat(now));
    if (RL.get(ip).length > 30) return json({ ok: false, err: 'Çok fazla istek. Biraz bekle.' }, 429, env, req);
    if (RL.size > 500) RL.clear();
  }
  /* v114: sorun bildirimine fotoğraf (her biri ayrı istek, JSON değil düz metin data:image; en çok 3, bildirimden sonraki 15 dk içinde, tek seferlik anahtarla) */
  if (url.pathname === '/api/report-img') {
    const id = url.searchParams.get('id') || '', k = url.searchParams.get('k') || '', n = parseInt(url.searchParams.get('n') || '-1', 10);
    if (!/^[a-z0-9]{6,24}$/.test(id) || !/^[a-z0-9]{16,40}$/.test(k) || !(n >= 0 && n <= 5)) return json({ ok: false }, 400, env, req);
    const img = await req.text();
    if (img.length > 1200000 || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]/.test(img.slice(0, 40))) return json({ ok: false }, 413, env, req);
    const r = await env.KV.get('r:' + id, 'json');
    if (!r || r.k !== k || n >= (r.imgs || 0) || Date.now() - r.t > 15 * 60000) return json({ ok: false }, 403, env, req);
    await env.KV.put('ri:' + id + ':' + n, img, { expirationTtl: REP_TTL });
    return json({ ok: true }, 200, env, req);
  }
  const raw = await req.text(); if (raw.length > 65536) return json({ ok: false }, 413, env, req);
  let b; try { b = JSON.parse(raw); } catch (e) { return json({ ok: false }, 400, env, req); }

  /* 1. Planbition Canlı Vardiya Çekme Endpoint'i */
  if (url.pathname === '/api/planbition') {
    if (!ownerAuth(b, env)) return json({ ok: false, err: 'Yetkisiz erişim.' }, 403, env, req);
    let pbUser = (b && b.user) ? String(b.user).trim() : '';
    let pbPass = (b && b.pass) ? String(b.pass).trim() : '';
    const pbCust = (b && b.customer) ? String(b.customer).trim() : 'Carriere';
    if (!pbUser && env.PB_USER && env.PB_PASS) {
      pbUser = env.PB_USER;
      pbPass = env.PB_PASS;
    }
    if (!pbUser || !pbPass) return json({ ok: false, needCreds: true, err: 'Planbition kullanıcı adı ve şifresi gerekli.' }, 200, env, req);
    try {
      const res = await fetchPlanbitionSchedule(pbUser, pbPass, pbCust, b.week);
      return json(res, 200, env, req);
    } catch (e) {
      return json({ ok: false, err: 'Planbition sunucusuna ulaşılamadı.' }, 200, env, req);
    }
  }

  /* 1b. myHolland Canlı Bordro PDF Çekme Endpoint'i (Sadece Owner) */
  if (url.pathname === '/api/myholland-slips') {
    if (!ownerAuth(b, env)) return json({ ok: false, err: 'Yetkisiz erişim.' }, 403, env, req);
    let mhEmail = (b && b.email) ? String(b.email).trim() : (env.MH_EMAIL || '');
    let mhPass = (b && b.pass) ? String(b.pass).trim() : (env.MH_PASS || env.PB_PASS || '');
    if (!mhEmail || !mhPass) return json({ ok: false, needCreds: true, err: 'myHolland e-posta ve şifresi gerekli.' }, 200, env, req);
    try {
      const BASE = 'https://www.myholland.eu';
      const ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36';
      const jar = {};
      const takeCookies = (res) => {
        const list = (typeof res.headers.getSetCookie === 'function')
          ? res.headers.getSetCookie()
          : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')] : []);
        for (const c of list) {
          const m = /^([^=;,\s]+)=([^;]*)/.exec(c || '');
          if (m) jar[m[1]] = m[2];
        }
      };
      const cookieHeader = () => Object.keys(jar).map(k => k + '=' + jar[k]).join('; ');

      const rLoginGet = await fetch(BASE + '/login', { headers: { 'User-Agent': ua } });
      takeCookies(rLoginGet);
      const loginHtml = await rLoginGet.text();
      const tokM = /name="_token"\s+value="([^"]+)"/.exec(loginHtml);
      if (!tokM) return json({ ok: false, err: 'myHolland CSRF token alınamadı.' }, 200, env, req);

      const form = new URLSearchParams({ _token: tokM[1], email: mhEmail, password: mhPass, remember: '1' });
      const rLoginPost = await fetch(BASE + '/login', {
        method: 'POST',
        redirect: 'manual',
        headers: { 'User-Agent': ua, 'Content-Type': 'application/x-www-form-urlencoded', 'Cookie': cookieHeader(), 'Referer': BASE + '/login' },
        body: form.toString()
      });
      takeCookies(rLoginPost);

      const rFin = await fetch(BASE + '/finances', { headers: { 'User-Agent': ua, 'Cookie': cookieHeader() } });
      takeCookies(rFin);
      const finHtml = await rFin.text();
      if (/name="password"/i.test(finHtml) && !/logout/i.test(finHtml)) {
        return json({ ok: false, needCreds: true, err: 'myHolland giriş bilgileri hatalı.' }, 200, env, req);
      }
      const csrfM = /name="csrf-token"\s+content="([^"]+)"/.exec(finHtml);
      const ajaxHeaders = { 'User-Agent': ua, 'Cookie': cookieHeader(), 'X-Requested-With': 'XMLHttpRequest', 'Content-Type': 'application/json' };
      if (csrfM) ajaxHeaders['X-CSRF-TOKEN'] = csrfM[1];

      const rData = await fetch(BASE + '/finances/getFinancesData', { method: 'POST', headers: ajaxHeaders });
      if (!rData.ok) return json({ ok: false, err: 'myHolland finans verisi alınamadı.' }, 200, env, req);
      const finJson = await rData.json();
      const haveSet = new Set(Array.isArray(b.existingNums) ? b.existingNums.map(String) : []);
      const pdfs = [];

      for (const yrEntry of (finJson.loons || [])) {
        const yr = Number(yrEntry.year || 0);
        if (yr < 2026) continue;
        const weeks = ((yrEntry.data || {}).weeks || []).slice(-6);
        for (const wk of weeks) {
          if (yr === 2026 && Number(wk) < 32) continue;
          const rWk = await fetch(BASE + '/finances/getLoonsForWeek', {
            method: 'POST',
            headers: ajaxHeaders,
            body: JSON.stringify({ year: yr, week: String(wk) })
          });
          if (!rWk.ok) continue;
          const loons = await rWk.json();
          for (const l of (Array.isArray(loons) ? loons : [])) {
            const lId = l.id, lNum = Number(l.loon_number || 0), lYr = Number(l.loon_year || yr);
            if (!lId || haveSet.has(lYr + ':' + lNum)) continue;
            const rPdf = await fetch(`${BASE}/finances/show/loon/${lId}/${lYr}`, { headers: { 'User-Agent': ua, 'Cookie': cookieHeader() } });
            if (rPdf.ok) {
              const buf = new Uint8Array(await rPdf.arrayBuffer());
              if (buf.length > 100 && buf[0] === 0x25 && buf[1] === 0x50) {
                let bin = '';
                for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
                pdfs.push({ week: Number(wk), num: lNum, year: lYr, name: `myHolland-W${wk}-${lNum}.pdf`, b64: btoa(bin) });
                if (pdfs.length >= 6) break;
              }
            }
          }
          if (pdfs.length >= 6) break;
        }
      }
      return json({ ok: true, pdfs }, 200, env, req);
    } catch (e) {
      return json({ ok: false, err: 'myHolland sunucusuna ulaşılamadı.' }, 200, env, req);
    }
  }

  /* 3. v110: Sorun bildirimleri (herkes gönderir, yalnızca sahip okur). v116: hesaplama paketleri (calc, calcj) sahibin listesinde döndürülmez — yalnızca KV'den hata ayıklamada okunur */
  if (url.pathname === '/api/report') {
    const ip = req.headers.get('CF-Connecting-IP') || 'x', now = Date.now();
    RLR.set(ip, (RLR.get(ip) || []).filter(x => now - x < 3600000).concat(now));
    if (RLR.get(ip).length > 6) return json({ ok: false }, 429, env, req);
    if (RLR.size > 500) RLR.clear();
    const clean = (v, n) => (typeof v === 'string' ? v : '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, n);
    const text = clean(b && b.text, 2000);
    if (text.length < 3) return json({ ok: false }, 400, env, req);
    const imgs = Math.max(0, Math.min(6, parseInt(b.imgs, 10) || 0));
    const r = { t: now, text, name: clean(b.name, 60), tech: clean(b.tech, 2500), ver: clean(b.ver, 40).replace(/[^\w.-]/g, ''), lang: ['en', 'nl', 'pl', 'bg'].includes(b.lang) ? b.lang : 'tr', done: 0, imgs, cat: ['calc', 'bug', 'idea'].includes(b.cat) ? b.cat : '', calc: clean(b.calc, 5000), calcj: clean(b.calcj, 30000) };
    if (imgs) { const kb = crypto.getRandomValues(new Uint8Array(16)); r.k = Array.from(kb, x => (x % 36).toString(36)).join(''); }
    const l = await env.KV.list({ prefix: 'r:', limit: MAX_REPORTS + 1 });
    if (l.keys.length >= MAX_REPORTS) return json({ ok: false, full: true }, 503, env, req);
    const id = now.toString(36) + Math.random().toString(36).slice(2, 8);
    await env.KV.put('r:' + id, JSON.stringify(r), { expirationTtl: REP_TTL });
    try {
      await pushOwners(env, u => {
        const en = u.lang === 'en';
        return { title: en ? 'New problem report' : u.lang === 'nl' ? 'Nieuwe probleemmelding' : u.lang === 'pl' ? 'Nowe zgłoszenie problemu' : u.lang === 'bg' ? 'Нов сигнал за проблем' : 'Yeni sorun bildirimi', body: (r.name ? r.name + ': ' : '') + (r.cat === 'calc' ? '🧮 ' : '') + (imgs ? '📷 ' : '') + text.slice(0, 140), tag: 'report' };
      });
    } catch (e) {}
    return json(imgs ? { ok: true, id, k: r.k } : { ok: true, id }, 200, env, req);
  }
  if (url.pathname === '/api/reports') {
    if (!ownerAuth(b, env)) return json({ ok: false }, 403, env, req);
    const items = []; let cursor;
    do { const l = await env.KV.list({ prefix: 'r:', cursor }); for (const k of l.keys) { const x = await env.KV.get(k.name, 'json'); if (x) { delete x.k; x.hasCalc = !!(x.calc || x.calcj); delete x.calc; delete x.calcj; items.push(Object.assign({ id: k.name.slice(2) }, x)); } } cursor = l.list_complete ? null : l.cursor; } while (cursor && items.length < 500);
    items.sort((a, c) => c.t - a.t);
    const archive = []; cursor = undefined;
    do { const l = await env.KV.list({ prefix: 'ra:', cursor }); for (const k of l.keys) { const x = await env.KV.get(k.name, 'json'); if (x) archive.push(Object.assign({ id: k.name.slice(3) }, x)); } cursor = l.list_complete ? null : l.cursor; } while (cursor && archive.length < 500);
    archive.sort((a, c) => (c.at || c.t) - (a.at || a.t));
    return json({ ok: true, items, archive }, 200, env, req);
  }
  if (url.pathname === '/api/report-imgs') {
    if (!ownerAuth(b, env)) return json({ ok: false }, 403, env, req);
    const id = typeof b.id === 'string' && /^[a-z0-9]{6,24}$/.test(b.id) ? b.id : '';
    if (!id) return json({ ok: false }, 400, env, req);
    const imgs = [];
    for (let i = 0; i < 6; i++) { const v = await env.KV.get('ri:' + id + ':' + i); if (v) imgs.push(v); }
    return json({ ok: true, imgs }, 200, env, req);
  }
  if (url.pathname === '/api/report-done') {
    if (!ownerAuth(b, env)) return json({ ok: false }, 403, env, req);
    const id = typeof b.id === 'string' && /^[a-z0-9]{6,24}$/.test(b.id) ? b.id : '';
    if (!id) return json({ ok: false }, 400, env, req);
    if (b.purge) { await env.KV.delete('ra:' + id); return json({ ok: true }, 200, env, req); }
    const x = await env.KV.get('r:' + id, 'json');
    if (!x) return json({ ok: false }, 404, env, req);
    await repArchive(env, id, x, b.del ? 'deleted' : 'done');
    return json({ ok: true }, 200, env, req);
  }

  /* 3c. v112: Sahip duyurusu (herkes okur, yalnızca OWNER_TOKEN yazar/kaldırır) */
  if (url.pathname === '/api/ann') {
    const a = await env.KV.get('ann', { type: 'json', cacheTtl: 60 });
    return json({ ok: true, ann: a || null }, 200, env, req);
  }
  if (url.pathname === '/api/announce') {
    if (!ownerAuth(b, env)) return json({ ok: false }, 403, env, req);
    const text = (typeof b.text === 'string' ? b.text : '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, 1500);
    if (!text) { await env.KV.delete('ann'); return json({ ok: true, ann: null }, 200, env, req); }
    /* v145: tekrar: 'once' | 'daily' | 'weekly'. Aynı metin yalnızca tekrarı değişerek yeniden yayınlanırsa id korunur (herkese baştan gösterilmez) */
    const rep = (b.rep === 'daily' || b.rep === 'weekly') ? b.rep : 'once';
    const cur = await env.KV.get('ann', { type: 'json' });
    const a = (cur && cur.id && cur.text === text) ? { id: cur.id, t: cur.t, text, rep } : { id: Date.now().toString(36), t: Date.now(), text, rep };
    await env.KV.put('ann', JSON.stringify(a));
    return json({ ok: true, ann: a }, 200, env, req);
  }

  /* 4. Vardiya Bildirimleri Endpoint'leri */
  if (!b || !okId(b.id)) return json({ ok: false }, 400, env, req);
  const key = 'u:' + b.id;
  if (url.pathname === '/api/off') {
    await env.KV.delete(key);
    try {
      const subs = (await env.KV.get('own:subs', 'json')) || [];
      if (Array.isArray(subs) && subs.includes(key)) await env.KV.put('own:subs', JSON.stringify(subs.filter(k => k !== key)));
      if ((await env.KV.get('own:sub')) === key) await env.KV.delete('own:sub');
    } catch (e) {}
    return json({ ok: true }, 200, env, req);
  }
  if (url.pathname === '/api/sync') {
    const c = cleanSync(b, env); if (!c) return json({ ok: false }, 400, env, req);
    const old = await env.KV.get(key, 'json');
    if (!old) { const l = await env.KV.list({ prefix: 'u:', limit: MAX_USERS + 1 }); if (l.keys.length >= MAX_USERS) return json({ ok: false, full: true }, 503, env, req); }
    const sent = old && old.sent ? old.sent : {};
    await env.KV.put(key, JSON.stringify(Object.assign(c, { sent, up: Date.now() })));
    if (c.own === 1) {
      try {
        const cur = await env.KV.get('own:subs', 'json'), list = Array.isArray(cur) ? cur.filter(k => k !== key) : [];
        list.unshift(key);
        await env.KV.put('own:subs', JSON.stringify(list.slice(0, 8)));
        if ((await env.KV.get('own:sub')) !== key) await env.KV.put('own:sub', key);
      } catch (e) {}
    }
    return json({ ok: true }, 200, env, req);
  }
  if (url.pathname === '/api/test') {
    const u = await env.KV.get(key, 'json'); if (!u) return json({ ok: false }, 404, env, req);
    if (u.lt && Date.now() - u.lt < 30000) return json({ ok: false, wait: true }, 429, env, req);
    u.lt = Date.now(); await env.KV.put(key, JSON.stringify(u));
    const T = TXT[u.lang].t, st = await sendPush(u.sub, { title: T[0], body: T[1], tag: 'shift-t' }, env);
    return json({ ok: st >= 200 && st < 300, status: st }, 200, env, req);
  }
  return json({ ok: false }, 404, env, req);
}

async function ownerSubs(env) {
  const keys = [], seen = new Set(), add = k => { if (typeof k === 'string' && k.startsWith('u:') && !seen.has(k)) { seen.add(k); keys.push(k); } };
  try { const arr = await env.KV.get('own:subs', 'json'); if (Array.isArray(arr)) arr.forEach(add); } catch (e) {}
  try { const one = await env.KV.get('own:sub'); if (one) add(one); } catch (e) {}
  let out = [];
  for (const k of keys) {
    const x = await env.KV.get(k, 'json');
    if (x && x.sub && x.own === 1) out.push({ key: k, u: x });
  }
  if (!out.length) {
    let cursor;
    do {
      const ul = await env.KV.list({ prefix: 'u:', cursor });
      for (const k of ul.keys) { const x = await env.KV.get(k.name, 'json'); if (x && x.sub && x.own === 1) out.push({ key: k.name, u: x }); }
      cursor = ul.list_complete ? null : ul.cursor;
    } while (cursor && out.length < 8);
  }
  return out;
}

async function pushOwners(env, msgFn, preloaded) {
  const list = preloaded || await ownerSubs(env), alive = [];
  for (const item of list) {
    let st = 0;
    try { st = await sendPush(item.u.sub, msgFn(item.u), env); } catch (e) {}
    if (st === 404 || st === 410) { try { await env.KV.delete(item.key); } catch (e) {} }
    else alive.push(item.key);
  }
  try {
    await env.KV.put('own:subs', JSON.stringify(alive.slice(0, 8)));
    if (alive[0]) await env.KV.put('own:sub', alive[0]); else await env.KV.delete('own:sub');
  } catch (e) {}
}

async function scan(env, nowMs) {
  let cursor, n = 0; const ownList = [];
  if (new Date(nowMs).getUTCMinutes() < 15) { try { await repSweep(env, nowMs); } catch (e) {} }
  do {
    const l = await env.KV.list({ prefix: 'u:', cursor });
    for (const k of l.keys) {
      const u = await env.KV.get(k.name, 'json'); if (!u || !u.sub) continue;
      if (nowMs - (u.up || 0) > 30 * 86400000) { await env.KV.delete(k.name); continue; }
      /* v95: 30 günden eski (silinen) abonelik sahip bildirimi için seçilmez */
      let dead = false;
      const todo = due(u, nowMs);
      if (todo.length) {
        u.sent = u.sent || {};
        for (const x of todo) {
          const T = TXT[u.lang], m = x.kind === 'a' ? T.a : T[x.kind](x.t, x.m);
          let st = 0; try { st = await sendPush(u.sub, { title: m[0], body: m[1], tag: 'shift-' + x.kind }, env); } catch (e) {}
          if (st === 404 || st === 410) { await env.KV.delete(k.name); u.sent = null; dead = true; break; }
          if (st >= 200 && st < 300) { u.sent[x.k] = 1; n++; }
        }
        if (u.sent) {
          const keep = {}, now = localNow(u.tz, nowMs).slice(0, 10), min = addMin(now + 'T00:00', -3 * 1440).slice(0, 10);
          for (const s of Object.keys(u.sent)) if (s.slice(1, 11) >= min) keep[s] = 1;
          u.sent = keep; await env.KV.put(k.name, JSON.stringify(u));
        }
      }
      if (!dead && u.own === 1 && ownList.length < 8) ownList.push({ key: k.name, u });
    }
    cursor = l.list_complete ? null : l.cursor;
  } while (cursor);

  /* Arka Plan Planbition Onay & Değişiklik Bildirimi (PC kapalıyken bile çalışır, %0 Token) */
  if (ownList.length && env.PB_USER && env.PB_PASS) {
    try {
      const lastPb = await env.KV.get('pb:state', 'json') || {};
      if (!lastPb.ts || nowMs - lastPb.ts >= 3300000) {
        const todayIso = localNow(ownList[0].u.tz || 'Europe/Amsterdam', nowMs).slice(0, 10);
        const pb = await fetchPlanbitionSchedule(env.PB_USER, env.PB_PASS, 'Carriere', todayIso);
        if (pb && pb.ok) {
          const sig = JSON.stringify(pb.shifts);
          if (pb.totalConfirm > 0 && pb.totalConfirm !== (lastPb.totalConfirm || 0)) {
            await pushOwners(env, () => ({
              title: 'Onay bekleyen vardiya!',
              body: `Planbition’da ${pb.totalConfirm} adet onay bekleyen yeni vardiyan var.`,
              tag: 'pb-confirm'
            }), ownList);
          } else if (lastPb.sig && lastPb.sig !== sig) {
            await pushOwners(env, () => ({
              title: 'Planbition vardiyan değişti',
              body: 'Vardiya saatlerinde veya bölümünde değişiklik var. ShiftPay’i açıp kontrol et.',
              tag: 'pb-change'
            }), ownList);
          }
          await env.KV.put('pb:state', JSON.stringify({ ts: nowMs, totalConfirm: pb.totalConfirm, sig }));
        }
      }
    } catch (e) {}
  }

  return n;
}

export default {
  fetch: (req, env) => handle(req, env),
  scheduled: (ev, env, ctx) => { ctx.waitUntil(scan(env, Date.now())); }
};
export { due, scan, encryptPayload, handle, cleanSync, localNow };
