// Uji tombol Export Excel pada Hasil & Ranking (unduhan berkas nyata).
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const exe = process.env.CHROME_PATH || 'C:\\Users\\ASUS TUF\\AppData\\Local\\ms-playwright\\chromium-1254\\chrome-win64\\chrome.exe';
  const b = await chromium.launch(fs.existsSync(exe) ? { executablePath: exe } : {});
  const p = await b.newPage();
  p.setDefaultTimeout(15000);
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8080/?page=admin');
  await p.fill('input[type=email]', 'admin@admin.com');
  await p.fill('input[type=password]', 'admin123');
  await p.click('button:has-text("Masuk")');
  await p.waitForSelector('.nav a:has-text("Ujian Online")');
  await p.click('.nav a:has-text("Ujian Online")');
  await p.click('.tabs a:has-text("Hasil & Ranking")');
  await p.waitForSelector('button:has-text("Export Excel")');
  const [download] = await Promise.all([
    p.waitForEvent('download', { timeout: 20000 }),
    p.click('button:has-text("Export Excel")'),
  ]);
  const name = download.suggestedFilename();
  const pathTmp = 'C:\\Users\\ASUSTU~1\\AppData\\Local\\Temp\\opencode\\export-test.xlsx';
  await download.saveAs(pathTmp);
  const size = fs.statSync(pathTmp).size;
  console.log('download:', name, size, 'bytes');
  if (!/hasil-ujian/.test(name) || size < 1000) { console.log('✘ export tidak valid'); process.exit(1); }
  console.log('✔ Export Excel menghasilkan berkas', name, '(' + size + ' bytes)');
  console.log('pageerrors:', errs);
  await b.close();
})();
