/**
 * ShiftPay Full-Access Remote MCP Server (Cloudflare Worker)
 * Gives Claude Pro (Mobile & Web Chat + Claude Code Web, 24/7 with PC OFF) complete autonomous control over:
 * 1. Live Visual Inspection (Desktop 1280x820 & Mobile 390x844 real Chromium PNG screenshots across dark/light & all tabs -> ImageContent, plus live HTML/DOM/robots.txt summary & real-time Google PageSpeed Chrome fallback)
 * 2. GitHub Repository (read slices with >1MB blob fallback, grep/search, atomic multi-file edit & push to main, CI status/logs, secrets list)
 * 3. Cloudflare Worker & KV & Pages & Secrets & Cron Triggers (native env.KV read/write/list/delete with zero 401s, OWNER_TOKEN, VAPID_*, schedules, Pages deployments, prod Worker health)
 * 4. Firebase Admin (maas-takip-sync: test/publish firestore.rules + read/list/delete Firestore documents)
 *
 * Protected by 256-bit constant-time capability secret in URL path (/mcp/<MCP_PATH_SECRET>).
 */

const GH_OWNER = "okanozgur16";
const GH_REPO = "maas-takip";
const CF_ACCOUNT = "3bf7fc774af3ec087fc3d01b6856c0bd";
const CF_PROD_WORKER = "summer-mode-6176";
const CF_MCP_WORKER = "shiftpay-mcp";
const CF_KV_NS = "9f5663780da9445ebbfc175d3d0fa1dd";
const FB_PROJECT = "maas-takip-sync";
const LIVE_URL = "https://shiftpay-app.pages.dev/";
const PROD_WORKER_URL = "https://summer-mode-6176.okan-counter.workers.dev";

function timingSafeEq(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const enc = new TextEncoder();
  const ua = enc.encode(a);
  const ub = enc.encode(b);
  if (ua.length !== ub.length || ua.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < ua.length; i++) diff |= ua[i] ^ ub[i];
  return diff === 0;
}

function b64FromBytes(bytes) {
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function b64urlFromBytes(bytes) {
  return b64FromBytes(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function b64urlFromStr(str) {
  return b64urlFromBytes(new TextEncoder().encode(str));
}

function b64FromUtf8(str) {
  return b64FromBytes(new TextEncoder().encode(str));
}

async function getGoogleAccessToken(saJsonStr) {
  const sa = JSON.parse(saJsonStr);
  const now = Math.floor(Date.now() / 1000);
  const header = b64urlFromStr(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64urlFromStr(JSON.stringify({
    iss: sa.client_email,
    scope: "https://www.googleapis.com/auth/cloud-platform https://www.googleapis.com/auth/firebase https://www.googleapis.com/auth/datastore",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600
  }));
  const unsigned = `${header}.${claim}`;

  const pemBody = sa.private_key
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "");
  const binDer = atob(pemBody);
  const der = new Uint8Array(binDer.length);
  for (let i = 0; i < binDer.length; i++) der[i] = binDer.charCodeAt(i);

  const key = await crypto.subtle.importKey(
    "pkcs8",
    der.buffer,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sigBuf = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(unsigned));
  const jwt = `${unsigned}.${b64urlFromBytes(new Uint8Array(sigBuf))}`;

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${jwt}`
  });
  const data = await res.json();
  if (!res.ok || !data.access_token) {
    throw new Error(`Google OAuth failed (${res.status}): ${JSON.stringify(data)}`);
  }
  return data.access_token;
}

async function ghReq(env, path, opts = {}) {
  const url = path.startsWith("http") ? path : `https://api.github.com/repos/${GH_OWNER}/${GH_REPO}${path}`;
  const res = await fetch(url, {
    method: opts.method || "GET",
    headers: {
      "Authorization": `Bearer ${env.GITHUB_PAT}`,
      "Accept": "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "ShiftPay-MCP-Worker/2.0",
      ...(opts.body ? { "Content-Type": "application/json" } : {}),
      ...(opts.headers || {})
    },
    body: opts.body ? (typeof opts.body === "string" ? opts.body : JSON.stringify(opts.body)) : undefined
  });
  const txt = await res.text();
  let json = null;
  try { json = txt ? JSON.parse(txt) : null; } catch (_) {}
  if (!res.ok) {
    throw new Error(`GitHub API ${opts.method || "GET"} ${path} -> ${res.status}: ${txt.slice(0, 600)}`);
  }
  return json ?? txt;
}

async function cfReq(env, path, opts = {}) {
  const url = `https://api.cloudflare.com/client/v4${path}`;
  const res = await fetch(url, {
    method: opts.method || "GET",
    headers: {
      "Authorization": `Bearer ${env.CF_API_TOKEN}`,
      ...(opts.body && !(opts.body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
      ...(opts.headers || {})
    },
    body: opts.body
      ? (opts.body instanceof FormData || typeof opts.body === "string" ? opts.body : JSON.stringify(opts.body))
      : undefined
  });
  const txt = await res.text();
  let json = null;
  try { json = txt ? JSON.parse(txt) : null; } catch (_) {}
  if (!res.ok) {
    throw new Error(`Cloudflare API ${opts.method || "GET"} ${path} -> ${res.status}: ${txt.slice(0, 600)}`);
  }
  return json ?? txt;
}

const TOOLS = [
  {
    name: "live_site_visual_check",
    description: "Canlı ShiftPay web sayfasını (https://shiftpay-app.pages.dev/) gerçek Google Chrome'da açıp ekran görüntüsünü (PNG/JPEG görsel olarak!) ve canlı version.json + HTTP/DOM bilgisini döndürür. Masaüstü (1280x820) ve telefon (390x844), koyu (dark) ve açık (light) tema, ve tüm sekmeler (wk, brk, yr, cal, settings, demo_wk, demo_yr) desteklenir.",
    inputSchema: {
      type: "object",
      properties: {
        device: {
          type: "string",
          enum: ["desktop", "mobile"],
          description: "desktop (1280x820) veya mobile (390x844)"
        },
        color_scheme: {
          type: "string",
          enum: ["dark", "light"],
          description: "Tarayıcı renk teması: dark (varsayılan) veya light"
        },
        tab: {
          type: "string",
          enum: ["wk", "brk", "yr", "cal", "settings", "demo_wk", "demo_yr"],
          description: "İncelenecek görünüm: wk (Haftalık Plan, varsayılan), brk (Haftalık Döküm), yr (Birikim & Hedef), cal (Takvim & Aylık Özet), settings (Ayarlar penceresi), demo_wk (örnek vardiyalı dolu Plan), demo_yr (örnek hedefli dolu Birikim)"
        },
        url: {
          type: "string",
          description: "İsteğe bağlı özel URL (varsayılan: https://shiftpay-app.pages.dev/)"
        },
        fresh: {
          type: "boolean",
          description: "True verilirse KV önbelleği yerine anlık dış tarayıcı (Google PageSpeed Chrome / mShots / Microlink) üzerinden yeni çekim yapar"
        },
        include_dom_summary: {
          type: "boolean",
          description: "True verilirse canlı HTML başlıklarını, APP_VER değerini, robots.txt durumunu ve sayfa boyutunu da metin özetine ekler"
        }
      }
    }
  },
  {
    name: "github_read_file",
    description: "okanozgur16/maas-takip deposundan dosya (isteğe bağlı satır aralığıyla) veya klasör listesi okur. Büyük dosyalar (index.html) için start_line ve end_line vererek tam istediğin bölümü hızlıca okuyabilirsin.",
    inputSchema: {
      type: "object",
      properties: {
        path: { type: "string", description: "Örn: 'index.html', 'server/bildirim-worker.js', 'firestore.rules' veya '' (kök klasör)" },
        start_line: { type: "integer", description: "Başlangıç satırı (1-tabanlı, isteğe bağlı)" },
        end_line: { type: "integer", description: "Bitiş satırı (dahil, isteğe bağlı)" },
        ref: { type: "string", description: "Dal veya commit (varsayılan: main)" }
      },
      required: ["path"]
    }
  },
  {
    name: "github_search_code",
    description: "okanozgur16/maas-takip içindeki bir dosyada (örn. index.html) metin veya regex araması yapar, eşleşen satır numaralarını ve çevresindeki satırları döndürür.",
    inputSchema: {
      type: "object",
      properties: {
        path: { type: "string", description: "Aranacak dosya (örn: 'index.html')" },
        query: { type: "string", description: "Aranacak metin veya JavaScript regex deseni" },
        context_lines: { type: "integer", description: "Eşleşme etrafında gösterilecek satır sayısı (varsayılan: 3)" },
        max_matches: { type: "integer", description: "En fazla eşleşme sayısı (varsayılan: 25)" }
      },
      required: ["path", "query"]
    }
  },
  {
    name: "github_edit_and_push",
    description: "okanozgur16/maas-takip main dalındaki dosyaları tek atomik commit ile düzenler ve yayınlar. DİKKAT (ZORUNLU MÜHENDİSLİK KAPISI): Kod değişikliklerinde 5 boyutlu 'audit_checklist' zorunludur, 7 dosyada sürüm eşitlemesi + I18N_EN + HTML ID bütünlüğü commit öncesi denetlenir ve push sonrası GitHub Actions Pre-Deploy Safety Guard (node automation/adversarial_audit.js — 4.690+ çalışma zamanı testi) otomatik beklenir; tek bir test bile kalırsa hata loguyla birlikte isError:true döner.",
    inputSchema: {
      type: "object",
      properties: {
        commit_message: { type: "string", description: "Commit mesajı (örn: 'v145: ...')" },
        audit_checklist: {
          type: "object",
          description: "ZORUNLU 7-Boyutlu Antigravity Çapraz Denetim Kanıtı ('ok'/'tamam' gibi geçiştirme kabul edilmez; her alanda en az 25 karakter somut kontrol özeti yazılmalıdır)",
          properties: {
            time_and_calendar_matrix: {
              type: "string",
              description: "Pzt-Çar / Perşembe maaş günü / Cum-Paz, vardiya öncesi-ortası-sonrası, gece yarısı, Hafta 53 ve 2026->2027 yıl/tatil sınırlarında neyi doğruladın?"
            },
            user_profiles_and_legacy_state: {
              type: "string",
              description: "Sıfır verili yeni kullanıcı, sadece vardiyalı, tek bordrolu, çok yıllı ve eski sürümden kilitli/eksik alanlı (ör. rateSetW olmayan) profillerde neyi doğruladın?"
            },
            sibling_functions_and_past_slips: {
              type: "string",
              description: "Hangi kardeş fonksiyonları/kartları eşitledin ve geçmiş PDF bordroların 'bordro - tahmin' farkının (slipGap) 0,00€ değişmediğini + userEdited bayraklarını nasıl doğruladın?"
            },
            bilingual_full_sentence_check: {
              type: "string",
              description: "BEŞ DİLDE (tr, en, nl, pl, bg) tam birleşik cümlelerde tekrarlı kelime/alt başlık (ör. NL Eerste Kerstdag tekrarı), Bugün/Yarın uyumu, NaN ve yabancı dilde Türkçe harf sızıntısı olmadığını nasıl doğruladın?"
            },
            regression_test_coverage: {
              type: "string",
              description: "1) Offline sw.js font/dosya önbelleği, 2) Mobil 390px Hollanda silüeti/tema görünürlüğü, 3) pdf_parser.py eşliği ve 4) adversarial_audit.js + army_100k.js + çok tohumlu simulate_lines.js kapsamını nasıl doğruladın?"
            }
          },
          required: [
            "time_and_calendar_matrix",
            "user_profiles_and_legacy_state",
            "sibling_functions_and_past_slips",
            "bilingual_full_sentence_check",
            "regression_test_coverage"
          ]
        },
        edits: {
          type: "array",
          description: "Mevcut dosyalarda birebir metin değiştirme listesi (index.html gibi büyük dosyalar için idealdir; birden fazla dosyada veya aynı dosyada birden fazla değişiklik verebilirsin)",
          items: {
            type: "object",
            properties: {
              path: { type: "string" },
              old_text: { type: "string", description: "Dosyada mevcut olan birebir metin" },
              new_text: { type: "string", description: "Yerine yazılacak yeni metin" }
            },
            required: ["path", "old_text", "new_text"]
          }
        },
        files: {
          type: "array",
          description: "Tam içerik olarak yazılacak/oluşturulacak dosyalar (örn: version.json, sw.js, firestore.rules)",
          items: {
            type: "object",
            properties: {
              path: { type: "string" },
              content: { type: "string" }
            },
            required: ["path", "content"]
          }
        },
        allow_same_version: {
          type: "boolean",
          description: "Yalnızca uygulama davranışına dokunmayan saf yorum/test/doküman düzeltmelerinde APP_VER artırmadan göndermek için true ver"
        },
        branch: { type: "string", description: "Hedef dal (varsayılan: main)" }
      },
      required: ["commit_message", "audit_checklist"]
    }
  },
  {
    name: "github_ci_status",
    description: "GitHub Actions (Pre-Deploy Safety Guard + adversarial_audit.js 4.690+ test + Cloudflare Pages/Worker/MCP + Firebase + Chrome KV Shots) çalışma durumunu döndürür. wait_for_completion:true ile devam eden yayını bekler; başarısız adım varsa tam hata logunu ([FAIL] satırlarını) otomatik çeker.",
    inputSchema: {
      type: "object",
      properties: {
        wait_for_completion: { type: "boolean", description: "True ise devam eden CI çalışmasını (~25 sn'ye kadar) bekleyip güncel sonucu döndürür" },
        include_failure_logs: { type: "boolean", description: "Başarısız çalışmanın ham hata satırlarını getirir (varsayılan: true)" },
        include_secrets_list: { type: "boolean", description: "True ise kayıtlı GitHub Actions secret adlarını da listeler" }
      }
    }
  },
  {
    name: "cloudflare_manage",
    description: "Cloudflare Worker (summer-mode-6176 veya shiftpay-mcp) gizli anahtarlarını (OWNER_TOKEN, VAPID_PUBLIC, VAPID_PRIVATE, VAPID_SUBJECT vb.), Cron zamanlayıcısını (schedules), KV veritabanını (yerel env.KV bağlantısı ile tam okuma/yazma/listeleme/silme), Cloudflare Pages son yayınlarını ve canlı Worker sağlığını yönetir.",
    inputSchema: {
      type: "object",
      properties: {
        action: {
          type: "string",
          enum: [
            "get_schedules",
            "set_schedules",
            "list_secrets",
            "put_secret",
            "delete_secret",
            "kv_list",
            "kv_get",
            "kv_put",
            "kv_delete",
            "pages_deployments",
            "prod_worker_health"
          ]
        },
        worker_name: { type: "string", description: "Varsayılan: summer-mode-6176 (veya shiftpay-mcp)" },
        cron_expressions: {
          type: "array",
          items: { type: "string" },
          description: "set_schedules için cron dizisi, örn: ['0 * * * *']"
        },
        secret_name: { type: "string", description: "put_secret / delete_secret için secret adı (örn: OWNER_TOKEN)" },
        secret_value: { type: "string", description: "put_secret için yeni gizli değer" },
        kv_prefix: { type: "string", description: "kv_list için isteğe bağlı önek (örn: 'live_shot_')" },
        kv_key: { type: "string", description: "kv_get / kv_put / kv_delete için anahtar" },
        kv_value: { type: "string", description: "kv_put için değer" }
      },
      required: ["action"]
    }
  },
  {
    name: "firebase_manage",
    description: "Firebase (maas-takip-sync) üzerinde tam yönetici yetkisi: aktif firestore.rules okuma, test edip yayınlama, ve Firestore belgelerini (örn: sync/{id}) okuma, listeleme veya kalıcı olarak silme (delete_doc).",
    inputSchema: {
      type: "object",
      properties: {
        action: {
          type: "string",
          enum: ["get_rules", "publish_rules", "get_doc", "list_docs", "delete_doc"]
        },
        rules_content: { type: "string", description: "publish_rules için tam firestore.rules içeriği" },
        collection: { type: "string", description: "Firestore koleksiyonu (varsayılan: 'sync')" },
        doc_id: { type: "string", description: "get_doc veya delete_doc için belge ID'si (örn: 64-hex hash)" },
        page_size: { type: "integer", description: "list_docs için sayfa boyutu (varsayılan: 25)" }
      },
      required: ["action"]
    }
  }
];

async function fetchFailedJobLogExcerpt(env, jobId) {
  try {
    const res = await fetch(`https://api.github.com/repos/${GH_OWNER}/${GH_REPO}/actions/jobs/${jobId}/logs`, {
      method: "GET",
      redirect: "manual",
      headers: {
        "Authorization": `Bearer ${env.GITHUB_PAT}`,
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "ShiftPay-MCP-Worker/3.0"
      }
    });
    const loc = res.headers.get("location");
    let raw = "";
    if (loc) {
      const logRes = await fetch(loc);
      if (logRes.ok) raw = await logRes.text();
    } else if (res.ok) {
      raw = await res.text();
    }
    if (!raw) return "";
    const lines = raw.split(/\r?\n/).map(l => l.replace(/^\d{4}-\d{2}-\d{2}T[\d:.]+Z\s*/, ""));
    const hits = [];
    for (let i = 0; i < lines.length; i++) {
      if (/\[FAIL\]|\[ADVERSARIAL AUDIT FAILED\]|AssertionError|SyntaxError|ReferenceError|TypeError:\s|Traceback|##\[error\]/.test(lines[i])) {
        const from = Math.max(0, i - 2);
        const to = Math.min(lines.length - 1, i + 8);
        hits.push(lines.slice(from, to + 1).join("\n"));
        i = to;
        if (hits.length >= 8) break;
      }
    }
    return hits.length ? hits.join("\n---\n").slice(0, 3500) : lines.slice(-35).join("\n").slice(0, 3500);
  } catch (e) {
    return `(Log okunamadı: ${e.message})`;
  }
}

function validateAuditChecklist(chk) {
  if (!chk || typeof chk !== "object") {
    throw new Error("ZORUNLU DENETİM EKSİK: 'audit_checklist' nesnesi verilmedi! Push yapmadan önce CLAUDE.md §0'daki 5 çapraz denetim boyutunu gerçekten inceleyip doldur.");
  }
  const reqKeys = [
    ["time_and_calendar_matrix", "7 gün (Pzt-Çar / Perşembe maaş günü / Cum-Paz) + yılbaşı/Hafta 53/tatil sınırları"],
    ["user_profiles_and_legacy_state", "5 kullanıcı profili (boş, sadece vardiyalı, tek bordrolu, çok yıllı, eski kilitli/eksik alanlı)"],
    ["sibling_functions_and_past_slips", "Kardeş fonksiyonlar + geçmiş PDF bordro farkının (slipGap) 0,00€ değişmemesi + userEdited"],
    ["bilingual_full_sentence_check", "TR ve EN tam birleşik cümleler (0,1,2,5,7,30, tekrarlı kelime, tekil/çoğul, NaN, Türkçe sızıntı)"],
    ["regression_test_coverage", "automation/adversarial_audit.js test kapsamı"]
  ];
  const lazyRx = /^(ok|tamam|sorun yok|kontrol edildi|baktim|bakildi|evet|yes|done|checked|n\/a|yok|-+|\.+)$/i;
  for (const [k, label] of reqKeys) {
    const v = String(chk[k] || "").trim();
    if (v.length < 25 || lazyRx.test(v)) {
      throw new Error(`ZORUNLU DENETİM REDDEDİLDİ ('audit_checklist.${k}' — ${label}): Yüzeysel/kısa yanıt ("${v.slice(0, 40)}") kabul edilmez! Lütfen kodda gerçekten hangi fonksiyonları ve uç durumları doğruladığını somut olarak (en az 25 karakter) yaz.`);
    }
  }
}

async function validatePrePushIntegrity(env, latestCommitSha, fileMap, allowSameVersion) {
  const touched = Array.from(fileMap.keys());
  const touchesCode = touched.some(p => /^(index\.html|sw\.js|server\/.*\.js|firestore\.rules)$/.test(p));
  if (!touchesCode) return;

  if (fileMap.has("index.html")) {
    const newHtml = fileMap.get("index.html");
    const oldHtml = await readRawGitHubFile(env, "index.html", latestCommitSha);
    const mNew = /APP_VER\s*=\s*'([^']+)'/.exec(newHtml);
    const mOld = /APP_VER\s*=\s*'([^']+)'/.exec(oldHtml);
    if (!mNew) throw new Error("PRE-PUSH ENGELİ: index.html içinde APP_VER bulunamadı!");
    const newVer = mNew[1], oldVer = mOld ? mOld[1] : "";
    if (newVer === oldVer && !allowSameVersion) {
      throw new Error(`PRE-PUSH ENGELİ: index.html değiştirildi ama APP_VER artırılmadı ('${newVer}')! 7 dosyada (index.html, version.json, sw.js, README.md, CLAUDE.md, AI-CONTEXT.md, AI-HANDOFF.md) yeni sürüme yükselt.`);
    }
    // Check all 7 versioned files match newVer
    const verFiles = ["version.json", "sw.js", "README.md", "CLAUDE.md", "AI-CONTEXT.md", "AI-HANDOFF.md"];
    const missingVer = [];
    for (const vf of verFiles) {
      const content = fileMap.has(vf) ? fileMap.get(vf) : await readRawGitHubFile(env, vf, latestCommitSha);
      if (!content.includes(newVer)) missingVer.push(vf);
    }
    if (missingVer.length) {
      throw new Error(`PRE-PUSH SÜRÜM EŞİTLEME ENGELİ: APP_VER='${newVer}' ancak şu dosyalarda bu sürüm etiketi yok: ${missingVer.join(", ")}. Tüm 7 dosyayı aynı atomik commit içinde güncelle!`);
    }
    // Check I18N_EN JSON & Turkish character leak in English values + NL/PL/BG dictionaries
    const i18nM = /var I18N_EN = (\{[\s\S]*?\});\s*\r?\n/.exec(newHtml);
    if (!i18nM) throw new Error("PRE-PUSH ENGELİ: index.html içinde 'var I18N_EN = {...};' bulunamadı!");
    let dict;
    try { dict = JSON.parse(i18nM[1]); } catch (e) { throw new Error(`PRE-PUSH ENGELİ: I18N_EN geçerli JSON değil: ${e.message}`); }
    const trLeaks = Object.keys(dict).filter(k => /[ğşıİöüçĞŞÖÜÇ]/.test(dict[k]));
    if (trLeaks.length) {
      throw new Error(`PRE-PUSH I18N_EN ENGELİ: İngilizce çeviri değerlerinde Türkçe karakter bulundu (ilk örnekler: ${trLeaks.slice(0, 4).map(k => `${k} -> ${dict[k]}`).join(" | ")})!`);
    }
    for (const dn of ["I18N_NL", "I18N_PL", "I18N_BG"]) {
      const dm = new RegExp("var " + dn + " = (\\{[\\s\\S]*?\\});\\s*\\r?\\n").exec(newHtml);
      if (dm) {
        let d2;
        try { d2 = JSON.parse(dm[1]); } catch (e) { throw new Error(`PRE-PUSH ENGELİ: ${dn} geçerli JSON değil: ${e.message}`); }
        const lk2 = Object.keys(d2).filter(k => /[ğşıİĞŞ]/.test(d2[k]));
        if (lk2.length) throw new Error(`PRE-PUSH ${dn} ENGELİ: Çeviri değerlerinde Türkçe harf sızıntısı bulundu: ${lk2.slice(0, 4).join(", ")}`);
      }
    }
    // Check offline PWA cache parity: every local fonts/ or lib/ asset referenced in index.html MUST be in sw.js FILES
    const swContent = fileMap.has("sw.js") ? fileMap.get("sw.js") : await readRawGitHubFile(env, "sw.js", latestCommitSha);
    const missingSw = [];
    let assetM;
    const assetRx = /(?:url\(['"]?|src=['"]|href=['"])(\.?\/?(?:fonts|lib)\/[^'")?\s]+)/g;
    while ((assetM = assetRx.exec(newHtml))) {
      const rel = "./" + assetM[1].replace(/^\.\//, "");
      if (!swContent.includes(rel) && !missingSw.includes(rel)) missingSw.push(rel);
    }
    if (missingSw.length) {
      throw new Error(`PRE-PUSH ÇEVRİMDIŞI (OFFLINE PWA) ENGELİ: index.html içinde kullanılan şu yerel font/kütüphane dosyaları sw.js 'FILES' önbellek listesine eklenmemiş: ${missingSw.join(", ")}! Çevrimdışı modun bozulmaması için sw.js dosyasını da aynı commit içinde güncelle!`);
    }
    // Check duplicate static HTML IDs outside <script>
    const staticHtml = newHtml.replace(/<script[\s\S]*?<\/script>/gi, "");
    const seenIds = new Set(), dupIds = [];
    let idM;
    const idRx = /\sid="([^"]+)"/g;
    while ((idM = idRx.exec(staticHtml))) {
      if (seenIds.has(idM[1])) dupIds.push(idM[1]);
      seenIds.add(idM[1]);
    }
    if (dupIds.length) {
      throw new Error(`PRE-PUSH HTML ENGELİ: index.html statik DOM içinde tekrarlı id bulundu: ${dupIds.join(", ")}`);
    }
  }
}

async function readRawGitHubFile(env, filePath, ref = "main") {
  const cleanPath = filePath.replace(/^\/+/, "");
  const hdrs = {
    "Authorization": `Bearer ${env.GITHUB_PAT}`,
    "Accept": "application/vnd.github.raw+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "ShiftPay-MCP-Worker/2.0"
  };
  const res = await fetch(
    `https://api.github.com/repos/${GH_OWNER}/${GH_REPO}/contents/${encodeURIComponent(cleanPath).replace(/%2F/g, "/")}?ref=${encodeURIComponent(ref)}`,
    { headers: hdrs }
  );
  if (res.ok) {
    return await res.text();
  }
  // Automatic Git Blob fallback for files > 1 MB
  if (res.status === 403 || res.status === 422) {
    const tree = await ghReq(env, `/git/trees/${encodeURIComponent(ref)}?recursive=1`);
    const entry = (tree.tree || []).find(t => t.path === cleanPath && t.type === "blob");
    if (entry?.sha) {
      const bRes = await fetch(`https://api.github.com/repos/${GH_OWNER}/${GH_REPO}/git/blobs/${entry.sha}`, { headers: hdrs });
      if (bRes.ok) return await bRes.text();
    }
  }
  const errTxt = await res.text();
  throw new Error(`Dosya okunamadı (${cleanPath} @ ${ref}) -> ${res.status}: ${errTxt.slice(0, 400)}`);
}

async function buildLiveDomSummary(targetUrl) {
  const lines = [];
  try {
    const hRes = await fetch(targetUrl, { cf: { cacheTtl: 0 } });
    const html = await hRes.text();
    const mTitle = html.match(/<title[^>]*>([^<]*)<\/title>/i);
    const mVer = html.match(/APP_VER\s*=\s*'([^']+)'/);
    lines.push(`• Canlı HTML HTTP: ${hRes.status} (${html.length} karakter, title="${mTitle ? mTitle[1].trim() : "?"}", APP_VER="${mVer ? mVer[1] : "?"}")`);
  } catch (e) {
    lines.push(`• Canlı HTML kontrol hatası: ${e.message}`);
  }
  try {
    const rRes = await fetch(`${LIVE_URL}robots.txt?t=${Date.now()}`, { cf: { cacheTtl: 0 } });
    const rTxt = (await rRes.text()).trim().replace(/\s+/g, " ");
    lines.push(`• robots.txt: ${rRes.status} (${rRes.headers.get("content-type") || "?"}) -> ${rTxt.slice(0, 80)}`);
  } catch (_) {}
  return lines.join("\n");
}

async function captureRealtimeExternal(targetUrl, isMobile, width, height, scheme) {
  // 1. Primary real-time engine: Google PageSpeed Insights v5 (runs real headless Chrome on Google infrastructure, free, 0 auth)
  try {
    const psiUrl = `https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=${encodeURIComponent(targetUrl)}&strategy=${isMobile ? "mobile" : "desktop"}&category=performance`;
    const pRes = await fetch(psiUrl);
    if (pRes.ok) {
      const pJson = await pRes.json();
      const dataUri =
        pJson?.lighthouseResult?.audits?.["final-screenshot"]?.details?.data ||
        pJson?.lighthouseResult?.fullPageScreenshot?.screenshot?.data;
      if (typeof dataUri === "string") {
        const m = dataUri.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
        if (m) {
          return {
            b64: m[2],
            mimeType: m[1],
            byteApprox: Math.floor((m[2].length * 3) / 4),
            engine: "Google PageSpeed Gerçek Chrome"
          };
        }
      }
    }
  } catch (_) {}

  // 2. Secondary real-time engine: WordPress mShots Chromium service
  try {
    const msUrl = `https://s0.wp.com/mshots/v1/${encodeURIComponent(targetUrl)}?w=${width}&h=${height}`;
    for (let attempt = 0; attempt < 2; attempt++) {
      const mRes = await fetch(msUrl, { redirect: "follow" });
      const ct = (mRes.headers.get("content-type") || "").toLowerCase();
      if (mRes.ok && ct.startsWith("image/") && !ct.includes("gif")) {
        const u8 = new Uint8Array(await mRes.arrayBuffer());
        if (u8.byteLength > 4500) {
          return {
            b64: b64FromBytes(u8),
            mimeType: ct.split(";")[0].trim(),
            byteApprox: u8.byteLength,
            engine: "WordPress mShots Chromium"
          };
        }
      }
      if (attempt === 0) await new Promise(r => setTimeout(r, 1500));
    }
  } catch (_) {}

  // 3. Tertiary engine: Microlink API
  try {
    const mlParams = new URLSearchParams({
      url: targetUrl,
      screenshot: "true",
      "viewport.width": String(width),
      "viewport.height": String(height),
      "viewport.deviceScaleFactor": "1",
      "viewport.isMobile": isMobile ? "true" : "false",
      colorScheme: scheme
    });
    const mlRes = await fetch(`https://api.microlink.io/?${mlParams.toString()}`);
    if (mlRes.ok) {
      const mlJson = await mlRes.json();
      if (mlJson?.data?.screenshot?.url) {
        const r = await fetch(mlJson.data.screenshot.url);
        if (r.ok) {
          const u8 = new Uint8Array(await r.arrayBuffer());
          if (u8.byteLength > 2000) {
            return {
              b64: b64FromBytes(u8),
              mimeType: (r.headers.get("content-type") || "image/png").split(";")[0].trim(),
              byteApprox: u8.byteLength,
              engine: "Microlink Chromium"
            };
          }
        }
      }
    }
  } catch (_) {}

  // 4. Quaternary engine: Thum.io
  try {
    const thumUrl = `https://image.thum.io/get/png/viewportWidth/${width}/width/${width}/crop/${height}/noanimate/${targetUrl}`;
    const tRes = await fetch(thumUrl);
    if (tRes.ok && (tRes.headers.get("content-type") || "").includes("image")) {
      const u8 = new Uint8Array(await tRes.arrayBuffer());
      if (u8.byteLength > 2000) {
        return {
          b64: b64FromBytes(u8),
          mimeType: "image/png",
          byteApprox: u8.byteLength,
          engine: "Thum.io Chromium"
        };
      }
    }
  } catch (_) {}

  return null;
}

async function runTool(name, args, env) {
  args = args || {};

  if (name === "live_site_visual_check") {
    const isMobile = args.device === "mobile";
    const devKey = isMobile ? "mobile" : "desktop";
    const scheme = args.color_scheme === "light" ? "light" : "dark";
    const validTabs = ["wk", "brk", "yr", "cal", "settings", "demo_wk", "demo_yr"];
    const tab = validTabs.includes(args.tab) ? args.tab : "wk";
    const width = isMobile ? 390 : 1280;
    const height = isMobile ? 844 : 820;
    const baseTarget = args.url || LIVE_URL;
    const isDefaultUrl = !args.url || args.url === LIVE_URL || args.url === "https://shiftpay-app.pages.dev";

    // 1. Live version.json & optional DOM/robots summary directly from edge
    let verInfo = "bilinmiyor";
    try {
      const vRes = await fetch(`${LIVE_URL}version.json?t=${Date.now()}`, { cf: { cacheTtl: 0 } });
      verInfo = `${vRes.status} -> ${(await vRes.text()).trim()}`;
    } catch (e) {
      verInfo = `hata: ${e.message}`;
    }
    const domExtra = args.include_dom_summary ? `\n${await buildLiveDomSummary(baseTarget)}` : "";

    // 2. Primary: Read real Google Chrome headless PNG captured by Post-Deploy CI in native Cloudflare KV (0 rate limit, instant, supports dark+light & all tabs!)
    if (isDefaultUrl && env.KV && !args.fresh) {
      const candidateKeys = [
        `live_shot_${devKey}_${scheme}_${tab}`,
        `live_shot_${devKey}_dark_${tab}`,
        `live_shot_${devKey}_${scheme}_wk`,
        `live_shot_${devKey}`
      ];
      let matchedKey = null;
      let buf = null;
      for (const k of candidateKeys) {
        const b = await env.KV.get(k, "arrayBuffer");
        if (b && b.byteLength > 1000) {
          matchedKey = k;
          buf = b;
          break;
        }
      }
      if (buf) {
        const metaRaw = await env.KV.get("live_shot_meta", "text");
        const u8 = new Uint8Array(buf);
        const exactNote = matchedKey === `live_shot_${devKey}_${scheme}_${tab}`
          ? `${devKey} · ${scheme} · ${tab}`
          : `${matchedKey} (en yakın eşleşme)`;
        return {
          content: [
            {
              type: "text",
              text: `✅ Canlı Site Görsel Kontrolü (${isMobile ? "Telefon 390x844" : "Masaüstü 1280x820"} — Google Chrome Gerçek Render PNG)\n• Görünüm: ${exactNote}\n• URL: ${LIVE_URL}\n• Canlı version.json: ${verInfo}\n• Çekim Bilgisi: ${metaRaw || "son yayın"}\n• Görsel Boyutu: ${u8.byteLength} bayt${domExtra}`
            },
            {
              type: "image",
              data: b64FromBytes(u8),
              mimeType: "image/png"
            }
          ]
        };
      }
    }

    // 3. Real-time external browser fallback (for fresh=true, custom URLs, or empty KV)
    const sep = baseTarget.includes("?") ? "&" : "?";
    const targetUrl = `${baseTarget}${sep}_cb=${Date.now()}`;
    const ext = await captureRealtimeExternal(targetUrl, isMobile, width, height, scheme);
    if (ext) {
      return {
        content: [
          {
            type: "text",
            text: `✅ Canlı Site Anlık Görsel Kontrolü (${isMobile ? "Telefon 390x844" : "Masaüstü 1280x820"} — ${ext.engine})\n• URL: ${targetUrl}\n• Canlı version.json: ${verInfo}\n• Görsel Boyutu: ~${ext.byteApprox} bayt${domExtra}`
          },
          {
            type: "image",
            data: ext.b64,
            mimeType: ext.mimeType
          }
        ]
      };
    }

    const fallbackDom = domExtra || `\n${await buildLiveDomSummary(baseTarget)}`;
    return {
      content: [{
        type: "text",
        text: `Canlı version.json: ${verInfo}${fallbackDom}\nAnlık ekran görüntüsü alınamadı; son CI yayını tamamlandığında KV üzerinden otomatik hazır olur.`
      }]
    };
  }

  if (name === "github_read_file") {
    const ref = args.ref || "main";
    const p = (args.path || "").replace(/^\/+/, "");
    if (!p) {
      const items = await ghReq(env, `/contents?ref=${encodeURIComponent(ref)}`);
      const list = Array.isArray(items) ? items.map(x => `${x.type === "dir" ? "📁" : "📄"} ${x.path} (${x.size || 0} B)`).join("\n") : JSON.stringify(items);
      return { content: [{ type: "text", text: list }] };
    }
    if (!p.includes(".") || p.endsWith("/")) {
      const meta = await ghReq(env, `/contents/${p.replace(/\/+$/, "")}?ref=${encodeURIComponent(ref)}`);
      if (Array.isArray(meta)) {
        const list = meta.map(x => `${x.type === "dir" ? "📁" : "📄"} ${x.path} (${x.size || 0} B)`).join("\n");
        return { content: [{ type: "text", text: list }] };
      }
    }
    const text = await readRawGitHubFile(env, p, ref);
    const lines = text.split("\n");
    const total = lines.length;
    const s = Math.max(1, args.start_line || 1);
    const e = Math.min(total, args.end_line || Math.min(total, s + 299));
    const numbered = lines.slice(s - 1, e).map((ln, idx) => `${s + idx}: ${ln}`).join("\n");
    return {
      content: [{
        type: "text",
        text: `📄 ${p} (@${ref}) — Satır ${s}..${e} / Toplam ${total} satır:\n\n${numbered}`
      }]
    };
  }

  if (name === "github_search_code") {
    const p = (args.path || "index.html").replace(/^\/+/, "");
    const text = await readRawGitHubFile(env, p, "main");
    const lines = text.split("\n");
    const ctx = Math.min(10, Math.max(0, args.context_lines ?? 3));
    const maxM = Math.min(60, Math.max(1, args.max_matches ?? 25));
    let re;
    try {
      re = new RegExp(args.query, "i");
    } catch (_) {
      re = new RegExp(args.query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    }
    const out = [];
    for (let i = 0; i < lines.length; i++) {
      if (re.test(lines[i])) {
        const a = Math.max(0, i - ctx);
        const b = Math.min(lines.length - 1, i + ctx);
        const block = [];
        for (let k = a; k <= b; k++) {
          block.push(`${k === i ? ">>>" : "   "} ${k + 1}: ${lines[k].slice(0, 260)}`);
        }
        out.push(block.join("\n"));
        if (out.length >= maxM) break;
      }
    }
    return {
      content: [{
        type: "text",
        text: out.length
          ? `🔍 ${p} içinde "${args.query}" için ${out.length} eşleşme bulundu:\n\n${out.join("\n---\n")}`
          : `🔍 ${p} içinde "${args.query}" için eşleşme bulunamadı.`
      }]
    };
  }

  if (name === "github_edit_and_push") {
    const branch = args.branch || "main";
    const edits = Array.isArray(args.edits) ? args.edits : [];
    const fullFiles = Array.isArray(args.files) ? args.files : [];
    if (!edits.length && !fullFiles.length) {
      throw new Error("En az bir 'edits' veya 'files' öğesi verilmelidir.");
    }

    const plannedPaths = [
      ...fullFiles.map(f => (f.path || "").replace(/^\/+/, "")),
      ...edits.map(e => (e.path || "").replace(/^\/+/, ""))
    ];
    const touchesCode = plannedPaths.some(p => /^(index\.html|sw\.js|server\/.*\.js|firestore\.rules|automation\/.*\.js)$/.test(p));
    if (touchesCode) {
      validateAuditChecklist(args.audit_checklist);
    }

    const refData = await ghReq(env, `/git/ref/heads/${branch}`);
    const latestCommitSha = refData.object.sha;
    const commitData = await ghReq(env, `/git/commits/${latestCommitSha}`);
    const baseTreeSha = commitData.tree.sha;

    const fileMap = new Map();
    for (const f of fullFiles) {
      fileMap.set(f.path.replace(/^\/+/, ""), f.content);
    }
    for (const ed of edits) {
      const p = ed.path.replace(/^\/+/, "");
      if (!fileMap.has(p)) {
        fileMap.set(p, await readRawGitHubFile(env, p, latestCommitSha));
      }
      const cur = fileMap.get(p);
      if (!cur.includes(ed.old_text)) {
        throw new Error(`'${p}' dosyasında aranan old_text bulunamadı! İlk 120 karakter: ${ed.old_text.slice(0, 120)}`);
      }
      fileMap.set(p, cur.replace(ed.old_text, () => ed.new_text));
    }

    await validatePrePushIntegrity(env, latestCommitSha, fileMap, !!args.allow_same_version);

    const treeItems = [];
    for (const [p, content] of fileMap.entries()) {
      const blob = await ghReq(env, `/git/blobs`, {
        method: "POST",
        body: { content: b64FromUtf8(content), encoding: "base64" }
      });
      treeItems.push({ path: p, mode: "100644", type: "blob", sha: blob.sha });
    }

    const newTree = await ghReq(env, `/git/trees`, {
      method: "POST",
      body: { base_tree: baseTreeSha, tree: treeItems }
    });
    const newCommit = await ghReq(env, `/git/commits`, {
      method: "POST",
      body: {
        message: args.commit_message,
        tree: newTree.sha,
        parents: [latestCommitSha]
      }
    });
    await ghReq(env, `/git/refs/heads/${branch}`, {
      method: "PATCH",
      body: { sha: newCommit.sha, force: false }
    });

    // Wait up to ~24s for GitHub Actions Pre-Deploy Safety Guard (node automation/adversarial_audit.js — 4,690+ tests!)
    let guardNote = "⏳ GitHub Actions tetiklendi; kullanıcıya 'tamam' demeden önce MUTLAKA 'github_ci_status' (wait_for_completion:true) ve 'live_site_visual_check' (desktop + mobile) çağır!";
    if (touchesCode && branch === "main") {
      for (let poll = 0; poll < 8; poll++) {
        await new Promise(r => setTimeout(r, 3000));
        try {
          const runs = await ghReq(env, `/actions/runs?head_sha=${newCommit.sha}&per_page=5`);
          const deployRun = (runs.workflow_runs || []).find(w => /Deploy ShiftPay/i.test(w.name || "")) || (runs.workflow_runs || [])[0];
          if (!deployRun) continue;
          const jobsRes = await ghReq(env, `/actions/runs/${deployRun.id}/jobs`);
          const job = jobsRes.jobs?.[0];
          const steps = job?.steps || [];
          const guardStep = steps.find(s => /Pre-Deploy Safety Guard/i.test(s.name || ""));
          if (deployRun.conclusion === "failure" || job?.conclusion === "failure" || guardStep?.conclusion === "failure") {
            const logExcerpt = job?.id ? await fetchFailedJobLogExcerpt(env, job.id) : "";
            return {
              isError: true,
              content: [{
                type: "text",
                text: `❌ YAYIN CI TARAFINDAN REDDEDİLDİ! (Commit ${newCommit.sha.slice(0, 7)} main dalında fakat Pre-Deploy Safety Guard / adversarial_audit.js HATA VERDİĞİ İÇİN CANLI SİTEYE YAYINLANMADI!)\n\n• Başarısız Çalışma: Run #${deployRun.run_number}\n• Hata Çıktısı (adversarial_audit.js / CI):\n${logExcerpt || "(detay için github_ci_status çağır)"}\n\n⚠️ KULLANICIYA ASLA 'TAMAM OLDU' DEME! Yukarıdaki [FAIL] satırını incele, hatayı kökünden düzeltip yeni sürümle tekrar gönder!`
              }]
            };
          }
          if (deployRun.status === "completed" && deployRun.conclusion === "success") {
            guardNote = `✅ GitHub Actions Run #${deployRun.run_number} TAMAMEN BAŞARILI (Pre-Deploy Safety Guard + adversarial_audit.js 4.690+ test + Cloudflare Pages/Worker + Firebase yayınlandı)! Şimdi 'live_site_visual_check' (desktop + mobile) ile canlı görüntüyü gözünle doğrula.`;
            break;
          }
          if (guardStep?.conclusion === "success") {
            guardNote = `✅ Pre-Deploy Safety Guard & adversarial_audit.js (4.690+ çalışma zamanı testi) BAŞARIYLA GEÇTİ! Cloudflare yayını tamamlanıyor (~15 sn); şimdi 'github_ci_status' (wait_for_completion:true) ve 'live_site_visual_check' (desktop + mobile) ile canlı yayını doğrula.`;
            break;
          }
        } catch (_) {}
      }
    }

    return {
      content: [{
        type: "text",
        text: `✅ GitHub '${branch}' dalına commit atıldı!\n• Commit SHA: ${newCommit.sha.slice(0, 7)} (${newCommit.sha})\n• Değişen Dosyalar (${fileMap.size}): ${Array.from(fileMap.keys()).join(", ")}\n• CI & Test Durumu: ${guardNote}`
      }]
    };
  }

  if (name === "github_ci_status") {
    if (args?.wait_for_completion) {
      for (let w = 0; w < 8; w++) {
        const chk = await ghReq(env, `/actions/runs?per_page=2`);
        const r0 = (chk.workflow_runs || [])[0];
        if (!r0 || r0.status === "completed") break;
        await new Promise(res => setTimeout(res, 3000));
      }
    }
    const runs = await ghReq(env, `/actions/runs?per_page=3`);
    const top = (runs.workflow_runs || []).slice(0, 3);
    const includeLogs = args?.include_failure_logs !== false;
    const lines = [];
    for (const r of top) {
      let stepSummary = "";
      let failLog = "";
      try {
        const jobs = await ghReq(env, `/actions/runs/${r.id}/jobs`);
        const job = jobs.jobs?.[0];
        const steps = job?.steps || [];
        stepSummary = steps.map(s => `    ${s.conclusion === "success" ? "✓" : s.conclusion === "failure" ? "✗" : s.status === "in_progress" ? "⏳" : s.conclusion || s.status} ${s.name}`).join("\n");
        if (includeLogs && (r.conclusion === "failure" || job?.conclusion === "failure") && job?.id) {
          const ex = await fetchFailedJobLogExcerpt(env, job.id);
          if (ex) failLog = `\n    --- HATA LOGU (Run #${r.run_number}) ---\n${ex.split("\n").map(l => "    " + l).join("\n")}`;
        }
      } catch (_) {}
      lines.push(`• Run #${r.run_number} (${r.head_sha.slice(0, 7)} — "${r.display_title}"): status=${r.status}, conclusion=${r.conclusion || "devam ediyor"}\n${stepSummary}${failLog}`);
    }
    if (args?.include_secrets_list) {
      const sec = await ghReq(env, `/actions/secrets`);
      const sNames = (sec.secrets || []).map(s => `${s.name} (güncelleme: ${s.updated_at})`).join(", ");
      lines.push(`\n🔐 Kayıtlı GitHub Actions Secret'ları: ${sNames}`);
    }
    return { content: [{ type: "text", text: lines.join("\n\n") }] };
  }

  if (name === "cloudflare_manage") {
    const worker = args.worker_name || CF_PROD_WORKER;
    const act = args.action;

    if (act === "get_schedules") {
      const r = await cfReq(env, `/accounts/${CF_ACCOUNT}/workers/scripts/${worker}/schedules`);
      return { content: [{ type: "text", text: `⏱️ Worker '${worker}' Cron Zamanlayıcıları:\n${JSON.stringify(r.result, null, 2)}` }] };
    }
    if (act === "set_schedules") {
      const body = (args.cron_expressions || []).map(c => ({ cron: c }));
      const r = await cfReq(env, `/accounts/${CF_ACCOUNT}/workers/scripts/${worker}/schedules`, { method: "PUT", body });
      return { content: [{ type: "text", text: `✅ Worker '${worker}' Cron güncellendi:\n${JSON.stringify(r.result, null, 2)}` }] };
    }
    if (act === "list_secrets") {
      const r = await cfReq(env, `/accounts/${CF_ACCOUNT}/workers/scripts/${worker}/secrets`);
      const names = (r.result || []).map(s => `• ${s.name} (${s.type})`);
      return { content: [{ type: "text", text: `🔐 Worker '${worker}' Secret İsimleri:\n${names.join("\n") || "(yok)"}` }] };
    }
    if (act === "put_secret") {
      if (!args.secret_name || args.secret_value === undefined) throw new Error("secret_name ve secret_value zorunludur.");
      await cfReq(env, `/accounts/${CF_ACCOUNT}/workers/scripts/${worker}/secrets`, {
        method: "PUT",
        body: { name: args.secret_name, text: String(args.secret_value), type: "secret_text" }
      });
      return { content: [{ type: "text", text: `✅ Worker '${worker}' üzerinde '${args.secret_name}' gizli anahtarı güvenli şekilde güncellendi!` }] };
    }
    if (act === "delete_secret") {
      if (!args.secret_name) throw new Error("secret_name zorunludur.");
      await cfReq(env, `/accounts/${CF_ACCOUNT}/workers/scripts/${worker}/secrets/${encodeURIComponent(args.secret_name)}`, { method: "DELETE" });
      return { content: [{ type: "text", text: `🗑️ Worker '${worker}' üzerinden '${args.secret_name}' silindi.` }] };
    }
    // Native env.KV operations — runs directly on Cloudflare Edge without REST token scope limits (0 401s!)
    if (act === "kv_list") {
      if (!env.KV) throw new Error("KV binding tanımlı değil.");
      const opts = {};
      if (args.kv_prefix) opts.prefix = String(args.kv_prefix);
      const list = await env.KV.list(opts);
      return {
        content: [{
          type: "text",
          text: `📦 KV Anahtarları (${(list.keys || []).length}, list_complete=${list.list_complete}):\n${JSON.stringify(list.keys, null, 2)}`
        }]
      };
    }
    if (act === "kv_get") {
      if (!env.KV) throw new Error("KV binding tanımlı değil.");
      if (!args.kv_key) throw new Error("kv_key zorunludur.");
      if (args.kv_key.startsWith("live_shot_") && args.kv_key !== "live_shot_meta") {
        const buf = await env.KV.get(args.kv_key, "arrayBuffer");
        if (!buf) return { content: [{ type: "text", text: `KV anahtarı bulunamadı: ${args.kv_key}` }] };
        const u8 = new Uint8Array(buf);
        return {
          content: [
            { type: "text", text: `🖼️ KV Görsel Anahtarı '${args.kv_key}' (${u8.byteLength} bayt PNG):` },
            { type: "image", data: b64FromBytes(u8), mimeType: "image/png" }
          ]
        };
      }
      const val = await env.KV.get(args.kv_key, "text");
      return { content: [{ type: "text", text: val === null ? `(KV anahtarı bulunamadı: ${args.kv_key})` : val }] };
    }
    if (act === "kv_put") {
      if (!env.KV) throw new Error("KV binding tanımlı değil.");
      if (!args.kv_key) throw new Error("kv_key zorunludur.");
      await env.KV.put(args.kv_key, String(args.kv_value ?? ""));
      return { content: [{ type: "text", text: `✅ KV '${args.kv_key}' yerel bağlantı (env.KV) üzerinden kaydedildi.` }] };
    }
    if (act === "kv_delete") {
      if (!env.KV) throw new Error("KV binding tanımlı değil.");
      if (!args.kv_key) throw new Error("kv_key zorunludur.");
      await env.KV.delete(args.kv_key);
      return { content: [{ type: "text", text: `🗑️ KV '${args.kv_key}' yerel bağlantı (env.KV) üzerinden silindi.` }] };
    }
    if (act === "pages_deployments") {
      const r = await cfReq(env, `/accounts/${CF_ACCOUNT}/pages/projects/shiftpay-app/deployments?per_page=5`);
      const items = (r.result || []).map(d =>
        `• ${d.id?.slice(0, 8)} | ${d.created_on} | env=${d.environment} | stage=${d.latest_stage?.name}:${d.latest_stage?.status} | url=${d.url}`
      );
      return { content: [{ type: "text", text: `🚀 Cloudflare Pages (shiftpay-app) Son Yayınlar:\n${items.join("\n") || "(yok)"}` }] };
    }
    if (act === "prod_worker_health") {
      const out = [];
      try {
        const r1 = await fetch(`${PROD_WORKER_URL}/api/vapid`);
        const b1 = (await r1.text()).slice(0, 200); out.push(/1042/.test(b1) ? '• Bildirim sunucusu: buradan ölçülemez (1042: worker\'lar birbirini workers.dev adresinden çağıramaz, arıza değildir). Dışarıdan GET / ile veya get_schedules ile kontrol et.' : `• GET /api/vapid -> ${r1.status}: ${b1}`);
      } catch (e) {
        out.push(`• GET /api/vapid hata: ${e.message}`);
      }
      try {
        const r2 = await fetch(`${LIVE_URL}version.json?t=${Date.now()}`, { cf: { cacheTtl: 0 } });
        out.push(`• GET Pages /version.json -> ${r2.status}: ${(await r2.text()).trim()}`);
      } catch (e) {
        out.push(`• GET Pages /version.json hata: ${e.message}`);
      }
      return { content: [{ type: "text", text: `🩺 Canlı Servis Sağlık Kontrolü:\n${out.join("\n")}` }] };
    }
  }

  if (name === "firebase_manage") {
    const tok = await getGoogleAccessToken(env.FIREBASE_SA_JSON);
    const hdrs = { "Authorization": `Bearer ${tok}`, "Content-Type": "application/json" };
    const col = args.collection || "sync";
    const act = args.action;

    if (act === "get_rules") {
      const rel = await (await fetch(`https://firebaserules.googleapis.com/v1/projects/${FB_PROJECT}/releases/cloud.firestore`, { headers: hdrs })).json();
      const rs = await (await fetch(`https://firebaserules.googleapis.com/v1/${rel.rulesetName}`, { headers: hdrs })).json();
      const content = rs?.source?.files?.[0]?.content || "";
      return { content: [{ type: "text", text: `🔥 Aktif Ruleset: ${rel.rulesetName}\n\n${content}` }] };
    }
    if (act === "publish_rules") {
      if (!args.rules_content) throw new Error("rules_content zorunludur.");
      const tRes = await (await fetch(`https://firebaserules.googleapis.com/v1/projects/${FB_PROJECT}:test`, {
        method: "POST",
        headers: hdrs,
        body: JSON.stringify({ source: { files: [{ name: "firestore.rules", content: args.rules_content }] }, testSuite: { testCases: [] } })
      })).json();
      const errs = (tRes.issues || []).filter(i => i.severity === "ERROR");
      if (errs.length) throw new Error(`Firestore kural derleme hatası: ${JSON.stringify(errs)}`);

      const cRes = await (await fetch(`https://firebaserules.googleapis.com/v1/projects/${FB_PROJECT}/rulesets`, {
        method: "POST",
        headers: hdrs,
        body: JSON.stringify({ source: { files: [{ name: "firestore.rules", content: args.rules_content }] } })
      })).json();
      await fetch(`https://firebaserules.googleapis.com/v1/projects/${FB_PROJECT}/releases/cloud.firestore`, {
        method: "PATCH",
        headers: hdrs,
        body: JSON.stringify({ release: { name: `projects/${FB_PROJECT}/releases/cloud.firestore`, rulesetName: cRes.name } })
      });
      return { content: [{ type: "text", text: `✅ Yeni Firestore kuralları yayınlandı: ${cRes.name}` }] };
    }
    if (act === "list_docs") {
      const sz = Math.min(100, Math.max(1, args.page_size || 25));
      const r = await fetch(`https://firestore.googleapis.com/v1/projects/${FB_PROJECT}/databases/(default)/documents/${col}?pageSize=${sz}`, { headers: hdrs });
      const j = await r.json();
      const docs = (j.documents || []).map(d => {
        const id = d.name.split("/").pop();
        const cLen = (d.fields?.c?.stringValue || "").length;
        const uVal = d.fields?.u?.integerValue || "0";
        return `• ${id} (şifreli veri boyutu: ${cLen} B, u: ${uVal}, updateTime: ${d.updateTime})`;
      });
      return { content: [{ type: "text", text: `🔥 Firestore '${col}' Koleksiyonu (${docs.length} belge):\n${docs.join("\n") || "(boş)"}` }] };
    }
    if (act === "get_doc") {
      if (!args.doc_id) throw new Error("doc_id zorunludur.");
      const r = await fetch(`https://firestore.googleapis.com/v1/projects/${FB_PROJECT}/databases/(default)/documents/${col}/${encodeURIComponent(args.doc_id)}`, { headers: hdrs });
      if (r.status === 404) return { content: [{ type: "text", text: `Belge bulunamadı (404): ${col}/${args.doc_id}` }] };
      const d = await r.json();
      const cLen = (d.fields?.c?.stringValue || "").length;
      return { content: [{ type: "text", text: `Belge: ${col}/${args.doc_id}\nupdateTime: ${d.updateTime}\nşifreli c uzunluğu: ${cLen} B\nu: ${d.fields?.u?.integerValue}` }] };
    }
    if (act === "delete_doc") {
      if (!args.doc_id) throw new Error("doc_id zorunludur.");
      const r = await fetch(`https://firestore.googleapis.com/v1/projects/${FB_PROJECT}/databases/(default)/documents/${col}/${encodeURIComponent(args.doc_id)}`, {
        method: "DELETE",
        headers: hdrs
      });
      if (!r.ok && r.status !== 404) {
        throw new Error(`Silme hatası (${r.status}): ${await r.text()}`);
      }
      return { content: [{ type: "text", text: `🗑️ Firestore '${col}/${args.doc_id}' belgesi yönetici yetkisiyle kalıcı olarak silindi!` }] };
    }
  }

  throw new Error(`Bilinmeyen araç: ${name}`);
}

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, Accept, Mcp-Session-Id, MCP-Protocol-Version",
  "Access-Control-Expose-Headers": "Mcp-Session-Id"
};

async function handleJsonRpcMessage(msg, env) {
  if (!msg || typeof msg !== "object") {
    return { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid Request" } };
  }
  const { id, method, params } = msg;
  if (id === undefined || (id === null && typeof method === "string" && method.startsWith("notifications/"))) {
    return null;
  }
  if (method === "initialize") {
    const clientVer = params?.protocolVersion;
    const negotiated = clientVer === "2024-11-05" ? "2024-11-05" : "2025-03-26";
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: negotiated,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "shiftpay-tam-yetki", version: "3.0.0" },
        instructions: [
          "ShiftPay 7/24 Tam Yetkili Bulut MCP Sunucusu (v3.0 — Zorunlu Antigravity Mühendislik Disiplini).",
          "ZORUNLU KURALLAR (İSTİSNASIZ UYGULA):",
          "1. ÖNCE OKU: Her görev başında github_read_file ile CLAUDE.md (§0 ve §4), AI-HANDOFF.md (en üstteki son 3 kayıt) ve AI-CONTEXT.md dosyalarını oku.",
          "2. KAFADAN OKUYUP 'SORUN YOK' DEMEK YASAKTIR: İster özellik geliştir ister hata ara, asla sadece tek günü, tek dili veya mutlu yolu okuyup geçiştirme! Her işte uygulamanın tamamını 7 genel çapraz boyutta incele:",
          "   (a) 7 Gün × Saat Dilimi: Pzt-Çar vs Perşembe maaş günü (güncellendi/güncellenmedi) vs Cum-Paz (maaş günü geçtikten sonrası!), vardiya öncesi/ortası/sonrası ve gece yarısı (22:00-06:00) vardiyaları;",
          "   (b) Takvim Sınırları: Ay sonu, Hafta 53 (28 Aralık — çalışma eski yılda, +10 gün ödeme yeni yılda!), 2026->2027 yıl geçişi, resmî tatil vs 31 Aralık gibi resmî olmayan günler;",
          "   (c) 5 Kullanıcı Profili: Sıfır verili yeni kullanıcı, sadece vardiyalı bordrosuz, tek bordrolu, çok yıllı 10+ bordrolu ve eski sürümden kilitli/eksik alanlı (ör. rateSetW olmayan lock.rate=1) kullanıcı;",
          "   (d) Kardeş Fonksiyon & Kart Mutabakatı: Aynı veriyi okuyan tüm fonksiyon ve kartların (SET, sumEntries, calcPay, weekResult, netWithExtra, hoursToGoal, slipFacts<->slipRates, autoFromSlips, calibFit, renderHero/Days/Goal/Break/SlipChk/Cal/SavGoal, renderMonth<->renderYear, pbPull<->toggleOff/holNo, repDayCards/repCalcPack) tam uyumu;",
          "   (e) Geçmiş Bordro & Tercih Dokunulmazlığı: Ayar/ücret/vergi değiştiğinde PDF bordrolu geçmiş haftaların 'bordro - tahmin' farkının (slipGap) 0,00€ bile kaymaması ve userEdited+u damgası;",
          "   (f) Tam Birleşik Cümle & İki Dil (TR + EN): 0, 1, 2, 5, 7, 14, 30 ve uç değerler için birleşmiş tam cümlelerde tekrarlı kelime ('5 gün sonra sonra'), tekil/çoğul ('1 wks', '1 days'), NaN/undefined ve İngilizce modda Türkçe sızıntı ('Sonra sor', 'Kutsal Friday') olmaması;",
          "   (g) Zorunlu CI & Görsel Kanıt: github_edit_and_push somut audit_checklist ve 7 dosya sürüm eşitlemesi olmadan push'u reddeder ve push sonrası GitHub Actions adversarial_audit.js (4.690+ çalışma zamanı testi) sonucunu bekler. github_ci_status(wait_for_completion:true) 'success' olmadan ve live_site_visual_check (desktop + mobile) ile canlı görüntüyü gözünle doğrulamadan kullanıcıya ASLA 'tamam' deme!"
        ].join("\n")
      }
    };
  }
  if (method === "ping") {
    return { jsonrpc: "2.0", id, result: {} };
  }
  if (method === "tools/list") {
    return { jsonrpc: "2.0", id, result: { tools: TOOLS } };
  }
  if (method === "tools/call") {
    try {
      const res = await runTool(params?.name, params?.arguments, env);
      return { jsonrpc: "2.0", id, result: res };
    } catch (err) {
      return {
        jsonrpc: "2.0",
        id,
        result: {
          isError: true,
          content: [{ type: "text", text: `❌ Hata (${params?.name}): ${err?.message || String(err)}` }]
        }
      };
    }
  }
  return { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } };
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS });
    }
    const url = new URL(request.url);
    const prefix = "/mcp/";
    if (!url.pathname.startsWith(prefix)) {
      return new Response("Not Found", { status: 404 });
    }
    const rest = url.pathname.slice(prefix.length);
    const slashIdx = rest.indexOf("/");
    const token = slashIdx === -1 ? rest : rest.slice(0, slashIdx);
    const subPath = slashIdx === -1 ? "" : rest.slice(slashIdx + 1).replace(/\/+$/, "");

    if (!env.MCP_PATH_SECRET || !timingSafeEq(token, env.MCP_PATH_SECRET)) {
      return new Response("Not Found", { status: 404 });
    }

    // Authenticated CI binary/text KV upload route: PUT /mcp/<MCP_PATH_SECRET>/kv-upload/<key>
    if (subPath.startsWith("kv-upload/") && request.method === "PUT") {
      const key = decodeURIComponent(subPath.slice("kv-upload/".length));
      if (!key || !env.KV) {
        return new Response(JSON.stringify({ ok: false, error: "Missing key or KV binding" }), {
          status: 400,
          headers: { ...CORS, "Content-Type": "application/json" }
        });
      }
      const ct = (request.headers.get("content-type") || "").toLowerCase();
      if (ct.startsWith("text/")) {
        const txt = await request.text();
        await env.KV.put(key, txt);
        return new Response(JSON.stringify({ ok: true, key, bytes: txt.length, type: "text" }), {
          status: 200,
          headers: { ...CORS, "Content-Type": "application/json" }
        });
      }
      const buf = await request.arrayBuffer();
      await env.KV.put(key, buf);
      return new Response(JSON.stringify({ ok: true, key, bytes: buf.byteLength, type: "binary" }), {
        status: 200,
        headers: { ...CORS, "Content-Type": "application/json" }
      });
    }

    // Authenticated live screenshot download route: GET /mcp/<MCP_PATH_SECRET>/kv-shot/<key>
    if (subPath.startsWith("kv-shot/") && request.method === "GET") {
      const key = decodeURIComponent(subPath.slice("kv-shot/".length));
      if (!key.startsWith("live_shot_") || !env.KV) {
        return new Response("Not Found", { status: 404, headers: CORS });
      }
      if (key === "live_shot_meta") {
        const meta = await env.KV.get(key, "text");
        return new Response(meta || "", {
          status: meta ? 200 : 404,
          headers: { ...CORS, "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }
        });
      }
      const buf = await env.KV.get(key, "arrayBuffer");
      if (!buf) return new Response("Not Found", { status: 404, headers: CORS });
      return new Response(buf, {
        status: 200,
        headers: { ...CORS, "Content-Type": "image/png", "Cache-Control": "no-store" }
      });
    }

    if (subPath !== "") {
      return new Response("Not Found", { status: 404, headers: CORS });
    }

    if (request.method === "DELETE") {
      return new Response(null, { status: 200, headers: CORS });
    }
    if (request.method === "GET") {
      return new Response("Method Not Allowed", { status: 405, headers: { ...CORS, "Allow": "POST, DELETE, OPTIONS" } });
    }
    if (request.method !== "POST") {
      return new Response("Method Not Allowed", { status: 405, headers: CORS });
    }

    let payload;
    try {
      payload = await request.json();
    } catch (_) {
      return new Response(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }), {
        status: 400,
        headers: { ...CORS, "Content-Type": "application/json" }
      });
    }

    if (Array.isArray(payload)) {
      const results = [];
      for (const item of payload) {
        const r = await handleJsonRpcMessage(item, env);
        if (r !== null) results.push(r);
      }
      if (!results.length) return new Response(null, { status: 202, headers: CORS });
      return new Response(JSON.stringify(results), {
        status: 200,
        headers: { ...CORS, "Content-Type": "application/json" }
      });
    }

    const reply = await handleJsonRpcMessage(payload, env);
    if (reply === null) {
      return new Response(null, { status: 202, headers: CORS });
    }
    return new Response(JSON.stringify(reply), {
      status: 200,
      headers: { ...CORS, "Content-Type": "application/json" }
    });
  }
};
