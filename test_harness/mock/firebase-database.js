// Mock of the Firebase RTDB surface used by VoltCity (test only). Enforces the live command rules.
const M = window.__mock;
export function getDatabase() { return M.db; }
export function ref(db, path) { return { path: String(path).replace(/^\/+|\/+$/g, ''), get key() { return this.path.split('/').pop(); } }; }
export async function get(r) { await M.delay(); M.checkRead(r.path); return M.snap(r.path); }
export function onValue(r, cb, err) {
  const l = { path: r.path, cb, err, alive: true };
  M.listeners.push(l);
  setTimeout(() => { if (!l.alive) return; try { M.checkRead(r.path); cb(M.snap(r.path)); } catch (e) { l.alive = false; err && err(e); } }, M.latency);
  return () => { l.alive = false; };
}
export function push(r) { const k = '-M' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); return ref(null, r.path + '/' + k); }
export async function set(r, val) { await M.delay(); M.checkWrite(r.path, val); M.write(r.path, val, 'web'); }
