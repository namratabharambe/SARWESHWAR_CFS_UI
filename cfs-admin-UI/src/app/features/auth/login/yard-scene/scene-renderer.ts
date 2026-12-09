import { BASE, Face, I, Mat, Nodes, RX, RZ, RY, S, T, V3, chain, drawFaces, drawGlow, drawShadow, pt, toScreen, View } from './engine';
import {
  GEO, MASTS, RS_WHEELS, TRUCK_WHEELS,
  barrierFaces, containerFaces, gateFrontFaces, signalFaces, stackerBodyFaces, stackerBoomFaces, truckFaces, yardBackFaces,
} from './models';
import { Palette } from './palette';
import { SceneFrame, boxMatrix, boxPlaced, stackerMatrix, spreaderMatrix, truckMatrix } from './yard-scene.timeline';

export const VIEW_W = 1200;
export const VIEW_H = 440;
const PARALLAX = 0.35;
const YARD_X0 = -400, YARD_X1 = 2800;
const GATE_X0 = 80, GATE_X1 = 500;

/**
 * Draws the yard. Everything that never moves is drawn once into cached layers (far harbour, yard, gate front);
 * each frame only blits those and draws the truck, the reach stacker and the container (a few hundred faces).
 */
export class SceneRenderer {
  private readonly truck = truckFaces();
  private readonly body = stackerBodyFaces();
  private readonly boom = stackerBoomFaces();
  private readonly box = containerFaces('box', '#b9532e', 'CFSU 482901 6');
  private readonly arm = barrierFaces();
  private readonly signal = signalFaces();
  private s = 1;
  private far: HTMLCanvasElement | null = null;
  private yard: HTMLCanvasElement | null = null;
  private gate: HTMLCanvasElement | null = null;

  constructor(
    private readonly sky: HTMLCanvasElement,
    private readonly main: HTMLCanvasElement,
    private palette: Palette,
  ) {}

  /** Size in CSS pixels; rebuilds the cached layers. */
  resize(cssW: number, dpr: number): void {
    this.s = (cssW * dpr) / VIEW_W;
    for (const c of [this.sky, this.main]) {
      c.width = Math.round(VIEW_W * this.s);
      c.height = Math.round(VIEW_H * this.s);
    }
    this.rebuild();
  }

  setPalette(p: Palette): void {
    this.palette = p;
    this.rebuild();
  }

  rebuild(): void {
    if (!this.main.width) return;
    this.drawSky();
    this.far = this.layer((VIEW_W + 1300 * PARALLAX + 40) * this.s, (ctx) => this.drawFar(ctx));
    this.yard = this.layer((YARD_X1 - YARD_X0) * this.s, (ctx) => this.drawYard(ctx));
    this.gate = this.layer((GATE_X1 - GATE_X0) * this.s, (ctx) => {
      const v: View = { s: this.s, cam: 0, ox: GATE_X0 };
      drawFaces(ctx, gateFrontFaces(), { world: I }, v, this.palette.light);
    });
  }

  private layer(width: number, paint: (ctx: CanvasRenderingContext2D) => void): HTMLCanvasElement | null {
    const c = document.createElement('canvas');
    c.width = Math.ceil(width);
    c.height = this.main.height;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    paint(ctx);
    return c;
  }

  draw(f: SceneFrame): void {
    const ctx = this.main.getContext('2d');
    if (!ctx) return;
    const s = this.s, p = this.palette, light = p.light;
    const view: View = { s, cam: f.cam };
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.main.width, this.main.height);
    if (this.far) ctx.drawImage(this.far, Math.round(-f.cam * PARALLAX * s), 0);
    if (this.yard) ctx.drawImage(this.yard, Math.round((YARD_X0 - f.cam) * s), 0);

    const nodes = this.nodes(f);
    const live = {
      lock: f.rs.locked ? '#2fe08a' : '#ffae1f',
      beacon: f.rs.beacon ? '#ffb21f' : '#8a5a12',
      sigRed: f.green ? '#4a1a1a' : '#ff4b4b',
      sigGreen: f.green ? '#33e08a' : '#173a28',
    };

    if (f.box === 'placed') drawFaces(ctx, this.box, { box: boxPlaced() }, view, light);
    const rsM = nodes['rs']!;
    drawShadow(ctx, view, [[-112, 0, -44], [96, 0, -44], [96, 0, 44], [-112, 0, 44]].map((c) => pt(rsM, c as V3)), 1);
    const tx = f.truck.x;
    drawShadow(ctx, view, [[tx - 3, 0, 75], [tx + 338, 0, 75], [tx + 338, 0, 125], [tx - 3, 0, 125]], 1);

    // Whichever vehicle is further back goes first; the boom and its load are always on top.
    const truckFacesNow = f.box === 'truck' ? [...this.truck, ...this.box] : this.truck;
    const stackerInFront = f.rs.z > GEO.truck.lane;
    if (stackerInFront) drawFaces(ctx, truckFacesNow, nodes, view, light, live);
    drawFaces(ctx, this.body, nodes, view, light, live);
    if (!stackerInFront) drawFaces(ctx, truckFacesNow, nodes, view, light, live);
    drawFaces(ctx, f.box === 'stacker' ? [...this.boom, ...this.box] : this.boom, nodes, view, light, live);

    if (this.gate) ctx.drawImage(this.gate, Math.round((GATE_X0 - f.cam) * s), 0);
    drawFaces(ctx, this.signal, { world: I }, view, light, live);
    drawFaces(ctx, this.arm, { arm: chain(T(GEO.gate.barrierX, 27, 155), RX(f.barrier)) }, view, light, live);

    if (f.scan !== null) this.drawScan(ctx, view, f);
    if (light.night || p.part === 'evening') this.drawLights(ctx, view, f, nodes);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  private nodes(f: SceneFrame): Nodes {
    const truckM = truckMatrix(f);
    const rsM = stackerMatrix(f);
    const nodes: Record<string, Mat> = { world: I, truck: truckM, rs: rsM, box: boxMatrix(f) };
    TRUCK_WHEELS.forEach((w, i) => (nodes[`tw${i}`] = chain(truckM, T(w.x, GEO.truck.wheelR, w.z), RZ(f.truck.spin))));
    for (const w of RS_WHEELS) {
      nodes[w.node] = chain(rsM, T(w.x, w.r, w.z), RY(w.steer ? f.rs.steer : 0), RZ(w.steer ? f.rs.spinR : f.rs.spinF));
    }
    const pose = f.rs.pose;
    const P = GEO.rs.pivot;
    const boomM = chain(rsM, T(P[0], P[1], P[2]), RZ(pose.angle));
    nodes['boom'] = boomM;
    nodes['jib'] = chain(boomM, T(pose.reach, 0, 0));
    nodes['spr'] = spreaderMatrix(f);
    const B = GEO.rs.cylBase;
    const a = (pose.angle * Math.PI) / 180;
    const ex = P[0] + GEO.rs.cylEye * Math.cos(a), ey = P[1] + GEO.rs.cylEye * Math.sin(a);
    const phi = (Math.atan2(ey - B[1], ex - B[0]) * 180) / Math.PI;
    const len = Math.hypot(ex - B[0], ey - B[1]);
    const cyl = chain(rsM, T(B[0], B[1], B[2]), RZ(phi));
    nodes['cyl'] = cyl;
    nodes['rod'] = chain(cyl, S(len, 1, 1));
    return nodes;
  }

  // ---------- static layers ----------

  private drawSky(): void {
    const ctx = this.sky.getContext('2d');
    if (!ctx) return;
    const p = this.palette, s = this.s;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.sky.width, this.sky.height);
    ctx.setTransform(s, 0, 0, s, 0, 0);
    if (p.stars) {
      let seed = 7;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < 140; i++) {
        ctx.globalAlpha = 0.35 + rnd() * 0.6;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(rnd() * VIEW_W, rnd() * 230, 1 + rnd() * 0.8, 1 + rnd() * 0.8);
      }
      ctx.globalAlpha = 1;
    }
    if (p.sun) {
      const g = ctx.createRadialGradient(p.sun.x, p.sun.y, 0, p.sun.x, p.sun.y, 170);
      g.addColorStop(0, p.sun.glow);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(p.sun.x - 170, p.sun.y - 170, 340, 340);
      ctx.fillStyle = p.sun.color;
      ctx.beginPath();
      ctx.arc(p.sun.x, p.sun.y, p.sun.r, 0, Math.PI * 2);
      ctx.fill();
    }
    if (p.moon) {
      const { x, y, r } = p.moon;
      const g = ctx.createRadialGradient(x, y, 0, x, y, 70);
      g.addColorStop(0, 'rgba(200,215,255,0.35)');
      g.addColorStop(1, 'rgba(200,215,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - 70, y - 70, 140, 140);
      ctx.fillStyle = '#eef2ff';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(160,175,210,0.45)';
      for (const [dx, dy, rr] of [[-4, -3, 3], [4, 4, 2.4], [2, -6, 1.6]]) {
        ctx.beginPath();
        ctx.arc(x + dx, y + dy, rr, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (p.clouds) {
      ctx.fillStyle = p.clouds;
      for (const [cx, cy, w] of [[180, 70, 90], [640, 42, 120], [1040, 96, 80]]) {
        ctx.beginPath();
        ctx.ellipse(cx, cy, w, w * 0.16, 0, 0, Math.PI * 2);
        ctx.ellipse(cx + w * 0.3, cy - w * 0.12, w * 0.5, w * 0.17, 0, 0, Math.PI * 2);
        ctx.ellipse(cx - w * 0.35, cy - w * 0.05, w * 0.35, w * 0.13, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  private drawFar(ctx: CanvasRenderingContext2D): void {
    const p = this.palette.far, s = this.s;
    ctx.setTransform(s, 0, 0, s, 0, 0);
    const horizon = BASE - 470 * Math.sin((12 * Math.PI) / 180);
    const W = VIEW_W + 1300 * PARALLAX + 40;
    // far shore and sheds
    ctx.fillStyle = p.land;
    for (const [x, w, h] of [[860, 180, 26], [1060, 120, 18], [1230, 150, 30], [1420, 160, 22], [-20, 120, 20]]) ctx.fillRect(x, horizon - 16 - h, w, h + 2);
    // water
    ctx.fillStyle = p.water;
    ctx.fillRect(0, horizon - 18, W, 22);
    // ship: hull, deck boxes, bridge
    ctx.fillStyle = p.ship;
    ctx.beginPath();
    ctx.moveTo(170, horizon - 40);
    ctx.lineTo(790, horizon - 40);
    ctx.lineTo(768, horizon - 16);
    ctx.lineTo(196, horizon - 16);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(712, horizon - 80, 44, 40);
    ctx.fillRect(722, horizon - 92, 20, 12);
    const boxCols = ['#a46a55', '#6f87a4', '#8aa68a', '#b39a6e', '#7d8b9b'];
    for (let i = 0; i < 12; i++) {
      for (let j = 0; j < 2 + (i % 3 === 0 ? 1 : 0); j++) {
        ctx.fillStyle = boxCols[(i + j * 2) % boxCols.length];
        ctx.globalAlpha = this.palette.light.night ? 0.35 : 0.85;
        ctx.fillRect(196 + i * 42, horizon - 56 - j * 14, 40, 13);
      }
    }
    ctx.globalAlpha = 1;
    // ship-to-shore cranes
    for (const [x, k] of [[300, 1], [520, 1], [1180, 0.85], [1400, 0.85]] as const) this.drawSts(ctx, x, horizon - 16, k, p.cranes);
    if (p.lights) {
      ctx.fillStyle = '#ffcc66';
      for (let i = 0; i < 14; i++) ctx.fillRect(200 + i * 40, horizon - 30, 2, 2);
      ctx.fillStyle = '#ff5a4a';
      for (const [x, k] of [[300, 1], [520, 1], [1180, 0.85], [1400, 0.85]] as const) ctx.fillRect(x + 30 * k, horizon - 16 - 230 * k, 3, 3);
      ctx.fillStyle = '#ffd98a';
      for (let i = 0; i < 18; i++) ctx.fillRect(870 + i * 33, horizon - 30 - (i % 3) * 5, 2, 2);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  private drawSts(ctx: CanvasRenderingContext2D, x: number, base: number, k: number, color: string): void {
    ctx.save();
    ctx.translate(x, base);
    ctx.scale(k, k);
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.fillRect(0, -150, 8, 150);
    ctx.fillRect(62, -150, 8, 150);
    ctx.fillRect(-4, -152, 78, 10);
    ctx.fillRect(-140, -172, 260, 8);
    ctx.fillRect(18, -194, 40, 22);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(30, -194);
    ctx.lineTo(36, -232);
    ctx.lineTo(42, -194);
    ctx.moveTo(-136, -168);
    ctx.lineTo(36, -230);
    ctx.lineTo(116, -168);
    ctx.stroke();
    ctx.restore();
  }

  private drawYard(ctx: CanvasRenderingContext2D): void {
    const v: View = { s: this.s, cam: 0, ox: YARD_X0 };
    const { ground, things } = yardBackFaces();
    const light = this.palette.light;
    drawFaces(ctx, ground, { world: I }, v, light);
    drawFaces(ctx, things, { world: I }, v, light);
    if (light.night || this.palette.part === 'evening') {
      const a = light.night ? 1 : 0.45;
      for (const m of MASTS) {
        drawGlow(ctx, v, [m.x, 0, m.z + 70], 190, 150, 'rgba(255,214,150,1)', 0.32 * a);
        drawGlow(ctx, v, [m.x, m.h, m.z], 36, 36 / Math.sin((12 * Math.PI) / 180), 'rgba(255,236,190,1)', 0.55 * a);
      }
      drawGlow(ctx, v, [270, 0, 100], 220, 80, 'rgba(235,240,255,1)', 0.45 * a);
      drawGlow(ctx, v, [330, 30, 26], 40, 30, 'rgba(255,214,150,1)', 0.5 * a);
    }
  }

  // ---------- effects ----------

  private drawScan(ctx: CanvasRenderingContext2D, view: View, f: SceneFrame): void {
    const x = f.truck.x + GEO.truck.boxAt - GEO.box.L / 2 + f.scan! * GEO.box.L;
    const top = GEO.truck.deck + GEO.box.H + 4;
    const quad: V3[] = [[x, GEO.truck.deck - 2, 76], [x, GEO.truck.deck - 2, 124], [x, top, 124], [x, top, 76]];
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.beginPath();
    quad.forEach((q, i) => {
      const [sx, sy] = toScreen(view, q);
      if (i) ctx.lineTo(sx, sy);
      else ctx.moveTo(sx, sy);
    });
    ctx.closePath();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = 'rgba(54,214,160,0.35)';
    ctx.lineWidth = Math.max(1, view.s * 1.2);
    ctx.strokeStyle = 'rgba(120,255,200,0.9)';
    ctx.fill();
    ctx.stroke();
    ctx.globalCompositeOperation = 'source-over';
  }

  private drawLights(ctx: CanvasRenderingContext2D, view: View, f: SceneFrame, nodes: Nodes): void {
    const a = this.palette.light.night ? 1 : 0.5;
    // truck headlights on the road ahead
    drawGlow(ctx, view, [f.truck.x + 338 + 70, 0, 100], 90, 40, 'rgba(255,240,200,1)', 0.45 * a);
    // stacker work lights ahead of it, and its beacon
    const rs = nodes['rs']!;
    drawGlow(ctx, view, pt(rs, [150, 0, 0]), 80, 60, 'rgba(255,240,200,1)', 0.35 * a);
    if (f.rs.beacon) drawGlow(ctx, view, pt(rs, [9, 100, 23]), 26, 26 / Math.sin((12 * Math.PI) / 180), 'rgba(255,170,40,1)', 0.8 * a);
  }
}
