export type TType = 'Export' | 'Pickup' | 'Drop' | 'Rehandle' | 'Cascading' | 'Empty';
export type TPriority = 'High' | 'Medium' | 'Low';
export type TStatus = 'Unassigned' | 'Assigned' | 'In Progress' | 'Arrived at Pickup' | 'Pickup Done' | 'Waiting' | 'On Hold' | 'Completed' | 'Failed' | 'Cancelled';
export type TSla = 'On Track' | 'In Time' | 'Overdue';

export interface StatusEvent {
  at: number;
  from?: TStatus;
  to: TStatus;
  /** who made the change */
  by?: string;
}
export interface TaskStep {
  no: number;
  label: string;
  state: 'done' | 'active' | 'pending';
  at?: number;
}
export interface TaskCheck {
  label: string;
  pass: boolean;
}

export interface Task {
  id: string; // TSK-001248
  type: TType;
  priority: TPriority;
  status: TStatus;
  container: string;
  /** Container size sent on create ("20FT" / "40FT"), as the gate recorded it. */
  containerSize?: string;
  /** ISO type code of the container (45G1, 22R1...); its type (Dry / Reefer...) is derived from it on create. */
  containerIso?: string;
  /** From the inventory record (Create Task): sent so the backend has them on the task. */
  category?: { containerType: string; movementCategory: string; specialHandling: string };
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
  parent?: string; // group of linked tasks (same as groupId)
  groupId?: string;
  /** Linked dig-out tasks of a main task (GET /tasks `subTasks`). */
  subTasks?: Task[];
  /** Last change (epoch ms). */
  updated?: number;
  /** Set when the task reached Completed. */
  completedAt?: number;
  /** Every status the task went through. */
  log?: StatusEvent[];
  operatorId?: string;
  equipmentId?: string;
  /** Tasks ever created for the container (latest view). */
  taskCount?: number;
  /** Cascading group view: lock state of this task. */
  unlocked?: boolean;
  blockedByStep?: number;
  /** Execution steps and pre-move checks of the task detail. */
  steps?: TaskStep[];
  checks?: TaskCheck[];
}

export const TYPES: TType[] = ['Pickup', 'Drop', 'Rehandle', 'Cascading', 'Empty'];
/** Label shown for a task type (the value sent to the API stays the same): Drop = Import, Pickup = Export. */
export const typeName = (t: string): string => (t === 'Drop' ? 'Import' : t === 'Pickup' || t === 'Export' ? 'Export' : t);
export const PRIORITIES: TPriority[] = ['High', 'Medium', 'Low'];
export const STATUSES: TStatus[] = ['Unassigned', 'Assigned', 'In Progress', 'Arrived at Pickup', 'Pickup Done', 'Waiting', 'On Hold', 'Completed', 'Failed', 'Cancelled'];
/** Dropdown value for the "+ Create new ..." entry in operator / equipment lists. */
export const NEW_ENTRY = '__new__';

// ---- Container / slot view models (filled from the containers and recommendations APIs)
export interface FactorScore {
  name: string;
  weight: number;
  score: number;
  note: string;
}
export interface Alt {
  slot: string;
  score: number;
  tags: string[];
  /** suitability label from the API (Excellent / Good / Fair) */
  label?: string;
  /** 7-factor score breakdown */
  factors?: FactorScore[];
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
  gateHistory?: unknown[];
}

// ---- Rehandle Strategy Settings - governs the optimization and cascading screens
export type RehandleMode = 'Minimize Rehandles' | 'Balance Distance vs Rehandles' | 'Custom Rules';
export interface Settings {
  mode: RehandleMode;
  tempArea: string; // e.g. 'TMP-01'
  maxTempHours: number;
  sameBlock: boolean;
  avoidCritical: boolean;
  vesselSequence: boolean;
  weights: number[]; // 7 scoring weights, same order as the optimization factors; total 100
}
export const DEFAULT_SETTINGS: Settings = {
  mode: 'Minimize Rehandles', tempArea: 'TMP-01', maxTempHours: 72, sameBlock: true, avoidCritical: true, vesselSequence: true,
  weights: [25, 20, 15, 15, 10, 10, 5],
};

/**
 * Table lines for a task list: a linked (cascading) task shows as "Main" with its subTasks under it as "Sub", "Sub"…;
 * `span` is the rowspan for the merged cells (Task ID, Type, Priority, Operator), 0 on the sub lines. The subtasks the
 * API also lists on their own are not repeated.
 * ponytail: only hides subtasks whose main task is in `rows` or `all`; a main task on another page shows its subs twice.
 */
/**
 * Sub tasks in dependency order for the list, read bottom-up: the lowest row has no unfinished dependency and is done
 * first, each row above waits for the one(s) below it, and the Main task (top row) comes last.
 */
export function subsByDependency(subs: Task[]): Task[] {
  const byId = new Map(subs.map((s) => [s.id, s]));
  const depth = (s: Task, seen = new Set<string>()): number =>
    seen.has(s.id) ? 0 : Math.max(-1, ...(s.dependsOn ?? []).map((id) => byId.get(id)).filter((d): d is Task => !!d).map((d) => depth(d, new Set(seen).add(s.id)))) + 1;
  return [...subs].sort((a, b) => depth(b) - depth(a)); // most dependent first (top), first step last (bottom)
}

/** A cascading chain in the order the operator works it: first Sub task ... last Sub task, then the Main task. */
export function chainOrder(main: Task): Task[] {
  return [...subsByDependency(main.subTasks ?? [])].reverse().concat(main);
}

export function taskLines(rows: Task[], all: Task[] = []) {
  const subIds = new Set([...rows, ...all].flatMap((t) => t.subTasks?.map((s) => s.id) ?? []));
  return rows
    .filter((t) => !subIds.has(t.id))
    .flatMap((t) => {
      const group = [t, ...subsByDependency(t.subTasks ?? [])];
      const ids = group.map((x) => x.id);
      const op = group.find((x) => x.operator !== 'Unassigned')?.operator ?? 'Unassigned';
      return group.map((x, i) => ({ t: x, role: group.length > 1 ? (i ? 'Sub' : 'Main') : '', span: i ? 0 : group.length, ids, op }));
    });
}
