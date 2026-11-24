import { NewOperatorComponent } from '../../dialogs/task-new-operator';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { forkJoin } from 'rxjs';
import { TaskNotifier, ToastKind } from '../../task-notifier';
import { BackLinkComponent } from '../../dialogs/task-header';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TaskHistoryListComponent } from '../../dialogs/task-history';
import { CancelDialogComponent, HoldDialogComponent, OptimizeDialogComponent } from '../../dialogs/task-dialogs';
import { NEW_ENTRY, orderChain, PRIORITIES, Task, TaskRef, TaskStore, TPriority, TStatus, apiError } from '../../task-store';
import { AuditEntry, TaskApi } from '../../task-api';
import { ContainerSearch } from '../../container-search';
import { TaskPrefs } from '../../task-prefs';
import { ComboComponent } from '../../dialogs/task-combo';
import { dropSlots, slotLabel } from '../../../yard-map/yard-map.service';
import { StackViewComponent } from '../../dialogs/task-stack';

type StepState = 'done' | 'active' | 'pending';

/** "F-1-A-2" -> "Block F, Row 1, Bay A, Tier 2" (the API's yardSlot order; G = ground); 40 ft "B-2-B-G" adds ", 40 ft across B-1-B + B-3-B"; "B-04-01" -> "Block B, Row 4, Tier 1". */
const slotDetail = (raw: string, size?: string) => {
  const slot = slotLabel(raw, size);
  const y = /^([A-Z0-9]+)-(\d+)-([A-Z])(?:-(G|\d+))?$/i.exec(slot.trim());
  const twin = dropSlots(slot);
  if (y) return `Block ${y[1].toUpperCase()}, Row ${+y[2]}, Bay ${y[3].toUpperCase()}${y[4] ? `, Tier ${y[4].toUpperCase()}` : ''}${twin?.size === 40 ? `, 40 ft across ${twin.names.join(' + ')}` : ''}`;
  const [b, r, t] = slot.split('-');
  return /^[A-Z]$/.test(b) && /^\d+$/.test(r ?? '') && /^\d+$/.test(t ?? '') ? `Block ${b}, Row ${+r}, Tier ${+t}` : slot;
};
const EQUIP_NAME = (e: string) =>
  e.startsWith('TY') ? `Yard Truck ${e}` : e.startsWith('RTG') ? `RTG ${e}` : e.startsWith('RS') ? `Reach Stacker ${e}` : e.startsWith('EH') ? `Empty Handler ${e}` : e;
const date = (ms: number) => new Date(ms).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).replace(',', '');
const time = (ms: number) => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });

@Component({
  selector: 'app-task-detail',
  standalone: true,
  imports: [TaskHistoryListComponent, BackLinkComponent, FormsModule, RouterLink, CancelDialogComponent, OptimizeDialogComponent, HoldDialogComponent, ComboComponent, StackViewComponent, NewOperatorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: block; }
      .panel { border: 1px solid #e2e8f0; border-radius: 14px; background: #fff; padding: 16px 18px; }
      :host-context(.dark) .panel { background: #0b1324; border-color: #1e293b; }
      .h { margin-bottom: 10px; font-size: 18px; font-weight: 800; color: #0f2851; }
      :host-context(.dark) .h { color: #fff; }
      .row { display: grid; grid-template-columns: 150px 1fr; align-items: center; gap: 8px; padding: 5px 0; font-size: 14px; }
      .row > :first-child { color: #475569; }
      .chip { display: inline-block; border-radius: 999px; padding: 2px 12px; font-size: 13px; font-weight: 600; }
      .ctl { height: 32px; border: 1px solid #cbd5e1; border-radius: 8px; padding: 0 8px; font-size: 13px; background-color: #fff; color: #0f172a; }
      :host-context(.dark) .ctl { background-color: #111a2e; border-color: #334155; color: #e2e8f0; }
    `,
  ],
  template: `
    <div class="task-page flex flex-col gap-3">
      <div><app-back-link [to]="backTo" /></div>

      @if (t(); as t) {
        <div class="panel !p-5">
          <header class="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div class="flex items-center gap-3">
              <h1 class="text-2xl font-black leading-tight tracking-tight text-[#0f2851] dark:text-white">Task {{ t.id }}</h1>
              <span class="chip bg-sky-100 text-sky-800">{{ t.status }}</span>
            </div>
            <div class="flex items-center gap-2">
              @if (editing()) {
                <button class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border transition disabled:cursor-not-allowed disabled:opacity-40 border-slate-300 text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800" (click)="editing.set(false)" title="Discard changes" aria-label="Discard changes"><span class="material-icons text-xl">close</span></button>
                <button class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border transition disabled:cursor-not-allowed disabled:opacity-40 border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700" (click)="saveEdit(t)" title="Save changes" aria-label="Save changes"><span class="material-icons text-xl">check</span></button>
              } @else {
                <button class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border transition disabled:cursor-not-allowed disabled:opacity-40 border-slate-300 text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800" (click)="startEdit(t)" title="Edit" aria-label="Edit"><span class="material-icons text-xl">edit</span></button>
              }
              <button class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border transition disabled:cursor-not-allowed disabled:opacity-40 border-blue-600 bg-blue-600 text-white hover:bg-blue-700" (click)="dlg.set('optimize')" title="Optimize again" aria-label="Optimize again"><span class="material-icons text-xl">auto_fix_high</span></button>
              <button class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border transition disabled:cursor-not-allowed disabled:opacity-40 border-slate-300 text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800" (click)="tab.set('history')" title="Task history" aria-label="Task history"><span class="material-icons text-xl">history</span></button>
              <button class="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border transition disabled:cursor-not-allowed disabled:opacity-40 border-red-300 text-red-600 hover:bg-red-50" [disabled]="t.status === 'Completed'" (click)="dlg.set('cancel')" title="Cancel task" aria-label="Cancel task"><span class="material-icons text-xl">cancel</span></button>
            </div>
          </header>

          <div class="mb-4 flex gap-6 border-b border-slate-200 text-sm font-semibold dark:border-slate-700">
            <button type="button" class="-mb-px flex cursor-pointer items-center gap-1.5 border-b-2 px-1 pb-2 transition" (click)="tab.set('details')"
              [class]="tab() === 'details' ? 'border-blue-600 text-blue-700 dark:text-sky-400' : 'border-transparent text-slate-600 hover:text-blue-700 dark:text-slate-300'">
              <span class="material-icons text-lg">info</span>Details</button>
            <button type="button" class="-mb-px flex cursor-pointer items-center gap-1.5 border-b-2 px-1 pb-2 transition" (click)="tab.set('history')"
              [class]="tab() === 'history' ? 'border-blue-600 text-blue-700 dark:text-sky-400' : 'border-transparent text-slate-600 hover:text-blue-700 dark:text-slate-300'">
              <span class="material-icons text-lg">history</span>History
              <span class="rounded-full bg-slate-200 px-1.5 text-[11px] font-bold text-slate-700 dark:bg-slate-700 dark:text-slate-200">{{ historyCount() }}</span></button>
            <button type="button" class="-mb-px flex cursor-pointer items-center gap-1.5 border-b-2 px-1 pb-2 transition" (click)="tab.set('stack')"
              [class]="tab() === 'stack' ? 'border-blue-600 text-blue-700 dark:text-sky-400' : 'border-transparent text-slate-600 hover:text-blue-700 dark:text-slate-300'">
              <span class="material-icons text-lg">view_in_ar</span>Stack Details</button>
          </div>

          <!-- always mounted so the History badge shows its count before the tab is opened -->
          <div [class.hidden]="tab() !== 'history'">
            <app-task-history-list [container]="t.container" (loaded)="historyCount.set($event)" />
            <section class="panel mt-4">
              <h2 class="h">Audit Trail</h2>
              @for (a of audit(); track $index) {
                <div class="flex flex-wrap items-center gap-x-3 border-b border-slate-200 py-2 text-sm last:border-0 dark:border-slate-700">
                  <span class="w-40 shrink-0 text-slate-500">{{ fullDate(a.at) }}</span><b>{{ a.action }}</b><span class="text-slate-500">{{ a.by }}</span><span class="flex-1">{{ a.detail }}</span>
                </div>
              } @empty {<p class="py-4 text-center text-sm text-slate-500">{{ auditError() || 'No audit entries.' }}</p>}
            </section>
          </div>
          @if (tab() === 'stack') {
            <section class="panel"><app-stack-view [no]="t.container" [dest]="t.dest" /></section>
          }
          @if (tab() === 'details') {
          <div class="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <!-- Basic information -->
            <section class="panel lg:row-span-2">
              <h2 class="h">Basic Information</h2>
              @if (prefs.shows('columns', 'type')) {
              <div class="row"><span>Task Type</span><b class="font-normal">{{ t.type }} Move</b></div>
              }
              @if (editing() || prefs.shows('columns', 'priority')) {
              <div class="row"><span>Priority</span>
                @if (editing()) {
                  <select class="ctl w-32" [(ngModel)]="editPriority">@for (p of priorities; track p) {<option>{{ p }}</option>}</select>
                } @else {
                  <span class="chip w-fit border" [class]="pCls[t.priority]">{{ t.priority }}</span>
                }</div>
              }
              @if (editing() || prefs.shows('columns', 'status')) {
              <div class="row"><span>Status</span>
                @if (editing()) {
                  <select class="ctl w-40" [(ngModel)]="editStatus" aria-label="Status">@for (s of editStatuses; track s) {<option>{{ s }}</option>}</select>
                } @else {
                  <span class="chip w-fit bg-sky-100 text-sky-800">{{ t.status }}</span>
                }</div>
              }
              @if (prefs.shows('columns', 'container')) {
              <div class="row"><span>Container No.</span><span>{{ t.container }} ({{ cInfo() }})</span></div>
              }
              @if (prefs.shows('columns', 'source')) {
              <div class="row"><span>Location Slot</span><span>{{ slot(t.source, t.containerSize) }} ({{ detail(t.source, t.containerSize) }})</span></div>
              }
              @if (prefs.shows('columns', 'dest')) {
              <div class="row"><span>Destination</span><span>{{ slot(t.dest, t.containerSize) }} ({{ detail(t.dest, t.containerSize) }})</span></div>
              }
              @if (prefs.shows('columns', 'equipment')) {
              <div class="row"><span>Assigned Equipment</span><span>{{ equip(t.equipment) }}</span></div>
              }
              @if (editing() || prefs.shows('columns', 'operator')) {
              <div class="row"><span>Assigned Operator</span>
                @if (editing()) {
                  <app-combo class="w-52" [value]="editOperator" (valueChange)="onEditOperator($event)" [options]="operatorOptions()" placeholder="Type or select operator" createLabel="Create new operator…" (create)="newOperator()" inputClass="h-8 w-full rounded-lg border border-slate-300 bg-white px-2 text-[13px] text-slate-900 dark:border-slate-600 dark:bg-[#111a2e] dark:text-slate-200" />
                } @else {<span>{{ t.operator }}</span>}</div>
              }
              @if (prefs.shows('columns', 'due')) {
              <div class="row"><span>ETA</span><span>{{ fullDate(t.due) }}{{ t.status === 'In Progress' ? ' (25 mins)' : '' }}</span></div>
              }
              @if (prefs.shows('columns', 'sla')) {
              <div class="row"><span>SLA</span>
                <span class="chip flex w-fit items-center gap-1" [class]="t.sla === 'Overdue' ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-800'">
                  <span class="material-icons text-base">schedule</span>{{ t.sla === 'Overdue' ? 'Overdue' : 'On Time' }}</span></div>
              }
              @if (prefs.shows('columns', 'created')) {
              <div class="row"><span>Created</span><span>{{ fullDate(t.created) }}{{ createdBy() ? ' by ' + createdBy() : '' }}</span></div>
              }
              @if (prefs.shows('columns', 'updated')) {
              <div class="row"><span>Last Updated</span><span>{{ fullDate(t.updated ?? t.created) }}</span></div>
              }
            </section>

            <!-- Steps -->
            <section class="panel">
              <h2 class="h">Task Steps</h2>
              <ol class="space-y-2">
                @for (s of steps(); track s.n) {
                  <li class="flex items-center gap-3">
                    <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border text-base font-bold"
                      [class]="s.state === 'done' ? 'border-emerald-300 bg-emerald-100 text-emerald-800' : s.state === 'active' ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 text-slate-500'">{{ s.n }}</span>
                    <div class="flex flex-1 items-center justify-between rounded-lg border px-3 py-2.5 text-sm"
                      [class]="s.state === 'done' ? 'border-emerald-200 bg-emerald-50 dark:bg-emerald-950/30' : s.state === 'active' ? 'border-blue-400 bg-blue-50 dark:bg-blue-950/30' : 'border-slate-200 dark:border-slate-700'">
                      <span>{{ s.label }}</span>
                      <span class="flex items-center gap-1.5 text-xs">
                        @if (s.state === 'done') {<span class="material-icons text-base text-emerald-600">check_circle</span>Completed {{ s.at }}}
                        @else if (s.state === 'active') {<span class="h-3 w-3 rounded-full bg-blue-600"></span><span>In Progress</span>}
                        @else {<span class="h-3 w-3 rounded-full border border-slate-400"></span>Pending}
                      </span>
                    </div>
                  </li>
                }
              </ol>
            </section>

            <!-- Dependencies -->
            <section class="panel">
              <h2 class="h">Dependencies</h2>
              @if (chain().length) {
                <ol>
                  @for (s of chain(); track s.t.id; let i = $index; let last = $last) {
                    <li class="flex gap-2.5">
                      <div class="flex flex-col items-center">
                        <span class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold"
                          [class]="s.t.status === 'Completed' || s.unlocked ? 'bg-blue-600 text-white' : 'bg-slate-300 text-slate-700'">{{ i + 1 }}</span>
                        @if (!last) {<span class="my-0.5 w-0.5 flex-1 bg-slate-300"></span>}
                      </div>
                      <div class="mb-2.5 flex-1 rounded-lg border px-3 py-2 text-sm" [class]="s.t.id === id ? 'border-blue-400 bg-blue-50 dark:bg-blue-950/30' : 'border-slate-200 dark:border-slate-700'">
                        <div class="flex items-center justify-between gap-2">
                          @if (s.t.id === id) {<b>{{ s.t.id }} <span class="text-xs font-semibold text-blue-700">(this task)</span></b>}
                          @else {<a [routerLink]="['/tasks', s.t.id]" class="font-bold text-blue-700 hover:underline">{{ s.t.id }}</a>}
                          <span class="chip !py-0 text-xs" [class]="s.t.status === 'Completed' ? 'bg-emerald-100 text-emerald-800' : s.t.status === 'Waiting' ? 'bg-slate-200 text-slate-600' : 'bg-sky-100 text-sky-800'">{{ s.t.status === 'Waiting' ? 'Pending' : s.t.status }}</span>
                        </div>
                        <div class="text-slate-700 dark:text-slate-300">Move {{ s.t.container }} → {{ slot(s.t.dest, s.t.containerSize) }}</div>
                        @if (!s.unlocked && s.t.status !== 'Completed') {
                          <div class="mt-0.5 flex items-center gap-1 text-xs text-slate-500"><span class="material-icons text-sm">lock</span>Unlocks after step {{ s.blockedBy }} completes</div>
                        } @else if (s.unlocked) {
                          <button class="mt-1 rounded-md bg-emerald-600 px-2.5 py-0.5 text-xs font-semibold text-white hover:bg-emerald-700" (click)="completeStep(s.t)">Mark Complete</button>
                        }
                      </div>
                    </li>
                  }
                </ol>
              } @else {
                <div class="py-8 text-center text-slate-500"><span class="material-icons-outlined text-4xl">link</span><p class="mt-1 text-sm">No blocking dependencies</p></div>
              }
            </section>

            <!-- Validations -->
            <section class="panel">
              <h2 class="h">Validations</h2>
              <ul>
                @for (v of validations(); track v.label) {
                  <li class="flex items-center gap-2 border-b border-slate-200 py-2 text-sm last:border-0 dark:border-slate-700">
                    <span class="material-icons text-lg" [class]="v.pass ? 'text-emerald-600' : 'text-red-600'">{{ v.pass ? 'check' : 'close' }}</span>
                    <span class="flex-1">{{ v.label }}</span>
                    <span class="chip flex items-center gap-1 !py-0.5" [class]="v.pass ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-700'">
                      <span class="material-icons text-sm">{{ v.pass ? 'check_circle' : 'cancel' }}</span>{{ v.pass ? 'Pass' : 'Fail' }}</span>
                  </li>
                }
              </ul>
            </section>

            <!-- Notes -->
            <section class="panel">
              <h2 class="h">Notes</h2>
              <textarea class="h-28 w-full resize-none rounded-lg border border-slate-300 p-2 text-sm dark:border-slate-700 dark:bg-[#111a2e] dark:text-white"
                maxlength="500" placeholder="Add a note..." [(ngModel)]="notes" (blur)="saveNotes(t)"></textarea>
              <div class="text-right text-sm text-slate-500">{{ notes.length }}/500</div>
            </section>
          </div>
          }
        </div>

        @if (dlg() === 'cancel') {
          <div class="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-900/40 backdrop-blur-sm" (click)="dlg.set('')">
            <div (click)="$event.stopPropagation()" class="w-full max-w-md"><app-cancel-dialog (confirmed)="cancel(t)" (closed)="dlg.set('')" /></div>
          </div>
        }
        @if (dlg() === 'optimize') {
          <div class="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-900/40 backdrop-blur-sm" (click)="dlg.set('')">
            <div (click)="$event.stopPropagation()" class="w-full max-w-md"><app-optimize-dialog (confirmed)="optimize(t)" (closed)="dlg.set('')" /></div>
          </div>
        }
        @if (holdOpen() && hold(); as h) {
          <div class="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-900/40 backdrop-blur-sm" (click)="holdOpen.set(false)">
            <div (click)="$event.stopPropagation()" class="w-full max-w-md"><app-hold-dialog [container]="t.container" [hold]="h" (details)="holdOpen.set(false)" (approval)="requestApproval(t)" (closed)="holdOpen.set(false)" /></div>
          </div>
        }
      } @else {
        <div class="panel py-12 text-center">
          @if (loading()) {<p class="text-slate-600 dark:text-slate-300">Loading task…</p>} @else {
          <p class="text-slate-600 dark:text-slate-300">Task <b>{{ id }}</b> was not found.</p>
          <a routerLink="/tasks/list" class="mt-2 inline-block font-semibold text-blue-700 hover:underline">Back to Task List</a>
          }
        </div>
      }
      @if (creatingOperator()) {<app-new-operator (closed)="creatingOperator.set(false)" (created)="operatorCreated($event)" />}
    </div>
  `,
})
export class TaskDetailComponent {
  readonly slot = slotLabel;
  private readonly notifier = inject(TaskNotifier);
  private readonly store = inject(TaskStore);
  /** Task Settings > List columns: Basic Information shows only the fields switched on there. */
  readonly prefs = inject(TaskPrefs);
  private readonly router = inject(Router);
  readonly dlg = signal<'' | 'cancel' | 'optimize'>('');
  readonly holdOpen = signal(false);
  readonly tab = signal<'details' | 'history' | 'stack'>('details');
  readonly historyCount = signal(0);
  /** Opened right after creating the task: Back goes to the main Tasks page (cards + list), not the empty create form. */
  readonly backTo = history.state?.fromCreate ? '/tasks' : '';
  readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';
  private readonly api = inject(TaskApi);
  private readonly ref = inject(TaskRef);
  private readonly search = inject(ContainerSearch);

  readonly priorities = PRIORITIES;
  readonly operators = this.ref.operators;
  readonly pCls: Record<string, string> = { High: 'border-red-400 bg-red-50 text-red-700', Medium: 'border-amber-400 bg-amber-50 text-amber-700', Low: 'border-sky-400 bg-sky-50 text-sky-700' };
  readonly detail = slotDetail;
  readonly equip = EQUIP_NAME;
  readonly fullDate = date;

  /** The task as the server holds it (steps, validations, status history): GET /tasks/{id}. */
  private readonly served = signal<Task | undefined>(undefined);
  readonly loading = signal(true);
  readonly t = computed(() => this.served() ?? this.store.tasks().find((x) => x.id === this.id));
  readonly editing = signal(false);
  /** Linked tasks of the cascading group, with lock states: GET /tasks/groups/{groupId}. */
  private readonly group = signal<Task[]>([]);
  readonly audit = signal<AuditEntry[]>([]);
  readonly auditError = signal('');
  readonly createdBy = computed(() => this.t()?.log?.[0]?.by ?? '');
  /** Container details (size, active hold) from the containers API. */
  private readonly container = signal<{ sizeType: string; hold?: string } | undefined>(undefined);
  readonly hold = computed(() => this.container()?.hold);

  /** The task list reloads every few seconds; when it shows this task changed (e.g. by the operator), reload the page's copy. */
  private readonly follow = effect(() => {
    const x = this.store.tasks().find((t) => t.id === this.id);
    const s = untracked(this.served);
    if (x && s && (x.status !== s.status || (x.updated ?? 0) > (s.updated ?? 0))) untracked(() => this.reload());
  });

  constructor() {
    this.reload();
  }

  /** Loads the task, its container, its cascading group and its audit trail. */
  private reload(): void {
    this.api.getTask(this.id).subscribe({
      next: (t) => {
        this.served.set(t);
        this.notes = t.notes ?? '';
        this.loading.set(false);
        this.search.lookup(t.container).subscribe({ next: (c) => this.container.set({ sizeType: c.sizeType, hold: c.hold }), error: () => this.container.set(undefined) });
        if (t.groupId) this.api.group(t.groupId).subscribe({ next: (g) => this.group.set(g), error: () => this.group.set([]) });
      },
      error: () => this.loading.set(false),
    });
    this.api.taskAudit(this.id).subscribe({ next: (a) => this.audit.set(a), error: (err) => this.auditError.set(apiError(err, 'The audit trail could not be loaded.')) });
  }
  /** Linked tasks of this task's group (built automatically when a task needs dig-out moves), in execution order. */
  readonly chain = computed(() => {
    const t = this.t();
    if (!t?.parent) return [];
    const tasks = orderChain(this.group().length ? this.group() : this.store.tasks().filter((x) => x.parent === t.parent));
    return tasks.map((x) => {
      const blocker = (x.dependsOn ?? []).map((id) => tasks.find((y) => y.id === id)).find((y) => y && y.status !== 'Completed');
      return {
        t: x,
        unlocked: x.unlocked ?? (!blocker && x.status !== 'Completed' && x.status !== 'Failed'),
        blockedBy: x.blockedByStep ?? (blocker ? tasks.indexOf(blocker) + 1 : 0),
      };
    });
  });
  completeStep(t: Task): void {
    const id = t.id;
    this.store.completeThrough(t).subscribe({
      next: () => {
        this.say(`${id} completed`);
        this.reload();
      },
      error: (err) => this.say(apiError(err, `${id} could not be completed.`), 'error'),
    });
  }
  readonly blockers = computed(() =>
    (this.t()?.dependsOn ?? []).map((id) => this.store.tasks().find((x) => x.id === id)).filter((x): x is Task => !!x && x.status !== 'Completed'),
  );
  editPriority: TPriority = 'Medium';
  editStatus: TStatus = 'Assigned';
  /** Statuses a task can be set to from Edit (Completed and Cancelled go through their own endpoints). */
  readonly editStatuses: TStatus[] = ['Unassigned', 'Assigned', 'In Progress', 'Arrived at Pickup', 'Pickup Done', 'Waiting', 'On Hold', 'Completed', 'Cancelled'];
  editOperator = 'Unassigned';
  notes = this.t()?.notes ?? '';

  readonly cInfo = computed(() => {
    const c = this.container();
    return c?.sizeType ? `${c.sizeType}, ${this.t()!.type}` : this.t()!.type;
  });

  /** Step states follow the task status (Fig 4.1: pick-up done, move in progress, drop pending). */
  readonly steps = computed(() => {
    const t = this.t()!;
    if (t.steps?.length) return t.steps.map((s) => ({ n: s.no, label: s.label, state: s.state, at: s.at ? time(s.at) : '' }));
    const st: StepState[] =
      t.status === 'Completed' ? ['done', 'done', 'done']
      : t.status === 'In Progress' || t.status === 'Arrived at Pickup' ? ['active', 'pending', 'pending']
      : t.status === 'Pickup Done' ? ['done', 'active', 'pending']
      : t.status === 'Failed' || t.status === 'Cancelled' ? ['pending', 'pending', 'pending']
      : t.status === 'On Hold' ? ['done', 'pending', 'pending']
      : ['pending', 'pending', 'pending'];
    const at = (m: number) => time(t.created + m * 60000);
    return [
      { n: 1, label: `Pick up container at ${slotLabel(t.source, t.containerSize)}`, state: st[0], at: at(150) },
      { n: 2, label: `Move to destination ${slotLabel(t.dest, t.containerSize)}`, state: st[1], at: at(175) },
      { n: 3, label: 'Drop and confirm', state: st[2], at: at(200) },
    ];
  });

  /** 5 automated pre-move validations; "No active holds" fails when the container is on hold. */
  readonly validations = computed(() => {
    const checks = this.t()?.checks;
    if (checks?.length) return checks;
    const hold = this.hold();
    return [
      { label: 'Container available at source', pass: true },
      { label: 'Destination slot available', pass: true },
      { label: 'No active holds', pass: !hold },
      { label: 'Equipment type valid', pass: true },
      { label: 'Weight category allowed', pass: true },
    ];
  });

  readonly operatorOptions = computed(() => this.operators().map((o) => ({ value: o })));
  onEditOperator(v: string): void {
    this.editOperator = v.trim();
  }
  /** "Create new operator" opens the Create New Operator popup and selects the new operator. */
  readonly creatingOperator = signal(false);
  newOperator(): void {
    this.creatingOperator.set(true);
  }
  operatorCreated(op: { id: string; name: string }): void {
    this.ref.addOperator(op.name, op.id);
    this.onEditOperator(op.name);
  }
  startEdit(t: Task): void {
    this.editPriority = t.priority;
    this.editStatus = t.status;
    this.editOperator = t.operator === 'Unassigned' ? '' : t.operator;
    this.editing.set(true);
  }
  saveEdit(t: Task): void {
    const calls = [];
    const status = this.editStatus;
    const operatorChanged = !!this.editOperator && this.editOperator !== t.operator;
    if (status !== t.status && (status === 'Assigned' || status === 'In Progress' || (status === 'Completed' && t.operator === 'Unassigned')) && !this.editOperator) {
      return void this.say(`Select an operator for a task that is ${status}.`, 'error');
    }
    if (this.editPriority !== t.priority) calls.push(this.store.update([t.id], { priority: this.editPriority }));
    if (status !== t.status) {
      // Completing unlocks the tasks waiting for this one and cancelling has its own reason flow, so both keep their endpoints.
      if (status === 'Completed') calls.push(this.store.completeThrough(t, this.editOperator || t.operator));
      else if (status === 'Cancelled') calls.push(this.store.remove([t.id]));
      else calls.push(this.store.setStatus(t.id, status, this.editOperator || undefined)); // also assigns the operator
    } else if (operatorChanged) {
      calls.push(this.store.assign([t.id], this.editOperator));
    }
    if (!calls.length) return void this.editing.set(false);
    forkJoin(calls).subscribe({
      next: () => {
        this.editing.set(false);
        this.say('Task updated');
        this.reload();
      },
      error: (err) => this.say(apiError(err, 'The task could not be updated.'), 'error'),
    });
  }
  saveNotes(t: Task): void {
    if (this.notes !== (t.notes ?? '')) {
      this.store.update([t.id], { notes: this.notes }).subscribe({
        next: () => {
          this.say('Note saved');
          this.reload();
        },
        error: (err) => this.say(apiError(err, 'The note could not be saved.'), 'error'),
      });
    }
  }
  cancel(t: Task): void {
    this.dlg.set('');
    this.store.remove([t.id]).subscribe({
      next: () => {
        this.notifier.show(`${t.id} cancelled and removed from the list`, 'warning');
        this.router.navigate(['/tasks/list']);
      },
      error: (err) => this.say(apiError(err, 'The task could not be cancelled.'), 'error'),
    });
  }
  /** Optimize Again confirmed: a held container is blocked (Screen 11 Hold Blocked Warning), otherwise open the panel. */
  optimize(t: Task): void {
    this.dlg.set('');
    if (this.hold()) return void this.holdOpen.set(true);
    this.router.navigate(['/tasks', t.id, 'optimize']);
  }
  requestApproval(t: Task): void {
    this.router.navigate(['/tasks/manual'], { queryParams: { container: t.container } });
  }
  private say(m: string, kind: ToastKind = 'success'): void {
    this.notifier.show(m, kind);
  }
}
