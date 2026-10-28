export type RoleType = 'System' | 'Custom';

/** permission id -> enabled */
export type PermMap = Record<string, boolean>;

export interface Role {
  id: string;
  name: string;
  description: string;
  type: RoleType;
  users: number;
  perms: PermMap;
}

export interface Permission {
  id: string;
  label: string;
}

export interface PermGroup {
  name: string;
  perms: Permission[];
}
