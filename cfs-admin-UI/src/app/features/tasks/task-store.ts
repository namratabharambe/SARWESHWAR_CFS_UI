import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, catchError, forkJoin, map, of, tap } from 'rxjs';
import { EquipmentStore } from '../yard-map/Components/equipment-master/equipment.store';
import { RefItem, TaskApi, TaskQuery } from './task-api';
import { DEFAULT_SETTINGS, Settings, Task, TPriority, TStatus } from './task-models';

// The models live in task-models.ts; they are re-exported here so every screen keeps one import.
export * from './task-models';

/** Readable message of a failed API call. */
export function apiError(err: any, fallback = 'The request failed. Please try again.'): string {
  const e = err?.error;
  const first = Array.isArray(e?.errors) ? e.errors[0] : undefined;
  return (typeof e === 'string' && e.length < 200 ? e : undefined) ?? e?.message ?? e?.detail ?? e?.title ?? first?.message ?? first ?? (err?.status === 0 ? 'Cannot reach the server.' : fallback);
}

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
  /** Tasks of every status (task detail, dependency chains). */
  readonly tasks = computed(() => this.everyTask());
  /** Main list: one row per container, showing its latest task. */
  readonly latest = computed(() => this.latestRows());

  constructor() {
    this.refresh();
  }

  /** Loads (or reloads) the lists from the server. */
  /** Reloads the tasks; `quiet` keeps the current rows on screen (no loading state), for background polling. */
  refresh(quiet = false): void {
    if (!quiet) this.loading.set(true);
    forkJoin({ all: this.api.listTasks(), latest: this.api.listTasks({ view: 'latest', sort: '-updatedAt' }) }).subscribe({
      next: ({ all, latest }) => {
        this.everyTask.set(all);
        this.latestRows.set(latest);
        this.error.set('');
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(apiError(err, 'Tasks could not be loaded.'));
        this.loading.set(false);
      },
    });
  }

  /** Runs a change, then reloads the lists. */
  private run<T>(call: Observable<T>): Observable<T> {
    return call.pipe(tap(() => this.refresh()));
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

  /** Board drag-and-drop and status menus: change the status (and the operator when one is picked). */
  setStatus(id: string, status: TStatus, operator?: string): Observable<unknown> {
    const operatorId = operator ? this.ref.operatorId(operator) : undefined;
    return this.run(this.api.setStatus(id, status, operatorId, operator));
  }

  /** Completes a task (the server unlocks the tasks that were waiting for it). */
  complete(id: string, stepNo?: number): Observable<unknown> {
    return this.run(this.api.complete(id, stepNo));
  }

  assign(ids: string[], operator: string): Observable<unknown> {
    return this.run(this.api.bulkAssign(ids, this.ref.operatorId(operator), operator));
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
