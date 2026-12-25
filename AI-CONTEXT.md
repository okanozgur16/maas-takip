# ShiftPay · Teknik Mimari & Kod Haritası (`AI-CONTEXT.md`)

- **Aktif Sürüm:** `2026-12-25-shiftpay-v193`
- **Canlı Uygulama (Cloudflare Pages):** `https://shiftpay-app.pages.dev/`
- **Canlı Worker (Cloudflare Workers):** `https://summer-mode-6176.okan-counter.workers.dev` (`server/bildirim-worker.js`)
- **Canlı Şifreli Veritabanı (Firebase Firestore):** `maas-takip-sync` (`firestore.rules`, `firebase.json`, `.firebaserc` — GitHub Actions ile otomatik yayınlanır)
- **GitHub Tek Doğru Kaynak:** `https://github.com/okanozgur16/maas-takip` (`main` dalı)

---

## 🚨 Açık Teknik Bulgular (`v193` Sonrası Antigravity Denetimi — Claude Tarafından Çözülecek)

Tam ayrıntı ve kabul kriterleri `AI-HANDOFF.md` en üstündedir; teknik fonksiyon haritası:
1. **`sgData` geçmiş yarım ay özel kira oranlaması (`index.html` ~satır 7169):** `part = q.o.n < tot && +q.k >= cur` koşulu geçmiş kısmi aylarda tam `hx.t` düştüğü için `housingMode: 'none'` + `homeRent > 0` olan kullanıcıda `Yıl` neti ile `Aylık` netlerin toplamı tutmuyor.
2. **`sgData` ay ataması vs `payYrOf` (`index.html` ~satır 7161 vs 3922):** `sgData` `r.slip.date` yerine sabit `addDays(r.w, 10)` kullandığı için `31.12.2025` erken ödemeli 52. hafta bordrosu `2025 toplamları → Aylık` içinde `"Ocak 2026"` satırı üretiyor.
3. **Ocakta yatan `addOn` ek bordronun vergi yılı / *kasstelsel* ayrımı (`mergeSlip` ~4299, `renderYear` ~7102, `sgWeek` ~7144, `jaarMine` ~7327, `zorgYearHTML` ~8018 + `automation/pdf_parser.py`):** `addOn[]` öğelerinde `date` tutulmadığı için `08-01-2027` ödemeli bayram/ek bordro `2026` brütüne, Zorgtoeslag sınırına ve `2026` Jaaropgaaf karşılaştırmasına ekleniyor.
4. **Yedek geri yüklemede `state.jaar` mezartaşları (`bkRestore` ~4031, `bkApplyPending('replace')` ~6283):** `del['jaar:' + id]` temizliği/yazımı ve `u` damgası unutulduğu için eşitleme açıksa geri yüklenen Jaaropgaaf siliniyor (veya silinmesi gereken eski Jaaropgaaf buluttan geri geliyor).
5. **`jaarTax` / `jaarRefund` / `jaarParse` (`index.html` ~7275–7336):** (a) `D.length > 1` çift işverende `s.ak` toplamının `akEmp` tabanı yapılması vergi borcunu `~€300–€500` eksik gösteriyor; (b) `f < 1` kısmi yılda `akEmp` ikinci kez `f` ile çarpılıyor; (c) `jaarParse` satır etiketindeki `(1)` gibi parantez içi kutu numaralarını ilk tutar (`v[0] = 1`) sanabiliyor.
6. **Mobil `Döküm` (`brk`) sekmesi ekran üstü yüksekliği:** `#nyNote` ve `#holAsk` tüm sekmelerde görünür kaldığı için `390×844` telefonda `📊 Haftalık net` grafiği `y ≈ 977px`’e itiliyor; yalnızca `wk` (`Plan`) sekmesinde gösterilmeli.

---

## v193 Değişiklikleri (Haftalık net grafiği Döküm'ün en üstünde ve bütün haftalar)

- `#month` kartı `brk` sekmesinde artık `#brk`'nin **üstünde** (DOM, `LAY_DEF`, eski kayıtlı sıra için bir kerelik taşıma `layS.maas.m193`).
- Son 16 hafta sınırı kalktı: `allWeekList()`'teki ilk haftadan başlar. Sığmazsa `#wkBox` yana kayar (`.wkb`, çubuk en az 24 px); `wkScroll(force)` seçili haftayı görünür yapar, aynı hafta yeniden çizilince kişinin kaydırdığı yer korunur. İki takvim yılı varsa yılın ilk haftasının altında yıl yazar.
- `state.ui.mode === 'all'` iken bordrosu olmayan haftanın çubuğu alttaki dökümle aynı tutarı gösterir (yalnız görüntü).
- Maaş Dökümü başlığının altında hafta adı yazar (`.brk-w`, `wkRng`). Yazı: “Bir haftaya dokun, paranın nereye gittiğini aşağıda gör.”
- Hesap değişmedi.

## v192 Değişiklikleri (Haftalık net grafiği Döküm'de, Aylık Özet kartı kalktı, otopark sütunu, jaaropgaaf başvuru tarihleri)

- **Kart yerleri:** `#month` kartı artık yalnız “Haftalık net” grafiği (son 16 hafta) ve `brk` sekmesinde, `#brk` ile `#slipChk` arasında. `yr` sekmesinde gizli. `LAY_DEF` sırası değişti; eski kayıtlı sıra (`LAYK`) açılışta bir kez düzeltilir (`layS.maas.m192`). `wkSel` artık `view.week`'i değiştirir: üstteki döküm o haftaya geçer, sayfa yerinde kalır.
- **Kaldırılanlar:** Aylık Özet ay listesi, `renderWeekNets` / `#ov5` / `openWn` haftalık net penceresi, yıl kartındaki “Bordroya göre” ve “Sonraki haftalar” para kutuları. Yerlerini Gelir gider özeti aldı.
- **Gelir gider özeti:** aylık ve haftalık satırlarda otopark ayrı sütun (`.sg-m.p4`, yalnız otopark alan kişide), saat (`o.min`), ay rozeti (“4/5 bordro · 1 tahmin”, arada hiç girilmemiş hafta varsa “1 eksik” = `gap`), `sgMeta` (haftalık ortalama; yılda en yüksek hafta, yalnız bordrolu haftalardan), haftada “Haftayı aç”. `sgYtd`: bordronun kendi yıl toplamı; yüklenmemiş hafta varsa ya da hiç hafta girilmemişse gösterilir. Tatil saati tek satır (`.vl`).
- **Jaaropgaaf tarihleri (`jaarDatesHTML(y, m, fold)`):** belge eklenmeden de görünür (`jaarFileYr`: kasımdan itibaren biten yıl). Normal beyan ve C-aangifte 1 Mart; **M-aangifte (yılın bir kısmı) mayıs** (2025 yılınınki 1 Mayıs 2026'da açıldı, 1 Temmuz'a kadardı; 2026 için tarih henüz duyurulmadı, “≈” ile yazılır). Son günler: mektup 30 Nisan, erteleme 31 Ağustos, mektupsuz ödeme 13 Temmuz, iade 5 yıl. v188'de yılın bir kısmında yaşayana da “1 Mart” yazıyordu, düzeltildi. Kaynak belastingdienst.nl; **mart 2027'de M-aangifte tarihi yeniden kontrol edilmeli.**
- Maaş hesabına dokunulmadı: `calcPay`, `weekResult`, `parkOf` ve öğrenme fonksiyonları v191 ile bayt bayt aynı.
- Denetim: `adversarial_audit.js` ay toplamlarını artık uygulamadan bağımsız hesaplayıp karşılaştırır (kalkan kartın yerine), v192 bölümleri eklendi.

## v191 Değişiklikleri (Gelir gider özeti: yıl / ay / hafta)

- **Yıl kartında `sgHTML()`** (`#sgBox`, net kutusunun hemen altı): Yıl / Aylık / Haftalık seçimi (`SG.v`, `LS+"-sumv"`), satıra dokununca kalem dökümü (`sgBlock`). Hesap: `sgWeek()` bir haftanın kalemleri, `sgData()` hafta + ay + yıl.
- **Değişmez kural:** kazanılan (`sgIn`) − kesilen (`sgOut`) = net, kuruşu kuruşuna. Adı ayrı tutulmayan tutar “Diğer ödemeler / Diğer kesintiler”e düşer. Yıl neti = üstteki net kutusu, ay neti = Aylık Özet kartı (cepten ödenen kira/sigorta aynı kuralla düşülür). Yeni bir bordro kalemi eklersen `sgWeek`’e de ekle; `simulate_users.js` özeti bağımsız defterle karşılaştırır.
- **Haftanın yılı (`payYrOf`)** artık haftanın İLK bordrosunun tarihine göre. Önce son parçanın tarihine bakıyordu; yıl sonu ek ödemesi (Eindejaarsuitkering) ocakta gelince aralık haftası tümüyle yeni yıla geçiyor, eski yılın toplamı eksiliyordu (jaaropgaaf karşılaştırması ve tatil saati listesi de aynı işlevi kullanır).
- Yeni yılda henüz hafta yoksa yıl kartı geçen yılla açılır.
- Kirası ayda bir kesilen (`housingMode: "monthly"`) kişide yıl kartındaki “Kira” kutusu, kesilmeyen haftalara da pay eklediği için fazla çıkıyordu; düzeltildi. Net tutarlar etkilenmiyordu.

## v190 Değişiklikleri (Tüm verilerimi sil)

- Ayarlar › Yedek ve Diğerleri’nin sonunda `wipeCardHTML()`; pencere `#ovWipe`, durum `WIPE`, akış `wipeRun(force)` → `wipeNtf()` → `wipeServer()` → `wipeLocal()`.
- **Sırayı bozma:** önce sunucu (bildirim kaydı `/api/off`, şifreli kopya `syncWipe` + tekrar okuyup boş mu diye bakma), sonra cihaz. Cihaz önce silinirse eşitleme kodu kaybolur, sunucudaki kopyayı kimse silemez. Sunucuya ulaşılamazsa hiçbir şey silinmez; kişi “Yine de bu cihazdan sil” diyebilir.
- Eşitleme açıksa iki seçenek: “Cihaz + sunucu” ya da “Yalnız bu cihaz” (önce son değişiklikler gönderilir, kod ve kopya kalır).
- Cihazda silinenler: `maas-takip*` / `shiftpay*` ile başlayan bütün localStorage + sessionStorage anahtarları, `shiftpay-sec-db`, önbellekler, service worker ve push aboneliği. **Yeni anahtar eklerken bu öneklerden birini kullan**, yoksa silinmeden kalır.
- `WIPED = true` olunca sayfa hiçbir şey kaydetmez (`saveLocal`, `commit`, `syncNow`, `ntfSync` bakar; ayrıca `Storage.prototype.setItem` boşaltılır). Açık başka sekme `storage` olayıyla yenilenir.
- Silinmeyen: kişinin gönderdiği sorun bildiriminin yazısı ve adı (`r:` en çok 7 gün, `ra:` arşivi 365 gün); bildirimle cihaz arasında bağ tutulmadığı için eşlenemez, pencerede yazıyor.

## v189 Değişiklikleri (Günlük araç eki €5 olmayan kişi)

- **Hata:** v93/v94 günlük tutarı “toplam ÷ çalışılan gün” diye öğreniyordu (3 gün araç kullanana €22,50 → €4,50/gün); 5’in katı olan tutar (ör. €10/gün) hiç öğrenilmiyordu. Üstelik `drvFromSlip` ilk bordroda kişinin kendi işaretlerini bozduğu için kanıt da kayboluyordu. Ayarına elle yazan kişi etkilenmiyordu.
- **`slip.drvU`:** bordro ilk eklendiğinde kişinin kendi işaretlediği araç günleri (tarih listesi). `drvKeep()` yazar, yeniden yüklemede korunur.
- **`drvDayPer(fk, temel, şimdiki)`:** son 3 (ipucu için 6) araç ekli tam bordrodan günlük tutarı bulur: önce işaretlerin tuttuğu, sonra hepsini tam bölen tutar. Tek bordroyla ya da tek tuhaf haftayla ayar değişmez; €5’i açıklayan bordrolarda sonuç hep €5’tir.
- **`slip.drvPer`:** o haftanın araç günleri hangi günlük tutarla sayıldı; `slipFacts` bunu kullanır. Tutar sonradan değişse de (öğrenme ya da elle) eski haftanın farkı kaymaz. `drvStamp()` değişiklikten önce eski tutarı yazar, `drvRefit()` yeni tutara tam oturan haftaları düzeltir.
- Açılışta bir kez (`settings.drvV`) eldeki bordrolarla düzeltir. `learnDriver(..., onlyDay)` yalnız günlük tutara bakar.
- **Ayırt edilemeyen durum:** €4/gün alıp her hafta 5 gün araç kullanan (hep €20) ile €5/gün alıp 4 gün ödenen kişi bordroda aynı görünür; “gün yerine … ödenmiş” kutusu bu yüzden Ayarlar’ı da söyler. Bütün günleri işaretli bırakıp daha az kullanan kişide tahmin yine yüksek çıkar (€5’te de böyledir).

## v188 Değişiklikleri (Jaaropgaaf + tatil saati + gece nöbeti + hata hafızası)

- **Jaaropgaaf:** Bordro ekle penceresinden yüklenen PDF `jaarIs()` ile tanınır, `jaarParse()` satır adına göre okur (Carriere 2025 düzeni + 5 farklı yazış denetimde). Saklanan: `state.jaar.docs[id] = {y, emp, lw, lh, ak, u}` ve `state.jaar.res[yıl] = {m:"full"|"part", a, b, u}`; ad, adres, BSN saklanmaz. Kart: `renderJaar()` (`data-card="jaar"`, Özet & Birikim’in en altı). `mergeStates` belge belge birleştirir, silme `del["jaar:"+id]`.
- **İade tahmini:** `jaarTax(yıl, ücret, işveren arbeidskorting, f, q)`; tablolar `JT` (2024–2027, Belastingdienst). Yıl geçince yeni yılın tablosunu `JT`’ye ekle (belastingdienst.nl: box 1, algemene heffingskorting, arbeidskorting, teruggaafgrens). Yılın bir kısmında yaşayanda aralık verilir (indirimlerin prim payı süreyle orantılı).
- **Karşılaştırma:** bordronun 2. sayfasındaki `52 - …L01` satırı = Loon LB/PH + LB/PH → `ytd.lbW` / `ytd.tax`; `Arbeidskorting` → `ytd.ak`. v188’den önce yüklenen bordrolarda `lbW` yoktur; bordroların toplamı resmî vergi toplamını tutuyorsa o kullanılır.
- **Tatil saati:** Bordroda saat olarak TEK bakiye var (`Vakantiedagen … Oud/Opgebouwd/Nieuw/Opname/Saldo`); 40 saate tamamlama da izin de ondan düşer. `Vakantiegeld` ayrı paradır. `vacUse(ws)` kullanılan saati, `slip.vacBal` o bordrodan sonra kalanı verir. Bakiye satırı 3/4/5 sütunlu ve eksi olabilir.
- **Hata hafızası:** `automation/bug_memory.js` + `bug_memory.json`. Bordro/hesap hatası düzeltince kaydını ekle (`--ekle paket.json "ad" --yaz` rakamları uydurma değerlerle değiştirir), `--html eski.html` ile eski sürümde yakaladığını doğrula.
- **Gece nöbeti:** `.github/workflows/night-watch.yml` + `automation/night_watch.js`; her gece başka tohum. Kota: GitHub makinesi ücretsiz, sorunsuz gecede Cloudflare’e 1 statik istek, Worker/KV/Firebase 0. Sorunda tek KV kaydı `r:gecenobeti` (sahibin gelen kutusu). Depoda 60 gün hareket olmazsa GitHub zamanlamayı kapatır.
- **(v189’da düzeltildi)** Günlük araç eki 5’ten farklı olup ayarına yazılmamış kişide ilk bordro `drvFromSlip` ile gün işaretlerini bozuyor (22,50 → 5 gün), sonra yanlış günlük tutar öğreniliyor; tahmin haftada 5–20 € sapabiliyor. Eskiden beri var, dokunulmadı.

## v187 Değişiklikleri (Telefon manzarası koyu tema rengi)

- v186’da telefon çizimi tek SVG’ye taşınırken koyu temada bina rengi yanlış eşlenmişti; `--skb` = `#3b4682`, yer çizgisi ayrı `--skl` oldu. Renkler eski çizimle birebir aynı (denetim v187).

## v186 Değişiklikleri (Üst manzara sayfaya bağlandı)

- **Sebep:** manzara sabit piksele (`24px`, `-24px`, `128px`) oturuyordu; üst bölümün yüksekliği değişince (v182–v185: 8 px kısaldı) ilk kart köprünün ve ağaçların üstüne biniyordu.
- **`skyFit()`:** `--gy` = ilk görünen kartın üst kenarı (yer çizgisi tam oraya oturur), `--tx` = `⚙️ Ayarlar` düğmesinin ortası (ağaçlar onun altında). `ResizeObserver` ile dil, yazı boyutu, sekme ve ekran değişince yeniden ölçer. **Manzara veya kanat için yeniden sabit piksel yazma;** `body::before`, `#skyPh`, `.mill-top` hepsi `--gy` kullanır.
- **Telefon görseli artık tek çizim:** `#skyPh` (sayfadaki SVG; 3 temada 3 kopya `--sil-ph` kaldırıldı). Renkler `--skb/--skw/--skh/--mlt`. Sol taraf Ayarlar’a göre durur; ≤384 px’te bir ev, ≤355 px’te evler gizlenir ki binalar üst üste binmesin.
- **Bilgisayar:** Ayarlar’ın altındaki evler iki yana alındı, yerine ağaçlar geldi (`--sil-top`, merkez x≈1556).
- **Telefon üst çubuğu:** v181 ölçüleri geri geldi; hafta kutusu satırı doldurur, `‹ ›` kutunun iki ucunda (boşluk yok), Ayarlar 5 dilde de 2. satırda. Hesaplamaya dokunulmadı.

## v184 Değişiklikleri (Mobil Hollanda silüeti düzeni + 110.000 Kişilik Ordu & Claude Otomatik Denetim Kancaları)

- **Mobil üst çubuk & manzara görünürlüğü:** `@media (max-width: 720px)` içinde `.weeknav` kompakt (`flex: 0 1 auto`, içi boş uzamaz) bırakıldı ve `.btn-week-pick` gizli sıfır yükseklikli satır kırıcı (`flex: 0 0 100%; height: 0`) yapılarak `⚙️ Ayarlar` düğmesi 5 dilin tamamında temanın kendi 2. satır sol konumuna sabitlendi; böylece `--sil-ph` Hollanda gece silüeti, Rotterdam köprüsü ve `#millTop` dönen yel değirmeni (`y = 128px`) üstteki kartın altında kalmaz.
- **110.000 Kişilik Çapraz Denetim Ordusu (`automation/army_100k.js`):** 5 tümen (45K çift motor maaş/vergi/park, 25K vardiya/gece yarısı/gizli izin/mesai, 20K PDF okuyucu/histerezis/geçmiş dokunulmazlığı, 10K birikim/yıl devri, 10K 5 dil canlı DOM + çevrimdışı `sw.js` + JS↔Python kalıp eşliği). GitHub Actions ve Claude Stop Hook içinde `--fast` (27.500 asker) otomatik koşar.
- **Claude Otomatik Kanca & Yetenek Sistemi:** `.claude/settings.json` (`Stop` hook → `automation/claude_stop_guard.js`), `.claude/skills/antigravity-mastery/SKILL.md` ve `server/shiftpay-mcp-worker.js` `validatePrePushIntegrity` (çevrimdışı `sw.js` yerel font/dosya ve `I18N_NL/PL/BG` Türkçe harf sızıntısı ön-itme engeli) eklendi.

## v182 Değişiklikleri (Antigravity Denetim Düzeltmeleri: mobil üst çubuk, çevrimdışı Kiril fontu, simetrik oran öğrenme, tatil kartı, Python PDF eşliği)

- **Mobil `.weeknav` tek satır düzeni (`@media (max-width: 720px)`):** `.top-actions` içinde `flex-wrap: nowrap`, `.weeknav { flex: 1 1 0 }` ve `.weeknav .label { flex: 1 1 auto }` yapılarak `⚙️ Ayarlar` düğmesinin 2. satıra düşmesi ve `.weeknav` içinde `›` okunun sağında kalan ~70 px boş kutu giderildi; hafta okları (`‹` / `›`) mobilde de sabit konumda kalır.
- **Çevrimdışı Bulgarca fontu (`sw.js`):** `./fonts/onest-cyrillic-wght-normal.woff2` önbellek listesine (`FILES`) eklendi; internet yokken Bulgarcaya (`BG`) geçildiğinde Kiril harfleri sorunsuz yüklenir.
- **Simetrik `rateSame` + temiz bordroda oran geri dönüşü (`learnRates`):** `rateSame()` içindeki `%2` tolerans `Math.min(Math.abs(a), Math.abs(b)) * 0.02` ile simetrik hale getirildi ve üst üste aynı temiz oranı veren bordrolarda önceden geçici brüt ek ödeme (`Koudetoeslag` vb.) yüzünden kaymış oranların eski değerine sessizce dönmesi sağlandı (`simulate_lines.js` 2 tekrar / 4.848 asker → **0 bulgu**).
- **Resmî tatil kartı (`renderHol` / `#holAsk`):** Tatil bugünse *"Bugün çalışıyor musun?"*, yarınsa *"Yarın çalışıyor musun?"* sorulur (5 dil); dil Hollandaca (`NL`) seçiliyken tatil adının (`Eerste Kerstdag`) alt satırda ikinci kez tekrar yazılması önlendi.
- **Bordro satırı eşliği (`index.html` & `automation/pdf_parser.py`):** `driver` (`Chauffeurs-/Bestuurders-/Rij-/Auto-/Meerij-vergoeding|toeslag`, `Wagenvergoeding`) ve `extraIns` (`Inhoudinge? aanvullende verzekering`) kalıpları hem JS hem Python ayrıştırıcısında birebir eşitlendi.

## v181 Değişiklikleri (Burayı oku: alttan kapatma)

- "Burayı oku"nun en altında "▲ Sekmeyi daralt" düğmesi (`hlCloseBtn`, `helloTipsClose`): kutuyu kapatır, sayfanın başına döner. Aç/kapat mantığı tek yerde: `helloTipsSet(open)`. "Sekmeyi kapat" yazılmadı, tarayıcı sekmesi sanılmasın diye.

## v180 Değişiklikleri (Burayı oku: ana ekrana ekleme tavsiyesi)

- **`pwaTipHTML()` / `renderPwaTip()` / `pwaTipInto()`:** "Burayı oku"da ilk konudan sonra kutu. `isStandalonePwa()` ise hiç çıkmaz; mobilde her zaman, bilgisayarda yalnızca `beforeinstallprompt` geldiyse çıkar. İçinde faydalar (cihaza göre) ve `pwaInstall` düğmesi (`data-src="tip"`): kurulum penceresi varsa açar, yoksa adımları düğmenin üstünde gösterir (`PWA_TIP_HELP`; üstteki kartın `PWA_HELP` durumu ayrı).
- **`pwaMoveHtml()`:** iPhone/iPad’de ana ekran uygulamasının hafızası tarayıcıdan **ayrıdır** (WebKit 181849, tasarım gereği). Kaydı olan kullanıcıya iki yerde de (üstteki kart + Burayı oku) kayıtları Eşitle koduyla taşıma adımı yazılır. Bu uyarıyı kaldırma: kullanıcı uygulamayı boş görüp kayıtlarının silindiğini sanır.

## v179 Değişiklikleri (Burayı oku: kullanıcının metinleri)

- "Burayı oku" içinde 4 metin kullanıcının yazdığı ifadelerle değiştirildi (çıkış saati, "Bayramlar ve özel günler" başlığı, dil/tema/tasarım, güncelleme notları); diğer 4 dil aynı anlamda güncellendi. **Türkçe metin kullanıcının kendi ifadesi; yeniden yazma.** Hesaplamaya dokunulmadı.

## v178 Değişiklikleri (Burayı oku: adım adım anlatım)

- **Yardım metni baştan yazıldı (5 dil):** `hlSec(başlık, adımlar, notlar)` yardımcı fonksiyonu; her konu başlık + numaralı "nasıl yapılır" adımları + kısa notlar. `USE_TIPS_SHARED` 12 konu, `HELLO_PRIVACY_LOCAL` "kayıtlarım kaybolmasın" + gizlilik. Adımlardaki düğme adları ekrandakiyle birebir aynı; **bir düğmenin adını değiştirirsen yardım metnini de değiştir** (denetim v178 yakalar).
- **Planbition maddesi:** "yalnızca Planbition’a gönderilir" ifadesi kullanıcının isteğiyle kaldırıldı; şifrenin cihazda şifreli saklandığı yazıyor.
- **Küçük düzeltme:** İngilizcede Planbition penceresinin başlığı Türkçe kalıyordu. Hesaplamaya dokunulmadı.

## v177 Değişiklikleri (Claude Pro) — "Burayı oku" güncellendi
- Beş dilde: bordro farkının sebebi, bayram/özel gün ek ücreti, dil/tema/tasarım seçimi eklendi; sekme adları telefondakiyle aynı ("Döküm", "Özet & Birikim").
- Gizlilik: Planbition şifresi (cihazda şifreli, yalnızca Planbition'a gider), Sorun bildir ekleri (en geç 1 haftada silinir) ve bildirim açıkken sunucuya giden vardiya saatleri yazıldı. Bildirim açıksa karşılama satırı "hiçbir yere gönderilmiyor" demez.
- Ayarlar › Bildirimler: "Planbition yeni vardiyalarını bildirir" sözü yalnız sahipte görünür (sunucu bu bildirimi yalnız `own` aboneliğe gönderir). 1 saat önce hatırlatma için `NTF.rel` düğmesi ayrıca açılmalıdır; varsayılan kapalı.
- Bir düğme adı ya da gizlilik davranışı değişirse `USE_TIPS_SHARED` / `HELLO_PRIVACY_LOCAL` metni de değişmeli; `adversarial_audit.js` v177 bloğu adları denetler.

## v176 Değişiklikleri (Claude Pro) — Bulgarca, sabit oklar, yakınlaştırma kapalı
- **Bulgarca:** `L(tr, en, nl, pl, bg)` (5. argüman), `I18N_BG` sözlüğü, `bg1()` tekil/çoğul düzeltmesi, `DAYS_BG`/`MONTHS_BG`/`CAL_M_BG`, tatillerde `bg`/`noteBg`, `REL[].bg` (3.0'dan eski notlar Bulgarcada listelenmez), bildirim sunucusunda `TXT.bg`. Kiril harfleri `fonts/onest-cyrillic-wght-normal.woff2` (OFL 1.1), yalnız Kiril metin görününce indirilir. Tarayıcı dili Bulgarcaysa ilk açılışta Bulgarca gelir.
- 411 px ve altında bayraklar 21 px: beş bayrak üst satıra sığsın diye; üst satır iki sıraya inerse yerleşim bozulur.
- **Hafta okları:** `#weekLabel` içinde görünmez `.wkg` satırı genişliği sabit tutar. Önceden ilk dokunuşta yazı kısalıp ok kayıyor, ikinci dokunuş "Bu hafta" düğmesine ya da boşluğa geliyordu (iPhone'da ekran yakınlaşıyordu). Takvimde "Bugün" düğmesi artık › okunun solunda.
- **Yakınlaştırma:** sayfada çift dokunma ve iki parmakla yakınlaştırma kapalı (`touch-action`, `gesturestart`); fotoğraf/PDF büyütme penceresinde (`html.ib-on`) açık, pencere kapanınca `zoomReset()`.
- `gapEve`: zam yokken hem bitiş saati hem tatil ödemesi değiştirilerek açıklama kurulmaz.

## v175 Değişiklikleri (Claude Pro) — 24/31 Aralık ve bayram zammı farkta tanınıyor
- **Yalnız açıklama:** tahmin, saat hesabı ve öğrenilen ayarlar değişmedi. Sahipten gelen bilgi söylenti düzeyinde (24 Aralık'ta 17:00 / 18:00 sonrası ya da bütün gün %100 üstü, ödeme 8 Ocak civarı). AH Logistiek cao'su madde 2.5'te 24 ve 31 Aralık 18:00 sonrası için %100 zam var; ama bu cao e-ticaret/ajans çalışanını kapsamayabilir → tahmine ekleme.
- `gapEve(ws, S, x, list)`: bordronun %100/%150/%185/%200 saatlerini aynı anda tutturan en basit açıklamayı arar (24/31 Aralık'ta T = bütün gün, 17:00–20:00; haftadaki resmî tatil zammı; çalışılmadan ödenen tatil; özel günün farklı bitiş saati). `gapWhy().eve` doluysa `brk`/`dayG` yerine geçer; iki açıklama aynı saatleri veriyorsa ikisi de yazılır. `gapEveFx` parçaların net etkisini verir (toplamı `hPart + holC`).
- `holAttr`: tatil satırındaki saatin/tutarın hangi güne ait olduğunu bulur (son 21 gün; ayrı ek bordro dahil). `addPrem`: zam tutarı saat kazandırmaz, ADV/emeklilik büyümez.
- ≥%190 saat satırı artık tatilden sonraki 21 gün içindeki bordroda da tatil sayılır (`hasHol`, `pdf_parser.py` aynı). `otLearn` 24/31 Aralık çalışılan haftadan fazla mesai sınırı öğrenmez.
- Özel gün çalışıldı ama bordroda zam yoksa 6 hafta boyunca "sonradan ayrı bordroyla gelebilir" kutusu çıkar.
- Yeni test aracı: `node automation/simulate_days.js [--v] [--hizli]` (2.214 asker, 11.236 bordro; temiz olmalı). CI'da çalışmaz; küçük hâli `adversarial_audit.js` v175 bloğunda.

## v174 Değişiklikleri (Claude Pro) — Ok net, ışık yalnız içinden geçiyor
- Sahip dıştaki parıltıyı bulanık buldu: `.tarrow` çevresine ışık/gölge ekleme. Üçgen maskeyle kesilir, `::after` ışığı içinden geçer (`tshine`, renk `--tsh`), ok ±3 px oynar (`tmove`).

## v173 Değişiklikleri (Claude Pro) — Bugünü gösteren ok
- Modern tasarımda `.tarrow` artık yeşil, 16×19 px ve arkasında parlayan ışık var (`::before` ok, `::after` ışık, `tglow`). Toplam genişliği eski okla aynı tutuldu; büyütülürse tatil + "Bugün" etiketli günlerde başlık iki satıra iner. Eski tasarımdaki ok değişmedi.

## v172 Değişiklikleri (Claude Pro) — Dönen yel değirmenleri (yalnız modern tasarım)
- Kanatlar SVG görsellerden çıkarıldı; ayrı iki küçük parça döner: `#millTop` (sabit, manzaradaki değirmenin göbeğinde) ve `millHero()` (para kartında, kart yenilenince kaldığı açıdan sürer). Renk `--mlt`/`--mlc`. Görselde değirmenin yeri değişirse `.mill-top` / `.mill-hero` konumları da güncellenmeli.
- `millWatch` ekranda görünmeyen kanadı durdurur; `prefers-reduced-motion` açıksa dönmez; eski tasarımda ve yazdırmada gizli.

## v171 Değişiklikleri (Claude Pro) — Bordro okuma ve öğrenme düzeltmeleri (sahip onayıyla)
- **Okuma:** `slipNorm` (eksi yazılışları), `slipPages` (tablo sonraki sayfaya taşarsa birleştirir; tek sayfada hiçbir şey değişmez), `splitSlipPages` (aynı numaralı devam sayfası yeni bordro sayılmaz), `slipProve` (satırlar bordronun kendi toplamlarını tutmuyorsa ve **tek** bir yorum kuruşu kuruşuna kapatıyorsa uygular; birden çok yorum varsa dokunmaz; `corr` varsa çalışmaz), `slipSafe` (Verrekening/Afrekening/geboorteverlof serbest). Aynısı `automation/pdf_parser.py` içinde; ikisi birebir aynı sonucu vermeli.
- **Araç eki:** `drvLike`: adında başka bir şey yazan satır (kıyafet, yemek, kilometre…) kanıt olmadan araç eki olmaz. `weekResult`/`fairGap` araç ekini yalnız adı okunan satırlar (`slipOthNet`) düşüldükten sonra kalan tutardan arar.
- **Öğrenme:** yalnız bir bordroda görülen brüt satırın haftası `slipFullKeys` dışında kalır; aynı brüt satır haftaların ≥2/3'ünde varsa `calibFit` üst sınırı €80 yerine €300.
- Kanıt: gerçek bordrolarda okuma, tahmin ve öğrenilen ayarlar v170 ile birebir aynı. `node automation/simulate_lines.js 1` ve `--karma` temiz olmalı.

## v170 Değişiklikleri (Claude Pro) — Yalnız o bordroda olan satırlar adıyla açıklanıyor
- `gapWhy().ox` (brüt/kesinti bölümündeki tanınmayan satırlar, bayram hariç) ve `oxFit` (farkı açıklıyor mu); `gapWhyHTML` ve `slipDiagnose` adı ve tutarı yazar. Yalnız açıklama: hesap, okuma ve tahmin değişmedi.
- `automation/simulate_lines.js`: bordro satırı askerleri (33 satır türü × 7 yazılış × 4 zaman düzeni). CI'da çalışmaz; elle: `node automation/simulate_lines.js 1 --v`. **Bulgular (dördü de v171'de düzeltildi):** (1) `slipSafe` "Ver**rekening** …" satırını gizlilik süzgecine takıyor; (2) adında "vergoeding/onbelast" geçen ve 5'in katı olan satır araç eki sanılıyor (`healSlipDriver`); (3) tek seferlik brüt prim bir sonraki haftanın tahminini ~%6 oynatıyor; (4) eksi işareti sonda yazılan tutar ("45,00-") artı okunuyor.

## v169 Değişiklikleri (Claude Pro) — Genel tarama (hesaplamaya dokunulmadı)
- **Geri tuşu:** `BKB` / `bkbSync()`: açılan her `.overlay`/`.imgbox`/`.wz-bd` için `history.pushState({ov:n})`; `popstate` üstteki pencereyi Esc ile aynı yoldan kapatır, başka yoldan kapanınca `history.go(-n)`. iPhone ana ekran uygulamasında (`navigator.standalone`) kapalı. Yeni pencere `hidden` özniteliğiyle açılıp kapanırsa kendiliğinden çalışır.
- **Yerleşim:** temel `<style>` sonundaki v169 bloğu (iki tasarımda geçerli): dil düğmeleri telefonda ayrı satır (`.langrow.lg4`), vardiya düğmeleri ve Birikimim kutucukları dar alanda satıra iner, eksi işareti tutardan ayrılmaz, selam satırındaki ayraç noktası satır başında kalmaz (`.hl-dt .dts`). Manzara 481–1199 px arasında `--silx` ile sağa kayar (logo arkasında değirmen kalmasın).
- **Metin:** hedef cümlesi (`renderGoal`) dört dilde `L()` ile kurulur (tekil/çoğul doğru); tatil kartında "Yarın, 25 Aralık"; Pazar etiketi "150% day / 150%-dag / dzień 150%"; aylık özet ay adları dile göre.

## v167 Değişiklikleri (Claude Pro) — Ayrı manzaralar
- Telefon (`--sil-ph`, 480×170): kanal evleri, kilise, köprü, tek değirmen; açık kalan yere göre yerleştirildi. Bilgisayar (`--sil-top`, 2000×170, kenarları solar): tek değirmen, tek kilise, tek köprü, tek müze, aralarda kanal evleri ve ağaçlar; 960 px üstünde `-24px` ile kartın üstünde tamamen görünür.
- Her manzarada her ünlü yapıdan **bir** tane olur; lale ve parlak küçük süs eklenmez (kullanıcı beğenmedi). v166 notundaki döner karo artık yok.

## v166 Değişiklikleri (Claude Pro) — Üst manzara
- `--sil-top`: depo, tır, vinç ve rüzgâr türbini yerine kafesli kanatlı yel değirmenleri, kanal evleri, Utrecht Dom kulesi, Magere Brug, Erasmusbrug, Rijksmuseum, Westerkerk ve laleler. 1600 px döner karo; telefonda ortadaki 605–995 arası görünür (kanal evleri, Erasmusbrug, değirmen).
- Kullanıcı isteği: maaş kartındaki çizim (`--sil`) değiştirilmez.

## v165 Değişiklikleri (Claude Pro) — Farkın sebebi: mola
- `gapBreak(ws)` → `gapWhy().brk = { to, n, from, c, leftH, list }`. `slipDiagnose` kartında ve "Fark nereden geliyor?" listesinde yazılır; kalan fark için gün tahmini molalar düzeltilmiş liste üzerinden yapılır.
- Yanlış suçlamamak için: saat ve tutar farkının en az yarısı kapanmalı, yönü tutmalı; başka bordrolu haftada aynı molalar saati tutturuyorsa gösterilmez; tek vardiyada başka tek değişiklik tam açıklıyorsa gösterilmez.

## v164 Değişiklikleri (Claude Pro) — Eşitlemeyle gelen bordro
- Bordro dosya yüklemeden (bot, diğer cihaz, yedek) gelince `healSlipDriver` / `healSlipAddOn` / `healSlipHousing`, `drvFromSlip` ve `autoFromSlips` yalnız uygulama yeniden açılınca çalışıyordu; o ana kadar başka adla yatan araç eki hem araç eki hem ek gelir sayılıyordu. `slipSettle()` bunu birleştirmeden hemen sonra yapar (yalnız değişen bordroda, ikinci eşitlemede yeni gönderim üretmez).
- `slip.drvMiss = { n }`: işaretli araç gününden az gün ödendiyse kaç gün işaretliydi. `slipDiagnose` bilgi kartı gösterir; ödeme sonradan tamamlanırsa silinir. Hesaba girmez.

## v163 Değişiklikleri (Claude Pro) — Tasarım seçimi (Modern / Eski)
- Ayarlar'ın en üstünde "Tasarım" anahtarı (`data-act="look"`, `setLook`). Seçim `localStorage` `maas-takip-v1-look` (`old`/`new`) içinde, cihaz başına; veriye, eşitlemeye ve hesaba dokunmaz. Dil (`-lang`) ve açık/koyu tema (`-theme`) ile bağımsızdır, hepsi kalıcıdır.
- Eski görünüm = temel `<style>`; modern = `<style id="cssModern">` (kapalıyken `media="not all"`). `<head>` sonundaki küçük betik (`lookApply`) seçimi sayfa çizilmeden uygular. Küçük yazı boyları `--f10…--f118` değişkenleridir (eski boy / modernde 12px). Sekme simgeleri iki takım: `.emj` (eski) ve `.lic` (modern).
- Yeni bir arayüz parçası eklerken iki tasarımda da bak: eski görünüm v158 ile aynı kalmalı.

## v162 Değişiklikleri (Claude Pro) — Lehçe (dördüncü dil)
- `L(tr, en, nl, pl)`; `I18N_PL`; `REL[].pl`; bildirim sunucusu `TXT.pl`; tarih adları `DAYS_PL/DAYS_LONG_PL/MONTHS_PL`, `CAL_M_PL` (tarih içinde, tamlayan hali) ve `CAL_N_PL` (başlıkta).
- `pl1()` sayıya göre çoğul (1 zmiana / 2 zmiany / 5 zmian). Metni tamlayan çoğulla yaz; "ostatnich N" ve "z N" kalıplarına dokunmaz.
- Hiç verisi olmayan yeni kullanıcıda tarayıcı dili Lehçe ya da Felemenkçeyse uygulama o dilde açılır (Türkçe de listedeyse Türkçe); mevcut kullanıcının dili değişmez.
- `trLetter` bütün Latin harflerini kapsar: Türkçe sözlük parçaları başka dilin kelimesinin içine giremez.

## v161 Değişiklikleri (Claude Pro) — Felemenkçe (üçüncü dil) + depo manzarası
- `LANG` = `tr` | `en` | `nl` (`-lang` anahtarı). `L(tr, en, nl)`; üçüncü argüman yoksa İngilizce. Ekranda çevrilen parçalar: `TRD` = `I18N_EN` üstüne `I18N_NL`. Yeni metin eklerken üç dili de yaz; CI'daki v161 testi eksik `nl` argümanını yakalar.
- Tarih adları `DAYS_NL/DAYS_LONG_NL/MONTHS_NL/CAL_M_NL`; yüzde `100%`, ondalık virgül. `REL` maddelerinde `nl` dizisi. Bildirim sunucusu `TXT.nl`.
- Sayfa manzarası `--sil-top` (depo, tırlar, vinç, türbin) + daha mat ışık (`--g1/--g2/--bm`); maaş kartı kendi çizimini (`--sil`) korur, zemini %95 opak.

## v160 Değişiklikleri (Claude Pro)
- `#hero .big`: hesaba yatacak tutar her iki kipte yeşil (`--good`), eksi kırmızı, boş soluk. Kart manzarasının ışığı kenarda yumuşak biter.

## v159 Değişiklikleri (Claude Pro) — Hollanda gecesi teması (yalnız görünüm)
- Tamamı `index.html` stil bölümünün SONUNDAKİ tek blokta (`/* v159: Hollanda gecesi teması */`): renk değişkenleri, `--sil` (özgün siluet, iki tema için data SVG), `body::before` sabit manzara, `#hero .hero-top::before`. Kart/düğme/sekme sırası ve yerleri değişmedi; Okan bunu özellikle istedi, yer değiştirme.
- Kart zemini `--pane` (yarı saydam, `backdrop-filter` YOK: yazı okunur ve eski telefonda akıcı). Pencereler (`.sheet`) opak `--surface`.
- Yazı tipi depodaki Bricolage Grotesque (tutar) + Hanken Grotesk (metin). Stil bölümünde 12px altı yazı yok.
- Sekme ve üst başlık simgeleri çizgi SVG (`.lic`, `secIc()`); emojisiz sekme adları `I18N_EN` içinde.

## v158 Değişiklikleri (Antigravity) — Arayüz Tasarımı `v156` Orijinal Görünümüne Geri Alındı (`v157` Hesaplama/YTD Düzeltmeleri Korundu)
- `v157`'de eklenen tüm saydam cam (`html:not(.ui-matte)`, `UI_GLASS`) CSS ve JS kodu tamamen kaldırılarak arayüz `v156`'daki orijinal temiz görünümüne birebir geri alındı.
- **`renderYear` Hafta 53 → Hafta 1 Geçişi (`"Hafta 54"` Düzeltmesi):** `y.asOf` Hafta 53 (`2026-12-28`) olduğunda `wk + 1` yerine `isoWeek(addDays(y.asOf, 7))` kullanılarak `2027 toplamları`nda takvimde olmayan `"Hafta 54"` yerine doğru şekilde **`"Hafta 1 ve sonrasında..."`** gösterilmesi korundu.
- **Çarşamba `Datum verloning` YTD Kapsamı (`ytdTake` / `ytd_take`) & `pdf_parser.py` Tam Eşliği:** Çarşamba (`ws + 9` gün, ör. `06-01-2027`) kesimli Ocak ek bordrolarının `asOf` haftasını doğru eşleştiren `-9` ofseti, `automation/pdf_parser.py` `_merge_slip0` öncül çift ek bordro dalı ve `#nyNote` bilgi metni korundu.

## v156 Değişiklikleri (Claude Pro) — Ordu ve ikinci motor
- `automation/pay_engine2.js`: index.html'den kod almayan denetim motoru (BigInt kesir, aralık kesişimi, marjinal vergi). Uygulamaya yüklenmez. `calcPay`/`taxNormal`/`classifyShift`/`sumEntries` değişirse bu da kuraldan güncellenmeli (kopyalayarak değil).
- `automation/simulate_users.js`: sanal çalışanların bordrosunu ikinci motor keser, uygulama okur. `automation/app_sandbox.js`: ortak sahte sayfa.
- `ytdTake`/`ytdYr`/`ytdNewer`: yıl toplamı bordronun kendi tarihindeki yıla yazılır (`y`, `at`, `num`), en yeni tarihli bordro geçerli, `asOf` = kapsanan son hafta. PC botlarında `ytd_take`.
- `mergeSlip0`: asıl bordrodan önce gelen birden çok ek bordro kaybolmaz.
- `otLearn`: sınırı aşan saat zaten %185 (pazar gecesi) ise "fazla mesai yok" öğrenilmez; yanlış öğrenilmiş 0 kendiliğinden düzelir.
- `autoFromSlips`: `vacPayPct` bayram ödemeli haftalardan öğrenilmez. `ugBaseNet`: bayram parası, haftanın eksik saati kadar olağan gelir sayılır.

## v155 Değişiklikleri (Claude Pro) — Uygulama turu
- `tourSteps/tourGo/tourPos/tourEnd`, `#ovTour` (`.overlay`): 8 adım, sekmeye geçer, hedefi aydınlatır; hiçbir kaydı değiştirmez. Düğme "Burayı oku" içinde (`tourBtnHTML`).
- `tourAsk`: yalnız kaydı olmayan yeni kullanıcıya bir kez (`-tour` anahtarı), kurulum sorularından sonra `popPush('tour', 0)`; ona o açılışta "Yenilikler" gösterilmez. CI ekran görüntüsünde `-tour=1`.
- Tur açıkken `.app *{animation:none}`: duraklatılan giriş animasyonu kartı görünmez bırakıyordu.

## v153 Değişiklikleri (Claude Pro)
- `renderNyNote` / `#nyNote`: tarih aralığı `NY_FROM`–`NY_TO`; kapatma yalnız bellekte (`nyShut`), sonraki açılışta ya da arka planda 10 dk sonra yeniden çıkar. 8 Ocak 2027'den sonra (v154'te 4 Ocak'tan uzatıldı) kod ve öğe silinebilir.

## v152 Değişiklikleri (Antigravity) — Bayram Bordroları, Ayrı Ek Bordro Dökümü & `pdf_parser.py` Tam Uyum Düzeltmeleri
- **`holSplit` & `holGross` çalışılmamış/ayrı satırlı bayram ve park ek bordrosu uyumu:** (1) `holSplit(x, p)` artık `Loon normale/onregelmatige/overwerk` dışında ayrı brüt satır olarak gelen bayram ödemelerini (`Loon feestdagen`, `Feestdaguren`, `1e Kerstdag`, `Feestdag 100%` vb.) de idempotent biçimde `p.holPay` ve `p.wages` içinde gösterir (ET-regeling `housingGross` düşülmüş brütte bile korunur; ayrı `addOn` bordrosuna ait satırlar atlanır). (2) `holGross(x)` yalnızca `x.addOn` içindeki ayrı ek bordro satırlarını dışlar; böylece aynı haftada **park ek bordrosu** (`Paid Parking`) yüklü olsa bile ana bordrodaki bayram ödemesinin net etkisi (`gapWhy.holC`) doğru hesaplanır ve sahte `"ayarlarını kontrol et"` (`slipGap.big`) uyarısı çıkmaz.
- **Genişletilmiş Hollanda Tatil Ayrıştırıcısı (`HOL_KW`, `slipHolLines`, `oneOffLb`, `parseSlipPages`):** `à` işareti olmayan (`8:00 100,00%`), açıklama içinde yüzde taşıyan (`Feestdag 100% 8:00`), ondalık saatli (`8,00`), `1e ` / `2e ` önekli (`1e Kerstdag`, `2e Kerstdag`) ve tüm Hollanda resmî tatil adlarını (`pasen/paas`, `pinkster`, `hemelvaart`, `koningsdag`, `bevrijdingsdag`) kapsayan satır okuma eklendi; üst tabloda iki ayrı tatil günü (`120 + 120`) varken alttaki `Omschrijving` özet satırının (`240`) ikinci kez sayılması engellendi.
- **Ayrı Ek Bordro (`isApart` / `asAddOn`) Döküm, Yıllık Brüt/Zorgtoeslag ve Birikim Ortalaması Uyumu:** `renderBreak` içinde `Ek bordro` satırları yanıltıcı `"Düzeltme ve mahsup (Önceki haftalardan ya da borçtan)"` satırından ayrılıp **`Ek bordro (bayram ödeneği)`** / **`Sonradan gelen ek bordro`** olarak gösterilir. `mergeSlip0` `addOn` kayıtlarında `gross` ve `tax` saklar; `weekResult` `p.addOnGross` / `p.addOnTax` üzerinden ana bordro farkını bozmadan `Aylık Özet`, `Yıl Toplamları` ve `Zorgtoeslag` yıllık brüt sınırına dahil eder. `ugAvgPayInfo` (`ugBaseNet`) tek seferlik bayram/ek bordro sıçramalarını ayıklayarak `1–3` bordrolu kullanıcılarda haftalık birikim kapasitesinin şişmesini önler.
- **Tatil Kartı Çelişkisi & `automation/pdf_parser.py` Tam `v152` Eşliği:** `holNoticeHTML` henüz vardiya girilmemiş tatil günlerinde (`!i.markedOff`) `#holAsk` (*"O gün çalışıyor musun?"*) ile çelişen `"çalışmıyorsun"` yerine `"henüz vardiya girilmedi (çalışmazsan)"`, izinli işaretlendiğinde `"çalışmıyorsun (izinli)"` yazar. `automation/pdf_parser.py` ön yüzdeki `v101/v131/v149/v150/v152` kurallarının tamamıyla birebir eşitlendi ve `adversarial_audit.js` genişletildi.

## v151 Değişiklikleri (Claude Pro)
- `QT.late.end` = 22:00 / 23:00 / 00:00. Yalnız düğmeler değişti; listede olmayan kayıtlı saat (ör. 23:45) kutuda aynen kalır, hiçbir düğme seçili görünmez.

## v150 Değişiklikleri (Claude Pro) — Resmî tatil ödemesi
- `holsIn`/`holDay`/`holNoticeHTML`: bordrosu olmayan tatil haftasında kart (çalışıyor / izinli ve o gün düzenli çalışıyor / düzenli değil / bilinmiyor). Tahmine eklenmez. Hak kuralı: önceki 13 haftada o gün ≥7 kez; kısa geçmişte haftaların yarısından çoğu.
- `slipHolLines` → `slip.hol` (`feest|kerst|nieuwjaar` ya da tatil haftasında ≥%190 satır). `holFixHours` %200 satırını gerçek saate çevirir, `holSplit` dökümde "Bayram ödemesi"ni ayırır.
- `gapWhy.holC` (nete etkisi), `holWhyLines`, `slipDiagnose` bayram dalı; `slipGap.big` bayramla açıklanan farkta false (`d` değişmez).
- Öğrenme koruması: `oneOffLb`, `slipRates` ve `slipFullKeys` bayram haftalarını atlar. Ayrı ek bordro (`Ek bordro…`) `slipFacts` tahminine katılmaz.

## v149 Değişiklikleri (Claude Pro) — Birikim ve ek bordro hesap düzeltmeleri
- `ugAddApply`: birikim 0'a dayanınca `totalCash` yalnız gerçekten düşen tutar (`realD`) kadar azalır.
- `ugOnceDue(it)`: tarihsiz tek seferlik kalem, eklendiği günden sonraki ilk maaş gününe kadar geçerlidir (maaş gününden önce `savedAt` güncellenince kaybolmaz); haftası geçince kalemin altında not çıkar.
- `mergeSlip`: (1) `isApart`: ücret satırlı ama tamamı ayrıca ödenen (`paid ≈ payable`) ve saati asıl bordrodan az olan ek bordro (ör. bayram ödeneği) üstüne eklenir (`asAddOn`); haftayı baştan yazan ek bordro (`paid` = fark, gerçek nr 12/13/19) eskisi gibi yerine geçer. (2) Eşitlemede iki tarafta da olan `addOn` ikinci kez eklenmez. `healSlipAddOn` (açılışta) önceden şişmiş kaydı yalnız kesin eşleşmede düzeltir.
- `slipDiagnose`: haftada ek bordro varsa fazla saat için "vardiya girmeyi unuttun" demez. `adversarial_audit.js`'e testleri eklendi.
- Gerçek bir bayram bordrosu henüz görülmedi; 8 ve 15 Ocak 2027 bordrolarıyla doğrulanmalı.

## v148 Değişiklikleri (Antigravity) — Sonuç-Öncelikli Modern `Birikimim & Hedefim` Tasarımı, Penceresiz Hızlı Ekle/Düş ve Tüm Sekmelerdeki Etkileşim Düzeltmeleri
- **Birikimim & Hedefim (`#savGoal`):** Uzun 6 kutulu form yığını yerine en üste **Sonuç-Öncelikli Hedef Panosu** (`.savg-hero`) getirildi: halka göstergesi (`sim.regularCash <= 0` iken tek temiz halka; yalnızca ayrı ana birikim `sim.regularCash > 0` varsa çift halka ve `"Ana birikimine dokunmadan"` karşılaştırması — `totalCash=0` iken çıkan yanıltıcı *"Kenardaki ana birikimine (€0,00) hiç dokunmadan"* cümlesi kaldırıldı), ulaşma tarihi ve **3'lü özet şeridi** (`Birikim Hızı`, `Kalan Tutar + canlı TL karşılığı`, `Cebe Kalan Harçlık`). Hedef ve birikim hızı ayarları `🎯 Hedef & Birikim Hızı` çekmecesine (`#ug_edit_drw`, hedef yoksa otomatik açık, varsa tek dokunuşla açılır) sade etiketlerle (`Hedef adı`, `Hedef tutarı (€)`, `Şu an biriken (€)`, `Hedef tarih`, birleşik kaydırıcı + `0 €` destekli hız kutusu, isteğe bağlı `Bankadaki toplam param`) taşındı.
- **Penceresiz Hızlı Birikim Ekle/Düş & Güvenli Sıfırlama:** `+ Birikime Ekle` (`ugAdd`) ve `ugReset` içindeki tarayıcı `window.prompt()` / `window.confirm()` pencereleri kaldırıldı; tek dokunuşla `+€50`, `+€100`, `+€200`, `+€500` veya özel tutar ekleme/düşme çubuğu (`.savg-qadd`) ve `savedAt = today` damgalayan satır içi 2 adımlı sıfırlama eklendi. Mobilde canlı döviz şeridi 3 sütunlu kompakt hap görünümüne alındı.
- **Tüm Sekmelerde Etkileşim Düzeltmeleri:** (1) `Haftalık Plan`: yeni vardiya eklerken (`#ov`) tarih veya `Sabah/Öğle` değiştirildiğinde `Planlı` durumu otomatik güncellenir (`syncAutoPlanned`); `Haftalık Hedef` (`renderGoal`) planlı vardiyalardaki özel mola süresini (`pe.breakMin`) korur; `#ovPbAuth` `Escape`/arka plan/Enter tuşu desteği ve geçmiş haftada ayar kaydederken yanlış kilit hatası vermeme düzeltildi. (2) `Haftalık Döküm`: `renderBreak` geçmiş PDF bordrolarda `slipFacts` uygulayarak o bordronun kendi saat ücreti/ADV/tatil oranını gösterir; `renderSlipChk` her hafta için kendi `SET(w)` ayarını kullanır. (3) `Takvim`: seçilen günün vardiya/izin/elle saat satırları doğrudan tıklanarak (`data-act="edit"`) düzenlenebilir hale getirildi. `REL` 3.0 eklendi.

## v147 Değişiklikleri (Antigravity) — Kodsuz Yedekleme Tasarımı, Akıllı Bordro Fark Teşhisi, Yıllık Zorgtoeslag Sınır Kartı ve Gizli Şifreli Planbition Penceresi
- **Ayarlar › Yedek (`setTabSel === 'bk'`):** Ham JSON gösteren `#bk` ve `#imp` metin kutuları (`Elle yedek` / `copyBk` / `importBk`) tamamen kaldırıldı. Yerine durum rozetli, içerik özetli (`X kayıt · Y bordro · ayarlar`), tek tıkla dosya indirme / mobil paylaşım (`bkShare`) ve dosya seçildiğinde mevcut kayıtları kaybetmeden **`Mevcut Kayıtlarla Birleştir (Önerilen)`** veya **`Tamamen Bu Yedeğe Dön`** seçenekleri sunan güvenli önizleme (`BK_PEND`) kartı eklendi.
- **Akıllı Bordro & Vardiya Fark Teşhisi (`slipDiagnose` / `gapSmartHTML` & `slipCmpHTML`):** Normal haftalarda (`≤ €3`) sessiz kalır; PDF bordro ile girilen vardiyalar arasında eksik saat (`≥ 0.5 sa` kritik + gün tahmini / `0.20–0.49 sa` uyarı), toplam saat aynı olup `%150/%185` zamlı saatlerin `%100` normal saate yazılması (`slipCmpHTML` dahil), eksik araç eki, ayardaki kilitli ücretten düşük bordro saat ücreti, fazla saat veya büyük mahsup kesintisi varsa anlaşılır dille ve *"bu saatleri çalıştıysan ofisle görüş"* yönlendirmesiyle bildirir. Mevcut `gapWhyHTML` dilim dökümü altında aynen korunur; çekirdek maaş motoruna dokunulmadı.
- **Yıl Toplamları › Zorgtoeslag Brüt Sınır Kartı (`zorgYearHTML`):** Seçili yılda veri varsa resmi Belastingdienst tek kişi Zorgtoeslag yıllık brüt gelir sınırına (`2026: €40.857`, `2027: €43.017`) göre iki sade satır gösterir: (1) **Yüklediğin bordrolara göre** (`ytd.gross` / yüklenen bordrolar), (2) **Tahmine göre (girilen vardiyalarla)** (`+bordrosuz haftaların tahmini`). İnce ilerleme çubuğu ve tek cümlelik durum notuyla karmaşıklık yaratmadan bilgilendirir.
- **Planbition Güvenli Giriş Penceresi (`#ovPbAuth`):** Şifreyi düz yazı gösteren 3 ardışık `window.prompt()` kaldırıldı; şifresi gizli (`type="password"`, Göster/Gizle düğmeli) tek bir uygulama içi modal pencereye taşındı. `REL` 2.9 eklendi ve `adversarial_audit.js` yeni testlerle genişletildi.

## v146 Değişiklikleri (Claude Pro) — Kategorik güncelleme notları
- `relList`: madde başındaki `[new]`/`[calc]`/`[ui]`/`[fix]` etiketine göre ✨ Yenilikler / 🧮 Hesaplama düzeltmeleri / 🎨 Arayüz düzeltmeleri / 🔧 Diğer düzeltmeler başlıkları altında gruplar (`REL_CATS`, `.rel-cat`); etiketsiz eski notlar düz liste. REL 2.8 ve 2.7 kısa, etiketli maddelerle yeniden yazıldı. CLAUDE.md §3.6'ya kural eklendi.

## v145 Değişiklikleri (Claude Pro) — Duyuru tekrarı + sade güncelleme notları
- Duyuru (`ann`) artık `rep: 'once'|'daily'|'weekly'` taşır. Worker `/api/announce` `b.rep`i doğrular; aynı metin yalnız tekrarı değişerek yayınlanırsa `id`/`t` korunur. İstemci: görülme kaydı `{id, d}` (JSON; eski düz id okunur, gün yok sayılır), `annDue(a)`: farklı id → göster; `daily` → `d < today`; `weekly` → `weekStart(d) < weekStart(today)`. Düzenleyicide Bir kez / Her gün bir kez / Her hafta bir kez seçimi (`annRep`). Gösterim `popPush('ann')` kuyruğunda (diğer pencerelerle çakışmaz).
- REL 2.8 ve 2.7 metinleri sadeleştirildi (yeni REL yok; duyuru sahibe özel).

## v144 Değişiklikleri (Antigravity) — `claude.ai` Uzak MCP Sunucusuna (`shiftpay-mcp` v3.0) Zorunlu Mühendislik Kapısı Enjekte Edildi
- **`server/shiftpay-mcp-worker.js` (`v3.0.0`):** `claude.ai` (telefon/web sohbeti) bağlandığı anda MCP `initialize` `instructions` üzerinden 7 boyutlu Antigravity çapraz denetim protokolünü doğrudan sistem talimatı olarak alır (`CLAUDE.md`'yi okumayı unutsa bile devreye girer).
- **`github_edit_and_push` Zorunlu Ön-Kapı & CI Bekçisi:** Kod dosyaları değiştiğinde 5 boyutlu somut `audit_checklist` (`ok`/`tamam` gibi geçiştirmeleri reddeder, en az 25 karakter teknik kanıt zorunlu), 7 dosyada atomik `APP_VER` eşitlemesi, `I18N_EN` Türkçe karakter sızıntı kontrolü ve tekrarlı statik HTML `id` kontrolü commit oluşturulmadan önce denetlenir. Commit sonrası GitHub Actions `Pre-Deploy Safety Guard` (`node automation/adversarial_audit.js` — 4.690+ test) otomatik beklenir; başarısız olursa Azure log yönlendirmesinden tam `[FAIL]` satırları çekilip `isError: true` olarak Claude'un önüne düşürülür.
- **`github_ci_status` Geliştirmesi:** `wait_for_completion: true` ve başarısız çalışmalarda otomatik `[FAIL]` hata logu çıkarma (`fetchFailedJobLogExcerpt`) eklendi.

## v143 Değişiklikleri (Antigravity) — Tam Çapraz Düzeltmeler (v142 Kalan Açıklar, Yılbaşı 2026→2027, Tatil Kartı, Metin Grameri) & Otomatik CI Çapraz Denetim Motoru (`adversarial_audit.js`)
- **Birikim Cuma–Pazar geçmiş Perşembe ve metin tekrarı düzeltmesi:** `ugRunTrack` içinde `minPay = today > thuNow ? addDays(thuNow, 7) : thuNow` yapılarak Cuma–Pazar günlerinde o haftanın geçmiş Perşembe maaş gününün yatırılmış sayılması önlendi. `ugDurTxt(days)` saf süre birimi döndürecek şekilde düzenlendi (`days=0` için ayrı `"bugün hedefe ulaşırsın"` / `"reaches the goal today"` dalı), böylece `"5 gün sonra sonra"`, `"Bugün sonra"`, `"in in 1 day"`, `"in Today"`, `"1 wks"` ve `"1 days"` (`renderBreak` araç günü ve `renderMonth` hafta tekil/çoğul dahil) tamamen temizlendi.
- **PDF bordrolu haftalarda ücret dokunulmazlığı (`slipFacts` & `rateSave`):** `slipFacts` artık PDF bordronun üzerinde kendi `x.rate` ücreti varsa (`x.rate > 0 && x.rateFound !== false`) kilit durumuna veya `rateSetW` varlığına bakmaksızın `slipRates` ile birebir aynı şekilde o bordronun gerçek saat ücretini kullanır (`autoFromSlips` ise `lock.rate` ile bordrosuz haftaların ayarını korumaya devam eder). `rateSave` tarihi `01-04`e geri sarmak yerine `weekStart(today)` yazar.
- **2026 → 2027 yıl geçişi, `ytdByYear` izolasyonu ve Yıl Seçici:** `wYear(w)` artık PDF ödeme tarihini (`sl.date`) veya ödeme Perşembesini (`addDays(w, 10)`) baz alır; böylece `28 Aralık 2026` (Hafta 53, ödeme `7 Ocak 2027`) hem `SET().taxYear`, hem `Aylık Özet` hem `Yıl Toplamları`nda tutarlı biçimde `2027`ye yerleşir ve `mhAutoPull` her iki yılı da `existingNums` listesine ekler. `state.ytdByYear` ile yılların kümülatif bordro verileri (`gross/tax/ins/vacBal`) birbirinden izole edildi (2026 sağlık sigortası toplamının 2027 ilk bordrosuna sızması ve 2026 YTD'nin silinmesi önlendi, `mergeStates`/`normalize` uyumlu) ve `renderYear` başlığına `2026 / 2027` yıl seçici (`data-act="yrSel"`) eklendi.
- **Resmî tatil kartı (`#holAsk`):** `holNo` (`"Hayır, izinliyim"`) artık `userEdited: true` ve `u: Date.now()` damgalar (Planbition aktarımı kullanıcının izin tercihini sessizce ezmez); `31 Aralık` (`official: false`) kartında çelişkili *"Resmî tatilde çalışırsan ek ücret..."* alt notu gizlendi; tüm tatil adları/notları/düğmeleri (`"Sonra sor"` → `"Ask later"`, `"Kutsal Cuma"` → `"Good Friday"`) tam çift dilli yapıldı.
- **Zorunlu Genel Çapraz Denetim Motoru (`automation/adversarial_audit.js` + CI + `CLAUDE.md §0`):** `index.html` kodunu gerçek V8 sanal DOM içinde yükleyip 7 genel boyutta (200+ maaş kombinasyonu, geçmiş bordro farkı değişmezliği, Pzt–Paz + 2026→2027 zaman yolculuğu, tüm kartlar + 7 ayar sekmesi TR/EN render, tekrarlı kelime / `NaN` / İngilizce mod Türkçe sızıntı tarayıcısı) **4.680+ gerçek çalışma zamanı testini** koşturan `automation/adversarial_audit.js` yazıldı ve `.github/workflows/deploy-cloudflare.yml` Pre-Deploy Safety Guard adımına bağlandı. `CLAUDE.md` §0 ve `buildAiContinuationPrompt` yeni zorunlu disiplinle güncellendi. `REL` 2.8 güncellendi.

## v142 Değişiklikleri (Claude Pro) — Antigravity denetimindeki 5 bulgu
- `slipFacts`: `lock.rate` açıkken de `ws < S.rateSetW` olan bordrolu haftalar kendi bordro ücretini kullanır (v140 kartı ücreti kilitleyince 2026 farkları ve `calibFit` bozuluyordu). `rateSetW` olmayan eski kilitler eskisi gibi.
- `rateAskInfo`: `rateSetW` yoksa yalnız `2026-12-14` haftasından sonraki bordrolar karşılaştırılır; `#rateAskIn` kutusu stillendi.
- `ugRunTrack`: `pay0 = max(ugFirstPayAfter(savedAt), bu haftanın perşembesi)`; güncellenmeyen geçmiş maaş günleri sayılmaz, hafta içinde tarih sabit.
- Birikim uyarısı: `tCap = tCash` (düzenli gelir/gider her iki durumda); `incl` metni kalem varsa formüllü metni gösterir.
- `gapDayGuess`: `mCnt` (belirsiz değişiklik sayısı) ve toplam `mMin`; iki günse "iki gününde toplam". REL 2.8.

## v141 Değişiklikleri (Claude Pro) — Vergi eğrisi yıla göre (2026 / 2027)
- `SET(ws)`: `S.taxYear = yıl(hafta başı + 10 gün)` (ödeme perşembesi; 28 Ara 2026 haftası → 2027).
- `taxNormal(x, S)`: `TAX_KNOTS` (2026 bordrolarından) aynen; `S.taxYear >= 2027` ise resmi kurallardan (Belastingdienst fisin2027: %35,84 ≤ €39.337, %38,02 ≤ €80.819; AHK €3.164, €30.910'dan %6,34 azalır; arbeidskorting %8,273 ≤ €12.438, %30,297 ≤ €26.865, %1,869 ≤ €47.784, en çok €5.791, sonra %6,51 azalır) hesaplanan haftalık `2027 − 2026` farkı eklenir (±€8 sınırlı, üst sınır %35,84). Yıllıklaştırma 52 × 1,08 = 56,16 (2026 eğrisine en iyi uyan ~55,9). Tipik €550–700 vergilendirilebilir haftada vergi −€2,8…−€3,1.
- 2026 haftaları değişmedi (demo/ug durumlarında 80 hafta × 2 mod birebir). `bTaxRate` (bijzonder tarief) değişmedi (2027 etkisi ≈ +0,1 puan). 2028 gelince `TY`ye 2028 satırı eklenmeli; ilk 2027 bordroları gelince sapma kontrol edilmeli. CI `taxNormal` regex'i (TAX_KNOTS satırı + fonksiyon) korunuyor; kod fonksiyonun içinde.

## v140 Değişiklikleri (Claude Pro) — Yeni yıl saat ücreti kartı
- Yeni `#rateAsk` kartı (`renderRateAsk`/`rateAskInfo`, `renderAll` içinde `renderHol`dan sonra). (1) `year`: her yıl 4 Ocak – 1 Mart arası, aktif kullanıcıda (son 3 ayda vardiya ya da bordro var), `settings.rateChk < yıl` ve o yılın (`weekStart(y-01-04)`ten itibaren) tam PDF bordrosu yoksa: ücret kutusu + Kaydet / Bordro ekle (`slipAdd`) / Değişmedi. Kaydet: `rate`, `lock.rate=1` (açılıştaki öğrenme eski bordrodan geri yazmasın), `rateSetW = yılın ilk haftası`, `rateChk = yıl`. (2) `slip`: `lock.rate` açıkken `rateSetW`den sonraki son tam bordronun ücreti ayardakinden farklıysa (`rateAskSkip` değilse) her zaman sorar: Evet (kilit ve `rateSetW` silinir, sonraki bordrolar ücreti kendisi günceller) / Hayır (`rateAskSkip = o ücret`). Ayarlardan elle ücret değişince `rateSetW = bu hafta`.
- Bordro zorunlu değil; hesap motoru değişmedi. REL 2.7'ye madde eklendi.

## v139 Değişiklikleri (Claude Pro) — Fark kutusunda gün tahmini
- Yeni `gapDayGuess(ws, S, sh)` (`gapWhy` → `out.dayG`): bordroda gün gün saat olmadığından, her vardiyanın başlangıç/bitiş (±90 dk), molası (0/15/30/45/60) değiştirilerek ya da gün çıkarılarak bordrodaki %100/%150/%185 dakikalarını (±1 dk) tutturan en küçük değişiklik aranır: önce tek değişiklik, yoksa iki gün (anahtar tablosuyla). Tam tutan çözüm 1 dk paylıdan önce gelir; aday `sumEntries` ile doğrulanır. `otWeekH` sınırına yakın haftada etki tüm hafta yeniden hesaplanarak bulunur. Sonuç `GDG_C` ile önbelleklenir.
- Eşit en iyi çözümlerin hepsinde ortak değişiklik `sure` (📅 gün: bitiş 22:00 → 22:11), diğerleri `maybe` (şu günlerden birinde 0:15 eksik); olası günler neredeyse tüm haftaysa `any`: "hangi günde olduğu bordrodan anlaşılmıyor". Hesap ve toplam farka dokunulmadı.
- REL 2.7'ye madde eklendi.

## v138 Değişiklikleri (Claude Pro) — Fark kutusunda renk
- `gapWhyHTML()` içindeki `sg()`: pozitif tutar `var(--good)` (yeşil), negatif `var(--bad)` (kırmızı), sıfır renksiz. REL 2.7'ye madde eklendi.

## v137 Değişiklikleri (Claude Pro) — Bordro farkında saat dilimi ayrımı
- `gapWhy()`: `hPart` (saat farkının nete etkisi) artık `hBands` ile dilimlere bölünüyor: girilen saatlerden başlayıp sırayla %100 (`norm`), %150 (`irr`), %185 (`over`) bordrodakiyle değiştirilir, her adımın `calcPay().payable` farkı o dilimin katkısıdır; önce tatil saati/oto tatil ücreti farkı `hOther` ayrılır. Parçaların toplamı = `hPart` (toplam fark ve `rest` değişmedi).
- `gapWhyHTML()`: "Saat farkı" satırının altında `◦ %150 saatler: 5:00 → 6:00 (+1:00) → +€x` alt satırları; toplam aynıysa "(toplam aynı, saatler farklı dilimde)". Yüzdeler `S.mNormal/mIrr/mOver`den gelir.
- REL 2.7 eklendi.

## v136 Değişiklikleri (Claude Pro) — Birikim hedef tarihi kaymıyor
- `ugRunTrack(..., anchorIso)`: takvim `ug.savedAt`ten (ayrılan/toplam tutar en son elle güncellendiği gün; `ug_saved`/`ug_total`/`ugEdit`/`ugAdd` damgalar) sonraki ilk **perşembe**den başlar, birikim her maaş gününde eklenir; hedef tarihi = tutarın aşıldığı maaş günü (geçmişte kalırsa bugün). Eskiden her açılışta "bugün + 7 gün"den başladığı için tarih gün gün kayıyordu.
- `incl` açıkken birikime yalnız **tek seferlik** (`freq:'once'`) gelir/gider eklenir/düşülür; düzenli kalemler yalnız harçlığı/üst sınırı (cap) etkiler. Haftalık birikimden büyük tek seferlik gider artık eksiye düşer (açık birikimden çıkar; eskiden 0'a kırpılıp kayboluyordu). `ugItemWeeklyAt(..., cutIso)`: tek seferlik kalemin "geçti" ölçütü takvimde `savedAt`.
- Tarihsiz tek seferlik kalem `added` ile eklendiği güne sabitlenir (`ugAddedStamp`, `UG_STAMP_DIRTY` → `saveLocal`). Test: aynı veriyle 14–24 Aralık her gün aynı tarih (incl açık 25 Şub, kapalı 18 Şub); eski sürüm 23→28 Şub kayıyordu. Maaş hesabına dokunulmadı.

## v135 Değişiklikleri (Claude Pro) — "Geçen haftanın planını kopyala" kaldırıldı
- `renderHero` boş hafta callout'undan `copyPrevWeek` düğmesi ve `prevShifts` hesabı, `act` işleyicisi ve Burayı oku'daki (TR/EN) bahsi silindi. Diğer akışlar (Planbition'dan getir, gün düğmeleri, Son bordro haftasını aç) aynen.

## v134 Değişiklikleri (Claude Pro) — Yapılan / Planlı dahil renkli
- `renderHero`: mod düğmeleri `.seg.modeseg` (`.m-done` yeşil `--good`, `.m-all` mor-mavi yeni `--plan`/`--plan-ink`/`--plan-soft`, açık/koyu tema ayrı); `planlı dahil`de tutar `.big.mall` ile mor-mavi; tutarın altında `.modetag` rozeti ("Sadece tamamlanan vardiyalar" / "Planlı vardiyalar dahil tahmin"). Bordrolu haftada (chip) değişiklik yok. Hesaplamaya dokunulmadı.

## v133 Değişiklikleri (Claude Pro) — Sade görünüm denemesi KALDIRILDI
- Okan istemedi: v132'deki `ui-sade` CSS'i, `sadeApply()` ve `?sade=` bayrağı tamamen silindi; `index.html` v131 ile aynı (yalnız sürüm). Cihazlarda kalmış `maas-takip-v1-sade` anahtarı artık hiçbir şey yapmaz.

## v132 Değişiklikleri (Claude Pro) — Sade görünüm DENEMESİ (yalnız `?sade=1` ile)
- `html.ui-sade` sınıfı yalnız `?sade=1` ile açılır (cihazda `LS-sade`), `?sade=0` kapatır. Varsayılan görünüm piksel olarak aynı; REL notu yok (Okan onay verene kadar kimse görmez).
- Yalnız düzen/CSS + `sadeApply()` (MutationObserver ile #hero/#goal/#days/#hello yeniden çizilince): `#secBanner` gizli; Merhaba kartı, uygulama kur bandı, ÖNEMLİ ayar kontrolü ve 3 bordro kutusu tek "N öneri var" satırında (`#sadeBar`, dokununca açılır, yanında Sorun bildir); Hesap ayrıntıları (bar/legend/facts/alt) ve Haftalık Hedef'in önerilen planı "Göster ▾" ile açılır; dolu/izinli/iptal günlerde gün düğmeleri güne dokununca (`SADE_X`); mobilde Ayarlar ikon. Hesaplama ve render fonksiyonlarına dokunulmadı.
- Test: 390/1280, açık/koyu, sade açık/kapalı arayüz taraması 0 sorun; ana sayfa yüksekliği 4090 → ~2040 px.

## v131 Değişiklikleri (Claude Pro) — Önek olmadan gelen netteki kira satırı (ET-uitruil huisvesting)
- Sorun bildirimi: Hafta 48'e sonradan gelen ek bordro (nr 40, Eindejaarsuitkering) yüklenince fark −€123 oldu. Bu bordroda netteki kira satırı `Inhouding/Vergoeding` öneki olmadan "ET-uitruil huisvesting" yazıyor; `SLIP_ROWS` onu `housingGross` sanıp (zaten dolu olduğu için) atlıyordu → `housingNet = 0`, tahmin kirasız.
- `parseSlipPages` + `automation/pdf_parser.py`: `housingGross` eşleşmesi `sec === 'net'` (Netto loon sonrası) ise `housingNet` sayılır. 19 gerçek bordro PDF'i eski/yeni birebir aynı; sentetik nr-40 bordrosu `housingNet 0 → 136.52`, artık 0.
- `healSlipHousing(ws)` (açılışta): kaydedilmiş PDF bordroda `housingNet = 0`, `housingGross > 0` ve açıklanamayan eksi = (ayarlardaki toplam kira − housingGross) ±2 kuruş ise `housingNet` doldurulur, `learnV = 0`. Test: Okan'ın senaryosunda fark −€123,80 → +€13,19 (yıl sonu ek bordrosu; "ek bordro hariç +€0,87").

## v130 Değişiklikleri (Claude Pro) — Birikimim'de yazarken klavye kapanması
- Sorun bildirimi (iOS): Birikimim kutularında her tuşta klavye kapanıyordu. Neden: v121 `MutationObserver` sayfadaki HERHANGİ bir öğe `hidden` olunca `resetHorizScroll()` çağırıyordu; v127+ bu fonksiyon odaktaki kutuyu `blur()` ediyor. `renderSavGoalLive` her tuşta ipucu/düğme `hidden` güncellediği için odak düşüyordu.
- Düzeltme: gözlemci yalnız `.overlay`/`.imgbox` kapanınca tetiklenir; `resetHorizScroll` yalnız pencere (`.overlay`, `.imgbox`) içindeki kutudan odağı alır. Test: ug_total/ug_wk_in/fx_amt/s_myName yazarken odak kalıyor; Kayıt penceresi kapanınca odak düşüyor ve alt çubuk geri geliyor.

## v129 Değişiklikleri (Claude Pro) — Haftalık Plan'dan "+ Tatil" kaldırıldı (hesaplar aynen)
- `renderDays` gün kartı `addrow`: `+ Tatil` düğmesi kaldırıldı (Sabah/Öğle/İzinli/İptal kaldı; telefonda 4 düğme tek satır, dar ekranda 2x2).
- `openSheet`: `Tatil saati` sekmesi (`#tabVac`) yalnızca **mevcut** bir tatil kaydı düzenlenirken görünür; yeni tatil kaydı girilemez (`o.tab === 'vac'` gelse bile `shift`e düşer).
- Dokunulmayanlar: `type:'vacation'` kayıtlarının hesaptaki yeri (`sumEntries` vacH, `calcPay` vacPay/vacAutoH/vacGeld, tatil bakiyesi, bordro `sh.vac`, `vacEndDay` hatırlatması, takvim). Eski kayıtlar listede görünür ve düzenlenip silinebilir.

## v128 Değişiklikleri (Antigravity) — iPhone Alt Sekme Çubuğu Konumu ve Kaydırarak Sekme Değiştirme Düzeltmesi
- **Alt sekme çubuğunun yukarı kayması giderildi:** `v127`'de eklenen `viewport-fit=cover` iOS ana ekran uygulamasında `env(safe-area-inset-bottom)` değerini `34px` artırıp `.maassubbar` çubuğunu `44px` yukarı taşıyordu; kaldırılarak eski tam alt konumuna (`bottom: 10px`) döndürüldü (`16px` form yazı boyutu korunduğu için iOS otomatik yakınlaşma yine engellenir, ekran `390px` tam genişlikte kalır).
- **Aşağı kaydırıp sekme değiştirince oluşan hata giderildi:** `.app` üzerindeki `overflow-x: clip` WebKit'te içerdeki `position: fixed` çubuğun boyanmasını bozduğu için önceki `overflow-x: hidden` yapısına dönüldü; ayrıca `a === 'maasSub'` sekme geçişinde `TAB_SCROLL` yüksekliği yeni sekmenin gerçek boyuna sınırlandı (`maxY`), `BAR.closedAt` ve `BAR.y` senkronlanarak programatik kaydırmanın alt çubuğu yanlışlıkla gizlemesi veya takılı bırakması önlendi.

## v127 Değişiklikleri (Antigravity) — Gelen 6 Geri Bildirimin Tamamı Düzeltildi (Bugünkü Vardiya Durumu, Takvim İzin Rengi, iOS Yakınlaşma/Kayma, Burayı Oku)
- **Bugünkü henüz başlamamış vardiya rozeti (`isUpcoming`):** Bugüne girilen ama başlama saati henüz gelmemiş bir vardiya (`e.planned` işaretli olmasa bile, örn. Perşembe sabahı `14:45–00:00` vardiyası) artık `itemHTML` ve `renderCal` içinde erken `"Tamamlandı"` görünmez; başlama saatine kadar `"Planlı"` kalır, saatinde `"Çalışıyor"`, bitince `"Tamamlandı"` olur. `openSheet` bugüne henüz başlamamış yeni vardiya eklerken `Planlı` kutusunu otomatik işaretler; `endedSig` tüm vardiyalarda başlangıç/bitiş geçişini canlı yakalar.
- **Takvimde İzinli / İptal gün renkleri (`renderCal` / `calDayDetailHTML`):** `type === 'off'` (`İzinli`) günler önceden boş günler gibi renksiz kalıyordu; artık takvim ve gün detayında alttaki açıklamayla aynı turkuaz izin renginde (`k-vac`), `İptal` günler ise ayrı iptal tonunda (`k-can`) gösterilir.
- **iPhone / iOS Safari otomatik yakınlaşma ve sağa-sola kayma düzeltmesi:** Mobilde (`<=959px`) tüm `<input>`, `<select>` ve `<textarea>` alanları en az `16px` (`font-size: 16px !important`) yapıldı (`#repText`, `#repWeek`, `.savg-*` dahil), `viewport` (`maximum-scale=1, viewport-fit=cover`) + `overflow-x: clip` eklendi ve pencere kapanışı / sekme geçişlerinde `resetHorizScroll()` ile odak ve yatay kayma sıfırlandı.
- **"Burayı oku" 2. madde:** Dar "45 saat" başlığı yerine uygulamanın farklı bordro ve çalışma sistemlerine (konut/ET, sigorta, çarpanlar, fazla mesai sınırı, araç eki, sabit ek kalemler) uyum sağlayarak tahmini ve haftalık hedef planını bordroya en yakın şekilde hesapladığını anlatan maddeyle güncellendi. `REL` 2.3 güncellendi.

## v126 Değişiklikleri (Antigravity) — "Burayı oku" / "Read this" Rehberi Baştan Sona Yenilendi (Sade TR & EN)
- `USE_TIPS_SHARED`, `HELLO_PRIVACY_LOCAL`, `HELLO_PRIVACY_CLOUD` ve `FB_NOTE_SHARED()`: eski/kaldırılmış ayar adları (*Rahat %20 / Dengeli %35 / Hızlı %50*, `÷ 4,33`, `AES-256`, iç içe ayar yolları ve yapay zeka kokan pazarlama cümleleri) tamamen temizlendi.
- Yerine güncel özellikleri ("Şu an çalışıyor" / "Yapılan", geri alınabilen İzinli/İptal, 45 saat üstü `%185` fazla mesai, 3+ bordroyla otomatik öğrenme + "Fark nereden geliyor?" & Bordro kontrolü, Haftalık Hedef, Takvim, Birikim & döviz, çevrimdışı çalışma, vardiya hatırlatması ve otomatik karartmalı Sorun bildir) doğal, anlaşılır Türkçe ve İngilizceyle anlatan 3 kısa bölüm yazıldı.
- İngilizce modda `#helloTipsBox` üzerine `translate="no"` eklenerek `trNode` alt-kelime çakışmaları önlendi; `helloTips` aç/kapat butonunun İngilizce modda Türkçe `"Kapat"` yazması düzeltildi (`L('Burayı oku', 'Read this')` / `L('Kapat', 'Close')`). `REL` 2.3 güncellendi.

## v125 Değişiklikleri (Antigravity) — Denetim Düzeltmeleri (Hesap Motoruna Dokunmadan Hedef/45sa, Önizleme, PDF/OCR Karartma ve Altyapı)
- **Çekirdek maaş motoru korundu:** `calcPay`, `taxNormal`, `sumEntries`, `weekResult`, `parkOf`, `autoFromSlips`, `calibFit`, `otLearn`, `mergeStates` ve `ugAvgPayInfo` fonksiyonlarına tek satır dokunulmadı; tüm haftalık/bordro/birikim hesapları %100 aynı sent değerlerini üretir.
- **Haftalık Hedef & 45 saat (`otWeekH`):** `netWithExtra(t, h, S)` ve `hoursToGoal` artık `S.otWeekH` eşiğini aşan ek saatleri `%185` (`over`) olarak sayar; `renderGoal` her zaman `weekResult(view.week, 'fixed')` / `weekEntries(view.week, 'fixed')` kullanarak `planMode === false` iken de bugünkü bitmemiş (planlı olmayan) vardiyayı sayar ve bugünü tekrar boş gün önermez; aynı güne girilen çoklu planlı vardiyalar (`plannedExtra`) ve `!reached` ek saat önerisi (`nx`) de `otWeekH` kuralıyla uyumlu hale getirildi.
- **Sorun bildir önizlemesi & paketi:** `repDayCards(ws)` (`weekResult(ws, 'done')` korunarak) `İzinli`/`İptal` günlerde altta gizlenen eski vardiyaları artık göstermez ve `totH` toplamına katmaz; henüz bitmemiş/planlı saatleri `(+X:XX planlı)` olarak ayrı yazar. `repCalcPack(ws)` içinde `manual` saatler (`h100/h150/h185`), gizli vardiya etiketi, `otWeekH` ayarı eklendi ve `"bordro − tahmin (hesaba yatan)"` satırından `parkOf(p)` düşüldü.
- **PDF & OCR otomatik karartma (`repPdfAdd` / `piiScan`):** Adres (`addr`) bulunan satırın aynı sütundaki 1–2 satır üstündeki unvansız (`De heer` yazmayan) ad-soyad satırları (`piiAddrHeader`) da otomatik karartılır; `myName` iki ayrı satıra bölündüğünde `missed` ile reddetmek yerine her iki satırı bulup siyahla kapatır.
- **Altyapı:** `sw.js` çevrimdışı yakalamada `./index.html` yedeğini yalnızca `e.request.mode === 'navigate'` için döndürür; `server/bildirim-worker.js` çoklu sahip aboneliğini (`own:subs`) destekler ve `404/410` ölü abonelikleri otomatik temizler; `automation/calc_replay.py` öğrenme algoritması testleri için `--relearn` seçeneği aldı. `REL` 2.3 notları güncellendi.

## v124 Değişiklikleri (Claude Pro) — Haftalık Hedef "Planladığın saatlerle" tutarı "Planlı dahil" ile aynı
- Sorun bildirimi: hedef kartı bugüne girilmiş, planlı olmayan ama henüz bitmemiş vardiyayı hiç saymıyordu (planMode `weekResult('done')` onu dışlıyor, plannedMap de yalnız planlıları alıyordu) → tahmin ~€93 düşük.
- `weekEntries(ws,'fixed')`: planlı olmayan tüm vardiyalar (bitmemiş olanlar dahil). `renderGoal` planMode'da `cur`/`wEnts` artık `'fixed'` kullanır.
- `renderGoal.netH`: haftalık `otWeekH` eşiği eklenen günlere sumEntries ile aynı sırayla (en son günden geriye; over→irr→norm) uygulanır. Test: Okan'ın senaryosunda eski €317,03 → yeni €410,26 (= üstteki Planlı dahil); 50:30 saatlik haftada hedef = başlık €655,01.

## v123 Değişiklikleri (Claude Pro) — Gün başlığında saat toplamı alta kaymasın
- Kullanıcı bildirimi (iOS 390px, ekran görüntüsüyle): bugünün başlığında "Şu an çalışıyor" rozeti varken sağdaki "7:30 saat" alt satıra iniyordu. Sebep: mobil media query'de `.dayhead { flex-wrap: wrap }`. Artık `nowrap` + `align-items: flex-start`, `.d` esner (rozet kendi içinde satır kırar), `.tot` hep sağ üstte. Masaüstü etkilenmez. REL 2.2'ye madde eklendi.

## v122 Değişiklikleri (Claude Pro) — Sorun bildire bordro PDF'i
- `#repFile` artık PDF de kabul eder. `repPdfAdd(f)`: PDF dosyası GÖNDERİLMEZ; `loadPdfJs()` ile her sayfa (en çok kalan fotoğraf hakkı kadar, ~1080 px genişlik) tuvale çizilir, `getTextContent()` parçaları satırlara gruplanır (y ±3), her satır `piiFind` ile taranır → satır kutusu siyahla kapatılır; "De heer/Dhr./Mevr." parçasından sonraki en çok 3 satırda aynı sütundaki parçalar (adres) da kapatılır. Tüm metinde bulunup yeri bulunamayan bilgi olursa PDF eklenmez. Sayfalar JPEG olarak fotoğraf gibi eklenir (🔒 rozet, büyütme). OCR'ye göre kesin konum; gerçek bordroda ad/adres, personel no+doğum tarihi satırı, IBAN satırı ve iletişim kişisi kapandı (bazı yan sütun satırları da fazladan kapanabilir).

## v121 Değişiklikleri (Claude Pro) — PARÇA 2 tamamlandı + alt sekme + sahibe doğrudan gelen kutusu
- **Fotoğrafta otomatik karartma:** `piiScan()` OCR satır kutularıyla (`recognize(…, {}, { text, blocks })`) her satırı `piiFind` ile tarar; "De heer/Dhr./Mevr./Naam" satırından sonraki en çok 3 yakın satır (adres bloğu) da işaretlenir. `repRedact()` işaretli satırları gönderilecek görüntüde siyah kutuyla kapatır (okunan→gönderilen ölçek). Tüm metinde bulunup satırda yeri bulunamayan bilgi (`missed`) varsa fotoğraf eklenmez. Küçük resimde "🔒 N" rozeti, bilgi kutusu `REP.info` ("N satır … siyahla kapatıldı, büyütüp kontrol et"). Gerçek bordroda ad/adres/doğum tarihi/personel no satırları kapandı, tutar tablosu açık kaldı (test).
- **6 görsel + uzun ekran görüntüsü:** `REP_MAXIMG = 6`; `repImgShrink` genişliği sınırlar (gönderilen 1080×4200, okunan 1600×7000). Worker `n ≤ 5`, `imgs ≤ 6`, okuma/silme döngüleri 6.
- **Hesaplama bildirimi:** `calcj` vardiyalarından `tag` (Planbition bölüm adı) çıkarıldı; hafta listesi "Hafta 49 · 30 Kas–6 Ara · ✓ bordro var" (`repRange`). Varsayılan hafta değişmedi (en son hafta).
- **Sahip:** "Oku"/bildirim → `repOpen('inbox')` doğrudan gelen kutusu görünümü ("Sorun bildir formuna geç" düğmesi); formda üstte "📥 Gelen bildirimler (N)". Selamlamadaki düğme açık bildirim varsa gelen kutusunu açar. Eski "formun altında kutu" kaldırıldı.
- **Alt sekme çubuğu:** `MutationObserver` herhangi bir pencere (`.overlay`/`.imgbox`) kapanınca çubuğu geri getirir; pencere açıkken ve kapandıktan sonraki 700 ms kaydırma çubuğu gizlemez (body kilidinin yarattığı sahte kaydırma yüzünden gömülüyordu).
- **Yenilikler:** 2.0 ve 2.1 maddeleri ekran/bölüm adıyla başlayacak şekilde yeniden yazıldı; 2.2 eklendi.

## v120 Değişiklikleri (Claude Pro) — Haftalık 45 saat fazla mesai (%185)
- Kullanıcı bildirimi (Hafta 49, 51:15 saat): bordroda "Loon overwerkuren 6:15 à 185%" vardı, uygulama bu saatleri %150 sayıyordu → ~13,8 € fark; ADV de 45 saat yerine 49:15 üzerinden hesaplanıyordu. Kural: haftada `otWeekH` (DEFAULTS 45; 0 = kapalı) saati aşan saatler haftanın EN SON saatlerinden başlayarak %185 olur (önce zaten %185 olanlar, sonra %150, sonra %100). `sumEntries()` içinde uygulanır (yalnız haftalık listelerle çağrılıyor). ADV `non185` olduğu için kendiliğinden 45 saate iner. Hafta 45 (47:05 → 2:05 fazla mesai) de aynı kuralı doğruluyor.
- `otLearn(ch)`: saatleri bordroyla tutan (±0,3 sa) tam PDF haftalarında, bordrodaki %185 saati veren sınırı 38–60 arasında 0,25'lik adımlarla arar (45'e en yakın); sınırı aşan ama fazla mesai ödenmeyen hafta varsa 0 (kapalı). `autoFromSlips` sonunda ve açılışta çalışır; `lock.otWeekH` saygı görür.
- Test: kullanıcının paketi `calc_replay` ile Hafta 49 +13,78 → −0,65 €, Hafta 48 değişmedi; sentetik 180 vaka 164/180 aynı, ort. hata 3,86 → 3,83. Yenilikler `REL` 2.1 (ekran adıyla başlayan yeni yazım düzeninde).

## v119 Değişiklikleri (Claude Pro) — Önizlemede hesap ayarları da görünür
- "Gönderilecekler" çiplerine "⚙️ Hesap ayarların (saat ücreti, konut, sigorta, araç eki)" ve "🧾 Son 6 bordronun tutarları" eklendi; gün kartlarının altında "⚙️ Hesap ayarların" kartı (saat ücreti, ADV, konut, su/elektrik, sigorta, araç eki, mola). Gönderilen veri değişmedi.
- **KARAR (kullanıcı, dokunma):** Bordrosuz haftada önizleme özetindeki eksi tutar BİLEREK öyle kalır — kira/su/sigorta/vergi o hafta düşülmüş olur; hastalık, tatil gibi durumlarda kişi o hafta ne kadar eksi/artı olduğunu görmeli. `weekResult(…,'done')` değiştirilmez.
- **PARÇA 2 (yalnızca kullanıcı "parça 2" deyince yapılacak, kendiliğinden başlama):**
  1. Fotoğraflarda kişisel bilgi bulunan satırları OCR kutularıyla otomatik siyahla kapatıp ekle (reddetmek yerine), "N satır gizlendi" + büyütüp kontrol; genel olarak gizlilik esas.
  2. 3 yerine 6 ekran görüntüsü / uzun kaydırmalı görüntü desteği.
  3. `calcj` vardiyalarından Planbition bölüm bilgisi (`tag` alanı) çıkarılsın — bölüm bilgisi gönderilmeyecek.
  4. **KARAR:** Hafta seçimi varsayılanı en son (güncel) hafta kalır, bordrolu hafta varsayılan YAPILMAZ. Kişi listeden kendi haftasını seçer; liste okunur ve anlaşılır olmalı ("Hafta 49 · 30 Kas–6 Ara · ✓ bordro var" / "bordro yok" gibi net etiketler).
  5. **Yenilikler metinleri yeniden yazılacak (REL, TR+EN):** Her madde önce **hangi ekranda/bölümde** olduğunu söylesin, sonra ne değiştiğini; anlamlı, yanlış anlaşılmayacak cümleler. Örn: "Sorun bildir penceresinde: eklediğin fotoğraf önce telefonunda kontrol edilir…", "Haftalık Döküm › Bordro kontrolü'nde: …", "Ana ekranda selamlama kartında: …", "Ayarlar › …'da: …". 2.0 ve gerekirse eski sürüm maddeleri bu düzene göre güncellenecek; Parça 2 değişiklikleri de aynı biçimde eklenecek.

## v118 Değişiklikleri (Claude Pro) — "Gönderilecekler" sade önizleme
- `repSentPreview()` yeniden: üstte ek çipleri (✉️ mesaj/ad, 🖼 fotoğraf, 🧮 hafta, 📱 sürüm+cihaz); hesaplama konusunda `repDayCards(ws)` gün gün kartlar (vardiya türü, saat aralığı, ücretli saat, %150/%185, 🚗 araç +€, planlı, ≈ brüt tutar = saat × ücret × çarpan + ADV) ve özet (toplam saat, tahmini hesaba yatan, bordroda yatan, fark). Ham `calc`, `calcj` ve teknik bilgi aynen gönderilir; sadece kapalı "Teknik ayrıntıyı göster" bölümünde.
- **Sıradaki iş (kullanıcı onayladı, kota yenilenince):** fotoğraflarda kişisel bilgi bulunan satırları OCR kutularıyla otomatik siyahla kapatıp ekleme ("2 satır gizlendi", büyütüp kontrol) — reddetmek yerine; 3 yerine 6 ekran görüntüsü / uzun kaydırmalı görüntü desteği.

## v117 Değişiklikleri (Claude Pro) — Bildirim saklama süresi, arşiv, fotoğraf büyütme, cihazda kişisel bilgi taraması (OCR)
- **Saklama:** Worker `REP_TTL` 8 gün (yedek), `REP_KEEP_MS` 7 gün. Saatte bir (cron dakikası < 15) `repSweep()` 7 günü geçen açık bildirimleri `repArchive(…, 'expired')` ile arşive taşır. "Çözüldü" (`done`) / "Sil" (`deleted`) da `repArchive`: `r:` + `ri:*` silinir, `ra:<id>` = `{ t, text, name, cat, ver, imgs, hadCalc, status, at }` (365 gün). `/api/reports` → `{ items, archive }`; `/api/report-done { purge: 1 }` arşiv kaydını kalıcı siler. Eski "Geri aç" kaldırıldı.
- **Sahip kutusu:** "Açık (N)" / "Çözülen / silinen (M)" sekmeleri; açıklarda "N gün sonra silinir", "✓ Çözüldü" (onaylı) ve "Sil"; arşivde durum (✓ / 🗑 / ⏱ 1 hafta doldu), silinen ekler ve "Kalıcı sil". **Fotoğraf büyütme:** `#ovImg` tam ekran (dokun → %240 yakınlaştır + kaydır, ‹ › , ✕, Esc); hem sahip fotoğraflarında hem kullanıcının kendi küçük resimlerinde.
- **Kişisel bilgi taraması:** `lib/ocr/` (tesseract.js 7 + core 7 relaxedsimd/simd/plain + `nld` best_int, Apache-2.0; sadece fotoğraf eklenince yüklenir, IndexedDB'de önbelleklenir). CSP `script-src`'e `'wasm-unsafe-eval'` eklendi. `repImgShrink()` artık `{ send (1280px), ocr (2000px) }`; `piiCheck()` (45 sn zaman aşımı) → `piiFind()`: IBAN numarası, BSN (anahtar kelime + 8-9 hane ya da 11-proef), posta kodu + şehir ya da sokak + numara, doğum tarihi, personel numarası, e-posta, ad (ayarlardaki ad+soyadın ikisi ya da "Naam:/Dhr./Mevr."). Bulunursa fotoğraf eklenmez: "Bu fotoğrafta şunlar görünüyor: … kırpıp tekrar ekle". Kontrol edilemezse eklenir ama kırmızı uyarı. Uygulama ekran görüntülerinde ve gerçek bordronun tutar kısmında yanlış alarm yok; adres bölümü yakalanıyor (test edildi).
- Kullanıcı metni: "Bunları sadece Okan görür. Fotoğraflar, rakamlar ve teknik bilgi sorun düzeltilince hemen, düzeltilmezse 1 hafta sonra kendiliğinden silinir. Mesajın, neyin düzeltildiği bilinsin diye kısa bir kayıt olarak kalır."

## v116 Değişiklikleri (Claude Pro) — Hesaplama bildirimi: kişinin ayarlarıyla birebir tekrar, sahibe gizli
- `repCalcJSON(ws)`: makine paketi `calcj` (`{ v, app, ws, today, settings, entries (ws−7…ws+13), slips (son 6) }`); `myName`, `pbCreds`, `userGoal`, `chk`, `hAsk*`, `setupOk` silinir, elle yazılan özel gelir/gider ve ev gideri adları `c1/h1…` yapılır, vardiyalardan `dept/note/pb` atılır, bordro `notes` silinir ve `other` satırları `slipSafe` süzgecinden geçer; ≤30000 karakter. Önizlemede "Hesabı birebir tekrar etmek için gönderilen teknik hali" açılır bölmesinde aynen görünür.
- Worker `r.calcj` saklar; `/api/reports` artık `calc`/`calcj` döndürmez, yerine `hasCalc: true` (gelen kutusunda "🔒 … gizlilik için burada gösterilmez"). Kullanıcıya: "Bordro rakamların ve ayarların Okan’ın ekranında gösterilmez; yalnızca hesaplama hatasını bulmak için kullanılır."
- Yeni geliştirici aracı `automation/calc_replay.py` (dist'e girmez): paketleri gerçek `index.html` motoruyla headless Chrome'da yeniden çalıştırır (`clock.install` ile paketin günü), her bordrolu hafta için bordro − tahmin farkını yazar; `--base eski.html` ile eski/yeni karşılaştırır, 5 sentten fazla kötüleşen hafta varsa çıkış 1. Çıktıda ayar/oran yazılmaz. İş akışı CLAUDE.md §3.5'te.

## v115 Değişiklikleri (Claude Pro) — Hesaplama bildirimi (rakamlar + önizleme), kazara kapanma düzeltmesi
- Sorun bildirde konu çipleri (`REP.cat`: `calc` 🧮 / `bug` 🐞 / `idea` 💡). `calc` seçilince hafta seçimi (`repWeeks()`, son 10 hafta) + "Bu haftanın bordro ve tahmin rakamlarını ekle" (`REP.calcOn`, varsayılan açık) + ekran görüntüsü ipucu (bordro yoksa vurgulu). `repCalcPack(ws)`: vardiya saatleri, bordro saat/satırları (`other` yalnızca `slipSafe` geçenler), `weekResult` tahmini, bordro−tahmin farkı ve hesap ayarları; ad/BSN/IBAN yok, ≤5000 karakter. Formun altında `repSentPreview()` "📤 Gönderilecekler" + rakamlar ve teknik bilgi açık `<pre>` olarak görünür. Worker `r.cat`, `r.calc` (≤5000) saklar; sahip kutusunda 🧮 ve "Bordro ve tahmin rakamları" açılır. Bordro kontrolünde (fark ≠ uyuşuyor) "🧮 Fark yanlış mı? Bildir" (`data-act="repCalc" data-w`).
- Kullanıcı bildirimi açınca pencere kazara kapanmış: v113'teki aşağı kaydırarak kapatma (`sheetSwipe`, `.sh-grab`) ve 4 `.ovx` pencerede arka plana dokunarak kapatma kaldırıldı; yalnızca ✕, düğmeler ve masaüstünde Esc kapatır.

## v114 Değişiklikleri (Claude Pro) — Sorun bildirine fotoğraf / ekran görüntüsü
- Formda en çok 3 görsel (`#repFile`, `<label for>` ile iOS uyumlu). `repImgShrink()` tarayıcıda JPEG'e küçültür (en çok 1280 px, q .72; büyükse 1024/800) → ~100-300 KB. Uyarı: görüntüde ad/IBAN/bordro varsa kırp.
- Gönderim: önce `POST /api/report` (`imgs: n`) → Worker `{ id, k }` (tek seferlik 16 karakterlik anahtar, rapora `r.k` olarak yazılır, listede gösterilmez) → her görsel ayrı `POST /api/report-img?id&k&n` (düz metin `data:image/...;base64`, ≤1.2 MB, 15 dk içinde, `n < imgs`) → KV `ri:<id>:<n>` (180 gün). Sahip gelen kutusunda `🖼 N fotoğrafı göster` → `POST /api/report-imgs` (OWNER_TOKEN) → dokununca büyür. Silince `ri:*` de silinir; "Çözüldü" artık süreyi 180 güne sıfırlamaz.
- Claude bildirimleri doğrudan okuyabilir: `cloudflare_manage kv_list r:` / `kv_get` (CLAUDE.md'ye not eklendi).

## v113 Değişiklikleri (Claude Pro) — Pencereler: kaydırarak kapatma, sıralı gösterim, bildirimden gelen kutusu
- `#ovRel`, `#ovRep`, `#ovRepNew`, `#ovAnn` artık `.overlay.ovx`: koyu + bulanık arka plan (`--ovo`), üstte tutamak (`.sh-grab`), yapışkan başlık, 38px belirgin `✕`, açılış (aşağıdan kayma / masaüstünde pop) ve kapanış animasyonu (`ovShow(id)` / `ovHide(id)`), açıkken arka plandaki animasyonlar durur ve sayfa kaymaz. Telefonda (`<640px`) `sheetSwipe(id, close)`: başlıktan ya da içerik en üstteyken aşağı çekince (>110px ya da hızlı >45px) kapanır, azsa geri yaylanır.
- Açılış pencereleri kuyruğu `popPush(key, prio, fn)` / `popTick()`: Yenilikler (1) → Duyuru (2) → sahibe yeni geri bildirim (3); başka pencere, Ayarlar, bordro ekleme ya da kurulum sihirbazı (`WZ.on`/`WZ.waiting`) açıkken ve sihirbaz kararını vermeden (`WZ.decided`, en çok 20 sn) gösterilmez; vazgeçmeden 1,5 sn'de bir dener. Yeni kullanıcı da Yenilikler'i sihirbazdan sonra görür (eski "veri yoksa sessizce işaretle" kaldırıldı). Önceden Yenilikler 0. sn'de açılıp sihirbazın açılmasını engelleyebiliyordu.
- Sorun bildirimi push'una dokununca: `sw.js` `sp-flags` önbelleğine `./__inbox` bayrağı bırakır + açık pencereye `postMessage` / yoksa `?inbox=1`; sayfa `inboxFlagCheck()` (açılış, `visibilitychange`, `focus`) ve `repOpenInbox()` ile sahip kimliği + anahtar yüklenene kadar (~12 sn) bekleyip gelen kutusunu açar. Eskiden `isOwner()` henüz hazır değilken mesaj boşa gidiyordu. `activate` artık `sp-flags` önbelleğini silmez.

## v112 Değişiklikleri (Claude Pro) — Herkese duyuru
- Sahip, selamlama kartındaki `📢 Duyuru` düğmesinden (ya da Sorun bildir › gelen kutusu üstündeki `📢 Herkese duyuru yaz`) not yazar → Worker `POST /api/announce` (`OWNER_TOKEN`; boş metin = kaldır) KV `ann = { id, t, text≤1500 }`. Herkes açılışta `annBoot()` → `POST /api/ann` (Origin zorunlu, `cacheTtl 60`); `ann.id` ≠ `localStorage maas-takip-v1-annseen` ise `#ovAnn` "Duyuru · Okan’dan bir not" penceresi bir kez çıkar (diğer pencereler/sihirbaz kapanınca), "Tamam, okudum" ile görüldü işaretlenir. Yeni duyuru = yeni `id` → herkese tekrar bir kez gösterilir. Sahip yayınlayınca kendi cihazında görüldü sayılır.
- `REL[0]` (2.0) notlarına "Duyurular" maddesi eklendi.

## v111 Değişiklikleri (Claude Pro) — Sahibe "yeni geri bildirim var" penceresi
- Sahip (`isOwner()` + yetki anahtarı) uygulamayı açınca `repOwnerBoot()` → `/api/reports`; `localStorage maas-takip-v1-repseen` zamanından yeni ve çözülmemiş bildirim varsa `#ovRepNew` penceresi (sayı + son 3 önizleme, `Oku` / `Sonra`). `Oku` gelen kutusunu açıp en alta kaydırır ve görüldü işaretler; `Sonra` o oturumda tekrar sormaz. Uygulama 10 dk+ arka planda kalıp dönünce tekrar bakar.
- Selamlama kartındaki `💬 Sorun bildir` düğmesinde sahibe çözülmemiş bildirim sayısı rozeti (`.rep-cnt`). Sadece sahibe özel olduğu için `REL` notlarına yazılmadı.

## v110 Değişiklikleri (Claude Pro) — Güncelleme notları (Yenilikler) + Sorun bildir
- **Güncelleme notları:** `index.html` içinde `REL` dizisi (en yeni en üstte, `{ n, d, tr[], en[] }`). Kullanıcıya görünen sürüm numarası `REL[0].n` (şu an **2.0**; iç sürüm `vNN` ayrı devam eder). Açılışta `relBoot()`: `localStorage maas-takip-v1-relseen` ≠ `REL[0].n` ise (ve kullanıcının verisi varsa) "Yenilikler" penceresi bir kez çıkar; yeni kullanıcıda sessizce işaretlenir. Alt bilgide "Sürüm X · Güncelleme notları · Sorun bildir". **KURAL:** Kullanıcının fark edeceği her güncellemede `REL`'e yeni sürüm ekle (2.1, 2.2…) ya da aynı gün içindeyse `REL[0]`'a madde ekle; sade dil, TR+EN, sahibe özel özellikler (PC planı, otomatik bordro, devam köprüsü) ve "AI/Claude" kelimeleri ASLA yazılmaz.
- **Sorun bildir:** Selamlama kartında "Burayı oku" yanında `💬 Sorun bildir` (`.hl-btns`), Yenilikler penceresinde ve alt bilgide de var. `#ovRep`: mesaj + isteğe bağlı ad + "teknik bilgi ekle" (sürüm, cihaz/tarayıcı, dil/tema/görünüm/eşitleme durumu, son 5 hata `ERR_RECENT`; maaş/bordro/kişisel veri yok). Worker `POST /api/report` (Origin zorunlu, IP başına saatte 6, en fazla 300 kayıt, 180 gün TTL, KV `r:<id>`) ve sahibe push (`own:sub` işaretçisi, `/api/sync` sırasında `own===1` ise yazılır). Sahip aynı pencerede `📥 Gelen bildirimler` görür: `POST /api/reports` ve `/api/report-done` (`done`/`del`) yalnızca `OWNER_TOKEN` ile. Push'a dokununca `sw.js` `?inbox=1` / `postMessage({inbox:1})` ile kutuyu açar.

## v109 Değişiklikleri (Claude Pro) — Yeni uygulama ikonu
- Ana ekran / masaüstü ikonu uygulamadaki şimşek logoyla aynı: mor-mavi-turkuaz geçişli zemin, beyaz şimşek. `icon-192/512.png` artık `purpose:any` (yuvarlak köşeli, şeffaf kenar — Windows/Chrome masaüstü), yeni `icon-maskable-192/512.png` (`purpose:maskable`, tam zemin — Android), `apple-touch-icon.png` tam zemin (iOS).
- Manifest ve `<link>` ikon adreslerine `?v=2` eklendi (tarayıcılar değişikliği fark etsin). Bildirim `badge` artık `badge-96.png` (şeffaf beyaz şimşek; Android durum çubuğunda kare yerine şimşek). Workflow `dist` listesi ve `sw.js` FILES yeni PNG'lerle güncellendi.

## v108 Değişiklikleri (Claude Pro) — 2 bordroyla "ek ödeme" düzeltmesi öğrenilmez
- Arkadaş 2 bordro yükleyip "Bordroya göre ayarla" deyince o haftanın tahmini yükseldi: `calibFit` 2 bordroda da sabit fark öğreniyordu (ilk haftalardaki tek seferlik ödeme/vergi farkı iki bordroda da varsa "ek ödemeler +€x/hafta" olarak tüm bordrosuz haftalara ekleniyordu).
- `calibFit`: en az 3 tam bordro (`nn < 3` → `pending`, `need`); öğrenilenler kutusunda "N bordro daha yükleyince…". `learnV` 4 → herkes açılışta bir kez yeniden öğrenir (2 bordrodan öğrenilmiş düzeltme silinir). Sentetik testte sonuç aynı (164/180).

## v107 Değişiklikleri (Claude Pro) — "Vardiyan 1 saat sonra başlıyor" bildirimi doğru zamanda / doğru süreyle
- Cron saatte bir (`0 * * * *`) çalıştığı için 14:30 vardiyası bildirimi 14:00'te "1 saat sonra" diye gidiyordu. Worker cron'u `*/15 * * * *` (workflow da aynısını yazar); bildirim artık ~60 dk önce (13:30) gider. Planbition taraması kendi 55 dk sınırıyla aynı kalır.
- `due()` `b` bildirimine kalan dakika (`m`) ekler; metin `m >= 50 ? '1 saat' : m + ' dk'` (EN: '1 hour' / 'N min').

## v106 Değişiklikleri (Claude Pro) — "Yapılan" vardiya bitince sayılır; açılışta "Yapılan" görünümü
- `isPlanned(e)`: saatli planlı vardiya başladığında değil BİTTİĞİNDE (`hasEnded`, çıkış saati değişirse yeni saat) planlıdan çıkar; saatsiz kayıtlar eskisi gibi (`hasStarted`). "Çalışıyor" rozeti (`isLive`) aynı.
- `weekEntries(ws, 'done')`: planlı işaretli olmasa da bitmemiş saatli vardiya "Yapılan"a girmez (bugün eklenen vardiya mesai bitince yansır). `tick` (30 sn) bitişte yeniden çizer.
- Açılışta `state.ui.mode = 'done'`; arka planda ≥10 dk kalıp geri açılınca da "Yapılan"a döner (Planlı dahil yalnız o oturumda kalır).

## v105 Değişiklikleri (Claude Pro) — "Araç kullanmıyorum" cevabına her yerde uyulur
- Kullanıcının arkadaşı araç kullanmadığı hâlde vardiyaları araçlı geliyordu: `drvFromSlip` bordroda araç eki görünce (v101–v104 tahmini araç eki dahil: "Vergoedingen onbelast WKR", düzeltme içindeki 5'in katı tutar) aracı kendiliğinden açıp `driverAns='yes'` yapıyor ve vardiyaları işaretliyordu; "Evet, doğru" yalnız onay işaretliyordu; `drvAnswer('no')` yalnız planlı vardiyaları temizliyordu; "Geçen haftayı kopyala" işaretleri kopyalıyordu.
- `driverAns === 'no'` iken: `drvFromSlip` aracı açmaz ve haftanın işaretlerini kaldırır; `healSlipDriver`, `weekResult` ve `fairGap`'teki tahmini araç eki kuralları çalışmaz; açılışta `drvUnheal()` (tahminle taşınan tutar ek satıra/düzeltmeye geri döner) + tüm vardiyalardan araç işareti kalkar + öğrenme yeniden.
- `drvAnswer('no')` geçmiş dahil tüm vardiyaları temizler; kontrol listesinde araç satırına "Evet, doğru" cevabı yeniden uygular; tahmini (`drvHealed`) tutar araç ayarı kapalıyken aracı açamaz; kopyalanan vardiya araç kapalıysa işaretsiz.

## v104 Değişiklikleri (Claude Pro) — Sonradan gelen ek bordro farktan ayrılır
- Kullanıcı hf 47: +€14,39 farkın €12,38'i 04.12'de gelen ek bordro (nr 38, "Eindejaarsuitkering Ahold" yıl sonu primi €21,37 brüt) → tahmin edilemez, ayrı gösterilmeli.
- `slipExtraFx(ws, d)`: ilk bordrodan sonraki parçaların ödenen tutarı (park/yol masrafına eşit olanlar hariç); yalnız farkı küçültüyorsa ve girilen saatler bordro saatleriyle tutuyorsa (saat düzeltmesi getiren ek bordro çıkarılmaz) uygulanır. Hero: "(+€14,39 · ek bordro hariç +€2,01)", renk ek bordro hariç farka göre (≤€3 yeşil). Bordro kontrolü durumu (✓ Uyuşuyor / Tutar farkı) ek bordro hariç farkla; tabloya "Ek bordro hariç" satırı. `slipGap`, `fairGap` (öğrenme) ve `gapWhy` (vergi satırından prim çıkarılır) aynı kuralı kullanır.
- Araç eki iyileştirilmiş bordrolarda eski "Bu hafta araç eki yatmadı" / WKR notları açılışta temizlenir.

## v103 Değişiklikleri (Claude Pro) — Araç eki "Vergoedingen onbelast WKR" adıyla gelince çift sayılmıyor
- Kullanıcının hf 47/48 bordrolarında €25 araç eki "Chauffeursvergoeding" değil "Vergoedingen onbelast WKR" satırıyla geliyor. Bu satır `other` (net +25) olarak kaydedildiği için tahmin hem araç eki (işaretli 5 gün × €5) hem ek gelir (+€25, v98 `slipFacts` kendi satırları / öğrenilen otomatik kalem) sayıyordu → −€24,76 / −€10,61.
- `healSlipDriver`: `lines.driver` boşsa ve net artı ek satırın adı onbelast/WKR/vergoeding/chauffeur… içerip tutarı günlük araç ekinin (ya da €5'in) tam katıysa satır araç ekine taşınır (`drvFromOther`), notlar yenilenir; açılışta tüm bordrolar + her içe aktarma, iyileşme olursa öğrenme yeniden.
- "Fark nereden geliyor?" metinleri: "Haftalık Döküm sekmesindeki Bordro kontrolünden takip edebilirsin".

## v102 Değişiklikleri (Claude Pro) — Araç eki "Düzeltme ve mahsup" içinde ödenince de sayılır
- v101 iyileştirmesi kullanıcının hf 48'inde tutmadı (bordroda mahsup satırı olduğu için atlanıyordu). Ofis araç ekini her zaman "Chauffeursvergoeding" adıyla ödemiyor.
- `weekResult`: bordroda araç eki satırı yoksa ve açıklanamayan artı tutar (`p.resid`, Döküm'de "Düzeltme ve mahsup") günlük araç ekinin tam katıysa (1–7 gün) ya da girilen araç günlerinin tutarını karşılıyorsa o kısım `p.driver` sayılır (`p.drvInResid`; Döküm'de "Araç ek ödemesi (bordroda düzeltme/mahsup içinde)"). `fairGap` aynı kuralı kullanır (öğrenme bunu sahte "ek ödeme" sanmasın). `healSlipDriver` artık mahsup satırı olan bordrolarda da çalışır. `gapWhy` `r.p.driver` kullanır.

## v101 Değişiklikleri (Claude Pro) — Okunamayan araç eki (hf 48: −€24,76)
- Kullanıcının hf 48 bordrosunda araç eki satırı okunamamış; €25 Döküm'de "Düzeltme ve mahsup +€25" (açıklanamayan `p.resid`) olarak görünüyor, tahmin (5 gün × €5) ile −€25 fark çıkıyordu.
- Okuyucu: `L.driver` boşsa araç eki adı satır başında olmasa da (birleşmiş PDF satırı) ya da yalnız üstteki declaratie bölümünde geçse de okunur.
- `healSlipDriver(ws)`: kayıtlı bordroda araç eki 0, mahsup satırı yok ve açıklanamayan artı tutar günlük araç ekinin tam katıysa (1–7 gün) tutar `lines.driver`'a taşınır (`drvHealed`); açılışta tüm bordrolar + her içe aktarmada; iyileşen olursa `learnV` sıfırlanıp öğrenme yeniden çalışır.
- `gapWhy`: tahminde araç eki var ama bordroda yoksa yeniden yükleme ipucu.

## v100 Değişiklikleri (Claude Pro) — Bordro kontrolünde öğrenilen düzeltme kullanılmaz + kalem kalem fark
- Kullanıcı hf 47/48: net maaş tahmini bordroyla +€0,24 tutarken "hesaba yatan" −€24,76 / −€10,61 çıkıyordu; fark netten sonraki kısımda ve saate göre hafif değişiyordu (hf47 24,55 · hf48 25,00) → öğrenilen saate bağlı "ek ödeme/gider düzeltmesi" (`calib`) bordrolu eski haftaların karşılaştırmasına ekleniyordu. v93 öncesi (≤€1 fark) bu düzeltme yoktu.
- `weekResult` ve `slipCmpHTML`: bordrolu haftada `S.calibAdj = S.calibSlope = 0` (düzeltme yalnız bordrosu gelmemiş haftaların tahmininde). `learnGuarded`/`fairScore` aynı (düzeltmenin tahmin gücü yine ölçülür).
- `slipFacts`: kesinti satırları (sigorta, ek sigorta, su-elektrik, bordro ek satırları) düzeltmeli (`corr`) ve kısa bordrolarda da o haftanın bordrosundan; oran/kira yine yalnız normal ≥8 sa bordroda.
- `gapWhy`: saat farkı ayrıldıktan sonra bordro saatleriyle yapılan tahmin ↔ bordro kalem kalem (vergi/prim = net maaş, kira netten, araç eki, su-elektrik, sigorta, ek sigorta) "tahmin €x, bordroda €y → ±€z".

## v99 Değişiklikleri (Claude Pro) — "Fark nereden geliyor?" açıklaması + gerçek bordrolarla doğrulama
- Kullanıcının gerçek Carriere bordroları (hf 32–45, ek bordrolar nr 12/13/15/19 dahil) uygulamanın kendi PDF okuyucusuyla yüklenip test edildi: v98'de bordro saatleriyle tüm normal haftalarda fark ≤ €0,10; ek bordrolar eklenince başka haftaların farkı ve bu haftanın tahmini değişmiyor. v97'de aynı yüklemede "Inhoudinge aanvullende verzekeringen" (€2,76, düzensiz) yüzünden eski haftalar −€2,7 kayıyordu (v98 düzeltti).
- `gapWhy(ws)` / `gapWhyHTML(ws)` (hero'daki "Uygulama tahmini (fark)" altında): saat farkı (girilen vardiya ↔ bordro saatleri, aynı oranlarla hesaplanan € etkisi), sonradan eklenen ek bordrolar (nr, tarih, tutar, `prevD` → şimdiki fark; park gibi farkı değiştirmeyenler belirtilir), farkı gerçekten açıklıyorsa mahsup/düzeltme (`corr`) satırları ve kalan (vergi/bordroya özel satır).
- `applySlip`: mevcut bordrolu haftaya yeni bir parça (ek bordro) eklenirken önceki fark `parts[].prevD` olarak saklanır (aynı bordro tekrar yüklenince yazılmaz).

## v98 Değişiklikleri (Claude Pro) — Bordro eklenince eski haftaların farkı kaymaz (kesinti satırları da haftanın kendi bordrosundan)
- Kullanıcı: +€0,64 olan haftalar yeni bordro eklenince −€24…−€28'e çıkabiliyordu. Sebep: v95'te oranlar/kira haftanın bordrosundan alınıyordu ama sigorta, su-elektrik, ek sigorta ve bordrodaki ek ödeme/kesinti satırları hâlâ öğrenilen modelden (`lineModel` + otomatik `custom`) geliyordu; yeni bordroda bir satır değişince/eklenince tüm eski haftalara yansıyordu.
- `slipFacts(ws, S, modelLines)`: `modelLines` verilmezse sigorta/ek sigorta (insMode≠self), su-elektrik ve `customIn/customOut` (elle eklenenler + bordronun kendi `net` ek satırları, `wkHomeDeduct` korunur) o haftanın bordrosundan. Kilitli alanlar korunur.
- `learnGuarded`: A/C (satır örüntüsü) seçimi `fairScore(..., true)` model değerleriyle; ek ödeme/gider düzeltmesi (`calibFit`, aday karşılaştırması) bordronun kendi satırlarıyla (yalnız vergi vb. kalan fark) ölçülür. `learnV` 3 → açılışta bir kez yeniden öğrenme.
- Test: sigorta zammı senaryosunda geçmiş fark [−3,36…] → [0,75 · 0,71 · −0,39 · −0,58]; değişken reis+bonus ort. 2,47 → 0,44; ileri tahmin ≤€5: 163 → 164/180.

## v97 Değişiklikleri (Claude Pro) — Alt sekme belirginleştirildi
- Mobil yüzen alt çubuk: zemin %86 → %97 opak + `backdrop-filter: blur(22px) saturate(1.5)`, vurgu renkli ince kenar, daha güçlü gölge; koyu temada biraz açık (yükseltilmiş) yüzey. Kaydırırken arkadaki yazılar artık içinden görünmüyor.
- `body::after`: alt kenarda zemine doğru yumuşak geçiş (z-index 17, çubuk 18); çubuk gizliyken veya pencere açıkken kaybolur (`:has`).

## v96 Değişiklikleri (Claude Pro) — Alt sekme kaybolma hatası
- Haftalık hedef (`goalIn`) vb. değiştirilince kart yeniden çiziliyor, odaktaki kutu silinince iOS'ta `focusout` gelmiyordu → `BAR.kb` takılı kalıp alt kategori sekmesi kalıcı gizleniyordu (kaydırma da açmıyordu).
- Düzeltme: `barTypingNow()` (bağlı/odakta gerçek kutu var mı), `barWatch()` 400 ms bekçi, dokunma/pointerdown/resize/scroll'da kontrol, `renderAll` sonunda `barCheck()` (sayfa kısaldıysa sekme geri gelir). Odak olayı engellenerek iOS davranışı taklit edildi: v95'te sekme gizli kalıyor, v96'da geri geliyor.

## v95 Değişiklikleri (Claude Pro) — "Zarar verme" kuralı + A–Z tarama
- **Geçmiş bordrolu hafta tahmini o haftanın KENDİ bordrosuyla (`slipFacts(ws, S)`):** `weekResult` ve `slipCmpHTML` bordrolu haftada saatlik ücret, `LEARN_K` oranları (ADV, tatil parası, prim/emeklilik, çarpanlar) ve şirket evi kirasını o haftanın bordrosundan alır (kilitli alanlar hariç; `corr`'lu veya <8 sa bordroda uygulanmaz). Sonradan öğrenilen/değişen ayarlar eski haftaların "bordro − tahmin" farkını artık kaydırmaz. `slipCmpHTML` önceden bu haftanın `SET()`'ini kullanıyordu → `SET(ws)`.
- **Sebep (kullanıcı farkı +€0,64 → €4–6):** v93/94 tek tuhaf bordrodan (ör. bir hafta €22,50 araç eki) `driverDay`'i 3,75 öğreniyor ve tüm geçmiş haftaların tahmini kayıyordu. Senaryo testte birebir üretildi (v94: [6,98; 0,71; 5,83; 6,92] → v95: [0,75; −1,79; −0,39; −0,58]).
- **`learnGuarded(st, lock, ch, oldCustom)`** (autoFromSlips sonunda, `learnFromSlips`/`calibFromSlips` yerine): 1) `learnRates` (son 2 bordro aynıysa son; farklıysa son 3'ün ortancası; ADV her zaman son bordro, tatil saati >%10 olan haftalar hariç), 2) `learnDriver` (araç eki ancak ≥2 bordroda tam kat değilse öğrenilir; öğrenilmiş değer tekrar doğrulanamazsa varsayılana döner; değişince son 4 bordrolu haftanın araç işaretleri `drvFromSlip` ile yenilenir), 3) aday A (eski v92 hesabı) ve C (satır örüntüleri `learnLines`) + her ikisinin `calibFit` düzeltme adayları **`fairScore`** ile son ≤4 bordroda karşılaştırılır; düzeltme ancak ortalama farkı ≥ max(€0,5; %15) küçültüyorsa eklenir. Seçim `st.learnPick` ('A'|'C'|'A+'|'C+'), skorlar `st.learnScore`.
- **`fairGap(w)`:** vardiyalar bordro saatleriyle uyuşuyorsa onlardan (kullanıcının gördüğü hesap), uyuşmuyorsa bordro saatlerinden; araç eki bordrodaki gerçek tutar; `wkHomeDeduct` geri eklenir. `calibFit` sabit + saate bağlı adayları döndürür (`calibLinear` LOO aynı).
- `lineFit` tutarı: son görülen (sigorta zammı hemen yansır); son 4'te ≥3 farklı değer varsa son 3'ün ortancası. `autoFromSlips` içinde `L = last.lines` gölgelemesi `LN` yapıldı (L() çağrıları çalışsın). Açılışta `learnV < 2` → bir kez yeniden öğrenme + son 4 haftanın araç işaretleri.
- **A–Z tarama:** eslint (no-undef/no-shadow/redeclare) + gölgelenen fonksiyon çağrısı denetimi temiz; EN sızıntıları düzeltildi (Planbition mesajları/çakışma penceresi/bildirim, Döküm kira satırı, özel kira satırı, elle bordro mesajı, yedek uyarısı, tema düğmesi başlığı `enT`, Tür/Kesinti/Gelir, varsayılan hedef adı, PDF okuyucu hataları, "Geri dön"/"Yasal Uyarı" sözlük). Yüzde yazımı dile göre `pcs()/pcs1()` (TR %8 · EN 8%). Çevirmen `translate="no"` öğelere dokunmaz (Birikim kalem adları artık "Rent geliri" gibi bozulmuyor). Worker: 30 günden eski silinen abonelik sahip bildirimi için seçilmiyor.
- Test: 20 senaryoda ileri tahmin ≤€5: v94 163/180 → v95 163/180 (ort. hata 3,92 → 3,85), geçmiş 4 hafta farkı tüm "tek tuhaf bordro / ADV değişimi" senaryolarında düzeldi; v94 verisinden yükseltme testi geçti; TR/EN × açık/koyu × mobil/masaüstü tüm sekme/ayar/pencere taramasında konsol hatası ve taşma yok.

## v94 Değişiklikleri (Claude Pro) — Akıllı bordro tahmini + Birikim denetimi
- **Satır örüntüsü (`buildLineModel`, `lineFit`, `lineAmt`, `st.lineModel`):** son ≤8 tam bordrodan `utilities`, `insurance`, `extraIns` ve tüm net 'diğer' satırlar için tür: `weekly` (son 2 bordroda var; tutar = son 3 görülenin ortancası), `every4` (aralıklar hep 4 hf), `monthly` (ayın belirli günü; aralıklar 4–5 hf), `none` (tek seferlik/bitti). Dönemsel tespit için ilk görülmeden son bordroya kadar her hafta bordro olmalı. `SET(ws)` haftaya göre uygular (`lock` ve `insMode:self` önce gelir); otomatik 'diğer' satırlar (`custom.auto`) modelden kurulur. Dönemsel satırlarda ayar değeri son bordrodaki 0 yerine dönemsel tutarı tutar.
- **Çarpanlar öğrenilir:** `mIrr`, `mOver` (`wI/(irr·rate)`, `wO/(over·rate)`, ≥1 sa).
- **Kalan fark:** bordronun kendi net ek satırlarıyla hesaplanır (elle girilen aynı adlı satır öncelikli). ≥4 bordroda `calibLinear()` saate bağlı model (`calib.b/h0/hmin/hmax`, `calcPay` `calibSlope`) yalnızca bir-dışarıda-bırak testinde sabite göre ≥%40 ve ≥€1,5 daha iyiyse; önce denenir.
- Ayarlar › Ücret kutusu: örüntüler ("€152 · 4 haftada bir"), çarpanlar ve **Tahmin isabeti (son 4 bordro)**. Tekrarlayan "“X” geliri" mesaj kirliliği kaldırıldı.
- **Birikim:** `num()` TR/NL yazımı ("3.750"=3750, "1.500,50"=1500,5, "0.080"=0,08); Birikime Ekle/düzenle istemleri de `num()`. Tarihi geçmiş tek seferlik kalem artık bu haftadan tekrar düşülmüyor; tek seferlikte etiket "Tarih (boşsa bu hafta)" + "geçti/bitti" notu; haftalık 0 → €5 (150'ye dönmüyordu); eksili tutar mutlak değer.
- Test (v93 → v94, sonraki haftada ≤€5 isabet): sigorta/4hf 5/9→8/9, aylık gider 7/9→8/9, değişken reis+bonus 5/9→7/9, gece %135 3/9→9/9, karma zor senaryo 1/9→7/9; varsayılan/kendi sigortası/özel ev/arkadaş senaryoları birebir aynı.

## v93 Değişiklikleri (Claude Pro) — Bordrodan kişiye özel öğrenme
- **`learnFromSlips()`** (autoFromSlips sonunda): son tam haftalık bordrodan (`slipFullKeys()`: pdf, ≥16 sa, `corr` yok) `adv`, `vacPct`, `pensComp`, `stipp`, `azv`, `paww`, `wia`, `whk` oranları `slipRates()` ile okunur (`LEARN_K` sınırları). Satır tek bordroda yoksa sıfırlanmaz; üst üste 2 bordroda yoksa 0 öğrenilir (ör. biriktirilen tatil parası, StiPP'siz yeni başlayan). `st.lock` saygı görür.
- **Araç eki:** tutar mevcut günlük ücretin tam katıysa (5×€5) dokunulmaz; değilse (ör. €12,40) çalışılan güne bölünerek `driverDay` öğrenilir ve o haftaların araç günleri yeniden düzeltilir. Son 3 tam bordroda araç eki yoksa `drvAnswer('no')`.
- **`calibFromSlips()`:** son ≤4 tam bordro, her biri kendi saatleri + kendi oranları + kendi kira/sigorta satırlarıyla `calcPay` ile yeniden hesaplanır; kalan fark (park hariç) ortancanın ±max(€8, %50) içinde en az 2/3 bordroda tutarlıysa ve |fark| €1,5–80 ise `st.calib = {a, n, w0, w1}` olur. `SET()` → `S.calibAdj`, `calcPay` → `calib` (payable'a eklenir; varsayılan 0, CI testi aynı). Tutarsızsa düzeltme yok (`st.calibInfo`).
- UI: Döküm'de tahmin haftalarında "Ek ödemeler / Ek giderler (bordrolarından öğrenildi)" ve ayarlardaki ek satırlar ayrı görünür (formül tutar). Ayarlar › Ücret'te "Bordrolarından öğrenilenler" kutusu + `calibToggle` (`st.calibOff`). Mevcut kullanıcılar için açılışta bir kez öğrenme (`st.learnV`).
- Test (eski → yeni, sonraki haftanın tahmin hatası): ADV zammı+€12,40 sürücü+vergi farkı €15,78→€1,20; biriktirilen tatil parası+StiPP yok+araç yok €48,24→€0,26; varsayılan (Okan) €0,40→€0,40; tutarsız farklar değişmedi.

## v92 Değişiklikleri (Antigravity)
- **Ek / Fazladan Bordro Birleştirme (`mergeSlip`) & Kısmi/Düzeltme Bordro Koruması (`autoFromSlips`):**
  1. `mergeSlip()` içindeki `isAddOn()` kontrolü genişletildi: artık yalnızca park (`extraTravel > 0`) değil, sadece araç eki (`driver > 0`) veya ek net ödeme (`other` / `payable > 0`, `wages === 0`, `corr` yok) içeren ek bordrolar da (sıra veya bordro numarası ne olursa olsun) asıl bordroyu ezmek yerine üstüne eklenir; aynı ek bordro tekrar yüklenirse çift sayılmaz.
  2. `autoFromSlips()` global ayarları (`kira`, `sigorta`, `su-elektrik`, `ücret`) güncellerken kısmi (`<16 saat`) veya `Correctie/Verrekening` (`corr`) içeren fazladan/düzeltme bordrolarını atlayıp en son normal tam hafta bordrosunu baz alır.

## v91 Değişiklikleri (Antigravity)
- **Bordro Yüklenince "Uygulama Tahmini" Sabit Kalır (`weekResult`, `parseSlipPages`, `autoFromSlips`, `renderHero`):**
  1. `weekResult()` içinde `est` ("Uygulama tahmini") artık bordro eklendiğinde kullanıcının girdiği vardiyaları (`mine`) atıp `slip.hours` + `noAutoVac: true` üzerine geçmiyor; o hafta vardiya girilmişse her zaman `mine` üzerinden hesaplanır (yalnızca hiç vardiya girilmemiş haftalarda `slip.hours` kullanılır). Böylece bordro eklemeden önceki tahmin ile ekledikten sonraki tahmin birebir tutar ve Ana Kart ile Döküm kartı çelişmez.
  2. `parseSlipPages()` saatlik ücret satırını PDF'te bulamazsa artık sabit `14,99` yerine aktif `SET().rate` ile saat hesaplar ve `rateFound: false` işaretler; `autoFromSlips()` sahte `14,99` değeriyle kullanıcının saatlik ücret ayarını ezmez.
  3. `renderHero()` ve `accuracyInfo()` fark işareti `bordro − tahmin` olarak `slipCmpHTML()` ve `importFiles()` ile tek yönlü hizalandı.

## v90 Değişiklikleri (Antigravity)
- **Farklı Ajans/Format Bordro Güvenliği & Fark İşareti Düzeltmesi (`SLIP_ROWS`, `drvFromSlip`, `autoFromSlips`, `importFiles`):**
  1. `SLIP_ROWS` içinde araç eki (`Bestuurdersvergoeding`/`Rijvergoeding`/`Autovergoeding`/`Chauffeurstoeslag`), sağlık sigortası (`Zorgverzekering`/`Ziektekostenverzekering`) ve su-elektrik (`Nutsvoorzieningen`) eşleşmeleri genişletildi.
  2. `drvFromSlip()` içinde bordroda tanınmayan pozitif net ödeme satırı (`other`) varsa, farklı ajans formatı nedeniyle araç ekini yanlışlıkla silip tahmini €25 aşağı çekmesi önlendi (`e.u` zaman damgası da eklendi).
  3. `autoFromSlips()` içinde tek bir farklı formatlı bordroda tanınmayan kesinti satırı varken global `insurance`/`utilities`/`extraIns` değerlerinin sıfırlanması ve tek seferlik `reis`/yol satırlarının tüm haftalara (`st.custom`) eklenmesi engellendi (en az 2 bordroda tekrar şartı).
  4. `importFiles()` içindeki fark işareti (`estBank - realPay`) `slipCmpHTML()` ile tutarlı olacak şekilde `realPay - estBank` (`bordro − tahmin`) yapıldı ve birleşik hafta bordrosu (`wRes.p`) baz alındı.

## v89 Değişiklikleri (Antigravity)
- **"Şu an çalışıyor" & Gece Yarısı (`00:00`) / Planbition Planlı Vardiya Düzeltmesi (`shiftBounds`, `hasStarted`, `hasEnded`, `isLive`, `isPlanned`, `pbApplyPending`):**
  1. `shiftBounds(e)` ile `14:30–00:00`, `15:00–00:00`, `15:00–00:30` gibi bitişi `00:00` veya gece yarısını aşan vardiyalar (`en <= s`) artık `+1440 dk` (ertesi gün) olarak hesaplanır; eskiden `if (en <= s) return false;` yüzünden öğle/gece vardiyalarında **"Şu an çalışıyor"** rozeti hiç çıkmıyor ve vardiya bitene kadar **"Planlı"** kalıyordu.
  2. `isPlanned(e)` artık `!hasStarted(e)` kullanır: vardiya saati geldiği anda (Planbition'dan getirilmiş olsa bile) **"Planlı"** etiketi, soluk görünüm (`.is-planned`) ve Takvim/düzenleme penceresindeki planlı işareti kalkar; yerine canlı yeşil **"Şu an çalışıyor"** / **"Çalışıyor"** (`.item.is-live`) görünür, vardiya bitince otomatik **"Tamamlandı"** olur (`endedSig` hem başlangıç hem bitiş geçişini yakalar).
  3. `pbApplyPending()` içindeki `planned` bayrağı artık `d >= today` yerine doğrudan `Date.now() < pbB.s` ile belirlenir (başlamış/bitmiş bugünkü vardiyalara gereksiz `planned: true` basmaz).

## v88 Değişiklikleri (Antigravity)
- **Claude Görsel, KV ve Web Erişimi Tamir Edildi (`server/shiftpay-mcp-worker.js`, `deploy-cloudflare.yml`, `robots.txt`, `_headers`):**
  1. **Yerel `env.KV` Bağlantısı (`0` adet `401` hatası):** `cloudflare_manage` içindeki `kv_list`, `kv_get`, `kv_put`, `kv_delete` işlemleri REST API token yerine doğrudan Worker içi yerel `env.KV` bağlantısına geçirildi; ayrıca `pages_deployments` ve `prod_worker_health` eylemleri eklendi.
  2. **Tüm Tema ve Sekmeler İçin Gerçek Google Chrome Ekran Görüntüsü (`live_site_visual_check`):** CI yayın hattı artık `shiftpay-mcp` üzerindeki şifreli `/kv-upload/` uç noktası aracılığıyla `desktop` (`1280x820`) ve `mobile` (`390x844`, `mobile:true`) için hem `dark` hem `light` temada `wk`, `brk`, `yr`, `cal`, `settings` ve dolu örnek veriyle `demo_wk`, `demo_yr` PNG ekran görüntülerini KV'ye kaydeder. Anlık çekim (`fresh: true` veya özel URL) için de Google PageSpeed Gerçek Chrome API + WordPress mShots + Microlink + Thum.io zinciri eklendi.
  3. **`robots.txt` Düzeltmesi & Claude Code Web Tam Ağ Erişimi:** SPA `_redirects` yüzünden `index.html` döndüren `/robots.txt` için statik `robots.txt` (`Allow: /`) eklendi (`web_fetch` engeli kalktı); `claude.ai/code` bulut ortamı ağ erişimi `Tam` (unrestricted) yapıldı.

## v87 Değişiklikleri (Claude Pro)
- **Telefon alt çubuğu modernleşti (`#maasSubBar`, yalnız `<960px`):** kenarlardan 12px içeride yüzen yuvarlak hap, ince (46px düğme), aktif sekmede ikon büyür + `::after` alt çizgi; Özet ikonu 📅 → 📊.
- **Davranış (`BAR`, `barSet`, `barShow`, `TAB_SCROLL`):** aşağı kaydırınca gizlenir, yukarı kaydırınca gelir (28px eşik; en üst/en altta hep görünür); metin alanına odaklanınca (klavye) gizlenir; sekme geçişi anında ve sekme başına kaydırma konumu hatırlanır; aktif sekmeye tekrar dokununca en üste yumuşak kaydırır; `navigator.vibrate(8)`. Masaüstü (`sticky` sekme çubuğu) değişmedi; `prefers-reduced-motion` destekli.

## v86 Değişiklikleri (Claude Pro)
- **Son tarihe göre ters hesap:** Hedef bölümüne `#ug_deadline` ("Ne zamana kadar? (isteğe bağlı)", `userGoal.deadline`) eklendi. `ugDeadlineCalc()` `ugRunTrack` üzerinde ikili arama ile son tarihe yetişmek için gereken en düşük haftalık tutarı bulur (süreli gelir/giderler ve `incl` modu dahil); `ugDeadlineHTML()` sonuç kartının altında `.savg-dl` kartı gösterir: mevcut planla kaç gün erken/geç, gereken tutar + en düşük harçlık, maaşla yetişilemiyorsa en erken tarih, ana birikim de kullanılırsa yeten tutar ve `ugApplyWk` düğmesi. Geçmiş tarih uyarısı ve kalan süre ipucu (`#ug_dl_hint`) var.
- v85 alt çubuk test edildi: açılır pencereler çubuğun üstünde, sayfa sonu çubuğun altında kalmıyor; sekme geçişinde yumuşak kaydırma ile en üste dönülüyor.

## v85 Değişiklikleri (Antigravity)
- **Telefonda Instagram Tarzı Sabit Alt Navigasyon Barı (`<= 959px`):** Üstteki sekme çubuğu telefonlarda ekranın en altına sabit cam efektli (`backdrop-filter: blur(16px)`, `safe-area-inset-bottom` uyumlu) alt bar olarak taşındı; 3 sekme ikon + kısa isimlerle (`🎯 Plan` · `🧾 Döküm` · `📅 Özet & Birikim` / EN: `Plan` · `Breakdown` · `Summary & Savings`) çalışır, her sekmenin en başında da açıklamalı `#secBanner` başlık kutusu yer alır.
- **Masaüstü (`>= 960px`) Klasik Görünüm Birebir Korundu:** Bilgisayarda geniş `Merhaba` kartı, soldaki `❖ MENÜ` (`🎯 Haftalık Plan`, `🧾 Haftalık Döküm`, `📅 Takvim, Aylık & Birikim`) ve sağ üstteki açıklamalı `#secBanner` başlık kutusu birebir korundu. Claude'un `v84` düzeltmeleri eksiksiz korundu.
- **Erteleme Süresi 7 Gün (1 Hafta):** Açılış sihirbazında *"Sonra yaparım ✕"* (`wzSnoozed`) ve yedek hatırlatmasında *"Sonra"* (`bkSnoozed`) erteleme süresi 14 günden **7 güne (1 hafta)** indirildi.

## v84 Değişiklikleri (Claude Pro)
- **İzinli/İptal artık vardiyayı silmez:** `toggleOff/toggleCancel` günün kayıtlarını `tomb` etmiyor, sadece gizliyor (weekEntries zaten off günlerini dışlıyor); geri alınınca vardiya aynen döner. İzinli güne `saveSheet` ile yeni kayıt girilirse o günün gizli eski kayıtları da kaldırılır (çift vardiya olmaz).
- Gizli vardiyalar sızmasın diye `ntfPlan` (push bildirimi), `copyPrevWeek` ve kopyala düğmesi sayacı, `drvFromSlip` izinli/iptal günlerini dışlar.
- **Ayar onayı:** `closeSet` önce `#ov2` içindeki odaklı alanı `blur()` eder; yazarken Esc veya arka plan tıklamasında değişiklik onayı artık atlanmıyor.

## v83 Değişiklikleri (Antigravity)
- **Mevcut 3 sekme ve kart düzeni (`LAY_DEF`) korundu**, kalan tüm mantık, hesap ve alan israfı sorunları giderildi:
  1. **`İzinli`/`İptal` gününe vardiya ekleme & `copyPrevWeek`:** `saveSheet()` içinde vardiya/tatil/elle saat kaydedilen günün `off`/`cancel` kaydı otomatik temizlenir (gizli vardiya birikmesi engellendi); `copyPrevWeek` eski `pbPending`/`pbChanged` bayraklarını ve otomatik `off` kayıtlarını temizler.
  2. **Çok haftalı tatil düzenleme (`openSheet` → `VACW`):** Mevcut tatil kaydı düzenlenirken haftalık saatler `VACW` içine önceden yüklenir; girilen saatlerin sıfırlanması önlendi.
  3. **Yıl toplamları (`renderYear`) & Vardiya önizleme (`updatePreview`) & `tSugWk`:** `renderYear` net kazançtan otoparkı ve harici aylık giderleri ayırır, özel kirayı `Kira` kutusuna yansıtır; `updatePreview` seçili günün haftasına göre `SET(ws)` kullanır; `tSugWk` (`ugApplyWk`) 4 ondalık (`1e4`) hassasiyete geçirildi.
  4. **Haftayı aç (`openWeek` / `goWeek`) & Klavye/`Escape` & Sihirbaz (`#wz`):** Aylık Özet'ten *Haftayı aç* tıklandığında `wk` sekmesine geçip yukarı kaydırır; `Escape` ve `#ov2` arka plan tıklaması `closeSet` değişiklik onayını atlamaz; mevcut verisi olan kullanıcıda sihirbaz *Sonra yaparım* ertelemesi 14 gün `localStorage`'da tutulur.
  5. **Ekran alanı sadeleştirmesi (`~270px` mobil kazanç):** Mükerrer `#secBanner` gizlendi; `#hello` tek satır kompakt şeride indirildi ve yedek uyarısına *Sonra* (14 gün) ertelemesi eklendi; mobilde `#weekLabel` tıklanabilir hafta seçici oldu (üst bar 2 satır); `#ov2` çift scrollbar ve mükerrer `✕ Kapat` kaldırıldı, Dil/Tema `Yedek ve Diğerleri` sekmesine taşındı; `#qtDept` sarmalama (`flex-wrap`) ve `Bulk Circuit` düzeltildi; `.app-footer` tek satır + açılır detay yapıldı; EN konut tekrarı giderildi; `.nojekyll` silindi ve Actions Node 24 uyarısı kapatıldı.

## v82 Değişiklikleri (Claude Pro)
- **Aylık görünüm yuvarlama kayması:** aylık yazılan net maaş / birikim tutarı haftalığa `r2` ile çevrildiği için geri dönüşte €1.800 → €1.799,98 oluyordu. `customNetWk` ve `weeklySave` artık 4 ondalık hassasiyetle saklanır (`Math.round(x*1e4)/1e4`); görüntülemede `r2` kullanılır.
- v81 (Antigravity) gözden geçirildi ve insan-gibi testlerle doğrulandı (tüyo gerçek bitiş tarihi, elle net maaş, otomatiğe dön, kalıcılık, EN taşma).

## v81 Değişiklikleri (Antigravity)
- **`ugRunTrack` & `ugSimulate` nakit tavan koruması (`ug.incl = true`):** Kutu açıkken `baseWk > avgWk` olduğunda `effSave` toplam nakit girişini (`avgWk + wInc - wExp`) aşabiliyordu ve negatif harçlıkla hayali erken tarih üretiyordu; her iki modda da `Math.max(0, totalCashIn)` ile sınırlandı.
- **Tüyo (`.savg-tip`) gerçek bitiş tarihi, kaynak etiketi ve tam euro önerisi:** Süreli gider bittiğinde gösterilen tarih artık `today + 7*k` rastgele haftalık adımı yerine doğrudan giderin `until` bitiş tarihini (`afterUntil`) gösterir; ortalama net maaşın hangi haftalardan ve otopark hariç hesaplandığı doğrudan tüyo ve formül satırında açıkça yazar; öneri tutarı 5/25 basamak kaybı olmadan tam euroya (`Math.floor`) yuvarlanır.
- **İsteğe bağlı manuel net maaş belirleme (`#ug_net_ovr` / `userGoal.customNetWk`):** Birikim çekmecesinde kullanıcı dilerse ortalama net maaşını elle yazabilir ve tek tıkla (`↺ Otomatiğe dön`) bordro ortalamasına dönebilir.
- **Özel kira haftalık düşüm (`wkHomeDeduct`) bordro farkı düzeltmesi:** `slipCmpHTML` ve `importFiles` içinde banka ödemesiyle karşılaştırma yapılırken `estBank = est.payable + S.wkHomeDeduct` baz alınarak haftalık özel kira düşen kullanıcılarda sahte tutar farkı çıkması önlendi.
- **Aylık Özet kısmi ay oranlaması, Takvim hızlı vardiya ekleme ve Ayarlar değişiklik algılama:** Henüz tamamlanmamış cari/gelecek aylarda harici aylık giderler (`hxTot`) `m.n / totPd` oranında düşülür; Takvim gün detayına `+ Vardiya ekle` kısayolu eklendi; `closeSet` onay penceresindeki eski alan adları güncel `state.settings` anahtarlarıyla eşleştirildi.

## v80 Değişiklikleri (Claude Pro)
- **Elle bordro + park hatası:** `weekResult` elle girilen bordroda (`lines` sadece `extraTravel`) hesaba yatanı 0 sayıyordu (aylık özet/ortalama −park). Artık `slip.payable` kullanılır.
- **`ugAvgPayInfo` sağlamlaştırıldı:** medyanın 1,35 katı üstü / 0,5 katı altı haftalar (tatil parası, geriye dönük ödeme) ortalamadan çıkarılır; `cnt`, `exclCnt`, `fromW`, `toW` döner ve Net Maaş ipucunda "Son N bordronun ortalaması (Hf X–Y) · otopark hariç" görünür.
- **Tüyo kartı yeniden yazıldı:** net TR/EN cümleler; süreli gider kaynaklı geçici açıkta tarih = mevcut plan ve düğme gizli (eskiden tutarı kalıcı düşürüp tarihi geciktiriyordu); harçlık uyarısı; kutu açıkken giderler birikimi sıfırlıyorsa ayrı tüyo.
- Hedef tutarı boşken "✏️ Önce hedef tutarını yaz"; EN tarih biçimi (`ugDateFull`) İngilizce ay adı; "Birikime Ekle" toplam parayı da artırır; EN'de mobil çekmece taşması (`.savg-drw-body` grid `minmax(0,1fr)`) giderildi.

## v78 Değişiklikleri (Claude Pro)
- **Birikim: "Gelir ve giderlerimi de hesaba kat" kutusu** (`userGoal.incl`, varsayılan kapalı). Kapalıyken hedef tarih yalnızca yazılan haftalık/aylık tutara göre hesaplanır (ek gelir/gider sadece cebe kalan harçlığı değiştirir). Açıkken `ugRunTrack` boost modunda çalışır: ek gelir birikime eklenir, ek gider düşülür (`ugSimulate` → `planFixed` ve `allCashTrack` `!!ug.incl` ile).
- **Gerçekçi öneri (tüyo) kartı** (`renderSavGoalResult` → `.savg-tip`): yazılan tutar `net maaş + ek gelir − ek gider` (kutu açıkken yalnızca net maaş) sınırını aşarsa "X yazmışsın ama gelir ve giderlerin buna el vermiyor, onun yerine Y ayırabilirsin" gösterir (haftalık 5 €, aylık 25 € basamağı), önerilen tutarla yeni hedef tarihi, süreli gider bitince tekrar ayrılabilecek tarih ve tek dokunuşla uygulayan `data-act="ugApplyWk"` butonu içerir.
- Açıklama notu moda duyarlı; kutu işareti `change` olayında `ugCommitKeep()` ile kaydedilir (panel yeniden çizilmez).

## v77 Değişiklikleri (Claude Pro)
- **Birikim gelir/gider hatası düzeltildi:** Ek gelir/gider satırında ad yazıp tutar alanına dokununca panel yeniden çiziliyor, tutar alanı kayboluyor ve ilk dokunuş/yazı kayboluyordu (tutar 0 kalıyordu). `UG_KEEP` + `ugCommitKeep()` ile alan değişikliğinde (`change`) panel yeniden çizilmeden kaydediliyor (`renderSavGoal` bu durumda yalnızca `renderSavGoalLive` çalıştırır).
- **Açıklama notu:** Ek gelir/gider varken ana kartta "Hedef tarih, ayırdığın birikim hızına göre hesaplanır; gelir/giderler cebine kalan harçlığı değiştirir, harçlık birikim hızının altına düşerse tarih uzar" notu (`.savg-sc-note`, TR/EN).
- **Hesap mantığı (değişmedi):** `ugRunTrack(...,false)` birikimi `weeklySave` olarak sabit tutar; gelir/gider yalnızca harçlığı değiştirir, serbest nakit birikim hızının altına inerse `effSave` düşer ve tarih uzar. `planBoost` hesaplanıyor ama arayüzde kullanılmıyor.

## v76 Değişiklikleri (Claude Pro)
- 3 bordro uyarısı metni: "…3 bordro tahmini belirgin şekilde iyileştirir." (EN: "…3 payslips noticeably improve the estimate.")

## v75 Değişiklikleri (Claude Pro)
- **Açılış sihirbazı (`WZ`, `wzSteps`, `wzRender`, `wzOpenSettings`, `wzSettingsDone`, `wzFinish`, `wzBoot`; HTML `#wz`, `#wzBox`, `#wzHint`):** Uygulama açılınca (≈1,6 sn sonra, başka pencere açık değilse, eşitleme bitince) açık Ayar Kontrolü maddeleri (konut, sigorta, şirket aracı, saatlik ücret, haftalık satırlar) tek tek büyük alt pencerede sorulur; en sonda <3 bordro varsa "3 bordro ekle" adımı. "Hayır" → pencere kapanmadan gizlenir, ilgili Ayarlar sekmesi (ilgili alana kaydırarak) açılır, üstte ipucu ve "✓ Onayla ve devam et" düğmesi çıkar; ayarlar kapanınca (`#ov2` hidden → MutationObserver) madde onaylanır ve sihirbaz kaldığı yerden sürer. Bordro yükleme (`#ov3`) kapanınca da aynı şekilde döner. Bitince animasyonlu tik + "Her şey tamam! İyi çalışmalar" (TR/EN), 3,2 sn sonra kapanır. "Sonra yaparım" o oturumu kapatır (`sessionStorage`), "Şimdilik geç" bordro adımını 7 gün gizler (`-wzpay`).
- **Kırmızı ÖNEMLİ! / IMPORTANT! etiketi (`impBadge`, `.imp`):** Ayar Kontrolü başlığında ve "3 bordro yükle" uyarısında, yumuşak 2,8 sn soluk-parlak animasyon; `prefers-reduced-motion` ile durur.

## v74 Değişiklikleri (Claude Pro)
- **"Ana Ekrana Ekle" her açılışta + her cihazda çalışır (`pwaCanShow`, `pwaEnv`, `pwaHelpHtml`, `renderPwaBanner`, `pwaInstall`):** Uygulama olarak (standalone) değil de web'den açan telefonlarda banner HER açılışta görünür (14 günlük erteleme ve kalıcı 'kurdum' gizlemesi kaldırıldı; "Şimdi değil" sadece o oturumu `sessionStorage` ile kapatır). Düğme: Chrome/Android'de yerel `beforeinstallprompt` penceresini açar; reddedilirse/yoksa (iPhone, Firefox, WhatsApp-Instagram gibi uygulama içi tarayıcılar, Android menü) adım adım rehberi banner içinde açar.

## v73 Değişiklikleri (Claude Pro)
- **Bordro uyarısı eşiği 2 → 3 (`accuracyHtml`):** `pdfSlipCount() < 3` iken "En iyi sonuç için en az 3 bordro yükle (n/3)" gösterilir. Gerekçe: ücret/kira/sigorta son bordrodan okunur (1 yeter), ama `vacPayPct` son ≤6 bordronun ortancasıdır (2 bordroda ortanca = büyük olan, aykırı değere açık) ve tekrar eden kalem tespiti önceki 3 bordroya bakar.

## v72 Değişiklikleri (Claude Pro)
- **Şirket aracı sorusu (`chkItems` 'd', `drvAnswer`, `drvYes`, `drvDefault`):** Ayar Kontrolü'nde herkese "Şirket aracı kullanıyor musun? (günlük €5)" sorulur (✓ Evet, kullanıyorum / ✕ Hayır). Cevap `settings.driverAns` ('yes'|'no'). Evet → yeni ve planlı vardiyalarda araç işaretli gelir, planlı vardiyalar işaretlenir; Hayır → `driverMode='off'`, planlı vardiyaların işareti kalkar. Cevap yoksa vardiyalar işaretsiz gelir. Ayarlar'daki anahtar da aynı fonksiyonu kullanır.
- **Planbition içe aktarma:** Yeni planlı vardiyanın araç işareti artık herkese otomatik gelmez; eski kayıt varsa onun işareti korunur, yoksa sadece 'Evet' diyenlerde işaretli olur.
- `normalize()`: bordrosunda araç eki görünen veya `driverMode='auto'` olanlar için `driverAns='yes'` kendiliğinden çıkarılır; `driverMode='off'` olanlar 'no' sayılır.

## v71 Değişiklikleri (Claude Pro)
- **Birikim alan adı:** `ug_saved` etiketi "Toplam parandan dahil etmek istediğin tutar (€)" oldu (örnek: 500), alt çubukta "Hedefe dahil". Alan kimliği ve veri yapısı aynı.

## v70 Değişiklikleri (Claude Pro)
- **Bordro kontrolü satırlarına "Detayları gör ›" / "Gizle" ipucu (`slipCmpHTML`, CSS `.cmp-end`, `.cmp-more`):** Durum etiketinin (✓ Uyuşuyor, Saat eksik…) yanında; açılınca "Gizle" olur ve ok döner. TR/EN, açık/koyu tema doğrulandı.
- Telefon (390 px) taraması: 3 alt sekme + 5 ayar sekmesi × TR/EN × açık/koyu — taşma yok, EN'de Türkçe sızıntı yok, konsol hatası yok; vardiya ekle → kaydet → yenile akışı veriyi koruyor.

## v69 Değişiklikleri (Claude Pro)
- **Takvim aç/kapat (`renderCal`, `CAL_OPEN`, `calToggle`):** Takvim varsayılan kapalı; kartta "📅 Takvimi aç" düğmesi var (tercih `localStorage` `-calopen`). Kapalıyken yalnızca aylık vardiya/saat özeti görünür. Güne dokununca (`calDay` → `view.calSel`) altta `calDayDetailHTML` paneli açılır: "18 Kasım Çarşamba" + girilen saatler (vardiya adı, başlangıç–bitiş, saat) veya kayıt yoksa "Bu gün için kayıt yok"; "Haftayı aç ›" (`calWeek`) o haftanın planına gider.
- **Bordro kontrolü Haftalık Döküm'e taşındı (`setMaasSub`, `LAY_DEF`, CSS `data-sub`):** `#slipChk` artık `brk` sekmesinde; `yr` sekmesinde (Takvim, Aylık & Birikim) gizli.
- **Birikim girişleri birleşik (`renderSavGoal`, `renderSavGoalLive`):** Hedef (Ne için? / Ne kadar?), Param (Toplam param / Bunun hedefe ayrılan kısmı + `#ug_split` görsel çubuk), Birikim hızı (haftalık/aylık + kaydırıcı). Gelişmiş çekmece "Ek gelir/gider & diğer ayarlar" oldu (`ug_total` çekmeceden çıktı). Hesap fonksiyonları ve `userGoal` yapısı değişmedi.

## v68 Değişiklikleri (Claude Pro)
- **Birikim kartı yeni yerleşim (`renderSavGoal`, `renderSavGoalResult`):** "🎯 Hedefim" kutusu (`ug_title`, `ug_target`, `ug_saved`, `ug_wk_in` + `ug_wk` kaydırıcısı) her zaman açık ve sonucun üstünde; telefonda 2 sütun. Sonuç: halka + tek plan kartı (`.savg-main2`); "elindeki tüm parayla" senaryosu yalnızca `sim.regularCash > 0` iken tek satır (`.savg-alt`). Uzun harçlık formülü "Nasıl hesaplandı?" altında.
- **Gelişmiş ayarlar (`#ug_drawer`):** Toplam para (`ug_total`), net maaş bilgisi (`ug_pay_box`), ek gelir/giderler ve "Ayırdığım birikimi sıfırla…" (`ugReset`, onaylı). Başlıktaki Sıfırla düğmesi kaldırıldı.
- `ugSimulate`, `ugAvgPayInfo`, `ugRunTrack`, alan kimlikleri ve kayıtlı `state.settings.userGoal` yapısı değişmedi.

## v67 Değişiklikleri (Claude Pro)
- **Takvim kartı (`renderCal`, `calShift`, `#cal`, `LAY_DEF` → `cal`):** `📅 Takvim, Aylık & Birikim` sekmesinin en üstünde sade ay takvimi: hücrede yalnızca gün numarası + vardiya rengi (Sabah/Öğle/Pazar/İzin), planlı = kesikli çerçeve, Planbition onay bekleyen = turuncu nokta; tutar/saat yazısı yok, alt bilgide aylık vardiya ve saat toplamı. Güne dokununca (`data-act="calDay"`) o haftanın Haftalık Plan'ı açılır.
- **Bordro kontrolü kartı (`renderSlipChk` + `slipCmpHTML`, `#slipChk`, `LAY_DEF` → `slipChk`):** Aynı sekmede takvimin altında; son 6 haftayı listeler. Bordrosu olan haftada girilen vardiyalardan (`sumEntries(weekEntries(ws,'done'))` + `calcPay`) hesaplanan saat/tutar ile bordro satırları yan yana; ≥15 dk saat farkında "Saat eksik / Saat fazla", aksi halde "✓ Uyuşuyor" ya da "Tutar farkı". `calcPay`, `weekResult`, `mergeStates` değişmedi.
- **Güvenlik & kota:** Herkese açık repoda duran eski eşitleme kodu eşlemesi (3 satır), ham `OWNER_ID` ve kullanılmayan 4 "Claude" sözlük girdisi kaldırıldı; `isOwner()` kayıtlı eşitleme kodu yoksa arayüzde sahip özelliklerini göstermez (sunucu yetkisi zaten `OWNER_TOKEN`). Firestore arka plan yoklaması 60 sn → 3 dk (değişiklikte, odakta ve çevrimiçi olunca anında eşitleme sürüyor).

## 1. Genel Mimari Özeti (`v65`)
ShiftPay %100 saf **Hollanda Uitzendbureau Vardiya, Bordro, Maaş ve Kişisel Birikim Takibi** PWA uygulamasıdır. Tüm sistem (önyüz, Cloudflare Worker API/Push sunucusu ve Python senkronizasyon botları) GitHub `main` dalında tek merkezde tutulur ve her commit'te GitHub Actions üzerinden hem Cloudflare Pages'e hem Cloudflare Worker'a otomatik yayınlanır.

---

## 2. `index.html` Ana Bölümler ve Fonksiyon Haritası

1. **Tasarım & Arayüz Mimarisi (Windows 11 Fluent Mica — `v59`–`v65`):**
   - **Tipografi:** `Segoe UI Variable Display` / `Segoe UI Variable Text` + sistem font yedeği; sayısal alanlarda `tabular-nums`.
   - **Masaüstü (`>= 960px`):** Sol tarafta sabit `❖ MENÜ` kenar çubuğu (`#maasSubBar`, `232px` genişlik, `grid-column: 1; grid-row: span 2`), sağda aktif kategori içeriği (`#maasPage`).
   - **Mobil (`<= 959px`):** Üstte eşit yükseklikli 3 sütunlu kategori sekmesi (`🎯 Haftalık Plan`, `🧾 Haftalık Döküm`, `📈 Aylık, Yıllık & Birikim`), yatay taşmasız (`word-break: keep-all`) duyarlı ızgara.
   - **Açılır Çekmeceler (Kalabalık Önleyici):**
     - Ana ekranda `details.chk-drawer` (*"Bu ayarlar doğru mu?"* kontrol listesi).
     - Aylık Özette `details.mexp` (*"Kira & Giderler −€... ▾"* tıklanabilir gider detayı).
     - Birikim ekranında `details#ug_drawer` (*"⚙️ Hedef, Bütçe & Gelir/Gider Ayarları"*).

2. **Maaş, Vergi ve Bordro Motoru (`calcPay`, `taxNormal`, `weekResult`, `parseSlipPages`):**
   - `%100` normal, `%150` gece/hafta sonu, `%185` Pazar gecesi/fazla mesai saatleri (`classifyShift`, `entryHours`).
   - ADV zammı (`non185` / `cap45`), `%8,33` tatil parası (`vacPct`), StiPP emeklilik, PAWW, AZV, WIA, WHK, 2026 Hollanda beyaz hafta vergi tablosu + `loonheffingskorting` ve özel oran (`bTaxRate`), ET-regeling konut vergi avantajı (`housingGross` / `housingNet`).
   - **Otopark Ödeneği Ayrımı (`parkOf(p)`):** `extraTravel` (`Paid Parking`, `Parkeervergoeding`, `Tijdelijke extra reiskosten`) haftalık banka ödemesinde ayrı etiketlenir; **Aylık Özet (`renderMonth`)** ve **Birikim Net Maaş Ortalaması (`ugAvgPayInfo`)** hesaplarında kazancı şişirmemek için tamamen hariç tutulur.
   - **İstemci Taraflı PDF Okuyucu (`lib/pdf.min.js`):** Bordro PDF'lerini tarayıcı içinde okur, kişisel verileri (`slipSafe`: IBAN, BSN, adres) filtreler ve ayarları kalibre eder (`autoFromSlips`, `drvFromSlip`).

3. **Haftalık Maaş Dökümü (`renderBreak` — `v58`–`v61`):**
   - `180x180` SVG 3 renkli maaş dağılım halkası (`🍩 Paranın Nereye Gittiği`: yeşil `Sana kalan`, turuncu `Kira ve giderler`, mercan `Vergi ve emeklilik`) + satır satır brüt/kesinti/net dökümü.

4. **Aylık Özet (`renderMonth` — `v55`–`v56`):**
   - Ana tutar otopark ödeneğini saymadan ve tüm kira/fatura/sigorta giderlerini düştükten sonra gerçek **`Net sana kalan`** parayı gösterir.
   - Alt satırda solda kırmızı **`Vergi −€...`** rozeti, sağda tıklayınca açılan **`Kira & Giderler −€... ▾`** (`<details class="mexp">`) kutusu yer alır.

5. **Birikimim & Hedefim (`renderSavGoal`, `ugSimulate`, `ugAvgPayInfo`, `fxEnsure` — `v52`–`v64`):**
   - **`🎯 Hedef Halkası` (`renderSavGoalRingHTML`, `176x176` çift halka):** Merkez ve sağ üst rozet doğrudan **bu hedef için ayrılan birikimi (`ug.saved`)** gösterir (`0 €` ayrıldığında `%0 Ayrıldı` / `Ayrı Birikim Yok` / `Kalan: €...` yazar, yanıltıcı şekilde `%100 Hazır` demez). Dış yeşil halka kenardaki toplam parayı (`effTotal`) gösterir.
   - **2 Net Senaryo Kartı:**
     - `💳 1. Elindeki Parayı Kullanırsan` (bugün hazır / `isTinyGap` ufak fark algılayıcı / tüm parayla tamamlanma tarihi).
     - `🎯 2. Ana Birikimine (€...) Dokunmadan` (`👛 Maaşından Cebine Kalan Harçlık` + dinamik gelir/gider formülü + `Korunan Ana Birikimin`).
   - **%100 Dinamik Gelir & Gider Kartları (`renderSavGoalItemsHTML`, `ugItemDisplayName`):** Otomatik "taksit/borç" metni yoktur (`Geliri yaz…` / `Gideri yaz…`). Kullanıcının yazdığı gelir/gider adları formüle ve bitiş tarihi notuna (`"... bitince: €..."`) dinamik yansır. Her kartın sağ üst köşesinde belirgin kırmızı **`✕ Kaldır`** butonu bulunur.
   - **Şeffaf Net Maaş Ortalaması (`ugAvgPayInfo`):** Otopark ödeneklerini hariç tutar (`Otopark (−€...) hariç`), şirket kirası veya özel kira/ev gideri/sigortayı (`Kira & ev gideri (−€.../ay) düşülmüş`) otomatik düşer.
   - **Canlı Döviz Kuru & TL Çevirici (`fxEnsure`):** 2 saat yerel önbellekli (`localStorage`) `EUR`, `USD`, `GBP` -> `TRY` canlı kur (`api.frankfurter.dev` birincil, `open.er-api.com` yedek).

6. **Eşitleme, Planbition & Sahip Özellikleri:**
   - **Şifreli Bulut Eşitleme (`sync*`, `mergeStates`):** 16 haneli kod -> PBKDF2 -> AES-256-GCM ile Firebase Firestore (`sync/{syncId}`).
   - **Planbition (`pbPull`):** `/api/planbition` üzerinden canlı vardiya çeker; geçmiş haftalara ve `userEdited` kayıtlara dokunmaz, değişen vardiyalarda onay penceresi açar.
   - **Sahibe Özel (`isOwner()`):** `mhAutoPull` (`/api/myholland-slips` + bulut senkronizasyonu) ve `copyAiCtx` (`buildAiContinuationPrompt`).

---

## 3. Sunucu & Otomasyon (`server/` ve `automation/`)
- **`server/bildirim-worker.js`:** Cloudflare Worker (`summer-mode-6176`). Web Push VAPID abonelikleri, saatlik vardiya/tatil bildirimleri, sahibe özel (`u.own === 1`) Planbition onay/değişiklik bildirimleri ve `OWNER_TOKEN` korumalı `/api/planbition` + `/api/myholland-slips` uç noktaları.
- **`automation/*.py`:** İsteğe bağlı Python senkronizasyon botları (`myholland_bot.py`, `gmail_bot.py`, `planbition_bot.py`, `pdf_parser.py`, `sync_engine.py`, `run_sync.py`).
