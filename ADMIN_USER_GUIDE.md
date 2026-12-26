# ADMIN USER GUIDE — SUPRACO Exam Management & Assessment

Panduan administrator (HR) untuk mengelola seluruh ujian dari dashboard, tanpa coding, tanpa mengedit spreadsheet, tanpa SQL.

**Masuk:** buka aplikasi → **Masuk Admin** (atau tambahkan `?page=admin`) → menu **Ujian Online**.

---

## 1. Ringkasan

Kartu statistik (kandidat, kategori, soal, link aktif/belum dipakai, sedang berlangsung, selesai, menunggu review, nilai tertinggi) dan aktivitas terakhir. Semua angka diambil langsung dari database.

## 2. Konfigurasi Ujian

Atur nama ujian, proyek, deskripsi, instruksi peserta, tanggal mulai/berakhir, status aktif, dan apakah hasil boleh dipublikasikan. **Save Changes** menyimpan ke database. **Disable Exam / Publish** mengaktifkan atau menonaktifkan ujian untuk sesi baru. Pratinjau di bawah formulir menunjukkan persis tampilan kandidat. Perubahan hanya berlaku untuk sesi yang dimulai setelah disimpan.

## 3. Kategori

6 kategori awal: Pengetahuan Umum (10 mnt), HES (10 mnt), Completed (30 mnt), Padanan Hubungan (10 mnt), Matematika (20 mnt), Deret Angka (20 mnt) — kode CAT-01 s.d. CAT-06. Tambah/ubah/hapus, atur durasi, jumlah soal per sesi (0 = semua soal terbit), bobot, nilai minimum (info), instruksi kategori, pengacakan urutan soal/pilihan, dan status aktif. Mengubah durasi **tidak** memengaruhi sesi yang sedang berjalan.

## 4. Bank Soal

- **Soal Baru / Ubah:** pilih kategori, tipe (Pilihan Ganda / Isian / PG Bergambar), tulis pertanyaan, lampirkan gambar (unggah PNG/JPG kecil langsung, atau tautan URL), susun pilihan A–H, tentukan kunci, poin, urutan, penjelasan.
- **Duplikasi** membuat salinan berstatus Draf. **Hapus** ditolak bila soal pernah dijawab kandidat (nonaktifkan saja).
- Status: `Draf → Perlu Verifikasi → Terverifikasi → Terbit`. Soal hanya tampil ke kandidat bila **Terbit**. Mengubah isi soal terbit mengembalikannya ke Perlu Verifikasi.
- Centang beberapa soal untuk **verifikasi massal / terbitkan massal** di bilah atas.
- Tombol kaca pembesar: pratinjau soal persis seperti dilihat kandidat (kunci ditandai untuk admin).

Isian/esai dinilai otomatis dari kunci: tidak peka huruf besar/kecil, spasi dinormalisasi, koma desimal setara titik, pecahan (`14/3`) setara desimalnya, dan jawaban alternatif pada kolom “Jawaban alternatif diterima” (pisahkan dengan `|` atau baris baru).

## 5. Import Soal

1. **Unggah** satu file: DOCX, XLSX, CSV, PDF teks, atau gambar PNG/JPG. Seret-tempel (drag & drop) didukung. File `.doc` lama: simpan ulang sebagai `.docx` di Word terlebih dahulu.
2. **XLSX/CSV:** petakan kolom (Nomor, Pertanyaan, Pilihan A–E atau satu kolom pilihan, Kunci, Kategori, Poin). **DOCX/PDF/gambar:** sistem membaca nomor soal, pertanyaan, pilihan, kunci bila tertulis (“Kunci: B” / “Jawaban: 7”), dan gambar yang menempel pada soal.
3. **Pratinjau:** baca dan ubah setiap soal, perbaiki kunci/kategori, hapus yang tidak dipakai. Peringatan (duplikat, kunci kosong, gambar terlalu besar) tampil di atas daftar. **Sistem tidak pernah mengarang kunci jawaban.**
4. **Save as Draft** atau **Import Questions**: keduanya menyimpan dengan aman (divalidasi penuh di server terlebih dahulu) sebagai Draf/Perlu Verifikasi — tidak ada yang langsung terbit. Kemudian periksa di **Verifikasi Kunci**.
5. **Import Answer Key** (di halaman yang sama): unggah file kunci XLSX/CSV/DOCX/PDF, petakan kolom Nomor & Jawaban (atau otomatis dari dokumen), pilih kategori target, lalu **Terapkan**. Nomor soal dicocokkan dengan kolom urutan soal. Kunci yang cocok menjadi **Perlu Verifikasi**; yang tidak cocok/kosong/duplikat dilaporkan sebagai peringatan dan dilewati.

Keterbatasan jujur: gambar di dalam PDF tidak diekstrak otomatis (lampirkan manual pada soal), dan PDF hasil pindai memerlukan OCR (gunakan DOCX).

## 6. Verifikasi Kunci

Soal dan kunci resmi tampil berdampingan, termasuk gambar. Periksa kesesuaian **soal asli vs kunci impor**, ubah soal/kunci bila perlu, lalu **Verifikasi** → **Terbitkan**. Soal Deret Angka teksnya sama semua — yang membedakan gambar, jadi periksa gambarnya. Pada soal existing hasil impor awal, semua berstatus Perlu Verifikasi; gunakan verifikasi massal di Bank Soal setelah diperiksa.

## 7. Kandidat

Kelola kandidat ujian (nama, tempat/tanggal lahir, kontak, catatan, aktif/nonaktif). Lima kandidat BSP Production sudah terisi awal. Kandidat yang sudah memiliki link tidak dapat dihapus demi menjaga riwayat — nonaktifkan saja.

## 8. Link Ujian

- **Buat 6 Link** pada baris kandidat (tab Kandidat) atau formulir di tab ini: satu link unik per kategori aktif. Token kriptografis aman; hanya hash-nya yang tersimpan; **token hanya tampil sekali** — salin segera lewat tombol Salin.
- Setiap link hanya untuk satu kandidat + satu kategori, dapat diberi kedaluwarsa, dan hanya dapat memulai satu sesi pada satu perangkat/profil browser.
- **Batalkan** menutup akses. **Buka ulang** hanya untuk link yang belum pernah memulai sesi.
- **Reset Akses** menghapus sesi/jawaban/nilai link tersebut agar kandidat dapat memulai ulang; **alasan wajib** dan tercatat. Gunakan hanya bila benar-benar perlu (mis. perangkat kandidat berganti).
- Membuka halaman validasi link tidak mengunci kandidat; penguncian terjadi saat sesi dimulai.

## 9. Monitoring

Pantau sesi berjalan: kandidat, kategori yang sedang dikerjakan, sisa waktu (dari deadline server), jumlah terjawab, status. Filter nama/kategori/status. Tombol **Review** melompat ke jawaban kandidat tersebut.

## 10. Review Jawaban

1. Pilih kandidat + link, klik **Muat Jawaban**.
2. Tabel ringkasan per kategori: benar/salah/kosong, nilai, status penilaian.
3. Klik kategori untuk rincian per soal: hijau = benar, merah = salah, abu-abu = kosong, kuning = pernah dikoreksi admin. Terlihat jawaban kandidat, kunci resmi (+ alternatif diterima), poin, dan waktu jawaban.
4. **Koreksi:** pilih Tandai Benar/Salah atau poin khusus, isi **alasan (wajib)**, simpan. Nilai sebelum–sesudah, nama admin, dan waktu tercatat otomatis. Status “Disetujui” hasil kategori ikut batal bila nilai berubah.
5. **Nilai Ulang** menghitung ulang kategori dengan kunci terkini (alasan wajib). **Setujui Hasil** mengunci kategori sebagai sudah dinilai final.

## 11. Penilaian (Scoring)

Atur poin jawaban benar/salah/kosong **default untuk soal baru**, passing grade (%), dan pembulatan skor kategori. Skor tidak pernah di bawah 0. Isi poin salah negatif hanya bila disetujui sebagai negative marking. Setiap simpan menjadi **versi baru** dengan riwayat di bawahnya; sesi yang sudah dimulai tetap memakai konfigurasi saat sesi dibuat. Poin per soal (yang dipakai penilaian) diatur di Bank Soal. Bobot kategori diatur di tab Kategori.

## 12. Hasil & Ranking

Peringkat kandidat berdasarkan persentase total, dengan nilai per kategori, status lulus terhadap passing grade, dan jumlah kategori yang sudah disetujui. **Export Excel** mengunduh `.xlsx` nyata. **Export PDF / Cetak** membuka dialog cetak — pilih “Save as PDF”.

## 13. Audit Log

Seluruh aktivitas ujian (konfigurasi, soal, kunci, link, impor, koreksi nilai, penilaian ulang, persetujuan, reset) tercatat dengan aktor dan waktu. Tidak ada perubahan nilai tanpa jejak audit.

---

### Alur kerja yang disarankan untuk ujian BSP Production

1. Pastikan 100 soal existing berstatus **Terbit** (verifikasi massal setelah diperiksa, terutama prompt yang mengandung karakter rusak hasil konversi dokumen — perbaiki redaksinya di Bank Soal bila perlu).
2. Tab **Kandidat** → **Buat 6 Link** untuk kelima kandidat; salin dan bagikan satu link per kategori secara privat.
3. Pantau di **Monitoring**; bila kandidat terkunci di perangkat salah, gunakan **Reset Akses** dengan alasan yang jelas.
4. Setelah selesai, periksa di **Review Jawaban**, koreksi bila perlu, lalu **Setujui Hasil** per kategori.
5. Unduh laporan dari **Hasil & Ranking**.
