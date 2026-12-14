import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LocalizationService } from 'app/core/services/localization.service';
import { TranslatePipe } from 'app/shared/pipes';
import { ChartCardComponent } from '../shared/chart-card.component';
import { DateRangeService } from '../shared/date-range.service';
import { StatCardComponent } from '../shared/stat-card.component';
import { apiError } from '../shared/api-error';
import { TenantStore } from '../tenants/tenant-store.service';
import { BarChartComponent, DonutChartComponent, LineChartComponent } from './charts.component';
import { DashboardApi, DashboardSummary, ago } from './dashboard-api.service';
import {
  ACTIVE_USERS,
  RECENT_ACTIVITY,
  SITES_BY_STATUS,
  TENANT_GROWTH,
  buildKpis,
} from './dashboard.data';
import { ActivityItem, DateRange, Kpi, MonthPoint, SiteStatusSlice } from './dashboard.models';

const NOW = new Date();
const THIS_YEAR = NOW.getFullYear();
const THIS_MONTH = NOW.getMonth() + 1;
/** Earliest year offered in the year lists; later years are added automatically as they arrive. */
const FIRST_YEAR = 2024;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** How many months back from now the API must return to reach January of that year. */
const monthsBack = (year: number) => (THIS_YEAR - year) * 12 + THIS_MONTH;

/**
 * Lays API points (oldest first, the last one being this month) onto the months of one year: January up to this month
 * for the current year, January to December for earlier years. A month with no point carries the previous value
 * (running totals) or is 0 (counts). A "2026-03" style label is read as is; a bare "Mar" is placed by its position.
 */
function forYear(points: { month: string; value: number }[], year: number, carry: boolean): MonthPoint[] {
  const byKey = new Map<string, number>();
  points.forEach((p, i) => {
    const hit = /^(d{4})-(d{2})/.exec(p.month);
    const back = points.length - 1 - i;
    const idx = THIS_YEAR * 12 + (THIS_MONTH - 1) - back;
    byKey.set(hit ? `${hit[1]}-${Number(hit[2])}` : `${Math.floor(idx / 12)}-${(idx % 12) + 1}`, p.value);
  });
  let last = 0;
  return MONTHS.slice(0, year === THIS_YEAR ? THIS_MONTH : 12).map((month, i) => {
    const v = byKey.get(`${year}-${i + 1}`);
    if (v !== undefined) last = v;
    return { month, value: v ?? (carry ? last : 0) };
  });
}
const pct = (n: number) => `${n > 0 ? '+' : ''}${Math.round(n * 10) / 10}%`;

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-sa-dashboard',
  imports: [
    RouterLink,
    StatCardComponent,
    ChartCardComponent,
    BarChartComponent,
    LineChartComponent,
    DonutChartComponent,
    TranslatePipe,
  ],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
})
export class DashboardComponent {
  /** Newest year first, from this year back to FIRST_YEAR; the charts show one calendar year, January onward. */
  readonly years = Array.from({ length: THIS_YEAR - FIRST_YEAR + 1 }, (_, i) => String(THIS_YEAR - i));
  /** Real sign-in: numbers come from the Admin API. The demo account keeps sample data. */
  readonly live = inject(TenantStore).live;
  private readonly api = inject(DashboardApi);
  private readonly dates = inject(DateRangeService);
  private readonly i18n = inject(LocalizationService);

  readonly dateRange = this.dates.trendKey;
  readonly tenantYear = signal(String(THIS_YEAR));
  readonly userYear = signal(String(THIS_YEAR));
  readonly error = signal('');

  private readonly summary = signal<DashboardSummary | null>(null);
  readonly sites = signal<SiteStatusSlice[]>(this.live ? [] : SITES_BY_STATUS);
  readonly activity = signal<ActivityItem[]>(this.live ? [] : RECENT_ACTIVITY);
  readonly tenantData = signal<MonthPoint[]>(this.live ? [] : TENANT_GROWTH);
  readonly userData = signal<MonthPoint[]>(this.live ? [] : ACTIVE_USERS);

  readonly kpis = computed<Kpi[]>(() => (this.live ? this.liveKpis() : this.demoKpis()));
  readonly userTotal = computed(() => (this.live ? (this.summary()?.activeUsers ?? 0) : ACTIVE_USERS[ACTIVE_USERS.length - 1].value).toLocaleString());
  readonly userChange = computed(() => (this.live ? pct(this.summary()?.activeUsersChangePercent ?? 0) : '+12%'));

  constructor() {
    if (this.live) {
      effect(() => this.loadSummary(this.dates.range().start, this.dates.range().end));
      effect(() => this.loadTenants(Number(this.tenantYear())));
      effect(() => this.loadUsers(Number(this.userYear())));
      this.loadStatic();
    }
  }

  private fail(whatKey: string) {
    const what = this.i18n.translate(whatKey);
    return (e: unknown) => this.error.set(apiError(e as { status?: number }, this.i18n.translate('SUPER_ADMIN.LOAD_FAILED', { what })));
  }

  private loadSummary(from: number, to: number): void {
    this.api.summary(new Date(from), new Date(to)).subscribe({ next: (s) => { this.summary.set(s); this.error.set(''); }, error: this.fail('SUPER_ADMIN.WHAT_DASHBOARD_SUMMARY') });
  }
  private loadTenants(year: number): void {
    this.api.tenantGrowth(monthsBack(year)).subscribe({
      next: (l) => this.tenantData.set(forYear((l ?? []).map((p) => ({ month: p.month, value: p.runningTotal })), year, true)),
      error: this.fail('SUPER_ADMIN.TENANT_GROWTH'),
    });
  }
  private loadUsers(year: number): void {
    this.api.activeUsersTrend(monthsBack(year)).subscribe({
      next: (l) => this.userData.set(forYear((l ?? []).map((p) => ({ month: p.month, value: p.activeUsers })), year, false)),
      error: this.fail('SUPER_ADMIN.WHAT_ACTIVE_USERS_TREND'),
    });
  }
  private loadStatic(): void {
    this.api.sitesByStatus().subscribe({
      next: (s) => this.sites.set([
        { label: this.i18n.translate('COMMON.ACTIVE'), count: s.active, color: '#059669' },
        { label: this.i18n.translate('SUPER_ADMIN.STATUS_MAINTENANCE'), count: s.maintenance, color: '#f59e0b' },
        { label: this.i18n.translate('COMMON.INACTIVE'), count: s.inactive, color: '#0d477e' },
        { label: this.i18n.translate('CLIENTS.SUSPENDED'), count: s.suspended, color: '#ef4444' },
      ]),
      error: this.fail('SUPER_ADMIN.SITES_BY_STATUS'),
    });
    this.api.recentActivity().subscribe({
      next: (l) => this.activity.set((l ?? []).slice(0, 8).map((a) => ({ icon: /^[a-z_]+$/.test(a.iconKey ?? '') ? a.iconKey : 'history', title: a.title, detail: a.description, time: ago(a.time) }))),
      error: this.fail('SUPER_ADMIN.RECENT_ACTIVITY'),
    });
  }

  private demoKpis(): Kpi[] {
    const labelKey: Record<string, string> = {
      tenants: 'SUPER_ADMIN.NAV_TENANTS',
      sites: 'SUPER_ADMIN.NAV_SITES',
      users: 'SUPER_ADMIN.ACTIVE_USERS',
      sub: 'SUPER_ADMIN.SUBSCRIPTION',
    };
    return buildKpis(this.dateRange() as DateRange).map((k) => ({
      ...k,
      label: this.i18n.translate(labelKey[k.id] ?? k.label),
      unit: k.unit === '/ year' ? this.i18n.translate('SUPER_ADMIN.PER_YEAR') : k.unit,
      sub: k.sub === 'Active' ? this.i18n.translate('COMMON.ACTIVE') : k.sub,
    }));
  }

  private liveKpis(): Kpi[] {
    const s = this.summary();
    const num = (n?: number) => (s ? (n ?? 0).toLocaleString() : '—');
    const added = (n?: number) => (s ? this.i18n.translate('SUPER_ADMIN.IN_THIS_PERIOD', { delta: `${(n ?? 0) > 0 ? '+' : ''}${n ?? 0}` }) : '');
    const sub = s?.subscriptionValue;
    const money = sub ? new Intl.NumberFormat(undefined, { style: 'currency', currency: sub.currency || 'INR', maximumFractionDigits: 0 }).format(sub.amount) : '—';
    return [
      { id: 'tenants', label: this.i18n.translate('SUPER_ADMIN.NAV_TENANTS'), value: num(s?.totalTenants), sub: added(s?.tenantsAdded), subTone: 'green', icon: 'apartment', tone: 'blue' },
      { id: 'sites', label: this.i18n.translate('SUPER_ADMIN.NAV_SITES'), value: num(s?.totalSites), sub: added(s?.sitesAdded), subTone: 'green', icon: 'location_on', tone: 'green' },
      { id: 'users', label: this.i18n.translate('SUPER_ADMIN.ACTIVE_USERS'), value: num(s?.activeUsers), sub: s ? pct(s.activeUsersChangePercent) : '', subTone: 'green', icon: 'group', tone: 'blue' },
      { id: 'sub', label: this.i18n.translate('SUPER_ADMIN.SUBSCRIPTION'), value: money, sub: sub?.status ?? '', subTone: 'green', icon: 'workspace_premium', tone: 'gold' },
    ];
  }
}
