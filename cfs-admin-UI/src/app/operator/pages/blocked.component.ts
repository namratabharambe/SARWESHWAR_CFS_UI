import { typeName } from 'app/features/tasks/task-models';
import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { slotLabel } from 'app/features/yard-map/yard-map.service';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Task } from 'app/features/tasks/task-store';
import { OperatorStore, stamp } from '../operator.store';

/** Screen 08: full-screen regulatory hold interlock. */
@Component({
  selector: 'op-blocked',
  imports: [RouterLink],
  template: `
    @if (task(); as t) {
      <section class="block" role="alert">
        <span class="material-icons big">block</span>
        <h1>MOVE BLOCKED</h1>
        <p>Container <b class="op-mono">{{ t.container }}</b> cannot be moved.</p>
        <dl>
          <dt>Reason</dt><dd>Container on HOLD</dd>
          <dt>Task</dt><dd class="op-mono">{{ t.id }} ({{ typeName(t.type) }})</dd>
          <dt>Route</dt><dd>{{ slot(t.source, t.containerSize) }} &rarr; {{ slot(t.dest, t.containerSize) }}</dd>
          @if (t.notes) { <dt>Notes</dt><dd>{{ t.notes }}</dd> }
          <dt>Instructed By</dt><dd>{{ held(t)?.by || 'Yard Control' }}</dd>
          <dt>Timestamp</dt><dd>{{ stamp(held(t)?.at ?? t.updated) }}</dd>
        </dl>
        <p class="warn">Do not remove this container.</p>
        <div class="acts">
          <a class="op-btn" href="tel:+10000000000"><span class="material-icons">call</span>Call Supervisor</a>
          <a class="op-btn ghost" [routerLink]="['/stacker-operator/task', t.id]" [queryParams]="{ tab: 'scan' }">Scans</a>
          <a class="op-btn ghost" [routerLink]="['/stacker-operator/task', t.id]" [queryParams]="{ tab: 'history' }">History</a>
          <a class="op-btn ghost" routerLink="/stacker-operator/tasks">Go Back</a>
        </div>
      </section>
    }
  `,
  styles: `
    .block { background: #b3120f; border: 4px solid #ff6b66; border-radius: 18px; padding: 28px 20px; text-align: center; max-width: 620px; margin: 0 auto; }
    .big { font-size: 72px; } h1 { font-size: 34px; margin: 6px 0; letter-spacing: 2px; }
    dl { display: grid; grid-template-columns: auto 1fr; gap: 8px 16px; text-align: left; background: rgba(0,0,0,.25); border-radius: 12px; padding: 14px; margin: 16px 0; }
    dt { color: #ffc9c7; } dd { margin: 0; font-weight: 700; text-align: right; }
    .warn { font-weight: 700; font-size: 18px; margin-bottom: 16px; } .acts { display: grid; gap: 10px; } .acts .op-btn:first-child { background: #fff; color: #b3120f; }
  `,
})
export class BlockedComponent {
  readonly typeName = typeName;
  readonly slot = slotLabel;
  private readonly s = inject(OperatorStore);
  private readonly id = toSignal(inject(ActivatedRoute).paramMap.pipe(map((p) => p.get('id') ?? '')), { initialValue: '' });
  readonly task = () => this.s.task(this.id());
  readonly stamp = stamp;
  /** The status change that put the task on hold. */
  held = (t: Task) => [...(t.log ?? [])].reverse().find((e) => e.to === 'On Hold');
}
