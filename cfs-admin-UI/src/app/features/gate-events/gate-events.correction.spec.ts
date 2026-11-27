import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { GateEventsComponent } from './gate-events.component';
import { GateEventService } from 'shared/services/gate-event.service';
import { DashboardService } from 'app/features/dashboard/services/dashboard.service';

describe('Gate Events: OCR Review & Correction save', () => {
  it('PATCHes /gate/visits/{visitId}, shows the edit, and adds "you edited the gate event" to the bell', () => {
    sessionStorage.setItem('cfs_selected_client_id', '01a0b4b8-9eea-76b2-9c67-b6351b71016f');
    TestBed.configureTestingModule({ imports: [GateEventsComponent], providers: [provideHttpClient(), provideHttpClientTesting()] });
    vi.spyOn(TestBed.inject(GateEventService), 'getVisits').mockReturnValue(of({ items: [], page: 1, pageSize: 25, totalCount: 0, totalPages: 0 } as any));
    const http = TestBed.inject(HttpTestingController);
    const c = TestBed.createComponent(GateEventsComponent).componentInstance;
    const ev = { id: 'VISIT-7', containerNo: 'HLHU8391640', truckNo: 'MH12AB1234', size: "40' HC", status: 'Review', containers: [{ containerNo: 'HLHU8391640' }], rawVisit: { visitId: 'VISIT-7' }, photos: [] } as any;
    c.events.set([ev]);
    c.selectedEventForDetails.set(ev);

    c.saveCorrection({ container: 'HLHU8391649', truck: 'MH12AB1234', sizeType: "40' HC", seal: 'SL123', needsReview: false, notes: 'Container no. corrected' });
    const req = http.expectOne((r) => r.method === 'PATCH');
    expect(req.request.url).toMatch(/\/gate\/visits\/VISIT-7$/);
    expect(req.request.body).toEqual({
      ClientId: '01a0b4b8-9eea-76b2-9c67-b6351b71016f', ContainerNumber: 'HLHU8391649', Size: '40', TruckNumber: 'MH12AB1234', SealNo: 'SL123', Notes: 'Container no. corrected',
    });
    expect(c.selectedEventForDetails()!.containerNo).toBe('HLHU8391640'); // not changed until the API saves it
    req.flush({});
    expect(c.selectedEventForDetails()!.containerNo).toBe('HLHU8391649');
    const notice = TestBed.inject(DashboardService).exceptionAlerts()[0];
    expect(notice.title).toBe('Gate event edited');
    expect(notice.description).toContain('edited the gate event: container no. HLHU8391649');
    sessionStorage.removeItem('cfs_selected_client_id');
  });

  it('Gate Out › Review & Manual Correction › Save Correction sends the same PATCH for the gate-out visit', () => {
    sessionStorage.setItem('cfs_selected_client_id', '01a0b4b8-9eea-76b2-9c67-b6351b71016f');
    TestBed.configureTestingModule({ imports: [GateEventsComponent], providers: [provideHttpClient(), provideHttpClientTesting()] });
    vi.spyOn(TestBed.inject(GateEventService), 'getVisits').mockReturnValue(of({ items: [], page: 1, pageSize: 25, totalCount: 0, totalPages: 0 } as any));
    const http = TestBed.inject(HttpTestingController);
    const c = TestBed.createComponent(GateEventsComponent).componentInstance;
    c.gateMode.set('out');
    const ev = { id: 'V-OUT-3', direction: 'OUT', containerNo: 'BSIU8492521', truckNo: 'NA', size: '40', status: 'Verified', containers: [{ containerNo: 'BSIU8492521' }], rawVisit: { visitId: 'V-OUT-3' }, photos: [] } as any;
    c.events.set([ev]);
    c.selectedEventForDetails.set(ev);

    c.saveCorrection({ container: 'HLHU8391649', truck: '', sizeType: "40' DRY", seal: '', needsReview: false, notes: '' });
    const req = http.expectOne((r) => r.method === 'PATCH');
    expect(req.request.url).toMatch(/\/gate\/visits\/V-OUT-3$/);
    expect(req.request.body).toEqual({ ClientId: '01a0b4b8-9eea-76b2-9c67-b6351b71016f', ContainerNumber: 'HLHU8391649', Size: '40', TruckNumber: 'NA' });
    req.flush({});
    expect(c.selectedEventForDetails()!.containerNo).toBe('HLHU8391649');
    sessionStorage.removeItem('cfs_selected_client_id');
  });
});
