import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { DashboardService } from './services/dashboard.service';
import { AuthService, ContextClient } from 'core/auth/auth.service';
import { AdminRepository, matchIds } from 'core/data/admin.repository';
import { InventoryService } from 'shared/services/inventory.service';
import { Site } from 'shared/types/admin/admin.interface';
import { KpiMetricCardComponent } from './components/kpi-metric-card/kpi-metric-card.component';
import { YardCapacityUtilizationComponent } from './components/yard-capacity-utilization/yard-capacity-utilization.component';
import { YardOverviewComponent } from './components/yard-overview/yard-overview.component';
import { ShippingLineInventoryComponent } from './components/shipping-line-inventory/shipping-line-inventory.component';
import { BlockInventoryComponent } from './components/block-inventory/block-inventory.component';
import { GatePerformanceComponent } from './components/gate-performance/gate-performance.component';
import { DateRangePresetPickerComponent } from 'shared/components/molecules/date-picker/date-range-preset-picker.component';
import { DEMO_TASK_SUMMARY } from './dashboard-demo.data';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [
    KpiMetricCardComponent,
    YardOverviewComponent,
    YardCapacityUtilizationComponent,
    BlockInventoryComponent,
    ShippingLineInventoryComponent,
    GatePerformanceComponent,
    DateRangePresetPickerComponent,
    RouterLink,
  ],
  templateUrl: './dashboard.component.html',
  styleUrls: ['./dashboard.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardComponent {
  public readonly dashboardService = inject(DashboardService);
  public readonly auth = inject(AuthService);
  public readonly repository = inject(AdminRepository);
  public readonly inventoryService = inject(InventoryService);

  constructor() {
    // No every-page inventory load here: the KPI cards use GET /gate/counts, the Shipping Line widget one page of containers.
    // Gate activity loads here, on the Dashboard only, and stops when the user leaves (e.g. to Gate Events).
    effect(() => {
      const siteId = this.auth.selectedSiteId();
      const clientId = this.auth.selectedClientId();
      untracked(() => this.dashboardService.loadGateActivities(siteId, clientId));
    });
    inject(DestroyRef).onDestroy(() => {
      this.dashboardService.stopGateActivities();
      this.inventoryService.stopLoading();
    });
  }

  /**
   * Gate Summary card: Gate In / Gate Out totals and the total count from GET /gate/counts (totalGateIn / totalGateOut /
   * totalCount), the same call the KPI cards use; the loaded range's events until it answers. Averages: the selected range.
   */
  public readonly gateSummary = computed(() => {
    const avg = this.dashboardService.gateAverages();
    // The selected range's counts once GET /gate/counts/series is loaded; else the all-time GET /gate/counts.
    const c = this.dashboardService.gateSeries() ? null : this.dashboardService.gateCounts();
    return [
      { key: 'in', label: 'IN', count: c?.totalGateIn ?? this.dashboardService.rangeGateIn(), avg: avg.in, unit: avg.unit },
      { key: 'out', label: 'OUT', count: c?.totalGateOut ?? this.dashboardService.rangeGateOut(), avg: avg.out, unit: avg.unit },
    ];
  });
  public readonly gateTotal = computed(() => {
    const c = this.dashboardService.gateSeries() ? null : this.dashboardService.gateCounts();
    return c?.totalCount ?? (c?.totalGateIn != null || c?.totalGateOut != null ? (c?.totalGateIn ?? 0) + (c?.totalGateOut ?? 0) : this.gateSummary().reduce((s, g) => s + g.count, 0));
  });

  public readonly taskSummary = DEMO_TASK_SUMMARY;

  public switchingContext = signal<boolean>(false);
  public readonly contextSuccessMessage = signal<string>('');

  public readonly availableClients = this.repository.availableClients;
  public readonly sitesForSelectedClient = this.repository.sitesForSelectedClient;

  public readonly canSwitchContext = computed<boolean>(() => {
    return this.auth.isSystemAdmin() || this.auth.isClientAdmin() || this.auth.isSiteAdmin();
  });

  public readonly canSelectClient = computed<boolean>(() => {
    return this.auth.isSystemAdmin() || (this.auth.isClientAdmin() && this.availableClients().length > 1);
  });

  public readonly canSelectSite = computed<boolean>(() => {
    return (
      this.auth.isSystemAdmin() ||
      this.auth.isClientAdmin() ||
      this.auth.isSiteAdmin()
    );
  });

  public readonly hasMultipleAccess = computed<boolean>(() => {
    return (
      this.canSwitchContext() &&
      (this.availableClients().length > 1 || this.sitesForSelectedClient().length > 1 || this.auth.isSystemAdmin())
    );
  });

  public readonly effectiveSelectedClientId = computed<string>(() => {
    return this.auth.selectedClientId() || this.auth.getActiveClientId();
  });

  public readonly effectiveSelectedSiteId = computed<string>(() => {
    const sid = this.auth.selectedSiteId();
    const sites = this.sitesForSelectedClient();
    if (sid && sites.some((s) => matchIds(s.id, sid) || s.id === sid)) {
      return sid;
    }
    return sites.length > 0 ? sites[0].id : '';
  });

  public readonly clientName = computed<string>(() => {
    const raw = this.auth.clientName();
    return raw && raw !== 'Primary Client' ? raw : 'Client';
  });

  public readonly siteName = computed<string>(() => {
    return this.auth.siteName();
  });

  public onClientChange(eventOrValue: Event | string): void {
    const clientId = typeof eventOrValue === 'string' ? eventOrValue : (eventOrValue.target as HTMLSelectElement).value;
    if (!clientId) return;

    this.switchingContext.set(true);
    this.repository.getSitesByClientId(clientId).subscribe({
      next: (sites) => {
        const availableSites = sites.length > 0 ? sites : this.sitesForSelectedClient();
        const targetSiteId = availableSites.length > 0 ? availableSites[0].id : '';

        this.performSwitch(clientId, targetSiteId);
      },
      error: () => {
        const localSites = this.sitesForSelectedClient();
        const targetSiteId = localSites.length > 0 ? localSites[0].id : '';
        this.performSwitch(clientId, targetSiteId);
      },
    });
  }

  public onSiteChange(eventOrValue: Event | string): void {
    const siteId = typeof eventOrValue === 'string' ? eventOrValue : (eventOrValue.target as HTMLSelectElement).value;
    const clientId = this.effectiveSelectedClientId();
    if (!siteId) return;

    this.switchingContext.set(true);
    this.performSwitch(clientId, siteId);
  }

  private performSwitch(clientId: string, siteId: string): void {
    this.auth.switchContext(clientId, siteId).subscribe({
      next: () => {
        this.finishContextSwitch(clientId, siteId);
      },
      error: () => {
        this.finishContextSwitch(clientId, siteId);
      },
    });
  }

  private finishContextSwitch(clientId: string, siteId: string): void {
    this.switchingContext.set(false);
    this.showContextToast('Context updated');
    this.repository.loadAll(clientId, siteId);
    this.dashboardService.loadGateActivities(siteId, clientId);
  }

  private showContextToast(msg: string): void {
    this.contextSuccessMessage.set(msg);
    setTimeout(() => {
      if (this.contextSuccessMessage() === msg) {
        this.contextSuccessMessage.set('');
      }
    }, 3500);
  }
}

