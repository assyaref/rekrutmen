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
  ExamCategories: ['id', 'name', 'duration_minutes', 'question_count', 'type_rules', 'order', 'active'],
  ExamQuestions: ['id', 'category_id', 'type', 'prompt', 'image_url', 'options', 'answer_key', 'answer_aliases', 'points_correct', 'points_wrong', 'points_empty', 'order', 'active'],
  ExamLinks: ['id', 'candidate_id', 'candidate_name', 'candidate_email', 'token_hash', 'status', 'device_id', 'device_bound_at', 'started_at', 'expires_at', 'created_by', 'created_at', 'updated_at'],
  ExamSessions: ['id', 'exam_link_id', 'status', 'device_id', 'current_category', 'category_state', 'started_at', 'expires_at', 'finished_at', 'updated_at'],
  ExamAnswers: ['id', 'exam_link_id', 'session_id', 'category_id', 'question_id', 'answer', 'answered_at', 'accepted'],
  ExamScores: ['id', 'exam_link_id', 'session_id', 'category_id', 'correct', 'wrong', 'empty', 'score', 'max_score', 'finalized_at'],
  ExamAudit: ['id', 'actor', 'action', 'target_id', 'detail', 'created_at'],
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
function examJson_(v, fallback) {
  try { return JSON.parse(v || ''); } catch (e) { return fallback; }
}
function examNowMs_() { return new Date().getTime(); }
function examDateMs_(v) { const t = new Date(v).getTime(); return isNaN(t) ? 0 : t; }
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
function examAdvance_(link, session) {
  if (!session || session.status !== 'started') return session;
  const now = examNowMs_();
  let state = examJson_(session.category_state, []);
  const cats = examCategories_(false);
  let changed = false;
  for (let i = 0; i < state.length; i++) {
    if (!state[i].finished && state[i].deadline && examDateMs_(state[i].deadline) <= now) {
      state[i].finished = true;
      state[i].finished_reason = 'timeout';
      examFinalizeCategory_(link, session, examCategories_(false)[i]);
      changed = true;
    }
  }
  let current = -1;
  for (let i = 0; i < state.length; i++) { if (!state[i].finished) { current = i; break; } }
  if (current < 0) {
    session.status = 'completed';
    session.finished_at = new Date(now).toISOString();
  } else {
    session.current_category = cats[current] ? cats[current].id : '';
  }
  if (changed || session.status === 'completed') {
    upsert_('ExamSessions', { id: session.id, status: session.status, current_category: session.current_category,
      category_state: JSON.stringify(state), finished_at: session.finished_at || '', updated_at: new Date(now).toISOString() });
  }
  return Object.assign({}, session, { category_state: JSON.stringify(state), current_category: session.current_category });
}
function examFinalizeCategory_(link, session, cat) {
  if (!cat) return;
  if (readAll_('ExamScores').some(function (s) { return s.exam_link_id === link.id && s.category_id === cat.id; })) return;
  const questions = readAll_('ExamQuestions').filter(function (q) { return q.category_id === cat.id && isTrue_(q.active); });
  const answers = readAll_('ExamAnswers').filter(function (a) { return a.exam_link_id === link.id && a.category_id === cat.id; });
  let correct = 0, wrong = 0, empty = 0, score = 0, max = 0;
  questions.forEach(function (q) {
    const ans = answers.filter(function (a) { return a.question_id === q.id; }).sort(function (a, b) { return String(b.answered_at).localeCompare(String(a.answered_at)); })[0];
    const pc = Number(q.points_correct || 1), pw = Number(q.points_wrong || 0), pe = Number(q.points_empty || 0);
    max += pc;
    if (!ans || String(ans.answer).trim() === '') { empty++; score += pe; }
    else if (examIsCorrect_(ans.answer, q)) { correct++; score += pc; }
    else { wrong++; score += pw; }
  });
  upsert_('ExamScores', { exam_link_id: link.id, session_id: session.id, category_id: cat.id, correct: correct, wrong: wrong,
    empty: empty, score: score, max_score: max, finalized_at: new Date().toISOString() });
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

Object.assign(PUBLIC_ACTIONS, {
  examInit: function (d) {
    const link = examFindLink_(d.token);
    let session = link ? examFindSession_(link.id) : null;
    examLinkState_(link, session);
    if (session) session = examAdvance_(link, session);
    return { candidate_name: link.candidate_name, status: session ? session.status : 'ready',
      bound: !!(session && session.device_id), bound_same: !d.device_id || !session || !session.device_id || d.device_id === session.device_id,
      categories: examCategories_(false).map(function (c) { return { id: c.id, name: c.name, duration_minutes: Number(c.duration_minutes), question_count: Number(c.question_count) }; }) };
  },
  examStart: function (d) {
    return withLock_(function () {
      const link = examFindLink_(d.token);
      examLinkState_(link, examFindSession_(link && link.id));
      if (!d.device_id) throw new Error('Identitas perangkat diperlukan.');
      let session = examFindSession_(link.id);
      if (session && session.device_id && session.device_id !== d.device_id) throw new Error('Sesi ujian sudah dikunci pada perangkat lain.');
      if (!session) {
        const cats = examCategories_(false);
        if (!cats.length) throw new Error('Kategori ujian belum dikonfigurasi.');
        const now = examNowMs_();
        const state = cats.map(function (c) { return { deadline: '', finished: false }; });
        session = upsert_('ExamSessions', { exam_link_id: link.id, status: 'started', device_id: d.device_id,
          current_category: cats[0].id, category_state: JSON.stringify(state), started_at: new Date(now).toISOString(),
          expires_at: link.expires_at || '', finished_at: '' });
        upsert_('ExamLinks', { id: link.id, status: 'started', device_id: d.device_id, device_bound_at: new Date(now).toISOString(), started_at: new Date(now).toISOString() });
      }
      const cats = examCategories_(false);
      let state = examJson_(session.category_state, []);
      const now = examNowMs_();
      const current = cats.findIndex(function (c) { return c.id === session.current_category; });
      if (state[current] && !state[current].deadline) {
        state[current].start = new Date(now).toISOString();
        state[current].deadline = new Date(now + Number(cats[current].duration_minutes || 10) * 60000).toISOString();
        session.category_state = JSON.stringify(state);
        upsert_('ExamSessions', { id: session.id, category_state: session.category_state, current_category: cats[current].id });
      }
      return examState_(link, session);
    });
  },
  examState: function (d) {
    const link = examFindLink_(d.token);
    let session = examFindSession_(link && link.id);
    examLinkState_(link, session);
    if (!session || session.device_id !== d.device_id) throw new Error('Sesi perangkat tidak sesuai.');
    session = examAdvance_(link, session);
    return examState_(link, session);
  },
  examFinishCategory: function (d) {
    return withLock_(function () {
      const link = examFindLink_(d.token);
      let session = examFindSession_(link && link.id);
      examLinkState_(link, session);
      if (!session || session.device_id !== d.device_id) throw new Error('Sesi perangkat tidak sesuai.');
      const state = examJson_(session.category_state, []);
      const cats = examCategories_(false);
      const ci = cats.findIndex(function (c) { return c.id === d.category_id; });
      if (ci >= 0 && d.category_id === session.current_category && state[ci] && state[ci].deadline) {
        state[ci].deadline = new Date(examNowMs_() - 1).toISOString();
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
      let session = examFindSession_(link && link.id);
      examLinkState_(link, session);
      if (!session || session.device_id !== d.device_id) throw new Error('Sesi perangkat tidak sesuai.');
      session = examAdvance_(link, session);
      if (session.status !== 'started') throw new Error('Ujian telah selesai.');
      const state = examJson_(session.category_state, []);
      const cats = examCategories_(false);
      const ci = cats.findIndex(function (c) { return c.id === session.current_category; });
      if (ci < 0 || !state[ci] || !state[ci].deadline || examDateMs_(state[ci].deadline) <= examNowMs_()) throw new Error('Waktu kategori telah habis.');
      const q = findById_('ExamQuestions', d.question_id);
      if (!q || q.category_id !== session.current_category) throw new Error('Soal tidak tersedia pada kategori ini.');
      upsert_('ExamAnswers', { exam_link_id: link.id, session_id: session.id, category_id: session.current_category,
        question_id: q.id, answer: d.answer == null ? '' : d.answer, answered_at: new Date().toISOString(), accepted: 'true' });
      return { ok: true };
    });
  },
});

function examState_(link, session) {
  if (!session) return { status: 'ready', current_category: null, deadline: null, questions: [] };
  if (session.status === 'completed') return { status: 'completed', current_category: null, deadline: null, questions: [] };
  const cats = examCategories_(false);
  const ci = cats.findIndex(function (c) { return c.id === session.current_category; });
  const state = examJson_(session.category_state, []);
  if (ci < 0 || session.status !== 'started') return { status: session.status, current_category: null, deadline: null, questions: [] };
  const cat = cats[ci];
  const questions = readAll_('ExamQuestions').filter(function (q) { return q.category_id === cat.id && isTrue_(q.active); })
    .sort(function (a, b) { return (Number(a.order) || 0) - (Number(b.order) || 0); })
    .filter(function () { return !!(state[ci] && state[ci].deadline); })
    .map(function (q) { return { id: q.id, type: q.type, prompt: q.prompt, image_url: q.image_url, options: q.options ? examJson_(q.options, []) : [] }; });
  const answers = readAll_('ExamAnswers').filter(function (a) { return a.exam_link_id === link.id && a.category_id === cat.id; });
  const answerMap = {};
  answers.forEach(function (a) { answerMap[a.question_id] = a.answer; });
  return { status: session.status, current_category: cat, deadline: state[ci] && state[ci].deadline || null,
    questions: questions, answers: answerMap };
}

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
    return { categories: examCategories_(true), questions: questions, links: readAll_('ExamLinks'), sessions: readAll_('ExamSessions'),
      scores: readAll_('ExamScores'), audit: readAll_('ExamAudit') };
  },
  examCreateLink: function (d, user) {
    requireRole_(user, ['admin', 'recruiter']);
    const candidate = d.candidate_id ? findById_('Candidates', d.candidate_id) : null;
    const name = String(d.candidate_name || (candidate && candidate.name) || '').trim();
    const email = String(d.candidate_email || (candidate && candidate.email) || '').trim();
    if (!name) throw new Error('Nama kandidat wajib diisi.');
    const token = examRandomToken_();
    const link = upsert_('ExamLinks', { candidate_id: candidate ? candidate.id : '', candidate_name: name, candidate_email: email,
      token_hash: examHash_(token), status: 'active', device_id: '', expires_at: d.expires_at || '', created_by: user.email });
    examLog_(user.email, 'create_exam_link', link.id, name);
    return { link: link, token: token, url: appUrl_() + '?exam=' + encodeURIComponent(token) };
  },
  examSetLinkStatus: function (d, user) {
    requireRole_(user, ['admin', 'recruiter']);
    const link = findById_('ExamLinks', d.id);
    if (!link) throw new Error('Link ujian tidak ditemukan.');
    if (d.status === 'cancelled') upsert_('ExamLinks', { id: link.id, status: 'cancelled' });
    else if (d.status === 'active') upsert_('ExamLinks', { id: link.id, status: 'active', device_id: '', started_at: '', expires_at: d.expires_at || link.expires_at });
    else throw new Error('Status tidak valid.');
    examLog_(user.email, d.status === 'cancelled' ? 'cancel_exam' : 'reopen_exam', link.id, d.status);
    return true;
  },
  examSaveQuestion: function (d, user) {
    requireRole_(user, ['admin']);
    const q = d.question || d;
    if (!q.category_id || !q.prompt) throw new Error('Kategori dan pertanyaan wajib diisi.');
    return upsert_('ExamQuestions', { id: q.id || '', category_id: q.category_id, type: q.type || 'multiple_choice',
      prompt: q.prompt, image_url: q.image_url || '', options: typeof q.options === 'object' ? JSON.stringify(q.options) : (q.options || ''),
      answer_key: q.answer_key || '', answer_aliases: q.answer_aliases || '', points_correct: q.points_correct === undefined ? 1 : q.points_correct,
      points_wrong: q.points_wrong === undefined ? 0 : q.points_wrong, points_empty: q.points_empty === undefined ? 0 : q.points_empty,
      order: q.order || '', active: q.active === undefined ? 'true' : q.active });
  },
  examImport: function (d, user) {
    requireRole_(user, ['admin']);
    let payload = d.json;
    if (!payload && d.file && d.file.data) payload = Utilities.newBlob(Utilities.base64Decode(d.file.data), d.file.mime || 'application/json', d.file.name).getDataAsString();
    if (!payload && d.drive_file_id) payload = DriveApp.getFileById(d.drive_file_id).getBlob().getDataAsString();
    if (!payload) throw new Error('Unggahan soal atau Drive file wajib diberikan.');
    let rows;
    try { rows = JSON.parse(payload); } catch (e) { throw new Error('Format impor harus JSON.'); }
    if (!Array.isArray(rows)) throw new Error('JSON impor harus berupa array soal.');
    rows.forEach(function (q) {
      if (!q.category_id || !q.prompt) throw new Error('Setiap soal memerlukan category_id dan prompt.');
      upsert_('ExamQuestions', { category_id: q.category_id, type: q.type || 'multiple_choice', prompt: q.prompt,
        image_url: q.image_url || '', options: typeof q.options === 'object' ? JSON.stringify(q.options) : (q.options || ''),
        answer_key: q.answer_key || '', answer_aliases: q.answer_aliases || '', points_correct: q.points_correct === undefined ? 1 : q.points_correct,
        points_wrong: q.points_wrong === undefined ? 0 : q.points_wrong, points_empty: q.points_empty === undefined ? 0 : q.points_empty,
        order: q.order || '', active: q.active === undefined ? 'true' : q.active });
    });
    examLog_(user.email, 'import_questions', '', rows.length + ' soal');
    return { imported: rows.length };
  },
  examScores: function (d, user) {
    requireRole_(user, ['admin', 'recruiter']);
    return readAll_('ExamScores').filter(function (s) { return !d.exam_link_id || s.exam_link_id === d.exam_link_id; });
  },
});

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

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try { return fn(); } finally { lock.releaseLock(); }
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
  if (props.getProperty('SETUP_DONE') === '4') return;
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
    { name: 'Pengetahuan Umum', duration_minutes: '10', question_count: '10', type_rules: 'multiple_choice', order: '1', active: 'true' },
    { name: 'HES', duration_minutes: '10', question_count: '10', type_rules: 'multiple_choice', order: '2', active: 'true' },
    { name: 'Completed', duration_minutes: '30', question_count: '50', type_rules: '1-20 essay; 21-50 multiple_choice', order: '3', active: 'true' },
    { name: 'Padanan Hubungan', duration_minutes: '10', question_count: '10', type_rules: 'multiple_choice', order: '4', active: 'true' },
    { name: 'Matematika', duration_minutes: '20', question_count: '10', type_rules: 'multiple_choice', order: '5', active: 'true' },
    { name: 'Deret Angka', duration_minutes: '20', question_count: '10', type_rules: 'image_multiple_choice', order: '6', active: 'true' },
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

  // Cek akses folder Drive
  DriveApp.getFolderById(DRIVE_FOLDER_ID).getName();
  PropertiesService.getScriptProperties().setProperty('SETUP_DONE', '4');
  return bootstrapPassword ? 'Setup selesai. Password bootstrap sekali pakai: ' + bootstrapPassword : 'Setup selesai';
}
