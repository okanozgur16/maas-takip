# CLAUDE.md — ShiftPay %100 Web Tabanlı Geliştirme Rehberi (Claude Pro / Claude Code Web & Antigravity)

> **Aktif Sürüm:** `2026-12-25-shiftpay-v193`  
> **Canlı PWA (Cloudflare Pages):** `https://shiftpay-app.pages.dev/`  
> **Canlı API & Push Sunucusu (Cloudflare Worker):** `https://summer-mode-6176.okan-counter.workers.dev`  
> **Canlı Şifreli Eşitleme Veritabanı (Firebase Firestore):** `maas-takip-sync` (`firestore.rules` + `firebase.json` + `.firebaserc`)  
> **Tek Doğru Kaynak (GitHub):** `https://github.com/okanozgur16/maas-takip` (`main` dalı)

Bu depo **%100 bulut/web tabanlı** çalışacak şekilde yapılandırılmıştır. Yerel bilgisayardaki hiçbir klasöre erişim gerekmez: tüm önyüz (`index.html`, `sw.js`), sunucu (`server/bildirim-worker.js`), otomasyon botları (`automation/*.py`) ve otomatik yayın hattı (`.github/workflows/deploy-cloudflare.yml`) doğrudan bu GitHub deposundadır.

> **🚨 HER İŞTEN ÖNCE ZORUNLU KONTROL (`AI-HANDOFF.md` EN ÜSTTEKİ AÇIK DENETİM NOTU):**  
> Kullanıcı senden herhangi bir özellik, düzeltme veya inceleme istediğinde **önce `AI-HANDOFF.md` ve `AI-CONTEXT.md` en üstündeki `🚨 AÇIK DENETİM BULGULARI` bölümünü oku!** Orada Antigravity denetiminden kalan açık maddeler varsa (`v193` sonrası 5 hesap/eşitleme/Jaaropgaaf bulgusu + 1 mobil `Döküm` UX notu) önce onları gözden geçir, ne gerekiyorsa kök nedenleriyle birlikte çöz, `adversarial_audit.js` + `army_100k.js` + `bug_memory.js` içine kalıcı test olarak ekle ve çözdüğün maddeleri `AI-HANDOFF.md` içinde `[ÇÖZÜLDÜ — v19X]` olarak işaretle.

---

## 0. ZORUNLU MÜHENDİSLİK DİSİPLİNİ — "KAFADAN OKUYUP SORUN YOK DEMEK YASAKTIR!" (Antigravity Standardı)

> **KRİTİK UYARI:** Sadece değiştirdiğin 5 satırı bugünün tarihiyle kafandan okuyup *"tamam, sorun yok, hiçbir şey bozulmayacak"* diye geçiştirmek **KESİNLİKLE YASAKTIR**. Her özellik, düzeltme, metin değişikliği veya ayar güncellemesinde **sadece şikayet edilen noktaya değil, uygulamanın tamamındaki yan etkilere** aşağıdaki **7 Genel Çapraz Boyut** üzerinden bakmak ve gerçekten simüle etmek zorundasın:

1. **7 Gün × Saat Dilimi Matrisi (Tek Günle Test Etme!):**
   - Yazdığın tarih/hafta/maaş günü/vardiya mantığını haftanın **tüm 7 günü** için ayrı ayrı dene: Pazartesi–Çarşamba (maaş günü Perşembe öncesi), **Perşembe** (maaş günü — güncelleme yapıldı vs yapılmadı) ve **Cuma–Cumartesi–Pazar** (maaş günü geçtikten sonrası!).
   - Vardiya durumlarını başlangıçtan önce (`Planlı`), vardiya ortasında (`Şu an çalışıyor`), bittikten sonra (`Tamamlandı`) ve gece yarısını aşan vardiyalarda (`22:00–06:00`) ayrı ayrı doğrula.
2. **Takvim Sınırları (Ay Sonu, Yıl Geçişi, Hafta 53, Tatiller):**
   - Ayın 1'i / 31'i, **Hafta 53 (`28 Aralık` — çalışma günleri eski yılda ama ödeme Perşembesi `+10 gün` yeni yılda!)**, 1 Ocak, 4 Ocak, 20 Ocak geçişleri ve resmî tatil (`official !== false`) ile resmî olmayan özel gün (`31 Aralık`) ayrımlarını her zaman test et.
   - Haftanın ait olduğu mali yıl her yerde ödeme gününe (`payYrOf` / `wYear` = PDF `slip.date` yılı veya `addDays(ws, 10)`) göre belirlenir; `Aylık Özet`, `Yıl Toplamları`, `SET().taxYear` ve `ytdByYear` birbiriyle çelişemez.
3. **Kullanıcı Veri Evreleri Matrisi (5 Farklı Kullanıcı Profili):**
   - Her ekranı şu 5 profilde patlamadan (`TypeError`, `NaN`, `undefined` olmadan) çalıştığını kanıtla:
     1. **Sıfır verili yeni kullanıcı** (`entries=[]`, `slips={}`, `ytd.asOf=""`),
     2. **Sadece vardiyası olan, hiç bordrosu olmayan kullanıcı**,
     3. **Tek bordrolu kullanıcı**,
     4. **Çok yıllı (`2026 + 2027`) ve 10+ bordrolu yoğun kullanıcı**,
     5. **Eski sürümden gelen kullanıcı** (`lock.rate=1` açık ama `rateSetW` alanı `undefined` olan, eski `vacation`/`manual` kaydı bulunan, kümülatif satırı eksik PDF yükleyen kullanıcı).
4. **Kardeş Fonksiyon & Çapraz Kart Mutabakatı:**
   - Bir kural veya veri alanı değiştiğinde onu okuyan **tüm kardeş fonksiyonları** kodda aratıp eşitle (`SET`, `sumEntries`, `calcPay`, `weekResult`, `netWithExtra`, `hoursToGoal`, `slipFacts` ↔ `slipRates`, `autoFromSlips`, `calibFit`, `renderHero`, `renderDays`, `renderGoal`, `renderBreak`, `renderSlipChk`, `renderCal`, `renderSavGoal`, `renderMonth` ↔ `renderYear`, `pbPull` ↔ `toggleOff`/`holNo`, `repDayCards`/`repCalcPack`).
5. **Geçmiş Bordro & Kullanıcı Tercihi Dokunulmazlığı:**
   - Geleceğe dönük bir ayar, saat ücreti kilidi veya vergi kuralı değiştiğinde, **PDF bordrosu yüklenmiş geçmiş haftaların** kendi bordro gerçekleri (`x.rate`, kesintiler) korunmalı ve `"bordro − tahmin"` farkı (`slipGap(w).d`) **`0,00€`** bile kaymamalıdır.
   - Kullanıcının elle yaptığı seçimler (`holNo`, `toggleOff`, `toggleCancel`, elle girilen vardiya) mutlaka `userEdited: true` ve `u: Date.now()` damgası taşımalı; Planbition veya eşitleme tarafından sessizce ezilmemelidir.
6. **Tam Birleşik Cümle & İki Dil (`TR` + `EN`) Çıktı Denetimi ("Komik Hata" Yasağı):**
   - `önEk + yardımcıFonksiyon(x) + sonEk` şeklinde kurulan her cümleyi `x = 0, 1, 2, 5, 7, 14, 30` değerleri için **birleşmiş tam metin olarak** hem Türkçe hem İngilizce (`tx()` çevirisi uygulandıktan sonra!) üretip oku.
   - `"5 gün sonra sonra"`, `"Bugün sonra hedefe ulaşırsın"`, `"in in 1 day"`, `"in Today"`, `"1 wks"`, `"1 days"`, `+-€`, `--€`, `NaN`, `undefined` veya İngilizce modda Türkçe kalan buton/etiket (`"Sonra sor"`, `"Kutsal Friday"` vb.) **asla** bulunamaz.
7. **Zorunlu Otomatik Çapraz Denetim Motoru & 110.000 Kişilik Ordu (`adversarial_audit.js` + `army_100k.js` + `.claude/` Stop Hook):**
   - Depoda **`.claude/settings.json` (`Stop` kancası → `automation/claude_stop_guard.js`)** ve **`.claude/skills/antigravity-mastery/SKILL.md`** aktif olarak kuruludur: bir özelliği (ör. yeni dil/font, yeni bordro satırı, üst çubuk/tema değişikliği) yaparken **offline `sw.js` önbelleğini**, **5 dilin tamamında (`tr/en/nl/pl/bg`) canlı DOM çıktısını ve tekrarsız başlıkları**, **simetrik oran öğrenmeyi (histerezis/takılı kalma yokluğunu)**, **`index.html` ↔ `automation/pdf_parser.py` eşliğini** ve **mobil `390×844` Hollanda silüeti/köprü/değirmen görünürlüğünü** kontrol etmeden işi bitiremezsin!
   - **Tek tohumla (`simulate_lines.js 1`) test etmek YASAKTIR!** Kabuk/Node erişimin olduğunda işi bitirmeden önce mutlaka:
     1. `node automation/bug_memory.js` (**hata hafızası**: çözülen her bordro hatasını buraya kaydet) ve `node automation/adversarial_audit.js` (**11.300+ çapraz çalışma zamanı & offline/5-dil/tema kilidi**)
     2. `node automation/army_100k.js` (**110.000 asker × 5 tümen**: çift motor maaş matematiği, gece yarısı/gizli izin vardiyaları, PDF okuyucu + histerezis + geçmiş dokunulmazlığı, birikim/yıl devri, 5 dil DOM & offline PWA)
     3. `node automation/simulate_lines.js` (varsayılan çoklu tohum `REP=2`, 4.848 satır askeri), `node automation/simulate_days.js` ve `node automation/simulate_users.js 60 1`
     komutlarını çalıştırıp **0 hata** kanıtla. Yeni bir hata düzelttiğinde genel tuzağını `adversarial_audit.js` içine de ekle.
   - Uzak MCP (`github_edit_and_push`) ile gönderdiysen `github_ci_status` **yeşil (`success`)** dönmeden ve `live_site_visual_check` (`desktop` + `mobile`) ile canlı sayfayı (arka plan Hollanda silüetinin kartlar altında ezilmediği dahil!) bizzat gözünle kontrol etmeden kullanıcıya **asla** *"tamam, düzeldi"* deme; CI kırmızıysa hatayı okuyup anında düzelt.

---

## 1. Hızlı İş Akışı ("Derin Test Et -> Sormadan Canlıya Al -> CI + Canlı Görselle Kanıtla")

0. **ALTIN KURAL — ONAY BEKLEME, DOĞRUDAN YAYINLA:** Kullanıcı (özellikle işteyken telefonundan) bir özellik, tasarım, düzeltme veya ayar istediğinde **"Yayınlayayım mı?" diye sorma!** Tıpkı Antigravity gibi doğrudan kodu düzenle, 6 dosyada sürümü artır, `main` dalına gönder (`github_edit_and_push` veya `git push`), ~30 saniye bekleyip `github_ci_status` ile yayını doğrula ve `live_site_visual_check` (`desktop` + `mobile`) ile canlı sayfayı **kendi gözünle** kontrol edip bitmiş sonucu raporla.
1. **7/24 Aktif Bulut Araçların (`ShiftPay Tam Yetki` Uzak MCP Bağlayıcısı):**
   - Bilgisayar kapalıyken bile telefondaki normal sohbetten şu araçlara tam yetkin vardır:
     - `live_site_visual_check`: Canlı `https://shiftpay-app.pages.dev/` sitesini gerçek Google Chrome'da açıp masaüstü (`1280x820`) ve telefon (`390x844`), koyu (`dark`) ve açık (`light`) tema, ve tüm görünümler (`tab`: `wk`, `brk`, `yr`, `cal`, `settings`, `demo_wk`, `demo_yr`) için PNG ekran görüntüsünü doğrudan gözünün önüne getirir (`fresh: true` ile anlık dış Chrome çekimi de yapar).
     - `github_read_file`, `github_search_code`, `github_edit_and_push`, `github_ci_status`: Yerel bilgisayar olmadan `okanozgur16/maas-takip` (`main`) üzerinde satır okuma, arama, çoklu dosya atomik commit/push ve Actions kontrolü yapar. **Not (`v144`):** `github_edit_and_push` kod değişikliklerinde 5 boyutlu somut `audit_checklist` ve 7 dosya sürüm eşitlemesi olmadan commit'i reddeder; push sonrası GitHub Actions `adversarial_audit.js` (4.690+ test) sonucunu otomatik bekler ve hata varsa tam `[FAIL]` logunu döndürür.
     - `cloudflare_manage`: `summer-mode-6176` (veya `shiftpay-mcp`) üzerindeki tüm gizli anahtarları (`OWNER_TOKEN`, `VAPID_PUBLIC`, `VAPID_PRIVATE`, `VAPID_SUBJECT`), Cron zamanlayıcısını (`get_schedules` / `set_schedules`) ve KV veritabanını yönetir.
     - **Gelen sorun bildirimleri:** `cloudflare_manage` → `kv_list` (`kv_prefix: "r:"`) ve `kv_get` (`r:<id>` metin/ad/teknik bilgi; fotoğraflar/PDF sayfaları `ri:<id>:<0-5>` data:image — kişisel satırları cihazda karartılmış halde; çözülen/silinen/7 günü dolanlar `ra:<id>` arşivinde, eksiz). Kullanıcı "bildirimlere bak" derse oradan oku; tek tek iletmesini isteme.
     - `firebase_manage`: `maas-takip-sync` projesinde hem `firestore.rules` okuma/yayınlama hem de Firestore belgelerini (`get_doc`, `list_docs`, `delete_doc`) yönetici yetkisiyle okuma/silme işlemi yapar.
2. **Önce Oku:** Her görev başında `AI-HANDOFF.md` (en üstteki son kayıtlar) ve `AI-CONTEXT.md` dosyalarını oku.
2. **Doğrudan `main` Dalında Güncelle & Otomatik Yayınla:**
   - Bu depoda `main` dalına commit/push yapıldığında `.github/workflows/deploy-cloudflare.yml` **~30 saniye içinde otomatik olarak**:
     1. **Pre-Deploy Safety Guard** çalıştırır (`node --check` V8 sözdizimi, `calcPay()` maaş matematiği testi, sürüm senkronizasyonu, tekrarlı HTML ID kontrolü, `I18N_EN` Türkçe karakter sızıntı testi, gizli anahtar taraması **ve `node automation/adversarial_audit.js` 4.680+ çapraz çalışma zamanı / zaman yolculuğu / TR+EN cümle denetimi**).
     2. **Cloudflare Pages (`shiftpay-app`)** önyüzünü canlıya alır (`https://shiftpay-app.pages.dev/`).
     3. **Cloudflare Worker (`summer-mode-6176`)** sunucusunu `server/bildirim-worker.js` dosyasından **otomatik günceller** (`keep_bindings` ile mevcut `OWNER_TOKEN`, `VAPID_*` secret'larını ve `KV` veritabanını %100 korur).
     4. **Firebase Firestore (`maas-takip-sync`)** güvenlik kurallarını `firestore.rules` dosyasından derleyip doğrular (`:test`) ve değişiklik varsa **otomatik canlıya yayınlar** (`FIREBASE_SERVICE_ACCOUNT`).
     4. **Post-Deploy Smoke Test** ile canlı `https://shiftpay-app.pages.dev/version.json` sürümünü doğrular.
3. **Zorunlu Sürüm Eşitleme (7 Dosya):**
   - Kod değiştiğinde şu dosyaların sürüm etiketini aynı anda bir artır (`YYYY-MM-DD-shiftpay-vXX`):
     1. `index.html` (`var APP_VER = '...'`)
     2. `version.json` (`{"v": "..."}`)
     3. `sw.js` (`const CACHE = 'maas-takip-v1-...'`)
     4. `README.md`
     5. `CLAUDE.md`
     6. `AI-CONTEXT.md`
     7. `AI-HANDOFF.md` (en üste yeni sürüm özeti ekle)

---

## 2. Depo Klasör ve Dosya Haritası

| Yol | Açıklama |
|---|---|
| `index.html` | Tek dosya PWA uygulaması (HTML + CSS + JS, ~5.850 satır). Windows 11 Fluent Mica sol menü (`❖ MENÜ`), maaş/vergi motoru, PDF bordro okuyucu, Planbition, şifreli Firestore eşitleme, Birikim & Hedef halkası, canlı döviz (`EUR/USD/GBP -> TRY`). |
| `sw.js` | Çevrimdışı PWA önbellekleme ve Web Push bildirim tıklama yöneticisi. |
| `version.json` | İstemci otomatik güncelleme yoklama dosyası (`?v=` cache-buster tetikler). |
| `server/bildirim-worker.js` | Canlı Cloudflare Worker (`summer-mode-6176`) tam kaynak kodu: Web Push (`/api/sync`, `/api/off`, `/api/test`), canlı Planbition proxy (`/api/planbition`), canlı myHolland PDF bordro çekici (`/api/myholland-slips`) ve saatlik Cron bildirimleri. |
| `firestore.rules`, `firebase.json`, `.firebaserc` | Canlı Firebase Firestore (`maas-takip-sync`) güvenlik kuralları. `/sync/{id}` üzerinde 64-hex SHA-256 belge adı, `['c','u','v']` şema doğrulaması ve iptal edilen kodun (`c == ""`) yeniden kullanımını kalıcı engelleyen kural seti. |
| `automation/` | Otomatik çapraz denetim motoru (`adversarial_audit.js`), hesaplama geri oynatıcı (`calc_replay.py`) ve arka plan Python botları (`run_sync.py`, `planbition_bot.py`, `myholland_bot.py`, `gmail_bot.py`, `pdf_parser.py`, `sync_engine.py`, `daemon.py`, `config.example.env`). Sadece kaynak/test kodudur; `dist/` içine kopyalanmaz. |
| `.github/workflows/deploy-cloudflare.yml` | Otomatik test + Cloudflare Pages + Cloudflare Worker CI/CD iş akışı. |
| `_headers`, `_redirects`, `manifest.webmanifest`, `fonts/`, `lib/` | Güvenlik başlıkları, SPA yönlendirmesi, PWA manifestosu, yerel fontlar ve yerel `pdf.js` (`3.11.174`). |

---

## 3. Kritik Kurallar & CI Kırmızı Çizgileri

1. **İngilizce Çeviri (`I18N_EN`) Kuralı (CI Kırıcı!):**
   - `index.html` içindeki `var I18N_EN = {...};` nesnesinin **değerlerinde (sağ tarafta)** tek bir Türkçe karakter (`ğ, ş, ı, İ, ö, ü, ç, Ğ, Ş, Ö, Ü, Ç`) bile bulunursa GitHub Actions yayını reddeder. Yeni metinlerde **beş dil** yaz: `L('Türkçe metin', 'English text', 'Nederlandse tekst', 'Tekst po polsku', 'Текст на български')` (`v176`; sözlük: `I18N_EN` + `I18N_NL` + `I18N_PL` + `I18N_BG`, `REL` maddelerinde `nl`, `pl` ve `bg`; eksik Bulgarca denetimde `[UYARI]` olarak görünür) veya `I18N_EN` içine saf İngilizce karşılık ekle.
2. **Gizlilik & Güvenlik:**
   - Ham eşitleme kodu, e-posta, şifre, `OWNER_TOKEN` (`sp_...`) veya API anahtarı **ASLA** koda ya da dokümanlara yazılmaz.
   - Sahibe özel özellikler (`mhAutoPull`, `copyAiCtx`, owner Planbition push) istemcide çift SHA-256 `OWNER_HASH` (`isOwner()`) ve sunucuda sabit zamanlı `env.OWNER_TOKEN` ile korunur.
3. **Korunan Yedek Dallar (Asla Silme / Force-Push Yapma):**
   - `backup-pre-v19`, `backup-v40`, `backup-v50-with-pc`, `backup-v58`.
4. **Hesaplama ve Veri Bütünlüğü:**
   - `calcPay()`, `taxNormal()`, `weekResult()`, `parkOf()`, `mergeStates()` (bordro `slip.u` zaman damgası ve `state.del` tombstone koruması) ve `ugAvgPayInfo()` (otopark hariç + özel kira/sigorta düşülmüş net maaş ortalaması) mantığını bozma.
   - Açık/Koyu tema (`data-theme="light"|"dark"`), Kategori/Sıralamalı görünüm (`UI_VER`) ve Masaüstü (`>=960px` sol menü) / Mobil (`390px` 3 sütunlu sekme barı) uyumunu koru.
5. **Hesaplama Bildirimlerini İşleme (Gizlilik + Kimseyi Bozmama):**
   - Açık bildirim (`r:<id>`, fotoğraflar `ri:<id>:<n>`) en çok 7 gün durur; çözülünce/silinince/süresi dolunca ekleri silinir, sahibe yalnızca kısa arşiv kaydı `ra:<id>` kalır (mesaj, ad, konu, durum). Hesaplama paketini incelemek gerekiyorsa sahip "Çözüldü" demeden önce oku.
   - Kullanıcı "🧮 Hesaplama / bordro farkı" bildirince KV `r:<id>` kaydında `calc` (okunur özet) ve `calcj` (makine paketi: ayarlar, çevre haftaların vardiyaları, son 6 bordro; ad/BSN/IBAN/Planbition adı yok) bulunur. Bunlar sahibin gelen kutusunda **gösterilmez** (`/api/reports` döndürmez); sadece `cloudflare_manage kv_get` ile hata ayıklamada okunur.
   - **Sohbette ve repoda kişinin rakamlarını (saat ücreti, araç eki, net maaş, ayarlar) ASLA yazma.** Sahibe sadece hatanın ne olduğunu ve düzeltmeyi genel dille anlat ("günlük araç eki 5'ten farklı olanlarda…"). Repo herkese açık: paketleri yalnızca geçici klasöre (`/tmp/packs`) kaydet, işin bitince sil.
   - Düzeltme genel olmalı, kişiye özel sabit yazma. Yayından önce: `python3 automation/calc_replay.py /tmp/packs/*.json --base <eski index.html>` (tüm bildirim paketleri; hiçbir hafta kötüleşmemeli) + gerçek bordro testleri + sentetik maaş testi. Kötüleşen varsa yayınlama.
6. **Güncelleme Notları (`REL`):**
   - Kullanıcının fark edeceği her değişiklikte `index.html` içindeki `REL` dizisinin en üstüne yeni sürüm (`2.1`, `2.2`…) ya da aynı günse `REL[0]`'a madde ekle (TR + EN, sade dil). Açılışta "Yenilikler" penceresi bunu bir kez gösterir. Sahibe özel özellikler ve "AI/Claude/Antigravity" kelimeleri notlara yazılmaz.
   - **Kategorik ve kısa yaz (`v146`):** Her maddeye başına etiket koy: `[new]` ✨ Yenilikler, `[calc]` 🧮 Hesaplama düzeltmeleri, `[ui]` 🎨 Arayüz düzeltmeleri, `[fix]` 🔧 Diğer düzeltmeler (`relList` başlık altında gruplar; TR ve EN dizilerinde aynı etiketler). Madde tek kısa cümle olsun: "Ekran › ne değişti" (ör. `'[ui] Birikimim: tutar cebine sığmıyorsa uyarı artık her durumda çıkıyor'`); teknik ayrıntı, kod adı, eski hatanın alıntısı yazılmaz.

---

## 4. Yayından Önce Zorunlu Çapraz Etki & Kenar Durumu Denetimi (`v125` Dersleri)

Bir özelliği veya düzeltmeyi yayınlamadan önce **"sadece şikayet edilen tek satırı düzeltip geçme"** — aşağıdaki 5 çapraz kontrolü her seferinde bizzat yap:

1. **Kardeş Fonksiyon Taraması (Tek Yeri Düzeltip Diğerlerini Unutma!):**
   - Yeni bir maaş/saat kuralı eklendiğinde (ör. `otWeekH` 45 saat üstü `%185`, `'fixed'` vardiya modu, `parkOf(p)`, `wkHomeDeduct`), aynı hesabı yapan **tüm kardeş fonksiyonları** kodda aratıp eşitle:
     - Çekirdek & yardımcılar: `sumEntries`, `calcPay`, `weekResult`, `netWithExtra`, `hoursToGoal`
     - Ekranlar: `renderHero` (alt sınır kalan saat dahil), `renderGoal` (**hem** `planMode === true` **hem** `planMode === false` **hem** `!reached` / `nx` dalı!), `renderBreak`, `renderSlipChk`, `gapWhy`
     - Bildirim & test araçları: `repDayCards`, `repCalcPack`, `repCalcJSON`, `automation/calc_replay.py`
2. **ShiftPay Veri Modelinin 4 Klasik Tuzağı (`state.entries` Okurken Zorunlu):**
   - **`İzinli` / `İptal` (`off` / `cancel`) gizli vardiyaları:** `toggleOff` / `toggleCancel` o gündeki eski vardiyayı silmez, altta gizli tutar. `state.entries` dizisini doğrudan süzen hiçbir yeni görünüm (`repDayCards`, `repCalcPack`, özet vb.) `off`/`cancel` olan günde alttaki gizli vardiyayı göstermemeli ve saat toplamına katmamalıdır.
   - **`Elle gir` (`type === 'manual'`) saat alanları:** Normal vardiya `start`/`end`, tatil `hours`, **elle girilen kayıt ise `h100`, `h150`, `h185`** alanlarını kullanır (`norm/irr/over` değil!). Saat okurken daima `entryHours(e, S)` kullan.
   - **Saat toplamı ↔ Tutar modu eşleşmesi (`done` vs `fixed` vs `all`):** Bir kartta `"Toplam X saat"` ile `"Tahmini net €Y"` yan yana yazıyorsa ikisi de aynı vardiya kümesini baz almalıdır (gelecekteki `planlı` saatleri toplama katıp yanına sadece `'done'` parasını yazma; bugünkü devam eden planlı-olmayan vardiyanın `'done'` modunda dışlandığını, `'fixed'` modunda sayıldığını unutma).
   - **Aynı günde çift vardiya:** `map[e.date] = e` şeklinde tarih bazlı tekil nesne kurarken aynı güne girilmiş 2. vardiyayı düşürme (`plannedExtra` veya dizi kullan).
3. **Otopark (`parkOf`) & Özel Kira (`wkHomeDeduct`) Fark Tutarlılığı:**
   - `"bordro − tahmin"` farkı yazılan her yerde (`renderHero`, `gapWhy`, `slipGap`, `repDayCards`, `repCalcPack`, `calc_replay.py`) otopark/yol ödeneği (`parkOf(p)`) ve haftalık özel kira düşümü (`S.wkHomeDeduct` — dikkat: `est.payable` içinden zaten düşülmüştür!) işaretlerini cebirsel olarak sayı vererek doğrula.
4. **Gizlilik / PDF & OCR Karartma Kenar Durumları:**
   - Kullanıcıların çoğu `myName` alanına yalnızca ilk adını yazar veya boş bırakır; farklı ajans bordrolarında isim `De heer / Mevr. / Naam:` olmadan doğrudan adres bloğunun üstünde ya da iki ayrı satıra bölünmüş halde gelebilir. Tam metin (`all`) ile satır bazlı (`seenK`/`kinds`) tarama arasında satır bölünmesi yüzünden `missed` yanlış ret oluşmadığını ve tutar tablolarına dokunulmadığını kontrol et.
5. **Altyapı & Öğrenme Regresyonu (`--relearn`):**
   - `sw.js` içinde `./index.html` çevrimdışı yedeği yalnızca `e.request.mode === 'navigate'` isteklerine dönmelidir (JS/WASM/OCR isteklerine HTML döndürme).
   - `autoFromSlips`, `calibFit`, `otLearn`, `buildLineModel` veya `healSlipDriver` değiştiğinde `calc_replay.py` aracını hem normal hem `--relearn` bayrağıyla çalıştırarak öğrenilen ayarların da hiçbir haftayı kötüleştirmediğini kanıtla.
