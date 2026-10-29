import { PermMap, Role } from './roles.models';

// Illustrative mock data only. Permission ids come from permission-catalog.ts ("<module>.<action>").

/** A PermMap with just the listed permissions enabled. */
const only = (...ids: string[]): PermMap => Object.fromEntries(ids.map((id) => [id, true]));

export const ROLES: Role[] = [
  {
    id: 'super-admin', name: 'Super Admin', type: 'System', users: 3, fullAccess: true,
    description: 'Manages platform-wide settings, tenants, sites, and users.',
    perms: {},
  },
  {
    id: 'tenant-admin', name: 'Tenant Admin', type: 'System', users: 8,
    description: 'Manages users and configuration within an assigned tenant.',
    perms: only(
      'dashboard.view', 'dashboard.analytics', 'gate-events.view', 'gate-events.export', 'gate-events.gate-in.view', 'gate-events.gate-out.view',
      'tasks.view', 'tasks.create', 'tasks.assign', 'inventory.view', 'inventory.export', 'yard-map.view', 'reports.view', 'reports.export',
      'alerts.view', 'alerts.acknowledge', 'admin.clients.view', 'admin.clients.edit', 'admin.sites.view', 'admin.sites.create', 'admin.sites.edit',
      'admin.sites.configure', 'admin.users.view', 'admin.users.invite', 'admin.users.edit', 'admin.users.toggle', 'admin.roles.view',
    ),
  },
  {
    id: 'site-admin', name: 'Site Admin', type: 'System', users: 14,
    description: 'Manages operations and access within assigned sites.',
    perms: only(
      'dashboard.view', 'gate-events.view', 'gate-events.manage', 'gate-events.manual-entry', 'gate-events.gate-in.view', 'gate-events.gate-in.validate',
      'gate-events.gate-in.reject', 'gate-events.gate-out.view', 'gate-events.gate-out.validate', 'tasks.view', 'tasks.create', 'tasks.assign',
      'tasks.complete', 'inventory.view', 'inventory.edit', 'inventory.move', 'yard-map.view', 'reports.view', 'alerts.view', 'alerts.acknowledge',
      'alerts.resolve', 'admin.sites.view', 'admin.sites.edit', 'admin.users.view', 'admin.users.invite', 'admin.users.edit',
    ),
  },
  {
    id: 'gate-operator', name: 'Gate Operator', type: 'Custom', users: 12,
    description: 'Handles gate entries, exits, and appointments.',
    perms: only(
      'dashboard.view', 'gate-events.view', 'gate-events.manage', 'gate-events.manual-entry', 'gate-events.gate-in.view', 'gate-events.gate-in.validate',
      'gate-events.gate-out.view', 'gate-events.gate-out.validate', 'tasks.view', 'inventory.view', 'alerts.view',
    ),
  },
  {
    id: 'yard-operator', name: 'Yard Operator', type: 'Custom', users: 9,
    description: 'Handles yard inventory and operational tasks.',
    perms: only('dashboard.view', 'gate-events.view', 'inventory.view', 'inventory.edit', 'inventory.move', 'yard-map.view', 'yard-map.edit', 'tasks.view', 'tasks.complete'),
  },
  {
    // 0 users so the delete flow can be demonstrated
    id: 'viewer', name: 'Viewer', type: 'Custom', users: 0,
    description: 'Views permitted dashboards and reports.',
    perms: only('dashboard.view', 'dashboard.analytics', 'gate-events.view', 'inventory.view', 'yard-map.view', 'reports.view', 'alerts.view'),
  },
];
