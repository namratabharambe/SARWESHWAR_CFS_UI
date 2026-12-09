import { describe, expect, it } from 'vitest';
import { pt } from './engine';
import { GEO, STACKS, TARGET_STACK } from './models';
import {
  EVENTS, FAST, LOOP, OUTRO_AT, PICK_AT, REAL_LOOP, RELEASE_AT, TASK_AT, sceneTime, boxCentre, boxMatrix, boxOnSpreader, boxOnTruck, frameAt, progressAt, stageAt, statusAt,
} from './yard-scene.timeline';

const centre = (t: number) => boxCentre(boxMatrix(frameAt(t)));
const dist = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const angDiff = (a: number, b: number) => Math.abs(((((a - b) % 360) + 540) % 360) - 180);

describe('yard scene timeline', () => {
  it('drives the truck into the gate and stops it short of the barrier for the OCR read', () => {
    const f = frameAt(4.2);
    expect(f.scan).not.toBeNull();
    expect(f.truck.x + GEO.truck.length).toBeLessThan(GEO.gate.barrierX - 4);
    expect(Math.abs(f.truck.x + GEO.truck.boxAt - GEO.gate.ocrX)).toBeLessThan(2);
    expect(f.barrier).toBe(0);
  });

  it('has the spreader meet the box exactly where it sits on the parked truck', () => {
    const f = frameAt(PICK_AT);
    expect(dist(boxCentre(boxOnSpreader(f)), boxCentre(boxOnTruck(f)))).toBeLessThan(0.5);
    // and the box is not rotated by the hand-over: its length still runs along x
    const m = boxOnSpreader(f);
    const along = pt(m, [100, 0, 0]);
    const origin = pt(m, [0, 0, 0]);
    expect(Math.abs(along[0] - origin[0] - 100)).toBeLessThan(0.5);
  });

  it('faces the truck to pick, the yard to travel, and the stack to place', () => {
    expect(angDiff(frameAt(12.5).rs.heading, -90)).toBeLessThan(0.5);
    expect(angDiff(frameAt(18).rs.heading, 0)).toBeLessThan(0.5);
    expect(angDiff(frameAt(22.5).rs.heading, -90)).toBeLessThan(0.5);
  });

  it('sets the box down on top of the Block C stack', () => {
    const c = centre(RELEASE_AT + 0.01);
    expect(c[0]).toBeCloseTo(TARGET_STACK.x, 0);
    expect(c[2]).toBeCloseTo(TARGET_STACK.z, 0);
    expect(c[1] - GEO.box.H / 2).toBeCloseTo(TARGET_STACK.tiers.length * GEO.box.H, 0);
    expect(dist(centre(RELEASE_AT - 0.01), centre(RELEASE_AT + 0.01))).toBeLessThan(1);
  });

  it('moves the box and the stacker smoothly, turning without jumps', () => {
    let prevBox = centre(0.7);
    let prev = frameAt(0.7).rs;
    for (let t = 0.75; t < LOOP - 1; t += 0.05) {
      const b = centre(t);
      const rs = frameAt(t).rs;
      expect(dist(b, prevBox)).toBeLessThan(45);
      expect(Math.hypot(rs.x - prev.x, rs.z - prev.z)).toBeLessThan(25);
      expect(angDiff(rs.heading, prev.heading)).toBeLessThan(8);
      prevBox = b;
      prev = rs;
    }
  });

  it('lands the box on top of the stack as tier 4, not inside it', () => {
    expect(TARGET_STACK.tiers.length).toBe(3);
    const bottom = centre(RELEASE_AT + 0.01)[1] - GEO.box.H / 2;
    expect(bottom).toBeCloseTo(3 * GEO.box.H, 0);
  });

  it('never carries the box through a stack', () => {
    const { L, D, H } = GEO.box;
    for (let t = PICK_AT; t < LOOP - 1; t += 0.02) {
      const m = boxMatrix(frameAt(t));
      // footprint of the box (it may be turned), sampled at its corners and edge midpoints
      const pts = [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((k) => pt(m, [(i * L) / 2, 0, (k * D) / 2])));
      const bottom = Math.min(...pts.map((p) => p[1]));
      for (const s of STACKS) {
        const inside = pts.some((p) => Math.abs(p[0] - s.x) < L / 2 - 1 && Math.abs(p[2] - s.z) < D / 2 - 1);
        if (inside) expect(bottom, `t=${t.toFixed(2)} stack x=${s.x}`).toBeGreaterThan(s.tiers.length * H - 0.5);
      }
    }
  });

  it('plays task to stacked faster, with no jump where the speed changes', () => {
    expect(sceneTime(0)).toBe(0);
    expect(sceneTime(TASK_AT)).toBeCloseTo(TASK_AT, 6);
    const fastReal = (OUTRO_AT - TASK_AT) / FAST;
    expect(sceneTime(TASK_AT + fastReal)).toBeCloseTo(OUTRO_AT, 6);
    expect(sceneTime(REAL_LOOP - 1e-6)).toBeCloseTo(LOOP, 4);
    expect(RELEASE_AT - TASK_AT).toBeGreaterThan(2 * fastReal * 0.8); // the stretch really is shorter in real time
    for (let r = 0; r < REAL_LOOP; r += 0.01) expect(sceneTime(r + 0.01) - sceneTime(r)).toBeLessThan(0.01 * FAST + 1e-9);
  });

  it('keeps the stacker clear of the truck when it picks', () => {
    const f = frameAt(PICK_AT);
    const front = f.rs.z - GEO.rs.front; // it faces -z, from the near side of the truck
    expect(front).toBeGreaterThan(GEO.truck.lane + 24);
  });

  it('fills the progress strip in step with the app updates', () => {
    expect(stageAt(0)).toBe(0);
    expect(progressAt(0)).toBe(0);
    expect(stageAt(LOOP - 0.1)).toBe(EVENTS.length);
    expect(progressAt(LOOP - 0.1)).toBe(1);
    for (let i = 1; i < EVENTS.length; i++) expect(progressAt(EVENTS[i].at)).toBeCloseTo(i / (EVENTS.length - 1), 5);
    expect(statusAt(7).label).toBe('To unloading bay');
    expect(statusAt(LOOP - 0.1)).toMatchObject({ label: 'In yard', location: 'C-04-04' });
  });
});
