import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { InventoryService } from 'shared/services/inventory.service';
import { demoContainers } from 'shared/types/inventory/inventory-demo';
import { AuthService } from 'core/services/auth/auth.service';

/** Signs in with the given role (holds can be created / released by a CustomOfficer only). */
const signInAs = (role: string) => {
  const auth = TestBed.inject(AuthService);
  auth.authenticated.set(true);
  auth.userClaims.set({ 'http://schemas.microsoft.com/ws/2008/06/identity/claims/role': [role], permission: [] });
};

const NO = 'GESU1234567';

/** A hold as the hold API returns it (GET /inventory/containers/{no}/holds, POST create, POST release). */
const apiHold = (containerNo: string, over: Record<string, unknown> = {}) => ({
  id: 'hold-1', ref: 'HOLD20261208-001', type: 'Customs Hold', reason: 'Examination required', material: 'Garments, 80 cartons', notes: 'BOE 1122',
  createdBy: 'Officer A', createdAt: '2026-12-08T05:00:00.000Z', status: 'Active', releasedAt: null, releasedBy: null, containerNo, ...over,
});

/** Answers the detail screen's loads: the container's holds with `holds`, everything else empty. */
const answerDetail = (containerNo: string, holds: unknown[]) => {
  const http = TestBed.inject(HttpTestingController);
  for (const r of http.match(() => true)) {
    if (r.request.method !== 'GET') continue;
    if (r.request.url.endsWith(`/containers/${containerNo}/holds`)) r.flush({ items: holds });
    else r.flush(r.request.url.endsWith('/customs') ? {} : []);
  }
  return http;
};

describe('Container Detail: a held container is easy to catch', () => {
  const open = async (role: string) => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ no: NO }), queryParamMap: convertToParamMap({}) } } }],
    });
    TestBed.inject(InventoryService).ensureAll();
    TestBed.inject(InventoryService).containers.set(demoContainers());
    const { ContainerDetailComponent } = await import('./container-detail.component');
    signInAs(role);
    const f = TestBed.createComponent(ContainerDetailComponent);
    f.detectChanges();
    const http = answerDetail(NO, [apiHold(NO)]);
    f.detectChanges();
    return { f, el: f.nativeElement as HTMLElement, http };
  };

  it('shows a red CUSTOMS HOLD label and banner with reason and material; Release clears it', async () => {
    const { f, el, http } = await open('CustomOfficer');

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
    // POST /inventory/holds/{id}/release, and the banner goes once the API confirms
    const rel = http.expectOne((r) => r.method === 'POST' && r.url.endsWith('/inventory/holds/hold-1/release'));
    rel.flush(apiHold(NO, { status: 'Released', releasedBy: 'Officer A', releasedAt: '2026-12-08T09:00:00Z' }));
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
    const http = answerDetail('TCLU9876543', []);
    f.detectChanges();
    return { f, el: f.nativeElement as HTMLElement, http };
  };

  it('opens the Create Hold form with the container facts; a quick reason fills Reason; Create Hold holds it', async () => {
    const { f, el, http } = await open('CustomOfficer');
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
    // POST /inventory/containers/{no}/holds (after the summary gives today's count for the ref)
    http.expectOne((r) => r.url.endsWith('/inventory/holds/summary')).flush({ onHold: 0, heldOver48h: 0, heldToday: 0, releasedToday: 0, byType: [] });
    const post = http.expectOne((r) => r.method === 'POST' && r.url.endsWith('/inventory/containers/TCLU9876543/holds'));
    expect(post.request.body).toMatchObject({ type: 'Customs Hold', reason: 'Examination required' });
    post.flush(apiHold('TCLU9876543', { id: 'hold-2', ref: post.request.body.ref, notes: '', material: '' }), { status: 201, statusText: 'Created' });
    f.detectChanges();
    expect(el.querySelector('[data-create-hold]')).toBeNull();
    expect(el.querySelector('[data-hold-banner]')!.textContent).toContain('Examination required');
  });

  it('Site Admin has no Create Hold button on top', async () => {
    const { el } = await open('SiteAdmin');
    expect(el.querySelector('[data-top-create-hold]')).toBeNull();
  });
});
