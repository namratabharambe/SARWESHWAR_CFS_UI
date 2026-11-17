export interface Role {
  id: string;
  name: string;
  /** Label shown in the UI; custom roles keep what the admin typed. */
  displayName?: string;
  scope?: string;
  description?: string;
  level?: 'Client' | 'Site';
  // Fields added by the Roles & Permissions API (absent on older backends).
  isSystem?: boolean;
  fullAccess?: boolean;
  userCount?: number;
  /** Enabled permission codes, e.g. "tasks.assign". */
  permissions?: string[];
}

/** One group of GET /api/permissions. */
export interface PermissionGroupDto {
  groupCode: string;
  groupName: string;
  icon?: string | null;
  portal: 'Admin' | 'Site';
  permissions: { code: string; label: string }[];
}

export interface CreateRoleRequest {
  displayName: string;
  description: string;
  scope: string;
  copyPermissionsFromRoleId?: string | number;
}
