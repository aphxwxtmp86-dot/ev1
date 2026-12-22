// Panel values vs Firebase, compared while the mock MIT is momentarily frozen (removes the 1-tick race)
const { launch, sleep } = require('./lib');
const fs = require('fs');
const results = [];
const rec = (area, name, ok, detail = '') => { results.push({ area, name, status: ok ? 'PASS' : 'FAIL', detail }); console.log(`${ok ? 'PASS' : 'FAIL'} | ${area} | ${name} | ${detail}`); };
(async () => {
  const { browser, page, log } = await launch(1100, 620);
  const ev = (fn, ...a) => page.evaluate(fn, ...a);
  await page.goto('http://localhost:8123/simulator.html');
  await page.waitForFunction(() => !document.getElementById('loginCard').classList.contains('hidden'), { timeout: 120000 });
  await page.type('#emailInput', 'req@test.local'); await page.type('#passwordInput', 'test-pass-1'); await page.click('#loginCard button[type=submit]');
  await page.waitForFunction(() => document.getElementById('overlay').classList.contains('hidden'));
  await ev(() => window.__voltSim.setQuality('low'));
  await ev(() => { const E = window.__mock.engine; E.start(); const d = window.__mock.data; d.simulation.running = true; window.__mock.notify('simulation'); E.connect('EV003', 'CN011'); E.startCharge('CN011'); E.socBoost = 20; });
  await sleep(8000);
  const checks = [];
  for (let k = 0; k < 3; k++) {
    await ev(() => { window.__mock.engine.freeze = true; window.__voltSim.select({ kind: 'vehicle', id: 'EV003' }); });
    await sleep(2500);
    const p = await ev(() => { const t = document.getElementById('detailData').innerText, v = window.__mock.data.vehicles.EV003, c = window.__mock.data.connectors.CN011; return { t, soc: v.socPercent, e: v.energyDeliveredKWh, sess: c.sessionEnergyKWh, kw: c.allocatedPowerKW }; });
    const soc = Number((p.t.match(/Current SOC\s*\n?\s*([\d.]+)%/) || [])[1]), e = Number((p.t.match(/Energy delivered\s*\n?\s*([\d.]+) kWh/) || [])[1]), kw = Number((p.t.match(/Current power\s*\n?\s*([\d.]+) kW/) || [])[1]);
    checks.push({ soc, fsoc: p.soc, e, fe: p.e, kw, fkw: p.kw });
    await ev(() => { window.__mock.engine.freeze = false; }); await sleep(3000);
  }
  rec('CHARGING', 'SOC แสดงถูกต้อง', checks.every(c => Math.abs(c.soc - c.fsoc) < 0.05 + 1e-9), checks.map(c => `${c.soc}% vs ${c.fsoc.toFixed(2)}%`).join(', '));
  rec('CHARGING', 'Energy Delivered แสดงถูกต้อง', checks.every(c => Math.abs(c.e - c.fe) < 0.0005 + 1e-9), checks.map(c => `${c.e} vs ${c.fe.toFixed(4)} kWh`).join(', '));
  rec('CHARGING', 'Current power แสดงถูกต้อง', checks.every(c => Math.abs(c.kw - c.fkw) < 0.05), checks.map(c => `${c.kw} vs ${c.fkw} kW`).join(', '));
  rec('CHARGING', 'ค่าเปลี่ยนตาม MIT (SOC เพิ่มขึ้นระหว่างชาร์จ)', checks[2].fsoc > checks[0].fsoc, `${checks[0].fsoc.toFixed(2)}% → ${checks[2].fsoc.toFixed(2)}%`);
  fs.writeFileSync('/home/claude/simtest/results_panel.json', JSON.stringify(results, null, 1));
  await browser.close();
})().catch(e => { console.error('FATAL', e); process.exit(1); });
