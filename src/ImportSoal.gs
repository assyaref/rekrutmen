/** Jalankan sekali dari editor. Unggah soal.json ke Google Drive dulu. */
function imporSoalUjian() {
  ensureSetup_();
  if (readAll_('ExamQuestions').length) throw new Error('ExamQuestions sudah berisi. Kosongkan barisnya (selain judul) sebelum impor ulang.');
  const it = DriveApp.getFilesByName('soal.json');
  if (!it.hasNext()) throw new Error('soal.json tidak ditemukan di Drive.');
  const rows = JSON.parse(it.next().getBlob().getDataAsString());
  const ids = {};
  examCategories_(true).forEach(function (c) { ids[c.name] = c.id; });
  rows.forEach(function (q) { if (!ids[q.category]) throw new Error('Kategori tidak ada: ' + q.category); });
  rows.forEach(function (q) {
    q.category_id = ids[q.category];
    delete q.category;
    q.options = q.options.length ? JSON.stringify(q.options) : '';
    q.points_correct = 1; q.points_wrong = 0; q.points_empty = 0; q.active = 'true';
    upsert_('ExamQuestions', q);
  });
  Logger.log(rows.length + ' soal diimpor');
}
