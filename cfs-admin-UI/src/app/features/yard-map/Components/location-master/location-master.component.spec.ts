import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { LocationMasterComponent } from './location-master.component';
import { YardMapService } from '../../yard-map.service';
import { ParkingSlot, SlotTier } from '../../yard-map.models';

const tier = (level: number, no: string): SlotTier =>
  ({ tier: level, containerNo: no, size: 20, taskId: '', cycle: '', status: 'Completed', location: '' });
const slot = (name: string, tiers: SlotTier[]): ParkingSlot =>
  ({ id: name, name, code: name, block: 'A', bay: '01', row: 'A', stackNumber: 1, status: tiers.length ? 'occupied' : 'available', tiers, polygonPoints: [], lat: 0, lng: 0 } as unknown as ParkingSlot);

describe('Location Master', () => {
  const slots = signal<ParkingSlot[]>([
    slot('A-1-A', [tier(0, 'TCKU1'), tier(1, 'TCKU2'), tier(2, 'TCKU3'), tier(3, 'TCKU4')]),
    slot('A-3-A', [tier(0, 'MSCU1')]),
    slot('A-5-A', []),
  ]);

  const render = () => {
    TestBed.configureTestingModule({
      imports: [LocationMasterComponent],
      providers: [{ provide: YardMapService, useValue: { placedSlots: slots, loadDrops: () => {}, loadParkingSpots: () => of(slots()) } }],
    });
    const fixture = TestBed.createComponent(LocationMasterComponent);
    fixture.detectChanges();
    return fixture;
  };

  it('shows the slot location, its tiers G 1 2 3 and Occupied / Partially Occupied / Available', () => {
    const fixture = render();
    const rows = [...fixture.nativeElement.querySelectorAll('tbody tr')] as HTMLElement[];
    expect(rows.map((r) => r.querySelector('td:nth-child(2)')!.textContent!.trim())).toEqual(['A-1-A', 'A-3-A', 'A-5-A']);
    expect([...rows[1].querySelectorAll('[title^="Tier"]')].map((t) => t.getAttribute('title'))).toEqual([
      'Tier G: MSCU1', 'Tier 1: empty', 'Tier 2: empty', 'Tier 3: empty',
    ]);
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining('Occupied'), expect.stringContaining('Partially Occupied'), expect.stringContaining('Available'),
    ]);
    const heads = [...fixture.nativeElement.querySelectorAll('thead th')].map((th: Element) => th.textContent!.trim());
    expect(heads).not.toContain('Slot Type');
    expect(heads).not.toContain('Occupied');
  });

  it('filters by status and by a used tier', () => {
    const c = render().componentInstance;
    c.filterStatus.set('Partially Occupied');
    expect(c.filteredData().map((r) => r.location)).toEqual(['A-3-A']);
    c.filterStatus.set('All');
    c.filterTier.set('3');
    expect(c.filteredData().map((r) => r.location)).toEqual(['A-1-A']);
  });

  it('offers only View Details, Edit Location and View on Yard Map', () => {
    const fixture = render();
    fixture.componentInstance.toggleActionMenu('A-1-A');
    fixture.detectChanges();
    const items = [...fixture.nativeElement.querySelectorAll('.action-cell .absolute button span:last-child')].map((s: Element) => s.textContent!.trim());
    expect(items).toEqual(['View Details', 'Edit Location', 'View on Yard Map']);
  });
});

describe('Location Master: 40ft Slot column (as the yard map names it)', () => {
  it('pairs an odd slot with the next one (A-1-A + A-3-A = A-2-A), the last one with the previous, and uses a 40 ft container\'s own slot', async () => {
    const { fortyFootSlotOf } = await import('./location-master.component');
    const names = new Set(['A-1-A', 'A-3-A', 'A-5-A']);
    expect(fortyFootSlotOf({ name: 'A-1-A', tiers: [] }, names)).toEqual({ block: 'A-2-A', pair: 'A-1-A + A-3-A', inUse: false });
    expect(fortyFootSlotOf({ name: 'A-5-A', tiers: [] }, names)).toEqual({ block: 'A-4-A', pair: 'A-3-A + A-5-A', inUse: false });
    const forty = { ...tier(0, 'MSCU4'), size: 40 as const, location: 'A-4-A-G' };
    expect(fortyFootSlotOf({ name: 'A-3-A', tiers: [forty] }, names)).toEqual({ block: 'A-4-A', pair: 'A-3-A + A-5-A', inUse: true });
    expect(fortyFootSlotOf({ name: 'B-1-A', tiers: [] }, names)).toBeNull(); // no neighbour on the map
  });
});
