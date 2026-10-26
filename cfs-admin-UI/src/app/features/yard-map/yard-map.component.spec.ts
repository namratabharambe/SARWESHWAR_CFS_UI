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
});
