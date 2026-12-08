import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { YardMapService } from './yard-map.service';

/** n stacker drops of different containers, with or without the size on the event. */
const events = (n: number, size?: string) =>
  Array.from({ length: n }, (_, i) => ({
    id: 'e' + i, eventType: 'STACKER_DROP', eventStatus: 'DROP', containerNumber: 'TEST' + String(1000000 + i).slice(-7),
    parkingSpotName: `C-${2 * (i % 40) + 1}-G`, eventTimestamp: new Date(Date.UTC(2026, 11, 7) + i * 1000).toISOString(),
    dropDetected: true, ...(size ? { containerSize: size } : {}),
  }));

describe('Yard Map: container size lookups do not flood the network', () => {
  const setup = () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    const svc = TestBed.inject(YardMapService);
    const http = TestBed.inject(HttpTestingController);
    return { svc, http, sizeCalls: () => http.match((r) => r.url.endsWith('/inventory/containers')) };
  };

  it('looks up no size when the yard events already give it', () => {
    const { svc, http, sizeCalls } = setup();
    svc.loadEventDrops();
    http.expectOne((r) => r.url.endsWith('/yard-events/recent')).flush(events(900, '20'));
    expect(sizeCalls()).toHaveLength(0);
  });

  it('without sizes on the events: one list of the in-yard containers (not 900 searches)', () => {
    const { svc, http, sizeCalls } = setup();
    svc.loadEventDrops();
    http.expectOne((r) => r.url.endsWith('/yard-events/recent')).flush(events(900));
    const calls = sizeCalls();
    expect(calls).toHaveLength(1);
    expect(calls[0].request.params.has('search')).toBe(false);
    expect(calls[0].request.params.getAll('yardStatus')).toEqual(['In Yard', 'Overstay']);
    calls[0].flush({ items: [{ containerNo: 'TEST1000000', sizeType: "40' HC" }], total: 1 });
    expect((svc as any).sizes().get('TEST1000000')).toBe(40); // private: the sizes the map places by
  });

  it('loads the sizes once per session, even when the yard screens reopen', () => {
    const { svc, http, sizeCalls } = setup();
    const open = () => {
      svc.loadDrops();
      http.match((r) => r.url.includes('drop-locations')).forEach((r) => r.flush([
        { containerNo: 'HAMU3566824', location: 'A-01-01', taskId: 'T1' },
        { containerNo: 'NOTF0000001', location: 'A-01-02', taskId: 'T2' }, // not in inventory
      ]));
      http.match((r) => /\/tasks$/.test(r.url) || r.url.includes('yard-events')).forEach((r) => r.flush({ items: [], totalCount: 0 }));
    };
    open();
    const first = sizeCalls();
    expect(first).toHaveLength(1);
    first[0].flush({ items: [{ containerNo: 'HAMU3566824', sizeType: '40' }], total: 1 });
    open(); // another yard screen: nothing asked again, not even for the container that was not found
    expect(sizeCalls()).toHaveLength(0);
  });
});
