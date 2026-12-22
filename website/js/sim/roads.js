// VoltCity 3D Simulator — city layout, road graph, parking slots and route planning.
// Units are metres. +x = east, -z = north (top of the minimap). Traffic keeps LEFT (Thailand).

export const ROAD_X = [-100, -50, 0, 50, 100];   // north–south roads
export const ROAD_Z = [-60, 0, 60];               // east–west roads (z = 0 is "Volt Avenue")
export const EXT_X = 160, EXT_Z = 110;            // roads continue to the city edge (entry/exit)
export const ROAD_W = 10, LANE = 2.6, WALK = 3;
const REV_SWING = 5;            // metres the rear swings along the aisle while reversing out of a bay

// Six stations keep the original arrangement: four on the north row, two on the south row (middle).
export const STATIONS = [
  { id: 'ST001', x: -75, side: -1 }, { id: 'ST002', x: -25, side: -1 },
  { id: 'ST003', x: 25, side: -1 }, { id: 'ST004', x: 75, side: -1 },
  { id: 'ST005', x: -25, side: 1 }, { id: 'ST006', x: 25, side: 1 },
];
export const HUB = { x: -75, side: 1 };
export const HUB_BAYS = 6;           // public EV parking hub (home bays + waiting bays)
export const PARK = { x: 75, side: 1 };           // city park

const key = (x, z) => `${Math.round(x * 10) / 10},${Math.round(z * 10) / 10}`;

// ------------------------------------------------------------------ lots and slots
export const lots = {};            // lotId -> lot
export const slots = {};           // slotId -> slot  (bays of connectors use the connector id)

function addSlot(id, lot, pos, heading, inPath, outRev, outFwd, extra = {}) {
  slots[id] = { id, lot, pos, heading, inPath, outRev, outFwd, ...extra };
}

STATIONS.forEach((st, i) => {
  const s = st.side, bx = st.x;
  const lot = { id: st.id, kind: 'station', x: bx, side: s,
    entryRoad: [bx - 12, 0], entryGate: [bx - 12, s * 10], exitGate: [bx + 12, s * 10], exitRoad: [bx + 12, 0],
    aisleZ: s * 12, bayZ: s * 19.5, chargerZ: s * 23.6,
    bounds: { x0: bx - 15, x1: bx + 15, z0: Math.min(s * 8, s * 30), z1: Math.max(s * 8, s * 30) } };
  lots[st.id] = lot;
  [[-3.5, 1], [3.5, 2]].forEach(([dx, n]) => {
    const cid = `CN${String(i * 2 + n).padStart(3, '0')}`;
    const bayX = bx + dx;
    // reverse out while steering (rear swings west) so the car ends up facing the exit (east) — no snap turn
    addSlot(cid, lot, [bayX, lot.bayZ], [0, s],
      [[bx - 12, lot.aisleZ], [bayX, lot.aisleZ], [bayX, lot.bayZ]],
      [[bayX, lot.bayZ], [bayX, lot.aisleZ], [bayX - REV_SWING, lot.aisleZ]],
      [[bayX - REV_SWING, lot.aisleZ], [bx + 12, lot.aisleZ], lot.exitGate],
      { stationId: st.id, chargerPos: [bayX, lot.chargerZ] });
  });
});

{
  const hx = HUB.x, s = HUB.side;
  const lot = { id: 'HUB', kind: 'hub', x: hx, side: s,
    entryRoad: [-88, 0], entryGate: [-88, s * 10], exitGate: [-60.5, s * 10], exitRoad: [-60.5, 0],
    bounds: { x0: -92, x1: -58, z0: 8, z1: 52 } };
  lots.HUB = lot;
  for (let i = 0; i < HUB_BAYS; i++) {
    const x = -84 + 4 * i;
    addSlot(`HOME${i + 1}`, lot, [x, 21], [0, 1],
      [[-88, 14], [x, 14], [x, 21]], [[x, 21], [x, 14], [x - REV_SWING, 14]], [[x - REV_SWING, 14], [-60.5, 14], lot.exitGate], { label: `P${i + 1}` });
    addSlot(`QUEUE${i + 1}`, lot, [x, 41], [0, 1],
      [[-88, 14], [-88, 34], [x, 34], [x, 41]], [[x, 41], [x, 34], [x - REV_SWING, 34]],
      [[x - REV_SWING, 34], [-60.5, 34], [-60.5, 14], lot.exitGate], { label: `Q${i + 1}` });
  }
}

// ------------------------------------------------------------------ road graph
export const nodes = new Map();    // key -> {x, z, edges:Set(key), intersection:bool, boundary:bool}
function node(x, z) {
  const k = key(x, z);
  if (!nodes.has(k)) nodes.set(k, { k, x, z, edges: new Set(), intersection: false, boundary: false });
  return nodes.get(k);
}
function link(a, b) { a.edges.add(b.k); b.edges.add(a.k); }

const gateXs = [];
Object.values(lots).forEach(l => { gateXs.push(l.entryRoad[0], l.exitRoad[0]); });

for (const z of ROAD_Z) {
  const xs = [-EXT_X, ...ROAD_X, EXT_X, ...(z === 0 ? gateXs : [])].sort((a, b) => a - b);
  const uniq = xs.filter((x, i) => i === 0 || Math.abs(x - xs[i - 1]) > 0.05);
  for (let i = 0; i < uniq.length - 1; i++) link(node(uniq[i], z), node(uniq[i + 1], z));
}
for (const x of ROAD_X) {
  const zs = [-EXT_Z, ...ROAD_Z, EXT_Z].sort((a, b) => a - b);
  for (let i = 0; i < zs.length - 1; i++) link(node(x, zs[i]), node(x, zs[i + 1]));
}
for (const n of nodes.values()) {
  n.intersection = ROAD_X.includes(n.x) && ROAD_Z.includes(n.z);
  n.boundary = Math.abs(n.x) >= EXT_X - 0.01 || Math.abs(n.z) >= EXT_Z - 0.01;
}
export const boundaryNodes = [...nodes.values()].filter(n => n.boundary);

export function roadNodeAt(p) { return nodes.get(key(p[0], p[1])); }

export function shortestPath(fromK, toK) {
  const dist = new Map([[fromK, 0]]), prev = new Map(), done = new Set();
  while (true) {
    let best = null, bd = Infinity;
    for (const [k, d] of dist) if (!done.has(k) && d < bd) { bd = d; best = k; }
    if (best === null) return null;
    if (best === toK) break;
    done.add(best);
    const a = nodes.get(best);
    for (const nk of a.edges) {
      const b = nodes.get(nk);
      const nd = bd + Math.hypot(a.x - b.x, a.z - b.z);
      if (nd < (dist.get(nk) ?? Infinity)) { dist.set(nk, nd); prev.set(nk, best); }
    }
  }
  const path = [toK];
  while (path[0] !== fromK) path.unshift(prev.get(path[0]));
  return path.map(k => nodes.get(k));
}

// ------------------------------------------------------------------ lane offsets (keep left)
function leftOf(d) { return [d[1], -d[0]]; }
function norm(v) { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; }
function lineIntersect(p, d, q, e) {
  const den = d[0] * e[1] - d[1] * e[0];
  if (Math.abs(den) < 1e-6) return null;
  const t = ((q[0] - p[0]) * e[1] - (q[1] - p[1]) * e[0]) / den;
  return [p[0] + d[0] * t, p[1] + d[1] * t];
}
/** centreline road nodes -> points on the left lane */
export function laneOffset(center) {
  const n = center.length;
  if (n < 2) return center.map(c => [c.x, c.z]);
  const P = center.map(c => [c.x, c.z]);
  const dirs = [];
  for (let i = 0; i < n - 1; i++) dirs.push(norm([P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]]));
  const out = [];
  for (let i = 0; i < n; i++) {
    if (i === 0 || i === n - 1) {
      const d = dirs[Math.min(i, n - 2)], l = leftOf(d);
      out.push([P[i][0] + l[0] * LANE, P[i][1] + l[1] * LANE]);
    } else {
      const d0 = dirs[i - 1], d1 = dirs[i], l0 = leftOf(d0), l1 = leftOf(d1);
      const a = [P[i][0] + l0[0] * LANE, P[i][1] + l0[1] * LANE];
      const b = [P[i][0] + l1[0] * LANE, P[i][1] + l1[1] * LANE];
      const x = lineIntersect(a, d0, b, d1);
      out.push(x || a);
    }
  }
  return out;
}

// ------------------------------------------------------------------ path sampling / smoothing
const SPEED = { road: 11, gate: 4.5, lot: 3.8, rev: 1.8 };
export const STOP_BACK = 11.5;   // car centre stops here (m) before the junction centre → nose behind the stop line

/**
 * pts: [{p:[x,z], kind:'road'|'gate'|'lot', stop:bool}]  -> leg {samples, length, stops}
 */
export function buildLeg(pts, reverse = false) {
  const clean = pts.filter((q, i) => i === 0 || Math.hypot(q.p[0] - pts[i - 1].p[0], q.p[1] - pts[i - 1].p[1]) > 0.05);
  const samples = [];
  const stops = [];
  let s = 0, last = null;
  const push = (x, z, kind) => {
    if (last) { s += Math.hypot(x - last.x, z - last.z); if (Math.hypot(x - last.x, z - last.z) < 1e-4) return; }
    last = { x, z, s, kind, v: SPEED[reverse ? 'rev' : kind] || SPEED.road };
    samples.push(last);
  };
  const line = (a, b, kind) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.ceil(L / 1.0));
    for (let i = 1; i <= n; i++) push(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n, kind);
  };
  push(clean[0].p[0], clean[0].p[1], clean[0].kind);
  let cursor = clean[0].p;
  for (let i = 1; i < clean.length; i++) {
    const P = clean[i].p, kind = clean[i].kind === 'road' && clean[i - 1].kind === 'road' ? 'road' : (clean[i].kind === 'lot' || clean[i - 1].kind === 'lot' ? 'lot' : 'gate');
    if (i < clean.length - 1) {
      const N = clean[i + 1].p;
      const a = norm([P[0] - cursor[0], P[1] - cursor[1]]), b = norm([N[0] - P[0], N[1] - P[1]]);
      const turn = Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1])));
      const lin = Math.hypot(P[0] - cursor[0], P[1] - cursor[1]), lout = Math.hypot(N[0] - P[0], N[1] - P[1]);
      if (turn > 0.08) {
        const R = kind === 'road' ? 7 : 4.2;
        const r = Math.min(R, lin * 0.48, lout * 0.48);
        const A = [P[0] - a[0] * r, P[1] - a[1] * r], B = [P[0] + b[0] * r, P[1] + b[1] * r];
        line(cursor, A, kind);
        if (clean[i].stop) stops.push(Math.max(0.5, s + r - STOP_BACK));
        const steps = 16;
        for (let k = 1; k <= steps; k++) {
          const t = k / steps, u = 1 - t;
          push(u * u * A[0] + 2 * u * t * P[0] + t * t * B[0], u * u * A[1] + 2 * u * t * P[1] + t * t * B[1], kind);
        }
        cursor = B;
        continue;
      }
    }
    line(cursor, P, kind);
    if (clean[i].stop && i < clean.length - 1) stops.push(Math.max(0.5, s - STOP_BACK));
    cursor = P;
  }
  // curvature speed limit (lateral acceleration 2.2 m/s²)
  for (let i = 1; i < samples.length - 1; i++) {
    const a = samples[i - 1], b = samples[i], c = samples[i + 1];
    const h1 = Math.atan2(b.z - a.z, b.x - a.x), h2 = Math.atan2(c.z - b.z, c.x - b.x);
    let dh = Math.abs(h2 - h1); if (dh > Math.PI) dh = 2 * Math.PI - dh;
    const ds = Math.max(0.2, (c.s - a.s) / 2);
    const curv = dh / ds;
    if (curv > 1e-3) b.v = Math.min(b.v, Math.max(1.6, Math.sqrt(2.2 / curv)));
  }
  return { samples, length: s, stops: stops.filter(x => x < s - 1).sort((a, b) => a - b), reverse };
}

/** sample position + direction at distance s on a leg */
export function sampleAt(leg, s, hint = 0) {
  const S = leg.samples;
  if (S.length === 1) return { x: S[0].x, z: S[0].z, dx: 1, dz: 0, i: 0, v: S[0].v };
  let i = Math.min(Math.max(hint, 0), S.length - 2);
  while (i < S.length - 2 && S[i + 1].s < s) i++;
  while (i > 0 && S[i].s > s) i--;
  const a = S[i], b = S[i + 1];
  const t = Math.max(0, Math.min(1, (s - a.s) / Math.max(1e-6, b.s - a.s)));
  const d = norm([b.x - a.x, b.z - a.z]);
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, dx: d[0], dz: d[1], i, v: Math.min(a.v, b.v) };
}

// ------------------------------------------------------------------ trip planning
function roadSection(fromRoad, toRoad) {
  const a = roadNodeAt(fromRoad), b = roadNodeAt(toRoad);
  if (!a || !b) return null;
  const path = shortestPath(a.k, b.k);
  if (!path) return null;
  const lane = laneOffset(path);
  return lane.map((p, i) => ({ p, kind: 'road', stop: path[i].intersection }));
}

/** Plan a trip between two slots. Returns array of legs (reverse out, then forward). */
export function planSlotTrip(fromId, toId) {
  const A = slots[fromId], B = slots[toId];
  if (!A || !B) return null;
  const road = roadSection(A.lot.exitRoad, B.lot.entryRoad);
  if (!road) return null;
  const fwd = [
    ...A.outFwd.map(p => ({ p, kind: 'lot' })),
    ...road,
    { p: B.lot.entryGate, kind: 'gate' },
    ...B.inPath.map(p => ({ p, kind: 'lot' })),
  ];
  return [buildLeg(A.outRev.map(p => ({ p, kind: 'lot' })), true), buildLeg(fwd)];
}

/** Plan an ambient through-traffic trip between two boundary nodes (never enters lots). */
export function planRoadTrip(fromNode, toNode) {
  const path = shortestPath(fromNode.k, toNode.k);
  if (!path || path.length < 2) return null;
  const lane = laneOffset(path);
  const ext = (p, q, d) => { const v = norm([p[0] - q[0], p[1] - q[1]]); return [p[0] + v[0] * d, p[1] + v[1] * d]; };
  const pts = lane.map((p, i) => ({ p, kind: 'road', stop: path[i].intersection }));
  pts.unshift({ p: ext(lane[0], lane[1], 180), kind: 'road' });
  pts.push({ p: ext(lane[lane.length - 1], lane[lane.length - 2], 180), kind: 'road' });
  return [buildLeg(pts)];
}

export function slotYaw(slot) { return Math.atan2(-slot.heading[1], slot.heading[0]); }

// ------------------------------------------------------------------ static obstacles (for checks/cameras)
export function blockRects() {
  // inner rectangles of every block (between roads, sidewalks excluded)
  const xs = [-EXT_X - 40, ...ROAD_X, EXT_X + 40], zs = [-EXT_Z - 40, ...ROAD_Z, EXT_Z + 40];
  const out = [];
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < zs.length - 1; j++) {
    const m = ROAD_W / 2 + WALK;
    out.push({ x0: xs[i] + m, x1: xs[i + 1] - m, z0: zs[j] + m, z1: zs[j + 1] - m, cx: (xs[i] + xs[i + 1]) / 2, cz: (zs[j] + zs[j + 1]) / 2 });
  }
  return out;
}
