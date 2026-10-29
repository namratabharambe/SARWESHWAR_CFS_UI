import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';
import { AuthService } from 'core/auth/auth.service';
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
  it('shows PASS, the lane, event id and the signed-in gatekeeper', () => {
    TestBed.configureTestingModule({
      imports: [DepartureValidationComponent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { userName: signal('John Doe'), userInitials: signal('JD'), userRoleDisplay: signal('Gatekeeper') } },
      ],
    });
    const fixture = TestBed.createComponent(DepartureValidationComponent);
    fixture.componentRef.setInput('event', event);
    fixture.detectChanges();
    const c = fixture.componentInstance;
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';

    expect(c.check().result).toBe('PASS');
    expect(c.lane()).toBe('L5');
    expect(c.eventId()).toBe('EVT-9');
    expect(text).toContain('PASS');
    expect(text).toContain('John Doe');
    c.acknowledge();
    expect(c.acknowledgedAt()).not.toBeNull();
  });
});
