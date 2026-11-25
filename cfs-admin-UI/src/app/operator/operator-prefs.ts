import { Injectable, signal } from '@angular/core';
import { PrefItem } from 'app/features/tasks/task-prefs';

/** Stacker Operator display switches (same idea as the Task module's settings). `locked` items always show. */
export const OP_KPIS: PrefItem[] = [
  { key: 'total', label: 'Total Tasks' }, { key: 'pending', label: 'Pending Tasks' }, { key: 'completed', label: 'Completed Today' },
  { key: 'alerts', label: 'Alerts' }, { key: 'queue', label: 'Waiting to Send' },
];
export const OP_TILES: PrefItem[] = [
  { key: 'tasks', label: 'Tasks', locked: true }, { key: 'scan', label: 'Scan Container' }, { key: 'manual', label: 'Manual Move' },
  { key: 'search', label: 'Container Search' }, { key: 'alerts', label: 'Alerts' }, { key: 'status', label: 'Break / Status' },
];
export const OP_COLUMNS: PrefItem[] = [
  { key: 'start', label: 'Start / Resume' }, { key: 'status', label: 'Status' }, { key: 'cascading', label: 'Cascading' }, { key: 'container', label: 'Container' },
  { key: 'type', label: 'Type' }, { key: 'priority', label: 'Priority' }, { key: 'due', label: 'Due' }, { key: 'source', label: 'Source' },
  { key: 'dest', label: 'Destination' }, { key: 'equipment', label: 'Equipment' }, { key: 'operator', label: 'Operator' },
  { key: 'sla', label: 'SLA' }, { key: 'actions', label: 'Actions' },
];

/** The task screen an operator works on (opened from the task list). The Task tab always shows. */
export const OP_TASK: PrefItem[] = [
  { key: 'chain', label: 'Cascading progress (Sub 1 › Sub 2 › Main) in the header' },
  {
    key: 'details', label: 'Task card details',
    // Each row of the task card (container, Pickup and Destination always show); opens as a list in Settings.
    children: [
      { key: 'd.count', label: 'Task x of y' }, { key: 'd.priority', label: 'Priority' }, { key: 'd.idLine', label: 'Task ID · Type · Due' },
      { key: 'd.equipment', label: 'Equipment' }, { key: 'd.operator', label: 'Operator' }, { key: 'd.site', label: 'Site' },
      { key: 'd.sla', label: 'SLA' }, { key: 'd.status', label: 'Status' }, { key: 'd.notes', label: 'Notes' },
    ],
  },
  { key: 'progress', label: 'Step progress bar' },
  { key: 'scansTab', label: 'Scans tab' }, { key: 'taskTab', label: 'Task tab' }, { key: 'historyTab', label: 'History tab' }, { key: 'stackTab', label: 'Stack Details tab' },
  { key: 'map', label: 'Yard map' }, { key: 'cancel', label: 'Cancel Task button' },
];

export type OpGroup = 'kpis' | 'tiles' | 'columns' | 'task';
const KEY = 'operator-display-prefs';
const HIDDEN_DEFAULT: Record<OpGroup, string[]> = { kpis: [], tiles: [], columns: [], task: [] };

/**
 * The operator's display choices, stored as the HIDDEN keys (new items default to shown), in this browser.
 * ponytail: browser only; save per user on the server when YardOps has an endpoint for operator settings.
 */
@Injectable({ providedIn: 'root' })
export class OperatorPrefs {
  private readonly hidden = signal<Record<OpGroup, string[]>>(this.load());

  private load(): Record<OpGroup, string[]> {
    try {
      return { ...HIDDEN_DEFAULT, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
    } catch {
      return { ...HIDDEN_DEFAULT };
    }
  }
  private keep(): void {
    try { localStorage.setItem(KEY, JSON.stringify(this.hidden())); } catch { /* private mode: this session only */ }
  }
  shows(g: OpGroup, k: string): boolean {
    return !this.hidden()[g].includes(k);
  }
  set(g: OpGroup, k: string, on: boolean): void {
    const rest = this.hidden()[g].filter((x) => x !== k);
    this.hidden.update((h) => ({ ...h, [g]: on ? rest : [...rest, k] }));
    this.keep();
  }
  reset(): void {
    this.hidden.set({ ...HIDDEN_DEFAULT });
    try { localStorage.removeItem(KEY); } catch { /* ignore */ }
  }
}
