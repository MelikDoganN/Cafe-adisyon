# Kafe Sanatt — Adisyon & Kasa Sistemi

Tamamen **çevrimdışı** çalışan Windows masaüstü kafe adisyon ve kasa yazılımı.

Electron + React + TypeScript + Vite + Tailwind + SQLite (Prisma) + Zustand.

## Özellikler

- Kurulum sihirbazı, giriş, rol bazlı yetki (Yönetici / Kasa Personeli)
- Alan & masa yönetimi, kategori & ürün yönetimi
- Masa adisyonu (anlık SQLite kayıt), hızlı satış
- Nakit / kart / karma / cari / ikram ödeme, kısmi ödeme
- Termal fiş yazdırma (58/80 mm, müşteri hesap fişi)
- Cari hesap, tahsilat, kasa/vardiya
- Ana sayfa KPI’ları, gün sonu snapshot, rapor özeti + CSV
- Yedekleme / geri yükleme, audit log, fabrika sıfırlama (çift onay)

## Gereksinimler

- Node.js 20+
- Windows 10/11

## Geliştirme

```bash
npm install
npm run db:generate
npm run dev
```

İlk açılışta kurulum sihirbazı gelir. Örnek ürün/alan verisi isteğe bağlı yüklenir.

## Komutlar

| Komut | Açıklama |
|-------|----------|
| `npm run dev` | Geliştirme |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript |
| `npm run test` | Vitest birim testleri |
| `npm run build` | Production derleme |
| `npm run dist` | Windows NSIS kurulum paketi |

## Veri konumu

`%APPDATA%\kafe-sanatt\data\kafe-sanatt.db`

Ürün görselleri: `%APPDATA%\kafe-sanatt\data\images\products\`

Uygulama güncellemesi veya yeniden kurulum bu verileri silmez. Kaldırıcı userData’yı silmez.

## Yazıcı kurulumu

1. Windows’a termal yazıcıyı kurun.
2. Ayarlar ekranından kâğıt genişliğini (58/80 mm) seçin.
3. Test fişi yazdırın.
4. Yazıcı yoksa satış yine tamamlanır; “Fiş yazdırılamadı…” uyarısı gösterilir.

**Not:** Üretilen çıktı mali ÖKC fişi değildir; müşteri hesap/satış bilgi fişidir.

## Yedekleme

Yedekleme menüsünden manuel yedek alın. Geri yüklemeden önce otomatik güvenlik yedeği alınır; onay için `GERI YUKLE` yazılması gerekir. İşlem sonrası uygulama yeniden başlar.

## Güvenlik

- `nodeIntegration: false`, `contextIsolation: true`
- Preload üzerinden kontrollü IPC
- Şifreler bcrypt ile hashlenir
- Renderer’dan doğrudan Node/DB erişimi yok

## Bilinen sınırlamalar (sonraki iyileştirme)

- Adisyon kalem bazlı “böl / seçili ürünleri ayrı ödet” akışı sadeleştirilmiş durumda
- PDF dışa aktarma henüz tam değil (CSV hazır)
- Otomatik günlük yedek zamanlayıcısı manuel yedek üzerine kuruludur
