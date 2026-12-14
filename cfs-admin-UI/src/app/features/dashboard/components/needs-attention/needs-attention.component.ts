import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AlertService } from 'shared/services/alert.service';
import { parseAnyDate } from 'shared/utility/date-filter.util';
import { DashboardAlertRow, DEMO_ALERTS } from '../../dashboard-demo.data';
import { TranslatePipe } from 'shared/pipes';

/** "10 mins ago", "2 hours ago", "3 days ago". */
export function timeAgo(at: number, now = Date.now()): string {
  const mins = Math.max(0, Math.round((now - at) / 60_000));
  if (mins < 60) return `${mins} ${mins === 1 ? 'min' : 'mins'} ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? 'hour' : 'hours'} ago`;
  const days = Math.round(hours / 24);
  return `${days} ${days === 1 ? 'day' : 'days'} ago`;
}

/**
 * Recent Alerts (PN120 board M06, screen 2): the four newest open alerts with a priority badge.
 * Falls back to sample rows with a "Demo" tag while the alerts API returns nothing.
 */
@Component({
  selector: 'app-needs-attention',
  standalone: true,
  imports: [RouterLink, TranslatePipe],
  templateUrl: './needs-attention.component.html',
  styleUrls: ['./needs-attention.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NeedsAttentionComponent {
  private readonly alerts = inject(AlertService).alerts;

  private readonly realRows = computed<DashboardAlertRow[]>(() =>
    this.alerts()
      .filter((a) => a.status !== 'Resolved' && a.status !== 'Dismissed')
      .map((a) => ({
        level: a.severity === 'Critical' || a.severity === 'High' ? 'High' : a.severity === 'Medium' || a.severity === 'Warning' ? 'Medium' : 'Info',
        title: `${a.alertType}: ${a.scannedContainerNo || a.truckNo}`,
        detail: a.gateLocation,
        at: parseAnyDate(a.timestamp)?.getTime() ?? 0,
      }) as DashboardAlertRow)
      .sort((x, y) => y.at - x.at)
      .slice(0, 4),
  );

  public readonly isDemo = computed(() => this.realRows().length === 0);
  public readonly rows = computed(() => (this.isDemo() ? DEMO_ALERTS : this.realRows()).map((r) => ({ ...r, ago: timeAgo(r.at) })));
}
