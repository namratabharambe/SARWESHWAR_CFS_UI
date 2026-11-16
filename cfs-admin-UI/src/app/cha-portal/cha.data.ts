// Mock data for the Customs / CHA portal prototype (Prosper SmartYard 2.0, board PN120).
// ponytail: static samples; swap for the real API behind ChaStore when a backend exists.

export type Tone = 'success' | 'warning' | 'error' | 'info' | 'neutral';

export interface Container {
  no: string;
  size: string;
  type: string;
  iso: string;
  weight: string;
  commodity: string;
  consignee: string;
  cha: string;
  customsStation: string;
  location: string;
  vessel: string;
  voyage: string;
  boe: string;
  igm: string;
  eta: string;
  terminal: string;
  yard: string;
  direction: 'Import' | 'Export';
  status: 'Released' | 'Under Customs Hold' | 'Exam Scheduled' | 'In Yard' | 'Gate In';
  condition: string;
}

const base = {
  size: "20' Dry", type: 'Dry', iso: '22G1', weight: '22,400 Kgs', commodity: 'Auto Parts', consignee: 'ABC Motors Ltd',
  cha: 'Global Logistics Ltd', customsStation: 'JNCH', vessel: 'MAERSK VARNA', voyage: 'V.234N', igm: 'IGM2024001123',
  eta: '22 Apr 2024', terminal: 'Nhava Sheva CFS', direction: 'Import' as const, condition: 'Good Condition',
};

export const CONTAINERS: Container[] = [
  { ...base, no: 'GESU1234567', boe: 'BOE1234567', location: 'Block A, Row 12, Bay 03', yard: 'A-12-03', status: 'Released' },
  { ...base, no: 'MSMU7854321', boe: 'BOE7654321', location: 'Block B, Row 04, Bay 11', yard: 'B-04-11', status: 'Under Customs Hold', commodity: 'Machinery' },
  { ...base, no: 'TCLU9876543', boe: 'BOE9876543', location: 'Block C, Row 02, Bay 07', yard: 'C-02-07', status: 'Exam Scheduled', size: "40' HC", vessel: 'MSC AURORA' },
  { ...base, no: 'CMAU1122334', boe: 'BOE1122334', location: 'Block A, Row 03, Bay 09', yard: 'A-03-09', status: 'Under Customs Hold', commodity: 'Textiles' },
  { ...base, no: 'TCNU5566778', boe: 'BOE5566778', location: 'Block D, Row 08, Bay 01', yard: 'D-08-01', status: 'In Yard', size: "40' Dry" },
  { ...base, no: 'HLXU8899001', boe: 'BOE8899001', location: 'Gate Complex', yard: 'GATE', status: 'Gate In', direction: 'Export', commodity: 'Spices' },
  { ...base, no: 'OOLU4455667', boe: 'BOE4455667', location: 'Block B, Row 10, Bay 05', yard: 'B-10-05', status: 'In Yard', commodity: 'Electronics' },
  { ...base, no: 'MRKU3344556', boe: 'BOE3344556', location: 'Block E, Row 01, Bay 02', yard: 'E-01-02', status: 'Released', direction: 'Export' },
];

export const statusTone = (s: string): Tone =>
  (<Record<string, Tone>>{
    Released: 'success', Active: 'error', Resolved: 'success', Approved: 'success', Pending: 'warning', 'In Progress': 'info',
    Rejected: 'error', Cancelled: 'neutral', Completed: 'success', Scheduled: 'info', Paid: 'success', Unpaid: 'error',
    Uploaded: 'success', 'Not Required': 'neutral', 'Under Customs Hold': 'error', 'Exam Scheduled': 'info',
    'In Yard': 'neutral', 'Gate In': 'info',
  })[s] ?? 'neutral';

export interface TimelineEvent { at: string; title: string; note: string }
export const TIMELINE: TimelineEvent[] = [
  { at: '22 Apr 2024 14:20', title: 'Container Released', note: 'Gate pass issued' },
  { at: '22 Apr 2024 11:30', title: 'Customs Examination Completed', note: 'Exam status updated' },
  { at: '22 Apr 2024 09:10', title: 'Placed for Examination', note: 'Slot: 22 Apr 11:00 - 13:00' },
  { at: '21 Apr 2024 10:45', title: 'Arrived at CFS', note: 'Yard: A-12-03' },
  { at: '21 Apr 2024 16:20', title: 'Gate In', note: 'Inward recorded' },
];

export const HOLD_TYPES = ['Customs Hold', 'Exam Hold', 'Document Hold', 'Payment Hold', 'Damage Hold', 'Finance Hold', 'Operational Hold', 'Inspection Hold'];

export const REQUEST_TYPES = [
  { name: 'Examination Request', icon: 'fact_check' },
  { name: 'Delivery Order', icon: 'local_shipping' },
  { name: 'Release Request', icon: 'lock_open' },
  { name: 'Hold Release', icon: 'front_hand' },
  { name: 'Seal Check', icon: 'verified' },
  { name: 'Survey', icon: 'assignment' },
  { name: 'Customs Inspection', icon: 'policy' },
  { name: 'Others', icon: 'more_horiz' },
];

export interface ChaRequest {
  id: string; container: string; type: string; date: string; status: string; boe: string; slot: string; remarks: string;
  approvedBy: string;
  /** ISO time it was raised (live rows), used by the dashboard's date filter. */
  at?: string;
}
export const REQUESTS: ChaRequest[] = [
  ['REQ0003241', 'GESU1234567', 'Examination Request', '22 Apr 2024', 'Approved'],
  ['REQ0003240', 'TCLU9876543', 'Delivery Order', '22 Apr 2024', 'Pending'],
  ['REQ0003239', 'MSMU7854321', 'Hold Release', '21 Apr 2024', 'In Progress'],
  ['REQ0003238', 'CMAU1122334', 'Seal Check', '21 Apr 2024', 'Approved'],
  ['REQ0003237', 'TCNU5566778', 'Customs Inspection', '20 Apr 2024', 'Rejected'],
  ['REQ0003236', 'HLXU8899001', 'Release Request', '20 Apr 2024', 'Completed'],
  ['REQ0003235', 'OOLU4455667', 'Survey', '19 Apr 2024', 'Cancelled'],
].map(([id, container, type, date, status]) => ({
  id, container, type, date, status, boe: 'BOE' + container.slice(4), slot: date + ' 10:00 - 12:00', remarks: '',
  approvedBy: status === 'Approved' ? 'Customs Officer' : '',
}));

export interface Hold { id: string; container: string; boe: string; type: string; reason: string; date: string; status: string; ref?: string; /** ISO time placed (live rows). */ at?: string }
export const HOLDS: Hold[] = [
  ['MSMU7854321', 'BOE7654321', 'Customs Hold', 'Document Pending', '22 Apr 2024', 'Active'],
  ['TCLU9876543', 'BOE9876543', 'Exam Hold', 'Examination Required', '21 Apr 2024', 'Active'],
  ['GESU1234567', 'BOE1234567', 'Customs Hold', 'Valuation Query', '20 Apr 2024', 'Active'],
  ['CMAU1122334', 'BOE1122334', 'Document Hold', 'Missing Invoice', '20 Apr 2024', 'Resolved'],
  ['TCNU5566778', 'BOE5566778', 'Customs Hold', 'DG Inspection', '18 Apr 2024', 'Active'],
  ['OOLU4455667', 'BOE4455667', 'Payment Hold', 'Duty Unpaid', '17 Apr 2024', 'Active'],
].map(([container, boe, type, reason, date, status], i) => ({ id: 'H' + (100 + i), container, boe, type, reason, date, status }));

/** `keys` match an API document's type or file name; `uploadType` is the type sent when uploading. */
export interface Doc { name: string; mandatory: boolean; required: boolean; status: 'Uploaded' | 'Pending' | 'Not Required'; keys: string[]; uploadType: string }
export const DOCS: Doc[] = [
  { name: 'Entry (BOE)', mandatory: true, required: true, status: 'Uploaded', keys: ['boe', 'entry'], uploadType: 'BOE' },
  { name: 'Commercial Invoice', mandatory: true, required: true, status: 'Uploaded', keys: ['invoice'], uploadType: 'Invoice' },
  { name: 'Packing List', mandatory: true, required: true, status: 'Uploaded', keys: ['packing'], uploadType: 'Packing List' },
  { name: 'Bill of Lading', mandatory: true, required: true, status: 'Uploaded', keys: ['lading', 'bill'], uploadType: 'Bill of Lading' },
  { name: 'Import General Manifest (IGM)', mandatory: true, required: true, status: 'Uploaded', keys: ['igm', 'manifest'], uploadType: 'IGM' },
  { name: 'Delivery Order', mandatory: true, required: true, status: 'Pending', keys: ['delivery', 'release'], uploadType: 'Release Order' },
  { name: 'Customs Examination Report', mandatory: false, required: false, status: 'Not Required', keys: ['exam'], uploadType: 'Examination Report' },
  { name: 'Gate Pass', mandatory: true, required: true, status: 'Uploaded', keys: ['gate'], uploadType: 'Gate Pass' },
];

export interface Charge { desc: string; amount: number; status: 'Paid' | 'Unpaid' }
export const CHARGES: Charge[] = [
  { desc: 'Storage Charges (5 days)', amount: 12500, status: 'Unpaid' },
  { desc: 'Handling Charges', amount: 3000, status: 'Unpaid' },
  { desc: 'Examination Charges', amount: 2500, status: 'Paid' },
  { desc: 'Documentation Charges', amount: 1600, status: 'Paid' },
];

export interface Alert { id: number; type: string; sev: 'Critical' | 'Warning' | 'Info'; title: string; msg: string; time: string; read: boolean }
export const ALERTS: Alert[] = [
  { id: 1, type: 'Customs Hold', sev: 'Critical', title: 'Customs Hold', msg: 'Container MSMU7854321 placed under customs hold.', time: '2 mins ago', read: false },
  { id: 2, type: 'Document', sev: 'Warning', title: 'Document', msg: 'Missing document: Delivery Order for GESU1234567.', time: '15 mins ago', read: false },
  { id: 3, type: 'Request', sev: 'Info', title: 'Request', msg: 'Pre-assessment request REQ0003241 approved.', time: '1 hour ago', read: false },
  { id: 4, type: 'Payment', sev: 'Info', title: 'Payment', msg: 'Payment of INR 12,500 received.', time: '2 hours ago', read: true },
  { id: 5, type: 'Examination', sev: 'Info', title: 'Examination', msg: 'Examination scheduled for TCLU9876543.', time: '3 hours ago', read: true },
];

export const alertIcon = (type: string): string =>
  ({ 'Customs Hold': 'front_hand', Document: 'description', Request: 'assignment', Payment: 'payments', Examination: 'fact_check' })[type] ?? 'notifications';
export const alertLink = (type: string): string =>
  ({ 'Customs Hold': '/cha/holds', Document: '/cha/documents', Request: '/cha/requests', Payment: '/cha/payments', Examination: '/cha/appointments' })[type] ?? '/cha/alerts';
export const alertTone = (sev: string): string => ({ Critical: 't-error', Warning: 't-warning', Info: 't-info' })[sev] ?? 't-info';

export const SLOTS = [
  { time: '08:00 - 10:00', available: 5, booked: 3 },
  { time: '10:00 - 12:00', available: 3, booked: 10 },
  { time: '12:00 - 14:00', available: 6, booked: 4 },
  { time: '14:00 - 16:00', available: 8, booked: 2 },
  { time: '16:00 - 18:00', available: 4, booked: 6 },
];

export interface Appointment { date: string; container: string; type: string; slot: string; status: string }
export const APPOINTMENTS: Appointment[] = [
  { date: '22 Apr 2024', container: 'GESU1234567', type: 'Examination', slot: '10:00 - 12:00', status: 'Completed' },
  { date: '24 Apr 2024', container: 'TCLU9876543', type: 'Seal Check', slot: '12:00 - 14:00', status: 'Scheduled' },
];

export interface AuditEntry { at: string; user: string; action: string; details: string }
export const AUDIT: AuditEntry[] = [
  { at: '23 Apr 2024 16:20', user: 'System', action: 'Container released', details: 'Gate pass issued' },
  { at: '23 Apr 2024 14:30', user: 'Customs Office', action: 'Exam completed', details: 'GESU1234567' },
  { at: '23 Apr 2024 09:10', user: 'John Doe', action: 'Document uploaded', details: 'BOE.pdf' },
  { at: '22 Apr 2024 16:45', user: 'System', action: 'Payment received', details: 'INV-2024-458' },
  { at: '22 Apr 2024 12:15', user: 'Customs Office', action: 'Hold placed', details: 'MSMU7854321' },
  { at: '21 Apr 2024 14:05', user: 'Gate Operator', action: 'Entry created', details: 'Inward recorded' },
  { at: '20 Apr 2024 16:40', user: 'John Doe', action: 'Request submitted', details: 'REQ0003237' },
  { at: '19 Apr 2024 16:40', user: 'System', action: 'Status updated', details: 'Under process' },
];

export const PHOTOS = {
  Exterior: ['Front View', 'Rear View', 'Left Side', 'Right Side', 'Top View', 'Interior'],
  Interior: ['Door Inside', 'Floor', 'Ceiling', 'Left Wall'],
  Damage: [] as string[],
};
