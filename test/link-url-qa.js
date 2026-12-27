// QA sistem Link Ujian: audit action frontend↔backend + examGetLinkUrl, rotasi token,
// cache-expiry durability, isolasi kandidat/kategori, status kedaluwarsa/selesai/batal, audit log.
// Membutuhkan harness lokal: node test/server.js (port 8080). Data memakai prefix QA-Link-.
const fs = require('fs');
const path = require('path');
const HOST = 'http://localhost:' + (process.env.QA_PORT || 8080);
const BASE = HOST + '/rpc';
const SRC = path.join(__dirname, '..', 'src');
let passed = 0, failed = 0;
function ok(name, cond, extra) {
  if (cond) { passed++; console.log('✔', name); }
  else { failed++; console.log('✘', name, extra !== undefined ? String(extra).slice(0, 280) : ''); }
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
async function testCtl(url, body) {
  const r = await (await fetch(HOST + url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json();
  if (!r.ok) throw new Error(url + ' gagal: ' + r.error);
  return r.data || r;
}

/* ---------- A. Audit statis: action frontend ⊆ action backend ---------- */
function auditStatis() {
  const code = fs.readFileSync(path.join(SRC, 'Code.gs'), 'utf8');
  const backend = new Set([...code.matchAll(/^\s{2}([A-Za-z]\w*):\s*function\s*\(/gm)].map(m => m[1]));
  const feSrc = ['App.html', 'Template.html'].map(n => fs.readFileSync(path.join(SRC, n), 'utf8')).join('\n');
  const frontend = new Set([...feSrc.matchAll(/(?:\bcall|this\.api)\(\s*'([A-Za-z]\w*)'/g)].map(m => m[1]));
  ok('backend mendaftarkan examGetLinkUrl', backend.has('examGetLinkUrl'), [...backend].join(','));
  const missing = [...frontend].filter(a => !backend.has(a));
  ok('semua action frontend terdaftar di backend (' + frontend.size + ' action dipanggil)', missing.length === 0, 'hilang: ' + missing.join(','));
  const backendOnly = [...backend].filter(a => !frontend.has(a));
  console.log('ℹ action backend tanpa pemanggil frontend:', backendOnly.join(', ') || '-');
  ok('tidak ada pemanggilan $set (API Vue 2, tidak ada di Vue 3)', !feSrc.includes('$set('));
  ok('tidak ada klaim token 32-bit di UI', !/32-bit/.test(feSrc));
  ok('TTL cache token tidak melebihi maksimum GAS (21600 dtk)', !/exam_link_[^;\n]*86400/.test(code));
  return { backend, frontend };
}

(async () => {
  const { backend } = auditStatis();
  try { await run(backend); }
  catch (e) { failed++; console.log('✘ FATAL', e.message); }
  console.log('\nQA Link Ujian: ' + passed + ' lulus, ' + failed + ' gagal');
  process.exit(failed ? 1 : 0);
})();

async function run(backend) {
  const SUF = Date.now().toString(36);
  const login = await must('login', { email: 'admin@admin.com', password: 'admin123' });
  const TOK = login.token;
  ok('login admin harness', !!TOK);

  const data0 = await must('examAdminData', {}, TOK);
  const cat1 = data0.categories.find(c => c.active === 'true') || data0.categories[0];
  ok('kategori aktif tersedia untuk QA', !!cat1, JSON.stringify(data0.categories.map(c => c.name)));

  // Kandidat QA tiruan Amat Kodri & Erpan Atani (unik per run agar idempoten)
  const candA = await must('examSaveCandidate', { candidate: { name: 'QA-Link Amat Kodri ' + SUF, email: 'qa-amat-' + SUF + '@contoh.local', active: 'true' } }, TOK);
  const candB = await must('examSaveCandidate', { candidate: { name: 'QA-Link Erpan Atani ' + SUF, email: 'qa-erpan-' + SUF + '@contoh.local', active: 'true' } }, TOK);

  // --- Generate: token 256-bit hex unik per (kandidat,kategori) ---
  const linksA = await must('examCreateCandidateLinks', { candidate_id: candA.id, category_ids: [cat1.id], expires_at: '' }, TOK);
  ok('generate 1 link kategori terpilih', linksA.count === 1 && linksA.links.length === 1, JSON.stringify(linksA).slice(0, 200));
  const linkA = linksA.links[0];
  ok('token 64 hex (256-bit)', /^[0-9a-f]{64}$/.test(linkA.token), linkA.token);
  const linksB = await must('examCreateCandidateLinks', { candidate_id: candB.id, category_ids: [cat1.id], expires_at: '' }, TOK);
  const linkB = linksB.links[0];
  ok('token antar-kandidat berbeda', linkB.token !== linkA.token);

  // --- examInit: token hanya membuka sesi pemiliknya & kategorinya ---
  const initA = await must('examInit', { token: linkA.token, device_id: 'qa-link-dev' });
  ok('examInit A: nama A + hanya kategori link A', initA.candidate_name === candA.name && initA.categories.length === 1 && initA.categories[0].id === cat1.id, JSON.stringify(initA).slice(0, 200));
  const initB = await must('examInit', { token: linkB.token, device_id: 'qa-link-dev' });
  ok('examInit B: nama B (tidak tertukar dengan A)', initB.candidate_name === candB.name, initB.candidate_name);

  // Kandidat seed produksi lokal (Amat Kodri / Erpan Atani) bila ada di db harness
  const amat = data0.candidates.find(c => c.name === 'Amat Kodri');
  const erpan = data0.candidates.find(c => c.name === 'Erpan Atani');
  if (amat && erpan) {
    const la = await must('examCreateCandidateLinks', { candidate_id: amat.id, category_ids: [cat1.id], expires_at: '' }, TOK);
    const lb = await must('examCreateCandidateLinks', { candidate_id: erpan.id, category_ids: [cat1.id], expires_at: '' }, TOK);
    const ia = await must('examInit', { token: la.links[0].token, device_id: 'qa-link-dev' });
    const ib = await must('examInit', { token: lb.links[0].token, device_id: 'qa-link-dev' });
    ok('seed Amat Kodri hanya membuka namanya', ia.candidate_name === 'Amat Kodri' && ia.categories[0].id === cat1.id);
    ok('seed Erpan Atani hanya membuka namanya', ib.candidate_name === 'Erpan Atani' && ia.candidate_name !== ib.candidate_name);
    const ga = await must('examGetLinkUrl', { id: la.links[0].link_id }, TOK);
    ok('examGetLinkUrl seed Amat: candidate_id cocok', ga.candidate_id === amat.id && ga.category_id === cat1.id, JSON.stringify(ga).slice(0, 200));
  } else {
    console.log('ℹ kandidat seed Amat Kodri/Erpan Atani tidak ada di db harness — dilewati (tiruan QA tetap diuji)');
  }

  // --- Retrieve: URL asli stabil, tidak berotasi saat disalin ---
  const g1 = await must('examGetLinkUrl', { id: linkA.link_id }, TOK);
  ok('examGetLinkUrl: token sama dengan saat generate', g1.token === linkA.token, JSON.stringify(g1).slice(0, 200));
  ok('examGetLinkUrl: relasi kandidat+kategori benar (by ID)', g1.candidate_id === candA.id && g1.category_id === cat1.id && g1.candidate_name === candA.name && g1.category_name === cat1.name, JSON.stringify(g1).slice(0, 250));
  ok('examGetLinkUrl: usable=true untuk link aktif', g1.usable === true && g1.status === 'active', JSON.stringify(g1).slice(0, 200));
  const g2 = await must('examGetLinkUrl', { id: linkA.link_id }, TOK);
  ok('salin berulang tidak membuat token baru', g2.token === g1.token);

  // --- Durability: cache token kedaluwarsa/dihapus -> URL tetap dapat diambil ---
  await testCtl('/__test_cache', { op: 'clearPrefix', key: 'exam_link_' });
  const g3 = await must('examGetLinkUrl', { id: linkA.link_id }, TOK);
  ok('setelah cache dihapus: URL asli tetap sama (deterministik)', g3.token === linkA.token, JSON.stringify(g3).slice(0, 200));

  // --- Validasi input & otorisasi ---
  const noId = await rpc('examGetLinkUrl', {}, TOK);
  ok('id kosong ditolak eksplisit', !noId.ok && /wajib diisi/.test(noId.error), noId.error);
  const badId = await rpc('examGetLinkUrl', { id: 'tidak-ada-' + SUF }, TOK);
  ok('id tidak ditemukan ditolak', !badId.ok && /tidak ditemukan/.test(badId.error), badId.error);
  const anon = await rpc('examGetLinkUrl', { id: linkA.link_id }, null);
  ok('tanpa sesi ditolak (auth)', !anon.ok && (anon.auth === true || /sesi/i.test(anon.error)), JSON.stringify(anon));
  await must('save', { table: 'Users', record: { name: 'QA Link Viewer ' + SUF, email: 'qa-link-viewer-' + SUF + '@contoh.local', password: 'rahasia1', role: 'viewer', active: 'true' } }, TOK);
  const vLogin = await must('login', { email: 'qa-link-viewer-' + SUF + '@contoh.local', password: 'rahasia1' });
  const vTry = await rpc('examGetLinkUrl', { id: linkA.link_id }, vLogin.token);
  ok('viewer tidak dapat mengambil URL', !vTry.ok && /tidak memiliki akses/.test(vTry.error), vTry.error);

  // --- Cancelled (revoked) lalu reopen: token lama wajib mati ---
  await must('examSetLinkStatus', { id: linkB.link_id, status: 'cancelled' }, TOK);
  const initBCancel = await must('examInit', { token: linkB.token, device_id: 'qa-link-dev' });
  ok('link dibatalkan: examInit ended', !!initBCancel.ended && /dibatalkan/.test(initBCancel.ended), JSON.stringify(initBCancel).slice(0, 200));
  const gCancel = await must('examGetLinkUrl', { id: linkB.link_id }, TOK);
  ok('link dibatalkan: examGetLinkUrl usable=false', gCancel.usable === false && gCancel.status === 'cancelled', JSON.stringify(gCancel).slice(0, 200));
  await must('examSetLinkStatus', { id: linkB.link_id, status: 'active' }, TOK);
  const oldAfterReopen = await rpc('examInit', { token: linkB.token, device_id: 'qa-link-dev' });
  ok('reopen memutar token: token lama tidak valid', !oldAfterReopen.ok && /tidak valid/.test(oldAfterReopen.error), oldAfterReopen.error);
  const gB2 = await must('examGetLinkUrl', { id: linkB.link_id }, TOK);
  ok('reopen: token baru berbeda & aktif', gB2.token !== linkB.token && gB2.usable === true, JSON.stringify(gB2).slice(0, 200));

  // --- Expired & completed (baris seed harness) ---
  const past = new Date(Date.now() - 3600e3).toISOString();
  const expRow = await testCtl('/__test_seed', { op: 'linkRow', record: { candidate_id: candA.id, candidate_name: candA.name, candidate_email: '', status: 'active', device_id: '', category_id: cat1.id, category_name: cat1.name, expires_at: past, created_by: 'qa' } });
  const initExp = await must('examInit', { token: expRow.token, device_id: 'qa-link-dev' });
  ok('link kedaluwarsa: examInit ended', !!initExp.ended && /kedaluwarsa/.test(initExp.ended), JSON.stringify(initExp).slice(0, 200));
  const gExp = await must('examGetLinkUrl', { id: expRow.id }, TOK);
  ok('link kedaluwarsa: usable=false status expired', gExp.usable === false && gExp.status === 'expired', JSON.stringify(gExp).slice(0, 200));

  const doneRow = await testCtl('/__test_seed', { op: 'linkRow', record: { candidate_id: candA.id, candidate_name: candA.name, candidate_email: '', status: 'completed', device_id: 'qa-dev', category_id: cat1.id, category_name: cat1.name, expires_at: '', created_by: 'qa' } });
  const initDone = await must('examInit', { token: doneRow.token, device_id: 'qa-link-dev' });
  ok('link completed tidak dapat dipakai ulang', initDone.status === 'completed' && !!initDone.ended, JSON.stringify(initDone).slice(0, 200));
  const gDone = await must('examGetLinkUrl', { id: doneRow.id }, TOK);
  ok('link completed: usable=false', gDone.usable === false && gDone.status === 'completed', JSON.stringify(gDone).slice(0, 200));

  // --- Reset akses: sesi+jawaban bersih, token berotasi, alasan wajib ---
  await testCtl('/__test_seed', { op: 'sessionRow', link_id: linkA.link_id, category_id: cat1.id, question_id: 'q-qa-link' });
  const beforeReset = await must('examAdminData', {}, TOK);
  ok('seed sesi+jawaban ada sebelum reset', beforeReset.sessions.some(s => s.exam_link_id === linkA.link_id) && beforeReset.answers.some(a => a.exam_link_id === linkA.link_id));
  const noReason = await rpc('examResetLink', { id: linkA.link_id, reason: '' }, TOK);
  ok('reset tanpa alasan ditolak', !noReason.ok && /alasan/i.test(noReason.error), noReason.error);
  await must('examResetLink', { id: linkA.link_id, reason: 'QA link-url: rotasi token' }, TOK);
  const afterReset = await must('examAdminData', {}, TOK);
  ok('reset menghapus sesi & jawaban link', !afterReset.sessions.some(s => s.exam_link_id === linkA.link_id) && !afterReset.answers.some(a => a.exam_link_id === linkA.link_id));
  ok('examAdminData tetap menyembunyikan token_hash', afterReset.links.every(l => !('token_hash' in l)));
  const oldAfterReset = await rpc('examInit', { token: linkA.token, device_id: 'qa-link-dev' });
  ok('reset memutar token: token lama tidak valid', !oldAfterReset.ok && /tidak valid/.test(oldAfterReset.error), oldAfterReset.error);
  const gA2 = await must('examGetLinkUrl', { id: linkA.link_id }, TOK);
  ok('reset: token baru berbeda dari semula', gA2.token !== linkA.token && /^[0-9a-f]{64}$/.test(gA2.token), JSON.stringify(gA2).slice(0, 200));
  const initA2 = await must('examInit', { token: gA2.token, device_id: 'qa-link-dev-2' });
  ok('reset: kandidat dapat memulai ulang dengan token baru', initA2.status === 'ready' && initA2.candidate_name === candA.name && initA2.bound_same === true, JSON.stringify(initA2).slice(0, 200));
  const rowA2 = afterReset.links.find(l => l.id === linkA.link_id);
  ok('baris link menyimpan token_version', !!rowA2 && 'token_version' in rowA2, JSON.stringify(rowA2).slice(0, 200));

  // --- Link legacy (token acak lama, hanya hash di DB) ---
  const legacy = await testCtl('/__test_seed', { op: 'legacyLink', candidate_id: candA.id, candidate_name: candA.name, category_id: cat1.id, category_name: cat1.name });
  const gLeg1 = await must('examGetLinkUrl', { id: legacy.id }, TOK);
  ok('legacy: URL dipulihkan dari cache saat masih ada', gLeg1.token === legacy.token, JSON.stringify(gLeg1).slice(0, 200));
  await testCtl('/__test_cache', { op: 'del', key: 'exam_link_' + legacy.id });
  const gLeg2 = await rpc('examGetLinkUrl', { id: legacy.id }, TOK);
  ok('legacy tanpa cache: error jelas, BUKAN URL palsu/token baru diam-diam', !gLeg2.ok && /tidak dapat dipulihkan/.test(gLeg2.error), gLeg2.error);
  await must('examResetLink', { id: legacy.id, reason: 'QA: migrasi legacy ke token deterministik' }, TOK);
  const gLeg3 = await must('examGetLinkUrl', { id: legacy.id }, TOK);
  ok('legacy setelah reset: token deterministik baru berfungsi', gLeg3.token !== legacy.token && gLeg3.usable === true, JSON.stringify(gLeg3).slice(0, 200));
  const legOld = await rpc('examInit', { token: legacy.token, device_id: 'qa-link-dev' });
  ok('legacy: token lama mati setelah reset', !legOld.ok && /tidak valid/.test(legOld.error), legOld.error);

  // --- Audit log: pengambilan & reset tercatat, tanpa token di detail ---
  const tail = await must('examAdminData', {}, TOK);
  const getLogs = tail.audit.filter(a => a.action === 'exam_get_link_url');
  ok('audit exam_get_link_url tercatat per link', getLogs.some(a => a.target_id === linkA.link_id) && getLogs.length >= 3, JSON.stringify(getLogs.slice(0, 3)).slice(0, 250));
  ok('audit exam_reset_link tercatat dengan alasan', tail.audit.some(a => a.action === 'exam_reset_link' && /rotasi token/.test(a.detail)), JSON.stringify(tail.audit.filter(a => a.action === 'exam_reset_link')).slice(0, 250));
  const knownTokens = [linkA.token, gA2.token, linkB.token, gB2.token, legacy.token, gLeg3.token];
  ok('tidak ada token plaintext di audit log', tail.audit.every(a => !knownTokens.some(t => t && String(a.detail || '').includes(t))));
  ok('backend examGetLinkUrl terdaftar (dispatcher)', backend.has('examGetLinkUrl'));
}
