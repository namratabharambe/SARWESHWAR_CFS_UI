import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { YardUtilizationComponent } from './yard-utilization.component';
import { YardMapService } from '../../yard-map/yard-map.service';

// tiers = the containers the Yard Map shows in the slot (completed tasks); activeContainers (tierLevel) is not used.
const slot = (block: string, containers: number, maxTiers = 4) =>
  ({ block, maxTiers, tierLevel: 9, status: 'occupied', tiers: Array.from({ length: containers }, (_, tier) => ({ tier })) }) as any;

describe('Yard Utilization report (same data as the Yard Map)', () => {
  it('counts the containers placed in slots against capacity = sum of maxTiers', () => {
    const loadDrops = vi.fn();
    const slots = [slot('A', 4), slot('A', 2), slot('B', 1), slot('B', 0), slot('10', 0)];
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: YardMapService, useValue: { placedSlots: signal(slots), parkingSpotsLoading: signal(false), loadDrops } }],
    });
    const c = TestBed.createComponent(YardUtilizationComponent).componentInstance;

    expect(loadDrops).toHaveBeenCalled();
    expect(c.kpis().map((k) => k.value)).toEqual(['35%', '7', '13', '20']);
    expect(c.util().map((u) => [u.block, u.label])).toEqual([['10', '0% (0 / 4)'], ['A', '75% (6 / 8)'], ['B', '13% (1 / 8)']]);
  });
});
