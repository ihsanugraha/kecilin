# Kecilin

Perkecil video, gambar, dan PDF langsung di browser. File tidak diunggah ke server mana pun.

*Shrink videos, images, and PDFs in the browser. Files never leave your device. The interface is in Indonesian.*

![Tampilan Kecilin](tampilan.png)

## Coba di komputer sendiri

Butuh `npm` (untuk mengunduh pustaka) dan Python 3.

```bash
./ambil-vendor.sh
python3 -m http.server 8935
```

Buka http://localhost:8935. Tidak ada proses build. Untuk memasangnya di situs sendiri, salin semua file beserta folder `vendor/` ke hosting statis apa pun.

## Yang perlu diketahui

- **Video** (mp4, mov, webm) menjadi MP4 H.264. Prosesnya memakai perangkat sendiri, jadi video panjang bisa lama, terutama di HP.
- **Gambar** (jpg, png, webp) dikecilkan dan resolusinya dibatasi sesuai level.
- **PDF** diubah menjadi gambar per halaman. Teksnya tidak bisa lagi dicari atau disalin, jadi simpan file aslinya.
- Ada tiga level: Ringan, Seimbang, Maksimal. Kalau hasilnya tidak lebih kecil, file asli yang dipakai.

## Lisensi

Kode Kecilin: [MIT](LICENSE). Pustaka diunduh terpisah dan punya lisensinya sendiri:

| Pustaka | Lisensi |
|---|---|
| [@ffmpeg/core](https://github.com/ffmpegwasm/ffmpeg.wasm) 0.12.6 (dengan x264) | GPL-2.0-or-later |
| [@ffmpeg/ffmpeg](https://github.com/ffmpegwasm/ffmpeg.wasm) 0.12.10, @ffmpeg/util 0.12.1 | MIT |
| [pdfjs-dist](https://github.com/mozilla/pdf.js) 2.16.105 | Apache-2.0 |
| [jsPDF](https://github.com/parallax/jsPDF) 2.5.1 | MIT |
| [browser-image-compression](https://github.com/Donaldcwl/browser-image-compression) 2.0.2 | MIT |

Kalau memasang Kecilin beserta `vendor/` di situs publik, ikuti juga syarat GPL untuk `@ffmpeg/core`.
