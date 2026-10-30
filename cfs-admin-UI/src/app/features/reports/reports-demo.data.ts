/**
 * Placeholder values for report fields that have no API yet (PN120 Reports, KPIs & Analytics Suite).
 * Every widget that shows one of these carries a "Demo" tag. Replace with real data as the APIs arrive.
 */
import { dayLabel } from './reports-data.service';

const DAY_MS = 86_400_000;

/** Deterministic wave so the demo charts look the same on every load. */
export const wave = (n: number, base: number, amp: number, seed = 1): number[] =>
  Array.from({ length: n }, (_, i) => Math.max(0, Math.round(base + amp * (0.6 * Math.sin(i * 0.9 + seed) + 0.4 * Math.cos(i * 1.7 + seed * 2)))));

/** Labels for the last `n` days ending today. */
export const lastDays = (n: number): string[] => Array.from({ length: n }, (_, i) => dayLabel(Date.now() - (n - 1 - i) * DAY_MS));

export const C = {
  blue: '#29a3e8',
  green: '#16aa69',
  amber: '#f5b324',
  orange: '#f07a2a',
  red: '#e04848',
  violet: '#7c4dd8',
  gray: '#94a3b8',
  navy: '#1d78d8',
};

export const pillFor = (s: string): string =>
  /critical|on hold|customs hold|held|rejected|full/i.test(s) ? 'red' : /delayed|warning|inspection|busy|pending|under/i.test(s) ? 'amber' : /available|on track|active|approved|cleared/i.test(s) ? 'green' : /transit/i.test(s) ? 'blue' : 'gray';

// ---- Report catalog (screen 2) ----
export interface CatalogDomain {
  id: string;
  title: string;
  blurb: string;
  icon: string;
  tone: string;
  count: number;
  tab: string;
}

export const CATALOG_DOMAINS: CatalogDomain[] = [
  { id: 'yard', title: 'Yard Operations', blurb: 'Gate-In & Gate-Out, operations, movements', icon: 'grid_view', tone: 'blue', count: 12, tab: 'Operations' },
  { id: 'equipment', title: 'Equipment & Assets', blurb: 'Maintenance status, fuel, utilization', icon: 'precision_manufacturing', tone: 'green', count: 8, tab: 'Equipment' },
  { id: 'gate', title: 'Gate & Appointments', blurb: 'Pre-advise, bookings, gate appointments', icon: 'event_available', tone: 'violet', count: 10, tab: 'Operations' },
  { id: 'containers', title: 'Containers & Inventory', blurb: 'Status, aging, location, yard map', icon: 'inventory_2', tone: 'sky', count: 15, tab: 'Containers' },
  { id: 'customs', title: 'Customs & Compliance', blurb: 'Hold, clearance, custom release', icon: 'gavel', tone: 'red', count: 6, tab: 'Compliance' },
  { id: 'billing', title: 'Customer & Billing', blurb: 'SLA, storage, demurrage, invoice reports', icon: 'receipt_long', tone: 'green', count: 8, tab: 'Commercial' },
  { id: 'exceptions', title: 'Exceptions & Alerts', blurb: 'Security, operational & critical exceptions', icon: 'warning_amber', tone: 'orange', count: 8, tab: 'Containers' },
  { id: 'audit', title: 'System & Audit', blurb: 'User activity logs, security, system configs', icon: 'admin_panel_settings', tone: 'gray', count: 5, tab: 'Compliance' },
];

export interface CatalogReport {
  domain: string;
  name: string;
  /** Route under /reports; reports without one are not built yet. */
  route?: string;
}

export const CATALOG_REPORTS: CatalogReport[] = [
  { domain: 'yard', name: 'Executive KPI Dashboard', route: 'executive' },
  { domain: 'yard', name: 'Gate Operations Report', route: 'gate-operations' },
  { domain: 'yard', name: 'Yard Utilization & Block Heatmap', route: 'yard-utilization' },
  { domain: 'yard', name: 'Container Movement & Inventory Trend', route: 'movement-trend' },
  { domain: 'yard', name: 'Yard Slot Allocation Summary' },
  { domain: 'equipment', name: 'Task Productivity / Rehandle / Cascading Moves', route: 'task-productivity' },
  { domain: 'equipment', name: 'Equipment Utilization' },
  { domain: 'equipment', name: 'Fuel & Maintenance Log' },
  { domain: 'gate', name: 'Gate Throughput & Turnaround', route: 'gate-throughput' },
  { domain: 'gate', name: 'Appointment Adherence' },
  { domain: 'gate', name: 'Pre-advise vs Arrival' },
  { domain: 'containers', name: 'Dwell Time & Aging Analysis', route: 'dwell-aging' },
  { domain: 'containers', name: 'Container Status Summary' },
  { domain: 'containers', name: 'Long-Stay Containers' },
  { domain: 'customs', name: 'Customs / CHA Status Report', route: 'customs-cha' },
  { domain: 'customs', name: 'Customs Release Log' },
  { domain: 'billing', name: 'Customer SLA Report' },
  { domain: 'billing', name: 'Storage & Demurrage' },
  { domain: 'exceptions', name: 'Hold and Clearance Aging Report', route: 'holds' },
  { domain: 'exceptions', name: 'Critical Exceptions Log' },
  { domain: 'audit', name: 'User Activity Log' },
  { domain: 'audit', name: 'Scheduled Reports', route: 'scheduled' },
  { domain: 'audit', name: 'Advanced Report Builder', route: 'builder' },
];

// ---- Scheduled reports (screen 7) ----
export interface ScheduledReport {
  id: number;
  name: string;
  frequency: 'Hourly' | 'Daily' | 'Weekly' | 'Monthly';
  recipients: string;
  lastRun: string;
  nextRun: string;
  active: boolean;
}

const SCHEDULE_SEED: [string, ScheduledReport['frequency'], string][] = [
  ['Daily Yard Summary', 'Daily', 'ops@prosper.com'],
  ['Gate Turnaround Report', 'Daily', 'management@prosper.com'],
  ['Gate Turnaround Report', 'Weekly', 'maintenance@prosper.com'],
  ['Equipment Utilization', 'Weekly', 'maintenance@prosper.com'],
  ['Customer SLA Report', 'Weekly', 'customerservice@prosper.com'],
  ['Customs Clearance Status', 'Daily', 'compliance@prosper.com'],
  ['Billing & Demurrage', 'Monthly', 'finance@prosper.com'],
  ['Dwell Time & Aging', 'Weekly', 'yard@prosper.com'],
];
const RUN_TIMES = ['06:00', '00:00', '08:00', '07:00'];
const fmtRun = (offsetDays: number, time: string): string => {
  const d = new Date(Date.now() + offsetDays * DAY_MS);
  return `${String(d.getDate()).padStart(2, '0')} ${d.toLocaleString('en-GB', { month: 'short' })} ${d.getFullYear()}, ${time}`;
};

export const DEMO_SCHEDULES: ScheduledReport[] = Array.from({ length: 24 }, (_, i) => {
  const [name, frequency, recipients] = SCHEDULE_SEED[i % SCHEDULE_SEED.length];
  const step = frequency === 'Hourly' ? 0 : frequency === 'Daily' ? 1 : frequency === 'Weekly' ? 7 : 30;
  const time = RUN_TIMES[i % RUN_TIMES.length];
  return { id: i + 1, name: i < SCHEDULE_SEED.length ? name : `${name} #${Math.floor(i / SCHEDULE_SEED.length) + 1}`, frequency, recipients, lastRun: fmtRun(-step, time), nextRun: fmtRun(step, time), active: i % 7 !== 6 };
});

// ---- Report builder (screens 3-6) ----
export const BUILDER_COLUMNS: { group: string; items: string[] }[] = [
  { group: 'Container', items: ['Container No.', 'In-Gate Time', 'Out-Gate Time', 'In-Gate Yard Status', 'Move Count', 'Dwell Days', 'Carrier', 'Gross Weight'] },
  { group: 'Equipment', items: ['Equipment ID', 'Type', 'Capacity', 'Speed', 'Fuel Level (L)', 'Engine Hours'] },
  { group: 'Performance', items: ['Efficiency (%)', 'Status', 'Fault Codes'] },
  { group: 'Operator', items: ['Operator Name', 'Shift', 'Logged-in Time'] },
];

const SAMPLE: Record<string, string[]> = {
  'Container No.': ['MSCU1234567', 'TRHU9876543', 'CMAU1122334', 'GESU1234567', 'OOCL1122334'],
  'In-Gate Time': ['24 Apr 06:12', '24 Apr 07:40', '24 Apr 09:05', '25 Apr 10:24', '25 Apr 11:48'],
  'Out-Gate Time': ['26 Apr 14:30', '—', '27 Apr 08:15', '—', '28 Apr 16:02'],
  'In-Gate Yard Status': ['Available', 'In Transit', 'On Hold', 'Available', 'To Inspection'],
  'Move Count': ['3', '2', '5', '1', '4'],
  'Dwell Days': ['2.4', '4.1', '12', '1.2', '7.5'],
  Carrier: ['Maersk', 'Hapag-Lloyd', 'CMA CGM', 'Evergreen', 'OOCL'],
  'Gross Weight': ['24,300 kg', '18,900 kg', '27,450 kg', '12,100 kg', '22,780 kg'],
  'Equipment ID': ['RS-01', 'RS-02', 'RS-03', 'RTG-03', 'ST-01'],
  Type: ['Reach Stacker', 'Reach Stacker', 'Reach Stacker', 'RTG Crane', 'Stacker'],
  Capacity: ['45 t', '45 t', '40 t', '40 t', '35 t'],
  Speed: ['22 km/h', '20 km/h', '24 km/h', '9 km/h', '18 km/h'],
  'Fuel Level (L)': ['182', '96', '140', '210', '64'],
  'Engine Hours': ['4,120', '3,860', '5,210', '6,740', '2,950'],
  'Efficiency (%)': ['92', '78', '88', '95', '71'],
  Status: ['Active', 'Idle', 'Active', 'Active', 'Maintenance'],
  'Fault Codes': ['—', 'P0217', '—', '—', 'E1042'],
  'Operator Name': ['R. Sharma', 'A. Khan', 'M. Singh', 'S. Patel', 'J. Doe'],
  Shift: ['Morning', 'Morning', 'Evening', 'Night', 'Mid-Day'],
  'Logged-in Time': ['06:00', '06:10', '14:00', '22:00', '10:00'],
};

export const sampleRows = (cols: string[]): string[][] => Array.from({ length: 5 }, (_, r) => cols.map((c) => SAMPLE[c]?.[r] ?? '—'));

// ---- Yard heatmap (screen 8) ----
export type SlotState = 'Reserved' | 'Occupied' | 'Busy' | 'Available' | 'Blocked';
export const SLOT_COLORS: Record<SlotState, string> = { Reserved: '#7c4dd8', Occupied: '#e04848', Busy: '#f5b324', Available: '#16aa69', Blocked: '#9aa5b5' };
export const YARD_BLOCKS = ['A', 'B', 'C', 'D', 'E', 'F'];
/** Occupancy falls from left (bay 1) to right in the lower blocks, matching the board's gradient. */
export const HEATMAP: SlotState[][] = YARD_BLOCKS.map((_, r) =>
  Array.from({ length: 12 }, (_, c) => {
    const heat = (c + 1) / 12 + (r === 2 ? 0.12 : r > 2 ? -0.1 * (r - 2) : 0.04);
    if ((r === 0 && c === 11) || (r === 2 && c === 1) || (r === 4 && c === 11)) return 'Blocked';
    if (c === 3 && r === 1) return 'Reserved';
    return heat > 0.72 ? 'Occupied' : heat > 0.45 ? 'Busy' : 'Available';
  }),
);
export const BLOCK_UTILIZATION = [
  { block: 'A', label: '85% (busy)', pct: 85 },
  { block: 'B', label: '72%', pct: 72 },
  { block: 'C', label: '94% (full)', pct: 94 },
  { block: 'D', label: '45%', pct: 45 },
  { block: 'E', label: '30%', pct: 30 },
  { block: 'F', label: '58%', pct: 58 },
];

// ---- Dwell & aging (screen 9) ----
export const AGING_BUCKETS = { labels: ['0-3 Days', '4-7 Days', '8-14 Days', '15-30 Days', '31-45 Days', '45+ Days'], data: [450, 300, 200, 120, 50, 20], colors: [C.navy, C.green, C.green, C.red, C.red, C.red] };
export const TOP_AGING = [
  { id: 'MSCU1234567', age: 42, block: 'A5', status: 'On Hold', customer: 'ABC Logistics' },
  { id: 'TRHU9876543', age: 38, block: 'B12', status: 'In Transit', customer: 'Global Port' },
  { id: 'CMAU1122334', age: 35, block: 'C3', status: 'Customs Hold', customer: 'Oceanic Ltd' },
  { id: 'CMAU1122335', age: 31, block: 'D2', status: 'To Inspection', customer: 'Transworld' },
  { id: 'MSCU1234568', age: 28, block: 'F9', status: 'Available', customer: 'FastLink' },
];

// ---- Gate throughput (screen 10) ----
export const GATE_LANES = [
  { lane: 'Gate 1 Inbound', total: 145, turn: 28, sla: 98 },
  { lane: 'Gate 2 Inbound', total: 141, turn: 36, sla: 94 },
  { lane: 'Gate 3 Outbound', total: 120, turn: 30, sla: 96 },
  { lane: 'Gate 4 Outbound', total: 120, turn: 34, sla: 93 },
  { lane: 'Gate 5 Express', total: 100, turn: 18, sla: 99 },
];

// ---- Task productivity (screen 11) ----
export const TASK_TYPES = [
  { label: 'Yard Moves', value: 456, color: C.navy },
  { label: 'Gate In', value: 400, color: C.green },
  { label: 'Gate Out', value: 257, color: C.blue },
  { label: 'Cascading', value: 171, color: C.amber },
  { label: 'Rehandles', value: 144, color: C.red },
];
export const OPERATORS = [
  { eq: 'RS-01', name: 'R. Sharma', total: 286, rehandle: 0.6, cascade: 8, prod: 45.2 },
  { eq: 'RS-02', name: 'A. Khan', total: 245, rehandle: 0.9, cascade: 15, prod: 38.6 },
  { eq: 'RS-03', name: 'M. Singh', total: 198, rehandle: 0.5, cascade: 7, prod: 42.1 },
  { eq: 'RS-04', name: 'S. Patel', total: 182, rehandle: 1.1, cascade: 18, prod: 35.4 },
  { eq: 'RS-05', name: 'J. Doe', total: 110, rehandle: 1.2, cascade: 22, prod: 30.2 },
];

// ---- Customs / CHA (screen 12) ----
export const CLEARANCE_TAT = { labels: ['0-12 Hrs', '12-24 Hrs', '24-48 Hrs', '48+ Hrs'], data: [320, 120, 64, 32], colors: [C.navy, C.green, C.amber, C.red] };
export const DOC_SUBMISSION = [
  { label: 'Approved', value: 46, color: C.blue },
  { label: 'Submitted', value: 28, color: C.green },
  { label: 'Pending', value: 16, color: C.amber },
  { label: 'Rejected', value: 10, color: C.red },
];
export const CHA_ROWS = [
  { name: 'ABC Customs', total: 145, held: 50, cleared: 85, under: 10, alerts: 2 },
  { name: 'Global Clearing', total: 141, held: 42, cleared: 84, under: 15, alerts: 0 },
  { name: 'Swift Logistics', total: 120, held: 35, cleared: 75, under: 10, alerts: 1 },
  { name: 'Transworld CHA', total: 120, held: 28, cleared: 82, under: 10, alerts: 0 },
  { name: 'Fast Forward', total: 100, held: 12, cleared: 78, under: 10, alerts: 1 },
];

// ---- Holds (screen 13) ----
export const HOLD_TYPES = [
  { label: 'Customs Hold', value: 34, color: C.navy },
  { label: 'Operational Hold', value: 19, color: C.green },
  { label: 'Finance Hold', value: 11, color: C.orange },
  { label: 'Inspection Hold', value: 8, color: C.violet },
  { label: 'Other', value: 4, color: C.gray },
];
export const HOLD_ROWS = [
  { no: 'TGHU1234453', type: 'Customs', days: 12, sla: 'Critical', block: 'A5' },
  { no: 'MSCU9876543', type: 'Operational', days: 8, sla: 'Delayed', block: 'B12' },
  { no: 'OOCL1122334', type: 'Finance', days: 5, sla: 'On Track', block: 'C3' },
  { no: 'CMAU5566778', type: 'Inspection', days: 4, sla: 'Warning', block: 'D2' },
  { no: 'HJIN4455667', type: 'Other', days: 2, sla: 'On Track', block: 'F9' },
];

// ---- Container movement & inventory (screen 14 / executive) ----
export const INVENTORY_STATUS = [
  { label: 'Import', value: 285, color: C.navy },
  { label: 'Export', value: 214, color: C.green },
  { label: 'Empty', value: 161, color: C.blue },
  { label: 'Transhipment', value: 205, color: C.amber },
  { label: 'On Hold', value: 27, color: C.red },
];
