const { launch, sleep } = require('./lib');
const fs = require('fs');
const results = [];
const rec = (area, name, ok, detail = '') => { results.push({ area, name, status: ok ? 'PASS' : 'FAIL', detail }); console.log(`${ok ? 'PASS' : 'FAIL'} | ${area} | ${name} | ${detail}`); };
(async () => {
  const { browser, page, log } = await launch(1400, 860);
  await page.goto('http://localhost:8123/index.html');
  await page.waitForSelector('#loginForm', { visible: true });
  await page.type('#emailInput', 'req@test.local'); await page.type('#passwordInput', 'test-pass-1'); await page.click('#loginForm button[type=submit]');
  await page.waitForFunction(() => !document.getElementById('appView').classList.contains('hidden'), { timeout: 20000 });
  await sleep(4000);
  const d = await page.evaluate(() => ({ stations: document.querySelectorAll('#stationsGrid .station-card').length, power: document.getElementById('metricPower').textContent, link: !!document.querySelector('a.nav-item[href="./simulator.html"]'), link2: !!document.querySelector('a.sim-open-link'), pages: [...document.querySelectorAll('.nav-item[data-page]')].map(b => b.dataset.page) }));
  for (const p of d.pages) { await page.click(`.nav-item[data-page="${p}"]`); await sleep(300); }
  const active = await page.evaluate(() => document.querySelector('.page.active')?.id);
  rec('DASHBOARD', 'Dashboard เดิมโหลดและแสดงข้อมูลได้', d.stations === 6, `${d.stations} station cards, power "${d.power}"`);
  rec('DASHBOARD', 'เมนูเดิมทั้ง 6 หน้ายังใช้งานได้', d.pages.length === 6 && active === 'page-scenario', d.pages.join(', '));
  rec('DASHBOARD', 'มีเมนู 3D Simulator และลิงก์ที่การ์ดแผนที่', d.link && d.link2);
  await page.click('a.nav-item[href="./simulator.html"]');
  await page.waitForFunction(() => location.pathname.endsWith('simulator.html'), { timeout: 10000 });
  const auto = await page.waitForFunction(() => document.getElementById('overlay')?.classList.contains('hidden'), { timeout: 120000 }).then(() => true).catch(() => false);
  rec('DASHBOARD', 'กดเมนูแล้วเปิด Simulator และเข้าสู่ระบบต่อเนื่อง (session เดียวกัน)', auto, 'no second login needed');
  const errs = log.filter(l => /pageerror|\[error\]/.test(l) && !/404/.test(l));
  rec('DASHBOARD', 'ไม่มี error บน Dashboard', errs.length === 0, errs.slice(0, 2).join(' | '));
  fs.writeFileSync('/home/claude/simtest/results_dash.json', JSON.stringify(results, null, 1));
  await browser.close();
})().catch(e => { console.error('FATAL', e); process.exit(1); });
