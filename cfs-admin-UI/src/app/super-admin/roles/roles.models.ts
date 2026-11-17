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
