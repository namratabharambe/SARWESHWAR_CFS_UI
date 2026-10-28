import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { InventoryService } from 'shared/services/inventory.service';
import { DEMO_TRANSHIPMENT } from '../../dashboard-demo.data';

export interface InventorySlice {
  label: string;
  count: number;
  color: string;
  /** Placeholder value: listed with a "Demo" tag and left out of the donut. */
  demo?: boolean;
  /** Arc length and offset on a circle of circumference 100 (pathLength). */
  dash: number;
  offset: number;
}

/**
 * Yard Inventory (Live), PN120 board M06 screen 2: donut of Import / Export / Empty from the same counts as the
 * Inventory page. Transhipment has no source yet, so it shows as a Demo row only.
 */
@Component({
  selector: 'app-yard-capacity-utilization',
  standalone: true,
  imports: [DecimalPipe],
  templateUrl: './yard-capacity-utilization.component.html',
  styleUrls: ['./yard-capacity-utilization.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class YardCapacityUtilizationComponent {
  private readonly kpis = inject(InventoryService).kpiMetrics;

  public readonly total = computed(() => {
    const k = this.kpis();
    return k.importCount + k.exportCount + k.emptyCount;
  });

  public readonly slices = computed<InventorySlice[]>(() => {
    const k = this.kpis();
    const total = this.total() || 1;
    let offset = 0;
    const real = [
      { label: 'Import', count: k.importCount, color: '#16aa69' },
      { label: 'Export', count: k.exportCount, color: '#29a3e8' },
      { label: 'Empty', count: k.emptyCount, color: '#94a3b8' },
    ].map((s) => {
      const dash = (s.count / total) * 100;
      const slice = { ...s, dash, offset: -offset };
      offset += dash;
      return slice;
    });
    return [...real, { label: 'Transhipment', count: DEMO_TRANSHIPMENT, color: '#e5484d', demo: true, dash: 0, offset: 0 }];
  });
}
