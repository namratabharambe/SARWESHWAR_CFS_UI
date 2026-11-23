/** Mock data for the Reach Stacker Operator module (Prosper SmartYard 2.0, Rev 5 | PN120). */
export interface Scan {
  time: string;
  container: string;
  type: string;
  action: 'Pick Up' | 'Drop' | 'Manual';
  ok: boolean;
}

export interface OpContainer {
  id: string;
  type: string;
  status: string;
  loc: string;
  pos: string;
  lastMove: string;
  by: string;
  next: string;
}

export interface OpSession {
  name: string;
  badge: string;
  equip: string;
  status: 'Online' | 'Offline';
  location: string;
  tasks: string;
  battery: number;
}

export const OPERATOR = { name: 'John Doe', badge: 'OP1234', equipment: 'Reach Stacker RS-03', shift: '06:00 - 14:00', zone: 'Block A-12' };

export const REASONS = ['Yard Reorganization', 'Truck Missed', 'Damaged Container', 'Customer Request', 'Equipment Positioning', 'Other'];

/** Scans start empty: rows are added as the operator picks up, drops or moves containers. */
export const SCANS: Scan[] = [];

export const STACK = [
  { tier: 3, id: 'TCNU8765432', type: "40' Dry", status: 'HOLD', days: 12 },
  { tier: 2, id: 'MSKU7654321', type: "20' Dry", status: 'OK', days: 3 },
  { tier: 1, id: 'GESU1234567', type: "40' Dry", status: 'OK', days: 1 },
];

export const SESSIONS: OpSession[] = [
  { name: 'John Doe', badge: 'OP1234', equip: 'RS-03', status: 'Online', location: 'Block C-03', tasks: '8/12', battery: 95 },
  { name: 'Rahul Sharma', badge: 'OP1235', equip: 'RS-01', status: 'Online', location: 'Block A-12', tasks: '5/8', battery: 42 },
  { name: 'Li Wei', badge: 'OP1236', equip: 'RS-02', status: 'Offline', location: 'Yard Staging', tasks: '-', battery: 0 },
  { name: 'Maria Santos', badge: 'OP1237', equip: 'RS-04', status: 'Online', location: 'Block D-04', tasks: '6/9', battery: 82 },
  { name: 'Ahmed Khan', badge: 'OP1238', equip: 'RS-05', status: 'Online', location: 'Truck Lane T1', tasks: '4/12', battery: 18 },
];

/** Yard alerts for the operator: none until a live alerts feed is connected. */
export const ALERTS: { title: string; detail: string; time: string; tone: 'warn' | 'danger' }[] = [];
