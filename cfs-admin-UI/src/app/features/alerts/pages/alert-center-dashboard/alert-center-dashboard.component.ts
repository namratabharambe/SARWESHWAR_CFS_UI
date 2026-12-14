import { CommonModule, Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs/operators';
import { LocalizationService } from 'app/core/services/localization.service';
import { TranslatePipe } from 'shared/pipes';
import { DonutChartComponent } from '../../components/donut-chart/donut-chart.component';
import { AlertCenterNavItem, AlertKpiSummary, DonutSegment } from '../../alerts.models';
import { AlertDialogsComponent } from '../../dialogs/alert-dialogs';
import { AlertsGridComponent } from '../alerts-grid/alerts-grid.component';
import { NotificationRulesComponent } from '../notification-rules/notification-rules.component';
import { ExceptionQueueComponent } from '../exception-queue/exception-queue.component';
import { NotificationInboxComponent } from '../notification-inbox/notification-inbox.component';
import { DeviceHealthAlertsComponent } from '../device-health-alerts/device-health-alerts.component';

@Component({
  selector: 'app-alert-center-dashboard',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    TranslatePipe,
    DonutChartComponent,
    AlertsGridComponent,
    NotificationRulesComponent,
    ExceptionQueueComponent,
    NotificationInboxComponent,
    DeviceHealthAlertsComponent,
    AlertDialogsComponent,
  ],
  templateUrl: './alert-center-dashboard.component.html',
  styleUrls: ['./alert-center-dashboard.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AlertCenterDashboardComponent implements OnInit {
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly i18n = inject(LocalizationService);

  // Top Filter Signals
  public readonly selectedClient = signal<string>('Global Logistics Ltd');
  public readonly selectedSite = signal<string>('All Sites');
  public readonly selectedTimeRange = signal<string>('Last 24 Hours');

  public readonly clientOptions = ['Global Logistics Ltd', 'TransWorld CFS', 'OceanBridge Terminals'];
  public readonly siteOptions = ['All Sites', 'Site A – Main Terminal', 'Site B – North Yard', 'Site C – Empty Depot'];
  public readonly timeRangeOptions = ['Last 1 Hour', 'Last 6 Hours', 'Last 24 Hours', 'Last 7 Days', 'Last 30 Days'];

  // Top Navigation Bar matching the new mockup
  public readonly navItems: AlertCenterNavItem[] = [
    { id: 'alerts-grid', label: 'ALERTS.NAV_ALERTS_GRID', route: '/alerts/list', icon: 'grid' },
    { id: 'notification-inbox', label: 'ALERTS.NAV_NOTIFICATION_INBOX', route: '/alerts/inbox', icon: 'inbox' },
  ];

  public readonly activeNavId = signal<string>('alerts-grid');
  /** Page title: the name of the open page, the same names as the top-bar tabs. */
  private readonly titles: Record<string, string> = {
    'alerts-grid': 'ALERTS.TITLE_ALERTS', 'incident-detail': 'ALERTS.TITLE_INCIDENTS', 'alarm-center': 'ALERTS.TITLE_ALARMS', 'notification-inbox': 'ALERTS.TITLE_INBOX', 'escalation-workflow': 'ALERTS.TITLE_ESCALATION',
  };
  public readonly pageTitle = computed(() => this.i18n.translate(this.titles[this.activeNavId()] ?? 'ALERTS.TITLE_ALERT_CENTER'));

  // KPI Summary
  public readonly kpis = signal<AlertKpiSummary>({
    critical: 128,
    criticalTrend: '↓ 12%',
    criticalTrendDown: true,
    high: 286,
    highTrend: '↓ 3%',
    highTrendDown: true,
    medium: 412,
    mediumTrend: '↑ 8%',
    mediumTrendUp: true,
    low: 195,
    lowTrend: '↓ 12%',
    lowTrendDown: true,
    total: 1021,
    totalTrend: '↑ 6%',
    totalTrendUp: true,
  });

  // By Source Segments
  public readonly sourceSegments = signal<DonutSegment[]>([
    { label: 'ALERTS.SOURCE_CAMERAS_OCR', value: 327, percent: 32, color: '#1e40af' },
    { label: 'ALERTS.SOURCE_GATE_DEVICES', value: 215, percent: 21, color: '#0284c7' },
    { label: 'ALERTS.SOURCE_YARD_SENSORS', value: 133, percent: 15, color: '#64748b' },
    { label: 'ALERTS.SOURCE_GPS_TELEMATICS', value: 122, percent: 12, color: '#8b5cf6' },
    { label: 'ALERTS.SOURCE_EDGEBLOX_IOT', value: 102, percent: 10, color: '#f97316' },
    { label: 'ALERTS.SOURCE_SYSTEM_API', value: 102, percent: 10, color: '#94a3b8' },
  ]);

  // By Status Segments
  public readonly statusSegments = signal<DonutSegment[]>([
    { label: 'ALERTS.STATUS_OPEN', value: 429, percent: 42, color: '#ef4444' },
    { label: 'ALERTS.STATUS_ACKNOWLEDGED', value: 286, percent: 28, color: '#0284c7' },
    { label: 'ALERTS.STATUS_IN_PROGRESS', value: 134, percent: 13, color: '#eab308' },
    { label: 'ALERTS.STATUS_RESOLVED', value: 122, percent: 12, color: '#10b981' },
  ]);

  // SLA Compliance Segments
  public readonly slaSegments = signal<DonutSegment[]>([
    { label: 'ALERTS.WITHIN_SLA', percent: 78, color: '#10b981' },
    { label: 'ALERTS.BREACHED', percent: 16, color: '#f87171' },
    { label: 'ALERTS.AT_RISK', percent: 6, color: '#facc15' },
  ]);

  public readonly translatedSourceSegments = computed(() => this.sourceSegments().map((s) => ({ ...s, label: this.i18n.translate(s.label) })));
  public readonly translatedStatusSegments = computed(() => this.statusSegments().map((s) => ({ ...s, label: this.i18n.translate(s.label) })));
  public readonly translatedSlaSegments = computed(() => this.slaSegments().map((s) => ({ ...s, label: this.i18n.translate(s.label) })));

  public ngOnInit(): void {
    this.syncActiveTabFromUrl(this.router.url);
    this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd))
      .subscribe((event: NavigationEnd) => {
        this.syncActiveTabFromUrl(event.urlAfterRedirects || event.url);
      });
  }

  private syncActiveTabFromUrl(url: string): void {
    const cleanUrl = url.toLowerCase();
    if (cleanUrl.includes('/list') || cleanUrl.includes('/grid')) {
      this.activeNavId.set('alerts-grid');
    } else if (cleanUrl.includes('/inbox')) {
      this.activeNavId.set('notification-inbox');
    } else {
      this.activeNavId.set('alerts-grid');
    }
  }

  public onNavClick(item: AlertCenterNavItem): void {
    this.activeNavId.set(item.id);
    this.location.go(item.route);
  }

  public resetSourceFilter(): void {
    this.sourceSegments.update((list) => list.map((s) => ({ ...s, active: false })));
  }

  public resetStatusFilter(): void {
    this.statusSegments.update((list) => list.map((s) => ({ ...s, active: false })));
  }

  public resetSlaFilter(): void {
    this.slaSegments.update((list) => list.map((s) => ({ ...s, active: false })));
  }
}
