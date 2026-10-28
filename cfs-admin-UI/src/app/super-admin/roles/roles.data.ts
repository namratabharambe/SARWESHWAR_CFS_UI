import { PermGroup, PermMap, Role } from './roles.models';

// Illustrative mock data only.

export const GROUPS: PermGroup[] = [
  { name: 'Dashboard', perms: [{ id: 'dash.view', label: 'View Dashboard' }, { id: 'dash.analytics', label: 'View Analytics' }] },
  {
    name: 'Tenant Management',
    perms: [
      { id: 'ten.view', label: 'View Tenants' }, { id: 'ten.create', label: 'Create Tenant' },
      { id: 'ten.edit', label: 'Edit Tenant' }, { id: 'ten.suspend', label: 'Suspend Tenant' },
    ],
  },
  {
    name: 'Site Administration',
    perms: [
      { id: 'site.view', label: 'View Sites' }, { id: 'site.create', label: 'Create Site' },
      { id: 'site.edit', label: 'Edit Site' }, { id: 'site.config', label: 'Manage Site Configuration' },
    ],
  },
  {
    name: 'User Management',
    perms: [
      { id: 'usr.view', label: 'View Users' }, { id: 'usr.invite', label: 'Invite Users' },
      { id: 'usr.edit', label: 'Edit Users' }, { id: 'usr.toggle', label: 'Activate or Deactivate Users' },
    ],
  },
  {
    name: 'Operations',
    perms: [
      { id: 'ops.gateView', label: 'View Gate Events' }, { id: 'ops.gateManage', label: 'Manage Gate Events' },
      { id: 'ops.invView', label: 'View Container Inventory' }, { id: 'ops.invManage', label: 'Manage Container Inventory' },
      { id: 'ops.appt', label: 'Manage Appointments' },
    ],
  },
  { name: 'Reports', perms: [{ id: 'rep.view', label: 'View Reports' }, { id: 'rep.export', label: 'Export Reports' }] },
  {
    name: 'Security & Audit',
    perms: [
      { id: 'sec.audit', label: 'View Audit Logs' }, { id: 'sec.roles', label: 'Manage Roles' },
      { id: 'sec.platform', label: 'Manage Platform Settings' },
    ],
  },
];

export const ALL_PERM_IDS = GROUPS.flatMap((g) => g.perms.map((p) => p.id));

/** Build a PermMap with only the given ids enabled. */
export const only = (...ids: string[]): PermMap => Object.fromEntries(ALL_PERM_IDS.map((id) => [id, ids.includes(id)]));

export const ROLES: Role[] = [
  {
    id: 'super-admin', name: 'Super Admin', type: 'System', users: 3,
    description: 'Manages platform-wide settings, tenants, sites, and users.',
    perms: only(...ALL_PERM_IDS),
  },
  {
    id: 'tenant-admin', name: 'Tenant Admin', type: 'System', users: 8,
    description: 'Manages users and configuration within an assigned tenant.',
    perms: only('dash.view', 'dash.analytics', 'ten.view', 'ten.edit', 'site.view', 'site.create', 'site.edit', 'site.config', 'usr.view', 'usr.invite', 'usr.edit', 'usr.toggle', 'ops.gateView', 'ops.invView', 'rep.view', 'rep.export', 'sec.audit'),
  },
  {
    id: 'site-admin', name: 'Site Admin', type: 'System', users: 14,
    description: 'Manages operations and access within assigned sites.',
    perms: only('dash.view', 'site.view', 'site.edit', 'usr.view', 'usr.invite', 'usr.edit', 'ops.gateView', 'ops.gateManage', 'ops.invView', 'ops.invManage', 'ops.appt', 'rep.view'),
  },
  {
    id: 'gate-operator', name: 'Gate Operator', type: 'Custom', users: 12,
    description: 'Handles gate entries, exits, and appointments.',
    perms: only('dash.view', 'ops.gateView', 'ops.gateManage', 'ops.invView', 'ops.appt'),
  },
  {
    id: 'yard-operator', name: 'Yard Operator', type: 'Custom', users: 9,
    description: 'Handles yard inventory and operational tasks.',
    perms: only('dash.view', 'ops.gateView', 'ops.invView', 'ops.invManage'),
  },
  {
    // 0 users so the delete flow can be demonstrated
    id: 'viewer', name: 'Viewer', type: 'Custom', users: 0,
    description: 'Views permitted dashboards and reports.',
    perms: only('dash.view', 'dash.analytics', 'site.view', 'ops.gateView', 'ops.invView', 'rep.view'),
  },
];
