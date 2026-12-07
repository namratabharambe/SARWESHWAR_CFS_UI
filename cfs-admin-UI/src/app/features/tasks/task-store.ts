import { Injectable, computed, inject, signal } from '@angular/core';
import { EMPTY, Observable, Subscription, auditTime, catchError, concat, defer, distinctUntilChanged, exhaustMap, filter, forkJoin, fromEvent, interval, last, map, merge, of, share, skip, startWith, switchMap, tap, throwError } from 'rxjs';
import { EquipmentStore } from '../yard-map/Components/equipment-master/equipment.store';
import { RefItem, TaskApi, TaskQuery } from './task-api';
import { TaskRealtimeEvents } from './task-realtime-events';
import { DEFAULT_SETTINGS, Settings, Task, TPriority, TStatus } from './task-models';

// The models live in task-models.ts; they are re-exported here so every screen keeps one import.
export * from './task-models';

/** Readable message of a failed API call. */
/** The steps a task goes through, in order, before Completed (operator: Started = Assigned, Pickup = In Progress, Drop = Completed). */
const FLOW: TStatus[] = ['Assigned', 'In Progress'];

export function apiError(err: any, fallback = 'Something went wrong. Please try again.'): string {
  const status = Number(err?.status ?? -1);
  if (status === 0) return 'No network connection. Check the connection and try again.';
  if (status === 401) return 'Your session has expired. Please sign in again.';
  if (status === 403) return 'You do not have permission to do this.';
  if (status >= 500) return /try again\.$/.test(fallback) ? fallback : `${fallback} Please try again in a moment.`;
  // A business rule the yard team reads as is (e.g. "Container ... is on hold"), never error codes or system details.
  const e = err?.error;
  const first = Array.isArray(e?.errors) ? e.errors[0] : undefined;
  const text = (typeof e === 'string' ? e : undefined) ?? e?.message ?? e?.detail ?? e?.title ?? first?.message ?? first;
  return typeof text === 'string' && readable(text) ? text : fallback;
}
/** Plain operational wording: short, no codes (OPERATOR_REQUIRED), no system terms, no JSON / stack traces. */
export const readable = (t: string): boolean =>
  t.trim().length > 0 && t.length <= 200 && !/^[A-Z0-9_.]+$/.test(t.trim()) && !/[{}<>]|exception|stack ?trace|\b(api|endpoint|payload|request|response|query|sql|null|undefined|http|server|validation errors? occurred|one or more errors)\b/i.test(t);

/**
 * The task list, loaded from the YardOps API. `latest` is the main list (one row per container, its newest task, cancelled
 * latest tasks left out, as the server decides); `everyTask` is every task, used for dependency chains and lookups.
 * Every change is a call to the API followed by a reload, so the screens always show what the server holds.
 */
@Injectable({ providedIn: 'root' })
export class TaskStore {
  private readonly api = inject(TaskApi);
  private readonly ref = inject(TaskRef);
  readonly everyTask = signal<Task[]>([]);
  private readonly latestRows = signal<Task[]>([]);
  readonly loading = signal(false);
  readonly error = signal('');
  /** Tasks of every status (task detail, dependency chains). Reading it starts the full load. */
  readonly tasks = computed(() => (this.ensure(), this.everyTask()));
  /** Main list: one row per container, showing its latest task. Reading it starts the full load. */
  readonly latest = computed(() => (this.ensure(), this.latestRows()));
  /** Bumped after every change made through this store, so a screen that pages on the server reloads its page. */
  readonly changed = signal(0);
  private started = false;
  private readonly live = inject(TaskRealtimeEvents);
  private listSub?: Subscription;
  /**
   * Live updates (SignalR): a burst of hub events becomes one quiet reload (250 ms), dropped if the client / site changed
   * meanwhile. Shared, so several open task screens reload once. The full lists reload only if a screen loaded them.
   */
  private readonly liveWatch = this.live.invalidations$.pipe(
    auditTime(250),
    filter((event) => this.live.isCurrent(event)),
    tap((event) => {
      this.changed.update((n) => n + 1);
      if (this.started) this.load(true, () => this.live.isCurrent(event));
    }),
    map(() => undefined),
    share(),
  );

  /** Reloads on live task events while subscribed; use with takeUntilDestroyed, next to watch() (which stays as fallback). */
  watchLive(): Observable<void> {
    return this.liveWatch;
  }

  /**
   * The full lists load once, when a screen first reads `tasks` or `latest` (the Task List table pages on the server and
   * does not), then again only after a change made here or a Refresh. No background polling.
   * ponytail: no live updates from elsewhere (operator tablet); add a push channel (SignalR) if the backend gets one.
   */
  private ensure(): void {
    if (this.started) return;
    this.started = true;
    queueMicrotask(() => this.load()); // not inside the computed that asked
  }

  /** Reloads the tasks (starts the full load if no screen has yet). */
  refresh(quiet = false): void {
    if (!this.started) return this.ensure();
    this.load(quiet);
  }

  /**
   * `quiet` keeps the current rows on screen (no loading state), for background polling. The latest request wins (a slow
   * earlier response never overwrites a newer one); `valid` drops a live-triggered result after a client / site change.
   */
  private load(quiet = false, valid: () => boolean = () => true): void {
    this.listSub?.unsubscribe();
    if (!quiet) this.loading.set(true);
    this.listSub = forkJoin({ all: this.api.listTasks(), latest: this.api.listTasks({ view: 'latest', sort: '-updatedAt' }) }).subscribe({
      next: ({ all, latest }) => {
        if (valid()) {
          this.everyTask.set(all);
          this.latestRows.set(latest);
          this.error.set('');
        }
        this.loading.set(false);
      },
      error: (err) => {
        if (valid()) this.error.set(apiError(err, 'Unable to load tasks.'));
        this.loading.set(false);
      },
    });
  }

  /**
   * A small fingerprint of the server's task list (GET /tasks?view=latest&sort=-updatedAt&page=1&pageSize=1): the total
   * and the newest change. It changes when a task is created or updated anywhere, so a screen can reload only then.
   */
  newestKey(): Observable<string> {
    return this.api.listPage({ view: 'latest', sort: '-updatedAt', page: 1, pageSize: 1 }).pipe(map((r) => `${r.total}|${r.items[0]?.id ?? ''}|${r.items[0]?.updated ?? ''}|${r.items[0]?.status ?? ''}`));
  }

  /**
   * Auto refresh for an open screen (Tasks, Stacker Operator): while the browser tab is visible, one 1-row call every
   * 15 s (and on returning to the tab); when a task was created or changed anywhere, the lists reload quietly and
   * `changed` is bumped so a server-paged table reloads its page too. Subscribe with takeUntilDestroyed.
   * ponytail: polling; switch to a push channel (SignalR) if the backend gets one.
   */
  watch(every = 15_000): Observable<void> {
    if (typeof document === 'undefined') return EMPTY;
    return merge(interval(every).pipe(startWith(0)), fromEvent(document, 'visibilitychange')).pipe(
      filter(() => document.visibilityState === 'visible'),
      exhaustMap(() => this.newestKey().pipe(catchError(() => EMPTY))),
      distinctUntilChanged(),
      skip(1), // the first answer (on open) is the list just loaded
      tap(() => (this.changed.update((n) => n + 1), this.refresh(true))),
      map(() => undefined),
    );
  }

  /** Runs a change, then reloads the lists. */
  private run<T>(call: Observable<T>): Observable<T> {
    return call.pipe(tap(() => (this.changed.update((n) => n + 1), this.started && this.load())));
  }

  /** One task with its steps, validations and status history (GET /tasks/{id}). */
  get(id: string): Observable<Task> {
    return this.api.getTask(id);
  }
  /** Every task of a container, newest first, cancelled ones included. */
  historyOf(container: string): Observable<Task[]> {
    // GET /containers/{no}/tasks; when that is not available, the task list filtered by container.
    return this.api.containerTasks(container).pipe(
      catchError(() =>
        this.api.listTasks({ q: container }).pipe(map((l) => l.filter((t) => t.container === container).sort((a, b) => (b.created ?? 0) - (a.created ?? 0)))),
      ),
    );
  }

  /** Creates a task; the server also creates the dig-out tasks when the container is buried. Returns the created tasks. */
  add(t: Partial<Task> & { overrideReason?: string }): Observable<Task[]> {
    return this.run(this.api.createTask(t));
  }

  /** Edits fields of tasks (priority for many at once is one bulk call; anything else is one edit per task). */
  update(ids: string[], patch: Partial<Task>): Observable<unknown> {
    const keys = Object.keys(patch);
    if (keys.length === 1 && patch.priority) return this.run(this.api.bulkPriority(ids, patch.priority as TPriority));
    return this.run(forkJoin(ids.map((id) => this.api.editTask(id, patch))));
  }

  /**
   * The operatorId the API needs for Assigned / In Progress ("requires an assigned operator" otherwise): the registered
   * id when GET /operators lists the name, else the name itself (the API takes any text and shows it as the operator).
   */
  private opId(name: string): string {
    return this.ref.operatorId(name) ?? name;
  }

  /** Board drag-and-drop and status menus: change the status (and the operator when one is picked). */
  setStatus(id: string, status: TStatus, operator?: string): Observable<unknown> {
    // Completed from any screen (board drag, status menus) goes through the remaining steps, never straight from Unassigned.
    if (status === 'Completed') {
      // The full list may not be loaded (Task List pages on the server): fetch the task to know its steps.
      const known = this.everyTask().find((t) => t.id === id);
      return (known ? of(known) : this.api.getTask(id)).pipe(switchMap((t) => this.completeThrough(t, operator || t.operator)));
    }
    const operatorId = operator ? this.opId(operator) : undefined;
    return this.run(this.api.setStatus(id, status, operatorId, operator));
  }

  /** Completes a task (the server unlocks the tasks that were waiting for it). */
  complete(id: string, stepNo?: number): Observable<unknown> {
    return this.run(this.api.complete(id, stepNo));
  }

  /**
   * Completes a task through every step it has not been through yet (Assigned → In Progress → Completed), one call at a
   * time, so its history follows the operator flow instead of jumping from Unassigned to Completed. An unassigned task
   * needs an operator first. Older tasks at Arrived at Pickup / Pickup Done are completed directly.
   */
  completeThrough(t: Task, operator = t.operator): Observable<unknown> {
    const at = (['Unassigned', ...FLOW] as TStatus[]).indexOf(t.status); // -1: Waiting, On Hold … complete directly
    const named = !!operator && operator !== 'Unassigned';
    if (at === 0 && !named) return throwError(() => ({ error: { message: `Assign an operator to ${t.id} before completing it.` } }));
    const steps = (at < 0 ? [] : FLOW.slice(at)).map((s) =>
      defer(() => this.api.setStatus(t.id, s, s === 'Assigned' ? this.opId(operator) : undefined, s === 'Assigned' ? operator : undefined)),
    );
    return this.run(concat(...steps, defer(() => this.api.complete(t.id))).pipe(last()));
  }

  assign(ids: string[], operator: string): Observable<unknown> {
    return this.run(this.api.bulkAssign(ids, this.opId(operator), operator));
  }

  /** Cancel: the record is kept on the server (history), the row leaves the list. */
  remove(ids: string[]): Observable<unknown> {
    return this.run(ids.length === 1 ? this.api.cancel(ids[0]) : this.api.bulkCancel(ids));
  }

  /** Server-side filtered export (GET /tasks/export). */
  exportFile(q: TaskQuery = {}, format: 'CSV' | 'PDF' = 'CSV'): Observable<Blob> {
    return this.api.exportFile(q, format);
  }

}

/** Order tasks of one linked group so every task comes after the tasks it depends on. */
export function orderChain(tasks: Task[]): Task[] {
  const depth = (t: Task, seen = new Set<string>()): number =>
    !t.dependsOn?.length || seen.has(t.id)
      ? 0
      : 1 + Math.max(...t.dependsOn.map((id) => { const d = tasks.find((x) => x.id === id); return d ? depth(d, seen.add(t.id)) : 0; }));
  return [...tasks].sort((a, b) => depth(a) - depth(b));
}

/**
 * Reference lists for the dropdowns (operators, equipment, sites, yard slots, temporary areas), loaded once from the
 * API. The names are what the screens show; the ids are what the API takes.
 */
@Injectable({ providedIn: 'root' })
export class TaskRef {
  private readonly api = inject(TaskApi);
  readonly operatorItems = signal<RefItem[]>([]);
  readonly siteItems = signal<RefItem[]>([]);
  readonly slotItems = signal<RefItem[]>([]);
  /** Every tier row of GET /yard/slots (slot, tier, isAvailable, occupied, containerNo): the tiers each slot has. */
  readonly yardTierItems = signal<RefItem[]>([]);
  readonly tempAreaItems = signal<RefItem[]>([]);

  readonly operators = computed(() => this.operatorItems().map((o) => o.name));
  private readonly equipmentStore = inject(EquipmentStore);
  /** Registered equipment (Admin > Equipment): the codes the screens show. */
  readonly equipment = computed(() => this.equipmentStore.equipmentList().map((e) => e.equipmentId));
  readonly sites = computed(() => this.siteItems().map((s) => s.name));
  readonly slots = computed(() => this.slotItems().map((s) => s.name));
  readonly tempAreas = computed(() => this.tempAreaItems().map((s) => ({ slot: s.name, label: s.extra?.name && s.extra.name !== s.name ? `${s.name} (${s.extra.name})` : s.name })));

  constructor() {
    this.reload();
  }

  reload(): void {
    const load = <T>(call: Observable<T[]>, set: (v: T[]) => void) => call.pipe(catchError(() => of([] as T[]))).subscribe(set);
    load(this.api.operators(), (v) => this.operatorItems.set(v));
    load(this.api.sites(), (v) => this.siteItems.set(v));
    load(this.api.yardSlots({ available: true }), (v) => this.slotItems.set(v));
    load(this.api.yardSlots(), (v) => this.yardTierItems.set(v));
    load(this.api.tempAreas(), (v) => this.tempAreaItems.set(v));
  }

  operatorId(name: string): string | undefined {
    return this.operatorItems().find((o) => o.name === name)?.id || undefined;
  }
  /**
   * Adds an operator created on Create Task (a new Operator user) to the drop-down list, so every task screen offers it
   * at once. With no id, tasks send the name (taskBody falls back to `operator`).
   */
  addOperator(name: string, id = ''): void {
    const n = name.trim();
    if (n && !this.operatorItems().some((o) => o.name.toLowerCase() === n.toLowerCase())) this.operatorItems.update((l) => [...l, { id, name: n }]);
  }
  equipmentId(name: string): string | undefined {
    return this.equipmentStore.equipmentList().find((e) => e.equipmentId === name)?.id;
  }
}

/** Rehandle strategy settings, saved on the server (GET / PUT /tasks/settings). */
@Injectable({ providedIn: 'root' })
export class SettingsStore {
  private readonly api = inject(TaskApi);
  readonly settings = signal<Settings>(DEFAULT_SETTINGS);
  readonly loaded = signal(false);

  constructor() {
    this.load();
  }

  load(): void {
    this.api.getSettings().pipe(catchError(() => of({} as Partial<Settings>))).subscribe((s) => {
      this.settings.set({ ...DEFAULT_SETTINGS, ...s });
      this.loaded.set(true);
    });
  }

  /** Saves on the server, then keeps the saved values on screen. */
  save(s: Settings): Observable<unknown> {
    return this.api.saveSettings(s).pipe(tap(() => this.settings.set(s)));
  }
}
