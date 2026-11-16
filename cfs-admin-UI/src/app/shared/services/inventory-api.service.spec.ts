import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { InventoryApiService, toInventoryItem } from './inventory-api.service';
import { matchesQuick, NO_QUICK } from 'shared/types/inventory/inventory-view';

/** One row of GET /gate/api/v1/inventory/containers as the live API returns it (16 Nov 2026). */
const ROW = {
  id: '8b62b59c', containerNo: 'DEMO1653177', sizeType: '40FT', isoCode: '45G1', line: 'MSC', fullEmpty: 'Full',
  cargoType: 'Import', status: 'Special Hold', currentLocation: 'In Yard', yardSlot: { block: 'A', row: '12', bay: '03', tier: '2' },
  gateInAt: '2026-11-13T16:08:00+00:00', gateOutAt: null, daysInYard: 2, activeHolds: 1, condition: 'Good', damageFlag: false,
  hazardous: true, isStarred: false, customerName: 'ABC Logistics', bookingNo: 'BKG-3177', boeNo: 'BOE-53177',
};

describe('InventoryApiService', () => {
  it('maps a live container row, including cargo and hazardous', () => {
    const c = toInventoryItem(ROW);
    expect(c).toMatchObject({ containerNo: 'DEMO1653177', cargoType: 'Import', hazardous: true, block: 'A', row: '12', bay: '03', daysInYard: 2, yardStatus: 'Hold', blNumber: 'BOE-53177' });
    expect(c.holds).not.toBe('-');
  });

  it('pages /containers by `total` (the response has no page number) and stops', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const api = TestBed.inject(InventoryApiService);
    const http = TestBed.inject(HttpTestingController);
    let rows: any[] = [];
    api.allContainers().subscribe((r) => (rows = r));

    const page = (n: number) => http.expectOne((r) => r.url.endsWith('/gate/api/v1/inventory/containers') && r.params.get('page') === String(n));
    page(1).flush({ items: Array(200).fill(ROW), total: 450 });
    page(2).flush({ items: Array(200).fill(ROW), total: 450 });
    page(3).flush({ items: Array(50).fill(ROW), total: 450 });
    http.verify(); // no 4th request

    expect(rows.length).toBe(450);
  });
});

describe('By Cargo filter', () => {
  const c = toInventoryItem(ROW); // Import, hazardous
  const by = (cargo: string) => matchesQuick(c, { ...NO_QUICK, cargo });
  it('matches the cargo type, and Hazardous by its flag', () => {
    expect([by('All'), by('Import'), by('Hazardous')]).toEqual([true, true, true]);
    expect([by('Export'), by('Empty')]).toEqual([false, false]);
    expect(matchesQuick(toInventoryItem({ ...ROW, hazardous: false }), { ...NO_QUICK, cargo: 'Hazardous' })).toBe(false);
  });
});
