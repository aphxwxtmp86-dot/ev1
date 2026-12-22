// High-quality screenshots for the user (after the logic tests). Uses the same mock data/engine.
const { launch, sleep } = require('./lib');
(async () => {
  const { browser, page, log } = await launch(1600, 900);
  const ev = (fn, ...a) => page.evaluate(fn, ...a);
  await page.goto('http://localhost:8123/simulator.html');
  await page.waitForFunction(() => !document.getElementById('loginCard').classList.contains('hidden'), { timeout: 120000 });
  await page.type('#emailInput', 'req@test.local'); await page.type('#passwordInput', 'test-pass-1'); await page.click('#loginCard button[type=submit]');
  await page.waitForFunction(() => document.getElementById('overlay').classList.contains('hidden'));
  // put the city into an interesting, valid state through the mock MIT (as MIT would publish it)
  await ev(() => { const E = window.__mock.engine; E.start(); const d = window.__mock.data; d.simulation.running = true; d.simulation.paused = false; d.simulation.status = 'running'; d.simulation.simTimeMs = 9 * 3600e3 + 25 * 60e3; window.__mock.notify('simulation'); });
  await sleep(2500);
  await page.setViewport({ width: 800, height: 450 }); await ev(() => window.__voltSim.setQuality('low'));
  await ev(() => { const E = window.__mock.engine; E.connect('EV002', 'CN003'); E.connect('EV003', 'CN006'); E.connect('EV005', 'CN009'); E.hold = true; E.enqueue('EV004'); });
  // let the cars drive (slow in software rendering) — wait until they arrive
  await page.waitForFunction(() => { const f = window.__voltSim.fleet; return ['EV002', 'EV003', 'EV005'].every(id => !f.get(id).driver.moving && /^CN/.test(f.get(id).slot)) && f.get('EV004').slot === 'QUEUE1'; }, { timeout: 900000, polling: 1000 });
  await page.setViewport({ width: 1600, height: 900 }); await ev(() => window.__voltSim.setQuality('medium'));
  await ev(() => { const E = window.__mock.engine; E.startCharge('CN003'); E.startCharge('CN006'); const d = window.__mock.data; d.connectors.CN012.status = 'fault'; window.__mock.notify('connectors'); });
  await sleep(3000);
  const snap = async (name) => { await page.waitForFunction(() => !window.__voltSim.rig.busy, { timeout: 60000 }); await sleep(4000); await page.screenshot({ path: `/home/claude/simtest/hq_${name}.png` }); console.log('shot', name); };
  await ev(() => window.__voltSim.select(null)); await ev(() => window.__voltSim.rig.reset()); await sleep(2000);
  await snap('01_overview_day');
  await ev(() => { const s = window.__voltSim, so = s.city.stations.ST002; s.select({ kind: 'connector', id: 'CN003' }); s.rig.setMode('orbit'); s.rig.flyTo(so.center.clone().add({ x: 14, y: 9, z: 17, isVector3: true }), so.center.clone().add({ x: 0, y: 1, z: -2, isVector3: true }), 0.5); });
  await snap('02_station_charging_closeup');
  await ev(() => { const s = window.__voltSim; s.select({ kind: 'vehicle', id: 'EV004' }); const hub = { x: -75, y: 0, z: 30, isVector3: true }; s.rig.flyTo(s.camera.position.clone().set(-48, 26, 64), s.camera.position.clone().set(-75, 0, 32), 0.5); });
  await snap('03_ev_hub_queue');
  await ev(() => { window.__voltSim.select(null); window.__voltSim.setCam('top'); }); await sleep(1500);
  await snap('04_top_view');
  await ev(() => { const s = window.__voltSim; s.rig.reset(); }); await sleep(1600);
  await ev(() => { window.__voltSim.toggleNight(); window.__voltSim.setQuality('high'); });
  await snap('05_night_high_quality');
  await ev(() => { const s = window.__voltSim, so = s.city.stations.ST003; s.rig.flyTo(so.center.clone().add({ x: -16, y: 10, z: 20, isVector3: true }), so.center.clone(), 0.5); });
  await snap('06_night_station');
  await ev(() => { const s = window.__voltSim; s.toggleNight(); s.setQuality('medium'); s.select({ kind: 'station', id: 'ST001' }); }); await sleep(800);
  await ev(() => { const s = window.__voltSim, so = s.city.stations.ST001; s.rig.setMode('ground', { at: so.center.clone().set(so.center.x - 14, 0, -6.6), lookAt: so.center }); });
  await snap('07_ground_view');
  console.log(log.filter(l => !/404/.test(l)).slice(0, 10).join('\n'));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
