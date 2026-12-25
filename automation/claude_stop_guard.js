#!/usr/bin/env node
'use strict';
/**
 * Claude Code Otomatik Bitiş Kancası (Stop Hook — .claude/settings.json)
 *
 * Claude bir kod değişikliği yapıp kullanıcıya "tamam, hallettim, sorun yok" demeye çalıştığı an
 * otomatik devreye girer. Eğer:
 *  1) Çalışma ağacında veya son commit'te uygulama kodu değişmişse ve
 *  2) adversarial_audit.js ya da 27.500 askerlik Yıldırım Ordu (army_100k.js --fast) tek bir hata bile bulursa,
 * çıkış kodu 2 ile Claude'un durmasını ENGELLER ve hatayı düzeltmeye zorlar!
 */
const { execSync } = require('child_process');
const path = require('path');

const ROOT = path.join(__dirname, '..');
function sh(cmd) {
  return execSync(cmd, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

try {
  let dirty = '';
  try { dirty = sh('git status --porcelain'); } catch (_) {}
  let lastTouch = '';
  try { lastTouch = sh('git diff-tree --no-commit-id --name-only -r HEAD'); } catch (_) {}
  const combined = dirty + '\n' + lastTouch;
  const codeTouched = /^(?:\s*[A-Z?]+\s+)?(index\.html|sw\.js|version\.json|server\/|automation\/|firestore\.rules)/m.test(combined);
  if (!codeTouched) process.exit(0);

  execSync('node automation/adversarial_audit.js', { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  execSync('node automation/army_100k.js --fast', { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  process.exit(0);
} catch (err) {
  const out = ((err.stdout && err.stdout.toString()) || '') + '\n' + ((err.stderr && err.stderr.toString()) || err.message || '');
  process.stderr.write(
    '\n[ANTIGRAVITY STOP GUARD — DURAMAZSIN!]\n' +
    'Kod değişikliği yaptın ama çapraz denetim veya 100K asker ordusu HATA yakaladı.\n' +
    'Kullanıcıya "tamam" demeden önce aşağıdaki hatayı düzelt ve testleri tekrar geçir:\n\n' +
    out.slice(-2500) + '\n'
  );
  process.exit(2);
}
