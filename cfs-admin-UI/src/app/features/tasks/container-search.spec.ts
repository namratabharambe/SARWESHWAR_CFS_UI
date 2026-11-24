import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of } from 'rxjs';
import { GateEventService } from 'shared/services/gate-event.service';
import { ContainerSearch, isGatedOut, lastDrop } from './container-search';
import { TaskApi } from './task-api';
import { InventoryApiService } from 'shared/services/inventory-api.service';

const visit = (no: string, status: string, type: string, at: string) => ({ containerNumber: no, status, events: [{ eventType: type, capturedAt: at }] });

/** Live API shape: a container's Gate In and Gate Out are separate visits, listed newest first. */
const VISITS = [
  visit('MSMU2565131', 'DEPARTED', 'GATE_OUT', '2026-11-04T17:42:00Z'), // left the yard
  visit('MSNU6041331', 'IN_YARD', 'GATE_IN', '2026-11-05T08:32:00Z'), // still in the yard
  visit('MSMU2565131', 'IN_YARD', 'GATE_IN', '2026-11-02T09:00:00Z'), // older gate-in of the departed container
];

describe('ContainerSearch: only gated-in, not gated-out containers can get a task', () => {
  let search: ContainerSearch;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        { provide: TaskApi, useValue: { searchContainers: () => of([]) } },
        { provide: InventoryApiService, useValue: { containerDetail: () => of(undefined) } },
        { provide: GateEventService, useValue: { getVisits: () => of({ items: VISITS }) } },
      ],
    });
    search = TestBed.inject(ContainerSearch);
  });

  it('judges a container by its newest visit, not the last one read', async () => {
    const all = await firstValueFrom(search.search('MS'));
    const departed = all.find((h) => h.no === 'MSMU2565131')!;
    expect(isGatedOut(departed)).toBe(true);
    expect(isGatedOut(all.find((h) => h.no === 'MSNU6041331')!)).toBe(false);
  });

  it('leaves gated-out containers out of the task-creation search', async () => {
    const inYard = await firstValueFrom(search.searchInYard('MS'));
    expect(inYard.map((h) => h.no)).toEqual(['MSNU6041331']);
  });
});

describe('ContainerSearch: Create Task shows the size the gate recorded', () => {
  it('keeps the gate size over the yard record, also after loading the container', async () => {
    const gate = { containerNumber: 'BSIU3023687', status: 'IN_YARD', containers: [{ containerNumber: 'BSIU3023687', size: '20', isoCode: '22R1' }], events: [{ eventType: 'GATE_IN', capturedAt: '2026-11-05T08:00:00Z' }] };
    const yard = { no: 'BSIU3023687', sizeType: "40' Dry", location: 'A-1-1-1', detail: '', suggested: { slot: '', score: 0, tags: [] }, alternatives: [] };
    TestBed.configureTestingModule({
      providers: [
        { provide: TaskApi, useValue: { searchContainers: () => of([yard]), container: () => of(yard), dropLocations: () => of([]), recommend: () => of(undefined), containerMove: () => of(undefined), holds: () => of([]) } },
        { provide: InventoryApiService, useValue: { containerDetail: () => of(undefined) } },
        { provide: GateEventService, useValue: { getVisits: () => of({ items: [gate] }) } },
      ],
    });
    const search = TestBed.inject(ContainerSearch);
    const [hit] = await firstValueFrom(search.searchInYard('BSIU'));
    expect(hit).toMatchObject({ sizeType: '20', isoCode: '22R1' });
    expect((await firstValueFrom(search.load(hit))).sizeType).toBe('20');
  });

  it('Task Detail (lookup by number) shows the same gate size, not the yard one', async () => {
    const gate = { containerNumber: 'BSIU3023687', status: 'IN_YARD', containers: [{ containerNumber: 'BSIU3023687', size: '20' }], events: [{ eventType: 'GATE_IN', capturedAt: '2026-11-05T08:00:00Z' }] };
    const yard = { no: 'BSIU3023687', sizeType: "40' Dry", location: 'A-1-1-1', detail: '', suggested: { slot: '', score: 0, tags: [] }, alternatives: [] };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: TaskApi, useValue: { searchContainers: () => of([yard]), container: () => of(yard), dropLocations: () => of([]), recommend: () => of(undefined), containerMove: () => of(undefined), holds: () => of([]) } },
        { provide: InventoryApiService, useValue: { containerDetail: () => of(undefined) } },
        { provide: GateEventService, useValue: { getVisits: () => of({ items: [gate] }) } },
      ],
    });
    expect((await firstValueFrom(TestBed.inject(ContainerSearch).lookup('bsiu3023687'))).sizeType).toBe('20');
  });
});

describe('ContainerSearch: size without a gate visit', () => {
  it('prefers the inventory API size over a disagreeing yard record', async () => {
    const yard = { no: 'BSIU2885666', sizeType: "40' Dry", location: '', detail: '', suggested: { slot: '', score: 0, tags: [] }, alternatives: [] };
    TestBed.configureTestingModule({
      providers: [
        { provide: TaskApi, useValue: { searchContainers: () => of([yard]), container: () => of(yard), dropLocations: () => of([]), recommend: () => of(undefined), containerMove: () => of(undefined), holds: () => of([]) } },
        { provide: InventoryApiService, useValue: { containerDetail: () => of({ containerNo: 'BSIU2885666', sizeType: '20' }) } },
        { provide: GateEventService, useValue: { getVisits: () => of({ items: [] }) } },
      ],
    });
    expect((await firstValueFrom(TestBed.inject(ContainerSearch).lookup('BSIU2885666'))).sizeType).toBe('20');
  });
});


import { taskBody } from './task-api';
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

describe('lastDrop', () => {
  const d = (containerNo: string, location: string, status: string, createdAt: number) => ({ containerNo, location, status, createdAt }) as any;
  it('is the destination of the newest completed drop of that container', () => {
    const drops = [d('MSNU6683964', 'A-5-C-G', 'Completed', 1), d('MSNU6683964', 'B-2-B-3', 'Completed', 2), d('MSNU6683964', 'C-9-A', 'Assigned', 3), d('OTHER', 'D-1-A', 'Completed', 4)];
    expect(lastDrop(drops, 'msnu6683964')).toBe('B-2-B-3');
    expect(lastDrop(drops, 'NONE')).toBeUndefined();
  });
});