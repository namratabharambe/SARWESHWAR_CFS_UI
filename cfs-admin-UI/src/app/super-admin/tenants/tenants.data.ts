import { Tenant, TenantPlan, TenantStatus } from './tenants.models';

// Illustrative mock data only.

export const DATE_RANGES = ['Last 7 Days', 'Last 30 Days', 'Last 90 Days'];
export const STATUSES: TenantStatus[] = ['Active', 'Inactive', 'Suspended', 'Pending'];
export const PLANS: TenantPlan[] = ['Enterprise', 'Pro', 'Standard'];
export const PAGE_SIZES = [8, 10, 25];

export const TREND: Record<string, { total: string; active: string; none: string }> = {
  'Last 7 Days': { total: '+0 this week', active: '+0 this week', none: '0 this week' },
  'Last 30 Days': { total: '+2 this month', active: '+1 this month', none: '0 this month' },
  'Last 90 Days': { total: '+5 this quarter', active: '+4 this quarter', none: '0 this quarter' },
};

const t = (
  n: number, name: string, code: string, domain: string, plan: TenantPlan, sites: number, users: number,
  status: TenantStatus, end: string, icon: Tenant['icon'], hue: Tenant['hue'], contact: string, email: string,
): Tenant => ({
  id: `t${n}`, name, code, domain, plan, sites, users, status,
  subscriptionStart: `${Number(end.slice(0, 4)) - 1}${end.slice(4)}`,
  subscriptionEnd: end,
  contactName: contact, contactEmail: email, contactPhone: `+91 98${String(n).padStart(2, '0')}0 4${String(n).padStart(4, '0')}`,
  icon, hue,
});

export const TENANTS: Tenant[] = [
  t(1, 'Global Logistics Ltd', 'GLB001', 'globallogistics.com', 'Enterprise', 5, 48, 'Active', '2027-04-24', 'domain', 'blue', 'Aarav Mehta', 'contact@globallogistics.com'),
  t(7, 'Summit Logistics', 'SML007', 'summitlogistics.com', 'Enterprise', 6, 56, 'Suspended', '2026-10-14', 'landscape', 'teal', 'Karan Shah', 'contact@summitlogistics.com'),
];
