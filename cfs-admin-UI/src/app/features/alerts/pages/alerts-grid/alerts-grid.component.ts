import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, HostListener, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AlertDialogs } from '../../dialogs/alert-dialogs';
import { AlertGridItem, AlertSeverity, AlertStatus } from './alerts-grid.models';

@Component({
  selector: 'app-alerts-grid',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './alerts-grid.component.html',
  styleUrls: ['./alerts-grid.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AlertsGridComponent {
  private readonly router = inject(Router);
  private readonly dialogs = inject(AlertDialogs);

  public readonly rowActions = [
    { kind: 'ack' as const, label: 'Acknowledge' },
    { kind: 'snooze' as const, label: 'Snooze' },
    { kind: 'assign' as const, label: 'Assign' },
    { kind: 'resolve' as const, label: 'Resolve' },
    { kind: 'resend' as const, label: 'Resend Notification' },
  ];

  /** Row menu (fixed position so the table's scroll area never clips it). */
  public readonly menuFor = signal<string | null>(null);
  public readonly menuPos = signal({ top: 0, left: 0 });

  @HostListener('document:click')
  public closeMenu(): void {
    this.menuFor.set(null);
  }

  public toggleMenu(id: string, e: Event): void {
    e.stopPropagation();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    this.menuPos.set({ top: r.bottom + 230 > window.innerHeight ? r.top - 4 - 214 : r.bottom + 4, left: Math.max(8, r.right - 192) });
    this.menuFor.update((cur) => (cur === id ? null : id));
  }

  public review(a: AlertGridItem): void {
    this.menuFor.set(null);
    this.dialogs.preview.set(null);
    this.router.navigate(['/alerts/incident', a.id]);
  }

  private setStatus(a: AlertGridItem, status: AlertStatus, ackBy?: string): void {
    this.masterAlerts.update((list) => list.map((x) => (x.id === a.id ? { ...x, status, ackBy: ackBy ?? x.ackBy } : x)));
  }

  public act(a: AlertGridItem, kind: 'ack' | 'snooze' | 'resolve' | 'assign' | 'resend'): void {
    this.menuFor.set(null);
    this.dialogs.open({
      kind,
      ref: a.id,
      done: () => {
        if (kind === 'ack') this.setStatus(a, 'Acknowledged', 'JD');
        else if (kind === 'resolve') this.setStatus(a, 'Resolved');
        else if (kind === 'assign') this.setStatus(a, 'In Progress');
      },
    });
  }

  public showPreview(a: AlertGridItem, e: MouseEvent): void {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    this.dialogs.preview.set({ title: `${a.alertType} Alert`, text: a.description, location: `${a.site} · ${a.sourceDevice}`, x: r.left, y: r.bottom + 6 });
  }
  public hidePreview(): void {
    this.dialogs.preview.set(null);
  }

  // Pagination Signals (like gate event page)
  public readonly currentPage = signal<number>(1);
  public readonly pageSize = signal<number>(10);
  public readonly pageSizeOptions = [10, 15, 25, 50, 100];

  // Search Query
  public readonly searchQuery = signal<string>('');

  // Dropdown Filter Signals
  public readonly selectedSeverity = signal<string>('All Severities');
  public readonly selectedAlertType = signal<string>('All Types');
  public readonly selectedModule = signal<string>('All Modules');
  public readonly selectedSourceDevice = signal<string>('All Devices');
  public readonly selectedSite = signal<string>('All Sites');
  public readonly selectedTimeRange = signal<string>('Last 24 Hours');
  public readonly selectedStatus = signal<string>('All Statuses');
  public readonly selectedAckBy = signal<string>('All Users');

  // Filter Option Lists
  public readonly severityOptions = ['All Severities', 'Critical', 'High', 'Medium', 'Low'];
  public readonly alertTypeOptions = [
    'All Types',
    'Gate Tamper',
    'Unmatched OCR',
    'Sensor Mismatch',
    'GPS Low Confidence',
    'API Failure',
    'Camera Offline',
    'Wrong Departure',
    'Hold Violation',
    'TOS Sync Error',
    'Device Heartbeat',
  ];
  public readonly moduleOptions = ['All Modules', 'Gate', 'OCR', 'Yard Sensor', 'Telematics', 'Integration', 'Device', 'Yard'];
  public readonly sourceDeviceOptions = [
    'All Devices',
    'Gate-03',
    'CAM-02',
    'WS-07',
    'TRK-8842',
    'API-GW-01',
    'CAM-11',
    'Gate-01',
    'RTG-02',
    'TOS-SVC-01',
    'EDGE-07',
  ];
  public readonly siteOptions = ['All Sites', 'Singapore', 'Port Klang', 'HQ'];
  public readonly timeRangeOptions = ['Last 1 Hour', 'Last 6 Hours', 'Last 24 Hours', 'Last 7 Days', 'Last 30 Days'];
  public readonly statusOptions = ['All Statuses', 'Open', 'In Progress', 'Acknowledged', 'Resolved'];
  public readonly ackByOptions = ['All Users', 'RK', 'JD', 'AM', 'SP', 'MK', 'Unassigned'];

  /** Filter panel: hidden until the Filters button is pressed. */
  public readonly filtersOpen = signal(false);
  public readonly filterDefs = [
    { label: 'Severity', sig: this.selectedSeverity, opts: this.severityOptions, all: 'All Severities' },
    { label: 'Alert Type', sig: this.selectedAlertType, opts: this.alertTypeOptions, all: 'All Types' },
    { label: 'Module', sig: this.selectedModule, opts: this.moduleOptions, all: 'All Modules' },
    { label: 'Source Device', sig: this.selectedSourceDevice, opts: this.sourceDeviceOptions, all: 'All Devices' },
    { label: 'Site', sig: this.selectedSite, opts: this.siteOptions, all: 'All Sites' },
    { label: 'Time Range', sig: this.selectedTimeRange, opts: this.timeRangeOptions, all: 'Last 24 Hours' },
    { label: 'Status', sig: this.selectedStatus, opts: this.statusOptions, all: 'All Statuses' },
    { label: 'Acknowledged By', sig: this.selectedAckBy, opts: this.ackByOptions, all: 'All Users' },
  ];
  public readonly activeFilterCount = computed(() => this.filterDefs.filter((f) => f.sig() !== f.all).length);

  // Master Dataset exactly matching the user mockup
  public readonly masterAlerts = signal<AlertGridItem[]>([
    {
      id: 'AL-0012487',
      time: '23 Apr 10:24',
      severity: 'Critical',
      alertType: 'Gate Tamper',
      module: 'Gate',
      description: 'Gate forced open',
      sourceDevice: 'Gate-03',
      site: 'Singapore',
      status: 'Open',
      ackBy: '-',
    },
    {
      id: 'AL-0013485',
      time: '23 Apr 10:18',
      severity: 'High',
      alertType: 'Unmatched OCR',
      module: 'OCR',
      description: 'Container OCR not matched',
      sourceDevice: 'CAM-02',
      site: 'Singapore',
      status: 'In Progress',
      ackBy: 'RK',
    },
    {
      id: 'AL-0013486',
      time: '23 Apr 10:12',
      severity: 'High',
      alertType: 'Sensor Mismatch',
      module: 'Yard Sensor',
      description: 'Weight mismatch detected',
      sourceDevice: 'WS-07',
      site: 'Port Klang',
      status: 'Acknowledged',
      ackBy: 'JD',
    },
    {
      id: 'AL-0013484',
      time: '23 Apr 10:08',
      severity: 'Medium',
      alertType: 'GPS Low Confidence',
      module: 'Telematics',
      description: 'GPS signal low confidence',
      sourceDevice: 'TRK-8842',
      site: 'Singapore',
      status: 'Open',
      ackBy: '-',
    },
    {
      id: 'AL-0012463',
      time: '23 Apr 09:56',
      severity: 'Medium',
      alertType: 'API Failure',
      module: 'Integration',
      description: 'TOS API timeout',
      sourceDevice: 'API-GW-01',
      site: 'HQ',
      status: 'Open',
      ackBy: '-',
    },
    {
      id: 'AL-0012482',
      time: '23 Apr 09:42',
      severity: 'Low',
      alertType: 'Camera Offline',
      module: 'Device',
      description: 'Camera offline',
      sourceDevice: 'CAM-11',
      site: 'Singapore',
      status: 'Resolved',
      ackBy: 'AM',
    },
    {
      id: 'AL-0012481',
      time: '23 Apr 09:30',
      severity: 'High',
      alertType: 'Wrong Departure',
      module: 'Gate',
      description: 'Truck left without approval',
      sourceDevice: 'Gate-01',
      site: 'Port Klang',
      status: 'Acknowledged',
      ackBy: 'SP',
    },
    {
      id: 'AL-0012483',
      time: '23 Apr 09:27',
      severity: 'Medium',
      alertType: 'Hold Violation',
      module: 'Yard',
      description: 'Container moved while on hold',
      sourceDevice: 'RTG-02',
      site: 'Singapore',
      status: 'Open',
      ackBy: '-',
    },
    {
      id: 'AL-0012480',
      time: '23 Apr 09:21',
      severity: 'Medium',
      alertType: 'TOS Sync Error',
      module: 'Integration',
      description: 'TOS sync failed (retrying)',
      sourceDevice: 'TOS-SVC-01',
      site: 'HQ',
      status: 'In Progress',
      ackBy: '-',
    },
    {
      id: 'AL-0012479',
      time: '23 Apr 09:15',
      severity: 'Low',
      alertType: 'Device Heartbeat',
      module: 'Device',
      description: 'No heartbeat from device',
      sourceDevice: 'EDGE-07',
      site: 'Port Klang',
      status: 'Resolved',
      ackBy: 'MK',
    },
  ]);

  // Selected Row IDs
  public readonly selectedAlertIds = signal<Set<string>>(new Set<string>());

  // Computed Filtered Alerts
  public readonly filteredAlerts = computed<AlertGridItem[]>(() => {
    let list = this.masterAlerts();
    const q = this.searchQuery().trim().toLowerCase();
    const sev = this.selectedSeverity();
    const type = this.selectedAlertType();
    const mod = this.selectedModule();
    const dev = this.selectedSourceDevice();
    const site = this.selectedSite();
    const status = this.selectedStatus();
    const ack = this.selectedAckBy();

    if (q) {
      list = list.filter(
        (a) =>
          a.id.toLowerCase().includes(q) ||
          a.description.toLowerCase().includes(q) ||
          a.alertType.toLowerCase().includes(q) ||
          a.module.toLowerCase().includes(q) ||
          a.sourceDevice.toLowerCase().includes(q) ||
          a.site.toLowerCase().includes(q) ||
          a.ackBy.toLowerCase().includes(q),
      );
    }

    if (sev !== 'All Severities') {
      list = list.filter((a) => a.severity === sev);
    }

    if (type !== 'All Types') {
      list = list.filter((a) => a.alertType === type);
    }

    if (mod !== 'All Modules') {
      list = list.filter((a) => a.module === mod);
    }

    if (dev !== 'All Devices') {
      list = list.filter((a) => a.sourceDevice === dev);
    }

    if (site !== 'All Sites') {
      list = list.filter((a) => a.site === site);
    }

    if (status !== 'All Statuses') {
      list = list.filter((a) => a.status === status);
    }

    if (ack !== 'All Users') {
      if (ack === 'Unassigned') {
        list = list.filter((a) => a.ackBy === '-' || !a.ackBy);
      } else {
        list = list.filter((a) => a.ackBy === ack);
      }
    }

    return list;
  });

  // Paginated Alerts matching the current page and page size
  public readonly paginatedAlerts = computed<AlertGridItem[]>(() => {
    const list = this.filteredAlerts();
    const page = this.currentPage();
    const size = this.pageSize();
    const start = (page - 1) * size;
    return list.slice(start, start + size);
  });

  public readonly isAllSelected = computed<boolean>(() => {
    const list = this.filteredAlerts();
    if (list.length === 0) return false;
    const selected = this.selectedAlertIds();
    return list.every((a) => selected.has(a.id));
  });

  public toggleSelectAll(): void {
    const all = this.isAllSelected();
    const newSet = new Set<string>(this.selectedAlertIds());
    const list = this.filteredAlerts();

    if (all) {
      list.forEach((a) => newSet.delete(a.id));
    } else {
      list.forEach((a) => newSet.add(a.id));
    }
    this.selectedAlertIds.set(newSet);
  }

  public toggleSelect(id: string): void {
    const set = new Set<string>(this.selectedAlertIds());
    if (set.has(id)) {
      set.delete(id);
    } else {
      set.add(id);
    }
    this.selectedAlertIds.set(set);
  }

  public resetFilters(): void {
    this.searchQuery.set('');
    this.selectedSeverity.set('All Severities');
    this.selectedAlertType.set('All Types');
    this.selectedModule.set('All Modules');
    this.selectedSourceDevice.set('All Devices');
    this.selectedSite.set('All Sites');
    this.selectedTimeRange.set('Last 24 Hours');
    this.selectedStatus.set('All Statuses');
    this.selectedAckBy.set('All Users');
    this.currentPage.set(1);
  }

  public exportAlerts(): void {
    const alerts = this.filteredAlerts();
    const headers = ['Alert ID', 'Time', 'Severity', 'Alert Type', 'Module', 'Description', 'Source Device', 'Site', 'Status', 'Ack By'];
    const rows = alerts.map((a) => [a.id, a.time, a.severity, a.alertType, a.module, `"${a.description}"`, a.sourceDevice, a.site, a.status, a.ackBy]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `alerts-grid-export-${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  public backToDashboard(): void {
    this.router.navigate(['/alerts']);
  }
}
