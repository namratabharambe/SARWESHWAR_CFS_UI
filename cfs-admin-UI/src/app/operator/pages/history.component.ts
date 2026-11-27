import { typeName } from 'app/features/tasks/task-models';
import { Component, computed, inject, signal } from '@angular/core';
import { OperatorStore } from '../operator.store';

/** Screen 10: shift activity ledger with Recent Scans / Task History tabs. */
@Component({
  selector: 'op-history',
  template: `
    <h1 class="op-title">Shift Activity</h1>
    <div class="op-row tabs" role="tablist">
      @for (t of tabs; track t) { <button class="op-btn ghost" role="tab" [attr.aria-selected]="tab() === t" [class.sel]="tab() === t" (click)="tab.set(t)">{{ t }}</button> }
    </div>
    <div class="op-card" style="overflow-x: auto">
      <table class="op-table">
        <thead><tr><th>Time</th><th>Container</th><th>Type</th><th>Action</th><th>Status</th></tr></thead>
        <tbody>
          @for (r of rows(); track $index) {
            <tr>
              <td>{{ r.time }}</td><td class="op-mono">{{ r.container }}</td><td>{{ typeName(r.type) }}</td>
              <td><span class="op-chip" [class]="'op-chip ' + (r.action === 'Pick Up' ? 'blue' : r.action === 'Drop' ? 'green' : 'orange')">{{ r.action }}</span></td>
              <td>{{ r.ok ? 'Verified' : 'Failed' }}</td>
            </tr>
          } @empty { <tr><td colspan="5" class="op-muted">No scans yet.</td></tr> }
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
