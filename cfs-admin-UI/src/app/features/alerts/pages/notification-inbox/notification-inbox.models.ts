export type NotificationSeverity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'INFO';
export type NotificationType = 'alert' | 'ocr' | 'camera' | 'incident' | 'api' | 'sensor' | 'movement' | 'system';

export interface SystemNotification {
  id: string;
  type: NotificationType;
  title: string;
  severity: NotificationSeverity;
  site: string;
  details: string;
  time: string;
  read: boolean;
  module: 'Gates' | 'OCR' | 'CCTV' | 'Incidents' | 'Integration' | 'Yard Sensors' | 'System';
}
