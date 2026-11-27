import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';
import { ArrivalDetailsComponent } from './arrival-details.component';

const event: any = {
  id: 'V-7',
  eventTime: '',
  timestamp: Date.UTC(2026, 9, 20, 10, 0),
  gate: '',
  direction: 'IN',
  truckNo: 'MH12AB1234',
  containerNo: 'GESU1234567',
  size: "40' HC",
  isDualContainer: false,
  containers: [{ index: 1, containerNo: 'GESU1234567', confidence: 98, sealNo1: 'MSCU765432', condition: 'Sound', size: "40' HC" }],
  ocrResult: 'GESU1234567',
  confidence: 98,
  driver: 'Ravi Sharma',
  status: 'Verified',
  damageFlag: false,
  photos: [],
  rawVisit: {
    visitId: 'V-7',
    truckConfidence: 0.96,
    note: '<img src=x onerror=alert(1)>',
    events: [{ eventType: 'GATE_IN', deviceId: 'CAM-L1-IN', sourceEventId: 'EVT-1' }],
  },
};

describe('ArrivalDetailsComponent', () => {
  it('shows OCR results and lane from the visit; no JSON panel, Event ID, ⋮ menu, ‹ ›, notes, Reject or Validate', () => {
    TestBed.configureTestingModule({ imports: [ArrivalDetailsComponent], providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(ArrivalDetailsComponent);
    fixture.componentRef.setInput('event', event);
    fixture.detectChanges();
    const c = fixture.componentInstance;

    expect(c.lane()).toBe('L1');
    expect(c.ocrRows().map((r) => [r.label, r.value, r.conf])).toEqual([
      ['Container No.', 'GESU1234567', 98],
      ['Truck No.', 'MH12AB1234', 96],
      ['Size / Type', "40' HC", 98],
      ['Seal No.', 'MSCU765432', null],
      ['Condition', 'Sound', null],
    ]);
    expect(c.additionalInfo()[0]).toEqual({ label: 'Driver Name', value: 'Ravi Sharma', demo: false });
    expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('JSON');
    const text = (fixture.nativeElement as HTMLElement).textContent!;
    for (const gone of ['Event ID', 'EVT-1', 'Reject Arrival', 'Validate', '⋮', '‹', '›']) expect(text).not.toContain(gone);
    expect((fixture.nativeElement as HTMLElement).querySelector('textarea')).toBeNull();
  });
});
