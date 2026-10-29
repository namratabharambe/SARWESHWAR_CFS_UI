import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ChartCardComponent } from '../shared/chart-card.component';
import { DateRangeService } from '../shared/date-range.service';
import { StatCardComponent } from '../shared/stat-card.component';
import { BarChartComponent, DonutChartComponent, LineChartComponent } from './charts.component';
import {
  ACTIVE_USERS,
  CHART_RANGES,
  RECENT_ACTIVITY,
  SITES_BY_STATUS,
  TENANT_GROWTH,
  buildKpis,
} from './dashboard.data';
import { ChartRange, DateRange } from './dashboard.models';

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
  readonly chartRanges = CHART_RANGES;
  readonly activity = RECENT_ACTIVITY;
  readonly sites = SITES_BY_STATUS;

  readonly dateRange = inject(DateRangeService).trendKey;
  readonly tenantRange = signal<ChartRange>('Last 12 Months');
  readonly userRange = signal<ChartRange>('Last 12 Months');

  readonly kpis = computed(() => buildKpis(this.dateRange() as DateRange));
  readonly tenantData = computed(() => this.slice(TENANT_GROWTH, this.tenantRange()));
  readonly userData = computed(() => this.slice(ACTIVE_USERS, this.userRange()));
  readonly userTotal = ACTIVE_USERS[ACTIVE_USERS.length - 1].value.toLocaleString();

  private slice<T>(data: T[], r: ChartRange): T[] {
    return r === 'Last 6 Months' ? data.slice(-6) : data;
  }
}
