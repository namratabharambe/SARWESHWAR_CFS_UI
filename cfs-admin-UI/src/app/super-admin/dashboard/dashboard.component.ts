import { Component, computed, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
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
  selector: 'app-sa-dashboard',
  imports: [
    RouterLink,
    StatCardComponent,
    ChartCardComponent,
    BarChartComponent,
    LineChartComponent,
    DonutChartComponent,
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

  readonly dateRange = this.dates.trendKey;
  readonly tenantYear = signal(String(THIS_YEAR));
  readonly userYear = signal(String(THIS_YEAR));
  readonly error = signal('');

  private readonly summary = signal<DashboardSummary | null>(null);
  readonly sites = signal<SiteStatusSlice[]>(this.live ? [] : SITES_BY_STATUS);
  readonly activity = signal<ActivityItem[]>(this.live ? [] : RECENT_ACTIVITY);
  readonly tenantData = signal<MonthPoint[]>(this.live ? [] : TENANT_GROWTH);
  readonly userData = signal<MonthPoint[]>(this.live ? [] : ACTIVE_USERS);

  readonly kpis = computed<Kpi[]>(() => (this.live ? this.liveKpis() : buildKpis(this.dateRange() as DateRange)));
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

  private fail(what: string) {
    return (e: unknown) => this.error.set(apiError(e as { status?: number }, `${what} could not be loaded.`));
  }

  private loadSummary(from: number, to: number): void {
    this.api.summary(new Date(from), new Date(to)).subscribe({ next: (s) => { this.summary.set(s); this.error.set(''); }, error: this.fail('The dashboard summary') });
  }
  private loadTenants(year: number): void {
    this.api.tenantGrowth(monthsBack(year)).subscribe({
      next: (l) => this.tenantData.set(forYear((l ?? []).map((p) => ({ month: p.month, value: p.runningTotal })), year, true)),
      error: this.fail('Tenant growth'),
    });
  }
  private loadUsers(year: number): void {
    this.api.activeUsersTrend(monthsBack(year)).subscribe({
      next: (l) => this.userData.set(forYear((l ?? []).map((p) => ({ month: p.month, value: p.activeUsers })), year, false)),
      error: this.fail('The active users trend'),
    });
  }
  private loadStatic(): void {
    this.api.sitesByStatus().subscribe({
      next: (s) => this.sites.set([
        { label: 'Active', count: s.active, color: '#059669' },
        { label: 'Maintenance', count: s.maintenance, color: '#f59e0b' },
        { label: 'Inactive', count: s.inactive, color: '#0d477e' },
        { label: 'Suspended', count: s.suspended, color: '#ef4444' },
      ]),
      error: this.fail('Sites by status'),
    });
    this.api.recentActivity().subscribe({
      next: (l) => this.activity.set((l ?? []).slice(0, 8).map((a) => ({ icon: /^[a-z_]+$/.test(a.iconKey ?? '') ? a.iconKey : 'history', title: a.title, detail: a.description, time: ago(a.time) }))),
      error: this.fail('Recent activity'),
    });
  }

  private liveKpis(): Kpi[] {
    const s = this.summary();
    const num = (n?: number) => (s ? (n ?? 0).toLocaleString() : '—');
    const added = (n?: number) => (s ? `${(n ?? 0) > 0 ? '+' : ''}${n ?? 0} in this period` : '');
    const sub = s?.subscriptionValue;
    const money = sub ? new Intl.NumberFormat(undefined, { style: 'currency', currency: sub.currency || 'INR', maximumFractionDigits: 0 }).format(sub.amount) : '—';
    return [
      { id: 'tenants', label: 'Tenants', value: num(s?.totalTenants), sub: added(s?.tenantsAdded), subTone: 'green', icon: 'apartment', tone: 'blue' },
      { id: 'sites', label: 'Sites', value: num(s?.totalSites), sub: added(s?.sitesAdded), subTone: 'green', icon: 'location_on', tone: 'green' },
      { id: 'users', label: 'Active Users', value: num(s?.activeUsers), sub: s ? pct(s.activeUsersChangePercent) : '', subTone: 'green', icon: 'group', tone: 'blue' },
      { id: 'sub', label: 'Subscription', value: money, sub: sub?.status ?? '', subTone: 'green', icon: 'workspace_premium', tone: 'gold' },
    ];
  }
}
