import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AlertDialogs } from '../../dialogs/alert-dialogs';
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
  private readonly dialogs = inject(AlertDialogs);

  // Active navigation tab in lower section
  public readonly activeTab = signal<'Timeline' | 'Gate Data' | 'Device Data' | 'Images (2)' | 'Audit Trail'>('Timeline');
  public readonly tabs: ('Timeline' | 'Gate Data' | 'Device Data' | 'Images (2)' | 'Audit Trail')[] = [
    'Timeline',
    'Gate Data',
    'Device Data',
    'Images (2)',
    'Audit Trail',
  ];

  // Incident Header Information
  public readonly incident = signal<IncidentMetadata>({
    id: 'INC-20240423-0017',
    severity: 'Critical',
    status: 'In Progress',
    title: 'Gate Tamper - Forced Open',
    subtitle: 'An unauthorized gate opening detected at Gate-03',
    timeDetected: '23 Apr 2024, 10:24:18',
    site: 'Singapore',
    location: 'Main Gate (N) - Gate 03',
    sourceDevice: 'Gate-03 (Access Control)',
    reportedBy: 'System (Auto)',
  });

  // Related Information
  public readonly relatedInfo = signal<IncidentRelatedInfo>({
    containerNo: 'GESU1234567',
    containerCategory: 'Export',
    truckNo: 'MTR-3941',
    driverName: 'RAMESH SHARMA',
    owner: 'MSC',
    containerStatus: 'In Yard',
    phone: '+65 9123 4567',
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
    { id: 'cam-04', title: 'Gate Exit Side View', timestamp: '2024-04-23 10:24:22', type: 'exit', thumbLabel: 'Exit Side' },
    { id: 'cam-05', title: 'Rear Lane Camera', timestamp: '2024-04-23 10:24:26', type: 'rear', thumbLabel: 'Rear Lane' },
  ];

  // Timeline Events matching the exact image mockup
  public readonly timelineEvents: IncidentTimelineEvent[] = [
    { time: '10:24:18', description: 'Alert triggered – Gate tamper detected', type: 'critical', source: 'System' },
    { time: '10:24:25', description: 'Image captured', type: 'captured', source: 'Camera CAM-03' },
    { time: '10:24:32', description: 'Gate status changed to OPEN (forced)', type: 'status', source: 'Access Control' },
    { time: '10:24:40', description: 'Notification sent to Site Admin, Ops Manager', type: 'notification', source: 'System' },
    { time: '10:25:12', description: 'Acknowledged by John Doe', type: 'ack', source: 'John Doe' },
    { time: '10:31:05', description: 'Assigned to Security Team', type: 'assign', source: 'John Doe' },
    { time: '10:45:20', description: 'On-site investigation started', type: 'ack', source: 'Security Team' },
    { time: '11:02:18', description: 'Incident marked In Progress', type: 'progress', source: 'Incident Bot' },
  ];

  /** Left column of the summary: icon, label, value. */
  public readonly details = computed(() => {
    const i = this.incident();
    return [
      { icon: '◯', label: 'Time Detected', value: i.timeDetected },
      { icon: '●', label: 'Trio', value: i.site },
      { icon: '📌', label: 'Location', value: i.location },
      { icon: '📷', label: 'Source Device', value: i.sourceDevice },
      { icon: '👤', label: 'Reported By', value: i.reportedBy },
    ];
  });

  /** The Images tab lists the two captured evidence images. */
  public readonly evidenceImages = this.mediaList.slice(0, 2);
  /** Cards the user has collapsed with the ▾ toggle. */
  public readonly collapsed = signal<Record<string, boolean>>({});
  public toggle(key: string): void {
    this.collapsed.update((c) => ({ ...c, [key]: !c[key] }));
  }

  public readonly previewOpen = signal(false);

  public readonly gateData: IncidentDetailKeyVal[] = [
    { key: 'Gate', value: 'Gate-03 (Main Gate IN)' },
    { key: 'Lane', value: 'Lane 2' },
    { key: 'Barrier State', value: 'OPEN (forced)' },
    { key: 'Container No.', value: 'GESU1234567' },
    { key: 'Truck No.', value: 'MTR-3941' },
    { key: 'Appointment', value: 'None found' },
  ];
  public readonly deviceData = [
    { name: 'Gate-03', type: 'Access Controller', status: 'Online', heartbeat: '10:24:18' },
    { name: 'CAM-03', type: 'Camera / LPR', status: 'Online', heartbeat: '10:24:25' },
    { name: 'Barrier-03', type: 'Barrier Arm', status: 'Offline', heartbeat: '10:24:32' },
  ];
  public readonly auditTrail = [
    { time: '10:25:12', user: 'John Doe', action: 'Acknowledged incident' },
    { time: '10:31:05', user: 'John Doe', action: 'Assigned to Security Team' },
    { time: '11:02:18', user: 'Sarah Kim', action: 'Status changed to In Progress' },
  ];

  public readonly relatedAlerts = ['System', 'Camera CAM-03', 'Access Control', 'Gate System'];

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

  public openContainer(): void {
    this.router.navigate(['/inventory/container', this.relatedInfo().containerNo]);
  }
  public openTask(): void {
    this.router.navigate(['/tasks']);
  }
  public openTruck(): void {
    this.showToast(`Truck ${this.relatedInfo().truckNo}: driver ${this.relatedInfo().driverName}.`);
  }

  public prevMedia(): void {
    this.selectedMediaIndex.update((i) => (i + this.mediaList.length - 1) % this.mediaList.length);
  }
  public nextMedia(): void {
    this.selectedMediaIndex.update((i) => (i + 1) % this.mediaList.length);
  }

  public backToDashboard(): void {
    this.router.navigate(['/alerts/list']);
  }

  public assignIncident(): void {
    this.dialogs.open({ kind: 'assign', ref: 'Incident' });
  }

  public acknowledgeIncident(): void {
    this.dialogs.open({ kind: 'ack', ref: 'Incident', done: () => this.incident.update((inc) => ({ ...inc, status: 'Acknowledged' })) });
  }

  public resolveIncident(): void {
    this.dialogs.open({ kind: 'resolve', ref: 'Incident', done: () => this.incident.update((inc) => ({ ...inc, status: 'Resolved' })) });
  }

  private showToast(msg: string): void {
    this.toastMessage.set(msg);
    setTimeout(() => this.toastMessage.set(''), 3000);
  }
}
