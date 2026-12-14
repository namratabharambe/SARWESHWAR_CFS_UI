import { Injectable, inject, signal } from '@angular/core';
import { HubConnection, HubConnectionBuilder, LogLevel } from '@microsoft/signalr';
import { AuthService } from 'core/services/auth/auth.service';
import { ApiUrlService } from 'core/services/api.url.service';
import { environment } from 'environment/environment';
import { TaskNotifier } from './task-notifier';
import { TaskRealtimeEvents, TaskStatusNotification } from './task-realtime-events';

export interface RealtimeScope {
  clientId: string;
  siteId: string;
  userId: string;
}

const guid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const norm = (s: string) => (s ?? '').trim().toLowerCase();
const scopeKey = (s: RealtimeScope) => [s.userId, s.clientId, s.siteId].map(norm).join('|');

type State = 'Disconnected' | 'Connecting' | 'Connected' | 'Reconnecting';

/**
 * One SignalR connection per eligible browser tab to the YardOps task hub (<yardOpsApiUrl>/tasks/hub). Messages are
 * invalidation hints: the task screens reload from REST (no timed polling). Remote completions
 * show a toast through the existing TaskNotifier. Eligible for admins and task / stacker-operator users.
 */
@Injectable({ providedIn: 'root' })
export class TaskRealtimeService {
  private readonly auth = inject(AuthService);
  private readonly urls = inject(ApiUrlService);
  private readonly events = inject(TaskRealtimeEvents);
  private readonly notifier = inject(TaskNotifier);
  private readonly state = signal<State>('Disconnected');
  readonly connectionStatus = this.state.asReadonly();
  private connection?: HubConnection;
  private scope?: RealtimeScope;
  private epoch = 0;
  private teardown: Promise<void> = Promise.resolve();
  private retry?: ReturnType<typeof setTimeout>;
  private attempts = 0;
  private readonly seen = new Set<string>();
  private toastIds: number[] = [];

  /** Eligibility filter only; the backend JWT and scope checks are the authorization boundary. */
  private allowed(s: RealtimeScope): boolean {
    const authorized =
      this.auth.hasAdminAccess() ||
      (typeof this.auth.hasModuleAccess === 'function' &&
        (this.auth.hasModuleAccess('stacker-operator') || this.auth.hasModuleAccess('tasks')));
    return (
      environment.yardOpsRealtimeEnabled &&
      this.auth.authenticated() &&
      !this.auth.sessionExpired() &&
      !this.auth.isBypassMode() &&
      authorized &&
      !this.auth.contextLoading() &&
      norm(this.auth.selectedClientId()) === norm(s.clientId) &&
      norm(this.auth.selectedSiteId()) === norm(s.siteId) &&
      norm(this.auth.getUserId()) === norm(s.userId)
    );
  }

  private current(s: RealtimeScope, e: number): boolean {
    return this.epoch === e && !!this.scope && this.allowed(s);
  }

  /** Connects for this client / site / user, or disconnects (null). The same scope again does nothing. */
  setScope(next: RealtimeScope | null): void {
    if (next && (!guid.test(next.clientId) || !guid.test(next.siteId) || !next.userId || !this.allowed(next))) next = null;
    if (next && this.scope && scopeKey(next) === scopeKey(this.scope)) return;
    if (!next && !this.scope && !this.connection) return;

    const e = this.events.reset();
    this.epoch = e;
    this.scope = next ?? undefined;
    this.attempts = 0;
    clearTimeout(this.retry);
    this.retry = undefined;
    this.seen.clear();
    for (const id of this.toastIds) this.notifier.dismiss(id);
    this.toastIds = [];
    const old = this.connection;
    this.connection = undefined;
    this.state.set('Disconnected');
    // Stop the old transport immediately; serialize its teardown.
    const stopping = old ? old.stop().catch(() => undefined) : Promise.resolve();
    this.teardown = Promise.all([this.teardown, stopping]).then(() => undefined);
    if (next) {
      const selected = next;
      void this.teardown.then(() => this.connect(selected, e));
    }
  }

  private async connect(s: RealtimeScope, e: number): Promise<void> {
    if (!this.current(s, e) || this.connection) return;
    const params = new URLSearchParams({ clientId: s.clientId, siteId: s.siteId });
    const url = `${this.urls.yardOpsApiUrl}/tasks/hub?${params}`;
    const c = new HubConnectionBuilder()
      .withUrl(url, {
        headers: { 'X-Client-Id': s.clientId, 'X-Site-Id': s.siteId },
        accessTokenFactory: () => {
          if (!this.current(s, e)) throw new Error('Scope changed');
          const token = this.auth.getRealtimeAccessToken();
          if (!token) throw new Error('No valid session token');
          return token;
        },
      })
      .withAutomaticReconnect([0, 2000, 10000, 30000])
      .configureLogging(LogLevel.None)
      .build();
    this.connection = c;
    const active = () => this.connection === c && this.current(s, e);
    c.on('TaskStatusUpdated', (n: TaskStatusNotification) => {
      if (active() && this.auth.getRealtimeAccessToken()) this.receive(n, s, e);
    });
    c.onreconnecting(() => {
      if (active()) this.state.set('Reconnecting');
    });
    c.onreconnected(() => {
      if (active()) {
        this.state.set('Connected');
        this.attempts = 0;
        this.events.publish(e); // resync: events may have been missed while offline
      }
    });
    c.onclose(() => {
      if (active()) {
        this.connection = undefined;
        this.state.set('Disconnected');
        this.schedule(s, e);
      }
    });

    this.state.set('Connecting');
    try {
      await c.start();
      if (!active()) {
        await c.stop();
        return;
      }
      this.state.set('Connected');
      this.attempts = 0;
      this.events.publish(e); // resync after initial connect
    } catch {
      if (this.connection === c) this.connection = undefined;
      await c.stop().catch(() => undefined);
      if (this.current(s, e)) {
        this.state.set('Disconnected');
        this.schedule(s, e);
      }
    }
  }

  /** Up to five more attempts, 30 s apart, after a failed start or exhausted automatic reconnect. Polling continues. */
  private schedule(s: RealtimeScope, e: number): void {
    if (!this.current(s, e) || this.retry || this.attempts >= 5) return;
    this.attempts++;
    this.retry = setTimeout(() => {
      this.retry = undefined;
      void this.connect(s, e);
    }, 30000);
  }

  private receive(n: TaskStatusNotification, s: RealtimeScope, e: number): void {
    if (
      !n ||
      typeof n.taskId !== 'string' ||
      !n.taskId ||
      typeof n.clientId !== 'string' ||
      typeof n.siteId !== 'string' ||
      typeof n.status !== 'string' ||
      norm(n.clientId) !== norm(s.clientId) ||
      norm(n.siteId) !== norm(s.siteId)
    )
      return;
    const updatedAt = n.updatedAt == null ? '' : String(n.updatedAt);
    const prevStatus = typeof n.previousStatus === 'string' ? n.previousStatus : '';
    const key = `${n.taskId}|${n.status}|${updatedAt}`;
    if (this.seen.has(key)) return;
    if (this.seen.size >= 1000) {
      const first = this.seen.values().next().value;
      if (first !== undefined) this.seen.delete(first);
    }
    this.seen.add(key);
    this.events.publish(e, { taskId: n.taskId, status: n.status });
    // Toast only for a transition into COMPLETED made by someone else (own actions already confirm locally).
    if (
      n.status.toUpperCase() !== 'COMPLETED' ||
      prevStatus.toUpperCase() === 'COMPLETED' ||
      (typeof n.changedBy === 'string' && norm(n.changedBy) === norm(s.userId))
    )
      return;
    const container = typeof n.containerNo === 'string' ? n.containerNo : '';
    const dest = typeof n.destination === 'string' ? n.destination.trim() : '';
    const message = `Task ${n.taskId} completed${container ? ` (${container})` : ''}.` + (dest ? ` Destination: ${dest}.` : '');
    const id = this.notifier.showRealtime(message);
    this.toastIds = [...this.toastIds.slice(-3), id];
  }
}
