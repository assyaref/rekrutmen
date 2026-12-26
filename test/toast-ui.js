// Uji sistem toast: error login, sukses toggle fitur (tumpukan), dedupe, hover-pause,
// auto-dismiss, tombol tutup, validasi form ujian, dan token ujian palsu.
const { chromium } = require('playwright');
const fs = require('fs');
const OUT = process.argv[2] || '.';
(async () => {
  const exe = process.env.CHROME_PATH || 'C:\\Users\\ASUS TUF\\AppData\\Local\\ms-playwright\\chromium-1254\\chrome-win64\\chrome.exe';
  const b = await chromium.launch(fs.existsSync(exe) ? { executablePath: exe } : {});
  const p = await b.newPage({ viewport: { width: 1400, height: 900 } });
  p.setDefaultTimeout(10000);
  const errs = [];
  p.on('pageerror', e => errs.push('pageerror: ' + e.message));
  p.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) errs.push('console: ' + m.text()); });
  p.on('dialog', d => d.accept());
  const step = async (name, fn) => { try { await fn(); console.log('✔', name); } catch (e) { console.log('✘', name, e.message.split('\n')[0]); errs.push(name); } };
  const toastCount = () => p.locator('.toast-x').count();
  const toastText = () => p.locator('.toast-x .toast-msg').allInnerTexts();

  await p.goto('http://localhost:8080/?page=admin');
  await step('login salah -> toast error', async () => {
    await p.fill('input[type=email]', 'admin@admin.com');
    await p.fill('input[type=password]', 'salah123');
    await p.click('button:has-text("Masuk")');
    await p.waitForSelector('.toast-x.is-error', { timeout: 8000 });
    const t = (await toastText()).join(' ');
    if (!/Email atau password salah/.test(t)) throw new Error('isi toast: ' + t);
  });
  await p.screenshot({ path: OUT + '/toast-1-login-error.png' });

  await step('login benar', async () => {
    await p.fill('input[type=password]', 'admin123');
    await p.click('button:has-text("Masuk")');
    await p.waitForSelector('.nav a:has-text("Pengaturan")', { timeout: 8000 });
  });

  await step('toggle fitur -> toast sukses + tumpukan + dedupe', async () => {
    await p.click('.nav a:has-text("Pengaturan")');
    await p.click('.tabs a:has-text("Fitur")');
    await p.waitForSelector('button.switch[data-key=applications_enabled]');
    await p.click('button.switch[data-key=applications_enabled]');
    await p.waitForSelector('.toast-x.is-success:has-text("Dinonaktifkan")', { timeout: 8000 });
    await p.click('button.switch[data-key=applications_enabled]');
    await p.waitForSelector('.toast-x.is-success:has-text("Diaktifkan")', { timeout: 8000 });
    await p.waitForTimeout(400);
    const n = await toastCount();
    if (n < 2) throw new Error('toast tidak tertumpuk, jumlah=' + n);
    // Klik toggle yang sama dua kali lagi dengan pesan identik berurutan -> tidak boleh dobel persis
    await p.click('button.switch[data-key=applications_enabled]');
    await p.waitForTimeout(1200);
    const texts = await toastText();
    const uniq = new Set(texts);
    if (uniq.size !== texts.length) throw new Error('toast duplikat persis: ' + JSON.stringify(texts));
    // kembalikan ke keadaan awal (aktif)
    const isOn = await p.locator('button.switch.on[data-key=applications_enabled]').count();
    if (!isOn) await p.click('button.switch[data-key=applications_enabled]');
  });
  await p.screenshot({ path: OUT + '/toast-2-stack.png' });

  await step('hover menahan toast, lepas -> auto-dismiss', async () => {
    const first = p.locator('.toast-x').first();
    await first.hover();
    await p.waitForTimeout(4200);
    if (!(await first.isVisible().catch(() => false))) throw new Error('toast hilang saat hover');
    await p.mouse.move(10, 10);
    await first.waitFor({ state: 'detached', timeout: 9000 });
  });

  await step('tombol tutup menutup toast', async () => {
    await p.click('button.switch[data-key=applications_enabled]');
    await p.waitForSelector('.toast-x.is-success', { timeout: 8000 });
    const before = await toastCount();
    await p.locator('.toast-x .toast-x-btn').first().click();
    await p.waitForTimeout(400);
    const after = await toastCount();
    if (!(after < before)) throw new Error('tombol tutup tidak bekerja (' + before + ' -> ' + after + ')');
    const isOn = await p.locator('button.switch.on[data-key=applications_enabled]').count();
    if (!isOn) await p.click('button.switch[data-key=applications_enabled]');
    await p.waitForTimeout(600);
  });

  await step('validasi form soal -> toast error', async () => {
    await p.click('.nav a:has-text("Ujian Online")');
    await p.click('.tabs a:has-text("Bank Soal")');
    await p.waitForSelector('button:has-text("Soal Baru")');
    await p.click('button:has-text("Soal Baru")');
    await p.waitForSelector('text=Soal Baru');
    // kosongkan kategori pada form soal -> simpan -> toast error validasi (bukan submit browser)
    await p.locator('.card:has(button:has-text("Simpan Soal")) select').first().selectOption('');
    await p.click('button:has-text("Simpan Soal")');
    await p.waitForSelector('.toast-x.is-error:has-text("Pilih kategori")', { timeout: 6000 });
  });
  await p.screenshot({ path: OUT + '/toast-3-validation.png' });

  await step('token ujian palsu -> toast error kandidat', async () => {
    const p2 = await b.newPage({ viewport: { width: 390, height: 844 } });
    p2.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) errs.push('candidate: ' + m.text()); });
    await p2.goto('http://localhost:8080/?exam=token-palsu-uji-123');
    await p2.waitForSelector('.toast-x.is-error', { timeout: 10000 });
    const t = await p2.locator('.toast-x .toast-msg').first().innerText();
    if (!/tidak valid/.test(t)) throw new Error('isi toast kandidat: ' + t);
    await p2.screenshot({ path: OUT + '/toast-4-candidate-mobile.png' });
    await p2.close();
  });

  console.log('ERRORS:', errs);
  await b.close();
  process.exit(errs.length ? 1 : 0);
})();
