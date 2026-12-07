import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { GateEventService } from 'shared/services/gate-event.service';
import { GateMasterComponent } from './gate-master.component';
import { YardMapService } from '../../yard-map.service';
import { YardGate } from '../../gate-layer';

const gate = (type: YardGate['type'], name: string, lat: number): YardGate =>
  ({ type, name, points: [], center: { lat, lng: 73.0466 } });

describe('Gate Master', () => {
  it('shows the two real gates (Gate In, Gate Out) from the geofences with their gate counts', () => {
    const gates = signal<YardGate[]>([gate('GATE_OUT', 'Gate Out', 18.9039), gate('GATE_IN', 'Gate In', 18.90394)]);
    TestBed.configureTestingModule({
      imports: [GateMasterComponent],
      providers: [
        { provide: YardMapService, useValue: { gates, loadGates: () => of(gates()) } },
        { provide: GateEventService, useValue: { getGateCounts: () => of({ todayGateIn: 12, todayGateOut: 9, totalGateIn: 340, totalGateOut: 310 }) } },
      ],
    });
    const fixture = TestBed.createComponent(GateMasterComponent);
    fixture.detectChanges();
    const rows = [...fixture.nativeElement.querySelectorAll('tbody tr')].map((r: Element) =>
      [...r.querySelectorAll('td')].slice(0, 6).map((td) => td.textContent!.replace(/\s+/g, ' ').trim()));
    expect(rows).toEqual([
      ['GATE-IN', 'Gate In', 'login Gate In', '18.903940, 73.046600', '12', '340'],
      ['GATE-OUT', 'Gate Out', 'logout Gate Out', '18.903900, 73.046600', '9', '310'],
    ]);
    const heads = fixture.nativeElement.querySelector('thead').textContent;
    for (const gone of ['Lane', 'OCR Devices', 'Digital Board', 'Alarm']) expect(heads).not.toContain(gone);
    expect(fixture.nativeElement.textContent).not.toContain('Add Gate');
  });
});
