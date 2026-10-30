export interface BlockHeatmapRecord {
  block: string;
  occupancyPercent: number;
  totalCapacity: number;
  occupied: number;
  available: number;
  blocked: number;
  category: string;
  centerLat: number;
  centerLng: number;
  bounds: [number, number][];
}

export interface YardCapacitySummary {
  totalCapacity: number;
  occupied: number;
  occupiedPercent: number;
  available: number;
  availablePercent: number;
  blocked: number;
  blockedPercent: number;
}

export const EXACT_YARD_CAPACITY_SUMMARY: YardCapacitySummary = {
  totalCapacity: 2856,
  occupied: 1428,
  occupiedPercent: 50.0,
  available: 1268,
  availablePercent: 44.4,
  blocked: 160,
  blockedPercent: 5.6,
};

/**
 * 3x3 Grid block coordinates modeled directly on the live CFS GPS layout:
 * Row 1: A-01 (85%), B-02 (64%), B-01 (45%)
 * Row 2: C-01 (32%), C-02 (90%), D-01 (58%)
 * Row 3: D-02 (70%), E-01 (36%), E-02 (25%)
 */
export const EXACT_BLOCK_HEATMAP_DATA: BlockHeatmapRecord[] = [
  // ROW 1
  {
    block: 'A-01',
    occupancyPercent: 85,
    totalCapacity: 340,
    occupied: 289,
    available: 41,
    blocked: 10,
    category: 'Import',
    centerLat: 18.90365,
    centerLng: 73.04615,
    bounds: [
      [18.90395, 73.04580],
      [18.90395, 73.04650],
      [18.90335, 73.04650],
      [18.90335, 73.04580],
    ],
  },
  {
    block: 'B-02',
    occupancyPercent: 64,
    totalCapacity: 320,
    occupied: 205,
    available: 95,
    blocked: 20,
    category: 'Export',
    centerLat: 18.90365,
    centerLng: 73.04695,
    bounds: [
      [18.90395, 73.04660],
      [18.90395, 73.04730],
      [18.90335, 73.04730],
      [18.90335, 73.04660],
    ],
  },
  {
    block: 'B-01',
    occupancyPercent: 45,
    totalCapacity: 320,
    occupied: 144,
    available: 160,
    blocked: 16,
    category: 'Export',
    centerLat: 18.90365,
    centerLng: 73.04775,
    bounds: [
      [18.90395, 73.04740],
      [18.90395, 73.04810],
      [18.90335, 73.04810],
      [18.90335, 73.04740],
    ],
  },

  // ROW 2
  {
    block: 'C-01',
    occupancyPercent: 32,
    totalCapacity: 310,
    occupied: 99,
    available: 195,
    blocked: 16,
    category: 'Empty',
    centerLat: 18.90295,
    centerLng: 73.04615,
    bounds: [
      [18.90325, 73.04580],
      [18.90325, 73.04650],
      [18.90265, 73.04650],
      [18.90265, 73.04580],
    ],
  },
  {
    block: 'C-02',
    occupancyPercent: 90,
    totalCapacity: 310,
    occupied: 279,
    available: 21,
    blocked: 10,
    category: 'Hazard',
    centerLat: 18.90295,
    centerLng: 73.04695,
    bounds: [
      [18.90325, 73.04660],
      [18.90325, 73.04730],
      [18.90265, 73.04730],
      [18.90265, 73.04660],
    ],
  },
  {
    block: 'D-01',
    occupancyPercent: 58,
    totalCapacity: 310,
    occupied: 180,
    available: 112,
    blocked: 18,
    category: 'Reefer',
    centerLat: 18.90295,
    centerLng: 73.04775,
    bounds: [
      [18.90325, 73.04740],
      [18.90325, 73.04810],
      [18.90265, 73.04810],
      [18.90265, 73.04740],
    ],
  },

  // ROW 3
  {
    block: 'D-02',
    occupancyPercent: 70,
    totalCapacity: 315,
    occupied: 221,
    available: 74,
    blocked: 20,
    category: 'Hold',
    centerLat: 18.90225,
    centerLng: 73.04615,
    bounds: [
      [18.90255, 73.04580],
      [18.90255, 73.04650],
      [18.90195, 73.04650],
      [18.90195, 73.04580],
    ],
  },
  {
    block: 'E-01',
    occupancyPercent: 36,
    totalCapacity: 315,
    occupied: 113,
    available: 182,
    blocked: 20,
    category: 'Inspection',
    centerLat: 18.90225,
    centerLng: 73.04695,
    bounds: [
      [18.90255, 73.04660],
      [18.90255, 73.04730],
      [18.90195, 73.04730],
      [18.90195, 73.04660],
    ],
  },
  {
    block: 'E-02',
    occupancyPercent: 25,
    totalCapacity: 316,
    occupied: 79,
    available: 212,
    blocked: 25,
    category: 'Dedicated',
    centerLat: 18.90225,
    centerLng: 73.04775,
    bounds: [
      [18.90255, 73.04740],
      [18.90255, 73.04810],
      [18.90195, 73.04810],
      [18.90195, 73.04740],
    ],
  },
];
