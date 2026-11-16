import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ContainerAgingComponent } from '../container-aging/container-aging.component';
import { DashboardService } from '../../services/dashboard.service';

export interface InventorySlice {
  label: string;
  count: number;
  color: string;
  /** Arc length and offset on a circle of circumference 100 (pathLength). */
  dash: number;
  offset: number;
}

/**
 * Yard Inventory, PN120 board M06 screen 2: donut of Import / Export / Empty for the containers in the yard at the
 * end of the selected date range (the same set as the In Yard tile).
 */
@Component({
  selector: 'app-yard-capacity-utilization',
  standalone: true,
  imports: [DecimalPipe, RouterLink, ContainerAgingComponent],
  templateUrl: './yard-capacity-utilization.component.html',
  styleUrls: ['./yard-capacity-utilization.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class YardCapacityUtilizationComponent {
  private readonly dashboard = inject(DashboardService);
  public readonly rangeLabel = this.dashboard.rangeLabel;
  public readonly total = computed(() => this.dashboard.yardBreakdown().total);

  public readonly hover = signal('');
  public readonly hovered = computed(() => {
    const s = this.slices().find((x) => x.label === this.hover());
    return s ? { ...s, pct: Math.round(s.dash) } : null;
  });

  public readonly slices = computed<InventorySlice[]>(() => {
    const k = this.dashboard.yardBreakdown();
    const total = this.total() || 1;
    let offset = 0;
    const real = [
      { label: 'Import', count: k.importCount, color: '#16aa69' },
      { label: 'Export', count: k.exportCount, color: '#29a3e8' },
      { label: 'Empty', count: k.emptyCount, color: '#94a3b8' },
      { label: 'Hazardous', count: k.hazardousCount, color: '#d93025' },
    ].map((s) => {
      const dash = (s.count / total) * 100;
      const slice = { ...s, dash, offset: -offset };
      offset += dash;
      return slice;
    });
    return real;
  });
}
