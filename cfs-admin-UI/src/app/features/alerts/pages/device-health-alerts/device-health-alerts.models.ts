export type DeviceType = 'Camera' | 'Edge Box' | 'GPS' | 'Tablet';
export type DeviceSeverity = 'Critical' | 'High' | 'Medium' | 'Low';
export type DeviceStatus = 'Offline' | 'Disconnected' | 'Degraded' | 'Online';

export interface DeviceHealthItem {
  id: string;
  time: string;
  date: string;
  deviceType: DeviceType;
  deviceId: string;
  deviceSubLocation: string;
  issue: string;
  details: string;
  severity: DeviceSeverity;
  site: string;
  siteSubLocation: string;
  status: DeviceStatus;
}

export interface DeviceHealthKpi {
  critical: number;
  criticalTrend: string;
  high: number;
  highTrend: string;
  medium: number;
  mediumTrend: string;
  low: number;
  lowTrend: string;
  total: number;
  totalTrend: string;
}
