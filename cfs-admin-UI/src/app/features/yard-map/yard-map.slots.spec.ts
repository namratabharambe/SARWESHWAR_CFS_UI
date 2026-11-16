import { mergeFortyFootSlots } from './yard-map.service';
import { ParkingSlot, SlotTier } from './yard-map.models';

/** Two neighbouring 20 ft slots of one row, stacked as on the map (B-23-F above B-25-F). */
const rect = (lat: number): ParkingSlot['polygonPoints'] => [
  { lat, lng: 73 }, { lat, lng: 73.0001 }, { lat: lat + 0.0001, lng: 73.0001 }, { lat: lat + 0.0001, lng: 73 },
];
const slot = (name: string, lat: number, tiers?: SlotTier[]): ParkingSlot =>
  ({ id: name, code: name, name, zone: 'stacking-export', zoneLabel: '', status: tiers ? 'occupied' : 'available', xPercent: 0, yPercent: 0, lat, lng: 73.00005, polygonPoints: rect(lat), tiers } as ParkingSlot);
const t40: SlotTier = { tier: 1, containerNo: 'MSCU1234567', size: 40, taskId: 'T1', cycle: '', status: 'Completed', location: 'B-24-F' };
const t20: SlotTier = { tier: 1, containerNo: 'BSIU2885666', size: 20, taskId: 'T2', cycle: '', status: 'Completed', location: 'B-27-F' };

describe('20 / 40 ft slots on the yard map', () => {
  it('draws a 40 ft container on B-23-F + B-25-F as one block named B-24-F', () => {
    const out = mergeFortyFootSlots([slot('B-23-F', 0, [t40]), slot('B-25-F', 0.0001, [t40]), slot('B-27-F', 0.0002, [t20])]);
    expect(out.map((s) => s.name)).toEqual(['B-24-F', 'B-27-F']);
    const block = out[0];
    expect(block).toMatchObject({ containerNumber: 'MSCU1234567', status: 'occupied', isoCode: '40FT' });
    expect(block.polygonPoints).toHaveLength(4); // one rectangle around both slots
    const lats = block.polygonPoints!.map((p) => p.lat);
    expect([Math.min(...lats), Math.max(...lats)]).toEqual([0, 0.0002]);
  });

  it('matches survey names with a tier suffix and leaves an incomplete pair alone', () => {
    expect(mergeFortyFootSlots([slot('B-23-F-1', 0, [t40]), slot('B-25-F-1', 0.0001, [t40])]).map((s) => s.name)).toEqual(['B-24-F']);
    expect(mergeFortyFootSlots([slot('B-23-F', 0, [t40])]).map((s) => s.name)).toEqual(['B-23-F']);
  });
});
