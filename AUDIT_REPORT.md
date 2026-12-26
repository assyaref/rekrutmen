# AUDIT REPORT — SUPRACO Online Skill & Competency Assessment

**Tanggal audit:** 26 Desember 2026
**Metode:** Pembacaan source code lengkap (`src/Code.gs` 1.074 baris, `src/App.html` 771 baris, `src/Template.html` 840 baris, `src/Styles.html`, `scripts/build-web.js`, `soal.json`, `test/server.js`, `test/e2e.js`, riwayat git 11 commit).
**Prinsip audit:** tidak ada perubahan destruktif pada fase ini.

---

## 1. Arsitektur Existing

| Aspek | Temuan |
|---|---|
| Framework backend | Google Apps Script (V8), `src/Code.gs`, manifest `src/appsscript.json` (webapp `ANYONE_ANONYMOUS`, `USER_DEPLOYING`) |
| Database | Google Spreadsheet `1mMQxGKMR0idaMDdMWx4H9v41Y1VITUYeydi1j65m-dI` — 17 sheet dibuat otomatis oleh `setup()`/`getSheet_()`; kolom baru ditambahkan otomatis (aditif, aman) |
| Penyimpanan file | Google Drive folder `1YkZb0yuUhwkswuy6hj983VuatNvWcPfx` (CV per lowongan) |
| Frontend | Vue 3 (CDN jsDelivr) single-page: `Index.html` + `Styles.html` + `Template.html` + `App.html` |
| Hosting frontend | Vercel `https://rekrutmen-supraco.vercel.app` — `scripts/build-web.js` menggabungkan file `src/*.html` menjadi `web/index.html` dan mengganti `google.script.run` dengan `fetch` ke endpoint `doPost` GAS (`GAS_URL` env, default deployment aktif) |
| Deployment backend | `clasp push` + `clasp update-deployment` (scriptId `1S7cobYPMJSnDTGCG-hNVRUCQ9KagBfJF7lma4tdfrVjD2tZ9VTsw35DT`) |
| Pengujian lokal | `test/server.js` — harness Node yang menjalankan `Code.gs` di VM dengan mock Spreadsheet/Drive/Mail/Cache; `test/e2e.js` — Playwright (careers, apply, login, kanban, settings). **Belum ada test untuk modul ujian.** |

## 2. Authentication & Authorization

- Login email+password; password disimpan sebagai `salt$SHA-256(salt+password)` (`Code.gs:720-759`).
- Sesi = token UUID ganda di `CacheService` (6 jam). Password bootstrap sekali pakai dari `setup()` + wajib ganti pada login pertama (`must_change_password`).
- Rate limit login: 5 gagal → lockout 15 menit (`Code.gs:726-749`).
- Role: `admin`, `recruiter`, `viewer`. `requireRole_` memeriksa role per aksi.
- **Temuan:** aksi generik `list` (`Code.gs:432-435`) hanya memvalidasi nama tabel. Pengguna terotentikasi mana pun (termasuk `viewer`) dapat membaca `ExamQuestions` **termasuk `answer_key`**, `ExamLinks` termasuk `token_hash`, dan `ExamAnswers`. Ini celah kebocoran kunci jawaban — **wajib diperbaiki** (lihat SECURITY_AUDIT.md).
- **Temuan:** `examAdminData` mengembalikan baris `ExamLinks` utuh (termasuk `token_hash`) kepada recruiter/admin di frontend. Hash token tidak perlu diketahui frontend — harus di-strip.

## 3. Modul Recruitment (existing, dipertahankan)

- Halaman karir publik: daftar/filter lowongan, detail, form lamaran + upload CV (validasi ekstensi/MIME/ukuran 10 MB, honeypot anti-bot, anti-duplikat per email+lowongan).
- Admin: dashboard statistik, lowongan CRUD, kandidat kanban+tabel (rating, catatan, email, export CSV), interview, pengaturan (umum, fitur on/off, tahapan, form fields, master data, template email, pengguna).
- Semua pengaturan recruitment sudah bisa diubah dari UI. Modul ini **tidak diubah** kecuali perbaikan keamanan `list`.

## 4. Modul Ujian Online (existing)

### 4.1 Struktur data (`Code.gs:25-31`)

| Tabel | Kolom existing |
|---|---|
| `ExamCategories` | id, name, duration_minutes, question_count, type_rules, order, active |
| `ExamQuestions` | id, category_id, type, prompt, image_url, options (JSON), answer_key, answer_aliases, points_correct/wrong/empty, order, active |
| `ExamLinks` | id, candidate_id, candidate_name, candidate_email, token_hash, status, device_id, device_bound_at, started_at, expires_at, created_by, created_at, updated_at |
| `ExamSessions` | id, exam_link_id, status, device_id, current_category, category_state (JSON array), started_at, expires_at, finished_at, updated_at |
| `ExamAnswers` | id, exam_link_id, session_id, category_id, question_id, answer, answered_at, accepted |
| `ExamScores` | id, exam_link_id, session_id, category_id, correct, wrong, empty, score, max_score, finalized_at |
| `ExamAudit` | id, actor, action, target_id, detail, created_at |

### 4.2 Alur ujian kandidat (sudah berjalan)

1. Admin membuat **satu link per kandidat** yang membuka **seluruh 6 kategori secara berurutan** dalam satu sesi.
2. Token = 128-bit (2×UUID hex), disimpan sebagai hash SHA-256 bertanda-tangan `exam-link-v1`. Hanya hash yang ada di spreadsheet.
3. Halaman `?exam=<token>` → `examInit` (validasi link + status perangkat) → kandidat menekan Mulai → `examStart` mengunci sesi pada `device_id` (disimpan di localStorage browser) dan memulai kategori pertama.
4. Timer **server-authoritative**: deadline per kategori disimpan di sesi saat kategori dimulai; refresh halaman tidak memulai ulang waktu (`examStart` hanya mengisi deadline kosong).
5. Jawaban tersimpan otomatis per perubahan (`examSaveAnswer`, terkunci `LockService`); kunci ganda dicegah oleh device binding + status sesi.
6. Waktu habis → `examAdvance_` menandai kategori selesai dan menilai (`examFinalizeCategory_`); kandidat juga dapat mengirim kategori lebih awal (`examFinishCategory`).
7. Penilaian server-side: benar/salah/kosong berdasarkan `points_*` per soal; esai/isian memakai normalisasi (trim, koma→titik, hapus spasi, evaluasi pecahan `a/b`, pembulatan 2 desimal, case-insensitive) + alias jawaban.
8. Skor/kunci **tidak** ditampilkan ke kandidat setelah selesai.

### 4.3 Kategori (seed `setup()`, `Code.gs:1051-1058`)

Sesuai Master Prompt: Pengetahuan Umum 10 mnt, HES 10 mnt, Completed 30 mnt, Padanan Hubungan 10 mnt, Matematika 20 mnt, Deret Angka 20 mnt.

### 4.4 UI Admin Ujian (existing — sangat minimal)

Halaman admin tab "Ujian Online" hanya berisi: form buat link (nama/email/kedaluwarsa → prompt URL), tabel link (Batalkan/Buka ulang), daftar kategori read-only, tabel rekap nilai dengan ID mentah. Backend sudah memiliki `examSaveQuestion` dan `examImport` (JSON) tetapi **tidak ada UI** yang memanggilnya. Kategori tidak dapat diubah sama sekali dari UI.

## 5. Celah terhadap Master Prompt (ringkasan)

| Phase | Kebutuhan | Status existing | Keputusan implementasi |
|---|---|---|---|
| 2 | Exam Dashboard + statistik + filter | Tidak ada | Baru: `examStats` + sub-tab Dashboard |
| 3 | Exam Configuration UI | Tidak ada (hanya Settings generik recruitment) | Baru: kunci `exam_*` di Settings + aksi `examSaveConfig` |
| 4 | Category Management UI | Tidak ada | Baru: `examSaveCategory`/`examDeleteCategory` + UI CRUD |
| 5 | Question Bank UI + status verifikasi | Backend `examSaveQuestion` yatim; tanpa status | Kolom `verification_status` dst. + UI editor lengkap |
| 6 | Import Center DOCX/XLSX/CSV/PDF/gambar | Hanya JSON via API/`ImportSoal.gs` editor | Parser client-side (mammoth/SheetJS/pdf.js) + preview + import transaksional |
| 7 | Answer Key Verification | Tidak ada | Sub-tab Verifikasi + `examVerify*`/`examApplyAnswerKey` |
| 8 | Candidate Management (5 kandidat BSP) | Form link teks bebas | Tabel `ExamCandidates` + seed 5 kandidat + UI |
| 9 | 6 link unik per kandidat (30 total), per kategori | 1 link semua kategori | `category_id` pada link + mode per-kategori; link lama tetap jalan (multi-kategori) |
| 10 | Exam Session UI lengkap | Minimal (tumpuk semua soal) | Navigasi soal, progress, autosave status, esai textarea, gambar |
| 11 | Scoring Configuration + versioning | Poin per soal saja; skor bisa negatif | `ExamScoringVersions`, passing grade, rounding, floor 0 |
| 12 | Answer Review Center | Tidak ada (hanya agregat) | Sub-tab Review + `ExamReviews` override beraudit |
| 13 | Result & Ranking + export | Tidak ada | Tabel ranking + export XLSX/print-PDF |
| 15 | Security | Celah `list` + token_hash terekspos + import tanpa validasi | Perbaikan pada fase implementasi |

## 6. Risiko & Catatan Operasional

1. **`perbaikan-ujian.patch`** di root repo adalah patch yang isinya (sebagian besar) sudah ada di working tree (`examFinishCategory`, guard `examExpiring`). File patch bersifat usang — jangan diterapkan ulang; hapus setelah commit perbaikan.
2. **Timer sesi berjalan:** perubahan `duration_minutes` kategori hanya memengaruhi sesi yang belum dimulai — sudah benar karena deadline tersimpan per sesi; implementasi mempertahankan semantik ini + snapshot durasi.
3. **Batasan Spreadsheet:** sel maks 50.000 karakter. Gambar soal disimpan sebagai data-URI hanya bila ≤ ±45.000 karakter; sisanya diunggah ke Drive (lihat QUESTION_BANK_AUDIT.md).
4. **Device binding** berbasis `device_id` di localStorage — mengikat per profil browser, **bukan** perlindungan mutlak dari perangkat kedua (token tetap dapat disalin). Didokumentasikan secara jujur di panduan admin; tidak dijanjikan lebih dari itu.
5. `soal.json` + `screenshots/` belum ter-commit (untracked). `soal.json` adalah sumber 100 soal produksi — diperlakukan sebagai data audit, bukan dummy.
6. Deployment GAS memerlukan kredensial `clasp` pemilik proyek; perubahan frontend Vercel ter-deploy otomatis lewat push. Lihat DEPLOYMENT_REPORT.md.

## 7. Rekomendasi urutan implementasi

1. Perbaikan keamanan `list` + strip `token_hash` (cepat, kritis).
2. Schema aditif + verifikasi soal + snapshot sesi (fondasi).
3. Exam Control Center UI (dashboard, konfigurasi, kategori, bank soal, kandidat, link, monitoring).
4. Import Center + Verifikasi Kunci.
5. Review Center + Scoring + Hasil/Ranking + export.
6. Pengujian QA penuh dengan harness lokal, lalu build & dokumentasi.
