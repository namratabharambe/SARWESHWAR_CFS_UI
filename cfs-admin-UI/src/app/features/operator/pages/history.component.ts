import { typeName } from 'app/features/tasks/task-models';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { TranslatePipe } from 'shared/pipes';
import { OperatorStore } from '../operator.store';

/** Screen 10: shift activity ledger with Recent Scans / Task History tabs. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'op-history',
  imports: [TranslatePipe],
  template: `
    <h1 class="op-title">{{ 'OPERATOR.SHIFT_ACTIVITY' | translate }}</h1>
    <div class="op-row tabs" role="tablist">
      @for (t of tabs; track t) { <button class="op-btn ghost" role="tab" [attr.aria-selected]="tab() === t" [class.sel]="tab() === t" (click)="tab.set(t)">{{ (t === 'Recent Scans' ? 'OPERATOR.RECENT_SCANS' : 'OPERATOR.TASK_HISTORY') | translate }}</button> }
    </div>
    <div class="op-card" style="overflow-x: auto">
      <table class="op-table">
        <thead><tr><th>{{ 'ALERTS.COL_TIME' | translate }}</th><th>{{ 'COMMON.CONTAINER' | translate }}</th><th>{{ 'COMMON.TYPE' | translate }}</th><th>{{ 'COMMON.ACTION' | translate }}</th><th>{{ 'COMMON.STATUS' | translate }}</th></tr></thead>
        <tbody>
          @for (r of rows(); track $index) {
            <tr>
              <td>{{ r.time }}</td><td class="op-mono">{{ r.container }}</td><td>{{ typeName(r.type) }}</td>
              <td><span class="op-chip" [class]="'op-chip ' + (r.action === 'Pick Up' ? 'blue' : r.action === 'Drop' ? 'green' : 'orange')">{{ r.action }}</span></td>
              <td>{{ (r.ok ? 'COMMON.VERIFIED' : 'TASKS.STATUS_FAILED') | translate }}</td>
            </tr>
          } @empty { <tr><td colspan="5" class="op-muted">{{ 'OPERATOR.NO_SCANS_YET' | translate }}</td></tr> }
        </tbody>
      </table>
    </div>
  `,
  styles: `.tabs { margin-bottom: 12px; } .tabs .op-btn { min-height: 44px; } .sel { background: var(--blue) !important; border-color: var(--blue) !important; }`,
})
export class HistoryComponent {
  readonly typeName = typeName;
  private readonly s = inject(OperatorStore);
  readonly tabs = ['Recent Scans', 'Task History'] as const;
  readonly tab = signal<(typeof this.tabs)[number]>('Recent Scans');
  readonly rows = computed(() => (this.tab() === 'Recent Scans' ? this.s.scans() : this.s.scans().filter((r) => r.action !== 'Pick Up')));
}
