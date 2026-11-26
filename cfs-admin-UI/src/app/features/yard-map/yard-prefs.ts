import { Injectable, signal } from '@angular/core';

/** Yard Map KPI cards that can be switched off in Yard Map > Settings > Display. */
export const YARD_KPIS = [
  { key: 'blocks', label: 'Total Blocks' },
  { key: 'slots', label: 'Total Slots' },
  { key: 'occupied', label: 'Occupied' },
  { key: 'available', label: 'Available' },
] as const;

const KEY = 'yard-map-display-prefs';

/**
 * Yard Map display switches, stored as the HIDDEN keys (new cards default to shown), in this browser.
 * ponytail: browser only, like the operator settings; save per user once there is a settings endpoint.
 */
@Injectable({ providedIn: 'root' })
export class YardPrefs {
  private readonly hidden = signal<string[]>(this.load());

  private load(): string[] {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
      return Array.isArray(v) ? v.map(String) : [];
    } catch {
      return [];
    }
  }
  shows(k: string): boolean {
    return !this.hidden().includes(k);
  }
  set(k: string, on: boolean): void {
    this.hidden.update((h) => (on ? h.filter((x) => x !== k) : [...h.filter((x) => x !== k), k]));
    try { localStorage.setItem(KEY, JSON.stringify(this.hidden())); } catch { /* private mode: this session only */ }
  }
  reset(): void {
    this.hidden.set([]);
    try { localStorage.removeItem(KEY); } catch { /* ignore */ }
  }
}
