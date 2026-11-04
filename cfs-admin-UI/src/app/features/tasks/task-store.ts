import { Injectable, computed, signal } from '@angular/core';

export type TType = 'Pickup' | 'Drop' | 'Rehandle' | 'Cascading' | 'Empty';
export type TPriority = 'High' | 'Medium' | 'Low';
export type TStatus = 'Unassigned' | 'Assigned' | 'In Progress' | 'Waiting' | 'On Hold' | 'Completed' | 'Failed' | 'Cancelled';
export type TSla = 'On Track' | 'In Time' | 'Overdue';

export interface Task {
  id: string; // TSK-001248
  type: TType;
  priority: TPriority;
  status: TStatus;
  container: string;
  source: string;
  dest: string;
  equipment: string;
  operator: string; // 'Unassigned' when none
  due: number; // epoch ms
  sla: TSla;
  created: number;
  site: string;
  notes?: string;
  dependsOn?: string[]; // task ids that must complete first (cascading chains)
  parent?: string; // group label for linked tasks
  /** Last change (epoch ms). */
  updated?: number;
  /** Set when the task reached Completed. */
  completedAt?: number;
  /** Every status the task went through: kept for the container's task history. */
  log?: StatusEvent[];
}

export interface StatusEvent {
  at: number;
  from?: TStatus;
  to: TStatus;
}

export const TYPES: TType[] = ['Pickup', 'Drop', 'Rehandle', 'Cascading', 'Empty'];
export const PRIORITIES: TPriority[] = ['High', 'Medium', 'Low'];
export const STATUSES: TStatus[] = ['Unassigned', 'Assigned', 'In Progress', 'Waiting', 'On Hold', 'Completed', 'Failed', 'Cancelled'];
export const OPERATORS = ['Rahul Sharma', 'Amit Yadav', 'Suresh Nair', 'Neha Patel', 'Aadil Sharma', 'Rajesh Kumar'];
export const EQUIPMENT = ['RTG01', 'RTG02', 'RTG03', 'RS01', 'RS02', 'TY03', 'TY04', 'EH01'];
export const SITES = ['Main Yard', 'North Yard', 'South Yard'];
/** Dropdown value for the "+ Create new ..." entry in operator / equipment lists. */
export const NEW_ENTRY = '__new__';
export const TOTAL_TASKS = 24; // limited dummy data

const d = (day: number, h: number, m: number) => new Date(2024, 3, day, h, m).getTime(); // April 2024, as in the spec figures

// First 8 rows copied from spec Fig 2.1.
const SPEC_ROWS: Task[] = [
  { id: 'TSK-001300', type: 'Cascading', priority: 'High', status: 'Completed', container: 'HMMU7654321', source: 'A-12-05', dest: 'B-04-02', equipment: 'RTG02', operator: 'Aadil Sharma', due: d(22, 14, 0), sla: 'In Time', created: d(20, 9, 30), site: 'Main Yard', parent: 'TCLU9876543' },
  { id: 'TSK-001301', type: 'Cascading', priority: 'Medium', status: 'Assigned', container: 'CMAU1112233', source: 'A-12-04', dest: 'B-04-03', equipment: 'RTG02', operator: 'Amit Yadav', due: d(23, 10, 0), sla: 'On Track', created: d(20, 9, 35), site: 'Main Yard', parent: 'TCLU9876543', dependsOn: ['TSK-001300'] },
  { id: 'TSK-001260', type: 'Pickup', priority: 'High', status: 'Unassigned', container: 'GESU1234567', source: 'A-12-03', dest: 'B-04-01', equipment: 'RTG01', operator: 'Unassigned', due: d(23, 19, 0), sla: 'On Track', created: d(20, 12, 5), site: 'Main Yard' },
  { id: 'TSK-001261', type: 'Rehandle', priority: 'Medium', status: 'Unassigned', container: 'CMAU1112233', source: 'A-05-04', dest: 'TMP-01', equipment: 'RS01', operator: 'Unassigned', due: d(23, 20, 0), sla: 'On Track', created: d(20, 12, 10), site: 'Main Yard' },
  { id: 'TSK-001262', type: 'Drop', priority: 'Low', status: 'Unassigned', container: 'ONEU3456789', source: 'D-12-01', dest: 'A-10-03', equipment: 'TY03', operator: 'Unassigned', due: d(24, 9, 0), sla: 'In Time', created: d(20, 12, 15), site: 'South Yard' },
  { id: 'TSK-001248', type: 'Drop', priority: 'High', status: 'In Progress', container: 'GESU1234567', source: 'A-12-03', dest: 'B-04-01', equipment: 'RTG01', operator: 'Rahul Sharma', due: d(23, 14, 20), sla: 'On Track', created: d(20, 10, 24), site: 'Main Yard' },
  { id: 'TSK-001247', type: 'Pickup', priority: 'Medium', status: 'Assigned', container: 'MSKU4567890', source: 'B-04-01', dest: 'A-12-03', equipment: 'RTG02', operator: 'Amit Yadav', due: d(23, 18, 0), sla: 'On Track', created: d(20, 11, 0), site: 'Main Yard' },
  { id: 'TSK-001246', type: 'Rehandle', priority: 'High', status: 'Waiting', container: 'TCLU9876543', parent: 'TCLU9876543', dependsOn: ['TSK-001301'], source: 'C-10-02', dest: 'B-04-01', equipment: 'RS01', operator: 'Unassigned', due: d(22, 16, 30), sla: 'Overdue', created: d(20, 9, 15), site: 'North Yard' },
  { id: 'TSK-001245', type: 'Cascading', priority: 'Medium', status: 'On Hold', container: 'CMAU1112223', source: 'A-05-12', dest: 'A-12-03', equipment: 'TY03', operator: 'Suresh Nair', due: d(23, 17, 0), sla: 'On Track', created: d(20, 11, 32), site: 'Main Yard' },
  { id: 'TSK-001244', type: 'Drop', priority: 'Low', status: 'Completed', container: 'HMMU7654321', source: 'A-05-12', dest: 'B-04-01', equipment: 'TY04', operator: 'Unassigned', due: d(20, 12, 15), sla: 'In Time', created: d(20, 11, 30), site: 'South Yard' },
  { id: 'TSK-001243', type: 'Pickup', priority: 'High', status: 'Failed', container: 'ONXU1234567', source: 'B-12-01', dest: 'C-10-02', equipment: 'RS02', operator: 'Amit Yadav', due: d(23, 11, 30), sla: 'Overdue', created: d(20, 11, 32), site: 'Main Yard' },
  { id: 'TSK-001242', type: 'Rehandle', priority: 'Medium', status: 'In Progress', container: 'TGHU9876123', source: 'A-12-03', dest: 'B-05-07', equipment: 'RTG03', operator: 'Neha Patel', due: d(23, 15, 45), sla: 'In Time', created: d(20, 10, 18), site: 'North Yard' },
  { id: 'TSK-001241', type: 'Empty', priority: 'Low', status: 'Completed', container: 'EMPTY-4587', source: 'E-04-02', dest: 'E-01-01', equipment: 'EH01', operator: 'Unassigned', due: d(23, 18, 0), sla: 'In Time', created: d(20, 10, 12), site: 'South Yard' },
];

/** Deterministic filler rows (TSK-001240 downwards) - limited dummy data. */
function generate(): Task[] {
  let seed = 7;
  const rnd = (n: number) => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n);
  const pick = <T,>(a: readonly T[]) => a[rnd(a.length)];
  const prefixes = ['MSKU', 'TCLU', 'GESU', 'HMMU', 'CMAU', 'ONXU', 'TGHU'];
  const slot = () => `${pick(['A', 'B', 'C', 'E'])}-${String(1 + rnd(14)).padStart(2, '0')}-${String(1 + rnd(6)).padStart(2, '0')}`;
  const out: Task[] = [];
  for (let i = 0; i < TOTAL_TASKS - SPEC_ROWS.length; i++) {
    const n = 1240 - i; // older tasks below 1 get a TSK-9xxxxx archive id
    const status = pick(STATUSES);
    const operator = status === 'Unassigned' || status === 'Waiting' ? 'Unassigned' : pick(OPERATORS);
    const sla: TSla = status === 'Failed' ? 'Overdue' : pick(['On Track', 'In Time', 'Overdue']);
    out.push({
      id: n > 0 ? `TSK-${String(n).padStart(6, '0')}` : `TSK-9${String(-n).padStart(5, '0')}`,
      type: pick(TYPES),
      priority: pick(PRIORITIES),
      status,
      container: `${pick(prefixes)}${String(1000000 + rnd(8999999))}`,
      source: slot(),
      dest: slot(),
      equipment: pick(EQUIPMENT),
      operator,
      due: d(18 + rnd(7), 8 + rnd(12), rnd(4) * 15),
      sla,
      created: d(15 + rnd(6), 8 + rnd(10), rnd(60)),
      site: pick(SITES),
    });
  }
  return out;
}

const PATH: Record<TStatus, TStatus[]> = {
  Unassigned: ['Unassigned'],
  Waiting: ['Waiting'],
  Assigned: ['Unassigned', 'Assigned'],
  'On Hold': ['Unassigned', 'Assigned', 'On Hold'],
  'In Progress': ['Unassigned', 'Assigned', 'In Progress'],
  Completed: ['Unassigned', 'Assigned', 'In Progress', 'Completed'],
  Failed: ['Unassigned', 'Assigned', 'In Progress', 'Failed'],
  Cancelled: ['Unassigned', 'Assigned', 'Cancelled'],
};

/** Dummy history: walks the task from creation to its current status, 25 minutes per step. */
function seed(t: Task): Task {
  const path = PATH[t.status];
  const log: StatusEvent[] = path.map((to, i) => ({ at: t.created + i * 25 * 60_000, from: i ? path[i - 1] : undefined, to }));
  const updated = log[log.length - 1].at;
  return { ...t, log, updated, ...(t.status === 'Completed' ? { completedAt: updated } : {}) };
}

/** Applies a change to a task and records the status change and the update time. */
function touch(t: Task, patch: Partial<Task>): Task {
  const now = Date.now();
  const next = { ...t, ...patch, updated: now };
  if (patch.status && patch.status !== t.status) {
    next.log = [...(t.log ?? []), { at: now, from: t.status, to: patch.status }];
    if (patch.status === 'Completed') next.completedAt = now;
  }
  return next;
}

@Injectable({ providedIn: 'root' })
export class TaskStore {
  private static readonly REMOVED_KEY = 'cfs.tasks.removed';
  private readonly removed = signal<Set<string>>(new Set(this.loadRemoved()));
  /** Every task ever created (never deleted): the source for each container's history. */
  readonly everyTask = signal<Task[]>([...SPEC_ROWS, ...generate()].map(seed));
  /** All tasks that are not cancelled-and-removed (task detail, dependency chains). */
  readonly tasks = computed(() => this.everyTask().filter((t) => !this.removed().has(t.id)));

  /** Main list: one row per container, showing its latest task, newest first. A cancelled (removed) latest task hides the row. */
  readonly latest = computed(() => {
    const byContainer = new Map<string, Task>();
    for (const t of this.everyTask()) {
      const cur = byContainer.get(t.container);
      if (!cur || t.created > cur.created || (t.created === cur.created && t.id > cur.id)) byContainer.set(t.container, t);
    }
    return [...byContainer.values()].filter((t) => !this.removed().has(t.id)).sort((x, y) => y.created - x.created || (y.id > x.id ? 1 : -1));
  });

  /** Every task of a container, newest first (includes cancelled ones). */
  historyOf(container: string): Task[] {
    return this.everyTask().filter((t) => t.container === container).sort((x, y) => y.created - x.created || (y.id > x.id ? 1 : -1));
  }

  /** Cancel = the row leaves the list for good (remembered across reloads); the record itself is kept for the history. */
  remove(ids: string[]): void {
    const gone = new Set(ids);
    this.everyTask.update((all) => all.map((t) => (gone.has(t.id) ? touch(t, { status: 'Cancelled' }) : t)));
    this.removed.update((r) => new Set([...r, ...ids]));
    try {
      localStorage.setItem(TaskStore.REMOVED_KEY, JSON.stringify([...this.removed()]));
    } catch {
      /* storage unavailable: removal lasts for this session only */
    }
  }
  private loadRemoved(): string[] {
    try {
      return JSON.parse(localStorage.getItem(TaskStore.REMOVED_KEY) ?? '[]');
    } catch {
      return [];
    }
  }

  /** Next serial id: highest TSK number in the list + 1 (TSK-001302 after TSK-001301). */
  nextId(): string {
    const next = Math.max(...this.everyTask().map((x) => Number(x.id.slice(4)))) + 1;
    return `TSK-${String(next).padStart(6, '0')}`;
  }

  /** The next `count` serial ids (used to reserve ids for a task and its auto-created dependencies). */
  nextIds(count: number): string[] {
    const start = Number(this.nextId().slice(4));
    return Array.from({ length: count }, (_, i) => `TSK-${String(start + i).padStart(6, '0')}`);
  }

  add(t: Omit<Task, 'id'>, id?: string): Task {
    const now = t.created ?? Date.now();
    const task: Task = { ...t, id: id ?? this.nextId(), updated: now, log: [{ at: now, to: t.status }] };
    this.everyTask.update((all) => [task, ...all]);
    return task;
  }

  update(ids: string[], patch: Partial<Task>): void {
    const set = new Set(ids);
    this.everyTask.update((all) => all.map((t) => (set.has(t.id) ? touch(t, patch) : t)));
  }

  /** Assigning moves an Unassigned/Waiting task to Assigned. */
  /** Board drag-and-drop: change status (and optionally operator) of one task. */
  setStatus(id: string, status: TStatus, operator?: string): void {
    this.update([id], { status, ...(operator ? { operator } : {}), ...(status === 'Unassigned' ? { operator: 'Unassigned' } : {}) });
  }

  /** Complete a task and unlock (Waiting -> Unassigned) any task whose dependencies are now all complete. */
  complete(id: string): void {
    this.everyTask.update((all) => {
      const done = new Set(all.filter((t) => t.status === 'Completed').map((t) => t.id)).add(id);
      return all.map((t) =>
        t.id === id ? touch(t, { status: 'Completed' })
        : t.status === 'Waiting' && t.dependsOn?.length && t.dependsOn.every((d) => done.has(d)) ? touch(t, { status: 'Unassigned' })
        : t);
    });
  }

  assign(ids: string[], operator: string): void {
    const set = new Set(ids);
    this.everyTask.update((all) =>
      all.map((t) => (set.has(t.id) ? touch(t, { operator, status: t.status === 'Unassigned' || t.status === 'Waiting' ? 'Assigned' : t.status }) : t)),
    );
  }
}

// ---- Container / slot dummy data shared by Screens 03, 05, 06, 07 ----
export interface Alt {
  slot: string;
  score: number;
  tags: string[];
}
export interface Container {
  no: string;
  sizeType: string;
  location: string; // A-12-03
  detail: string; // Block A, Row 12, Tier 3
  hold?: string; // e.g. 'Customs'
  above?: string[]; // container numbers stacked above, in dig-out order
  suggested: Alt; // AI suggestion
  alternatives: Alt[];
}
export const CONTAINERS: Container[] = [
  { no: 'GESU1234567', sizeType: "40' Dry", location: 'A-12-03', detail: 'Block A, Row 12, Tier 3',
    suggested: { slot: 'B-04-01', score: 92, tags: ['Expert Stack', 'Same Block', 'Min Rehandle'] },
    alternatives: [{ slot: 'B-04-02', score: 88, tags: ['Expert Stack', 'Min Rehandle'] }, { slot: 'C-02-04', score: 81, tags: ['Same Block'] }, { slot: 'B-05-07', score: 76, tags: ['Min Rehandle'] }] },
  { no: 'MSKU4567890', sizeType: "20' Dry", location: 'C-10-02', detail: 'Block C, Row 10, Tier 2', hold: 'Customs',
    suggested: { slot: 'B-04-01', score: 85, tags: ['Same Block', 'Min Rehandle'] }, alternatives: [{ slot: 'B-04-03', score: 79, tags: ['Min Rehandle'] }] },
  { no: 'TCLU9876543', sizeType: "40' Reefer", location: 'A-12-03', detail: 'Block A, Row 12, Tier 1', above: ['HMMU7654321', 'CMAU1112233'],
    suggested: { slot: 'B-04-01', score: 90, tags: ['Reefer Plug', 'Min Rehandle'] }, alternatives: [{ slot: 'R-01-02', score: 84, tags: ['Reefer Plug'] }] },
  { no: 'HMMU7654321', sizeType: "40' Dry", location: 'A-12-05', detail: 'Block A, Row 12, Tier 5',
    suggested: { slot: 'TMP-01', score: 83, tags: ['Temporary Slot'] }, alternatives: [{ slot: 'B-04-02', score: 80, tags: ['Expert Stack'] }] },
  { no: 'CMAU1112233', sizeType: "40' Dry", location: 'A-12-04', detail: 'Block A, Row 12, Tier 4',
    suggested: { slot: 'TMP-01', score: 82, tags: ['Temporary Slot'] }, alternatives: [{ slot: 'G-04-03', score: 78, tags: ['Same Block'] }] },
];
export const SLOTS = ['A-12-03', 'B-04-01', 'B-04-02', 'B-04-03', 'B-05-07', 'C-02-04', 'C-10-02', 'E-01-01', 'R-01-02', 'TMP-01'];

// ---- Rehandle Strategy Settings (Screen 09) - governs Screens 05 and 06 ----
export type RehandleMode = 'Minimize Rehandles' | 'Balance Distance vs Rehandles' | 'Custom Rules';
export interface Settings {
  mode: RehandleMode;
  tempArea: string; // e.g. 'TMP-01'
  maxTempHours: number;
  sameBlock: boolean;
  avoidCritical: boolean;
  vesselSequence: boolean;
  weights: number[]; // 7 scoring weights, same order as the Screen 05 factors; total 100
}
export const TEMP_AREAS = [
  { slot: 'TMP-01', label: 'TMP-01 (Block Z)' },
  { slot: 'TMP-02', label: 'TMP-02 (Block Z)' },
  { slot: 'TMP-03', label: 'TMP-03 (Block Y)' },
];
export const DEFAULT_SETTINGS: Settings = {
  mode: 'Minimize Rehandles', tempArea: 'TMP-01', maxTempHours: 72, sameBlock: true, avoidCritical: true, vesselSequence: true,
  weights: [25, 20, 15, 15, 10, 10, 5],
};

@Injectable({ providedIn: 'root' })
export class SettingsStore {
  private static readonly KEY = 'cfs.task.settings';
  readonly settings = signal<Settings>(this.load());

  save(s: Settings): void {
    this.settings.set(s);
    try {
      localStorage.setItem(SettingsStore.KEY, JSON.stringify(s));
    } catch {
      /* storage unavailable - keep in memory only */
    }
  }
  private load(): Settings {
    try {
      return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(SettingsStore.KEY) ?? '{}') };
    } catch {
      return DEFAULT_SETTINGS;
    }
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
