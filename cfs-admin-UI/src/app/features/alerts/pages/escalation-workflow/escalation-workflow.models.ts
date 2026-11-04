export type StepStatus = 'Completed' | 'In Progress' | 'Pending';

export interface EscalationStep {
  stepNumber: number;
  role: string;
  description: string;
  notificationChannels: string;
  time?: string;
  status: StepStatus;
  completedTime?: string;
  duration?: string;
  elapsed?: string;
  sla?: string;
  dueIn?: string;
  /** Number of notification attempts, shown as a badge next to the role. */
  attempts?: number;
}

export interface EscalationTimelineEvent {
  title: string;
  description: string;
  timestamp: string;
  status: 'completed' | 'in-progress' | 'pending';
}

export interface EscalationWorkflowData {
  alertId: string;
  alertType: string;
  severity: string;
  assignedRole: string;
  sourceDevice: string;
  site: string;
  detectedTime: string;
  status: string;
  overallSteps: number;
  completedSteps: number;
  module: string;
  slaRule: string;
  startedAt: string;
  targetCompletion: string;
  currentDelay: string;
  steps: EscalationStep[];
  timeline: EscalationTimelineEvent[];
}
