/**
 * ============================================================
 *  APLIKASI REKRUTMEN - Backend Google Apps Script
 *  Database : Google Spreadsheet
 *  File CV  : Google Drive
 * ============================================================
 */
const SPREADSHEET_ID = '1mMQxGKMR0idaMDdMWx4H9v41Y1VITUYeydi1j65m-dI';
const DRIVE_FOLDER_ID = '1YkZb0yuUhwkswuy6hj983VuatNvWcPfx';
const SESSION_SECONDS = 21600; // 6 jam (maksimum CacheService)
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_EXT = ['pdf', 'doc', 'docx', 'jpg', 'jpeg', 'png', 'odt', 'rtf', 'txt'];

const SCHEMA = {
  Settings: ['key', 'value'],
  Users: ['id', 'name', 'email', 'password', 'role', 'active', 'must_change_password', 'created_at', 'updated_at'],
  Jobs: ['id', 'title', 'department', 'location', 'type', 'salary', 'quota', 'deadline', 'status', 'description', 'requirements', 'created_at', 'updated_at'],
  Stages: ['id', 'name', 'color', 'order', 'is_final'],
  FormFields: ['id', 'label', 'key', 'type', 'options', 'placeholder', 'required', 'order', 'active'],
  Candidates: ['id', 'job_id', 'name', 'email', 'phone', 'stage_id', 'rating', 'answers', 'cv_url', 'cv_file_id', 'cv_name', 'source', 'notes', 'created_at', 'updated_at'],
  Interviews: ['id', 'candidate_id', 'title', 'datetime', 'duration', 'interviewer', 'location', 'status', 'score', 'feedback', 'created_at', 'updated_at'],
  Master: ['id', 'type', 'value', 'order'],
  EmailTemplates: ['id', 'name', 'trigger', 'subject', 'body', 'active'],
  Activity: ['id', 'candidate_id', 'user', 'action', 'detail', 'created_at'],
  ExamCategories: ['id', 'name', 'duration_minutes', 'question_count', 'type_rules', 'order', 'active', 'code', 'instructions', 'weight', 'min_score', 'random_questions', 'random_options'],
  ExamQuestions: ['id', 'category_id', 'type', 'prompt', 'image_url', 'options', 'answer_key', 'answer_aliases', 'points_correct', 'points_wrong', 'points_empty', 'order', 'active', 'verification_status', 'explanation', 'verified_by', 'verified_at', 'admin_note', 'source_file'],
  ExamLinks: ['id', 'candidate_id', 'candidate_name', 'candidate_email', 'token_hash', 'token_version', 'status', 'device_id', 'device_bound_at', 'started_at', 'expires_at', 'created_by', 'created_at', 'updated_at', 'category_id', 'category_name'],
  ExamSessions: ['id', 'exam_link_id', 'status', 'device_id', 'current_category', 'category_state', 'started_at', 'expires_at', 'finished_at', 'updated_at', 'scoring_version'],
  ExamAnswers: ['id', 'exam_link_id', 'session_id', 'category_id', 'question_id', 'answer', 'answered_at', 'accepted'],
  ExamScores: ['id', 'exam_link_id', 'session_id', 'category_id', 'correct', 'wrong', 'empty', 'score', 'max_score', 'finalized_at', 'review_status', 'reviewed_by', 'reviewed_at'],
  ExamAudit: ['id', 'actor', 'action', 'target_id', 'detail', 'created_at'],
  ExamCandidates: ['id', 'name', 'birth_place', 'birth_date', 'email', 'phone', 'active', 'notes', 'created_at', 'updated_at'],
  ExamReviews: ['id', 'exam_link_id', 'session_id', 'category_id', 'question_id', 'override_correct', 'override_points', 'note', 'reason', 'actor', 'created_at', 'updated_at'],
  ExamScoringVersions: ['id', 'version', 'config', 'note', 'created_by', 'created_at'],
};

// Tabel yang boleh ditulis lewat API generik & role yang diizinkan
const WRITE_ROLES = {
  Jobs: ['admin', 'recruiter'],
  Candidates: ['admin', 'recruiter'],
  Interviews: ['admin', 'recruiter'],
  Stages: ['admin'],
  FormFields: ['admin'],
  Master: ['admin'],
  EmailTemplates: ['admin'],
  Users: ['admin'],
};
const PRIVATE_SETTING_KEYS = ['admin_notify_email'];

// Fitur yang bisa diaktifkan/nonaktifkan dari Pengaturan → Fitur & Modul (default: aktif)
const FEATURE_KEYS = [
  'careers_enabled', 'applications_enabled', 'cv_upload_enabled', 'show_benefits', 'show_cta',
  'module_interviews', 'module_rating', 'module_notes', 'module_export', 'module_email_manual',
];
function feature_(settings, key) { return String(settings[key] === undefined ? 'true' : settings[key]).toLowerCase() !== 'false'; }

/* ======================= WEB APP ======================= */
function doGet(e) {
  ensureSetup_();
  const s = getSettings_();
  return HtmlService.createTemplateFromFile('Index').evaluate()
    .setTitle(s.company_name ? 'Karir · ' + s.company_name : 'Rekrutmen')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/**
 * Endpoint HTTP untuk frontend yang di-hosting di luar Apps Script (mis. Vercel).
 * Frontend mengirim POST dengan Content-Type text/plain (tanpa preflight CORS)
 * berisi JSON {action, data, token}; respons berupa JSON hasil api().
 */
function doPost(e) {
  let req = {};
  try { req = JSON.parse((e && e.postData && e.postData.contents) || '{}'); }
  catch (err) { req = {}; }
  return ContentService.createTextOutput(JSON.stringify(api(req)))
    .setMimeType(ContentService.MimeType.JSON);
}

function include(name) {
  return HtmlService.createHtmlOutputFromFile(name).getContent();
}

/** Satu pintu untuk semua panggilan dari frontend. */
function api(req) {
  try {
    req = req || {};
    const action = req.action;
    const data = req.data || {};
    ensureSetup_();
    if (PUBLIC_ACTIONS[action]) return { ok: true, data: PUBLIC_ACTIONS[action](data) };
    const user = getSessionUser_(req.token);
    if (!user) return { ok: false, auth: true, error: 'Sesi berakhir, silakan login kembali.' };
    const fn = PRIVATE_ACTIONS[action];
    if (!fn) throw new Error('Aksi tidak dikenal: ' + action);
    return { ok: true, data: fn(data, user) };
  } catch (err) {
    return { ok: false, error: (err && err.message) || String(err) };
  }
}

/* ======================= PUBLIC ======================= */
const PUBLIC_ACTIONS = {
  publicData: function () {
    const settings = getSettings_();
    PRIVATE_SETTING_KEYS.forEach(function (k) { delete settings[k]; });
    const today = todayStr_();
    const careersOn = feature_(settings, 'careers_enabled');
    const jobs = !careersOn ? [] : readAll_('Jobs').filter(function (j) {
      return j.status === 'Open' && (!j.deadline || String(j.deadline).slice(0, 10) >= today);
    }).map(function (j) { return j; });
    return {
      settings: settings,
      jobs: jobs,
      fields: sortByOrder_(readAll_('FormFields').filter(function (f) { return isTrue_(f.active); })),
      masters: sortByOrder_(readAll_('Master')),
      appUrl: appUrl_(),
    };
  },

  apply: function (d) {
    if (d.website) return { id: 'ok' }; // honeypot anti-bot
    const fs = getSettings_();
    if (!feature_(fs, 'careers_enabled') || !feature_(fs, 'applications_enabled')) {
      throw new Error('Penerimaan lamaran sedang ditutup.');
    }
    if (!feature_(fs, 'cv_upload_enabled')) d.file = null;
    const job = findById_('Jobs', d.job_id);
    if (!job || job.status !== 'Open') throw new Error('Lowongan tidak tersedia.');
    const name = String(d.name || '').trim();
    const email = String(d.email || '').trim().toLowerCase();
    if (!name) throw new Error('Nama wajib diisi.');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Email tidak valid.');
    const settings = getSettings_();
    const answers = d.answers || {};
    readAll_('FormFields').filter(function (f) { return isTrue_(f.active) && isTrue_(f.required); })
      .forEach(function (f) {
        const v = answers[f.key];
        if (v === undefined || v === null || String(v).trim() === '' || (Array.isArray(v) && !v.length)) {
          throw new Error('"' + f.label + '" wajib diisi.');
        }
      });
    if (feature_(settings, 'cv_upload_enabled') && isTrue_(settings.cv_required) && !(d.file && d.file.data)) throw new Error('CV wajib diunggah.');
    const dup = readAll_('Candidates').some(function (c) {
      return String(c.email).toLowerCase() === email && c.job_id === job.id;
    });
    if (dup) throw new Error('Anda sudah melamar posisi ini dengan email tersebut.');

    const file = d.file && d.file.data ? saveFile_(d.file, job.title, name) : {};
    const firstStage = sortByOrder_(readAll_('Stages'))[0] || {};
    const cand = upsert_('Candidates', {
      job_id: job.id, name: name, email: email, phone: String(d.phone || '').trim(),
      stage_id: firstStage.id || '', rating: '', answers: JSON.stringify(answers),
      cv_url: file.cv_url || '', cv_file_id: file.cv_file_id || '', cv_name: file.cv_name || '',
      source: d.source || 'Website Karir', notes: '',
    });
    logActivity_(cand.id, 'Pelamar', 'Melamar', job.title);
    sendTemplate_('apply', cand);
    if (settings.admin_notify_email) {
      try {
        MailApp.sendEmail({
          to: settings.admin_notify_email,
          subject: '[Lamaran Baru] ' + name + ' - ' + job.title,
          htmlBody: 'Lamaran baru masuk.<br><b>Nama:</b> ' + esc_(name) + '<br><b>Email:</b> ' + esc_(email) +
            '<br><b>Posisi:</b> ' + esc_(job.title) + (file.cv_url ? '<br><a href="' + file.cv_url + '">Lihat CV</a>' : ''),
          name: settings.email_from_name || settings.company_name || 'Rekrutmen',
        });
      } catch (e) { /* abaikan kegagalan email */ }
    }
    return { id: cand.id };
  },

  /** Logo dari Google Drive dikirim sebagai data URI (tetap tampil walau file tidak dibagikan publik). */
  logo: function () {
    const url = String(getSettings_().logo_url || '');
    const m = url.match(/(?:\/d\/|[?&]id=)([\w-]{20,})/);
    if (!m) return '';
    const cache = CacheService.getScriptCache();
    const key = 'logo_' + m[1];
    const hit = cache.get(key);
    if (hit) return hit;
    const blob = DriveApp.getFileById(m[1]).getBlob();
    const bytes = blob.getBytes();
    if (bytes.length > 2 * 1024 * 1024) throw new Error('File logo terlalu besar (maks 2 MB).');
    const mime = blob.getContentType() || 'image/png';
    if (mime.indexOf('image/') !== 0) throw new Error('File logo harus berupa gambar.');
    const uri = 'data:' + mime + ';base64,' + Utilities.base64Encode(bytes);
    if (uri.length < 95000) cache.put(key, uri, 21600);
    return uri;
  },

  login: function (d) {
    const email = String(d.email || '').trim().toLowerCase();
    checkLoginRateLimit_(email);
    const user = readAll_('Users').filter(function (u) { return String(u.email).toLowerCase() === email; })[0];
    if (!user || !isTrue_(user.active) || !checkPassword_(String(d.password || ''), user.password)) {
      Utilities.sleep(600);
      recordLoginFail_(email);
      throw new Error('Email atau password salah.');
    }
    clearLoginAttempts_(email);
    const token = Utilities.getUuid() + Utilities.getUuid();
    const safe = publicUser_(user);
    CacheService.getScriptCache().put('sess_' + token, JSON.stringify(safe), SESSION_SECONDS);
    return { token: token, user: Object.assign({}, safe, { must_change_password: isTrue_(user.must_change_password) }), must_change_password: isTrue_(user.must_change_password) };
  },
};

/* ======================= EXAM: HELPERS ======================= */
const EXAM_TYPES = ['multiple_choice', 'essay', 'image_multiple_choice'];
const EXAM_STATUSES = ['DRAFT', 'NEEDS_VERIFICATION', 'VERIFIED', 'PUBLISHED', 'ARCHIVED'];

function examHash_(token) {
  return hash_(String(token || ''), 'exam-link-v1');
}
function examFindLink_(token) {
  const h = examHash_(token);
  return readAll_('ExamLinks').filter(function (l) { return l.token_hash === h; })[0] || null;
}
function examCategories_(includeInactive) {
  const cats = readAll_('ExamCategories');
  return sortByOrder_(cats.filter(function (c) { return includeInactive || isTrue_(c.active); }));
}
function examRandomToken_() {
  return Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
}
function examSecret_() {
  const props = PropertiesService.getScriptProperties();
  let secret = props.getProperty('EXAM_LINK_SECRET');
  if (!secret) {
    secret = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
    props.setProperty('EXAM_LINK_SECRET', secret);
  }
  return secret;
}
function examDeterministicToken_(linkId, version) {
  return hash_(String(linkId || '') + '|' + String(version || '1'), 'exam-link-det-v1-' + examSecret_());
}
function examJson_(v, fallback) {
  try { return JSON.parse(v || ''); } catch (e) { return fallback; }
}
function examNowMs_() { return new Date().getTime(); }
function examDateMs_(v) { const t = new Date(v).getTime(); return isNaN(t) ? 0 : t; }
function examIso_(ms) { return new Date(ms == null ? examNowMs_() : ms).toISOString(); }
function examLog_(actor, action, target, detail) {
  upsert_('ExamAudit', { actor: actor || 'system', action: action, target_id: target || '', detail: detail || '' });
}
function examFindSession_(linkId) {
  return readAll_('ExamSessions').filter(function (s) { return s.exam_link_id === linkId; })[0] || null;
}
function examLinkState_(link, session, allowEnded) {
  if (!link) throw new Error('Link ujian tidak valid.');
  if (link.status === 'cancelled') throw new Error('Link ujian sudah dibatalkan.');
  if (!allowEnded && ['completed', 'expired'].indexOf(link.status) >= 0) throw new Error('Link ujian sudah tidak dapat digunakan.');
  if (!allowEnded && link.expires_at && examDateMs_(link.expires_at) <= examNowMs_()) throw new Error('Link ujian telah kedaluwarsa.');
  if (!allowEnded && session && ['completed', 'expired', 'cancelled'].indexOf(session.status) >= 0) throw new Error('Sesi ujian telah berakhir.');
}
function examConfig_() {
  const s = getSettings_();
  return {
    exam_title: s.exam_title || 'Ujian Online Skill & Kompetensi',
    exam_project: s.exam_project || 'BSP Production — SUPRACO',
    exam_description: s.exam_description || '',
    exam_instructions: s.exam_instructions || 'Jawab semua soal dengan teliti. Timer setiap kategori berjalan sejak tombol Mulai ditekan dan tidak dapat diulang. Pastikan koneksi internet Anda stabil.',
    exam_start_at: s.exam_start_at || '',
    exam_end_at: s.exam_end_at || '',
    exam_enabled: String(s.exam_enabled === undefined ? 'true' : s.exam_enabled).toLowerCase() !== 'false',
    exam_publish_results: isTrue_(s.exam_publish_results),
    exam_passing_grade: Number(s.exam_passing_grade || 60),
  };
}
function examScoring_() {
  const rows = readAll_('ExamScoringVersions');
  if (rows.length) {
    const latest = rows.slice().sort(function (a, b) { return (Number(b.version) || 0) - (Number(a.version) || 0); })[0];
    const cfg = examJson_(latest.config, {});
    return Object.assign({ default_points_correct: 1, default_points_wrong: 0, default_points_empty: 0, passing_grade: 60, rounding: 'none' }, cfg, { version: Number(latest.version) || 1 });
  }
  const s = getSettings_();
  return { version: 0, default_points_correct: Number(s.exam_default_points_correct || 1), default_points_wrong: Number(s.exam_default_points_wrong || 0), default_points_empty: Number(s.exam_default_points_empty || 0), passing_grade: Number(s.exam_passing_grade || 60), rounding: s.exam_rounding || 'none' };
}
function examApplyRounding_(v, mode) {
  if (mode === 'int') return Math.round(v);
  if (mode === '1dp') return Math.round(v * 10) / 10;
  return v;
}
function examLinkCategories_(link) {
  const cats = examCategories_(false);
  if (link && link.category_id) {
    const one = cats.filter(function (c) { return c.id === link.category_id; })[0];
    return one ? [one] : [];
  }
  return cats;
}
function examStateMap_(session) {
  const raw = examJson_(session && session.category_state, {});
  if (Array.isArray(raw)) {
    // Format lama (array terindeks urutan kategori aktif): petakan ke id kategori.
    const cats = examCategories_(false);
    const out = {};
    raw.forEach(function (st, i) { const c = cats[i]; if (c) out[c.id] = st || {}; });
    return out;
  }
  return raw && typeof raw === 'object' ? raw : {};
}
function examShuffle_(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}
function examQuestionOptions_(q) {
  const opts = q && q.options ? examJson_(q.options, []) : [];
  return Array.isArray(opts) ? opts : [];
}
/**
 * Kertas ujian (snapshot) per kategori: hanya soal PUBLISHED untuk sesi baru.
 * Fallback publishedOnly=false hanya untuk sesi lama pra-upgrade yang sudah
 * berjalan (deadline terpasang tanpa snapshot) agar ujian berjalan tidak putus.
 */
function examBuildPaper_(cat, publishedOnly) {
  let pool = readAll_('ExamQuestions').filter(function (q) {
    if (q.category_id !== cat.id || !isTrue_(q.active)) return false;
    if (publishedOnly) return q.verification_status === 'PUBLISHED';
    return true;
  }).sort(function (a, b) { return (Number(a.order) || 0) - (Number(b.order) || 0); });
  if (!pool.length) return null;
  if (isTrue_(cat.random_questions)) pool = examShuffle_(pool);
  const want = Number(cat.question_count || 0);
  if (want > 0 && pool.length > want) pool = pool.slice(0, want);
  const items = pool.map(function (q) {
    const opts = examQuestionOptions_(q);
    let values = opts.map(function (o) { return o && typeof o === 'object' ? String(o.value) : String(o); });
    if (isTrue_(cat.random_options) && values.length > 1) values = examShuffle_(values);
    return {
      question_id: q.id,
      points_correct: Number(q.points_correct || 1),
      points_wrong: Number(q.points_wrong || 0),
      points_empty: Number(q.points_empty || 0),
      option_values: values,
    };
  });
  return { built_at: examIso_(), items: items };
}
function examLatestAnswers_(linkId, categoryId) {
  const map = {};
  readAll_('ExamAnswers').filter(function (a) { return a.exam_link_id === linkId && a.category_id === categoryId; })
    .sort(function (a, b) { return String(a.answered_at).localeCompare(String(b.answered_at)); })
    .forEach(function (a) { map[a.question_id] = a; });
  return map;
}
function examOverrides_(linkId, categoryId) {
  const map = {};
  readAll_('ExamReviews').filter(function (r) { return r.exam_link_id === linkId && r.category_id === categoryId; })
    .forEach(function (r) { map[r.question_id] = r; });
  return map;
}
function examNormalize_(v) {
  let s = String(v == null ? '' : v).trim().replace(',', '.');
  s = s.replace(/\s/g, '');
  const fraction = s.match(/^([+-]?\d+(?:\.\d+)?)\/([+-]?\d+(?:\.\d+)?)$/);
  if (fraction && Number(fraction[2]) !== 0) s = String(Number(fraction[1]) / Number(fraction[2]));
  const n = Number(s);
  return isNaN(n) ? s.toLowerCase() : String(Math.round(n * 100) / 100);
}
function examIsCorrect_(answer, question) {
  const expected = [String(question.answer_key || '').trim()].concat(String(question.answer_aliases || '').split(/\n|\|/).map(function (s) { return s.trim(); }).filter(Boolean));
  const a = examNormalize_(answer);
  return expected.some(function (v) { return examNormalize_(v) === a; });
}
function examGradeOne_(answer, question, item, override) {
  const pc = item ? Number(item.points_correct || 1) : Number(question.points_correct || 1);
  const pw = item ? Number(item.points_wrong || 0) : Number(question.points_wrong || 0);
  const pe = item ? Number(item.points_empty || 0) : Number(question.points_empty || 0);
  let status, points;
  if (!answer || String(answer).trim() === '') { status = 'empty'; points = pe; }
  else if (examIsCorrect_(answer, question)) { status = 'correct'; points = pc; }
  else { status = 'wrong'; points = pw; }
  const autoStatus = status, autoPoints = points;
  if (override) {
    if (override.override_correct === 'true') { status = 'correct'; points = pc; }
    else if (override.override_correct === 'false') { status = 'wrong'; points = pw; }
    if (String(override.override_points || '').trim() !== '') {
      const p = Number(override.override_points);
      if (!isNaN(p)) points = p;
    }
  }
  return { status: status, points: points, auto_status: autoStatus, auto_points: autoPoints, pc: pc, pw: pw, pe: pe };
}
function examComputeCategory_(link, session, cat, st) {
  const answers = examLatestAnswers_(link.id, cat.id);
  const overrides = examOverrides_(link.id, cat.id);
  const byId = {};
  readAll_('ExamQuestions').forEach(function (q) { byId[q.id] = q; });
  let items = st && st.paper && st.paper.items ? st.paper.items : null;
  if (!items) {
    items = readAll_('ExamQuestions').filter(function (q) { return q.category_id === cat.id && isTrue_(q.active); })
      .sort(function (a, b) { return (Number(a.order) || 0) - (Number(b.order) || 0); })
      .map(function (q) {
        return { question_id: q.id, points_correct: Number(q.points_correct || 1), points_wrong: Number(q.points_wrong || 0), points_empty: Number(q.points_empty || 0) };
      });
  }
  let correct = 0, wrong = 0, empty = 0, score = 0, max = 0;
  const rows = items.map(function (item) {
    const q = byId[item.question_id];
    if (!q) return null;
    const ans = answers[item.question_id];
    const g = examGradeOne_(ans ? ans.answer : '', q, item, overrides[item.question_id]);
    if (g.status === 'correct') correct++;
    else if (g.status === 'wrong') wrong++;
    else empty++;
    score += g.points;
    max += g.pc;
    return {
      question_id: q.id, category_id: cat.id,
      answer: ans ? ans.answer : '', answered_at: ans ? ans.answered_at : '',
      status: g.status, points: g.points, auto_status: g.auto_status, auto_points: g.auto_points,
      override: overrides[item.question_id] || null,
    };
  }).filter(Boolean);
  const cfg = examScoring_();
  score = examApplyRounding_(Math.max(0, score), cfg.rounding || 'none');
  return { correct: correct, wrong: wrong, empty: empty, score: score, max_score: max, rows: rows };
}
function examStoreScore_(link, session, cat, res, resetReview) {
  const existing = readAll_('ExamScores').filter(function (s) { return s.exam_link_id === link.id && s.category_id === cat.id; })[0];
  const rec = {
    exam_link_id: link.id, session_id: session ? session.id : '', category_id: cat.id,
    correct: String(res.correct), wrong: String(res.wrong), empty: String(res.empty),
    score: String(res.score), max_score: String(res.max_score), finalized_at: examIso_(),
  };
  if (existing && existing.id) rec.id = existing.id;
  if (existing && !resetReview) {
    rec.review_status = existing.review_status || '';
    rec.reviewed_by = existing.reviewed_by || '';
    rec.reviewed_at = existing.reviewed_at || '';
  } else {
    rec.review_status = '';
    rec.reviewed_by = '';
    rec.reviewed_at = '';
  }
  return upsert_('ExamScores', rec);
}
function examFinalizeCategory_(link, session, cat, st) {
  if (readAll_('ExamScores').some(function (s) { return s.exam_link_id === link.id && s.category_id === cat.id; })) return;
  const res = examComputeCategory_(link, session, cat, st);
  examStoreScore_(link, session, cat, res, false);
}
function examAdvance_(link, session) {
  if (!session || session.status !== 'started') return session;
  const now = examNowMs_();
  const state = examStateMap_(session);
  const cats = examLinkCategories_(link);
  let changed = false;
  cats.forEach(function (cat) {
    const st = state[cat.id];
    if (st && !st.finished && st.deadline && examDateMs_(st.deadline) <= now) {
      st.finished = true;
      st.finished_reason = 'timeout';
      st.finished_at = examIso_(now);
      changed = true;
      examFinalizeCategory_(link, session, cat, st);
    }
  });
  let current = '';
  for (let i = 0; i < cats.length; i++) {
    const st = state[cats[i].id];
    if (!st || !st.finished) { current = cats[i].id; break; }
  }
  if (!current) {
    session.status = 'completed';
    session.finished_at = examIso_(now);
    session.current_category = '';
  } else {
    session.current_category = current;
  }
  if (changed || session.status === 'completed') {
    upsert_('ExamSessions', {
      id: session.id, status: session.status, current_category: session.current_category,
      category_state: JSON.stringify(state), finished_at: session.finished_at || '', updated_at: examIso_(now),
    });
    if (session.status === 'completed') upsert_('ExamLinks', { id: link.id, status: 'completed', updated_at: examIso_(now) });
  }
  return Object.assign({}, session, { category_state: JSON.stringify(state), current_category: session.current_category, status: session.status });
}
function examState_(link, session) {
  if (!session) return { status: 'ready', current_category: null, deadline: null, questions: [], answers: {} };
  if (session.status === 'completed') return { status: 'completed', current_category: null, deadline: null, questions: [], answers: {} };
  const cats = examLinkCategories_(link);
  const cat = cats.filter(function (c) { return c.id === session.current_category; })[0];
  const state = examStateMap_(session);
  if (!cat || session.status !== 'started') return { status: session.status, current_category: null, deadline: null, questions: [], answers: {} };
  const st = state[cat.id] || {};
  let paper = st.paper || null;
  if (!paper && st.deadline) {
    // Sesi lama pra-upgrade (deadline terpasang tanpa snapshot): bangun kertas dari soal aktif.
    paper = examBuildPaper_(cat, false);
    if (paper) {
      st.paper = paper;
      state[cat.id] = st;
      upsert_('ExamSessions', { id: session.id, category_state: JSON.stringify(state) });
    }
  }
  const byId = {};
  readAll_('ExamQuestions').forEach(function (q) { byId[q.id] = q; });
  const questions = paper ? paper.items.map(function (item) {
    const q = byId[item.question_id];
    if (!q) return null;
    const opts = examQuestionOptions_(q);
    const optByValue = {};
    opts.forEach(function (o) { optByValue[o && typeof o === 'object' ? String(o.value) : String(o)] = o; });
    const ordered = item.option_values && item.option_values.length
      ? item.option_values.map(function (v) { return optByValue[v]; }).filter(Boolean)
      : opts;
    return { id: q.id, type: q.type, prompt: q.prompt, image_url: q.image_url, options: ordered };
  }).filter(Boolean) : [];
  const answers = {};
  readAll_('ExamAnswers').filter(function (a) { return a.exam_link_id === link.id && a.category_id === cat.id; })
    .sort(function (a, b) { return String(a.answered_at).localeCompare(String(b.answered_at)); })
    .forEach(function (a) { answers[a.question_id] = a.answer; });
  return {
    status: session.status,
    current_category: { id: cat.id, name: cat.name, code: cat.code || '', duration_minutes: Number(st.duration_minutes || cat.duration_minutes || 10), instructions: cat.instructions || '' },
    deadline: st.deadline || null,
    questions: questions,
    answers: answers,
  };
}
function examWriteSettings_(patch) {
  delete READ_CACHE_.Settings;
  withLock_(function () {
    const sh = getSheet_('Settings');
    const last = sh.getLastRow();
    const rows = last >= 2 ? sh.getRange(2, 1, last - 1, 2).getValues() : [];
    const idx = {};
    rows.forEach(function (r, i) { idx[String(r[0])] = i; });
    Object.keys(patch).forEach(function (k) {
      const v = toCell_(patch[k]);
      if (idx[k] !== undefined) rows[idx[k]][1] = v;
      else { idx[k] = rows.length; rows.push([k, v]); }
    });
    if (rows.length) sh.getRange(2, 1, rows.length, 2).setNumberFormat('@').setValues(rows);
  });
}

Object.assign(PUBLIC_ACTIONS, {
  examInit: function (d) {
    const link = examFindLink_(d.token);
    if (!link) throw new Error('Link ujian tidak valid.');
    const version = String(link.token_version || '1');
    const expectedToken = examDeterministicToken_(link.id, version);
    if (d.token !== expectedToken) throw new Error('Token ujian tidak valid atau telah diputar.');
    let session = examFindSession_(link.id);
    let ended = null;
    try { examLinkState_(link, session); } catch (e) { ended = e.message; }
    const cfg = examConfig_();
    if (ended) {
      return {
        candidate_name: link.candidate_name, status: session ? session.status : link.status,
        ended: ended, exam_title: cfg.exam_title, exam_project: cfg.exam_project,
        bound: !!(session && session.device_id), bound_same: false, categories: [],
      };
    }
    if (session) session = examAdvance_(link, session);
    return {
      candidate_name: link.candidate_name,
      status: session ? session.status : 'ready',
      exam_title: cfg.exam_title,
      exam_project: cfg.exam_project,
      exam_instructions: cfg.exam_instructions,
      exam_enabled: cfg.exam_enabled,
      bound: !!(session && session.device_id),
      bound_same: !d.device_id || !session || !session.device_id || d.device_id === session.device_id,
      categories: examLinkCategories_(link).map(function (c) {
        return { id: c.id, name: c.name, code: c.code || '', duration_minutes: Number(c.duration_minutes), question_count: Number(c.question_count), instructions: c.instructions || '' };
      }),
    };
  },
  examStart: function (d) {
    return withLock_(function () {
      const link = examFindLink_(d.token);
      examLinkState_(link, link ? examFindSession_(link.id) : null);
      if (!d.device_id) throw new Error('Identitas perangkat diperlukan.');
      const cfg = examConfig_();
      if (!cfg.exam_enabled) throw new Error('Ujian sedang dinonaktifkan oleh administrator.');
      const now = examNowMs_();
      if (cfg.exam_start_at && examDateMs_(cfg.exam_start_at) > now) throw new Error('Ujian belum dibuka. Silakan kembali sesuai jadwal yang diberikan.');
      if (cfg.exam_end_at && examDateMs_(cfg.exam_end_at) <= now) throw new Error('Masa ujian telah berakhir. Hubungi panitia bila Anda memerlukan bantuan.');
      let session = examFindSession_(link.id);
      if (session && session.device_id && session.device_id !== d.device_id) throw new Error('Sesi ujian sudah dikunci pada perangkat lain.');
      const cats = examLinkCategories_(link);
      if (!cats.length) throw new Error('Kategori ujian belum dikonfigurasi.');
      if (!session) {
        const state = {};
        cats.forEach(function (c) { state[c.id] = { deadline: '', finished: false }; });
        session = upsert_('ExamSessions', {
          exam_link_id: link.id, status: 'started', device_id: d.device_id,
          current_category: cats[0].id, category_state: JSON.stringify(state),
          started_at: examIso_(now), expires_at: link.expires_at || '', finished_at: '',
          scoring_version: String(examScoring_().version || 0),
        });
        upsert_('ExamLinks', { id: link.id, status: 'started', device_id: d.device_id, device_bound_at: examIso_(now), started_at: examIso_(now) });
      }
      session = examAdvance_(link, session);
      if (session.status !== 'started') return examState_(link, session);
      const state = examStateMap_(session);
      const catId = session.current_category;
      const cat = cats.filter(function (c) { return c.id === catId; })[0];
      if (!cat) return examState_(link, session);
      const st = state[catId] || (state[catId] = { deadline: '', finished: false });
      if (!st.deadline) {
        const paper = examBuildPaper_(cat, true);
        if (!paper) throw new Error('Kategori "' + cat.name + '" belum memiliki soal terbit. Hubungi panitia — soal pada kategori ini belum dipublikasikan.');
        st.paper = paper;
        st.duration_minutes = Number(cat.duration_minutes || 10);
        st.start = examIso_();
        st.deadline = examIso_(examNowMs_() + st.duration_minutes * 60000);
        session.category_state = JSON.stringify(state);
        upsert_('ExamSessions', { id: session.id, category_state: session.category_state, current_category: catId });
      }
      return examState_(link, session);
    });
  },
  examState: function (d) {
    const link = examFindLink_(d.token);
    let session = link ? examFindSession_(link.id) : null;
    examLinkState_(link, session);
    if (!session || session.device_id !== d.device_id) throw new Error('Sesi perangkat tidak sesuai.');
    session = examAdvance_(link, session);
    return examState_(link, session);
  },
  examFinishCategory: function (d) {
    return withLock_(function () {
      const link = examFindLink_(d.token);
      let session = link ? examFindSession_(link.id) : null;
      examLinkState_(link, session);
      if (!session || session.device_id !== d.device_id) throw new Error('Sesi perangkat tidak sesuai.');
      const state = examStateMap_(session);
      const st = state[session.current_category];
      if (st && st.deadline && !st.finished) {
        st.deadline = examIso_(examNowMs_() - 1);
        session.category_state = JSON.stringify(state);
        upsert_('ExamSessions', { id: session.id, category_state: session.category_state });
      }
      session = examAdvance_(link, session);
      return examState_(link, session);
    });
  },
  examSaveAnswer: function (d) {
    return withLock_(function () {
      const link = examFindLink_(d.token);
      let session = link ? examFindSession_(link.id) : null;
      examLinkState_(link, session);
      if (!session || session.device_id !== d.device_id) throw new Error('Sesi perangkat tidak sesuai.');
      const answer = d.answer == null ? '' : String(d.answer);
      if (answer.length > 10000) throw new Error('Jawaban terlalu panjang (maks 10.000 karakter).');
      session = examAdvance_(link, session);
      if (session.status !== 'started') throw new Error('Ujian telah selesai.');
      const state = examStateMap_(session);
      const st = state[session.current_category];
      if (!st || !st.deadline || examDateMs_(st.deadline) <= examNowMs_()) throw new Error('Waktu kategori telah habis.');
      const q = findById_('ExamQuestions', d.question_id);
      if (!q || q.category_id !== session.current_category || !isTrue_(q.active)) throw new Error('Soal tidak tersedia pada kategori ini.');
      if (st.paper && !st.paper.items.some(function (it) { return it.question_id === q.id; })) throw new Error('Soal tidak termasuk dalam kertas ujian sesi ini.');
      upsert_('ExamAnswers', {
        exam_link_id: link.id, session_id: session.id, category_id: session.current_category,
        question_id: q.id, answer: answer, answered_at: examIso_(), accepted: 'true',
      });
      return { ok: true };
    });
  },
});

/* ======================= PRIVATE ======================= */
const PRIVATE_ACTIONS = {
  me: function (d, user) { return user; },

  logout: function (d, user) {
    CacheService.getScriptCache().remove('sess_' + user._token);
    return true;
  },

  bootstrap: function (d, user) {
    const out = {
      user: user,
      settings: getSettings_(),
      jobs: readAll_('Jobs'),
      stages: sortByOrder_(readAll_('Stages')),
      fields: sortByOrder_(readAll_('FormFields')),
      masters: sortByOrder_(readAll_('Master')),
      templates: readAll_('EmailTemplates'),
      candidates: readAll_('Candidates'),
      interviews: readAll_('Interviews'),
      users: readAll_('Users').map(publicUser_),
      appUrl: appUrl_(),
      folderUrl: 'https://drive.google.com/drive/folders/' + DRIVE_FOLDER_ID,
      sheetUrl: 'https://docs.google.com/spreadsheets/d/' + SPREADSHEET_ID + '/edit',
    };
    if (user.role !== 'admin') out.users = out.users.map(function (u) { return { id: u.id, name: u.name, role: u.role }; });
    return out;
  },

  list: function (d) {
    if (!SCHEMA[d.table] || d.table === 'Users' || d.table === 'Settings') throw new Error('Tabel tidak valid.');
    if (String(d.table).indexOf('Exam') === 0) throw new Error('Tabel ujian hanya dapat diakses melalui menu Ujian Online.');
    return readAll_(d.table);
  },

  save: function (d, user) {
    const table = d.table;
    requireRole_(user, WRITE_ROLES[table]);
    if (table === 'Interviews' && !feature_(getSettings_(), 'module_interviews')) throw new Error('Modul interview sedang dinonaktifkan.');
    const rec = sanitizeRecord_(table, d.record || {});
    let before = rec.id ? findById_(table, rec.id) : null;

    if (table === 'Users') {
      rec.email = String(rec.email || '').trim().toLowerCase();
      if (!rec.email) throw new Error('Email wajib diisi.');
      const clash = readAll_('Users').some(function (u) { return u.email.toLowerCase() === rec.email && u.id !== rec.id; });
      if (clash) throw new Error('Email sudah dipakai pengguna lain.');
      if (rec.password) rec.password = makePassword_(rec.password);
      else if (before) delete rec.password;
      else throw new Error('Password wajib diisi untuk pengguna baru.');
      if (before && before.id === user.id && (rec.role !== 'admin' || !isTrue_(rec.active))) {
        throw new Error('Anda tidak dapat menurunkan role / menonaktifkan akun sendiri.');
      }
    }
    if (table === 'FormFields') {
      rec.key = String(rec.key || rec.label || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
      if (!rec.key) throw new Error('Key wajib diisi.');
      if (['name', 'email', 'phone'].indexOf(rec.key) >= 0) throw new Error('Key "' + rec.key + '" sudah dipakai field bawaan.');
      const dupKey = readAll_('FormFields').some(function (f) { return f.key === rec.key && f.id !== rec.id; });
      if (dupKey) throw new Error('Key sudah dipakai field lain.');
    }
    if (table === 'Candidates' && !before) {
      if (!rec.stage_id) rec.stage_id = (sortByOrder_(readAll_('Stages'))[0] || {}).id || '';
      if (!rec.source) rec.source = 'Input Manual';
    }

    const saved = upsert_(table, rec);

    if (table === 'Candidates') {
      if (!before) logActivity_(saved.id, user.name, 'Kandidat ditambahkan', saved.source || '');
      else if (before.stage_id !== saved.stage_id) onStageChange_(saved, before.stage_id, user);
    }
    if (table === 'Interviews') {
      logActivity_(saved.candidate_id, user.name, before ? 'Interview diperbarui' : 'Interview dijadwalkan',
        (saved.title || '') + ' ' + (saved.datetime || '').replace('T', ' ') + ' (' + (saved.status || '') + ')');
    }
    return table === 'Users' ? publicUser_(saved) : saved;
  },

  remove: function (d, user) {
    const table = d.table;
    requireRole_(user, WRITE_ROLES[table]);
    if (table === 'Users' && d.id === user.id) throw new Error('Tidak bisa menghapus akun sendiri.');
    if (table === 'Stages' && readAll_('Candidates').some(function (c) { return c.stage_id === d.id; })) {
      throw new Error('Tahapan masih berisi kandidat. Pindahkan kandidat terlebih dahulu.');
    }
    if (table === 'Jobs' && readAll_('Candidates').some(function (c) { return c.job_id === d.id; })) {
      throw new Error('Lowongan masih memiliki kandidat. Ubah status menjadi "Closed" atau hapus kandidatnya dulu.');
    }
    if (table === 'Candidates') {
      const c = findById_('Candidates', d.id);
      if (c && c.cv_file_id) { try { DriveApp.getFileById(c.cv_file_id).setTrashed(true); } catch (e) {} }
      readAll_('Interviews').filter(function (i) { return i.candidate_id === d.id; })
        .forEach(function (i) { remove_('Interviews', i.id); });
    }
    remove_(table, d.id);
    return true;
  },

  reorder: function (d, user) {
    requireRole_(user, WRITE_ROLES[d.table]);
    if (['Stages', 'FormFields', 'Master'].indexOf(d.table) < 0) throw new Error('Tabel tidak bisa diurutkan.');
    (d.ids || []).forEach(function (id, i) { upsert_(d.table, { id: id, order: String(i + 1) }); });
    return true;
  },

  saveSettings: function (d, user) {
    requireRole_(user, ['admin']);
    const s = d.settings || {};
      delete READ_CACHE_.Settings;
    withLock_(function () {
      const sh = getSheet_('Settings');
      const last = sh.getLastRow();
      const rows = last >= 2 ? sh.getRange(2, 1, last - 1, 2).getValues() : [];
      const idx = {};
      rows.forEach(function (r, i) { idx[String(r[0])] = i; });
      Object.keys(s).forEach(function (k) {
        if (!k) return;
        const v = toCell_(s[k]);
        if (idx[k] !== undefined) rows[idx[k]][1] = v;
        else { idx[k] = rows.length; rows.push([k, v]); }
      });
      if (rows.length) sh.getRange(2, 1, rows.length, 2).setNumberFormat('@').setValues(rows);
    });
    return getSettings_();
  },

  uploadCV: function (d, user) {
    requireRole_(user, ['admin', 'recruiter']);
    const c = findById_('Candidates', d.candidate_id);
    if (!c) throw new Error('Kandidat tidak ditemukan.');
    const job = findById_('Jobs', c.job_id) || {};
    const f = saveFile_(d.file, job.title, c.name);
    if (c.cv_file_id) { try { DriveApp.getFileById(c.cv_file_id).setTrashed(true); } catch (e) {} }
    const saved = upsert_('Candidates', { id: c.id, cv_url: f.cv_url, cv_file_id: f.cv_file_id, cv_name: f.cv_name });
    logActivity_(c.id, user.name, 'CV diunggah', f.cv_name);
    return saved;
  },

  activity: function (d) {
    return readAll_('Activity').filter(function (a) { return a.candidate_id === d.candidate_id; })
      .sort(function (a, b) { return String(b.created_at).localeCompare(String(a.created_at)); });
  },

  sendEmail: function (d, user) {
    requireRole_(user, ['admin', 'recruiter']);
    if (!feature_(getSettings_(), 'module_email_manual')) throw new Error('Fitur kirim email sedang dinonaktifkan.');
    const c = findById_('Candidates', d.candidate_id);
    if (!c) throw new Error('Kandidat tidak ditemukan.');
    const vars = tplVars_(c);
    const subject = renderTpl_(d.subject, vars);
    const body = renderTpl_(d.body, vars);
    if (!subject || !body) throw new Error('Subjek dan isi email wajib diisi.');
    const s = getSettings_();
    MailApp.sendEmail({
      to: c.email, subject: subject, htmlBody: body.replace(/\n/g, '<br>'),
      name: s.email_from_name || s.company_name || 'Rekrutmen', replyTo: user.email,
    });
    logActivity_(c.id, user.name, 'Email dikirim', subject);
    return true;
  },

  changePassword: function (d, user) {
    const u = findById_('Users', user.id);
    if (!u || !checkPassword_(String(d.old || ''), u.password)) throw new Error('Password lama salah.');
    if (String(d.new || '').length < 6) throw new Error('Password baru minimal 6 karakter.');
    upsert_('Users', { id: u.id, password: makePassword_(d.new), must_change_password: 'false' });
    return true;
  },

  updateProfile: function (d, user) {
    const name = String(d.name || '').trim();
    if (!name) throw new Error('Nama wajib diisi.');
    const saved = publicUser_(upsert_('Users', { id: user.id, name: name }));
    CacheService.getScriptCache().put('sess_' + user._token, JSON.stringify(saved), SESSION_SECONDS);
    return saved;
  },
};

Object.assign(PRIVATE_ACTIONS, {
  examAdminData: function (d, user) {
    requireRole_(user, ['admin', 'recruiter']);
    const admin = user.role === 'admin';
    const questions = readAll_('ExamQuestions').map(function (q) {
      const out = Object.assign({}, q);
      if (!admin) { delete out.answer_key; delete out.answer_aliases; }
      return out;
    });
    const links = readAll_('ExamLinks').map(function (l) {
      const o = Object.assign({}, l);
      delete o.token_hash;
      return o;
    });
    return {
      categories: examCategories_(true),
      questions: questions,
      candidates: readAll_('ExamCandidates'),
      links: links,
      sessions: readAll_('ExamSessions'),
      scores: readAll_('ExamScores'),
      answers: admin ? readAll_('ExamAnswers') : [],
      reviews: admin ? readAll_('ExamReviews') : [],
      scoringVersions: readAll_('ExamScoringVersions'),
      scoring: examScoring_(),
      config: examConfig_(),
      audit: readAll_('ExamAudit').slice(-300).reverse(),
    };
  },

  examStats: function (d, user) {
    requireRole_(user, ['admin', 'recruiter']);
    const now = examNowMs_();
    const links = readAll_('ExamLinks');
    const sessions = readAll_('ExamSessions');
    const scores = readAll_('ExamScores');
    const sessByLink = {};
    sessions.forEach(function (s) { sessByLink[s.exam_link_id] = s; });
    let active = 0, unused = 0, inProgress = 0, completed = 0, expired = 0, cancelled = 0;
    links.forEach(function (l) {
      if (l.status === 'cancelled') { cancelled++; return; }
      const sess = sessByLink[l.id];
      const isExp = l.expires_at && examDateMs_(l.expires_at) <= now && !(sess && sess.status === 'completed');
      if (isExp) { expired++; return; }
      if ((sess && sess.status === 'completed') || l.status === 'completed') { completed++; return; }
      if (sess && sess.status === 'started') { inProgress++; return; }
      active++;
      if (!sess) unused++;
    });
    const linkById = {};
    links.forEach(function (l) { linkById[l.id] = l; });
    const agg = {};
    scores.forEach(function (s) {
      const l = linkById[s.exam_link_id];
      if (!l) return;
      const k = l.candidate_id || l.candidate_name;
      const a = agg[k] || (agg[k] = { name: l.candidate_name, score: 0, max: 0 });
      a.score += Number(s.score || 0);
      a.max += Number(s.max_score || 0);
    });
    let top = null;
    Object.keys(agg).forEach(function (k) {
      const a = agg[k];
      const pct = a.max ? a.score / a.max * 100 : 0;
      if (!top || pct > top.pct) top = { name: a.name, score: a.score, max: a.max, pct: Math.round(pct * 10) / 10 };
    });
    const qstatus = {};
    readAll_('ExamQuestions').forEach(function (q) {
      const st = q.verification_status || 'LEGACY';
      qstatus[st] = (qstatus[st] || 0) + 1;
    });
    const cands = readAll_('ExamCandidates');
    return {
      candidates_total: cands.length,
      candidates_active: cands.filter(function (c) { return isTrue_(c.active); }).length,
      categories_total: examCategories_(true).length,
      questions_total: readAll_('ExamQuestions').length,
      questions_by_status: qstatus,
      links_total: links.length,
      links_active: active, links_unused: unused, links_in_progress: inProgress,
      links_completed: completed, links_expired: expired, links_cancelled: cancelled,
      pending_review: scores.filter(function (s) { return s.review_status !== 'approved'; }).length,
      top_scorer: top,
    };
  },

  examSaveConfig: function (d, user) {
    requireRole_(user, ['admin']);
    const c = d.config || {};
    const allowed = ['exam_title', 'exam_project', 'exam_description', 'exam_instructions', 'exam_start_at', 'exam_end_at', 'exam_enabled', 'exam_publish_results'];
    const patch = {};
    allowed.forEach(function (k) { if (c[k] !== undefined) patch[k] = String(c[k]); });
    if (patch.exam_start_at && isNaN(examDateMs_(patch.exam_start_at))) throw new Error('Tanggal mulai tidak valid.');
    if (patch.exam_end_at && isNaN(examDateMs_(patch.exam_end_at))) throw new Error('Tanggal berakhir tidak valid.');
    if (patch.exam_start_at && patch.exam_end_at && examDateMs_(patch.exam_start_at) >= examDateMs_(patch.exam_end_at)) throw new Error('Tanggal mulai harus sebelum tanggal berakhir.');
    examWriteSettings_(patch);
    examLog_(user.email, 'exam_config_update', '', JSON.stringify(patch).slice(0, 300));
    return examConfig_();
  },

  examSaveCategory: function (d, user) {
    requireRole_(user, ['admin']);
    const c = d.category || d;
    const name = String(c.name || '').trim();
    if (!name) throw new Error('Nama kategori wajib diisi.');
    const dur = Number(c.duration_minutes);
    if (!dur || dur < 1 || dur > 600) throw new Error('Durasi harus 1–600 menit.');
    const qc = c.question_count === undefined || c.question_count === '' ? 0 : Number(c.question_count);
    if (isNaN(qc) || qc < 0 || qc > 500) throw new Error('Jumlah soal harus 0–500 (0 = semua soal terbit pada kategori).');
    const weight = c.weight === undefined || c.weight === '' ? 1 : Number(c.weight);
    if (isNaN(weight) || weight <= 0 || weight > 100) throw new Error('Bobot harus lebih dari 0 dan maksimal 100.');
    const before = c.id ? findById_('ExamCategories', c.id) : null;
    let order = c.order;
    if ((order === undefined || order === '') && !before) {
      order = String(examCategories_(true).reduce(function (m, x) { return Math.max(m, Number(x.order) || 0); }, 0) + 1);
    }
    const saved = upsert_('ExamCategories', {
      id: c.id || '', name: name, code: String(c.code || (before && before.code) || '').trim(),
      duration_minutes: String(dur), question_count: String(qc),
      type_rules: c.type_rules !== undefined ? c.type_rules : ((before && before.type_rules) || ''),
      instructions: c.instructions !== undefined ? String(c.instructions) : ((before && before.instructions) || ''),
      weight: String(weight),
      min_score: c.min_score === undefined || c.min_score === '' ? '' : String(Number(c.min_score)),
      random_questions: c.random_questions === undefined ? ((before && before.random_questions) || 'false') : String(isTrue_(c.random_questions)),
      random_options: c.random_options === undefined ? ((before && before.random_options) || 'false') : String(isTrue_(c.random_options)),
      order: String(order === undefined || order === '' ? (before ? before.order : '') : order),
      active: c.active === undefined ? ((before && before.active) || 'true') : c.active,
    });
    examLog_(user.email, before ? 'exam_category_update' : 'exam_category_create', saved.id, name + ' | ' + dur + ' mnt | bobot ' + weight + ' | aktif=' + saved.active);
    return saved;
  },

  examDeleteCategory: function (d, user) {
    requireRole_(user, ['admin']);
    const cat = findById_('ExamCategories', d.id);
    if (!cat) throw new Error('Kategori tidak ditemukan.');
    if (readAll_('ExamQuestions').some(function (q) { return q.category_id === d.id; })) throw new Error('Kategori masih memiliki soal. Pindahkan atau hapus soalnya terlebih dahulu.');
    if (readAll_('ExamLinks').some(function (l) { return l.category_id === d.id; })) throw new Error('Kategori masih terhubung dengan link kandidat. Nonaktifkan saja kategorinya.');
    remove_('ExamCategories', d.id);
    examLog_(user.email, 'exam_category_delete', d.id, cat.name);
    return true;
  },

  examSaveQuestion: function (d, user) {
    requireRole_(user, ['admin']);
    const q = d.question || d;
    const scoring = examScoring_();
    const err = examValidateQuestion_(q);
    if (err) throw new Error(err);
    const before = q.id ? findById_('ExamQuestions', q.id) : null;
    const newOptions = typeof q.options === 'object' ? JSON.stringify(q.options) : String(q.options || '');
    const contentChanged = !!before && (
      String(before.prompt || '') !== String(q.prompt || '').trim() ||
      String(before.options || '') !== newOptions ||
      String(before.answer_key || '') !== String(q.answer_key || '').trim() ||
      String(before.category_id || '') !== String(q.category_id || '')
    );
    let status = before ? (before.verification_status || 'DRAFT') : 'DRAFT';
    if (EXAM_STATUSES.indexOf(status) < 0) status = 'NEEDS_VERIFICATION';
    if (contentChanged && (status === 'VERIFIED' || status === 'PUBLISHED')) status = 'NEEDS_VERIFICATION';
    const saved = upsert_('ExamQuestions', {
      id: q.id || '', category_id: q.category_id, type: q.type || 'multiple_choice',
      prompt: String(q.prompt).trim(), image_url: q.image_url || '',
      options: newOptions,
      answer_key: String(q.answer_key || '').trim(), answer_aliases: q.answer_aliases || '',
      points_correct: q.points_correct === undefined || q.points_correct === '' ? scoring.default_points_correct : Number(q.points_correct),
      points_wrong: q.points_wrong === undefined || q.points_wrong === '' ? scoring.default_points_wrong : Number(q.points_wrong),
      points_empty: q.points_empty === undefined || q.points_empty === '' ? scoring.default_points_empty : Number(q.points_empty),
      explanation: q.explanation !== undefined ? String(q.explanation) : ((before && before.explanation) || ''),
      admin_note: q.admin_note !== undefined ? String(q.admin_note) : ((before && before.admin_note) || ''),
      source_file: q.source_file || ((before && before.source_file) || ''),
      verification_status: status,
      verified_by: before ? (before.verified_by || '') : '',
      verified_at: before ? (before.verified_at || '') : '',
      order: q.order === undefined || q.order === '' ? (before ? before.order : '') : String(q.order),
      active: q.active === undefined ? ((before && before.active) || 'true') : q.active,
    });
    examLog_(user.email, before ? 'exam_question_update' : 'exam_question_create', saved.id, (contentChanged ? 'konten berubah, status=' + status + ' | ' : '') + String(saved.prompt || '').slice(0, 80));
    return saved;
  },

  examVerifyQuestion: function (d, user) {
    requireRole_(user, ['admin']);
    const q = findById_('ExamQuestions', d.id);
    if (!q) throw new Error('Soal tidak ditemukan.');
    const target = d.status === 'VERIFIED' ? 'VERIFIED' : 'NEEDS_VERIFICATION';
    if (target === 'VERIFIED') {
      if (!String(q.answer_key || '').trim()) throw new Error('Soal belum memiliki kunci jawaban.');
      if (q.type !== 'essay') {
        const vals = examQuestionOptions_(q).map(function (o) { return String(o && typeof o === 'object' ? o.value : o); });
        if (vals.indexOf(String(q.answer_key).trim()) < 0) throw new Error('Kunci jawaban tidak cocok dengan pilihan yang tersedia.');
      }
    }
    const saved = upsert_('ExamQuestions', {
      id: q.id, verification_status: target,
      verified_by: target === 'VERIFIED' ? user.email : (q.verified_by || ''),
      verified_at: target === 'VERIFIED' ? examIso_() : (q.verified_at || ''),
      admin_note: d.note !== undefined ? String(d.note).slice(0, 1000) : (q.admin_note || ''),
    });
    examLog_(user.email, target === 'VERIFIED' ? 'exam_question_verify' : 'exam_question_unverify', q.id, String(d.note || '').slice(0, 200));
    return saved;
  },

  examPublishQuestion: function (d, user) {
    requireRole_(user, ['admin']);
    const q = findById_('ExamQuestions', d.id);
    if (!q) throw new Error('Soal tidak ditemukan.');
    if (q.verification_status !== 'VERIFIED') throw new Error('Soal harus berstatus VERIFIED sebelum dapat dipublikasikan.');
    const saved = upsert_('ExamQuestions', { id: q.id, verification_status: 'PUBLISHED' });
    examLog_(user.email, 'exam_question_publish', q.id, String(q.prompt || '').slice(0, 80));
    return saved;
  },

  examBulkQuestionStatus: function (d, user) {
    requireRole_(user, ['admin']);
    const ids = d.ids || [];
    const target = ['VERIFIED', 'PUBLISHED', 'NEEDS_VERIFICATION'].indexOf(d.status) >= 0 ? d.status : null;
    if (!target) throw new Error('Status target tidak valid.');
    if (!ids.length || ids.length > 500) throw new Error('Pilih 1–500 soal.');
    let done = 0;
    const skipped = [];
    ids.forEach(function (id) {
      const q = findById_('ExamQuestions', id);
      if (!q) { skipped.push({ id: id, reason: 'tidak ditemukan' }); return; }
      if (target === 'VERIFIED') {
        if (!String(q.answer_key || '').trim()) { skipped.push({ id: id, reason: 'belum ada kunci' }); return; }
        if (q.type !== 'essay') {
          const vals = examQuestionOptions_(q).map(function (o) { return String(o && typeof o === 'object' ? o.value : o); });
          if (vals.indexOf(String(q.answer_key).trim()) < 0) { skipped.push({ id: id, reason: 'kunci tidak cocok pilihan' }); return; }
        }
      }
      if (target === 'PUBLISHED' && q.verification_status !== 'VERIFIED') { skipped.push({ id: id, reason: 'belum VERIFIED' }); return; }
      upsert_('ExamQuestions', {
        id: q.id, verification_status: target,
        verified_by: target === 'VERIFIED' ? user.email : (q.verified_by || ''),
        verified_at: target === 'VERIFIED' ? examIso_() : (q.verified_at || ''),
      });
      done++;
    });
    examLog_(user.email, 'exam_question_bulk_' + target.toLowerCase(), '', done + ' soal -> ' + target + '; dilewati ' + skipped.length);
    return { done: done, skipped: skipped };
  },

  examDuplicateQuestion: function (d, user) {
    requireRole_(user, ['admin']);
    const q = findById_('ExamQuestions', d.id);
    if (!q) throw new Error('Soal tidak ditemukan.');
    const copy = Object.assign({}, q);
    delete copy.id;
    copy.verification_status = 'DRAFT';
    copy.verified_by = '';
    copy.verified_at = '';
    copy.admin_note = 'Duplikat dari ' + q.id;
    const saved = upsert_('ExamQuestions', copy);
    examLog_(user.email, 'exam_question_duplicate', saved.id, 'dari ' + q.id);
    return saved;
  },

  examDeleteQuestion: function (d, user) {
    requireRole_(user, ['admin']);
    const q = findById_('ExamQuestions', d.id);
    if (!q) throw new Error('Soal tidak ditemukan.');
    if (readAll_('ExamAnswers').some(function (a) { return a.question_id === d.id; })) {
      throw new Error('Soal ini sudah pernah dijawab kandidat. Nonaktifkan (arsipkan) sebagai gantinya agar riwayat tidak rusak.');
    }
    remove_('ExamQuestions', d.id);
    examLog_(user.email, 'exam_question_delete', d.id, String(q.prompt || '').slice(0, 80));
    return true;
  },

  examImportQuestions: function (d, user) {
    requireRole_(user, ['admin']);
    const rows = d.rows || [];
    if (!Array.isArray(rows) || !rows.length) throw new Error('Tidak ada soal untuk diimpor.');
    if (rows.length > 500) throw new Error('Maksimal 500 soal per impor. Bagi menjadi beberapa batch.');
    const scoring = examScoring_();
    const errors = [];
    rows.forEach(function (q, i) {
      const e = examValidateQuestion_(q, true);
      if (e) errors.push('Baris ' + (i + 1) + ': ' + e);
    });
    if (errors.length) {
      throw new Error('Validasi impor gagal — tidak ada data yang disimpan. ' + errors.slice(0, 5).join(' | ') + (errors.length > 5 ? ' (+' + (errors.length - 5) + ' kesalahan lain)' : ''));
    }
    const fp = function (q) {
      return String(q.category_id) + '|' + String(q.prompt || '').trim().toLowerCase().replace(/\s+/g, ' ') + '|' + (q.image_url ? 'img' + String(q.image_url).length : 'noimg');
    };
    const seen = {};
    const warnings = [];
    readAll_('ExamQuestions').forEach(function (q) { seen[fp(q)] = true; });
    rows.forEach(function (q, i) {
      const k = fp(q);
      if (seen[k]) warnings.push('Baris ' + (i + 1) + ': tampak duplikat dengan bank soal atau baris sebelumnya.');
      seen[k] = true;
      if (!String(q.answer_key || '').trim()) warnings.push('Baris ' + (i + 1) + ': belum ada kunci jawaban.');
    });
    let withKey = 0, images = 0;
    withLock_(function () {
      rows.forEach(function (q) {
        const hasKey = !!String(q.answer_key || '').trim();
        if (hasKey) withKey++;
        if (q.image_url) images++;
        upsert_('ExamQuestions', {
          category_id: q.category_id, type: q.type || 'multiple_choice',
          prompt: String(q.prompt).trim(), image_url: q.image_url || '',
          options: typeof q.options === 'object' ? JSON.stringify(q.options) : (q.options || ''),
          answer_key: String(q.answer_key || '').trim(), answer_aliases: q.answer_aliases || '',
          points_correct: q.points_correct === undefined || q.points_correct === '' ? scoring.default_points_correct : Number(q.points_correct),
          points_wrong: q.points_wrong === undefined || q.points_wrong === '' ? scoring.default_points_wrong : Number(q.points_wrong),
          points_empty: q.points_empty === undefined || q.points_empty === '' ? scoring.default_points_empty : Number(q.points_empty),
          explanation: q.explanation || '', admin_note: '', source_file: d.source_file || '',
          verification_status: hasKey ? 'NEEDS_VERIFICATION' : 'DRAFT',
          verified_by: '', verified_at: '',
          order: q.order === undefined || q.order === '' ? '' : String(q.order),
          active: q.active === undefined ? 'true' : q.active,
        });
      });
    });
    examLog_(user.email, 'exam_import_questions', '', rows.length + ' soal dari "' + (d.source_file || 'impor') + '"; dengan kunci ' + withKey + '; bergambar ' + images + '; peringatan ' + warnings.length);
    return { imported: rows.length, with_key: withKey, images: images, warnings: warnings };
  },

  examImport: function (d, user) {
    // Kompatibilitas lama: impor JSON (file/drive/payload langsung).
    requireRole_(user, ['admin']);
    let payload = d.json;
    if (!payload && d.file && d.file.data) payload = Utilities.newBlob(Utilities.base64Decode(d.file.data), d.file.mime || 'application/json', d.file.name).getDataAsString();
    if (!payload && d.drive_file_id) payload = DriveApp.getFileById(d.drive_file_id).getBlob().getDataAsString();
    if (!payload) throw new Error('Unggahan soal atau Drive file wajib diberikan.');
    let rows;
    try { rows = JSON.parse(payload); } catch (e) { throw new Error('Format impor harus JSON.'); }
    if (!Array.isArray(rows)) throw new Error('JSON impor harus berupa array soal.');
    const ids = {};
    examCategories_(true).forEach(function (c) { ids[c.name] = c.id; });
    const mapped = rows.map(function (q) {
      const out = Object.assign({}, q);
      if (!out.category_id && out.category) out.category_id = ids[out.category];
      delete out.category;
      if (out.id) delete out.id;
      return out;
    });
    return PRIVATE_ACTIONS.examImportQuestions({ rows: mapped, source_file: (d.file && d.file.name) || 'soal.json (impor lama)' }, user);
  },

  examApplyAnswerKey: function (d, user) {
    requireRole_(user, ['admin']);
    const catId = d.category_id;
    const cat = findById_('ExamCategories', catId);
    if (!cat) throw new Error('Kategori tidak ditemukan.');
    const rows = d.rows || [];
    if (!rows.length) throw new Error('Tidak ada kunci untuk diterapkan.');
    if (rows.length > 1000) throw new Error('Maksimal 1.000 kunci per penerapan.');
    const qs = readAll_('ExamQuestions').filter(function (q) { return q.category_id === catId; })
      .sort(function (a, b) { return (Number(a.order) || 0) - (Number(b.order) || 0); });
    const byOrder = {}, byIndex = {};
    qs.forEach(function (q, i) {
      byIndex[i + 1] = q;
      const o = Number(q.order);
      if (o > 0) byOrder[o] = q;
    });
    const warnings = [], seen = {};
    let applied = 0;
    rows.forEach(function (r) {
      const num = Number(r.number);
      const ans = String(r.answer == null ? '' : r.answer).trim();
      if (!num || isNaN(num)) { warnings.push('Kunci tanpa nomor valid dilewati.'); return; }
      if (seen[num]) { warnings.push('Nomor ' + num + ': kunci ganda dalam file — hanya yang pertama diterapkan.'); return; }
      seen[num] = true;
      if (!ans) { warnings.push('Nomor ' + num + ': kunci kosong — dilewati.'); return; }
      const q = byOrder[num] || byIndex[num];
      if (!q) { warnings.push('Nomor ' + num + ': soal tidak ditemukan pada kategori ini — dilewati.'); return; }
      if (q.type !== 'essay') {
        const vals = examQuestionOptions_(q).map(function (o) { return String(o && typeof o === 'object' ? o.value : o); });
        if (vals.indexOf(ans) < 0) { warnings.push('Nomor ' + num + ': jawaban "' + ans + '" tidak cocok dengan pilihan soal — dilewati.'); return; }
      }
      upsert_('ExamQuestions', {
        id: q.id, answer_key: ans,
        answer_aliases: r.aliases !== undefined ? String(r.aliases) : (q.answer_aliases || ''),
        verification_status: 'NEEDS_VERIFICATION',
      });
      applied++;
    });
    examLog_(user.email, 'exam_answer_key_import', catId, applied + ' kunci diterapkan ke ' + cat.name + '; ' + warnings.length + ' peringatan');
    return { applied: applied, warnings: warnings };
  },

  examSaveCandidate: function (d, user) {
    requireRole_(user, ['admin', 'recruiter']);
    const c = d.candidate || d;
    const name = String(c.name || '').trim();
    if (!name) throw new Error('Nama kandidat wajib diisi.');
    const before = c.id ? findById_('ExamCandidates', c.id) : null;
    if (!before && readAll_('ExamCandidates').some(function (x) { return String(x.name).toLowerCase() === name.toLowerCase(); })) {
      throw new Error('Kandidat dengan nama ini sudah ada.');
    }
    const bd = String(c.birth_date || '').trim();
    if (bd && isNaN(examDateMs_(bd))) throw new Error('Tanggal lahir tidak valid.');
    const saved = upsert_('ExamCandidates', {
      id: c.id || '', name: name,
      birth_place: String(c.birth_place || '').trim(), birth_date: bd,
      email: String(c.email || '').trim(), phone: String(c.phone || '').trim(),
      notes: String(c.notes || '').slice(0, 1000),
      active: c.active === undefined ? 'true' : c.active,
    });
    examLog_(user.email, before ? 'exam_candidate_update' : 'exam_candidate_create', saved.id, name);
    return saved;
  },

  examDeleteCandidate: function (d, user) {
    requireRole_(user, ['admin']);
    const c = findById_('ExamCandidates', d.id);
    if (!c) throw new Error('Kandidat tidak ditemukan.');
    if (readAll_('ExamLinks').some(function (l) { return l.candidate_id === d.id; })) {
      throw new Error('Kandidat sudah memiliki link ujian. Nonaktifkan kandidat ini sebagai gantinya agar riwayat tetap terjaga.');
    }
    remove_('ExamCandidates', d.id);
    examLog_(user.email, 'exam_candidate_delete', d.id, c.name);
    return true;
  },

  examCreateLink: function (d, user) {
    requireRole_(user, ['admin', 'recruiter']);
    const candidate = d.candidate_id ? findById_('ExamCandidates', d.candidate_id) : null;
    const name = String(d.candidate_name || (candidate && candidate.name) || '').trim();
    const email = String(d.candidate_email || (candidate && candidate.email) || '').trim();
    if (!name) throw new Error('Nama kandidat wajib diisi.');
    const link = upsert_('ExamLinks', {
      candidate_id: candidate ? candidate.id : '', candidate_name: name, candidate_email: email,
      token_hash: '', status: 'active', device_id: '', token_version: '1',
      category_id: '', category_name: '',
      expires_at: d.expires_at || '', created_by: user.email,
    });
    const token = examDeterministicToken_(link.id, '1');
    upsert_('ExamLinks', { id: link.id, token_hash: examHash_(token) });
    CacheService.getScriptCache().put('exam_link_' + link.id, token, SESSION_SECONDS);
    examLog_(user.email, 'create_exam_link', link.id, name + ' (link tunggal semua kategori)');
    return { link: link, token: token, url: appUrl_() + '?exam=' + encodeURIComponent(token) };
  },

  examCreateCandidateLinks: function (d, user) {
    requireRole_(user, ['admin', 'recruiter']);
    let candidate = null;
    if (d.candidate_id) {
      candidate = findById_('ExamCandidates', d.candidate_id);
      if (!candidate) throw new Error('Kandidat tidak ditemukan.');
    }
    const name = String(d.candidate_name || (candidate && candidate.name) || '').trim();
    const email = String(d.candidate_email || (candidate && candidate.email) || '').trim();
    if (!name) throw new Error('Nama kandidat wajib diisi.');
    let cats = examCategories_(false);
    if (Array.isArray(d.category_ids) && d.category_ids.length) {
      cats = cats.filter(function (c) { return d.category_ids.indexOf(c.id) >= 0; });
    }
    if (!cats.length) throw new Error('Tidak ada kategori aktif untuk dibuatkan link.');
    const out = [];
    cats.forEach(function (cat) {
      const link = upsert_('ExamLinks', {
        candidate_id: candidate ? candidate.id : '', candidate_name: name, candidate_email: email,
        token_hash: '', status: 'active', device_id: '', token_version: '1',
        category_id: cat.id, category_name: cat.name,
        expires_at: d.expires_at || '', created_by: user.email,
      });
      const token = examDeterministicToken_(link.id, '1');
      upsert_('ExamLinks', { id: link.id, token_hash: examHash_(token) });
      CacheService.getScriptCache().put('exam_link_' + link.id, token, SESSION_SECONDS);
      out.push({ link_id: link.id, category_id: cat.id, category_name: cat.name, token: token, url: appUrl_() + '?exam=' + encodeURIComponent(token) });
    });
    examLog_(user.email, 'exam_create_candidate_links', candidate ? candidate.id : '', name + ' — ' + out.length + ' link per kategori');
    return { links: out, count: out.length };
  },

  examSetLinkStatus: function (d, user) {
    requireRole_(user, ['admin', 'recruiter']);
    const link = findById_('ExamLinks', d.id);
    if (!link) throw new Error('Link ujian tidak ditemukan.');
    const curVer = Number(link.token_version || 1);
    const nextVer = String(curVer + 1);
    if (d.status === 'cancelled') {
      upsert_('ExamLinks', { id: link.id, status: 'cancelled' });
      CacheService.getScriptCache().remove('exam_link_' + link.id);
      examLog_(user.email, 'exam_cancel_link', link.id, String(d.reason || '').slice(0, 200));
    } else if (d.status === 'active') {
      if (examFindSession_(link.id)) throw new Error('Link ini sudah memiliki sesi ujian. Gunakan Reset Akses dengan alasan wajib untuk memulai ulang.');
      const token = examDeterministicToken_(link.id, nextVer);
      upsert_('ExamLinks', { id: link.id, status: 'active', token_version: nextVer, token_hash: examHash_(token), device_id: '', started_at: '', expires_at: d.expires_at || link.expires_at });
      CacheService.getScriptCache().remove('exam_link_' + link.id);
      examLog_(user.email, 'exam_reopen_link', link.id, '');
    } else {
      throw new Error('Status tidak valid.');
    }
    return true;
  },

  examGetLinkUrl: function (d, user) {
    requireRole_(user, ['admin', 'recruiter']);
    if (!d || !d.id) throw new Error('ID link ujian wajib diisi.');
    const link = findById_('ExamLinks', d.id);
    if (!link) throw new Error('Link ujian tidak ditemukan.');
    const cacheKey = 'exam_link_' + link.id;
    let token = CacheService.getScriptCache().get(cacheKey);
    if (!token) {
      const version = String(link.token_version || '1');
      token = examDeterministicToken_(link.id, version);
      if (examHash_(token) !== link.token_hash) {
        throw new Error('Token tidak dapat dipulihkan. Silakan reset akses untuk menghasilkan token baru.');
      }
    }
    const now = examNowMs_();
    let status = link.status;
    let usable = true;
    if (link.status === 'cancelled') { status = 'cancelled'; usable = false; }
    else if (link.status === 'completed') { status = 'completed'; usable = false; }
    else if (link.expires_at && examDateMs_(link.expires_at) <= now) { status = 'expired'; usable = false; }
    examLog_(user.email, 'exam_get_link_url', link.id, link.candidate_name + ' | ' + link.category_name);
    return {
      url: appUrl_() + '?exam=' + encodeURIComponent(token),
      token: token,
      candidate_id: link.candidate_id || '',
      category_id: link.category_id || '',
      candidate_name: link.candidate_name || '',
      category_name: link.category_name || '',
      status: status,
      usable: usable,
      expires_at: link.expires_at || '',
      token_version: String(link.token_version || '1'),
    };
  },

  examResetLink: function (d, user) {
    requireRole_(user, ['admin']);
    const reason = String(d.reason || '').trim();
    if (!reason) throw new Error('Alasan reset wajib diisi.');
    const link = findById_('ExamLinks', d.id);
    if (!link) throw new Error('Link ujian tidak ditemukan.');
    const curVer = Number(link.token_version || 1);
    const nextVer = String(curVer + 1);
    const token = examDeterministicToken_(link.id, nextVer);
    withLock_(function () {
      const session = examFindSession_(link.id);
      if (session) remove_('ExamSessions', session.id);
      readAll_('ExamAnswers').filter(function (a) { return a.exam_link_id === link.id; }).forEach(function (a) { remove_('ExamAnswers', a.id); });
      readAll_('ExamScores').filter(function (s) { return s.exam_link_id === link.id; }).forEach(function (s) { remove_('ExamScores', s.id); });
      readAll_('ExamReviews').filter(function (r) { return r.exam_link_id === link.id; }).forEach(function (r) { remove_('ExamReviews', r.id); });
      upsert_('ExamLinks', {
        id: link.id, status: 'active', token_version: nextVer, token_hash: examHash_(token),
        device_id: '', device_bound_at: '', started_at: '', expires_at: d.expires_at || link.expires_at || ''
      });
      CacheService.getScriptCache().remove('exam_link_' + link.id);
    });
    examLog_(user.email, 'exam_reset_link', link.id, reason.slice(0, 500));
    return { ok: true, token: token, url: appUrl_() + '?exam=' + encodeURIComponent(token) };
  },

  examReviewData: function (d, user) {
    requireRole_(user, ['admin']);
    const link = findById_('ExamLinks', d.exam_link_id);
    if (!link) throw new Error('Link ujian tidak ditemukan.');
    const session = examFindSession_(link.id);
    const state = session ? examStateMap_(session) : {};
    const catIds = Object.keys(state);
    readAll_('ExamScores').forEach(function (s) {
      if (s.exam_link_id === link.id && catIds.indexOf(s.category_id) < 0) catIds.push(s.category_id);
    });
    if (link.category_id && catIds.indexOf(link.category_id) < 0) catIds.push(link.category_id);
    const catById = {};
    examCategories_(true).forEach(function (c) { catById[c.id] = c; });
    const qById = {};
    readAll_('ExamQuestions').forEach(function (q) { qById[q.id] = q; });
    const categories = catIds.map(function (catId) {
      const cat = catById[catId] || { id: catId, name: '(kategori terhapus)' };
      const st = state[catId] || {};
      const res = examComputeCategory_(link, session, cat, st);
      const score = readAll_('ExamScores').filter(function (s) { return s.exam_link_id === link.id && s.category_id === catId; })[0] || null;
      return {
        category: { id: cat.id, name: cat.name, code: cat.code || '', duration_minutes: cat.duration_minutes || '', question_count: cat.question_count || '', weight: cat.weight || '1' },
        state: { started: !!st.start, deadline: st.deadline || '', finished: !!st.finished, finished_at: st.finished_at || '', duration_minutes: st.duration_minutes || cat.duration_minutes || '', questions_total: res.rows.length },
        summary: score ? { correct: Number(score.correct), wrong: Number(score.wrong), empty: Number(score.empty), score: Number(score.score), max_score: Number(score.max_score), review_status: score.review_status || '', reviewed_by: score.reviewed_by || '', reviewed_at: score.reviewed_at || '' } : null,
        computed: { correct: res.correct, wrong: res.wrong, empty: res.empty, score: res.score, max_score: res.max_score },
        rows: res.rows.map(function (r) {
          const q = qById[r.question_id] || {};
          return {
            question_id: r.question_id, prompt: q.prompt || '', type: q.type || '', image_url: q.image_url || '',
            options: q.options ? examJson_(q.options, []) : [],
            answer_key: q.answer_key || '', answer_aliases: q.answer_aliases || '',
            candidate_answer: r.answer, answered_at: r.answered_at,
            status: r.status, points: r.points, auto_status: r.auto_status, auto_points: r.auto_points,
            override: r.override ? { correct: r.override.override_correct, points: r.override.override_points, note: r.override.note || '', reason: r.override.reason || '', actor: r.override.actor || '', at: r.override.created_at || '' } : null,
          };
        }),
      };
    });
    const linkOut = Object.assign({}, link);
    delete linkOut.token_hash;
    return {
      link: linkOut,
      session: session ? { id: session.id, status: session.status, started_at: session.started_at, finished_at: session.finished_at, current_category: session.current_category } : null,
      categories: categories,
      scoring_version: session ? (session.scoring_version || '') : '',
    };
  },

  examOverrideAnswer: function (d, user) {
    requireRole_(user, ['admin']);
    const reason = String(d.reason || '').trim();
    if (!reason) throw new Error('Alasan koreksi wajib diisi.');
    const link = findById_('ExamLinks', d.exam_link_id);
    if (!link) throw new Error('Link ujian tidak ditemukan.');
    const session = examFindSession_(link.id);
    const cat = findById_('ExamCategories', d.category_id);
    if (!cat) throw new Error('Kategori tidak ditemukan.');
    const q = findById_('ExamQuestions', d.question_id);
    if (!q) throw new Error('Soal tidak ditemukan.');
    const correct = d.correct === 'true' || d.correct === 'false' ? d.correct : '';
    let points = '';
    if (d.points !== undefined && d.points !== null && String(d.points).trim() !== '') {
      const p = Number(d.points);
      if (isNaN(p) || p < -1000 || p > 1000) throw new Error('Poin koreksi harus angka antara -1000 s.d. 1000.');
      points = String(p);
    }
    return withLock_(function () {
      const st = (session ? examStateMap_(session) : {})[cat.id] || {};
      const beforeRes = examComputeCategory_(link, session, cat, st);
      const beforeRow = beforeRes.rows.filter(function (r) { return r.question_id === q.id; })[0] || null;
      const before = beforeRow ? { status: beforeRow.status, points: beforeRow.points } : { status: '-', points: 0 };
      upsert_('ExamReviews', {
        exam_link_id: link.id, session_id: session ? session.id : '', category_id: cat.id, question_id: q.id,
        override_correct: correct, override_points: points,
        note: String(d.note || '').slice(0, 1000), reason: reason.slice(0, 500), actor: user.email,
      });
      const afterRes = examComputeCategory_(link, session, cat, st);
      const afterRow = afterRes.rows.filter(function (r) { return r.question_id === q.id; })[0] || null;
      const after = afterRow ? { status: afterRow.status, points: afterRow.points } : before;
      if (session) examStoreScore_(link, session, cat, afterRes, true);
      examLog_(user.email, 'exam_answer_override', q.id, JSON.stringify({ link: link.id, cat: cat.id, before: before, after: after, reason: reason }).slice(0, 500));
      return { before: before, after: after, summary: afterRes };
    });
  },

  examApproveCategory: function (d, user) {
    requireRole_(user, ['admin']);
    const score = readAll_('ExamScores').filter(function (s) { return s.exam_link_id === d.exam_link_id && s.category_id === d.category_id; })[0];
    if (!score) throw new Error('Nilai kategori belum difinalisasi.');
    const status = d.status === 'approved' ? 'approved' : '';
    upsert_('ExamScores', { id: score.id, review_status: status, reviewed_by: status ? user.email : '', reviewed_at: status ? examIso_() : '' });
    examLog_(user.email, status ? 'exam_approve_result' : 'exam_unapprove_result', d.exam_link_id, d.category_id);
    return true;
  },

  examRegrade: function (d, user) {
    requireRole_(user, ['admin']);
    const reason = String(d.reason || '').trim();
    if (!reason) throw new Error('Alasan penilaian ulang wajib diisi.');
    const link = findById_('ExamLinks', d.exam_link_id);
    if (!link) throw new Error('Link ujian tidak ditemukan.');
    const session = examFindSession_(link.id);
    const cat = findById_('ExamCategories', d.category_id);
    if (!cat) throw new Error('Kategori tidak ditemukan.');
    const st = (session ? examStateMap_(session) : {})[cat.id] || {};
    const res = examComputeCategory_(link, session, cat, st);
    if (session) examStoreScore_(link, session, cat, res, true);
    examLog_(user.email, 'exam_regrade', link.id, cat.id + ' | ' + reason.slice(0, 200) + ' | skor ' + res.score + '/' + res.max_score);
    return res;
  },

  examSaveScoring: function (d, user) {
    requireRole_(user, ['admin']);
    const c = d.config || {};
    const pc = c.default_points_correct === undefined ? 1 : Number(c.default_points_correct);
    const pw = c.default_points_wrong === undefined ? 0 : Number(c.default_points_wrong);
    const pe = c.default_points_empty === undefined ? 0 : Number(c.default_points_empty);
    const pg = c.passing_grade === undefined ? 60 : Number(c.passing_grade);
    const rounding = ['none', 'int', '1dp'].indexOf(c.rounding) >= 0 ? c.rounding : 'none';
    if (isNaN(pc) || isNaN(pw) || isNaN(pe) || pc < 0 || pc > 1000 || pw < -1000 || pw > 1000 || pe < 0 || pe > 1000) {
      throw new Error('Poin di luar rentang valid (benar/kosong 0–1000; salah -1000–1000). Penalti hanya berubah bila Anda menyetujuinya di sini.');
    }
    if (isNaN(pg) || pg < 0 || pg > 100) throw new Error('Passing grade harus antara 0–100.');
    const rows = readAll_('ExamScoringVersions');
    const version = rows.reduce(function (m, r) { return Math.max(m, Number(r.version) || 0); }, 0) + 1;
    const cfg = { default_points_correct: pc, default_points_wrong: pw, default_points_empty: pe, passing_grade: pg, rounding: rounding };
    const saved = upsert_('ExamScoringVersions', { version: String(version), config: JSON.stringify(cfg), note: String(d.note || '').slice(0, 500), created_by: user.email });
    examWriteSettings_({ exam_passing_grade: String(pg), exam_default_points_correct: String(pc), exam_default_points_wrong: String(pw), exam_default_points_empty: String(pe), exam_rounding: rounding });
    examLog_(user.email, 'exam_scoring_update', saved.id, 'versi ' + version + ' | ' + JSON.stringify(cfg));
    return { version: version, config: cfg };
  },

  examScores: function (d, user) {
    requireRole_(user, ['admin', 'recruiter']);
    return readAll_('ExamScores').filter(function (s) { return !d.exam_link_id || s.exam_link_id === d.exam_link_id; });
  },
});

function examValidateQuestion_(q, forImport) {
  if (!q) return 'Data soal kosong.';
  if (!q.category_id) return 'Kategori wajib dipilih.';
  if (!findById_('ExamCategories', q.category_id)) return 'Kategori tidak ditemukan.';
  const prompt = String(q.prompt || '').trim();
  if (!prompt) return 'Pertanyaan wajib diisi.';
  if (prompt.length > 5000) return 'Pertanyaan terlalu panjang (maks 5.000 karakter).';
  const type = q.type || 'multiple_choice';
  if (EXAM_TYPES.indexOf(type) < 0) return 'Tipe soal tidak valid.';
  const image = String(q.image_url || '');
  if (image) {
    const isData = /^data:image\/(png|jpe?g);base64,/.test(image);
    const isUrl = /^https:\/\//i.test(image);
    if (!isData && !isUrl) return 'Gambar harus berupa data URI gambar (png/jpeg) atau URL https.';
    if (isData && image.length > 45000) return 'Gambar terlalu besar untuk disimpan langsung (maks ±45.000 karakter). Kecilkan gambar atau gunakan URL.';
    if (isUrl && image.length > 2000) return 'URL gambar terlalu panjang.';
  }
  if (type !== 'essay') {
    const opts = typeof q.options === 'string' ? examJson_(q.options, []) : (q.options || []);
    if (!Array.isArray(opts) || opts.length < 2) return 'Soal pilihan ganda memerlukan minimal 2 pilihan jawaban.';
    if (opts.length > 8) return 'Maksimal 8 pilihan jawaban.';
    const vals = opts.map(function (o) { return String(o && typeof o === 'object' ? o.value : o); });
    const uniq = {};
    for (let i = 0; i < vals.length; i++) { if (uniq[vals[i]]) return 'Nilai pilihan jawaban ganda.'; uniq[vals[i]] = true; }
    const key = String(q.answer_key || '').trim();
    if (key && vals.indexOf(key) < 0) return 'Kunci jawaban harus sama dengan nilai salah satu pilihan (' + vals.join(', ') + ').';
  } else if (!String(q.answer_key || '').trim() && !forImport) {
    return 'Soal isian wajib memiliki kunci jawaban.';
  }
  const check = function (v, name) {
    if (v === undefined || v === '' || v === null) return '';
    const n = Number(v);
    if (isNaN(n) || n < -1000 || n > 1000) return 'Poin ' + name + ' harus angka antara -1000 s.d. 1000.';
    return '';
  };
  return check(q.points_correct, 'benar') || check(q.points_wrong, 'salah') || check(q.points_empty, 'kosong');
}

/* ======================= STAGE / EMAIL ======================= */
function onStageChange_(cand, oldStageId, user) {
  const stages = readAll_('Stages');
  const from = stages.filter(function (s) { return s.id === oldStageId; })[0] || {};
  const to = stages.filter(function (s) { return s.id === cand.stage_id; })[0] || {};
  logActivity_(cand.id, user.name, 'Pindah tahap', (from.name || '-') + ' → ' + (to.name || '-'));
  sendTemplate_('stage:' + cand.stage_id, cand);
}

function tplVars_(cand) {
  const s = getSettings_();
  const job = findById_('Jobs', cand.job_id) || {};
  const stage = findById_('Stages', cand.stage_id) || {};
  return {
    name: cand.name, email: cand.email, phone: cand.phone, job: job.title || '',
    department: job.department || '', location: job.location || '', stage: stage.name || '',
    company: s.company_name || '', date: Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd MMM yyyy'),
  };
}

function renderTpl_(str, vars) {
  return String(str || '').replace(/\{\{\s*(\w+)\s*\}\}/g, function (m, k) {
    var v = vars[k] != null ? vars[k] : '';
    return String(v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  });
}

function sendTemplate_(trigger, cand) {
  const s = getSettings_();
  if (!isTrue_(s.email_notifications) || !cand.email) return;
  const tpls = readAll_('EmailTemplates').filter(function (t) { return isTrue_(t.active) && t.trigger === trigger; });
  if (!tpls.length) return;
  const vars = tplVars_(cand);
  tpls.forEach(function (t) {
    try {
      MailApp.sendEmail({
        to: cand.email, subject: renderTpl_(t.subject, vars),
        htmlBody: renderTpl_(t.body, vars).replace(/\n/g, '<br>'),
        name: s.email_from_name || s.company_name || 'Rekrutmen',
      });
      logActivity_(cand.id, 'Sistem', 'Email otomatis', t.name);
    } catch (e) {
      logActivity_(cand.id, 'Sistem', 'Email gagal', t.name + ': ' + e.message);
    }
  });
}

/* ======================= FILE ======================= */
function saveFile_(file, jobTitle, candName) {
  if (!file || !file.data) throw new Error('File kosong.');
  const ext = String(file.name || '').split('.').pop().toLowerCase();
  if (ALLOWED_EXT.indexOf(ext) < 0) throw new Error('Format file tidak didukung (' + ALLOWED_EXT.join(', ') + ').');
  const bytes = Utilities.base64Decode(file.data);
  if (bytes.length > MAX_FILE_BYTES) throw new Error('Ukuran file maksimal 10 MB.');
  const mime = String(file.mime || '').toLowerCase();
  const mimeMap = { pdf: 'application/pdf', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', odt: 'application/vnd.oasis.opendocument.text', rtf: 'application/rtf', txt: 'text/plain' };
  const expectedMime = mimeMap[ext] || '';
  if (expectedMime && mime && mime !== expectedMime && !mime.startsWith('application/octet-stream')) throw new Error('Tipe file tidak sesuai dengan ekstensi.');
  const safe = String(candName || 'kandidat').replace(/[^\w\- ]+/g, '').trim() || 'kandidat';
  const fname = safe + ' - CV - ' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyyMMdd-HHmmss') + '.' + ext;
  const root = DriveApp.getFolderById(DRIVE_FOLDER_ID);
  const folderName = String(jobTitle || 'Umum').replace(/[\/\\]/g, '-');
  const it = root.getFoldersByName(folderName);
  const folder = it.hasNext() ? it.next() : root.createFolder(folderName);
  const f = folder.createFile(Utilities.newBlob(bytes, file.mime || 'application/octet-stream', fname));
  return { cv_url: f.getUrl(), cv_file_id: f.getId(), cv_name: fname };
}

/* ======================= AUTH ======================= */
function hash_(pw, salt) {
  const raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + pw, Utilities.Charset.UTF_8);
  return raw.map(function (b) { return ('0' + ((b + 256) % 256).toString(16)).slice(-2); }).join('');
}

/* ======================= LOGIN RATE LIMIT ======================= */
const LOGIN_MAX_ATTEMPTS = 5;
const LOGIN_LOCKOUT_MINUTES = 15;
function loginAttemptKey_(email) { return 'login_attempts_' + String(email || '').toLowerCase(); }
function loginLockoutKey_(email) { return 'login_lockout_' + String(email || '').toLowerCase(); }
function checkLoginRateLimit_(email) {
  const cache = CacheService.getScriptCache();
  const lockKey = loginLockoutKey_(email);
  const lockUntil = Number(cache.get(lockKey) || 0);
  if (lockUntil && Date.now() < lockUntil) throw new Error('Terlalu banyak percobaan gagal. Coba lagi dalam ' + Math.ceil((lockUntil - Date.now()) / 60000) + ' menit.');
}
function recordLoginFail_(email) {
  const cache = CacheService.getScriptCache();
  const key = loginAttemptKey_(email);
  const n = Number(cache.get(key) || 0) + 1;
  cache.put(key, String(n), 3600);
  if (n >= LOGIN_MAX_ATTEMPTS) {
    cache.put(loginLockoutKey_(email), String(Date.now() + LOGIN_LOCKOUT_MINUTES * 60000), LOGIN_LOCKOUT_MINUTES * 60 + 60);
  }
}
function clearLoginAttempts_(email) {
  const cache = CacheService.getScriptCache();
  cache.remove(loginAttemptKey_(email));
  cache.remove(loginLockoutKey_(email));
}

function makePassword_(pw) {
  if (String(pw).length < 6) throw new Error('Password minimal 6 karakter.');
  const salt = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
  return salt + '$' + hash_(String(pw), salt);
}
function checkPassword_(pw, stored) {
  const parts = String(stored || '').split('$');
  return parts.length === 2 && hash_(pw, parts[0]) === parts[1];
}
function getSessionUser_(token) {
  if (!token) return null;
  const raw = CacheService.getScriptCache().get('sess_' + token);
  if (!raw) return null;
  const u = JSON.parse(raw);
  u._token = token;
  return u;
}
function publicUser_(u) {
  return { id: u.id, name: u.name, email: u.email, role: u.role, active: u.active, created_at: u.created_at };
}
function requireRole_(user, roles) {
  if (!roles || roles.indexOf(user.role) < 0) throw new Error('Anda tidak memiliki akses untuk aksi ini.');
}

/* ======================= DATA LAYER ======================= */
let SS_CACHE_ = null;
const SHEET_CACHE_ = {};

function ss_() { return SS_CACHE_ || (SS_CACHE_ = SpreadsheetApp.openById(SPREADSHEET_ID)); }

function getSheet_(name) {
  if (SHEET_CACHE_[name]) return SHEET_CACHE_[name];
  let sh = ss_().getSheetByName(name);
  if (!sh) sh = ss_().insertSheet(name);
  const want = SCHEMA[name] || [];
  const width = Math.max(sh.getLastColumn(), 1);
  const head = sh.getRange(1, 1, 1, width).getValues()[0].map(String);
  const isEmpty = head.every(function (h) { return !h; });
  if (isEmpty) {
    sh.getRange(1, 1, 1, want.length).setValues([want]).setFontWeight('bold').setBackground('#eef2ff');
    sh.setFrozenRows(1);
    sh.getRange(1, 1, sh.getMaxRows(), want.length).setNumberFormat('@');
  } else {
    const missing = want.filter(function (h) { return head.indexOf(h) < 0; });
    if (missing.length) {
      const start = head.filter(String).length + 1;
      sh.getRange(1, start, 1, missing.length).setValues([missing]).setFontWeight('bold').setBackground('#eef2ff');
      sh.getRange(1, start, sh.getMaxRows(), missing.length).setNumberFormat('@');
    }
  }
  SHEET_CACHE_[name] = sh;
  return sh;
}

function headers_(sh) {
  return sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
}

function rowToObj_(h, r) {
  const o = {};
  h.forEach(function (k, i) {
    if (!k) return;
    let v = r[i];
    if (v instanceof Date) v = v.toISOString();
    else if (typeof v === 'number' || typeof v === 'boolean') v = String(v);
    o[k] = v == null ? '' : v;
  });
  return o;
}

const READ_CACHE_ = {};
function readAll_(name) {
  if (!READ_CACHE_[name]) {
    const sh = getSheet_(name);
    const last = sh.getLastRow();
    let rows = [];
    if (last >= 2) {
      const vals = sh.getRange(1, 1, last, sh.getLastColumn()).getValues();
      const h = vals.shift().map(String);
      rows = vals.filter(function (r) { return r[0] !== '' && r[0] != null; })
        .map(function (r) { return rowToObj_(h, r); });
    }
    READ_CACHE_[name] = rows;
  }
  // kembalikan salinan agar cache tidak termodifikasi
  return READ_CACHE_[name].map(function (r) { return Object.assign({}, r); });
}

function findById_(name, id) {
  if (!id) return null;
  return readAll_(name).filter(function (r) { return String(r.id) === String(id); })[0] || null;
}

function toCell_(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') v = JSON.stringify(v);
  v = String(v);
  if (/^[=]/.test(v)) v = "'" + v; // cegah formula injection
  return v;
}

function newId_() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

let LOCK_DEPTH_ = 0;
function withLock_(fn) {
  // Reentrant-safe: upsert_/remove_ juga memakai kunci yang sama di dalam aksi yang sudah terkunci.
  if (LOCK_DEPTH_ > 0) {
    LOCK_DEPTH_++;
    try { return fn(); } finally { LOCK_DEPTH_--; }
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  LOCK_DEPTH_ = 1;
  try { return fn(); } finally { LOCK_DEPTH_ = 0; lock.releaseLock(); }
}

function upsert_(name, rec) {
  delete READ_CACHE_[name];
  return withLock_(function () {
    const sh = getSheet_(name);
    const h = headers_(sh);
    const last = sh.getLastRow();
    const now = new Date().toISOString();
    let rowIdx = -1, existing = null;
    if (rec.id && last >= 2) {
      const ids = sh.getRange(2, 1, last - 1, 1).getValues();
      for (let i = 0; i < ids.length; i++) {
        if (String(ids[i][0]) === String(rec.id)) { rowIdx = i + 2; break; }
      }
      if (rowIdx > 0) existing = rowToObj_(h, sh.getRange(rowIdx, 1, 1, h.length).getValues()[0]);
    }
    const out = Object.assign({}, existing || {}, rec);
    if (!out.id) out.id = newId_();
    if (h.indexOf('created_at') >= 0 && !out.created_at) out.created_at = now;
    if (h.indexOf('updated_at') >= 0) out.updated_at = now;
    const row = h.map(function (k) { return k ? toCell_(out[k]) : ''; });
    if (rowIdx > 0) {
      sh.getRange(rowIdx, 1, 1, h.length).setValues([row]);
    } else {
      sh.getRange(last + 1, 1, 1, h.length).setNumberFormat('@').setValues([row]);
    }
    return rowToObj_(h, row.map(function (c) { return String(c).replace(/^'(?==)/, ''); }));
  });
}

function remove_(name, id) {
  delete READ_CACHE_[name];
  return withLock_(function () {
    const sh = getSheet_(name);
    const last = sh.getLastRow();
    if (last < 2) return false;
    const ids = sh.getRange(2, 1, last - 1, 1).getValues();
    for (let i = ids.length - 1; i >= 0; i--) {
      if (String(ids[i][0]) === String(id)) { sh.deleteRow(i + 2); return true; }
    }
    return false;
  });
}

function sanitizeRecord_(table, rec) {
  const allowed = SCHEMA[table];
  const out = {};
  Object.keys(rec).forEach(function (k) {
    if (allowed.indexOf(k) >= 0 && k !== 'created_at' && k !== 'updated_at') out[k] = rec[k];
  });
  return out;
}

function logActivity_(candId, user, action, detail) {
  try { upsert_('Activity', { candidate_id: candId, user: user, action: action, detail: detail || '' }); } catch (e) {}
}

function getSettings_() {
  const o = {};
  readAll_('Settings').forEach(function (r) { o[r.key] = r.value; });
  return o;
}

/* ======================= UTIL ======================= */
function isTrue_(v) { return v === true || String(v).toLowerCase() === 'true' || v === '1'; }
function sortByOrder_(arr) { return arr.sort(function (a, b) { return (Number(a.order) || 0) - (Number(b.order) || 0); }); }
function todayStr_() { return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd'); }
function esc_(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function appUrl_() { try { return ScriptApp.getService().getUrl() || ''; } catch (e) { return ''; } }

/* ======================= SETUP & SEED ======================= */
function ensureSetup_() {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('SETUP_DONE') === '4' && props.getProperty('EXAM_V2_MIGRATED') === '1') return;
  setup();
}

/** Jalankan sekali dari editor (atau otomatis saat pertama kali dibuka). Aman dijalankan ulang. */
function setup() {
  Object.keys(SCHEMA).forEach(getSheet_);
  const seed = function (name, rows) {
    if (readAll_(name).length) return;
    rows.forEach(function (r) { upsert_(name, r); });
  };

  const settings = getSettings_();
  const defaults = {
    company_name: 'PT Contoh Sejahtera',
    tagline: 'Bergabunglah dan tumbuh bersama kami',
    logo_url: '',
    primary_color: '#4f46e5',
    careers_title: 'Lowongan Pekerjaan',
    careers_intro: 'Kami mencari talenta terbaik untuk tumbuh bersama. Temukan posisi yang sesuai dan kirim lamaran Anda hari ini.',
    footer_text: '© PT Contoh Sejahtera. Semua hak dilindungi.',
    apply_button_text: 'Lamar Sekarang',
    success_message: 'Terima kasih! Lamaran Anda telah kami terima. Tim kami akan menghubungi Anda bila profil Anda sesuai.',
    cv_required: 'true',
    cv_label: 'Upload CV (PDF/DOC, maks 10 MB)',
    email_notifications: 'true',
    email_from_name: 'Tim Rekrutmen',
    admin_notify_email: '',
    show_salary: 'true',
    careers_enabled: 'true', applications_enabled: 'true', cv_upload_enabled: 'true',
    careers_closed_message: 'Saat ini kami belum membuka lowongan. Silakan kembali lagi nanti.',
    show_benefits: 'true', show_cta: 'true',
    module_interviews: 'true', module_rating: 'true', module_notes: 'true', module_export: 'true', module_email_manual: 'true',
    careers_benefits: 'Lingkungan Kolaboratif | Tim yang suportif dan budaya kerja yang saling menghargai.\n' +
      'Pengembangan Karier | Pelatihan rutin dan jenjang karier yang jelas.\n' +
      'Benefit Kompetitif | Gaji bersaing, BPJS, dan tunjangan yang menarik.\n' +
      'Keseimbangan Hidup | Jam kerja yang sehat dan cuti yang memadai.',
    cta_title: 'Belum menemukan posisi yang cocok?',
    cta_text: 'Kirimkan CV Anda kepada kami. Kami akan menghubungi Anda saat ada posisi yang sesuai dengan profil Anda.',
    cta_email: '',
  };
  const missing = {};
  Object.keys(defaults).forEach(function (k) { if (settings[k] === undefined) missing[k] = defaults[k]; });
  if (Object.keys(missing).length) {
    delete READ_CACHE_.Settings;
    const sh = getSheet_('Settings');
    const rows = Object.keys(missing).map(function (k) { return [k, missing[k]]; });
    sh.getRange(sh.getLastRow() + 1, 1, rows.length, 2).setNumberFormat('@').setValues(rows);
  }

  seed('Stages', [
    { name: 'Lamaran Masuk', color: '#64748b', order: '1', is_final: '' },
    { name: 'Screening', color: '#0ea5e9', order: '2', is_final: '' },
    { name: 'Interview', color: '#f59e0b', order: '3', is_final: '' },
    { name: 'Offering', color: '#8b5cf6', order: '4', is_final: '' },
    { name: 'Diterima', color: '#16a34a', order: '5', is_final: 'hired' },
    { name: 'Ditolak', color: '#dc2626', order: '6', is_final: 'rejected' },
  ]);

  seed('FormFields', [
    { label: 'Tanggal Lahir', key: 'tanggal_lahir', type: 'date', options: '', placeholder: '', required: 'false', order: '1', active: 'true' },
    { label: 'Domisili', key: 'domisili', type: 'text', options: '', placeholder: 'Kota tempat tinggal', required: 'true', order: '2', active: 'true' },
    { label: 'Pendidikan Terakhir', key: 'pendidikan', type: 'select', options: 'SMA/SMK\nD3\nS1\nS2\nS3', placeholder: '', required: 'true', order: '3', active: 'true' },
    { label: 'Pengalaman Kerja (tahun)', key: 'pengalaman', type: 'number', options: '', placeholder: '0', required: 'true', order: '4', active: 'true' },
    { label: 'Ekspektasi Gaji', key: 'ekspektasi_gaji', type: 'text', options: '', placeholder: 'Contoh: 8.000.000', required: 'false', order: '5', active: 'true' },
    { label: 'Profil LinkedIn / Portofolio', key: 'linkedin', type: 'url', options: '', placeholder: 'https://', required: 'false', order: '6', active: 'true' },
    { label: 'Ceritakan tentang diri Anda', key: 'cover_letter', type: 'textarea', options: '', placeholder: '', required: 'false', order: '7', active: 'true' },
  ]);

  seed('Master', [
    { type: 'department', value: 'Human Resources', order: '1' },
    { type: 'department', value: 'IT', order: '2' },
    { type: 'department', value: 'Finance', order: '3' },
    { type: 'department', value: 'Marketing', order: '4' },
    { type: 'department', value: 'Operasional', order: '5' },
    { type: 'location', value: 'Jakarta', order: '1' },
    { type: 'location', value: 'Bandung', order: '2' },
    { type: 'location', value: 'Surabaya', order: '3' },
    { type: 'location', value: 'Remote', order: '4' },
    { type: 'job_type', value: 'Full-time', order: '1' },
    { type: 'job_type', value: 'Part-time', order: '2' },
    { type: 'job_type', value: 'Kontrak', order: '3' },
    { type: 'job_type', value: 'Magang', order: '4' },
    { type: 'source', value: 'Website Karir', order: '1' },
    { type: 'source', value: 'LinkedIn', order: '2' },
    { type: 'source', value: 'Jobstreet', order: '3' },
    { type: 'source', value: 'Referensi Karyawan', order: '4' },
    { type: 'source', value: 'Input Manual', order: '5' },
  ]);

  const stages = sortByOrder_(readAll_('Stages'));
  const stageBy = function (n) { return (stages.filter(function (s) { return s.name === n; })[0] || {}).id || ''; };
  seed('EmailTemplates', [
    { name: 'Konfirmasi Lamaran', trigger: 'apply', active: 'true',
      subject: 'Lamaran Anda untuk posisi {{job}} telah diterima',
      body: 'Halo {{name}},\n\nTerima kasih telah melamar posisi {{job}} di {{company}}. Lamaran Anda sudah kami terima dan sedang dalam proses peninjauan.\n\nSalam,\nTim Rekrutmen {{company}}' },
    { name: 'Undangan Interview', trigger: 'stage:' + stageBy('Interview'), active: 'true',
      subject: 'Undangan Interview - {{job}}',
      body: 'Halo {{name}},\n\nSelamat! Anda lolos ke tahap interview untuk posisi {{job}}. Tim kami akan segera menghubungi Anda untuk jadwal detail.\n\nSalam,\nTim Rekrutmen {{company}}' },
    { name: 'Selamat Diterima', trigger: 'stage:' + stageBy('Diterima'), active: 'true',
      subject: 'Selamat! Anda diterima sebagai {{job}}',
      body: 'Halo {{name}},\n\nDengan senang hati kami informasikan bahwa Anda diterima untuk posisi {{job}} di {{company}}.\n\nSalam,\nTim Rekrutmen {{company}}' },
    { name: 'Pemberitahuan Tidak Lolos', trigger: 'stage:' + stageBy('Ditolak'), active: 'false',
      subject: 'Hasil Seleksi - {{job}}',
      body: 'Halo {{name}},\n\nTerima kasih atas minat Anda pada posisi {{job}}. Setelah pertimbangan, kami memutuskan untuk melanjutkan dengan kandidat lain. Semoga sukses untuk karier Anda.\n\nSalam,\nTim Rekrutmen {{company}}' },
    { name: 'Email Bebas', trigger: 'manual', active: 'true',
      subject: 'Informasi Rekrutmen - {{job}}',
      body: 'Halo {{name}},\n\n...\n\nSalam,\nTim Rekrutmen {{company}}' },
  ]);

  seed('Jobs', [{
    title: 'Staff Administrasi', department: 'Operasional', location: 'Jakarta', type: 'Full-time',
    salary: 'Rp 5.000.000 - Rp 7.000.000', quota: '2', deadline: '', status: 'Open',
    description: 'Mengelola administrasi harian, dokumen, dan mendukung operasional kantor.',
    requirements: '- Minimal D3 semua jurusan\n- Menguasai Microsoft Office\n- Teliti dan komunikatif',
  }]);

  seed('ExamCategories', [
    { name: 'Pengetahuan Umum', code: 'CAT-01', duration_minutes: '10', question_count: '10', type_rules: 'multiple_choice', order: '1', active: 'true', instructions: '', weight: '1', random_questions: 'false', random_options: 'false' },
    { name: 'HES', code: 'CAT-02', duration_minutes: '10', question_count: '10', type_rules: 'multiple_choice', order: '2', active: 'true', instructions: '', weight: '1', random_questions: 'false', random_options: 'false' },
    { name: 'Completed', code: 'CAT-03', duration_minutes: '30', question_count: '50', type_rules: '1-20 essay; 21-50 multiple_choice', order: '3', active: 'true', instructions: '', weight: '1', random_questions: 'false', random_options: 'false' },
    { name: 'Padanan Hubungan', code: 'CAT-04', duration_minutes: '10', question_count: '10', type_rules: 'multiple_choice', order: '4', active: 'true', instructions: '', weight: '1', random_questions: 'false', random_options: 'false' },
    { name: 'Matematika', code: 'CAT-05', duration_minutes: '20', question_count: '10', type_rules: 'multiple_choice', order: '5', active: 'true', instructions: '', weight: '1', random_questions: 'false', random_options: 'false' },
    { name: 'Deret Angka', code: 'CAT-06', duration_minutes: '20', question_count: '10', type_rules: 'image_multiple_choice', order: '6', active: 'true', instructions: '', weight: '1', random_questions: 'false', random_options: 'false' },
  ]);

  const users = readAll_('Users');
  let bootstrapPassword = '';
  if (!users.length) {
    bootstrapPassword = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '').slice(0, 8);
    upsert_('Users', { name: 'Administrator', email: 'admin@admin.com', password: makePassword_(bootstrapPassword),
      role: 'admin', active: 'true', must_change_password: 'true' });
    PropertiesService.getScriptProperties().setProperty('BOOTSTRAP_ADMIN_PASSWORD', bootstrapPassword);
  }
  // Catatan: jangan merotasi password admin yang sudah ada agar deployment aktif tidak terkunci.

  // --- Migrasi ujian v2 (aditif, aman dijalankan berulang; hanya sekali sukses) ---
  try {
    const props2 = PropertiesService.getScriptProperties();
    if (props2.getProperty('EXAM_V2_MIGRATED') !== '1') {
      readAll_('ExamCategories').forEach(function (c) {
        if (!String(c.code || '').trim()) {
          upsert_('ExamCategories', { id: c.id, code: 'CAT-' + String(Number(c.order) || 1).padStart(2, '0'), random_questions: 'false', random_options: 'false', weight: c.weight || '1' });
        }
      });
      // Soal lama tanpa status -> NEEDS_VERIFICATION (admin memverifikasi sebelum tampil ke kandidat)
      readAll_('ExamQuestions').forEach(function (q) {
        if (!String(q.verification_status || '').trim()) upsert_('ExamQuestions', { id: q.id, verification_status: 'NEEDS_VERIFICATION' });
      });
      if (!readAll_('ExamCandidates').length) {
        [
          { name: 'Amat Kodri', birth_place: 'Siak', birth_date: '1993-05-23' },
          { name: 'Erpan Atani', birth_place: 'Dayun', birth_date: '1997-12-06' },
          { name: 'Binsar Rajagukguk', birth_place: 'Dayun', birth_date: '1995-06-25' },
          { name: 'Arsyad Habib Nawawi', birth_place: 'Dayun', birth_date: '2008-08-01' },
          { name: 'Abdul Rahman', birth_place: 'Siak', birth_date: '1994-03-02' },
        ].forEach(function (c) { upsert_('ExamCandidates', Object.assign({ active: 'true', notes: 'Kandidat BSP Production' }, c)); });
      }
      if (!readAll_('ExamScoringVersions').length) {
        upsert_('ExamScoringVersions', { version: '1', config: JSON.stringify({ default_points_correct: 1, default_points_wrong: 0, default_points_empty: 0, passing_grade: 60, rounding: 'none' }), note: 'Konfigurasi awal migrasi v2', created_by: 'system' });
      }
      const examDefaults = { exam_title: 'Ujian Online Skill & Kompetensi', exam_project: 'BSP Production — SUPRACO', exam_enabled: 'true', exam_publish_results: 'false', exam_passing_grade: '60' };
      const curSettings = getSettings_();
      const missingEx = {};
      Object.keys(examDefaults).forEach(function (k) { if (curSettings[k] === undefined) missingEx[k] = examDefaults[k]; });
      if (Object.keys(missingEx).length) {
        delete READ_CACHE_.Settings;
        const sh = getSheet_('Settings');
        const exRows = Object.keys(missingEx).map(function (k) { return [k, missingEx[k]]; });
        sh.getRange(sh.getLastRow() + 1, 1, exRows.length, 2).setNumberFormat('@').setValues(exRows);
      }
      props2.setProperty('EXAM_V2_MIGRATED', '1');
    }
  } catch (e) { /* migrasi dijadwalkan ulang pada setup berikutnya */ }

  // Cek akses folder Drive
  DriveApp.getFolderById(DRIVE_FOLDER_ID).getName();
  PropertiesService.getScriptProperties().setProperty('SETUP_DONE', '4');
  return bootstrapPassword ? 'Setup selesai. Password bootstrap sekali pakai: ' + bootstrapPassword : 'Setup selesai';
}