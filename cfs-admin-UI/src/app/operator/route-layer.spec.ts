import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { of } from 'rxjs';
import * as L from 'leaflet';
import { describe, expect, it } from 'vitest';
import { YardMapService } from 'app/features/yard-map/yard-map.service';
import { CFS_GPS_SLOTS } from 'app/features/yard-map/yard-map-data';
import { RouteLayerComponent } from './route-layer.component';

const slots = CFS_GPS_SLOTS.map((g) => ({ id: g.id, code: g.code, block: g.block, bay: g.bay, row: g.row, zone: g.block === 'F' ? 'truck-parking' : '', lat: g.center.lat, lng: g.center.lng, polygonPoints: g.polygon }));

function setup(source: string, dest: string, stage = 0) {
  TestBed.configureTestingModule({ providers: [{ provide: YardMapService, useValue: { slots: signal(slots), gates: signal([]), loadGates: () => of([]) } }] });
  const div = document.createElement('div');
  Object.defineProperty(div, 'clientWidth', { value: 900 });
  Object.defineProperty(div, 'clientHeight', { value: 600 });
  document.body.appendChild(div);
  const map = L.map(div, { center: [18.9031, 73.0466], zoom: 19, zoomControl: false });
  const fixture = TestBed.createComponent(RouteLayerComponent);
  fixture.componentRef.setInput('yard', { map });
  fixture.componentRef.setInput('source', source);
  fixture.componentRef.setInput('dest', dest);
  fixture.componentRef.setInput('stage', stage);
  const layers = () => { const l: L.Layer[] = []; map.eachLayer((x) => l.push(x)); return l; };
  return { fixture, map, layers };
}
const flush = async (f: ReturnType<typeof setup>['fixture']) => { for (let i = 0; i < 6; i++) { f.detectChanges(); await new Promise((r) => setTimeout(r, 20)); } };

describe('route layer on a real Leaflet map', () => {
  it('draws Pickup and Destination pins and a route for a real slot pair', async () => {
    const { fixture, map, layers } = setup('B-25-F', 'C-3-H', 2);
    await flush(fixture);
    const html = layers().map((l) => ((l as L.Marker).options?.icon as L.DivIcon | undefined)?.options?.html ?? '').join('');
    expect(html).toContain('Pickup');
    expect(html).toContain('B-25-F');
    expect(html).toContain('Destination');
    expect(html).toContain('C-3-H');
    expect(layers().filter((l) => l instanceof L.Polyline).length).toBeGreaterThanOrEqual(3);
    expect(fixture.nativeElement.textContent).toBe('');
    map.remove();
  });

  it('labels the slot squares once zoomed in, and highlights the two task slots', async () => {
    const { fixture, map, layers } = setup('B-25-F', 'C-3-H');
    await flush(fixture);
    map.setView([18.90276, 73.04706], 21, { animate: false });
    await flush(fixture);
    const html = layers().map((l) => ((l as L.Marker).options?.icon as L.DivIcon | undefined)?.options?.html ?? '').join('');
    expect(html).toContain('class="op-slot hot"');
    expect((html.match(/class="op-slot/g) ?? []).length).toBeGreaterThan(10);
    map.remove();
  });

  it('says so, and still pins what it found, when a location is not on the yard map', async () => {
    const { fixture, map } = setup('B-25-F', 'ZZZ-99');
    await flush(fixture);
    expect(fixture.nativeElement.textContent).toContain('Destination "ZZZ-99" could not be found');
    map.remove();
  });
});
