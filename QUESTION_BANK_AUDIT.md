# QUESTION BANK AUDIT — `soal.json` (100 soal produksi)

**Tanggal audit:** 26 Desember 2026
**Sumber:** `soal.json` di root repo (624 KB, belum ter-commit) — data soal yang sama yang diimpor ke spreadsheet produksi melalui `src/ImportSoal.gs` (fungsi editor sekali jalan yang membaca `soal.json` dari Google Drive).

---

## 1. Inventaris

| Kategori | Jumlah | Tipe | Gambar | Durasi (seed) |
|---|---:|---|---:|---:|
| Pengetahuan Umum | 10 | 10 multiple_choice | 0 | 10 mnt |
| HES | 10 | 10 multiple_choice | 0 | 10 mnt |
| Completed | 50 | 20 essay (isian pasti) + 30 multiple_choice | 10 pada soal MC urut 31–40 | 30 mnt |
| Padanan Hubungan | 10 | 10 multiple_choice | 0 | 10 mnt |
| Matematika | 10 | 10 multiple_choice | 0 | 20 mnt |
| Deret Angka | 10 | 10 multiple_choice | 10 (setiap soal) | 20 mnt |
| **Total** | **100** | **80 MC + 20 essay** | **20** | |

Urutan soal per kategori lengkap 1..N tanpa celah. Setiap soal memiliki `answer_key` terisi (tidak ada kunci kosong).

## 2. Kualitas Kunci Jawaban

- **20 soal essay Completed #1–20** berkunci numerik pasti (mis. `12`, `128`, `36`, pecahan `14/3` dengan alias `4,67`). Penilaian cocok dengan mesin normalisasi existing (pecahan dievaluasi, koma desimal dinormalisasi, alias diterima).
- Soal essay #16 (`6/3 ? 2/6 + 9/3` → `14/3`, alias `4,67`) adalah satu-satunya soal yang memakai `answer_aliases` — pola yang benar untuk jawaban desimal/pecahan.
- **Tidak ada kunci yang dikarang oleh sistem** — semua kunci berasal dari file soal HR. Sesuai prinsip Master Prompt, kunci hasil import di masa mendatang tidak akan pernah dibuatkan otomatis.

## 3. Temuan Kualitas yang Perlu Perhatian Administrator

1. **Mojibake encoding pada sebagian prompt.** Beberapa teks mengandung karakter rusak (ditampilkan sebagai �), contoh: `Lawannya �hemat� ialah ...`, `Hitunglah: 9 � 5`, `6/3 � 2/6 + 9/3`. Tanda minus dan tanda kutip kemungkinan rusak saat konversi dokumen sumber. **Tindakan:** admin wajib memeriksa prompt-prompt ini pada halaman Verifikasi Kunci sebelum soal dipublikasikan ke kandidat; jangan mengandalkan tebakan.
2. **Prompt identik pada Deret Angka.** Kesepuluh soal Deret Angka memakai teks yang sama (`Gambar yang cocok untuk selanjutnya adalah ...`) dan hanya dibedakan oleh gambar. Ini sah secara substansi, tetapi berarti:
   - deteksi duplikat berbasis teks saja akan salah menandai 9 soal sebagai duplikat;
   - verifikasi kunci harus memeriksa gambar, bukan teks.
   Import Center karena itu menandai duplikat berdasarkan prompt **+ gambar**, bukan prompt saja.
3. **Gambar sebagai data-URI base64.** 20 gambar berukuran 12.071–42.759 karakter (JPEG). Semuanya muat dalam batas sel Spreadsheet (50.000 karakter), tetapi yang terbesar (`Completed #31`, gir) berada di 85% batas. **Keputusan:** gambar baru yang diunggah/diimpor disimpan sebagai data-URI hanya bila ≤ ±45.000 karakter; bila lebih besar, file diunggah ke Drive dan sel hanya menyimpan URL berbagi-baca. Gambar yang sudah ada **tidak diubah** (keterkaitan gambar–soal dipertahankan persis).
4. **Soal tanpa verifikasi sistem.** File `soal.json` tidak membawa status verifikasi. Mengikuti Master Prompt Phase 5/7, soal existing hasil impor akan berstatus `NEEDS_VERIFICATION` di sistem baru dan hanya dapat tampil ke kandidat setelah admin memverifikasi lalu mempublikasikannya melalui UI (tersedia verifikasi massal agar mudah). Sesi yang sedang berjalan saat upgrade **tidak terpengaruh** (snapshot soal per sesi).

## 4. Pemetaan ke Model Data Baru

Setiap record `soal.json` dipetakan 1-ke-1 ke `ExamQuestions`:

`category` (nama) → `category_id` · `order` → `order` · `type` · `prompt` · `image_url` · `options` (array `{value,label}` → JSON) · `answer_key` · `answer_aliases` · poin default 1/0/0 · `active=true` · `verification_status` baru hasil migrasi.

Tidak ada soal yang dihapus atau diubah redaksinya oleh upgrade ini.
