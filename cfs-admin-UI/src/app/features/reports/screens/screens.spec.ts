import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { REPORTS_ROUTES } from '../reports.routes';
import { builtCount, CATALOG_DOMAINS } from '../reports-demo.data';

const setup = () => TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });

/** Every report screen must render from the demo/empty-API state without throwing. */
describe('report screens', () => {
  it('counts only built reports (Yard Operations has 4)', () => {
    expect(builtCount(CATALOG_DOMAINS.find((d) => d.id === 'yard')!)).toBe(4);
    expect(builtCount(CATALOG_DOMAINS.find((d) => d.id === 'billing')!)).toBe(0);
  });

  const leaves = REPORTS_ROUTES.flatMap((r) => (r.children ? r.children.filter((c) => c.loadComponent).map((c) => ({ name: `${r.path}/${c.path}`, load: c.loadComponent! })) : r.loadComponent && r.path !== undefined ? [{ name: r.path || 'catalog', load: r.loadComponent }] : []));

  for (const { name, load } of leaves) {
    it(`renders /reports/${name}`, async () => {
      setup();
      const Cmp = (await load()) as any;
      const fixture = TestBed.createComponent(Cmp);
      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;
      expect(el.querySelectorAll('.rp-page, .reports-page').length).toBeGreaterThan(0);
    });
  }

  it('exports a CSV with KPI and table sections from a report page', async () => {
    setup();
    const { ExecutiveComponent } = await import('./executive.component');
    const fixture = TestBed.createComponent(ExecutiveComponent);
    fixture.detectChanges();
    let blob: Blob | undefined;
    URL.createObjectURL = (b: Blob | MediaSource) => ((blob = b as Blob), 'blob:x');
    URL.revokeObjectURL = () => undefined;
    HTMLAnchorElement.prototype.click = () => undefined;
    fixture.componentInstance.export();
    const text = await blob!.text();
    expect(text).toContain('"KPIs"');
    expect(text).toContain('"Container Movement Trend (per day)"');
    expect(text).toContain('"Yard Inventory"');
  });
});
