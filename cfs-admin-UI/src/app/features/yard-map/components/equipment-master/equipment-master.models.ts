export type EquipmentType =
  | 'Reach Stacker'
  | 'RTG'
  | 'Forklift'
  | 'Tablet'
  | 'EdgeBox'
  | 'GPS Device'
  | 'OCR Camera';

export type EquipmentStatus = 'Active' | 'In Service' | 'Maintenance' | 'Offline';

export interface EquipmentRecord {
  id: string;
  equipmentId: string;
  type: EquipmentType;
  makeModel: string;
  status: EquipmentStatus;
  currentLocation: string;
  lastUpdate: string;
  batteryLevel?: number;
  assignedOperator?: string;
  serialNumber?: string;
  /** Device health (see deviceHealth) and the reason behind it. */
  health?: DeviceHealth;
  healthNote?: string;
}

export type DeviceHealth = 'Good' | 'Warning' | 'Critical' | 'Unknown';

const HOUR = 3_600_000;
const ago = (ms: number): string => (ms >= 48 * HOUR ? `${Math.floor(ms / (24 * HOUR))} days` : `${Math.floor(ms / HOUR)} h`);

/**
 * A device's health. A health value sent by the API wins; otherwise it is worked out from what the equipment reports:
 * Offline, battery under 20% or no signal for a day is Critical; Maintenance, battery under 40% or no signal for an hour
 * is Warning; no battery and no last-seen time is Unknown; anything else is Good.
 */
export function deviceHealth(
  d: { status: EquipmentStatus; batteryLevel?: number; lastSeenAt?: number; apiHealth?: string },
  now = Date.now(),
): { health: DeviceHealth; note: string } {
  const api = (d.apiHealth ?? '').trim();
  if (api) {
    const health: DeviceHealth = /crit|fail|offline|down|disconn|bad|red/i.test(api) ? 'Critical' : /warn|degrad|low|amber|yellow/i.test(api) ? 'Warning' : /good|health|ok|online|normal|green/i.test(api) ? 'Good' : 'Unknown';
    return { health, note: api };
  }
  const b = typeof d.batteryLevel === 'number' && Number.isFinite(d.batteryLevel) ? d.batteryLevel : undefined;
  const since = d.lastSeenAt ? now - d.lastSeenAt : undefined;
  if (d.status === 'Offline') return { health: 'Critical', note: 'Device offline' };
  if (b !== undefined && b < 20) return { health: 'Critical', note: `Low battery (${b}%)` };
  if (since !== undefined && since > 24 * HOUR) return { health: 'Critical', note: `No signal for ${ago(since)}` };
  if (d.status === 'Maintenance') return { health: 'Warning', note: 'Under maintenance' };
  if (b !== undefined && b < 40) return { health: 'Warning', note: `Battery ${b}%` };
  if (since !== undefined && since > HOUR) return { health: 'Warning', note: `Last signal ${ago(since)} ago` };
  if (b === undefined && since === undefined) return { health: 'Unknown', note: 'No device data' };
  return { health: 'Good', note: b !== undefined ? `Battery ${b}%` : 'Reporting' };
}

export const EXACT_EQUIPMENT_MASTER_DATA: EquipmentRecord[] = [
  {
    id: '1',
    equipmentId: 'RS-01',
    type: 'Reach Stacker',
    makeModel: 'Kalmar DRG450',
    status: 'Active',
    currentLocation: 'A-01',
    lastUpdate: '23 Apr 2024 10:24',
    batteryLevel: 94,
    assignedOperator: 'Vikram Singh',
    serialNumber: 'KLM-450-8910',
  },
  {
    id: '2',
    equipmentId: 'RS-02',
    type: 'Reach Stacker',
    makeModel: 'Sany SRC45',
    status: 'In Service',
    currentLocation: 'C-02',
    lastUpdate: '23 Apr 2024 09:12',
    batteryLevel: 68,
    assignedOperator: 'Amit Sharma',
    serialNumber: 'SNY-45C-1102',
  },
  {
    id: '3',
    equipmentId: 'RTG-01',
    type: 'RTG',
    makeModel: 'Konecranes',
    status: 'Active',
    currentLocation: 'B-01',
    lastUpdate: '23 Apr 2024 10:31',
    batteryLevel: 88,
    assignedOperator: 'Ramesh Patel',
    serialNumber: 'KNC-RTG-5501',
  },
  {
    id: '4',
    equipmentId: 'FL-01',
    type: 'Forklift',
    makeModel: 'Toyota BFD',
    status: 'In Service',
    currentLocation: 'D-01',
    lastUpdate: '23 Apr 2024 08:45',
    batteryLevel: 75,
    assignedOperator: 'Suresh Kumar',
    serialNumber: 'TYT-FD-7023',
  },
  {
    id: '5',
    equipmentId: 'TLAB-01',
    type: 'Tablet',
    makeModel: 'Samsung Tab A9+',
    status: 'Active',
    currentLocation: 'N/A',
    lastUpdate: '23 Apr 2024 10:30',
    batteryLevel: 91,
    assignedOperator: 'Gate Clerk G01',
    serialNumber: 'SM-X210-9941',
  },
  {
    id: '6',
    equipmentId: 'EDG-01',
    type: 'EdgeBox',
    makeModel: 'v2.0',
    status: 'Active',
    currentLocation: 'Gate G01',
    lastUpdate: '23 Apr 2024 10:21',
    serialNumber: 'EDG-V2-0042',
  },
  {
    id: '7',
    equipmentId: 'GPS-01',
    type: 'GPS Device',
    makeModel: 'Teltonika FMB',
    status: 'Active',
    currentLocation: 'RS-01',
    lastUpdate: '23 Apr 2024 10:19',
    serialNumber: 'TLT-FMB-9921',
  },
  {
    id: '8',
    equipmentId: 'OCR-01',
    type: 'OCR Camera',
    makeModel: 'Hikvision',
    status: 'Active',
    currentLocation: 'Gate G01',
    lastUpdate: '23 Apr 2024 10:22',
    serialNumber: 'HKV-OCR-3320',
  },
  {
    id: '9',
    equipmentId: 'RS-03',
    type: 'Reach Stacker',
    makeModel: 'Hyster RS46',
    status: 'Active',
    currentLocation: 'A-03',
    lastUpdate: '23 Apr 2024 09:58',
    batteryLevel: 82,
    assignedOperator: 'Dinesh Yadav',
    serialNumber: 'HST-46-7781',
  },
  {
    id: '10',
    equipmentId: 'RTG-02',
    type: 'RTG',
    makeModel: 'Mitsui-Paceco',
    status: 'In Service',
    currentLocation: 'B-02',
    lastUpdate: '23 Apr 2024 09:46',
    batteryLevel: 62,
    assignedOperator: 'Pooja Verma',
    serialNumber: 'MTS-PAC-4410',
  },
  {
    id: '11',
    equipmentId: 'FL-02',
    type: 'Forklift',
    makeModel: 'Komatsu FD30',
    status: 'Active',
    currentLocation: 'C-01',
    lastUpdate: '23 Apr 2024 09:15',
    batteryLevel: 85,
    assignedOperator: 'Anil Gupta',
    serialNumber: 'KMT-30-2219',
  },
  {
    id: '12',
    equipmentId: 'TLAB-02',
    type: 'Tablet',
    makeModel: 'Lenovo Tab M10',
    status: 'Active',
    currentLocation: 'N/A',
    lastUpdate: '23 Apr 2024 10:05',
    batteryLevel: 78,
    assignedOperator: 'Yard Marshal A-01',
    serialNumber: 'LNV-M10-8803',
  },
  {
    id: '13',
    equipmentId: 'EDG-02',
    type: 'EdgeBox',
    makeModel: 'v2.0',
    status: 'In Service',
    currentLocation: 'Gate G02',
    lastUpdate: '23 Apr 2024 09:33',
    serialNumber: 'EDG-V2-0043',
  },
  {
    id: '14',
    equipmentId: 'GPS-02',
    type: 'GPS Device',
    makeModel: 'Queclink GV300',
    status: 'Active',
    currentLocation: 'RTG-01',
    lastUpdate: '23 Apr 2024 10:11',
    serialNumber: 'QCK-300-4491',
  },
  {
    id: '15',
    equipmentId: 'OCR-02',
    type: 'OCR Camera',
    makeModel: 'Dahua',
    status: 'Active',
    currentLocation: 'Gate G02',
    lastUpdate: '23 Apr 2024 10:16',
    serialNumber: 'DHA-OCR-1029',
  },
  {
    id: '16',
    equipmentId: 'RS-04',
    type: 'Reach Stacker',
    makeModel: 'Kalmar DRG450',
    status: 'Active',
    currentLocation: 'A-02',
    lastUpdate: '23 Apr 2024 10:12',
    batteryLevel: 90,
  },
  {
    id: '17',
    equipmentId: 'RS-05',
    type: 'Reach Stacker',
    makeModel: 'Sany SRC45',
    status: 'Active',
    currentLocation: 'B-03',
    lastUpdate: '23 Apr 2024 09:50',
    batteryLevel: 74,
  },
  {
    id: '18',
    equipmentId: 'RS-06',
    type: 'Reach Stacker',
    makeModel: 'Linde 4531',
    status: 'Active',
    currentLocation: 'D-02',
    lastUpdate: '23 Apr 2024 08:30',
    batteryLevel: 65,
  },
  {
    id: '19',
    equipmentId: 'RS-07',
    type: 'Reach Stacker',
    makeModel: 'Kalmar DRG450',
    status: 'In Service',
    currentLocation: 'C-03',
    lastUpdate: '23 Apr 2024 09:25',
    batteryLevel: 58,
  },
  {
    id: '20',
    equipmentId: 'RS-08',
    type: 'Reach Stacker',
    makeModel: 'Hyster RS46',
    status: 'Active',
    currentLocation: 'E-01',
    lastUpdate: '23 Apr 2024 10:02',
    batteryLevel: 88,
  },
  {
    id: '21',
    equipmentId: 'RTG-03',
    type: 'RTG',
    makeModel: 'Konecranes',
    status: 'Active',
    currentLocation: 'B-02',
    lastUpdate: '23 Apr 2024 10:08',
  },
  {
    id: '22',
    equipmentId: 'RTG-04',
    type: 'RTG',
    makeModel: 'ZPMC Hybrid',
    status: 'Active',
    currentLocation: 'A-01',
    lastUpdate: '23 Apr 2024 09:42',
  },
  {
    id: '23',
    equipmentId: 'RTG-05',
    type: 'RTG',
    makeModel: 'Mitsui-Paceco',
    status: 'In Service',
    currentLocation: 'C-01',
    lastUpdate: '23 Apr 2024 08:50',
  },
  {
    id: '24',
    equipmentId: 'RTG-06',
    type: 'RTG',
    makeModel: 'Konecranes',
    status: 'Active',
    currentLocation: 'B-03',
    lastUpdate: '23 Apr 2024 10:20',
  },
  {
    id: '25',
    equipmentId: 'FL-03',
    type: 'Forklift',
    makeModel: 'Toyota BFD',
    status: 'Active',
    currentLocation: 'Warehouse W1',
    lastUpdate: '23 Apr 2024 10:14',
  },
  {
    id: '26',
    equipmentId: 'FL-04',
    type: 'Forklift',
    makeModel: 'Komatsu FD30',
    status: 'Active',
    currentLocation: 'Inspection Bay',
    lastUpdate: '23 Apr 2024 09:30',
  },
  {
    id: '27',
    equipmentId: 'FL-05',
    type: 'Forklift',
    makeModel: 'Linde H25',
    status: 'In Service',
    currentLocation: 'Strip Yard',
    lastUpdate: '23 Apr 2024 08:55',
  },
  {
    id: '28',
    equipmentId: 'FL-06',
    type: 'Forklift',
    makeModel: 'Toyota BFD',
    status: 'Active',
    currentLocation: 'Gate Out Staging',
    lastUpdate: '23 Apr 2024 10:00',
  },
  {
    id: '29',
    equipmentId: 'FL-07',
    type: 'Forklift',
    makeModel: 'Komatsu FD30',
    status: 'Active',
    currentLocation: 'C-02',
    lastUpdate: '23 Apr 2024 09:18',
  },
  {
    id: '30',
    equipmentId: 'FL-08',
    type: 'Forklift',
    makeModel: 'Crown C-5',
    status: 'Active',
    currentLocation: 'D-02',
    lastUpdate: '23 Apr 2024 10:27',
  },
  {
    id: '31',
    equipmentId: 'TLAB-03',
    type: 'Tablet',
    makeModel: 'Samsung Tab A9+',
    status: 'Active',
    currentLocation: 'N/A',
    lastUpdate: '23 Apr 2024 10:18',
  },
  {
    id: '32',
    equipmentId: 'TLAB-04',
    type: 'Tablet',
    makeModel: 'Lenovo Tab M10',
    status: 'Active',
    currentLocation: 'N/A',
    lastUpdate: '23 Apr 2024 09:40',
  },
];
