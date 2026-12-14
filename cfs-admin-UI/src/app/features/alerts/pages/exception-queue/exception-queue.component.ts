import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { LocalizationService } from 'app/core/services/localization.service';
import { PaginationComponent } from 'shared/components/molecules/pagination/pagination.component';
import { TranslatePipe } from 'shared/pipes';
import { ExceptionCategoryPill, ExceptionItem } from './exception-queue.models';

@Component({
  selector: 'app-exception-queue',
  standalone: true,
  imports: [CommonModule, FormsModule, PaginationComponent, TranslatePipe],
  templateUrl: './exception-queue.component.html',
  styleUrls: ['./exception-queue.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExceptionQueueComponent {
  private readonly router = inject(Router);
  private readonly i18n = inject(LocalizationService);

  // Active Category Pill
  public readonly selectedCategory = signal<string>('all');

  // Category Pills matching the mockup
  public readonly categoryPills: ExceptionCategoryPill[] = [
    { id: 'all', label: 'COMMON.ALL', count: 43, bgClass: 'bg-white dark:bg-slate-800', textClass: 'text-slate-700 dark:text-slate-200', borderClass: 'border-slate-200 dark:border-slate-700 hover:bg-slate-50' },
    { id: 'unmatched', label: 'ALERTS.TYPE_UNMATCHED_OCR', count: 18, bgClass: 'bg-amber-50 dark:bg-amber-950/40', textClass: 'text-amber-800 dark:text-amber-300', borderClass: 'border-amber-200/80 dark:border-amber-800/60' },
    { id: 'departure', label: 'ALERTS.TYPE_WRONG_DEPARTURE', count: 8, bgClass: 'bg-rose-50 dark:bg-rose-950/40', textClass: 'text-rose-700 dark:text-rose-300', borderClass: 'border-rose-200/80 dark:border-rose-800/60' },
    { id: 'hold', label: 'ALERTS.TYPE_HOLD_VIOLATION', count: 12, bgClass: 'bg-amber-50 dark:bg-amber-950/40', textClass: 'text-amber-900 dark:text-amber-300', borderClass: 'border-amber-200/80 dark:border-amber-800/60' },
    { id: 'sensor', label: 'ALERTS.TYPE_SENSOR_MISMATCH', count: 10, bgClass: 'bg-sky-50 dark:bg-sky-950/40', textClass: 'text-sky-800 dark:text-sky-300', borderClass: 'border-sky-200/80 dark:border-sky-800/60' },
    { id: 'gps', label: 'ALERTS.TYPE_GPS_LOW_CONF', count: 6, bgClass: 'bg-slate-100 dark:bg-slate-800', textClass: 'text-slate-700 dark:text-slate-300', borderClass: 'border-slate-200 dark:border-slate-700' },
    { id: 'api', label: 'ALERTS.TYPE_API_FAILURE', count: 6, bgClass: 'bg-amber-50 dark:bg-amber-950/40', textClass: 'text-amber-800 dark:text-amber-300', borderClass: 'border-amber-200/80 dark:border-amber-800/60' },
  ];

  // Dropdown Filter Signals
  public readonly selectedTimeRange = signal<string>('Last 24 Hours');
  public readonly selectedExceptionType = signal<string>('All Types');
  public readonly selectedEntity = signal<string>('All Entities');
  public readonly selectedSite = signal<string>('All Sites');
  public readonly selectedStatus = signal<string>('All Statuses');
  public readonly selectedSeverity = signal<string>('All Severities');
  public readonly searchQuery = signal<string>('');

  // Dropdown Options
  public readonly timeRangeOptions = ['Last 1 Hour', 'Last 6 Hours', 'Last 24 Hours', 'Last 7 Days', 'Last 30 Days'];
  public readonly exceptionTypeOptions = [
    'All Types',
    'Unmatched OCR',
    'Wrong Departure',
    'Hold Violation',
    'Sensor Mismatch',
    'GPS Low Confidence',
    'API Integration Failure',
  ];
  public readonly entityOptions = ['All Entities', 'GESU1234567', 'MTR-2841', 'TCLU9876543', 'GESU7654321', 'TRK-7789', 'TOS-GW-01'];
  public readonly siteOptions = ['All Sites', 'SIN', 'PKL', 'HQ'];
  public readonly statusOptions = ['All Statuses', 'Open', 'In Progress', 'Acknowledged', 'Resolved'];
  public readonly severityOptions = ['All Severities', 'Critical', 'High', 'Medium', 'Low'];

  // Master Exceptions list matching the mockup
  public readonly masterExceptions = signal<ExceptionItem[]>([
    {
      id: 'EX-01',
      time: '10:18',
      type: 'Unmatched OCR',
      typeIcon: 'unmatched',
      details: 'CON-GESU1234567 OCR mismatch (H)',
      entity: 'GESU1234567',
      site: 'SIN',
      severity: 'Critical',
      status: 'Open',
    },
    {
      id: 'EX-02',
      time: '09:56',
      type: 'Wrong Departure',
      typeIcon: 'departure',
      details: 'Truck left without outbound approval',
      entity: 'MTR-2841',
      site: 'PKL',
      severity: 'High',
      status: 'Open',
    },
    {
      id: 'EX-03',
      time: '09:42',
      type: 'Hold Violation',
      typeIcon: 'hold',
      details: 'Container moved while on hold',
      entity: 'TCLU9876543',
      site: 'SIN',
      severity: 'High',
      status: 'In Progress',
    },
    {
      id: 'EX-04',
      time: '09:30',
      type: 'Sensor Mismatch',
      typeIcon: 'sensor',
      details: 'Weight 28.5T vs Yard record 24.1T',
      entity: 'GESU7654321',
      site: 'SIN',
      severity: 'Medium',
      status: 'Open',
    },
    {
      id: 'EX-05',
      time: '09:15',
      type: 'GPS Low Confidence',
      typeIcon: 'gps',
      details: 'GPS signal < 50% confidence',
      entity: 'TRK-7789',
      site: 'SIN',
      severity: 'Medium',
      status: 'Open',
    },
    {
      id: 'EX-06',
      time: '08:48',
      type: 'API Integration Failure',
      typeIcon: 'api',
      details: 'TOS API timeout (502)',
      entity: 'TOS-GW-01',
      site: 'HQ',
      severity: 'Critical',
      status: 'Open',
    },
  ]);

  // Pagination (like gate event page)
  public readonly currentPage = signal<number>(1);
  public readonly pageSize = signal<number>(10);
  public readonly pageSizeOptions = [10, 15, 25, 50, 100];

  // Toast
  public readonly toastMessage = signal<string>('');

  // Filtered dataset
  public readonly filteredExceptions = computed<ExceptionItem[]>(() => {
    let list = this.masterExceptions();
    const cat = this.selectedCategory();
    const q = this.searchQuery().trim().toLowerCase();
    const type = this.selectedExceptionType();
    const ent = this.selectedEntity();
    const site = this.selectedSite();
    const stat = this.selectedStatus();
    const sev = this.selectedSeverity();

    // Category Pill filter
    if (cat !== 'all') {
      if (cat === 'unmatched') list = list.filter((e) => e.type.includes('Unmatched'));
      else if (cat === 'departure') list = list.filter((e) => e.type.includes('Departure'));
      else if (cat === 'hold') list = list.filter((e) => e.type.includes('Hold'));
      else if (cat === 'sensor') list = list.filter((e) => e.type.includes('Sensor'));
      else if (cat === 'gps') list = list.filter((e) => e.type.includes('GPS'));
      else if (cat === 'api') list = list.filter((e) => e.type.includes('API'));
    }

    // Search query
    if (q) {
      list = list.filter(
        (e) =>
          e.details.toLowerCase().includes(q) ||
          e.entity.toLowerCase().includes(q) ||
          e.type.toLowerCase().includes(q) ||
          e.site.toLowerCase().includes(q),
      );
    }

    if (type !== 'All Types') {
      list = list.filter((e) => e.type === type);
    }

    if (ent !== 'All Entities') {
      list = list.filter((e) => e.entity === ent);
    }

    if (site !== 'All Sites') {
      list = list.filter((e) => e.site === site);
    }

    if (stat !== 'All Statuses') {
      list = list.filter((e) => e.status === stat);
    }

    if (sev !== 'All Severities') {
      list = list.filter((e) => e.severity === sev);
    }

    return list;
  });

  // Paginated Exceptions for current page & page size
  public readonly paginatedExceptions = computed<ExceptionItem[]>(() => {
    const list = this.filteredExceptions();
    const page = this.currentPage();
    const size = this.pageSize();
    const start = (page - 1) * size;
    return list.slice(start, start + size);
  });

  public setCategory(catId: string): void {
    this.selectedCategory.set(catId);
    this.currentPage.set(1);
  }

  public resetFilters(): void {
    this.selectedCategory.set('all');
    this.selectedTimeRange.set('Last 24 Hours');
    this.selectedExceptionType.set('All Types');
    this.selectedEntity.set('All Entities');
    this.selectedSite.set('All Sites');
    this.selectedStatus.set('All Statuses');
    this.selectedSeverity.set('All Severities');
    this.searchQuery.set('');
    this.currentPage.set(1);
  }

  public reviewException(item: ExceptionItem): void {
    this.router.navigate(['/alerts/incident', item.id]);
  }

  public exportExceptions(): void {
    const items = this.filteredExceptions();
    const headers = [
      this.i18n.translate('ALERTS.COL_TIME'),
      this.i18n.translate('COMMON.TYPE'),
      this.i18n.translate('ALERTS.COL_DETAILS'),
      this.i18n.translate('ALERTS.COL_ENTITY'),
      this.i18n.translate('COMMON.SITE'),
      this.i18n.translate('ALERTS.COL_SEVERITY'),
      this.i18n.translate('COMMON.STATUS'),
    ];
    const rows = items.map((e) => [e.time, e.type, `"${e.details}"`, e.entity, e.site, e.severity, e.status]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `exceptions-export-${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  public optionKey(value: string): string {
    const m: Record<string, string> = {
      'Last 1 Hour': 'ALERTS.RANGE_1H',
      'Last 6 Hours': 'ALERTS.RANGE_6H',
      'Last 24 Hours': 'ALERTS.RANGE_24H',
      'Last 7 Days': 'ALERTS.RANGE_7D',
      'Last 30 Days': 'ALERTS.RANGE_30D',
      'All Types': 'ALERTS.OPT_ALL_TYPES',
      'All Entities': 'ALERTS.OPT_ALL_ENTITIES',
      'All Sites': 'COMMON.ALL_SITES',
      'All Statuses': 'ALERTS.OPT_ALL_STATUSES',
      Open: 'ALERTS.STATUS_OPEN',
      'In Progress': 'ALERTS.STATUS_IN_PROGRESS',
      Acknowledged: 'ALERTS.STATUS_ACKNOWLEDGED',
      Resolved: 'ALERTS.STATUS_RESOLVED',
      'All Severities': 'ALERTS.OPT_ALL_SEVERITIES',
      Critical: 'ALERTS.SEVERITY_CRITICAL',
      High: 'ALERTS.SEVERITY_HIGH',
      Medium: 'ALERTS.SEVERITY_MEDIUM',
      Low: 'ALERTS.SEVERITY_LOW',
    };
    return m[value] ?? '';
  }

  public saveView(): void {
    this.showToast(this.i18n.translate('ALERTS.FILTER_VIEW_SAVED'));
  }

  public backToDashboard(): void {
    this.router.navigate(['/alerts']);
  }

  private showToast(msg: string): void {
    this.toastMessage.set(msg);
    setTimeout(() => this.toastMessage.set(''), 3000);
  }
}
