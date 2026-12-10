import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { GateEventService, visitEventType } from './gate-event.service';

describe('GET /gate/visits/{id} sends EventType (Gate_In / Gate_Out) for that event\'s images', () => {
  it('maps every way the screens name an event', () => {
    expect(['GATE_IN', 'IN', 'in', 'Inbound', 'Gate In'].map(visitEventType)).toEqual(Array(5).fill('Gate_In'));
    expect(['GATE_OUT', 'OUT', 'Outbound', 'gate-out'].map(visitEventType)).toEqual(Array(4).fill('Gate_Out'));
    expect([undefined, null, '', 'ALL'].map(visitEventType)).toEqual(Array(4).fill(undefined));
  });

  it('adds ?EventType= to the call, and nothing when no event is given', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    const api = TestBed.inject(GateEventService);
    const http = TestBed.inject(HttpTestingController);
    api.getVisitById('VISIT-20261205-2CE4043A', undefined, 'GATE_OUT').subscribe();
    const out = http.expectOne((r) => r.url.endsWith('/gate/visits/VISIT-20261205-2CE4043A'));
    expect(out.request.params.get('EventType')).toBe('Gate_Out');
    out.flush({});
    api.getVisitById('V1', undefined, 'IN').subscribe();
    http.expectOne((r) => r.url.endsWith('/gate/visits/V1') && r.params.get('EventType') === 'Gate_In').flush({});
    api.getVisitById('V2').subscribe();
    expect(http.expectOne((r) => r.url.endsWith('/gate/visits/V2')).request.params.has('EventType')).toBe(false);
  });
});
