// VoltCity 3D Simulator — procedural EV models and the driving controller.
import * as THREE from 'three';
import { sampleAt } from './roads.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ------------------------------------------------------------------ models
const STYLES = {
  hatchback: { L: 4.1, W: 1.78, clear: 0.30, belt: 0.98, roof: 1.50, hood: 0.84, tail: 0.98, ws: 0.95, rs: -1.45, roofF: 0.25, roofR: -1.25, wheel: 0.33 },
  crossover: { L: 4.55, W: 1.86, clear: 0.40, belt: 1.12, roof: 1.68, hood: 0.98, tail: 1.08, ws: 1.05, rs: -1.65, roofF: 0.35, roofR: -1.45, wheel: 0.38 },
  sedan: { L: 4.75, W: 1.84, clear: 0.30, belt: 0.98, roof: 1.46, hood: 0.84, tail: 0.95, ws: 1.25, rs: -1.35, roofF: 0.45, roofR: -0.75, wheel: 0.34 },
  compact: { L: 3.75, W: 1.72, clear: 0.30, belt: 0.98, roof: 1.55, hood: 0.86, tail: 1.00, ws: 0.85, rs: -1.30, roofF: 0.15, roofR: -1.15, wheel: 0.31 },
  sport: { L: 4.6, W: 1.9, clear: 0.24, belt: 0.86, roof: 1.25, hood: 0.72, tail: 0.88, ws: 1.15, rs: -1.15, roofF: 0.25, roofR: -0.65, wheel: 0.35 },
};
export const EV_STYLES = ['hatchback', 'crossover', 'sedan', 'compact', 'sport'];

const sharedMats = {
  glass: new THREE.MeshPhysicalMaterial({ color: 0x0f1d26, roughness: 0.08, metalness: 0.2, transmission: 0, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.4 }),
  tire: new THREE.MeshStandardMaterial({ color: 0x151719, roughness: 0.92 }),
  rim: new THREE.MeshStandardMaterial({ color: 0xc9d2da, roughness: 0.28, metalness: 0.9 }),
  trim: new THREE.MeshStandardMaterial({ color: 0x1b2229, roughness: 0.6, metalness: 0.2 }),
  shadow: new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false }),
};
const geoCache = new Map();

function bodyShape(st) {
  const h = st.L / 2, s = new THREE.Shape();
  s.moveTo(-h + 0.12, st.clear);
  s.lineTo(h - 0.12, st.clear);
  s.quadraticCurveTo(h + 0.02, st.clear + 0.02, h, st.clear + 0.22);
  s.lineTo(h - 0.03, st.hood - 0.12);
  s.quadraticCurveTo(h - 0.08, st.hood, h - 0.45, st.hood + 0.02);
  s.lineTo(st.ws, st.belt);
  s.lineTo(st.rs, st.belt);
  s.lineTo(-h + 0.35, st.tail);
  s.quadraticCurveTo(-h + 0.02, st.tail - 0.02, -h, st.tail - 0.25);
  s.lineTo(-h, st.clear + 0.2);
  s.quadraticCurveTo(-h + 0.02, st.clear, -h + 0.12, st.clear);
  return s;
}
function cabinShape(st) {
  const s = new THREE.Shape();
  s.moveTo(st.rs, st.belt - 0.02);
  s.lineTo(st.ws, st.belt - 0.02);
  s.lineTo(st.roofF, st.roof - 0.04);
  s.lineTo(st.roofR, st.roof - 0.04);
  s.lineTo(st.rs, st.belt - 0.02);
  return s;
}
function extrude(shape, width, bevel) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 10 });
  g.translate(0, 0, -(width - bevel * 2) / 2);
  g.computeVertexNormals();
  return g;
}
function cachedGeo(name, make) { if (!geoCache.has(name)) geoCache.set(name, make()); return geoCache.get(name); }

/** Build a car. Local frame: +x = forward, y = up. ~10 draw calls per car (parts sharing a material are merged). */
function vcol(g, hex) { const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); if (g.attributes.uv) g.deleteAttribute('uv'); return g.index ? g.toNonIndexed() : g; }
function plain(g) { if (g.attributes.uv) g.deleteAttribute('uv'); return g.index ? g.toNonIndexed() : g; }
const wheelMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.55 });
export function makeCar(styleName, color, { ev = true } = {}) {
  const st = STYLES[styleName] || STYLES.sedan;
  const group = new THREE.Group();
  const paint = new THREE.MeshPhysicalMaterial({ color, roughness: 0.32, metalness: 0.55, clearcoat: 1, clearcoatRoughness: 0.08 });
  const bodyG = cachedGeo('bodyall-' + styleName, () => {
    const parts = [plain(extrude(bodyShape(st), st.W, 0.09)), plain(new THREE.BoxGeometry(st.roofF - st.roofR + 0.05, 0.06, st.W - 0.3).translate((st.roofF + st.roofR) / 2, st.roof - 0.02, 0))];
    for (const z of [-(st.W / 2 - 0.13), st.W / 2 - 0.13]) parts.push(plain(new THREE.BoxGeometry(0.09, st.roof - st.belt, 0.05).translate((st.roofF + st.roofR) / 2 - 0.1, (st.roof + st.belt) / 2, z)));
    return mergeGeometries(parts, false);
  });
  const body = new THREE.Mesh(bodyG, paint); body.castShadow = true; body.receiveShadow = true;
  const cabin = new THREE.Mesh(cachedGeo('cabin-' + styleName, () => extrude(cabinShape(st), st.W - 0.22, 0.06)), sharedMats.glass);
  cabin.castShadow = true;
  group.add(body, cabin);
  // lights (one mesh for front, one for rear so brake lights can change per car)
  const head = new THREE.MeshStandardMaterial({ color: 0xf4fbff, emissive: 0xdff4ff, emissiveIntensity: 0.4, roughness: 0.15 });
  const tail = new THREE.MeshStandardMaterial({ color: 0x5a0710, emissive: 0xff1a2e, emissiveIntensity: 0.35, roughness: 0.3 });
  const headG = cachedGeo('head-' + styleName + ev, () => {
    const parts = [];
    for (const sgn of [-1, 1]) parts.push(plain(new THREE.BoxGeometry(0.06, 0.1, 0.42).translate(st.L / 2 - 0.07, st.hood - 0.2, sgn * (st.W / 2 - 0.33))));
    if (ev) parts.push(plain(new THREE.BoxGeometry(0.04, 0.03, st.W - 0.5).translate(st.L / 2 - 0.08, st.hood - 0.1, 0)));
    return mergeGeometries(parts, false);
  });
  const tailG = cachedGeo('tail-' + styleName, () => mergeGeometries([-1, 1].map(sgn => plain(new THREE.BoxGeometry(0.06, 0.09, 0.5).translate(-st.L / 2 + 0.03, st.tail - 0.2, sgn * (st.W / 2 - 0.3)))), false));
  group.add(new THREE.Mesh(headG, head), new THREE.Mesh(tailG, tail));
  // charge port (glows cyan only when Firebase says this vehicle's connector is charging)
  const portMat = new THREE.MeshStandardMaterial({ color: 0x163038, emissive: 0x2ff3ff, emissiveIntensity: 0 });
  const port = new THREE.Mesh(cachedGeo('port', () => new THREE.BoxGeometry(0.22, 0.14, 0.03)), portMat);
  port.position.set(st.L / 2 - 0.9, st.belt - 0.12, -(st.W / 2 + 0.005)); group.add(port);
  // wheels: tyre + rim + spokes merged (vertex colours) — one mesh per wheel so it can spin
  const wheelG = cachedGeo('wheel-' + st.wheel, () => {
    const r = st.wheel;
    const tire = vcol(new THREE.CylinderGeometry(r, r, 0.24, 24).rotateX(Math.PI / 2), 0x16181a);
    const rim = vcol(new THREE.CylinderGeometry(r * 0.66, r * 0.66, 0.25, 14).rotateX(Math.PI / 2), 0xc9d2da);
    const s1 = vcol(new THREE.BoxGeometry(r * 1.2, 0.05, 0.26), 0xaab4bd), s2 = vcol(new THREE.BoxGeometry(0.05, r * 1.2, 0.26), 0xaab4bd);
    return mergeGeometries([tire, rim, s1, s2], false);
  });
  const wheels = [];
  for (const wx of [st.L / 2 - 0.78, -st.L / 2 + 0.78]) for (const wz of [-(st.W / 2 - 0.12), st.W / 2 - 0.12]) {
    const w = new THREE.Mesh(wheelG, wheelMat); w.castShadow = true; w.position.set(wx, st.wheel, wz); group.add(w); wheels.push(w);
  }
  // soft contact shadow (cheap, works with shadows off)
  const sh = new THREE.Mesh(cachedGeo('sh-' + styleName, () => { const g = new THREE.PlaneGeometry(st.L + 0.4, st.W + 0.4); g.rotateX(-Math.PI / 2); return g; }), sharedMats.shadow);
  sh.position.y = 0.035; sh.renderOrder = 1; group.add(sh);
  group.traverse(o => { o.userData.pickRoot = group; });
  return {
    group, wheels, wheelRadius: st.wheel, length: st.L, port,
    setBrake(on) { tail.emissiveIntensity = on ? 2.6 : tail.userData.base ?? 0.35; },
    setNight(n) { head.emissiveIntensity = n ? 2.8 : 0.4; tail.userData.base = n ? 1.0 : 0.35; tail.emissiveIntensity = tail.userData.base; },
    setCharging(on, t = 0) { portMat.emissiveIntensity = on ? 1.4 + Math.sin(t * 4) * 0.8 : 0; },
    dispose() { paint.dispose(); head.dispose(); tail.dispose(); portMat.dispose(); },
  };
}

// ------------------------------------------------------------------ driving controller
const ACC = 2.4, DEC = 3.6;

export class Driver {
  constructor(car, x, z, yaw, heightAt = () => 0) {
    this.car = car; this.heightAt = heightAt; this.legs = null; this.leg = 0; this.s = 0; this.v = 0; this.hint = 0;
    this.wait = 0; this.stopIdx = 0; this.blocked = 0; this.wheelAngle = 0;
    this.x = x; this.z = z; this.dir = [Math.cos(yaw), -Math.sin(yaw)]; this.moving = false;
    this.onArrive = null;
    this.apply(yaw);
  }
  apply(yaw) { this.car.group.position.set(this.x, this.heightAt(this.x, this.z) + 0.01, this.z); this.car.group.rotation.y = yaw; }
  place(x, z, yaw) { this.x = x; this.z = z; this.legs = null; this.moving = false; this.v = 0; this.apply(yaw); }
  get yaw() { return this.car.group.rotation.y; }
  start(legs, onArrive) {
    this.legs = legs; this.leg = 0; this.s = 0; this.v = 0; this.hint = 0; this.stopIdx = 0; this.wait = 0.4; this.blocked = 0;
    this.onArrive = onArrive; this.moving = true;
  }
  /** cars in front (same direction of travel, same lane) */
  gapAhead(others) {
    let best = Infinity;
    const fx = this.travelDir[0], fz = this.travelDir[1];
    for (const o of others) {
      if (o === this) continue;
      const dx = o.x - this.x, dz = o.z - this.z;
      if (Math.abs(dx) > 16 || Math.abs(dz) > 16) continue;
      const along = dx * fx + dz * fz;
      if (along <= 0.5) continue;
      const lat = Math.abs(-dx * fz + dz * fx);
      if (lat > 1.9) continue;
      best = Math.min(best, along);
    }
    return best;
  }
  update(dt, others) {
    if (!this.moving) return;
    const leg = this.legs[this.leg];
    const smp = sampleAt(leg, this.s, this.hint); this.hint = smp.i;
    this.travelDir = [smp.dx, smp.dz];
    if (this.wait > 0) { this.wait -= dt; this.v = 0; this.car.setBrake(true); return; }
    // speed target
    let target = smp.v;
    for (let k = smp.i; k < leg.samples.length && leg.samples[k].s < this.s + 35; k++) {
      const q = leg.samples[k]; target = Math.min(target, Math.sqrt(q.v * q.v + 2 * DEC * Math.max(0, q.s - this.s)));
    }
    target = Math.min(target, Math.sqrt(2 * DEC * Math.max(0, leg.length - this.s)) + 0.25);
    const stopS = leg.stops[this.stopIdx];
    if (stopS !== undefined) {
      if (this.s >= stopS - 0.35) { if (this.v < 0.5) { this.stopIdx++; this.wait = 0.7; this.v = 0; return; } }
      target = Math.min(target, Math.sqrt(2 * DEC * Math.max(0, stopS - this.s)));
    }
    this.clock = (this.clock || 0) + dt;
    const ghost = this.clock < (this.ghostUntil || 0);       // deadlock breaker active
    const gap = ghost ? Infinity : this.gapAhead(others);
    if (gap < Infinity) {
      const safe = Math.max(0, (gap - this.car.length - 1.6) * 0.9);
      if (safe < target) {
        if (this.v < 0.2 && safe < 0.3) this.blocked += dt; else this.blocked = 0;
        target = safe;
        // stuck nose-to-nose for > 4 s (e.g. two cars meeting in a narrow aisle): creep through slowly for 3 s
        if (this.blocked > 4) { this.ghostUntil = this.clock + 3; this.blocked = 0; }
      } else this.blocked = 0;
    } else this.blocked = 0;
    if (ghost) target = Math.min(target, 2.0);
    const braking = target < this.v - 0.05;
    this.v = braking ? Math.max(target, this.v - DEC * 1.6 * dt) : Math.min(target, this.v + ACC * dt);
    this.car.setBrake(braking || this.v < 0.3);
    this.s = Math.min(leg.length, this.s + this.v * dt);
    const p = sampleAt(leg, this.s, this.hint);
    this.x = p.x; this.z = p.z;
    let yaw = Math.atan2(-p.dz, p.dx); if (leg.reverse) yaw += Math.PI;
    this.apply(yaw);
    this.wheelAngle += (leg.reverse ? 1 : -1) * this.v * dt / this.car.wheelRadius;
    for (const w of this.car.wheels) w.rotation.z = this.wheelAngle;
    if (this.s >= leg.length - 0.03) {
      if (this.leg < this.legs.length - 1) { this.leg++; this.s = 0; this.hint = 0; this.stopIdx = 0; this.v = 0; this.wait = 0.5; }
      else { this.moving = false; this.v = 0; this.car.setBrake(false); const cb = this.onArrive; this.onArrive = null; cb && cb(); }
    }
  }
}
