import { HttpClient } from '@angular/common/http';
import { Injectable, computed, effect, inject, linkedSignal, untracked } from '@angular/core';
import { ApiUrlService } from 'core/services/api.url.service';
import { AuthService } from 'core/auth/auth.service';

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
 * The server copy wins when it arrives; if the server cannot be reached the browser copy is used.
 */
@Injectable({ providedIn: 'root' })
export class TaskPrefs {
  private readonly http = inject(HttpClient);
  private readonly api = `${inject(ApiUrlService).yardOpsApiUrl}/tasks/display-settings`;
  private readonly auth = inject(AuthService);
  /** Browser storage key of the signed-in user (user id from the token, else the user name). */
  private readonly key = computed(() => `${KEY}:${this.auth.getUserId() || this.auth.userName()}`);
  private readonly hidden = linkedSignal(() => this.load(this.key()));

  /** On start and whenever another user signs in: that user's choices from the server. */
  private readonly fetch = effect(() => {
    this.key();
    untracked(() => this.pull());
  });

  private pull(): void {
    this.http.get<any>(this.api).subscribe({
      next: (res) => {
        const h = (res?.data ?? res?.result ?? res)?.hidden;
        if (!h || typeof h !== 'object') return; // nothing saved for this user yet
        const list = (v: unknown) => (Array.isArray(v) ? v.map(String) : undefined);
        this.hidden.set({ visuals: list(h.visuals) ?? this.hidden().visuals, columns: list(h.columns) ?? this.hidden().columns, fields: list(h.fields) ?? this.hidden().fields, detail: list(h.detail) ?? this.hidden().detail });
        this.keep();
      },
      error: () => undefined, // the browser copy stays
    });
  }

  private keep(): void {
    try { localStorage.setItem(this.key(), JSON.stringify(this.hidden())); } catch { /* private mode: keeps for this session only */ }
  }
  /** `hidden` is this screen's own key; `columns` and `visibleCards` are the API's documented lists of what is shown. */
  private push(): void {
    const h = this.hidden();
    const shown = (items: PrefItem[], off: string[]) => items.map((i) => i.key).filter((k) => !off.includes(k));
    this.http.put(this.api, { hidden: h, columns: shown(COLUMNS, h.columns), visibleCards: shown(VISUALS, h.visuals) }).subscribe({ error: () => undefined });
  }

  private load(key: string): Record<Group, string[]> {
    try {
      return { ...HIDDEN_DEFAULT, ...JSON.parse(localStorage.getItem(key) ?? '{}') };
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
    this.keep();
    this.push();
  }
  reset(): void {
    this.hidden.set({ ...HIDDEN_DEFAULT });
    try { localStorage.removeItem(this.key()); } catch { /* ignore */ }
    this.push();
  }
}
