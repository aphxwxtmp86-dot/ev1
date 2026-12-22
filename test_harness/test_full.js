const { launch, sleep } = require('./lib');
const fs = require('fs');
const results = []; const shots = [];
const rec = (area, name, ok, detail = '') => { results.push({ area, name, status: ok === null ? 'NOT TESTED' : ok ? 'PASS' : 'FAIL', detail }); console.log(`${ok === null ? 'NOT TESTED' : ok ? 'PASS' : 'FAIL'} | ${area} | ${name} | ${detail}`); };
(async () => {
  const { browser, page, log } = await launch(1100, 620);
  const ev = (fn, ...a) => page.evaluate(fn, ...a);
  const waitFor = async (fn, ms = 30000, arg) => { try { await page.waitForFunction(fn, { timeout: ms, polling: 200 }, arg); return true; } catch { return false; } };
  const idle = async () => { await page.waitForFunction(() => !window.__voltSim.rig.busy, { timeout: 120000, polling: 100 }); await sleep(800); };
  const shot = async (name) => { const p = `/home/claude/simtest/shot_${name}.png`; await page.screenshot({ path: p }); shots.push(p); };
  await page.goto('http://localhost:8123/simulator.html');
  await waitFor(() => !document.getElementById('loginCard').classList.contains('hidden'), 120000);
  // ---- auth failure
  await page.type('#emailInput', 'req@test.local'); await page.type('#passwordInput', 'wrong');
  await page.click('#loginCard button[type=submit]'); await sleep(800);
  const authErr = await page.$eval('#loginError', e => e.textContent);
  rec('INTEGRATION', 'Authentication Failed แสดงข้อความ', /Authentication Failed/.test(authErr), authErr);
  await page.$eval('#passwordInput', e => { e.value = ''; }); await page.type('#passwordInput', 'test-pass-1');
  await page.click('#loginCard button[type=submit]');
  const loggedIn = await waitFor(() => document.getElementById('overlay').classList.contains('hidden'), 20000);
  rec('INTEGRATION', 'Authentication ผ่าน (requester)', loggedIn, await page.$eval('#userRole', e => e.textContent));
  await ev(() => window.__voltSim.setQuality('low'));
  await sleep(1500);
  // ---- monitor all car positions for building/road violations
  await ev(() => {
    const s = window.__voltSim, boxes = s.city.buildingBoxes.filter(b => !b.overhead);
    window.__viol = []; window.__samples = 0; window.__track = {};
    const onRoad = (x, z) => [-60, 0, 60].some(rz => Math.abs(z - rz) <= 5.2) || [-100, -50, 0, 50, 100].some(rx => Math.abs(x - rx) <= 5.2);
    setInterval(() => {
      const cars = [...[...s.fleet.values()].map(f => ['F:' + f.id, f.driver, f]), ...s.traffic.filter(t => t.active && t.enabled).map((t, i) => ['T:' + t.idx, t.driver, null])];
      for (const [id, d, f] of cars) {
        window.__samples++;
        for (const b of boxes) if (d.x > b.x0 - 0.9 && d.x < b.x1 + 0.9 && d.z > b.z0 - 0.9 && d.z < b.z1 + 0.9) window.__viol.push(`${id} in ${b.kind} at ${d.x.toFixed(1)},${d.z.toFixed(1)}`);
        if (f) { const tr = window.__track[f.id] = window.__track[f.id] || []; tr.push({ t: performance.now(), x: d.x, z: d.z, v: d.v, yaw: d.yaw, moving: d.moving, leg: d.leg, w: d.wheelAngle, slot: f.slot, phase: null, onRoad: onRoad(d.x, d.z) }); if (tr.length > 4000) tr.shift(); }
      }
    }, 200);
  });
  // ---- CITY (static checks)
  const city = await ev(async () => {
    const R = await import('/js/sim/roads.js');
    const s = window.__voltSim, c = s.city;
    const boxes = c.buildingBoxes.filter(b => !b.overhead);
    // connectivity
    const start = [...R.nodes.keys()][0], seen = new Set([start]), q = [start];
    while (q.length) { const k = q.shift(); for (const n of R.nodes.get(k).edges) if (!seen.has(n)) { seen.add(n); q.push(n); } }
    const inter = [...R.nodes.values()].filter(n => n.intersection);
    const interDeg = inter.every(n => n.edges.size === 4);
    // all slot-to-slot routes + ambient routes
    const ids = Object.keys(R.slots); let trips = 0, bad = [], gaps = 0, offRoad = 0;
    const onRoad = (x, z) => [-60, 0, 60].some(rz => Math.abs(z - rz) <= 5.0) || [-100, -50, 0, 50, 100].some(rx => Math.abs(x - rx) <= 5.0);
    const inLot = (x, z) => Object.values(R.lots).some(l => x >= l.bounds.x0 && x <= l.bounds.x1 && z >= Math.min(l.bounds.z0, l.side * 4.9) && z <= Math.max(l.bounds.z1, l.side * 4.9));
    const check = (legs, tag) => {
      for (const leg of legs) for (let i = 0; i < leg.samples.length; i++) {
        const p = leg.samples[i];
        if (i && Math.hypot(p.x - leg.samples[i - 1].x, p.z - leg.samples[i - 1].z) > 1.3) gaps++;
        for (const b of boxes) if (p.x > b.x0 - 1.0 && p.x < b.x1 + 1.0 && p.z > b.z0 - 1.0 && p.z < b.z1 + 1.0) bad.push(`${tag} ${b.kind} ${p.x.toFixed(1)},${p.z.toFixed(1)}`);
        if (!onRoad(p.x, p.z) && !inLot(p.x, p.z)) offRoad++;
      }
    };
    for (const a of ids) for (const b of ids) if (a !== b) { const L = R.planSlotTrip(a, b); if (!L) { bad.push('noroute ' + a + b); continue; } trips++; check(L, a + '>' + b); }
    for (const a of R.boundaryNodes) for (const b of R.boundaryNodes) if (a !== b) { const L = R.planRoadTrip(a, b); if (L) { trips++; check(L, 'amb'); } }
    // buildings vs roads
    const roadHit = boxes.filter(b => [-60, 0, 60].some(rz => b.z0 < rz + 5 && b.z1 > rz - 5) || [-100, -50, 0, 50, 100].some(rx => b.x0 < rx + 5 && b.x1 > rx - 5));
    return { nodes: R.nodes.size, reach: seen.size, inter: inter.length, interDeg, trips, bad: bad.slice(0, 5), badN: bad.length, gaps, offRoad, roadHit: roadHit.length,
      stations: Object.keys(c.stations).length, connectors: Object.keys(c.connectors).length, connPick: Object.values(c.connectors).every(x => x.pick.length > 0), stats: c.stats };
  });
  rec('CITY', 'ถนนเชื่อมต่อกัน', city.reach === city.nodes, `${city.reach}/${city.nodes} road nodes reachable`);
  rec('CITY', 'ทางแยกถูกต้อง', city.inter === 15 && city.interDeg, `${city.inter} intersections, all 4-way`);
  rec('CITY', 'โมเดลอาคารไม่บังเส้นทาง', city.roadHit === 0, `${city.roadHit} buildings overlap a road`);
  rec('CITY', 'รถไม่ทะลุอาคาร (ทุกเส้นทางที่เป็นไปได้)', city.badN === 0 && city.offRoad === 0, `${city.trips} routes checked, ${city.badN} building hits, ${city.offRoad} off-road samples ${city.bad.join(';')}`);
  rec('CITY', 'เส้นทางไม่ขาดตอน', city.gaps === 0, `${city.gaps} gaps > 1.3 m`);
  rec('CITY', 'สถานีทั้ง 6 แห่งปรากฏครบ', city.stations === 6, `${city.stations} stations`);
  rec('CITY', 'Connector 12 หัวปรากฏครบ', city.connectors === 12 && city.connPick, `${city.connectors} connectors`);
  await shot('01_overview_waiting');
  // ---- engine waiting → online
  const banner0 = await page.$eval('#banner', e => e.textContent);
  rec('INTEGRATION', 'แสดง Waiting for Engine เมื่อไม่มี heartbeat', /Waiting for Engine/.test(banner0), banner0.slice(0, 60));
  const fleet0 = await ev(() => [...window.__voltSim.fleet.values()].map(f => f.slot).join(','));
  rec('VEHICLES', 'โมเดลรถแสดงผลได้ (5 คันจาก Firebase)', fleet0.split(',').length === 5, fleet0);
  await ev(() => window.__mock.engine.start());
  const online = await waitFor(() => window.__voltSim.engine === 'online', 8000);
  rec('INTEGRATION', 'MIT Engine Online (ตรวจจาก heartbeat)', online, await page.$eval('#engineText', e => e.textContent));
  rec('INTEGRATION', 'Firebase Connected', (await page.$eval('#firebaseText', e => e.textContent)) === 'Connected');
  // ---- commands
  const nCmd = () => ev(() => Object.keys(window.__mock.data.commands || {}).length);
  const c0 = await nCmd();
  await ev(() => { const b = document.querySelector('[data-cmd=RESUME_SIMULATION][data-label=Start]'); b.click(); b.click(); });
  const running = await waitFor(() => document.getElementById('simBadge').textContent === 'RUNNING', 8000);
  const c1 = await nCmd();
  const cmd = await ev(() => Object.values(window.__mock.data.commands).at(-1));
  rec('INTEGRATION', 'Website ส่ง Command ได้ (รูปแบบเดิม)', c1 > c0 && cmd.type === 'RESUME_SIMULATION' && cmd.ownerUid === 'U_REQ' && cmd.source === 'website' && cmd.payload && typeof cmd.requestedAt === 'number', JSON.stringify({ type: cmd.type, source: cmd.source, payload: cmd.payload }));
  rec('INTEGRATION', 'ไม่เกิดการส่ง Command ซ้ำ (กดซ้ำเร็ว ๆ)', c1 - c0 === 1, `${c1 - c0} command(s) from a double click`);
  rec('INTEGRATION', 'MIT รับ/ประมวลผล Command → Website แสดง State ล่าสุด', running && cmd.status === 'completed', `badge RUNNING, command ${cmd.status}`);
  await page.click('#speedSeg button[data-speed="10"]');
  const sp = await waitFor(() => document.getElementById('speedChip').textContent === '×10', 6000);
  await page.select('#scenarioSelect', 'high_demand'); await page.click('#scenarioApply');
  const sc = await waitFor(() => /HIGH_DEMAND/.test(document.getElementById('scenarioChip').textContent), 6000);
  rec('INTEGRATION', 'SET_SPEED / SET_SCENARIO ผ่าน MIT', sp && sc, 'speed ×10, scenario HIGH_DEMAND');
  const webWrites = await ev(() => window.__mock.writes.filter(w => w.who === 'web').map(w => w.path));
  rec('INTEGRATION', 'เว็บเขียนเฉพาะ /commands (ไม่แก้ state เอง)', webWrites.every(p => /^commands\//.test(p)) && (await ev(() => window.__mock.denied.length)) === 0, `${webWrites.length} web writes, all under /commands`);
  // ---- ambient traffic moves
  const tp0 = await ev(() => window.__voltSim.traffic.filter(t => t.active && t.enabled).map(t => [t.driver.x, t.driver.z]));
  await sleep(3000);
  const tp1 = await ev(() => window.__voltSim.traffic.filter(t => t.active && t.enabled).map(t => [t.driver.x, t.driver.z]));
  const movedT = tp1.filter((p, i) => tp0[i] && Math.hypot(p[0] - tp0[i][0], p[1] - tp0[i][1]) > 2).length;
  rec('VEHICLES', 'รถสัญจรทั่วไปวิ่งตามถนนเมื่อ Simulation RUNNING', movedT >= Math.min(3, tp1.length), `${movedT}/${tp1.length} moved`);
  // ---- connector click → panel → CONNECT_VEHICLE
  const scr = await ev(() => { const s = window.__voltSim; const c = s.city.connectors.CN003; const p = c.pick[0].getWorldPosition(new (s.camera.position.constructor)()); s.rig.setMode('orbit'); return null; });
  await ev(() => { const s = window.__voltSim, so = s.city.stations.ST002; s.rig.flyTo(so.center.clone().add({ x: 0, y: 26, z: 30, isVector3: true }), so.center.clone(), 0.1); });
  await sleep(1500);
  const pt = await ev(() => { const s = window.__voltSim, c = s.city.connectors.CN003; const v = c.pick[0].getWorldPosition(s.camera.position.clone()); v.y += 0.6; v.project(s.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; });
  await page.mouse.click(pt[0], pt[1]); await sleep(600);
  const sel1 = await ev(() => window.__voltSim.selected);
  rec('CAMERA/UI', 'คลิกหัวชาร์จใน 3D เปิดแผง Connector', sel1?.kind === 'connector' && sel1.id === 'CN003', JSON.stringify(sel1));
  await shot('02_connector_panel');
  if (!(sel1?.kind === 'connector')) await ev(() => window.__voltSim.select({ kind: 'connector', id: 'CN003' }));
  await sleep(500);
  await page.select('#cmdVehicle', 'EV002'); await page.click('[data-act=connect][data-id=CN003]');
  const assigned = await waitFor(() => window.__voltSim.fleet.get('EV002').target === 'CN003', 8000);
  const startedMove = await waitFor(() => window.__voltSim.fleet.get('EV002').driver.moving, 5000);
  rec('VEHICLES', 'รถได้รับมอบหมายตาม MIT แล้วเริ่มเคลื่อนที่', assigned && startedMove, 'EV002 HOME2 → CN003');
  // follow camera during the trip
  await ev(() => window.__voltSim.followVehicle('EV002'));
  await sleep(2500);
  const fol = [];
  for (let i = 0; i < 6; i++) { fol.push(await ev(() => { const s = window.__voltSim, f = s.fleet.get('EV002'); return [s.rig.mode, s.camera.position.distanceTo(f.car.group.position), f.driver.moving]; })); await sleep(1200); }
  rec('CAMERA', 'Follow Vehicle ใช้ได้', fol.every(f => f[0] === 'follow' && f[1] < 35), fol.map(f => f[1].toFixed(1)).join(' m, ') + ' m');
  await shot('03_follow_vehicle');
  const arrived = await waitFor(() => { const f = window.__voltSim.fleet.get('EV002'); return f.slot === 'CN003' && !f.driver.moving; }, 300000);
  const tr = await ev(() => window.__track.EV002);
  const fin = await ev(async () => { const R = await import('/js/sim/roads.js'); const f = window.__voltSim.fleet.get('EV002'); const sl = R.slots.CN003; return { d: Math.hypot(f.driver.x - sl.pos[0], f.driver.z - sl.pos[1]), yawErr: Math.abs(((f.driver.yaw - R.slotYaw(sl)) + Math.PI * 3) % (Math.PI * 2) - Math.PI), plugged: window.__voltSim.city.connectors.CN003.plugged }; });
  const mv = tr.filter(p => p.moving);
  const maxV = Math.max(...mv.map(p => p.v));
  let stopsOnRoad = 0; for (let i = 1; i < mv.length; i++) if (mv[i].onRoad && mv[i].v < 0.3 && mv[i - 1].v >= 0.3) stopsOnRoad++;
  let turn = 0; for (let i = 1; i < mv.length; i++) { let d = mv[i].yaw - mv[i - 1].yaw; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; turn += Math.abs(d); }
  const accel = mv.some((p, i) => i > 2 && p.v > mv[i - 2].v + 0.3), decel = mv.some((p, i) => i > 2 && p.v < mv[i - 2].v - 0.3);
  const wheels = mv.length > 2 && Math.abs(mv.at(-1).w - mv[0].w) > 5;
  rec('VEHICLES', 'รถเคลื่อนที่ตามถนน', mv.length > 10 && mv.filter(p => p.onRoad).length > 5, `${mv.length} samples, ${mv.filter(p => p.onRoad).length} on road, max ${maxV.toFixed(1)} m/s`);
  rec('VEHICLES', 'รถเลี้ยวได้ (หมุนตัวรถตามเส้นทาง)', turn > Math.PI * 0.9, `heading change ${(turn * 180 / Math.PI).toFixed(0)}°`);
  rec('VEHICLES', 'รถเร่ง ชะลอ และหยุดได้', accel && decel && stopsOnRoad >= 1, `accelerate ${accel}, decelerate ${decel}, stops on road ${stopsOnRoad}`);
  rec('VEHICLES', 'ล้อหมุนขณะเคลื่อนที่', wheels, `wheel angle Δ ${(mv.at(-1)?.w - mv[0]?.w).toFixed(1)} rad`);
  rec('VEHICLES', 'รถเข้าสถานีและเข้าช่องชาร์จได้ (จอดตรงช่อง)', arrived && fin.d < 0.2 && fin.yawErr < 0.09, `distance ${fin.d.toFixed(3)} m, heading error ${(fin.yawErr * 180 / Math.PI).toFixed(1)}°`);
  rec('CHARGING', 'สายชาร์จเสียบเมื่อ MIT รายงาน connected และรถจอดถึงช่อง', fin.plugged === true);
  await ev(() => window.__voltSim.rig.setMode('orbit'));
  // ---- start charging
  await ev(() => window.__voltSim.select({ kind: 'connector', id: 'CN003' })); await sleep(400);
  await page.click('[data-act=startcharge][data-id=CN003]');
  const charging = await waitFor(() => window.__voltSim.city.connectors.CN003.vis === 'charging', 8000);
  await sleep(2500);
  const ch = await ev(() => { const s = window.__voltSim, f = s.fleet.get('EV002'), c = s.city.connectors.CN003; return { glow: f.car.port.material.emissiveIntensity, color: c.statusMat.emissive.getHex(), flow: c.cableMat.emissiveIntensity }; });
  rec('CHARGING', 'สถานะหัวชาร์จตรงกับ Firebase (Charging = Cyan + Animation)', charging && ch.color === 0x2ff3ff && ch.flow > 0, `color #${ch.color.toString(16)}, cable flow ${ch.flow}`);
  rec('CHARGING', 'รถแสดงการชาร์จเฉพาะเมื่อ Firebase = charging', ch.glow > 0, `port glow ${ch.glow.toFixed(2)}`);
  await ev(() => window.__voltSim.select({ kind: 'vehicle', id: 'EV002' })); await sleep(800);
  const panel = await ev(() => { const t = document.getElementById('detailBody').innerText; const v = window.__mock.data.vehicles.EV002; return { t, soc: v.socPercent, e: v.energyDeliveredKWh }; });
  const socShown = Number((panel.t.match(/Current SOC\s*\n?\s*([\d.]+)%/) || [])[1]);
  const eShown = Number((panel.t.match(/Energy delivered\s*\n?\s*([\d.]+) kWh/) || [])[1]);
  rec('CHARGING', 'SOC แสดงถูกต้อง', Math.abs(socShown - panel.soc) < 0.6, `panel ${socShown}% vs Firebase ${panel.soc.toFixed(2)}%`);
  rec('CHARGING', 'Energy Delivered แสดงถูกต้อง', Math.abs(eShown - panel.e) < 0.01, `panel ${eShown} vs Firebase ${panel.e.toFixed(3)} kWh`);
  rec('VEHICLES', 'ข้อมูลรถตรงกับ Firebase', /Nova EV/.test(panel.t) && /Crossover/.test(panel.t) && /68 kWh/.test(panel.t) && /CN003/.test(panel.t), 'name/model/battery/connector');
  await shot('04_vehicle_charging_panel');
  // ---- complete → car departs home
  await ev(() => { window.__mock.engine.socBoost = 600; });
  const complete = await waitFor(() => window.__mock.data.vehicles.EV002.status === 'complete', 30000);
  await ev(() => { window.__mock.engine.socBoost = 1; });
  const departed = await waitFor(() => window.__voltSim.fleet.get('EV002').driver.moving, 6000);
  const holster = await waitFor(() => !window.__voltSim.city.connectors.CN003.plugged && window.__voltSim.city.connectors.CN003.vis === 'available', 8000);
  rec('CHARGING', 'เมื่อถึง Target SOC MIT หยุดชาร์จ และหัวชาร์จกลับเป็น Available (สีเขียว)', complete && holster, 'connector idle → Available, cable holstered');
  const home = await waitFor(() => { const f = window.__voltSim.fleet.get('EV002'); return f.slot === 'HOME2' && !f.driver.moving; }, 300000);
  rec('VEHICLES', 'รถออกจากสถานีได้ (กลับช่องจอด)', departed && home, 'CN003 → HOME2');
  rec('CHARGING', 'เมื่อชาร์จเสร็จรถออกได้', departed && home);
  // ---- queue
  await ev(() => { window.__mock.engine.hold = true; window.__mock.engine.enqueue('EV004'); });
  const inQ = await waitFor(() => { const f = window.__voltSim.fleet.get('EV004'); return f.slot === 'QUEUE1' && !f.driver.moving; }, 300000);
  rec('VEHICLES', 'รถเข้าคิวได้ (MIT status waiting → ช่อง Q1)', inQ);
  await ev(() => { window.__mock.engine.hold = false; });
  const dispatched = await waitFor(() => /^CN/.test(window.__voltSim.fleet.get('EV004').target || ''), 8000);
  const qcid = await ev(() => window.__voltSim.fleet.get('EV004').target);
  const atConn = await waitFor((c) => { const f = window.__voltSim.fleet.get('EV004'); return f.slot === c && !f.driver.moving; }, 300000, qcid);
  rec('VEHICLES', 'รถจากคิวเข้าหัวชาร์จเมื่อ MIT dispatch', dispatched && atConn, `QUEUE1 → ${qcid}`);
  await shot('05_queue_dispatch');
  // ---- engine offline freeze
  await ev(() => { const E = window.__mock.engine; E.connect('EV001', 'CN010'); });
  await waitFor(() => window.__voltSim.fleet.get('EV001').driver.moving, 8000);
  await ev(() => window.__mock.engine.stop());
  const off = await waitFor(() => window.__voltSim.engine === 'offline', 20000);
  const p0 = await ev(() => { const d = window.__voltSim.fleet.get('EV001').driver; return [d.x, d.z, d.moving]; });
  await sleep(3500);
  const p1 = await ev(() => { const d = window.__voltSim.fleet.get('EV001').driver; return [d.x, d.z]; });
  const bannerOff = await page.$eval('#banner', e => e.textContent);
  rec('INTEGRATION', 'MIT Offline → แสดง Engine Offline และหยุดการเคลื่อนไหว', off && /Offline/.test(bannerOff) && Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) < 0.01, `moved ${Math.hypot(p1[0] - p0[0], p1[1] - p0[1]).toFixed(3)} m while offline (was moving: ${p0[2]})`);
  await shot('06_engine_offline');
  await ev(() => window.__mock.engine.start());
  const back = await waitFor(() => window.__voltSim.engine === 'online', 8000);
  const resumed = await waitFor(() => { const f = window.__voltSim.fleet.get('EV001'); return f.slot === 'CN010' && !f.driver.moving; }, 300000);
  rec('INTEGRATION', 'Reconnect: MIT กลับมาแล้วรถเดินทางต่อจนถึงจุดหมาย', back && resumed);
  // ---- firebase disconnect
  await ev(() => window.__mock.setConnected(false)); await sleep(1200);
  const fbOff = await page.$eval('#banner', e => e.textContent), fbTxt = await page.$eval('#firebaseText', e => e.textContent);
  await ev(() => window.__mock.setConnected(true)); await sleep(1200);
  const fbOn = await page.$eval('#firebaseText', e => e.textContent);
  rec('INTEGRATION', 'Firebase Disconnected → แจ้งเตือน และกลับมาเชื่อมต่อได้', /Firebase Disconnected/.test(fbOff) && /Reconnecting/.test(fbTxt) && fbOn === 'Connected', `${fbTxt} → ${fbOn}`);
  // ---- fault / missing data / invalid position
  await ev(() => { window.__mock.data.connectors.CN008.status = 'fault'; window.__mock.notify('connectors'); }); await sleep(800);
  const fault = await ev(() => { const c = window.__voltSim.city.connectors.CN008; return [c.vis, c.statusMat.emissive.getHex()]; });
  rec('CHARGING', 'Faulted = สีแดง ตาม Firebase', fault[0] === 'faulted' && fault[1] === 0xff4d5e, fault.join(' / '));
  await ev(() => { window.__mock.data.connectors.CN008.status = 'offline'; window.__mock.notify('connectors'); }); await sleep(700);
  const offl = await ev(() => window.__voltSim.city.connectors.CN008.vis);
  rec('CHARGING', 'Offline = สีเทา ตาม Firebase', offl === 'offline');
  await ev(() => { window.__mock.data.connectors.CN008.status = 'idle'; window.__mock.notify('connectors'); });
  const st6 = await ev(() => { const s = JSON.parse(JSON.stringify(window.__mock.data.stations.ST006)); delete window.__mock.data.stations.ST006; window.__mock.notify('stations'); return s; });
  await sleep(800);
  const w1 = await ev(() => window.__voltSim.warnings().map(w => w[1] + ': ' + w[2]));
  rec('ERROR', 'Missing Station แจ้งเตือน', w1.some(w => /Missing Station: ST006/.test(w)), w1.find(w => /ST006/.test(w)) || '');
  await ev((s) => { window.__mock.data.stations.ST006 = s; window.__mock.notify('stations'); }, st6);
  const ev5 = await ev(() => { const d = window.__voltSim.fleet.get('EV005').driver; window.__mock.data.vehicles.EV005.connectorId = 'CN099'; window.__mock.notify('vehicles'); return [d.x, d.z]; });
  await sleep(2500);
  const ev5b = await ev(() => { const d = window.__voltSim.fleet.get('EV005').driver; return [d.x, d.z, d.moving]; });
  const w2 = await ev(() => window.__voltSim.warnings().map(w => w[1] + ': ' + w[2]));
  rec('ERROR', 'Invalid Vehicle Position / Connector Not Found → แจ้งเตือนและไม่ขยับรถ', w2.some(w => /Invalid Vehicle Position/.test(w)) && !ev5b[2] && Math.hypot(ev5b[0] - ev5[0], ev5b[1] - ev5[1]) < 0.01, w2.find(w => /CN099/.test(w)) || '');
  await shot('07_warnings');
  await ev(() => { window.__mock.data.vehicles.EV005.connectorId = ''; window.__mock.notify('vehicles'); });
  // ---- cameras
  await ev(() => window.__voltSim.rig.reset()); await idle();
  const cam = () => ev(() => { const s = window.__voltSim; const c = s.camera.position, t = s.rig.controls.target; return { p: [c.x, c.y, c.z], t: [t.x, t.y, t.z], d: c.distanceTo(t), mode: s.rig.mode }; });
  const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const r0 = await cam();
  rec('CAMERA', 'Reset Camera ใช้ได้', dist3(r0.p, [-36, 118, 150]) < 2 && r0.mode === 'orbit', r0.p.map(v => v.toFixed(0)).join(','));
  await page.mouse.move(550, 320); await page.mouse.down(); await page.mouse.move(650, 340, { steps: 10 }); await page.mouse.up(); await sleep(2500);
  const r1 = await cam();
  rec('CAMERA', 'หมุนกล้องได้ (Orbit)', dist3(r1.p, r0.p) > 3 && Math.abs(r1.d - r0.d) < 3, `moved ${dist3(r1.p, r0.p).toFixed(1)} m, distance ${r0.d.toFixed(0)}→${r1.d.toFixed(0)}`);
  for (let i = 0; i < 5; i++) { await page.mouse.wheel({ deltaY: -200 }); await sleep(150); } await sleep(2500);
  const r2 = await cam();
  rec('CAMERA', 'ซูมได้', r2.d < r1.d - 10, `distance ${r1.d.toFixed(0)}→${r2.d.toFixed(0)}`);
  await page.mouse.move(550, 320); await page.mouse.down({ button: 'right' }); await page.mouse.move(450, 270, { steps: 10 }); await page.mouse.up({ button: 'right' }); await sleep(2500);
  const r3 = await cam();
  rec('CAMERA', 'แพนได้', dist3(r3.t, r2.t) > 3, `target moved ${dist3(r3.t, r2.t).toFixed(1)} m`);
  await page.keyboard.press('2'); await sleep(600);
  const f0 = await cam(); await page.keyboard.down('w'); await sleep(1200); await page.keyboard.up('w');
  await page.mouse.move(550, 320); await page.mouse.down(); await page.mouse.move(610, 320, { steps: 6 }); await page.mouse.up(); await sleep(800);
  const f1 = await cam();
  rec('CAMERA', 'Free Camera ใช้ได้ (WASD + เมาส์)', f1.mode === 'free' && dist3(f0.p, f1.p) > 5, `moved ${dist3(f0.p, f1.p).toFixed(1)} m`);
  await ev(() => window.__voltSim.rig.setSpeed(3));
  const f2 = await cam(); await page.keyboard.down('w'); await sleep(1200); await page.keyboard.up('w'); const f3 = await cam();
  rec('CAMERA', 'ปรับความเร็วกล้องได้', dist3(f2.p, f3.p) > dist3(f0.p, f1.p) * 1.8, `${dist3(f0.p, f1.p).toFixed(1)} m → ${dist3(f2.p, f3.p).toFixed(1)} m (×3)`);
  await ev(() => window.__voltSim.rig.setSpeed(1));
  await ev(() => window.__voltSim.stationCam('ST004')); await idle();
  const sc4 = await ev(() => { const s = window.__voltSim; return [s.camera.position.distanceTo(s.city.stations.ST004.center), s.rig.mode]; });
  rec('CAMERA', 'Station Camera ใช้ได้', sc4[0] < 60, `${sc4[0].toFixed(1)} m from ST004`);
  await shot('08_station_camera');
  await ev(() => document.querySelector('[data-cam=ground]').click()); await sleep(400);
  const g0 = await ev(() => { const s = window.__voltSim, c = s.camera.position; return [c.x, c.y, c.z, s.city.heightAt(c.x, c.z)]; });
  await page.keyboard.down('d'); await sleep(4000); await page.keyboard.up('d');
  await page.keyboard.down('w'); await sleep(4000); await page.keyboard.up('w');
  const g1 = await ev(() => { const s = window.__voltSim, c = s.camera.position; const inside = s.city.buildingBoxes.filter(b => !b.overhead && c.x > b.x0 && c.x < b.x1 && c.z > b.z0 && c.z < b.z1).length; return [c.x, c.y, c.z, s.city.heightAt(c.x, c.z), inside]; });
  rec('CAMERA', 'First-person / Ground view (ไม่ทะลุพื้นหรืออาคาร)', Math.abs(g0[1] - g0[3] - 1.7) < 0.05 && Math.abs(g1[1] - g1[3] - 1.7) < 0.05 && g1[4] === 0, `eye ${(g1[1] - g1[3]).toFixed(2)} m, inside buildings: ${g1[4]}`);
  await shot('09_ground_view');
  await page.keyboard.press('4'); await idle();
  const tv = await ev(() => { const s = window.__voltSim, d = s.camera.getWorldDirection(s.camera.position.clone()); return [s.camera.position.y, d.y, s.rig.mode]; });
  rec('CAMERA', 'Top View ใช้ได้', tv[0] > 200 && tv[1] < -0.99, `height ${tv[0].toFixed(0)} m, look ${tv[1].toFixed(3)}`);
  await shot('10_top_view');
  await page.keyboard.press('0'); await idle();
  const ui = await ev(() => { const c = document.elementFromPoint(innerWidth / 2, innerHeight / 2); return c && c.id; });
  rec('PERFORMANCE', 'UI ไม่ขัดขวางการควบคุม (กลางจอเป็นพื้นที่ 3D)', ui === 'scene', ui);
  // station pick by clicking canopy
  const sp4 = await ev(() => { const s = window.__voltSim, so = s.city.stations.ST003; const v = so.pick[0].getWorldPosition(s.camera.position.clone()); v.project(s.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; });
  await page.mouse.click(sp4[0], sp4[1]); await sleep(600);
  const sel2 = await ev(() => window.__voltSim.selected);
  const stTxt = await page.$eval('#detailBody', e => e.innerText);
  rec('CAMERA/UI', 'คลิกสถานีใน 3D เปิด Station Panel ครบข้อมูล', sel2?.kind === 'station' && ['Station ID', 'Status', 'Total connectors', 'Available', 'Occupied', 'Charging vehicles', 'Current power'].every(k => stTxt.includes(k)), JSON.stringify(sel2));
  // ---- night / quality / memory
  await page.keyboard.press('n'); await sleep(1500); await shot('11_night');
  await ev(() => window.__voltSim.setQuality('high')); await sleep(2500); await shot('12_night_high');
  const errHigh = log.filter(l => /pageerror|\[error\]/.test(l) && !/404/.test(l)).length;
  await ev(() => window.__voltSim.setQuality('low')); await sleep(1500);
  await page.keyboard.press('n'); await ev(() => window.__voltSim.setQuality('medium')); await sleep(800);
  rec('PERFORMANCE', 'Quality Low/Medium/High และ Day/Night สลับได้โดยไม่มี error', errHigh === 0, `${errHigh} errors`);
  const m0 = await ev(() => { const i = window.__voltSim.renderer.info.memory; return [i.geometries, i.textures, performance.memory?.usedJSHeapSize || 0]; });
  // 40 s of activity with plug/unplug cycles
  await ev(() => { const E = window.__mock.engine; E.connect('EV003', 'CN011'); E.startCharge('CN011'); E.socBoost = 300; });
  await sleep(60000);
  await ev(() => { window.__mock.engine.socBoost = 1; });
  const m1 = await ev(() => { const i = window.__voltSim.renderer.info.memory; return [i.geometries, i.textures, performance.memory?.usedJSHeapSize || 0]; });
  rec('PERFORMANCE', 'ไม่พบ Memory Leak (geometry/texture คงที่)', m1[0] - m0[0] <= 2 && m1[1] - m0[1] <= 1, `geometries ${m0[0]}→${m1[0]}, textures ${m0[1]}→${m1[1]}, heap ${(m0[2] / 1e6).toFixed(0)}→${(m1[2] / 1e6).toFixed(0)} MB`);
  const viol = await ev(() => ({ v: window.__viol.slice(0, 5), n: window.__viol.length, s: window.__samples }));
  rec('CITY', 'รถไม่ทะลุอาคาร (ตรวจขณะวิ่งจริงทุก 0.2 วินาที)', viol.n === 0, `${viol.s} position samples, ${viol.n} violations ${viol.v.join(';')}`);
  const fps = await ev(() => window.__voltSim.fps);
  const info = await ev(() => { const r = window.__voltSim.renderer.info.render; return [r.calls, r.triangles]; });
  rec('PERFORMANCE', 'FPS (headless SwiftShader ไม่มี GPU)', null, `${fps} fps, ${info[0]} draw calls, ${(info[1] / 1000).toFixed(0)}k triangles — ต้องวัดบนเครื่องจริง`);
  const errs = log.filter(l => /pageerror|\[error\]/.test(l) && !/404/.test(l));
  rec('PERFORMANCE', 'ไม่มี Runtime Error ที่ขัดขวางการใช้งาน', errs.length === 0, errs.slice(0, 3).join(' | ') || 'no console errors');
  // ---- viewer role cannot send commands
  await page.click('#signOutBtn'); await waitFor(() => !document.getElementById('loginCard').classList.contains('hidden'), 8000);
  await page.$eval('#emailInput', e => { e.value = ''; }); await page.$eval('#passwordInput', e => { e.value = ''; });
  await page.type('#emailInput', 'view@test.local'); await page.type('#passwordInput', 'test-pass-2'); await page.click('#loginCard button[type=submit]');
  await waitFor(() => document.getElementById('overlay').classList.contains('hidden'), 10000); await sleep(1200);
  const vc0 = await nCmd(); const dis = await page.$eval('[data-cmd=PAUSE_SIMULATION]', e => e.disabled);
  await ev(() => window.__voltSim.sendCommand('PAUSE_SIMULATION')); await sleep(500);
  rec('INTEGRATION', 'Role viewer ส่งคำสั่งไม่ได้ (ปุ่มถูกปิด)', dis && (await nCmd()) === vc0, `buttons disabled: ${dis}`);
  fs.writeFileSync('/home/claude/simtest/results.json', JSON.stringify({ results, shots, log: log.slice(0, 50) }, null, 1));
  await browser.close();
})().catch(e => { console.error('FATAL', e); fs.writeFileSync('/home/claude/simtest/results.json', JSON.stringify({ results, fatal: String(e.stack) }, null, 1)); process.exit(1); });
