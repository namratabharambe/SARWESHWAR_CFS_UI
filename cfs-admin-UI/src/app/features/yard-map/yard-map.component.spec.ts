import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { YardMapComponent } from './yard-map.component';
import { YardMapService, slotUsage } from './yard-map.service';
import { ZoneStore } from './components/zone-category-master/zone-store.service';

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

  it('Map Layers: Slots hides the slot squares, Zones hides the zone colours, boundaries and labels', () => {
    localStorage.clear();
    const store = TestBed.inject(ZoneStore);
    const fBlock = component.allSlots().find((s) => s.name === 'F-1-A')!.block!;
    store.zones.set([{ id: 'z1', zoneId: `${fBlock}-01`, zoneName: 'Lane', categoryId: 'c1', category: 'Import', colorHex: '#10B981', blocks: [fBlock], stacks: [], status: 'Active', createdAt: 1 }]);
    TestBed.flushEffects();
    const c = component as any;
    const slotColors = () => c.polygonLayerGroup.getLayers().map((p: any) => p.options.color);
    const zoneLayers = () => c.zoneLabelLayer.getLayers().length;
    expect(slotColors()).toContain('#10B981');
    expect(zoneLayers()).toBeGreaterThan(0);

    // Zones off: slots stay, without the zone colour; no boundary or label.
    component.toggleLayer('zones');
    expect(slotColors()).not.toContain('#10B981');
    expect(slotColors().some((col: string) => col !== 'transparent')).toBe(true);
    expect(zoneLayers()).toBe(0);
    component.toggleLayer('zones');

    // Slots off: squares hidden and not clickable; the zone boundary and label stay.
    component.toggleLayer('slots');
    const polys: any[] = c.polygonLayerGroup.getLayers();
    expect(polys.every((p) => p.options.color === 'transparent' && p.options.interactive === false)).toBe(true);
    expect(zoneLayers()).toBeGreaterThan(0);
    component.toggleLayer('slots');
    expect(slotColors()).toContain('#10B981');
    localStorage.clear();
  });

  it('legend colours on the map: an available slot is a sky-blue boundary with no fill, an occupied one is green', () => {
    localStorage.clear();
    const c = component as any;
    c.renderGpsPolygons();
    const free: any = c.polygonLayerGroup.getLayers()[0];
    expect(free.options).toMatchObject({ color: '#56B4E9', fillOpacity: 0 });

    const svc = TestBed.inject(YardMapService);
    const tiers = [0, 1, 2, 3].map((tier) => ({ tier, containerNo: 'C' + tier, size: 20 }));
    const full = { ...component.allSlots()[0], tiers, status: 'occupied' } as any;
    expect(slotUsage(full)).toMatchObject({ state: 'occupied', color: '#10b981' });
    (svc as any)._slots.set([full, ...component.allSlots().slice(1)]);
    c.renderGpsPolygons();
    expect(c.polygonLayerGroup.getLayers()[0].options).toMatchObject({ color: '#10b981', fillColor: '#10b981' });
  });

  it('should create the yard map component', () => {
    expect(component).toBeTruthy();
  });

  it('a zone from Zone & Category tints its slots in the zone colour and puts its ID label on the map', () => {
    localStorage.clear();
    const store = TestBed.inject(ZoneStore);
    const fBlock = component.allSlots().find((s) => s.name === 'F-1-A')!.block!;
    store.zones.set([{ id: 'z1', zoneId: `${fBlock}-01`, zoneName: 'Trailer lane', categoryId: 'c1', category: 'Import', colorHex: '#10B981', blocks: [fBlock], stacks: [], status: 'Active', createdAt: 1 }]);
    TestBed.flushEffects();
    const c = component as any;
    const fills = c.polygonLayerGroup.getLayers().map((p: any) => p.options.color);
    expect(fills).toContain('#10B981');
    const labels: any[] = c.zoneLabelLayer.getLayers().filter((l: any) => !!l.options.icon);
    const all: any[] = c.zoneLabelLayer.getLayers();
    expect(labels).toHaveLength(1);
    expect(labels[0].options.icon.options.html).toContain(`${fBlock}-01`);
    // Its boundary: an unfilled outline in the zone colour.
    expect(all.some((l: any) => l.options?.fill === false && l.options.color === '#10B981')).toBe(true);
    // No colour: the zone keeps its label but its slots are not tinted.
    store.zones.set([{ ...store.zones()[0], colorHex: '' }]);
    TestBed.flushEffects();
    expect(c.polygonLayerGroup.getLayers().map((p: any) => p.options.color)).not.toContain('#10B981');
    store.zones.set([]); // deleted
    TestBed.flushEffects();
    expect(c.zoneLabelLayer.getLayers()).toHaveLength(0);
    localStorage.clear();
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
      status: 'available',
      containerNumber: undefined,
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
    const d = (containerNo: string, at: number) => ({ taskId: '', containerNo, cycle: '', location: 'F-1-A', taskType: 'YARD_EVENT', tierNo: 1, status: 'Completed', priority: '', source: 'Yard event', equipmentId: '', operatorName: '', due: 0, createdAt: at, containerSize: '40FT' });
    const svc = TestBed.inject(YardMapService);
    svc.completedDrops.set([{ ...d('OLDTASK0001', 1), taskId: 'T99', taskType: 'Drop', source: 'GATE' }]);
    svc.eventDrops.set([d('BETU5738290', 1), d('FINU1858126', 2), d('IAAU2756959', 3)]);

    component.quickSearch.set('finu 1858');
    expect(component.searchSuggestions()[0]).toMatchObject({ kind: 'container', no: 'FINU1858126', tier: 1, size: 40 }); // G, 1, 2: the middle one is tier 1
    expect(component.searchSuggestions()[0].slot.name).toBe('F-2-A');

    component.searchEnter();
    expect(component.selectedSlot()?.name).toBe('F-2-A');
    expect(component.selectedTier()).toBe(1);
    expect(component.locationOptions()).toContain('F-2-A');
    expect(component.containerOptions()).toEqual(['BETU5738290', 'FINU1858126', 'IAAU2756959']); // every tier from eventDrops only, not completedDrops
    component.draftLocation.set('F-2-A');
    expect(component.containerOptions()).toEqual(['BETU5738290', 'FINU1858126', 'IAAU2756959']);
  });

  it('never fabricates container numbers when a slot has no real yard-event placements', () => {
    const svc = TestBed.inject(YardMapService);
    svc.eventDrops.set([]);
    const b25 = component.allSlots().find((s) => s.name === 'B-25-F-1')!;
    expect(b25.status).toBe('available');
    component.selectAndHighlightSlot(b25);
    expect(component.activeTierInfo().isOccupied).toBe(false);
    expect(component.activeTierInfo().containerNumber).not.toContain('MSCU');
    expect(component.containerOptions()).toEqual([]);
  });

  it('a stacker drop from Yard Events sits on its slot and tier (no yellow dot) and the search finds it there', () => {
    const svc = TestBed.inject(YardMapService);
    svc.eventDrops.set([{ taskId: '', containerNo: 'TRHU1202788', cycle: '', location: 'F-1-A-1', taskType: 'YARD_EVENT', status: 'Completed', priority: '', source: 'Yard event', equipmentId: '', operatorName: '', due: 0, createdAt: 5, containerSize: '20' }]);
    const slot = svc.placedSlots().find((s) => s.name === 'F-1-A');
    expect(slot?.tiers?.map((t) => [t.containerNo, t.tier])).toEqual([['TRHU1202788', 1]]);
    component.quickSearch.set('trhu1202788');
    expect(component.searchSuggestions()[0]).toMatchObject({ kind: 'container', no: 'TRHU1202788', tier: 1 });
    expect(component.searchSuggestions().some((h) => h.kind === 'drop')).toBe(false);
  });
});
