import { HttpClient } from '@angular/common/http';
import { Injectable, computed, effect, inject, linkedSignal, untracked } from '@angular/core';
import { ApiUrlService } from 'core/services/api.url.service';
import { AuthService } from 'core/auth/auth.service';
import { legacyPrefsKeys, prefsUserKey, readPrefs, writePrefs } from 'shared/utils/user-prefs.util';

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
 * Saved per user on the server (GET / PUT /tasks/display-settings) so they follow the user to another device, and in
 * the browser per user for an instant start: another login on the same computer starts from its own choices.
 * The newer copy wins: the server's when it was saved later (savedAt) or this browser has none; otherwise this
 * browser's, which is sent to the server again. If the server cannot be reached the browser copy is used.
 */
@Injectable({ providedIn: 'root' })
export class TaskPrefs {
  private readonly http = inject(HttpClient);
  private readonly api = `${inject(ApiUrlService).yardOpsApiUrl}/tasks/display-settings`;
  private readonly auth = inject(AuthService);
  /** Browser storage key of the signed-in user ('' while no one is signed in: nothing is loaded or saved). */
  private readonly key = computed(() => {
    const user = prefsUserKey(this.auth);
    return user ? `${KEY}:${user}` : '';
  });
  /** When this browser's copy was last changed (ms; 1 = saved by an older version, 0 = none). */
  private savedAt = 0;
  /** Bumped on every change, so a server answer that left before the change cannot overwrite it. */
  private changes = 0;
  private readonly hidden = linkedSignal<string, Record<Group, string[]>>({
    source: this.key,
    computation: (key, prev) => (key ? this.load(key) : (prev?.value ?? { ...HIDDEN_DEFAULT })),
  });

  /** On start and whenever another user signs in: that user's choices from the server. */
  private readonly fetch = effect(() => {
    if (!this.key()) return;
    untracked(() => this.pull());
  });

  private pull(): void {
    const at = this.changes;
    const key = this.key();
    this.http.get<any>(this.api).subscribe({
      next: (res) => {
        if (this.key() !== key) return; // another user signed in meanwhile
        if (this.changes !== at) return this.push(); // changed here while it was on its way: this browser's is newer
        const cur = this.hidden(); // loads this browser's copy (and its savedAt) first
        const body = res?.data ?? res?.result ?? res;
        const h = body?.hidden;
        if (!h || typeof h !== 'object') return this.savedAt ? this.push() : undefined; // nothing saved there yet
        const serverAt = Date.parse(body?.savedAt ?? body?.updatedAt ?? '') || 0;
        if (this.savedAt && serverAt < this.savedAt) return this.push(); // this browser's choice is the later one
        const list = (v: unknown) => (Array.isArray(v) ? v.map(String) : undefined);
        this.hidden.set({ visuals: list(h.visuals) ?? cur.visuals, columns: list(h.columns) ?? cur.columns, fields: list(h.fields) ?? cur.fields, detail: list(h.detail) ?? cur.detail });
        this.savedAt = serverAt || Date.now();
        this.keep();
      },
      error: () => undefined, // the browser copy stays
    });
  }

  private keep(): void {
    writePrefs(this.key(), { ...this.hidden(), savedAt: new Date(this.savedAt).toISOString() });
  }
  /** `hidden` is this screen's own key; `columns` and `visibleCards` are the API's documented lists of what is shown. */
  private push(): void {
    if (!this.key()) return;
    const h = this.hidden();
    const shown = (items: PrefItem[], off: string[]) => items.map((i) => i.key).filter((k) => !off.includes(k));
    const savedAt = new Date(this.savedAt || Date.now()).toISOString();
    this.http.put(this.api, { hidden: h, columns: shown(COLUMNS, h.columns), visibleCards: shown(VISUALS, h.visuals), savedAt }).subscribe({ error: () => undefined });
  }

  private load(key: string): Record<Group, string[]> {
    const v = readPrefs(key, untracked(() => legacyPrefsKeys(KEY, this.auth))) as any;
    if (!v || typeof v !== 'object') {
      this.savedAt = 0;
      return { ...HIDDEN_DEFAULT };
    }
    this.savedAt = Date.parse(v.savedAt ?? '') || 1;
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
    this.changes++;
    this.savedAt = Date.now();
    this.keep();
    this.push();
  }
}
