# DEPLOYMENT REPORT — SUPRACO Exam Management & Assessment

**Tanggal:** 26 Desember 2026
**Status akhir:** **TER-DEPLOY ke produksi** — backend GAS versi 9 (clasp push + update-deployment berhasil), frontend Vercel ter-build otomatis dari push `c1ca491` dan terverifikasi berisi Exam Center. Endpoint produksi diverifikasi: `publicData` menjawab normal (perusahaan PT SUPRACO INDONESIA, migrasi v2 berjalan pada panggilan pertama) dan `examInit` dengan token palsu menolak dengan bersih. Halaman karir publik produksi ter-render tanpa error halaman (satu 404 favicon). Kode terverifikasi lokal: 43 QA backend + UI smoke + import + export + regresi recruitment, semua lulus.

## Perubahan yang di-deploy

| Komponen | Berkas | Cara deploy |
|---|---|---|
| Backend GAS | `src/Code.gs` | `clasp push` + `clasp update-deployment` (pemilik proyek) |
| Frontend | `src/App.html`, `src/Template.html`, `src/Styles.html` | Push ke `main` → Vercel `node scripts/build-web.js` otomatis |
| Dokumentasi | `AUDIT_REPORT.md`, `QUESTION_BANK_AUDIT.md`, `QA_TEST_REPORT.md`, `SECURITY_AUDIT.md`, `ADMIN_USER_GUIDE.md`, file ini | Ikut ter-commit |
| Uji | `test/exam-qa.js`, `test/exam-ui.js`, `test/exam-import-ui.js`, `test/exam-export.js`, `test/fixtures/*` | Ikut ter-commit (tidak memengaruhi produksi) |

## Migrasi database (otomatis, aditif, tanpa penghapusan)

Pertama kali API dipanggil setelah backend baru aktif, `setup()` menjalankan migrasi `EXAM_V2_MIGRATED` satu kali:

1. Sheet baru dibuat bila belum ada: `ExamCandidates`, `ExamReviews`, `ExamScoringVersions`; kolom baru ditambahkan ke sheet ujian existing (`getSheet_` otomatis).
2. Kode `CAT-01`–`CAT-06` diisi pada kategori lama yang kosong.
3. Soal lama tanpa status verifikasi → `NEEDS_VERIFICATION`.
4. Lima kandidat BSP Production di-seed bila tabel kandidat ujian masih kosong.
5. Versi penilaian awal (v1: poin benar 1, salah 0, kosong 0, passing grade 60, tanpa pembulatan).
6. Pengaturan ujian bawaan (`exam_title`, `exam_project`, `exam_enabled=true`, `exam_publish_results=false`) bila belum ada.

**Tidak ada data kandidat, lowongan, lamaran, atau sesi yang dihapus.** Sesi yang sedang berjalan saat deploy dilanjutkan dengan kertas soal dari soal aktif lama (fallback kompatibilitas) dan deadline yang sudah tersimpan tidak berubah.

## Langkah deploy yang telah dijalankan (26 Desember 2026)

Commit `c1ca491` → `clasp push -f` (7 berkas) → `clasp update-deployment AKfycbx45EcCwwrQ_h5WHycl2cYJz1hMmZYeWO-Spuzfl3Vi3GzR8QbILgVbuX_zOqs3V7NQ-g` (@9) → `git push origin main` → Vercel membangun ulang dan menyajikan Exam Center (terverifikasi pada HTML produksi).

Untuk deployment berikutnya oleh pemilik proyek:

```bash
# 1) Backend Apps Script (dari root repo)
npm i -g @google/clasp && clasp login
clasp push -f
clasp update-deployment AKfycbx45EcCwwrQ_h5WHycl2cYJz1hMmZYeWO-Spuzfl3Vi3GzR8QbILgVbuX_zOqs3V7NQ-g

# 2) Frontend: push ke main (Vercel men-build otomatis)
git push origin main
```

`.clasp.json` sudah terarah ke `src/` dengan scriptId proyek yang benar.

## Verifikasi pasca-deploy (checklist)

- [ ] Buka https://rekrutmen-supraco.vercel.app/?page=admin dan login — sidebar menampilkan **Ujian Online**.
- [ ] Tab Ringkasan menampilkan angka dari database produksi.
- [ ] Tab Kandidat menampilkan 5 kandidat BSP Production.
- [ ] Tab Bank Soal: soal existing berstatus **Perlu Verifikasi**. Admin memverifikasi massal (centang → “Verifikasi Terpilih” → “Terbitkan Terpilih”) sebelum kandidat memulai ujian baru.
- [ ] Buat 6 link untuk satu kandidat uji, buka link kategori Pengetahuan Umum pada jendela privat, selesaikan satu kategori, lalu periksa tab Review Jawaban.
- [ ] Pastikan halaman karir publik dan alur lamaran tetap berjalan (regresi recruitment tidak berubah).

## Catatan operasional penting

1. **Sebelum kandidat pertama membuka link baru**, pastikan pada tiap kategori terdapat soal berstatus **Terbit**. Tanpa itu, tombol Mulai pada kategori tersebut menolak dengan pesan yang jelas (bukan error gelap).
2. Link lama (satu link semua kategori) tetap berfungsi dan tidak perlu dibuat ulang.
3. Token link yang sudah dibagikan ke kandidat tidak berubah oleh upgrade ini.
4. File `perbaikan-ujian.patch` di root repo adalah patch lama yang isinya sudah diterapkan; file tersebut dapat dihapus.
5. `soal.json` (100 soal produksi) sengaja tidak ikut ter-commit pada upgrade ini karena memuat kunci jawaban; simpan sebagai arsip internal HR. Sumber kebenaran soal adalah sheet `ExamQuestions`.
6. Bila deployment GAS belum dilakukan, halaman Vercel baru akan gagal memanggil aksi ujian baru (backend lama menjawab "Aksi tidak dikenal" dan menampilkan pesan galat). Urutan aman: deploy backend GAS **terlebih dahulu**, lalu push frontend.
