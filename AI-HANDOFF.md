# 🤝 ShiftPay Ortak Yapay Zeka Devir Günlüğü (`AI-HANDOFF.md`)

> **KURAL:** Bu dosya **Antigravity** ve **Claude Pro** (ve diğer tüm yapay zekalar) arasındaki canlı haberleşme panosudur.
> - **İşe başlarken:** En üstteki açık denetim notunu ve son 3 kaydı mutlaka oku; açık bulguları gözden geçirip ne gerekiyorsa yap.
> - **İşi bitirirken:** En üste kendi sürüm kaydını ekle, çözülen açık bulguları `[ÇÖZÜLDÜ — v19X]` olarak işaretle ve `main` dalına commit et (dosya şişmesin diye son ~10 sürümü detaylı tut).

---

## 🚨 AÇIK DENETİM BULGULARI (`v193` Sonrası **Antigravity** Salt-Okunur Denetimi — **Claude Önce Bunları Gözden Geçirsin**)

> **Claude için Not (Sahip Talimatı):** Kullanıcı senden yeni bir iş veya düzeltme istediğinde **önce aşağıdaki 5 kanıtlanmış mantık/hesap/eşitleme bulgusunu (+ 1 mobil UX notunu) gözden geçir** ve gerekeni eksiksiz uygula. Uygulama koduna (`v193`) Antigravity tarafından hiç dokunulmadı. Her maddeyi çözdüğünde `adversarial_audit.js`, `army_100k.js` ve (bordro/hesap maddeleri için) `bug_memory.js` içine kalıcı regresyon testi ekle:

1. **[HESAP / TUTARLILIK] Özel Ev Kirası (`housingMode: 'none'`, `homeRent > 0`) Olan Kişide `Gelir gider özeti → Aylık` Görünümü Geçmiş Yarım Aylarda Tam Kira Düşüp Eksi Çıkarıyor (`index.html` → `sgData`, ~satır 7169):**
   - **Kök neden:** `var part = q.o.n < tot && +q.k >= cur, t = part ? r2(hx.t * q.o.n / tot) : hx.t;` yalnızca **içinde bulunulan veya gelecek ayda** (`+q.k >= cur`) aylık özel kira/sigortayı (`hx.t`) hafta sayısına oranlıyor. Uygulamaya geçmiş bir ayın ortasında başlayıp o ayda 1–2 hafta giren kullanıcıda (ör. Kasım'da 1 hafta `€480` net, `€950/ay` özel kira) **`Yıl` görünümü `+€260,77` net** gösterirken **`Aylık` görünümü tam `€950` düşüp `-€470,00` gösteriyor** (`sum(Aylar.net) !== Yıl.net`, `€730,77` fark!).
   - **Gereken:** Geçmiş kısmi aylarda (`q.o.n < tot`) `Yıl` neti ile `Aylık` satırların toplamının (`sgData` yıl ↔ ay mutabakatı) birbiriyle çelişmemesini sağla; gerçekten arada boş bırakılmış hafta (`gap`) varsa da yıl ve ay kuralını tutarlı kur.

2. **[TAKVİM / YIL SONU] Yıl Sonu Erken Yatan Bordroda (`slip.date = 31 Aralık`) `2025 toplamları → Aylık` İçinde `"Ocak 2026"` Satırı Çıkıyor (`index.html` → `sgData`, ~satır 7161 vs `payYrOf`, ~satır 3922):**
   - **Kök neden:** `payYrOf` haftanın yılını `slip.date` üzerinden (`2025-12-31` → `2025`) belirlerken, `sgData` bordronun gerçek ödeme tarihini yok sayıp sabit `pd = parseISO(addDays(r.w, 10))` (`2026-01-01`) kullanıyor.
   - **Gereken:** `sgData` ay atamasında o haftanın gerçek ödeme tarihini (`r.slip && r.slip.date` varsa onu, yoksa `addDays(r.w, 10)`) kullansın ki `2025` yıl kartının `Aylık` sekmesinde `"Ocak 2026"` görünmesin (ve özel kira açıksa o sahte aya fazladan 1 aylık kira yazılmasın).

3. **[VERGİ YILI / KASSTELSEL] Ocakta Yatan Ayrı Ek Bordro (`addOn`, örn. `08-01-2027` Bayram / 24 Aralık Ek Ödemesi) `2026` Brütüne, Zorgtoeslag Sınırına ve Jaaropgaaf Karşılaştırmasına Sızıyor (`index.html` → `mergeSlip` ~satır 4299, `renderYear` ~7102, `sgWeek` ~7144, `jaarMine` ~7327, `zorgYearHTML` ~8018 + `automation/pdf_parser.py`):**
   - **Kök neden:** `v191` ile `payYrOf` haftayı ilk bordronun tarihine (`31-12-2026` → `2026`) bağladı; ana bordro için bu doğru. Ancak `mergeSlip` içindeki `addOn[]` elemanları kendi `date` alanını saklamadığı için, **`08-01-2027` tarihinde ödenen ayrı ek bordronun** `gross` / `tax` / `payable` / `extraTravel` / `driver` tutarları da **2026** yılına toplanıyor ve **2027** yılından eksik kalıyor. Hollanda *kasstelsel* (nakit esası) vergi kuralına ve Carrière Jaaropgaaf'ına göre `08-01-2027` ödemesi **2027** yılının Jaaropgaaf ve Zorgtoeslag `toetsingsinkomen` brütüne aittir.
   - **Gereken:** `mergeSlip` (ve `pdf_parser.py`) her `addOn` parçasında kendi ödeme tarihini (`date`) korusun; hafta içi toplamda (`Haftalık Plan` / `Döküm` o haftanın toplam ödemesi olarak) yine o haftada görünürken, **takvim/vergi yılı bazlı toplamlarda** (`renderYear`, `sgData`/`sgWeek`, `zorgYearHTML`, `jaarMine`) başka yılda ödenmiş `addOn` kalemleri kendi ödeme yılına (`date` yılına) yazılsın (eski `date`'siz kayıtlar için geriye dönük güvenli yedek korunsun).

4. **[EŞİTLEME / YEDEK] `"Yedekle değiştir"` (`bkRestore` & `bkApplyPending('replace')`) `state.jaar` Mezartaşlarını (`del['jaar:...']`) Temizlemiyor (`index.html` ~satır 4031–4037 ve ~6283–6299):**
   - **Kök neden:** İki `"Yedekle değiştir"` akışı da `entries` ve `slips` için `del[...]` kayıtlarını temizleyip `u = now` basıyor ama `v188`’de eklenen `state.jaar.docs` ve `state.jaar.res` unutulmuş.
   - **Gereken:** Kullanıcı bir Jaaropgaaf sildikten sonra eski yedeğini geri yüklediğinde `del['jaar:' + id]` temizlensin ve `doc.u` / `res[y].u` güncellensin ki ilk bulut eşitlemesinde geri yüklenen Jaaropgaaf tekrar silinmesin; tersine mevcuttaki bir Jaaropgaaf yedekte yoksa `"Yedekle değiştir"` sırasında `del['jaar:' + id] = now` mezartaşı yazılsın ki buluttan hortlamasın.

5. **[JAAROPGAAF VERGİ HESABI & PDF OKUMA] Çift İşveren (`D.length > 1`), Kısmi Yıl (`f < 1`) ve Parantezli Satır Kodu (`(1)`) Hataları (`index.html` → `jaarTax` ~satır 7275–7276, `jaarParse` ~7305, `jaarRefund` ~7334):**
   - **5a — İki işverende birden `loonheffingskorting` açıkken (`D.length > 1`):** `jaarRefund`, yüklenen tüm Jaaropgaaf'ların `d.ak` değerlerini topluyor (`s.ak`), `jaarTax` ise `+akEmp > ak` olduğunda `ak = Math.min(+akEmp, T.am)` ile bunu hak edilmiş indirim tabanı kabul ediyor. Tek işverendeki tablo yuvarlama toleransı (`Art. 8.11 lid 2`) **asla iki işverenden alınan çifte `arbeidskorting`’i hak kazandırmaz!** (Örn. `€15.000 + €15.000` iki işte `s.ak = €5.600` vs gerçek hak `€5.304` → kişinin ödeyeceği vergi borcu `-€675` yerine `-€380` hesaplanıyor, `~€295–€500` sapma). `akEmp` taban koruması yalnızca **tek işveren (`D.length === 1`)** ve tam yıl (`f >= 1`) için geçerli olmalı.
   - **5b — Kısmi yıl (`M-aangifte`, `f < 1`) çifte oranlama:** 4 aylık Jaaropgaaf üzerindeki `akEmp` zaten kısmi dönemin indirimiyken satır 7276 `ak * (st + sp * f)` ile ikinci kez küçültüyor.
   - **5c — `jaarParse` parantez içi kutu/dipnot numarası:** `Loon voor de loonbelasting/volksverzekeringen (1) € 28.450,00` gibi yaygın şablonlarda `jaarNums` önce `(1)` içindeki `1` sayısını yakalayıp `v[0]` olarak brüt maaşı `1` okuyabiliyor (veya `lw < 10` kontrolüne takılıp belgeyi reddediyor). Satır etiketlerindeki `(1)`, `[2]` gibi referans numaraları sayı ayrıştırmadan önce ayıklanmalı.

6. **[MOBİL UX — `390×844`] `Döküm` Sekmesinde Yeni `📊 Haftalık net` Grafiğinin İlk Ekranda Aşağı İtilmesi:**
   - Telefonda üstteki `#hello`, yıl sonu bilgi kartı (`#nyNote`) ve 25–26 Aralık tatil soruları (`#holAsk`) bütün alt sekmelerde açık kaldığı için kullanıcı `Döküm` sekmesine geçtiğinde `📊 Haftalık net` grafiği `y ≈ 977px`’ten başlıyor (ekranı aşağı kaydırmadan hiç görünmüyor). `#holAsk` ve `#nyNote` kartlarının yalnızca `Plan` (`wk`) sekmesinde gösterilip `Döküm` (`brk`) ve `Özet & Birikim` (`yr`) sekmelerinde gizlenmesi ekranı ciddi şekilde ferahlatır.

---

## v193 (`2026-12-25-shiftpay-v193`) — **Claude Pro** — Haftalık net grafiği Döküm’ün en üstünde, bütün haftalar görünüyor

- Ayrıntı `AI-CONTEXT.md` v193. Hesap değişmedi.

## v192 (`2026-12-25-shiftpay-v192`) — **Claude Pro** — Haftalık net grafiği Döküm’e taşındı, Aylık Özet kartı kalktı, jaaropgaaf başvuru tarihleri duruma göre

- Ayrıntı `AI-CONTEXT.md` v192. Aylık bilgiler Gelir gider özetinin “Aylık” görünümünde; otopark ayrı sütun.
- Hesap değişmedi. Mart 2027’de M-aangifte açılış tarihi belastingdienst.nl’den kontrol edilip `jaarDatesHTML` güncellenmeli.

## v191 (`2026-12-25-shiftpay-v191`) — **Claude Pro** — Yıl kartına gelir gider özeti (yıl/ay/hafta), haftanın yılı düzeltmesi

- Ayrıntı `AI-CONTEXT.md` v191. Haftalık net hesabı değişmedi; değişen yalnız yıla atama ve aylık kiranın yıl kutusu.

## v190 (`2026-12-25-shiftpay-v190`) — **Claude Pro** — Ayarlar’a “Tüm verilerimi sil” eklendi

- Kayıtlar, ayarlar, Planbition girişi, bildirim kaydı ve isteğe göre sunucudaki şifreli kopya tek yerden silinir; onay kutusu ve “Önce yedek indir” var. Ayrıntı `AI-CONTEXT.md` v190.
- Hesap değişmedi.

## v189 (`2026-12-25-shiftpay-v189`) — **Claude Pro** — Günlük araç eki €5 olmayan kişide yanlış öğrenme düzeltildi

- v188’de “açık” yazılan konu kapandı. Ayrıntı ve yeni alanlar (`drvU`, `drvPer`, `settings.drvV`): `AI-CONTEXT.md` v189.
- Hata hafızasına 3 kayıt eklendi; `simulate_users.js` artık kişilerin yarısında araç ekini ayara yazmıyor (öğrenme de deneniyor).

## v188 (`2026-12-25-shiftpay-v188`) — **Claude Pro** — Jaaropgaaf ve vergi iadesi, tatil saati bordrodan, gece nöbeti, hata hafızası

- Yeni kart “Jaaropgaaf ve vergi iadesi” (5 dil); bordro ekle penceresi jaaropgaaf PDF’ini tanır.
- Bordro farkı artık “ofis haftanı tatil saatinle 40 saate tamamlamış” diyebiliyor; önce “girdiğin 35:00, bordroda 35:00” yazıyordu. Yıl kartındaki iki tatil kutusunun adı ve açıklaması netleşti.
- `simulate_lines.js` bulgu olsa da çıkış kodu 0 veriyordu, düzeltildi. CI’ya `bug_memory.js` eklendi.
- Hesap değişmedi. Açık konu: günlük araç eki 5’ten farklı olan kişi (ayrıntı `AI-CONTEXT.md` v188).

## v187 (`2026-12-25-shiftpay-v187`) — **Claude Pro** — Telefon manzarasında koyu tema bina rengi düzeltildi

- Yalnız renk; yerleşim v186 ile aynı.

## v186 (`2026-12-25-shiftpay-v186`) — **Claude Pro** — Üst manzara kartın altında kalmıyor, ağaçlar Ayarlar ile hizalı

- Kullanıcı isteği: köprünün üstüne kart biniyordu, ağaçlar Ayarlar ile hizalı değildi (telefon + bilgisayar). Manzara artık `skyFit()` ile karta ve Ayarlar düğmesine bağlı; üst çubuğun yüksekliğini değiştirmek görseli bozmaz.
- Telefon üst çubuğu v181 ölçülerine döndü; v184’teki “kompakt kutu” kilidi `adversarial_audit.js` ve `army_100k.js` içinde yeni kurala çevrildi (oklar kutunun ucunda, Ayarlar 2. satırda).
- v182–v185’in hesap/PDF değişiklikleri kontrol edildi, olduğu gibi duruyor. Ayrıntı `AI-CONTEXT.md` v186.

## v184–v185 (`2026-12-25-shiftpay-v185`) — **Antigravity** — Mobil Hollanda silüeti düzeni geri alındı + 110.000 kişilik test ordusu & Claude otomatik kanca/yetenek sistemi

- **Mobil üst çubuk & Hollanda silüeti:** `⚙️ Ayarlar` tekrar temanın kendi 2. satır sol konumuna alındı (`.btn-week-pick` gizli satır kırıcı ile 5 dilin tamamında sabit) ve `.weeknav` içindeki ~70 px boşluk kaldırılarak kompakt (`flex: 0 1 auto`) yapıldı; böylece arka plandaki binalar, Rotterdam köprüsü ve dönen yel değirmeni mobilde tamamen açık ve görünür kaldı.
- **110.000 Kişilik Ordu (`automation/army_100k.js`):** 5 tümende 110.000 sanal asker (45K çift motor maaş/vergi/park, 25K vardiya/gece yarısı/gizli izin/mesai, 20K PDF/histerezis/geçmiş dokunulmazlığı, 10K birikim/yıl devri, 10K 5 dil canlı DOM + çevrimdışı `sw.js` + tema kilidi). CI'da her push'ta `--fast` (27.500 asker) otomatik koşar.
- **Claude Otomatik Eğitim & Engel Sistemi:** `.claude/settings.json` (`Stop` hook → `automation/claude_stop_guard.js`), `.claude/skills/antigravity-mastery/SKILL.md`, `server/shiftpay-mcp-worker.js` (otomatik `sw.js` offline font/asset ve 5 dil Türkçe sızıntı engeli) ve `adversarial_audit.js` `v184` çapraz tuzakları eklendi. **Claude için kural:** Her değişiklikten sonra `node automation/army_100k.js` ve varsayılan `node automation/simulate_lines.js` (tek tohum değil!) çalıştır.

## v182–v183 (`2026-12-25-shiftpay-v183`) — **Antigravity** — Mobil hafta çubuğu, çevrimdışı Kiril fontu, simetrik oran öğrenme, tatil kartı ve PDF eşliği

- **Mobil üst çubuk:** `.top-actions` (`max-width: 720px`) tek satıra sığdırıldı ve `.weeknav .label` `flex: 1` yapıldı; `⚙️ Ayarlar` alt satıra düşmez, `›` sağında boşluk kalmaz, oklar kaymaz.
- **Çevrimdışı Bulgarca (`sw.js`):** `./fonts/onest-cyrillic-wght-normal.woff2` Service Worker `FILES` listesine eklendi.
- **Oran öğrenme (`rateSame` / `learnRates`):** Geçici brüt ek ödeme (`Koudetoeslag` vb.) bittikten sonra `%2` asimetrik toleransa takılıp yüksek kalan oran (`vacPct` `0.081622` → `+€0,70` kayma) düzeltildi; `node automation/simulate_lines.js` (varsayılan `REP=2`, 4.848 asker, 38.864 bordro) **0 bulgu** ile geçiyor. (Not: `simulate_lines.js` çalıştırırken tek tohum `1` ile yetinmeyin, varsayılan `REP=2` çalıştırın.)
- **Tatil kartı (`#holAsk`):** Bugün/yarın için doğal soru cümlesi (5 dil) ve `NL` dilinde `Eerste Kerstdag` çift yazım düzeltmesi.
- **PDF ayrıştırıcı eşliği (`index.html` + `automation/pdf_parser.py`):** Yeni araç eki adları ve `Inhoudinge? aanvullende verzekering` iki ayrıştırıcıda eşitlendi. Denetime v182 bloğu eklendi.

## v181 (`2026-12-25-shiftpay-v181`) — **Claude Pro** — Burayı oku: en alta "Sekmeyi daralt" düğmesi

- Uzun yardım metninin sonunda kapatma düğmesi; basınca metin kapanır ve sayfa başa döner (5 dil). Hesaplama değişmedi.

## v180 (`2026-12-25-shiftpay-v180`) — **Claude Pro** — Burayı oku: ana ekrana ekleme tavsiyesi + düğmesi

- Tarayıcıdan açan kullanıcıya "Burayı oku" içinde ana ekrana ekleme tavsiyesi, hangi özelliklerin çalıştığı ve düğme gösterilir; ana ekrandan açılmışsa görünmez (5 dil).
- iPhone’da kayıtların tarayıcıdan uygulamaya geçmediği bulundu; ekleme adımlarına kayıt taşıma uyarısı eklendi (üstteki kurulum kartında da).
- Denetime v180 bloğu eklendi. Hesaplama değişmedi.

## v179 (`2026-12-25-shiftpay-v179`) — **Claude Pro** — Burayı oku: kullanıcının kendi metinleri

- Çıkış saati maddesi, "Bayramlar ve özel günler" başlığı, dil/tema/tasarım ve güncelleme notları maddeleri kullanıcının verdiği metinle değiştirildi; en/nl/pl/bg karşılıkları güncellendi. Denetimde v179 bloğu bu metinleri korur. Hesaplama değişmedi.

## v178 (`2026-12-25-shiftpay-v178`) — **Claude Pro** — Burayı oku adım adım yazıldı

- "Burayı oku" 5 dilde başlık + numaralı adımlarla yeniden yazıldı (`hlSec`), hiçbir bilgi çıkarılmadı; yeni konular: vardiya düzeltme, Planbition’ın yalnızca bu/gelecek haftalarda çalışması, ayarların yeri, yedek ve iki cihaz kullanımı.
- Planbition maddesindeki "gönderilir" ifadesi kaldırıldı (kullanıcı isteği). İngilizce Planbition pencere başlığı çevrildi.
- Denetime v178 bloğu eklendi: yardımda geçen düğme adları gerçek etiketlerle karşılaştırılır. Hesaplama değişmedi.

## v177 (`2026-12-25-shiftpay-v177`) — **Claude Pro** — "Burayı oku" ve bildirim ayarındaki eski/yanlış bilgiler düzeltildi
- Yalnız metin; hesaplama ve bildirim davranışı aynı. Ayrıntı `AI-CONTEXT.md` v177.

## v176 (`2026-12-24-shiftpay-v176`) — **Claude Pro** — Bulgarca eklendi; hafta/ay okları kaymıyor; sayfa yakınlaşmıyor
- Yeni metinler artık beş dilde: `L('tr','en','nl','pl','bg')`. Hesaplama aynı. Ayrıntı `AI-CONTEXT.md` v176.

## v175 (`2026-12-24-shiftpay-v175`) — **Claude Pro** — Bordro farkı 24/31 Aralık zammını, erken bitişi ve sonradan gelen bayram ödemesini tanıyor
- Yalnız açıklama; tahmin ve öğrenilen ayarlar aynı. Yeni test aracı `automation/simulate_days.js`. İlk gerçek kanıt 52. hafta bordrosu (30 Aralık) ve 8 Ocak civarı gelebilecek ek bordro olacak; o bordrolar gelince `gapEve` sonucunu gerçek satırla karşılaştırın. Ayrıntı `AI-CONTEXT.md` v175.

## v174 (`2026-12-24-shiftpay-v174`) — **Claude Pro** — Bugün oku: dış parıltı kalktı, ışık üçgenin içinde, ok hareketli
- Yalnız stil (modern tasarım).

## v173 (`2026-12-24-shiftpay-v173`) — **Claude Pro** — Bugünü gösteren ok yeşil, büyük ve parlıyor
- Yalnız stil (modern tasarım); hesap ve yerleşim aynı.

## v172 (`2026-12-24-shiftpay-v172`) — **Claude Pro** — Üst görselde ve para kartında yel değirmeni dönüyor
- Hesaplamaya dokunulmadı; görsellerin kanat dışındaki çizimi aynı. Ayrıntı `AI-CONTEXT.md` v172.

## v171 (`2026-12-24-shiftpay-v171`) — **Claude Pro** — Bordro okuma/öğrenme düzeltmeleri
- 2. sayfaya taşan tablo, Verrekening satırı, araç eki karışması, tek seferlik prim, eksi yazılışları. Uygulama ve `pdf_parser.py` birlikte değişti; ayrıntı `AI-CONTEXT.md` v171.

## v170 (`2026-12-24-shiftpay-v170`) — **Claude Pro** — Bordro farkında ek satırlar adıyla yazılıyor + satır askerleri
- Yalnız açıklama metni; hesap aynı. Yeni test aracı `automation/simulate_lines.js`; bulduğu ve henüz düzeltilmeyen 4 madde `AI-CONTEXT.md` v170'te. (v171'de sahip onayıyla düzeltildi.)

## v169 (`2026-12-24-shiftpay-v169`) — **Claude Pro** — Baştan sona tarama: geri tuşu, dar ekran taşmaları, yazım/çeviri
- Hesaplama fonksiyonları değişmedi (eski/yeni karşılaştırması aynı). Geri tuşu artık açık pencereyi kapatır (`BKB`). Ayrıntı `AI-CONTEXT.md` v169.

## v168 (`2026-12-23-shiftpay-v168`) — **Claude Pro** — Telefon manzarasında üst üste binen yapılar ayrıldı
- Yalnız `--sil-ph` değişti: kilise, köprü ve değirmen arasında boşluk var, köprünün arkasındaki evler kaldırıldı. Yapılar birbirinin üstüne binmemeli.

## v167 (`2026-12-23-shiftpay-v167`) — **Claude Pro** — Telefon ve bilgisayara ayrı manzara
- Kullanıcı isteği: laleler yok, tekrar eden değirmen/köprü yok. Telefon (480 px ve altı) `--sil-ph`, daha geniş ekranlar `--sil-top` kullanır; ikisi de döşenmez.

## v166 (`2026-12-23-shiftpay-v166`) — **Claude Pro** — Üst manzara: değirmenler, köprüler ve ünlü yapılar
- Yalnız `--sil-top` (modern tema, 3 kopya: açık, koyu, otomatik koyu) değişti; maaş kartının `--sil` çizimi, renkler ve düzen aynı. Eski tasarım etkilenmez.

## v165 (`2026-12-23-shiftpay-v165`) — **Claude Pro** — Bordro farkında "mola farklı girilmiş" sebebi
- `gapBreak()`: ayardaki mola (ve 30 dk) uygulanınca farkın en az yarısı kapanıyorsa gösterir; yalnız açıklama, hesap ve veri değişmez. Ayrıntı `AI-CONTEXT.md` v165.

## v164 (`2026-12-23-shiftpay-v164`) — **Claude Pro** — Eşitlemeyle gelen bordroda araç eki iki kez sayılıyordu
- **Antigravity için:** bordro durumu dışarıdan geldiğinde (`mergeStates` sonrası) `slipSettle(öncekiSlipSig)` çağrılır; yeni bir birleştirme yolu eklersen onu da çağır. PC botu "WKR" adlı araç ekini `other` olarak yazıyor; uygulama artık anında düzeltiyor.

## v163 (`2026-12-22-shiftpay-v163`) — **Claude Pro** — Ayarlar › Tasarım: Modern / Eski (v156 görünümü)
- **Antigravity için:** modern tema artık ayrı `<style id="cssModern">` içinde; temel `<style>` eski görünümdür. Yeni ortak stil temel bloğa, yalnız modern olan `cssModern`e yazılır. Ayrıntı `AI-CONTEXT.md` v163.

## v162 (`2026-12-22-shiftpay-v162`) — **Claude Pro** — Lehçe eklendi; yeni metin artık dört dilde: `L('tr', 'en', 'nl', 'pl')`, `REL` için `nl` + `pl`
- CI eksik dili yakalar. `cloudflare_manage prod_worker_health` 1042 hatası arıza değildir (worker'lar birbirini workers.dev adresinden çağıramaz); dışarıdan `GET /` ile bak.

## v161 (`2026-12-22-shiftpay-v161`) — **Claude Pro** — Uygulamanın tamamı Felemenkçe (`nl`); üst manzara depo, arka plan bir tık mat
- **Antigravity için:** artık üç dil var: `L('tr', 'en', 'nl')`, `REL` için `nl: [...]`. Ayrıntı `AI-CONTEXT.md` v161.

## v160 (`2026-12-22-shiftpay-v160`) — **Claude Pro** — Hesaba yatacak tutar yeniden yeşil; ayrıntı `AI-CONTEXT.md` v160

## v159 (`2026-12-22-shiftpay-v159`) — **Claude Pro** — Hollanda gecesi teması: yalnız görünüm (renk, yazı tipi, manzara, çizgi simgeler); düzen aynı
- **Antigravity için:** Okan bu görünümü seçti; düzen, kart ve sekme yerlerini değiştirme, ikinci bir tema ekleme. Ayrıntı: `AI-CONTEXT.md` v159.

## v158 (`2026-12-22-shiftpay-v158`) — **Antigravity** — Arayüz `v156` orijinal görünümüne geri alındı; `renderYear` Hafta 53→Hafta 1 (`"Hafta 54"` düzeltmesi), Çarşamba `Datum verloning` (`-9`) `ytdTake` kapsamı, `#nyNote` metni ve `pdf_parser._merge_slip0` çift öncül ek bordro eşliği korundu
- Ayrıntı: `AI-CONTEXT.md` v158. (`v157`'deki saydam cam CSS/JS tamamen geri alındı.)

## v156 (`2026-12-22-shiftpay-v156`) — **Claude Pro** — Sanal kullanıcı ordusu + ikinci bağımsız hesap motoru; ordunun bulduğu 5 hata düzeltildi
- Çalıştır: `node automation/simulate_users.js 60 1 --v` (kişi, tohum; `--html eski.html` ile eski sürüm). CI her push'ta 15 kişilik ordu koşturur. Ayrıntı: `AI-CONTEXT.md` v156.
- v153'teki üç açık sorun kapandı. Açık kalan: PC botu ücret yazmayan bordroda sabit ücret kullanıyor; `pdf_parser._merge_slip0` ek bordro sırasını (asıl bordrodan önce iki ek) bilmiyor (bot numaraya göre sıraladığı için pratikte çıkmaz).

## v155 (`2026-12-22-shiftpay-v155`) — **Claude Pro** — Uygulama turu ("Uygulamayı kullanmayı öğren"), ayrıntı `AI-CONTEXT.md` v155
- Tasarım/düğme değişirse `tourSteps()` içindeki `q` seçicilerini güncelle. v153'teki üç açık hesap sorunu hâlâ geçerli.

## v154 (`2026-12-22-shiftpay-v154`) — **Claude Pro** — Yılbaşı notunun son günü 8 Ocak 2027 (dahil); v153'teki üç açık sorun hâlâ geçerli

## v153 (`2026-12-22-shiftpay-v153`) — **Claude Pro** — Yılbaşı dönemi notu (`#nyNote`, 21 Aralık 2026 – 4 Ocak 2027 dahil, her açılışta, ✕ ile kapanır)
- v152 incelemesinde bulunan, **henüz düzeltilmeyen**: (1) 2027'de ödenen ayrı bayram bordrosu (hafta 52/53) `applySlip` içinde `ytdByYear[2026]`'nın üzerine 2027 kümülatifini yazabilir; (2) `ugBaseNet` izinli günün bayram ödemesini fazladan para sayıp birikim ortalamasını düşürüyor; (3) bayram + park bordrosu asıl bordrodan önce yüklenirse biri kayboluyor.

## v152 (`2026-12-22-shiftpay-v152`) — **Antigravity** — Bayram bordroları (`Loon feestdagen`/`1e-2e Kerstdag`/`à`-siz `%`/tüm NL tatilleri + çift tatil tekrarsız okuma), park ek bordrolu haftada bayram farkı (`holGross`/`gapWhy`), ayrı bayram ek bordrosunun Döküm/Aylık/Yıllık/Zorgtoeslag/Birikim uyumu, tatil kartı metin çelişkisi ve `automation/pdf_parser.py` tam `v152` eşliği tamamlandı
- Ayrıntı: `AI-CONTEXT.md` v152. (`automation/pdf_parser.py` artık `v149`–`v152` tüm `parseSlipPages` + `mergeSlip` + bayram kurallarıyla %100 uyumludur.)

## v151 (`2026-12-22-shiftpay-v151`) — **Claude Pro** — Öğle vardiyası hızlı çıkış saatleri 22:00 / 23:00 / 00:00 (`QT.late.end`); varsayılan 14:30–00:00 ve kayıtlı vardiyalar aynı

## v150 (`2026-12-22-shiftpay-v150`) — **Claude Pro** — Resmî tatil haftası notu + bordrodan bayram ödemesi algılama ("Fark nereden geliyor?")
- Ayrıntı: `AI-CONTEXT.md` v150. Gerçek bayram bordrosu henüz görülmedi (8 ve 15 Ocak 2027'de beklenen): satır adı farklıysa `slipHolLines` kalıbını genişlet.

## v149 (`2026-12-21-shiftpay-v149`) — **Claude Pro** — Birikimden fazla düşme, tarihsiz tek seferlik kalem, ayrı bayram bordrosu ve eşitlemede çift eklenen ek bordro düzeltildi
- Ayrıntı: `AI-CONTEXT.md` v149.

## v148 (`2026-12-21-shiftpay-v148`) — **Antigravity** — Modern sonuç-öncelikli `Birikimim & Hedefim` tasarımı (tek bakışta KPI panosu, penceresiz `+€50/+€100/+€200/+€500` hızlı ekle/düş, `totalCash=0` çift halka/metin düzeltmesi) ve tüm sekmelerdeki etkileşim düzeltmeleri (`renderBreak` `slipFacts`, `renderGoal` özel mola, `#ov` otomatik `Planlı`, `#calDet` tıklanabilir vardiya düzenleme, `#ovPbAuth` klavye/geçmiş hafta koruması)
- Ayrıntı: `AI-CONTEXT.md` v148.

## v147 (`2026-12-21-shiftpay-v147`) — **Antigravity** — Kodsuz yeni Yedekleme kartı (birleştirerek geri yükleme dahil), Akıllı Bordro Fark & Ofis Uyarı teşhisi (`slipDiagnose`), Yıl Toplamları Zorgtoeslag sınırı (bordroya göre vs tahmine göre) ve gizli şifreli Planbition penceresi (`#ovPbAuth`)
- Ayrıntı: `AI-CONTEXT.md` v147.

## v146 (`2026-12-21-shiftpay-v146`) — **Claude Pro** — Güncelleme notları kategorili (`[new]`/`[calc]`/`[ui]`/`[fix]` → başlıklar); 2.7/2.8 kısa maddeler; CLAUDE.md §3.6 kuralı
- **Antigravity için:** yeni REL maddelerini bu etiketlerle ve tek kısa cümleyle yaz.

## v145 (`2026-12-20-shiftpay-v145`) — **Claude Pro** — Duyuru tekrarı (Bir kez / Her gün / Her hafta; `annDue`, worker `rep`) + REL 2.7/2.8 sade metin
- Ayrıntı: `AI-CONTEXT.md` v145.

## v144 (`2026-12-20-shiftpay-v144`) — **Antigravity** — `claude.ai` Uzak MCP Sunucusu (`server/shiftpay-mcp-worker.js` v3.0.0) güncellendi: MCP sistem `instructions` içine 7 boyutlu çapraz denetim protokolü gömüldü, `github_edit_and_push` aracına zorunlu 5-boyutlu `audit_checklist` + 7-dosya sürüm/I18N/ID ön-engeli + push sonrası otomatik `adversarial_audit.js` CI bekleme ve `[FAIL]` hata logu okuyucu eklendi
- Ayrıntı: `AI-CONTEXT.md` v144.

## v143 (`2026-12-19-shiftpay-v143`) — **Antigravity** — `v142` kalan açıklar (Cuma–Pazar birikim maaş günü, tüm PDF bordrolarda `x.rate` korunması), `"5 gün sonra sonra"` / `"Bugün sonra"` / `"1 wks"` metin hataları, Resmî tatil kartı (`holNo` Planbition koruması + `31 Aralık` çelişkisi + İngilizce çeviri), `2026 → 2027` yıl geçişi (`ytdByYear` izolasyonu + `2026/2027` yıl seçici + ödeme yılı mutabakatı) düzeltildi; CI'a her push'ta 4.680+ gerçek çalışma zamanı testi koşturan **`automation/adversarial_audit.js`** ve `CLAUDE.md §0` mühendislik disiplini eklendi
- **Claude Pro / Opus için önemli not:** Bundan böyle her push'ta GitHub Actions `node automation/adversarial_audit.js` çalıştırır (7 boyutta 4.680+ test: maaş motoru, geçmiş bordro farklarının `0,00€` değişmemesi, Pzt–Paz & yılbaşı zaman yolculuğu, tüm kartların TR+EN DOM çıktısında tekrarlı kelime / `NaN` / çevrilmemiş Türkçe kelime kontrolü). Lütfen her görevde `CLAUDE.md §0` kurallarını uygula ve push sonrası `github_ci_status` yeşil dönmeden "tamam" deme. Ayrıntı: `AI-CONTEXT.md` v143.

## v142 (`2026-12-19-shiftpay-v142`) — **Claude Pro** — Antigravity'nin 5 bulgusu düzeltildi (slipFacts ücret kilidi, birikim geçmiş perşembeler, birikim uyarısı, ücret kartı, iki günlük fark metni)
- Ayrıntı: `AI-CONTEXT.md` v142.

## v141 (`2026-12-16-shiftpay-v141`) — **Claude Pro** — Vergi yıla göre: 2027'de ödenen haftalara resmi 2027−2026 vergi farkı (`taxNormal` + `S.taxYear`)
- Ayrıntı: `AI-CONTEXT.md` v141.

## v140 (`2026-12-16-shiftpay-v140`) — **Claude Pro** — 4 Ocak'tan itibaren yeni yıl saat ücreti kartı (`#rateAsk`) + elle kilitli ücrette bordro farklıysa soru
- Ayrıntı: `AI-CONTEXT.md` v140.

## v139 (`2026-12-16-shiftpay-v139`) — **Claude Pro** — "Fark nereden geliyor?" hangi günün farklı sayıldığını tahmin ediyor (`gapDayGuess`)
- Ayrıntı: `AI-CONTEXT.md` v139.

## v138 (`2026-12-16-shiftpay-v138`) — **Claude Pro** — "Fark nereden geliyor?" + tutarlar yeşil, − tutarlar kırmızı

## v137 (`2026-12-16-shiftpay-v137`) — **Claude Pro** — "Fark nereden geliyor?" saat farkı %100/%150/%185 dilimlerine bölündü (`gapWhy` `hBands`/`hOther`; toplam fark değişmedi)
- Ayrıntı: `AI-CONTEXT.md` v137.

## v136 (`2026-12-14-shiftpay-v136`) — **Claude Pro** — Birikim hedef tarihi maaş günlerine (perşembe) ve `savedAt`e bağlandı; incl'de yalnız tek seferlik kalemler; tarihsiz tek seferlik kalem bitiyor

## v135 (`2026-12-13-shiftpay-v135`) — **Claude Pro** — "Geçen haftanın planını kopyala" düğmesi ve işleyicisi kaldırıldı

## v134 (`2026-12-13-shiftpay-v134`) — **Claude Pro** — Hesabına Yatacak: Yapılan yeşil / Planlı dahil mor-mavi, tutar rengi ve altında mod rozeti

## v133 (`2026-12-13-shiftpay-v133`) — **Claude Pro** — Sade görünüm denemesi kaldırıldı (index.html = v131 + sürüm)

## v132 (`2026-12-13-shiftpay-v132`) — **Claude Pro** — Sade görünüm denemesi (`?sade=1` ile açılır, `?sade=0` kapatır; varsayılan değişmedi)
- Ayrıntı: `AI-CONTEXT.md` v132.

## v131 (`2026-12-11-shiftpay-v131`) — **Claude Pro** — Önek olmadan gelen netteki kira satırı ("ET-uitruil huisvesting") okunuyor; kaydedilmiş bordrolar açılışta kesin eşleşmeyle düzeliyor (`healSlipHousing`)
- Ayrıntı: `AI-CONTEXT.md` v131.

## v130 (`2026-12-10-shiftpay-v130`) — **Claude Pro** — Birikimim'de (ve sayfadaki diğer kutularda) yazarken klavyenin her tuşta kapanması düzeltildi
- Ayrıntı: `AI-CONTEXT.md` v130.

## v129 (`2026-12-10-shiftpay-v129`) — **Claude Pro** — Haftalık Plan'dan "+ Tatil" seçeneği kaldırıldı; tatil ücreti/parası/bakiyesi hesapları ve eski tatil kayıtları aynen korunuyor
- Ayrıntı: `AI-CONTEXT.md` v129.

## v128 (`2026-12-10-shiftpay-v128`) — **Antigravity** — iPhone Alt Sekme Çubuğu Yüksekliği & Kaydırmalı Sekme Geçişi Düzeltmesi (`r:mxhhlbec2mkk0p`)
- `viewport-fit=cover` kaldırılarak iPhone PWA'da alt sekme çubuğunun `34px` yukarı kayması giderildi (`16px` input kuralı korunduğu için `390px` tam genişlik ve sıfır otomatik yakınlaşma devam ediyor).
- `.app` üzerindeki `overflow-x: clip` kaldırıldı (WebKit `position: fixed` çakışması) ve `maasSub` sekme geçişinde `TAB_SCROLL` sınırlandırması (`maxY`) + `BAR.closedAt` / `BAR.y` senkronu eklenerek aşağı kaydırıp sekme değiştirince oluşan takılma/kaybolma hatası çözüldü. Ayrıntı: `AI-CONTEXT.md` v128.

## v127 (`2026-12-10-shiftpay-v127`) — **Antigravity** — KV Gelen Kutusundaki 6 Geri Bildirimin Tamamı Çözüldü
- Okan'ın Sorun Bildir üzerinden gönderdiği 6 geri bildirimin tamamı (1: bugün henüz başlamamış vardiyanın erken "Tamamlandı" görünmesi → `isUpcoming`; 2-3-5: iOS Safari'de 15px/14px form alanları yüzünden otomatik yakınlaşma ve ekranın sağa-sola kayması → `16px` + `overflow-x: clip` + `maximum-scale=1` + `resetHorizScroll`; 4: "Burayı oku" 2. maddesinin farklı bordro/hesaplama sistemlerine uyum ve akıllı hedefleme olarak düzenlenmesi; 6: Takvimde `İzinli` günlerin renksiz kalması → `k-vac` / `k-can`) düzeltildi ve arşivlendi. Çekirdek maaş motoruna dokunulmadı. Ayrıntı: `AI-CONTEXT.md` v127.

## v126 (`2026-12-10-shiftpay-v126`) — **Antigravity** — "Burayı oku" / "Read this" Rehberi Güncellendi (Sade, Doğal TR & EN)
- Selamlama kartındaki "Burayı oku" bölümü (`USE_TIPS_SHARED`, `HELLO_PRIVACY_LOCAL`, `FB_NOTE_SHARED`) yapay zeka kokan ifadelerden ve kafa karıştırıcı ayar/formül detaylarından arındırılarak son yeniliklerle (45 saat fazla mesai, bordrodan otomatik öğrenme, fark açıklaması, takvim/birikim, çevrimdışı kullanım, otomatik karartmalı sorun bildirimi) hem Türkçe hem İngilizce baştan yazıldı; İngilizce moddaki `"Kapat"` düğme hatası düzeltildi. Ayrıntı: `AI-CONTEXT.md` v126.

## v125 (`2026-12-10-shiftpay-v125`) — **Antigravity** — v124 Denetim Bulgularının Tamamı Çözüldü + `CLAUDE.md` §4 Kalite & Kenar Durumu Kılavuzu Eklendi
- Okan'ın onayıyla aşağıdaki 4 denetim başlığının tamamı (`calcPay`, `taxNormal`, `sumEntries`, `weekResult`, `autoFromSlips`, `calibFit`, `otLearn` çekirdek motoruna hiç dokunulmadan, 200/200 senaryoda sıfır regresyonla) düzeltildi ve yayınlandı. Ayrıntı: `AI-CONTEXT.md` v125.
- **Claude Pro için kalıcı ders notu:** Okan'ın isteğiyle `CLAUDE.md` içine **§4. Yayından Önce Zorunlu Çapraz Etki & Kenar Durumu Denetimi (`v125` Dersleri)** bölümü eklendi. Yeni bir özellik/düzeltme yaparken tek bir fonksiyonu yamayıp geçmeden önce `CLAUDE.md` §4'teki 5 maddeyi (kardeş fonksiyon taraması, `off/cancel` gizli vardiyaları, `manual` `h100/h150/h185` alanları, `done/fixed/all` eşleşmesi, çift vardiya, `parkOf`/`wkHomeDeduct` cebiri, unvansız/bölünmüş isim karartma ve `--relearn` testi) mutlaka kontrol et.

## 🔍 v124 Bağımsız Denetim Notu (`2026-12-10`) — **Antigravity** (✅ v125'te tamamı çözüldü)

> **Not:** Okan'ın isteği üzerine `v93`–`v124` arasındaki tüm yenilikler kod, matematik, gizlilik ve altyapı açısından baştan sona incelendi. **Uygulama kodunda (`index.html`, `sw.js`, `server/*`, `version.json`) hiçbir değişiklik yapılmadı.** Claude Pro'nun doğrudan görüp değerlendirebilmesi için tespit edilen gerçek hatalar ve kenar durumları öncelik sırasıyla aşağıdadır:

### 1. 🎯 Haftalık Hedef & 45 Saat Fazla Mesai (`otWeekH`) Hesaplama Tutarsızlıkları (`index.html`)
- **`netWithExtra` ve `hoursToGoal` `S.otWeekH` (45 saat üstü `%185`) kuralını uygulamıyor (`index.html` satır 1962–1970; çağrıldığı yerler: `renderHero` satır 3433 `"~X:XX saat daha"` ve `renderGoal` satır 3901–3902 `"Hedefe X saat (%100) kaldı"` + `plus1`):**
  Haftalık toplam 45 saate yakınken veya 45 saati aşacakken ek saatlerin tamamını `%100` (`norm`) üzerinden hesaplıyor. Örn. 44,5 saat çalışılmış bir haftada +4 saat eklendiğinde gerçek motor (`weekCalc`, 3,5 saati `%185` sayarak) **€526,30** net verirken `netWithExtra` **€481,30** veriyor (**€45,00 / ~3+ saat sapma**).
- **`renderGoal` içindeki `!reached` ek saat hesabı (`nx(x2)`) da `otWeekH`'yi atlıyor (`index.html` satır 4027):**
  `nx(x2)`, `netH(hmap)` yerine ham `cA = compsOf(hmap)` kullanıp `x2`'yi doğrudan `norm`'a ekliyor. `finalNet = netH(hmap)` 45 saati geçip `%185` almışsa `nx(0) < finalNet` çıkıyor ve *"Hedefe ulaşmak için ayrıca yaklaşık X saat %100 gerekir"* hesabını yanlış çıkarıyor.
- **`v124` bugünkü bitmemiş (planlı olmayan) vardiya düzeltmesi `planMode === false` iken çalışmıyor (`index.html` satır 3891, 3900, 3914, 3922–3929):**
  `if (planMode){ cur = weekResult(view.week, 'fixed'); ... }` yalnızca haftada ileri tarihli `planlı` vardiya varsa devreye giriyor. Haftanın kalanında planlı vardiya yoksa (`planMode === false`) ve üst mod `"Yapılan"` (`mode === 'done'`) seçiliyse, bugün girilmiş ve şu an devam eden (`planned: false`, henüz bitmemiş) vardiya:
  1. `t` toplamına sayılmıyor (`'done'` modu `hasEnded(e)` beklediği için),
  2. Satır 3914'te (`free`) `!isPlanned(e)` nedeniyle dolu gün sayılıp atlanırken, satır 3929'da (`freeDays`) `wEnts` (`'done'`) içinde bulunmadığı için **boş günmüş gibi tekrar vardiya öneriliyor** (`free` ile `freeDays.length` çelişiyor).
- **Aynı güne girilmiş çift planlı vardiyada 2. vardiya `renderGoal`'da düşüyor (`index.html` satır 3896):**
  `!plannedMap[e.date]` gün başına tek vardiya sakladığı için aynı gün iki planlı vardiya varsa Hero `"Planlı dahil"` ikisini de sayarken `renderGoal` ikincisini yok sayıyor.

### 2. 📤 Sorun Bildir — "Gönderilecekler" Önizlemesi & Hesap Paketi (`repDayCards` / `repCalcPack`) Hataları (`index.html`)
- **`repDayCards(ws)` `İzinli` / `İptal` günlerde gizlenen vardiyaları hem çiziyor hem `Toplam saat`'e ekliyor (`index.html` satır 7337–7348):**
  `v84`'ten beri `toggleOff` / `toggleCancel` o gündeki vardiyayı silmeyip gizli tutuyor. `weekEntries` bu günleri (`offD`) dışlarken `repDayCards` dışlamadığı için önizlemede aynı günde hem `🌙 İzinli` hem gizli vardiya görünüyor ve `totH` şişiyor; yanındaki `Tahmini hesaba yatan` tutarıyla çelişiyor (`repCalcPack` satır 7264–7275'te de gizli olduğu belirtilmeden listeleniyor).
- **`repDayCards(ws)` `Toplam saat` (`totH`) ile `Tahmini hesaba yatan` arasında `Planlı` vardiya uyumsuzluğu (`index.html` satır 7342 vs 7351):**
  Satır 7342 gelecekteki `planlı` vardiyaları da `totH` içine topluyor; satır 7351 ise `weekResult(ws, 'done')` ile sadece bitmiş vardiyaların net tahminini gösteriyor (hafta ortasında `Toplam 40:00 sa` yanında 24 saatin tahmini yazıyor).
- **`repCalcPack(ws)` park ödeneğini (`parkOf(p)`) farktan düşmüyor (`index.html` satır 7287):**
  `renderHero` (satır 3480), `gapWhy` (satır 3159), `repDayCards` (satır 7353) ve `calc_replay.py` (satır 42) farktan `parkOf(p)` çıkarırken `repCalcPack` satır 7287'de `- parkOf(p)` eksik; park ödeneği olan haftalarda metin paketindeki `"bordro − tahmin (hesaba yatan)"` park tutarı kadar sapıyor.
- **`repCalcPack(ws)` elle girilen saatleri (`type === 'manual'`) pakete yazmıyor (`index.html` satır 7273):**
  Elle kayıtlar saatleri `h100`, `h150`, `h185` alanlarında tutuyor (`readSheet` satır 5536); satır 7273 ise `['norm', 'irr', 'over', 'driverDays']` aradığı için `manual` kayıtlarda saatler pakette boş görünüyor.

### 3. 🔒 Gizlilik — PDF & Fotoğraf Otomatik Karartma (`piiFind` / `repPdfAdd` / `piiScan`) Kenar Durumları (`index.html`)
- **Unvansız (`De heer / Dhr. / Mevr. / Naam:` olmayan) ad-soyad satırı adres bloğunun üstünde açık kalabiliyor (`index.html` satır 7104–7115, 7215–7221, 7240–7241):**
  Kullanıcı Ayarlar'daki `myName` alanına yalnızca ilk adını yazdıysa (örn. `"Okan"` → `nm.length === 1`) veya boş bıraktıysa ve başka bir ajansın bordrosunda adresin üstünde unvansız doğrudan `Ad Soyad` yazıyorsa, sokak ve posta kodu (`addr`) karartılırken üstündeki unvansız `Ad Soyad` satırı karartılmıyor. `addr` bulunan satırın aynı sütundaki 1–2 satır **üstü** de (tutar satırı değilse) karartılırsa bu açık kapanır.
- **Ad ve soyad iki ayrı satıra bölünmüşse `missed` tetiklenip dosyayı reddedebiliyor (`index.html` satır 7117–7118, 7224, 7240–7241):**
  `myName` içinde en az iki kelime varken PDF/OCR'da ad ve soyad alt alta iki ayrı satıra düşerse, tam metinde (`all`) `'name'` bulunup tekil hiçbir satırda bulunamadığı için `missed = ['name']` ile PDF/fotoğraf eklenmiyor.

### 4. ⚙️ Altyapı — Service Worker, Bildirim Sunucusu & Regresyon Aracı (`sw.js`, `server/bildirim-worker.js`, `automation/calc_replay.py`)
- **`sw.js` çevrimdışı yakalamada tüm isteklere `./index.html` döndürüyor (`sw.js` satır 13):**
  `.then(m => m || caches.match('./index.html'))` yalnızca `e.request.mode === 'navigate'` olduğunda HTML döndürmeli. Aksi halde çevrimdışıyken önbellekte olmayan `lib/ocr/tesseract.min.js` istendiğinde HTTP 200 ile HTML dönüyor ve `window.onerror` (`Unexpected token '<'`) hata kaydını (`ERR_RECENT`) kirletiyor.
- **`server/bildirim-worker.js` `/api/report` tek `own:sub` tutuyor ve `404/410` temizliği yapmıyor (`server/bildirim-worker.js` satır 374–386):**
  Sahibin birden fazla cihazında bildirim açıksa yalnızca son eşitlenen tek cihaza push gidiyor; ayrıca o abonelik `404/410` döndürürse `scan()`'in aksine silinmiyor ve diğer `u.own === 1` cihazlara düşmüyor.
- **`automation/calc_replay.py` öğrenilen ayarları yeniden hesaplamadan donmuş `settings` ile çalışıyor (`automation/calc_replay.py` satır 40–43, 63):**
  `calcj` içindeki `settings`, bildirim anındaki `calib`, `lineModel`, `otWeekH` değerlerini hazır taşıyor. `autoFromSlips` / `calibFit` / `otLearn` / `buildLineModel` değişikliklerini test edebilmek için `calc_replay.py` içine `autoFromSlips()` çalıştıran bir mod (veya `--relearn` seçeneği) eklenmeli.

---

## v124 (`2026-12-10-shiftpay-v124`) — **Claude Pro** — Haftalık Hedef, bugünkü bitmemiş (planlı olmayan) vardiyayı da sayıyor; 45 saat eşiği hedef önerisinde de uygulanıyor
- Ayrıntı: `AI-CONTEXT.md` v124.

## v123 (`2026-12-09-shiftpay-v123`) — **Claude Pro** — Gün başlığında "Şu an çalışıyor" varken saat toplamı alta kaymıyor
- Ayrıntı: `AI-CONTEXT.md` v123.

## v122 (`2026-12-09-shiftpay-v122`) — **Claude Pro** — Sorun bildire bordro PDF'i (dosya gönderilmez; sayfalar resme çevrilip kişisel satırlar karartılır)
- Ayrıntı: `AI-CONTEXT.md` v122.

## v121 (`2026-12-09-shiftpay-v121`) — **Claude Pro** — Parça 2: fotoğrafta kişisel satırları otomatik karartma, 6 görsel/uzun ekran görüntüsü, bölüm adı gönderilmez, okunur hafta listesi; sahibe doğrudan gelen kutusu; alt sekme kaybolma düzeltmesi; Yenilikler 2.2
- Ayrıntı: `AI-CONTEXT.md` v121.

## v120 (`2026-12-09-shiftpay-v120`) — **Claude Pro** — Haftada 45 saati aşan saatler %185 fazla mesai (`otWeekH`, bordrodan öğrenilir) + Yenilikler 2.1
- Ayrıntı: `AI-CONTEXT.md` v120.

## v119 (`2026-12-09-shiftpay-v119`) — **Claude Pro** — Önizlemeye "Hesap ayarların" kartı ve çipleri
- Ayrıntı: `AI-CONTEXT.md` v119. Bordrosuz haftadaki eksi özet bilerek böyle (dokunma). **Parça 2** (fotoğrafta özel satırları karartma, 6 görüntü, `tag` bölüm bilgisini göndermeme) yalnızca kullanıcı isteyince.

## v118 (`2026-12-09-shiftpay-v118`) — **Claude Pro** — Sorun bildir "Gönderilecekler" gün gün sade kartlar (ham veri kapalı bölümde)
- Ayrıntı ve **sıradaki iş** (fotoğrafta özel satırları otomatik karartma + 6 görüntü): `AI-CONTEXT.md` v118.

## v117 (`2026-12-09-shiftpay-v117`) — **Claude Pro** — Bildirimler 7 gün + arşiv sekmesi, fotoğraf büyütme, fotoğrafta kişisel bilgi taraması (cihazda OCR, `lib/ocr/`)
- Ayrıntı: `AI-CONTEXT.md` v117.

## v116 (`2026-12-09-shiftpay-v116`) — **Claude Pro** — Hesaplama bildirimine kişinin ayar/bordro paketi (sahibe gizli) + `automation/calc_replay.py` regresyon aracı
- Ayrıntı: `AI-CONTEXT.md` v116. Kural: kişinin rakamları sohbete/repoya yazılmaz; düzeltmeden önce tüm paketlerle eski/yeni karşılaştır.

## v115 (`2026-12-09-shiftpay-v115`) — **Claude Pro** — Hesaplama sorunu bildirimi (haftanın rakamları + gönderilecekler önizlemesi + Bordro kontrolü kısayolu); kaydırarak/arka plana dokunarak kapanma kaldırıldı
- Ayrıntı: `AI-CONTEXT.md` v115.

## v114 (`2026-12-09-shiftpay-v114`) — **Claude Pro** — Sorun bildirine fotoğraf/ekran görüntüsü (en çok 3, cihazda küçültülür)
- Ayrıntı: `AI-CONTEXT.md` v114.

## v113 (`2026-12-09-shiftpay-v113`) — **Claude Pro** — Pencereler kaydırarak kapanır + sıralı açılış (sihirbazla çakışmaz) + bildirimden gelen kutusu kesin açılır
- Ayrıntı: `AI-CONTEXT.md` v113.

## v112 (`2026-12-09-shiftpay-v112`) — **Claude Pro** — Herkese duyuru (sahip yazar, herkes açılışta bir kez görür)
- Ayrıntı: `AI-CONTEXT.md` v112.

## v111 (`2026-12-09-shiftpay-v111`) — **Claude Pro** — Sahibe açılışta "yeni geri bildirim" penceresi + çözülmemiş sayı rozeti
- Ayrıntı: `AI-CONTEXT.md` v111.

## v110 (`2026-12-09-shiftpay-v110`) — **Claude Pro** — Güncelleme notları (Yenilikler, sürüm 2.0) + Sorun bildir (sahip kutusu + push)
- Ayrıntı: `AI-CONTEXT.md` v110. Her kullanıcıya görünen güncellemede `REL` dizisine not eklemeyi unutma.

## v109 (`2026-12-09-shiftpay-v109`) — **Claude Pro** — Yeni uygulama ikonu (şimşek logo, maskable + badge)
- Ayrıntı: `AI-CONTEXT.md` v109.

## v108 (`2026-12-06-shiftpay-v108`) — **Claude Pro** — Ek ödeme/gider düzeltmesi en az 3 bordroyla (2 bordroda tahmin şişiyordu)
- Ayrıntı: `AI-CONTEXT.md` v108.

## v107 (`2026-12-06-shiftpay-v107`) — **Claude Pro** — Vardiya bildirimi 15 dk'lık kontrolle ~1 saat önce, süre doğru yazılıyor
- Ayrıntı: `AI-CONTEXT.md` v107.

## v106 (`2026-12-05-shiftpay-v106`) — **Claude Pro** — Vardiya bitince "Yapılan"a yansır; uygulama her açılışta "Yapılan" ile başlar
- Ayrıntı: `AI-CONTEXT.md` v106.

## v105 (`2026-12-05-shiftpay-v105`) — **Claude Pro** — "Araç kullanmıyorum" diyenin vardiyaları artık araçlı gelmiyor
- Ayrıntı: `AI-CONTEXT.md` v105.

## v104 (`2026-12-04-shiftpay-v104`) — **Claude Pro** — Ek bordro (yıl sonu primi vb.) farktan ayrı; bordro kontrolü yine yeşil
- Ayrıntı: `AI-CONTEXT.md` v104.

## v103 (`2026-12-04-shiftpay-v103`) — **Claude Pro** — "Vergoedingen onbelast WKR" araç eki olarak sayılıyor (çift sayım −€25 giderildi)
- Ayrıntı: `AI-CONTEXT.md` v103.

## v102 (`2026-12-04-shiftpay-v102`) — **Claude Pro** — Araç eki düzeltme/mahsup içinde gelse de sayılıyor (hf 48 −€24,76 → +€0,24)
- Ayrıntı: `AI-CONTEXT.md` v102.

## v101 (`2026-12-04-shiftpay-v101`) — **Claude Pro** — Okunamayan araç eki düzeltildi (hf 48 −€24,76 → ~0)
- Ayrıntı: `AI-CONTEXT.md` v101.

## v100 (`2026-12-04-shiftpay-v100`) — **Claude Pro** — Bordro kontrolü yine ≤€1: öğrenilen düzeltme eski haftalara eklenmiyor + kalem kalem fark nedeni
- Ayrıntı: `AI-CONTEXT.md` v100.

## v99 (`2026-12-04-shiftpay-v99`) — **Claude Pro** — Farkın nedeni gösteriliyor (saat farkı / ek bordro önce→sonra / mahsup / kalan)
- Gerçek bordrolarla test edildi; ayrıntı `AI-CONTEXT.md` v99.

## v98 (`2026-12-04-shiftpay-v98`) — **Claude Pro** — Yeni bordro eski haftaların farkını artık kaydırmıyor
- Geçmiş bordrolu haftalarda kesinti/ek satırlar da o haftanın bordrosundan (`slipFacts` `modelLines`); öğrenme ölçümü buna göre ayrıldı, `learnV` 3. Ayrıntı: `AI-CONTEXT.md` v98.

## v97 (`2026-12-04-shiftpay-v97`) — **Claude Pro** — Alt kategori sekmesi belirgin (opak zemin, bulanıklık, kenar, alt geçiş)
- Kaydırırken yazıların çubukla iç içe görünmesi giderildi; açık ve koyu temada test edildi. Ayrıntı: `AI-CONTEXT.md` v97.

## v96 (`2026-12-04-shiftpay-v96`) — **Claude Pro** — Haftalık hedef değişince alt kategori sekmesi kayboluyordu
- Odaktaki kutu yeniden çizimle silinince (iOS'ta `focusout` yok) alt sekme gizli kalıyordu; bekçi + `barCheck()` ile düzeltildi. Ayrıntı: `AI-CONTEXT.md` v96.

## v95 (`2026-12-03-shiftpay-v95`) — **Claude Pro** — "Zarar verme" kuralı (öğrenme tahmini bozamaz) + A–Z hata/çeviri taraması
- Geçmiş bordrolu haftalar o haftanın kendi bordro oranlarıyla hesaplanır (`slipFacts`); öğrenilen satır örüntüleri ve ek ödeme/gider düzeltmesi yalnız son bordrolardaki farkı küçültüyorsa kullanılır (`learnGuarded`, `fairScore`). Tek tuhaf bordro (ör. €22,50 araç eki) artık ayarı bozmuyor; v94'te bozulmuş ayarlar açılışta kendiliğinden düzelir (`learnV` 2).
- A–Z tarama: statik analiz temiz, EN sızıntıları ve yüzde yazımı düzeltildi, kullanıcı adları çevrilmiyor (`translate="no"`), worker sahip aboneliği seçimi düzeltildi. Ayrıntı: `AI-CONTEXT.md` v95.
- Not: v89 önizlemesindeki alt menü/"+"/Gece Moru değişikliği hâlâ kullanıcı onayı bekliyor, yayına alınmadı.

## v88 ek (CI) — **Claude Pro** — Ekran görüntüsü sekmeleri düzeltildi
- Uygulama kodu tek IIFE içinde olduğundan CI'daki `setMaasSub`/`wzClose`/`setTheme`/`state` çağrıları dışarıdan çalışmıyordu; 30 görüntünün hepsi aynı ilk ekranı + açılış sihirbazını çekiyordu ve demo verisi yanlış şemayla (`state.userGoal`, `target`) yazılıyordu.
- Düzeltme: sihirbaz `Page.addScriptToEvaluateOnNewDocument` ile yüklemeden önce ertelenir (`-wzlater`, `-wzlater-ts`); sekmeler `[data-act=maasSub]` / `[data-act=settings]` düğmelerine tıklanarak açılır (`SHOT_TAB_JS`); demo doğru şemayla (`settings.userGoal`, `targetAmt`, `items[].kind/amt/freq`) `localStorage`'a yazılıp `Page.reload` edilir. Tema `auto` olduğu için `prefers-color-scheme` emülasyonu yeterli.
- Not: `robots.txt` canlıda doğru servis ediliyor (CI doğruladı); Claude `web_fetch` aracı pages.dev'i hâlâ reddediyor (araç/Cloudflare bot tarafı), canlı kontrol için `live_site_visual_check` kullanılır.

## v94 (`2026-12-03-shiftpay-v94`) — **Claude Pro** — Akıllı Bordro Tahmini (satır örüntüleri, çarpanlar, saate bağlı fark) + Birikim Hata Denetimi
- Her bordro satırı için her hafta / 4 haftada bir / ayda bir / tek seferlik ayrımı; gece-Pazar çarpanları; saate bağlı kalan fark (kanıtlanırsa). Ayarlar kutusunda örüntüler ve tahmin isabeti.
- Birikim: "3.750" artık 3,75 değil 3750; geçmiş tek seferlik kalem tekrar düşülmüyor; haftalık 0 → €5; etiket/not düzeltmeleri. Tüm regresyon testleri geçti.

## v93 (`2026-12-03-shiftpay-v93`) — **Claude Pro** — Bordrodan Kişiye Özel Öğrenme (ADV, oranlar, araç eki, ek ödeme/gider farkı)
- Her kullanıcının kendi bordrolarından ADV zammı, tatil parası/emeklilik/prim oranları ve günlük araç eki öğrenilir; kalan tutarlı fark "Ek ödemeler / Ek giderler (bordrolarından öğrenildi)" satırı olarak sonraki tahminlere eklenir. Elle kilitlenen ayarlar korunur; tutarsız farklarda düzeltme eklenmez.
- Yeni fonksiyonlar: `slipFullKeys`, `slipRates`, `learnFromSlips`, `calibFromSlips`, `learnedBoxHTML`; `calcPay` `calib` alanı (varsayılan 0). Bordro yeniden yüklemeden açılışta bir kez çalışır (`learnV`).
- Not: v89 önizlemesindeki alt menü/"+"/Gece Moru değişikliği hâlâ kullanıcı onayı bekliyor, yayına alınmadı.

## v92 (`2026-12-03-shiftpay-v92`) — **Antigravity** — Fazladan / Ek Bordro Birleştirme (`mergeSlip`) & Kısmi/Düzeltme Bordro Koruması (`autoFromSlips`)
- **Değişen Dosyalar:** `index.html`, `version.json`, `sw.js`, `README.md`, `CLAUDE.md`, `AI-CONTEXT.md`, `AI-HANDOFF.md`
- **Çözülen 2 Sorun:**
  1. `mergeSlip()` artık sadece park (`extraTravel`) değil, araç eki (`driver`) veya başka ek net ödeme içeren `0 saatli` ek bordroları da asıl bordroyu ezmeden (yükleme sırası ve bordro numarasından bağımsız) üstüne ekler; aynı ek bordronun tekrar yüklenmesinde çift sayım yapmaz.
  2. `autoFromSlips()` global sabit ayarları okurken kısmi (`<16 sa`) veya düzeltme/mahsup (`corr`) içeren ek bordroları atlayarak en son normal tam hafta bordrosunu kullanır.

## v91 (`2026-12-02-shiftpay-v91`) — **Antigravity** — Bordro Eklenince Uygulama Tahmini Kayması (`weekResult` `mine` vs `slip.hours`) & `rateFound` Koruması
- **Değişen Dosyalar:** `index.html`, `version.json`, `sw.js`, `README.md`, `CLAUDE.md`, `AI-CONTEXT.md`, `AI-HANDOFF.md`
- **Çözülen 3 Sorun:**
  1. `weekResult()` artık `est` ("Uygulama tahmini") değerini vardiya girilmiş haftalarda `slip.hours` (`noAutoVac: true`) yerine doğrudan kullanıcının girdiği vardiyalardan (`mine`) hesaplar; böylece bordro eklenince tahmin `€425 → €400` gibi sapıtmaz ve Ana Kart ile Bordro Karşılaştırma kartı birebir aynı tahmini gösterir.
  2. `parseSlipPages()` PDF'te saatlik ücret okuyamadığında artık sabit `14,99` ile `state.settings.rate`'i ezmez (`rateFound: false` + `SET().rate` yedeği).
  3. `renderHero()` ve `accuracyInfo()` fark işareti `bordro − tahmin` olarak tüm ekranlarla eşitlendi.

## v90 (`2026-12-02-shiftpay-v90`) — **Antigravity** — Farklı Kurum Bordro Koruması (`drvFromSlip` / `autoFromSlips`) ve Fark İşareti Düzeltmesi
- **Değişen Dosyalar:** `index.html`, `version.json`, `sw.js`, `README.md`, `CLAUDE.md`, `AI-CONTEXT.md`, `AI-HANDOFF.md`
- **Çözülen 3 Sorun:**
  1. **Araç eki silinmesi (`drvFromSlip` & `SLIP_ROWS`):** Farklı ajans bordrolarındaki alternatif başlıklar (`Bestuurdersvergoeding`, `Rijvergoeding`, `Autovergoeding`, `Zorgverzekering` vb.) eklendi; bordroda tanınmayan pozitif net ödeme satırı (`other`) varsa `drvFromSlip()` artık vardiyalardaki `🚗` işaretlerini silip tahmini €25 düşürmüyor.
  2. **Global ayar koruması (`autoFromSlips`):** Tek bir farklı formatlı bordro yüzünden `insurance`/`utilities`/`extraIns` sıfırlanması ve tek seferlik `reis`/yol satırlarının tüm haftalara (`st.custom`) sızması engellendi.
  3. **Ters fark işareti (`importFiles`):** Yükleme özetindeki fark `estBank - realPay` yerine `slipCmpHTML` ile aynı yönde `realPay - estBank` (`bordro − tahmin`) yapıldı.

## v89 (`2026-12-01-shiftpay-v89`) — **Antigravity** — "Şu an çalışıyor" Rozeti, Gece Yarısı (`00:00`) Vardiyaları & Planbition Planlı Durum Düzeltmesi
- **Değişen Dosyalar:** `index.html`, `version.json`, `sw.js`, `README.md`, `CLAUDE.md`, `AI-CONTEXT.md`, `AI-HANDOFF.md`
- **Çözülen 3 Kök Hata:**
  1. **Gece Yarısı (`14:30–00:00`, `15:00–00:00`, `15:00–00:30`) `isLive` & `hasEnded` Hatası:** `en <= s` olduğunda `return false` dönülüyordu; `shiftBounds(e)` ile `en <= s ? en + 1440 : en` eklendi. Artık gece yarısı biten ve geceyi aşan vardiyalarda **"Şu an çalışıyor"** ve **"Çalışıyor"** tam zamanında çıkar, bitişte otomatik **"Tamamlandı"** olur.
  2. **Çalışırken Hâlâ "Planlı" Gözükmesi (`isPlanned`):** `isPlanned(e)` `!hasEnded(e)` yerine `!hasStarted(e)` oldu; vardiya başladığı anda (Planbition'dan gelenler dahil) `.is-planned` solukluğu, kart/takvimdeki `Planlı` rozeti ve düzenleme kutusundaki `Planlı` işareti kalkar, canlı yeşil `.is-live` vurgusu görünür.
  3. **Planbition İçe Aktarma (`pbApplyPending`):** `planned: d >= today` yerine `Date.now() < pbB.s` kullanılıyor; başlamış/bitmiş bugünkü vardiyalar artık `planned: true` almaz. `endedSig` hem başlangıç hem bitiş geçişinde otomatik yeniden çizer.

## v88 (`2026-11-26-shiftpay-v88`) — **Antigravity** — Claude Görsel (`dark`/`light` + Tüm Sekmeler), KV (`401` Fix) ve `robots.txt` Tam Erişim Düzeltmesi
- **Değişen Dosyalar:** `server/shiftpay-mcp-worker.js`, `.github/workflows/deploy-cloudflare.yml`, `robots.txt`, `_headers`, `index.html`, `version.json`, `sw.js`, `README.md`, `CLAUDE.md`, `AI-CONTEXT.md`, `AI-HANDOFF.md`
- **Çözülen 4 Kök Sorun:**
  1. **KV `401 Authentication error` Kalıcı Olarak Çözüldü:** `CLOUDFLARE_API_TOKEN` REST KV iznine sahip olmadığı için hem CI ekran görüntüsü yüklemesi hem `cloudflare_manage` (`kv_*`) sessizce `401` alıyordu. `shiftpay-mcp-worker.js` artık doğrudan Worker yerel **`env.KV`** bağlantısını kullanıyor (`kv_list`, `kv_get`, `kv_put`, `kv_delete` + `pages_deployments` + `prod_worker_health`) ve CI da `PUT /mcp/<MCP_PATH_SECRET>/kv-upload/<key>` üzerinden gerçek PNG'leri doğrudan `env.KV` içine yazıyor.
  2. **`live_site_visual_check` Koyu/Açık Tema + Tüm Sekmeler + Gerçek Chrome Yedek Motoru:** Artık `device: "desktop" | "mobile"`, `color_scheme: "dark" | "light"` ve `tab: "wk" | "brk" | "yr" | "cal" | "settings" | "demo_wk" | "demo_yr"` kombinasyonlarının tamamı her yayında gerçek Google Chrome CDP ile çekilip KV'den anında PNG olarak döner; `fresh: true` veya özel URL verildiğinde Google PageSpeed Insights v5 (gerçek Chrome) -> WordPress mShots -> Microlink -> Thum.io sırasıyla çalışır.
  3. **`robots.txt` (`web_fetch` Engeli) Çözüldü:** `_redirects` (`/* /index.html 200`) nedeniyle `/robots.txt` isteğine HTML dönüyordu ve `web_fetch` reddediyordu; kök dizine ve `dist/` içine gerçek `robots.txt` (`User-agent: *\nAllow: /`) eklendi.
  4. **`claude.ai/code` Bulut Ortamı Ağ İzni:** `Default` bulut ortamının ağ erişimi `Sınırlı`'dan **`Tam`** (`Full internet access` + MCP açık) konumuna geçirildi.

## v87 (`2026-11-26-shiftpay-v87`) — **Claude Pro** — Telefon Alt Çubuğu Modernizasyonu
- Kullanıcı onaylı önizlemeye göre: yüzen ince hap çubuk, kaydırınca/yazarken gizlenme, sekme başına kaydırma hafızası, aktif sekmeye tekrar dokununca en üste, titreşim, 📊 ikonu. Masaüstü dokunulmadı.

## v86 (`2026-11-26-shiftpay-v86`) — **Claude Pro** — Birikim: Son Tarihe Göre Ters Hesap
- "Ne zamana kadar?" tarih alanı + `.savg-dl` kartı (gereken haftalık/aylık tutar, mevcut planla erken/geç gün, yetişilemezse en erken tarih, ana birikimle alternatif, tek dokunuşla uygula). TR/EN, haftalık/aylık, borçlu senaryo, geçmiş tarih ve kalıcılık test edildi.
- v85 alt çubukta hata bulunmadı; modernizasyon önerileri kullanıcıya sunuldu, onay bekleniyor (henüz uygulanmadı).

## v85 (`2026-11-26-shiftpay-v85`) — **Antigravity** — Telefonda Instagram Tarzı Sabit Alt Bar + Masaüstü Tasarımı + 7 Gün Erteleme
- **Değişen Dosyalar:** `index.html`, `version.json`, `sw.js`, `README.md`, `CLAUDE.md`, `AI-CONTEXT.md`, `AI-HANDOFF.md`
- **Claude'un `v84` düzeltmeleri %100 korundu** (geri alınabilir İzinli/İptal, `#ov2` `blur()`, gizli vardiya filtresi).
- **Ne Yapıldı:**
  1. **Telefonda (`<= 959px`) Instagram Tarzı Sabit Alt Menü (`#maasSubBar`):** Sekmeler en alta cam efektli sabit bar olarak alındı; kısa isimlerle (`🎯 Plan` · `🧾 Döküm` · `📅 Özet & Birikim`) tek dokunuşla geçiş sağlar, her sekmenin en başında da açıklamalı `#secBanner` başlık kutusu yer alır.
  2. **Bilgisayarda (`>= 960px`) Tasarım Birebir Korundu:** Geniş `Merhaba` kartı, soldaki `❖ MENÜ` ve sağ üstteki `#secBanner` açıklamalı başlık kutusu tam korundu.
  3. **1 Hafta (7 Gün) Erteleme:** `Sonra yaparım ✕` (`wzSnoozed`) ve yedek `Sonra` (`bkSnoozed`) süresi 14 günden **7 güne (1 hafta)** çekildi.

---

## v84 (`2026-11-26-shiftpay-v84`) — **Claude Pro** — v83 Doğrulama + 3 Hata
- v83 kullanıcı gibi test edildi (izinli güne vardiya, Haftayı aç, hafta etiketi seçici, yıl toplamları, ayar onayı).
- Bulunan/düzeltilen: (1) İzinli yapıp geri alınca o günün vardiyası kalıcı siliniyordu; (2) ayarlarda yazarken Esc/arka plan onayı atlayıp değişikliği sessizce kaydediyordu; (3) izinli günlerdeki gizli vardiyalar bildirim planına ve kopyalamaya girmesin diye filtre eklendi.

## v83 (`2026-11-26-shiftpay-v83`) — **Antigravity** — Mantık, Hesap, Ekran Sadeleştirme & Altyapı Düzeltmeleri (Sekme/Kart Düzeni Korundu)
- **Değişen Dosyalar:** `index.html`, `version.json`, `sw.js`, `README.md`, `CLAUDE.md`, `AI-CONTEXT.md`, `AI-HANDOFF.md`, `.github/workflows/deploy-cloudflare.yml` (ve gereksiz `.nojekyll` kaldırıldı).
- **Sekme yeri ve kart sırası (`wk` / `brk` / `yr` ve `LAY_DEF`) kullanıcının isteğiyle %100 korundu**; Claude'un `v82` yuvarlama düzeltmesi de korundu ve eksik kalan `tSugWk` (`ugApplyWk`) 4 ondalığa (`1e4`) tamamlandı.
- **Düzeltilen İşlem & Hesap Hataları:**
  1. **`İzinli`/`İptal` gününe vardiya ekleme (`saveSheet`) & `copyPrevWeek`:** Vardiya, tatil veya elle saat kaydedildiğinde o gündeki `off`/`cancel` kaydı otomatik silinir (`tomb`), böylece eklenen vardiya gizli kalmaz; geçen haftayı kopyalama (`copyPrevWeek`) eski `pbPending`/`pbChanged` ve otomatik `off` kayıtlarını temizler.
  2. **Çok haftalı tatil düzenleme (`openSheet` → `VACW`):** Kayıtlı çok haftalı tatili düzenlemek için açınca mevcut haftalık saatler `VACW`'ye yüklenir; saatlerin sıfırlanması veya boş açılması giderildi.
  3. **`2026 Toplamları` (`renderYear`) & Vardiya Önizleme (`updatePreview`):** Yıllık net kazançtan otopark ve harici aylık ev/sigorta giderleri ayrıldı, özel kirada olanlar için `Kira` kutusu dolduruldu; `updatePreview` seçili günün haftasına göre `SET(ws)` kullanır.
  4. **`Haftayı aç` (`openWeek`/`goWeek`), `Escape` Koruması ve `#wz` Erteleme:** Aylık Özet'ten *Haftayı aç* tıklandığında `Haftalık Plan` sekmesine geçip en üste kaydırır; `Escape` ve `#ov2` arka plan tıklaması `closeSet` değişiklik onayını atlamaz; mevcut verisi olan kullanıcıda sihirbaz *Sonra yaparım* ertelemesi 14 gün `localStorage`'da saklanır.
- **UI/UX & Ekran Ferahlatma (Telefonda ~270px Üst Alan Kazancı):**
  - Mükerrer `#secBanner` gizlendi; `#hello` kompakt şeride indirildi ve yedek uyarısına *Sonra* (14 gün) ertelemesi eklendi; mobilde hafta etiketine (`#weekLabel`) dokunarak hafta seçme açıldı (üst bar 2 satıra indi); `#ov2` Ayarlar çift scrollbar ve mükerrer `✕ Kapat` kaldırıldı, Dil/Tema `Yedek ve Diğerleri` sekmesine alındı; `#qtDept` sarmalama (`flex-wrap`) + `Bulk Circuit` düzeltildi; `.app-footer` tek satır + açılır bilgi yapıldı; `I18N_EN` aylık kira tekrarı düzeltildi.

---

## v82 (`2026-11-26-shiftpay-v82`) — **Claude Pro** — v81 Doğrulama + Aylık Yuvarlama Kayması
- v81 testlerden geçti. Tek bulgu: aylık görünümde girilen net maaş/birikim tutarı yenileyince kuruş kayıyordu (`1.800` → `1.799,98`); `weeklySave` ve `customNetWk` 4 ondalık saklamayla giderildi.

---

## v81 (`2026-11-26-shiftpay-v81`) — **Antigravity** — Claude v80 Üzerine Kalan Mantık, Matematik & UX Düzeltmeleri
- `ugRunTrack` nakit tavanı (`ug.incl = true`), tüyo kartında gerçek `until` bitiş tarihi + net maaş kaynağı + tam euro önerisi, isteğe bağlı manuel net maaş (`#ug_net_ovr` + `↺ Otomatiğe dön`), özel kira haftalık düşümde sahte bordro farkı düzeltmesi, Aylık Özet kısmi ay oranlaması, Takvim `+ Vardiya ekle` kısayolu ve `closeSet` ayar alan adları güncellendi.

---

## v80 (`2026-11-25-shiftpay-v80`) — **Claude Pro** — Birikim Denetimi: Net Maaş Ortalaması, Tüyo Metni, 6 Hata
- Elle girilen bordroda park yazınca maaş 0 sayılıyordu → düzeltildi. Net maaş ortalaması tek seferlik ödemeli haftaları dışlıyor ve hangi haftalardan hesaplandığını yazıyor. Tüyo kartı metni, geçici açık mantığı, boş hedef, EN tarih, `Birikime Ekle` ve EN mobil taşma düzeltildi.

---

## v79 (`2026-11-25-shiftpay-v79`) — **Antigravity** — v68–v78 Genel Denetim & 6 İnce Hata Düzeltmesi
- `#ug_gap_hint` kalan TL karşılığı, `#ug_goal_try` etiketi, `details.savg-how` açılır ok ve durum korunması, `wzNo` şirket aracı sorusu geçişi, dinamik `S.driverDay` ve 4 EN çeviri tamamlandı.

---

## v75–v78 Özeti (**Claude Pro**)
- **v78:** Birikim `ug_incl` ("Gelir ve giderlerimi de hesaba kat") kutusu ve `.savg-tip` öneri kartı.
- **v77:** Birikim ek gelir/gider satırında tutar alanı yeniden çizilme (`UG_KEEP` / `ugCommitKeep`) düzeltmesi.
- **v76:** 3 bordro uyarısı metin iyileştirmesi.
- **v75:** Açılış sihirbazı (`#wz`) ve `ÖNEMLİ!` etiketi.

---

## Önceki Sürümler Arşivi (`v1`–`v74`)
- `v1`–`v74` arası tüm tarihsel sürüm notları Git geçmişinde (`git log -- AI-HANDOFF.md`) ve teknik mimari özeti `AI-CONTEXT.md` içinde korunmaktadır.
