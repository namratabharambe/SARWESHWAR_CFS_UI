export type GateDirection = 'IN' | 'OUT';
export type GateStatus = 'Active' | 'Inactive';

export interface GateMasterRecord {
  id: string;
  gateId: string;
  direction: GateDirection;
  lane: string;
  ocrDevices: string;
  digitalBoard: string;
  alarm: boolean;
  status: GateStatus;
  lat?: number;
  lng?: number;
  description?: string;
  barrierType?: string;
  weighbridgeId?: string;
}

export const EXACT_GATE_MASTER_DATA: GateMasterRecord[] = [
  {
    id: '1',
    gateId: 'G01',
    direction: 'IN',
    lane: 'Lane 1',
    ocrDevices: '2 devices',
    digitalBoard: 'DB-01',
    alarm: true,
    status: 'Active',
    lat: 18.9048,
    lng: 73.0452,
    description: 'Main Inbound Heavy Vehicle Entry - Lane 1',
    barrierType: 'Boom Barrier Hydraulic',
    weighbridgeId: 'WB-01',
  },
  {
    id: '2',
    gateId: 'G02',
    direction: 'IN',
    lane: 'Lane 2',
    ocrDevices: '2 devices',
    digitalBoard: 'DB-02',
    alarm: true,
    status: 'Active',
    lat: 18.9049,
    lng: 73.0456,
    description: 'Main Inbound Commercial Entry - Lane 2',
    barrierType: 'Boom Barrier Hydraulic',
    weighbridgeId: 'WB-02',
  },
  {
    id: '3',
    gateId: 'G03',
    direction: 'OUT',
    lane: 'Lane 1',
    ocrDevices: '2 devices',
    digitalBoard: 'DB-03',
    alarm: true,
    status: 'Active',
    lat: 18.9015,
    lng: 73.0482,
    description: 'Main Outbound Delivery Gate - Lane 1',
    barrierType: 'High-Speed Automated Gate',
    weighbridgeId: 'WB-03',
  },
  {
    id: '4',
    gateId: 'G04',
    direction: 'OUT',
    lane: 'Lane 2',
    ocrDevices: '1 device',
    digitalBoard: 'DB-04',
    alarm: false,
    status: 'Inactive',
    lat: 18.9014,
    lng: 73.0486,
    description: 'Secondary Outbound Empty Staging Exit - Lane 2',
    barrierType: 'High-Speed Automated Gate',
    weighbridgeId: 'WB-04',
  },
];
