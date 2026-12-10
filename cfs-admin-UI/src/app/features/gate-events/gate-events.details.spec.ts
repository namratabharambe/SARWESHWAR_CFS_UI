import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { GateEventsComponent } from './gate-events.component';
import { GateEventService } from 'shared/services/gate-event.service';
import { GateEventsActions } from './gate-events-layout/gate-events-layout.component';

const visit = (id: string) => ({
  visitId: id,
  containerNumber: 'MSCU1234567',
  containerConfidence: 0.97,
  truckNumber: 'MH12AB1234',
  status: 'IN_YARD',
  createdAt: '2026-10-20T10:00:00Z',
  events: [{ eventType: 'GATE_IN', capturedAt: '2026-10-20T10:00:00Z', deviceId: 'CAM-L2-IN', images: [] }],
});

function setup(visitId: string | null, queueOrder: string[] = [], mode: 'in' | 'out' = 'in') {
  const actions = new GateEventsActions();
  actions.inboundOrder.set(queueOrder);
  TestBed.configureTestingModule({
    imports: [GateEventsComponent],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      { provide: GateEventsActions, useValue: actions },
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { data: { mode, detail: true }, paramMap: convertToParamMap(visitId ? { visitId } : {}) } },
      },
    ],
  });
  const svc = TestBed.inject(GateEventService);
  vi.spyOn(svc, 'getGateCounts').mockReturnValue(of({} as any));
  const byId = vi.spyOn(svc, 'getVisitById').mockReturnValue(of(visit('V-7') as any));
  const list = vi.spyOn(svc, 'getVisits').mockReturnValue(of({ items: [visit('V-LATEST')], totalCount: 1 } as any));
  const fixture = TestBed.createComponent(GateEventsComponent);
  fixture.detectChanges();
  return { c: fixture.componentInstance, byId, list, router: TestBed.inject(Router) };
}

describe('GateEventsComponent Arrival Details route', () => {
  it('opens the visit from the URL; ‹ › follow the Truck Queue order without loading the list', () => {
    const { c, byId, list } = setup('V-7', ['V-1', 'V-7', 'V-9']);
    expect(byId).toHaveBeenCalledWith('V-7', undefined, 'GATE_IN'); // Arrival Details: the Gate In event's images
    expect(list).not.toHaveBeenCalled();
    expect(c.detailState()).toBe('ready');
    expect(c.selectedEventForDetails()?.id).toBe('V-7');
    expect(c.detailPrevId()).toBe('V-1');
    expect(c.detailNextId()).toBe('V-9');
  });

  it('shows the latest arrival when no visit is given, and Back returns to the Truck Queue', () => {
    const { c, list, router } = setup(null);
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ page: 1, pageSize: 1 }));
    expect(c.selectedEventForDetails()?.id).toBe('V-LATEST');
    const nav = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    c.closeDetails();
    expect(nav).toHaveBeenCalledWith(['/gate-events', 'in']);
  });

  it('Departure Validation without a visit id opens the latest departure; Back returns to Departure Requests', () => {
    const departed = {
      ...visit('V-OUT'),
      status: 'DEPARTED',
      events: [
        { eventType: 'GATE_IN', capturedAt: '2026-10-20T10:00:00Z', images: [] },
        { eventType: 'GATE_OUT', capturedAt: '2026-10-20T12:00:00Z', images: [] },
      ],
    };
    const { c, list, router } = setup(null, [], 'out');
    list.mockReturnValue(of({ items: [visit('V-IN-ONLY'), departed], totalCount: 2 } as any));
    (c as any).loadDetail(); // load again with the departures list
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ page: 1, pageSize: 200 }));
    expect(c.selectedEventForDetails()?.id).toBe('V-OUT');
    const nav = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    c.closeDetails();
    expect(nav).toHaveBeenCalledWith(['/gate-events', 'out']);
  });
});
