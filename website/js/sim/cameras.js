// VoltCity 3D Simulator — camera rig: orbit, free fly, ground (walk), top-down, follow vehicle, station focus.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export const DEFAULT_VIEW = { pos: new THREE.Vector3(-36, 118, 150), target: new THREE.Vector3(-4, 0, -6) };
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export class CameraRig {
  constructor(camera, dom, { obstacles = [], heightAt = () => 0, bounds = 420 } = {}) {
    this.camera = camera; this.dom = dom; this.obstacles = obstacles; this.heightAt = heightAt; this.bounds = bounds;
    this.controls = new OrbitControls(camera, dom);
    Object.assign(this.controls, { enableDamping: true, dampingFactor: 0.08, screenSpacePanning: false, minDistance: 6, maxDistance: 460, maxPolarAngle: 1.47, zoomSpeed: 1.1, panSpeed: 0.9, rotateSpeed: 0.6 });
    this.controls.target.copy(DEFAULT_VIEW.target); camera.position.copy(DEFAULT_VIEW.pos); this.controls.update();
    this.mode = 'orbit'; this.speed = 1; this.keys = new Set(); this.fly = null; this.follow = null; this.followYaw = 0; this.followDist = 13; this.followPitch = 0.32;
    this.yaw = 0; this.pitch = -0.3; this.dragging = false; this.listeners = [];
    this.onModeChange = () => {};
    const on = (t, ev, fn, opt) => { t.addEventListener(ev, fn, opt); this.listeners.push([t, ev, fn, opt]); };
    on(window, 'keydown', (e) => {
      if (isTyping(e)) return;
      const k = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'q', 'e', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift', ' ', 'r', 'f'].includes(k)) { this.keys.add(k); if (k.startsWith('arrow') || k === ' ') e.preventDefault(); }
    });
    on(window, 'keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    on(window, 'blur', () => this.keys.clear());
    // mouse-look for free / ground modes (left drag)
    on(dom, 'pointerdown', (e) => { if ((this.mode === 'free' || this.mode === 'ground') && e.button === 0) { this.dragging = true; this.lx = e.clientX; this.ly = e.clientY; dom.setPointerCapture?.(e.pointerId); } });
    on(dom, 'pointermove', (e) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.lx, dy = e.clientY - this.ly; this.lx = e.clientX; this.ly = e.clientY;
      this.yaw -= dx * 0.0042; this.pitch = THREE.MathUtils.clamp(this.pitch - dy * 0.0042, this.mode === 'ground' ? -1.0 : -1.45, this.mode === 'ground' ? 0.9 : 1.2);
    });
    on(dom, 'pointerup', () => { this.dragging = false; });
    on(dom, 'wheel', (e) => {
      if (this.mode === 'free') { this.moveLocal(0, 0, -Math.sign(e.deltaY) * 6 * this.speed); e.preventDefault(); }
      else if (this.mode === 'follow') { this.followDist = THREE.MathUtils.clamp(this.followDist * (e.deltaY > 0 ? 1.12 : 0.89), 6, 80); e.preventDefault(); }
    }, { passive: false });
  }
  get busy() { return !!this.fly; }
  setSpeed(v) { this.speed = v; }
  /** switch mode. opts: {target:Vector3, driver, stationCenter, side} */
  setMode(mode, opts = {}) {
    const c = this.controls, cam = this.camera;
    this.fly = null; this.follow = null; this.dragging = false;
    c.enabled = true; c.enableRotate = true; c.enablePan = true; c.enableZoom = true; c.minPolarAngle = 0; c.maxPolarAngle = 1.47; c.minDistance = 6; c.maxDistance = 460; c.screenSpacePanning = false;
    this.mode = mode;
    if (mode === 'orbit') { /* keep current view */ }
    else if (mode === 'top') {
      c.minPolarAngle = 0.0; c.maxPolarAngle = 0.0001; c.screenSpacePanning = true;
      const t = c.target.clone(); this.flyTo(new THREE.Vector3(t.x, 260, t.z + 0.01), t, 1.0);
    } else if (mode === 'free' || mode === 'ground') {
      c.enabled = false;
      const dir = new THREE.Vector3(); cam.getWorldDirection(dir);
      this.yaw = Math.atan2(-dir.x, -dir.z); this.pitch = Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1));
      if (mode === 'ground') {
        const start = opts.at || this.groundStartFrom(c.target);
        cam.position.set(start.x, this.heightAt(start.x, start.z) + 1.7, start.z);
        this.pitch = -0.05; if (opts.lookAt) { this.yaw = Math.atan2(-(opts.lookAt.x - start.x), -(opts.lookAt.z - start.z)); }
        this.resolveCollision(cam.position, true);
      }
    } else if (mode === 'follow') {
      c.enabled = false; this.follow = opts.driver; this.followYaw = opts.driver ? opts.driver.yaw : 0;
    } else if (mode === 'station') {
      const ctr = opts.stationCenter, s = opts.side || -1;
      c.minDistance = 7; c.maxDistance = 140;
      this.flyTo(new THREE.Vector3(ctr.x + 24, 17, ctr.z - s * 30), new THREE.Vector3(ctr.x, 1.5, ctr.z), 1.4, 'orbit-keep');
    }
    this.onModeChange(mode);
  }
  reset() { this.setMode('orbit'); this.flyTo(DEFAULT_VIEW.pos.clone(), DEFAULT_VIEW.target.clone(), 1.2); }
  flyTo(pos, target, dur = 1.2) {
    this.controls.enabled = false;
    this.fly = { p0: this.camera.position.clone(), t0: this.controls.target.clone(), p1: pos, t1: target, d: dur, t: 0 };
  }
  focusOn(target, distance = 40) {            // keep direction, move to a point (orbit / top)
    const off = this.camera.position.clone().sub(this.controls.target);
    if (this.mode === 'top') off.set(0, Math.max(60, off.length()), 0.01); else off.setLength(distance);
    this.flyTo(target.clone().add(off), target.clone(), 1.0);
  }
  groundStartFrom(t) {                         // nearest sidewalk point to the current target
    const x = t.x, z = t.z, rz = [-60, 0, 60].reduce((a, b) => Math.abs(b - z) < Math.abs(a - z) ? b : a);
    return new THREE.Vector3(x, 0, rz + (z >= rz ? 6.6 : -6.6));
  }
  moveLocal(right, up, fwd) {
    const cam = this.camera;
    if (this.mode === 'free') {
      const d = new THREE.Vector3(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch));
      const r = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
      cam.position.addScaledVector(d, fwd).addScaledVector(r, right); cam.position.y += up;
    } else if (this.mode === 'ground') {
      const d = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)), r = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
      cam.position.addScaledVector(d, fwd).addScaledVector(r, right);
    } else {                                   // orbit / top / station: pan target + camera on the ground plane
      const dir = new THREE.Vector3(); cam.getWorldDirection(dir); dir.y = 0;
      if (dir.lengthSq() < 1e-6) { dir.set(0, 0, -1).applyQuaternion(cam.quaternion); dir.y = 0; if (dir.lengthSq() < 1e-6) dir.set(0, 0, -1); }
      dir.normalize();
      const r = new THREE.Vector3(-dir.z, 0, dir.x);
      const off = dir.multiplyScalar(fwd).addScaledVector(r, right); off.y = up;
      const dist = cam.position.distanceTo(this.controls.target), k = Math.max(0.4, dist / 60);
      off.multiplyScalar(k);
      cam.position.add(off); this.controls.target.add(off);
      this.controls.target.y = Math.max(0, this.controls.target.y);
    }
  }
  /** keep the camera out of buildings and above the ground */
  resolveCollision(p, horizontal = false) {
    const minY = this.heightAt(p.x, p.z) + (this.mode === 'ground' ? 1.7 : 1.2);
    if (this.mode === 'ground') p.y = minY; else if (p.y < minY) p.y = minY;
    for (const b of this.obstacles) {
      const pad = this.mode === 'ground' ? 0.45 : 1.2;
      if (p.x > b.x0 - pad && p.x < b.x1 + pad && p.z > b.z0 - pad && p.z < b.z1 + pad && p.y < b.h + pad && !b.overhead) {
        if (horizontal || this.mode === 'ground') {
          const dx0 = p.x - (b.x0 - pad), dx1 = (b.x1 + pad) - p.x, dz0 = p.z - (b.z0 - pad), dz1 = (b.z1 + pad) - p.z, m = Math.min(dx0, dx1, dz0, dz1);
          if (m === dx0) p.x = b.x0 - pad; else if (m === dx1) p.x = b.x1 + pad; else if (m === dz0) p.z = b.z0 - pad; else p.z = b.z1 + pad;
        } else p.y = b.h + pad;
      }
    }
    const B = this.bounds; p.x = THREE.MathUtils.clamp(p.x, -B, B); p.z = THREE.MathUtils.clamp(p.z, -B, B); p.y = Math.min(p.y, 520);
  }
  update(dt) {
    const cam = this.camera, c = this.controls;
    if (this.fly) {
      const f = this.fly; f.t = Math.min(1, f.t + dt / f.d); const e = ease(f.t);
      cam.position.lerpVectors(f.p0, f.p1, e); c.target.lerpVectors(f.t0, f.t1, e); cam.lookAt(c.target);
      if (f.t >= 1) { this.fly = null; if (this.mode !== 'free' && this.mode !== 'ground' && this.mode !== 'follow') c.enabled = true; if (this.mode === 'station') this.mode = 'orbit', this.onModeChange('orbit'); }
      return;
    }
    // keyboard movement
    const k = this.keys, fast = k.has('shift') ? 3 : 1, sp = (this.mode === 'ground' ? 6 : this.mode === 'free' ? 28 : 45) * this.speed * fast * dt;
    let fw = 0, rt = 0, up = 0;
    if (k.has('w') || k.has('arrowup')) fw += 1; if (k.has('s') || k.has('arrowdown')) fw -= 1;
    if (k.has('d') || k.has('arrowright')) rt += 1; if (k.has('a') || k.has('arrowleft')) rt -= 1;
    if (k.has('e') || k.has(' ') || k.has('r')) up += 1; if (k.has('q') || k.has('f')) up -= 1;
    if (this.mode === 'follow') {
      const d = this.follow;
      if (!d) { this.setMode('orbit'); return; }
      if (rt) this.followYaw += rt * dt * 1.4;
      const pos = new THREE.Vector3(d.x, d.car.group.position.y, d.z);
      // smooth heading follow
      let diff = d.yaw - this.followYaw; while (diff > Math.PI) diff -= 2 * Math.PI; while (diff < -Math.PI) diff += 2 * Math.PI;
      if (!rt) this.followYaw += diff * Math.min(1, dt * 2.2);
      if (fw) this.followDist = THREE.MathUtils.clamp(this.followDist - fw * dt * 12, 6, 80);
      const back = new THREE.Vector3(-Math.cos(this.followYaw), 0, Math.sin(this.followYaw));
      const want = pos.clone().addScaledVector(back, this.followDist); want.y = pos.y + 2 + this.followDist * this.followPitch;
      this.resolveCollision(want);
      cam.position.lerp(want, Math.min(1, dt * 4));
      const look = pos.clone(); look.y += 1.1;
      c.target.copy(look); cam.lookAt(look);
      return;
    }
    if (fw || rt || up) this.moveLocal(rt * sp, up * sp, fw * sp);
    if (this.mode === 'free' || this.mode === 'ground') {
      this.resolveCollision(cam.position, true);
      const d = new THREE.Vector3(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch));
      cam.lookAt(cam.position.clone().add(d));
      c.target.copy(cam.position).addScaledVector(d, 30); c.target.y = Math.max(0, c.target.y);
      return;
    }
    c.update();
    const before = cam.position.clone(); this.resolveCollision(cam.position);
    if (!before.equals(cam.position)) cam.lookAt(c.target);
  }
  dispose() { this.controls.dispose(); this.listeners.forEach(([t, ev, fn, opt]) => t.removeEventListener(ev, fn, opt)); }
}
function isTyping(e) { const t = e.target; return t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || t.isContentEditable); }
