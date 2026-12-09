/**
 * Timeline for the login yard scene: one container from Gate 1 to Block C, as pure functions of time.
 *
 * Route of reach stacker RS-02 (plan view, x along the yard, z toward the viewer):
 *   waits in its lane facing the gate -> drives along the lane and swings 90 deg to face the truck -> picks the box
 *   side-on -> reverses out, swinging to face the yard -> drives into the yard carrying the box crosswise ->
 *   swings 90 deg to face Block C -> sets the box on the stack -> backs off.
 */
import { Mat, RY, T, V3, chain, pt } from './engine';
import { GEO, TARGET_STACK } from './models';

/** After the box is stacked the yard fades out and the Prosper CFS logo plays (OUTRO_AT to LOOP), then it all starts again. */
export const OUTRO_AT = 25.6;
export const LOOP = 29;

/**
 * Playback speed. Scene time (everything in this file) runs at 1x through the gate, faster from the task being
 * assigned until the stacker has backed off the stack, then at 1x again for the logo card.
 */
export const TASK_AT = 9.0;
export const FAST = 2;
const FAST_REAL = (OUTRO_AT - TASK_AT) / FAST;
/** Length of one loop in real seconds. */
export const REAL_LOOP = TASK_AT + FAST_REAL + (LOOP - OUTRO_AT);
/** Real seconds into the loop -> scene time. */
export function sceneTime(real: number): number {
  const r = ((real % REAL_LOOP) + REAL_LOOP) % REAL_LOOP;
  if (r < TASK_AT) return r;
  if (r < TASK_AT + FAST_REAL) return TASK_AT + (r - TASK_AT) * FAST;
  return OUTRO_AT + (r - TASK_AT - FAST_REAL);
}
const D2R = Math.PI / 180;

// ---------- easing and tracks ----------
const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : 0.5 - Math.cos(Math.PI * x) / 2);
type Seg = readonly [t0: number, t1: number, from: number, to: number];
function track(t: number, segs: readonly Seg[]): number {
  let v = segs[0][2];
  for (const [t0, t1, a, b] of segs) {
    if (t < t0) break;
    v = t >= t1 ? b : a + (b - a) * ease((t - t0) / (t1 - t0));
  }
  return v;
}

// ---------- reach stacker geometry ----------
const P = GEO.rs.pivot;
export type Pose = { reach: number; angle: number };

/** Boom pose that puts the spreader `drop` above a box top at `top`, `ahead` units in front of the turn centre. */
function poseFor(ahead: number, top: number): Pose {
  const dx = ahead - P[0];
  const dy = top + GEO.rs.drop - P[1];
  return { reach: Math.hypot(dx, dy), angle: Math.atan2(dy, dx) / D2R };
}
export const tipLocal = (p: Pose): V3 => [P[0] + p.reach * Math.cos(p.angle * D2R), P[1] + p.reach * Math.sin(p.angle * D2R), P[2]];

const TRUCK_Z = GEO.truck.lane;
const R = 70; // turning radius
// The stacker works from the near side of the truck, so the pick is in full view.
const PICK_CZ = 225; // its centre when it faces the truck (front stays clear of the trailer)
const LANE_Z = PICK_CZ + R;
const BAY_TRUCK_X = 641; // truck parked at Bay 2
const BOX_ON_TRUCK_X = BAY_TRUCK_X + GEO.truck.boxAt;
const BOX_TOP_ON_TRUCK = GEO.truck.deck + GEO.box.H;

// Facing -z (heading -90): local x -> world -z, local z -> world +x. So the tip (local z = -12) lands at x = cx - 12.
const PICK_CX = BOX_ON_TRUCK_X - P[2];
const POSES = {
  rest: { reach: 150, angle: 4 } as Pose,
  pick: poseFor(PICK_CZ - TRUCK_Z, BOX_TOP_ON_TRUCK),
  carry: poseFor(75, 60 + GEO.box.H),
  place: { reach: 0, angle: 0 } as Pose, // set below
  lift: { reach: 0, angle: 0 } as Pose,
  hover: { reach: 0, angle: 0 } as Pose, // box held clear above the stack while driving up to it
};
const STACK_TOP = TARGET_STACK.tiers.length * GEO.box.H + GEO.box.H; // top of the placed box
const PLACE_CZ = -200;
// Facing -z (heading -90): local x -> world -z, local z -> world +x. Tip at local z = -12 lands at x = cx - 12.
const PLACE_CX = TARGET_STACK.x - P[2];
POSES.place = poseFor(PLACE_CZ - TARGET_STACK.z, STACK_TOP);
POSES.hover = poseFor(PLACE_CZ - TARGET_STACK.z, STACK_TOP + 24);
POSES.lift = { reach: POSES.place.reach, angle: POSES.place.angle + 3 };

// ---------- routes ----------
type Path =
  | { kind: 'line'; a: [number, number]; b: [number, number]; reverse?: boolean }
  | { kind: 'arc'; c: [number, number]; r: number; a0: number; a1: number; reverse?: boolean };
interface Drive {
  t0: number;
  t1: number;
  paths: Path[];
}
const START: [number, number] = [1060, LANE_Z];
const DRIVES: Drive[] = [
  {
    t0: 9.0, t1: 11.8,
    paths: [
      { kind: 'line', a: START, b: [PICK_CX + R, LANE_Z] },
      { kind: 'arc', c: [PICK_CX + R, PICK_CZ], r: R, a0: 90, a1: 180 },
    ],
  },
  { t0: 14.5, t1: 16.0, paths: [{ kind: 'arc', c: [PICK_CX - R, PICK_CZ], r: R, a0: 0, a1: 90, reverse: true }] },
  {
    t0: 16.2, t1: 22.0,
    paths: [
      { kind: 'line', a: [PICK_CX - R, LANE_Z], b: [PLACE_CX - R, LANE_Z] },
      { kind: 'arc', c: [PLACE_CX - R, LANE_Z - R], r: R, a0: 90, a1: 0 },
      { kind: 'line', a: [PLACE_CX, LANE_Z - R], b: [PLACE_CX, PLACE_CZ] },
    ],
  },
  { t0: 23.9, t1: 25.0, paths: [{ kind: 'line', a: [PLACE_CX, PLACE_CZ], b: [PLACE_CX, PLACE_CZ + 55], reverse: true }] },
];
const lengthOf = (p: Path) => (p.kind === 'line' ? Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]) : (Math.abs(p.a1 - p.a0) * D2R) * p.r);

interface Spot {
  x: number;
  z: number;
  heading: number; // degrees, direction the machine faces
  steer: number; // rear wheel steer, degrees
}
function along(p: Path, s: number): Spot {
  if (p.kind === 'line') {
    const len = lengthOf(p) || 1;
    const k = s / len;
    const dx = p.b[0] - p.a[0], dz = p.b[1] - p.a[1];
    const mv = Math.atan2(dz, dx) / D2R;
    return { x: p.a[0] + dx * k, z: p.a[1] + dz * k, heading: p.reverse ? mv + 180 : mv, steer: 0 };
  }
  const sweep = p.a1 - p.a0;
  const a = (p.a0 + (sweep * s) / lengthOf(p)) * D2R;
  const sg = Math.sign(sweep);
  const vx = -Math.sin(a) * sg, vz = Math.cos(a) * sg; // direction of travel
  const mv = Math.atan2(vz, vx) / D2R;
  const edge = Math.min(1, s / 20, (lengthOf(p) - s) / 20);
  return { x: p.c[0] + p.r * Math.cos(a), z: p.c[1] + p.r * Math.sin(a), heading: p.reverse ? mv + 180 : mv, steer: -sg * 38 * Math.max(0, edge) * (p.reverse ? -1 : 1) };
}

/** Machines slow down to turn: an arc takes this many times as long as a straight of the same length. */
const TURN_COST = 2.6;
const costOf = (p: Path) => lengthOf(p) * (p.kind === 'arc' ? TURN_COST : 1);

function drivePos(d: Drive, t: number): { spot: Spot; dist: number } {
  const total = d.paths.reduce((s, p) => s + costOf(p), 0);
  let c = total * ease((t - d.t0) / (d.t1 - d.t0));
  let dist = 0;
  for (const p of d.paths) {
    const l = lengthOf(p), k = costOf(p) / (l || 1);
    if (c <= costOf(p) || p === d.paths[d.paths.length - 1]) {
      const s = Math.min(c / k, l);
      return { spot: along(p, s), dist: dist + s };
    }
    c -= costOf(p);
    dist += l;
  }
  return { spot: along(d.paths[0], 0), dist };
}

const norm = (h: number) => ((((h + 180) % 360) + 360) % 360) - 180;
function stackerAt(t: number): Spot & { odo: number } {
  let spot: Spot = { x: START[0], z: START[1], heading: 180, steer: 0 };
  let odo = 0;
  for (const d of DRIVES) {
    if (t < d.t0) break;
    const sign = d.paths[0].reverse ? -1 : 1;
    const { spot: s, dist } = drivePos(d, Math.min(t, d.t1));
    spot = s;
    odo += sign * dist;
  }
  return { ...spot, heading: norm(spot.heading), odo };
}

const POSE_SEGS: [number, number, keyof typeof POSES, keyof typeof POSES][] = [
  [12.0, 13.0, 'rest', 'pick'],
  [13.3, 14.3, 'pick', 'carry'],
  [19.6, 21.0, 'carry', 'hover'],
  [22.0, 23.0, 'hover', 'place'],
  [23.3, 23.8, 'place', 'lift'],
  [24.0, 25.0, 'lift', 'rest'],
];
function poseAt(t: number): Pose {
  let p = POSES.rest;
  for (const [t0, t1, a, b] of POSE_SEGS) {
    if (t < t0) break;
    const k = ease((t - t0) / (t1 - t0));
    p = { reach: POSES[a].reach + (POSES[b].reach - POSES[a].reach) * k, angle: POSES[a].angle + (POSES[b].angle - POSES[a].angle) * k };
  }
  return p;
}

export const PICK_AT = 13.3;
export const RELEASE_AT = 23.15;

// ---------- the frame ----------
export interface SceneFrame {
  t: number;
  cam: number;
  fade: number; // world opacity
  truck: { x: number; spin: number; moving: boolean };
  barrier: number; // degrees raised
  green: boolean;
  scan: number | null; // 0..1 along the box while the OCR reads
  rs: { x: number; z: number; heading: number; steer: number; spinF: number; spinR: number; pose: Pose; locked: boolean; beacon: boolean };
  box: 'truck' | 'stacker' | 'placed';
  progress: number;
}

export function frameAt(time: number): SceneFrame {
  const t = ((time % LOOP) + LOOP) % LOOP;
  const truckX = track(t, [[0, 3.4, -420, 106], [5.9, 9.0, 106, BAY_TRUCK_X], [14.6, 18.0, BAY_TRUCK_X, 2900]]);
  const s = stackerAt(t);
  return {
    t,
    cam: track(t, [[16.4, 21.6, 0, TARGET_STACK.x - 600]]),
    fade: t < 0.6 ? t / 0.6 : t > 25.1 ? Math.max(0, (25.7 - t) / 0.6) : 1,
    truck: { x: truckX, spin: -(truckX / GEO.truck.wheelR) / D2R, moving: (t > 0 && t < 3.4) || (t > 5.9 && t < 9) || t > 14.6 },
    barrier: track(t, [[5.2, 5.8, 0, 84], [9.4, 10.0, 84, 0]]),
    green: t >= 5.1 && t < 9.4,
    scan: t >= 3.6 && t < 5.0 ? (t - 3.6) / 1.4 : null,
    rs: {
      x: s.x, z: s.z, heading: s.heading, steer: s.steer,
      spinF: -(s.odo / GEO.rs.wheelF) / D2R,
      spinR: -(s.odo / GEO.rs.wheelR) / D2R,
      pose: poseAt(t),
      locked: t >= 13.05 && t < 23.2,
      beacon: t >= 9 && t < 25 && Math.floor(t * 2.5) % 2 === 0,
    },
    box: t < PICK_AT ? 'truck' : t < RELEASE_AT ? 'stacker' : 'placed',
    progress: progressAt(t),
  };
}

// ---------- matrices shared by the renderer and the tests ----------
export const truckMatrix = (f: SceneFrame): Mat => T(f.truck.x, 0, TRUCK_Z);
/** Heading h faces (cos h, 0, sin h). RY(a) turns +x toward +z, so the machine matrix is RY(h). */
export const stackerMatrix = (f: SceneFrame): Mat => chain(T(f.rs.x, 0, f.rs.z), RY(f.rs.heading));
export const spreaderMatrix = (f: SceneFrame): Mat => {
  const tip = tipLocal(f.rs.pose);
  return chain(stackerMatrix(f), T(tip[0], tip[1], tip[2]));
};
/** Container placement: its local origin is the centre of its floor. */
export const boxOnTruck = (f: SceneFrame): Mat => chain(truckMatrix(f), T(GEO.truck.boxAt, GEO.truck.deck, 0));
export const boxOnSpreader = (f: SceneFrame): Mat => chain(spreaderMatrix(f), T(0, -GEO.rs.drop - GEO.box.H, 0), RY(90));
let placed: Mat | null = null;
export const boxPlaced = (): Mat => (placed ??= boxOnSpreader(frameAt(RELEASE_AT)));
export function boxMatrix(f: SceneFrame): Mat {
  return f.box === 'truck' ? boxOnTruck(f) : f.box === 'stacker' ? boxOnSpreader(f) : boxPlaced();
}
export const boxCentre = (m: Mat): V3 => pt(m, [0, GEO.box.H / 2, 0]);

// ---------- what the app records ----------
export interface SceneEvent {
  at: number;
  minutes: number; // after the truck reached the gate
  short: string;
  title: string;
  detail: string;
}
export const EVENTS: readonly SceneEvent[] = [
  { at: 3.4, minutes: 0, short: 'Gate in', title: 'Gate in', detail: 'Gate 1, truck MH 04 KX 2231' },
  { at: 5.0, minutes: 0, short: 'OCR', title: 'OCR verified', detail: 'CFSU 482901 6, 98.6% match' },
  { at: 9.0, minutes: 2, short: 'Task', title: 'Task assigned', detail: 'TSK-001624 to reach stacker RS-02' },
  { at: PICK_AT, minutes: 4, short: 'Picked', title: 'Picked from truck', detail: 'RS-02 at Bay 2' },
  { at: 17.0, minutes: 5, short: 'Truck out', title: 'Truck gate out', detail: 'MH 04 KX 2231, empty' },
  { at: RELEASE_AT, minutes: 9, short: 'Stacked', title: 'Placed in yard', detail: 'Block C, row 04, tier 4' },
];

export type Tone = 'neutral' | 'info' | 'warn' | 'ok';
export interface SceneStatus {
  label: string;
  tone: Tone;
  location: string;
}
const STATUSES: readonly (SceneStatus & { from: number })[] = [
  { from: 0, label: 'Arriving', tone: 'neutral', location: 'Approaching Gate 1' },
  { from: 3.4, label: 'At gate', tone: 'info', location: 'Gate 1, OCR lane' },
  { from: 5.9, label: 'To unloading bay', tone: 'info', location: 'Yard road' },
  { from: 9.0, label: 'Waiting for pick', tone: 'warn', location: 'Bay 2' },
  { from: PICK_AT, label: 'On reach stacker', tone: 'warn', location: 'RS-02, to Block C' },
  { from: RELEASE_AT, label: 'In yard', tone: 'ok', location: 'C-04-04' },
];

const wrap = (time: number) => ((time % LOOP) + LOOP) % LOOP;
export function stageAt(time: number): number {
  const t = wrap(time);
  return EVENTS.filter((e) => e.at <= t).length;
}
export function statusAt(time: number): SceneStatus {
  const t = wrap(time);
  const s = [...STATUSES].reverse().find((x) => x.from <= t) ?? STATUSES[0];
  return { label: s.label, tone: s.tone, location: s.location };
}
/** 0 at the first step, 1 at the last; moves smoothly between steps. */
export function progressAt(time: number): number {
  const t = wrap(time);
  const n = EVENTS.length - 1;
  if (t <= EVENTS[0].at) return 0;
  for (let i = 0; i < n; i++) {
    const a = EVENTS[i].at, b = EVENTS[i + 1].at;
    if (t < b) return (i + (t - a) / (b - a)) / n;
  }
  return 1;
}
