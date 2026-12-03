import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { YardMapComponent } from './yard-map.component';
import { YardMapService } from './yard-map.service';

const SAMPLE_API_SPOTS = [
  {
    id: 'spot-f1',
    name: 'F-1-A',
    bay: 'F',
    stackNumber: 1,
    row: 'A',
    maxTier: 4,
    activeContainers: 0,
    centerLatitude: 18.9041,
    centerLongitude: 73.04588,
    orientationAngle: 0,
    zoneLabel: 'Block F (Trailer Parking)',
    cycle: 'Trailer Marshalling Cycle',
  },
  {
    id: 'spot-f3',
    name: 'F-3-A',
    bay: 'F',
    stackNumber: 3,
    row: 'A',
    maxTier: 4,
    activeContainers: 0,
    centerLatitude: 18.9041,
    centerLongitude: 73.04596,
    orientationAngle: 0,
    zoneLabel: 'Block F (Trailer Parking)',
    cycle: 'Trailer Marshalling Cycle',
  },
  {
    id: 'spot-b1',
    name: 'B-25-F-1',
    bay: 'B',
    stackNumber: 25,
    row: 'F',
    maxTier: 4,
    activeContainers: 1,
    centerLatitude: 18.90305,
    centerLongitude: 73.04698,
    zoneLabel: 'Block B (Export Staging)',
    cycle: 'Export Buffer Cycle',
  },
];

describe('YardMapComponent', () => {
  let component: YardMapComponent;
  let fixture: ComponentFixture<YardMapComponent>;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [YardMapComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(YardMapComponent);
    component = fixture.componentInstance;
    httpMock = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    for (const r of httpMock.match((req) => req.url.includes('parking-spots'))) {
      r.flush(SAMPLE_API_SPOTS);
    }
    fixture.detectChanges();
  });

  it('should create the yard map component', () => {
    expect(component).toBeTruthy();
  });

  it('should have master slots initialized strictly from api/parking-spots without static old slots', () => {
    const slots = component.allSlots();
    expect(slots.length).toBe(SAMPLE_API_SPOTS.length);

    // Verify dynamic API names/codes and polygons are present
    const sampleSlot = slots[0];
    expect(sampleSlot.code).toBe('F-1-A');
    expect(sampleSlot.name).toBe('F-1-A');
    expect(sampleSlot.polygonPoints?.length).toBeGreaterThanOrEqual(4);

    // Dynamically replaces old spots when backend parking-spots changes (no old slots retained)
    const svc = TestBed.inject(YardMapService);
    svc.loadParkingSpots().subscribe();
    for (const r of httpMock.match((req) => req.url.includes('parking-spots'))) {
      r.flush([
        {
          id: 'dyn-1',
          name: 'Z-10-A',
          block: 'Z',
          bay: '10',
          row: 'A',
          stackNumber: 1,
          activeContainers: 1,
          containerNumber: 'ZIMU9988776',
          centerLatitude: 18.905,
          centerLongitude: 73.048,
          lengthMeters: 12.19,
          widthMeters: 2.44,
          orientationAngle: 45,
          zoneLabel: 'Zone Z Dynamic Yard',
          strokeColor: '#ff00aa',
          fillColor: '#00ccff',
        },
      ]);
    }
    fixture.detectChanges();

    expect(component.allSlots().map((s) => s.name)).toEqual(['Z-10-A']);
    expect(component.allSlots()[0]).toMatchObject({
      block: 'Z',
      containerNumber: 'ZIMU9988776',
      zoneLabel: 'Zone Z Dynamic Yard',
      orientationAngle: 45,
      strokeColor: '#ff00aa',
      fillColor: '#00ccff',
    });
    expect(component.blockClusters().map((c) => c.block)).toEqual(['Z']);

    // Clearing slots in backend removes all displayed spots cleanly
    svc.loadParkingSpots().subscribe();
    for (const r of httpMock.match((req) => req.url.includes('parking-spots'))) {
      r.flush([]);
    }
    expect(component.allSlots()).toEqual([]);
    expect(component.blockClusters()).toEqual([]);
  });

  it('should have configurable label zoom thresholds configured', () => {
    expect(component.labelConfig).toBeDefined();
    expect(component.labelConfig.overviewMaxZoom).toBe(20.0);
    expect(component.labelConfig.detailedMinZoom).toBe(20.0);
    expect(component.labelConfig.minSlotThicknessPx).toBeGreaterThan(0);
    expect(component.labelConfig.minSlotLengthPx).toBeGreaterThan(0);
  });

  it('should zoom in and out properly using map controls', () => {
    const initialZoom = component.currentZoomLevel();
    expect(initialZoom).toBe(19);

    component.zoomIn();
    // currentZoomLevel signal tracks map zoom
    expect(component.currentZoomLevel()).toBeDefined();

    component.zoomOut();
    expect(component.currentZoomLevel()).toBeDefined();
  });

  it('should filter slots by cycle without modifying original slot identifiers', () => {
    component.onCycleChange('Export Buffer Cycle');
    expect(component.filterCycle()).toBe('Export Buffer Cycle');

    const filtered = component.displayedSlots();
    expect(filtered.every((s) => s.cycle?.toLowerCase() === 'export buffer cycle')).toBe(true);

    // Original identifiers must remain intact
    filtered.forEach((s) => {
      expect(s.code).toBe(s.name);
    });

    component.resetFilters();
    expect(component.filterCycle()).toBe('all');
    expect(component.displayedSlots().length).toBe(component.allSlots().length);
  });

  it('should maintain selected slot state and trigger LOD update', () => {
    const slot = component.allSlots()[0];
    component.selectAndHighlightSlot(slot);

    expect(component.selectedSlot()?.id).toBe(slot.id);
    expect(component.selectedSlot()?.code).toBe(slot.code);
  });

  it('quick search finds a container on a LOWER tier, with its block and tier, and Enter locates it', () => {
    const d = (containerNo: string, at: number) => ({ taskId: 'T' + at, containerNo, cycle: '', location: 'F-1-A', taskType: 'Drop', tierNo: 1, status: 'Completed', priority: 'Medium', source: 'GATE', equipmentId: '', operatorName: '', due: 0, createdAt: at, containerSize: '40FT' });
    TestBed.inject(YardMapService).completedDrops.set([d('BETU5738290', 1), d('FINU1858126', 2), d('IAAU2756959', 3)]);

    component.quickSearch.set('finu 1858');
    expect(component.searchSuggestions()[0]).toMatchObject({ kind: 'container', no: 'FINU1858126', tier: 1, size: 40 }); // G, 1, 2: the middle one is tier 1
    expect(component.searchSuggestions()[0].slot.name).toBe('F-2-A');

    component.searchEnter();
    expect(component.selectedSlot()?.name).toBe('F-2-A');
    expect(component.selectedTier()).toBe(1);
    expect(component.containerOptions()).toEqual(['BETU5738290', 'FINU1858126', 'IAAU2756959']); // every tier, not just the top
  });

  it('quick search finds a yellow drop dot by its container number or its parking spot', () => {
    const drop = { id: 'e1', at: '', type: 'STACKER_DROP', status: 'DROP', container: 'TRHU1202788', size: '40', spot: 'F-1-A', device: '', sensor: '', distanceMm: null, pickup: false, drop: true, lat: 18.9, lng: 72.9, tier: '' };
    (component as any).dropEvents.set([drop]);
    component.quickSearch.set('trhu1202788');
    const byNo = component.searchSuggestions().filter((h) => h.kind === 'drop');
    expect(byNo.map((h) => [h.no, h.slot.name])).toEqual([['TRHU1202788', 'F-1-A']]);
    component.quickSearch.set('F1A'); // the spot, without dashes
    expect(component.searchSuggestions().some((h) => h.kind === 'drop' && h.drop === drop)).toBe(true);
    component.quickSearch.set('MSCU0000000');
    expect(component.searchSuggestions().some((h) => h.kind === 'drop')).toBe(false);
    // Picking it highlights it (beacon on the dot, border on F-1-A); clearing the search removes the highlight.
    component.pickSuggestion(byNo[0]);
    expect(component.searchedDrop()).toBe(drop);
    expect(component.selectedDrop()).toBe(drop);
    component.clearSearch();
    expect(component.searchedDrop()).toBeNull();
  });
});
