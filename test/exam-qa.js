// QA backend modul ujian — dijalankan melawan harness lokal (test/server.js di :8080).
// Memakai data simulasi terpisah (prefix QA-), tidak menyentuh data produksi.
const BASE = 'http://localhost:' + (process.env.QA_PORT || 8080) + '/rpc';
let passed = 0, failed = 0;
function ok(name, cond, extra) {
  if (cond) { passed++; console.log('✔', name); }
  else { failed++; console.log('✘', name, extra ? String(extra).slice(0, 300) : ''); }
}
async function rpc(action, data, token) {
  const r = await (await fetch(BASE, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, data: data || {}, token: token || null }) })).json();
  return r;
}
async function must(action, data, token) {
  const r = await rpc(action, data, token);
  if (!r.ok) throw new Error(action + ' gagal: ' + r.error);
  return r.data;
}
(async () => {
  try {
    await run();
  } catch (e) {
    failed++;
    console.log('✘ FATAL', e.message);
  }
  console.log('\nQA Ujian: ' + passed + ' lulus, ' + failed + ' gagal');
  process.exit(failed ? 1 : 0);
})();

async function run() {
  const login = await must('login', { email: 'admin@admin.com', password: 'admin123' });
  const TOK = login.token;
  ok('login admin', !!TOK);

  const data = await must('examAdminData', {}, TOK);
  ok('6 kategori ter-seed', data.categories.length === 6, data.categories.length);
  ok('5 kandidat BSP ter-seed', data.candidates.length >= 5 && data.candidates.some(c => c.name === 'Amat Kodri'), JSON.stringify(data.candidates.map(c => c.name)));
  ok('token_hash tidak terekspos di examAdminData', data.links.every(l => !('token_hash' in l)));

  const cat1 = data.categories.find(c => c.name === 'Pengetahuan Umum');
  const catHES = data.categories.find(c => c.name === 'HES');
  ok('CAT-01 Pengetahuan Umum', cat1 && cat1.code === 'CAT-01' && String(cat1.duration_minutes) === '10', JSON.stringify(cat1));

  // --- Soal: buat -> DRAFT, terbitkan tanpa verifikasi harus gagal ---
  const q1 = await must('examSaveQuestion', { question: { category_id: cat1.id, type: 'multiple_choice', prompt: 'QA-1 Lawannya hemat ialah ...', options: [{ value: 'A', label: 'A. murah' }, { value: 'B', label: 'B. kikir' }, { value: 'C', label: 'C. boros' }], answer_key: 'C', points_correct: 10, points_wrong: 0, points_empty: 0, order: 901, active: 'true' } }, TOK);
  ok('soal baru berstatus DRAFT', q1.verification_status === 'DRAFT', q1.verification_status);
  const pubEarly = await rpc('examPublishQuestion', { id: q1.id }, TOK);
  ok('publish sebelum verifikasi ditolak', !pubEarly.ok && /VERIFIED/.test(pubEarly.error), pubEarly.error);
  await must('examVerifyQuestion', { id: q1.id, status: 'VERIFIED' }, TOK);
  const pub1 = await must('examPublishQuestion', { id: q1.id }, TOK);
  ok('setelah verifikasi dapat diterbitkan', pub1.verification_status === 'PUBLISHED');

  // --- Soal esai numerik (alias desimal) ---
  const q2 = await must('examSaveQuestion', { question: { category_id: cat1.id, type: 'essay', prompt: 'QA-2 Isilah: 2, 4, 6, 8, 10, ...', answer_key: '14/3', answer_aliases: '4,67', points_correct: 10, points_wrong: -5, points_empty: 0, order: 902, active: 'true' } }, TOK);
  await must('examVerifyQuestion', { id: q2.id, status: 'VERIFIED' }, TOK);
  await must('examPublishQuestion', { id: q2.id }, TOK);
  ok('soal esai terbit', q2.id !== '');

  // --- Import transaksional: baris invalid -> tidak ada yang tersimpan ---
  const badImport = await rpc('examImportQuestions', { rows: [
    { category_id: cat1.id, type: 'multiple_choice', prompt: 'QA-IMP valid', options: [{ value: 'A', label: 'A. x' }, { value: 'B', label: 'B. y' }], answer_key: 'A', order: 910 },
    { category_id: 'tidak-ada', type: 'multiple_choice', prompt: 'QA-IMP invalid', options: [{ value: 'A', label: 'A. x' }, { value: 'B', label: 'B. y' }], answer_key: 'A' },
  ], source_file: 'qa-test.xlsx' }, TOK);
  ok('import dengan baris invalid ditolak utuh', !badImport.ok, JSON.stringify(badImport).slice(0, 200));
  const afterBad = await must('examAdminData', {}, TOK);
  ok('tidak ada soal invalid yang tersimpan', !afterBad.questions.some(q => q.prompt === 'QA-IMP valid'));

  // --- Import valid: 1 MC berkunci + 1 esai tanpa kunci ---
  const imp = await must('examImportQuestions', { rows: [
    { category_id: cat1.id, type: 'multiple_choice', prompt: 'QA-IMP MC berkunci', options: [{ value: 'A', label: 'A. satu' }, { value: 'B', label: 'B. dua' }], answer_key: 'B', order: 920 },
    { category_id: cat1.id, type: 'essay', prompt: 'QA-IMP esai tanpa kunci', answer_key: '', order: 921 },
  ], source_file: 'qa-docx.docx' }, TOK);
  ok('import valid 2 soal', imp.imported === 2 && imp.with_key === 1, JSON.stringify(imp));
  const afterImp = await must('examAdminData', {}, TOK);
  const impQ = afterImp.questions.find(q => q.prompt === 'QA-IMP MC berkunci');
  const impE = afterImp.questions.find(q => q.prompt === 'QA-IMP esai tanpa kunci');
  ok('impor berkunci = NEEDS_VERIFICATION', impQ && impQ.verification_status === 'NEEDS_VERIFICATION', impQ && impQ.verification_status);
  ok('impor tanpa kunci = DRAFT', impE && impE.verification_status === 'DRAFT', impE && impE.verification_status);

  // --- Apply answer key: cocokkan nomor urut; kunci salah pilihan -> peringatan, dilewati ---
  const keyRes = await must('examApplyAnswerKey', { category_id: cat1.id, rows: [{ number: 921, answer: '42' }, { number: 9999, answer: 'A' }, { number: 920, answer: 'Z' }] }, TOK);
  ok('answer key: 1 diterapkan, 2 peringatan', keyRes.applied === 1 && keyRes.warnings.length === 2, JSON.stringify(keyRes).slice(0, 300));
  const afterKey = await must('examAdminData', {}, TOK);
  const keyed = afterKey.questions.find(q => q.prompt === 'QA-IMP esai tanpa kunci');
  ok('kunci esai terpasang + NEEDS_VERIFICATION', keyed && keyed.answer_key === '42' && keyed.verification_status === 'NEEDS_VERIFICATION', JSON.stringify(keyed));

  // --- Kandidat + 6 link per kategori ---
  const cand = await must('examSaveCandidate', { candidate: { name: 'QA Kandidat Simulasi', birth_place: 'Uji', birth_date: '2000-01-01', email: 'qa@contoh.local', active: 'true' } }, TOK);
  ok('kandidat simulasi dibuat', !!cand.id);
  const links = await must('examCreateCandidateLinks', { candidate_id: cand.id, expires_at: '' }, TOK);
  ok('6 link unik dibuat', links.count === 6 && links.links[0].token && links.links[0].category_id, JSON.stringify(links.count));
  const link1 = links.links.find(l => l.category_id === cat1.id);
  const linkHES = links.links.find(l => l.category_id === catHES.id);
  ok('link per-kategori punya token berbeda', link1 && linkHES && link1.token !== linkHES.token);

  // --- Gating: kategori HES belum ada soal terbit -> examStart ditolak dengan pesan jelas ---
  const gate = await rpc('examStart', { token: linkHES.token, device_id: 'qa-device-1' });
  ok('kategori tanpa soal terbit: start ditolak', !gate.ok && /belum memiliki soal terbit/.test(gate.error), gate.error);

  // --- Alur kandidat (link Pengetahuan Umum) ---
  const init = await must('examInit', { token: link1.token, device_id: 'qa-device-1' });
  ok('examInit: ready + info kategori tunggal', init.status === 'ready' && init.categories.length === 1 && init.categories[0].id === cat1.id, JSON.stringify(init.categories));
  const started = await must('examStart', { token: link1.token, device_id: 'qa-device-1' });
  ok('examStart: deadline server terpasang', !!started.deadline && started.questions.length === 2, JSON.stringify(started.questions.map(q => q.id)));
  const deadline1 = started.deadline;
  ok('kunci jawaban tidak bocor ke kandidat', started.questions.every(q => !('answer_key' in q)));

  const wrongDevice = await rpc('examState', { token: link1.token, device_id: 'perangkat-lain' });
  ok('perangkat lain ditolak', !wrongDevice.ok, wrongDevice.error);

  await must('examSaveAnswer', { token: link1.token, device_id: 'qa-device-1', question_id: q1.id, answer: 'C' }, null);
  await must('examSaveAnswer', { token: link1.token, device_id: 'qa-device-1', question_id: q2.id, answer: '4,67' }, null);
  const refreshed = await must('examState', { token: link1.token, device_id: 'qa-device-1' });
  ok('refresh: jawaban & deadline tetap', refreshed.deadline === deadline1 && refreshed.answers[q1.id] === 'C', JSON.stringify(refreshed.answers));

  // Ubah timer kategori saat sesi berjalan -> deadline snapshot tidak berubah
  await must('examSaveCategory', { category: { id: cat1.id, name: cat1.name, code: cat1.code, duration_minutes: 99, question_count: cat1.question_count, weight: cat1.weight || 1, active: 'true', order: cat1.order } }, TOK);
  const afterTimer = await must('examState', { token: link1.token, device_id: 'qa-device-1' });
  ok('timer snapshot: deadline tidak berubah oleh edit kategori', afterTimer.deadline === deadline1, afterTimer.deadline);
  await must('examSaveCategory', { category: { id: cat1.id, name: cat1.name, code: cat1.code, duration_minutes: 10, question_count: cat1.question_count, weight: cat1.weight || 1, active: 'true', order: cat1.order } }, TOK);

  const finished = await must('examFinishCategory', { token: link1.token, device_id: 'qa-device-1', category_id: cat1.id });
  ok('finish kategori -> completed (link tunggal kategori)', finished.status === 'completed', finished.status);
  const init2 = await must('examInit', { token: link1.token, device_id: 'qa-device-1' });
  ok('examInit setelah selesai: status completed + ended', init2.status === 'completed' && !!init2.ended, JSON.stringify(init2).slice(0, 200));

  // --- Review: MC benar (+10), esai alias desimal benar (+10) ---
  const review = await must('examReviewData', { exam_link_id: link1.link_id }, TOK);
  const rc = review.categories.find(c => c.category.id === cat1.id);
  ok('review: 2 benar, skor 20/20', rc && rc.computed.correct === 2 && rc.computed.score === 20 && rc.computed.max_score === 20, JSON.stringify(rc && rc.computed));

  // --- Override tanpa alasan ditolak; dengan alasan mengubah skor + audit ---
  const noReason = await rpc('examOverrideAnswer', { exam_link_id: link1.link_id, category_id: cat1.id, question_id: q1.id, correct: 'false', reason: '' }, TOK);
  ok('override tanpa alasan ditolak', !noReason.ok, noReason.error);
  const ov = await must('examOverrideAnswer', { exam_link_id: link1.link_id, category_id: cat1.id, question_id: q1.id, correct: 'false', points: '-5', reason: 'QA: koreksi simulasi' }, TOK);
  ok('override mengubah skor 20 -> 5', ov.after.status === 'wrong' && ov.summary.score === 5, JSON.stringify(ov).slice(0, 300));
  const auditData = await must('examAdminData', {}, TOK);
  ok('audit override tercatat dengan sebelum/sesudah', auditData.audit.some(a => a.action === 'exam_answer_override' && /before/.test(a.detail) && /after/.test(a.detail)));

  // --- Persetujuan hasil ---
  await must('examApproveCategory', { exam_link_id: link1.link_id, category_id: cat1.id, status: 'approved' }, TOK);
  const review2 = await must('examReviewData', { exam_link_id: link1.link_id }, TOK);
  const rc2 = review2.categories.find(c => c.category.id === cat1.id);
  ok('hasil kategori disetujui', rc2.summary.review_status === 'approved');

  // --- Scoring versioning ---
  const sc = await must('examSaveScoring', { config: { default_points_correct: 10, default_points_wrong: -5, default_points_empty: 0, passing_grade: 55, rounding: 'int' }, note: 'QA simulasi' }, TOK);
  ok('scoring tersimpan sebagai versi baru', sc.version >= 2, JSON.stringify(sc));

  // --- Reset akses: alasan wajib; setelah reset sesi bersih ---
  const resetNoReason = await rpc('examResetLink', { id: link1.link_id, reason: '' }, TOK);
  ok('reset tanpa alasan ditolak', !resetNoReason.ok);
  await must('examResetLink', { id: link1.link_id, reason: 'QA reset simulasi' }, TOK);
  const init3 = await must('examInit', { token: link1.token, device_id: 'qa-device-2' });
  ok('setelah reset: ready di perangkat baru', init3.status === 'ready' && init3.bound_same, JSON.stringify(init3).slice(0, 200));

  // --- Keamanan: viewer tidak bisa membaca bank soal via list generik ---
  await must('save', { table: 'Users', record: { name: 'QA Viewer', email: 'qa-viewer@contoh.local', password: 'rahasia1', role: 'viewer', active: 'true' } }, TOK);
  const vLogin = await must('login', { email: 'qa-viewer@contoh.local', password: 'rahasia1' });
  const leak = await rpc('list', { table: 'ExamQuestions' }, vLogin.token);
  ok('viewer: list ExamQuestions ditolak', !leak.ok, JSON.stringify(leak).slice(0, 150));
  const leak2 = await rpc('examAdminData', {}, vLogin.token);
  ok('viewer: examAdminData ditolak', !leak2.ok);

  // --- Recruiter: tanpa kunci & tanpa token_hash ---
  await must('save', { table: 'Users', record: { name: 'QA Recruiter', email: 'qa-rec@contoh.local', password: 'rahasia2', role: 'recruiter', active: 'true' } }, TOK);
  const rLogin = await must('login', { email: 'qa-rec@contoh.local', password: 'rahasia2' });
  const rData = await must('examAdminData', {}, rLogin.token);
  ok('recruiter: answer_key disembunyikan', rData.questions.every(q => !('answer_key' in q) || q.answer_key === undefined));
  ok('recruiter: jawaban kandidat disembunyikan', Array.isArray(rData.answers) && rData.answers.length === 0);

  // --- Statistik ---
  const stats = await must('examStats', {}, TOK);
  ok('examStats terstruktur', stats && typeof stats.links_total === 'number' && 'pending_review' in stats, JSON.stringify(Object.keys(stats || {})));

  // --- Link lama (semua kategori) tetap berfungsi ---
  const legacy = await must('examCreateLink', { candidate_name: 'QA Legacy', candidate_email: 'qa-legacy@contoh.local' }, TOK);
  const legInit = await must('examInit', { token: legacy.token, device_id: 'qa-legacy-dev' });
  ok('link lama: 6 kategori tampil', legInit.categories.length === 6, String(legInit.categories.length));
  const legStart = await must('examStart', { token: legacy.token, device_id: 'qa-legacy-dev' });
  ok('link lama: sesi mulai di kategori pertama', legStart.status === 'started' && !!legStart.deadline, JSON.stringify(legStart).slice(0, 200));
}
