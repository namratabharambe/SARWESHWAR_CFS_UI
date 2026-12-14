import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ZoneCategoryMasterComponent } from './zone-category-master.component';
import { OLD_CATEGORIES_KEY, OLD_ZONES_KEY, ZoneStore } from './zone-store.service';
import { YardMapService } from '../../yard-map.service';
import { nextZoneId, zoneHasSlot, zoneOutlines } from './zone-category-master.models';
import { ZonePreviewMapComponent } from './zone-preview-map.component';
import * as L from 'leaflet';

const slot = (name: string, block: string, row: string) => ({ id: name, name, code: name, block, row, lat: 18.9, lng: 73.04 }) as any;
const SLOTS = [slot('A-1-A', 'A', 'A'), slot('A-3-A', 'A', 'A'), slot('A-1-B', 'A', 'B'), slot('B-1-A', 'B', 'A')];

/**
 * A fake /yardops/api with the contract of the backend doc: GET lists (as { data: [...] }), POST answers 201 with a
 * server id, PUT answers the object, DELETE answers 204, or 409 for a category still used by zones / a duplicate.
 */
class FakeYardOps {
  public cats: any[] = [];
  public zones: any[] = [];
  public log: string[] = [];
  private n = 0;
  constructor(private readonly http: HttpTestingController) {}

  /** Answers every request waiting (and the ones those answers start), like a server would. */
  public answer(): void {
    for (let guard = 0; guard < 50; guard++) {
      const reqs = this.http.match(() => true);
      if (!reqs.length) return;
      for (const r of reqs) this.reply(r);
    }
  }

  private reply(r: ReturnType<HttpTestingController['match']>[number]): void {
    const { method, url, body } = r.request;
    expect(url.startsWith('https://api.smartyard.prosperinfotech.com/yardops/api/')).toBe(true);
    const path = url.replace(/^.*\/yardops\/api\//, '');
    const [res, id] = path.split('/');
    this.log.push(`${method} ${res}${id ? '/' + (this.isGuid(id) ? '{id}' : id) : ''}`);
    const list = res === 'zone-categories' ? this.cats : this.zones;
    const dup = (b: any) =>
      res === 'zone-categories'
        ? this.cats.some((c) => c.id !== id && (c.categoryCode === b.categoryCode || c.categoryName === b.categoryName))
        : this.zones.some((z) => z.id !== id && z.zoneId === b.zoneId);
    if (method === 'GET') return r.flush({ data: list });
    if (method === 'DELETE') {
      const used = this.zones.filter((z) => z.categoryId === id).length;
      if (res === 'zone-categories' && used) return r.flush({ message: `Category is used by ${used} zones`, zoneCount: used }, { status: 409, statusText: 'Conflict' });
      list.splice(list.findIndex((x) => x.id === id), 1);
      return r.flush(null, { status: 204, statusText: 'No Content' });
    }
    if (dup(body)) return r.flush({ message: `${body.zoneId ?? body.categoryCode} already exists` }, { status: 409, statusText: 'Conflict' });
    const cat = this.cats.find((c) => c.id === body.categoryId);
    const saved = { ...body, id: id ?? `0000000${++this.n}-aaaa-bbbb-cccc-000000000000`, createdAt: '2026-12-07T09:30:00Z', ...(res === 'zones' ? { categoryName: cat?.categoryName } : {}) };
    if (method === 'POST') list.push(saved);
    else list.splice(list.findIndex((x) => x.id === id), 1, saved);
    r.flush(saved, { status: method === 'POST' ? 201 : 200, statusText: 'OK' });
  }

  private isGuid(s: string): boolean {
    return /^[0-9a-f-]{36}$/i.test(s);
  }
}

describe('Zone & Category (zones API)', () => {
  let api: FakeYardOps;
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [ZoneCategoryMasterComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: YardMapService, useValue: { placedSlots: signal(SLOTS) } }],
    });
    api = new FakeYardOps(TestBed.inject(HttpTestingController));
  });
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('loads both lists from the API on open; starts empty and asks for a category first', () => {
    const f = TestBed.createComponent(ZoneCategoryMasterComponent);
    f.detectChanges();
    expect(f.nativeElement.querySelector('[data-zone-loading]')).not.toBeNull();
    api.answer();
    f.detectChanges();
    expect(api.log).toEqual(['GET zone-categories', 'GET zones']);
    expect(f.componentInstance.zonesList()).toEqual([]);
    expect((f.nativeElement as HTMLElement).textContent).toContain('Create a category in Category Master first');
  });

  it('shows the zones other users saved (GET), with their category name and map colour', () => {
    api.cats = [{ id: 'c1', categoryCode: 'IMP', categoryName: 'Import', colorHex: '#1976D2', priority: 'High', status: 'Active', zoneCount: 1 }];
    api.zones = [{ id: 'z1', zoneId: 'A-01', zoneName: 'Import Stack A', categoryId: 'c1', categoryName: 'Import', colorHex: '#10B981', blocks: ['A'], stacks: [1], status: 'Active', createdAt: '2026-12-07T09:45:00Z' }];
    const f = TestBed.createComponent(ZoneCategoryMasterComponent);
    f.detectChanges();
    api.answer();
    f.detectChanges();
    const store = TestBed.inject(ZoneStore);
    expect(store.zones()[0]).toMatchObject({ zoneId: 'A-01', categoryId: 'c1', category: 'Import', stacks: [1] });
    expect(store.zoneOf(SLOTS[0])?.zoneId).toBe('A-01');
    expect(f.componentInstance.zonesInCategory('Import')).toBe(1);
    expect((f.nativeElement as HTMLElement).textContent).toContain('Import Stack A');
  });

  it('creates a category, then zones (A-01, A-02) on the server: POST bodies as in the doc, ids from the server', () => {
    const f = TestBed.createComponent(ZoneCategoryMasterComponent);
    const c = f.componentInstance;
    f.detectChanges();
    api.answer();

    c.openAddCategoryModal();
    c.onCategoryNameChange('Import');
    expect(c.modalCatCode()).toBe('CAT-IMP');
    c.modalCatColor.set('#1976d2');
    c.saveCategoryModal();
    expect(c.saving()).toBe(true);
    const post = TestBed.inject(HttpTestingController).expectOne((r) => r.method === 'POST');
    expect(post.request.body).toEqual({ categoryCode: 'CAT-IMP', categoryName: 'Import', description: '', colorHex: '#1976D2', priority: 'Normal', status: 'Active' });
    api['reply'](post);
    expect(c.saving()).toBe(false);
    expect(c.isCategoryModalOpen()).toBe(false);
    const catId = c.categoriesList()[0].id;
    expect(catId).toMatch(/^0000000/); // the server's id

    c.openAddZoneModal();
    f.detectChanges();
    expect(c.blockOptions()).toEqual(['A', 'B']);
    c.toggleBlock('A');
    expect(c.modalZoneId()).toBe('A-01');
    c.toggleStack(1);
    c.modalZoneName.set('Import stacking');
    c.modalColorHex.set('#10b981');
    c.saveZoneModal();
    const zpost = TestBed.inject(HttpTestingController).expectOne((r) => r.method === 'POST');
    expect(zpost.request.body).toEqual({ zoneId: 'A-01', zoneName: 'Import stacking', categoryId: catId, colorHex: '#10B981', blocks: ['A'], stacks: [1], status: 'Active' });
    api['reply'](zpost);

    c.openAddZoneModal();
    c.toggleBlock('A');
    expect(c.modalZoneId()).toBe('A-02');
    c.modalZoneName.set('Whole block');
    c.modalShowColor.set(false);
    c.saveZoneModal();
    api.answer();
    f.detectChanges();

    const store = TestBed.inject(ZoneStore);
    expect(store.zones().map((z) => [z.zoneId, z.colorHex, z.blocks, z.stacks, z.category])).toEqual([
      ['A-01', '#10B981', ['A'], [1], 'Import'],
      ['A-02', '', ['A'], [], 'Import'],
    ]);
    expect(api.zones).toHaveLength(2); // on the server
    expect(localStorage.getItem(OLD_ZONES_KEY)).toBeNull(); // nothing kept in the browser
    expect(store.colouredZones().map((z) => z.zoneId)).toEqual(['A-01']);
    expect(c.slotCount().get(store.zones()[0].id)).toBe(2);
    expect((f.nativeElement as HTMLElement).textContent).toContain('Import stacking');

    // Edit = PUT /zones/{id}
    c.editZone(store.zones()[1]);
    c.modalZoneName.set('Whole block A');
    c.saveZoneModal();
    api.answer();
    expect(api.log.at(-1)).toBe('PUT zones/{id}');
    expect(store.zones()[1].zoneName).toBe('Whole block A');

    // A category in use is not offered for delete.
    c.deleteCategory(catId);
    expect(c.categoryToDelete()).toBeNull();

    // Delete = DELETE /zones/{id}
    c.deleteZone(store.zones()[1].id);
    c.confirmDeleteZone();
    api.answer();
    expect(api.log.at(-1)).toBe('DELETE zones/{id}');
    expect(store.zones().map((z) => z.zoneId)).toEqual(['A-01']);
  });

  it('renaming a category (PUT) keeps its zones and shows the new name on them', () => {
    api.cats = [{ id: 'c1', categoryCode: 'IMP', categoryName: 'Import', colorHex: '#1976D2', priority: 'High', status: 'Active' }];
    api.zones = [{ id: 'z1', zoneId: 'A-01', zoneName: 'Stack', categoryId: 'c1', categoryName: 'Import', colorHex: '', blocks: ['A'], stacks: [], status: 'Active' }];
    const c = TestBed.createComponent(ZoneCategoryMasterComponent).componentInstance;
    api.answer();
    c.editCategory(c.categoriesList()[0]);
    c.modalCatName.set('Import Laden');
    c.saveCategoryModal();
    api.answer();
    expect(api.log.at(-1)).toBe('PUT zone-categories/c1');
    expect(TestBed.inject(ZoneStore).zones()[0]).toMatchObject({ categoryId: 'c1', category: 'Import Laden' });
  });

  it('shows the API message when a save is refused (409 duplicate) and keeps the form open', () => {
    api.cats = [{ id: 'c1', categoryCode: 'CAT-IMP', categoryName: 'Import', colorHex: '#1976D2', priority: 'High', status: 'Active' }];
    const c = TestBed.createComponent(ZoneCategoryMasterComponent).componentInstance;
    api.answer();
    api.cats.push({ id: 'c2', categoryCode: 'CAT-EXP', categoryName: 'Export' }); // made by someone else meanwhile
    c.openAddCategoryModal();
    c.onCategoryNameChange('Export');
    c.saveCategoryModal();
    api.answer();
    expect(c.formError()).toBe('CAT-EXP already exists');
    expect(c.isCategoryModalOpen()).toBe(true);
  });

  it('a category delete the server refuses (409, still used) shows its message', () => {
    api.cats = [{ id: 'c1', categoryCode: 'IMP', categoryName: 'Import', colorHex: '#1976D2', priority: 'High', status: 'Active' }];
    const f = TestBed.createComponent(ZoneCategoryMasterComponent);
    const c = f.componentInstance;
    api.answer();
    api.zones.push({ id: 'z9', zoneId: 'B-01', categoryId: 'c1' }); // added by another user since the list loaded
    c.deleteCategory('c1');
    c.confirmDeleteCategory();
    api.answer();
    f.detectChanges();
    expect(c.categoriesList()).toHaveLength(1);
    expect(f.nativeElement.querySelector('[data-zone-error]')?.textContent).toContain('Category is used by 1 zones');
  });

  it('a list that cannot load shows the error and Retry loads it again', () => {
    const f = TestBed.createComponent(ZoneCategoryMasterComponent);
    f.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    // The first GET fails; forkJoin cancels the other one.
    http.expectOne((r) => r.url.endsWith('/zone-categories')).flush({ message: 'No permission' }, { status: 403, statusText: 'Forbidden' });
    http.match(() => true);
    f.detectChanges();
    expect(f.nativeElement.querySelector('[data-zone-error]')?.textContent).toContain('No permission');
    f.componentInstance.reload();
    api.answer();
    f.detectChanges();
    expect(f.nativeElement.querySelector('[data-zone-error]')).toBeNull();
  });

  it('uploads zones saved in this browser before the API (categories first, then zones with the new id), then clears them', () => {
    localStorage.setItem(OLD_CATEGORIES_KEY, JSON.stringify([{ id: 'cat_x', categoryCode: 'CAT-REF', categoryName: 'Reefer', description: '', colorHex: '#0EA5E9', priority: 'High', status: 'Active' }]));
    localStorage.setItem(OLD_ZONES_KEY, JSON.stringify([{ id: 'zone_x', zoneId: 'B-01', zoneName: 'Reefer plugs', category: 'Reefer', colorHex: '#0EA5E9', blocks: ['B'], stacks: [1, 3], status: 'Active', createdAt: 5 }]));
    TestBed.createComponent(ZoneCategoryMasterComponent);
    api.answer();
    expect(api.log).toEqual(['GET zone-categories', 'GET zones', 'POST zone-categories', 'POST zones']);
    expect(api.zones[0]).toMatchObject({ zoneId: 'B-01', categoryId: api.cats[0].id, stacks: [1, 3] });
    expect(TestBed.inject(ZoneStore).zones()[0]).toMatchObject({ zoneId: 'B-01', category: 'Reefer' });
    expect(localStorage.getItem(OLD_ZONES_KEY)).toBeNull();
    expect(localStorage.getItem(OLD_CATEGORIES_KEY)).toBeNull();
  });

  it('refuses a zone without a block or a name (nothing sent)', () => {
    api.cats = [{ id: 'c1', categoryCode: 'EXP', categoryName: 'Export', colorHex: '#1976D2', priority: 'High', status: 'Active' }];
    const c = TestBed.createComponent(ZoneCategoryMasterComponent).componentInstance;
    api.answer();
    c.openAddZoneModal();
    c.saveZoneModal();
    expect(c.formError()).toContain('block');
    c.toggleBlock('B');
    c.saveZoneModal();
    expect(c.formError()).toContain('name');
    expect(api.log).toEqual(['GET zone-categories', 'GET zones']);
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
