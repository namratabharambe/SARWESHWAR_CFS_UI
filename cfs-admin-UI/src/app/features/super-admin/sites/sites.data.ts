import { Region, Site, SiteLocation, SiteStatus, SiteUser } from './sites.models';

// Illustrative mock data only.

export const DATE_RANGES = ['Last 7 Days', 'Last 30 Days', 'Last 90 Days'];
export const STATUSES: SiteStatus[] = ['Active', 'Inactive', 'Maintenance'];
export const REGIONS: Region[] = ['West', 'South', 'North', 'East'];
export const COUNTRIES = ['India'];
export const SITE_TYPES = ['Main Container Terminal', 'Container Terminal', 'Inland Depot', 'Container Yard', 'Container Freight Station'];
export const TIME_ZONES = ['Asia/Kolkata (IST, UTC+05:30)', 'Asia/Dubai (GST, UTC+04:00)', 'UTC'];
export const LOCATION_TYPES = ['Yard Block', 'Gate', 'Warehouse', 'Reefer Area', 'Admin Office'];
export const PAGE_SIZES = [10, 25, 50];

export const TREND: Record<string, { total: string; active: string; none: string; locations: string }> = {
  'Last 7 Days': { total: '+0 this week', active: '+0 this week', none: '0 this week', locations: '+0 this week' },
  'Last 30 Days': { total: '+1 this month', active: '+1 this month', none: '0 this month', locations: '+2 this month' },
  'Last 90 Days': { total: '+3 this quarter', active: '+3 this quarter', none: '0 this quarter', locations: '+6 this quarter' },
};

/** Users that can be assigned to a site from the drawer. */
export const USER_POOL: SiteUser[] = [
  { id: 'u1', name: 'Rahul Sharma', email: 'rahul.sharma@prosper.com', role: 'Site Admin', status: 'Active' },
  { id: 'u2', name: 'Priya Mehta', email: 'priya.mehta@prosper.com', role: 'Gate Operator', status: 'Active' },
  { id: 'u3', name: 'Amit Kumar', email: 'amit.kumar@prosper.com', role: 'Yard Operator', status: 'Active' },
  { id: 'u4', name: 'Sarah Khan', email: 'sarah.khan@prosper.com', role: 'Tenant Admin', status: 'Active' },
];
const users = (...ids: string[]): SiteUser[] => USER_POOL.filter((u) => ids.includes(u.id));

const locs = (prefix: string, rows: [string, string, SiteLocation['status']?][]): SiteLocation[] =>
  rows.map(([name, type, status], i) => ({ id: `${prefix}-${i + 1}`, name, type, status: status ?? 'Active', code: `${prefix}-${String(i + 1).padStart(2, '0')}` }));

const base = {
  country: 'India',
  timeZone: TIME_ZONES[0],
  config: { dateFormat: 'DD MMM YYYY', defaultCapacity: 5000, gateOperation: true, notifications: true },
};

export const SITES: Site[] = [
  {
    ...base, id: 's1', tenant: 'Global Logistics Ltd', name: 'Nhava Sheva Terminal', code: 'NST001', type: 'Main Container Terminal',
    address: 'Nhava Sheva Port, Near JNPT, Navi Mumbai, Maharashtra - 400707', city: 'Nhava Sheva', state: 'Maharashtra',
    location: 'Nhava Sheva (Mumbai)', region: 'West', status: 'Active', contactEmail: 'nst@prosper.com', contactPhone: '+91 22 1234 5678',
    operatingHours: '24 x 7', metrics: { areas: 5, yardBlocks: 12, gates: 4, equipment: 18 }, icon: 'account_balance', hue: 'blue',
    locations: locs('NST', [['North Yard Block', 'Yard Block'], ['Main Gate', 'Gate'], ['CFS Warehouse A', 'Warehouse'], ['Reefer Zone', 'Reefer Area']]),
    users: users('u1', 'u2'),
  },
  {
    ...base, id: 's6', tenant: 'Summit Logistics', name: 'Surat Container Yard', code: 'SCY006', type: 'Container Yard',
    address: 'Hazira Industrial Area, Surat, Gujarat - 394270', city: 'Surat', state: 'Gujarat',
    location: 'Surat (Gujarat)', region: 'West', status: 'Inactive', contactEmail: 'scy@prosper.com', contactPhone: '+91 261 261 7000',
    operatingHours: '08:00 – 20:00', metrics: { areas: 2, yardBlocks: 4, gates: 2, equipment: 6 },
    config: { ...base.config, gateOperation: false, notifications: false }, icon: 'warehouse', hue: 'green',
    locations: locs('SCY', [['Yard Block 1', 'Yard Block', 'Inactive'], ['Gate 1', 'Gate', 'Inactive']]),
    users: users('u4'),
  },
];
