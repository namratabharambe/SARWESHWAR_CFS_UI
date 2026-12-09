import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { vi } from 'vitest';
import { CATALOG_DOMAINS } from '../reports-demo.data';
import { EquipmentRegisterComponent } from './equipment-register.component';

const items = [
  { id: 'e1', code: 'RS-01', type: 'Reach Stacker', status: 'AVAILABLE', makeModel: 'Kalmar DRG450', currentLocation: 'A-01', assignedOperator: 'Vikram', serialNumber: 'KLM-1', batteryLevel: 94 },
  { id: 'e2', code: 'RS-02', type: 'Reach Stacker', status: 'MAINTENANCE', makeModel: 'Sany SRC45' },
  { id: 'e3', code: 'FL-01', type: 'Forklift', status: 'OFFLINE' },
  { id: 'e4', code: 'RTG-01', type: 'RTG', status: 'IN_SERVICE', currentLocation: 'B-01' },
];

async function setup() {
  vi.useFakeTimers();
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  const http = TestBed.inject(HttpTestingController);
  const f = TestBed.createComponent(EquipmentRegisterComponent);
  f.detectChanges();
  await vi.advanceTimersByTimeAsync(0);
  const reqs = http.match((r) => /\/equipment$/.test(r.url));
  vi.useRealTimers();
  return { f, http, reqs };
}

describe('Equipment Register report', () => {
  it('is the first tab of Equipment & Assets, and Task Productivity is gone', () => {
    const d = CATALOG_DOMAINS.find((x) => x.id === 'equipment')!;
    expect(d.reports[0]).toEqual({ key: 'equipment-register', tab: 'Equipment Register', built: true });
    expect(d.reports.map((r) => r.tab)).not.toContain('Task Productivity');
  });

  it('shows the Equipment Master list from GET /equipment, with KPIs and filters', async () => {
    const { f, reqs } = await setup();
    expect(reqs.length).toBe(1);
    reqs[0].flush({ items, totalCount: 4 });
    f.detectChanges();
    const c = f.componentInstance;
    const el: HTMLElement = f.nativeElement;

    expect(el.querySelectorAll('[data-eq-row]').length).toBe(4);
    expect(c.rows().map((r) => r.equipmentId)).toEqual(['FL-01', 'RS-01', 'RS-02', 'RTG-01']);
    expect(el.textContent).toContain('Kalmar DRG450');
    expect(el.querySelector('rp-kpis')).toBeNull();
    // RS-01 94% battery, no signal time: Good. RS-02 Maintenance: Warning. FL-01 Offline: Critical. RTG-01: no device data.
    expect(c.rows().map((r) => r.health)).toEqual(['Critical', 'Good', 'Warning', 'Unknown']);
    expect(c.byHealth().map((s) => [s.label, s.value])).toEqual([['Good', 1], ['Warning', 1], ['Critical', 1], ['Unknown', 1]]);
    expect(el.querySelectorAll('[data-eq-health]')[0].textContent).toContain('Device offline');
    c.health.set('Critical');
    f.detectChanges();
    expect(c.rows().map((r) => r.equipmentId)).toEqual(['FL-01']);
    c.health.set('');
    expect(c.byType().map((s) => [s.label, s.value])).toEqual([['Reach Stacker', 2], ['Forklift', 1], ['RTG', 1]]);

    c.type.set('Reach Stacker');
    f.detectChanges();
    expect(el.querySelectorAll('[data-eq-row]').length).toBe(2);
    c.status.set('Maintenance');
    f.detectChanges();
    expect(c.rows().map((r) => r.equipmentId)).toEqual(['RS-02']);
    c.type.set('');
    c.status.set('');
    c.search.set('b-01');
    f.detectChanges();
    expect(c.rows().map((r) => r.equipmentId)).toEqual(['RTG-01']);
    c.search.set('zzz');
    f.detectChanges();
    expect(el.querySelector('[data-eq-empty]')).toBeTruthy();
  });

  it('shows an error when the equipment cannot be loaded', async () => {
    const { f, reqs } = await setup();
    reqs[0].flush('x', { status: 503, statusText: 'Down' });
    f.detectChanges();
    expect(f.nativeElement.querySelector('[data-eq-error]')?.textContent).toContain('could not be loaded');
  });
});
