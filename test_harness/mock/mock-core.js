// Installed before the app modules load. In-memory RTDB + auth + a simplified MIT engine that follows
// the VoltCity schema (root-level nodes). It is NOT the real MIT engine; it only exercises the website.
(function () {
  const clone = (v) => v === undefined ? null : JSON.parse(JSON.stringify(v));
  const M = window.__mock = {
    latency: 30, delay: () => new Promise(r => setTimeout(r, 30)),
    users: { 'req@test.local': { uid: 'U_REQ', pw: 'test-pass-1' }, 'view@test.local': { uid: 'U_VIEW', pw: 'test-pass-2' } },
    auth: { currentUser: (() => { try { return JSON.parse(sessionStorage.getItem('mockUser')); } catch { return null; } })() }, authCbs: [], listeners: [], data: {}, writes: [], denied: [],
    fireAuth() { try { if (this.auth.currentUser) sessionStorage.setItem('mockUser', JSON.stringify(this.auth.currentUser)); else sessionStorage.removeItem('mockUser'); } catch {}
      this.authCbs.forEach(cb => setTimeout(() => cb(this.auth.currentUser), 5)); },
    get(path) { if (!path) return this.data; return path.split('/').reduce((o, k) => (o == null ? undefined : o[k]), this.data); },
    snap(path) {
      if (path === '.info/connected') return { val: () => this.connected, key: 'connected' };
      if (path === '.info/serverTimeOffset') return { val: () => 0, key: 'serverTimeOffset' };
      const v = clone(this.get(path)); return { val: () => v, key: path.split('/').pop(), exists: () => v !== null };
    },
    role() { const u = this.auth.currentUser; return u ? this.data.access?.[u.uid]?.role : null; },
    checkRead(path) {
      if (path.startsWith('.info')) return;
      const u = this.auth.currentUser, role = this.role();
      const deny = () => { const e = new Error('permission_denied at /' + path); e.code = 'PERMISSION_DENIED'; this.denied.push(path); throw e; };
      if (!u) deny();
      if (path.startsWith('access/')) { if (path !== 'access/' + u.uid && role !== 'processor') deny(); return; }
      if (path.startsWith('commands')) { const c = this.get(path); if (role !== 'processor' && (!c || c.ownerUid !== u.uid)) deny(); return; }
      if (!['viewer', 'requester', 'processor'].includes(role)) deny();
    },
    checkWrite(path, val) {
      const u = this.auth.currentUser, role = this.role();
      const deny = (why) => { const e = new Error('PERMISSION_DENIED ' + why); e.code = 'PERMISSION_DENIED'; this.denied.push(path + ' ' + why); throw e; };
      if (!u) deny('no auth');
      if (!/^commands\/[^/]+$/.test(path)) deny('website may only write /commands/<id>');
      if (role !== 'requester') deny('role ' + role);
      if (this.get(path)) deny('exists');
      if (val.ownerUid !== u.uid || val.status !== 'pending' || val.source !== 'website') deny('fields');
      for (const k of ['type', 'payload', 'status', 'ownerUid', 'requestedAt', 'source']) if (val[k] === undefined || val[k] === null) deny('missing ' + k);
      if (typeof val.requestedAt !== 'number') deny('requestedAt');
    },
    write(path, val, who) {
      const parts = path.split('/'); let o = this.data;
      for (let i = 0; i < parts.length - 1; i++) { o[parts[i]] = o[parts[i]] || {}; o = o[parts[i]]; }
      if (val === null || val === undefined) delete o[parts.at(-1)]; else o[parts.at(-1)] = clone(val);
      this.writes.push({ path, who, t: Date.now(), type: val?.type });
      this.notify(path);
    },
    notify(path) {
      for (const l of this.listeners) {
        if (!l.alive) continue;
        if (path === l.path || path.startsWith(l.path + '/') || l.path.startsWith(path + '/') || l.path === '') {
          try { this.checkRead(l.path); l.cb(this.snap(l.path)); } catch (e) { /* ignore */ }
        }
      }
    },
    connected: true,
    setConnected(v) { this.connected = v; this.notify('.info/connected'); },
  };

  // ---------------- simplified MIT engine (test driver) ----------------
  const E = M.engine = { on: false, hbTimer: null, tickTimer: null, queue: [], processed: new Set(), log: [] };
  const st = () => M.data;
  const save = (node) => M.notify(node);
  E.heartbeat = () => { st().systemStatus.processorOnline = true; st().systemStatus.lastHeartbeatAt = Date.now(); save('systemStatus'); };
  E.start = () => { E.on = true; E.heartbeat(); E.hbTimer = setInterval(E.heartbeat, 2000); E.tickTimer = setInterval(E.tick, 500); };
  E.stop = () => { E.on = false; clearInterval(E.hbTimer); clearInterval(E.tickTimer); };   // simulate the app being closed (heartbeat ages out)
  E.ack = (id, ok, msg) => { const c = st().commands[id]; c.status = ok ? 'completed' : 'rejected'; c.result = msg; c.processedAt = Date.now(); save('commands/' + id); };
  E.connect = (vid, cid) => {
    const v = st().vehicles[vid], c = st().connectors[cid];
    if (!v || !c) return [false, 'not found'];
    if (c.status !== 'idle' || c.vehicleId) return [false, cid + ' ไม่ว่าง'];
    if (v.connectorId) return [false, vid + ' เชื่อมอยู่แล้ว'];
    E.queue = E.queue.filter(x => x !== vid);
    v.status = 'connected'; v.connectorId = cid; c.status = 'connected'; c.vehicleId = vid; c.sessionEnergyKWh = 0;
    save('vehicles'); save('connectors'); return [true, `${vid} → ${cid}`];
  };
  E.startCharge = (cid) => { const c = st().connectors[cid]; if (!c || c.status !== 'connected') return [false, 'ต้อง connected']; c.status = 'charging'; st().vehicles[c.vehicleId].status = 'charging'; save('vehicles'); save('connectors'); return [true, 'charging']; };
  E.release = (cid) => {
    const c = st().connectors[cid], v = st().vehicles[c.vehicleId];
    if (v) { v.status = v.socPercent >= (c.targetSocPercent || 90) ? 'complete' : 'parked'; v.connectorId = ''; }
    c.vehicleId = ''; c.allocatedPowerKW = 0; if (c.status !== 'fault' && c.status !== 'offline') c.status = 'idle';
    save('vehicles'); save('connectors');
  };
  E.tick = () => {
    if (E.freeze) return;
    const d = st();
    // commands
    for (const [id, c] of Object.entries(d.commands || {})) {
      if (c.status !== 'pending' || E.processed.has(id)) continue; E.processed.add(id);
      const p = c.payload || {}; let r = [true, 'ok'];
      switch (c.type) {
        case 'RESUME_SIMULATION': d.simulation.running = true; d.simulation.paused = false; d.simulation.status = 'running'; save('simulation'); break;
        case 'PAUSE_SIMULATION': d.simulation.running = false; d.simulation.paused = true; d.simulation.status = 'paused'; save('simulation'); break;
        case 'STOP_SIMULATION': d.simulation.running = false; d.simulation.paused = false; d.simulation.status = 'stopped'; save('simulation'); break;
        case 'SET_SPEED': d.simulation.speedMultiplier = p.speedMultiplier; save('simulation'); break;
        case 'SET_SCENARIO': d.simulation.scenario = p.scenario; save('simulation'); break;
        case 'CONNECT_VEHICLE': r = E.connect(p.vehicleId, p.connectorId); break;
        case 'START_CHARGING': r = E.startCharge(p.connectorId); break;
        case 'STOP_CHARGING': E.release(p.connectorId); break;
        default: r = [false, 'unknown type'];
      }
      E.ack(id, r[0], r[1]); E.log.push([c.type, r[0]]);
    }
    if (!d.simulation.running) return;
    d.simulation.simTimeMs += 500 * d.simulation.speedMultiplier; d.simulation.tick++;
    let city = 0;
    for (const [cid, c] of Object.entries(d.connectors)) {
      if (c.status !== 'charging') { c.allocatedPowerKW = 0; continue; }
      const v = d.vehicles[c.vehicleId]; const kw = Math.min(c.maxPowerKW, v.maxChargePowerKW, 60);
      c.allocatedPowerKW = kw; city += kw;
      const kwh = kw * 0.5 / 3600 * d.simulation.speedMultiplier * E.socBoost;
      v.socPercent = Math.min(100, v.socPercent + kwh * 0.92 / v.batteryCapacityKWh * 100); v.energyDeliveredKWh += kwh; c.sessionEnergyKWh += kwh; d.energyManagement.totalEnergyKWh += kwh;
      if (v.socPercent >= (c.targetSocPercent || 90)) E.release(cid);
    }
    for (const s of Object.values(d.stations)) s.allocatedPowerKW = Object.values(d.connectors).filter(c => c.stationId === s.id).reduce((a, c) => a + c.allocatedPowerKW, 0);
    d.energyManagement.cityPowerKW = city;
    // queue dispatch
    if (E.queue.length && !E.hold) { const free = Object.keys(d.connectors).find(k => d.connectors[k].status === 'idle' && !d.connectors[k].vehicleId); if (free) { const vid = E.queue.shift(); E.connect(vid, free); E.startCharge(free); } }
    save('simulation'); save('connectors'); save('vehicles'); save('stations'); save('energyManagement');
  };
  E.socBoost = 1;
  E.enqueue = (vid) => { E.queue.push(vid); st().vehicles[vid].status = 'waiting'; save('vehicles'); };
})();
