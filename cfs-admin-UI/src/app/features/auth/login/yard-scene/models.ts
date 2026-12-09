import { Decor, Face, box, ground, wheel } from './engine';

/** Shared geometry the timeline also needs. 19 units per metre. */
export const GEO = {
  box: { L: 232, H: 55, D: 46 }, // 40 ft high cube
  truck: { boxAt: 119, deck: 34, length: 338, lane: 100, wheelR: 10.5 },
  rs: { pivot: [-85, 80, -12] as const, drop: 28, front: 94, wheelF: 17.5, wheelR: 14, cylBase: [24, 34, -12] as const, cylEye: 95 },
  gate: { ocrX: 225, barrierX: 453 },
};

const GLASS = '#7d9fbf';
const GLASS_GLOW = '#ffd58a';

// ---------- Container ----------

export function containerFaces(node: string, color: string, code: string): Face[] {
  const { L, H, D } = GEO.box;
  const out: Face[] = [];
  const side = (): Decor[] => [
    { k: 'ribs', u: 6, v: 3, w: L - 12, h: H - 6, step: 5.6, c: '#000000', a: 0.14 },
    { k: 'rect', u: 0, v: 0, w: L, h: 3, c: '#000000', a: 0.18 },
    { k: 'rect', u: 0, v: H - 3, w: L, h: 3, c: '#000000', a: 0.28 },
    { k: 'rect', u: 0, v: 0, w: 5, h: H, c: '#000000', a: 0.16 },
    { k: 'rect', u: L - 5, v: 0, w: 5, h: H, c: '#000000', a: 0.16 },
    { k: 'text', u: L - 12, v: 11, text: code, size: 7.2, c: '#ffffff', a: 0.92, align: 'right' },
    { k: 'text', u: L - 12, v: 20, text: '45G1', size: 5.2, c: '#ffffff', a: 0.8, align: 'right' },
    { k: 'rect', u: 14, v: 40, w: 22, h: 8, c: '#ffffff', a: 0.14 },
  ];
  const doors: Decor[] = [
    { k: 'rect', u: 0, v: 0, w: D, h: H, c: '#000000', a: 0.06 },
    { k: 'line', pts: [D / 2, 3, D / 2, H - 3], lw: 0.8, c: '#000000', a: 0.5 },
    ...[6, 16, 30, 40].map((x): Decor => ({ k: 'line', pts: [x, 4, x, H - 4], lw: 1.1, c: '#c8ccd0', a: 0.9 })),
    { k: 'rect', u: 13, v: 26, w: 6, h: 2, c: '#c8ccd0' },
    { k: 'rect', u: 27, v: 26, w: 6, h: 2, c: '#c8ccd0' },
    { k: 'text', u: D / 2, v: 9, text: code.slice(0, 4), size: 5, c: '#ffffff', a: 0.85, align: 'center' },
    { k: 'rect', u: 0, v: 0, w: 3, h: H, c: '#000000', a: 0.2 },
    { k: 'rect', u: D - 3, v: 0, w: 3, h: H, c: '#000000', a: 0.2 },
  ];
  box(out, -L / 2, L / 2, 0, H, -D / 2, D / 2, {
    node,
    c: color,
    d: {
      pz: side(),
      nz: side(),
      nx: doors,
      px: [{ k: 'ribs', u: 4, v: 3, w: D - 8, h: H - 6, step: 4.5, c: '#000000', a: 0.14 }],
      py: [
        { k: 'ribs', u: 4, v: 0, w: L - 8, h: D, step: 9, c: '#ffffff', a: 0.08 },
        { k: 'rect', u: 0, v: 0, w: 5, h: 5, c: '#000000', a: 0.3 },
        { k: 'rect', u: L - 5, v: 0, w: 5, h: 5, c: '#000000', a: 0.3 },
        { k: 'rect', u: 0, v: D - 5, w: 5, h: 5, c: '#000000', a: 0.3 },
        { k: 'rect', u: L - 5, v: D - 5, w: 5, h: 5, c: '#000000', a: 0.3 },
      ],
    },
    only: ['pz', 'nz', 'px', 'nx', 'py'],
  });
  return out;
}

// ---------- Truck: cab-over tractor and 40 ft skeletal trailer, facing +x, trailer rear at x = 0 ----------

export const TRUCK_WHEELS: { x: number; z: number; w: number; dual: boolean }[] = [
  ...[26, 50, 74, 222, 246].flatMap((x) => [{ x, z: 16, w: 16, dual: true }, { x, z: -16, w: 16, dual: true }]),
  { x: 306, z: 19, w: 10, dual: false },
  { x: 306, z: -19, w: 10, dual: false },
];

export function truckFaces(): Face[] {
  const out: Face[] = [];
  const node = 'truck';
  const FRAME = '#2e343c', DARK = '#202429', CAB = '#eef1f4', NAVY = '#0f2851', STEEL = '#9aa4af';
  const tape: Decor[] = [];
  for (let x = 4; x < 236; x += 18) tape.push({ k: 'rect', u: x, v: 1.5, w: 8, h: 2.5, c: (x / 18) % 2 < 1 ? '#d23b2f' : '#f4f4f4' });

  // trailer
  box(out, 0, 238, 24, 33, -15, -9, { node, c: FRAME });
  box(out, 0, 238, 24, 33, 9, 15, { node, c: FRAME });
  box(out, 0, 238, 27, 33, 19, 24, { node, c: '#3a4048', d: { pz: tape } });
  box(out, 0, 238, 27, 33, -24, -19, { node, c: '#3a4048' });
  for (const x of [30, 110, 190]) box(out, x, x + 4, 26, 31, -19, 19, { node, c: FRAME });
  box(out, 196, 238, 31, 35, -15, 15, { node, c: FRAME });
  for (const x of [2, 230]) for (const z of [16, -22]) box(out, x, x + 6, 33, 35, z, z + 6, { node, c: '#c9a227' });
  box(out, -3, 2, 13, 27, -23, 23, {
    node, c: '#3a4048',
    d: { pz: [{ k: 'rect', u: 0, v: 2, w: 5, h: 4, c: '#c0392b', glow: '#ff4a3d' }] },
  });
  for (const z of [10, -15]) box(out, 148, 153, 6, 26, z, z + 5, { node, c: '#4a525c' });
  for (const z of [8, -17]) box(out, 144, 157, 3, 6, z, z + 9, { node, c: '#4a525c' });
  box(out, 12, 90, 22, 25, 6, 25, { node, c: DARK });
  box(out, 12, 90, 22, 25, -25, -6, { node, c: DARK });
  box(out, 91, 93, 7, 22, 8, 24, { node, c: '#15181b', d: { pz: [{ k: 'rect', u: 0, v: 11, w: 2, h: 3, c: '#f4f4f4' }] } });
  box(out, 100, 186, 12, 15, 22, 24, { node, c: STEEL });
  box(out, 100, 186, 18, 20, 22, 24, { node, c: STEEL });
  box(out, 160, 182, 14, 24, 14, 22, { node, c: '#3a4048', d: { pz: [{ k: 'rect', u: 9, v: 4, w: 4, h: 2, c: STEEL }] } });

  // tractor chassis and running gear
  box(out, 196, 330, 16, 26, -15, -10, { node, c: FRAME });
  box(out, 196, 330, 16, 26, 10, 15, { node, c: FRAME });
  box(out, 206, 232, 26, 31, -14, 14, { node, c: '#1f2328', d: { py: [{ k: 'circle', u: 13, v: 14, r: 6, c: '#3a4048' }] } });
  box(out, 240, 268, 26, 29, -14, 14, { node, c: '#3a4048' });
  box(out, 252, 276, 12, 26, 14, 23, {
    node, c: '#c9d1da',
    d: { pz: [{ k: 'rect', u: 5, v: 0, w: 1.5, h: 14, c: '#6b7580' }, { k: 'rect', u: 18, v: 0, w: 1.5, h: 14, c: '#6b7580' }, { k: 'circle', u: 21, v: 3, r: 1.6, c: '#6b7580' }] },
  });
  box(out, 252, 276, 14, 24, -23, -14, { node, c: STEEL });
  box(out, 278, 292, 10, 26, 15, 24, {
    node, c: '#2a2f36',
    d: { pz: [{ k: 'rect', u: 1, v: 3, w: 12, h: 1.5, c: STEEL }, { k: 'rect', u: 1, v: 9, w: 12, h: 1.5, c: STEEL }] },
  });
  box(out, 208, 258, 22, 25, 8, 25, { node, c: DARK });
  box(out, 208, 258, 22, 25, -25, -8, { node, c: DARK });
  box(out, 294, 318, 24, 27, 13, 25, { node, c: CAB });
  box(out, 294, 318, 24, 27, -25, -13, { node, c: CAB });

  // cab
  const cabSide = (near: boolean): Decor[] => [
    { k: 'rect', u: 0, v: 30, w: 62, h: 4, c: NAVY },
    { k: 'rect', u: 0, v: 35, w: 62, h: 1.2, c: '#f2b33d' },
    { k: 'rect', u: near ? 33 : 4, v: 6, w: 25, h: 16, c: GLASS, glow: GLASS_GLOW },
    { k: 'line', pts: near ? [33, 6, 58, 6] : [4, 6, 29, 6], lw: 1, c: '#000000', a: 0.25 },
    { k: 'rect', u: near ? 6 : 38, v: 8, w: 18, h: 10, c: GLASS, glow: GLASS_GLOW },
    { k: 'line', pts: near ? [30, 4, 60, 4, 60, 50, 30, 50, 30, 4] : [2, 4, 32, 4, 32, 50, 2, 50, 2, 4], lw: 0.7, c: '#aab4bf' },
    { k: 'rect', u: near ? 34 : 24, v: 26, w: 5, h: 1.6, c: '#7d8792' },
    { k: 'line', pts: near ? [31, 18, 31, 40] : [31, 18, 31, 40], lw: 1, c: '#7d8792' },
    { k: 'text', u: near ? 46 : 16, v: 43, text: 'CFS 17', size: 4.6, c: NAVY, align: 'center' },
    { k: 'rect', u: near ? 40 : 8, v: 47, w: 14, h: 2, c: '#3a4048' },
    { k: 'rect', u: near ? 24 : 16, v: 47, w: 22, h: 5, c: DARK },
  ];
  box(out, 270, 332, 26, 78, -24, 24, {
    node, c: CAB,
    fc: { py: '#dfe4ea' },
    d: {
      pz: cabSide(true),
      nz: cabSide(false),
      px: [
        { k: 'rect', u: 3, v: 4, w: 42, h: 19, c: GLASS, glow: GLASS_GLOW },
        { k: 'line', pts: [24, 4, 24, 23], lw: 1.2, c: '#dfe4ea' },
        { k: 'line', pts: [8, 22, 20, 15], lw: 0.8, c: '#2a2f36' },
        { k: 'line', pts: [28, 22, 40, 15], lw: 0.8, c: '#2a2f36' },
        { k: 'rect', u: 0, v: 30, w: 48, h: 4, c: NAVY },
        { k: 'rect', u: 12, v: 36, w: 24, h: 10, c: '#2a3038' },
        { k: 'ribs', u: 13, v: 37, w: 22, h: 8, step: 2.2, c: '#5d6670', across: true },
        { k: 'circle', u: 24, v: 33, r: 1.6, c: '#c9d1da' },
        { k: 'rect', u: 2, v: 42, w: 8, h: 5, c: '#e8eef4', glow: '#fff6d0' },
        { k: 'rect', u: 38, v: 42, w: 8, h: 5, c: '#e8eef4', glow: '#fff6d0' },
        { k: 'rect', u: 2, v: 47.5, w: 3, h: 2, c: '#f2a33d', glow: '#ffb347' },
        { k: 'rect', u: 43, v: 47.5, w: 3, h: 2, c: '#f2a33d', glow: '#ffb347' },
      ],
      py: [{ k: 'rect', u: 24, v: 18, w: 14, h: 12, c: '#c6ccd3' }],
    },
  });
  box(out, 272, 302, 78, 90, -21, 21, { node, c: CAB, fc: { py: '#dfe4ea' }, d: { pz: [{ k: 'rect', u: 0, v: 8, w: 30, h: 2, c: NAVY }] } });
  box(out, 330, 334, 68, 72, -23, 23, { node, c: '#2a3038' });
  box(out, 330, 338, 10, 26, -25, 25, {
    node, c: STEEL,
    d: {
      px: [
        { k: 'rect', u: 4, v: 4, w: 6, h: 4, c: '#e8eef4', glow: '#fff6d0' },
        { k: 'rect', u: 40, v: 4, w: 6, h: 4, c: '#e8eef4', glow: '#fff6d0' },
        { k: 'rect', u: 17, v: 8, w: 16, h: 5, c: '#f5f5f5' },
        { k: 'text', u: 25, v: 10.6, text: 'MH 04 KX 2231', size: 2.3, c: '#111111', align: 'center' },
      ],
    },
  });
  for (const [z0, z1, m0, m1] of [[24, 31, 30, 33], [-31, -24, -33, -30]]) {
    box(out, 330, 333, 60, 62, z0, z1, { node, c: '#2a3038' });
    box(out, 327, 333, 44, 62, m0, m1, { node, c: '#2a3038', d: { pz: [{ k: 'rect', u: 1, v: 1, w: 4, h: 15, c: '#9fb6cc', a: 0.6 }] } });
  }
  box(out, 262, 266, 26, 98, 17, 21, { node, c: '#c3cbd3', d: { pz: [{ k: 'rect', u: 0, v: 0, w: 1, h: 72, c: '#ffffff', a: 0.5 }] } });
  box(out, 261, 267, 96, 99, 16, 22, { node, c: '#8a939d' });
  box(out, 264, 270, 40, 86, -22, -17, { node, c: '#2a3038' });

  TRUCK_WHEELS.forEach((w, i) => wheel(out, `tw${i}`, GEO.truck.wheelR, w.w, { dual: w.dual }));
  return out;
}

// ---------- Reach stacker RS-02, facing +x, turn centre at the origin, cab on the +z side ----------

export const RS_WHEELS = [
  { node: 'rwFL', x: 60, z: 27, r: GEO.rs.wheelF, w: 26, steer: false },
  { node: 'rwFR', x: 60, z: -27, r: GEO.rs.wheelF, w: 26, steer: false },
  { node: 'rwRL', x: -60, z: 28, r: GEO.rs.wheelR, w: 16, steer: true },
  { node: 'rwRR', x: -60, z: -28, r: GEO.rs.wheelR, w: 16, steer: true },
];

const Y = '#f2b12f', YD = '#d8961c', DK = '#262b31', GR = '#5d6670';

/** Body, wheels and lift cylinder: drawn before the truck. */
export function stackerBodyFaces(): Face[] {
  const out: Face[] = [];
  const node = 'rs';
  const stripes = (u: number, v: number, n: number): Decor[] =>
    Array.from({ length: n }, (_, i): Decor => ({ k: 'rect', u: u + i * 6, v, w: 3, h: 10, c: i % 2 ? '#1d2126' : '#1d2126', a: 0.85 }));

  box(out, -95, 88, 12, 34, -24, 24, {
    node, c: Y,
    d: {
      pz: [
        { k: 'rect', u: 0, v: 16, w: 183, h: 6, c: DK, a: 0.75 },
        { k: 'line', pts: [0, 10, 183, 10], lw: 0.6, c: '#000000', a: 0.3 },
        ...stripes(160, 3, 4),
        { k: 'rect', u: 104, v: 4, w: 14, h: 7, c: GR },
      ],
      nz: [{ k: 'rect', u: 0, v: 16, w: 183, h: 6, c: DK, a: 0.75 }, ...stripes(6, 3, 4)],
    },
  });
  box(out, -90, 84, 6, 12, -20, 20, { node, c: DK });
  box(out, 52, 68, 10, 22, -40, 40, { node, c: DK });
  box(out, 38, 84, 34, 37, 13, 42, { node, c: DK });
  box(out, 38, 84, 34, 37, -42, -13, { node, c: DK });
  box(out, 80, 84, 24, 37, 13, 42, { node, c: DK });
  box(out, 80, 84, 24, 37, -42, -13, { node, c: DK });
  box(out, 86, 94, 12, 30, -26, 26, {
    node, c: DK,
    d: {
      px: [
        { k: 'rect', u: 4, v: 4, w: 9, h: 5, c: '#e8eef4', glow: '#fff6d0' },
        { k: 'rect', u: 39, v: 4, w: 9, h: 5, c: '#e8eef4', glow: '#fff6d0' },
        ...stripes(16, 6, 4),
      ],
    },
  });

  // counterweight, engine, tower
  const cw: Decor[] = [
    { k: 'line', pts: [0, 18, 80, 18], lw: 0.8, c: '#000000', a: 0.3 },
    { k: 'line', pts: [0, 36, 80, 36], lw: 0.8, c: '#000000', a: 0.3 },
    { k: 'text', u: 20, v: 27, text: 'RS-02', size: 9, c: DK, weight: 800, align: 'center' },
    { k: 'rect', u: 1.5, v: 4, w: 4, h: 7, c: '#c0392b', glow: '#ff4a3d' },
    { k: 'rect', u: 0, v: 46, w: 40, h: 8, c: DK, a: 0.6 },
  ];
  box(out, -110, -70, 12, 66, -40, 40, {
    node, c: YD,
    d: {
      pz: cw,
      nz: cw,
      nx: [
        { k: 'ribs', u: 16, v: 8, w: 48, h: 24, step: 3, c: '#1d2126', a: 0.7, across: true },
        { k: 'rect', u: 4, v: 6, w: 6, h: 9, c: '#c0392b', glow: '#ff4a3d' },
        { k: 'rect', u: 70, v: 6, w: 6, h: 9, c: '#c0392b', glow: '#ff4a3d' },
        ...stripes(4, 40, 12),
      ],
    },
  });
  box(out, -108, -72, 66, 70, -36, 36, { node, c: Y });
  box(out, -70, -18, 34, 58, -34, 6, {
    node, c: Y,
    d: {
      pz: [{ k: 'ribs', u: 8, v: 5, w: 36, h: 12, step: 3, c: '#000000', a: 0.3, across: true }, { k: 'line', pts: [0, 22, 52, 22], lw: 0.6, c: '#000000', a: 0.3 }],
      py: [{ k: 'line', pts: [4, 20, 48, 20], lw: 0.6, c: '#000000', a: 0.3 }],
    },
  });
  box(out, -66, -24, 34, 50, 10, 34, {
    node, c: Y,
    d: { pz: [{ k: 'rect', u: 6, v: 4, w: 3, h: 8, c: '#7fb3d5' }, { k: 'rect', u: 14, v: 4, w: 20, h: 6, c: '#ffffff', a: 0.7 }] },
  });
  box(out, -44, -40, 58, 82, -28, -24, { node, c: DK });
  box(out, -104, -66, 34, 86, -26, 2, {
    node, c: YD,
    d: { pz: [{ k: 'circle', u: 19, v: 6, r: 4, c: DK }, { k: 'line', pts: [4, 14, 34, 14], lw: 0.6, c: '#000000', a: 0.3 }] },
  });

  // cab: glass all round, roof, beacon, lights, ladder, mirrors
  const glassSide = (w: number): Decor[] => [
    { k: 'rect', u: 3, v: 3, w: w - 6, h: 30, c: GLASS, glow: GLASS_GLOW },
    { k: 'rect', u: 3, v: 36, w: w - 6, h: 18, c: GLASS, glow: GLASS_GLOW },
    { k: 'line', pts: [w * 0.55, 3, w * 0.55, 54], lw: 1.4, c: DK },
    { k: 'line', pts: [6, 6, 16, 30], lw: 1.2, c: '#ffffff', a: 0.35 },
  ];
  box(out, -14, 30, 34, 92, 6, 40, {
    node, c: DK,
    d: {
      px: [
        { k: 'rect', u: 2.5, v: 3, w: 29, h: 51, c: GLASS, glow: GLASS_GLOW },
        { k: 'line', pts: [6, 8, 14, 40], lw: 1.2, c: '#ffffff', a: 0.35 },
        { k: 'line', pts: [10, 50, 24, 40], lw: 0.8, c: DK },
      ],
      pz: [...glassSide(44), { k: 'rect', u: 30, v: 26, w: 4, h: 1.6, c: '#a3adb8' }],
      nz: glassSide(44),
      nx: [{ k: 'rect', u: 3, v: 3, w: 28, h: 30, c: GLASS, glow: GLASS_GLOW }],
    },
  });
  box(out, -16, 32, 92, 96, 4, 42, { node, c: Y, d: { py: [{ k: 'rect', u: 14, v: 10, w: 18, h: 16, c: '#000000', a: 0.12 }] } });
  box(out, 6, 12, 96, 103, 20, 26, { node, c: '$beacon' });
  for (const z of [8, 34]) box(out, 28, 33, 93, 97, z, z + 4, { node, c: '#d9dee3', d: { px: [{ k: 'rect', u: 0.5, v: 0.5, w: 3, h: 3, c: '#f4f6f8', glow: '#fff6d0' }] } });
  box(out, 31, 38, 14, 34, 34, 42, {
    node, c: DK,
    d: { pz: [4, 10, 16].map((v): Decor => ({ k: 'rect', u: 0.5, v, w: 6, h: 1.2, c: '#a3adb8' })) },
  });
  box(out, 31, 33, 34, 74, 41, 43, { node, c: Y });
  box(out, 30, 40, 80, 82, 40, 42, { node, c: DK });
  box(out, 38, 41, 68, 84, 42, 47, { node, c: DK, d: { px: [{ k: 'rect', u: 0.5, v: 1, w: 4, h: 14, c: '#9fb6cc', a: 0.6 }] } });

  for (const w of RS_WHEELS) wheel(out, w.node, w.r, w.w, { dual: !w.steer, n: 16, bolts: 8 });

  // lift cylinder: the barrel is fixed to the chassis, the chrome rod (node scaled to length) runs up to the boom
  box(out, 0, 55, -5, 5, -6, 6, { node: 'cyl', c: GR, d: { pz: [{ k: 'rect', u: 0, v: 0, w: 55, h: 1.5, c: '#ffffff', a: 0.25 }] } });
  box(out, 0, 1, -3, 3, -4, 4, { node: 'rod', c: '#d5dbe2' });
  return out;
}

/** Boom, telescopic jib and spreader: drawn after the truck (they are always above it). */
export function stackerBoomFaces(): Face[] {
  const out: Face[] = [];
  box(out, -14, 150, -11, 11, -10, 10, {
    node: 'boom', c: Y,
    d: {
      pz: [
        { k: 'line', pts: [10, 4, 160, 4], lw: 1.2, c: DK, a: 0.8 },
        { k: 'line', pts: [10, 7, 160, 7], lw: 1.2, c: DK, a: 0.6 },
        { k: 'rect', u: 150, v: 0, w: 14, h: 22, c: '#000000', a: 0.12 },
        { k: 'text', u: 80, v: 15, text: '45 t', size: 6, c: DK, align: 'center' },
      ],
      nz: [{ k: 'line', pts: [4, 5, 154, 5], lw: 1.2, c: DK, a: 0.8 }],
      py: [{ k: 'line', pts: [10, 6, 160, 6], lw: 1, c: DK, a: 0.7 }, { k: 'line', pts: [10, 14, 160, 14], lw: 1, c: DK, a: 0.7 }],
    },
  });
  box(out, -8, 8, -8, 8, -13, 13, { node: 'boom', c: DK });
  box(out, -150, 0, -8, 8, -8, 8, { node: 'jib', c: YD, d: { pz: [{ k: 'line', pts: [0, 3, 150, 3], lw: 0.8, c: '#000000', a: 0.25 }] } });
  box(out, -4, 10, -13, 9, -12, 12, { node: 'jib', c: DK });

  const node = 'spr';
  box(out, -4, 4, -6, 0, -4, 4, { node, c: DK });
  box(out, -10, 10, -14, -6, -10, 10, { node, c: DK, d: { pz: [{ k: 'circle', u: 10, v: 4, r: 2.5, c: GR }] } });
  box(out, -9, 9, -24, -14, -100, 100, {
    node, c: Y,
    d: {
      px: [{ k: 'line', pts: [40, 0, 40, 10], lw: 0.8, c: '#000000', a: 0.4 }, { k: 'line', pts: [160, 0, 160, 10], lw: 0.8, c: '#000000', a: 0.4 }, { k: 'text', u: 100, v: 5.4, text: 'RS-02', size: 5.5, c: DK, align: 'center' }],
      nx: [{ k: 'line', pts: [40, 0, 40, 10], lw: 0.8, c: '#000000', a: 0.4 }, { k: 'line', pts: [160, 0, 160, 10], lw: 0.8, c: '#000000', a: 0.4 }],
    },
  });
  box(out, -7, 7, -23, -15, -116, -100, { node, c: YD });
  box(out, -7, 7, -23, -15, 100, 116, { node, c: YD });
  for (const [z0, z1] of [[-118, -108], [108, 118]]) {
    const lamp: Decor[] = [{ k: 'circle', u: 21, v: 4, r: 2.4, c: '$lock', glow: '$lock' } as Decor];
    box(out, -21, 21, -28, -20, z0, z1, { node, c: DK, d: { px: lamp, nx: lamp, pz: [{ k: 'circle', u: 5, v: 4, r: 2.4, c: '$lock' }] } });
  }
  return out;
}

// ---------- The yard ----------

export interface StackSpec {
  x: number;
  z: number;
  tiers: string[];
}

const BOX_COLOURS = ['#b9532e', '#27466f', '#2c7378', '#c39a58', '#7a8593', '#4f7a46', '#4f84b3', '#8f3f3f', '#c7ccd2'];
const CODES = ['PCFU 120934 5', 'TGXU 556102 3', 'YRDU 773018 2', 'CFSU 230997 1', 'HBLU 840226 7', 'SKYU 301884 9', 'OCNU 628410 4', 'BRWU 190552 6'];

export const STACKS: StackSpec[] = [
  { x: -150, z: -330, tiers: ['#7a8593', '#c39a58'] },
  { x: 520, z: -330, tiers: ['#27466f', '#2c7378'] },
  { x: 762, z: -330, tiers: ['#c7ccd2'] },
  { x: 520, z: -390, tiers: ['#b9532e', '#4f84b3', '#7a8593'] },
  { x: 762, z: -390, tiers: ['#4f7a46', '#c39a58'] },
  { x: 1000, z: -330, tiers: ['#27466f', '#c39a58', '#4f7a46'] },
  { x: 1242, z: -330, tiers: ['#7a8593', '#b9532e'] },
  { x: 1000, z: -390, tiers: ['#8f3f3f', '#2c7378'] },
  { x: 1242, z: -390, tiers: ['#c7ccd2', '#4f84b3', '#27466f', '#c39a58'] },
  { x: 1700, z: -330, tiers: ['#2c7378', '#27466f', '#7a8593'] }, // Block C, row 04: three high, the container goes on as tier 4
  { x: 1942, z: -330, tiers: ['#c39a58', '#4f84b3', '#7a8593'] },
  { x: 2184, z: -330, tiers: ['#b9532e'] },
  { x: 1700, z: -390, tiers: ['#4f7a46', '#7a8593', '#b9532e'] },
  { x: 1942, z: -390, tiers: ['#27466f', '#c7ccd2', '#2c7378', '#8f3f3f'] },
  { x: 2184, z: -390, tiers: ['#c39a58', '#4f84b3'] },
  { x: 2426, z: -330, tiers: ['#7a8593', '#2c7378', '#c39a58'] },
];
export const TARGET_STACK = STACKS[9];

export const MASTS = [560, 1240, 1980, 2560].map((x) => ({ x, z: -250, h: 230 }));

/** Everything that never moves and sits behind the vehicles. Node 'world' is the identity. */
export function yardBackFaces(): { ground: Face[]; things: Face[] } {
  const g: Face[] = [];
  const joints: Decor[] = [];
  for (let x = 0; x <= 3400; x += 120) joints.push({ k: 'line', pts: [x, 0, x, 890], lw: 0.8, c: '#000000', a: 0.07 });
  for (let z = 0; z <= 890; z += 60) joints.push({ k: 'line', pts: [0, z, 3400, z], lw: 0.8, c: '#000000', a: 0.07 });
  ground(g, -400, 3000, -470, 420, '#b9bec4', joints);
  const road: Decor[] = [
    { k: 'line', pts: [0, 3, 3400, 3], lw: 1.6, c: '#f4f6f8', a: 0.85 },
    { k: 'line', pts: [0, 73, 3400, 73], lw: 1.6, c: '#f4f6f8', a: 0.85 },
    { k: 'rect', u: 842, v: 4, w: 4, h: 68, c: '#f4f6f8' },
    { k: 'line', pts: [1036, 6, 1384, 6, 1384, 70, 1036, 70, 1036, 6], lw: 1.6, c: '#f2cf6b', dash: [10, 6] },
    { k: 'text', u: 1392, v: 60, text: 'BAY 2', size: 11, c: '#f2cf6b' },
    { k: 'text', u: 470, v: 52, text: 'IN', size: 13, c: '#f4f6f8', a: 0.8 },
  ];
  ground(g, -400, 3000, 62, 138, '#5f6670', road);
  ground(g, 560, 3000, 250, 340, '#aeb4ba', [
    { k: 'line', pts: [0, 1, 2440, 1], lw: 1.2, c: '#f2cf6b', a: 0.8, dash: [14, 10] },
    { k: 'line', pts: [0, 89, 2440, 89], lw: 1.2, c: '#f2cf6b', a: 0.8, dash: [14, 10] },
  ]);

  const t: Face[] = [];
  const node = 'world';
  // stacks
  let i = 0;
  for (const s of STACKS) {
    s.tiers.forEach((c, k) => {
      const faces = containerFaces('world', c, CODES[i++ % CODES.length]);
      for (const f of faces) t.push({ ...f, o: [f.o[0] + s.x, f.o[1] + k * GEO.box.H, f.o[2] + s.z] });
    });
  }
  // light masts
  for (const m of MASTS) {
    box(t, m.x - 3, m.x + 3, 0, m.h, m.z - 3, m.z + 3, { node, c: '#8593a3' });
    box(t, m.x - 18, m.x + 18, m.h - 4, m.h + 6, m.z - 6, m.z + 6, {
      node, c: '#5d6670',
      d: { pz: [0, 1, 2, 3].map((j): Decor => ({ k: 'rect', u: 3 + j * 8.5, v: 3, w: 6, h: 5, c: '#e8ecf0', glow: '#fff2c4' })) },
    });
  }
  // block signs
  for (const [x, label] of [[1352, 'BLOCK A'], [1500, 'BLOCK C']] as const) {
    box(t, x, x + 3, 0, 70, -262, -259, { node, c: '#8593a3' });
    box(t, x - 30, x + 33, 70, 86, -263, -259, { node, c: '#0f2851', d: { pz: [{ k: 'text', u: 31.5, v: 8.5, text: label, size: 8, c: '#ffffff', align: 'center' }] } });
  }
  // fence
  const mesh: Decor[] = [];
  for (let x = 0; x < 3400; x += 10) mesh.push({ k: 'line', pts: [x, 2, x, 40], lw: 0.5, c: '#000000', a: 0.18 });
  box(t, -400, 3000, 0, 40, -472, -470, { node, c: '#9aa5b1', only: ['pz'], d: { pz: mesh }, bias: -500 });
  for (let x = -400; x <= 3000; x += 120) box(t, x, x + 3, 0, 44, -474, -470, { node, c: '#7d8792' });

  // gate: rear posts, OCR side poles, booth
  for (const x of [120, 410]) {
    box(t, x, x + 10, 0, GATE_H, 40, 50, { node, c: '#d8dee5', d: { pz: hazard(10) } });
    box(t, x - 10, x + 20, 0, 4, 32, 56, { node, c: '#f2cf6b' });
  }
  box(t, 300, 362, 0, 56, -26, 24, {
    node, c: '#f1f3f5',
    d: {
      pz: [
        { k: 'rect', u: 6, v: 14, w: 32, h: 18, c: GLASS, glow: GLASS_GLOW },
        { k: 'rect', u: 44, v: 16, w: 12, h: 40, c: '#c0c8d0' },
        { k: 'text', u: 22, v: 7, text: 'SECURITY', size: 5, c: '#0f2851', align: 'center' },
      ],
    },
    glass: [],
  });
  box(t, 296, 366, 56, 61, -30, 28, { node, c: '#0f2851' });
  return { ground: g, things: t };
}

/** Clear height of Gate 1: the canopy sits well above the truck's cab and exhaust stack (98). */
const GATE_H = 156;

function hazard(w: number): Decor[] {
  return [0, 1, 2, 3].map((j): Decor => ({ k: 'rect', u: 0, v: GATE_H - 8 - j * 4, w, h: 2, c: j % 2 ? '#1d2126' : '#f2cf6b' }));
}

/** Gate parts in front of the truck lane, plus the canopy over it. */
export function gateFrontFaces(): Face[] {
  const t: Face[] = [];
  const node = 'world';
  for (const x of [120, 410]) {
    box(t, x, x + 10, 0, GATE_H, 150, 160, { node, c: '#d8dee5', d: { pz: hazard(10) } });
    box(t, x - 10, x + 20, 0, 4, 144, 168, { node, c: '#f2cf6b', d: { pz: [0, 1, 2, 3, 4].map((j): Decor => ({ k: 'rect', u: 2 + j * 6, v: 0, w: 3, h: 4, c: '#1d2126' })) } });
  }
  // canopy
  box(t, 100, 440, GATE_H, GATE_H + 10, 30, 172, {
    node, c: '#e9edf1',
    d: { py: Array.from({ length: 8 }, (_, j): Decor => ({ k: 'line', pts: [j * 42 + 21, 0, j * 42 + 21, 142], lw: 0.8, c: '#000000', a: 0.12 })) },
  });
  box(t, 100, 440, GATE_H - 8, GATE_H + 12, 172, 177, {
    node, c: '#0f2851',
    d: {
      pz: [
        { k: 'text', u: 170, v: 10.5, text: 'IN  GATE 1', size: 11, c: '#ffffff', align: 'center' },
        { k: 'rect', u: 8, v: 6, w: 40, h: 8, c: '#f2b33d' },
        { k: 'text', u: 28, v: 10.5, text: 'OCR', size: 6.5, c: '#0f2851', align: 'center' },
        ...Array.from({ length: 6 }, (_, j): Decor => ({ k: 'rect', u: 60 + j * 46, v: 18, w: 18, h: 1.6, c: '#dfe6ee', glow: '#fff6d0' })),
      ],
    },
  });
  // OCR gantry and cameras
  box(t, GEO.gate.ocrX - 4, GEO.gate.ocrX + 4, GATE_H - 12, GATE_H, 40, 160, { node, c: '#3a414b' });
  for (const z of [52, 140]) {
    box(t, GEO.gate.ocrX - 7, GEO.gate.ocrX + 7, GATE_H - 20, GATE_H - 12, z, z + 8, {
      node, c: '#20252b',
      d: { pz: [{ k: 'circle', u: 7, v: 4, r: 2.4, c: '#36c495', glow: '#5ef2b8' }] },
    });
  }
  // barrier housing and signal pole
  box(t, 446, 460, 0, 30, 148, 162, { node, c: '#eef1f4', d: { pz: [{ k: 'rect', u: 0, v: 6, w: 14, h: 4, c: '#e5484d' }] } });
  box(t, 462, 465, 0, 62, 156, 159, { node, c: '#8593a3' });
  return t;
}

/** Signal head (live colours). */
export function signalFaces(): Face[] {
  const t: Face[] = [];
  box(t, 457, 470, 46, 66, 157, 161, {
    node: 'world', c: '#1d2126',
    d: {
      pz: [
        { k: 'circle', u: 6.5, v: 5.5, r: 3.4, c: '$sigRed', glow: '$sigRed' },
        { k: 'circle', u: 6.5, v: 14, r: 3.4, c: '$sigGreen', glow: '$sigGreen' },
      ],
    },
  });
  return t;
}

/** Boom barrier arm, node 'arm' (pivot at the housing, arm along -z when closed). */
export function barrierFaces(): Face[] {
  const t: Face[] = [];
  const stripes: Decor[] = Array.from({ length: 6 }, (_, j): Decor => ({ k: 'rect', u: 0, v: 8 + j * 20, w: 5, h: 10, c: '#e5484d' }));
  box(t, -2.5, 2.5, -2.5, 2.5, -128, 0, {
    node: 'arm', c: '#ffffff',
    d: { py: stripes, pz: [], px: [], nx: [] },
  });
  return t;
}
