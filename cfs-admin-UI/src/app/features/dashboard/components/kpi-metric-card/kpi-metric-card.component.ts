import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DashboardKpiMetric } from 'shared/types/dashboard/dashboard.interface';
import { TranslatePipe } from 'shared/pipes';

/** One tinted KPI tile from the PN120 board (M06, screen 2): icon + value, label, trend line. */
@Component({
  selector: 'app-kpi-metric-card',
  standalone: true,
  imports: [RouterLink, TranslatePipe],
  templateUrl: './kpi-metric-card.component.html',
  styleUrls: ['./kpi-metric-card.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class KpiMetricCardComponent {
  public readonly metric = input.required<DashboardKpiMetric>();

  public readonly isPositive = computed(() => this.metric().trendDirection === 'positive');
  public readonly isNegative = computed(() => this.metric().trendDirection === 'negative');
  public readonly tone = computed(() => `tone-${this.metric().colorTheme}`);
}
