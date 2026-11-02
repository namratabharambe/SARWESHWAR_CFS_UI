export interface IncidentMetadata {
  id: string;
  severity: 'Critical' | 'High' | 'Medium' | 'Low';
  status: 'Open' | 'In Progress' | 'Acknowledged' | 'Resolved';
  title: string;
  subtitle: string;
  timeDetected: string;
  site: string;
  location: string;
  sourceDevice: string;
  reportedBy: string;
}

export interface IncidentRelatedInfo {
  containerNo: string;
  containerCategory: string;
  truckNo: string;
  driverName: string;
  taskType: string;
  taskNo: string;
}

export interface IncidentTimelineEvent {
  time: string;
  description: string;
  type: 'critical' | 'captured' | 'status' | 'notification' | 'ack' | 'assign' | 'progress';
}

export interface IncidentDetailKeyVal {
  key: string;
  value: string;
}
