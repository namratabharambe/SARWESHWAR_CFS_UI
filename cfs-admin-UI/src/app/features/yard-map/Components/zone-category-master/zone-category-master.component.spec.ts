import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ZoneCategoryMasterComponent } from './zone-category-master.component';
import { ZoneStore } from './zone-store.service';
import { YardMapService } from '../../yard-map.service';
import { nextZoneId, zoneHasSlot, zoneOutlines } from './zone-category-master.models';
import { ZonePreviewMapComponent } from './zone-preview-map.component';
import * as L from 'leaflet';

const slot = (name: string, block: string, row: string) => ({ id: name, name, code: name, block, row, lat: 18.9, lng: 73.04 }) as any;
const SLOTS = [slot('A-1-A', 'A', 'A'), slot('A-3-A', 'A', 'A'), slot('A-1-B', 'A', 'B'), slot('B-1-A', 'B', 'A')];

describe('Zone & Category', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [ZoneCategoryMasterComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: YardMapService, useValue: { placedSlots: signal(SLOTS) } }],
    });
  });

  it('starts empty (no dummy data) and asks for a category first', () => {
    const f = TestBed.createComponent(ZoneCategoryMasterComponent);
    f.detectChanges();
    expect(f.componentInstance.zonesList()).toEqual([]);
    expect(f.componentInstance.categoriesList()).toEqual([]);
    expect((f.nativeElement as HTMLElement).textContent).toContain('Create a category in Category Master first');
  });

  it('creates a category, then zones named after their block (A-01, A-02) with the picked colour, saved for the map', () => {
    const f = TestBed.createComponent(ZoneCategoryMasterComponent);
    const c = f.componentInstance;
    f.detectChanges();

    c.openAddCategoryModal();
    c.onCategoryNameChange('Import');
    expect(c.modalCatCode()).toBe('CAT-IMP');
    c.modalCatColor.set('#1976d2');
    c.saveCategoryModal();
    expect(c.categoriesList().map((x) => [x.categoryName, x.categoryCode, x.colorHex])).toEqual([['Import', 'CAT-IMP', '#1976D2']]);

    c.openAddZoneModal();
    f.detectChanges(); // the form renders
    expect(c.blockOptions()).toEqual(['A', 'B']);
    expect(c.modalColorHex()).toBe('#1976D2'); // the category's colour is suggested
    c.toggleBlock('A');
    expect(c.modalZoneId()).toBe('A-01');
    expect(c.stackOptions()).toEqual([1, 3]); // stack numbers, not row letters
    c.toggleStack(1);
    expect(c.modalSlotCount()).toBe(2);
    c.modalZoneName.set('Import stacking');
    c.modalColorHex.set('#10b981');
    c.saveZoneModal();

    c.openAddZoneModal();
    c.toggleBlock('A');
    expect(c.modalZoneId()).toBe('A-02');
    c.modalZoneName.set('Whole block');
    c.modalShowColor.set(false); // no colour: not tinted on the map
    c.saveZoneModal();
    f.detectChanges();

    const store = TestBed.inject(ZoneStore);
    expect(store.zones().map((z) => [z.zoneId, z.colorHex, z.blocks, z.stacks])).toEqual([
      ['A-01', '#10B981', ['A'], [1]],
      ['A-02', '', ['A'], []],
    ]);
    expect(JSON.parse(localStorage.getItem('cfs.yard.zones.v1')!)).toHaveLength(2);
    expect(store.colouredZones().map((z) => z.zoneId)).toEqual(['A-01']);
    expect(store.zoneOf(SLOTS[1])?.zoneId).toBe('A-02'); // stack 3 is only in A-02
    expect(c.slotCount().get(store.zones()[0].id)).toBe(2);
    expect((f.nativeElement as HTMLElement).textContent).toContain('Import stacking');

    // A category in use cannot be deleted.
    c.deleteCategory(c.categoriesList()[0].id);
    expect(c.categoryToDelete()).toBeNull();
  });

  it('refuses a zone without a block or a name', () => {
    const c = TestBed.createComponent(ZoneCategoryMasterComponent).componentInstance;
    c.openAddCategoryModal();
    c.onCategoryNameChange('Export');
    c.saveCategoryModal();
    c.openAddZoneModal();
    c.saveZoneModal();
    expect(c.formError()).toContain('block');
    c.toggleBlock('B');
    c.saveZoneModal();
    expect(c.formError()).toContain('name');
    expect(TestBed.inject(ZoneStore).zones()).toEqual([]);
  });
});

describe('zone boundary', () => {
  // Block X: stacks 1, 3, 5 (lng 0, 1, 2), two rows each (lat 0 and 1), each slot a 1 x 1 square.
  const sq = (block: string, stack: number, lat: number, lng: number) => ({
    block, stackNumber: stack, name: `${block}-${stack}-${lat ? 'B' : 'A'}`, lat: lat + 0.5, lng: lng + 0.5,
    polygonPoints: [{ lat, lng }, { lat, lng: lng + 1 }, { lat: lat + 1, lng: lng + 1 }, { lat: lat + 1, lng }],
  });
  const block = [1, 3, 5].flatMap((n, i) => [sq('X', n, 0, i), sq('X', n, 1, i)]);
  const span = (o: { lng: number }[]) => [Math.min(...o.map((p) => p.lng)), Math.max(...o.map((p) => p.lng))];

  it('is one outline round the whole block, or round each run of neighbouring picked stacks', () => {
    expect(zoneOutlines({ blocks: ['X'], stacks: [] }, block).map(span)).toEqual([[0, 3]]);
    expect(zoneOutlines({ blocks: ['X'], stacks: [1, 3] }, block).map(span)).toEqual([[0, 2]]);
    // 1 and 5 picked, 3 not: two outlines, stack 3 stays outside.
    expect(zoneOutlines({ blocks: ['X'], stacks: [1, 5] }, block).map(span)).toEqual([[0, 1], [2, 3]]);
    expect(zoneOutlines({ blocks: ['Y'], stacks: [] }, block)).toEqual([]);
  });

  it('the zone form opens a map of the picked block with the zone boundary, and a slot click picks its stack', () => {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [ZonePreviewMapComponent],
    });
    const f = TestBed.createComponent(ZonePreviewMapComponent);
    f.componentRef.setInput('slots', block.map((s, i) => ({ ...s, id: 's' + i, code: '' })));
    f.componentRef.setInput('blocks', ['X']);
    f.componentRef.setInput('stacks', [1]);
    f.componentRef.setInput('color', '#10B981');
    f.detectChanges();
    const c = f.componentInstance as any;
    const layers: any[] = c.layer.getLayers();
    const boundary = layers.filter((l) => l instanceof L.Polygon && l.options.fill === false && l.options.color === '#10B981');
    expect(boundary).toHaveLength(1);
    const filled = layers.filter((l) => l instanceof L.Polygon && l.options.fillColor === '#10B981');
    expect(filled).toHaveLength(2); // the two slots of stack 1
    const picked: number[] = [];
    f.componentInstance.stackToggled.subscribe((n) => picked.push(n));
    layers.find((l) => l instanceof L.Polygon && l.options.fillColor !== '#10B981' && l.options.fill !== false).fire('click');
    expect(picked).toEqual([3]);
  });
});

describe('zone helpers', () => {
  it('numbers zones per block and skips numbers in use', () => {
    const z = (zoneId: string) => ({ id: zoneId, zoneId }) as any;
    expect(nextZoneId('a', [])).toBe('A-01');
    expect(nextZoneId('A', [z('A-01'), z('A-03'), z('B-02')])).toBe('A-02');
    expect(nextZoneId('HS', [z('HS-01')])).toBe('HS-02');
    expect(zoneHasSlot({ blocks: ['A'], stacks: [] }, { block: 'a', name: 'A-7-C' })).toBe(true);
    expect(zoneHasSlot({ blocks: ['A'], stacks: [1, 3] }, { block: 'A', name: 'A-5-A' })).toBe(false);
    expect(zoneHasSlot({ blocks: ['A'], stacks: [5] }, { block: 'A', name: 'A-5-A' })).toBe(true);
  });
});
