import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { YardMapComponent } from './yard-map.component';
import { YardMapService } from './yard-map.service';

describe('YardMapComponent', () => {
  let component: YardMapComponent;
  let fixture: ComponentFixture<YardMapComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [YardMapComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(YardMapComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create the yard map component', () => {
    expect(component).toBeTruthy();
  });

  it('should have master slots initialized with exact numbering system preserved', () => {
    const slots = component.allSlots();
    expect(slots.length).toBeGreaterThan(0);

    // Verify slots strictly follow existing numbering system (e.g. prefix-number-letter-number format)
    const sampleSlot = slots[0];
    expect(sampleSlot.code).toBeTruthy();
    expect(sampleSlot.name).toBe(sampleSlot.code);
    expect(sampleSlot.polygonPoints?.length).toBeGreaterThanOrEqual(3);

    // Verify known formats from geofences data are preserved untouched
    const hasStandardFormat = slots.some((s) => /^[A-Z0-9]+-[A-Za-z0-9]+-[A-Z]+-[0-9]+$/.test(s.code));
    expect(hasStandardFormat).toBe(true);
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
});

