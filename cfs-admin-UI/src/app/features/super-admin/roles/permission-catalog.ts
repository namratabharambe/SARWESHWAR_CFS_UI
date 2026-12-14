import { NavigationModuleDto } from 'shared/types/auth/auth.interface';
import { ADMIN_NAV } from '../layout/nav.data';
import { PermGroup } from './roles.models';

type Actions = [key: string, label: string][];

/** A module with no entry below still gets these, so a module added to the portal shows up here straight away. */
const DEFAULT_ACTIONS = (title: string): Actions => [
  ['view', `View ${title}`],
  ['create', `Create ${title}`],
  ['edit', `Edit ${title}`],
  ['delete', `Delete ${title}`],
];

/** Options of each admin portal module, by module id ("parent.child" for sub-modules). */
const PORTAL_ACTIONS: Record<string, Actions> = {
  dashboard: [['view', 'View Dashboard'], ['analytics', 'View Analytics']],
  'gate-events': [['view', 'View Gate Events'], ['manage', 'Manage Gate Events'], ['manual-entry', 'Manual Gate Entry'], ['export', 'Export Gate Events']],
  'gate-events.gate-in': [['view', 'View Gate In'], ['validate', 'Validate Arrivals'], ['reject', 'Reject Arrivals']],
  'gate-events.gate-out': [['view', 'View Gate Out'], ['validate', 'Validate Departures']],
  tasks: [['view', 'View Tasks'], ['create', 'Create Tasks'], ['assign', 'Assign Tasks'], ['complete', 'Complete Tasks']],
  inventory: [['view', 'View Inventory'], ['edit', 'Edit Container Details'], ['move', 'Move Containers'], ['export', 'Export Inventory']],
  'yard-map': [['view', 'View Yard Map'], ['edit', 'Edit Yard Layout']],
  reports: [['view', 'View Reports'], ['export', 'Export Reports']],
  alerts: [['view', 'View Alerts'], ['acknowledge', 'Acknowledge Alerts'], ['resolve', 'Resolve Alerts']],
  'admin.clients': [['view', 'View Clients'], ['create', 'Create Client'], ['edit', 'Edit Client'], ['suspend', 'Suspend Client']],
  'admin.sites': [['view', 'View Sites'], ['create', 'Create Site'], ['edit', 'Edit Site'], ['configure', 'Manage Site Configuration']],
  'admin.users': [['view', 'View Users'], ['invite', 'Invite Users'], ['edit', 'Edit Users'], ['toggle', 'Activate or Deactivate Users']],
  'admin.roles': [['view', 'View Roles'], ['manage', 'Manage Roles']],
};

/** Portal pages that are in the sidebar but not in the navigation list the API/auth service returns. */
const EXTRA_PORTAL_MODULES: NavigationModuleDto[] = [
  { id: 'yard-map', title: 'Yard Map', transKey: 'NAV.YARD_MAP', icon: 'map', route: '/yard-map', order: 4.5 },
];

/** Options of each Super Admin (Administration) module, by sidebar slug. */
const ADMIN_ACTIONS: Record<string, Actions> = {
  dashboard: [['view', 'View Dashboard'], ['analytics', 'View Analytics']],
  tenants: [['view', 'View Tenants'], ['create', 'Create Tenant'], ['edit', 'Edit Tenant'], ['suspend', 'Suspend Tenant']],
  sites: [['view', 'View Sites'], ['create', 'Create Site'], ['edit', 'Edit Site'], ['configure', 'Manage Site Configuration']],
  users: [['view', 'View Users'], ['invite', 'Invite Users'], ['edit', 'Edit Users'], ['toggle', 'Activate or Deactivate Users']],
  'roles-permissions': [['view', 'View Roles'], ['manage', 'Manage Roles & Permissions']],
  'subscription-plans': [['view', 'View Plans'], ['create', 'Create Plans'], ['edit', 'Edit Plans'], ['delete', 'Delete Plans']],
};

const group = (id: string, name: string, icon: string, actions: Actions): PermGroup => ({
  id,
  name,
  icon,
  perms: actions.map(([key, label]) => ({ id: `${id}.${key}`, label })),
});

/** Permission groups of the Administration console, one per Super Admin sidebar module. */
export function adminGroups(): PermGroup[] {
  return ADMIN_NAV.map((n) => group(`sa.${n.slug}`, n.label, n.icon, ADMIN_ACTIONS[n.slug] ?? DEFAULT_ACTIONS(n.label)));
}

/** Permission groups of the admin portal: one per module, and one per sub-module ("Admin › Users"). */
export function portalGroups(modules: NavigationModuleDto[]): PermGroup[] {
  const all = [...modules, ...EXTRA_PORTAL_MODULES.filter((e) => !modules.some((m) => m.id === e.id))].sort(
    (a, b) => (a.order ?? 99) - (b.order ?? 99),
  );
  const groups: PermGroup[] = [];
  for (const m of all) {
    const own = PORTAL_ACTIONS[m.id] ?? (m.children?.length ? [] : DEFAULT_ACTIONS(m.title));
    if (own.length) groups.push(group(m.id, m.title, m.icon, own));
    for (const c of [...(m.children ?? [])].sort((a, b) => (a.order ?? 99) - (b.order ?? 99))) {
      const id = `${m.id}.${c.id}`;
      groups.push(group(id, `${m.title} › ${c.title}`, c.icon, PORTAL_ACTIONS[id] ?? DEFAULT_ACTIONS(c.title)));
    }
  }
  return groups;
}
