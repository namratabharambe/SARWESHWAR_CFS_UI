import { SITES } from '../sites/sites.data';
import { PermLevel, User, UserRole, UserStatus } from './users.models';

// Illustrative mock data only. Generated deterministically so counts are stable.

export const ROLES: UserRole[] = ['Super Admin', 'Tenant Admin', 'Site Admin', 'Gate Operator', 'Yard Operator', 'Viewer'];
export const STATUSES: UserStatus[] = ['Active', 'Inactive', 'Locked', 'Invited'];
export const PAGE_SIZES = [8, 10, 25, 50];
export const EXPIRIES = ['24 hours', '3 days', '7 days'];

export const TENANT_SITES: Record<string, string[]> = {
  'Global Logistics Ltd': ['Nhava Sheva Terminal'],
  'Summit Logistics': ['Surat Container Yard'],
};
export const TENANT_NAMES = Object.keys(TENANT_SITES);
export const ALL_SITES = SITES.map((s) => s.name);

/** Which scope a role needs: Super Admin none, Tenant Admin tenant only, others tenant + site. */
export const ROLE_SCOPE: Record<UserRole, { tenant: boolean; site: boolean }> = {
  'Super Admin': { tenant: false, site: false },
  'Tenant Admin': { tenant: true, site: false },
  'Site Admin': { tenant: true, site: true },
  'Gate Operator': { tenant: true, site: true },
  'Yard Operator': { tenant: true, site: true },
  Viewer: { tenant: true, site: true },
};

export const PERM_GROUPS = ['Dashboard', 'Tenant Management', 'Site Administration', 'User Management', 'Reports'];
export const ROLE_PERMS: Record<UserRole, PermLevel[]> = {
  'Super Admin': ['Manage', 'Manage', 'Manage', 'Manage', 'Manage'],
  'Tenant Admin': ['View', 'Edit', 'Manage', 'Manage', 'View'],
  'Site Admin': ['View', 'None', 'Edit', 'Edit', 'View'],
  'Gate Operator': ['View', 'None', 'View', 'None', 'Create'],
  'Yard Operator': ['View', 'None', 'View', 'None', 'View'],
  Viewer: ['View', 'None', 'View', 'None', 'View'],
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const fmtDate = (iso: string): string => {
  const [y, m, d] = iso.split('-').map(Number);
  return `${String(d).padStart(2, '0')} ${MONTHS[m - 1]} ${y}`;
};

/** Two illustrative users: an active Super Admin and a locked Site Admin. */
export const USERS: User[] = [
  {
    id: 'u1', name: 'Super Admin', email: 'superadmin@prosper', phone: '+91 98765 43210', role: 'Super Admin', tenant: 'Platform',
    sites: ['All Sites'], status: 'Active', lastLogin: 'Today, 09:42', createdOn: '2025-01-12', twoFactor: true,
    events: [
      { when: 'Today, 09:42', text: 'Signed in successfully', actor: 'System' },
      { when: '02 Jun 2026', text: 'Role updated to Super Admin', actor: 'System' },
      { when: fmtDate('2025-01-12'), text: 'User created', actor: 'System' },
    ],
  },
  {
    id: 'u2', name: 'Rahul Sharma', email: 'rahul.sharma@prosper.com', phone: '+91 98100 41001', role: 'Site Admin', tenant: 'Global Logistics Ltd',
    sites: ['Nhava Sheva Terminal'], status: 'Locked', lastLogin: '20 Oct 2026, 11:03', createdOn: '2025-03-04', twoFactor: false,
    events: [
      { when: '21 Oct 2026, 08:15', text: 'Account locked after repeated failed sign-in attempts', actor: 'System' },
      { when: '20 Oct 2026, 11:03', text: 'Signed in successfully', actor: 'System' },
      { when: '12 Mar 2025', text: 'Role updated to Site Admin', actor: 'Super Admin' },
      { when: '05 Mar 2025', text: 'Invitation sent', actor: 'Super Admin' },
      { when: fmtDate('2025-03-04'), text: 'User created', actor: 'Super Admin' },
    ],
  },
];
