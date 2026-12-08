export type ContainerYardStatus = 'In Yard' | 'Overstay' | 'Hold' | 'Ready Out' | 'Gate Out';

export type ContainerFullEmpty = 'Full' | 'Empty';

export interface ContainerInventoryItem {
  id: string;
  containerNo: string;
  sizeType: string;
  line: string;
  fullEmpty: ContainerFullEmpty;
  currentLocation: string;
  /** "GATE OUT" when a task dropped the container there and it has not gated out yet (Yard Location column). */
  yardLocation?: string;
  block: string;
  row: string;
  bay: string;
  tier: string;
  yardStatus: ContainerYardStatus;
  lastAction: string;
  lastUpdated: string;
  daysInYard: number;
  holds: string;
  isStarred?: boolean;
  hasWarning?: boolean;
  warningText?: string;
  customerName?: string;
  /** Customs House Agent (inventory API). */
  cha?: string;
  bookingNo?: string;
  blNumber?: string;
  cargoDescription?: string;
  grossWeightKg?: number;
  sealNo?: string;
  /** ISO type code, tare weight and free-text location as reported by the gate. */
  isoCode?: string;
  tareWeight?: string;
  gateLocation?: string;
  /** Container Type / Movement Category / Special Handling from GET /inventory/containers; only the ones with a value. */
  details?: { label: string; value: string }[];
  arrivalDate?: string;
  /** When the container left (gate out); empty while it is in the yard. */
  gateOutDate?: string;
  /** Inventory with a date filter lists gate events: this row is the container's gate in or its gate out, at eventAt. */
  event?: 'Gate In' | 'Gate Out';
  eventAt?: string;
  cargoType?: 'Export' | 'Import' | 'Empty';
  /** Hazardous cargo (inventory API). */
  hazardous?: boolean;
}

export interface InventoryKpiMetrics {
  totalContainers: number;
  totalTrend: string;
  importCount: number;
  importTrend: string;
  exportCount: number;
  exportTrend: string;
  emptyCount: number;
  emptyTrend: string;
  hazardousCount?: number;
  hazardousTrend?: string;
  overstayCount: number;
  overstayTrend: string;
  gateInCount?: number;
  gateOutCount?: number;
}

export interface InventoryTypeDistribution {
  type: string;
  count: number;
  percent: number;
  color: string;
}

export interface LocationUtilizationItem {
  location: 'Yard' | 'Gate' | string;
  percent: number;
  occupied: number;
  capacity: number;
  color?: string;
  icon?: string;
}

export interface BlockUtilization {
  block: string;
  percent: number;
  occupied: number;
  capacity: number;
}

export interface InventoryFilterOptions {
  containerNo: string;
  shippingLine: string;
  block: string;
  row: string;
  bay: string;
  tier: string;
  size: string;
  type: string;
  status: string;
  fullEmpty: string;
  customer: string;
  searchQuery: string;
  dateFilter?: string;
}

export interface AddInventoryFormData {
  containerNo: string;
  /** ISO 6346 size-type code, e.g. 22G1, 45G1, 45R1. */
  isoCode?: string;
  sizeType: string;
  line: string;
  fullEmpty: ContainerFullEmpty;
  block: string;
  row: string;
  bay: string;
  tier: string;
  yardStatus: ContainerYardStatus;
  customerName?: string;
  bookingNo?: string;
  grossWeightKg?: number;
  sealNo?: string;
  isHazardous?: boolean;
  holds?: string;
}
