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
export interface DomainReport {
  /** Route segment under /reports/<domain>/. */
  key: string;
  /** Tab label. */
  tab: string;
  /** False = planned, shown as a disabled "soon" tab. */
  built: boolean;
}

export interface CatalogDomain {
  id: string;
  title: string;
  blurb: string;
  icon: string;
  tone: string;
  /** Catalog tab (All Reports / Operations / ...) this domain appears under. */
  tab: string;
  reports: DomainReport[];
}

const soon = (tab: string): DomainReport => ({ key: tab.toLowerCase().replace(/[^a-z0-9]+/g, '-'), tab, built: false });

export const CATALOG_DOMAINS: CatalogDomain[] = [
  {
    id: 'yard', title: 'Yard Operations', blurb: 'Gate-In & Gate-Out, operations, movements', icon: 'grid_view', tone: 'blue', tab: 'Operations',
    reports: [
      { key: 'executive', tab: 'Executive KPI Dashboard', built: true },
      { key: 'gate-operations', tab: 'Gate Operations', built: true },
      { key: 'yard-utilization', tab: 'Yard Utilization & Block Heatmap', built: true },
      { key: 'movement-trend', tab: 'Container Movement', built: true },
      soon('Yard Slot Allocation Summary'),
    ],
  },
  {
    id: 'equipment', title: 'Equipment & Assets', blurb: 'Maintenance status, fuel, utilization', icon: 'precision_manufacturing', tone: 'green', tab: 'Equipment',
    reports: [{ key: 'task-productivity', tab: 'Task Productivity', built: true }, soon('Equipment Utilization'), soon('Fuel & Maintenance Log')],
  },
  {
    id: 'gate', title: 'Gate & Appointments', blurb: 'Pre-advise, bookings, gate appointments', icon: 'event_available', tone: 'violet', tab: 'Operations',
    reports: [{ key: 'gate-passes', tab: 'Gate Pass Summary', built: true }, soon('Appointment Adherence'), soon('Pre-advise vs Arrival')],
  },
  {
    id: 'containers', title: 'Containers & Inventory', blurb: 'Status, aging, location, yard map', icon: 'inventory_2', tone: 'sky', tab: 'Containers',
    reports: [{ key: 'dwell-aging', tab: 'Dwell Time & Aging', built: true }],
  },
  {
    id: 'customs', title: 'Customs & Compliance', blurb: 'Hold, clearance, custom release', icon: 'gavel', tone: 'red', tab: 'Compliance',
    reports: [{ key: 'customs-cha', tab: 'Customs / CHA Status', built: true }, soon('Customs Release Log')],
  },
  {
    id: 'billing', title: 'Customer & Billing', blurb: 'SLA, storage, demurrage, invoice reports', icon: 'receipt_long', tone: 'green', tab: 'Commercial',
    reports: [soon('Customer SLA Report'), soon('Storage & Demurrage')],
  },
  {
    id: 'exceptions', title: 'Exceptions & Alerts', blurb: 'Security, operational & critical exceptions', icon: 'warning_amber', tone: 'orange', tab: 'Containers',
    reports: [{ key: 'holds', tab: 'Hold & Clearance Aging', built: true }, soon('Critical Exceptions Log')],
  },
  {
    id: 'audit', title: 'System & Audit', blurb: 'User activity logs, security, system configs', icon: 'admin_panel_settings', tone: 'gray', tab: 'Compliance',
    reports: [soon('User Activity Log')],
  },
];

export const builtCount = (d: CatalogDomain): number => d.reports.filter((r) => r.built).length;

// ---- Scheduled reports (screen 7) ----
export interface ScheduledReport {
  id: number;
  name: string;
  /** Inbuilt (a catalog report) or Custom (a Report Builder report). */
  kind: 'Inbuilt' | 'Custom';
  /** Catalog report key (Inbuilt) or saved report id (Custom). */
  report: string;
  frequency: 'Hourly' | 'Daily' | 'Weekly' | 'Monthly';
  /** HH:mm; for Hourly only the minutes count. */
  time: string;
  /** Weekly: 0 = Sunday .. 6; Monthly: day of the month 1..28. */
  day: number;
  format: 'PDF' | 'Excel' | 'CSV';
  recipients: string;
  lastRun: string;
  nextRun: string;
  active: boolean;
}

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


// ---- Dwell & aging (screen 9) ----
export const TOP_AGING = [
  { id: 'MSCU1234567', age: 42, block: 'A5', status: 'On Hold', customer: 'ABC Logistics' },
  { id: 'TRHU9876543', age: 38, block: 'B12', status: 'In Transit', customer: 'Global Port' },
  { id: 'CMAU1122334', age: 35, block: 'C3', status: 'Customs Hold', customer: 'Oceanic Ltd' },
  { id: 'CMAU1122335', age: 31, block: 'D2', status: 'To Inspection', customer: 'Transworld' },
  { id: 'MSCU1234568', age: 28, block: 'F9', status: 'Available', customer: 'FastLink' },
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
