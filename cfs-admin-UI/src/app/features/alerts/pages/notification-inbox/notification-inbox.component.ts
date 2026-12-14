import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { LocalizationService } from 'app/core/services/localization.service';
import { TranslatePipe } from 'shared/pipes';
import { NotificationSeverity, SystemNotification } from './notification-inbox.models';

@Component({
  selector: 'app-notification-inbox',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslatePipe],
  templateUrl: './notification-inbox.component.html',
  styleUrls: ['./notification-inbox.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotificationInboxComponent {
  private readonly router = inject(Router);
  private readonly i18n = inject(LocalizationService);

  // User Profile
  public readonly userName = signal<string>('John Doe');
  public readonly userRole = signal<string>('Operations Manager');
  public readonly userInitials = signal<string>('JD');

  // Filter Signals
  public readonly selectedType = signal<string>('All Types');
  public readonly selectedSeverity = signal<string>('All Severities');
  public readonly selectedModule = signal<string>('All Modules');
  public readonly selectedSite = signal<string>('All Sites');
  public readonly selectedTimeRange = signal<string>('Last 24 Hours');

  // Filter Options
  public readonly typeOptions = ['All Types', 'Gate Tamper', 'Unmatched OCR', 'Camera Offline', 'Incident Assigned', 'API Timeout', 'Sensor Reconnect', 'Unauthorized Movement', 'Schedule Update'];
  public readonly severityOptions = ['All Severities', 'CRITICAL', 'HIGH', 'MEDIUM', 'INFO'];
  public readonly moduleOptions = ['All Modules', 'Gates', 'OCR', 'CCTV', 'Incidents', 'Integration', 'Yard Sensors', 'System'];
  public readonly siteOptions = ['All Sites', 'Singapore', 'Port Klang', 'HQ'];
  public readonly timeRangeOptions = ['Last 1 Hour', 'Last 6 Hours', 'Last 24 Hours', 'Last 7 Days', 'Last 30 Days'];

  // Master Notifications matching the mockup
  public readonly notifications = signal<SystemNotification[]>([
    {
      id: 'notif-01',
      type: 'alert',
      title: 'Gate tamper alert at Gate-03',
      severity: 'CRITICAL',
      site: 'Singapore',
      details: 'Unauthorized access attempt detected at Gate-03. Security lock engaged automatically.',
      time: '2 minutes ago',
      read: false,
      module: 'Gates',
    },
    {
      id: 'notif-02',
      type: 'ocr',
      title: 'Unmatched OCR: GESU1234567',
      severity: 'HIGH',
      site: 'Singapore',
      details: 'Container OCR not matched with expected booking. Please verify container details.',
      time: '8 minutes ago',
      read: false,
      module: 'OCR',
    },
    {
      id: 'notif-03',
      type: 'camera',
      title: 'Camera CAM-11 is offline',
      severity: 'MEDIUM',
      site: 'Port Klang',
      details: 'Video feed from CAM-11 is unavailable. Check device status and network connectivity.',
      time: '15 minutes ago',
      read: false,
      module: 'CCTV',
    },
    {
      id: 'notif-04',
      type: 'incident',
      title: 'Incident INC-20240423-0017 assigned',
      severity: 'INFO',
      site: 'Singapore',
      details: 'Incident INC-20240423-0017 has been assigned to Operations Team.',
      time: '32 minutes ago',
      read: false,
      module: 'Incidents',
    },
    {
      id: 'notif-05',
      type: 'api',
      title: 'TOS API timeout (S02)',
      severity: 'HIGH',
      site: 'HQ',
      details: 'TOS API request timed out (S02). Retry will be attempted automatically.',
      time: '1 hour ago',
      read: false,
      module: 'Integration',
    },
    {
      id: 'notif-06',
      type: 'sensor',
      title: 'Yard Sensor WS-07 reconnected',
      severity: 'INFO',
      site: 'Port Klang',
      details: 'Yard sensor WS-07 is back online and reporting normally.',
      time: '1 hour ago',
      read: false,
      module: 'Yard Sensors',
    },
    {
      id: 'notif-07',
      type: 'movement',
      title: 'Container moved without approval',
      severity: 'MEDIUM',
      site: 'Singapore',
      details: 'Container RTG-02 moved from Block B4 to B5 without approved work order.',
      time: '2 hours ago',
      read: false,
      module: 'System',
    },
    {
      id: 'notif-08',
      type: 'system',
      title: 'System schedule update completed',
      severity: 'INFO',
      site: 'HQ',
      details: 'Daily automation schedule has been updated successfully (Version 2.4.1).',
      time: '3 hours ago',
      read: false,
      module: 'System',
    },
    {
      id: 'notif-09',
      type: 'alert',
      title: 'High temperature warning on Reefer R-104',
      severity: 'CRITICAL',
      site: 'Singapore',
      details: 'Reefer temperature exceeds -18°C setpoint (+4.2°C logged). Immediate technician inspection required.',
      time: '3.5 hours ago',
      read: false,
      module: 'Yard Sensors',
    },
    {
      id: 'notif-10',
      type: 'camera',
      title: 'Optical lane occlusion CAM-04',
      severity: 'MEDIUM',
      site: 'Port Klang',
      details: 'Camera lens at Inbound Lane 4 reported blurred feed due to heavy condensation.',
      time: '4 hours ago',
      read: true,
      module: 'CCTV',
    },
    {
      id: 'notif-11',
      type: 'ocr',
      title: 'Container Seal Mismatch: CMAU9821441',
      severity: 'HIGH',
      site: 'Singapore',
      details: 'Physical bolt seal detected differs from manifest electronic seal number.',
      time: '5 hours ago',
      read: false,
      module: 'OCR',
    },
    {
      id: 'notif-12',
      type: 'alert',
      title: 'Barrier Gate Arm Forced: Gate-01',
      severity: 'CRITICAL',
      site: 'Port Klang',
      details: 'Inbound boom barrier gate arm forced past safety detent. Mechanical sensor triggered.',
      time: '6 hours ago',
      read: true,
      module: 'Gates',
    },
    {
      id: 'notif-13',
      type: 'api',
      title: 'Customs EDI Gateway Latency Spike',
      severity: 'MEDIUM',
      site: 'HQ',
      details: 'Outbound declaration clearance latency reached 4.8 seconds. Monitoring queue backlog.',
      time: '7 hours ago',
      read: true,
      module: 'Integration',
    },
    {
      id: 'notif-14',
      type: 'incident',
      title: 'Incident INC-20240423-0009 resolved',
      severity: 'INFO',
      site: 'Singapore',
      details: 'Gate-02 weighbridge calibration verification marked resolved by Chief Inspector.',
      time: '8 hours ago',
      read: true,
      module: 'Incidents',
    },
    {
      id: 'notif-15',
      type: 'system',
      title: 'Automated Backup Archived to Cloud',
      severity: 'INFO',
      site: 'HQ',
      details: 'Nightly CFS transaction journal successfully encrypted and uploaded to cold storage.',
      time: '9 hours ago',
      read: true,
      module: 'System',
    },
    {
      id: 'notif-16',
      type: 'movement',
      title: 'Hazardous cargo moved to buffer bay',
      severity: 'HIGH',
      site: 'Singapore',
      details: 'DG Class 3 container MSKU5510291 shifted to designated spill containment bay.',
      time: '11 hours ago',
      read: true,
      module: 'System',
    },
  ]);

  // Toast
  public readonly toastMessage = signal<string>('');

  // Unread badge count
  public readonly unreadCount = computed<number>(() => {
    return this.notifications().filter((n) => !n.read).length;
  });

  // Filtered dataset
  public readonly filteredNotifications = computed<SystemNotification[]>(() => {
    let list = this.notifications();
    const type = this.selectedType();
    const sev = this.selectedSeverity();
    const mod = this.selectedModule();
    const site = this.selectedSite();

    if (sev !== 'All Severities') {
      list = list.filter((n) => n.severity === sev);
    }
    if (mod !== 'All Modules') {
      list = list.filter((n) => n.module === mod);
    }
    if (site !== 'All Sites') {
      list = list.filter((n) => n.site === site);
    }

    return list;
  });

  // Pagination (like gate event page and alerts grid)
  public readonly currentPage = signal<number>(1);
  public readonly pageSize = signal<number>(10);
  public readonly pageSizeOptions = [10, 15, 25, 50, 100];

  // Paginated dataset
  public readonly paginatedNotifications = computed<SystemNotification[]>(() => {
    const list = this.filteredNotifications();
    const page = this.currentPage();
    const size = this.pageSize();
    const start = (page - 1) * size;
    return list.slice(start, start + size);
  });

  public markAllRead(): void {
    this.notifications.update((items) => items.map((n) => ({ ...n, read: true })));
    this.showToast(this.i18n.translate('ALERTS.ALL_NOTIFS_READ'));
  }

  public optionKey(value: string): string {
    return value === 'All Types' ? 'ALERTS.OPT_ALL_TYPES' : '';
  }

  public toggleRead(item: SystemNotification): void {
    this.notifications.update((items) =>
      items.map((n) => (n.id === item.id ? { ...n, read: !n.read } : n)),
    );
  }

  public openNotification(item: SystemNotification): void {
    this.toggleRead(item); // the Incident page was removed
  }

  public backToDashboard(): void {
    this.router.navigate(['/alerts']);
  }

  private showToast(msg: string): void {
    this.toastMessage.set(msg);
    setTimeout(() => this.toastMessage.set(''), 3000);
  }
}
