import { Injectable, signal } from '@angular/core';

export interface PrefItem { key: string; label: string; locked?: boolean }

/** What can be shown or hidden. `locked` items are always on (the task cannot work without them). */
export const VISUALS: PrefItem[] = [
  { key: 'kpis', label: 'Summary cards (Total, In Progress, Completed, Failed)' },
  { key: 'byType', label: 'Chart: tasks by type' },
  { key: 'byPriority', label: 'Chart: tasks by priority' },
  { key: 'bySla', label: 'Chart: SLA compliance' },
];
export const COLUMNS: PrefItem[] = [
  { key: 'type', label: 'Type' }, { key: 'priority', label: 'Priority' }, { key: 'status', label: 'Status' },
  { key: 'container', label: 'Container No.' }, { key: 'source', label: 'Source' }, { key: 'dest', label: 'Destination' },
  { key: 'equipment', label: 'Equipment' }, { key: 'operator', label: 'Operator' }, { key: 'due', label: 'Due Time' },
  { key: 'sla', label: 'SLA' }, { key: 'created', label: 'Created' }, { key: 'updated', label: 'Updated' },
];
export const FIELDS: PrefItem[] = [
  { key: 'type', label: 'Task Type' }, { key: 'priority', label: 'Priority' }, { key: 'status', label: 'Status' },
  { key: 'operator', label: 'Operator' },
  { key: 'due', label: 'Due Date & Time (required by the server)', locked: true },
  { key: 'equipment', label: 'Equipment (required by the server)', locked: true },
];

type Group = 'visuals' | 'columns' | 'fields';
const KEY = 'task-display-prefs';
const HIDDEN_DEFAULT: Record<Group, string[]> = { visuals: [], columns: ['created', 'updated'], fields: [] };

/** Per-browser display choices for the Task module. Stored as the list of HIDDEN keys, so new items default to shown. */
@Injectable({ providedIn: 'root' })
export class TaskPrefs {
  private readonly hidden = signal<Record<Group, string[]>>(this.load());

  private load(): Record<Group, string[]> {
    try {
      return { ...HIDDEN_DEFAULT, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
    } catch {
      return { ...HIDDEN_DEFAULT };
    }
  }
  /** Reads the signal, so templates and computeds update when a switch is flipped. */
  shows(g: Group, k: string): boolean {
    return !this.hidden()[g].includes(k);
  }
  set(g: Group, k: string, on: boolean): void {
    const rest = this.hidden()[g].filter((x) => x !== k);
    this.hidden.update((h) => ({ ...h, [g]: on ? rest : [...rest, k] }));
    try { localStorage.setItem(KEY, JSON.stringify(this.hidden())); } catch { /* private mode: keeps for this session only */ }
  }
  reset(): void {
    this.hidden.set({ ...HIDDEN_DEFAULT });
    try { localStorage.removeItem(KEY); } catch { /* ignore */ }
  }
}
