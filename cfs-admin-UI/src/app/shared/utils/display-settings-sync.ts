import { HttpClient } from '@angular/common/http';
import { Signal, WritableSignal, effect, inject, untracked } from '@angular/core';
import { ApiUrlService } from 'core/services/api.url.service';

export type DisplayModule = 'tasks' | 'yard-map' | 'operator';

export interface DisplaySyncOptions<T> {
  module: DisplayModule;
  /** Browser storage key of the signed-in user ('' = no one signed in: nothing is loaded or saved). */
  key: Signal<string>;
  /** The store's value (reading it loads the browser copy). */
  value: WritableSignal<T>;
  /** The server's `settings` as this store's value; undefined when it is not usable. */
  parse(settings: unknown): T | undefined;
  /** The value as sent to the server (default: the value itself). */
  toSettings?(value: T): unknown;
  /** Saves the value in the browser under `key`. */
  write(key: string, value: T): void;
}

/** When the browser copy under `key` was saved (ms): its own stamp, else 1 for a copy from an older version, else 0 (none). */
function localSavedAt(key: string): number {
  try {
    const at = Date.parse(localStorage.getItem(`${key}@savedAt`) ?? '');
    if (at) return at;
    const raw = localStorage.getItem(key);
    if (raw === null) return 0;
    return Date.parse(JSON.parse(raw)?.savedAt ?? '') || 1; // the Task copy used to carry its own savedAt
  } catch {
    return 0;
  }
}
function stamp(key: string, at: number): void {
  try {
    localStorage.setItem(`${key}@savedAt`, new Date(at).toISOString());
  } catch {
    /* private mode */
  }
}

/** The settings out of a GET / PUT answer (`{ module, settings, savedAt, updatedAt }`, maybe wrapped in data / result). */
export function readDisplaySettings(res: any): { settings: unknown; savedAt: number } {
  const body = res?.data ?? res?.result ?? res;
  let settings = body?.settings ?? null;
  if (typeof settings === 'string') {
    try {
      settings = JSON.parse(settings);
    } catch {
      settings = null;
    }
  }
  return { settings, savedAt: Date.parse(body?.savedAt ?? body?.updatedAt ?? '') || 0 };
}

/**
 * Keeps a display-settings store in step with the user's copy on the server
 * (GET / PUT {yardOps}/display-settings/{module}, body `{ settings, savedAt }`), so the choices follow the user to
 * another device; the browser copy gives an instant start and is used when the server cannot be reached.
 * The newer copy wins: the server's when it was saved at or after this browser's (or this browser has none);
 * otherwise this browser's, which is sent to the server. Create it in the store's field initialisers.
 */
export class DisplaySettingsSync<T> {
  private readonly http = inject(HttpClient);
  private readonly url: string;
  /** Bumped on every change, so a server answer that left before the change cannot overwrite it. */
  private changes = 0;

  constructor(private readonly o: DisplaySyncOptions<T>) {
    this.url = `${inject(ApiUrlService).yardOpsApiUrl}/display-settings/${o.module}`;
    // On start and whenever another user signs in: that user's copy from the server.
    effect(() => {
      if (o.key()) untracked(() => this.pull());
    });
  }

  /** Call after every change of the value (including Reset): saved here and on the server. */
  changed(): void {
    const key = this.o.key();
    this.changes++;
    if (!key) return;
    this.o.write(key, this.o.value());
    stamp(key, Date.now());
    this.push();
  }

  private pull(): void {
    const at = this.changes;
    const key = this.o.key();
    this.http.get<any>(this.url).subscribe({
      next: (res) => {
        if (this.o.key() !== key) return; // another user signed in meanwhile
        if (this.changes !== at) return this.push(); // changed here while it was on its way: this browser's is newer
        this.o.value(); // loads this browser's copy first
        const mine = localSavedAt(key);
        const { settings, savedAt } = readDisplaySettings(res);
        const theirs = settings === null ? undefined : this.o.parse(settings);
        if (theirs === undefined) return mine ? this.push() : undefined; // nothing (usable) saved there yet
        if (mine && savedAt < mine) return this.push(); // this browser's choice is the later one
        this.o.value.set(theirs);
        this.o.write(key, theirs);
        stamp(key, savedAt || Date.now());
      },
      error: () => undefined, // the browser copy stays
    });
  }

  private push(): void {
    const key = this.o.key();
    if (!key) return;
    const mine = localSavedAt(key);
    const savedAt = new Date(mine > 1 ? mine : Date.now()).toISOString();
    const value = this.o.value();
    this.http.put(this.url, { settings: this.o.toSettings ? this.o.toSettings(value) : value, savedAt }).subscribe({ error: () => undefined });
  }
}
