export type ParkingSlotStatus = 'available' | 'occupied' | 'reserved' | 'maintenance' | 'incoming';
export type YardZoneType =
  | 'truck-parking'
  | 'reefer-parking'
  | 'stacking-import'
  | 'stacking-export'
  | 'empty-depot'
  | 'inspection-bay'
  | 'weighbridge'
  | 'gate-lane';

export type CargoCategory = 'Dry' | 'Reefer' | 'Hazardous' | 'Over-Dimensional' | 'Empty';

export interface GpsPoint {
  lat: number;
  lng: number;
}

export interface ParkingSpotDto {
  id: string;
  name: string;
  bay?: string;
  stackNumber?: number;
  row?: string;
  sourceRowNumber?: number;
  maxTier?: number;
  activeContainers?: number;
  centerLongitude: number;
  centerLatitude: number;
  [key: string]: any;
}

/** One container in a slot's stack, from GET /tasks/drop-locations. */
export interface SlotTier {
  tier: number;
  containerNo: string;
  /** 20 = sits on one slot; 40 = even stack number, spans the odd slots either side. */
  size: 20 | 40;
  taskId: string;
  cycle: string;
  status: string;
  /** Location as the API gives it, e.g. A-2-A-1. */
  location: string;
}

export interface ParkingSlot {
  id: string;
  code: string;
  name: string;
  block?: string;
  row?: string;
  bay?: string;
  stack?: string | number;
  stackNumber?: number;
  zone: YardZoneType;
  zoneLabel: string;
  status: ParkingSlotStatus;
  xPercent: number; // Position percentage on 2D/Satellite Yard canvas (0-100)
  yPercent: number;
  widthPercent?: number;
  heightPercent?: number;
  lat: number;
  lng: number;
  polygonPoints?: GpsPoint[];
  svgPoints?: string; // Precomputed SVG polygon points "x1,y1 x2,y2..."
  truckNumber?: string;
  driverName?: string;
  driverPhone?: string;
  transporter?: string;
  containerNumber?: string;
  isoCode?: string; // e.g. 40HC, 20GP, 45R1
  shippingLine?: string; // Maersk, MSC, CMA CGM, Hapag-Lloyd, ONE, Evergreen
  cargoType?: CargoCategory;
  temperature?: string;
  sealNumber?: string;
  grossWeightKg?: number;
  dwellTime?: string;
  entryTime?: string;
  destination?: string;
  assignedTask?: string;
  cycle?: string;
  tiers?: SlotTier[]; // containers placed here, by tier (from drop-locations)
  tierLevel?: number; // top occupied level: 0 = G (ground), then 1, 2, 3
  maxTiers?: number;
  priority?: boolean;
  orientationAngle?: number;
  strokeColor?: string;
  fillColor?: string;
  lengthMeters?: number;
  widthMeters?: number;
}

export interface YardZoneSummary {
  id: YardZoneType;
  name: string;
  shortCode: string;
  badgeColor: string;
  bgRgba: string;
  borderColor: string;
  totalSlots: number;
  occupiedSlots: number;
  utilization: number;
}

export interface YardEquipmentItem {
  id: string;
  name: string;
  type: 'Reach Stacker' | 'Heavy Forklift' | 'Terminal Tractor' | 'Mobile Crane';
  operator: string;
  status: 'active' | 'idle' | 'maintenance';
  currentLocation: string;
  taskDescription: string;
  xPercent: number;
  yPercent: number;
  headingDeg: number;
}

export interface MovingVehicle {
  id: string;
  truckNumber: string;
  containerNumber: string;
  driverName: string;
  source: string;
  target: string;
  progressPercent: number;
  statusText: string;
  type: 'ENTRY_TO_BAY' | 'BAY_TO_EXIT' | 'INTERNAL_SHUFFLE';
}

export interface YardMapTelemetry {
  totalParkingBays: number;
  occupiedParkingBays: number;
  parkingUtilization: number;
  totalContainerSlots: number;
  occupiedContainerSlots: number;
  teuCapacity: number;
  currentTeu: number;
  liveTrucksInYard: number;
  avgTurnaroundMinutes: number;
  activeEquipment: number;
  reeferActiveCount: number;
  gateLanesActive: number;
}

export interface YardLabelZoomConfig {
  /** Zoom level below which full yard overview mode (Level 1) is active */
  overviewMaxZoom: number;
  /** Zoom level above which detailed view (Level 3) is active */
  detailedMinZoom: number;
  /** Minimum slot thickness in screen pixels to qualify for displaying a label */
  minSlotThicknessPx: number;
  /** Minimum slot length in screen pixels to qualify for displaying a label */
  minSlotLengthPx: number;
  /** Thickness threshold where slots are considered fully spacious (Level 3) */
  detailedSlotThicknessPx: number;
  /** Length threshold where slots are considered fully spacious (Level 3) */
  detailedSlotLengthPx: number;
  /** Screen pixel padding around labels for collision detection in Level 2 */
  collisionPaddingPx: number;
  /** Estimated horizontal badge size in screen pixels [width, height] */
  badgeDimensionHorizontal: [number, number];
  /** Estimated vertical rotated badge size in screen pixels [width, height] */
  badgeDimensionVertical: [number, number];
}

export const DEFAULT_YARD_LABEL_CONFIG: YardLabelZoomConfig = {
  overviewMaxZoom: 20.4,
  detailedMinZoom: 20.4,
  minSlotThicknessPx: 18,
  minSlotLengthPx: 48,
  detailedSlotThicknessPx: 18,
  detailedSlotLengthPx: 48,
  collisionPaddingPx: 6,
  badgeDimensionHorizontal: [48, 16],
  badgeDimensionVertical: [16, 52],
};

export interface YardSummaryCardData {
  totalBlocks: number;
  totalSlots: number;
  occupied: number;
  available: number;
  occupiedPercentage: number;
  availablePercentage: number;
  blocks: string[];
}

