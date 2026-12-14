# 🚦 Simulasi Lampu Lalu Lintas 4 Arah

Tugas Pemrograman Web — Simulasi Persimpangan Lalu Lintas Interaktif.

## 👤 Identitas
- **Nama:** Rania Nurillah
- **No. Absen:** 24
- **Kelas:** XI RPL 2

## 🌐 Demo Online
- **Halaman Utama:** https://rania-n.github.io/traffic-light/
- **Mode Tanpa Mobil:** https://rania-n.github.io/traffic-light/?mode=tanpa
- **Mode Dengan Mobil:** https://rania-n.github.io/traffic-light/?mode=mobil

## ✨ Fitur Utama
- **Dual Mode Simulasi** (dapat dipilih langsung lewat tombol di bagian atas):
  - **Tanpa Mobil**: Menampilkan simulasi siklus lampu lalu lintas 4 arah, *countdown timer*, dan indikator alur lajur aktif.
  - **Dengan Mobil**: Menampilkan simulasi lalu lintas dengan berbagai kendaraan (sedan, SUV, truk, bus, motor, dan ambulans) yang mengantre rapi di belakang garis henti saat lampu merah dan melaju saat lampu hijau.
- **Kontrol Interaktif**:
  - Tombol **Jeda / Lanjut**, **Berikutnya** (pindah arah), dan **Reset**.
  - Pengaturan kecepatan simulasi (`0.5×`, `1×`, `2×`).
  - Pengaturan durasi lampu **Hijau**, **Kuning**, dan **All-Red**.
  - Tema tampilan **Malam** dan **Siang**.
  - Klik kartu arah atau tiang lampu untuk mengaktifkan arah tertentu.

## 📁 Struktur Berkas
- `index.html` — Halaman utama (kompatibel untuk GitHub Pages)
- `index.php` — Pembungkus PHP untuk lingkungan server PHP
- `style.css` — Tata letak responsif, desain persimpangan, lampu, dan kendaraan
- `app.js` — Logika siklus lampu, fisika antrean kendaraan, dan kontrol interaktif
