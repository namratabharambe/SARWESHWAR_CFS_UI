import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { YardMapComponent } from './yard-map.component';

const ev = (id: string, status: 'DROP' | 'PICK', lat: number | null) => ({
  id, eventType: 'STACKER_' + status, eventStatus: status, containerNumber: 'TCKU6170290', parkingSpotName: 'C-23-G-1',
  latitude: lat, longitude: lat == null ? null : 73.04683133, dropDetected: status === 'DROP', pickupDetected: status === 'PICK',
});

describe('Yard Map: container drops from Yard Events', () => {
  it('asks GET /yard-events page 1 (30) and puts a marker for every DROP with a GPS position', () => {
    TestBed.configureTestingModule({ imports: [YardMapComponent], providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    const f = TestBed.createComponent(YardMapComponent);
    f.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    const req = http.expectOne((r) => r.url.endsWith('/yard-events'));
    expect([req.request.params.get('Page'), req.request.params.get('PageSize')]).toEqual(['1', '30']);
    req.flush([ev('a', 'DROP', 18.90282917), ev('b', 'PICK', 18.9029), ev('c', 'DROP', null), ev('d', 'DROP', 18.9031)]);
    expect(f.componentInstance.dropEventCount()).toBe(2); // the PICK and the DROP without GPS are left out
    const c = f.componentInstance as any;
    expect(c.map.hasLayer(c.dropEventLayer)).toBe(true);
    c.toggleLayer('yardEvents'); // Map Layers > Yard Events off
    expect(c.map.hasLayer(c.dropEventLayer)).toBe(false);
    c.toggleLayer('yardEvents');
    expect(c.map.hasLayer(c.dropEventLayer)).toBe(true);
    // Each dot is a marker in the map's marker pane (rotates with the map, above the slots), centred on its GPS point.
    const dots: any[] = c.dropEventLayer.getLayers();
    expect(dots[0].getLatLng()).toMatchObject({ lat: 18.90282917, lng: 73.04683133 });
    expect(dots[0].options.icon.options.iconAnchor).toEqual([7, 7]);
    // Hover: container no., size, parking spot, event. Click: the other details.
    const hover = dots[0].getTooltip().getContent() as string;
    expect(hover).toContain('TCKU6170290');
    expect(hover).toContain('C-23-G-1');
    expect(hover).toContain('DROP');
    expect(hover).not.toContain('GPS');
    // Click: the details open in the top-right card (where a slot's details open), no popup and no image.
    expect(dots[0].getPopup()).toBeFalsy();
    dots[0].fire('click');
    f.detectChanges();
    expect(c.selectedDrop()).toMatchObject({ container: 'TCKU6170290', spot: 'C-23-G-1' });
    const card = (f.nativeElement as HTMLElement).textContent!;
    expect(card).toContain('YARD EVENT DETAILS');
    expect(card).toContain('18.902829, 73.046831');
    expect((f.nativeElement as HTMLElement).querySelector('.yard-floating-card img')).toBeNull();
  });
});
