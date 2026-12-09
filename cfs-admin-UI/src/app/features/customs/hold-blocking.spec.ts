import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { InventoryService } from 'shared/services/inventory.service';
import { toInventoryItem } from 'shared/services/inventory-api.service';
import { hasHold } from 'shared/types/inventory/inventory-view';
import { apiError } from '../tasks/task-store';

describe('Holds in the container lists and the blocking rules', () => {
  it('API 6: a held container row (activeHoldCount / activeHoldTypes / holds) shows On Hold with its type', () => {
    const held = toInventoryItem({ id: 'c1', containerNo: 'MSCU1234567', status: 'Special Hold', activeHolds: 1, activeHoldCount: 1, activeHoldTypes: ['Customs Hold'], holds: 'Customs Hold' });
    expect(held.holds).toBe('Customs Hold');
    expect(hasHold(held)).toBe(true);
    const two = toInventoryItem({ id: 'c2', containerNo: 'MSCU7654321', status: 'In Yard', activeHoldCount: 2, activeHoldTypes: ['Customs Hold', 'Inspection Hold'], holds: 'Customs Hold' });
    expect(two.holds).toBe('Customs Hold, Inspection Hold');
  });

  it('API 6: an unheld row ("holds": "None", no types) is not on hold', () => {
    const free = toInventoryItem({ id: 'c3', containerNo: 'TCLU1111111', status: 'In Yard', activeHoldCount: 0, activeHoldTypes: [], holds: 'None' });
    expect(hasHold(free)).toBe(false);
  });

  it('a yard move refused with 409 (on hold) keeps the container where it was and shows the API message', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    const inv = TestBed.inject(InventoryService);
    const http = TestBed.inject(HttpTestingController);
    const c = toInventoryItem({ id: 'live-1', containerNo: 'MSCU1234567', status: 'In Yard', block: 'B', row: '04', bay: '02', tier: '1', holds: 'Customs Hold', activeHoldCount: 1, activeHoldTypes: ['Customs Hold'] });
    inv.containers.set([c]);
    inv.moveContainer('live-1', { block: 'C', row: '01', bay: '01', tier: '1' });
    const req = http.expectOne((r) => r.method === 'POST' && r.url.endsWith('/inventory/containers/MSCU1234567/moves'));
    expect(req.request.body).toEqual({ toBlock: 'C', toRow: '01', toBay: '01', toTier: '1' });
    req.flush({ message: 'MSCU1234567 is on Customs Hold (HOLD20261208-001).' }, { status: 409, statusText: 'Conflict' });
    expect(inv.toastMessage()).toBe('MSCU1234567 is on Customs Hold (HOLD20261208-001).');
    expect(inv.containers()[0].block).toBe(c.block);
  });

  it('an accepted move updates the container', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    const inv = TestBed.inject(InventoryService);
    const http = TestBed.inject(HttpTestingController);
    inv.containers.set([toInventoryItem({ id: 'live-2', containerNo: 'TCLU1111111', status: 'In Yard', holds: 'None' })]);
    inv.moveContainer('live-2', { block: 'C', row: '01', bay: '01', tier: '1' });
    http.expectOne((r) => r.method === 'POST' && r.url.endsWith('/moves')).flush({});
    expect(inv.containers()[0].block).toBe('C');
  });

  it('task creation and stacker moves refused with CONTAINER_ON_HOLD show the hold message as is', () => {
    const err = { status: 409, error: { code: 'CONTAINER_ON_HOLD', message: 'MSCU1234567 is on Customs Hold (HOLD20261208-001).', hold: { type: 'Customs Hold', ref: 'HOLD20261208-001' } } };
    expect(apiError(err, 'The task could not be created.')).toBe('MSCU1234567 is on Customs Hold (HOLD20261208-001).');
  });
});
