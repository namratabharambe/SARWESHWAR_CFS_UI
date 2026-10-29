import { ActivityItem, ChartRange, DateRange, Kpi, MonthPoint, SiteStatusSlice } from './dashboard.models';

// Illustrative mock data only.

export const DATE_RANGES: DateRange[] = ['Last 7 Days', 'Last 30 Days', 'Last 90 Days'];
export const CHART_RANGES: ChartRange[] = ['Last 12 Months', 'Last 6 Months'];

const TREND: Record<DateRange, { tenants: string; sites: string; users: string }> = {
  'Last 7 Days': { tenants: '+0 this week', sites: '+1 this week', users: '+3%' },
  'Last 30 Days': { tenants: '+2 this month', sites: '+5 this month', users: '+12%' },
  'Last 90 Days': { tenants: '+5 this quarter', sites: '+11 this quarter', users: '+27%' },
};

export const buildKpis = (range: DateRange): Kpi[] => [
  { id: 'tenants', label: 'Tenants', value: '12', sub: TREND[range].tenants, subTone: 'green', icon: 'apartment', tone: 'blue' },
  { id: 'sites', label: 'Sites', value: '38', sub: TREND[range].sites, subTone: 'green', icon: 'location_on', tone: 'green' },
  { id: 'users', label: 'Active Users', value: '1,428', sub: TREND[range].users, subTone: 'green', icon: 'group', tone: 'blue' },
  { id: 'sub', label: 'Subscription', value: '$245,000', unit: '/ year', sub: 'Active', subTone: 'green', icon: 'workspace_premium', tone: 'gold' },
];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const toPoints = (values: number[]): MonthPoint[] => values.map((value, i) => ({ month: MONTHS[i], value }));

export const TENANT_GROWTH = toPoints([2, 3, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
export const ACTIVE_USERS = toPoints([820, 880, 940, 1010, 1060, 1120, 1180, 1240, 1300, 1350, 1390, 1428]);

export const SITES_BY_STATUS: SiteStatusSlice[] = [
  { label: 'Active', count: 24, color: '#059669' },
  { label: 'Maintenance', count: 8, color: '#f59e0b' },
  { label: 'Inactive', count: 4, color: '#0d477e' },
  { label: 'Suspended', count: 2, color: '#ef4444' },
];


export const RECENT_ACTIVITY: ActivityItem[] = [
  { icon: 'apartment', title: 'New tenant registered', detail: 'ABC Logistics Ltd. has been added to the platform.', time: '10 mins ago' },
  { icon: 'login', title: 'User login', detail: 'jane.smith@prosper.com logged in successfully.', time: '42 mins ago' },
];
