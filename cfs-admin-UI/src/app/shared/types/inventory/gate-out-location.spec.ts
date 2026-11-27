import { toInventoryItem } from 'shared/services/inventory-api.service';
import { lifecycleOf, locationCode, statusMatches } from './inventory-view';

describe('Inventory: "GATE OUT" as a yard location is not a gate out', () => {
  it('a task drop at GATE OUT keeps yardStatus In Yard and shows GATE OUT as the location', () => {
    const c = toInventoryItem({ containerNo: 'MSMU7425425', currentLocation: 'GATE OUT', yardStatus: 'In Yard', gateInAt: '2026-11-20T10:00:00Z' });
    expect([c.yardStatus, lifecycleOf(c), locationCode(c)]).toEqual(['In Yard', 'In Yard', 'GATE OUT']);
    expect(statusMatches(c, 'In Yard')).toBe(true);
    expect(statusMatches(c, 'Gate Out')).toBe(false);
  });
  it('only GATE OUT is shown that way: another non-slot location text leaves Yard Location empty', () => {
    expect(locationCode(toInventoryItem({ containerNo: 'X', currentLocation: 'TRUCK LANE', yardStatus: 'In Yard' }))).toBe('—');
    expect(locationCode(toInventoryItem({ containerNo: 'X', currentLocation: 'In Yard', yardStatus: 'In Yard', yardSlot: { block: 'B', row: '2', bay: 'A', tier: 'G' } }))).toBe('B-2-A-G');
  });
  it('yardStatus Overstay from the API shows as Overstay in the Status column (and still counts as in the yard)', () => {
    const c = toInventoryItem({ containerNo: 'TCNU9365772', status: 'Import', currentLocation: '-', yardSlot: null, yardStatus: 'Overstay', lastAction: 'Gated In', gateInAt: '2026-10-14T19:46:38.901+00:00', gateOutAt: null, daysInYard: 43 });
    expect([c.yardStatus, lifecycleOf(c), c.cargoType]).toEqual(['Overstay', 'Overstay', 'Import']);
    expect(statusMatches(c, 'Overstay')).toBe(true);
    expect(statusMatches(c, 'In Yard')).toBe(true);
  });
  it('becomes Gate Out only when the container is gated out', () => {
    const c = toInventoryItem({ containerNo: 'MSMU7425425', currentLocation: 'GATE OUT', yardStatus: 'Gate Out', gateOutAt: '2026-11-27T10:00:00Z' });
    expect([c.yardStatus, lifecycleOf(c)]).toEqual(['Gate Out', 'Gate Out']);
  });
});
