Kullanım için:https://seyitalikara.github.io/tto-takibi/

# 💡 TTO Takip — Fikri Mülkiyet Dosya Takibi

Teknoloji Transfer Ofisi (TTO) için buluş, faydalı model, endüstriyel tasarım ve marka dosyalarının **hangi aşamada** olduğunu ve **nerede beklediğini** gösteren web uygulaması. JellyFish altyapısı (tek dosya `index.html` + Firebase Realtime Database + parçalı belge saklama) üzerine kuruldu.

- **TTO personeli** tüm dosyaları görür, ekler, aşama değiştirir, süreleri ve belgeleri yönetir.
- **Akademik personel, öğrenciler, idari personel ve harici (üniversite dışı) kişiler** yalnızca **buluşçu olarak yer aldıkları** dosyaları görür ve yeni başvuru yapabilir.
- Bir dosyada 1 ile 6 (veya daha fazla) buluşçu olabilir; bir kişi birden fazla dosyada yer alabilir. Herkes tüm dosyalarını tek hesapta görür.
- Dosya TÜRKPATENT'e iletildiğinde **"TÜRKPATENT Sürecinde"** durumuna geçer ve bekleme süresi, türün ortalama süresiyle karşılaştırılarak gösterilir.

## 🎓 Şu anki ayar: Karabük Üniversitesi açılış sayfası

Site kökü açıldığında kurum seçme ekranı **atlanır** ve Karabük Üniversitesi'nin açılış sayfası (`kurumlar/karabuk/giris.html`) gösterilir. Bu dosya şimdilik geçici bir yer tutucudur; üniversitenin vereceği sayfa geldiğinde **yalnızca bu dosya değiştirilir**, uygulama koduna dokunulmaz. Ayrıntılar ve düğme bağlantıları: **[kurumlar/karabuk/BENIOKU.md](kurumlar/karabuk/BENIOKU.md)**.

Kurum seçme ekranı silinmedi: `kurumlar.js` → `defaultKurum: ''` yapılınca geri gelir (bu ayar açıkken de `index.html?portal=1` ile görülebilir). O ekranda Karabük Üniversitesi'ne tıklayan, yine bu açılış sayfasına gelir.

## 🏛️ Çok kurumlu yapı

Kurum seçme ekranı açıkken (`defaultKurum: ''`) uygulama açılınca **kurum seçme ekranı** gelir: platformdaki üniversiteler logolarıyla (logo yoksa kısaltma rozetiyle) listelenir. Kuruma tıklayınca o kurumun TTO giriş ekranı açılır; giriş ekranında ve menüde kurumun adı ve logosu görünür. Son girilen kurum ekranın üstünde "Devam et" kartıyla çıkar.

- Her kurumun **doğrudan bağlantısı** vardır: `index.html?kurum=karabuk`. Üniversite bu bağlantıyı kendi sitesinde paylaşabilir.
- Her kurum **ayrı bir Firebase projesi** kullanır. Veriler, kullanıcı hesapları ve güvenlik kuralları kurumlar arasında tamamen ayrıdır.
- Kurumlar `kurumlar.js` dosyasında tanımlanır. Yeni üniversite eklemek için uygulama koduna dokunmak gerekmez: **[KURUM_EKLEME.md](KURUM_EKLEME.md)**.

## 🚀 Hemen denemek için: Demo modu

`index.html` dosyasını tarayıcıda açın ve bir kurum seçin. Firebase ayarı girilmemiş kurumlar **Demo** rozetiyle görünür ve örnek verilerle açılır: örnek dosyalar, 5 TTO personeli ve buluşçular hazır gelir. Giriş ekranındaki düğmelerle farklı rollere geçebilirsiniz (tüm şifreler `123456`).
Her kurumun demo verisi ayrıdır ve yalnızca o tarayıcıda tutulur; **Demoyu sıfırla** ile baştan başlar. Aktif bir kurumun demosunu göstermek için adresin sonuna `&demo=1` ekleyin (tanıtım ve satış sunumları için).

## 🧭 Dosya aşamaları

| Durum | Aşamalar |
|---|---|
| **TTO'da İnceleniyor** | Başvuru Alındı → TTO Ön İnceleme → (Buluşçudan Belge Bekleniyor) → Değerlendirme / Hak Talebi Kararı → Başvuru Hazırlığı (Vekil/Tarifname) |
| **TÜRKPATENT Sürecinde** | TÜRKPATENT'e Başvuruldu → Araştırma Raporu Bekleniyor → Bültende Yayın / İtiraz Süresi → İnceleme (Esasa İlişkin) |
| **Sonuçlandı** | Tescil Edildi · Reddedildi · Geri Çekildi · Hak Talep Edilmedi (Buluşçuya Bırakıldı) |

Her tür kendi yolunu izler: patentte araştırma ve inceleme vardır; faydalı modelde inceleme yoktur; tasarım ve markada araştırma raporu yoktur.

### TÜRKPATENT'te bekleme süresi

Ayarlar ekranındaki varsayılan ortalamalar: **Patent 30 ay, Faydalı Model 12 ay, Tasarım 6 ay, Marka 7 ay.**
TÜRKPATENT'in açıkladığı ortalama patent tescil süresi 2023'te 36 ay, 2024'te 30 ay, 2025'in ilk 8 ayında 25 aydır; yani "patent en az iki yıl sürer" beklentisi gerçekçidir. Diğer türlerin değerleri yaklaşıktır. Ayarlar ekranı, sizin dosyalarınızda gerçekleşen ortalama süreyi de gösterir; değerleri ona göre güncelleyebilirsiniz. Ortalama aşılırsa dosya turuncu "ortalama süre aşıldı" uyarısı alır.

### Otomatik hatırlatmalar

- **Hak talebi kararı** (patent ve faydalı model): TTO'ya bildirim tarihi + 4 ay (Ayarlar'dan değişir; SMK m.121 ve üniversitenizin buluş yönergesine göre kontrol edin).
- **Rüçhan / yurt dışı başvuru son günü:** TÜRKPATENT başvurusu + 12 ay (patent, faydalı model), + 6 ay (tasarım, marka).
- Personel her dosyaya elle süre ekleyebilir (inceleme talebi, yıllık ücret, itiraza cevap…). Genel Bakış ekranı önümüzdeki 60 günün sürelerini listeler.

## 📝 Buluş Bildirim Formu ve Word çıktısı

Her dosyanın içinde **dijital Buluş Bildirim Formu** bulunur (dosya ayrıntısı → **Formu doldur**). Form, kurumun kâğıt formuyla aynı bölümlerden oluşur:

- **Dilekçe:** TTO Koordinatörlüğüne ön değerlendirme talebi (metin otomatik oluşur).
- **Yürütücü ve buluşçular:** Ad soyad, T.C. kimlik no, adres, telefon/e-posta, katkı payı.
- **13 soru:** Anahtar kelimeler, uygulama alanı, mevcut tekniğin eksiklikleri, üstünlükler, unsurlar tablosu, araştırmalar, yayınlar, ifşa, sanayiye uygulanabilirlik, ülkeler, geliştirme tarihi, destekler, alternatifler.
- **Çizimler, şekillerin açıklaması, detaylı anlatım.**
- **Fikri Sınai Mülkiyet Hakları Ticarileştirme Ön Raporu.**

**Word olarak indir** düğmesi dilekçe, form ve ön raporu tek tek ya da tek dosyada üretir. Çıktıda her buluşçu ve yürütücü için **ıslak imza alanı**, her sayfanın altında **paraf satırı** ve sayfa numarası vardır. Belgeyi yazdırıp tüm sayfaları paraflayın ve **mavi mürekkepli kalemle** imzalayın.

Buluşçular, dosya TTO ön inceleme aşamasındayken (Başvuru Alındı, Ön İnceleme, Belge Bekleniyor) formu kendileri doldurabilir; sonrasında yalnızca TTO düzenler. **T.C. kimlik no, adres ve telefonu** yalnızca TTO personeli ve bilginin sahibi buluşçu görür; aynı dosyadaki diğer buluşçular göremez.

Kâğıt ortamdaki eski dosyalar için: **[ESKI_DOSYA_AKTARIMI.md](ESKI_DOSYA_AKTARIMI.md)**.

## 🔎 Ön Araştırma (patent / yenilik / benzerlik taraması)

Eski **TTO Arama Arşivi** uygulaması TTO Takip'in içine taşındı. Menüde **Ön Araştırma**, her dosyanın ayrıntısında **Ön Araştırma** bölümü vardır. Yalnızca TTO personeli görür; veriler `internal/{dosya}/arastirma` altında tutulur ve mevcut güvenlik kuralı buluşçuların erişimini engeller (kural dosyasında değişiklik gerekmez).

- **Başlatma:** Dosya ayrıntısı → **Ön araştırmayı başlat**. Arama stratejisi Buluş Bildirim Formundan otomatik dolar (anahtar kelimeler, eksiklikler, yeni unsurlar, uygulama alanı). Sorumlu, dosyanın sorumlu personelidir; hedef tarih Ayarlar'daki süreye göre (varsayılan 15 gün) atanır ve **Süreler** listesine eklenir.
- **Arama motorları:** Terimlerden her motorun sözdizimine uygun sorgular üretilir. **Aç ↗**, **Kopyala**, **Günlüğe aktar**.
  - Patent / faydalı model: Espacenet, Google Patents, WIPO PATENTSCOPE, TÜRKPATENT, USPTO, Google Scholar / DergiPark
  - Endüstriyel tasarım: TÜRKPATENT Tasarım, WIPO Global Design Database, DesignView, Google Patents, görsel arama
  - Marka: TÜRKPATENT Marka, WIPO Global Brand Database, TMview, USPTO Trademark Search
- **Tarama günlüğü:** Kaynak, sorgu, sonuç sayısı ve not. Sonuçsuz sorgular tek tıkla kaydedilir.
- **Otomatik tarama:** EPO OPS üzerinden başlık/özet taraması, puanlama ve aile tekrarı eleme. Kurumun kendi ara servisi gerekir: **[tarama-servisi/KURULUM.md](tarama-servisi/KURULUM.md)**. Demo modunda kurgusal örnek sonuç üretilir.
- **İncelenen belgeler:** X / Y / A (markada yüksek / orta / düşük benzerlik), karşılaştırma notu, Google Patents bağlantısı otomatik. Otomatik taramadan tek tıkla eklenir.
- **Değerlendirme:** Türe göre ölçütler (yenilik, buluş basamağı, sanayiye uygulanabilirlik; tasarımda ayırt edici nitelik; markada ayırt edicilik ve karıştırılma ihtimali), genel öneri ve istem/kapsam önerisi. Buluşçunun ifşa beyanı (form, soru 8) yanında gösterilir.
- **Kalite kontrol listesi:** TÜRKPATENT kontrolü, en az 3 kaynak, patent dışı literatür, kategorize belgeler gibi adımlar; eksikken "Rapor hazır" işaretlenirken uyarır.
- **Rapor:** Yazdır / PDF, **Word** ve **dosya belgelerine kaydet** (yalnız TTO). Raporda "GİZLİ · TTO iç kullanım" ibaresi ve imza alanları vardır.
- **Pano ve liste:** Genel Bakış'ta ön araştırma kartı; Ön Araştırma ekranında durum, sorumlu ve tür filtresi, geciken işler, Excel'e aktarma.
- **Eski kayıtların aktarımı:** TTO Arama Arşivi klasöründe `TTO_Takip_Aktar.bat` çalıştırılır, oluşan `veri/takip_aktarim.json` Ön Araştırma → **Arama Arşivi'nden aktar** ile seçilip dosyalarla eşleştirilir.

Dış portallara gönderilen terimler kurum dışına çıkar. Başvurusu yapılmamış buluşlarda ayırt edici ayrıntıları sorguya yazmayın. Sonuçsuz tarama yayımlanmamış başvuruları dışlayamaz ve patentlenebilirlik veya FTO görüşü yerine geçmez.

## 👥 Kim ne yapabilir?

| İşlem | Koordinatör | Koord. Yrd. | Şef / Personel | Buluşçu |
|---|:---:|:---:|:---:|:---:|
| Tüm dosyaları görme, filtreleme, Excel'e aktarma | ✅ | ✅ | ✅ | Yalnızca kendi dosyaları |
| Dosya ekleme, düzenleme, aşama değiştirme | ✅ | ✅ | ✅ | ❌ |
| Portal üzerinden yeni başvuru | — | — | — | ✅ |
| Belge yükleme | ✅ (gizli veya buluşçuya açık) | ✅ | ✅ | ✅ (kendi dosyasına) |
| İç not ve süre yönetimi | ✅ | ✅ | ✅ | ❌ (göremez) |
| Dosya silme, Ayarlar | ✅ | ✅ | ❌ | ❌ |
| **Koordinatör Paneli** (TÜRKPATENT başvuruları, harici başvurular, kayıtlı hesaplar) | ✅ | ✅ | ❌ | ❌ |
| Personel hesabı açma, **personel şifresi belirleme**, görev değiştirme, pasife alma | ✅ | ❌ | ❌ | ❌ |
| Kendi hesabını açma ve kendi şifresini değiştirme | — | — | ❌ (koordinatör belirler) | ✅ |

Buluşçular, dosyadaki **diğer buluşçuların adlarını**, aşamaları, TTO'nun buluşçulara açık yazdığı açıklamaları ve buluşçulara açık belgeleri görür. İç notları, süreleri ve gizli belgeleri yalnızca TTO görür.

## 🔑 Hesaplar nasıl çalışır?

Giriş ekranında iki sekme vardır: **Buluşçu / Başvuru** ve **TTO Personeli**. Herkes **e-posta + şifre** ile girer.

1. **İlk kurulum:** Koordinatör **Buluşçu / Başvuru → Kayıt Ol** ile hesap açar, e-postasını doğrular, girişte çıkan **"Beni koordinatör yap"** düğmesine basar. (Bu düğme yalnızca sistemde hiç koordinatör yokken çalışır.)
2. **TTO personeli — hesabı ve şifreyi yalnızca koordinatör belirler.** Koordinatör **Personel → Personel Hesabı Oluştur** ile ad, e-posta, görev ve giriş şifresini girer; şifreyi personele kendisi iletir. Personel **TTO Personeli** sekmesinden girer; kayıt olmaz, e-posta doğrulaması beklemez. Personel ekranında kayıt ve "şifremi unuttum" seçenekleri yoktur; şifre değişikliğini koordinatör yapar (🔑 düğmesi). Personel yetkisi hesabın benzersiz kimliğine (uid) bağlıdır: biri personelin e-postasıyla kendi hesabını açsa bile personel yetkisi alamaz.
3. **Buluşçular (öğrenci, akademisyen, idari personel, harici):** Kendi hesaplarını **Kayıt Ol** ile açar, e-postalarını doğrular ve şifrelerini **Profilim → Şifre değiştir** ile kendileri değiştirir. TTO, dosyaya buluşçuları e-postalarıyla ekler; buluşçu aynı e-postayla kayıt olunca dosyalarını görür.
4. **Şifreler hiçbir yerde açık hâlde tutulmaz.** Firebase şifreleri tek yönlü özetleyerek saklar; koordinatör dâhil kimse mevcut bir şifreyi göremez, yalnızca yenisini belirleyebilir.

## 🗂️ Koordinatör Paneli

Menüde **Koordinasyon** başlığı altında, yalnızca Koordinatör ve Koordinatör Yardımcısına görünür. Excel görünümünde (sütun harfleri, satır numaraları, sabit başlık) üç tablo içerir:

- **TÜRKPATENT Başvuruları:** Üniversiteden TÜRKPATENT'e giden tüm başvurular — TÜRKPATENT başvuru (seri) numarası, başvuru tarihi, tür, başlık, buluşçular, birimler, güncel aşama, yayın ve tescil bilgileri, TÜRKPATENT'te geçen gün. Yıl, tür ve durum filtresi; numarası girilmemiş dosyalar kırmızı uyarıyla işaretlenir.
- **Harici Başvurular:** Üniversite dışı (harici) buluşçu içeren başvurular; istenirse portal üzerinden gelen tüm başvurular.
- **Kayıtlı Hesaplar:** Sisteme kayıt olan buluşçular, türlerine göre sayılar ve dosya sayıları.

Her tablo **gerçek Excel dosyası (.xlsx)** olarak indirilir: başlık satırı, sabitlenmiş başlık, filtre okları, tarih biçimli hücreler. **Tümünü Excel'e aktar** üç tabloyu tek dosyada üç sayfa olarak verir. Dosyalar ekranındaki **Excel'e aktar** da artık .xlsx üretir.

## 🔍 Veritabanını görmek

Kurum Firebase'e bağlıyken (`kurumlar.js` içinde `firebase` ayarı doluyken) Firebase Console'dan her şeyi canlı izleyebilirsiniz; ayrıntılar **[FIREBASE_KURULUM.md](FIREBASE_KURULUM.md)** → *Veritabanını inceleme*. Demo modunda veriler yalnızca o tarayıcının yerel deposunda (localStorage) tutulur.

## 📦 Kurulum ve yayınlama

Firebase kurulumu için **[FIREBASE_KURULUM.md](FIREBASE_KURULUM.md)** dosyasına bakın. Yayınlama JellyFish'teki gibi GitHub Pages ile yapılır. Sürüm 1.4 ile gelen yeni dosyalar (`on_arastirma.js` ve `tarama-servisi/` klasörü) da depoya eklenmelidir: `git add on_arastirma.js tarama-servisi index.html README.md`. `tarama-servisi/` klasöründe gizli bilgi yoktur; EPO anahtarları yalnızca Cloudflare'e girilir.

## 📁 Dosyalar

| Dosya | Açıklama |
|---|---|
| `index.html` | Uygulamanın ana dosyası |
| `on_arastirma.js` | Ön Araştırma modülü (arama motorları, tarama günlüğü, belgeler, değerlendirme, rapor) |
| `tarama-servisi/` | Otomatik EPO taraması için Cloudflare Worker (`worker.js`, `wrangler.toml`, `KURULUM.md`) |
| `kurumlar.js` | Platformdaki kurumlar, logoları, açılış sayfaları, varsayılan kurum ve Firebase ayarları |
| `kurumlar/karabuk/` | Karabük Üniversitesi açılış sayfası (`giris.html`) — üniversitenin verdiği dosya buraya konur |
| `logos/` | Kurum logoları (isteğe bağlı) |
| `KURUM_EKLEME.md` | Yeni üniversite ekleme ve ticari kullanım notları |
| `ESKI_DOSYA_AKTARIMI.md`, `ornek_aktarim.json` | Kâğıt evrakın dijitale aktarılması ve örnek veri dosyası |
| `ozel/` | Gerçek aktarım dosyaları için yerel klasör — GitHub'a **yüklenmez** (`.gitignore`) |
| `database.rules.json` | Firebase Realtime Database güvenlik kuralları |
| `FIREBASE_KURULUM.md` | Adım adım Firebase kurulumu |

*TTO Takip v1.3*
