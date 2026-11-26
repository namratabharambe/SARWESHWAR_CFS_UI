import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of } from 'rxjs';
import { ContainerSearch, fromInventory, isGatedOut } from './container-search';
import { TaskApi, taskBody } from './task-api';
import { InventoryApiService } from 'shared/services/inventory-api.service';

/** GET /inventory/containers rows (live shape): one row per stay. */
const row = (containerNo: string, extra: Record<string, unknown> = {}) => ({
  containerNo, sizeType: '40', isoCode: '45G1', currentLocation: '-', yardSlot: null, yardStatus: 'In Yard',
  gateInAt: '2026-11-24T09:16:29Z', gateOutAt: null, activeHolds: 0, ...extra,
});
const ROWS = [
  row('MSMU2565131', { yardStatus: 'Gate Out', gateInAt: '2026-11-02T09:00:00Z', gateOutAt: '2026-11-04T17:42:00Z' }), // left the yard
  row('MSNU6683964', { currentLocation: 'B-2-B-3', yardSlot: { block: 'B', row: '2', bay: 'B', tier: '3' } }), // placed by a drop task
  row('MSNU6041331'), // gated in, not placed yet
];

function setup(rows = ROWS, yard?: object) {
  TestBed.configureTestingModule({
    providers: [
      { provide: InventoryApiService, useValue: { containers: () => of({ items: rows, total: rows.length }), containerDetail: () => of(undefined) } },
      { provide: TaskApi, useValue: { container: () => of(yard), holds: () => of([]), containerMove: () => of(undefined) } },
    ],
  });
  return TestBed.inject(ContainerSearch);
}

describe('ContainerSearch: search and location from the inventory API', () => {
  it('takes the location from the inventory record (current slot, or GATE when not placed yet)', async () => {
    const hits = await firstValueFrom(setup().search('MS'));
    expect(hits.find((h) => h.no === 'MSNU6683964')).toMatchObject({ location: 'B-2-B-3', sizeType: '40', isoCode: '45G1', detail: 'Block B, Row 2, Bay B, Tier 3' });
    expect(hits.find((h) => h.no === 'MSNU6041331')).toMatchObject({ location: 'GATE', hint: 'At gate' });
  });

  it('leaves gated-out containers out of the task-creation search', async () => {
    const s = setup();
    expect(isGatedOut((await firstValueFrom(s.search('MS'))).find((h) => h.no === 'MSMU2565131')!)).toBe(true);
    expect((await firstValueFrom(s.searchInYard('MS'))).map((h) => h.no)).toEqual(['MSNU6683964', 'MSNU6041331']);
  });

  it('judges a container by its newest stay (gate out, then gated in again = in the yard)', async () => {
    const back = [row('TGHU1234567', { yardStatus: 'Gate Out', gateInAt: '2026-11-01T00:00:00Z', gateOutAt: '2026-11-03T00:00:00Z' }), row('TGHU1234567', { gateInAt: '2026-11-20T00:00:00Z' })];
    const [hit] = await firstValueFrom(setup(back).search('TGHU'));
    expect(isGatedOut(hit)).toBe(false);
  });

  it('keeps the inventory location after loading, even when the YardOps record still has the old slot', async () => {
    const yard = { no: 'MSNU6683964', sizeType: "20' Dry", location: 'A-5-C-G', detail: '', suggested: { slot: '', score: 0, tags: [] }, alternatives: [] };
    const s = setup(ROWS, yard);
    const hit = (await firstValueFrom(s.search('MSNU668')))[0];
    const full = await firstValueFrom(s.load(hit));
    expect(full).toMatchObject({ location: 'B-2-B-3', sizeType: '40' });
    expect(full.moveRequest?.source_location).toBe('B-2-B-3'); // the AI plans from the location the screen shows
  });

  it('asks Parking AI once per load, from the location the screen shows', async () => {
    const yard = { no: 'MSNU6683964', sizeType: '40', location: 'GATE', detail: '', suggested: { slot: '', score: 0, tags: [] }, alternatives: [] };
    const sent: string[] = [];
    TestBed.configureTestingModule({
      providers: [
        { provide: InventoryApiService, useValue: { containers: () => of({ items: ROWS }), containerDetail: () => of(undefined) } },
        { provide: TaskApi, useValue: { container: () => of(yard), holds: () => of([]), containerMove: (r: any) => (sent.push(r.source_location), of(undefined)) } },
      ],
    });
    const s = TestBed.inject(ContainerSearch);
    await firstValueFrom(s.load((await firstValueFrom(s.search('MSNU668')))[0]));
    expect(sent).toEqual(['B-2-B-3']);
  });

  it('sends the task type picked on Create Task to Parking AI exactly as shown', async () => {
    let body: any;
    TestBed.configureTestingModule({
      providers: [
        { provide: InventoryApiService, useValue: { containers: () => of({ items: ROWS }), containerDetail: () => of(undefined) } },
        { provide: TaskApi, useValue: { container: () => of(undefined), holds: () => of([]), containerMove: (r: any) => ((body = r), of(undefined)) } },
      ],
    });
    const s = TestBed.inject(ContainerSearch);
    await firstValueFrom(s.load((await firstValueFrom(s.search('MSNU668')))[0], { taskType: 'Rehandle' }));
    expect(body.task_type).toBe('Rehandle');
  });

  it('takes the containers above (stack details) from the AI cascading plan', async () => {
    const step = { step: 1, containerNo: 'MSNU6683964', size: 40, from: 'F-2-A-1', buffer: 'F-2-B-1', options: [{ slot: 'F-2-B-1', score: 100, tags: [] }, { slot: 'F-2-C-G', score: 72, tags: [] }], instruction: 'Step 1' };
    TestBed.configureTestingModule({
      providers: [
        { provide: InventoryApiService, useValue: { containers: () => of({ items: [row('SUDU6755180', { currentLocation: 'F-2-A-G' })] }), containerDetail: () => of(undefined) } },
        { provide: TaskApi, useValue: { container: () => of(undefined), holds: () => of([]), containerMove: () => of({ alternatives: [], raw: {}, cascade: { target: 'F-2-A-G', totalBlockers: 1, canPickNow: false, rationale: '', steps: [step] } }) } },
      ],
    });
    const s = TestBed.inject(ContainerSearch);
    const full = await firstValueFrom(s.load((await firstValueFrom(s.search('SUDU')))[0]));
    expect(full.above).toEqual(['MSNU6683964']);
    expect(full.aboveDetail?.[0]).toMatchObject({ no: 'MSNU6683964', location: 'F-2-A-1', suggested: { slot: 'F-2-B-1' } });
  });

  it('maps a row without a slot as at the gate', () => {
    expect(fromInventory(row('X1'))).toMatchObject({ no: 'X1', location: 'GATE', detail: 'At gate (not yet placed in yard)', gatedOut: false });
  });
});

describe('Create Task sends the size the UI shows', () => {
  it('normalises the shown size to the API form, and sends none when unknown', () => {
    expect(taskBody({ container: 'YMLU9000350', containerSize: "40' HC" })['containerSize']).toBe('40');
    expect(taskBody({ container: 'X', containerSize: '20' })['containerSize']).toBe('20');
    expect(taskBody({ container: 'X', containerSize: '-' })['containerSize']).toBeUndefined();
  });
  it('sends the type from the ISO code, else from the size text', () => {
    expect(taskBody({ container: 'X', containerSize: '40', containerIso: '45r1' })).toMatchObject({ containerType: 'REEFER', isoCode: '45R1' });
    expect(taskBody({ container: 'X', containerSize: '20', containerIso: '22G1' })['containerType']).toBe('DRY');
    expect(taskBody({ container: 'X', containerSize: "40' Dry" })['containerType']).toBe('DRY');
    expect(taskBody({ container: 'X', containerSize: '20' })['containerType']).toBeUndefined();
  });
});

describe('Create Task: Container Type / Movement Category / Special Handling from the inventory', () => {
  it('reads them from GET /inventory/containers ("-" = none) and sends them with the task', () => {
    const f = fromInventory(row('HLHU8426339', { containerType: '-', movementCategory: 'Loaded In', specialHandling: 'Heavy Lift (> 25 MT)' }));
    expect(f.category).toEqual({ containerType: '', movementCategory: 'Loaded In', specialHandling: 'Heavy Lift (> 25 MT)' });
    const b = taskBody({ container: 'HLHU8426339', containerSize: '40', containerIso: '45G1', category: f.category });
    expect(b).toMatchObject({ containerType: 'DRY', movementCategory: 'Loaded In', specialHandling: 'Heavy Lift (> 25 MT)' });
    expect(taskBody({ container: 'X', category: { containerType: 'Import', movementCategory: '', specialHandling: '' } })).toMatchObject({ containerType: 'Import', movementCategory: null, specialHandling: null });
  });
});

describe('Parking AI container-move: Container Type / Movement Category / Special Handling', () => {
  it('sends the inventory values in the payload (left out when the inventory has none)', async () => {
    let body: any;
    TestBed.configureTestingModule({
      providers: [
        { provide: InventoryApiService, useValue: { containers: () => of({ items: [row('HLHU8426339', { containerType: 'IMPORT', movementCategory: 'LOADED OUT', specialHandling: 'STRING' })] }), containerDetail: () => of(undefined) } },
        { provide: TaskApi, useValue: { container: () => of(undefined), holds: () => of([]), containerMove: (r: any) => ((body = r), of(undefined)) } },
      ],
    });
    const s = TestBed.inject(ContainerSearch);
    await firstValueFrom(s.load((await firstValueFrom(s.search('HLHU')))[0], { taskType: 'Pickup' }));
    expect(body).toMatchObject({ container_number: 'HLHU8426339', task_type: 'Pickup', container_type: 'IMPORT', movement_category: 'LOADED OUT' });
    expect(body.special_handling).toBeUndefined(); // "STRING" (a database null) is not sent
  });
});

describe('Container Type is never By Cargo', () => {
  it('ESLU4243699: cargoType Import but containerType "-" sends no container_type and shows the ISO type on the card', async () => {
    let body: any;
    const r = row('ESLU4243699', { sizeType: '40', isoCode: '45G1', cargoType: 'Import', status: 'Import', containerType: '-', movementCategory: '-', specialHandling: '-' });
    TestBed.configureTestingModule({
      providers: [
        { provide: InventoryApiService, useValue: { containers: () => of({ items: [r] }), containerDetail: () => of({ containerType: 'DRY', cargoType: 'Import' }) } },
        { provide: TaskApi, useValue: { container: () => of({ no: 'ESLU4243699', containerType: 'DRY', sizeType: '40', location: 'GATE', detail: '', suggested: { slot: '', score: 0, tags: [] }, alternatives: [] }), holds: () => of([]), containerMove: (q: any) => ((body = q), of(undefined)) } },
      ],
    });
    const s = TestBed.inject(ContainerSearch);
    const hit = (await firstValueFrom(s.search('ESLU')))[0];
    expect(hit.category).toEqual({ containerType: '', movementCategory: '', specialHandling: '' });
    const full = await firstValueFrom(s.load(hit, { taskType: 'Pickup' }));
    expect(body.container_type).toBeUndefined(); // not "Import" (By Cargo), not "DRY" (ISO)
    expect(full.containerType).toBe('Dry'); // card line: 40 · Dry (45G1)
    expect(full.category?.containerType).toBe('');
  });
});
