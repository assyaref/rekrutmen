# SECURITY AUDIT — SUPRACO Exam Management & Assessment

**Tanggal:** 26 Desember 2026
**Cakupan:** `src/Code.gs` (backend), `src/App.html`/`src/Template.html` (frontend), alur token/timer/penilaian/import.

## Perbaikan yang diterapkan pada upgrade ini

| # | Temuan (sebelum upgrade) | Tingkat | Perbaikan |
|---|---|---|---|
| 1 | Aksi generik `list` mengizinkan pengguna terotentikasi mana pun (termasuk role `viewer`) membaca seluruh tabel — termasuk `ExamQuestions` **beserta kunci jawaban** dan `ExamLinks` beserta `token_hash` | **Kritis** | `list` kini menolak semua tabel `Exam*`; data ujian hanya melalui aksi khusus menu Ujian Online dengan pemeriksaan role per aksi |
| 2 | `examAdminData` mengembalikan hash token link ke frontend recruiter/admin | Tinggi | `token_hash` selalu di-strip dari respons admin. Token hanya tampil sekali saat link dibuat (disimpan sebagai hash SHA-256) |
| 3 | Recruiter dapat melihat kunci jawaban melalui `examAdminData` (hanya sebagian ter-strip) | Tinggi | Kunci jawaban, alias, jawaban kandidat, dan override hanya untuk `admin`; recruiter menerima data operasional tanpa kunci/jawaban |
| 4 | `examSetLinkStatus('active')` membuka ulang link dengan menghapus ikatan perangkat secara diam-diam tanpa alasan | Sedang | Reopen hanya bila belum ada sesi. Reset sesi/jawaban/nilai kini melalui `examResetLink` yang **mewajibkan alasan** dan mencatatnya di audit log |
| 5 | Impor soal (JSON) tanpa validasi isi — baris rusak dapat tersimpan sebagian | Sedang | `examImportQuestions` memvalidasi semua baris (kategori ada, prompt ≤5.000 char, pilihan ≥2 dan unik, kunci ∈ pilihan, gambar data-URI ≤ ±45.000 char atau URL https, poin numerik) **sebelum penulisan pertama**, di dalam satu lock; status awal selalu DRAFT/NEEDS_VERIFICATION |
| 6 | Soal yang belum diverifikasi dapat tampil ke kandidat (tidak ada konsep status) | Tinggi | Status `DRAFT → NEEDS_VERIFICATION → VERIFIED → PUBLISHED`. Sesi baru hanya menyajikan soal `PUBLISHED`; koreksi isi soal terbit mendemosi status ke NEEDS_VERIFICATION |
| 7 | Timer bergantung pada urutan kategori aktif saat ini (perubahan urutan dapat menggeser deadline sesi berjalan) | Sedang | `category_state` kini dipetakan per `category_id` dengan snapshot durasi + kertas soal (urutan soal, urutan pilihan, poin) saat kategori dimulai |
| 8 | Skor kategori dapat negatif (penalti tanpa lantai) dan tidak ada riwayat konfigurasi penilaian | Sedang | Skor difinalisasi dengan lantai 0, pembulatan sesuai konfigurasi, dan setiap perubahan disimpan sebagai versi baru di `ExamScoringVersions` |
| 9 | Koreksi nilai tanpa jejak | Tinggi | Override wajib alasan, menyimpan nilai sebelum/sesudah + aktor + waktu di `ExamReviews` dan `ExamAudit`; override me-reset status persetujuan hasil |
| 10 | Jawaban esai tanpa batas panjang | Rendah | `examSaveAnswer` menolak jawaban > 10.000 karakter |
| 11 | Perubahan nilai tanpa persetujuan dapat langsung tampil sebagai hasil final | Sedang | Hasil kategori berstatus review terpisah (`review_status`); dashboard menandai yang belum disetujui. Kandidat tidak pernah melihat skor |

## Kontrol yang sudah ada dan dipertahankan

- Password admin: salt per pengguna + SHA-256; lockout 5× gagal → 15 menit; wajib ganti password bootstrap.
- Token ujian: 128-bit acak, disimpan sebagai hash; tidak ada token di spreadsheet maupun di respons daftar.
- Timer & penilaian server-side; kunci jawaban tidak pernah dikirim ke halaman kandidat (terverifikasi pada QA).
- `LockService` untuk operasi tulis kritis (sesi, jawaban, finalisasi, override, reset).
- Anti formula-injection pada sel spreadsheet (`toCell_`).
- Validasi upload CV existing (ekstensi + MIME + ukuran 10 MB) dipertahankan.
- Vue interpolation meng-escape teks soal/jawaban (tidak ada `v-html` untuk konten pengguna); satu-satunya `v-html` adalah ikon SVG statis internal.

## Batasan yang didokumentasikan secara jujur

1. **Pengikatan perangkat** memakai `device_id` acak di localStorage browser: mengikat ke profil browser, bukan perangkat keras. Token yang disalin secara fisik ke perangkat kedua tetap dapat dipakai dari sana bila sesi belum dimulai. Karena itu instruksi UI mewajibkan kerahasiaan tautan; tidak ada janji perlindungan mutlak.
2. **Tanpa HTTPS khusus diluar platform:** Vercel/GAS menyediakan TLS; token sesi admin tersimpan di localStorage (konvensi aplikasi existing) — XSS pada halaman admin mana pun akan membahayakan sesi. Tidak ada permukaan `v-html` baru untuk konten pengguna pada upgrade ini.
3. **CSRF:** endpoint `doPost` menerima JSON `{action,data,token}`; tidak ada cookie sesi sehingga permukaan CSRF klasik kecil, namun token di body harus dijaga kerahasiaannya oleh klien.
4. **Rate limiting** hanya ada untuk login. Endpoint ujian per-token tidak berat dan token 128-bit membuat tebakan tidak praktis; pemindaian penuh tabel per panggilan adalah batasan skala Spreadsheet yang diketahui.
5. **Google Spreadsheet sebagai database** tidak memberikan transaksi ACID; "transaksional" pada impor berarti validasi-penuh-dulu + satu lock. Kegagalan di tengah penulisan batch (mis. kuota habis) dapat menyisakan sebagian baris — audit log mencatat jumlah yang diminta, dan bank soal memungkinkan penghapusan massal manual oleh admin.

## Rekomendasi lanjutan (di luar cakupan upgrade)

- Batasi akses spreadsheet produksi hanya ke akun pemilik; jangan bagikan sheet ke kandidat mana pun.
- Rotasi password admin bootstrap bila belum pernah diganti.
- Pertimbangkan memindahkan sesi admin dari localStorage ke cookie `HttpOnly` bila kelak bermigrasi dari GAS.
- Aktifkan notifikasi email `admin_notify_email` agar HR menerima kabar lamaran/ujian bila diperlukan (pengaturan existing).
