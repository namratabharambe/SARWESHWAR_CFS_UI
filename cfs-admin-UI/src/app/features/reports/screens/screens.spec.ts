import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { REPORTS_ROUTES } from '../reports.routes';

/** Every report screen must render from the demo/empty-API state without throwing. */
describe('report screens', () => {
  const screens = REPORTS_ROUTES.filter((r) => r.loadComponent && r.path !== 'gate-operations');

  it('lists the 11 new screen routes', () => expect(screens.length).toBe(11));

  for (const route of screens) {
    it(`renders /reports/${route.path}`, async () => {
      TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
      const Cmp = (await route.loadComponent!()) as any;
      const fixture = TestBed.createComponent(Cmp);
      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;
      expect(el.querySelector('h1')?.textContent?.trim().length).toBeGreaterThan(3);
      expect(el.querySelectorAll('.rp-card, .rp-kpi').length).toBeGreaterThan(0);
    });
  }
});
