import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ManualEntryComponent } from './manual-entry.component';

describe('ManualEntryComponent (gate API)', () => {
  let c: ManualEntryComponent;
  let http: HttpTestingController;
  const at = (path: string) => (r: { url: string }) => r.url.split('?')[0].endsWith(path);

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [ManualEntryComponent], providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    c = TestBed.createComponent(ManualEntryComponent).componentInstance;
    http = TestBed.inject(HttpTestingController);
  });

  /** The three dropdown calls made when the page opens. */
  const answerLists = (movement: unknown, container: unknown, equipment: unknown) => {
    http.expectOne(at('/gate/reference/movement-types')).flush(movement);
    http.expectOne(at('/gate/reference/container-types')).flush(container);
    http.expectOne(at('/equipment')).flush(equipment);
  };

  it('fills the dropdowns from the API, split by direction', () => {
    answerLists(
      [{ code: 'DROP IMPORT', direction: 'IN' }, { code: 'DROP EMPTY', direction: 'IN' }, { code: 'PICKUP EXPORT', direction: 'OUT' }],
      ['DC', 'HC', 'RF'],
      { items: [{ equipmentId: 'RS-09', name: 'Reach Stacker 9' }] },
    );
    expect(c.gateTypes()).toEqual(['DROP IMPORT', 'DROP EMPTY']);
    c.setDir('OUT');
    expect(c.gateTypes()).toEqual(['PICKUP EXPORT']);
    expect(c.types).toEqual(['DC', 'HC', 'RF']);
    expect(c.machines).toEqual(['RS-09']);
    http.verify();
  });

  it('keeps the built-in lists when the reference calls fail', () => {
    const fail = { status: 404, statusText: 'Not Found' };
    http.expectOne(at('/gate/reference/movement-types')).flush(null, fail);
    http.expectOne(at('/gate/reference/container-types')).flush(null, fail);
    http.expectOne(at('/equipment')).flush(null, fail);
    expect(c.gateTypes()).toEqual(['DROP IMPORT', 'DROP EXPORT', 'DROP EMPTY']);
    expect(c.types.length).toBe(10);
    expect(c.machines.length).toBe(8);
    http.verify();
  });

  it('saves with POST /gate/events and only the filled extras', () => {
    answerLists([], [], []);
    Object.assign(c.f, { containerNo: 'abcd1234567', size: '40', area: 'a', column: '12', row: 'c', height: '1', truck: 'mh43bg7788', driver: 'R. Patil', gateType: 'DROP IMPORT', hazardous: true, machine: 'RS-01' });
    c.save();
    const req = http.expectOne(at('/gate/events'));
    expect(req.request.method).toBe('POST');
    const b = req.request.body;
    expect(b).toMatchObject({ eventType: 'IN', deviceId: 'MANUAL', truck: { truckNumber: 'MH43BG7788' }, driver: { driverName: 'R. Patil' } });
    expect(b.container).toEqual({
      containerNumber: 'ABCD1234567', containerNumberConfidence: 1, size: '40FT', damageFlag: false, location: 'A-12-C-1',
      gateType: 'DROP IMPORT', hazardous: true, machine: 'RS-01',
    });
    http.verify();
  });

  it('requires a truck number, as the gate API does', () => {
    answerLists([], [], []);
    Object.assign(c.f, { containerNo: 'ABCD1234567', truck: '  ' });
    c.save();
    expect(c.errors().truck).toBe('Truck number is required.');
    http.verify();
  });

  it('does not call the API when the container number is invalid', () => {
    answerLists([], [], []);
    Object.assign(c.f, { containerNo: 'ABC123', truck: 'MH43BG7788' });
    c.save();
    expect(c.errors().containerNo).toBeTruthy();
    http.verify();
  });
});
