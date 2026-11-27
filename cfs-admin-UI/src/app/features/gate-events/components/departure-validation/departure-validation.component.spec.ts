import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';
import { DepartureValidationComponent } from './departure-validation.component';

const event: any = {
  id: 'V-1',
  timestamp: Date.UTC(2026, 9, 20, 11, 25),
  size: "40' DRY",
  containerNo: 'MSKU3456789',
  truckNo: 'KA05EF7890',
  rawVisit: {
    visitId: 'V-1',
    events: [
      { eventType: 'GATE_IN', detectedContainerNumber: 'MSKU3456789', detectedTruckNumber: 'KA05EF7890' },
      { eventType: 'GATE_OUT', detectedContainerNumber: 'MSKU3456789', detectedTruckNumber: 'KA05EF7890', deviceId: 'CAM-L5-OUT', sourceEventId: 'EVT-9' },
    ],
  },
};

describe('DepartureValidationComponent', () => {
  it('shows the lane and expected data with ✎ Edit; no scanned / validation / siren / acknowledgement / incident, Event ID, ⋮ or ‹ ›', () => {
    TestBed.configureTestingModule({ imports: [DepartureValidationComponent], providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(DepartureValidationComponent);
    fixture.componentRef.setInput('event', event);
    fixture.detectChanges();
    const c = fixture.componentInstance;
    const el = fixture.nativeElement as HTMLElement;
    const text = el.textContent ?? '';

    expect(c.lane()).toBe('L5');
    expect(c.expectedRows()[0]).toEqual({ label: 'Container No.', value: 'MSKU3456789', demo: false });
    expect(el.querySelector('a[href="/gate-events/out/review/V-1"]')?.textContent).toContain('Edit');
    for (const gone of ['Scanned at Gate', 'Match Result', 'Validation Result', 'Siren', 'Gatekeeper Acknowledgement', 'Incident Logging', 'Event ID', 'EVT-9', '⋮', '‹', '›'])
      expect(text).not.toContain(gone);
  });
});
