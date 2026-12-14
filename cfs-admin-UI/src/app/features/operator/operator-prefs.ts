import { Injectable, computed, inject, linkedSignal, untracked } from '@angular/core';
import { AuthService } from 'core/services/auth/auth.service';
import { legacyPrefsKeys, prefsUserKey, readPrefs, writePrefs } from 'shared/utility/user-prefs.util';
import { DisplaySettingsSync } from 'shared/utility/display-settings-sync';
import { PrefItem } from 'app/features/tasks/task-prefs';

/** Stacker Operator display switches (same idea as the Task module's settings). `locked` items always show. */
export const OP_KPIS: PrefItem[] = [
  { key: 'total', label: 'Total Tasks' }, { key: 'assigned', label: 'Assigned' }, { key: 'unassigned', label: 'Unassigned' },
  { key: 'completed', label: 'Completed' }, { key: 'alerts', label: 'Alerts' },
];
export const OP_TILES: PrefItem[] = [
  { key: 'tasks', label: 'Tasks', locked: true }, { key: 'manual', label: 'Manual Move' },
  { key: 'search', label: 'Container Search' }, { key: 'yard', label: 'Yard Map' }, { key: 'alerts', label: 'Alerts' }, { key: 'status', label: 'Break / Status' },
];
export const OP_COLUMNS: PrefItem[] = [
  { key: 'start', label: 'Start / Resume' }, { key: 'status', label: 'Status' }, { key: 'cascading', label: 'Cascading' }, { key: 'container', label: 'Container' },
  { key: 'type', label: 'Type' }, { key: 'priority', label: 'Priority' }, { key: 'due', label: 'Due' }, { key: 'source', label: 'Source' },
  { key: 'dest', label: 'Destination' }, { key: 'equipment', label: 'Equipment' }, { key: 'operator', label: 'Operator' },
  { key: 'sla', label: 'SLA' }, { key: 'actions', label: 'Actions' },
];

/** The task screen an operator works on (opened from the task list). */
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
  { key: 'historyTab', label: 'History button' }, { key: 'stackTab', label: 'Stack Details button' },
  { key: 'map', label: 'Yard map' }, { key: 'cancel', label: 'Cancel Task button' },
];

export type OpGroup = 'kpis' | 'tiles' | 'columns' | 'task';
const KEY = 'operator-display-prefs';
const HIDDEN_DEFAULT: Record<OpGroup, string[]> = { kpis: [], tiles: [], columns: [], task: [] };

/**
 * Each user's own display choices, stored as the HIDDEN keys (new items default to shown), per login on this tablet:
 * one operator switching something off does not change it for the next operator who signs in here.
 * Also saved on the server (GET / PUT /display-settings/operator), so they follow the operator to another tablet.
 */
@Injectable({ providedIn: 'root' })
export class OperatorPrefs {
  private readonly auth = inject(AuthService);
  /** Storage key of the signed-in user ('' while no one is signed in); the choices reload when another user signs in. */
  private readonly key = computed(() => {
    const user = prefsUserKey(this.auth);
    return user ? `${KEY}:${user}` : '';
  });
  private readonly hidden = linkedSignal<string, Record<OpGroup, string[]>>({
    source: this.key,
    computation: (key, prev) => (key ? this.load(key) : (prev?.value ?? { ...HIDDEN_DEFAULT })),
  });

  private readonly sync = new DisplaySettingsSync<Record<OpGroup, string[]>>({
    module: 'operator',
    key: this.key,
    value: this.hidden,
    parse: (v) => (v && typeof v === 'object' && !Array.isArray(v) ? this.parse(v) : undefined),
    write: (key, v) => writePrefs(key, v),
  });

  private load(key: string): Record<OpGroup, string[]> {
    const v = readPrefs(key, untracked(() => legacyPrefsKeys(KEY, this.auth)));
    return v && typeof v === 'object' ? this.parse(v) : { ...HIDDEN_DEFAULT };
  }
  private parse(v: any): Record<OpGroup, string[]> {
    const list = (x: unknown) => (Array.isArray(x) ? x.map(String) : []);
    return { kpis: list(v.kpis), tiles: list(v.tiles), columns: list(v.columns), task: list(v.task) };
  }
  private keep(): void {
    this.sync.changed();
  }
  shows(g: OpGroup, k: string): boolean {
    return !this.hidden()[g].includes(k);
  }
  set(g: OpGroup, k: string, on: boolean): void {
    const rest = this.hidden()[g].filter((x) => x !== k);
    this.hidden.update((h) => ({ ...h, [g]: on ? rest : [...rest, k] }));
    this.keep();
  }
  /** Back to the defaults, saved like any other choice. */
  reset(): void {
    this.hidden.set({ ...HIDDEN_DEFAULT });
    this.keep();
  }
}
