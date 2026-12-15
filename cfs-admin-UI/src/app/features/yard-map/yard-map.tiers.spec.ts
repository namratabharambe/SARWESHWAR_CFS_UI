import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { of } from 'rxjs';
import { mergeFortyFootSlots, YardMapService } from './yard-map.service';
import { DropLocation, TaskApi } from '../tasks/task-api';
import { InventoryApiService } from 'shared/services/inventory-api.service';

const spot = (name: string, lat: number) => {
  const [bay, stack, row] = name.split('-');
  return { id: name, name, bay, stackNumber: Number(stack), row, maxTier: 4, activeContainers: 0, centerLatitude: lat, centerLongitude: 73.046 };
};
const drop = (containerNo: string, location: string, at: number): DropLocation => ({
  taskId: 'T-' + containerNo, containerNo, cycle: '', location, taskType: 'Drop', tierNo: 1, status: 'Unassigned', priority: 'Medium',
  source: 'GATE', equipmentId: '', operatorName: '', due: 0, createdAt: at, containerSize: '20FT', // drop-locations' size is not trusted
});
const SIZES: Record<string, string> = { BETU5738290: '40', TAHU5180168: '40', FINU1858126: '40', MSCU1111111: '40', AAAU2222222: '20', BBBU3333333: '20' };

describe('yard map tiers', () => {
  let svc: YardMapService;
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(), provideHttpClientTesting(),
        // Sizes come from one list of the in-yard containers (allContainers), not a search per container.
        { provide: InventoryApiService, useValue: { allContainers: () => of(Object.entries(SIZES).map(([containerNo, sizeType]) => ({ containerNo, sizeType }))) } },
        {
          provide: TaskApi,
          useValue: {
            listTasks: () => of([]),
            recentYardEvents: () => of([]),
            dropLocations: () => of([
              // live case: three 40 ft containers all sent to F-1-A, all with tierNo 1
              drop('FINU1858126', 'F-1-A', 3), drop('TAHU5180168', 'F-1-A', 2), drop('BETU5738290', 'F-1-A', 1),
              // a 40 ft at B-24-F, then two 20 ft on top, one on each half
              drop('MSCU1111111', 'B-24-F', 4), drop('AAAU2222222', 'B-23-F', 5), drop('BBBU3333333', 'B-25-F', 6),
            ]),
          },
        },
      ],
    });
    svc = TestBed.inject(YardMapService);
    svc.loadDrops(); // as the yard map screens do (the service no longer loads them on its own)
    const http = TestBed.inject(HttpTestingController);
    for (const r of http.match((r) => r.url.includes('parking-spots'))) r.flush(['F-1-A', 'F-3-A', 'B-23-F', 'B-25-F'].map((n, i) => spot(n, 18.902 + i * 0.0001)));
    for (const r of http.match(() => true)) r.flush({});
  });
  afterEach(() => clearInterval((svc as any).animationInterval));

  const block = (name: string) => mergeFortyFootSlots(svc.slots()).find((s) => s.name === name)!;

  it('stacks the three 40 ft containers of F-1-A on levels G, 1, 2 of block F-2-A (ground first), in placement order', () => {
    expect(block('F-2-A').tiers!.map((t) => [t.tier, t.containerNo, t.size])).toEqual([
      [0, 'BETU5738290', 40], [1, 'TAHU5180168', 40], [2, 'FINU1858126', 40],
    ]);
    expect(block('F-2-A').containerNumber).toBe('FINU1858126'); // the top one
  });

  it('puts two 20 ft containers on top of a 40 ft one as a shared tier, each on its own half', () => {
    expect(block('B-24-F').tiers!.map((t) => [t.tier, t.containerNo, t.size, t.location])).toEqual([
      [0, 'MSCU1111111', 40, 'B-24-F'], [1, 'AAAU2222222', 20, 'B-23-F'], [1, 'BBBU3333333', 20, 'B-25-F'],
    ]);
  });

  it('the map (placedSlots) shows ONLY containers from /yard-events/recent; completed tasks and open drops stay off the map', () => {
    const onMap = mergeFortyFootSlots(svc.placedSlots()).filter((s) => s.tiers?.length);
    expect(onMap).toEqual([]); // every drop above is still open (Unassigned)
    expect(svc.slots().some((s) => s.tiers?.length)).toBe(true); // ...but Create Task / Rules still see open drops as taken

    svc.completedDrops.set([{ ...svc.drops()[2], status: 'Completed' }]);
    expect(mergeFortyFootSlots(svc.placedSlots()).filter((s) => s.tiers?.length)).toEqual([]); // completed tasks no longer show on the map

    svc.eventDrops.set([{ ...svc.drops()[2], taskId: '', taskType: 'YARD_EVENT', status: 'Completed', source: 'Yard event' }]);
    expect(mergeFortyFootSlots(svc.placedSlots()).filter((s) => s.tiers?.length).map((s) => [s.name, s.containerNumber])).toEqual([['F-2-A', 'BETU5738290']]);
  });

  it('one container per slot and tier: a newer 40 ft drop on the same place replaces a stale one, never shown twice', () => {
    const ev = (containerNo: string, location: string, at: number): DropLocation => ({
      taskId: '', containerNo, cycle: '', location, taskType: 'YARD_EVENT', status: 'Completed', priority: '',
      source: 'Yard event', equipmentId: '', operatorName: '', due: 0, createdAt: at, containerSize: '40',
    });
    svc.eventDrops.set([
      ev('OLDU0000001', 'B-24-F-G', 1), // stale: its move away is no longer in the recent events
      ev('NEWU0000002', 'B-24-F-G', 2), // now on the same 40 ft place, same tier
      ev('OLDU0000003', 'F-2-A-1', 3),
      ev('NEWU0000004', 'F-2-A-1', 4),
    ]);
    const onMap = mergeFortyFootSlots(svc.placedSlots()).filter((s) => s.tiers?.length);
    expect(onMap.map((s) => [s.name, s.tiers!.map((t) => [t.tier, t.containerNo])]).sort()).toEqual([
      ['B-24-F', [[0, 'NEWU0000002']]],
      ['F-2-A', [[1, 'NEWU0000004']]],
    ]);
  });

  it('never invents container numbers and clears activeContainers/isOccupied flags from parking-spots', () => {
    const http = TestBed.inject(HttpTestingController);
    svc.loadParkingSpots().subscribe();
    for (const r of http.match((r) => r.url.includes('parking-spots'))) r.flush([{ ...spot('C-7-A', 18.9), activeContainers: 3, isOccupied: true, containerNumber: 'OLD123' }]);
    const c7 = svc.placedSlots().find((s) => s.name === 'C-7-A')!;
    expect(c7.containerNumber).toBeUndefined();
    expect(c7.status).toBe('available');
  });
});

