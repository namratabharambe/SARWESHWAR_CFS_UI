export interface UserSiteAssignmentRequest {
  siteId?: string;
  SiteId?: string;
  role?: string;
  Role?: string;
}

export interface CreateUserRequest {
  userName?: string;
  UserName?: string;
  password?: string;
  Password?: string;
  firstName?: string;
  FirstName?: string;
  lastName?: string;
  LastName?: string;
  email?: string | null;
  Email?: string | null;
  mobileNumber?: string | null;
  MobileNumber?: string | null;
  clientId?: string | null;
  ClientId?: string | null;
  siteId?: string | null;
  SiteId?: string | null;
  role?: string | null;
  Role?: string | null;
  siteRoles?: UserSiteAssignmentRequest[] | null;
  SiteRoles?: UserSiteAssignmentRequest[] | null;
}

export interface UpdateUserRequest {
  firstName?: string;
  FirstName?: string;
  lastName?: string;
  LastName?: string;
  email?: string | null;
  Email?: string | null;
  mobileNumber?: string | null;
  MobileNumber?: string | null;
  siteRoles?: UserSiteAssignmentRequest[] | null;
  SiteRoles?: UserSiteAssignmentRequest[] | null;
}

export interface AssignClientRoleRequest {
  clientId?: string;
  ClientId?: string;
  role?: string;
  Role?: string;
}

export interface AssignSiteRoleRequest {
  siteId?: string;
  SiteId?: string;
  role?: string;
  Role?: string;
}

export interface User {
  id: string;
  userId?: string;
  userName?: string;
  firstName: string;
  lastName: string;
  email: string;
  mobileNumber?: string;
  phoneNumber?: string;
  clientId?: string;
  clientName?: string;
  client?: any;
  siteId?: string;
  siteIds?: string[];
  role?: string;
  roleIds?: string[];
  roles?: string[];
  siteRoles?: { siteId: string; role: string }[];
  status?: 'Active' | 'Inactive';
  active?: boolean;
  isActive?: boolean;
}

/** One item of the paged GET /users response. */
export interface UserListItem {
  id: string;
  userName: string;
  fullName: string;
  firstName: string;
  lastName: string;
  email?: string;
  mobileNumber?: string;
  designation?: string;
  status: string;
  isActive: boolean;
  isSystemAdmin: boolean;
  clientId?: string;
  clientName?: string;
  roleName?: string;
  assignedSites: { siteId: string; siteName: string; role: string }[];
  lastLoginAt?: string | null;
  twoFactorEnabled: boolean;
  createdAt: string;
}

/** Body for POST /users/invite. */
export interface InviteUserRequest {
  userName: string;
  firstName: string;
  lastName: string;
  email: string;
  mobileNumber?: string | null;
  designation?: string | null;
  clientId?: string;
  role?: string;
  siteIds?: string[];
}

export interface UserActivityItem {
  id: number;
  type: string;
  title: string;
  description: string;
  time: string;
}
