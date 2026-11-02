import { CommonModule, Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs/operators';
import { DonutChartComponent } from '../../components/donut-chart/donut-chart.component';
import { AlertCenterNavItem, AlertKpiSummary, DonutSegment } from '../../alerts.models';
import { AlertsGridComponent } from '../alerts-grid/alerts-grid.component';
import { NotificationRulesComponent } from '../notification-rules/notification-rules.component';
import { IncidentDetailComponent } from '../incident-detail/incident-detail.component';
import { ExceptionQueueComponent } from '../exception-queue/exception-queue.component';
import { AlarmCenterComponent } from '../alarm-center/alarm-center.component';
import { NotificationInboxComponent } from '../notification-inbox/notification-inbox.component';
import { EscalationWorkflowComponent } from '../escalation-workflow/escalation-workflow.component';
import { DeviceHealthAlertsComponent } from '../device-health-alerts/device-health-alerts.component';

@Component({
  selector: 'app-alert-center-dashboard',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    DonutChartComponent,
    AlertsGridComponent,
    NotificationRulesComponent,
    IncidentDetailComponent,
    ExceptionQueueComponent,
    AlarmCenterComponent,
    NotificationInboxComponent,
    EscalationWorkflowComponent,
    DeviceHealthAlertsComponent,
  ],
  templateUrl: './alert-center-dashboard.component.html',
  styleUrls: ['./alert-center-dashboard.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AlertCenterDashboardComponent implements OnInit {
  private readonly router = inject(Router);
  private readonly location = inject(Location);

  // Top Filter Signals
  public readonly selectedClient = signal<string>('Global Logistics Ltd');
  public readonly selectedSite = signal<string>('All Sites');
  public readonly selectedTimeRange = signal<string>('Last 24 Hours');

  public readonly clientOptions = ['Global Logistics Ltd', 'TransWorld CFS', 'OceanBridge Terminals'];
  public readonly siteOptions = ['All Sites', 'Site A – Main Terminal', 'Site B – North Yard', 'Site C – Empty Depot'];
  public readonly timeRangeOptions = ['Last 1 Hour', 'Last 6 Hours', 'Last 24 Hours', 'Last 7 Days', 'Last 30 Days'];

  // Top Navigation Bar matching the new mockup
  public readonly navItems: AlertCenterNavItem[] = [
    { id: 'dashboard', label: 'Dashboard', route: '/alerts/dashboard', icon: 'dashboard' },
    { id: 'alerts-grid', label: 'Alerts Grid & Filter', route: '/alerts/list', icon: 'grid' },
    { id: 'notification-rules', label: 'Notification Rules Configuration', route: '/alerts/rules', icon: 'rules' },
    { id: 'incident-detail', label: 'Incident Detail Page', route: '/alerts/incident', icon: 'incident' },
    { id: 'exception-queue', label: 'Exception Queue', route: '/alerts/exceptions', icon: 'exceptions' },
    { id: 'alarm-center', label: 'Alarm Center', route: '/alerts/alarms', icon: 'alarms' },
    { id: 'notification-inbox', label: 'Notification Inbox', route: '/alerts/inbox', icon: 'inbox' },
    { id: 'escalation-workflow', label: 'Escalation Workflow View', route: '/alerts/escalation', icon: 'escalation' },
    { id: 'device-health', label: 'Device Health Alerts', route: '/alerts/device-health', icon: 'device-health' },
  ];

  public readonly activeNavId = signal<string>('dashboard');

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
    { label: 'Cameras / OCR', value: 327, percent: 32, color: '#1e40af' },
    { label: 'Gate Devices', value: 215, percent: 21, color: '#0284c7' },
    { label: 'Yard Sensors', value: 133, percent: 15, color: '#64748b' },
    { label: 'GPS / Telematics', value: 122, percent: 12, color: '#8b5cf6' },
    { label: 'EdgeBlox / IoT', value: 102, percent: 10, color: '#f97316' },
    { label: 'System / API', value: 102, percent: 10, color: '#94a3b8' },
  ]);

  // By Status Segments
  public readonly statusSegments = signal<DonutSegment[]>([
    { label: 'Open', value: 429, percent: 42, color: '#ef4444' },
    { label: 'Acknowledged', value: 286, percent: 28, color: '#0284c7' },
    { label: 'In Progress', value: 134, percent: 13, color: '#eab308' },
    { label: 'Resolved', value: 122, percent: 12, color: '#10b981' },
  ]);

  // SLA Compliance Segments
  public readonly slaSegments = signal<DonutSegment[]>([
    { label: 'Within SLA', percent: 78, color: '#10b981' },
    { label: 'Breached', percent: 16, color: '#f87171' },
    { label: 'At Risk', percent: 6, color: '#facc15' },
  ]);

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
    } else if (cleanUrl.includes('/rules') || cleanUrl.includes('/notification-rules')) {
      this.activeNavId.set('notification-rules');
    } else if (cleanUrl.includes('/incident')) {
      this.activeNavId.set('incident-detail');
    } else if (cleanUrl.includes('/exception')) {
      this.activeNavId.set('exception-queue');
    } else if (cleanUrl.includes('/alarm')) {
      this.activeNavId.set('alarm-center');
    } else if (cleanUrl.includes('/inbox')) {
      this.activeNavId.set('notification-inbox');
    } else if (cleanUrl.includes('/escalation')) {
      this.activeNavId.set('escalation-workflow');
    } else if (cleanUrl.includes('/device-health')) {
      this.activeNavId.set('device-health');
    } else {
      this.activeNavId.set('dashboard');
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
