/**
 * Placeholder values for dashboard fields that have no API yet (PN120 board M06, screen 2).
 * Every widget that shows one of these marks it with a "Demo" tag. Replace with real data when the APIs exist.
 */
export type DemoAlertLevel = 'High' | 'Medium' | 'Info';

export interface DashboardAlertRow {
  level: DemoAlertLevel;
  title: string;
  detail: string;
  /** Epoch ms. */
  at: number;
}

const minsAgo = (m: number) => Date.now() - m * 60_000;

export const DEMO_ACTIVE_ALERTS = 98;

export const DEMO_ALERTS: DashboardAlertRow[] = [
  { level: 'High', title: 'Container GESU1234567 dwell time exceeded', detail: '7 days in yard', at: minsAgo(10) },
  { level: 'Medium', title: 'RTG-03 low fuel level', detail: 'Equipment', at: minsAgo(42) },
  { level: 'Medium', title: 'Truck MH12AB1234 gate in', detail: 'Pending verification', at: minsAgo(60) },
  { level: 'Info', title: 'Planned maintenance for stacker ST-01', detail: 'Scheduled', at: minsAgo(120) },
];

export const DEMO_TASK_SUMMARY = [
  { id: 'appointments', count: 12, label: 'Pending Appointments', tone: 'blue' },
  { id: 'inspections', count: 8, label: 'Pending Inspections', tone: 'green' },
  { id: 'rehandles', count: 5, label: 'Rehandles Required', tone: 'red' },
  { id: 'documents', count: 14, label: 'Documents Pending', tone: 'slate' },
] as const;

/** Average gate processing minutes per direction (no API reports this yet). */
export const DEMO_GATE_AVG_MINS = { in: 18, out: 22 };

export const DEMO_TRANSHIPMENT = 62;
