import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { AuthService } from 'core/services/auth/auth.service';
import { InventoryService } from 'shared/services/inventory.service';
import { toInventoryItem } from 'shared/services/inventory-api.service';
import { InventoryStoreService } from './inventory-store.service';

const ROLE = 'http://schemas.microsoft.com/ws/2008/06/identity/claims/role';

/** GET /inventory/containers/records rows: one in the yard, one gated out. */
const raw = [
  { id: 'r1', containerNo: 'MSCU1234567', sizeType: '40HC', line: 'MSC', status: 'In Yard', yardStatus: 'In Yard', gateInAt: '2026-12-08T05:00:00Z', holds: 'None', activeHoldCount: 0, activeHoldTypes: [] },
  { id: 'r2', containerNo: 'TCLU7654321', sizeType: '20GP', line: 'ONE', status: 'Gate-Out', yardStatus: 'Gate Out', gateInAt: '2026-12-07T05:00:00Z', gateOutAt: '2026-12-08T09:00:00Z', holds: 'None' },
];
const rows = raw.map(toInventoryItem);

describe('Inventory list: "+" before the container number creates a hold (customs officers)', () => {
  const render = async (role: string) => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    const auth = TestBed.inject(AuthService);
    auth.authenticated.set(true);
    auth.userClaims.set({ [ROLE]: [role], permission: [] });
    const { InventoryComponent } = await import('./inventory.component');
    const { InventoryDialogsComponent } = await import('./dialogs/inventory-dialogs.component');
    const f = TestBed.createComponent(InventoryComponent);
    const dialogs = TestBed.createComponent(InventoryDialogsComponent);
    f.detectChanges();
    // the list page comes from /containers/records; every other load gets nothing
    TestBed.inject(HttpTestingController).match(() => true).forEach((r) => r.flush(r.request.url.endsWith('/containers/records') ? { items: raw, totalCount: raw.length } : []));
    const inv = TestBed.inject(InventoryService);
    f.detectChanges();
    return { f, dialogs, el: f.nativeElement as HTMLElement, inv };
  };
  const plusOf = (el: HTMLElement, no: string) => el.querySelector<HTMLButtonElement>(`[data-row-create-hold][aria-label="Create hold on ${no}"]`);

  it('shows "+" on rows still in the yard, not on gated-out rows', async () => {
    const { el, inv } = await render('CustomOfficer');
    expect(inv.paginatedContainers().length).toBeGreaterThan(0);
    expect(plusOf(el, 'MSCU1234567')).toBeTruthy();
    expect(plusOf(el, 'TCLU7654321')).toBeNull();
  });

  it('clicking "+" opens Create Hold for that container and does not open its detail page', async () => {
    const { f, dialogs, el } = await render('CustomOfficer');
    const store = TestBed.inject(InventoryStoreService);
    const nav = vi.spyOn(TestBed.inject(Router), 'navigate');
    const btn = plusOf(el, 'MSCU1234567');
    expect(btn).toBeTruthy();
    btn!.click();
    f.detectChanges();
    dialogs.detectChanges();
    expect(store.dialog()).toMatchObject({ kind: 'createHold', c: { containerNo: 'MSCU1234567' } });
    expect(nav).not.toHaveBeenCalled();
    const form = (dialogs.nativeElement as HTMLElement).querySelector('[data-create-hold]');
    expect(form).toBeTruthy();
    expect(form!.textContent).toContain('MSCU1234567');
  });

  it('other roles get no "+"', async () => {
    const { f, el, inv } = await render('SiteAdmin');
    expect(inv.paginatedContainers().length).toBe(2);
    expect(f.componentInstance.canHoldFromList(rows[0])).toBe(false);
    expect(el.querySelector('[data-row-create-hold]')).toBeNull();
  });

  it('the rule: customs officer and container not gated out', async () => {
    const { f } = await render('CustomOfficer');
    expect(f.componentInstance.canHoldFromList(rows[0])).toBe(true);
    expect(f.componentInstance.canHoldFromList(rows[1])).toBe(false);
  });
});
