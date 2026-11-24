import { describe, expect, it } from 'vitest';
import { RouteSlot, buildGrid, endSpot, findRoute, gateSpot, locate } from './yard-routing';

/** Two columns of slots with an open aisle between them; the route must use the aisle, not cross the slots. */
const slot = (code: string, block: string, bay: string, row: string, lat: number, lng: number): RouteSlot => {
  const d = 0.000012;
  return { code, block, bay, row, lat, lng, polygonPoints: [{ lat: lat - d, lng: lng - d }, { lat: lat - d, lng: lng + d }, { lat: lat + d, lng: lng + d }, { lat: lat + d, lng: lng - d }] };
};
const slots: RouteSlot[] = [];
for (let i = 0; i < 12; i++) {
  slots.push(slot(`A-${i + 1}-A-1`, 'A', String(i + 1), 'A', 18.9 + i * 0.00004, 73.0));
  slots.push(slot(`B-${i + 1}-A-1`, 'B', String(i + 1), 'A', 18.9 + i * 0.00004, 73.0004));
}

describe('yard routing', () => {
  it('finds slots by exact code, nearest bay and block', () => {
    expect(locate(slots, 'B-5-A-1')?.ll).toEqual([slots[9].lat, slots[9].lng]);
    expect(locate(slots, 'B-5-A-1')?.label).toBe('B-5-A');
    expect(locate(slots, 'A-5')?.ll).toEqual([slots[8].lat, slots[8].lng]);
    expect(locate(slots, 'Q-1')).toBeNull();
    expect(locate([{ ...slots[0], zone: 'truck-parking' }], 'Truck Lane T2')).not.toBeNull();
    expect(locate([{ ...slots[0], zone: 'truck-parking' }], 'ZZZ-99')).toBeNull();
  });

  it('reads Bay-Stack-Row-Tier from the slot name, not the block / bay / row fields', () => {
    // live parking spots: name B-9-A, fields filled another way (bay = "B")
    const live: RouteSlot[] = [
      { name: 'B-9-A', block: 'B', bay: 'B', row: '9', lat: 18.91, lng: 73.01 },
      { name: 'B-11-A', block: 'B', bay: 'B', row: '11', lat: 18.92, lng: 73.02 },
      { name: 'B-9-B', block: 'B', bay: 'B', row: '9', lat: 18.93, lng: 73.03 },
      { name: 'B-23-F', block: 'B', bay: 'B', row: '23', lat: 18.94, lng: 73.04 },
      { name: 'B-25-F', block: 'B', bay: 'B', row: '25', lat: 18.96, lng: 73.06 },
    ];
    expect(locate(live, 'B-9-A-G')).toEqual({ ll: [18.91, 73.01], label: 'B-9-A' });
    expect(locate(live, 'B-9-B-2')?.ll).toEqual([18.93, 73.03]);
    expect(locate(live, 'B-11-A-1')?.ll).toEqual([18.92, 73.02]);
    // even stack: midway between the two 20 ft slots
    const mid = locate(live, 'B-24-F-1')!;
    expect(mid.label).toBe('B-24-F');
    expect(mid.ll[0]).toBeCloseTo(18.95);
    expect(mid.ll[1]).toBeCloseTo(73.05);
  });

  it('puts gate pickups / drops at the real Gate In / Gate Out', () => {
    const gates = [
      { type: 'GATE_IN' as const, center: { lat: 18.9039, lng: 73.0466 } },
      { type: 'GATE_OUT' as const, center: { lat: 18.9038, lng: 73.0465 } },
    ];
    expect(gateSpot(gates, 'GATE', 'source')).toEqual({ ll: [18.9039, 73.0466], label: 'GATE IN' });
    expect(gateSpot(gates, 'GATE', 'dest')?.label).toBe('GATE OUT');
    expect(gateSpot(gates, 'Gate In', 'dest')?.label).toBe('GATE IN');
    expect(gateSpot(gates, 'GATE-02 (Outbound Gate 2)', 'source')?.label).toBe('GATE OUT');
    expect(gateSpot(gates, 'B-9-A-G', 'source')).toBeNull();
    expect(gateSpot([], 'GATE', 'source')).toBeNull();
    // any pickup that is not a yard slot is the gate: lanes, "IN_YARD", blank
    for (const src of ['GATE', 'Truck Lane T2', 'IN_YARD', '', 'At gate']) expect(endSpot(slots, gates, src, 'source')?.label).toBe('GATE IN');
    expect(endSpot(slots, gates, '', 'dest')?.label).toBe('GATE OUT');
    expect(endSpot(slots, gates, 'B-5-A-1', 'source')?.label).toBe('B-5-A');
    expect(endSpot(slots, gates, 'A-5', 'dest')?.ll).toEqual([slots[8].lat, slots[8].lng]);
  });

  it('keeps to the open aisle between blocks and keeps both endpoints', () => {
    const g = buildGrid(slots);
    const a = locate(slots, 'A-6-A-1')!.ll;
    const b = locate(slots, 'B-8-A-1')!.ll;
    const route = findRoute(g, a, b);
    expect(route[0]).toEqual(a);
    expect(route[route.length - 1]).toEqual(b);
    // the middle of the route (away from the endpoints) runs in the aisle, between the two columns' longitudes
    // away from the two endpoints (8 m), the route never sits on a slot area
    const m = (p: [number, number]): [number, number] => [(p[1] - g.lng0) * g.kx, (p[0] - g.lat0) * 110540];
    const far = (p: [number, number], q: [number, number]) => Math.hypot(m(p)[0] - m(q)[0], m(p)[1] - m(q)[1]) > 8;
    const onSlot = (p: [number, number]) => g.cost[Math.floor(m(p)[1] / 2) * g.w + Math.floor(m(p)[0] / 2)] > 1;
    expect(route.filter((p) => far(p, a) && far(p, b)).some(onSlot)).toBe(false);
    // and it is not a long detour: at most ~1.5x the straight distance
    const len = route.reduce((t, p, i) => (i ? t + Math.hypot(m(p)[0] - m(route[i - 1])[0], m(p)[1] - m(route[i - 1])[1]) : 0), 0);
    expect(len).toBeLessThan(1.5 * (Math.abs(m(a)[0] - m(b)[0]) + Math.abs(m(a)[1] - m(b)[1])));
  });
});
