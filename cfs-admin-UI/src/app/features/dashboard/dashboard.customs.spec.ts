import { computed } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from 'core/auth/auth.service';
import { MockAuthService, MockDashboardService } from 'shared/utility/test-mocks';
import { CUSTOMS_HOLDS_KEY, CustomsHold } from '../customs/customs-hold.service';
import { DashboardComponent } from './dashboard.component';
import { DashboardService } from './services/dashboard.service';

class CustomsAuth extends MockAuthService {
  public override readonly isCustomsOfficer = computed(() => true);
}

const hold = (n: number, hoursAgo: number, status: 'Active' | 'Released' = 'Active'): CustomsHold => ({
  ref: `HOLD-${n}`, containerNo: `MSCU000000${n}`, type: 'Customs Hold', reason: `Reason ${n}`, material: n === 1 ? 'Garments' : '', notes: '',
  createdBy: 'Officer', createdAt: new Date(Date.now() - hoursAgo * 3_600_000).toISOString(), status,
  ...(status === 'Released' ? { releasedAt: new Date().toISOString(), releasedBy: 'Officer' } : {}),
});

describe('Dashboard for customs officers', () => {
  const render = (auth: typeof MockAuthService) => {
    TestBed.configureTestingModule({
      imports: [DashboardComponent],
      providers: [provideRouter([]), { provide: DashboardService, useClass: MockDashboardService }, { provide: AuthService, useClass: auth }],
    });
    const f = TestBed.createComponent(DashboardComponent);
    f.detectChanges();
    return f.nativeElement as HTMLElement;
  };
  afterEach(() => localStorage.removeItem(CUSTOMS_HOLDS_KEY));

  it('quick links sit by the date picker; Hold Summary replaces Gate Summary; the hold list replaces Yard Map with "+N more"', () => {
    localStorage.setItem(CUSTOMS_HOLDS_KEY, JSON.stringify([hold(1, 72), hold(2, 50), hold(3, 30), hold(4, 20), hold(5, 10), hold(6, 5), hold(7, 3), hold(8, 2, 'Released')]));
    const el = render(CustomsAuth);
    expect(el.querySelector('[data-customs-desk]')).toBeNull();
    expect([...el.querySelectorAll('[data-customs-link]')].map((a) => (a.lastChild?.textContent ?? '').trim())).toEqual(['Create Hold', 'Customs Holds', 'Inventory', 'Dwell', 'Gate Events']);
    expect(el.querySelector('header [data-customs-link]')).toBeTruthy();

    expect(el.textContent).not.toContain('Gate Summary');
    expect(el.querySelector('[data-hold-count]')!.textContent!.trim()).toBe('7');
    expect(el.querySelector('[data-customs-summary]')!.textContent).toMatch(/Held over 48h\s*2/);

    expect(el.querySelector('app-yard-overview')).toBeNull();
    const rows = el.querySelectorAll('[data-customs-row]');
    expect(rows.length).toBe(5);
    expect(rows[0].textContent).toContain('MSCU0000001');
    expect(rows[0].textContent).toContain('Garments');
    expect(el.querySelector('[data-customs-more]')!.textContent).toContain('+2 more');
    expect(el.querySelector('[data-customs-more]')!.getAttribute('href')).toBe('/customs-holds');
  });

  it('other users keep Gate Summary and Yard Map', () => {
    const el = render(MockAuthService);
    expect(el.textContent).toContain('Gate Summary');
    expect(el.querySelector('app-yard-overview')).toBeTruthy();
    expect(el.querySelector('[data-customs-link]')).toBeNull();
  });
});
