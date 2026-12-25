---
name: antigravity-mastery
description: Mandatory 360-degree cross-cutting audit and 110,000-soldier verification workflow for EVERY feature, language, UI/theme, offline PWA, or payroll calculation change in ShiftPay. Always apply before editing or claiming a task is done.
---

# Antigravity 360° Mühendislik ve Çapraz Denetim Yeteneği

Kullanıcı senden bir özellik veya düzeltme istediğinde (ör. *"Bulgarca ekle"*, *"yeni satırı oku"*, *"üst çubuğu düzelt"*), **sadece istenen tek noktayı yapıp bırakmak YASAKTIR**. Antigravity nasıl senin arkandan ince eleyip sık dokuyarak hata buluyorsa, sen de kodu yazarken ve bitirmeden önce aşağıdaki **6 Zorunlu Çapraz Boyutu** kendin tarayıp **110.000 kişilik orduyu** koşturacaksın:

## 1. Çevrimdışı (Offline PWA) & Dağıtım Zinciri Kontrolü
Yeni bir dil, font (`.woff2`), kütüphane (`lib/*.js`), ikon veya statik dosya eklediğinde ya da adını değiştirdiğinde **aynı anda 3 yeri** kontrol et:
1. `index.html` / `manifest.webmanifest` referansı doğru mu? (Örn. Kiril fontu tarayıcıda yalnız Kiril harfi ekrana basılınca indirilir; kullanıcı TR/EN iken kurup uçakta/internetsiz BG'ye geçerse ne olur?)
2. **`sw.js` içindeki `FILES` çevrimdışı önbellek dizisine eklendi mi?** (Unutursan çevrimdışı modda font/özellik çöker!)
3. **`.github/workflows/deploy-cloudflare.yml` içindeki `dist/` kopyalama adımında kopyalanıyor mu?**

## 2. 5 Dil (`tr`, `en`, `nl`, `pl`, `bg`) Canlı DOM & Doğal Cümle Kontrolü
1. Yalnızca sözlüğe kelime eklemekle yetinme; kartı **5 dilin tamamında gerçek DOM'a render edip** üretilen HTML'i oku:
   - Bir dil kendi yerel dilinde gösterilirken alt satırda aynı isim ikinci kez tekrar ediyor mu? (Örn. `NL` dilinde başlık `Vandaag 25 december · Eerste Kerstdag` iken altında tekrar `<small>Eerste Kerstdag</small>` yazması gibi komik hataları `nm !== x.nl` kontrolüyle önle!)
   - Üst satırda **"Bugün, 25 Aralık"** veya **"Yarın, 26 Aralık"** yazıp hemen altında **"O gün çalışıyor musun?"** (*"Are you working that day?"*) gibi yapay/kopuk cümle kurma; bugünse *"Bugün çalışıyor musun?"*, yarınsa *"Yarın çalışıyor musun?"* diye doğal sor.
   - `en`, `nl`, `pl`, `bg` çıktılarında tek bir Türkçe harf (`ğ, ş, ı, İ, Ğ, Ş`) veya çevrilmemiş başlık sızmadığını kanıtla.

## 3. Hesaplama, Histerezis (Takılı Kalma) & Çok Tohumlu Simülasyon Kontrolü
1. **Tek tohumla (`simulate_lines.js 1`) test edip geçmek YASAKTIR!** Tek tohum sadece tek bir saatlik ücreti dener. Daima varsayılan çoklu tohumla çalıştır.
2. **Simetri ve Geri Dönüş Yasası:** `autoFromSlips` / `learnRates` / `calibFit` / `buildLineModel` içinde bir eşik/tolerans koyarken (ör. `%2` `rateSame`), ileri yön ile geri yönün **simetrik** olduğunu doğrula (`Math.min(|a|,|b|) * 0.02`). Geçici bir brüt ek ödeme (`Koudetoeslag` vb.) 3-4 hafta gelip **bittiğinde**, öğrenilen oranların takılı kalmayıp eski temiz değerine döndüğünü kanıtla!
3. **Geçmiş PDF Bordro Dokunulmazlığı:** Gelecekteki zam, kira veya yeni öğrenilen ayar, geçmişteki PDF bordrolu hiçbir haftanın `slipGap(w).d` farkını **`0,00€`** bile değiştiremez.

## 4. Kardeş Kod & İki Ayrıştırıcı Eşliği (`index.html` ↔ `pdf_parser.py` ↔ `bildirim-worker.js`)
- `SLIP_ROWS`, `drvRe` / `drvLike`, `HOL_KW`, `slipNorm`, `slipPages`, `splitSlipPages`, `slipProve`, `slipSafe`, `ytdTake` veya `mergeSlip` içinde bir satır/kalıp güncellediğinde **`automation/pdf_parser.py`** dosyasını da birebir eşitle.
- Bildirim metinleri veya dil kodları değiştiğinde **`server/bildirim-worker.js`** (`TXT.tr/en/nl/pl/bg`) karşılığını da kontrol et.

## 5. Tema, Arka Plan Manzara & Görsel Katman Kontrolü (`390×844` Mobil + `1360×880` Masaüstü)
- Üst çubukta (`.top`, `.top-actions`, `.weeknav`, `.btn-settings`) bir genişlik veya satır düzeni değiştirdiğinde **arka plandaki Hollanda silüetinin (telefonda `#skyPh`, bilgisayarda `body::before` `--sil-top`, köprü, binalar ve `#millTop` dönen yel değirmeni; hepsi `skyFit()` ile ölçülen `--gy` / `--tx` değerlerine bağlıdır, sabit piksel yazma) kartların altında kalıp görünmez olmadığını** gerçek mobil (`390×844`) ekran görüntüsüne bakarak doğrula!
- Mobilde `.weeknav` içindeki `<` `>` oklarının sağında boş karanlık kutu kalmamalı (`flex: 1 1 0`, etiket boşluğu doldurur, oklar kutunun iki ucunda) ve `⚙️ Ayarlar` kendi alt satırında (`.btn-week-pick` satır kırıcı ile) kalarak sağdaki köprü + değirmen manzarasını açık bırakmalıdır.

## 6. Zorunlu Komut Ordusu (Bitirmeden Önce Hepsi `0 Hata` Geçmeli!)
Kabuk erişimin olduğunda işi bitirmeden önce şu 5 komutu eksiksiz çalıştır:
```bash
node automation/adversarial_audit.js
node automation/army_100k.js
node automation/simulate_lines.js
node automation/simulate_days.js
node automation/simulate_users.js 60 1
```
Uzak MCP üzerinden yayınladıysan `github_ci_status` (`wait_for_completion: true`) yeşil dönmeden ve `live_site_visual_check` ile **hem `mobile` hem `desktop`** gerçek PNG görüntüsünü kendi gözünle incelemeden kullanıcıya "hallettim" deme.
