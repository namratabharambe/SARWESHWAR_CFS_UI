import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { TranslatePipe } from 'shared/pipes';
import { GateEventService } from 'shared/services/gate-event.service';
import { YardMapService } from '../../yard-map.service';
import { GateMasterRecord, toGateRecord } from './gate-master.models';

/**
 * Gate Master: the yard's real gates, one Gate In and one Gate Out, from api/yard/geofences (the gates drawn on the
 * Yard Map), with today's and total movements through each from GET /gate/counts. Read only: no API saves gates.
 */
@Component({
  selector: 'app-gate-master',
  standalone: true,
  imports: [DecimalPipe, TranslatePipe],
  templateUrl: './gate-master.component.html',
  styleUrls: ['./gate-master.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GateMasterComponent {
  public readonly back = output<void>();
  public readonly viewOnMap = output<GateMasterRecord>();

  private readonly yard = inject(YardMapService);
  private readonly gateApi = inject(GateEventService);

  public readonly loading = signal(true);
  private readonly counts = signal<{ todayIn: number; todayOut: number; totalIn: number; totalOut: number } | null>(null);

  /** IN first, then OUT, with their movement counts. */
  public readonly gates = computed<GateMasterRecord[]>(() => {
    const c = this.counts();
    return this.yard
      .gates()
      .map(toGateRecord)
      .sort((a, b) => a.direction.localeCompare(b.direction))
      .map((g) => ({
        ...g,
        today: c ? (g.direction === 'IN' ? c.todayIn : c.todayOut) : null,
        total: c ? (g.direction === 'IN' ? c.totalIn : c.totalOut) : null,
      }));
  });

  constructor() {
    this.yard.loadGates().subscribe({ complete: () => this.loading.set(false), error: () => this.loading.set(false) });
    this.gateApi.getGateCounts().subscribe((c) =>
      this.counts.set({
        todayIn: Number(c?.todayGateIn ?? 0) || 0,
        todayOut: Number(c?.todayGateOut ?? 0) || 0,
        totalIn: Number(c?.totalGateIn ?? 0) || 0,
        totalOut: Number(c?.totalGateOut ?? 0) || 0,
      }),
    );
  }

  public onGateClick(gate: GateMasterRecord): void {
    this.viewOnMap.emit(gate);
  }
}
