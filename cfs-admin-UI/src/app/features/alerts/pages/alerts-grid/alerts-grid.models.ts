export type AlertSeverity = 'Critical' | 'High' | 'Medium' | 'Low';
export type AlertStatus = 'Open' | 'In Progress' | 'Acknowledged' | 'Resolved';

export interface AlertGridItem {
  id: string;
  time: string;
  severity: AlertSeverity;
  alertType: string;
  module: string;
  description: string;
  sourceDevice: string;
  site: string;
  status: AlertStatus;
  ackBy: string;
  selected?: boolean;
}
