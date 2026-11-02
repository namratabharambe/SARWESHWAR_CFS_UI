export type ExceptionSeverity = 'Critical' | 'High' | 'Medium' | 'Low';
export type ExceptionStatus = 'Open' | 'In Progress' | 'Acknowledged' | 'Resolved';

export interface ExceptionItem {
  id: string;
  time: string;
  type: string;
  typeIcon: 'unmatched' | 'departure' | 'hold' | 'sensor' | 'gps' | 'api';
  details: string;
  entity: string;
  site: string;
  severity: ExceptionSeverity;
  status: ExceptionStatus;
}

export interface ExceptionCategoryPill {
  id: string;
  label: string;
  count: number;
  bgClass: string;
  textClass: string;
  borderClass: string;
}
