import { computed } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from 'core/services/auth/auth.service';
import { MockAuthService, MockDashboardService } from 'shared/utility/test-mocks';

import { DashboardComponent } from './dashboard.component';
import { DashboardService } from './services/dashboard.service';

class CustomsAuth extends MockAuthService {
  public override readonly isCustomsOfficer = computed(() => true);
}

/** A hold row as GET /inventory/holds returns it. */
const hold = (n: number, hoursAgo: number) => ({
  id: `id-${n}`, ref: `HOLD-${n}`, containerNo: `MSCU000000${n}`, type: 'Customs Hold', reason: `Reason ${n}`, material: n === 1 ? 'Garments' : '', notes: '',
  createdBy: 'Officer', createdAt: new Date(Date.now() - hoursAgo * 3_600_000).toISOString(), status: 'Active', releasedAt: null,
  container: { sizeType: '40HC', shippingLine: 'MSC', location: 'B-04-02-1', cargoDescription: 'Garments' },
});

describe('Dashboard for customs officers', () => {
  const render = (auth: typeof MockAuthService) => {
    TestBed.configureTestingModule({
      imports: [DashboardComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), { provide: DashboardService, useClass: MockDashboardService }, { provide: AuthService, useClass: auth }],
    });
    const f = TestBed.createComponent(DashboardComponent);
    f.detectChanges();
    return { f, el: f.nativeElement as HTMLElement, http: TestBed.inject(HttpTestingController) };
  };

  it('quick links sit by the date picker; Hold Summary replaces Gate Summary; the hold list replaces Yard Map with "+N more"', () => {
    const { f, el, http } = render(CustomsAuth);
    // counts from the summary, the 4 most recent holds from the list (newest first)
    http.expectOne((r) => r.url.endsWith('/inventory/holds/summary')).flush({ onHold: 7, heldOver48h: 2, heldToday: 3, releasedToday: 1, byType: [] });
    const list = http.expectOne((r) => r.url.endsWith('/inventory/holds'));
    expect(list.request.params.get('status')).toBe('Active');
    expect(list.request.params.get('sort')).toBe('createdDesc');
    expect(list.request.params.get('pageSize')).toBe('4');
    list.flush({ items: [hold(7, 3), hold(6, 5), hold(5, 10), hold(1, 72)], total: 7, page: 1, pageSize: 4 });
    f.detectChanges();
    expect(el.querySelector('[data-customs-desk]')).toBeNull();
    expect([...el.querySelectorAll('[data-customs-link]')].map((a) => (a.lastChild?.textContent ?? '').trim())).toEqual(['Create Hold', 'Customs Holds', 'Inventory', 'Dwell', 'Gate Events']);
    expect(el.querySelector('header [data-customs-link]')).toBeTruthy();

    expect(el.textContent).not.toContain('Gate Summary');
    expect(el.querySelector('[data-hold-count]')!.textContent!.trim()).toBe('7');
    expect(el.querySelector('[data-customs-summary]')!.textContent).toMatch(/Held over 48h\s*2/);

    expect(el.querySelector('app-yard-overview')).toBeNull();
    const rows = el.querySelectorAll('[data-customs-row]');
    expect(rows.length).toBe(4);
    expect(rows[0].textContent).toContain('MSCU0000007'); // newest first
    expect(rows[3].textContent).toContain('MSCU0000001');
    // no reason / material line under the number (it showed test values like "demo · string")
    expect(rows[3].textContent).not.toContain('Reason 1');
    expect(rows[3].textContent).not.toContain('Garments');
    expect(rows[0].textContent).toContain('since');
    expect(el.querySelector('[data-customs-more]')!.textContent).toContain('+3 more');
    expect(el.querySelector('[data-customs-more]')!.getAttribute('href')).toBe('/customs-holds');
  });

  it('other users keep Gate Summary and Yard Map', () => {
    const { el, http } = render(MockAuthService);
    http.expectNone((r) => r.url.includes('/inventory/holds'));
    expect(el.textContent).toContain('Gate Summary');
    expect(el.querySelector('app-yard-overview')).toBeTruthy();
    expect(el.querySelector('[data-customs-link]')).toBeNull();
  });
});
