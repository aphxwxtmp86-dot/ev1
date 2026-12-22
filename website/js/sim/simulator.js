// VoltCity 3D Simulator — page controller.
// Data flow:  MIT App Inventor → Firebase RTDB (root nodes) → this page (read-only listeners)
//             this page → Firebase /commands (requester role) → MIT validates and updates state.
// The page never writes simulation state. Movement on roads is visual interpolation between
// the logical positions MIT publishes (home bay / queue / connector).
import * as THREE from 'three';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import * as R from './roads.js';
import { buildCity, connectorVis, STATUS_VIS, QUALITY, ROAD_NAMES, STATION_ACCENTS } from './city.js';
import { makeCar, Driver } from './cars.js';
import { CameraRig } from './cameras.js';

window.__voltSimBooted = true;
const $ = (id) => document.getElementById(id);
const STATION_IDS = R.STATIONS.map(s => s.id);
const CONNECTOR_IDS = Array.from({ length: 12 }, (_, i) => `CN${String(i + 1).padStart(3, '0')}`);
const SCENARIOS = ['normal', 'high_demand', 'grid_conservation'];
const VEH_STATUS = {
  parked: { label: 'Idle', th: 'จอดพัก (ไม่ใช้งาน)', color: '#8ea2ba' },
  waiting: { label: 'Queued', th: 'อยู่ในคิวรอหัวชาร์จ', color: '#ffc94a' },
  connected: { label: 'Waiting', th: 'เสียบสายแล้ว รอเริ่มชาร์จ', color: '#ffb65f' },
  charging: { label: 'Charging', th: 'กำลังชาร์จ', color: '#2ff3ff' },
  complete: { label: 'Completed', th: 'ชาร์จถึงเป้าหมายแล้ว', color: '#3ddc84' },
};
const CAR_COLORS = [0xe9eef2, 0x2a64ad, 0xb5332e, 0x3b4650, 0x1b9a87, 0xc99a2e, 0x6b3fa0, 0x8a9199];
const TRAFFIC_COLORS = [0x9aa3ab, 0x3d4650, 0xd8dcdf, 0x5d6b7a, 0x7c2d2d, 0x2f4a6b, 0x8f8a7d];

// ------------------------------------------------------------------ state
const S = { stations: null, connectors: null, vehicles: null, simulation: null, energyManagement: null, systemStatus: null, alerts: null };
const received = {};
let api = null, auth = null, db = null, user = null, role = null, unsubs = [];
let fbConnected = null, fbEverConnected = false, serverOffset = 0, permissionErrors = new Set(), subscribedAt = 0;
let engine = 'waiting', lastEngine = null;
let selected = null;                // {kind:'vehicle'|'station'|'connector', id}
let trafficOn = true, labelsOn = true, night = false, quality = 'medium', uiHidden = false;
const runtimeIssues = new Map();    // key -> [severity, title, text]
const fleet = new Map();            // vehicleId -> fleet entry
const traffic = [];
let clock = 0, scenarioEditAt = 0;

// ------------------------------------------------------------------ helpers
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
const fmt = (n, d = 1) => num(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const entries = (o) => Object.entries(o || {}).filter(([, v]) => v && typeof v === 'object');
const hex = (c) => '#' + new THREE.Color(c).getHexString();
const htmlCache = new WeakMap();
function setHTML(el, html) { if (!el || htmlCache.get(el) === html) return; htmlCache.set(el, html); el.innerHTML = html; }
function toast(msg, err = false) { const el = document.createElement('div'); el.className = 'toast' + (err ? ' error' : ''); el.textContent = msg; $('toastHost').appendChild(el); setTimeout(() => el.remove(), 4800); }
function setLoading(text, p) { $('loadingText').textContent = text; if (p !== undefined) $('loadingBar').style.width = Math.round(p * 100) + '%'; }
function showError(title, text) { $('overlay').classList.remove('hidden'); $('loadingCard').classList.add('hidden'); $('loginCard').classList.add('hidden'); $('errorCard').classList.remove('hidden'); $('errorTitle').textContent = title; $('errorText').textContent = text; }
const nextFrame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
function hms(ms) { const s = Math.max(0, Math.floor(num(ms) / 1000)); return `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor(s % 3600 / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }

// ------------------------------------------------------------------ 3D setup
let renderer, scene, camera, city, rig, labels, composer, bloomPass, selRing, minimapBase;
function webglOK() { try { const c = document.createElement('canvas'); return !!(window.WebGL2RenderingContext && c.getContext('webgl2')) || !!c.getContext('webgl'); } catch { return false; } }

async function boot() {
  setLoading('ตรวจสอบ WebGL…', 0.03); await nextFrame();
  if (!webglOK()) { showError('WebGL Unavailable', 'เบราว์เซอร์หรือการ์ดจอนี้ไม่รองรับ WebGL จึงแสดงเมือง 3 มิติไม่ได้ ลองเปิดด้วย Chrome / Edge รุ่นใหม่ และเปิด Hardware acceleration'); return; }
  try {
    renderer = new THREE.WebGLRenderer({ canvas: $('scene'), antialias: true, powerPreference: 'high-performance' });
  } catch (e) { showError('Rendering Error', 'สร้าง WebGL renderer ไม่สำเร็จ: ' + e.message); return; }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setPixelRatio(Math.min(devicePixelRatio, QUALITY[quality].pixelRatio));
  renderer.setSize(innerWidth, innerHeight);
  renderer.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); showError('WebGL context lost', 'การ์ดจอรีเซ็ตการแสดงผล 3D กรุณาโหลดหน้าใหม่'); });
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(48, innerWidth / innerHeight, 0.3, 3000);
  setLoading('สร้างเมือง ถนน และสถานีชาร์จ…', 0.08); await nextFrame();
  try {
    city = buildCity(scene, renderer, { onProgress: (p) => setLoading('สร้างเมือง ถนน และสถานีชาร์จ…', 0.08 + p * 0.7) });
  } catch (e) { console.error(e); showError('Model Loading Failed', 'สร้างโมเดลเมือง 3 มิติไม่สำเร็จ: ' + e.message); return; }
  setLoading('เตรียมกล้องและรถยนต์…', 0.82); await nextFrame();
  rig = new CameraRig(camera, renderer.domElement, { obstacles: city.buildingBoxes, heightAt: city.heightAt });
  rig.onModeChange = (m) => document.querySelectorAll('[data-cam]').forEach(b => b.classList.toggle('active', b.dataset.cam === m));
  labels = new CSS2DRenderer(); labels.setSize(innerWidth, innerHeight); labels.domElement.style.pointerEvents = 'none'; $('labelLayer').appendChild(labels.domElement);
  selRing = new THREE.Mesh(new THREE.RingGeometry(1, 1.14, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x46d9e8, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }));
  selRing.visible = false; selRing.renderOrder = 3; scene.add(selRing);
  buildStationLabels();
  setupComposer();
  city.setQuality(quality); city.setNight(night);
  createTraffic();
  buildMinimapBase();
  bindUI();
  addEventListener('resize', onResize);
  setLoading('เชื่อมต่อ Firebase…', 0.9); await nextFrame();
  requestAnimationFrame(frame);
  await startFirebase();
}

function setupComposer() {
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  bloomPass = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.35, 0.55, 0.88);
  composer.addPass(bloomPass); composer.addPass(new OutputPass());
  composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(innerWidth, innerHeight);
}
function onResize() {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight); labels.setSize(innerWidth, innerHeight);
  composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(innerWidth, innerHeight);
}

// ------------------------------------------------------------------ Firebase
async function startFirebase() {
  try {
    ({ api, auth, db } = await import('../firebase-client.js'));
  } catch (e) {
    console.error(e);
    const cfg = /firebase-config/.test(e.message || '');
    showError(cfg ? 'ยังไม่ได้ตั้งค่า Firebase' : 'โหลด Firebase SDK ไม่สำเร็จ', cfg ? 'แก้ไฟล์ website/firebase-config.js ให้เป็นค่าของโปรเจกต์ voltcity-cc219 (ใช้ไฟล์เดียวกับหน้า Dashboard)' : 'ตรวจสอบอินเทอร์เน็ตแล้วโหลดหน้าใหม่ (' + e.message + ')');
    return;
  }
  api.onValue(api.ref(db, '.info/connected'), (snap) => { fbConnected = !!snap.val(); if (fbConnected) fbEverConnected = true; scheduleUI(); });
  api.onValue(api.ref(db, '.info/serverTimeOffset'), (snap) => { serverOffset = num(snap.val()); });
  api.onAuthStateChanged(auth, async (u) => {
    cleanup();
    if (!u) { user = null; role = null; showLogin(); return; }
    user = u;
    try {
      const snap = await api.get(api.ref(db, `access/${u.uid}`));
      role = snap.val()?.role || null;
    } catch (e) { console.error(e); showLogin('ตรวจสอบสิทธิ์ไม่สำเร็จ (Permission Denied หรือไม่มีอินเทอร์เน็ต)'); return; }
    if (!['viewer', 'requester', 'processor'].includes(role)) { await api.signOut(auth); showLogin('บัญชีนี้ยังไม่ได้รับสิทธิ์เข้าใช้งาน VoltCity'); return; }
    $('overlay').classList.add('hidden');
    $('userEmail').textContent = u.email || 'ผู้ใช้งาน'; $('userRole').textContent = role;
    subscribe();
    applyRole();
    scheduleUI();
  });
}
function showLogin(msg = '') {
  $('overlay').classList.remove('hidden'); $('loadingCard').classList.add('hidden'); $('errorCard').classList.add('hidden');
  $('loginCard').classList.remove('hidden'); $('loginError').textContent = msg;
}
function subscribe() {
  subscribedAt = Date.now();
  for (const key of Object.keys(S)) {
    const stop = api.onValue(api.ref(db, key), (snap) => {
      S[key] = snap.val(); received[key] = true; permissionErrors.delete(key); onData(key);
    }, (err) => {
      console.error('Firebase read', key, err);
      if (/permission/i.test(err.code || err.message)) permissionErrors.add(key);
      scheduleUI();
    });
    unsubs.push(stop);
  }
}
function cleanup() { unsubs.forEach(f => { try { f(); } catch { /* ignore */ } }); unsubs = []; Object.keys(received).forEach(k => delete received[k]); Object.keys(S).forEach(k => { S[k] = null; }); }

function onData(key) {
  if (key === 'stations') for (const id of STATION_IDS) city.setStationName(id, S.stations?.[id]?.name);
  if (key === 'connectors' || key === 'vehicles') reconcileFleet();
  if (key === 'connectors') updateConnectorVisuals();
  if (key === 'systemStatus') updateEngine();
  scheduleUI();
}
function updateConnectorVisuals() {
  for (const cid of CONNECTOR_IDS) city.connectors[cid].setVis(received.connectors ? connectorVis(S.connectors?.[cid]?.status) : 'nodata');
}
function heartbeatAge() { const hb = num(S.systemStatus?.lastHeartbeatAt); return hb ? (Date.now() + serverOffset - hb) : Infinity; }
function updateEngine() {
  const hb = num(S.systemStatus?.lastHeartbeatAt);
  engine = !received.systemStatus || !hb ? 'waiting' : (S.systemStatus?.processorOnline && heartbeatAge() < 12000 ? 'online' : 'offline');
  if (engine !== lastEngine) {
    if (engine === 'online' && lastEngine) toast('MIT Engine ออนไลน์ · รถจะเคลื่อนตามสถานะล่าสุด');
    if (engine === 'offline' && lastEngine === 'online') toast('MIT Engine ออฟไลน์ · หยุดการเคลื่อนไหวที่ยืนยันไม่ได้', true);
    lastEngine = engine;
    if (engine === 'online') for (const f of fleet.values()) if (f.target && f.target !== f.slot && !f.driver.moving) startTrip(f);
    scheduleUI();
  }
}

// ------------------------------------------------------------------ fleet: MIT state → 3D slots
function carStyleFor(model, i) {
  const m = String(model || '').toLowerCase();
  if (m.includes('hatch')) return 'hatchback'; if (m.includes('crossover') || m.includes('suv')) return 'crossover';
  if (m.includes('sedan')) return 'sedan'; if (m.includes('compact') || m.includes('mini')) return 'compact'; if (m.includes('sport') || m.includes('gt')) return 'sport';
  return ['hatchback', 'crossover', 'sedan', 'compact', 'sport'][i % 5];
}
function desiredSlot(id, v, ids, waiting) {
  const cid = v.connectorId;
  if (cid) {
    if (R.slots[cid] && CONNECTOR_IDS.includes(cid)) return { slot: cid };
    return { slot: null, issue: ['bad', 'Invalid Vehicle Position', `${id} ระบุ connectorId "${cid}" ซึ่งไม่มีในเมือง (Connector Not Found) · หยุดการเคลื่อนไหวของรถคันนี้`] };
  }
  if (v.status === 'connected' || v.status === 'charging') return { slot: null, issue: ['bad', 'Invalid Vehicle Position', `${id} มีสถานะ ${v.status} แต่ไม่มี connectorId · หยุดการเคลื่อนไหวของรถคันนี้`] };
  if (v.status === 'waiting') {
    const q = waiting.indexOf(id);
    if (q < R.HUB_BAYS) return { slot: `QUEUE${q + 1}` };
    return { slot: null, issue: ['warn', 'Missing Route', `${id} อยู่ในคิวลำดับที่ ${q + 1} แต่ฉากมีช่องรอ ${R.HUB_BAYS} ช่อง`] };
  }
  const h = ids.indexOf(id);
  if (h < R.HUB_BAYS) return { slot: `HOME${h + 1}` };
  return { slot: null, issue: ['warn', 'Missing parking bay', `${id}: ช่องจอดในฉากมี ${R.HUB_BAYS} ช่อง จึงไม่แสดงรถคันนี้ในเมือง`] };
}
function reconcileFleet() {
  if (!received.vehicles) return;
  const list = entries(S.vehicles);
  const ids = list.map(([id]) => id).sort();
  const waiting = list.filter(([, v]) => v.status === 'waiting').sort((a, b) => (num(a[1].queuePosition, 999) - num(b[1].queuePosition, 999)) || (a[0] < b[0] ? -1 : 1)).map(([id]) => id);
  for (const k of [...runtimeIssues.keys()]) if (k.startsWith('veh:')) runtimeIssues.delete(k);
  for (const [id, v] of list) {
    const d = desiredSlot(id, v, ids, waiting);
    if (d.issue) runtimeIssues.set('veh:' + id, d.issue);
    let f = fleet.get(id);
    if (!f) {
      if (!d.slot) continue;
      f = createFleetCar(id, v, ids.indexOf(id), d.slot);
      continue;
    }
    if (!d.slot) continue;                 // keep the car where it is (state cannot be confirmed)
    if (d.slot === f.target) continue;
    f.target = d.slot;
    if (engine === 'online') startTrip(f);
  }
  for (const [id, f] of fleet) if (!S.vehicles?.[id]) {   // removed from Firebase
    scene.remove(f.car.group); f.car.dispose(); f.label.element.remove(); fleet.delete(id);
    if (selected?.kind === 'vehicle' && selected.id === id) select(null);
  }
}
function createFleetCar(id, v, i, slotId) {
  const car = makeCar(carStyleFor(v.model, i), CAR_COLORS[i % CAR_COLORS.length], { ev: true });
  const slot = R.slots[slotId];
  const driver = new Driver(car, slot.pos[0], slot.pos[1], R.slotYaw(slot), city.heightAt);
  car.group.traverse(o => { o.userData.pick = { kind: 'vehicle', id }; });
  car.setNight(night);
  scene.add(car.group);
  const el = document.createElement('div'); el.className = 'lbl';
  const label = new CSS2DObject(el); label.position.set(0, 2.4 + (i % 2) * 1.3, 0); car.group.add(label);
  const f = { id, car, driver, slot: slotId, target: slotId, trip: null, label, idx: i };
  fleet.set(id, f);
  return f;
}
const lotOf = (slotId) => R.slots[slotId]?.lot.id;
function departureBusy(lotId, except) {   // one car leaves a lot at a time (like a real car park), avoids head-on knots
  for (const f of fleet.values()) if (f !== except && f.trip && lotOf(f.trip.from) === lotId && (f.driver.leg === 0 || f.driver.s < 28)) return true;
  return false;
}
function startTrip(f) {
  if (f.driver.moving) return;             // current trip finishes first, then re-routes (see onArrive)
  if (f.target === f.slot || !f.slot) return;
  if (departureBusy(lotOf(f.slot), f)) { f.waitingExit = true; return; }   // retried from the render loop
  f.waitingExit = false;
  const legs = R.planSlotTrip(f.slot, f.target);
  if (!legs) { runtimeIssues.set('route:' + f.id, ['bad', 'Missing Route', `ไม่พบเส้นทางจาก ${f.slot} ไป ${f.target} สำหรับ ${f.id}`]); scheduleUI(); return; }
  runtimeIssues.delete('route:' + f.id);
  const dest = f.target, from = f.slot;
  f.trip = { from, to: dest, legs, total: legs.reduce((a, l) => a + l.length, 0) };
  f.slot = null;                            // in transit
  f.driver.start(legs, () => {
    f.slot = dest; f.trip = null; scheduleUI();
    if (f.target !== dest && engine === 'online') startTrip(f);
  });
  scheduleUI();
}
function tripProgress(f) { if (!f.trip) return null; const d = f.driver; let done = 0; for (let i = 0; i < d.leg; i++) done += f.trip.legs[i].length; return Math.min(1, (done + d.s) / f.trip.total); }
function visualPhase(f) {
  if (!f.trip) return f.waitingExit ? 'Waiting · รอคิวออกจากลานจอด' : null;
  const p = tripProgress(f), toConn = /^CN/.test(f.trip.to), fromConn = /^CN/.test(f.trip.from || '');
  if (f.driver.leg === 0 || p < 0.12) return fromConn ? 'Departed · ออกจากสถานี' : 'Departing · ออกจากช่องจอด';
  if (p > 0.82) return toConn ? 'Arriving · กำลังเข้าช่องชาร์จ' : (/^QUEUE/.test(f.trip.to) ? 'Arriving · เข้าคิว' : 'Arriving · เข้าช่องจอด');
  return 'Driving · กำลังเดินทาง';
}
function locationText(f) {
  if (!f) return '—';
  const s = f.slot;
  if (s) {
    if (s.startsWith('HOME')) return `EV Hub · ช่องจอด P${s.slice(4)}`;
    if (s.startsWith('QUEUE')) return `EV Hub · คิว Q${s.slice(5)}`;
    return `${R.slots[s].stationId} · ช่อง ${s}`;
  }
  const { x, z } = f.driver;
  for (const rz of R.ROAD_Z) if (Math.abs(z - rz) < 6) return 'บนถนน ' + ROAD_NAMES.z[String(rz)];
  for (const rx of R.ROAD_X) if (Math.abs(x - rx) < 6) return 'บนถนน ' + ROAD_NAMES.x[String(rx)];
  const lot = Object.values(R.lots).find(l => x > l.bounds.x0 && x < l.bounds.x1 && z > l.bounds.z0 - 3 && z < l.bounds.z1);
  return lot ? (lot.id === 'HUB' ? 'ภายใน EV Hub' : `ภายในสถานี ${lot.id}`) : 'ระหว่างทาง';
}

// ------------------------------------------------------------------ ambient traffic (decoration only)
function createTraffic() {
  const styles = ['sedan', 'hatchback', 'crossover', 'compact'];
  for (let i = 0; i < QUALITY.high.ambient; i++) {
    const car = makeCar(styles[i % styles.length], TRAFFIC_COLORS[i % TRAFFIC_COLORS.length], { ev: false });
    car.group.traverse(o => { o.userData.pick = { kind: 'traffic' }; });
    scene.add(car.group);
    const t = { car, driver: new Driver(car, 0, -9999, 0, city.heightAt), respawnAt: 0, idx: i };
    traffic.push(t); newTrafficTrip(t, true);
  }
  applyTrafficCount();
}
function newTrafficTrip(t, initial) {
  const B = R.boundaryNodes;
  for (let tries = 0; tries < 20; tries++) {
    const a = B[Math.floor(Math.random() * B.length)], b = B[Math.floor(Math.random() * B.length)];
    if (a === b || (Math.abs(a.x - b.x) < 1 && Math.abs(a.x) >= R.EXT_X - 0.1) || (Math.abs(a.z - b.z) < 1 && Math.abs(a.z) >= R.EXT_Z - 0.1)) continue;
    const legs = R.planRoadTrip(a, b); if (!legs) continue;
    t.driver.start(legs, () => { t.car.group.visible = false; t.respawnAt = clock + 2 + Math.random() * 6; t.active = false; });
    t.driver.wait = 0; t.active = true; t.car.group.visible = true;
    if (initial) {
      const leg = legs[0], s0 = 180 + Math.random() * (leg.length - 360);
      t.driver.s = Math.max(0, s0); t.driver.stopIdx = leg.stops.filter(x => x < t.driver.s).length; t.driver.v = 6;
      t.driver.update(0.0001, []);
      if (traffic.some(o => o !== t && o.active && Math.hypot(o.driver.x - t.driver.x, o.driver.z - t.driver.z) < 14)) continue;
    }
    return;
  }
  t.car.group.visible = false; t.active = false; t.respawnAt = clock + 3;
}
function applyTrafficCount() {
  const n = trafficOn ? QUALITY[quality].ambient : 0;
  traffic.forEach((t, i) => { t.enabled = i < n; if (!t.enabled) t.car.group.visible = false; else if (t.active) t.car.group.visible = true; });
}

// ------------------------------------------------------------------ render loop
let last = performance.now(), fpsFrames = 0, fpsTime = 0, miniT = 0, lastFps = 0;
const tmpV = new THREE.Vector3();
function frame(now) {
  requestAnimationFrame(frame);
  const real = (now - last) / 1000, dt = Math.min(0.1, real); last = now; clock += dt;
  try { step(dt); } catch (e) { console.error(e); runtimeIssues.set('render', ['bad', 'Rendering Error', e.message]); }
  fpsFrames++; fpsTime += real;
  if (fpsTime >= 1) { lastFps = Math.round(fpsFrames / fpsTime); $('fps').textContent = `${lastFps} fps`; fpsFrames = 0; fpsTime = 0; }
}
function step(dt) {
  const speedMul = Math.max(1, num(S.simulation?.speedMultiplier, 1));
  const anim = Math.min(3, 1 + Math.log10(speedMul) * 0.8);
  const running = S.simulation?.running === true;
  const all = [];
  for (const f of fleet.values()) all.push(f.driver);
  for (const t of traffic) if (t.enabled && t.active) all.push(t.driver);
  if (engine === 'online') for (const f of fleet.values()) {
    if (!f.driver.moving && f.target && f.target !== f.slot) startTrip(f);   // pending departures (lot exit queue)
    f.driver.update(dt * anim, all);
  }
  if (engine === 'online' && running) {
    for (const t of traffic) {
      if (!t.enabled) continue;
      if (!t.active) { if (clock > t.respawnAt) newTrafficTrip(t, false); continue; }
      t.driver.update(dt, all);
    }
  }
  // charging visuals strictly from Firebase connector status + car physically parked at that bay
  const plugged = {};
  for (const f of fleet.values()) {
    const cid = f.slot && /^CN/.test(f.slot) ? f.slot : null;
    const vis = cid ? connectorVis(S.connectors?.[cid]?.status) : null;
    const vehMatches = cid && S.vehicles?.[f.id]?.connectorId === cid;
    f.car.setCharging(!!(vehMatches && (vis === 'charging' || vis === 'finishing')), clock);
    if (vehMatches && ['occupied', 'charging', 'finishing'].includes(vis)) plugged[cid] = f.car.port.getWorldPosition(new THREE.Vector3());
  }
  for (const cid of CONNECTOR_IDS) city.connectors[cid].setPlug(plugged[cid] || null);
  city.update(dt);
  rig.update(dt);
  updateSelectionRing();
  if (QUALITY[quality].bloom) { bloomPass.strength = night ? 0.85 : 0.3; composer.render(); } else renderer.render(scene, camera);
  labels.render(scene, camera);
  miniT += dt; if (miniT > 0.12) { miniT = 0; drawMinimap(); }
}
function updateSelectionRing() {
  if (!selected || rig.mode === 'ground') { selRing.visible = false; return; }
  let p = null, s = 3;
  if (selected.kind === 'vehicle') { const f = fleet.get(selected.id); if (f) { p = f.car.group.position; s = 3.3; } }
  else if (selected.kind === 'connector') { const sl = R.slots[selected.id]; if (sl) { p = tmpV.set(sl.pos[0], city.heightAt(sl.pos[0], sl.pos[1]), sl.pos[1]); s = 3.1; } }
  else if (selected.kind === 'station') { const so = city.stations[selected.id]; if (so) { p = tmpV.set(so.center.x, 0.12, so.center.z); s = 13; } }
  if (!p) { selRing.visible = false; return; }
  selRing.visible = true; selRing.position.set(p.x, p.y + 0.06, p.z);
  const k = s * (1 + Math.sin(clock * 3) * 0.04); selRing.scale.set(k, 1, k);
}

// ------------------------------------------------------------------ picking / interaction
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
function pickTargets() {
  const out = [];
  for (const so of Object.values(city.stations)) out.push(...so.pick);
  for (const c of Object.values(city.connectors)) out.push(...c.pick);
  for (const f of fleet.values()) out.push(f.car.group);
  for (const t of traffic) if (t.car.group.visible) out.push(t.car.group);
  return out;
}
function pickAt(cx, cy) {
  const r = renderer.domElement.getBoundingClientRect();
  ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hits = ray.intersectObjects(pickTargets(), true);
  const picks = [];
  for (const h of hits) { let o = h.object; while (o && !o.userData.pick) o = o.parent; if (o) picks.push(o.userData.pick); }
  if (!picks.length) return null;
  if (picks[0].kind === 'station') {           // a charger right under the canopy is what the user aims at
    const under = picks.find(p => p.kind === 'connector' && city.connectors[p.id].stationId === picks[0].id);
    if (under) return under;
  }
  return picks[0];
}
let downAt = null, hoverPending = false, lastMove = null;
function bindCanvas() {
  const el = renderer.domElement;
  el.addEventListener('pointerdown', (e) => { downAt = { x: e.clientX, y: e.clientY, t: performance.now() }; });
  el.addEventListener('pointerup', (e) => {
    if (!downAt) return; const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y), quick = performance.now() - downAt.t < 450; downAt = null;
    if (moved > 5 || !quick || e.button !== 0) return;
    const p = pickAt(e.clientX, e.clientY);
    if (!p) return;
    if (p.kind === 'traffic') { toast('รถสัญจรทั่วไป — ภาพประกอบเมือง ไม่ใช่ข้อมูลจาก Firebase / MIT'); return; }
    select(p);
  });
  el.addEventListener('dblclick', (e) => {
    const p = pickAt(e.clientX, e.clientY); if (!p) return;
    if (p.kind === 'vehicle') followVehicle(p.id); else if (p.kind === 'station') stationCam(p.id); else if (p.kind === 'connector') stationCam(city.connectors[p.id].stationId);
  });
  el.addEventListener('pointermove', (e) => { lastMove = e; if (!hoverPending) { hoverPending = true; requestAnimationFrame(hover); } });
  el.addEventListener('pointerleave', () => { $('hoverTip').classList.add('hidden'); });
}
function hover() {
  hoverPending = false; const e = lastMove; if (!e || rig.dragging) return;
  const p = pickAt(e.clientX, e.clientY), tip = $('hoverTip');
  renderer.domElement.style.cursor = p ? 'pointer' : '';
  if (!p) { tip.classList.add('hidden'); return; }
  let txt = '';
  if (p.kind === 'vehicle') { const v = S.vehicles?.[p.id]; txt = `${p.id} · ${v?.name || ''} · ${fmt(v?.socPercent, 0)}% · ${VEH_STATUS[v?.status]?.label || v?.status || '—'}`; }
  else if (p.kind === 'connector') { const vis = connectorVis(S.connectors?.[p.id]?.status); txt = `${p.id} · ${STATUS_VIS[vis].label}`; }
  else if (p.kind === 'station') txt = `${p.id} · ${S.stations?.[p.id]?.name || 'ไม่มีข้อมูล'}`;
  else txt = 'รถสัญจรทั่วไป (ภาพประกอบ)';
  tip.textContent = txt; tip.style.left = e.clientX + 'px'; tip.style.top = e.clientY + 'px'; tip.classList.remove('hidden');
}
function select(p) {
  selected = p ? { kind: p.kind, id: p.id } : null;
  $('detailPanel').classList.toggle('hidden', !selected);
  cmdKey = ''; renderDetail(true); renderLists(); renderLabels();
}
function followVehicle(id) {
  const f = fleet.get(id); if (!f) { toast('ไม่พบรถคันนี้ในเมือง', true); return; }
  select({ kind: 'vehicle', id }); rig.setMode('follow', { driver: f.driver });
}
function stationCam(id) { const so = city.stations[id]; if (!so) return; select({ kind: 'station', id }); rig.setMode('station', { stationCenter: so.center, side: so.side }); }
function groundAt(id) {
  const so = city.stations[id]; if (!so) return;
  rig.setMode('ground', { at: new THREE.Vector3(so.center.x - 15, 0, so.side * 6.6), lookAt: so.center });
}

// ------------------------------------------------------------------ commands (same record format as the dashboard)
const lastSent = {};
async function sendCommand(type, payload = {}) {
  if (!user || role !== 'requester') { toast('บัญชีนี้ไม่มีสิทธิ์ส่งคำสั่ง (ต้องเป็น role requester)', true); return; }
  const key = type + JSON.stringify(payload);
  if (Date.now() - (lastSent[key] || 0) < 2000) { toast('ส่งคำสั่งนี้ไปแล้ว รอผลจาก MIT ก่อน'); return; }
  lastSent[key] = Date.now();
  const ref = api.push(api.ref(db, 'commands'));
  const safePayload = (payload && Object.keys(payload).length) ? payload : { noArgs: true };
  const record = { type, payload: safePayload, status: 'pending', ownerUid: user.uid, requestedAt: Date.now(), source: 'website', result: null };
  setCmdStatus(`ส่ง ${type} แล้ว · รอ MIT ประมวลผล…`);
  try {
    await api.set(ref, record);
    if (engine !== 'online') toast('ส่งคำขอแล้ว แต่ MIT Engine ยังไม่ออนไลน์ — คำสั่งจะรอให้ MIT ประมวลผล (เกิน 5 นาที MIT จะปฏิเสธ)', true);
    else toast(`ส่งคำขอ ${type} แล้ว · รอ MIT ประมวลผล`);
    let done = false;
    const stop = api.onValue(api.ref(db, `commands/${ref.key}`), (snap) => {
      const v = snap.val(); if (!v || done) return;
      if (v.status === 'completed') { done = true; toast(`MIT ประมวลผล ${type} สำเร็จ${v.result ? ' · ' + v.result : ''}`); setCmdStatus(`✓ ${type} · ${v.result || 'completed'}`); stop(); }
      else if (v.status === 'rejected') { done = true; toast(`MIT ปฏิเสธ ${type}: ${v.result || 'เงื่อนไขไม่ผ่าน'}`, true); setCmdStatus(`✕ ${type} · ${v.result || 'rejected'}`); stop(); }
    }, () => stop());
    unsubs.push(stop);
    setTimeout(() => { if (!done) setCmdStatus(`${type}: ยังไม่มีผลตอบกลับจาก MIT (Network timeout / MIT ออฟไลน์?)`); }, 30000);
  } catch (e) {
    console.error(e); toast('ส่งคำขอไม่สำเร็จ: ' + (e.code === 'PERMISSION_DENIED' ? 'Permission Denied' : e.message), true); setCmdStatus(`✕ ${type} ส่งไม่สำเร็จ`);
  }
}
function setCmdStatus(t) { $('cmdStatus').textContent = t; }
function applyRole() {
  const can = role === 'requester';
  document.querySelectorAll('[data-cmd], #speedSeg button, #scenarioApply, #scenarioSelect').forEach(el => { el.disabled = !can; el.title = can ? (el.title || '') : 'บัญชีนี้ไม่มีสิทธิ์ส่งคำสั่ง (ต้องเป็น requester)'; });
}

// ------------------------------------------------------------------ UI rendering (throttled, separate from the render loop)
let uiQueued = false;
function scheduleUI() { if (uiQueued) return; uiQueued = true; setTimeout(() => { uiQueued = false; renderUI(); }, 150); }
function renderUI() {
  if (!city) return;
  renderTop(); renderLists(); renderAlerts(); renderDetail(); renderLabels(); renderWarnings(); renderBanner();
}
function renderTop() {
  const ep = $('enginePill'); ep.className = 'pill ' + (engine === 'online' ? 'ok' : engine === 'offline' ? 'bad' : 'warn');
  const age = heartbeatAge();
  $('engineText').textContent = engine === 'online' ? 'Online' : engine === 'offline' ? `Offline${Number.isFinite(age) ? ' · ' + Math.round(age / 1000) + 's' : ''}` : 'Waiting';
  const fp = $('firebasePill');
  const fstate = permissionErrors.size ? 'bad' : fbConnected ? 'ok' : (fbConnected === false ? 'bad' : 'warn');
  fp.className = 'pill ' + fstate;
  $('firebaseText').textContent = permissionErrors.size ? 'Permission denied' : fbConnected ? 'Connected' : fbConnected === false ? (fbEverConnected ? 'Reconnecting…' : 'Disconnected') : 'Connecting';
  const sim = S.simulation || {};
  $('simTime').textContent = hms(sim.simTimeMs);
  const st = !received.simulation ? '—' : sim.running ? 'RUNNING' : sim.paused ? 'PAUSED' : 'STOPPED';
  $('simBadge').textContent = st; $('simBadge').className = 'badge ' + (sim.running ? 'running' : sim.paused ? 'paused' : 'stopped');
  $('scenarioChip').textContent = 'Scenario: ' + (sim.scenario ? String(sim.scenario).toUpperCase() : '—');
  const spd = num(sim.speedMultiplier, 1); $('speedChip').textContent = '×' + spd;
  document.querySelectorAll('#speedSeg button').forEach(b => b.classList.toggle('active', Number(b.dataset.speed) === spd));
  if (document.activeElement !== $('scenarioSelect') && !(scenarioEditAt && Date.now() - scenarioEditAt < 20000) && SCENARIOS.includes(sim.scenario)) $('scenarioSelect').value = sim.scenario;
  $('tlTick').textContent = `tick ${num(sim.tick)} · sim ${hms(sim.simTimeMs)}`;
  $('tlNow').style.left = `calc(${(num(sim.simTimeMs) % 86400000) / 86400000 * 100}% - 1px)`;
  const em = S.energyManagement || {};
  const usable = num(em.usableCityPowerKW, num(em.cityPowerLimitKW, 600) * (1 - num(em.reservePercent, 5) / 100));
  const load = num(em.cityPowerKW), pct = usable > 0 ? Math.min(100, load / usable * 100) : 0;
  $('eLoad').textContent = `${fmt(load)} / ${fmt(usable, 0)} kW`; $('eBar').style.width = pct + '%'; $('eBar').classList.toggle('hot', pct > 90);
  $('eTotal').textContent = `${fmt(em.totalEnergyKWh, 2)} kWh total`;
  const charging = CONNECTOR_IDS.filter(c => connectorVis(S.connectors?.[c]?.status) === 'charging').length;
  $('eActive').textContent = `${charging}/12 charging`;
}
function stationAgg(id) {
  const cons = CONNECTOR_IDS.filter(c => R.slots[c].stationId === id);
  const vis = cons.map(c => received.connectors ? connectorVis(S.connectors?.[c]?.status) : 'nodata');
  const color = vis.includes('charging') ? 'charging' : vis.includes('finishing') ? 'finishing' : vis.includes('occupied') ? 'occupied' : vis.includes('available') ? 'available' : vis.includes('faulted') ? 'faulted' : vis.includes('offline') ? 'offline' : 'nodata';
  return { cons, vis, color };
}
function renderLists() {
  const vlist = entries(S.vehicles).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  $('vehCount').textContent = vlist.length; $('stCount').textContent = STATION_IDS.length;
  setHTML($('vehicleList'), !received.vehicles ? '<p class="muted tiny">รอข้อมูล /vehicles จาก Firebase…</p>' : (vlist.map(([id, v]) => {
    const f = fleet.get(id), st = VEH_STATUS[v.status] || { label: v.status || '—', color: '#b48cff' }, soc = Math.max(0, Math.min(100, num(v.socPercent)));
    const phase = f ? visualPhase(f) : null;
    return `<div class="item ${selected?.kind === 'vehicle' && selected.id === id ? 'selected' : ''}" data-act="select" data-kind="vehicle" data-id="${esc(id)}">
      <div class="item-top"><b>${esc(id)} · ${esc(v.name || '')}</b><span class="status-tag" style="background:${st.color}22;color:${st.color}">${esc(st.label)}</span></div>
      <small>${esc(v.model || 'EV')} · ${fmt(soc, 0)}% ${v.connectorId ? '· ' + esc(v.connectorId) : ''}${phase ? ' · <span style="color:#46d9e8">' + esc(phase.split(' · ')[0]) + '</span>' : ''}${f ? '' : ' · <span style="color:#ff5d6c">ไม่แสดงในฉาก</span>'}</small>
      <div class="soc"><div style="width:${soc}%"></div></div>
      <div class="item-actions"><button class="mini-btn" data-act="follow" data-id="${esc(id)}">⌖ Follow</button></div></div>`;
  }).join('') || '<p class="muted tiny">ไม่มีรถใน /vehicles</p>'));
  setHTML($('stationList'), STATION_IDS.map(id => {
    const s = S.stations?.[id], agg = stationAgg(id);
    return `<div class="item ${selected?.kind === 'station' && selected.id === id ? 'selected' : ''}" data-act="select" data-kind="station" data-id="${id}">
      <div class="item-top"><b><span class="dot" style="background:${hex(STATION_ACCENTS[id])}"></span> ${id}</b><span class="status-tag" style="background:${hex(STATUS_VIS[agg.color].color)}22;color:${hex(STATUS_VIS[agg.color].color)}">${s ? esc(num(s.allocatedPowerKW) > 0 ? 'ACTIVE' : (s.status || 'available')) : 'NO DATA'}</span></div>
      <small>${esc(s?.name || 'ไม่มีข้อมูลใน Firebase')} · ${fmt(s?.allocatedPowerKW)} / ${fmt(s?.maxPowerKW, 0)} kW</small>
      <div class="conn-dots">${agg.cons.map((c, i) => `<span class="dot" style="background:${hex(STATUS_VIS[agg.vis[i]].color)}"></span>${c}`).join(' ')}</div>
      <div class="item-actions"><button class="mini-btn" data-act="stationcam" data-id="${id}">◎ กล้องสถานี</button><button class="mini-btn" data-act="ground" data-id="${id}">🚶 Ground</button></div></div>`;
  }).join(''));
}
function renderAlerts() {
  const list = entries(S.alerts).filter(([, a]) => a.active !== false && a.status !== 'resolved').sort((a, b) => num(b[1].timestamp) - num(a[1].timestamp)).slice(0, 4);
  setHTML($('alertsMini'), list.map(([, a]) => `<div class="alert-line"><span class="sev ${esc(a.severity || 'info')}">${esc(String(a.severity || 'info').toUpperCase())}</span><span>${esc(a.message || a.code)}</span></div>`).join('') || '<p class="muted tiny">ไม่มีการแจ้งเตือนที่ยัง active</p>');
}
function syncOptions(sel, items) {
  if (!sel || document.activeElement === sel) return;
  const cur = sel.value, same = sel.options.length === items.length && items.every(([v], i) => sel.options[i].value === v);
  if (same) items.forEach(([, t], i) => { if (sel.options[i].text !== t) sel.options[i].text = t; });
  else { sel.innerHTML = items.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join(''); if (items.some(([v]) => v === cur)) sel.value = cur; }
}
function kv(label, value, wide = false) { return `<div class="${wide ? 'wide' : ''}"><span>${label}</span><b>${value}</b></div>`; }
let cmdKey = '';
function renderDetail(force = false) {
  if (!selected) return;
  if (!$('detailData')) $('detailBody').innerHTML = '<div id="detailData"></div><div id="detailCmd"></div>';
  const body = $('detailData'), cmdEl = $('detailCmd'), can = role === 'requester';
  const setCmd = (key, html) => { if (force || key !== cmdKey) { cmdKey = key; cmdEl.innerHTML = html; return true; } return false; };
  const dis = can ? '' : 'disabled title="ต้องเป็น role requester"';
  if (selected.kind === 'station') {
    const id = selected.id, s = S.stations?.[id], agg = stationAgg(id);
    const cons = agg.cons.map(c => S.connectors?.[c]);
    const avail = agg.vis.filter(v => v === 'available').length, occ = agg.vis.filter(v => ['occupied', 'charging', 'finishing'].includes(v)).length;
    const chargingVeh = agg.cons.filter((c, i) => agg.vis[i] === 'charging').length;
    const energy = cons.reduce((a, c) => a + num(c?.sessionEnergyKWh), 0);
    $('detailKind').textContent = 'STATION'; $('detailTitle').textContent = `${id} · ${s?.name || 'ไม่มีข้อมูล'}`;
    setHTML(body, `${!s ? '<div class="note">ไม่พบสถานีนี้ใน Firebase /stations — แสดงเฉพาะโมเดล</div>' : ''}
      <div class="kv">${kv('Station ID', id)}${kv('Status', esc(s ? (num(s.allocatedPowerKW) > 0 ? 'ACTIVE' : s.status || 'available') : 'NO DATA'))}
      ${kv('Total connectors', agg.cons.length)}${kv('Available', avail)}${kv('Occupied', occ)}${kv('Charging vehicles', chargingVeh)}
      ${kv('Current power', `${fmt(s?.allocatedPowerKW)} kW`)}${kv('Max power', `${fmt(s?.maxPowerKW, 0)} kW`)}
      ${kv('พลังงานรอบชาร์จปัจจุบัน (รวมทุกหัว)', `${fmt(energy, 2)} kWh`, true)}</div>
      <p class="src">ที่มา: /stations/${id} และ /connectors (stationId = ${id}) · พลังงานรวมคำนวณจาก sessionEnergyKWh ของหัวชาร์จ</p>
      <p class="section-title">Connectors</p>
      ${agg.cons.map((c, i) => `<button class="conn-card" data-act="select" data-kind="connector" data-id="${c}"><span><span class="dot" style="background:${hex(STATUS_VIS[agg.vis[i]].color)}"></span> <b>${c}</b> · ${STATUS_VIS[agg.vis[i]].label}</span><small class="muted">${fmt(cons[i]?.allocatedPowerKW)} kW${cons[i]?.vehicleId ? ' · ' + esc(cons[i].vehicleId) : ''}</small></button>`).join('')}
`);
    setCmd('st:' + id, `<div class="cmd-row" style="margin-top:8px"><button class="cbtn" data-act="stationcam" data-id="${id}">◎ Station camera</button><button class="cbtn" data-act="ground" data-id="${id}">🚶 Ground view</button></div>`);
  } else if (selected.kind === 'connector') {
    const id = selected.id, c = S.connectors?.[id], vis = received.connectors ? connectorVis(c?.status) : 'nodata', sv = STATUS_VIS[vis];
    const sim = S.simulation || {};
    let dur = '— <small class="muted">(MIT ยังไม่ส่ง sessionStartSimMs)</small>';
    if (c && Number.isFinite(Number(c.sessionStartSimMs)) && c.vehicleId) dur = hms(num(sim.simTimeMs) - num(c.sessionStartSimMs)) + ' (sim)';
    else if (c && Number.isFinite(Number(c.sessionStartedAt)) && c.vehicleId && num(c.sessionStartedAt) > 0) dur = hms(Date.now() + serverOffset - num(c.sessionStartedAt));
    const vehOpts = entries(S.vehicles).map(([vid, v]) => `<option value="${esc(vid)}">${esc(vid)} · ${esc(v.name || '')} (${esc(v.status || '')})</option>`).join('');
    $('detailKind').textContent = 'CONNECTOR'; $('detailTitle').textContent = `${id} · ${R.slots[id].stationId}`;
    setHTML(body, `${!c ? '<div class="note">ไม่พบหัวชาร์จนี้ใน Firebase /connectors (Connector Not Found)</div>' : ''}
      ${c && c.stationId && c.stationId !== R.slots[id].stationId ? `<div class="note">Firebase ระบุ stationId = ${esc(c.stationId)} แต่ผังเมืองวางไว้ที่ ${R.slots[id].stationId}</div>` : ''}
      <div class="kv">${kv('Connector ID', id)}${kv('Status', `<span style="color:${hex(sv.color)}">● ${sv.label}</span><br><small class="muted">raw: ${esc(c?.status ?? '—')}</small>`)}
      ${kv('Maximum power', `${fmt(c?.maxPowerKW, 0)} kW`)}${kv('Current power', `${fmt(c?.allocatedPowerKW)} kW`)}
      ${kv('Vehicle ID', c?.vehicleId ? `<a href="#" data-act="select" data-kind="vehicle" data-id="${esc(c.vehicleId)}">${esc(c.vehicleId)}</a>` : '—')}${kv('Target SOC', `${fmt(c?.targetSocPercent ?? 90, 0)}%`)}
      ${kv('Energy delivered (session)', `${fmt(c?.sessionEnergyKWh, 3)} kWh`)}${kv('Session duration', dur)}
      ${kv('Current charging session', c?.vehicleId ? `${esc(c.vehicleId)} · ${sv.label}` : 'ไม่มี', true)}</div>
      <p class="src">ที่มา: /connectors/${id} (เขียนโดย MIT) · ${esc(sv.th)}</p>`);
    const built = setCmd('cn:' + id + ':' + role, `<div class="cmd-box"><p class="section-title" style="margin-top:0">ส่งคำขอให้ MIT</p>
        <label class="tiny muted">รถที่จะเชื่อมต่อ</label><select id="cmdVehicle" ${can ? '' : 'disabled'}>${vehOpts}</select>
        <div class="cmd-row"><button class="cbtn" data-act="connect" data-id="${id}" ${dis}>เชื่อมต่อรถ</button><button class="cbtn primary" data-act="startcharge" data-id="${id}" ${dis}>เริ่มชาร์จ</button><button class="cbtn" data-act="stopcharge" data-id="${id}" ${dis}>หยุดชาร์จ</button></div>
        <p class="tiny muted">เว็บส่งคำขอเท่านั้น MIT เป็นผู้ตรวจสอบและเปลี่ยนสถานะจริง</p></div>`);
    if (!built) syncOptions($('cmdVehicle'), entries(S.vehicles).map(([vid, v]) => [vid, `${vid} · ${v.name || ''} (${v.status || ''})`]));
  } else if (selected.kind === 'vehicle') {
    const id = selected.id, v = S.vehicles?.[id], f = fleet.get(id), st = VEH_STATUS[v?.status] || { label: v?.status || '—', th: '', color: '#b48cff' };
    const cid = v?.connectorId || null, c = cid ? S.connectors?.[cid] : null, cvis = c ? connectorVis(c.status) : null;
    const power = cvis === 'charging' || cvis === 'finishing' ? num(c.allocatedPowerKW) : 0;
    const target = c?.targetSocPercent ?? v?.targetSocPercent;
    const phase = f ? visualPhase(f) : null, prog = f ? tripProgress(f) : null;
    const lag = f && cid && f.slot !== cid;
    const connOpts = CONNECTOR_IDS.map(k => `<option value="${k}">${k} · ${STATUS_VIS[connectorVis(S.connectors?.[k]?.status)].label}</option>`).join('');
    $('detailKind').textContent = 'VEHICLE'; $('detailTitle').textContent = `${id} · ${v?.name || ''}`;
    setHTML(body, `${!v ? '<div class="note">ไม่พบรถคันนี้ใน Firebase /vehicles</div>' : ''}
      <div class="kv">${kv('Vehicle ID', esc(id))}${kv('Name', esc(v?.name || '—'))}${kv('Model', esc(v?.model || '—'))}${kv('Battery capacity', `${fmt(v?.batteryCapacityKWh, 0)} kWh`)}
      ${kv('Current SOC', `${fmt(v?.socPercent, 1)}%`)}${kv('Target SOC', target !== undefined ? `${fmt(target, 0)}%` : '90% <small class="muted">(ค่ามาตรฐาน MIT)</small>')}
      ${kv('Vehicle status (MIT)', `<span style="color:${st.color}">● ${esc(st.label)}</span><br><small class="muted">${esc(st.th || v?.status || '')}</small>`)}${kv('Current location', esc(locationText(f)))}
      ${kv('Assigned station', cid && R.slots[cid] ? R.slots[cid].stationId : '—')}${kv('Assigned connector', cid ? `<a href="#" data-act="select" data-kind="connector" data-id="${esc(cid)}">${esc(cid)}</a>` : '—')}
      ${kv('Current power', `${fmt(power)} kW`)}${kv('Energy delivered', `${fmt(v?.energyDeliveredKWh, 3)} kWh`)}
      ${kv('Charging session', c ? `${fmt(c.sessionEnergyKWh, 3)} kWh · ${STATUS_VIS[cvis].label}` : 'ไม่มี', true)}</div>
      <div class="soc"><div style="width:${Math.max(0, Math.min(100, num(v?.socPercent)))}%"></div></div>
      ${phase && f.trip ? `<p class="section-title">การเคลื่อนที่ (ภาพเคลื่อนไหว)</p><p class="tiny">${esc(phase)} · ${esc(f.trip.from)} → ${esc(f.trip.to)}</p><div class="progress-line"><div style="width:${Math.round(prog * 100)}%"></div></div>` : phase ? `<p class="tiny">${esc(phase)}</p>` : ''}
      ${lag ? `<div class="note">MIT รายงานว่ารถเชื่อมกับ ${esc(cid)} แล้ว ภาพรถยังเคลื่อนเข้าช่องจอด — สถานะการชาร์จยึดตาม Firebase</div>` : ''}
      ${engine !== 'online' && f && f.target !== f.slot ? '<div class="note">MIT Engine ไม่ออนไลน์ — หยุดการเคลื่อนไหวไว้จนกว่าจะยืนยันสถานะได้</div>' : ''}
      <p class="src">ที่มา: /vehicles/${esc(id)}${cid ? ` และ /connectors/${esc(cid)}` : ''}</p>`);
    const built = setCmd('veh:' + id + ':' + (cid || '') + ':' + role, `<div class="cmd-row"><button class="cbtn" data-act="follow" data-id="${esc(id)}">⌖ Follow camera</button></div>
      <div class="cmd-box"><p class="section-title" style="margin-top:0">ส่งคำขอให้ MIT</p>
        <label class="tiny muted">หัวชาร์จ</label><select id="cmdConnector" ${can ? '' : 'disabled'}>${connOpts}</select>
        <div class="cmd-row"><button class="cbtn" data-act="connectv" data-id="${esc(id)}" ${dis}>เชื่อมต่อกับหัวนี้</button>${cid ? `<button class="cbtn primary" data-act="startcharge" data-id="${esc(cid)}" ${dis}>เริ่มชาร์จ</button><button class="cbtn" data-act="stopcharge" data-id="${esc(cid)}" ${dis}>หยุดชาร์จ</button>` : ''}</div></div>`);
    const sel = $('cmdConnector');
    if (built && sel) { const free = CONNECTOR_IDS.find(k => connectorVis(S.connectors?.[k]?.status) === 'available'); if (cid) sel.value = cid; else if (free) sel.value = free; }
    else if (sel) syncOptions(sel, CONNECTOR_IDS.map(k => [k, `${k} · ${STATUS_VIS[connectorVis(S.connectors?.[k]?.status)].label}`]));
  }
}
function buildStationLabels() {
  for (const id of STATION_IDS) {
    const so = city.stations[id], el = document.createElement('div'); el.className = 'lbl station'; el.style.borderLeftColor = hex(STATION_ACCENTS[id]);
    const o = new CSS2DObject(el); o.position.set(so.center.x, 8.4, so.center.z + so.side * 1.6); scene.add(o); so.label = o;
  }
}
function renderLabels() {
  for (const id of STATION_IDS) {
    const so = city.stations[id], s = S.stations?.[id], agg = stationAgg(id);
    so.label.element.innerHTML = `<b>${id}</b><small>${esc(s?.name || '')}</small>${agg.vis.map(v => `<span class="dot" style="background:${hex(STATUS_VIS[v].color)}"></span>`).join('')}`;
    so.label.element.classList.toggle('sel', selected?.kind === 'station' && selected.id === id);
  }
  for (const f of fleet.values()) {
    const v = S.vehicles?.[f.id], st = VEH_STATUS[v?.status];
    f.label.element.innerHTML = `<span class="dot" style="background:${st?.color || '#b48cff'}"></span><b>${esc(f.id)}</b><small>${fmt(v?.socPercent, 0)}%${v?.status === 'charging' ? ' ⚡' : ''}</small>`;
    f.label.element.classList.toggle('sel', selected?.kind === 'vehicle' && selected.id === f.id);
  }
}
function collectWarnings() {
  const w = [];
  for (const k of permissionErrors) w.push(['bad', 'Permission Denied', `อ่าน /${k} ไม่ได้ — ตรวจสอบ role ของบัญชีใน /access และ Security Rules`]);
  if (user && subscribedAt && Date.now() - subscribedAt > 10000) for (const k of Object.keys(S)) if (!received[k] && !permissionErrors.has(k)) w.push(['bad', 'Network Timeout', `ยังไม่ได้รับข้อมูล /${k} จาก Firebase เกิน 10 วินาที`]);
  if (received.stations) for (const id of STATION_IDS) if (!S.stations?.[id]) w.push(['bad', 'Missing Station', `${id} ไม่มีใน /stations — โมเดลแสดงสถานะ No data`]);
  if (received.connectors) {
    for (const id of CONNECTOR_IDS) {
      const c = S.connectors?.[id];
      if (!c) { w.push(['bad', 'Connector Not Found', `${id} ไม่มีใน /connectors`]); continue; }
      if (c.stationId && c.stationId !== R.slots[id].stationId) w.push(['warn', 'Mapping', `${id}: stationId ใน Firebase = ${c.stationId} แต่ผังเมืองวางไว้ที่ ${R.slots[id].stationId}`]);
      if (connectorVis(c.status) === 'unknown') w.push(['warn', 'Invalid status', `${id}: status "${c.status}" ไม่อยู่ในรายการที่รู้จัก`]);
      if (c.vehicleId && S.vehicles && S.vehicles[c.vehicleId] && S.vehicles[c.vehicleId].connectorId !== id) w.push(['warn', 'Mismatch', `${id}.vehicleId = ${c.vehicleId} แต่ ${c.vehicleId}.connectorId = ${S.vehicles[c.vehicleId].connectorId || '(ว่าง)'}`]);
    }
    for (const id of Object.keys(S.connectors || {})) if (!CONNECTOR_IDS.includes(id)) w.push(['warn', 'Connector Not Found', `/connectors/${id} ไม่มีตำแหน่งในผังเมือง (ระบบมี 12 หัว)`]);
  }
  if (received.vehicles) for (const [id, v] of entries(S.vehicles)) {
    const soc = Number(v.socPercent);
    if (!Number.isFinite(soc) || soc < 0 || soc > 100) w.push(['warn', 'Invalid vehicle data', `${id}: socPercent = ${v.socPercent}`]);
  }
  if (received.simulation) {
    const sim = S.simulation;
    if (!sim || typeof sim !== 'object') w.push(['bad', 'Invalid Simulation State', '/simulation ว่างหรือไม่ใช่ object']);
    else { if (!Number.isFinite(Number(sim.simTimeMs))) w.push(['warn', 'Invalid Simulation State', `simTimeMs = ${sim.simTimeMs}`]); if (sim.scenario && !SCENARIOS.includes(sim.scenario)) w.push(['warn', 'Invalid Simulation State', `scenario = ${sim.scenario}`]); }
  }
  for (const v of runtimeIssues.values()) w.push(v);
  return w;
}
function renderWarnings() {
  const w = collectWarnings();
  $('warnBtn').classList.toggle('hidden', !w.length); $('warnCount').textContent = w.length;
  $('warnList').innerHTML = w.map(([sev, t, txt]) => `<div class="warn-item ${sev === 'bad' ? 'bad' : ''}"><b>${esc(t)}</b>${esc(txt)}</div>`).join('') || '<p class="muted">ไม่พบปัญหา</p>';
}
function renderBanner() {
  const b = $('banner'); let txt = '', bad = false;
  if (!user) txt = '';
  else if (fbConnected === false) { txt = fbEverConnected ? 'Firebase Disconnected — กำลังเชื่อมต่อใหม่อัตโนมัติ ข้อมูลที่แสดงอาจไม่ใช่ล่าสุด' : 'ยังเชื่อมต่อ Firebase ไม่ได้ — ตรวจสอบอินเทอร์เน็ต'; bad = true; }
  else if (permissionErrors.size) { txt = 'Permission Denied — บัญชีนี้อ่านข้อมูลบางส่วนไม่ได้'; bad = true; }
  else if (engine === 'waiting') txt = 'Waiting for Engine — ยังไม่พบ heartbeat จาก MIT App Inventor (เปิดแอป MIT แล้วกด Connect)';
  else if (engine === 'offline') { const a = heartbeatAge(); txt = `MIT Engine Offline — heartbeat ล่าสุด ${Number.isFinite(a) ? Math.round(a / 1000) + ' วินาที' : '—'}ที่แล้ว · หยุดการเคลื่อนไหวของรถที่ยืนยันไม่ได้`; bad = true; }
  b.textContent = txt; b.classList.toggle('hidden', !txt); b.classList.toggle('bad', bad);
}

// ------------------------------------------------------------------ minimap
const MAP = { x0: -200, x1: 200, z0: -150, z1: 150 };
const mm = (x, z, W, H) => [(x - MAP.x0) / (MAP.x1 - MAP.x0) * W, (z - MAP.z0) / (MAP.z1 - MAP.z0) * H];
function buildMinimapBase() {
  const c = document.createElement('canvas'); c.width = 440; c.height = 330; const g = c.getContext('2d'), W = c.width, H = c.height;
  g.fillStyle = '#0b1726'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#132438';
  for (const b of city.buildingBoxes) { const [a, d] = mm(b.x0, b.z0, W, H), [e, f] = mm(b.x1, b.z1, W, H); g.fillRect(a, d, e - a, f - d); }
  g.fillStyle = '#41546a';
  const k = W / (MAP.x1 - MAP.x0);
  for (const z of R.ROAD_Z) { const [, y] = mm(0, z, W, H); g.fillRect(0, y - 5 * k, W, 10 * k); }
  for (const x of R.ROAD_X) { const [px] = mm(x, 0, W, H); g.fillRect(px - 5 * k, 0, 10 * k, H); }
  for (const l of Object.values(R.lots)) { const b = l.bounds, [a, d] = mm(b.x0, b.z0, W, H), [e, f] = mm(b.x1, b.z1, W, H); g.fillStyle = l.id === 'HUB' ? '#26405a' : '#1d3550'; g.fillRect(a, d, e - a, f - d); }
  { const [a, d] = mm(58, 8, W, H), [e, f] = mm(92, 52, W, H); g.fillStyle = '#1b4430'; g.fillRect(a, d, e - a, f - d); }
  g.fillStyle = '#7d93ab'; g.font = '700 11px Manrope, sans-serif'; const [hx, hy] = mm(-75, 30, W, H); g.fillText('HUB', hx - 12, hy + 4);
  minimapBase = c;
}
function drawMinimap() {
  const c = $('minimap'); if (!c.getClientRects().length) return; const g = c.getContext('2d'), W = c.width, H = c.height;
  g.drawImage(minimapBase, 0, 0);
  for (const id of STATION_IDS) {
    const so = city.stations[id], agg = stationAgg(id), [x, y] = mm(so.center.x, so.center.z, W, H);
    g.fillStyle = hex(STATUS_VIS[agg.color].color); g.fillRect(x - 7, y - 7, 14, 14);
    g.fillStyle = '#fff'; g.font = '700 10px Manrope, sans-serif'; g.fillText(id.slice(2), x - 9, y - 10);
    if (selected?.kind === 'station' && selected.id === id) { g.strokeStyle = '#46d9e8'; g.lineWidth = 2; g.strokeRect(x - 10, y - 10, 20, 20); }
  }
  for (const t of traffic) if (t.enabled && t.active) { const [x, y] = mm(t.driver.x, t.driver.z, W, H); g.fillStyle = '#7b8794'; g.fillRect(x - 2, y - 2, 4, 4); }
  for (const f of fleet.values()) {
    const [x, y] = mm(f.driver.x, f.driver.z, W, H), st = VEH_STATUS[S.vehicles?.[f.id]?.status];
    g.beginPath(); g.arc(x, y, 5, 0, Math.PI * 2); g.fillStyle = st?.color || '#b48cff'; g.fill();
    if (selected?.kind === 'vehicle' && selected.id === f.id) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke(); }
  }
  // camera
  const cp = camera.position, tg = rig.controls.target, [cx, cy] = mm(cp.x, cp.z, W, H), [tx, ty] = mm(tg.x, tg.z, W, H);
  const ang = Math.atan2(ty - cy, tx - cx), fov = 0.5;
  g.fillStyle = 'rgba(70,217,232,.18)'; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, 60, ang - fov, ang + fov); g.closePath(); g.fill();
  g.beginPath(); g.arc(cx, cy, 4, 0, Math.PI * 2); g.fillStyle = '#46d9e8'; g.fill();
}

// ------------------------------------------------------------------ UI bindings
function bindUI() {
  bindCanvas();
  document.querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(x => x.classList.toggle('active', x === b));
    $('vehicleList').classList.toggle('hidden', b.dataset.tab !== 'vehicles'); $('stationList').classList.toggle('hidden', b.dataset.tab !== 'stations');
  }));
  document.body.addEventListener('click', (e) => {
    const t = e.target.closest('[data-act]'); if (!t) return;
    const act = t.dataset.act, id = t.dataset.id;
    if (t.tagName === 'A') e.preventDefault();
    if (act === 'select') { select({ kind: t.dataset.kind, id }); if (t.dataset.kind === 'vehicle') { const f = fleet.get(id); if (f && rig.mode !== 'follow') rig.focusOn(f.car.group.position.clone(), 45); } else if (t.dataset.kind === 'station') { const so = city.stations[id]; rig.setMode('orbit'); rig.focusOn(so.center.clone(), 60); } }
    else if (act === 'follow') { e.stopPropagation(); followVehicle(id); }
    else if (act === 'stationcam') { e.stopPropagation(); stationCam(id); }
    else if (act === 'ground') { e.stopPropagation(); groundAt(id); }
    else if (act === 'connect') sendCommand('CONNECT_VEHICLE', { vehicleId: $('cmdVehicle').value, connectorId: id });
    else if (act === 'connectv') sendCommand('CONNECT_VEHICLE', { vehicleId: id, connectorId: $('cmdConnector').value });
    else if (act === 'startcharge') sendCommand('START_CHARGING', { connectorId: id });
    else if (act === 'stopcharge') sendCommand('STOP_CHARGING', { connectorId: id });
  });
  $('detailClose').addEventListener('click', () => select(null));
  document.querySelectorAll('[data-cmd]').forEach(b => b.addEventListener('click', () => {
    if (b.dataset.cmd === 'RESET_SIMULATION' && !confirm('ส่งคำขอ Reset Simulation ให้ MIT? (MIT คงค่า Access และ Configuration ไว้)')) return;
    sendCommand(b.dataset.cmd);
  }));
  document.querySelectorAll('#speedSeg button').forEach(b => b.addEventListener('click', () => sendCommand('SET_SPEED', { speedMultiplier: Number(b.dataset.speed) })));
  $('scenarioSelect').addEventListener('change', () => { scenarioEditAt = Date.now(); });
  $('scenarioApply').addEventListener('click', () => { scenarioEditAt = 0; sendCommand('SET_SCENARIO', { scenario: $('scenarioSelect').value }); });
  document.querySelectorAll('[data-cam]').forEach(b => b.addEventListener('click', () => setCam(b.dataset.cam)));
  $('resetCam').addEventListener('click', () => rig.reset());
  $('camSpeed').addEventListener('input', (e) => rig.setSpeed(Number(e.target.value)));
  $('nightBtn').addEventListener('click', toggleNight);
  $('labelsBtn').addEventListener('click', toggleLabels);
  $('trafficBtn').addEventListener('click', () => { trafficOn = !trafficOn; $('trafficBtn').classList.toggle('active', trafficOn); applyTrafficCount(); });
  document.querySelectorAll('.quality button').forEach(b => b.addEventListener('click', () => setQuality(b.dataset.q)));
  $('hideUiBtn').addEventListener('click', toggleUI); $('showUiBtn').addEventListener('click', toggleUI);
  $('helpBtn').addEventListener('click', () => $('helpModal').classList.remove('hidden')); $('helpClose').addEventListener('click', () => $('helpModal').classList.add('hidden'));
  $('warnBtn').addEventListener('click', () => $('warnPanel').classList.toggle('hidden')); $('warnClose').addEventListener('click', () => $('warnPanel').classList.add('hidden'));
  $('minimap').addEventListener('click', (e) => {
    const r = e.target.getBoundingClientRect(), x = MAP.x0 + (e.clientX - r.left) / r.width * (MAP.x1 - MAP.x0), z = MAP.z0 + (e.clientY - r.top) / r.height * (MAP.z1 - MAP.z0);
    if (!['orbit', 'top'].includes(rig.mode)) rig.setMode('orbit');
    rig.focusOn(new THREE.Vector3(x, 0, z), 70);
  });
  $('loginCard').addEventListener('submit', async (e) => {
    e.preventDefault(); $('loginError').textContent = '';
    try { await api.setPersistence(auth, api.browserLocalPersistence); await api.signInWithEmailAndPassword(auth, $('emailInput').value.trim(), $('passwordInput').value); }
    catch (err) { $('loginError').textContent = err.code === 'auth/invalid-credential' ? 'อีเมลหรือรหัสผ่านไม่ถูกต้อง (Authentication Failed)' : `เข้าสู่ระบบไม่สำเร็จ: ${err.code || err.message}`; }
  });
  $('signOutBtn').addEventListener('click', async () => { cleanup(); await api?.signOut(auth); });
  addEventListener('keydown', (e) => {
    const tg = e.target; if (tg && ['INPUT', 'SELECT', 'TEXTAREA'].includes(tg.tagName)) return;
    const k = e.key.toLowerCase();
    if (k === 'escape') { if (rig.mode === 'follow' || rig.mode === 'free' || rig.mode === 'ground') rig.setMode('orbit'); else if (!$('helpModal').classList.contains('hidden')) $('helpModal').classList.add('hidden'); else select(null); }
    else if (k === '1') setCam('orbit'); else if (k === '2') setCam('free'); else if (k === '3') setCam('ground'); else if (k === '4') setCam('top'); else if (k === '5') setCam('follow'); else if (k === '0') rig.reset();
    else if (k === 'h') toggleUI(); else if (k === 'n') toggleNight(); else if (k === 'l') toggleLabels();
  });
  setInterval(() => { updateEngine(); scheduleUI(); }, 1000);
}
function setCam(mode) {
  if (mode === 'follow') {
    const id = selected?.kind === 'vehicle' ? selected.id : [...fleet.keys()][0];
    if (!id) { toast('ยังไม่มีรถให้ติดตาม', true); return; }
    followVehicle(id); return;
  }
  rig.setMode(mode);
}
function toggleNight() { night = !night; city.setNight(night); for (const f of fleet.values()) f.car.setNight(night); for (const t of traffic) t.car.setNight(night); $('nightBtn').classList.toggle('active', night); $('nightBtn').querySelector('span').textContent = night ? 'Day' : 'Night'; }
function toggleLabels() { labelsOn = !labelsOn; document.body.classList.toggle('no-labels', !labelsOn); $('labelsBtn').classList.toggle('active', labelsOn); }
function toggleUI() { uiHidden = !uiHidden; document.body.classList.toggle('ui-hidden', uiHidden); $('showUiBtn').classList.toggle('hidden', !uiHidden); }
function setQuality(q) {
  quality = q; document.querySelectorAll('.quality button').forEach(b => b.classList.toggle('active', b.dataset.q === q));
  renderer.setPixelRatio(Math.min(devicePixelRatio, QUALITY[q].pixelRatio)); onResize();
  city.setQuality(q); applyTrafficCount();
}

// debug / test hooks (read-only views of internal state; no writes)
window.__voltSim = {
  get engine() { return engine; }, get fleet() { return fleet; }, get traffic() { return traffic; }, get city() { return city; }, get rig() { return rig; },
  get selected() { return selected; }, warnings: () => collectWarnings(), get fps() { return lastFps; }, select, setCam, followVehicle, stationCam, setQuality, toggleNight, sendCommand,
  get renderer() { return renderer; }, get camera() { return camera; }, get scene() { return scene; }, S,
};

boot().catch((e) => { console.error(e); showError('เกิดข้อผิดพลาด', e.message); });
