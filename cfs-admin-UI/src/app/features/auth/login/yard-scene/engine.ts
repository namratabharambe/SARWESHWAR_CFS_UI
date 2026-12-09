/**
 * A very small 3D renderer for the login yard scene.
 *
 * Models are boxes and wheels made of flat faces. The camera is orthographic, looking along -z and tilted
 * 12 degrees down, so side views stay true (wheels are circles) while turns are real rotations. Every face is
 * drawn with one affine canvas transform, so its decorations (windows, ribs, text, rims) are drawn in the face's
 * own 2D space and follow it through any rotation. Faces are depth-sorted per group (painter's algorithm).
 *
 * World units: 19 per metre. x right, y up, z toward the viewer.
 */

export type V3 = [number, number, number];
export type Mat = readonly number[]; // row-major 3x4

export const I: Mat = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];

export function mul(a: Mat, b: Mat): Mat {
  return [
    a[0] * b[0] + a[1] * b[4] + a[2] * b[8],
    a[0] * b[1] + a[1] * b[5] + a[2] * b[9],
    a[0] * b[2] + a[1] * b[6] + a[2] * b[10],
    a[0] * b[3] + a[1] * b[7] + a[2] * b[11] + a[3],
    a[4] * b[0] + a[5] * b[4] + a[6] * b[8],
    a[4] * b[1] + a[5] * b[5] + a[6] * b[9],
    a[4] * b[2] + a[5] * b[6] + a[6] * b[10],
    a[4] * b[3] + a[5] * b[7] + a[6] * b[11] + a[7],
    a[8] * b[0] + a[9] * b[4] + a[10] * b[8],
    a[8] * b[1] + a[9] * b[5] + a[10] * b[9],
    a[8] * b[2] + a[9] * b[6] + a[10] * b[10],
    a[8] * b[3] + a[9] * b[7] + a[10] * b[11] + a[11],
  ];
}
export const chain = (...ms: Mat[]): Mat => ms.reduce((acc, m) => mul(acc, m), I);
export const T = (x: number, y: number, z: number): Mat => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z];
export const S = (x: number, y: number, z: number): Mat => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0];
const rad = (d: number) => (d * Math.PI) / 180;
/** Yaw: turns +x toward +z, so a heading of h degrees points along (cos h, 0, sin h). */
export function RY(deg: number): Mat {
  const c = Math.cos(rad(deg)), s = Math.sin(rad(deg));
  return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0];
}
/** Turns +x toward +y (a boom raising). */
export function RZ(deg: number): Mat {
  const c = Math.cos(rad(deg)), s = Math.sin(rad(deg));
  return [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0];
}
/** Turns +y toward +z, so an arm along -z raises toward +y. */
export function RX(deg: number): Mat {
  const c = Math.cos(rad(deg)), s = Math.sin(rad(deg));
  return [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0];
}
export const pt = (m: Mat, p: V3): V3 => [
  m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3],
  m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7],
  m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11],
];
export const dir = (m: Mat, v: V3): V3 => [
  m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
  m[4] * v[0] + m[5] * v[1] + m[6] * v[2],
  m[8] * v[0] + m[9] * v[1] + m[10] * v[2],
];

// ---------- Faces ----------

/** A colour, or `$key` to read a live colour (signal lamps, lock lights) from the frame's state. */
export type Paint = string;

export type Decor =
  | { k: 'rect'; u: number; v: number; w: number; h: number; c: Paint; glow?: string; a?: number }
  | { k: 'circle'; u: number; v: number; r: number; c: Paint; glow?: string; a?: number }
  | { k: 'ring'; u: number; v: number; r: number; lw: number; c: Paint; a?: number }
  | { k: 'line'; pts: number[]; lw: number; c: Paint; a?: number; dash?: number[] }
  | { k: 'ribs'; u: number; v: number; w: number; h: number; step: number; c: Paint; a?: number; across?: boolean }
  | { k: 'text'; u: number; v: number; text: string; size: number; c: Paint; weight?: number; align?: CanvasTextAlign; a?: number };

export interface Face {
  node: string;
  o: V3;
  u: V3;
  v: V3;
  w: number;
  h: number;
  n: V3;
  c: Paint;
  disc?: boolean; // a circle of radius w centred on o
  decor?: Decor[];
  bias?: number;
  glass?: boolean; // lit from inside at night
}

type FaceKey = 'px' | 'nx' | 'py' | 'ny' | 'pz' | 'nz';
export interface BoxOpts {
  node: string;
  c: Paint;
  fc?: Partial<Record<FaceKey, Paint>>;
  d?: Partial<Record<FaceKey, Decor[]>>;
  glass?: FaceKey[];
  bias?: number;
  only?: FaceKey[];
}

/** An axis-aligned box. Each face's u runs left to right and v top to bottom as seen from outside. */
export function box(out: Face[], x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, o: BoxOpts): void {
  const W = x1 - x0, H = y1 - y0, D = z1 - z0;
  const faces: Record<FaceKey, Pick<Face, 'o' | 'u' | 'v' | 'w' | 'h' | 'n'>> = {
    pz: { o: [x0, y1, z1], u: [1, 0, 0], v: [0, -1, 0], w: W, h: H, n: [0, 0, 1] },
    nz: { o: [x1, y1, z0], u: [-1, 0, 0], v: [0, -1, 0], w: W, h: H, n: [0, 0, -1] },
    px: { o: [x1, y1, z1], u: [0, 0, -1], v: [0, -1, 0], w: D, h: H, n: [1, 0, 0] },
    nx: { o: [x0, y1, z0], u: [0, 0, 1], v: [0, -1, 0], w: D, h: H, n: [-1, 0, 0] },
    py: { o: [x0, y1, z0], u: [1, 0, 0], v: [0, 0, 1], w: W, h: D, n: [0, 1, 0] },
    ny: { o: [x0, y0, z1], u: [1, 0, 0], v: [0, 0, -1], w: W, h: D, n: [0, -1, 0] },
  };
  for (const k of o.only ?? (Object.keys(faces) as FaceKey[])) {
    out.push({ node: o.node, c: o.fc?.[k] ?? o.c, decor: o.d?.[k], glass: o.glass?.includes(k), bias: o.bias, ...faces[k] });
  }
}

/** A flat patch of ground (y = 0); u runs along x, v along z. */
export function ground(out: Face[], x0: number, x1: number, z0: number, z1: number, c: Paint, decor?: Decor[]): void {
  out.push({ node: 'world', o: [x0, 0, z0], u: [1, 0, 0], v: [0, 0, 1], w: x1 - x0, h: z1 - z0, n: [0, 1, 0], c, decor, bias: -1e6 });
}

export interface WheelOpts {
  tire?: string;
  rim?: string;
  hub?: string;
  n?: number;
  bolts?: number;
  dual?: boolean;
}

/** A wheel around its node's origin, axle along z. Spin it by rotating the node about z. */
export function wheel(out: Face[], node: string, r: number, w: number, o: WheelOpts = {}): void {
  const tire = o.tire ?? '#1c1f23', rim = o.rim ?? '#b8c1cb', hub = o.hub ?? '#6b7580';
  const n = o.n ?? 14, bolts = o.bolts ?? 6;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2, am = (a0 + a1) / 2;
    const p0: V3 = [r * Math.cos(a0), r * Math.sin(a0), -w / 2];
    const p1: V3 = [r * Math.cos(a1), r * Math.sin(a1), -w / 2];
    const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    out.push({
      node, o: p0, u: [0, 0, 1], v: [(p1[0] - p0[0]) / len, (p1[1] - p0[1]) / len, 0], w, h: len,
      n: [Math.cos(am), Math.sin(am), 0], c: i % 2 ? tire : '#25292e',
      decor: o.dual ? [{ k: 'rect', u: w / 2 - 0.8, v: 0, w: 1.6, h: len, c: '#0d0f11' }] : undefined,
    });
  }
  const side: Decor[] = [
    { k: 'ring', u: 0, v: 0, r: r * 0.86, lw: r * 0.05, c: '#000', a: 0.35 },
    { k: 'circle', u: 0, v: 0, r: r * 0.62, c: rim },
    { k: 'ring', u: 0, v: 0, r: r * 0.55, lw: r * 0.06, c: '#000', a: 0.25 },
    { k: 'circle', u: 0, v: 0, r: r * 0.24, c: hub },
  ];
  for (let i = 0; i < bolts; i++) {
    const a = (i / bolts) * Math.PI * 2;
    side.push({ k: 'circle', u: Math.cos(a) * r * 0.38, v: Math.sin(a) * r * 0.38, r: r * 0.06, c: '#3f474f' });
  }
  side.push({ k: 'rect', u: -r * 0.05, v: -r * 0.58, w: r * 0.1, h: r * 0.2, c: '#000', a: 0.35 }); // valve, shows the spin
  out.push({ node, o: [0, 0, w / 2], u: [1, 0, 0], v: [0, -1, 0], w: r, h: r, n: [0, 0, 1], c: tire, disc: true, decor: side });
  out.push({ node, o: [0, 0, -w / 2], u: [-1, 0, 0], v: [0, -1, 0], w: r, h: r, n: [0, 0, -1], c: tire, disc: true, decor: side });
}

// ---------- Camera and light ----------

export const PITCH = 12;
const CP = Math.cos(rad(PITCH)), SP = Math.sin(rad(PITCH));
/** Ground line for z = 0, in view units from the top. */
export const BASE = 360;

export interface View {
  s: number; // device pixels per world unit
  cam: number; // world x at the left edge
  ox?: number; // extra x offset (for caches that start left of the view)
}
export const toScreen = (v: View, p: V3): [number, number] => [
  (p[0] - v.cam - (v.ox ?? 0)) * v.s,
  (BASE - p[1] * CP + p[2] * SP) * v.s,
];
export const depthOf = (p: V3) => p[2] * CP + p[1] * SP;

export interface Light {
  L: V3;
  rgb: [number, number, number];
  amb: number;
  dif: number;
  night: boolean;
}

const rgbCache = new Map<string, [number, number, number]>();
function rgbOf(hex: string): [number, number, number] {
  let c = rgbCache.get(hex);
  if (!c) {
    const h = hex.replace('#', '');
    c = [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
    rgbCache.set(hex, c);
  }
  return c;
}
function lit(hex: string, f: number, light: Light): string {
  const c = rgbOf(hex);
  const r = Math.min(255, (c[0] * f * light.rgb[0]) / 255);
  const g = Math.min(255, (c[1] * f * light.rgb[1]) / 255);
  const b = Math.min(255, (c[2] * f * light.rgb[2]) / 255);
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

export type Nodes = Record<string, Mat | undefined>;
export type Live = Record<string, string>;

interface Item {
  f: Face;
  o: V3;
  u: V3;
  v: V3;
  n: V3;
  d: number;
}

/** Draws one group of faces, back to front. `ctx` must be in device pixels with an identity transform. */
export function drawFaces(ctx: CanvasRenderingContext2D, faces: readonly Face[], nodes: Nodes, view: View, light: Light, live: Live = {}): void {
  const items: Item[] = [];
  for (const f of faces) {
    const m = nodes[f.node];
    if (!m) continue;
    let n = dir(m, f.n);
    const nl = Math.hypot(n[0], n[1], n[2]) || 1;
    n = [n[0] / nl, n[1] / nl, n[2] / nl];
    if (n[1] * SP + n[2] * CP <= 0.002) continue; // facing away
    const o = pt(m, f.o), u = dir(m, f.u), v = dir(m, f.v);
    const c: V3 = f.disc ? o : [o[0] + (u[0] * f.w + v[0] * f.h) / 2, o[1] + (u[1] * f.w + v[1] * f.h) / 2, o[2] + (u[2] * f.w + v[2] * f.h) / 2];
    items.push({ f, o, u, v, n, d: depthOf(c) + (f.bias ?? 0) });
  }
  items.sort((a, b) => a.d - b.d);
  for (const it of items) drawFace(ctx, it, view, light, live);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
}

function drawFace(ctx: CanvasRenderingContext2D, it: Item, view: View, light: Light, live: Live): void {
  const { f, o, u, v, n } = it;
  const s = view.s;
  const [sx, sy] = toScreen(view, o);
  const a = u[0] * s, b = (-u[1] * CP + u[2] * SP) * s, c = v[0] * s, d = (-v[1] * CP + v[2] * SP) * s;
  const area = Math.abs(a * d - b * c);
  if (area < 1e-4) return;
  ctx.setTransform(a, b, c, d, sx, sy);
  const shade = light.amb + light.dif * Math.max(0, n[0] * light.L[0] + n[1] * light.L[1] + n[2] * light.L[2]);
  const paint = (p: Paint) => (p[0] === '$' ? live[p.slice(1)] ?? '#000000' : p);

  ctx.globalAlpha = 1;
  const base = paint(f.c);
  ctx.fillStyle = f.glass && light.night ? '#f3c977' : lit(base, shade, light);
  if (f.disc) {
    ctx.beginPath();
    ctx.arc(0, 0, f.w + 0.15, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillRect(-0.2, -0.2, f.w + 0.4, f.h + 0.4); // a hair of overlap hides seams
  }
  if (!f.decor) return;
  const tiny = area < 0.02 * s * s;
  for (const dc of f.decor) {
    ctx.globalAlpha = dc.a ?? 1;
    const col = paint(dc.c);
    const glowing = light.night && 'glow' in dc && dc.glow;
    const fill = glowing ? paint((dc as { glow: string }).glow) : lit(col, shade, light);
    switch (dc.k) {
      case 'rect':
        ctx.fillStyle = fill;
        ctx.fillRect(dc.u, dc.v, dc.w, dc.h);
        break;
      case 'circle':
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.arc(dc.u, dc.v, dc.r, 0, Math.PI * 2);
        ctx.fill();
        break;
      case 'ring':
        ctx.strokeStyle = fill;
        ctx.lineWidth = dc.lw;
        ctx.beginPath();
        ctx.arc(dc.u, dc.v, dc.r, 0, Math.PI * 2);
        ctx.stroke();
        break;
      case 'line':
        ctx.strokeStyle = fill;
        ctx.lineWidth = dc.lw;
        ctx.setLineDash(dc.dash ?? []);
        ctx.beginPath();
        ctx.moveTo(dc.pts[0], dc.pts[1]);
        for (let i = 2; i < dc.pts.length; i += 2) ctx.lineTo(dc.pts[i], dc.pts[i + 1]);
        ctx.stroke();
        ctx.setLineDash([]);
        break;
      case 'ribs': {
        if (tiny) break;
        ctx.fillStyle = fill;
        if (dc.across) for (let y = dc.v; y < dc.v + dc.h; y += dc.step) ctx.fillRect(dc.u, y, dc.w, dc.step * 0.4);
        else for (let x = dc.u; x < dc.u + dc.w; x += dc.step) ctx.fillRect(x, dc.v, dc.step * 0.4, dc.h);
        break;
      }
      case 'text':
        if (tiny) break;
        ctx.fillStyle = fill;
        ctx.font = `${dc.weight ?? 700} ${dc.size}px Inter, system-ui, sans-serif`;
        ctx.textAlign = dc.align ?? 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(dc.text, dc.u, dc.v);
        break;
    }
  }
  ctx.globalAlpha = 1;
}

/** Soft ground shadow under a footprint (4 ground corners, already in world space). */
export function drawShadow(ctx: CanvasRenderingContext2D, view: View, corners: V3[], alpha: number): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  for (const [grow, a] of [[10, 0.35], [4, 0.6], [0, 1]] as const) {
    const cx = corners.reduce((s, p) => s + p[0], 0) / corners.length;
    const cz = corners.reduce((s, p) => s + p[2], 0) / corners.length;
    ctx.beginPath();
    corners.forEach((p, i) => {
      const dx = p[0] - cx, dz = p[2] - cz, l = Math.hypot(dx, dz) || 1;
      const [x, y] = toScreen(view, [p[0] + (dx / l) * grow, 0, p[2] + (dz / l) * grow]);
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    });
    ctx.closePath();
    ctx.fillStyle = `rgba(16,24,34,${alpha * a * 0.2})`;
    ctx.fill();
  }
}

/** A warm pool of light on the ground (night lamps, headlights). */
export function drawGlow(ctx: CanvasRenderingContext2D, view: View, at: V3, rx: number, rz: number, color: string, alpha: number): void {
  const [x, y] = toScreen(view, at);
  const r = rx * view.s;
  ctx.setTransform(1, 0, 0, (rz * SP) / rx || 1, x, y);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = alpha;
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}
