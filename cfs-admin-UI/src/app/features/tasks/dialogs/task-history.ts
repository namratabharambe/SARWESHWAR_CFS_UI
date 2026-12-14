import { typeName } from 'app/features/tasks/task-models';
import { ChangeDetectionStrategy, Component, effect, inject, input, output, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ModalComponent } from 'shared/components/molecules/modal/modal.component';
import { Task, TaskStore, TStatus, apiError } from '../task-store';
import { TaskApi } from '../task-api';
import { slotLabel } from '../../yard-map/yard-map.service';
import { TranslatePipe } from 'shared/pipes';
import { LocalizationService } from 'app/core/services/localization.service';

const STATUS_CLS: Record<TStatus, string> = {
  Unassigned: 'bg-slate-200 text-slate-800',
  Assigned: 'bg-sky-100 text-sky-800',
  'In Progress': 'bg-blue-100 text-blue-800',
  'Arrived at Pickup': 'bg-indigo-100 text-indigo-800',
  'Pickup Done': 'bg-teal-100 text-teal-800',
  Waiting: 'bg-violet-100 text-violet-800',
  'On Hold': 'bg-amber-100 text-amber-800',
  Completed: 'bg-emerald-100 text-emerald-800',
  Failed: 'bg-rose-100 text-rose-800',
  Cancelled: 'bg-slate-300 text-slate-700',
};

const fmt = (ms?: number) =>
  ms ? new Date(ms).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) : '—';

/** The history content: every task ever created for one container, newest first, with its status changes. */
@Component({
  selector: 'app-task-history-list',
  standalone: true,
  imports: [RouterLink, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-4">
    @if (loading()) {<p class="py-6 text-center text-sm text-slate-500">{{ 'TASKS.LOADING_HISTORY' | translate }}</p>}
    @if (error()) {<p class="py-6 text-center text-sm text-rose-600" role="alert">{{ error() }}</p>}
    @if (!loading() && !error() && !items().length) {<p class="py-6 text-center text-sm text-slate-500">{{ 'TASKS.NO_CONTAINER_HISTORY' | translate }}</p>}
    @for (t of items(); track t.id; let first = $first) {
      <section class="rounded-xl border bg-white p-4 text-[13px] dark:bg-[#111a2e]" [class]="first ? 'border-blue-400 ring-1 ring-blue-200 dark:ring-blue-900' : 'border-slate-200 dark:border-slate-700'">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <a [routerLink]="['/tasks', t.id]" (click)="navigated.emit()" class="text-base font-extrabold text-blue-700 hover:underline dark:text-sky-400">{{ t.id }}</a>
            <span class="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">{{ typeName(t.type) }}</span>
            @if (first) {<span class="rounded-full bg-amber-300 px-2 py-0.5 text-[11px] font-bold text-slate-900">{{ 'TASKS.LATEST' | translate }}</span>}
          </div>
          <span class="rounded-md px-2.5 py-0.5 text-xs font-bold" [class]="cls[t.status]">{{ t.status }}</span>
        </div>

        <dl class="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-slate-800 dark:text-slate-200">
          <div><dt class="text-slate-500">{{ 'TASKS.PREV_TO_CURRENT_STATUS' | translate }}</dt><dd class="font-semibold">{{ prev(t) }} → {{ t.status }}</dd></div>
          <div><dt class="text-slate-500">{{ 'TASKS.SOURCE_TO_DEST' | translate }}</dt><dd class="font-semibold">{{ slot(t.source, t.containerSize) }} → {{ slot(t.dest, t.containerSize) }}</dd></div>
          <div><dt class="text-slate-500">{{ 'TABLE.OPERATOR' | translate }}</dt><dd class="font-semibold">{{ t.operator }}</dd></div>
          <div><dt class="text-slate-500">{{ 'TABLE.EQUIPMENT' | translate }}</dt><dd class="font-semibold">{{ t.equipment }}</dd></div>
          <div><dt class="text-slate-500">{{ 'COMMON.CREATED' | translate }}</dt><dd class="font-semibold">{{ fmt(t.created) }}</dd></div>
          <div><dt class="text-slate-500">{{ 'COMMON.UPDATED' | translate }}</dt><dd class="font-semibold">{{ fmt(t.updated ?? t.created) }}</dd></div>
          @if (t.completedAt) {<div class="col-span-2"><dt class="text-slate-500">{{ 'TASKS.STATUS_COMPLETED' | translate }}</dt><dd class="font-semibold text-emerald-700">{{ fmt(t.completedAt) }}</dd></div>}
        </dl>

        <div class="mt-3 border-t border-slate-100 pt-3 dark:border-slate-800">
          <div class="mb-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">{{ 'TASKS.STATUS_CHANGES' | translate }}</div>
          <ol class="relative space-y-2 pl-5">
            <span class="absolute bottom-1 left-[5px] top-1 w-px bg-slate-300 dark:bg-slate-600"></span>
            @for (e of (t.log ?? []); track $index) {
              <li class="relative flex flex-wrap items-center gap-x-2">
                <span class="absolute -left-5 top-1 h-2.5 w-2.5 rounded-full border-2 border-white" [class]="e.to === 'Completed' ? 'bg-emerald-600' : e.to === 'Failed' || e.to === 'Cancelled' ? 'bg-rose-600' : 'bg-blue-600'"></span>
                <span class="w-32 shrink-0 text-slate-500">{{ fmt(e.at) }}</span>
                <span class="font-medium">{{ e.from ? e.from + ' → ' : ('TASKS.CREATED_AS' | translate) }}<b>{{ e.to }}</b>@if (e.by) {<span class="text-slate-500"> · {{ e.by }}</span>}</span>
              </li>
            }
          </ol>
        </div>
      </section>
    }
    </div>
  `,
})
export class TaskHistoryListComponent {
  readonly typeName = typeName;
  readonly slot = slotLabel;
  private readonly store = inject(TaskStore);
  private readonly api = inject(TaskApi);
  private readonly i18n = inject(LocalizationService);
  readonly container = input.required<string>();
  /** Emitted when a task link is followed (lets a popup close itself). */
  readonly navigated = output<void>();
  readonly cls = STATUS_CLS;
  readonly fmt = fmt;
  readonly items = signal<Task[]>([]);
  readonly loading = signal(false);
  readonly error = signal('');
  /** Emitted with the number of tasks once loaded (tab badges). */
  readonly loaded = output<number>();

  /** Loads on open and again whenever the task list reloads, so status changes show without reopening. */
  private readonly loader = effect(() => {
    const container = this.container();
    this.store.everyTask();
    untracked(() => {
      this.loading.set(!this.items().length);
      this.error.set('');
      this.store.historyOf(container).subscribe({
        next: (list) => {
          this.items.set(list);
          this.loading.set(false);
          this.loaded.emit(list.length);
          // A task that came without its status changes gets them from GET /tasks/{id}/history.
          list.filter((t) => !t.log?.length).forEach((t) =>
            this.api.history(t.id).subscribe((log) => this.items.update((all) => all.map((x) => (x.id === t.id ? { ...x, log } : x)))),
          );
        },
        error: (err) => {
          this.items.set([]);
          this.loading.set(false);
          this.error.set(apiError(err, this.i18n.translate('TASKS.HISTORY_LOAD_FAILED')));
        },
      });
    });
  });

  /** The status before the current one ('—' when the task has not changed yet). */
  prev(t: { log?: { from?: TStatus }[] }): string {
    return t.log && t.log.length > 1 ? (t.log[t.log.length - 1].from ?? '—') : '—';
  }
}

/** Task History popup: the same modal the Administration pages use (e.g. when a site is opened). */
@Component({
  selector: 'app-task-history',
  standalone: true,
  imports: [ModalComponent, TaskHistoryListComponent, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal [title]="'TASKS.TASK_HISTORY' | translate" [subtitle]="'TASKS.CONTAINER_SUB' | translate:{ container: container() }" icon="🕘" size="lg" (closed)="closed.emit()">
      <app-task-history-list [container]="container()" (navigated)="closed.emit()" />
    </app-modal>
  `,
})
export class TaskHistoryComponent {
  readonly container = input.required<string>();
  readonly closed = output<void>();
}
