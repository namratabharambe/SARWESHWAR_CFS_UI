import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { YardEventsComponent, mapYardEvent } from './yard-events.component';

/** GET /yard-events (live shape, shortened). */
const DROP = {
  id: '681d5ccf', eventType: 'STACKER_DROP', eventStatus: 'DROP', deviceId: 'EDGE-STACKER-01', eventTimestamp: '2026-11-26T03:24:10.272+00:00',
  containerNumber: 'UNKNOWN', containerSize: '20FT', latitude: 18.90282917, longitude: 73.04683133, sensorType: 'ULTRASONIC', sensorId: 'US-STACKER-01',
  distanceMm: 3400, pickupDetected: false, dropDetected: true, parkingSpotName: 'C-23-G-1',
  images: [{ imageType: 'STACKER', url: 'https://blob/drop.jpg' }],
};
const PICK = { ...DROP, id: '51678331', eventType: 'STACKER_PICK', eventStatus: 'PICK', distanceMm: 386, pickupDetected: true, dropDetected: false, parkingSpotName: 'D-15-H' };

describe('Tasks > Yard Events', () => {
  it('reads an event as one table row', () => {
    expect(mapYardEvent(DROP)).toMatchObject({ status: 'DROP', container: 'UNKNOWN', size: '20FT', spot: 'C-23-G-1', device: 'EDGE-STACKER-01', sensor: 'ULTRASONIC · US-STACKER-01', distanceMm: 3400, drop: true, pickup: false, lat: 18.90282917, image: 'https://blob/drop.jpg' });
  });

  it('loads page 1 of GET /yard-events and shows a row per event', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const f = TestBed.createComponent(YardEventsComponent);
    f.detectChanges();
    const req = TestBed.inject(HttpTestingController).expectOne((r) => r.url.endsWith('/yard-events'));
    expect([req.request.params.get('Page'), req.request.params.get('PageSize')]).toEqual(['1', '30']);
    req.flush([DROP, PICK]); // the API answers a bare array
    f.detectChanges();
    const rows = (f.nativeElement as HTMLElement).querySelectorAll('tbody tr');
    expect(rows.length).toBe(2);
    expect(rows[0].textContent).toContain('C-23-G-1');
    expect(rows[1].textContent).toContain('PICK');
  });
});

describe('Yard Events paging: 30 per page, like the other lists', () => {
  it('shows "Showing 1 to 30 of N events" from the API count, and Rows per page changes the page size', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const f = TestBed.createComponent(YardEventsComponent);
    f.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    const page = Array.from({ length: 30 }, (_, i) => ({ ...DROP, id: 'e' + i }));
    http.expectOne((r) => r.url.endsWith('/yard-events') && r.params.get('Page') === '1').flush(page, { headers: { 'X-Total-Count': '5402' } });
    f.detectChanges();
    const text = () => (f.nativeElement as HTMLElement).textContent!.replace(/\s+/g, ' ');
    expect(f.componentInstance.totalItems()).toBe(5402);
    expect(text()).toContain('Showing 1 to 30 of 5402 events');
    expect(text()).toContain('Rows per page:');
    f.componentInstance.page.set(2);
    f.detectChanges();
    http.expectOne((r) => r.params.get('Page') === '2' && r.params.get('PageSize') === '30').flush(page, { headers: { 'X-Total-Count': '5402' } });
    f.componentInstance.setPageSize(50);
    f.detectChanges();
    http.expectOne((r) => r.params.get('Page') === '1' && r.params.get('PageSize') === '50').flush([]);
  });

  it('without a count from the API, a full page keeps Next available', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const f = TestBed.createComponent(YardEventsComponent);
    f.detectChanges();
    TestBed.inject(HttpTestingController).expectOne((r) => r.url.endsWith('/yard-events')).flush(Array.from({ length: 30 }, (_, i) => ({ ...DROP, id: 'e' + i })));
    expect(f.componentInstance.totalItems()).toBe(60); // 30 seen + one more page
  });
});

describe('Yard Events: API that sends every event at once', () => {
  it('still shows 30 per page; page 2 shows the next 30 without a new call', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const f = TestBed.createComponent(YardEventsComponent);
    f.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    http.expectOne((r) => r.url.endsWith('/yard-events')).flush(Array.from({ length: 75 }, (_, i) => ({ ...DROP, id: 'e' + i, parkingSpotName: 'S-' + i })));
    f.detectChanges();
    const c = f.componentInstance;
    expect(c.rows().length).toBe(30);
    expect(c.totalItems()).toBe(75);
    expect((f.nativeElement as HTMLElement).querySelectorAll('tbody tr').length).toBe(30);
    c.page.set(2);
    f.detectChanges();
    http.expectNone((r) => r.url.endsWith('/yard-events'));
    expect(c.rows().map((e) => e.spot)[0]).toBe('S-30'); // the next 30
    c.page.set(3);
    expect(c.rows().length).toBe(15); // the last 15
  });
});

describe('Yard Events: search and Detected filter', () => {
  it('searches any text in the list and filters PICK / DROP', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const f = TestBed.createComponent(YardEventsComponent);
    f.detectChanges();
    const events = [
      ...Array.from({ length: 20 }, (_, i) => ({ ...DROP, id: 'd' + i, parkingSpotName: 'C-23-G-' + i })),
      ...Array.from({ length: 20 }, (_, i) => ({ ...PICK, id: 'p' + i, parkingSpotName: 'D-15-H-' + i })),
    ];
    TestBed.inject(HttpTestingController).expectOne((r) => r.url.endsWith('/yard-events')).flush(events);
    const c = f.componentInstance;
    c.setDetected('PICK');
    expect(c.totalItems()).toBe(20);
    expect(c.rows().every((e) => e.status === 'PICK')).toBe(true);
    c.setDetected('DROP');
    c.setQuery('c-23-g-1'); // C-23-G-1 and C-23-G-10..19
    expect(c.rows().map((e) => e.spot)).toEqual(['C-23-G-1', ...Array.from({ length: 10 }, (_, i) => 'C-23-G-1' + i)]);
    c.setQuery('');
    c.setDetected('');
    expect(c.totalItems()).toBe(40);
  });
});

describe('Yard Events: images', () => {
  it('a click on the image opens the image viewer on this page (no new tab)', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const f = TestBed.createComponent(YardEventsComponent);
    f.detectChanges();
    TestBed.inject(HttpTestingController).expectOne((r) => r.url.endsWith('/yard-events')).flush([DROP]);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('a[target="_blank"] img')).toBeNull(); // the image is not a new-tab link (only the map link is)
    el.querySelector<HTMLButtonElement>('tbody button')!.click();
    f.detectChanges();
    expect(document.body.querySelector('app-image-viewer')).not.toBeNull(); // the viewer opens over the page (moved to <body>)
    expect(f.componentInstance.viewer()!.photos[0].url).toBe('https://blob/drop.jpg');
  });
});

describe('Yard Events: Google Map column', () => {
  it("opens the event's coordinates on Google Maps; Device, Sensor and Distance are gone", () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const f = TestBed.createComponent(YardEventsComponent);
    f.detectChanges();
    TestBed.inject(HttpTestingController).expectOne((r) => r.url.endsWith('/yard-events')).flush([DROP, { ...PICK, latitude: null, longitude: null }]);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    const heads = [...el.querySelectorAll('thead th')].map((th) => th.textContent?.trim());
    expect(heads.slice(0, 2)).toEqual(['Google Map', 'Time']);
    expect(heads).not.toContain('Device');
    expect(heads).not.toContain('Sensor');
    expect(heads).not.toContain('Distance');
    const links = el.querySelectorAll<HTMLAnchorElement>('tbody a[target="_blank"]');
    expect(links.length).toBe(1); // the row without coordinates shows a dash
    expect(links[0].href).toBe('https://www.google.com/maps/search/?api=1&query=18.90282917,73.04683133');
    expect(links[0].textContent).toContain('View on map');
  });
});
