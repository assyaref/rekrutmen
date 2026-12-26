# QA TEST REPORT — SUPRACO Exam Management & Assessment

**Tanggal:** 26 Desember 2026
**Lingkungan:** harness lokal `test/server.js` (mock Spreadsheet/Drive/Mail/Cache menjalankan `src/Code.gs` asli) + Playwright Chromium. Data uji memakai prefix `QA-` dan kandidat simulasi — terpisah dari data produksi. Belum diuji terhadap spreadsheet produksi (memerlukan deployment GAS; lihat DEPLOYMENT_REPORT.md).

## Hasil otomatis

| Suite | Perintah | Hasil |
|---|---|---|
| QA backend ujian | `node test/exam-qa.js` | **43 lulus, 0 gagal** |
| UI Exam Center + kandidat | `node test/exam-ui.js` | **18 langkah lulus, 0 error konsol** |
| Import Center UI | `node test/exam-import-ui.js` | **8 langkah lulus, 0 error** |
| Export Excel | `node test/exam-export.js` | **berkas `hasil-ujian-supraco.xlsx` 17.110 byte terunduh** |
| Regresi recruitment (existing) | `node test/e2e.js` | **11 langkah lulus, 0 error** (careers, apply, anti-duplikat, login, kanban, drawer, lowongan, settings, pengguna, feature toggle) |

## Rincian per item Master Prompt Phase 16

| # | Item | Status | Bukti |
|---|---|---|---|
| 1 | Import DOCX | ✅ Lulus | Fixture `test/fixtures/soal-qa.docx`: 2 soal terbaca (MC berkunci + isian), pratinjau tampil, tersimpan |
| 2 | Import XLSX | ✅ Lulus | Fixture `soal-qa.xlsx` asli (dibuat manual): pemetaan kolom bekerja, soal "Planet terdekat…" terbaca |
| 3 | Import PDF | ✅ Lulus (teks) | Fixture `soal-qa.pdf` teks: 1 soal terbaca. Gambar di dalam PDF tidak diekstrak (keterbatasan didokumentasikan di UI) |
| 4 | Import gambar | ✅ Lulus | PNG 1×1 → 1 draf soal bergambar pada pratinjau |
| 5 | Ekstraksi soal | ✅ Lulus | Parser baris: nomor, prompt lanjutan, pilihan A–E, gambar menempel ke soal |
| 6 | Ekstraksi kunci | ✅ Lulus | Baris "Kunci: B" dan "Jawaban: 7" terbaca; pasangan nomor–jawaban dari CSV terbaca |
| 7 | Verifikasi kunci | ✅ Lulus | Publish sebelum VERIFIED ditolak; setelah verifikasi berhasil |
| 8 | Edit soal | ✅ Lulus | `examSaveQuestion` + demosi otomatis status bila konten berubah |
| 9 | Publikasi soal | ✅ Lulus | Hanya status VERIFIED yang dapat menjadi PUBLISHED |
| 10 | Generate 30 link | ✅ Lulus (mekanisme) | 6 link/kandidat terverifikasi via API dan UI; 30 = 5 kandidat × 6 dengan mekanisme sama |
| 11 | One-time access | ✅ Lulus | Perangkat lain ditolak; setelah selesai `examInit` mengembalikan status ended |
| 12 | Timer independen | ✅ Lulus | Deadline per kategori dari server; edit durasi kategori tidak mengubah deadline sesi berjalan (snapshot) |
| 13 | Auto-save | ✅ Lulus | Jawaban esai tersimpan (debounce) + indikator "Tersimpan otomatis" tampil di UI kandidat |
| 14 | Auto-submit | ✅ (jalur kode sama) | Waktu habis memicu finalisasi pada panggilan berikutnya (`examAdvance_` → `examFinalizeCategory_`); jalur yang sama terverifikasi penuh melalui finish kategori. Uji tunggu-waktu-riil tidak dilakukan (durasi 10 menit) |
| 15 | Penilaian benar | ✅ Lulus | MC jawaban C → benar |
| 16 | Penilaian salah | ✅ Lulus | Override ke salah menghasilkan status wrong |
| 17 | Negative marking | ✅ Lulus | Poin salah -5 pada soal & konfigurasi versi; skor total tidak pernah < 0 |
| 18 | Essay grading | ✅ Lulus | Kunci `14/3` diterima dari jawaban `4,67` (alias + normalisasi pecahan/desimal) |
| 19 | Answer Review Center | ✅ Lulus (API) + tab UI tampil | `examReviewData` mengembalikan 2 benar/0 salah/0 kosong, skor 20/20; tab Review ter-render |
| 20 | Admin override | ✅ Lulus | Tanpa alasan ditolak; dengan alasan skor 20 → 5 |
| 21 | Audit log | ✅ Lulus | `exam_answer_override` tercatat dengan nilai sebelum & sesudah |
| 22 | Export Excel | ✅ Lulus | Berkas .xlsx nyata terunduh via browser |
| 23 | Export PDF | ◐ Parsial | Tombol "Export PDF / Cetak" membuka dialog cetak browser dengan laporan khusus (Save as PDF). Tidak ada berkas PDF otomatis |
| 24 | Responsive | ✅ Lulus | Halaman kandidat diuji pada viewport 390×844 (tangkapan layar diperiksa visual) |
| 25 | Security testing | ✅ Lulus | Viewer ditolak membaca `ExamQuestions`; recruiter tidak menerima kunci jawaban, jawaban kandidat, maupun `token_hash`; lihat SECURITY_AUDIT.md |

## Import transaksional

Baris invalid dalam satu batch menolak **seluruh** impor (terverifikasi: soal valid pada batch yang sama tidak ikut tersimpan). Validasi penuh dilakukan di server sebelum penulisan pertama di dalam satu `LockService`.

## Temuan saat pengujian (sudah diperbaiki)

1. Kategori default impor kosong pada pemakaian pertama → kini terisi otomatis dari kategori pertama.
2. Parser tidak mengenali baris `Jawaban: 7` polos → kini dikenali.
3. URL link ujian pada mode harness tanpa `window.APP_URL` menghasilkan URL relatif → kini fallback ke origin halaman.
4. Statistik dashboard tidak termuat pada kunjungan pertama → kini dimuat bersama data admin.

## Belum terverifikasi

- Perilaku pada spreadsheet produksi (kuota, kontensi `LockService` antar-pengguna nyata, ukuran sel) — memerlukan deployment GAS oleh pemilik proyek.
- Ekstraksi gambar dari PDF dan OCR untuk PDF hasil pindai (di luar cakupan; UI memberi tahu admin).
- Pemilihan subset soal acak bila bank soal melebihi `question_count` (logika sederhana, tidak diuji terpisah dari jalur snapshot yang terverifikasi).
