import { Injectable, inject, signal } from '@angular/core';
import { Observable, forkJoin, tap } from 'rxjs';
import { ClientService } from 'shared/services/client.service';
import { SiteService } from 'shared/services/site.service';
import { UserService } from 'shared/services/user.service';
import { Client } from 'shared/types/client/client.interface';
import { SuperAdminAuthService } from '../auth/super-admin-auth.service';
import { TENANTS } from './tenants.data';
import { Tenant } from './tenants.models';

const HUES: Tenant['hue'][] = ['blue', 'teal', 'amber', 'purple', 'red', 'green'];
export const isActive = (x: { isActive?: boolean; active?: boolean; status?: string }): boolean =>
  x.isActive ?? x.active ?? x.status === 'Active';

/**
 * The tenants shared by every Super Admin page. A tenant is a Client in the portal API: with a real SystemAdmin sign-in
 * they are loaded from and saved to /clients; the demo account keeps sample data. The API stores only name and active
 * state, so domain, plan, contact and logo stay empty on live tenants until the backend supports them.
 */
@Injectable({ providedIn: 'root' })
export class TenantStore {
  private readonly clients = inject(ClientService);
  private readonly sites = inject(SiteService);
  private readonly users = inject(UserService);
  private readonly auth = inject(SuperAdminAuthService);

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
    forkJoin({
      clients: this.clients.listClients(),
      sites: this.sites.listSites(),
      users: this.users.listUsers(),
    }).subscribe({
      next: ({ clients, sites, users }) => {
        const count = (list: { clientId?: string }[], id: string) => list.filter((x) => x.clientId === id).length;
        this.tenants.set(
          (clients ?? []).map((c, i) => this.toTenant(c, i, count(sites, c.id), count(users, c.id))),
        );
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.error.set('Tenants could not be loaded. Check your connection and try again.');
      },
    });
  }

  create(name: string): Observable<unknown> {
    return this.clients.createClient({ Name: name }).pipe(tap(() => this.refresh()));
  }
  rename(id: string, name: string): Observable<unknown> {
    return this.clients.updateClient(id, { Name: name }).pipe(tap(() => this.refresh()));
  }
  setActive(id: string, active: boolean): Observable<unknown> {
    return this.clients.setActive(id, active).pipe(tap(() => this.refresh()));
  }

  private toTenant(c: Client, i: number, sites: number, users: number): Tenant {
    return {
      id: c.id, name: c.name ?? c.clientName ?? '', code: c.code ?? '', domain: '', plan: '', sites, users,
      status: isActive(c) ? 'Active' : 'Inactive', subscriptionStart: '', subscriptionEnd: '',
      contactName: '', contactEmail: c.email ?? '', contactPhone: '', icon: 'business', hue: HUES[i % HUES.length],
    };
  }
}
