export interface YardZoneRecord {
  id: string;
  zoneId: string;
  zoneName: string;
  category: string;
  categoryDotColor: string;
  colorBarHex: string;
  area: number;
  blocks: string;
  status: 'Active' | 'Inactive';
}

export interface CategoryMasterRecord {
  id: string;
  categoryCode: string;
  categoryName: string;
  description: string;
  colorHex: string;
  priority: 'High' | 'Normal' | 'Low';
  associatedZonesCount: number;
  status: 'Active' | 'Inactive';
}

/**
 * Exact surveyed Yard Zones data as displayed in screenshot:
 * Zone ID | Zone Name | Category | Color | Area (m²) | Blocks | Status | Actions
 */
export const EXACT_YARD_ZONES_DATA: YardZoneRecord[] = [
  {
    id: '1',
    zoneId: 'Z-MP',
    zoneName: 'Import',
    category: 'Import',
    categoryDotColor: '#1e88e5',
    colorBarHex: '#1976D2',
    area: 45000,
    blocks: 'A-01, A-02',
    status: 'Active',
  },
  {
    id: '2',
    zoneId: 'Z-EXP',
    zoneName: 'Export',
    category: 'Export',
    categoryDotColor: '#fbc02d',
    colorBarHex: '#fbc02d',
    area: 52000,
    blocks: 'B-01, B-02',
    status: 'Active',
  },
  {
    id: '3',
    zoneId: 'Z-EMP',
    zoneName: 'Empty',
    category: 'Empty',
    categoryDotColor: '#e53935',
    colorBarHex: '#e53935',
    area: 30000,
    blocks: 'C-01',
    status: 'Active',
  },
  {
    id: '4',
    zoneId: 'Z-HAZ',
    zoneName: 'Hazard',
    category: 'Hazard',
    categoryDotColor: '#f57c00',
    colorBarHex: '#f57c00',
    area: 12000,
    blocks: 'C-02',
    status: 'Active',
  },
  {
    id: '5',
    zoneId: 'Z-REF',
    zoneName: 'Reefer',
    category: 'Reefer',
    categoryDotColor: '#29b6f6',
    colorBarHex: '#29b6f6',
    area: 15000,
    blocks: 'D-01',
    status: 'Active',
  },
  {
    id: '6',
    zoneId: 'Z-HOL',
    zoneName: 'Hold',
    category: 'Hold',
    categoryDotColor: '#8e24aa',
    colorBarHex: '#8e24aa',
    area: 18000,
    blocks: 'D-02',
    status: 'Active',
  },
  {
    id: '7',
    zoneId: 'Z-INS',
    zoneName: 'Inspection',
    category: 'Inspection',
    categoryDotColor: '#ec407a',
    colorBarHex: '#ec407a',
    area: 10000,
    blocks: 'A-03',
    status: 'Active',
  },
  {
    id: '8',
    zoneId: 'Z-CUS',
    zoneName: 'Customs',
    category: 'Customs',
    categoryDotColor: '#fbc02d',
    colorBarHex: '#fbc02d',
    area: 8000,
    blocks: 'B-03',
    status: 'Active',
  },
  {
    id: '9',
    zoneId: 'Z-CUST',
    zoneName: 'Customer A',
    category: 'Dedicated',
    categoryDotColor: '#7b1fa2',
    colorBarHex: '#7b1fa2',
    area: 18000,
    blocks: 'C-03',
    status: 'Active',
  },
];

export const EXACT_CATEGORY_MASTER_DATA: CategoryMasterRecord[] = [
  {
    id: 'c1',
    categoryCode: 'CAT-IMP',
    categoryName: 'Import',
    description: 'Inbound container staging and customs clearance yard blocks',
    colorHex: '#1976D2',
    priority: 'High',
    associatedZonesCount: 1,
    status: 'Active',
  },
  {
    id: 'c2',
    categoryCode: 'CAT-EXP',
    categoryName: 'Export',
    description: 'Outbound container consolidation and vessel marshaling blocks',
    colorHex: '#fbc02d',
    priority: 'High',
    associatedZonesCount: 1,
    status: 'Active',
  },
  {
    id: 'c3',
    categoryCode: 'CAT-EMP',
    categoryName: 'Empty',
    description: 'Empty container storage, cleaning, maintenance and repair bays',
    colorHex: '#e53935',
    priority: 'Normal',
    associatedZonesCount: 1,
    status: 'Active',
  },
  {
    id: 'c4',
    categoryCode: 'CAT-HAZ',
    categoryName: 'Hazard',
    description: 'IMDG dangerous goods segregated safety containment storage',
    colorHex: '#f57c00',
    priority: 'High',
    associatedZonesCount: 1,
    status: 'Active',
  },
  {
    id: 'c5',
    categoryCode: 'CAT-REF',
    categoryName: 'Reefer',
    description: 'Refrigerated plugged container slots with continuous monitoring',
    colorHex: '#29b6f6',
    priority: 'High',
    associatedZonesCount: 1,
    status: 'Active',
  },
  {
    id: 'c6',
    categoryCode: 'CAT-HOL',
    categoryName: 'Hold',
    description: 'Customs or carrier quarantine and discrepancy containment',
    colorHex: '#8e24aa',
    priority: 'Normal',
    associatedZonesCount: 1,
    status: 'Active',
  },
  {
    id: 'c7',
    categoryCode: 'CAT-INS',
    categoryName: 'Inspection',
    description: 'Customs examination, sampling, and joint inspection bays',
    colorHex: '#ec407a',
    priority: 'Normal',
    associatedZonesCount: 1,
    status: 'Active',
  },
  {
    id: 'c8',
    categoryCode: 'CAT-CUS',
    categoryName: 'Customs',
    description: 'Bonded customs controlled territory and detention slots',
    colorHex: '#fbc02d',
    priority: 'Normal',
    associatedZonesCount: 1,
    status: 'Active',
  },
  {
    id: 'c9',
    categoryCode: 'CAT-DED',
    categoryName: 'Dedicated',
    description: 'Contracted exclusive client staging area with dedicated handling',
    colorHex: '#7b1fa2',
    priority: 'Low',
    associatedZonesCount: 1,
    status: 'Active',
  },
];
