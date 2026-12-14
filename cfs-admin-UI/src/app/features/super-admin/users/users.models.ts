export type UserRole = 'Super Admin' | 'Tenant Admin' | 'Site Admin' | 'Gate Operator' | 'Yard Operator' | 'Viewer';
export type UserStatus = 'Active' | 'Inactive' | 'Locked' | 'Invited';
export type PermLevel = 'Manage' | 'Edit' | 'Create' | 'View' | 'None';

export interface UserEvent {
  when: string;
  text: string;
  actor?: string;
}

export interface User {
  id: string;
  name: string;
  firstName?: string;
  lastName?: string;
  /** Sign-in name */
  username?: string;
  email: string;
  phone: string;
  role: UserRole;
  /** 'Platform' for Super Admins */
  tenant: string;
  /** ['All Sites'] for Super Admins */
  sites: string[];
  status: UserStatus;
  /** Display string, null when the user has never signed in */
  lastLogin: string | null;
  /** ISO date (yyyy-MM-dd) */
  createdOn: string;
  twoFactor: boolean;
  invitationExpiry?: string;
  /** Newest first */
  events: UserEvent[];
}

/** Fields collected by the invite / edit form. */
export interface UserDraft {
  name: string;
  firstName: string;
  lastName: string;
  username: string;
  email: string;
  phone: string;
  role: UserRole;
  tenant: string;
  site: string;
  invitationExpiry: string;
  mode?: 'invite' | 'create';
  /** Live create only: the temporary password the existing API requires */
  password?: string;
  confirmPassword?: string;
}

export type DrawerTab = 'overview' | 'permissions' | 'sites' | 'activity';
