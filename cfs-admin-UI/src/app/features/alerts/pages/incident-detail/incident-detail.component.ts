import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import {
  IncidentDetailKeyVal,
  IncidentMetadata,
  IncidentRelatedInfo,
  IncidentTimelineEvent,
} from './incident-detail.models';

@Component({
  selector: 'app-incident-detail',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './incident-detail.component.html',
  styleUrls: ['./incident-detail.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IncidentDetailComponent {
  private readonly router = inject(Router);

  // Active navigation tab in lower section
  public readonly activeTab = signal<'Timeline' | 'Gate Data' | 'Device Data' | 'Images (3)' | 'Audit Trail' | 'Related Alerts (4)'>('Timeline');
  public readonly tabs: ('Timeline' | 'Gate Data' | 'Device Data' | 'Images (3)' | 'Audit Trail' | 'Related Alerts (4)')[] = [
    'Timeline',
    'Gate Data',
    'Device Data',
    'Images (3)',
    'Audit Trail',
    'Related Alerts (4)',
  ];

  // Incident Header Information
  public readonly incident = signal<IncidentMetadata>({
    id: 'INC-20240423-0017',
    severity: 'Critical',
    status: 'In Progress',
    title: 'Gate Tamper - Forced Open',
    subtitle: 'An unauthorized gate opening detected at Gate-03',
    timeDetected: '23 Apr 2024 10:24:18',
    site: 'Singapore',
    location: 'Main Gate (IN) - Gate 03',
    sourceDevice: 'Gate-03 (Access Controller)',
    reportedBy: 'System (Auto)',
  });

  // Related Information
  public readonly relatedInfo = signal<IncidentRelatedInfo>({
    containerNo: 'GESU1234567',
    containerCategory: 'Export',
    truckNo: 'MTR-3641',
    driverName: 'RAHUL SHARMA',
    taskType: 'Outbound Gate',
    taskNo: 'TASK-77832',
  });

  // Media Gallery (3 CCTV angles)
  public readonly selectedMediaIndex = signal<number>(0);
  public readonly mediaList = [
    {
      id: 'cam-01',
      title: 'Main Gate 03 Front LPR',
      timestamp: '2024-04-23 10:24:18',
      type: 'lpr',
      thumbLabel: 'Front Camera',
    },
    {
      id: 'cam-02',
      title: 'Kiosk & Barrier Arm View',
      timestamp: '2024-04-23 10:24:19',
      type: 'kiosk',
      thumbLabel: 'Barrier Kiosk',
    },
    {
      id: 'cam-03',
      title: 'Overhead Bay Camera',
      timestamp: '2024-04-23 10:24:20',
      type: 'overhead',
      thumbLabel: 'Bay Overview',
    },
  ];

  // Timeline Events matching the exact image mockup
  public readonly timelineEvents: IncidentTimelineEvent[] = [
    { time: '10:24:18', description: 'Alert triggered – Gate tamper detected', type: 'critical' },
    { time: '10:24:25', description: 'Image captured', type: 'captured' },
    { time: '10:24:32', description: 'Gate status changed to OPEN (forced)', type: 'status' },
    { time: '10:24:40', description: 'Notification sent to Site Admin, Ops Manager', type: 'notification' },
    { time: '10:25:12', description: 'Acknowledged by John Doe', type: 'ack' },
    { time: '10:31:05', description: 'Assigned to Security Team', type: 'assign' },
    { time: '10:45:33', description: 'On-site investigation started', type: 'status' },
    { time: '11:02:18', description: 'Incident marked In Progress', type: 'progress' },
  ];

  // Metadata Key-Value pairs matching the exact image mockup
  public readonly metadataPairs: IncidentDetailKeyVal[] = [
    { key: 'System', value: 'Camera CAM-03' },
    { key: 'Access Controller', value: 'System' },
    { key: 'Site', value: 'Singapore' },
    { key: 'Assigned To', value: 'John Doe' },
    { key: 'Security Team', value: 'Security Team' },
    { key: 'Created By', value: 'System (Auto)' },
    { key: 'Last Updated By', value: 'Sarah Kim' },
    { key: 'Last Updated At', value: '23 Apr 2024 11:02:18' },
  ];

  // Feedback Toast
  public readonly toastMessage = signal<string>('');

  public backToDashboard(): void {
    this.router.navigate(['/alerts']);
  }

  public assignIncident(): void {
    const user = prompt('Assign incident to user / team:', 'Security Team');
    if (user && user.trim()) {
      this.showToast(`Incident assigned to ${user.trim()}.`);
    }
  }

  public acknowledgeIncident(): void {
    this.showToast('Incident acknowledged.');
  }

  public resolveIncident(): void {
    this.incident.update((inc) => ({ ...inc, status: 'Resolved' }));
    this.showToast('Incident marked as Resolved.');
  }

  private showToast(msg: string): void {
    this.toastMessage.set(msg);
    setTimeout(() => this.toastMessage.set(''), 3000);
  }
}
