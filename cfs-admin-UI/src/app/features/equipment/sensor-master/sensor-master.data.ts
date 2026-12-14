/**
 * Sensor Master sample data (no API yet): the gate cameras and the devices on each reach stacker.
 * ponytail: dummy data; replace with the device / sensor health API when it exists.
 */

export type SensorHealth = 'Good' | 'Warning' | 'Critical';
export type SensorStatus = 'Online' | 'Degraded' | 'Offline';

export interface GateCamera {
  id: string;
  gate: 'Gate In' | 'Gate Out';
  name: string;
  /** What the camera looks at. */
  position: string;
  type: string;
  ip: string;
  resolution: string;
  fps: number;
  status: SensorStatus;
  health: SensorHealth;
  /** Minutes since the last frame. */
  lastFrameMin: number;
  note: string;
}

export type StackerDeviceKind = 'Edge Box' | 'Camera' | 'Proximity Sensor';

export interface StackerDevice {
  id: string;
  kind: StackerDeviceKind;
  name: string;
  /** Where it is mounted on the machine. */
  mount: string;
  status: SensorStatus;
  health: SensorHealth;
  /** The device's main reading (CPU / temperature, frame rate, distance). */
  reading: string;
  lastSeenMin: number;
  note: string;
}

export interface ReachStacker {
  id: string;
  name: string;
  devices: StackerDevice[];
}

export const GATE_CAMERAS: GateCamera[] = [
  { id: 'CAM-GI-01', gate: 'Gate In', name: 'Gate In ANPR', position: 'Truck front (number plate)', type: 'ANPR', ip: '10.10.1.11', resolution: '1920 × 1080', fps: 25, status: 'Online', health: 'Good', lastFrameMin: 0, note: 'Streaming normally' },
  { id: 'CAM-GI-02', gate: 'Gate In', name: 'Gate In OCR Left', position: 'Container left side', type: 'Container OCR', ip: '10.10.1.12', resolution: '2560 × 1440', fps: 20, status: 'Online', health: 'Good', lastFrameMin: 0, note: 'Streaming normally' },
  { id: 'CAM-GI-03', gate: 'Gate In', name: 'Gate In OCR Right', position: 'Container right side', type: 'Container OCR', ip: '10.10.1.13', resolution: '2560 × 1440', fps: 12, status: 'Degraded', health: 'Warning', lastFrameMin: 2, note: 'Low frame rate (12 fps)' },
  { id: 'CAM-GO-01', gate: 'Gate Out', name: 'Gate Out ANPR', position: 'Truck front (number plate)', type: 'ANPR', ip: '10.10.2.11', resolution: '1920 × 1080', fps: 25, status: 'Online', health: 'Good', lastFrameMin: 0, note: 'Streaming normally' },
  { id: 'CAM-GO-02', gate: 'Gate Out', name: 'Gate Out OCR Left', position: 'Container left side', type: 'Container OCR', ip: '10.10.2.12', resolution: '2560 × 1440', fps: 0, status: 'Offline', health: 'Critical', lastFrameMin: 47, note: 'No frames for 47 min' },
  { id: 'CAM-GO-03', gate: 'Gate Out', name: 'Gate Out OCR Right', position: 'Container right side', type: 'Container OCR', ip: '10.10.2.13', resolution: '2560 × 1440', fps: 20, status: 'Online', health: 'Good', lastFrameMin: 0, note: 'Streaming normally' },
];

/** One reach stacker's devices: an edge box, two cameras and four proximity sensors. */
function stacker(n: number, overrides: Partial<Record<string, Partial<StackerDevice>>> = {}): ReachStacker {
  const id = `RS-${String(n).padStart(2, '0')}`;
  const ok = { status: 'Online' as const, health: 'Good' as const, lastSeenMin: 0 };
  const base: StackerDevice[] = [
    { id: `${id}-EB`, kind: 'Edge Box', name: 'Edge Box', mount: 'Cabin', ...ok, reading: 'CPU 38% · 54 °C', note: 'Running normally' },
    { id: `${id}-CAM1`, kind: 'Camera', name: 'Spreader Camera', mount: 'Spreader (looks down)', ...ok, reading: '25 fps', note: 'Streaming normally' },
    { id: `${id}-CAM2`, kind: 'Camera', name: 'Mast Camera', mount: 'Mast (looks ahead)', ...ok, reading: '25 fps', note: 'Streaming normally' },
    { id: `${id}-PX1`, kind: 'Proximity Sensor', name: 'Proximity Front', mount: 'Front', ...ok, reading: '3.4 m', note: 'Reading normally' },
    { id: `${id}-PX2`, kind: 'Proximity Sensor', name: 'Proximity Rear', mount: 'Rear', ...ok, reading: '5.1 m', note: 'Reading normally' },
    { id: `${id}-PX3`, kind: 'Proximity Sensor', name: 'Proximity Left', mount: 'Left side', ...ok, reading: '1.8 m', note: 'Reading normally' },
    { id: `${id}-PX4`, kind: 'Proximity Sensor', name: 'Proximity Right', mount: 'Right side', ...ok, reading: '2.2 m', note: 'Reading normally' },
  ];
  const devices = base.map((d) => ({ ...d, ...(overrides[d.id.slice(id.length + 1)] ?? {}) }));
  return { id, name: `Reach Stacker ${n}`, devices };
}

export const REACH_STACKERS: ReachStacker[] = [
  stacker(1),
  stacker(2, {
    EB: { status: 'Degraded', health: 'Warning', reading: 'CPU 91% · 78 °C', note: 'High temperature' },
    PX3: { status: 'Offline', health: 'Critical', reading: '—', lastSeenMin: 135, note: 'No reading for 2 h 15 min' },
  }),
  stacker(3, {
    CAM1: { status: 'Degraded', health: 'Warning', reading: '9 fps', lastSeenMin: 1, note: 'Low frame rate (9 fps)' },
  }),
];

/** "now", "5 min ago", "2 h 15 min ago". */
export function minutesAgo(m: number): string {
  if (m <= 0) return 'Just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  return `${h} h${m % 60 ? ` ${m % 60} min` : ''} ago`;
}
