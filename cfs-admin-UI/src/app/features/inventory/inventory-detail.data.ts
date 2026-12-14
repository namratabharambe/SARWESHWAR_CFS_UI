/**
 * Placeholder per-container records for the container 360 screens (PN120 Screen Specification, screens 03-09):
 * holds, documents, movement steps, photos, alerts and audit rows have no API yet. Every screen that shows one of
 * these carries a "Demo" tag. Values derive from the real container item where a field exists (slot, line, customer).
 */
import { ContainerInventoryItem } from 'shared/types/inventory/inventory.interface';
import { fmtDateTime, hasHold, isGateOut, locationCode } from 'shared/types/inventory/inventory-view';
import { parseAnyDate } from 'shared/utility/date-filter.util';

export const HOLD_TYPES = ['Customs Hold', 'Damage Hold', 'Finance Hold', 'Operational Hold', 'Inspection Hold'] as const;
export const DOC_TYPES = ['BOE', 'Gate Pass', 'Invoice', 'Checklist', 'Release Order'] as const;

export interface Hold {
  /** Server id (holds from the inventory API); needed to release them there. */
  id?: string;
  ref: string;
  type: string;
  reason: string;
  remarks?: string;
  createdBy: string;
  createdOn: string;
  status: 'Active' | 'Released';
  releasedOn?: string;
  /** What is in the container (customs holds). */
  material?: string;
  releasedBy?: string;
  /** Optional note given on release. */
  releaseNote?: string;
}

export interface DocItem {
  id: string;
  type: string;
  file: string;
  date: string;
  /** Object URL for a document uploaded in this session; demo documents have none. */
  url?: string;
  /** Stored by the inventory API: fetched on demand (needs the auth header) instead of opened from `url`. */
  remote?: boolean;
}

const HOLD_USERS = ['Amit Sharma', 'Ravi Kumar', 'Priya Nair'];

export function seedHolds(c: ContainerInventoryItem): Hold[] {
  if (c.containerNo === 'GESU1234567') {
    return [
      { ref: 'HOLD20240423001', type: 'Customs Hold', reason: 'Pending customs clearance', createdBy: 'Amit Sharma', createdOn: '23 Apr 2024 11:20', status: 'Active' },
      { ref: 'HOLD20240421012', type: 'Damage Hold', reason: 'Side wall damaged', createdBy: 'Ravi Kumar', createdOn: '21 Apr 2024 16:05', status: 'Active' },
    ];
  }
  if (!hasHold(c)) return [];
  const damage = /damage/i.test(c.holds);
  return [
    {
      ref: `HOLD${(c.arrivalDate ?? '2024').slice(0, 4)}${String(c.containerNo.slice(-6)).padStart(9, '0')}`,
      type: damage ? 'Damage Hold' : 'Customs Hold',
      reason: damage ? (c.warningText ?? 'Structural damage reported') : 'Pending customs clearance',
      createdBy: HOLD_USERS[c.containerNo.length % HOLD_USERS.length],
      createdOn: fmtDateTime(c.arrivalDate),
      status: 'Active',
    },
  ];
}

export function seedDocs(c: ContainerInventoryItem): DocItem[] {
  const boe = (c.blNumber ?? 'BOE9876543').replace(/\s+/g, '');
  const day = (back: number) => {
    const d = parseAnyDate(c.arrivalDate) ?? new Date();
    const t = new Date(d.getTime() - back * 86_400_000);
    return fmtDateTime(t.toISOString()).slice(0, 11);
  };
  const rows: DocItem[] = [
    { id: 'd1', type: 'BOE', file: `${boe}.pdf`, date: day(0) },
    { id: 'd2', type: 'Gate Pass', file: 'GatePass_1234.pdf', date: day(0) },
    { id: 'd3', type: 'Invoice', file: 'INV_2024_5678.pdf', date: day(1) },
    { id: 'd4', type: 'Checklist', file: 'Inspection_Checklist.pdf', date: day(1) },
    { id: 'd5', type: 'Release Order', file: 'ReleaseOrder.pdf', date: day(2) },
  ];
  // The Missing Document Alert (screen 10) needs at least one container without its BOE.
  return /7$|9$/.test(c.containerNo) && c.containerNo !== 'GESU1234567' ? rows.slice(1) : rows;
}

export interface Profile {
  iso: string;
  tare: number;
  maxGross: number;
  payload: number;
  manufactured: string;
  zone: string;
  temperature: string;
  power: string;
  boe: string;
  lane: string;
}

export function profileOf(c: ContainerInventoryItem): Profile {
  const reefer = /reefer/i.test(c.sizeType);
  const is20 = /^\s*20/.test(c.sizeType);
  const tare = is20 ? 2300 : 3700;
  const maxGross = is20 ? 30480 : 32500;
  return {
    iso: reefer ? (is20 ? '22R1' : '45R1') : is20 ? '22G1' : '45G1',
    tare,
    maxGross,
    payload: maxGross - tare,
    manufactured: 'Jan 2020',
    zone: c.cargoType === 'Export' ? 'Export Yard' : c.cargoType === 'Empty' ? 'Empty Depot' : 'Import Yard',
    temperature: reefer ? '-18 °C' : '-',
    power: reefer ? 'Yes' : 'No',
    boe: c.blNumber ?? '—',
    lane: [c.block, c.row, c.bay].filter(Boolean).join(' / '),
  };
}

export interface MoveStep {
  seq: string;
  title: string;
  at: string;
  tone: 'green' | 'blue' | 'red' | 'amber' | 'gray';
  badge?: string;
  line1: string;
  line2: string;
  location: string;
  operator: string;
  details: [string, string][];
  /** Tracker state: true once the stage has happened (shown green), false while it is still to come (gray). */
  done?: boolean;
  /** The gate does not record this stage yet, so what is shown for it is a placeholder. */
  demo?: boolean;
}

/** Gate In to Gate Out, with an inline hold and release when the container carries one (Screen 04). */
export function movementOf(c: ContainerInventoryItem, holds: Hold[]): MoveStep[] {
  const base = parseAnyDate(c.arrivalDate)?.getTime() ?? Date.now();
  const at = (hours: number) => fmtDateTime(new Date(base + hours * 3_600_000).toISOString());
  const slot = locationCode(c);
  const hold = holds[0];
  const steps: MoveStep[] = [
    { seq: '1', title: 'Gate In [Completed]', at: at(0), tone: 'green', badge: '99%', line1: `Terminal Gate → Block ${slot}`, line2: 'Verified by Gate System | OCR', location: `Terminal Gate → Block ${slot}`, operator: 'OCR Gate System (99%)',
      details: [['Task', 'Inward check & seal verification done'], ['Seal No.', c.sealNo ?? '—'], ['Verification', 'OCR 99% match']] },
    { seq: '2', title: 'In Yard', at: at(1), tone: 'green', badge: 'TOS 100%', line1: `Received & Stacked → Yard Staging`, line2: 'Operator: Shunt Team | Verified Placement', location: `Yard Staging → Slot ${slot}`, operator: 'Rajesh Kumar using RTG-01',
      details: [['Position', `Row ${c.row ?? '—'}, Tier ${c.tier ?? '—'}`], ['Task', 'Stacking'], ['Verification', 'TOS 100%']] },
    { seq: '3', title: 'Block Location', at: at(1.5), tone: 'blue', badge: 'TOS 100%', line1: `Block Slot Assignment: ${slot}`, line2: 'Operator: Shunt Team | Block Confirmation', location: `Block ${slot}`, operator: 'Shunt Team',
      details: [['Zone', c.cargoType === 'Export' ? 'Export Yard' : 'Import Yard'], ['Task', 'Slot assignment'], ['Verification', 'Block confirmation']] },
  ];
  if (hold) {
    steps.push({ seq: 'H', title: `${hold.type} & Release Action`, at: at(3), tone: 'red', badge: hold.status === 'Active' ? 'Active' : 'Active / Released', line1: `${hold.ref} → Applied${hold.status === 'Released' ? ' & Released' : ''}`, line2: `Reason: ${hold.reason} | Verified by Customs Dept.`, location: `Block ${slot} (Hold Applied)`, operator: hold.createdBy,
      details: [['Hold Ref', hold.ref], ['Reason', hold.reason], ['Created On', hold.createdOn], ['Release', hold.status === 'Released' ? (hold.releasedOn ?? 'Released') : 'Pending'], ['Inspection', 'Scheduled']] });
  }
  steps.push({ seq: String(steps.length + (hold ? 0 : 1)), title: 'Movement History (Movement Done)', at: at(26), tone: 'amber', badge: '100%', line1: `Internal Shift: ${slot} → B-04-12`, line2: 'Operator: RTG-01 Shunter | Shift Completed', location: `${slot} → Block B-04-12`, operator: 'Satish G. via RS-04',
    details: [['Job ID', 'MOV873'], ['Task', 'Yard consolidation'], ['Shift', 'Completed']] });
  const out = isGateOut(c);
  steps.push({ seq: String(steps.length + (hold ? 0 : 1)), title: out ? 'Gate Out [Dispatched]' : 'Gate Out [Pending]', at: out ? fmtDateTime(c.lastUpdated) : 'Awaiting dispatch', tone: out ? 'blue' : 'gray', badge: out ? 'TOS 100%' : undefined, line1: 'Exit Gate → Out of Yard', line2: out ? 'Operator: Gate Exit System | OCR' : 'No active gate-out yet', location: 'Exit Gate → Out of Yard', operator: out ? 'Gate System 03' : '—',
    details: [['Truck', out ? 'MH12-QT-4589' : '—'], ['Gatepass', out ? 'Verified' : 'Not issued']] });
  return steps;
}

export const PHOTO_TABS = [
  { id: 'gate-in', label: 'Gate In', count: 3 },
  { id: 'yard', label: 'Yard', count: 4 },
  { id: 'damage', label: 'Damage', count: 2 },
  { id: 'inspection', label: 'Inspection', count: 1 },
] as const;

export const PHOTO_ANGLES = ['Front View', 'Rear View', 'Left Side', 'Right Side', 'Top View', 'Damage - Dent'] as const;

export const CUSTOMS_ROWS: [string, string][] = [
  ['Customs Status', 'Pending clearance'],
  ['CHA', 'Oceanic CHA'],
  ['Bill of Entry', 'Filed'],
  ['Examination', 'Scheduled 24 Apr, 14:00'],
  ['Duty Payment', 'Pending'],
];

export const ALERT_ROWS = [
  { when: '24 Apr 2024 10:12', level: 'High', text: 'Dwell time approaching free-time limit' },
  { when: '23 Apr 2024 11:20', level: 'Medium', text: 'Customs hold applied' },
  { when: '21 Apr 2024 16:05', level: 'Medium', text: 'Damage reported at gate inspection' },
];

export const AUDIT_ROWS = [
  { when: '23 Apr 2024 09:15', who: 'OCR Gate System', what: 'Gate In recorded (99% confidence)' },
  { when: '23 Apr 2024 10:24', who: 'Rajesh Kumar', what: 'Placed at yard slot via RTG-01' },
  { when: '23 Apr 2024 11:20', who: 'Amit Sharma', what: 'Customs hold created' },
  { when: '24 Apr 2024 14:15', who: 'Satish G.', what: 'Yard move MOV873 completed' },
];
