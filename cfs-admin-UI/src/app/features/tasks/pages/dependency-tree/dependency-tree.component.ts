import { slotLabel } from 'app/features/yard-map/yard-map.service';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { TaskNotifier, ToastKind } from '../../task-notifier';
import { BackLinkComponent } from '../../dialogs/task-header';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { LocalizationService } from 'app/core/services/localization.service';
import { TranslatePipe } from 'shared/pipes';
import { Task, TaskStore, apiError } from '../../task-store';
import { TaskApi } from '../../task-api';

const CHIP: Record<string, string> = {
  Completed: 'border-emerald-500 text-emerald-700 bg-white', Assigned: 'border-sky-500 text-sky-700 bg-sky-50', 'In Progress': 'border-sky-500 text-sky-700 bg-sky-50', 'Arrived at Pickup': 'border-indigo-500 text-indigo-700 bg-indigo-50', 'Pickup Done': 'border-teal-500 text-teal-700 bg-teal-50',
  Unassigned: 'border-slate-300 text-slate-700 bg-slate-100', Pending: 'border-transparent text-slate-600 bg-slate-200', Waiting: 'border-transparent text-slate-600 bg-slate-200', 'On Hold': 'border-amber-400 text-amber-800 bg-amber-50',
  Failed: 'border-red-400 text-red-700 bg-red-50', Cancelled: 'border-slate-300 text-slate-500 bg-slate-100',
};

@Component({
  selector: 'app-dependency-tree',
  standalone: true,
  imports: [BackLinkComponent, RouterLink, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [':host { display: block; }'],
  template: `
    <div class="task-page flex flex-col gap-3">
      <div><app-back-link /></div>

      <div class="flex items-center justify-between">
        <h1 class="text-2xl font-black leading-tight tracking-tight text-[#0f2851] dark:text-white">{{ 'TASKS.DEPENDENCY_TREE_HEADER' | translate }}</h1>
        <a routerLink="/tasks/list" class="material-icons text-slate-500 hover:text-slate-900" [attr.aria-label]="'COMMON.CLOSE' | translate">close</a>
      </div>

      <section class="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0b1324]">
        <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div>
            <h2 class="text-xl font-extrabold text-[#0f2851] dark:text-white">{{ 'TASKS.DEPENDENCY_TREE' | translate }}</h2>
            <p class="text-slate-600 dark:text-slate-400">{{ 'TASKS.DEPENDENCY_TREE_SUB' | translate }}</p>
          </div>
          @if (groups().length > 1) {
            <select class="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm dark:border-slate-600 dark:bg-[#111a2e] dark:text-white" [value]="group()" (change)="group.set($any($event.target).value)" [attr.aria-label]="'TASKS.LINKED_TASK_GROUP' | translate">
              @for (g of groups(); track g.key) {<option [value]="g.key" [selected]="g.key === group()">{{ g.label }}</option>}
            </select>
          }
        </div>

        @if (steps().length) {
          <div class="mx-auto max-w-2xl px-4 py-6">
            <!-- parent wrapper -->
            <div class="flex items-center gap-4 rounded-xl border border-slate-300 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-[#111a2e]">
              <span class="material-icons-outlined flex h-12 w-12 items-center justify-center rounded-lg bg-sky-100 text-2xl text-blue-700">content_copy</span>
              <div>
                <div class="text-lg font-bold text-slate-900 dark:text-white">{{ title() }}</div>
                <span class="mt-1 inline-block rounded-full border px-3 py-0.5 text-sm font-medium" [class]="chip[overall()]">{{ statusKey(overall()) | translate }}</span>
              </div>
            </div>
            <div class="ml-8 h-5 w-0.5 bg-slate-500"></div>

            <ol>
              @for (s of steps(); track s.t.id; let i = $index; let last = $last) {
                <li class="flex gap-3">
                  <div class="flex flex-col items-center">
                    <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-lg font-bold"
                      [class]="s.t.status === 'Completed' || s.unlocked ? 'bg-blue-600 text-white' : 'bg-slate-300 text-slate-700'">{{ i + 1 }}</span>
                    @if (!last) {<span class="my-1 w-0.5 flex-1 bg-slate-500"></span>}
                  </div>
                  <div class="mb-4 flex flex-1 flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 shadow-sm dark:border-slate-700 dark:bg-[#111a2e]">
                    <div>
                      <a [routerLink]="['/tasks', s.t.id]" class="text-lg font-bold text-slate-900 hover:underline dark:text-white">{{ s.t.id }}</a>
                      <div class="text-slate-800 dark:text-slate-300">{{ 'TASKS.MOVE_VERB' | translate }} {{ s.t.container }} → {{ slot(s.t.dest, s.t.containerSize) }}</div>
                      @if (!s.unlocked && s.t.status !== 'Completed') {
                        <div class="mt-1 flex items-center gap-1 text-xs text-slate-500"><span class="material-icons text-sm">lock</span>{{ 'TASKS.UNLOCKS_AFTER_STEP' | translate }} {{ s.blockedBy }} {{ 'TASKS.COMPLETES_WORD' | translate }}</div>
                      }
                    </div>
                    <div class="flex items-center gap-2">
                      @if (s.t.status === 'Completed') {
                        <span class="flex items-center gap-1 rounded-full border border-emerald-500 px-3 py-0.5 font-medium text-emerald-700"><span class="material-icons text-base">check_circle</span>{{ 'TASKS.STATUS_COMPLETED' | translate }}</span>
                      } @else {
                        <span class="rounded-full border px-3 py-0.5 font-medium" [class]="chip[label(s.t)]">{{ statusKey(label(s.t)) | translate }}</span>
                        @if (s.unlocked) {
                          <button class="rounded-md bg-emerald-600 px-3 py-1 text-sm font-semibold text-white hover:bg-emerald-700" (click)="complete(s.t)">{{ 'TASKS.MARK_COMPLETE' | translate }}</button>
                        }
                      }
                    </div>
                  </div>
                </li>
              }
            </ol>
          </div>
        } @else {
          <p class="py-16 text-center text-slate-500">{{ 'TASKS.NO_LINKED_GROUPS' | translate }} <a routerLink="/tasks/cascading" class="font-semibold text-blue-700 hover:underline">{{ 'TASKS.CASCADING_PLANNER' | translate }}</a>.</p>
        }
      </section>
    </div>
  `,
})
export class DependencyTreeComponent {
  readonly slot = slotLabel;
  private readonly notifier = inject(TaskNotifier);
  private readonly store = inject(TaskStore);
  private readonly api = inject(TaskApi);
  private readonly route = inject(ActivatedRoute);
  private readonly i18n = inject(LocalizationService);
  readonly chip = CHIP;

  /** Linked-task groups: tasks sharing a `parent`, ordered by dependency chain. */
  readonly groups = computed(() => {
    const m = new Map<string, Task[]>();
    this.store.tasks().forEach((t) => t.parent && m.set(t.parent, [...(m.get(t.parent) ?? []), t]));
    return [...m.entries()].map(([key, tasks]) => ({
      key,
      tasks: this.order(tasks),
      label: `${this.order(tasks).at(-1)!.id} ${this.i18n.translate('TASKS.CASCADING_WORD')} (${tasks.length} ${this.i18n.translate('TASKS.TASKS_LOWER')})`,
    }));
  });
  readonly group = signal(this.initialGroup());

  private initialGroup(): string {
    const q = this.route.snapshot.queryParamMap;
    const byTask = q.get('task') ? this.store.tasks().find((t) => t.id === q.get('task'))?.parent : undefined;
    return q.get('parent') ?? byTask ?? this.groups()[0]?.key ?? '';
  }

  private order(tasks: Task[]): Task[] {
    const depth = (t: Task, seen = new Set<string>()): number =>
      !t.dependsOn?.length || seen.has(t.id) ? 0 : 1 + Math.max(...t.dependsOn.map((id) => { const d = tasks.find((x) => x.id === id); return d ? depth(d, seen.add(t.id)) : 0; }));
    return [...tasks].sort((a, b) => depth(a) - depth(b));
  }

  /** The selected group straight from the server (GET /tasks/groups/{groupId}): tasks with their lock states. */
  private readonly served = signal<Task[]>([]);
  private loadGroup(): void {
    const key = this.group();
    if (!key) return;
    this.api.group(key).subscribe({ next: (list) => this.served.set(list), error: () => this.served.set([]) });
  }
  private readonly loader = effect(() => {
    this.group();
    untracked(() => this.loadGroup());
  });

  readonly current = computed(() => {
    const g = this.groups().find((x) => x.key === this.group()) ?? this.groups()[0];
    const served = this.served();
    return g && served.length ? { ...g, tasks: this.order(served) } : g;
  });
  readonly title = computed(() => this.current()?.label ?? '');
  /** Steps with lock state: a task is unlocked once every task it depends on is Completed. */
  readonly steps = computed(() => {
    const tasks = this.current()?.tasks ?? [];
    return tasks.map((t, i) => {
      const deps = (t.dependsOn ?? []).map((id) => tasks.find((x) => x.id === id)).filter((x): x is Task => !!x);
      const blocker = deps.find((d) => d.status !== 'Completed');
      return {
        t,
        unlocked: t.unlocked ?? (!blocker && t.status !== 'Completed' && t.status !== 'Cancelled'),
        blockedBy: t.blockedByStep ?? (blocker ? tasks.indexOf(blocker) + 1 : i),
      };
    });
  });
  readonly overall = computed(() => {
    const st = this.steps().map((s) => s.t.status);
    return st.every((s) => s === 'Completed') ? 'Completed' : st.some((s) => s !== 'Unassigned' && s !== 'Waiting') ? 'In Progress' : 'Pending';
  });

  /** Waiting/Unassigned steps read as "Pending" like Fig 10.1; other statuses show as-is. */
  label(t: Task): string {
    return t.status === 'Waiting' ? 'Pending' : t.status;
  }

  statusKey(s: string): string {
    const m: Record<string, string> = {
      Completed: 'TASKS.STATUS_COMPLETED', Assigned: 'TASKS.STATUS_ASSIGNED', 'In Progress': 'TASKS.STATUS_IN_PROGRESS',
      'Arrived at Pickup': 'TASKS.STATUS_ARRIVED_PICKUP', 'Pickup Done': 'TASKS.STATUS_PICKUP_DONE', Unassigned: 'TASKS.STATUS_UNASSIGNED',
      Pending: 'TASKS.STATUS_PENDING', Waiting: 'TASKS.STATUS_WAITING', 'On Hold': 'TASKS.STATUS_ON_HOLD',
      Failed: 'TASKS.STATUS_FAILED', Cancelled: 'TASKS.STATUS_CANCELLED',
    };
    return m[s] ?? s;
  }

  complete(t: Task): void {
    this.store.completeThrough(t).subscribe({
      next: () => {
        this.notifier.show(`${t.id} ${this.i18n.translate('TASKS.COMPLETED_SUFFIX')}`);
        this.loadGroup();
      },
      error: (err) => this.notifier.show(apiError(err, `${t.id} ${this.i18n.translate('TASKS.COULD_NOT_COMPLETE_SUFFIX')}`), 'error'),
    });
  }
}
