import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { DashboardService } from './services/dashboard.service';
import { AuthService, ContextClient } from 'core/services/auth/auth.service';
import { AdminRepository, matchIds } from 'core/services/admin.repository';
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
import { CustomsHold, CustomsHoldService } from '../customs/customs-hold.service';
import { fmtWhen, heldFor } from '../customs/customs-holds.component';
import { TranslatePipe } from 'shared/pipes';
import { LocalizationService } from 'core/services/localization.service';
import { LiveRefreshService } from 'core/services/live-refresh.service';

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
    TranslatePipe,
  ],
  templateUrl: './dashboard.component.html',
  styleUrls: ['./dashboard.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardComponent {
  public readonly dashboardService = inject(DashboardService);
  public readonly auth = inject(AuthService);
  private readonly i18n = inject(LocalizationService);

  // ---- Customs officers: quick links by the date picker, hold summary (in place of Gate Summary) and the hold list
  // (in place of Yard Map (Live)).
  private readonly customsHolds = inject(CustomsHoldService);
  public readonly customsLinks = [
    { to: '/customs-holds', query: { new: 1 }, label: 'CUSTOMS.CREATE_HOLD', icon: 'lock', primary: true },
    { to: '/customs-holds', query: null, label: 'NAV.CUSTOMS_HOLDS', icon: 'gpp_maybe', primary: false },
    { to: '/inventory', query: null, label: 'NAV.INVENTORY', icon: 'inventory_2', primary: false },
    { to: '/inventory/dwell', query: null, label: 'DASHBOARD.DWELL', icon: 'hourglass_bottom', primary: false },
    { to: '/gate-events', query: null, label: 'NAV.GATE_EVENTS', icon: 'sensor_occupied', primary: false },
  ];
  /** Hold counts from GET /inventory/holds/summary. */
  public readonly holdSummary = computed(() => {
    const k = this.customsHolds.summary();
    return {
      onHold: k?.onHold ?? 0,
      rows: [
        { key: 'over', label: 'CUSTOMS.KPI_HELD_OVER_48H', icon: 'schedule', count: k?.heldOver48h ?? 0 },
        { key: 'today', label: 'DASHBOARD.HELD_TODAY', icon: 'lock', count: k?.heldToday ?? 0 },
        { key: 'released', label: 'DASHBOARD.RELEASED_TODAY', icon: 'lock_open', count: k?.releasedToday ?? 0 },
      ],
    };
  });
  /** The 4 containers put on hold most recently (GET /inventory/holds?status=Active&sort=createdDesc&pageSize=4). */
  private readonly recent = signal<CustomsHold[]>([]);
  private readonly recentTotal = signal(0);
  public readonly holdList = computed(() => [...this.recent()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 4));
  public readonly holdMore = computed(() => Math.max(0, this.recentTotal() - this.holdList().length));
  public readonly holdWhen = fmtWhen;
  public readonly heldFor = (iso: string) => heldFor(iso);
  public readonly repository = inject(AdminRepository);
  public readonly inventoryService = inject(InventoryService);

  constructor() {
    // Customs officers: hold counts and the most recent holds, again when the site changes.
    effect(() => {
      if (!this.auth.isCustomsOfficer()) return;
      this.auth.selectedSiteId();
      this.dashboardService.liveTick();
      untracked(() => {
        this.customsHolds.loadSummary();
        this.customsHolds.list({ status: 'Active', sort: 'createdDesc', page: 1, pageSize: 4 }).subscribe({
          next: (r) => {
            this.recent.set(r.items);
            this.recentTotal.set(r.total);
          },
          error: () => {
            this.recent.set([]);
            this.recentTotal.set(0);
          },
        });
      });
    });
    // No every-page inventory load here: the KPI cards use GET /gate/counts, the Shipping Line widget one page of containers.
    // Gate activity loads here, on the Dashboard only, and stops when the user leaves (e.g. to Gate Events).
    effect(() => {
      const siteId = this.auth.selectedSiteId();
      const clientId = this.auth.selectedClientId();
      untracked(() => this.dashboardService.loadGateActivities(siteId, clientId));
    });
    // Live data: gate counts, activity and the yard summary reload on their own (saves, task events, every 30 s).
    inject(LiveRefreshService)
      .watch()
      .subscribe(() => {
        this.dashboardService.loadGateActivities(this.auth.selectedSiteId(), this.auth.selectedClientId());
        this.dashboardService.liveTick.update((n) => n + 1);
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
    // Default view: the last 24 hours' gate events, the same count as Gate Events' "(24 Hrs)" cards.
    const g24 = this.dashboardService.gate24();
    if (g24) {
      return [
        { key: 'in', label: this.i18n.translate('DASHBOARD.GATE_IN_CHIP'), count: g24.gateIn, avg: avg.in, unit: avg.unit },
        { key: 'out', label: this.i18n.translate('DASHBOARD.GATE_OUT_CHIP'), count: g24.gateOut, avg: avg.out, unit: avg.unit },
      ];
    }
    // The selected range's counts once GET /gate/counts/series is loaded; else the all-time GET /gate/counts.
    const c = this.dashboardService.gateSeries() ? null : this.dashboardService.gateCounts();
    return [
      { key: 'in', label: this.i18n.translate('DASHBOARD.GATE_IN_CHIP'), count: c?.totalGateIn ?? this.dashboardService.rangeGateIn(), avg: avg.in, unit: avg.unit },
      { key: 'out', label: this.i18n.translate('DASHBOARD.GATE_OUT_CHIP'), count: c?.totalGateOut ?? this.dashboardService.rangeGateOut(), avg: avg.out, unit: avg.unit },
    ];
  });
  public readonly gateTotal = computed(() => {
    if (this.dashboardService.gate24()) return this.gateSummary().reduce((s, g) => s + g.count, 0);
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
    this.showContextToast(this.i18n.translate('SHELL.CONTEXT_UPDATED'));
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

