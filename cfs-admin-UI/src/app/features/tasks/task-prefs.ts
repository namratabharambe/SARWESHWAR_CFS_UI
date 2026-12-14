import { Injectable, computed, inject, linkedSignal, untracked } from '@angular/core';
import { AuthService } from 'core/services/auth/auth.service';
import { legacyPrefsKeys, prefsUserKey, readPrefs, writePrefs } from 'shared/utility/user-prefs.util';
import { DisplaySettingsSync } from 'shared/utility/display-settings-sync';

export interface PrefItem { key: string; label: string; locked?: boolean; children?: PrefItem[] }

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
  { key: 'actions', label: 'Actions' },
];
export const FIELDS: PrefItem[] = [
  { key: 'type', label: 'Task Type' }, { key: 'priority', label: 'Priority' }, // Status is always shown on Create Task, so it has no switch here
  { key: 'operator', label: 'Operator' },
  { key: 'due', label: 'Due Date & Time' },
  { key: 'equipment', label: 'Equipment' },
];

/** Task Detail screen (opened from the list): its buttons, tabs and sections. */
export const DETAIL: PrefItem[] = [
  { key: 'edit', label: 'Edit button' }, { key: 'optimize', label: 'Optimize again button' }, { key: 'historyBtn', label: 'History button' },
  { key: 'cancel', label: 'Cancel task button' }, { key: 'steps', label: 'Task Steps' }, { key: 'dependencies', label: 'Dependencies' },
  { key: 'historyTab', label: 'History tab' }, { key: 'audit', label: 'Audit Trail (History tab)' },
  { key: 'stackTab', label: 'Stack Details tab' },
];

type Group = 'visuals' | 'columns' | 'fields' | 'detail';
const KEY = 'task-display-prefs';
const HIDDEN_DEFAULT: Record<Group, string[]> = { visuals: [], columns: ['created', 'updated'], fields: [], detail: [] };

/**
 * Each user's own display choices for the Task module, stored as the list of HIDDEN keys so new items default to shown.
 * Saved per user on the server (GET / PUT /display-settings/tasks) so they follow the user to another device, and in
 * the browser per user for an instant start; the newer copy wins (see DisplaySettingsSync).
 */
@Injectable({ providedIn: 'root' })
export class TaskPrefs {
  private readonly auth = inject(AuthService);
  /** Browser storage key of the signed-in user ('' while no one is signed in: nothing is loaded or saved). */
  private readonly key = computed(() => {
    const user = prefsUserKey(this.auth);
    return user ? `${KEY}:${user}` : '';
  });
  private readonly hidden = linkedSignal<string, Record<Group, string[]>>({
    source: this.key,
    computation: (key, prev) => (key ? this.load(key) : (prev?.value ?? { ...HIDDEN_DEFAULT })),
  });
  private readonly sync = new DisplaySettingsSync<Record<Group, string[]>>({
    module: 'tasks',
    key: this.key,
    value: this.hidden,
    parse: (v: any) => {
      const h = v?.hidden;
      if (!h || typeof h !== 'object') return undefined;
      const cur = this.hidden();
      const list = (x: unknown) => (Array.isArray(x) ? x.map(String) : undefined);
      return { visuals: list(h.visuals) ?? cur.visuals, columns: list(h.columns) ?? cur.columns, fields: list(h.fields) ?? cur.fields, detail: list(h.detail) ?? cur.detail };
    },
    toSettings: (hidden) => ({ hidden }),
    write: (key, v) => writePrefs(key, v),
  });

  private load(key: string): Record<Group, string[]> {
    const v = readPrefs(key, untracked(() => legacyPrefsKeys(KEY, this.auth))) as any;
    if (!v || typeof v !== 'object') return { ...HIDDEN_DEFAULT };
    const list = (x: unknown, d: string[]) => (Array.isArray(x) ? x.map(String) : d);
    return { visuals: list(v.visuals, HIDDEN_DEFAULT.visuals), columns: list(v.columns, HIDDEN_DEFAULT.columns), fields: list(v.fields, HIDDEN_DEFAULT.fields), detail: list(v.detail, HIDDEN_DEFAULT.detail) };
  }
  /** Reads the signal, so templates and computeds update when a switch is flipped. */
  shows(g: Group, k: string): boolean {
    return !this.hidden()[g].includes(k);
  }
  set(g: Group, k: string, on: boolean): void {
    const rest = this.hidden()[g].filter((x) => x !== k);
    this.hidden.update((h) => ({ ...h, [g]: on ? rest : [...rest, k] }));
    this.saved();
  }
  /** Back to the defaults, saved like any other choice (so the server's old copy does not come back). */
  reset(): void {
    this.hidden.set({ ...HIDDEN_DEFAULT });
    this.saved();
  }
  private saved(): void {
    this.sync.changed();
  }
}
