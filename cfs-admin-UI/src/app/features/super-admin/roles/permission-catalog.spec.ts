import { describe, expect, it } from 'vitest';
import { NavigationModuleDto } from 'shared/types/auth/auth.interface';
import { ADMIN_NAV } from '../layout/nav.data';
import { adminGroups, portalGroups } from './permission-catalog';

const mod = (id: string, title: string, order: number, children?: NavigationModuleDto[]): NavigationModuleDto => ({
  id, title, transKey: `NAV.${id}`, icon: 'apps', route: `/${id}`, order, children: children ?? null,
});

describe('permission catalog', () => {
  it('Administration groups follow the Super Admin sidebar, so a new sidebar module appears automatically', () => {
    expect(adminGroups().map((g) => g.name)).toEqual(ADMIN_NAV.map((n) => n.label));
    expect(adminGroups().find((g) => g.id === 'sa.tenants')!.perms.map((p) => p.id)).toEqual([
      'sa.tenants.view', 'sa.tenants.create', 'sa.tenants.edit', 'sa.tenants.suspend',
    ]);
  });

  it('a module added to the portal gets a group with default options', () => {
    const groups = portalGroups([mod('dashboard', 'Dashboard', 1), mod('billing', 'Billing', 2)]);
    const billing = groups.find((g) => g.id === 'billing')!;
    expect(billing.name).toBe('Billing');
    expect(billing.perms.map((p) => p.label)).toEqual(['View Billing', 'Create Billing', 'Edit Billing', 'Delete Billing']);
    expect(billing.perms.map((p) => p.id)).toEqual(['billing.view', 'billing.create', 'billing.edit', 'billing.delete']);
  });

  it('sub-modules become their own groups and a parent with only children has none of its own', () => {
    const groups = portalGroups([mod('admin', 'Admin', 7, [mod('clients', 'Clients', 1), mod('widgets', 'Widgets', 2)])]).filter((g) => g.id !== 'yard-map');
    expect(groups.map((g) => g.name)).toEqual(['Admin › Clients', 'Admin › Widgets']);
    expect(groups[0].perms.map((p) => p.id)).toContain('admin.clients.suspend'); // known sub-module: its own options
    expect(groups[1].perms.map((p) => p.id)).toContain('admin.widgets.delete'); // unknown sub-module: defaults
  });

  it('lists the Yard Map even though the navigation list does not include it, in sidebar order', () => {
    const names = portalGroups([mod('dashboard', 'Dashboard', 1), mod('inventory', 'Inventory', 4), mod('reports', 'Reports', 5)]).map((g) => g.name);
    expect(names).toEqual(['Dashboard', 'Inventory', 'Yard Map', 'Reports']);
  });
});
