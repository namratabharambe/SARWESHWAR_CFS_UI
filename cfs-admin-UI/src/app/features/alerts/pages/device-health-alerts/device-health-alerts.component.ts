import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { LocalizationService } from 'app/core/services/localization.service';
import { TranslatePipe } from 'shared/pipes';
import { DeviceHealthItem, DeviceHealthKpi } from './device-health-alerts.models';

@Component({
  selector: 'app-device-health-alerts',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslatePipe],
  templateUrl: './device-health-alerts.component.html',
  styleUrls: ['./device-health-alerts.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeviceHealthAlertsComponent {
  private readonly router = inject(Router);
  private readonly i18n = inject(LocalizationService);

  // Top header filters
  public readonly selectedSite = signal<string>('All Sites');
  public readonly selectedTimeRange = signal<string>('Last 24 Hours');
  public readonly siteOptions = ['All Sites', 'Singapore', 'Port Klang'];
  public readonly timeRangeOptions = ['Last 1 Hour', 'Last 6 Hours', 'Last 24 Hours', 'Last 7 Days', 'Last 30 Days'];

  // Top KPIs matching mockup
  public readonly kpis = signal<DeviceHealthKpi>({
    critical: 8,
    criticalTrend: '↓ 33%',
    high: 12,
    highTrend: '↓ 14%',
    medium: 26,
    mediumTrend: '↑ 8%',
    low: 102,
    lowTrend: '↑ 5%',
    total: 148,
    totalTrend: '↑ 2%',
  });

  // Filter bar signals
  public readonly searchQuery = signal<string>('');
  public readonly selectedDeviceType = signal<string>('All Device Types');
  public readonly selectedStatus = signal<string>('All Statuses');
  public readonly selectedSeverity = signal<string>('All Severities');

  public readonly deviceTypeOptions = ['All Device Types', 'Camera', 'Edge Box', 'GPS', 'Tablet'];
  public readonly statusOptions = ['All Statuses', 'Offline', 'Disconnected', 'Degraded', 'Online'];
  public readonly severityOptions = ['All Severities', 'Critical', 'High', 'Medium', 'Low'];

  // Master device health items matching the mockup
  public readonly masterItems = signal<DeviceHealthItem[]>([
    {
      id: 'DEV-01',
      time: '10:24:18',
      date: '23 Apr 2024',
      deviceType: 'Camera',
      deviceId: 'CAM-11 (Gate)',
      deviceSubLocation: 'Gate Zone A',
      issue: 'Camera Offline',
      details: 'No video stream received for 15 minutes',
      severity: 'Critical',
      site: 'Singapore',
      siteSubLocation: 'Gate-03',
      status: 'Offline',
    },
    {
      id: 'DEV-02',
      time: '10:18:42',
      date: '23 Apr 2024',
      deviceType: 'Edge Box',
      deviceId: 'EB-03',
      deviceSubLocation: 'Yard Control Center',
      issue: 'Edge Box Disconnected',
      details: 'Lost connection to central system',
      severity: 'High',
      site: 'Port Klang',
      siteSubLocation: 'Yard Node 3',
      status: 'Disconnected',
    },
    {
      id: 'DEV-03',
      time: '09:56:27',
      date: '23 Apr 2024',
      deviceType: 'GPS',
      deviceId: 'TRK-7789',
      deviceSubLocation: 'Yard Truck',
      issue: 'GPS Degraded',
      details: 'Signal low confidence (42%)',
      severity: 'Medium',
      site: 'Singapore',
      siteSubLocation: 'RTG Zone B',
      status: 'Degraded',
    },
    {
      id: 'DEV-04',
      time: '09:42:11',
      date: '23 Apr 2024',
      deviceType: 'Tablet',
      deviceId: 'TAB-05',
      deviceSubLocation: 'Gate Operator',
      issue: 'Tablet Battery Low',
      details: 'Battery at 12%',
      severity: 'Low',
      site: 'Singapore',
      siteSubLocation: 'Gate-01',
      status: 'Online',
    },
    {
      id: 'DEV-05',
      time: '09:30:03',
      date: '23 Apr 2024',
      deviceType: 'Camera',
      deviceId: 'CAM-02',
      deviceSubLocation: 'Yard Zone C',
      issue: 'Intermittent Video Loss',
      details: 'Video stream unstable (3 drops in 10 min)',
      severity: 'High',
      site: 'Port Klang',
      siteSubLocation: 'Yard C-02',
      status: 'Degraded',
    },
    {
      id: 'DEV-06',
      time: '09:15:27',
      date: '23 Apr 2024',
      deviceType: 'Edge Box',
      deviceId: 'EB-07',
      deviceSubLocation: 'RTG Control',
      issue: 'High CPU Utilization',
      details: 'CPU at 92% for last 10 minutes',
      severity: 'Medium',
      site: 'Singapore',
      siteSubLocation: 'RTG-07',
      status: 'Online',
    },
    {
      id: 'DEV-07',
      time: '08:48:21',
      date: '23 Apr 2024',
      deviceType: 'GPS',
      deviceId: 'TRK-7760',
      deviceSubLocation: 'Yard Truck',
      issue: 'GPS Signal Lost',
      details: 'No GPS signal for 6 minutes',
      severity: 'Critical',
      site: 'Singapore',
      siteSubLocation: 'Truck Lane 2',
      status: 'Offline',
    },
    {
      id: 'DEV-08',
      time: '08:32:09',
      date: '23 Apr 2024',
      deviceType: 'Camera',
      deviceId: 'CAM-08',
      deviceSubLocation: 'Berth Zone',
      issue: 'Camera Lens Obstructed',
      details: 'Image quality below threshold',
      severity: 'Medium',
      site: 'Port Klang',
      siteSubLocation: 'Berth B-01',
      status: 'Online',
    },
  ]);

  // Toast
  public readonly toastMessage = signal<string>('');

  // Pagination
  public readonly currentPage = signal<number>(1);
  public readonly pageSize = signal<number>(10);
  public readonly pageSizeOptions = [10, 25, 50];

  // Computed filtered dataset
  public readonly filteredItems = computed<DeviceHealthItem[]>(() => {
    let list = this.masterItems();
    const q = this.searchQuery().trim().toLowerCase();
    const type = this.selectedDeviceType();
    const stat = this.selectedStatus();
    const sev = this.selectedSeverity();
    const site = this.selectedSite();

    if (q) {
      list = list.filter(
        (i) =>
          i.deviceId.toLowerCase().includes(q) ||
          i.deviceType.toLowerCase().includes(q) ||
          i.issue.toLowerCase().includes(q) ||
          i.details.toLowerCase().includes(q) ||
          i.site.toLowerCase().includes(q) ||
          i.siteSubLocation.toLowerCase().includes(q),
      );
    }

    if (type !== 'All Device Types') {
      list = list.filter((i) => i.deviceType === type);
    }

    if (stat !== 'All Statuses') {
      list = list.filter((i) => i.status === stat);
    }

    if (sev !== 'All Severities') {
      list = list.filter((i) => i.severity === sev);
    }

    if (site !== 'All Sites') {
      list = list.filter((i) => i.site === site);
    }

    return list;
  });

  public resetFilters(): void {
    this.searchQuery.set('');
    this.selectedDeviceType.set('All Device Types');
    this.selectedStatus.set('All Statuses');
    this.selectedSeverity.set('All Severities');
    this.selectedSite.set('All Sites');
    this.currentPage.set(1);
    this.showToast(this.i18n.translate('ALERTS.FILTERS_RESET'));
  }

  public investigate(item: DeviceHealthItem): void {
    this.showToast(`${this.i18n.translate('ALERTS.OPENING_DIAGNOSTICS')} ${item.deviceId} (${item.issue})...`);
    this.router.navigate(['/alerts/incident', item.id]);
  }

  public optionKey(value: string): string {
    const m: Record<string, string> = {
      'All Sites': 'COMMON.ALL_SITES',
      'Last 1 Hour': 'ALERTS.RANGE_1H',
      'Last 6 Hours': 'ALERTS.RANGE_6H',
      'Last 24 Hours': 'ALERTS.RANGE_24H',
      'Last 7 Days': 'ALERTS.RANGE_7D',
      'Last 30 Days': 'ALERTS.RANGE_30D',
      'All Device Types': 'ALERTS.OPT_ALL_DEVICE_TYPES',
      Camera: 'ALERTS.DEVICE_CAMERA',
      'Edge Box': 'ALERTS.DEVICE_EDGE_BOX',
      GPS: 'ALERTS.DEVICE_GPS',
      Tablet: 'ALERTS.DEVICE_TABLET',
      'All Statuses': 'ALERTS.OPT_ALL_STATUSES',
      Offline: 'ALERTS.STATUS_OFFLINE',
      Disconnected: 'ALERTS.STATUS_DISCONNECTED',
      Degraded: 'ALERTS.STATUS_DEGRADED',
      Online: 'ALERTS.STATUS_ONLINE',
      'All Severities': 'ALERTS.OPT_ALL_SEVERITIES',
      Critical: 'ALERTS.SEVERITY_CRITICAL',
      High: 'ALERTS.SEVERITY_HIGH',
      Medium: 'ALERTS.SEVERITY_MEDIUM',
      Low: 'ALERTS.SEVERITY_LOW',
    };
    return m[value] ?? '';
  }

  public backToDashboard(): void {
    this.router.navigate(['/alerts']);
  }

  private showToast(msg: string): void {
    this.toastMessage.set(msg);
    setTimeout(() => this.toastMessage.set(''), 3000);
  }
}
