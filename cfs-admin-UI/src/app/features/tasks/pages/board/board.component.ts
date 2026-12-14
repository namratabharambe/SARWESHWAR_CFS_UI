import { NewOperatorComponent } from '../../dialogs/task-new-operator';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { TaskNotifier, ToastKind } from '../../task-notifier';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { DropdownComponent } from 'shared/components/molecules/dropdown/dropdown.component';
import { NEW_ENTRY, Task, TaskRef, TaskStore, TPriority, TStatus, TType, apiError } from '../../task-store';
import { Observable } from 'rxjs';
import { slotLabel } from 'app/features/yard-map/yard-map.service';
import { ComboComponent } from '../../dialogs/task-combo';
import { TranslatePipe } from 'shared/pipes';
import { LocalizationService } from 'app/core/services/localization.service';

type GroupBy = 'Status' | 'Priority' | 'Type';
const COLUMNS: Record<GroupBy, string[]> = {
  Status: ['Unassigned', 'Assigned', 'In Progress', 'Arrived at Pickup', 'Pickup Done'], // Fig 8.1 columns + operator steps
  Priority: ['High', 'Medium', 'Low'],
  Type: ['Export', 'Pickup', 'Drop', 'Rehandle', 'Cascading', 'Empty'],
};
const TYPE_CLS: Record<string, string> = {
  Export: 'bg-emerald-200 text-emerald-900', Pickup: 'bg-emerald-200 text-emerald-900', Drop: 'bg-teal-500 text-white', Rehandle: 'bg-blue-400 text-white', Cascading: 'bg-purple-300 text-purple-900', Empty: 'bg-slate-300 text-slate-700',
};
const PRI: Record<string, { cls: string; icon: string }> = {
  High: { cls: 'bg-red-200 text-red-800', icon: 'local_fire_department' },
  Medium: { cls: 'bg-amber-200 text-amber-800', icon: 'warning' },
  Low: { cls: 'bg-sky-200 text-sky-800', icon: 'water_drop' },
};

@Component({
  selector: 'app-task-board',
  standalone: true,
  imports: [FormsModule, DropdownComponent, ComboComponent, NewOperatorComponent, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: block; }
      .col { min-width: 270px; flex: 1 1 0; border: 1px solid #e2e8f0; border-radius: 12px; background: #eef2f7; padding: 12px; }
      :host-context(.dark) .col { background: #0f1a30; border-color: #1e293b; }
      .card { cursor: grab; border: 1px solid #cbd5e1; border-radius: 10px; background: #fff; padding: 10px 12px; box-shadow: 0 1px 2px rgba(0,0,0,.05); }
      .card:active { cursor: grabbing; }
      :host-context(.dark) .card { background: #111a2e; border-color: #334155; }
      .chip { display: inline-flex; align-items: center; gap: 4px; border-radius: 999px; padding: 1px 12px; font-size: 13px; font-weight: 600; }
    `,
  ],
  template: `
    <div class="flex flex-col gap-3 pb-8">

      <div class="rounded-2xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-[#0b1324]">
        <div class="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <span class="text-sm font-bold text-slate-600 dark:text-slate-300">{{ 'TASKS.KANBAN_VIEW' | translate }}</span>
          <div class="flex items-center gap-2">
            <span class="text-sm font-semibold text-slate-600 dark:text-slate-300">{{ 'TASKS.GROUP_BY' | translate }}</span>
            <div class="w-40">
              <app-dropdown [options]="groupOptions()" [value]="groupBy()" (valueChange)="groupBy.set($event)" [fullWidth]="true" size="sm" />
            </div>
          </div>
        </div>

        <div class="flex gap-4 overflow-x-auto p-4">
          @for (col of columns(); track col.name) {
            <section class="col" (dragover)="$event.preventDefault()" (drop)="drop(col.name)">
              <h2 class="mb-3 text-lg font-extrabold text-[#0f2851] dark:text-white">{{ colLabelKey(col.name) | translate }} ({{ col.tasks.length }})</h2>
              <div class="flex max-h-[62vh] flex-col gap-3 overflow-y-auto pr-1">
                @for (t of col.tasks; track t.id) {
                  <article class="card" draggable="true" (dragstart)="dragId.set(t.id)" (dragend)="dragId.set('')" (click)="open(t)">
                    <div class="flex items-center justify-between">
                      <b class="text-lg text-slate-900 dark:text-white">{{ t.id }}</b>
                      <span class="chip" [class]="typeCls[t.type]">{{ t.type }}</span>
                    </div>
                    @if (!compact()) {
                      <div class="text-slate-700 dark:text-slate-300">{{ t.container }}</div>
                      <div class="text-slate-700 dark:text-slate-300">{{ slot(t.source, t.containerSize) }} → {{ slot(t.dest, t.containerSize) }}</div>
                    }
                    <div class="mt-1.5 flex items-center gap-2">
                      <span class="chip" [class]="pri[t.priority].cls"><span class="material-icons text-base">{{ pri[t.priority].icon }}</span>{{ priorityKey(t.priority) | translate }}</span>
                      @if (t.sla === 'Overdue') {<span class="material-icons text-lg text-red-600" [title]="'TASKS.OVERDUE' | translate">warning</span>}
                    </div>
                    @if (!compact() && t.operator !== 'Unassigned') {<div class="mt-1 text-sm text-slate-700 dark:text-slate-300">{{ 'TABLE.OPERATOR' | translate }}: {{ t.operator }}</div>}
                  </article>
                }
                @if (dragId() || !col.tasks.length) {
                  <div class="rounded-xl border-2 border-dashed border-slate-300 py-6 text-center text-slate-500 dark:border-slate-600">
                    <div class="text-lg font-bold">{{ 'TASKS.DRAG_TASKS_HERE' | translate }}</div><div class="text-sm">{{ 'TASKS.DRAG_TO_CHANGE' | translate:{ field: (groupBy() === 'Status' ? ('COMMON.STATUS' | translate) : groupBy() === 'Priority' ? ('COMMON.PRIORITY' | translate) : ('COMMON.TYPE' | translate)).toLowerCase() } }}</div>
                  </div>
                }
              </div>
            </section>
          }
        </div>
        @if (hidden() > 0) {<p class="px-5 pb-3 text-xs text-slate-500">{{ 'TASKS.HIDDEN_BOARD_TASKS' | translate:{ count: hidden() } }}</p>}
      </div>

      <!-- Operator needed when moving to Assigned / In Progress -->
      @if (pending(); as p) {
        <div class="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-900/40 backdrop-blur-sm" (click)="pending.set(null)">
          <div class="w-96 rounded-2xl bg-white p-5 shadow-2xl dark:bg-[#111a2e]" (click)="$event.stopPropagation()">
            <h3 class="text-base font-extrabold text-[#0f2851] dark:text-white">{{ 'TASKS.ASSIGN_OPERATOR' | translate }}</h3>
            <p class="mt-1 text-xs text-slate-500">{{ 'TASKS.NEEDS_OPERATOR_BEFORE_MOVE' | translate:{ id: p.id, status: (colLabelKey(p.status) | translate) } }}</p>
            <app-combo class="mt-3" [value]="operator" (valueChange)="onOperator($event)" [options]="operatorOptions()" [placeholder]="'TASKS.TYPE_OR_SELECT_OPERATOR' | translate" [createLabel]="'TASKS.CREATE_NEW_OPERATOR_EL' | translate" (create)="newOperator()" inputClass="h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900 dark:border-slate-600 dark:bg-[#0b1324] dark:text-white" />
            <div class="mt-4 flex justify-end gap-2">
              <button class="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold dark:border-slate-600 dark:text-slate-200" (click)="pending.set(null)">{{ 'COMMON.CANCEL' | translate }}</button>
              <button class="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white" (click)="confirmPending()">{{ 'TASKS.ASSIGN_AND_MOVE' | translate }}</button>
            </div>
          </div>
        </div>
      }
      @if (creatingOperator()) {<app-new-operator (closed)="creatingOperator.set(false)" (created)="operatorCreated($event)" />}
    </div>
  `,
})
export class TaskBoardComponent {
  readonly slot = slotLabel;
  private readonly notifier = inject(TaskNotifier);
  private readonly store = inject(TaskStore);
  private readonly router = inject(Router);
  private readonly i18n = inject(LocalizationService);

  /** Tasks to show (the list's filtered set); defaults to every task. */
  readonly tasks = input<Task[] | null>(null);
  private readonly source = computed(() => this.tasks() ?? this.store.latest());
  readonly groupOptions = computed(() => [
    { value: 'Status', label: this.i18n.translate('COMMON.STATUS') },
    { value: 'Priority', label: this.i18n.translate('COMMON.PRIORITY') },
    { value: 'Type', label: this.i18n.translate('COMMON.TYPE') },
  ]);

  priorityKey(priority: string): string {
    switch (priority) {
      case 'High': return 'COMMON.HIGH';
      case 'Medium': return 'COMMON.MEDIUM';
      case 'Low': return 'COMMON.LOW';
      default: return priority;
    }
  }

  colLabelKey(name: string): string {
    switch (name) {
      case 'Unassigned': return 'TASKS.STATUS_UNASSIGNED';
      case 'Assigned': return 'TASKS.STATUS_ASSIGNED';
      case 'In Progress': return 'TASKS.STATUS_IN_PROGRESS';
      case 'Arrived at Pickup': return 'TASKS.STATUS_ARRIVED_PICKUP';
      case 'Pickup Done': return 'TASKS.STATUS_PICKUP_DONE';
      case 'High': return 'COMMON.HIGH';
      case 'Medium': return 'COMMON.MEDIUM';
      case 'Low': return 'COMMON.LOW';
      case 'Export': return 'TASKS.TYPE_EXPORT';
      case 'Pickup': return 'TASKS.TYPE_PICKUP';
      case 'Drop': return 'TASKS.TYPE_DROP';
      case 'Rehandle': return 'TASKS.TYPE_REHANDLE';
      case 'Cascading': return 'TASKS.CASCADING';
      case 'Empty': return 'YARD.EMPTY';
      default: return name;
    }
  }
  readonly typeCls = TYPE_CLS;
  readonly pri = PRI;
  private readonly ref = inject(TaskRef);
  readonly operators = this.ref.operators;
  readonly groupBy = signal<GroupBy>('Status');
  readonly compact = signal(false);
  readonly dragId = signal('');
  readonly pending = signal<{ id: string; status: TStatus } | null>(null);
  operator = '';

  private key(t: Task): string {
    const g = this.groupBy();
    return g === 'Status' ? t.status : g === 'Priority' ? t.priority : t.type;
  }
  readonly columns = computed(() => {
    const names = COLUMNS[this.groupBy()];
    return names.map((name) => ({ name, tasks: this.source().filter((t) => this.key(t) === name) }));
  });
  readonly hidden = computed(() => this.source().length - this.columns().reduce((n, c) => n + c.tasks.length, 0));

  open(t: Task): void {
    this.router.navigate(['/tasks', t.id]);
  }

  drop(col: string): void {
    const id = this.dragId();
    this.dragId.set('');
    const t = this.store.tasks().find((x) => x.id === id);
    if (!t || this.key(t) === col) return;
    const g = this.groupBy();
    if (g === 'Status' && col !== 'Unassigned' && t.operator === 'Unassigned') return void this.pending.set({ id, status: col as TStatus });
    const call = g === 'Priority' ? this.store.update([id], { priority: col as TPriority }) : g === 'Type' ? this.store.update([id], { type: col as TType }) : this.store.setStatus(id, col as TStatus);
    this.apply(call, this.i18n.translate('TASKS.MOVED_TO', { id, col: this.i18n.translate(this.colLabelKey(col)) }));
  }

  /** Runs a change on the server and reports the result. */
  private apply(call: Observable<unknown>, ok: string): void {
    call.subscribe({ next: () => this.say(ok), error: (err) => this.say(apiError(err, this.i18n.translate('TASKS.SAVE_CHANGE_FAILED')), 'error') });
  }

  readonly operatorOptions = computed(() => this.operators().map((o) => ({ value: o })));
  onOperator(v: string): void {
    this.operator = v.trim();
  }
  /** "Create new operator" opens the Create New Operator popup and selects the new operator. */
  readonly creatingOperator = signal(false);
  newOperator(): void {
    this.creatingOperator.set(true);
  }
  operatorCreated(op: { id: string; name: string }): void {
    this.ref.addOperator(op.name, op.id);
    this.onOperator(op.name);
  }

  confirmPending(): void {
    const p = this.pending();
    if (!p) return;
    const operator = this.operator;
    if (!operator) return;
    this.pending.set(null);
    this.apply(
      this.store.setStatus(p.id, p.status, operator),
      this.i18n.translate('TASKS.ASSIGNED_AND_MOVED', { id: p.id, operator, status: this.i18n.translate(this.colLabelKey(p.status)) })
    );
  }

  private say(m: string, kind: ToastKind = 'success'): void {
    this.notifier.show(m, kind);
  }
}
