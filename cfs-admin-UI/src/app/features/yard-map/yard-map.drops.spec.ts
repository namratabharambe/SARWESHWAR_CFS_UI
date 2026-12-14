import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { YardMapService } from './yard-map.service';

const ev = (id: string, container: string, spot: string, at: string, tier: unknown = null) => ({
  id, eventType: 'STACKER_DROP', eventStatus: 'DROP', containerNumber: container, parkingSpotName: spot, tier,
  eventTimestamp: at, dropDetected: true, pickupDetected: false,
});

describe('Yard Map: container drops from Yard Events go on slots and tiers', () => {
  it('asks GET /yard-events/recent (Count 2500) and places what the backend sends, one place per container', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const svc = TestBed.inject(YardMapService);
    const http = TestBed.inject(HttpTestingController);
    svc.loadEventDrops();
    const req = http.expectOne((r) => r.url.endsWith('/yard-events/recent'));
    expect(req.request.params.get('Count')).toBe('2500');
    // The backend already sends only drops of known containers with a location; the map does not filter them again.
    req.flush([
      ev('a', 'TCKU6170290', 'C-23-G', '2026-12-07T10:00:00Z', 1), // tier from the event
      ev('e', 'TGHU1111111', 'C-27-G', '2026-12-07T09:00:00Z'),
      ev('f', 'TGHU1111111', 'C-31-G', '2026-12-07T09:30:00Z'), // a later drop of the same container: it moved here
      ev('g', 'CAIU2222222', 'C-29-G-G', '2026-12-07T10:04:00Z', 3), // tier in the spot name wins
    ]);
    expect(svc.eventDrops().map((d) => [d.containerNo, d.location])).toEqual([
      ['TCKU6170290', 'C-23-G-1'],
      ['TGHU1111111', 'C-31-G'],
      ['CAIU2222222', 'C-29-G-G'],
    ]);
    http.match(() => true); // size lookups

    // Even if parking-spots flags occupied or completedDrops has items, placedSlots shows ONLY eventDrops
    svc.completedDrops.set([{ taskId: 'T1', containerNo: 'STALE999999', cycle: '', location: 'C-25-G-G', taskType: 'Drop', status: 'Completed', priority: 'Medium', source: 'GATE', equipmentId: '', operatorName: '', due: 0, createdAt: 9e15 }]);
    svc.loadParkingSpots().subscribe();
    http.expectOne((r) => r.url.includes('parking-spots')).flush([
      { id: '1', name: 'C-23-G', bay: 'C', stackNumber: 23, row: 'G', activeContainers: 0 },
      { id: '2', name: 'C-25-G', bay: 'C', stackNumber: 25, row: 'G', activeContainers: 3, isOccupied: true, containerNumber: 'OLDFLAG0001' },
    ]);
    const placed = svc.placedSlots();
    expect(placed.find((s) => s.name === 'C-23-G')?.containerNumber).toBe('TCKU6170290');
    expect(placed.find((s) => s.name === 'C-25-G')).toMatchObject({ status: 'available', containerNumber: undefined });
  });
});
