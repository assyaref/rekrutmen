# Aplikasi Rekrutmen (Google Apps Script)

- **Database:** Spreadsheet `1mMQxGKMR0idaMDdMWx4H9v41Y1VITUYeydi1j65m-dI` (sheet dibuat otomatis)
- **File CV:** Folder Drive `1YkZb0yuUhwkswuy6hj983VuatNvWcPfx` (subfolder per lowongan)

## Cara deploy (±5 menit)

1. Buka https://script.google.com → **Proyek baru**. Beri nama, misalnya "Rekrutmen".
2. Klik ⚙️ **Setelan proyek** → centang **"Tampilkan file manifes appsscript.json di editor"**.
3. Di editor, buat file berikut, lalu salin isi dari folder `src/`:
   | File di editor | Isi dari |
   |---|---|
   | `Code.gs` (sudah ada, ganti isinya) | `src/Code.gs` |
   | `appsscript.json` (ganti isinya) | `src/appsscript.json` |
   | HTML → `Index` | `src/Index.html` |
   | HTML → `Styles` | `src/Styles.html` |
   | HTML → `Template` | `src/Template.html` |
   | HTML → `App` | `src/App.html` |
4. Pilih fungsi **`setup`** di toolbar → **Jalankan** → izinkan akses (Spreadsheet, Drive, Email).
   Ini membuat semua sheet + data awal di spreadsheet Anda.
5. **Terapkan → Deployment baru** → jenis **Aplikasi web**
   - Jalankan sebagai: **Saya**
   - Yang memiliki akses: **Siapa saja**
   → **Terapkan**. Salin URL `.../exec` — itulah aplikasi online Anda.

> Setiap kali kode diubah: **Terapkan → Kelola deployment → Edit → Versi baru**, agar URL yang sama ikut terbarui.

## URL
- Halaman karir publik: `URL/exec`
- Panel admin: `URL/exec?page=admin`
- Link langsung ke lowongan: `URL/exec?job=<id>` (tombol 🔗 di menu Lowongan)

**Login awal:** Jalankan `setup` dari editor Apps Script. Password bootstrap aman sekali pakai ditampilkan oleh hasil fungsi `setup` dan juga disimpan sementara sebagai properti script; masuk dengan itu lalu aplikasi mewajibkan penggantian password pada login pertama.

## Fitur (semua bisa diatur dari UI)
- **Halaman karir publik**: daftar lowongan, filter, detail, form lamaran + upload CV ke Drive, anti-duplikat & anti-bot.
- **Dashboard**: statistik kandidat per tahapan & per lowongan, pelamar terbaru, interview mendatang.
- **Lowongan**: tambah/edit/hapus, status Open/Closed/Draft, batas waktu, kuota, salin link.
- **Kandidat**: Kanban drag-and-drop & tabel, pencarian/filter, rating bintang, catatan, ganti CV, kirim email, riwayat aktivitas, export CSV, tambah kandidat manual.
- **Interview**: jadwal, pewawancara, link meeting, status, skor & feedback.
- **Pengaturan**
  - *Umum & Tampilan*: nama perusahaan, logo, warna, teks halaman karir, pesan sukses, CV wajib/tidak, notifikasi email.
  - *Tahapan Seleksi*: tambah/ubah/urutkan/warna, tandai tahap akhir Diterima/Ditolak.
  - *Form Lamaran*: buat pertanyaan sendiri (teks, paragraf, angka, tanggal, dropdown, radio, checkbox, URL, dll).
  - *Data Master*: departemen, lokasi, tipe kerja, sumber kandidat (bisa tambah jenis baru).
  - *Template Email*: email otomatis saat melamar / pindah tahap, dengan variabel `{{name}}`, `{{job}}`, dll.
  - *Pengguna*: role Admin / Recruiter / Viewer.

## Ujian Online Skill & Kompetensi (SUPRACO Exam Management)

Menu admin **Ujian Online** adalah pusat kontrol penuh ujian tanpa menyentuh database/kode:

- **Ringkasan, Konfigurasi Ujian, Kategori** (6 kategori CAT-01–CAT-06 dengan timer/bobot/acak yang dapat diubah via UI; timer sesi berjalan tidak berubah retroaktif).
- **Bank Soal** editor lengkap (tambah/ubah/duplikat/hapus, gambar, kunci, poin) dengan status verifikasi `Draf → Perlu Verifikasi → Terverifikasi → Terbit`; hanya soal Terbit yang tampil ke kandidat.
- **Import Soal**: DOCX/XLSX/CSV/PDF/gambar dengan pratinjau yang dapat diedit, pemetaan kolom spreadsheet, import kunci jawaban terpisah per nomor soal, validasi transaksional. Hasil impor tidak langsung terbit.
- **Verifikasi Kunci**, **Kandidat** ujian (5 kandidat BSP Production), **Link Ujian** (6 link unik per kandidat — 30 total — token hanya hash yang disimpan, tampil sekali), **Monitoring**.
- **Review Jawaban**: jawaban per soal dengan warna benar/salah/kosong/dikoreksi, koreksi nilai beraudit (alasan wajib), penilaian ulang, persetujuan hasil.
- **Penilaian**: poin default, passing grade, pembulatan — tersimpan berversi. **Hasil & Ranking** dengan export Excel/PDF. **Audit Log** lengkap.

Halaman kandidat: timer server per kategori, navigasi soal, progres, auto-save, auto-submit saat waktu habis. Link lama (satu link semua kategori) tetap berfungsi. Lihat `ADMIN_USER_GUIDE.md`, `AUDIT_REPORT.md`, `QA_TEST_REPORT.md`, `SECURITY_AUDIT.md`, dan `DEPLOYMENT_REPORT.md` (termasuk migrasi otomatis dan urutan deploy backend GAS → frontend Vercel).

## Catatan
- File CV mengikuti izin folder Drive. Bagikan folder tersebut ke tim HR agar mereka bisa membuka CV.
- Kuota email Apps Script: ±100 email/hari (akun Gmail biasa), ±1.500/hari (Google Workspace).
- Folder `test/` hanya untuk pengujian lokal, tidak ikut di-push ke Apps Script.

## Deployment aktif
- Web app: https://script.google.com/macros/s/AKfycbx45EcCwwrQ_h5WHycl2cYJz1hMmZYeWO-Spuzfl3Vi3GzR8QbILgVbuX_zOqs3V7NQ-g/exec
- Editor: https://script.google.com/d/1S7cobYPMJSnDTGCG-hNVRUCQ9KagBfJF7lma4tdfrVjD2tZ9VTsw35DT/edit
- Update kode (dari root repo, `.clasp.json` sudah mengarah ke `src/`):
  ```bash
  npm i -g @google/clasp && clasp login
  clasp push -f && clasp update-deployment AKfycbx45EcCwwrQ_h5WHycl2cYJz1hMmZYeWO-Spuzfl3Vi3GzR8QbILgVbuX_zOqs3V7NQ-g
  ```

## Hosting frontend di Vercel
**URL:** https://rekrutmen-supraco.vercel.app (admin: https://rekrutmen-supraco.vercel.app/?page=admin)

Frontend juga bisa dibuka dari Vercel; backend & database tetap di Apps Script
(dipanggil lewat `doPost`). Vercel menjalankan `node scripts/build-web.js`
yang menggabungkan `src/*.html` menjadi `web/index.html`.

- URL backend diatur lewat env `GAS_URL` (default: deployment di atas).
- Setiap push ke `main` otomatis di-deploy ulang oleh Vercel.
- Jika kode `src/Code.gs` berubah, tetap jalankan `clasp push` + `clasp update-deployment`.

## Pengujian lokal
Simulasi Apps Script (Spreadsheet/Drive/Mail palsu) + uji browser Playwright:
```bash
cd test && npm install
node server.js        # buka http://localhost:8080
node e2e.js shots     # di terminal lain
# uji versi Vercel: GAS_URL=http://localhost:8080/rpc node ../scripts/build-web.js && WEB=1 node server.js
```
