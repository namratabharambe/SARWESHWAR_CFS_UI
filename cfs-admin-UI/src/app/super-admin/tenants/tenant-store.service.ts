import { Injectable, signal } from '@angular/core';
import { TENANTS } from './tenants.data';
import { Tenant } from './tenants.models';

/**
 * The tenants shared by every Super Admin page, so a tenant added on the Tenants page (with its logo) is also
 * available on Sites and Users. Local prototype data: it resets when the page is reloaded.
 */
@Injectable({ providedIn: 'root' })
export class TenantStore {
  readonly tenants = signal<Tenant[]>(TENANTS);
}
