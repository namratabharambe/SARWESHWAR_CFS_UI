import { Component, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TaskStore } from 'app/features/tasks/task-store';
import { STACK } from '../operator.data';
import { OperatorStore } from '../operator.store';

const PLAN = [
  { n: 1, text: 'Move TCNU8765432 to Block B-04', tag: 'Required' },
  { n: 2, text: 'Move MSKU7654321 to Truck Lane T2', tag: 'Required' },
  { n: 3, text: 'Pick GESU1234567 to Block C-03', tag: 'Target' },
];

/** Screen 15: stack profile with the computed dig-out sequence. */
@Component({
  selector: 'op-stack',
  imports: [RouterLink],
  template: `
    <a class="op-chip" routerLink="/stacker-operator/twin">&larr; 3D Yard</a>
    <h1 class="op-title" style="margin-top: 8px">Stack Details: Block C-03, Row 1, Slot 2</h1>
    <p class="op-sub">Total height 8.6 m (3 High)</p>
    <div class="op-grid m2">
      <div class="op-card">
        <span class="op-label">Top to bottom</span>
        <ul class="tiers">
          @for (t of stack; track t.tier) {
            <li [class.hold]="t.status === 'HOLD'" [class.target]="t.tier === 1">
              <b>Tier {{ t.tier }}</b><span class="op-mono">{{ t.id }}</span><span>{{ t.type }}</span>
              <span class="op-chip" [class]="'op-chip ' + (t.status === 'HOLD' ? 'red' : 'green')">{{ t.status }}</span><small>{{ t.days }} days</small>
            </li>
          }
        </ul>
      </div>
      <div class="op-card">
        <span class="op-label">Recommended move sequence</span>
        <ol class="plan">@for (p of plan; track p.n) { <li><span>{{ p.text }}</span><span class="op-chip" [class]="'op-chip ' + (p.tag === 'Target' ? 'blue' : 'orange')">{{ p.tag }}</span></li> }</ol>
        <button class="op-btn green block" (click)="generate()">Generate Move Plan</button>
      </div>
    </div>
  `,
  styles: `
    .tiers, .plan { list-style: none; padding: 0; margin: 10px 0 0; display: grid; gap: 8px; } .plan { margin-bottom: 14px; }
    .tiers li { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; background: var(--inset); border: 2px solid var(--line); border-radius: 10px; padding: 12px; }
    .tiers li.hold { border-color: var(--red); } .tiers li.target { border-color: var(--green); } .tiers small { margin-left: auto; color: var(--muted); }
    .plan li { display: flex; justify-content: space-between; gap: 8px; align-items: center; background: var(--inset); border-radius: 10px; padding: 12px; }
  `,
})
export class StackComponent {
  private readonly s = inject(OperatorStore);
  private readonly router = inject(Router);
  private readonly tasks = inject(TaskStore);
  readonly stack = STACK;
  readonly plan = PLAN;

  /**
   * Creates the target pickup in the main Tasks module; the server adds the dig-out tasks itself when the container is
   * buried (see TaskStore.add), so they appear in Assigned Tasks as well.
   */
  generate(): void {
    this.tasks.add({ container: 'GESU1234567', type: 'Pickup', priority: 'High', source: 'C-03', dest: 'Truck Lane T2', notes: 'Created from Stack Details (dig-out plan)' }).subscribe({
      next: (list) => this.s.confirm({ icon: 'playlist_add_check', tone: 'ok', title: 'Move Plan Generated', body: `${list.length} task${list.length === 1 ? '' : 's'} created and added to Assigned Tasks.`, actions: [{ label: 'View Tasks', run: () => void this.router.navigate(['/stacker-operator/tasks']) }, { label: 'Close', tone: 'ghost' }] }),
      error: (e) => this.s.fail(e),
    });
  }
}
