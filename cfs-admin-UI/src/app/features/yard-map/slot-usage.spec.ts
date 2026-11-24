import { slotUsage } from './yard-map.service';

const t = (...tiers: number[]) => tiers.map((tier) => ({ tier, containerNo: `C${tier}`, size: 20 as const, location: 'A-1-A' }));

describe('slotUsage (Legend colours)', () => {
  it('empty slot is Available, or Reserved / Under Maintenance from its status', () => {
    expect(slotUsage({ status: 'available', tiers: [] }).state).toBe('available');
    expect(slotUsage({ status: 'reserved' }).state).toBe('reserved');
    expect(slotUsage({ status: 'maintenance' }).state).toBe('maintenance');
  });
  it('1-3 tiers used is Partially Used, all 4 (G,1,2,3) is Occupied', () => {
    expect(slotUsage({ status: 'occupied', tiers: t(0) as any }).state).toBe('partial');
    expect(slotUsage({ status: 'occupied', tiers: t(0, 1, 2) as any })).toMatchObject({ state: 'partial', used: 3 });
    expect(slotUsage({ status: 'occupied', tiers: t(0, 1, 2, 3) as any })).toMatchObject({ state: 'occupied', used: 4 });
  });
});
