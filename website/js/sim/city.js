// VoltCity 3D Simulator — city environment, stations and connectors.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as R from './roads.js';
import { makeTextures, textTexture, rng } from './textures.js';

export const SW_H = 0.12;                    // sidewalk / lot surface height (m)
const ROAD_VIS_X = 420, ROAD_VIS_Z = 330;    // roads continue visually beyond the simulated network
const CITY_X = 190, CITY_Z = 140;            // built-up area
const BLOCK_XS = [-CITY_X, ...R.ROAD_X, CITY_X], BLOCK_ZS = [-CITY_Z, ...R.ROAD_Z, CITY_Z];
export const ROAD_NAMES = {
  z: { '-60': 'North Blvd', '0': 'Volt Avenue', '60': 'South Blvd' },
  x: { '-100': 'Ampere St', '-50': 'Ohm St', '0': 'Watt St', '50': 'Joule St', '100': 'Kelvin St' },
};
export const STATION_ACCENTS = { ST001: 0x46d9e8, ST002: 0x46d6a0, ST003: 0xa99aff, ST004: 0xffb65f, ST005: 0x5b9dff, ST006: 0xff7fb0 };

// Connector status → visual (colour per the simulator spec; raw value always comes from Firebase)
export const STATUS_VIS = {
  available: { color: 0x3ddc84, label: 'Available', th: 'ว่าง พร้อมใช้งาน' },
  reserved: { color: 0x4f8bff, label: 'Reserved', th: 'ถูกจอง' },
  occupied: { color: 0xffc94a, label: 'Occupied', th: 'มีรถเชื่อมต่อ (ยังไม่ชาร์จ)' },
  charging: { color: 0x2ff3ff, label: 'Charging', th: 'กำลังชาร์จ' },
  finishing: { color: 0xa6f36b, label: 'Finishing', th: 'กำลังสิ้นสุดการชาร์จ' },
  faulted: { color: 0xff4d5e, label: 'Faulted', th: 'ขัดข้อง' },
  offline: { color: 0x6b7785, label: 'Offline', th: 'ออฟไลน์' },
  nodata: { color: 0x2c3742, label: 'No data', th: 'ไม่มีข้อมูลใน Firebase' },
  unknown: { color: 0xb48cff, label: 'Unknown', th: 'สถานะไม่รู้จัก' },
};
const RAW_TO_VIS = { idle: 'available', available: 'available', reserved: 'reserved', connected: 'occupied', occupied: 'occupied', charging: 'charging', finishing: 'finishing', fault: 'faulted', faulted: 'faulted', offline: 'offline' };
export function connectorVis(raw) { if (raw === undefined || raw === null) return 'nodata'; return RAW_TO_VIS[String(raw).toLowerCase()] || 'unknown'; }

// ---------------------------------------------------------------------------- geometry helpers
function quad(x0, z0, x1, z1, y, uvScale = 1 / 6, y1 = y, axisSlope = 'z') {
  // flat (or sloped along one axis) quad with world-space UVs
  const g = new THREE.BufferGeometry();
  const ya = y, yb = y1;
  const p = axisSlope === 'z'
    ? [x0, ya, z0, x1, ya, z0, x1, yb, z1, x0, yb, z1]
    : [x0, ya, z0, x1, yb, z0, x1, yb, z1, x0, ya, z1];
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([x0 * uvScale, -z0 * uvScale, x1 * uvScale, -z0 * uvScale, x1 * uvScale, -z1 * uvScale, x0 * uvScale, -z1 * uvScale], 2));
  g.setIndex([0, 2, 1, 0, 3, 2]);
  g.computeVertexNormals();
  return g;
}
/** vertical facade quads of a box, UV in "tiles" (tileW m by tileH m) */
function facades(x0, z0, x1, z1, y0, y1, tileW, tileH, ou = 0, ov = 0) {
  const pos = [], uv = [], nrm = [], idx = [];
  const sides = [
    [[x0, z1], [x1, z1], [0, 1]], [[x1, z1], [x1, z0], [1, 0]], [[x1, z0], [x0, z0], [0, -1]], [[x0, z0], [x0, z1], [-1, 0]],
  ];
  for (const [a, b, n] of sides) {
    const base = pos.length / 3, L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    pos.push(a[0], y0, a[1], b[0], y0, b[1], b[0], y1, b[1], a[0], y1, a[1]);
    for (let k = 0; k < 4; k++) nrm.push(n[0], 0, n[1]);
    const u0 = ou, u1 = ou + L / tileW, v0 = ov, v1 = ov + (y1 - y0) / tileH;
    uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
function boxAt(w, h, d, x, y, z, ry = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (ry) g.rotateY(ry);
  g.translate(x, y + h / 2, z);
  return g;
}
function colorize(g, c) {
  const col = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
function stripUV(g) { if (g.attributes.uv) g.deleteAttribute('uv'); return g; }
function mergeTo(list, mat, { shadow = true, receive = true, name = '' } = {}) {
  if (!list.length) return null;
  if (list.some(g => g.index) && list.some(g => !g.index)) list = list.map(g => { if (!g.index) return g; const n = g.toNonIndexed(); g.dispose(); return n; });
  const merged = mergeGeometries(list, false);
  if (!merged) throw new Error('mergeGeometries failed for ' + (name || mat.type) + ' — attributes: ' + [...new Set(list.map(g => Object.keys(g.attributes).sort().join('+') + (g.index ? '+idx' : '')))].join(' | '));
  const m = new THREE.Mesh(merged, mat);
  m.castShadow = shadow; m.receiveShadow = receive; m.name = name;
  list.forEach(g => g.dispose());
  return m;
}
function instanced(geo, mat, mats, colors) {
  const im = new THREE.InstancedMesh(geo, mat, mats.length);
  mats.forEach((m, i) => im.setMatrixAt(i, m));
  if (colors) colors.forEach((c, i) => im.setColorAt(i, c));
  im.instanceMatrix.needsUpdate = true;
  im.castShadow = true; im.receiveShadow = true;
  return im;
}
const M4 = (x, y, z, ry = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(sx, sy, sz));

// ---------------------------------------------------------------------------- the city
export function buildCity(scene, renderer, { onProgress = () => {} } = {}) {
  const T = makeTextures(Math.min(8, renderer.capabilities.getMaxAnisotropy()));
  const root = new THREE.Group(); root.name = 'VoltCity'; scene.add(root);
  const disposables = [];
  const buildingBoxes = [];        // {x0,x1,z0,z1,h} — obstacles for cars/camera checks
  const nightMats = [];            // [material, dayIntensity, nightIntensity]
  const nightOnly = [];            // objects visible only at night
  const R2 = rng(2026);

  // ------------------------------------------------ sky, light, environment
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(0x5d9bd6) }, horizon: { value: new THREE.Color(0xd8e7f2) }, bottom: { value: new THREE.Color(0xb7c6c9) } },
    vertexShader: 'varying vec3 vp; void main(){ vp = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 horizon; uniform vec3 bottom; varying vec3 vp; void main(){ float h = vp.y; vec3 c = h > 0.0 ? mix(horizon, top, pow(min(1.0, h * 1.6), 0.7)) : mix(horizon, bottom, min(1.0, -h * 4.0)); gl_FragColor = vec4(c, 1.0); }',
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1400, 32, 16), skyMat); sky.renderOrder = -1; scene.add(sky);
  scene.fog = new THREE.Fog(0xcfdde8, 260, 900);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex; pmrem.dispose();
  const hemi = new THREE.HemisphereLight(0xdcecff, 0x6b6a55, 1.1); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.9);
  sun.position.set(140, 210, 95); sun.target.position.set(0, 0, 0);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -235, right: 235, top: 235, bottom: -235, near: 20, far: 620 });
  sun.shadow.bias = -0.00035; sun.shadow.normalBias = 0.5;
  scene.add(sun, sun.target);
  onProgress(0.1);

  // ------------------------------------------------ materials
  const mat = {
    grass: new THREE.MeshStandardMaterial({ map: T.grass, normalMap: T.grassN, roughness: 0.95 }),
    asphalt: new THREE.MeshStandardMaterial({ map: T.asphalt, normalMap: T.asphaltN, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.88, metalness: 0.0 }),
    lot: new THREE.MeshStandardMaterial({ map: T.asphalt, normalMap: T.asphaltN, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.82, color: 0xc4c8cc }),
    pavers: new THREE.MeshStandardMaterial({ map: T.pavers, normalMap: T.paversN, roughness: 0.82 }),
    curb: new THREE.MeshStandardMaterial({ color: 0xb9b6ae, roughness: 0.75 }),
    paint: new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    paintYellow: new THREE.MeshStandardMaterial({ color: 0xf2c230, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    evPaint: new THREE.MeshStandardMaterial({ color: 0x1f8f5a, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x9aa6b2, roughness: 0.35, metalness: 0.85 }),
    darkSteel: new THREE.MeshStandardMaterial({ color: 0x2c3540, roughness: 0.45, metalness: 0.7 }),
    white: new THREE.MeshStandardMaterial({ color: 0xeef1f4, roughness: 0.4, metalness: 0.1 }),
    graphite: new THREE.MeshStandardMaterial({ color: 0x1e252d, roughness: 0.5, metalness: 0.3 }),
    concrete: new THREE.MeshStandardMaterial({ color: 0xa9a7a1, roughness: 0.9 }),
    glassShop: new THREE.MeshPhysicalMaterial({ color: 0x9fc4d6, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.38, envMapIntensity: 1.6 }),
    roof: new THREE.MeshStandardMaterial({ map: T.roof, roughness: 0.95 }),
    rooftop: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.3 }),
    vcolor: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.05 }),
    hedge: new THREE.MeshStandardMaterial({ color: 0x2f6b34, roughness: 0.95 }),
    water: new THREE.MeshPhysicalMaterial({ color: 0x2b5d6e, roughness: 0.06, metalness: 0.1, normalMap: T.waterN, normalScale: new THREE.Vector2(0.35, 0.35), envMapIntensity: 1.5 }),
    yellow: new THREE.MeshStandardMaterial({ color: 0xf4c02b, roughness: 0.5 }),
    solar: new THREE.MeshPhysicalMaterial({ color: 0x1b2f52, roughness: 0.18, metalness: 0.6, clearcoat: 1 }),
  };
  const facadeMat = (f, extra = {}) => {
    const m = new THREE.MeshStandardMaterial({ map: f.map, emissiveMap: f.emissive, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.6, metalness: 0.1, ...extra });
    nightMats.push([m, 0, 1.25]); return m;
  };
  const fm = {
    glass: facadeMat(T.glass, { roughness: 0.12, metalness: 0.75, envMapIntensity: 1.5 }),
    office: facadeMat(T.office, { roughness: 0.55, metalness: 0.15 }),
    residential: facadeMat(T.residential, { roughness: 0.75 }),
    shop: facadeMat(T.shop, { roughness: 0.75, vertexColors: true }),
    civic: facadeMat(T.civic, { roughness: 0.8 }),
  };
  Object.values(mat).forEach(m => disposables.push(m)); Object.values(fm).forEach(m => disposables.push(m));

  // ------------------------------------------------ ground
  {
    const g = new THREE.PlaneGeometry(3000, 3000); g.rotateX(-Math.PI / 2);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 3000 / 10, uv.getY(i) * 3000 / 10);
    const ground = new THREE.Mesh(g, mat.grass); ground.position.y = -0.02; ground.receiveShadow = true; root.add(ground);
  }

  // ------------------------------------------------ roads
  const roadGeos = [], dashM = [], edgeM = [], zebraM = [], stopM = [];
  const gateXs = [...new Set(Object.values(R.lots).flatMap(l => [l.entryRoad[0], l.exitRoad[0]]))];
  const nearIntersectionX = (x, d) => R.ROAD_X.some(rx => Math.abs(x - rx) < d);
  const nearIntersectionZ = (z, d) => R.ROAD_Z.some(rz => Math.abs(z - rz) < d);
  for (const z of R.ROAD_Z) roadGeos.push(quad(-ROAD_VIS_X, z - 5, ROAD_VIS_X, z + 5, 0.0));
  for (const x of R.ROAD_X) {
    const zs = [-ROAD_VIS_Z, ...R.ROAD_Z.flatMap(z => [z - 5, z + 5]), ROAD_VIS_Z];
    for (let i = 0; i < zs.length; i += 2) roadGeos.push(quad(x - 5, zs[i], x + 5, zs[i + 1], 0.0));
  }
  // driveways across the sidewalk into lots (sloped)
  for (const l of Object.values(R.lots)) for (const gx of [l.entryRoad[0], l.exitRoad[0]]) {
    const s = l.side; roadGeos.push(quad(gx - 2.8, s * 5, gx + 2.8, s * 8.05, 0.0, 1 / 6, SW_H + 0.004));
  }
  root.add(mergeTo(roadGeos, mat.asphalt, { shadow: false, name: 'roads' }));
  // markings (instanced unit planes)
  const markY = 0.012;
  for (const z of R.ROAD_Z) {
    for (let x = -ROAD_VIS_X + 2; x < ROAD_VIS_X; x += 9) if (!nearIntersectionX(x, 13) && !nearIntersectionX(x + 3, 13)) dashM.push(M4(x + 1.5, markY, z, 0, 3, 1, 0.15));
    for (const sgn of [-1, 1]) for (let x = -ROAD_VIS_X; x < ROAD_VIS_X; x += 4) {
      if (nearIntersectionX(x + 2, 8.2)) continue;
      if (z === 0 && gateXs.some(g => Math.abs(x + 2 - g) < 4.5) && true) continue;
      edgeM.push(M4(x + 2, markY, z + sgn * 4.6, 0, 4, 1, 0.15));
    }
  }
  for (const x of R.ROAD_X) {
    for (let z = -ROAD_VIS_Z + 2; z < ROAD_VIS_Z; z += 9) if (!nearIntersectionZ(z, 13) && !nearIntersectionZ(z + 3, 13)) dashM.push(M4(x, markY, z + 1.5, 0, 0.15, 1, 3));
    for (const sgn of [-1, 1]) for (let z = -ROAD_VIS_Z; z < ROAD_VIS_Z; z += 4) if (!nearIntersectionZ(z + 2, 8.2)) edgeM.push(M4(x + sgn * 4.6, markY, z + 2, 0, 0.15, 1, 4));
  }
  const intersections = [];
  for (const x of R.ROAD_X) for (const z of R.ROAD_Z) {
    intersections.push([x, z]);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      // zebra crossing 5.3..7.9 m from the centre, stripes across the road
      const c = 6.6;
      for (let k = -4; k <= 4; k++) {
        const along = c, across = k * 1.1;
        if (dx) zebraM.push(M4(x + dx * along, markY, z + across, 0, 2.6, 1, 0.55));
        else zebraM.push(M4(x + across, markY, z + dz * along, 0, 0.55, 1, 2.6));
      }
      // stop line across the approaching (left) lane at 8.6 m
      const dir = [-dx, -dz], left = [dir[1], -dir[0]];                // a car approaching this junction from this arm
      const cx = x + dx * 8.6 + left[0] * 2.5, cz = z + dz * 8.6 + left[1] * 2.5;
      stopM.push(dx ? M4(cx, markY, cz, 0, 0.45, 1, 4.8) : M4(cx, markY, cz, 0, 4.8, 1, 0.45));
    }
  }
  const unitPlane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  for (const [list, m] of [[dashM, mat.paint], [edgeM, mat.paint], [zebraM, mat.paint], [stopM, mat.paint]]) {
    const im = instanced(unitPlane, m, list); im.castShadow = false; root.add(im);
  }
  onProgress(0.25);

  // ------------------------------------------------ blocks: raised sidewalks + curbs
  const blocks = [];
  {
    const slabTop = [], curbs = [];
    for (let i = 0; i < BLOCK_XS.length - 1; i++) for (let j = 0; j < BLOCK_ZS.length - 1; j++) {
      const ax = BLOCK_XS[i], bx = BLOCK_XS[i + 1], az = BLOCK_ZS[j], bz = BLOCK_ZS[j + 1];
      const x0 = ax + (R.ROAD_X.includes(ax) ? 5 : 0), x1 = bx - (R.ROAD_X.includes(bx) ? 5 : 0);
      const z0 = az + (R.ROAD_Z.includes(az) ? 5 : 0), z1 = bz - (R.ROAD_Z.includes(bz) ? 5 : 0);
      blocks.push({ x0, x1, z0, z1, ix0: x0 + (R.ROAD_X.includes(ax) ? 3 : 2), ix1: x1 - (R.ROAD_X.includes(bx) ? 3 : 2), iz0: z0 + (R.ROAD_Z.includes(az) ? 3 : 2), iz1: z1 - (R.ROAD_Z.includes(bz) ? 3 : 2) });
      slabTop.push(quad(x0, z0, x1, z1, SW_H, 1 / 4));
      // curb faces (vertical) — cut at driveways
      const cutsZ = (zEdge) => gateXs.filter(g => g > x0 && g < x1 && Object.values(R.lots).some(l => (l.entryRoad[0] === g || l.exitRoad[0] === g) && Math.abs(l.side * 5 - zEdge) < 0.01));
      const curbRun = (a, b, fixed, horiz) => { if (b - a < 0.05) return; curbs.push(horiz ? boxAt(b - a, SW_H + 0.02, 0.18, (a + b) / 2, -0.02, fixed) : boxAt(0.18, SW_H + 0.02, b - a, fixed, -0.02, (a + b) / 2)); };
      for (const zEdge of [z0, z1]) {
        const cuts = cutsZ(zEdge).sort((p, q) => p - q); let a = x0;
        for (const g of cuts) { curbRun(a, g - 2.8, zEdge, true); a = g + 2.8; }
        curbRun(a, x1, zEdge, true);
      }
      for (const xEdge of [x0, x1]) curbRun(z0, z1, xEdge, false);
    }
    root.add(mergeTo(slabTop, mat.pavers, { shadow: false, name: 'sidewalks' }));
    root.add(mergeTo(curbs.map(stripUV), mat.curb, { shadow: false, name: 'curbs' }));
    // slab sides so the raised block does not float
    const sides = [];
    for (const b of blocks) sides.push(stripUV(boxAt(b.x1 - b.x0 - 0.36, SW_H, b.z1 - b.z0 - 0.36, (b.x0 + b.x1) / 2, -0.001, (b.z0 + b.z1) / 2)));
    const sm = mergeTo(sides, mat.concrete, { shadow: false }); sm.position.y = -0.002; root.add(sm);
  }
  onProgress(0.35);

  // ------------------------------------------------ shared builders for lots
  const paintW = [], paintY = [], evFill = [], vcol = [], steelG = [], darkG = [], whiteG = [], hedgeG = [], concG = [], graphG = [], glassG = [], yellowG = [];
  const pickProxyMat = new THREE.MeshBasicMaterial({ visible: false }); disposables.push(pickProxyMat);
  const treePts = [];                 // [x, z, scale]
  const lampPts = [];                 // [x, z, yawToRoad, inLot]
  const lineRect = (list, x0, z0, x1, z1, y = SW_H + 0.012) => list.push(stripUV(quad(x0, z0, x1, z1, y)));
  const bayLines = (list, cx, cz, w, d, heading) => {   // three-sided bay outline (open towards aisle)
    const t = 0.12, hx = heading[0] !== 0, s = heading[0] || heading[1];
    if (!hx) {
      lineRect(list, cx - w / 2 - t / 2, cz - d / 2, cx - w / 2 + t / 2, cz + d / 2);
      lineRect(list, cx + w / 2 - t / 2, cz - d / 2, cx + w / 2 + t / 2, cz + d / 2);
      const ez = cz + s * d / 2; lineRect(list, cx - w / 2, ez - t / 2, cx + w / 2, ez + t / 2);
    }
  };
  const texts = [];                   // painted labels & sign faces (individual small meshes)
  const decal = (t, x, z, w, h, rotY = 0, y = SW_H + 0.016) => {
    const m = new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, depthWrite: false });
    const g = new THREE.PlaneGeometry(w, h); g.rotateX(-Math.PI / 2); g.rotateY(rotY);
    const me = new THREE.Mesh(g, m); me.position.set(x, y, z); me.receiveShadow = true; root.add(me); disposables.push(m, g, t); return me;
  };
  const signFace = (t, x, y, z, w, h, rotY, emissive = 0.6) => {
    const m = new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.06, roughness: 0.4 });
    nightMats.push([m, 0.06, emissive]);
    const g = new THREE.PlaneGeometry(w, h); const me = new THREE.Mesh(g, m); me.position.set(x, y, z); me.rotation.y = rotY; root.add(me); disposables.push(m, g, t); texts.push(me); return me;
  };
  const transparentText = (txt, color = '#ffffff', w = 256, h = 128, size = 0.6) => textTexture([{ text: txt, size: h * size, color }], { w, h, bg: 'rgba(0,0,0,0)' });

  // ------------------------------------------------ STATIONS
  const stationObjs = {}, connectorObjs = {};
  const stationLights = [];
  for (const st of R.STATIONS) {
    const lot = R.lots[st.id], s = lot.side, bx = st.x, idx = Number(st.id.slice(2));
    const accent = new THREE.Color(STATION_ACCENTS[st.id]);
    const group = new THREE.Group(); group.name = st.id; root.add(group);
    const pick = [];
    // lot surface
    const lotMesh = new THREE.Mesh(quad(bx - 15, Math.min(s * 8.05, s * 30), bx + 15, Math.max(s * 8.05, s * 30), SW_H + 0.006), mat.lot);
    lotMesh.receiveShadow = true; group.add(lotMesh);
    // aisle direction arrows + IN / OUT
    decal(transparentText('IN ↑', '#f2f2ee'), bx - 12, s * 9.4, 2.6, 1.3, s < 0 ? 0 : Math.PI);
    decal(transparentText('OUT ↑', '#f2f2ee'), bx + 12, s * 9.4, 2.6, 1.3, s < 0 ? Math.PI : 0);
    // bays (EV green fill + white lines), wheel stops
    for (const dx of [-3.5, 3.5]) {
      const x = bx + dx;
      evFill.push(stripUV(quad(x - 1.3, Math.min(s * 16.8, s * 22.2), x + 1.3, Math.max(s * 16.8, s * 22.2), SW_H + 0.01)));
      bayLines(paintW, x, s * 19.5, 2.8, 5.4, [0, s]);
      concG.push(stripUV(boxAt(1.6, 0.12, 0.22, x, SW_H, s * 21.7)));
      decal(transparentText('⚡ EV', '#d8ffe9', 256, 128, 0.5), x, s * 18.4, 1.9, 0.95, s < 0 ? 0 : Math.PI);
    }
    // canopy (two styles so stations are recognisable)
    const styleB = idx % 2 === 0;
    const canopyH = styleB ? 5.6 : 5.0;
    for (const cx of [bx - 6.8, bx + 6.8]) for (const cz of [s * 16, s * 25.2]) steelG.push(stripUV(new THREE.CylinderGeometry(0.16, 0.18, canopyH, 12).translate(cx, SW_H + canopyH / 2, cz)));
    const roofG = new RoundedBoxGeometry(15.6, 0.5, 11, 2, 0.12);
    if (styleB) roofG.rotateX(s * 0.07);
    roofG.translate(bx, SW_H + canopyH + 0.2, s * 20.6);
    const canopy = new THREE.Mesh(roofG, mat.white); canopy.castShadow = true; canopy.receiveShadow = true; group.add(canopy); pick.push(canopy);
    // canopy underside LED panel + accent fascia
    const ledMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xe8f6ff, emissiveIntensity: 0.15, roughness: 0.3 });
    nightMats.push([ledMat, 0.15, 2.6]); disposables.push(ledMat);
    const led = new THREE.Mesh(new THREE.PlaneGeometry(13.5, 8.6).rotateX(Math.PI / 2), ledMat); led.position.set(bx, SW_H + canopyH - 0.07, s * 20.6); if (styleB) led.rotation.x = s * 0.07; group.add(led);
    const fasciaMat = new THREE.MeshStandardMaterial({ color: accent, emissive: accent, emissiveIntensity: 0.25, roughness: 0.35, metalness: 0.2 });
    nightMats.push([fasciaMat, 0.25, 1.8]); disposables.push(fasciaMat);
    const fascia = new THREE.Mesh(new THREE.BoxGeometry(15.7, 0.22, 0.08), fasciaMat); fascia.position.set(bx, SW_H + canopyH + 0.2 + (styleB ? -0.38 : 0), s * 15.08); group.add(fascia);
    const brand = textTexture([{ text: 'VOLTCITY  ⚡  ' + st.id, size: 54 }], { w: 1024, h: 96, bg: '#0b1622', fg: '#eafcff' });
    signFace(brand, bx, SW_H + canopyH + 0.2 + (styleB ? -0.38 : 0) + 0.02, s * 15.03, 7.5, 0.7, s < 0 ? 0 : Math.PI, 1.4);
    // kiosk (convenience store) and energy storage
    const kx0 = bx + 8.2, kx1 = bx + 14.4, kz0 = Math.min(s * 16.5, s * 28.5), kz1 = Math.max(s * 16.5, s * 28.5);
    graphG.push(stripUV(boxAt(kx1 - kx0, 0.35, kz1 - kz0, (kx0 + kx1) / 2, SW_H + 3.4, (kz0 + kz1) / 2)));
    glassG.push(stripUV(boxAt(kx1 - kx0 - 0.3, 3.35, kz1 - kz0 - 0.3, (kx0 + kx1) / 2, SW_H + 0.05, (kz0 + kz1) / 2)));
    whiteG.push(stripUV(boxAt(kx1 - kx0 - 0.5, 0.06, kz1 - kz0 - 0.5, (kx0 + kx1) / 2, SW_H + 0.01, (kz0 + kz1) / 2)));
    // interior shelves (visible through glass)
    for (let k = 0; k < 3; k++) vcol.push(colorize(stripUV(boxAt(0.5, 1.5, kz1 - kz0 - 3, kx0 + 1.4 + k * 1.7, SW_H, (kz0 + kz1) / 2)), [0xd6dde4, 0xc7e6d8, 0xe8d9c4][k]));
    buildingBoxes.push({ x0: kx0, x1: kx1, z0: kz0, z1: kz1, h: 3.9, kind: 'kiosk' });
    const kioskTex = textTexture([{ text: 'VoltMart', size: 70 }, { text: 'café · restroom · 24h', size: 34 }], { w: 512, h: 160, bg: '#101b27', fg: '#ffffff', accent: '#' + accent.getHexString() });
    signFace(kioskTex, kx0 - 0.02, SW_H + 3.55, (kz0 + kz1) / 2, 4.2, 1.3, -Math.PI / 2, 1.2);
    const essX0 = bx - 14.2, essX1 = bx - 9.6, essZ = s * 26.2;
    darkG.push(stripUV(new RoundedBoxGeometry(essX1 - essX0, 2.3, 1.6, 2, 0.08).translate((essX0 + essX1) / 2, SW_H + 1.15, essZ)));
    buildingBoxes.push({ x0: essX0, x1: essX1, z0: essZ - 0.8, z1: essZ + 0.8, h: 2.3, kind: 'ess' });
    const essTex = textTexture([{ text: 'BESS · 250 kWh', size: 44 }], { w: 512, h: 80, bg: '#1a2430', fg: '#cfe9ff' });
    signFace(essTex, (essX0 + essX1) / 2, SW_H + 1.6, essZ - s * 0.81, 3.6, 0.55, s < 0 ? 0 : Math.PI, 0.5);
    // greenery: planter on the left side, hedge along the frontage (between IN and OUT)
    hedgeG.push(stripUV(boxAt(16.4, 0.7, 0.9, bx, SW_H, s * 8.9)));
    for (const tz of [17.5, 21.5]) treePts.push([bx - 12.6, s * tz, 0.9]);
    // totem sign with the station name (text filled from Firebase name later)
    const totem = new THREE.Mesh(new RoundedBoxGeometry(1.5, 6, 0.5, 2, 0.08), mat.graphite); totem.position.set(bx, SW_H + 3.0, s * 9.0); totem.castShadow = true; group.add(totem); pick.push(totem);
    const totemMat = new THREE.MeshStandardMaterial({ roughness: 0.4, emissive: 0xffffff, emissiveIntensity: 0.06 });
    nightMats.push([totemMat, 0.06, 0.9]); disposables.push(totemMat);
    const totemFaces = [];
    for (const sideZ of [-1, 1]) {
      const f = new THREE.Mesh(new THREE.PlaneGeometry(1.32, 5.6), totemMat); f.position.set(bx, SW_H + 3.0, s * 9.0 + sideZ * 0.26); if (sideZ < 0) f.rotation.y = Math.PI; group.add(f); totemFaces.push(f); pick.push(f);
    }
    // entry / exit pole signs
    lampPts.push([bx - 14.4, s * 14, 0, true], [bx + 14.4, s * 14, Math.PI, true]);
    // night lights under canopy (High quality only)
    const pl = new THREE.PointLight(0xdff2ff, 0, 26, 1.6); pl.position.set(bx, SW_H + canopyH - 0.6, s * 20.6); group.add(pl); stationLights.push(pl);
    // two chargers
    const conns = [];
    for (const n of [0, 1]) {
      const cid = `CN${String((idx - 1) * 2 + n + 1).padStart(3, '0')}`;
      const slot = R.slots[cid];
      conns.push(cid);
      connectorObjs[cid] = buildCharger(cid, st.id, slot, s, group);
    }
    stationObjs[st.id] = { id: st.id, group, pick, center: new THREE.Vector3(bx, 0, s * 19), side: s, accent, connectors: conns, totemFaces, totemMat, lastName: null };
    pick.forEach(o => { o.userData.pick = { kind: 'station', id: st.id }; });
  }
  function buildCharger(cid, stationId, slot, s, group) {
    const [cx, cz] = slot.chargerPos;                       // charger faces the bay (local +z)
    const g = new THREE.Group(); g.position.set(cx, SW_H, cz); if (s > 0) g.rotation.y = Math.PI; group.add(g);
    g.updateMatrixWorld(true);
    const W = g.matrixWorld;
    const place = (geo) => stripUV(geo.applyMatrix4(W));
    // static parts → merged with the rest of the city (few draw calls)
    concG.push(place(new THREE.BoxGeometry(1.0, 0.16, 0.78).translate(0, 0.08, 0)));
    whiteG.push(place(new RoundedBoxGeometry(0.66, 1.78, 0.44, 3, 0.07).translate(0, 0.16 + 0.89, 0)));
    graphG.push(place(new RoundedBoxGeometry(0.7, 0.32, 0.48, 2, 0.06).translate(0, 0.16 + 1.78 - 0.1, 0)));
    graphG.push(place(new THREE.BoxGeometry(0.12, 0.2, 0.12).translate(0.36, 1.0, 0.05)));
    for (const bxo of [-0.75, 0.75]) yellowG.push(place(new THREE.CylinderGeometry(0.09, 0.09, 0.95, 12).translate(bxo, 0.48, 0.75)));
    // dynamic, status-coloured parts
    const statusMat = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0x3ddc84, emissiveIntensity: 1.2, roughness: 0.3 });
    const screenMat = new THREE.MeshStandardMaterial({ color: 0x0a1118, emissive: 0x3ddc84, emissiveIntensity: 0.55, roughness: 0.15 });
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.28), screenMat); screen.position.set(0, 1.42, 0.226); g.add(screen);
    const statusG = mergeGeometries([
      new THREE.BoxGeometry(0.05, 1.15, 0.02).translate(-0.27, 0.95, 0.225), new THREE.BoxGeometry(0.05, 1.15, 0.02).translate(0.27, 0.95, 0.225),
      new THREE.CylinderGeometry(0.16, 0.16, 0.08, 20).translate(0, 0.16 + 1.78 + 0.1, 0),
    ].map(x => { x.deleteAttribute('uv'); return x.toNonIndexed(); }), false);
    const status = new THREE.Mesh(statusG, statusMat); g.add(status);
    // bay status glow (ground)
    const glowMat = new THREE.MeshBasicMaterial({ map: T.glow, color: 0x3ddc84, transparent: true, opacity: 0.32, depthWrite: false, blending: THREE.AdditiveBlending });
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 6.6).rotateX(-Math.PI / 2), glowMat); glow.position.set(slot.pos[0], SW_H + 0.03, slot.pos[1]); group.add(glow);
    // cable (rebuilt when plugged)
    const cableMat = new THREE.MeshStandardMaterial({ color: 0x15191d, roughness: 0.6, emissive: 0x2ff3ff, emissiveMap: T.flow.clone(), emissiveIntensity: 0 });
    cableMat.emissiveMap.wrapS = THREE.RepeatWrapping; cableMat.emissiveMap.repeat.set(4, 1); cableMat.emissiveMap.needsUpdate = true;
    const cable = new THREE.Mesh(new THREE.BufferGeometry(), cableMat); cable.castShadow = true; group.add(cable);
    // invisible pick proxy around the whole charger (raycast works, nothing is drawn)
    const proxy = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.4, 0.9).translate(0, 1.2, 0.1), pickProxyMat); g.add(proxy);
    disposables.push(statusMat, screenMat, glowMat, cableMat);
    const pick = [proxy, screen, status];
    pick.forEach(o => { o.userData.pick = { kind: 'connector', id: cid }; });
    const worldOf = (lx, ly, lz) => g.localToWorld(new THREE.Vector3(lx, ly, lz));
    const obj = {
      id: cid, stationId, group: g, pick, statusMat, screenMat, glowMat, cableMat, cable, slot,
      vis: 'nodata', plugged: false,
      setVis(vis) { this.vis = vis; const c = STATUS_VIS[vis].color; statusMat.emissive.setHex(c); screenMat.emissive.setHex(c); glowMat.color.setHex(c); glowMat.opacity = vis === 'nodata' ? 0.08 : 0.32; },
      setPlug(target) {                     // target: world Vector3 of the car's charge port, or null (holstered)
        const key = target ? target.toArray().map(v => v.toFixed(2)).join(',') : 'h';
        if (key === this.plugKey) return; this.plugKey = key; this.plugged = !!target;
        const a = worldOf(0.36, 1.05, 0.12);
        let pts;
        if (target) { const mid = a.clone().lerp(target, 0.5); mid.y = Math.min(a.y, target.y) - 0.35; pts = [a, worldOf(0.45, 0.7, 0.35), mid, target]; }
        else pts = [a, worldOf(0.42, 0.55, 0.32), worldOf(0.2, 0.42, 0.3), worldOf(0.05, 0.75, 0.25), worldOf(0.36, 0.95, 0.12)];
        const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 32, 0.035, 6, false);
        this.cable.geometry.dispose(); this.cable.geometry = geo;
      },
    };
    obj.setPlug(null); obj.setVis('nodata');
    return obj;
  }
  onProgress(0.5);

  // ------------------------------------------------ EV HUB (home bays + queue bays + solar carport)
  {
    const l = R.lots.HUB, b = l.bounds;
    root.add(Object.assign(new THREE.Mesh(quad(b.x0, b.z0 + 0.05, b.x1, b.z1, SW_H + 0.006), mat.lot), { receiveShadow: true }));
    for (let i = 0; i < R.HUB_BAYS; i++) {
      const h = R.slots[`HOME${i + 1}`], q = R.slots[`QUEUE${i + 1}`];
      bayLines(paintW, h.pos[0], h.pos[1], 3.0, 5.4, [0, 1]);
      bayLines(paintY, q.pos[0], q.pos[1], 3.0, 5.4, [0, 1]);
      decal(transparentText(`P${i + 1}`, '#f2f2ee'), h.pos[0], h.pos[1] - 2.0, 1.6, 0.8, Math.PI);
      decal(transparentText(`Q${i + 1}`, '#f2c230'), q.pos[0], q.pos[1] - 2.0, 1.6, 0.8, Math.PI);
    }
    decal(textTexture([{ text: 'QUEUE · คิวรอชาร์จ', size: 52, color: '#f2c230' }], { w: 768, h: 96, bg: 'rgba(0,0,0,0)' }), -74, 36.4, 11, 1.4, Math.PI);
    decal(transparentText('IN ↑', '#f2f2ee'), -88, 10.6, 2.4, 1.2, Math.PI);
    decal(transparentText('OUT ↑', '#f2f2ee'), -60.5, 10.6, 2.4, 1.2, 0);
    // solar carport over the queue bays
    for (const x of [-86.8, -77.2, -67.6, -62.4]) steelG.push(stripUV(new THREE.CylinderGeometry(0.14, 0.16, 3.9, 10).translate(x, SW_H + 1.95, 45.4)));
    const panel = new THREE.Mesh(new THREE.BoxGeometry(27.5, 0.14, 8.2).rotateX(-0.12).translate(-74.6, SW_H + 4.05, 41.4), mat.solar); panel.castShadow = true; root.add(panel);
    const grid = [];
    for (let k = 0; k <= 10; k++) grid.push(stripUV(new THREE.BoxGeometry(0.04, 0.02, 8.2).rotateX(-0.12).translate(-88.3 + k * 2.74, SW_H + 4.13, 41.4)));
    root.add(mergeTo(grid, mat.steel, { shadow: false }));
    buildingBoxes.push({ x0: -88.4, x1: -60.8, z0: 37.3, z1: 45.6, h: 4.4, kind: 'carport', overhead: true });
    const hubSign = textTexture([{ text: 'VOLTCITY EV HUB', size: 62 }, { text: 'Fleet parking · Charging queue', size: 34 }], { w: 768, h: 192, bg: '#0b1622', fg: '#eafcff', accent: '#46d9e8' });
    const pole = new THREE.Mesh(new RoundedBoxGeometry(5.2, 1.6, 0.35, 2, 0.06), mat.graphite); pole.position.set(-74.2, SW_H + 2.9, 9.4); root.add(pole);
    steelG.push(stripUV(new THREE.CylinderGeometry(0.1, 0.1, 2.2, 8).translate(-76.2, SW_H + 1.1, 9.4)), stripUV(new THREE.CylinderGeometry(0.1, 0.1, 2.2, 8).translate(-72.2, SW_H + 1.1, 9.4)));
    signFace(hubSign, -74.2, SW_H + 2.9, 9.22, 5, 1.25, Math.PI, 1.1);
    hedgeG.push(stripUV(boxAt(24, 0.7, 0.9, -74.2, SW_H, 8.9)));
    for (let x = -90; x <= -59; x += 4.4) treePts.push([x, 50.4, 0.85 + R2() * 0.3]);
    for (let z = 26; z <= 31; z += 5) treePts.push([-91, z, 0.8]);
    lampPts.push([-90.6, 24, 0, true], [-58.6, 24, Math.PI, true]);
  }
  // ------------------------------------------------ PARK (block x 50..100, z 0..60)
  {
    const cx = 75, cz = 30;
    root.add(Object.assign(new THREE.Mesh(quad(58, 8, 92, 52, SW_H + 0.004, 1 / 10), mat.grass), { receiveShadow: true }));
    const ring = new THREE.Mesh(new THREE.RingGeometry(11.5, 13.5, 64).rotateX(-Math.PI / 2), mat.pavers); ring.position.set(cx, SW_H + 0.01, cz); ring.receiveShadow = true; root.add(ring);
    for (const [x0, z0, x1, z1] of [[74, 8, 76, 16.6], [74, 43.4, 76, 52], [58, 29, 61.6, 31], [88.4, 29, 92, 31]]) root.add(Object.assign(new THREE.Mesh(quad(x0, z0, x1, z1, SW_H + 0.01, 1 / 4), mat.pavers), { receiveShadow: true }));
    const pond = new THREE.Mesh(new THREE.CircleGeometry(8.5, 48).rotateX(-Math.PI / 2), mat.water); pond.scale.set(1, 1, 0.75); pond.position.set(cx, SW_H + 0.02, cz); root.add(pond);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(8.6, 0.18, 8, 64).rotateX(Math.PI / 2), mat.concrete); rim.scale.set(1, 0.75, 1); rim.position.set(cx, SW_H + 0.06, cz); root.add(rim);
    // sala (Thai pavilion)
    for (const [dx, dz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) whiteG.push(stripUV(new THREE.CylinderGeometry(0.14, 0.14, 2.8, 10).translate(cx + 13.6 + dx, SW_H + 1.4, cz - 13 + dz)));
    const salaRoof = new THREE.Mesh(new THREE.ConeGeometry(4.2, 2.6, 4).rotateY(Math.PI / 4).translate(cx + 13.6, SW_H + 4.1, cz - 13), new THREE.MeshStandardMaterial({ color: 0x8b3a2b, roughness: 0.7 }));
    salaRoof.castShadow = true; root.add(salaRoof); disposables.push(salaRoof.material);
    buildingBoxes.push({ x0: cx + 11, x1: cx + 16.2, z0: cz - 15.6, z1: cz - 10.4, h: 5.4, kind: 'sala' });
    for (const [x, z, r] of [[cx - 14.5, cz, 0], [cx, cz + 15.2, Math.PI / 2], [cx, cz - 15.2, Math.PI / 2]]) vcol.push(colorize(stripUV(boxAt(2.2, 0.45, 0.6, x, SW_H, z, r)), 0x8a6a4a));
    for (let k = 0; k < 34; k++) {
      const a = R2() * Math.PI * 2, rr = 15.5 + R2() * 4.5;
      const x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr;
      if (x > 59.5 && x < 90.5 && z > 9.5 && z < 50.5 && !(Math.abs(x - 75) < 2.5) && !(Math.abs(z - 30) < 2.5)) treePts.push([x, z, 0.9 + R2() * 0.5]);
    }
    const parkSign = textTexture([{ text: 'สวนสาธารณะโวลต์ซิตี้', size: 46 }, { text: 'VoltCity Park', size: 34 }], { w: 512, h: 160, bg: '#173b2a', fg: '#effff5' });
    signFace(parkSign, 75, SW_H + 1.0, 8.6, 3.2, 1.0, Math.PI, 0.6);
    concG.push(stripUV(boxAt(3.6, 0.4, 0.5, 75, SW_H, 8.9)));
  }
  onProgress(0.6);

  // ------------------------------------------------ BUILDINGS
  const bSides = { glass: [], office: [], residential: [], shop: [], civic: [] };
  const bRoof = [], rooftop = [], awnings = [];
  const FAC = { glass: T.glass, office: T.office, residential: T.residential, shop: T.shop, civic: T.civic };
  const shopColors = [0xf3e6c8, 0xe7f0f6, 0xf6d9cf, 0xdcefe2, 0xf4efe0, 0xe9e2f4];
  function addBuilding(x0, z0, x1, z1, h, type, frontDir) {
    const f = FAC[type], ou = Math.floor(R2() * 8) / 8, ov = Math.floor(R2() * 8) / 8;
    const sideG = facades(x0, z0, x1, z1, SW_H, SW_H + h, f.tileW, f.tileH, ou, ov);
    if (type === 'shop') colorize(sideG, shopColors[Math.floor(R2() * shopColors.length)]);
    bSides[type].push(sideG);
    // parapet + roof
    bRoof.push(quad(x0, z0, x1, z1, SW_H + h, 1 / 8));
    const pt = 0.35, ph = 0.9;
    for (const [a, b2, c, d] of [[x0, z0, x1, z0 + pt], [x0, z1 - pt, x1, z1], [x0, z0, x0 + pt, z1], [x1 - pt, z0, x1, z1]]) rooftop.push(colorize(stripUV(boxAt(c - a, ph, d - b2, (a + c) / 2, SW_H + h, (b2 + d) / 2)), 0x9d9a93));
    // rooftop equipment
    const w = x1 - x0, d = z1 - z0;
    const units = Math.max(1, Math.floor(w * d / 140));
    for (let k = 0; k < units; k++) {
      const ux = x0 + 2 + R2() * (w - 4), uz = z0 + 2 + R2() * (d - 4);
      if (R2() < 0.3) rooftop.push(colorize(stripUV(new THREE.CylinderGeometry(1.0, 1.0, 1.8, 12).translate(ux, SW_H + h + 0.9, uz)), 0xb8bec4));
      else rooftop.push(colorize(stripUV(boxAt(1.4 + R2() * 1.8, 0.9 + R2() * 0.9, 1.2 + R2() * 1.4, ux, SW_H + h, uz)), 0xc9ccce));
    }
    if (h > 40 && R2() < 0.5) rooftop.push(colorize(stripUV(boxAt(Math.min(8, w - 3), 3.2, Math.min(7, d - 3), (x0 + x1) / 2, SW_H + h, (z0 + z1) / 2)), 0x7d8790));
    // ground-floor awnings for shops / some offices (facing the road)
    if (type === 'shop' || (type !== 'glass' && R2() < 0.4)) {
      const col = [0x2f6f8f, 0xa33b3b, 0x3b7a4f, 0xc9822c, 0x4a4f8c][Math.floor(R2() * 5)];
      const [fx, fz] = frontDir;
      if (fz) { const z = fz > 0 ? z1 : z0; awnings.push(colorize(stripUV(boxAt(w - 0.6, 0.12, 1.6, (x0 + x1) / 2, SW_H + 3.1, z + fz * 0.8)), col)); }
      else { const x = fx > 0 ? x1 : x0; awnings.push(colorize(stripUV(boxAt(1.6, 0.12, d - 0.6, x + fx * 0.8, SW_H + 3.1, (z0 + z1) / 2)), col)); }
    }
    buildingBoxes.push({ x0, x1, z0, z1, h: h + 1, kind: type });
  }
  function fillRow(x0, x1, z0, z1, frontDir, dist, rowKind = 'mixed') {
    let x = x0;
    while (x < x1 - 7) {
      let w = 13 + R2() * 12; if (x + w > x1 - 7) w = x1 - x; w = Math.min(w, x1 - x);
      if (w < 7) break;
      const r = R2();
      if (r < 0.08) { for (let k = 0; k < 2; k++) treePts.push([x + w * (0.3 + 0.4 * k), (z0 + z1) / 2 + (R2() - 0.5) * 4, 0.9 + R2() * 0.4]); x += w + 2; continue; }
      const core = Math.max(0, 1 - dist / 230), zc = (z0 + z1) / 2;
      // skyline zoning: towers in the north (behind the charging stations), mid-rise in the middle, low-rise in the south
      const zone = zc < -62 ? 'tall' : zc > 25 ? 'low' : 'mid';
      let type, h;
      if (rowKind === 'low') { type = 'shop'; h = 7 + R2() * 7; }
      else if (zone === 'tall') {
        if (r < 0.55) { type = 'glass'; h = 45 + core * 50 + R2() * 35; } else if (r < 0.8) { type = 'office'; h = 24 + R2() * 26; } else { type = 'residential'; h = 28 + R2() * 26; }
      } else if (zone === 'mid') {
        if (r < 0.16) { type = 'glass'; h = 24 + R2() * 16; } else if (r < 0.45) { type = 'office'; h = 14 + R2() * 14; } else if (r < 0.7) { type = 'residential'; h = 15 + R2() * 14; } else { type = 'shop'; h = 8 + R2() * 6; }
      } else {
        if (r < 0.12) { type = 'office'; h = 12 + R2() * 7; } else if (r < 0.42) { type = 'residential'; h = 10 + R2() * 10; } else { type = 'shop'; h = 7 + R2() * 6; }
      }
      const inset = 0.6 + R2() * 1.2;
      const dz = z1 - z0, depth = Math.min(dz, type === 'shop' ? 14 + R2() * 5 : dz);
      let bz0 = z0, bz1 = z1;
      if (frontDir[1] < 0) { bz1 = z0 + depth; } else if (frontDir[1] > 0) { bz0 = z1 - depth; }
      addBuilding(x + inset, bz0 + inset * (frontDir[1] < 0 ? 1 : 0.5), x + w - inset, bz1 - inset * (frontDir[1] > 0 ? 1 : 0.5), h, type, frontDir);
      x += w + 1.5 + R2() * 2.5;
    }
  }
  function fillBlock(b) {
    const x0 = b.ix0, x1 = b.ix1, z0 = b.iz0, z1 = b.iz1, D = z1 - z0;
    const dist = Math.hypot((x0 + x1) / 2, (z0 + z1) / 2);
    const isCoreBlock = (cx, cz) => cx > -100 && cx < 100 && cz > -60 && cz < 60;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    if (isCoreBlock(cx, cz)) {
      // core blocks: only the strip behind the station lot is built
      const st = R.STATIONS.find(s => Math.abs(s.x - cx) < 1 && Math.sign(cz) === s.side);
      if (!st) return;
      if (st.side < 0) fillRow(x0, x1, z0, -32.5, [0, -1], dist, 'mixed');
      else fillRow(x0, x1, 32.5, z1, [0, 1], dist, 'mixed');
      return;
    }
    if (special(b)) return;
    if (D >= 46) {
      const rowD = Math.min(24, D / 2 - 3);
      const nearRoadLow = z0 < -100 || z1 > 100;
      fillRow(x0, x1, z0, z0 + rowD, [0, -1], dist, nearRoadLow && R2() < 0.4 ? 'low' : 'mixed');
      fillRow(x0, x1, z1 - rowD, z1, [0, 1], dist, 'mixed');
      // courtyard trees
      for (let x = x0 + 6; x < x1 - 6; x += 9) treePts.push([x + R2() * 3, (z0 + z1) / 2 + (R2() - 0.5) * 3, 0.8 + R2() * 0.4]);
    } else fillRow(x0, x1, z0, z1, [0, cz < 0 ? 1 : -1], dist);
  }
  // special public buildings
  function special(b) {
    const cx = (b.ix0 + b.ix1) / 2, cz = (b.iz0 + b.iz1) / 2;
    if (Math.abs(cx - 25) < 1 && cz < -60) {           // Grid Control Center + substation (north of ST003)
      addBuilding(b.ix0 + 2, b.iz1 - 26, b.ix0 + 30, b.iz1 - 2, 16, 'civic', [0, 1]);
      const ccTex = textTexture([{ text: 'VOLTCITY GRID CONTROL', size: 54 }, { text: 'ศูนย์ควบคุมพลังงานเมือง', size: 36 }], { w: 1024, h: 192, bg: '#0b1622', fg: '#eafcff', accent: '#46d9e8' });
      signFace(ccTex, b.ix0 + 16, SW_H + 13.2, b.iz1 - 1.95, 18, 3.4, 0, 1.0);
      // substation yard
      const yx0 = b.ix0 + 2, yx1 = b.ix1 - 2, yz0 = b.iz0 + 2, yz1 = b.iz1 - 32;
      root.add(Object.assign(new THREE.Mesh(quad(yx0, yz0, yx1, yz1, SW_H + 0.006, 1 / 4), mat.concrete), { receiveShadow: true }));
      for (let k = 0; k < 3; k++) for (let m = 0; m < 2; m++) {
        const tx = yx0 + 6 + k * 9, tz = yz0 + 7 + m * 12;
        darkG.push(stripUV(boxAt(4, 3.2, 3, tx, SW_H, tz)));
        for (let q = -1; q <= 1; q++) whiteG.push(stripUV(new THREE.CylinderGeometry(0.12, 0.16, 1.6, 8).translate(tx + q * 1.1, SW_H + 4.0, tz)));
        buildingBoxes.push({ x0: tx - 2, x1: tx + 2, z0: tz - 1.5, z1: tz + 1.5, h: 4.8, kind: 'transformer' });
      }
      for (let x = yx0; x < yx1; x += 3) steelG.push(stripUV(new THREE.CylinderGeometry(0.05, 0.05, 2.4, 6).translate(x, SW_H + 1.2, yz1)), stripUV(new THREE.CylinderGeometry(0.05, 0.05, 2.4, 6).translate(x, SW_H + 1.2, yz0)));
      steelG.push(stripUV(boxAt(yx1 - yx0, 0.06, 0.06, (yx0 + yx1) / 2, SW_H + 2.3, yz1)), stripUV(boxAt(yx1 - yx0, 0.06, 0.06, (yx0 + yx1) / 2, SW_H + 2.3, yz0)));
      return true;
    }
    if (Math.abs(cx + 25) < 1 && cz > 60) {            // City Hall / library south of ST005
      addBuilding(b.ix0 + 4, b.iz0 + 3, b.ix1 - 4, b.iz0 + 27, 14, 'civic', [0, -1]);
      for (let x = b.ix0 + 6; x < b.ix1 - 5; x += 3.4) whiteG.push(stripUV(new THREE.CylinderGeometry(0.35, 0.4, 9, 14).translate(x, SW_H + 4.5, b.iz0 + 2.3)));
      whiteG.push(stripUV(boxAt(b.ix1 - b.ix0 - 8, 3.0, 3.4, (b.ix0 + b.ix1) / 2, SW_H + 9, b.iz0 + 2.3)));
      const hallTex = textTexture([{ text: 'ศาลาว่าการเมืองโวลต์ซิตี้', size: 46 }, { text: 'VOLTCITY CITY HALL', size: 36 }], { w: 1024, h: 192, bg: '#e6dccb', fg: '#3d2f22' });
      signFace(hallTex, (b.ix0 + b.ix1) / 2, SW_H + 10.5, b.iz0 + 0.55, 14, 2.4, Math.PI, 0.4);
      fillRow(b.ix0, b.ix1, b.iz1 - 22, b.iz1, [0, 1], 150, 'mixed');
      for (let x = b.ix0 + 4; x < b.ix1 - 4; x += 7) treePts.push([x, b.iz0 + 33, 1]);
      return true;
    }
    return false;
  }
  for (const b of blocks) fillBlock(b);
  for (const [k, list] of Object.entries(bSides)) { const m = mergeTo(list, fm[k], { name: 'buildings-' + k }); if (m) root.add(m); }
  root.add(mergeTo(bRoof, mat.roof, { shadow: false, name: 'roofs' }));
  root.add(mergeTo(rooftop, mat.rooftop, { name: 'rooftops' }));
  if (awnings.length) root.add(mergeTo(awnings, mat.vcolor, { name: 'awnings' }));
  onProgress(0.75);

  // ------------------------------------------------ street furniture: trees, lamps, signs
  const isFreeSpot = (x, z, r = 1.2) => !buildingBoxes.some(b => x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r)
    && !Object.values(R.lots).some(l => x > l.bounds.x0 - 0.5 && x < l.bounds.x1 + 0.5 && z > l.bounds.z0 - 0.5 && z < l.bounds.z1 + 0.5);
  const nearGate = (x, z) => Object.values(R.lots).some(l => [l.entryRoad[0], l.exitRoad[0]].some(g => Math.abs(x - g) < 4.5 && Math.sign(z) === l.side && Math.abs(z) < 9));
  for (const z of R.ROAD_Z) for (const sgn of [-1, 1]) for (let x = -CITY_X + 6; x < CITY_X - 4; x += 14) {
    const zz = z + sgn * 7.0;
    if (nearIntersectionX(x, 11) || nearGate(x, zz)) continue;
    if (isFreeSpot(x, zz, 0.6)) treePts.push([x, zz, 0.75 + R2() * 0.25]);
    const lx = x + 7; if (!nearIntersectionX(lx, 10) && !nearGate(lx, zz) && ((lx / 7) | 0) % 2 === 0) lampPts.push([lx, z + sgn * 6.3, sgn > 0 ? Math.PI / 2 : -Math.PI / 2, false]);
  }
  for (const x of R.ROAD_X) for (const sgn of [-1, 1]) for (let z = -CITY_Z + 6; z < CITY_Z - 4; z += 14) {
    const xx = x + sgn * 7.0;
    if (nearIntersectionZ(z, 11)) continue;
    if (isFreeSpot(xx, z, 0.6)) treePts.push([xx, z, 0.75 + R2() * 0.25]);
    const lz = z + 7; if (!nearIntersectionZ(lz, 10) && ((lz / 7) | 0) % 2 === 0) lampPts.push([x + sgn * 6.3, lz, sgn > 0 ? Math.PI : 0, false]);
  }
  // trees
  const trees = (() => {
    const trunkG = new THREE.CylinderGeometry(0.14, 0.22, 3.2, 7).translate(0, 1.6, 0);
    const crownG = new THREE.IcosahedronGeometry(1.0, 2);
    { const p = crownG.attributes.position, rr = rng(7); for (let i = 0; i < p.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(p, i); const k = 0.82 + rr() * 0.32; p.setXYZ(i, v.x * k, v.y * k * 0.88, v.z * k); } crownG.computeVertexNormals(); }
    const trunkM = new THREE.MeshStandardMaterial({ color: 0x5b4636, roughness: 0.95 });
    const crownM = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: false });
    disposables.push(trunkM, crownM, trunkG, crownG);
    const tm = [], cm = [], cc = [];
    for (const [x, z, s] of treePts) {
      const rot = R2() * 6.28;
      tm.push(M4(x, SW_H, z, rot, s, s, s));
      const c = new THREE.Color().setHSL(0.27 + R2() * 0.08, 0.42 + R2() * 0.2, 0.25 + R2() * 0.1);
      cm.push(M4(x, SW_H + 3.6 * s, z, rot, 2.5 * s, 2.3 * s, 2.5 * s)); cc.push(c);
      cm.push(M4(x + 0.7 * s, SW_H + 4.6 * s, z - 0.4 * s, rot, 1.8 * s, 1.7 * s, 1.8 * s)); cc.push(c.clone().offsetHSL(0, 0, 0.04));
    }
    const t = instanced(trunkG, trunkM, tm), c = instanced(crownG, crownM, cm, cc);
    root.add(t, c);
    return { trunk: t, crown: c, total: tm.length };
  })();
  // street lamps + night light pools
  const lamps = (() => {
    const poleG = new THREE.CylinderGeometry(0.07, 0.11, 8, 8).translate(0, 4, 0);
    const armG = new THREE.BoxGeometry(2.2, 0.09, 0.09).translate(1.1, 7.9, 0);
    const headG = new THREE.BoxGeometry(0.7, 0.14, 0.32).translate(2.1, 7.82, 0);
    const headM = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffe2b0, emissiveIntensity: 0.05, roughness: 0.3 });
    nightMats.push([headM, 0.05, 4.0]); disposables.push(headM, poleG, armG, headG);
    const ms = [], pools = [];
    for (const [x, z, yaw] of lampPts) { ms.push(M4(x, SW_H, z, yaw)); const hx = x + Math.cos(-yaw) * 2.1, hz = z + Math.sin(-yaw) * 2.1; pools.push(M4(hx, 0.03, hz, 0, 11, 1, 11)); }
    const p = instanced(poleG, mat.darkSteel, ms), a = instanced(armG, mat.darkSteel, ms), h = instanced(headG, headM, ms);
    h.castShadow = false; root.add(p, a, h);
    const poolM = new THREE.MeshBasicMaterial({ map: T.glow, color: 0xffc98a, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending });
    const pool = instanced(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), poolM, pools); pool.castShadow = false; pool.receiveShadow = false; pool.visible = false; root.add(pool); nightOnly.push(pool);
    disposables.push(poolM);
    return { count: ms.length };
  })();
  // all-way STOP signs (keep-left traffic: sign on the left kerb of each approach) + street-name signs
  {
    const stopTex = textTexture([{ text: 'หยุด', size: 64 }, { text: 'STOP', size: 50 }], { w: 256, h: 256, bg: '#c8102e', fg: '#ffffff', border: '#ffffff' });
    const faceG = new THREE.CircleGeometry(0.42, 8); faceG.rotateZ(Math.PI / 8);
    const faceM = new THREE.MeshStandardMaterial({ map: stopTex, roughness: 0.4, side: THREE.DoubleSide });
    const poleG = new THREE.CylinderGeometry(0.04, 0.04, 2.6, 6).translate(0, 1.3, 0);
    const fms = [], pms = [];
    for (const [x, z] of intersections) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const dir = [-dx, -dz], left = [dir[1], -dir[0]];
      const px = x + dx * 9.2 + left[0] * 6.1, pz = z + dz * 9.2 + left[1] * 6.1;
      const yaw = Math.atan2(dx, dz);        // face the approaching driver
      pms.push(M4(px, SW_H, pz)); fms.push(M4(px, SW_H + 2.45, pz, yaw));
    }
    root.add(instanced(poleG, mat.steel, pms), instanced(faceG, faceM, fms));
    disposables.push(faceM, faceG, poleG, stopTex);
    const nameTex = {};
    const nt = (name) => nameTex[name] || (nameTex[name] = textTexture([{ text: name, size: 64 }], { w: 512, h: 96, bg: '#14613c', fg: '#ffffff', border: '#ffffff' }));
    for (const [x, z] of intersections) {
      const px = x + 6.6, pz = z + 6.6;
      steelG.push(stripUV(new THREE.CylinderGeometry(0.05, 0.05, 3.6, 6).translate(px, SW_H + 1.8, pz)));
      signFace(nt(ROAD_NAMES.z[String(z)]), px - 0.95, SW_H + 3.45, pz, 1.8, 0.34, 0, 0.5).material.side = THREE.DoubleSide;
      signFace(nt(ROAD_NAMES.x[String(x)]), px, SW_H + 3.1, pz - 0.95, 1.8, 0.34, Math.PI / 2, 0.5).material.side = THREE.DoubleSide;
    }
    // EV guidance signs on Volt Avenue before each station / the hub
    const evTex = {};
    for (const st of [...R.STATIONS.map(s => ({ id: s.id, x: s.x, side: s.side })), { id: 'HUB', x: -75, side: 1 }]) {
      const t = evTex[st.id] = textTexture([{ text: st.id === 'HUB' ? '⚡ EV HUB · คิวชาร์จ' : `⚡ EV CHARGING ${st.id}` , size: 46 }, { text: st.id === 'HUB' ? 'fleet parking' : 'สถานีชาร์จรถยนต์ไฟฟ้า', size: 30 }], { w: 512, h: 160, bg: '#1556b8', fg: '#ffffff', border: '#ffffff' });
      const px = (st.id === 'HUB' ? -94 : st.x - 17.5), pz = st.side * 6.4;
      steelG.push(stripUV(new THREE.CylinderGeometry(0.05, 0.05, 2.9, 6).translate(px, SW_H + 1.45, pz)));
      signFace(t, px, SW_H + 2.7, pz, 1.9, 0.6, Math.PI / 2, 0.8).material.side = THREE.DoubleSide;
    }
  }
  // flush the accumulated static geometry
  root.add(mergeTo(paintW, mat.paint, { shadow: false }), mergeTo(evFill, mat.evPaint, { shadow: false }));
  if (paintY.length) root.add(mergeTo(paintY, mat.paintYellow, { shadow: false }));
  for (const [list, m] of [[steelG, mat.steel], [darkG, mat.darkSteel], [whiteG, mat.white], [hedgeG, mat.hedge], [concG, mat.concrete], [graphG, mat.graphite], [glassG, mat.glassShop], [yellowG, mat.yellow]]) if (list.length) root.add(mergeTo(list, m));
  if (vcol.length) root.add(mergeTo(vcol, mat.vcolor));
  onProgress(0.9);

  // ------------------------------------------------ height field for cars and cameras
  function heightAt(x, z) {
    for (const rz of R.ROAD_Z) if (Math.abs(z - rz) <= 5 && Math.abs(x) <= ROAD_VIS_X) return 0;
    for (const rx of R.ROAD_X) if (Math.abs(x - rx) <= 5 && Math.abs(z) <= ROAD_VIS_Z) return 0;
    if (Math.abs(x) > CITY_X || Math.abs(z) > CITY_Z) return 0;
    // driveways ramp
    for (const l of Object.values(R.lots)) for (const g of [l.entryRoad[0], l.exitRoad[0]]) {
      if (Math.abs(x - g) < 2.8 && Math.sign(z) === l.side && Math.abs(z) >= 5 && Math.abs(z) <= 8) return SW_H * (Math.abs(z) - 5) / 3;
    }
    return SW_H;
  }

  // ------------------------------------------------ day / night, quality, animation
  const state = { night: false, quality: 'medium', stationLightsEnabled: false };
  function setNight(on) {
    state.night = !!on;
    const n = state.night;
    skyMat.uniforms.top.value.setHex(n ? 0x050b18 : 0x5d9bd6);
    skyMat.uniforms.horizon.value.setHex(n ? 0x1a2740 : 0xd8e7f2);
    skyMat.uniforms.bottom.value.setHex(n ? 0x0a0f18 : 0xb7c6c9);
    scene.fog.color.setHex(n ? 0x0f1a2c : 0xcfdde8);
    scene.fog.near = n ? 160 : 260; scene.fog.far = n ? 700 : 900;
    hemi.color.setHex(n ? 0x2b3e66 : 0xdcecff); hemi.groundColor.setHex(n ? 0x0b0f16 : 0x6b6a55); hemi.intensity = n ? 0.55 : 1.1;
    sun.color.setHex(n ? 0x9fb7ff : 0xfff1dc); sun.intensity = n ? 0.32 : 2.9;
    sun.position.set(n ? -120 : 140, n ? 160 : 210, n ? 60 : 95);
    scene.environmentIntensity = n ? 0.22 : 0.85;
    for (const [m, d, ni] of nightMats) m.emissiveIntensity = n ? ni : d;
    nightOnly.forEach(o => { o.visible = n; });
    stationLights.forEach(l => { l.intensity = (n && state.stationLightsEnabled) ? 55 : 0; });
    renderer.toneMappingExposure = n ? 1.05 : 1.0;
  }
  function setQuality(q) {
    state.quality = q;
    const cfg = QUALITY[q] || QUALITY.medium;
    renderer.shadowMap.enabled = cfg.shadows;
    sun.castShadow = cfg.shadows;
    if (cfg.shadows && sun.shadow.mapSize.x !== cfg.shadowMap) { sun.shadow.mapSize.set(cfg.shadowMap, cfg.shadowMap); sun.shadow.map?.dispose(); sun.shadow.map = null; }
    const nT = Math.round(trees.total * cfg.trees);
    trees.trunk.count = nT; trees.crown.count = nT * 2;
    state.stationLightsEnabled = cfg.stationLights;
    root.traverse(o => { if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach(m => { m.needsUpdate = true; }); } });
    setNight(state.night);
  }
  let t = 0;
  function update(dt) {
    t += dt;
    for (const c of Object.values(connectorObjs)) {
      if (c.vis === 'charging') {
        const p = 0.9 + Math.sin(t * 4.2) * 0.6;
        c.statusMat.emissiveIntensity = 1.2 + p; c.screenMat.emissiveIntensity = 0.6 + p * 0.3; c.glowMat.opacity = 0.28 + 0.16 * Math.sin(t * 4.2);
        if (c.plugged) { c.cableMat.emissiveIntensity = 1.4; c.cableMat.emissiveMap.offset.x = -t * 1.6; } else c.cableMat.emissiveIntensity = 0;
      } else if (c.vis === 'finishing' || c.vis === 'faulted') {
        const blink = (Math.sin(t * (c.vis === 'faulted' ? 6 : 2.5)) > 0) ? 1.8 : 0.4;
        c.statusMat.emissiveIntensity = blink; c.cableMat.emissiveIntensity = 0;
      } else { c.statusMat.emissiveIntensity = c.vis === 'nodata' ? 0.15 : 1.2; c.screenMat.emissiveIntensity = c.vis === 'nodata' ? 0.1 : 0.55; c.cableMat.emissiveIntensity = 0; }
    }
    if (mat.water.normalMap) { mat.water.normalMap.offset.x = t * 0.01; mat.water.normalMap.offset.y = t * 0.006; }
  }
  function setStationName(id, name) {
    const so = stationObjs[id]; if (!so || so.lastName === name) return; so.lastName = name;
    const c = document.createElement('canvas'); c.width = 256; c.height = 1024; const ctx = c.getContext('2d');
    ctx.fillStyle = '#0d1722'; ctx.fillRect(0, 0, 256, 1024);
    ctx.fillStyle = '#' + so.accent.getHexString(); ctx.fillRect(0, 0, 256, 18); ctx.fillRect(0, 1006, 256, 18);
    ctx.textAlign = 'center'; ctx.fillStyle = '#' + so.accent.getHexString(); ctx.font = '800 40px Manrope, sans-serif'; ctx.fillText('⚡', 128, 120);
    ctx.fillStyle = '#ffffff'; ctx.font = '800 34px Manrope, sans-serif'; ctx.fillText('VOLTCITY', 128, 200);
    ctx.font = '800 76px Manrope, sans-serif'; ctx.fillText(id, 128, 330, 236);
    ctx.font = '600 28px "IBM Plex Sans Thai", Manrope, sans-serif'; ctx.fillStyle = '#cfe0ef';
    const words = String(name || 'ไม่มีข้อมูลชื่อ').split(' '); let line = '', y = 430;
    for (const w of words) { const test = line ? line + ' ' + w : w; if (ctx.measureText(test).width > 220 && line) { ctx.fillText(line, 128, y); y += 40; line = w; } else line = test; }
    ctx.fillText(line, 128, y);
    ctx.fillStyle = '#9fb4c8'; ctx.font = '600 26px Manrope, sans-serif'; ctx.fillText('EV CHARGING', 128, 900); ctx.fillText('2 CONNECTORS', 128, 940);
    const t2 = new THREE.CanvasTexture(c); t2.colorSpace = THREE.SRGBColorSpace; t2.anisotropy = 8;
    so.totemMat.map?.dispose(); so.totemMat.map = t2; so.totemMat.emissiveMap = t2; so.totemMat.needsUpdate = true;
  }
  function dispose() {
    root.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    disposables.forEach(d => d.dispose && d.dispose());
    Object.values(T).forEach(t2 => { if (t2.dispose) t2.dispose(); else { t2.map?.dispose(); t2.emissive?.dispose(); } });
    envTex.dispose(); sky.geometry.dispose(); skyMat.dispose();
    scene.remove(root, sky, hemi, sun, sun.target);
  }
  onProgress(1);
  return {
    root, stations: stationObjs, connectors: connectorObjs, buildingBoxes, heightAt, setNight, setQuality, update, setStationName, dispose,
    intersections, stats: { trees: trees.total, lamps: lamps.count, buildings: buildingBoxes.length }, sun, get state() { return state; },
  };
}

export const QUALITY = {
  low: { shadows: false, shadowMap: 1024, pixelRatio: 1, trees: 0.45, bloom: false, stationLights: false, ambient: 4 },
  medium: { shadows: true, shadowMap: 2048, pixelRatio: 1.5, trees: 0.8, bloom: false, stationLights: false, ambient: 8 },
  high: { shadows: true, shadowMap: 4096, pixelRatio: 2, trees: 1, bloom: true, stationLights: true, ambient: 12 },
};
