import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { CONTAINER_TYPES, HANDLING, MOVEMENTS, RulesStore, mapRule, parkingLocations, ruleBody } from './rules.store';

/** The sample rule of the YardOps API document (section 1.3), as the API would return it. */
const API_RULE = {
  id: 'RULE-001', name: 'Reefer Priority Stacking', category: 'Container Types', description: 'Allots Block A reefer slots',
  containerTypes: ['Reefer'], containerSizes: ['20FT', '40FT'], movementCategories: ['Import'], specialHandling: ['Reefer Monitoring'],
  blocks: ['A'], slots: { A: ['A-1-A-1', 'A-1-A-2'] }, groundSlots: 2, priority: 'High', active: true, icon: 'snowflake', tone: 'blue',
  createdAt: '2026-11-12T09:30:00Z', updatedAt: '2026-11-12T10:00:00Z',
};

describe('RulesStore (YardOps rules API)', () => {
  let store: RulesStore;
  let http: HttpTestingController;
  const at = (path: string) => (r: { url: string }) => r.url.endsWith(path);

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    store = TestBed.inject(RulesStore);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('reads a rule from the API field names', () => {
    const r = mapRule(API_RULE);
    expect(r).toMatchObject({
      id: 'RULE-001', name: 'Reefer Priority Stacking', sizes: ['20FT', '40FT'], movements: ['Import'], handling: ['Reefer Monitoring'],
      areas: ['A'], grids: { A: ['A-1-A-1', 'A-1-A-2'] }, slots: 2, priority: 'High', active: true, icon: 'ac_unit', tone: 'blue',
    });
  });

  it('sends a rule with the API field names', () => {
    const { id, created, updated, ...draft } = mapRule(API_RULE);
    expect(ruleBody(draft)).toMatchObject({
      name: 'Reefer Priority Stacking', category: 'Container Types', containerTypes: ['Reefer'], containerSizes: ['20FT', '40FT'],
      movementCategories: ['Import'], specialHandling: ['Reefer Monitoring'], blocks: ['A'], slots: { A: ['A-1-A-1', 'A-1-A-2'] },
      groundSlots: 2, priority: 'High', active: true,
    });
  });

  it('sends only the selected Rule Category field as container_type / movement_category / special_handling', () => {
    const { id, created, updated, ...draft } = mapRule(API_RULE);
    expect(ruleBody({ ...draft, containerTypes: ['Reefer', 'High Cube'] })).toMatchObject({ container_type: 'Reefer, High Cube', movement_category: null, special_handling: null });
    expect(ruleBody({ ...draft, category: 'Movement Categories' })).toMatchObject({ container_type: null, movement_category: 'Import', special_handling: null });
    expect(ruleBody({ ...draft, category: 'Special Handling' })).toMatchObject({ container_type: null, movement_category: null, special_handling: 'Reefer Monitoring' });
    expect(mapRule({ category: 'Container Types', container_type: 'Reefer, High Cube' }).containerTypes).toEqual(['Reefer', 'High Cube']);
  });

  it('loads the list with page and pageSize, from a paged envelope', () => {
    store.load();
    const req = http.expectOne(at('/rules'));
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('page')).toBe('1');
    expect(req.request.params.get('pageSize')).toBe('100');
    req.flush({ items: [API_RULE], page: 1, pageSize: 100, totalCount: 1 });
    expect(store.rules().map((r) => r.id)).toEqual(['RULE-001']);
    expect(store.demo()).toBe(false);
  });

  it('shows the sample rules, tagged, when the list cannot be loaded', () => {
    store.load();
    http.expectOne(at('/rules')).flush({ message: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });
    expect(store.demo()).toBe(true);
    expect(store.rules().length).toBeGreaterThan(0);
    expect(store.error()).toBe('Your session has expired. Please sign in again.');
  });

  it('calls the right method and path for each action', () => {
    const { id, created, updated, ...draft } = mapRule(API_RULE);
    store.create(draft).subscribe();
    expect(http.expectOne(at('/rules')).request.method).toBe('POST');
    store.update('RULE-001', draft).subscribe();
    expect(http.expectOne(at('/rules/RULE-001')).request.method).toBe('PUT');
    store.setActive('RULE-001', false).subscribe();
    const patch = http.expectOne(at('/rules/RULE-001/status'));
    expect(patch.request.method).toBe('PATCH');
    expect(patch.request.body).toEqual({ active: false });
    store.duplicate('RULE-001').subscribe();
    expect(http.expectOne(at('/rules/RULE-001/duplicate')).request.method).toBe('POST');
    store.remove('RULE-001').subscribe();
    expect(http.expectOne(at('/rules/RULE-001')).request.method).toBe('DELETE');
  });

  it('reads options, blocks and slot allocations', () => {
    store.loadOptions();
    http.expectOne(at('/rules/options')).flush({ containerTypes: ['Reefer'], containerSizes: ['20FT'], movementCategories: ['Import'], specialHandling: ['Hazmat'], priorities: ['Urgent', 'High'] });
    // Container Type / Movement Category / Special Handling are the fixed business lists; sizes and priorities come from the API.
    expect(store.options()).toEqual({ containerTypes: CONTAINER_TYPES, sizes: ['20FT'], movements: MOVEMENTS, handling: HANDLING, priorities: ['Urgent', 'High'] });
    expect([CONTAINER_TYPES.length, MOVEMENTS.length, HANDLING.length]).toEqual([10, 13, 12]);
    expect(CONTAINER_TYPES).toContain('Hazardous');
    expect(CONTAINER_TYPES).toContain('Reefer');
    expect(HANDLING).toContain('Over-Dimensional Cargo (ODC)');
    expect(HANDLING).toContain('Heavy Lift (> 25 MT)');

    store.loadBlocks();
    http.expectOne(at('/yard/blocks')).flush([{ block: 'A', totalSlots: 108, emptySlots: 90 }, { block: 'B', totalSlots: 95, emptySlots: 60 }]);
    expect(store.blocks()).toEqual(['A', 'B']);

    store.loadAllocations();
    http.expectOne(at('/rules/slot-allocations')).flush([{ slot: 'A-1-A-1', ruleId: 'RULE-001', ruleName: 'Reefer Priority Stacking' }]);
    expect(store.allotted()).toEqual({ 'A-1-A-1': { ruleId: 'RULE-001', ruleName: 'Reefer Priority Stacking' } });
  });
});

describe('parkingLocations', () => {
  it('turns selected slots into parking locations: tier dropped, no repeats, yard order', () => {
    expect(parkingLocations(['F-3-A-1', 'f-1-a', 'F-1-A-1', 'F-10-B'])).toEqual(['F-1-A', 'F-3-A', 'F-10-B']);
  });
});
