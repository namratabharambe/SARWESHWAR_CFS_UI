import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { InventoryService } from 'shared/services/inventory.service';
import { demoContainers } from 'shared/types/inventory/inventory-demo';
import { AuthService } from 'core/auth/auth.service';
import { CUSTOMS_HOLDS_KEY } from '../../customs/customs-hold.service';

/** Signs in with the given role (holds can be created / released by a CustomOfficer only). */
const signInAs = (role: string) => {
  const auth = TestBed.inject(AuthService);
  auth.authenticated.set(true);
  auth.userClaims.set({ 'http://schemas.microsoft.com/ws/2008/06/identity/claims/role': [role], permission: [] });
};

const NO = 'GESU1234567';

describe('Container Detail: a held container is easy to catch', () => {
  afterEach(() => localStorage.removeItem(CUSTOMS_HOLDS_KEY));

  const open = async (role: string) => {
    localStorage.setItem(CUSTOMS_HOLDS_KEY, JSON.stringify([{ ref: 'HOLD20261208-001', containerNo: NO, type: 'Customs Hold', reason: 'Examination required', material: 'Garments, 80 cartons', notes: 'BOE 1122', createdBy: 'Officer A', createdAt: '2026-12-08T05:00:00.000Z', status: 'Active' }]));
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ no: NO }), queryParamMap: convertToParamMap({}) } } }],
    });
    TestBed.inject(InventoryService).ensureAll();
    TestBed.inject(InventoryService).containers.set(demoContainers());
    const { ContainerDetailComponent } = await import('./container-detail.component');
    signInAs(role);
    const f = TestBed.createComponent(ContainerDetailComponent);
    f.detectChanges();
    return { f, el: f.nativeElement as HTMLElement };
  };

  it('shows a red CUSTOMS HOLD label and banner with reason and material; Release clears it', async () => {
    const { f, el } = await open('CustomOfficer');

    expect(el.querySelector('[data-hold-pill]')!.textContent).toContain('Customs Hold');
    const banner = el.querySelector('[data-hold-banner]')!;
    expect(banner.textContent).toContain('Customs Hold');
    expect(banner.textContent).toContain('Examination required');
    expect(banner.textContent).toContain('Garments, 80 cartons');
    expect(banner.textContent).toContain('Officer A');

    el.querySelector<HTMLButtonElement>('[data-banner-release]')!.click();
    f.detectChanges();
    const btn = [...el.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent!.trim() === 'Release Hold')!;
    btn.click();
    f.detectChanges();
    expect(el.querySelector('[data-hold-banner]')).toBeNull();
    expect(el.querySelector('[data-hold-pill]')).toBeNull();
  });

  it('Site Admin sees the hold but has no Create Hold or Release buttons', async () => {
    const { f, el } = await open('SiteAdmin');
    expect(el.querySelector('[data-hold-banner]')!.textContent).toContain('released by a customs officer');
    expect(el.querySelector('[data-banner-release]')).toBeNull();
    const labels = () => [...el.querySelectorAll('button')].map((b) => b.textContent!.trim());
    expect(labels().some((t) => /Create Hold|^Release$/.test(t))).toBe(false);
    [...el.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent!.includes('View Holds'))!.click();
    f.detectChanges();
    expect(labels().some((t) => /Create Hold|^Release$/.test(t))).toBe(false);
  });
});

describe('Container Detail: red Create Hold on top (customs officer)', () => {
  afterEach(() => localStorage.removeItem(CUSTOMS_HOLDS_KEY));
  const open = async (role: string) => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ no: 'TCLU9876543' }), queryParamMap: convertToParamMap({}) } } }],
    });
    TestBed.inject(InventoryService).ensureAll();
    TestBed.inject(InventoryService).containers.set(demoContainers());
    const { ContainerDetailComponent } = await import('./container-detail.component');
    signInAs(role);
    const f = TestBed.createComponent(ContainerDetailComponent);
    f.detectChanges();
    return { f, el: f.nativeElement as HTMLElement };
  };

  it('opens the Create Hold form with the container facts; a quick reason fills Reason; Create Hold holds it', async () => {
    const { f, el } = await open('CustomOfficer');
    el.querySelector<HTMLButtonElement>('[data-top-create-hold]')!.click();
    f.detectChanges();
    const form = el.querySelector('[data-create-hold]')!;
    expect(form.querySelector('[data-hold-container]')!.textContent).toContain('TCLU9876543');
    expect(form.textContent).toContain('Shipping Line');
    expect(form.textContent).toContain('Days in Yard');
    expect(form.querySelector('[role="radio"][aria-checked="true"]')!.textContent).toContain('Customs Hold');

    [...form.querySelectorAll<HTMLButtonElement>('.chip')].find((b) => b.textContent!.includes('Examination required'))!.click();
    f.detectChanges();
    form.querySelector<HTMLButtonElement>('[data-create-hold-submit]')!.click();
    f.detectChanges();
    expect(el.querySelector('[data-create-hold]')).toBeNull();
    expect(el.querySelector('[data-hold-banner]')!.textContent).toContain('Examination required');
  });

  it('Site Admin has no Create Hold button on top', async () => {
    const { el } = await open('SiteAdmin');
    expect(el.querySelector('[data-top-create-hold]')).toBeNull();
  });
});
