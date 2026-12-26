// Smoke test UI Exam Control Center + alur kandidat via browser (harness lokal :8080).
const { chromium } = require('playwright');
const fs = require('fs');
const OUT = process.argv[2] || '.';
(async () => {
  const exe = process.env.CHROME_PATH || 'C:\\Users\\ASUS TUF\\AppData\\Local\\ms-playwright\\chromium-1254\\chrome-win64\\chrome.exe';
  const b = await chromium.launch(fs.existsSync(exe) ? { executablePath: exe } : {});
  const p = await b.newPage({ viewport: { width: 1400, height: 900 } });
  p.setDefaultTimeout(8000);
  const errs = [];
  p.on('pageerror', e => errs.push('pageerror: ' + e.message));
  p.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  p.on('dialog', d => d.accept());
  const step = async (name, fn) => { try { await fn(); console.log('✔', name); } catch (e) { console.log('✘', name, e.message.split('\n')[0]); errs.push(name); } };

  await p.goto('http://localhost:8080/?page=admin');
  await step('login', async () => {
    await p.fill('input[type=email]', 'admin@admin.com');
    await p.fill('input[type=password]', 'admin123');
    await p.click('button:has-text("Masuk")');
    await p.waitForSelector('.nav a:has-text("Ujian Online")', { timeout: 8000 });
  });
  await step('buka tab Ujian Online', async () => {
    await p.click('.nav a:has-text("Ujian Online")');
    await p.waitForSelector('.tabs a:has-text("Ringkasan")');
    await p.waitForSelector('.stat:has-text("Kandidat ujian")');
  });
  await p.screenshot({ path: OUT + '/exam-1-dashboard.png' });
  for (const [tab, marker] of [
    ['Konfigurasi Ujian', 'Pengaturan ujian'],
    ['Kategori', 'Kategori ujian'],
    ['Bank Soal', 'Soal Baru'],
    ['Import Soal', 'Import Questions Center'],
    ['Verifikasi Kunci', 'Answer Key Verification Center'],
    ['Kandidat', 'Kandidat BSP Production'],
    ['Link Ujian', 'Buat link ujian kandidat'],
    ['Monitoring', 'Sisa waktu dihitung'],
    ['Review Jawaban', 'Pilih kandidat untuk memulai review'],
    ['Penilaian', 'Scoring & Grading Settings'],
    ['Hasil & Ranking', 'Export Excel'],
    ['Audit Log', 'Audit Logs'],
  ]) {
    await step('sub-tab ' + tab, async () => {
      await p.click('.tabs a:has-text("' + tab + '")');
      await p.waitForSelector('text=' + marker, { timeout: 5000 });
    });
  }
  await p.screenshot({ path: OUT + '/exam-2-audit.png' });

  let cat1Url = null;
  await step('buat 6 link kandidat QA via UI', async () => {
    await p.click('.tabs a:has-text("Kandidat")');
    await p.waitForSelector('text=Kandidat BSP Production');
    await p.click('button:has-text("Buat 6 Link") >> nth=0');
    await p.waitForSelector('text=Link ujian baru — salin sekarang', { timeout: 8000 });
    const inputs = await p.locator('input[readonly]').all();
    for (const inp of inputs) {
      const v = await inp.inputValue();
      const badge = await inp.locator('xpath=../span').textContent().catch(() => '');
      if (String(badge).includes('Pengetahuan Umum') || v.includes('exam=')) { cat1Url = v; break; }
    }
    if (!cat1Url) throw new Error('URL link CAT-01 tidak ditemukan');
  });
  await p.screenshot({ path: OUT + '/exam-3-links.png' });

  if (cat1Url) {
    const p2 = await b.newPage({ viewport: { width: 390, height: 844 } });
    p2.on('console', m => { if (m.type() === 'error') errs.push('candidate console: ' + m.text()); });
    p2.on('pageerror', e => errs.push('candidate pageerror: ' + e.message));
    await p2.goto(cat1Url);
    await step('halaman kandidat: instruksi + mulai', async () => {
      await p2.waitForSelector('button:has-text("Mulai ujian")', { timeout: 8000 });
      await p2.screenshot({ path: OUT + '/exam-4-candidate-landing.png' });
      await p2.click('button:has-text("Mulai ujian")');
      await p2.waitForSelector('.exam-sticky', { timeout: 8000 });
    });
    await step('jawab soal pertama', async () => {
      const radio = p2.locator('.exam-q input[type=radio]').first();
      await radio.check({ force: true });
      await p2.waitForTimeout(800);
      const saved = await p2.locator('text=Tersimpan otomatis').count();
      if (!saved) throw new Error('indikator tersimpan tidak muncul');
    });
    await p2.screenshot({ path: OUT + '/exam-5-candidate-exam.png' });
    await p2.close();
  }
  console.log('ERRORS:', errs);
  await b.close();
  process.exit(errs.length ? 1 : 0);
})();
