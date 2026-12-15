# Otomatik Patent Tarama Servisi · Kurulum

TTO Takip'teki **Ön Araştırma → Otomatik tarama** sekmesi, EPO Open Patent Services (OPS) üzerinden otomatik patent taraması yapar. EPO'nun gizli anahtarları GitHub Pages'teki herkese açık koda konamayacağı için arada küçük bir servis çalışır:

```
TTO Takip (tarayıcı) ──Firebase oturumu──▶ Tarama servisi (Cloudflare Worker) ──gizli anahtar──▶ EPO OPS
```

- EPO anahtarları yalnızca servisin şifreli "secret" alanlarında durur. Tarayıcıya ve GitHub deposuna hiç gitmez.
- Servis, isteği yapanın **giriş yapmış aktif TTO personeli** olduğunu Firebase üzerinden doğrular. Buluşçular tarama yapamaz.
- Servis yalnızca TTO Takip'in yayınlandığı adresten gelen istekleri kabul eder.
- Arama terimleri kaydedilmez, günlüğe yazılmaz.

Servis kurulmasa da modülün geri kalanı (arama motorları, tarama günlüğü, belgeler, değerlendirme, rapor) eksiksiz çalışır. Yalnızca "Otomatik tarama" düğmesi pasif kalır.

## 1. EPO OPS anahtarı

1. [EPO Developer Portal](https://developers.epo.org/) üzerinden hesap açın ve bir uygulama (app) oluşturun.
2. Uygulamanın **Consumer Key** ve **Consumer Secret** değerlerini not alın.

> Eski TTO Arama Arşivi'nde kullanılan anahtar `veri/kaynaklar.json` dosyasında açık metin olarak duruyordu. Bu dosyayı hiçbir zaman GitHub'a yüklemeyin. Anahtarın başka bir yere kopyalandığından şüpheleniyorsanız EPO Developer Portal'dan yenileyin.

## 2. Cloudflare Worker oluşturma (panelden, komut satırı gerekmez)

1. [dash.cloudflare.com](https://dash.cloudflare.com/) adresinde ücretsiz hesap açın.
2. **Workers & Pages → Create → Create Worker** seçin. Ad olarak örneğin `tto-tarama` yazın ve **Deploy** deyin.
3. **Edit code** ile düzenleyiciyi açın. İçindeki örnek kodu silin, bu klasördeki **`worker.js`** dosyasının tamamını yapıştırın ve **Deploy** deyin.
4. Worker'ın **Settings → Variables and Secrets** bölümünde şunları ekleyin:

| Ad | Tür | Değer |
|---|---|---|
| `FIREBASE_PROJECT_ID` | Text | Firebase Console → Proje ayarları → **Proje kimliği** (kurumlar.js'deki `projectId`) |
| `FIREBASE_DB_URL` | Text | kurumlar.js'deki `databaseURL` (örn. `https://...firebasedatabase.app`) |
| `ALLOWED_ORIGINS` | Text | `https://seyitalikara.github.io` (sonda `/` olmadan; birden fazlaysa virgülle) |
| `EPO_OPS_KEY` | **Secret** | EPO Consumer Key |
| `EPO_OPS_SECRET` | **Secret** | EPO Consumer Secret |

5. Kaydedip yeniden **Deploy** edin. Worker'ın adresi `https://tto-tarama.<hesap-adınız>.workers.dev` biçimindedir.

Komut satırını tercih ederseniz: `wrangler.toml` dosyasındaki değerleri doldurup `npx wrangler deploy`, ardından `npx wrangler secret put EPO_OPS_KEY` ve `npx wrangler secret put EPO_OPS_SECRET`.

## 3. TTO Takip'e bağlama

1. TTO Takip'e **Koordinatör** veya **Koordinatör Yardımcısı** olarak girin.
2. **Ayarlar → Ön araştırma → Otomatik tarama servisi adresi** alanına Worker adresini yazın.
3. **Bağlantıyı test et** düğmesine basın. "Servis çalışıyor · EPO anahtarı tanımlı · yetki: Adınız" görünmelidir.
4. **Ayarları kaydet**.

## Sorun giderme

| Mesaj | Neden / çözüm |
|---|---|
| Servise ulaşılamadı | Adres yanlış ya da `ALLOWED_ORIGINS` TTO Takip adresini içermiyor. |
| Oturum bu kuruma ait değil | `FIREBASE_PROJECT_ID` yanlış. |
| Bu işlem yalnızca aktif TTO personeline açıktır | Hesap Personel ekranında aktif değil ya da `FIREBASE_DB_URL` yanlış. |
| EPO: Yapılandırma gerekli | `EPO_OPS_KEY` / `EPO_OPS_SECRET` girilmemiş. |
| EPO: Kaynak hatası (HTTP 400/403) | EPO anahtarı hatalı veya kullanım kotası doldu. |
| Kısa sürede çok fazla tarama | Kullanıcı başına 10 dakikada en fazla 20 tarama yapılabilir. |

## Maliyet ve kullanım koşulları

- Cloudflare Workers'ın ücretsiz katmanı, bir TTO'nun tarama sayısı için büyük olasılıkla yeterlidir. Güncel sınırları Cloudflare'in fiyat sayfasından kontrol edin.
- EPO OPS'nin adil kullanım (fair use) koşulları geçerlidir: [EPO kullanım koşulları](https://www.epo.org/en/service-support/ordering/fair-use).
- WIPO PATENTSCOPE web arayüzü otomatik sorguyu yasaklar. TÜRKPATENT ve USPTO bu sürümde otomatik sorgulanmaz; bu kaynaklar için "Arama motorları" sekmesindeki hazır sorguları kullanın.
- Eski uygulamadaki Google BigQuery seçeneği taşınmadı (sorgu başına ücret doğurabildiği için).
