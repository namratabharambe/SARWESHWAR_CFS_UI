/** Yard location matching and routing for the operator route layer (pure functions, no Leaflet). */
export type LL = [number, number];

/** The parts of a Yard Map slot that routing needs. */
export interface RouteSlot {
  code?: string;
  name?: string;
  block?: string;
  bay?: string;
  row?: string;
  zone?: string;
  lat: number;
  lng: number;
  polygonPoints?: { lat: number; lng: number }[];
}

/** Slots with usable coordinates (the live API can return zeros or blanks, which would break the routing grid). */
export const usable = <T extends RouteSlot>(l: T[]): T[] => l.filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lng) && Math.abs(s.lat) > 1 && Math.abs(s.lng) > 1);

/** A location as Bay-Stack-Row[-Tier]: B-9-A-G = bay B, stack 9, row A, tier G (ground) / 1 / 2 / 3. */
export interface SlotKey {
  bay: string;
  stack: number;
  row: string;
}
export const parseLocation = (x: string | undefined): SlotKey | null => {
  const m = /^([A-Z0-9]+)-(\d+)-([A-Z])(?:-(?:G|\d+))?$/.exec((x ?? '').trim().toUpperCase());
  return m ? { bay: m[1], stack: Number(m[2]), row: m[3] } : null;
};
/**
 * A slot's Bay-Stack-Row, read from its name / code first (the live parking-spots API fills its block / bay / row fields
 * differently from the names), else from those fields.
 */
const keyOf = (s: RouteSlot): SlotKey | null =>
  parseLocation(s.code) ?? parseLocation(s.name) ?? (s.block && s.bay && s.row && /^\d+$/.test(s.bay) ? { bay: s.block.toUpperCase(), stack: Number(s.bay), row: s.row.toUpperCase() } : null);
const keyText = (k: SlotKey): string => `${k.bay}-${k.stack}-${k.row}`;

/** Label shown on a slot square: Bay-Stack-Row, e.g. C-27-A. */
export const slotLabel = (s: RouteSlot): string => {
  const k = keyOf(s);
  return k ? keyText(k) : (s.block && s.bay && s.row ? `${s.block}-${s.bay}-${s.row}` : (s.code ?? '')).toUpperCase();
};

export interface Spot {
  ll: LL;
  /** Label of the real slot the location resolved to. */
  label: string;
}

const nearest = (l: RouteSlot[]): RouteSlot => {
  const c: LL = [l.reduce((a, s) => a + s.lat, 0) / l.length, l.reduce((a, s) => a + s.lng, 0) / l.length];
  return l.reduce((p, s) => (Math.hypot(s.lat - c[0], s.lng - c[1]) < Math.hypot(p.lat - c[0], p.lng - c[1]) ? s : p));
};
const spot = (s: RouteSlot): Spot => ({ ll: [s.lat, s.lng], label: slotLabel(s) });

/**
 * The real yard slot for a task location. Yard slots are named Block-Bay-Row (C-27-A; the bundled data adds a slot number,
 * C-27-A-1). Resolution order: exact name/code; else the block + nearest bay (+ row letter, or the 2nd number as row A, B, C...);
 * else a slot near the block's centre; else, for lane / truck / gate / parking names (e.g. "Truck Lane T2"), a truck-parking slot picked from the name, so
 * different lanes get different spots. Null when nothing matches (the screen then says so).
 */
export function locate(slots: RouteSlot[], name: string): Spot | null {
  const n = name.trim().toUpperCase();
  const exact = slots.find((s) => s.code?.toUpperCase() === n || slotLabel(s) === n);
  if (exact) return spot(exact);
  const want = parseLocation(n);
  if (want) {
    const inBay = slots.map((s) => ({ s, k: keyOf(s) })).filter((x): x is { s: RouteSlot; k: SlotKey } => x.k?.bay === want.bay);
    const at = (stack: number, row = want.row) => inBay.filter((x) => x.k.stack === stack && x.k.row === row).map((x) => x.s);
    const label = keyText(want);
    // the slot itself (any tier: the tier does not move it on the map)
    const hit = at(want.stack);
    if (hit.length) return { ll: [hit[0].lat, hit[0].lng], label };
    // an even stack is a 40 ft position across the two odd 20 ft slots beside it (B-24-F = B-23-F + B-25-F)
    const pair = [...at(want.stack - 1).slice(0, 1), ...at(want.stack + 1).slice(0, 1)];
    if (want.stack % 2 === 0 && pair.length) return { ll: [pair.reduce((a, x) => a + x.lat, 0) / pair.length, pair.reduce((a, x) => a + x.lng, 0) / pair.length], label };
    // not on the map: the nearest stack in the same row, else in the bay
    const sameRow = inBay.filter((x) => x.k.row === want.row);
    const pool = sameRow.length ? sameRow : inBay;
    if (pool.length) return spot(pool.reduce((p, x) => (Math.abs(x.k.stack - want.stack) < Math.abs(p.k.stack - want.stack) ? x : p)).s);
  }
  const t = n.split(/[-\s]+/);
  const block = slots.filter((s) => s.block?.toUpperCase() === t[0]);
  if (block.length) {
    const rest = t.slice(1);
    const nums = rest.filter((x) => /^\d+$/.test(x)).map(Number);
    const letter = rest.find((x) => /^[A-Z]$/.test(x));
    let pool = block;
    if (nums.length) {
      const bays = [...new Set(block.map((s) => Number(s.bay)))].filter(Number.isFinite);
      if (bays.length) {
        const bay = bays.reduce((p, c) => (Math.abs(c - nums[0]) < Math.abs(p - nums[0]) ? c : p));
        pool = block.filter((s) => Number(s.bay) === bay);
      }
    }
    const rows = [...new Set(pool.map((s) => s.row))].sort();
    const row = letter && rows.includes(letter) ? letter : nums[1] != null && rows.length ? rows[(nums[1] - 1) % rows.length] : undefined;
    if (row) pool = pool.filter((s) => s.row === row);
    return spot(nearest(pool));
  }
  if (!/LANE|TRUCK|GATE|PARK|DOCK/.test(n)) return null;
  const trucks = slots.filter((s) => s.zone === 'truck-parking');
  if (!trucks.length) return null;
  let h = 0;
  for (const c of n) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return spot(trucks[h % trucks.length]);
}

/** A gate from api/yard/geofences (only what routing needs). */
export interface RouteGate {
  type: 'GATE_IN' | 'GATE_OUT';
  center: { lat: number; lng: number };
}

/**
 * The real gate for a task location that names a gate ("GATE", "GATE IN", "Gate Out", "GATE-02 (Outbound...)").
 * The name decides when it says in / out; a bare "GATE" is Gate In as the pickup and Gate Out as the destination.
 * Null when the name is not a gate or the gates are not loaded (the caller then falls back to locate()).
 */
export function gateSpot(gates: RouteGate[], name: string, end: 'source' | 'dest'): Spot | null {
  const n = name.trim().toUpperCase();
  if (!/GATE/.test(n)) return null;
  const type = /OUT/.test(n) ? 'GATE_OUT' : /GATE[\s_-]*IN\b|INBOUND/.test(n) ? 'GATE_IN' : end === 'dest' ? 'GATE_OUT' : 'GATE_IN';
  const g = gates.find((x) => x.type === type);
  return g ? { ll: [g.center.lat, g.center.lng], label: type === 'GATE_IN' ? 'GATE IN' : 'GATE OUT' } : null;
}

/**
 * Where a task end is on the map. A yard slot (B-9-A-G) is that slot. Anything else — a gate, a truck lane, "IN_YARD",
 * or no location at all (a container just gated in has none) — is a gate: Gate In for the pickup, Gate Out for the
 * destination (unless the name says otherwise). Other names (a block, "B-9") still go through locate(), so an unknown
 * name shows "Not found" instead of quietly pointing at a gate.
 */
export function endSpot(slots: RouteSlot[], gates: RouteGate[], name: string, end: 'source' | 'dest'): Spot | null {
  const n = name.trim().toUpperCase();
  if (parseLocation(n)) return locate(slots, n);
  const gateLike = !n || /GATE|LANE|TRUCK|PARK|DOCK|YARD/.test(n);
  if (gateLike) return gateSpot(gates, /GATE/.test(n) ? n : 'GATE', end) ?? (n ? locate(slots, n) : null);
  return locate(slots, n);
}

// ---- routing grid -------------------------------------------------------------------------------------------------

const M_LAT = 110540;
const MIN_CELL = 2; // metres
const MAX_CELLS = 150_000;
const FREE = 1;
/** Cost of crossing a slot area. High but finite, so a route can still leave or enter the block its endpoint is in. */
const BLOCKED = 30;
const TURN = 3;
/** Metres around each endpoint that are free to cross: the endpoints are slot centres, i.e. inside a block. */
const ENDPOINT_CLEAR_M = 6;

export interface Grid {
  lat0: number;
  lng0: number;
  kx: number;
  /** Cell size in metres (2 m, coarser only if the yard is unexpectedly large). */
  cs: number;
  w: number;
  h: number;
  cost: Uint8Array;
}

const gridCache = new WeakMap<object, Grid>();

/** Cost grid of the yard: slot areas are expensive, the aisles and open space between blocks are cheap. */
export function buildGrid(slots: RouteSlot[]): Grid {
  const hit = gridCache.get(slots);
  if (hit) return hit;
  const pts = slots.flatMap((s) => s.polygonPoints ?? [{ lat: s.lat, lng: s.lng }]);
  const latMin = Math.min(...pts.map((p) => p.lat));
  const kx = 111320 * Math.cos((latMin * Math.PI) / 180);
  const lat0 = latMin - 30 / M_LAT; // 30 m of open space around the yard
  const latN = Math.max(...pts.map((p) => p.lat)) + 30 / M_LAT;
  const lng0 = Math.min(...pts.map((p) => p.lng)) - 30 / kx;
  const lngN = Math.max(...pts.map((p) => p.lng)) + 30 / kx;
  const widthM = (lngN - lng0) * kx;
  const heightM = (latN - lat0) * M_LAT;
  const cs = Math.max(MIN_CELL, Math.sqrt((widthM * heightM) / MAX_CELLS));
  const w = Math.ceil(widthM / cs);
  const h = Math.ceil(heightM / cs);
  const cost = new Uint8Array(w * h).fill(FREE);
  for (const s of slots) {
    const poly = s.polygonPoints?.length ? s.polygonPoints : [{ lat: s.lat, lng: s.lng }];
    const xs = poly.map((p) => ((p.lng - lng0) * kx) / cs);
    const ys = poly.map((p) => ((p.lat - lat0) * M_LAT) / cs);
    // every cell whose centre is inside the slot's bounding box plus ~1 m clearance (symmetric around the slot; slots are
    // nearly axis aligned, so this is close to the real shape)
    const pad = 0.5;
    for (let y = Math.max(0, Math.ceil(Math.min(...ys) - pad - 0.5)); y <= Math.min(h - 1, Math.floor(Math.max(...ys) + pad - 0.5)); y++)
      for (let x = Math.max(0, Math.ceil(Math.min(...xs) - pad - 0.5)); x <= Math.min(w - 1, Math.floor(Math.max(...xs) + pad - 0.5)); x++) cost[y * w + x] = BLOCKED;
  }
  const g = { lat0, lng0, kx, cs, w, h, cost };
  gridCache.set(slots, g);
  return g;
}

const toCell = (g: Grid, p: LL): [number, number] => [
  Math.min(g.w - 1, Math.max(0, Math.floor(((p[1] - g.lng0) * g.kx) / g.cs))),
  Math.min(g.h - 1, Math.max(0, Math.floor(((p[0] - g.lat0) * M_LAT) / g.cs))),
];
const toLL = (g: Grid, x: number, y: number): LL => [g.lat0 + (y * g.cs) / M_LAT, g.lng0 + (x * g.cs) / g.kx];

/** A point in the open space south of the yard, where the stacker is assumed to start (no live position yet). */
export function startPoint(g: Grid): LL {
  return toLL(g, g.w * 0.3, 6);
}

/** Smallest binary heap of [priority, value]. */
class Heap {
  private a: [number, number][] = [];
  get size(): number {
    return this.a.length;
  }
  push(f: number, v: number): void {
    const a = this.a;
    a.push([f, v]);
    for (let i = a.length - 1; i > 0; ) {
      const p = (i - 1) >> 1;
      if (a[p][0] <= a[i][0]) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop(): number {
    const a = this.a;
    const top = a[0][1];
    const last = a.pop()!;
    if (a.length) {
      a[0] = last;
      for (let i = 0; ; ) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < a.length && a[l][0] < a[m][0]) m = l;
        if (r < a.length && a[r][0] < a[m][0]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
}

const DX = [1, -1, 0, 0];
const DY = [0, 0, 1, -1];

/**
 * Route from a to b over the yard grid (A*, 4-way moves so it runs like roads, with a penalty per turn). Cheap cells are
 * the open aisles, so the path stays out of the blocks except where the endpoints themselves sit inside one.
 * Returns lat/lng points with rounded corners, starting at a and ending at b.
 */
export function findRoute(g: Grid, a: LL, b: LL): LL[] {
  const [sx, sy] = toCell(g, a);
  const [ex, ey] = toCell(g, b);
  const clear = Math.ceil(ENDPOINT_CLEAR_M / g.cs);
  const N = g.w * g.h;
  const dist = new Float32Array(N * 4).fill(Infinity);
  const from = new Int32Array(N * 4).fill(-1);
  const heap = new Heap();
  const h = (x: number, y: number) => Math.abs(x - ex) + Math.abs(y - ey);
  for (let d = 0; d < 4; d++) {
    dist[(sy * g.w + sx) * 4 + d] = 0;
    heap.push(h(sx, sy), (sy * g.w + sx) * 4 + d);
  }
  let end = -1;
  while (heap.size) {
    const st = heap.pop();
    const cell = st >> 2, dir = st & 3;
    const x = cell % g.w, y = (cell / g.w) | 0;
    if (x === ex && y === ey) { end = st; break; }
    const base = dist[st];
    for (let nd = 0; nd < 4; nd++) {
      const nx = x + DX[nd], ny = y + DY[nd];
      if (nx < 0 || ny < 0 || nx >= g.w || ny >= g.h) continue;
      const ns = (ny * g.w + nx) * 4 + nd;
      const near = (Math.abs(nx - sx) <= clear && Math.abs(ny - sy) <= clear) || (Math.abs(nx - ex) <= clear && Math.abs(ny - ey) <= clear);
      const c = base + (near ? FREE : g.cost[ny * g.w + nx]) + (nd !== dir ? TURN : 0);
      if (c < dist[ns]) {
        dist[ns] = c;
        from[ns] = st;
        heap.push(c + h(nx, ny), ns);
      }
    }
  }
  if (end < 0) return [a, b];
  const cells: [number, number][] = [];
  for (let st = end; st >= 0; st = from[st]) cells.push([(st >> 2) % g.w, ((st >> 2) / g.w) | 0]);
  cells.reverse();
  // keep only the corners, then round them
  const corners = cells.filter((c, i) => !i || i === cells.length - 1 || c[0] - cells[i - 1][0] !== cells[i + 1][0] - c[0] || c[1] - cells[i - 1][1] !== cells[i + 1][1] - c[1]);
  const pts: LL[] = [a, ...corners.slice(1, -1).map(([x, y]) => toLL(g, x + 0.5, y + 0.5)), b];
  return round(g, pts);
}

/** Rounds the corners of a path (quadratic curves, ~3 m radius). Works in metres so the curves are not skewed. */
function round(g: Grid, pts: LL[]): LL[] {
  const m = pts.map((p): [number, number] => [(p[1] - g.lng0) * g.kx, (p[0] - g.lat0) * M_LAT]);
  const back = (p: [number, number]): LL => [g.lat0 + p[1] / M_LAT, g.lng0 + p[0] / g.kx];
  const out: LL[] = [pts[0]];
  for (let i = 1; i < m.length - 1; i++) {
    const [p, c, n] = [m[i - 1], m[i], m[i + 1]];
    const l1 = Math.hypot(c[0] - p[0], c[1] - p[1]) || 1, l2 = Math.hypot(n[0] - c[0], n[1] - c[1]) || 1;
    const k = Math.min(3, l1 / 2, l2 / 2);
    const s: [number, number] = [c[0] + ((p[0] - c[0]) / l1) * k, c[1] + ((p[1] - c[1]) / l1) * k];
    const e: [number, number] = [c[0] + ((n[0] - c[0]) / l2) * k, c[1] + ((n[1] - c[1]) / l2) * k];
    for (let t = 0; t <= 1.001; t += 0.25) out.push(back([(1 - t) * (1 - t) * s[0] + 2 * (1 - t) * t * c[0] + t * t * e[0], (1 - t) * (1 - t) * s[1] + 2 * (1 - t) * t * c[1] + t * t * e[1]]));
  }
  out.push(pts[pts.length - 1]);
  return out;
}
