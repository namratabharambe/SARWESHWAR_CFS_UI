import { DestroyRef, Injectable, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, Observable, Subject, auditTime, filter, fromEvent, interval, map, merge, share, tap } from 'rxjs';
import { ServerStateClient } from 'shared/server-state/server-state.client';
import { TaskRealtimeEvents } from 'app/features/tasks/task-realtime-events';

/** How often an open screen quietly reloads while the tab is visible, for data the backend does not push (gate, yard events). */
export const LIVE_POLL_MS = 30_000;

/** One refresh: `timer` when only the 30 s timer asked (no save / task event / tab return since the last one). */
export interface LiveTick {
  timer: boolean;
  /** Only a save made in this tab asked (no task event, no tab return): the screen that saved has usually reloaded already. */
  savedOnly: boolean;
}

/** Cached reference data that does not change with yard activity: kept across live refreshes. */
const KEEP_CACHED = /^(i18n:|gate:ref:|roles:|clients:|sites:|tasks:settings|tasks:ref:sites|inventory:lookups)/;

/**
 * One "data may have changed" signal for every screen, so the UI shows live data without a Refresh click:
 * - a save / edit / delete anywhere succeeded (liveRefreshInterceptor), e.g. a popup was saved and closed;
 * - the YardOps hub (SignalR) sent a task event;
 * - every LIVE_POLL_MS while the tab is visible, and when the user comes back to the tab.
 * A burst becomes one reload (auditTime). Screens subscribe with `watch()` and reload quietly (no spinner, no reset).
 */
@Injectable({ providedIn: 'root' })
export class LiveRefreshService {
  private readonly serverState = inject(ServerStateClient);
  private readonly hub = inject(TaskRealtimeEvents);
  private readonly changes = new Subject<void>();

  private readonly visible = () => typeof document === 'undefined' || document.visibilityState === 'visible';
  private readonly authed = () => typeof sessionStorage !== 'undefined' && !!sessionStorage.getItem('cfs_admin_token');

  /** Set when something other than the timer asked for the pending refresh (a save, a task event, back to the tab). */
  private eventful = false;
  private saved = false;
  private other = false;
  /** Epoch (client / site scope) of the task events in the pending refresh; -1 when there are none. */
  private hubEpoch = -1;
  private readonly mark = () => ((this.eventful = true), (this.other = true));

  private readonly ticks$: Observable<LiveTick> = merge(
    // Something changed: drop cached answers so the reload sees it (the 20–30 s query cache would hide it).
    this.changes.pipe(tap(() => (this.invalidate(), (this.eventful = true), (this.saved = true)))),
    this.hub.invalidations$.pipe(filter((e) => this.hub.isCurrent(e)), tap((e) => (this.invalidate(), (this.eventful = true), (this.hubEpoch = e.epoch)))),
    interval(LIVE_POLL_MS).pipe(filter(() => this.visible())),
    typeof document === 'undefined' ? EMPTY : fromEvent(document, 'visibilitychange').pipe(filter(() => this.visible()), tap(this.mark)),
  ).pipe(
    filter(() => this.authed()),
    auditTime(400),
    map(() => {
      const hub = this.hubEpoch >= 0;
      // Only task events asked, and the client / site changed since: they belong to the old scope, drop them.
      const stale = hub && !this.saved && !this.other && this.hubEpoch !== this.hub.snapshot();
      const tick: LiveTick | null = stale ? null : { timer: !this.eventful, savedOnly: this.saved && !this.other && !hub };
      this.eventful = this.saved = this.other = false;
      this.hubEpoch = -1;
      return tick;
    }),
    filter((tick): tick is LiveTick => tick !== null),
    share(),
  );

  /** A change was saved (called by liveRefreshInterceptor after a successful POST / PUT / PATCH / DELETE). */
  notifyChange(): void {
    this.changes.next();
  }

  /** Emits when the screen should reload quietly; stops when the caller is destroyed. Call in an injection context. */
  watch(destroyRef: DestroyRef = inject(DestroyRef)): Observable<LiveTick> {
    return this.ticks$.pipe(takeUntilDestroyed(destroyRef));
  }

  private invalidate(): void {
    // Drop yard / task / gate / inventory answers; keep translations and other reference lists.
    const keep = (k: string) => KEEP_CACHED.test(k);
    this.serverState.invalidateWhere((key) => !keep(key));
  }
}
