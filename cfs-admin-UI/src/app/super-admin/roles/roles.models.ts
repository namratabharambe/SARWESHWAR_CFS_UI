export type RoleType = 'System' | 'Custom';

/** permission id -> enabled. A permission that is missing is disabled (unless the role has full access). */
export type PermMap = Record<string, boolean>;

export interface Role {
  id: string;
  name: string;
  description: string;
  type: RoleType;
  users: number;
  perms: PermMap;
  /** Id and internal name on the API (live only). */
  apiId?: string | number;
  apiName?: string;
  /** Every permission is on, including ones added later (Super Admin). */
  fullAccess?: boolean;
}

export interface Permission {
  id: string;
  label: string;
}

export interface PermGroup {
  id: string;
  name: string;
  icon?: string;
  perms: Permission[];
}

/**
 * Exact CFS Sidebar Modules and Child Pages as seen by Site Admin
 * (Dashboard, Gate Events, Tasks, Inventory, Yard Map, Reports, Alerts, Stacker Operator)
 */
export const CFS_SIDEBAR_GROUPS: PermGroup[] = [
  {
    id: 'dashboard',
    name: 'Dashboard',
    icon: 'home',
    perms: [
      { id: 'dashboard.overview', label: 'Dashboard Overview' },
    ],
  },
  {
    id: 'gate-events',
    name: 'Gate Events',
    icon: 'published_with_changes',
    perms: [
      { id: 'gate-events.all', label: 'All Gate Events' },
      { id: 'gate-events.in', label: 'Inbound (Gate In)' },
      { id: 'gate-events.out', label: 'Outbound (Gate Out)' },
    ],
  },
  {
    id: 'tasks',
    name: 'Tasks',
    icon: 'timelapse',
    perms: [
      { id: 'tasks.list', label: 'Tasks (List / Board)' },
      { id: 'tasks.rules', label: 'Task Assignment Rules' },
    ],
  },
  {
    id: 'inventory',
    name: 'Inventory',
    icon: 'inventory_2',
    perms: [
      { id: 'inventory.containers', label: 'Containers View' },
      { id: 'inventory.dwell', label: 'Dwell Monitoring' },
    ],
  },
  {
    id: 'yard-map',
    name: 'Yard Map',
    icon: 'map',
    perms: [
      { id: 'yard-map.overview', label: 'Overview' },
      { id: 'yard-map.locations', label: 'Location Master' },
      { id: 'yard-map.zones', label: 'Zone & Category' },
      { id: 'yard-map.gates', label: 'Gate Master' },
      { id: 'yard-map.equipment', label: 'Equipment Master' },
      { id: 'yard-map.rules', label: 'Assignment Rules' },
      { id: 'yard-map.heatmap', label: 'Heatmap' },
      { id: 'yard-map.settings', label: 'Settings' },
    ],
  },
  {
    id: 'reports',
    name: 'Reports',
    icon: 'bar_chart',
    perms: [
      { id: 'reports.all', label: 'All Reports' },
      { id: 'reports.builder', label: 'Report Builder' },
      { id: 'reports.scheduled', label: 'Scheduled Reports' },
    ],
  },
  {
    id: 'alerts',
    name: 'Alerts',
    icon: 'shield',
    perms: [
      { id: 'alerts.list', label: 'Alerts List' },
      { id: 'alerts.incidents', label: 'Incidents' },
      { id: 'alerts.alarms', label: 'Alarms' },
      { id: 'alerts.inbox', label: 'Notification Inbox' },
      { id: 'alerts.escalation', label: 'Escalation Rules' },
    ],
  },
  {
    id: 'stacker-operator',
    name: 'Stacker Operator',
    icon: 'precision_manufacturing',
    perms: [
      { id: 'stacker.operator', label: 'Stacker Operator' },
    ],
  },
];

/**
 * Maps frontend UI permission IDs (based on sidebar pages/tabs) to valid backend API permission codes.
 * Ensures the backend PUT /roles/{id}/permissions call never fails with 400 Bad Request.
 */
export const UI_TO_BACKEND_PERM_MAP: Record<string, string[]> = {
  // Dashboard
  'dashboard.overview': ['sa.dashboard.view'],
  'dashboard.analytics': ['sa.dashboard.view'],
  'dashboard.view': ['sa.dashboard.view'],

  // Gate Events
  'gate-events.all': ['gate-events.view'],
  'gate-events.in': ['gate-events.view'],
  'gate-events.out': ['gate-events.view'],
  'gate-events.view': ['gate-events.view'],
  'gate-events.manage': ['gate-events.manage'],
  'gate-events.manual-entry': ['gate-events.manage'],
  'gate-events.export': ['gate-events.manage'],
  'gate-events.gate-in.view': ['gate-events.view'],
  'gate-events.gate-in.validate': ['gate-events.manage'],
  'gate-events.gate-in.reject': ['gate-events.manage'],
  'gate-events.gate-out.view': ['gate-events.view'],
  'gate-events.gate-out.validate': ['gate-events.manage'],

  // Tasks
  'tasks.list': ['tasks.view'],
  'tasks.rules': ['tasks.manage'],
  'tasks.view': ['tasks.view'],
  'tasks.manage': ['tasks.manage'],
  'tasks.create': ['tasks.manage'],
  'tasks.assign': ['tasks.manage'],
  'tasks.complete': ['tasks.manage'],

  // Inventory (Backend code: yard-inventory.view, yard-inventory.manage)
  'inventory.containers': ['yard-inventory.view'],
  'inventory.dwell': ['yard-inventory.view'],
  'inventory.view': ['yard-inventory.view'],
  'inventory.edit': ['yard-inventory.manage'],
  'inventory.move': ['yard-inventory.manage'],
  'inventory.export': ['yard-inventory.manage'],
  'yard-inventory.view': ['yard-inventory.view'],
  'yard-inventory.manage': ['yard-inventory.manage'],

  // Yard Map (Backend code: yard-maps.view, yard-maps.manage)
  'yard-map.overview': ['yard-maps.view'],
  'yard-map.locations': ['yard-maps.manage'],
  'yard-map.zones': ['yard-maps.manage'],
  'yard-map.gates': ['yard-maps.manage'],
  'yard-map.equipment': ['yard-maps.manage'],
  'yard-map.rules': ['yard-maps.manage'],
  'yard-map.heatmap': ['yard-maps.view'],
  'yard-map.settings': ['yard-maps.manage'],
  'yard-map.view': ['yard-maps.view'],
  'yard-map.edit': ['yard-maps.manage'],
  'yard-maps.view': ['yard-maps.view'],
  'yard-maps.manage': ['yard-maps.manage'],

  // Reports (Backend code: site-reports.view, site-reports.manage)
  'reports.all': ['site-reports.view'],
  'reports.builder': ['site-reports.manage'],
  'reports.scheduled': ['site-reports.manage'],
  'reports.view': ['site-reports.view'],
  'reports.export': ['site-reports.manage'],
  'site-reports.view': ['site-reports.view'],
  'site-reports.manage': ['site-reports.manage'],

  // Alerts (Backend code: damage-claims)
  'alerts.list': ['damage-claims.view'],
  'alerts.incidents': ['damage-claims.manage'],
  'alerts.alarms': ['damage-claims.view'],
  'alerts.inbox': ['damage-claims.view'],
  'alerts.escalation': ['damage-claims.manage'],
  'alerts.view': ['damage-claims.view'],
  'alerts.acknowledge': ['damage-claims.manage'],
  'alerts.resolve': ['damage-claims.manage'],

  // Stacker Operator (maps to spot-requests on backend)
  'stacker.operator': ['spot-requests.view', 'spot-requests.manage'],
  'stacker-operator': ['spot-requests.view', 'spot-requests.manage'],

  // Visitor Logs
  'visitor-logs.view': ['visitor-logs.view'],
  'visitor-logs.manage': ['visitor-logs.manage'],

  // Dock Scheduling
  'dock-scheduling.view': ['dock-scheduling.view'],
  'dock-scheduling.manage': ['dock-scheduling.manage'],

  // Driver Check-in
  'driver-checkin.view': ['driver-checkin.view'],
  'driver-checkin.manage': ['driver-checkin.manage'],

  // Equipment Inspection
  'equipment-inspection.view': ['equipment-inspection.view'],
  'equipment-inspection.manage': ['equipment-inspection.manage'],

  // Spot Requests
  'spot-requests.view': ['spot-requests.view'],
  'spot-requests.manage': ['spot-requests.manage'],

  // Seal Verification
  'seal-verification.view': ['seal-verification.view'],
  'seal-verification.manage': ['seal-verification.manage'],

  // Detention Tracking
  'detention-tracking.view': ['detention-tracking.view'],
  'detention-tracking.manage': ['detention-tracking.manage'],

  // Reefer Monitoring
  'reefer-monitoring.view': ['reefer-monitoring.view'],
  'reefer-monitoring.manage': ['reefer-monitoring.manage'],

  // Damage Claims
  'damage-claims.view': ['damage-claims.view'],
  'damage-claims.manage': ['damage-claims.manage'],

  // Site Settings, Roles, Users
  'site-settings.view': ['site-settings.view'],
  'site-settings.manage': ['site-settings.manage'],
  'site-roles.view': ['site-roles.view'],
  'site-roles.manage': ['site-roles.manage'],
  'site-users.view': ['site-users.view'],
  'site-users.manage': ['site-users.manage'],

  // Admin modules
  'sa.clients.view': ['sa.clients.view'],
  'sa.clients.manage': ['sa.clients.manage'],
  'sa.sites.view': ['sa.sites.view'],
  'sa.sites.manage': ['sa.sites.manage'],
  'sa.users.view': ['sa.users.view'],
  'sa.users.manage': ['sa.users.manage'],
  'sa.roles-permissions.view': ['sa.roles-permissions.view'],
  'sa.roles-permissions.manage': ['sa.roles-permissions.manage'],
  'sa.dashboard.view': ['sa.dashboard.view'],
  'sa.audit-logs.view': ['sa.audit-logs.view'],
  'sa.audit-logs.manage': ['sa.audit-logs.manage'],
  'sa.notifications.view': ['sa.notifications.view'],
  'sa.notifications.manage': ['sa.notifications.manage'],
  'sa.integrations.view': ['sa.integrations.view'],
  'sa.integrations.manage': ['sa.integrations.manage'],
  'sa.system-settings.view': ['sa.system-settings.view'],
  'sa.system-settings.manage': ['sa.system-settings.manage'],
  'admin.client-profile.view': ['admin.client-profile.view'],
  'admin.client-profile.manage': ['admin.client-profile.manage'],
  'admin.sites.view': ['admin.sites.view'],
  'admin.sites.manage': ['admin.sites.manage'],
  'admin.roles.view': ['admin.roles.view'],
  'admin.roles.manage': ['admin.roles.manage'],
  'admin.users.view': ['admin.users.view'],
  'admin.users.manage': ['admin.users.manage'],
  'admin.audit-logs.view': ['admin.audit-logs.view'],
};

/** Converts UI permission keys to validated backend permission codes */
export function mapToBackendPermissions(uiPermIds: string[]): string[] {
  const set = new Set<string>();
  for (const id of uiPermIds) {
    const mapped = UI_TO_BACKEND_PERM_MAP[id];
    if (mapped && mapped.length > 0) {
      mapped.forEach((p) => set.add(p));
    } else if (id.includes('.')) {
      set.add(id);
    }
  }
  return Array.from(set);
}

/** Converts backend permission codes into UI checkbox state */
export function mapFromBackendPermissions(backendPerms: string[]): PermMap {
  const result: PermMap = {};
  const backendSet = new Set(backendPerms);

  // Directly set whatever backend codes are present
  for (const bp of backendPerms) {
    result[bp] = true;
  }

  // Also enable any UI perm ID whose required backend codes are satisfied
  for (const [uiId, requiredBackendCodes] of Object.entries(UI_TO_BACKEND_PERM_MAP)) {
    if (requiredBackendCodes.some((code) => backendSet.has(code))) {
      result[uiId] = true;
    }
  }

  return result;
}

