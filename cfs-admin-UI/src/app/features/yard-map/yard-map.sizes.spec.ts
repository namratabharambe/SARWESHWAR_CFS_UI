import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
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
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const svc = TestBed.inject(YardMapService);
    const http = TestBed.inject(HttpTestingController);
    svc.loadEventDrops();
    return { svc, http, sizeCalls: () => http.match((r) => r.url.endsWith('/inventory/containers')) };
  };

  it('looks up no size when the yard events already give it', () => {
    const { http, sizeCalls } = setup();
    http.expectOne((r) => r.url.endsWith('/yard-events/recent')).flush(events(900, '20'));
    expect(sizeCalls()).toHaveLength(0);
  });

  it('without sizes on the events: at most 2 lookups at a time (not 900 at once), all done in the end', () => {
    const { svc, http, sizeCalls } = setup();
    http.expectOne((r) => r.url.endsWith('/yard-events/recent')).flush(events(900));
    let total = 0;
    for (;;) {
      const now = sizeCalls();
      if (!now.length) break;
      expect(now.length).toBeLessThanOrEqual(2);
      total += now.length;
      for (const r of now) r.flush({ items: [{ containerNo: r.request.params.get('search'), sizeType: "40' HC" }] });
    }
    expect(total).toBe(900);
    expect((svc as any).sizes().get('TEST1000000')).toBe(40); // private: the sizes the map places by
  });
});
