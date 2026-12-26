// Uji UI Import Center: DOCX, CSV (pemetaan kolom), PDF, gambar, kunci jawaban CSV.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const OUT = process.argv[2] || '.';
const FX = path.join(__dirname, 'fixtures');
(async () => {
  const exe = process.env.CHROME_PATH || 'C:\\Users\\ASUS TUF\\AppData\\Local\\ms-playwright\\chromium-1254\\chrome-win64\\chrome.exe';
  const b = await chromium.launch(fs.existsSync(exe) ? { executablePath: exe } : {});
  const p = await b.newPage({ viewport: { width: 1400, height: 900 } });
  p.setDefaultTimeout(15000);
  const errs = [];
  p.on('pageerror', e => errs.push('pageerror: ' + e.message));
  p.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  p.on('dialog', d => d.accept());
  const step = async (name, fn) => { try { await fn(); console.log('✔', name); } catch (e) { console.log('✘', name, e.message.split('\n')[0]); errs.push(name); } };

  await p.goto('http://localhost:8080/?page=admin');
  await step('login + buka Import', async () => {
    await p.fill('input[type=email]', 'admin@admin.com');
    await p.fill('input[type=password]', 'admin123');
    await p.click('button:has-text("Masuk")');
    await p.waitForSelector('.nav a:has-text("Ujian Online")');
    await p.click('.nav a:has-text("Ujian Online")');
    await p.click('.tabs a:has-text("Import Soal")');
    await p.waitForSelector('text=Import Questions Center');
  });

  await step('import DOCX -> pratinjau 2 soal', async () => {
    await p.locator('.dropzone input[type=file]').setInputFiles(path.join(FX, 'soal-qa.docx'));
    await p.waitForSelector('text=Pratinjau hasil ekstraksi', { timeout: 20000 });
    const promptVal = await p.locator('.imp-row textarea').first().inputValue();
    if (!promptVal.includes('Apa ibu kota Indonesia')) throw new Error('isi soal DOCX tidak terbaca: ' + promptVal.slice(0, 120));
    const rows = await p.locator('.imp-row').count();
    if (rows !== 2) throw new Error('jumlah soal DOCX: ' + rows);
  });
  await p.screenshot({ path: OUT + '/imp-1-docx-preview.png' });
  await step('simpan impor DOCX', async () => {
    await p.click('button:has-text("Import Questions")');
    await p.waitForSelector('text=Impor selesai', { timeout: 15000 });
  });

  await step('import CSV -> pemetaan kolom -> pratinjau', async () => {
    await p.locator('.dropzone input[type=file]').setInputFiles(path.join(FX, 'soal-qa.csv'));
    await p.waitForSelector('text=Petakan kolom spreadsheet', { timeout: 20000 });
    await p.click('button:has-text("Buat Pratinjau")');
    await p.waitForSelector('text=Pratinjau hasil ekstraksi');
    const promptVal = await p.locator('.imp-row textarea').first().inputValue();
    if (!promptVal.includes('Ibu kota Jepang')) throw new Error('isi CSV tidak terbaca: ' + promptVal.slice(0, 120));
    await p.click('button:has-text("Save as Draft")');
    await p.waitForSelector('text=Impor selesai');
  });

  await step('import PDF teks -> pratinjau', async () => {
    await p.locator('.dropzone input[type=file]').setInputFiles(path.join(FX, 'soal-qa.pdf'));
    await p.waitForSelector('text=Pratinjau hasil ekstraksi', { timeout: 20000 });
    const promptVal = await p.locator('.imp-row textarea').first().inputValue();
    if (!promptVal.includes('Warna langit')) throw new Error('isi PDF tidak terbaca: ' + promptVal.slice(0, 120));
    await p.click('button:has-text("Cancel Import")');
  });

  await step('import gambar PNG -> 1 soal bergambar', async () => {
    await p.locator('.dropzone input[type=file]').setInputFiles(path.join(FX, 'soal-qa.png'));
    await p.waitForSelector('text=Pratinjau hasil ekstraksi');
    await p.click('button:has-text("Cancel Import")');
  });

  await step('import XLSX asli -> pemetaan kolom -> pratinjau', async () => {
    await p.locator('.dropzone input[type=file]').setInputFiles(path.join(FX, 'soal-qa.xlsx'));
    await p.waitForSelector('text=Petakan kolom spreadsheet', { timeout: 20000 });
    await p.click('button:has-text("Buat Pratinjau")');
    await p.waitForSelector('text=Pratinjau hasil ekstraksi');
    const promptVal = await p.locator('.imp-row textarea').first().inputValue();
    if (!promptVal.includes('Planet terdekat')) throw new Error('isi XLSX tidak terbaca: ' + promptVal.slice(0, 120));
    await p.click('button:has-text("Save as Draft")');
    await p.waitForSelector('text=Impor selesai');
  });

  await step('import kunci jawaban CSV -> terapkan', async () => {
    await p.locator('label.btn:has-text("Pilih File Kunci") input[type=file]').setInputFiles(path.join(FX, 'kunci-qa.csv'));
    await p.waitForSelector('button:has-text("Baca Pasangan Kunci")', { timeout: 20000 });
    await p.click('button:has-text("Baca Pasangan Kunci")');
    await p.waitForTimeout(600);
    await p.selectOption('.card select >> nth=1', { index: 1 }).catch(() => {});
    await p.click('button:has-text("Terapkan Kunci")');
    await p.waitForTimeout(2500);
  });
  await p.screenshot({ path: OUT + '/imp-2-key.png' });

  console.log('ERRORS:', errs);
  await b.close();
  process.exit(errs.length ? 1 : 0);
})();
