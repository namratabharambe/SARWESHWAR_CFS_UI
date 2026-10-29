import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { GateEventsComponent } from './gate-events.component';
import { inboundIssues, outboundIssues } from './gate-exceptions';
import { GateEventService } from 'shared/services/gate-event.service';

const row = (over: Record<string, any> = {}, raw: Record<string, any> = {}): any => ({
  id: 'V-1',
  containerNo: 'MSCU1234567',
  truckNo: 'MH12AB1234',
  confidence: 97,
  damageFlag: false,
  rawVisit: {
    containerNumber: 'MSCU1234567',
    truckNumber: 'MH12AB1234',
    events: [{ eventType: 'GATE_IN', detectedContainerNumber: 'MSCU1234567', detectedTruckNumber: 'MH12AB1234' }],
    ...raw,
  },
  ...over,
});

describe('inboundIssues', () => {
  it('finds nothing on a clean arrival', () => expect(inboundIssues(row())).toEqual([]));

  it('flags unread / unmatched OCR, low confidence and damage', () => {
    expect(inboundIssues(row({ containerNo: 'MSCU 000000 0' }))[0]).toMatchObject({ tab: 'unmatched', status: 'Exception' });
    const unmatched = row({}, { events: [{ eventType: 'GATE_IN', detectedContainerNumber: 'MSCU1234568', detectedTruckNumber: 'MH12AB1234' }] });
    expect(inboundIssues(unmatched)[0]).toMatchObject({ tab: 'unmatched', detail: 'Container read MSCU1234568, recorded MSCU1234567' });
    expect(inboundIssues(row({ confidence: 68 }))[0]).toMatchObject({ tab: 'lowconf', detail: 'OCR 68% confidence' });
    expect(inboundIssues(row({ damageFlag: true }))[0]).toMatchObject({ tab: 'damaged', status: 'Exception' });
  });
});

describe('outboundIssues', () => {
  const out = (o: Record<string, any> | null) =>
    row({}, {
      events: [
        { eventType: 'GATE_IN', detectedContainerNumber: 'MSCU1234567', detectedTruckNumber: 'MH12AB1234' },
        ...(o ? [{ eventType: 'GATE_OUT', ...o }] : []),
      ],
    });

  it('finds nothing when gate-out matches', () =>
    expect(outboundIssues(out({ detectedContainerNumber: 'MSCU1234567', detectedTruckNumber: 'MH12AB1234' }))).toEqual([]));

  it('stops on wrong container / truck and on missing scan evidence', () => {
    expect(outboundIssues(out({ detectedContainerNumber: 'TCLU9876543', detectedTruckNumber: 'MH12AB1234' }))).toEqual([
      { tab: 'wrong', type: 'Wrong Container', detail: 'Expected MSCU1234567', status: 'Stop' },
    ]);
    expect(outboundIssues(out({ detectedContainerNumber: 'MSCU1234567', detectedTruckNumber: 'GJ01CD4567' }))[0].type).toBe('Wrong Truck');
    expect(outboundIssues(out({ detectedTruckNumber: 'MH12AB1234' }))[0]).toMatchObject({ type: 'Incomplete Scan', status: 'Stop' });
  });
});

describe('outboundIssues: low confidence', () => {
  it('flags a gate-out under 90% OCR confidence as a Review on the Low Confidence tab', () => {
    const e = row({ confidence: 72 }, {
      events: [
        { eventType: 'GATE_IN', detectedContainerNumber: 'MSCU1234567', detectedTruckNumber: 'MH12AB1234' },
        { eventType: 'GATE_OUT', detectedContainerNumber: 'MSCU1234567', detectedTruckNumber: 'MH12AB1234' },
      ],
    });
    expect(outboundIssues(e)).toEqual([{ tab: 'lowconf', type: 'Low Confidence', detail: 'OCR 72% confidence', status: 'Review' }]);
  });
});

describe('Outbound Exceptions page', () => {
  it('lists one row per issue with tab counts; demo tabs stay empty', () => {
    const v = (id: string, outEv: Record<string, any>) => ({
      visitId: id,
      containerNumber: 'MSCU1234567',
      truckNumber: 'MH12AB1234',
      status: 'DEPARTED',
      createdAt: '2026-10-20T10:00:00Z',
      events: [
        { eventType: 'GATE_IN', capturedAt: '2026-10-20T10:00:00Z', detectedContainerNumber: 'MSCU1234567', detectedTruckNumber: 'MH12AB1234', images: [] },
        { eventType: 'GATE_OUT', capturedAt: '2026-10-20T12:00:00Z', images: [], ...outEv },
      ],
    });
    TestBed.configureTestingModule({
      imports: [GateEventsComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { data: { mode: 'out', view: 'exceptions' }, paramMap: convertToParamMap({}) } } },
      ],
    });
    const svc = TestBed.inject(GateEventService);
    vi.spyOn(svc, 'getGateCounts').mockReturnValue(of({} as any));
    vi.spyOn(svc, 'getVisits').mockReturnValue(
      of({
        items: [
          v('V-OK', { detectedContainerNumber: 'MSCU1234567', detectedTruckNumber: 'MH12AB1234' }),
          v('V-WRONG', { detectedContainerNumber: 'TCLU9876543', detectedTruckNumber: 'MH12AB1234' }),
          v('V-MISSING', { detectedTruckNumber: 'MH12AB1234' }),
        ],
        totalCount: 3,
      } as any),
    );
    const fixture = TestBed.createComponent(GateEventsComponent);
    fixture.detectChanges();
    const c = fixture.componentInstance;

    const tabs = Object.fromEntries(c.sectionTabs().map((t) => [t.id, t.count]));
    expect(tabs).toEqual({ all: 2, wrong: 1, lowconf: 0, unauthorized: 0, hold: 0, docs: 0 });
    expect(c.pagedExceptionRows().map((r) => r.issue.type).sort()).toEqual(['Incomplete Scan', 'Wrong Container']);
    c.setSectionTab('hold');
    expect(c.pagedExceptionRows().length).toBe(0);
    expect(c.exceptionTabIsDemo()).toBe(true);
  });
});
