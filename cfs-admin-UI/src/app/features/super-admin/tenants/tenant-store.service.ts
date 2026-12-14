import { Injectable, inject, signal } from '@angular/core';
import { Observable, of, switchMap, tap } from 'rxjs';
import { LocalizationService } from 'app/core/services/localization.service';
import { ClientService } from 'shared/services/client.service';
import { ClientDetail, ClientFields } from 'shared/types/client/client.interface';
import { SuperAdminAuthService } from '../auth/super-admin-auth.service';
import { TENANTS } from './tenants.data';
import { Tenant, TenantDraft, TenantPlan, TenantStatus } from './tenants.models';

const HUES: Tenant['hue'][] = ['blue', 'teal', 'amber', 'purple', 'red', 'green'];
export const isActive = (x: { isActive?: boolean; active?: boolean; status?: string }): boolean =>
  x.isActive ?? x.active ?? x.status === 'Active';

const day = (v?: string | null) => (v ? v.slice(0, 10) : '');
const iso = (v: string) => (v ? `${v}T00:00:00Z` : null);

/**
 * The tenants shared by every Super Admin page. A tenant is a Client in the Admin API: with a real SystemAdmin sign-in
 * they are loaded from and saved to /clients (details, plan, contact, subscription, status, logo); the demo account
 * keeps sample data.
 */
@Injectable({ providedIn: 'root' })
export class TenantStore {
  private readonly clients = inject(ClientService);
  private readonly auth = inject(SuperAdminAuthService);
  private readonly i18n = inject(LocalizationService);

  readonly tenants = signal<Tenant[]>(TENANTS);
  readonly loading = signal(false);
  readonly error = signal('');

  /** True for a real sign-in; false for the demo account (sample data only). */
  get live(): boolean {
    return !this.auth.isLoggedIn();
  }

  /** Load tenants with their site and user counts. Does nothing for the demo account. */
  refresh(): void {
    if (!this.live) return;
    this.loading.set(true);
    this.error.set('');
    this.clients.listDetails().subscribe({
      next: (page) => {
        this.tenants.set((page.items ?? []).map((c, i) => this.toTenant(c, i)));
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.error.set(this.i18n.translate('SUPER_ADMIN.TENANTS_LOAD_FAILED'));
      },
    });
  }

  /** Create (no id) or update a tenant, then upload a newly chosen logo. */
  save(id: string | null, d: TenantDraft): Observable<unknown> {
    const body: ClientFields = {
      name: d.name, code: d.code || undefined, domain: d.domain, contactName: d.contactName, contactEmail: d.contactEmail,
      contactPhone: d.contactPhone, planId: d.plan || undefined, subscriptionStart: iso(d.subscriptionStart), subscriptionEnd: iso(d.subscriptionEnd),
    };
    const saved$: Observable<string> = id
      ? this.clients.updateDetailed(id, body).pipe(switchMap(() => of(id)))
      : this.clients.createDetailed(body).pipe(switchMap((c) => of(c.id)));
    return saved$.pipe(
      switchMap((cid) => (d.logo?.startsWith('data:') ? this.logo(cid, d.logo) : of(null))),
      tap(() => this.refresh()),
    );
  }
  setStatus(id: string, status: TenantStatus): Observable<unknown> {
    return this.clients.setStatus(id, status).pipe(tap(() => this.refresh()));
  }

  private logo(id: string, dataUrl: string): Observable<unknown> {
    return new Observable((sub) => {
      fetch(dataUrl).then((r) => r.blob()).then((b) => {
        this.clients.uploadLogo(id, b, `logo.${b.type.split('/')[1]?.replace('jpeg', 'jpg') || 'png'}`).subscribe(sub);
      }, (e) => sub.error(e));
    });
  }

  private toTenant(c: ClientDetail, i: number): Tenant {
    return {
      id: c.id, name: c.name ?? '', code: c.code ?? '', domain: c.domain ?? '', plan: (c.planId ?? '') as TenantPlan | '',
      sites: c.siteCount ?? 0, users: c.userCount ?? 0, status: (c.status || (isActive(c) ? 'Active' : 'Inactive')) as TenantStatus,
      subscriptionStart: day(c.subscriptionStart), subscriptionEnd: day(c.subscriptionEnd),
      contactName: c.contactName ?? '', contactEmail: c.contactEmail ?? '', contactPhone: c.contactPhone ?? '',
      icon: 'business', hue: HUES[i % HUES.length],
    };
  }
}
