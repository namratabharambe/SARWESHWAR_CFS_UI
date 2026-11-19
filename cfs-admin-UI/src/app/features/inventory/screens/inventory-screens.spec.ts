import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { InventoryService } from 'shared/services/inventory.service';
import { advancedIsEmpty, EMPTY_ADVANCED, hasHold, matchesAdvanced, statusOf } from 'shared/types/inventory/inventory-view';
import { demoContainers } from 'shared/types/inventory/inventory-demo';
import { InventoryStoreService } from '../inventory-store.service';

const setup = (no = 'GESU1234567') => {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ no }), queryParamMap: convertToParamMap({}) } } }],
  });
  // live loading is on; these tests run on the sample containers
  TestBed.inject(InventoryService).ensureAll(); // as the screens do on open; then the sample rows replace the live load
  TestBed.inject(InventoryService).containers.set(demoContainers());
};

describe('inventory screens (sample data)', () => {
  it('sample list starts with the ten PDF rows and maps their statuses', () => {
    setup();
    const list = TestBed.inject(InventoryService).containers();
    expect(list.length).toBeGreaterThan(10);
    expect(list.slice(0, 5).map(statusOf)).toEqual(['Import', 'Export', 'Import', 'Gate-Out', 'Outbound']);
    expect(hasHold(list[2])).toBe(true);
  });

  it('advanced search matches by dwell range and hold', () => {
    setup();
    const list = TestBed.inject(InventoryService).containers();
    const hits = list.filter((c) => matchesAdvanced(c, { ...EMPTY_ADVANCED, dwellMin: '15', hold: 'Yes' }));
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((c) => c.daysInYard >= 15 && hasHold(c))).toBe(true);
    expect(advancedIsEmpty(EMPTY_ADVANCED)).toBe(true);
  });

  it('active hold blocks a move; releasing it allows the move', () => {
    setup();
    const store = TestBed.inject(InventoryStoreService);
    const c = store.find('GESU1234567')!;
    expect(store.activeHolds(c).length).toBe(2);
    expect(store.canMove(c)).toBe(false);
    expect(store.dialog()?.kind).toBe('moveRestriction');
    store.close();
    store.holdsFor(c).forEach((h) => store.releaseHold(c, h.ref));
    expect(store.canMove(c)).toBe(true);
  });

  it('creating a hold updates the list Hold column', () => {
    setup();
    const store = TestBed.inject(InventoryStoreService);
    const c = store.find('TCLU9876543')!;
    expect(hasHold(c)).toBe(false);
    store.createHold(c, 'Finance Hold', 'Unpaid dues', '');
    expect(hasHold(store.find('TCLU9876543')!)).toBe(true);
    expect(store.activeHolds(c).length).toBe(1);
  });

  it('renders the container detail page and every tab', async () => {
    setup();
    const { ContainerDetailComponent } = await import('./container-detail.component');
    const fixture = TestBed.createComponent(ContainerDetailComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('h1')?.textContent).toContain('GESU1234567');
    const tabs = Array.from(el.querySelectorAll<HTMLButtonElement>('[role=tab]'));
    expect(tabs.map((t) => t.textContent?.trim())).toEqual(['Overview', 'Container Card', 'Movement History', 'Documents', 'Customs / CHA', 'Holds (2)', 'Photos', 'Alerts', 'Audit Trail']);
    for (const t of tabs) {
      t.click();
      fixture.detectChanges();
      expect(el.querySelectorAll('.rp-card').length).toBeGreaterThan(0);
    }
  });

  it('shows a not-found state for an unknown container', async () => {
    setup('NOPE0000000');
    const { ContainerDetailComponent } = await import('./container-detail.component');
    const fixture = TestBed.createComponent(ContainerDetailComponent);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Container not found');
  });

  it('renders advanced search, dwell monitoring and the shell', async () => {
    setup();
    for (const load of [
      () => import('./advanced-search.component').then((m) => m.AdvancedSearchComponent),
      () => import('./dwell-monitoring.component').then((m) => m.DwellMonitoringComponent),
      () => import('../inventory-shell.component').then((m) => m.InventoryShellComponent),
    ]) {
      const fixture = TestBed.createComponent(await load());
      fixture.detectChanges();
      expect((fixture.nativeElement as HTMLElement).children.length).toBeGreaterThan(0);
    }
  });
});
