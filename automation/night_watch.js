#!/usr/bin/env node
'use strict';
/**
 * ShiftPay — gece nöbeti (.github/workflows/night-watch.yml her gece çalıştırır; elle: node automation/night_watch.js [--hizli] [--canli])
 * Bütün askerleri her gece BAŞKA tohumla koşturur (tarihten üretilir, aynı gece tekrar çalışırsa aynı sonuç), hata hafızasını dener, canlı sürümü karşılaştırır.
 * KOTA: testler GitHub'ın kendi makinesinde koşar (herkese açık depoda ücretsiz). Cloudflare'e sorunsuz gecede yalnız 1 statik istek (version.json) gider; Worker, KV ve Firebase'e hiç dokunmaz.
 *       Sorun olursa tek bir KV kaydı yazılır (workflow içinde, hep aynı anahtar: r:gecenobeti) ve sahibin "Gelen bildirimler" kutusunda görünür.
 */
const { spawnSync } = require('child_process'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), FAST = process.argv.includes('--hizli'), LIVE = process.argv.includes('--canli');
const SEED = +process.env.SHIFTPAY_SEED || Math.floor(Date.now() / 864e5) % 90000 + 1;
const JOBS = [
  ['Hata hafızası', ['bug_memory.js'], 120],
  ['Çapraz denetim', ['adversarial_audit.js'], 180],
  ['110.000 asker', FAST ? ['army_100k.js', '--fast'] : ['army_100k.js'], 240],
  ['Sanal çalışanlar', ['simulate_users.js', FAST ? '10' : '60', String(SEED)], 480],
  ['Bordro satırları', FAST ? ['simulate_lines.js', '1', '--karma'] : ['simulate_lines.js'], 480],
  ['Özel günler', FAST ? ['simulate_days.js', '--hizli'] : ['simulate_days.js'], 300]
];
(async () => {
  const out = [], bad = [];
  for (const [ad, args, sn] of JOBS) {
    const t0 = Date.now(), r = spawnSync(process.execPath, [path.join('automation', args[0])].concat(args.slice(1)), { cwd: ROOT, encoding: 'utf8', timeout: sn * 1000, maxBuffer: 64e6, env: Object.assign({}, process.env, { SHIFTPAY_SEED: String(SEED), SHIFTPAY_DRIFT: '0.25' /* rastgele tohumda 1-2 kuruşluk yuvarlama sahte alarm vermesin */ }) }), sure = ((Date.now() - t0) / 1000).toFixed(0) + ' sn', ok = r.status === 0;
    out.push(`${ok ? '✅' : '❌'} ${ad} (${sure})`); console.log(out[out.length - 1]);
    if (!ok) { const t = ((r.stdout || '') + '\n' + (r.stderr || '')).split('\n').filter(l => /FAIL|SORUN|BULGU|HATA|Error|\[/.test(l) && !/^\[\d\/\d\]/.test(l)).slice(0, 6).join('\n').slice(0, 700); bad.push(`${ad}: ${r.error && r.error.code === 'ETIMEDOUT' ? 'süre doldu (' + sn + ' sn)' : t || 'çıkış kodu ' + r.status}`); console.log(t); }
  }
  if (LIVE) {
    const want = JSON.parse(fs.readFileSync(path.join(ROOT, 'version.json'), 'utf8')).v; let got = '';
    for (let i = 0; i < 3 && got !== want; i++) { if (i) await new Promise(s => setTimeout(s, 20000)); try { const q = await fetch('https://shiftpay-app.pages.dev/version.json', { cache: 'no-store' }); got = q.ok ? (await q.json()).v : 'HTTP ' + q.status; } catch (e) { got = 'ulaşılamadı'; } }
    const ok = got === want; out.push(`${ok ? '✅' : '❌'} Canlı site (${got})`); console.log(out[out.length - 1]); if (!ok) bad.push(`Canlı site: ${got}, depoda ${want}`);
  }
  const rapor = `Gece nöbeti · tohum ${SEED}\n` + out.join('\n') + (bad.length ? '\n\nSorunlar:\n' + bad.join('\n') : '\n\nSorun yok.'); if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, rapor.replace(/\n/g, '  \n') + '\n');
  if (bad.length) { if (process.env.NW_OUT) fs.writeFileSync(process.env.NW_OUT, JSON.stringify({ t: Date.now(), text: ('🌙 Gece nöbeti sorun buldu (tohum ' + SEED + ')\n' + bad.join('\n')).slice(0, 1900), name: 'Gece nöbeti', tech: out.join(' · ').slice(0, 900), ver: JSON.parse(fs.readFileSync(path.join(ROOT, 'version.json'), 'utf8')).v, lang: 'tr', done: 0, imgs: 0, cat: 'bug', calc: '', calcj: '' })); process.exitCode = 1; }
  console.log(bad.length ? `\n[SORUN] ${bad.length} iş başarısız` : '\n[OK] Gece nöbeti temiz');
})();
