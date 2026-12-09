import { Injectable, computed, inject, linkedSignal, untracked } from '@angular/core';
import { AuthService } from 'core/auth/auth.service';
import { legacyPrefsKeys, prefsUserKey, readPrefs, writePrefs } from 'shared/utils/user-prefs.util';

/** Yard Map KPI cards that can be switched off in Yard Map > Settings > Display. */
export const YARD_KPIS = [
  { key: 'blocks', label: 'Total Blocks' },
  { key: 'slots', label: 'Total Slots' },
  { key: 'occupied', label: 'Occupied' },
  { key: 'available', label: 'Available' },
] as const;

const KEY = 'yard-map-display-prefs';

/**
 * Yard Map display switches, stored as the HIDDEN keys (new cards default to shown), per user in this browser (like
 * the Stacker Operator settings): one user's choice does not change another's view on the same computer.
 * The first load takes over what older versions saved for every user of this browser.
 * ponytail: browser only; save on the server per user once there is a settings endpoint.
 */
@Injectable({ providedIn: 'root' })
export class YardPrefs {
  private readonly auth = inject(AuthService);
  private readonly key = computed(() => {
    const user = prefsUserKey(this.auth);
    return user ? `${KEY}:${user}` : '';
  });
  private readonly hidden = linkedSignal<string, string[]>({
    source: this.key,
    computation: (key, prev) => (key ? this.load(key) : (prev?.value ?? [])),
  });

  private load(key: string): string[] {
    const v = readPrefs(key, [...untracked(() => legacyPrefsKeys(KEY, this.auth)), KEY]);
    return Array.isArray(v) ? v.map(String) : [];
  }
  shows(k: string): boolean {
    return !this.hidden().includes(k);
  }
  set(k: string, on: boolean): void {
    this.hidden.update((h) => (on ? h.filter((x) => x !== k) : [...h.filter((x) => x !== k), k]));
    writePrefs(this.key(), this.hidden());
  }
  /** All cards shown again, saved like any other choice. */
  reset(): void {
    this.hidden.set([]);
    writePrefs(this.key(), []);
  }
}
