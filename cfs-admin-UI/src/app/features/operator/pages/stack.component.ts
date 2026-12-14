import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { LocalizationService } from 'app/core/services/localization.service';
import { TaskStore } from 'app/features/tasks/task-store';
import { TranslatePipe } from 'app/shared/pipes';
import { STACK } from '../operator.data';
import { OperatorStore } from '../operator.store';

const PLAN = [
  { n: 1, key: 'OPERATOR.STACK_PLAN_1', tag: 'Required' },
  { n: 2, key: 'OPERATOR.STACK_PLAN_2', tag: 'Required' },
  { n: 3, key: 'OPERATOR.STACK_PLAN_3', tag: 'Target' },
];

/** Screen 15: stack profile with the computed dig-out sequence. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'op-stack',
  imports: [RouterLink, TranslatePipe],
  template: `
    <a class="op-chip" routerLink="/stacker-operator/twin">&larr; {{ 'OPERATOR.3D_YARD' | translate }}</a>
    <h1 class="op-title" style="margin-top: 8px">{{ 'OPERATOR.STACK_DETAILS_HEADER' | translate }}</h1>
    <p class="op-sub">{{ 'OPERATOR.TOTAL_HEIGHT' | translate }}</p>
    <div class="op-grid m2">
      <div class="op-card">
        <span class="op-label">{{ 'OPERATOR.TOP_TO_BOTTOM' | translate }}</span>
        <ul class="tiers">
          @for (t of stack; track t.tier) {
            <li [class.hold]="t.status === 'HOLD'" [class.target]="t.tier === 1">
              <b>{{ 'OPERATOR.TIER_N' | translate:{ n: t.tier } }}</b><span class="op-mono">{{ t.id }}</span><span>{{ t.type }}</span>
              <span class="op-chip" [class]="'op-chip ' + (t.status === 'HOLD' ? 'red' : 'green')">{{ t.status }}</span><small>{{ 'OPERATOR.N_DAYS' | translate:{ n: t.days } }}</small>
            </li>
          }
        </ul>
      </div>
      <div class="op-card">
        <span class="op-label">{{ 'OPERATOR.RECOMMENDED_MOVE_SEQ' | translate }}</span>
        <ol class="plan">@for (p of plan; track p.n) { <li><span>{{ p.key | translate }}</span><span class="op-chip" [class]="'op-chip ' + (p.tag === 'Target' ? 'blue' : 'orange')">{{ (p.tag === 'Target' ? 'OPERATOR.TAG_TARGET' : 'OPERATOR.TAG_REQUIRED') | translate }}</span></li> }</ol>
        <button class="op-btn green block" (click)="generate()">{{ 'OPERATOR.GENERATE_MOVE_PLAN' | translate }}</button>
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
  private readonly i18n = inject(LocalizationService);
  readonly stack = STACK;
  readonly plan = PLAN;

  /**
   * Creates the target pickup in the main Tasks module; the server adds the dig-out tasks itself when the container is
   * buried (see TaskStore.add), so they appear in Tasks as well.
   */
  generate(): void {
    this.tasks.add({ container: 'GESU1234567', type: 'Pickup', priority: 'High', source: 'C-03', dest: 'Truck Lane T2', notes: 'Created from Stack Details (dig-out plan)' }).subscribe({
      next: (list) => this.s.confirm({ icon: 'playlist_add_check', tone: 'ok', title: this.i18n.translate('OPERATOR.MOVE_PLAN_GENERATED'), body: this.i18n.translate(list.length === 1 ? 'OPERATOR.TASKS_CREATED_ONE' : 'OPERATOR.TASKS_CREATED_OTHER', { count: list.length }), actions: [{ label: this.i18n.translate('OPERATOR.VIEW_TASKS'), run: () => void this.router.navigate(['/stacker-operator/tasks']) }, { label: this.i18n.translate('COMMON.CLOSE'), tone: 'ghost' }] }),
      error: (e) => this.s.fail(e),
    });
  }
}
