import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { of } from 'rxjs';
import { buildStackHeatmap, summarize } from './utilization-heatmap.models';
import { UtilizationHeatmapComponent } from './utilization-heatmap.component';
import { YardMapService } from '../../yard-map.service';

// Slot A-<stack>-<row>: a 1 x 1 square at (row index, stack).
const slot = (block: string, stack: number, row: string, tiers: number[] = [], status = 'available') => {
  const r = row.charCodeAt(0) - 65;
  return {
    id: `${block}-${stack}-${row}`, name: `${block}-${stack}-${row}`, code: '', block, row, stackNumber: stack, status,
    lat: r + 0.5, lng: stack + 0.5,
    polygonPoints: [{ lat: r, lng: stack }, { lat: r, lng: stack + 1 }, { lat: r + 1, lng: stack + 1 }, { lat: r + 1, lng: stack }],
    tiers: tiers.map((tier) => ({ tier, containerNo: 'C' + tier, size: 20 })),
  } as any;
};

const SLOTS = [
  slot('A', 3, 'A', [0, 1]), slot('A', 1, 'A', [0, 1, 2, 3]), slot('A', 1, 'B'), slot('A', 3, 'B', [], 'maintenance'),
  slot('B', 1, 'A', [0]),
];

describe('Utilization heatmap by stack', () => {
  it('makes one cell per block and stack number (1, 3, 5 ...), not per row', () => {
    const cells = buildStackHeatmap(SLOTS, (s) => (s.block === 'A' ? 'Import' : ''));
    expect(cells.map((c) => [c.key, c.stack, c.slots])).toEqual([['A-1', 1, 2], ['A-3', 3, 2], ['B-1', 1, 1]]);
    // A-1: rows A (4 tiers used) + B (empty) = 4 of 8 positions.
    expect(cells[0]).toMatchObject({ totalCapacity: 8, occupied: 4, available: 4, blocked: 0, occupancyPercent: 50, category: 'Import' });
    // A-3: 2 used, row B under maintenance = 4 blocked.
    expect(cells[1]).toMatchObject({ occupied: 2, blocked: 4, available: 2, occupancyPercent: 25 });
    expect(cells[0].bounds.length).toBeGreaterThanOrEqual(4); // one outline round both rows of the stack
    expect(summarize(cells)).toMatchObject({ totalCapacity: 20, occupied: 7, blocked: 4, available: 9, occupiedPercent: 35 });
  });

  it('the screen draws a cell per stack and the Capacity Setup table lists Block and Stack No.', () => {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [UtilizationHeatmapComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: YardMapService, useValue: { placedSlots: signal(SLOTS), loadGates: () => of([]) } }],
    });
    const f = TestBed.createComponent(UtilizationHeatmapComponent);
    f.detectChanges();
    const c = f.componentInstance;
    expect(c.blockRecords().map((r) => r.key)).toEqual(['A-1', 'A-3', 'B-1']);
    c.switchSubTab('capacity');
    f.detectChanges();
    const rows = [...(f.nativeElement as HTMLElement).querySelectorAll('tbody tr')].map((tr) => [...tr.querySelectorAll('td')].slice(0, 3).map((td) => td.textContent!.trim()));
    expect(rows).toEqual([['A', '1', '2'], ['A', '3', '2'], ['B', '1', '1']]);
  });
});
