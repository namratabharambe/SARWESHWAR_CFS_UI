import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { AuthService } from 'core/services/auth/auth.service';
import { ApiUrlService } from 'core/services/api.url.service';
import { TaskNotifier } from './task-notifier';
import { TaskRealtimeEvents, TaskStatusNotification } from './task-realtime-events';
import { RealtimeScope, TaskRealtimeService } from './task-realtime.service';

const env = vi.hoisted(() => ({ yardOpsRealtimeEnabled: true }));
vi.mock('environment/environment', () => ({ environment: env }));

/** Fake hub connections: no Azure calls. */
const hub = vi.hoisted(() => {
  const built: any[] = [];
  let failStart = false;
  return { built, setFailStart: (v: boolean) => (failStart = v), get failStart() { return failStart; } };
});
vi.mock('@microsoft/signalr', () => {
  class HubConnectionBuilder {
    private url = '';
    private options: any;
    withUrl(url: string, options: any) { this.url = url; this.options = options; return this; }
    withAutomaticReconnect() { return this; }
    configureLogging() { return this; }
    build() {
      const c: any = {
        url: this.url,
        options: this.options,
        handlers: {},
        start: vi.fn(() => (hub.failStart ? Promise.reject(new Error('negotiate failed')) : Promise.resolve())),
        stop: vi.fn(() => Promise.resolve()),
        on: (name: string, fn: any) => (c.handlers[name] = fn),
        onreconnecting: () => undefined,
        onreconnected: (fn: any) => (c.reconnected = fn),
        onclose: (fn: any) => (c.closed = fn),
      };
      hub.built.push(c);
      return c;
    }
  }
  return { HubConnectionBuilder, LogLevel: { None: 6 } };
});

const CLIENT = '01a07f00-0000-0000-0000-000000000001';
const SITE = '01a07f00-0000-0000-0000-000000000011';
const SITE2 = '01a07f00-0000-0000-0000-000000000012';
const USER = 'user-1';

describe('TaskRealtimeService', () => {
  let auth: any;
  let token: string;
  let shown: string[];
  let dismissed: number[];
  let published: number;

  const flush = async () => {
    for (let i = 0; i < 5; i++) await Promise.resolve();
  };
  const scope = (siteId = SITE): RealtimeScope => ({ clientId: CLIENT, siteId, userId: USER });
  const note = (over: Partial<TaskStatusNotification> = {}): TaskStatusNotification =>
    ({ taskId: 'TSK-1', clientId: CLIENT, siteId: SITE, containerNo: 'MSCU1234567', status: 'COMPLETED', previousStatus: 'IN_PROGRESS', updatedAt: '2026-12-07T10:00:00Z', destination: 'A-01-02', changedBy: 'user-2', ...over }) as TaskStatusNotification;

  const setup = (bypass = false, role: { admin?: boolean; modules?: string[] } = { admin: true }) => {
    hub.built.length = 0;
    hub.setFailStart(false);
    env.yardOpsRealtimeEnabled = true;
    token = 'jwt-1';
    shown = [];
    dismissed = [];
    published = 0;
    let seq = 0;
    const mods = new Set(role.modules ?? []);
    auth = {
      authenticated: signal(true),
      sessionExpired: signal(false),
      contextLoading: signal(false),
      selectedClientId: signal(CLIENT),
      selectedSiteId: signal(SITE),
      isBypassMode: () => bypass,
      hasAdminAccess: () => role.admin ?? false,
      hasModuleAccess: (m: string) => mods.has(m),
      getUserId: () => USER,
      getRealtimeAccessToken: () => token,
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: auth },
        { provide: ApiUrlService, useValue: { yardOpsApiUrl: 'https://api.test/yardops/api' } },
        { provide: TaskNotifier, useValue: { showRealtime: (m: string) => (shown.push(m), ++seq), dismiss: (id: number) => dismissed.push(id) } },
      ],
    });
    TestBed.inject(TaskRealtimeEvents).invalidations$.subscribe(() => published++);
    return TestBed.inject(TaskRealtimeService);
  };

  afterEach(() => vi.useRealTimers());

  it('flag off: never builds a connection', async () => {
    const live = setup();
    env.yardOpsRealtimeEnabled = false;
    live.setScope(scope());
    await flush();
    expect(hub.built.length).toBe(0);
  });

  it('mock bypass session: never builds a connection', async () => {
    const live = setup(true);
    live.setScope(scope());
    await flush();
    expect(hub.built.length).toBe(0);
  });

  it('non-admin stacker operator or task users can connect; users without task/operator access cannot', async () => {
    const opLive = setup(false, { admin: false, modules: ['stacker-operator'] });
    opLive.setScope(scope());
    await flush();
    expect(hub.built.length).toBe(1);
    expect(opLive.connectionStatus()).toBe('Connected');

    TestBed.resetTestingModule();
    const taskLive = setup(false, { admin: false, modules: ['tasks'] });
    taskLive.setScope(scope());
    await flush();
    expect(hub.built.length).toBe(1);
    expect(taskLive.connectionStatus()).toBe('Connected');

    TestBed.resetTestingModule();
    const gateLive = setup(false, { admin: false, modules: ['gate-events'] });
    gateLive.setScope(scope());
    await flush();
    expect(hub.built.length).toBe(0);
    expect(gateLive.connectionStatus()).toBe('Disconnected');
  });

  it('valid scope starts once at <yardOpsApiUrl>/tasks/hub; the same scope again does nothing', async () => {
    const live = setup();
    live.setScope(scope());
    live.setScope(scope());
    await flush();
    expect(hub.built.length).toBe(1);
    expect(hub.built[0].start).toHaveBeenCalledTimes(1);
    expect(hub.built[0].url).toBe(`https://api.test/yardops/api/tasks/hub?clientId=${CLIENT}&siteId=${SITE}`);
    expect(live.connectionStatus()).toBe('Connected');
    expect(published).toBe(1); // resync after connect
  });

  it('the token factory reads the current (renewed) token', async () => {
    const live = setup();
    live.setScope(scope());
    await flush();
    const factory = hub.built[0].options.accessTokenFactory;
    expect(factory()).toBe('jwt-1');
    token = 'jwt-2';
    expect(factory()).toBe('jwt-2');
  });

  it('a site change stops the old connection and ignores its late events', async () => {
    const live = setup();
    live.setScope(scope());
    await flush();
    const old = hub.built[0];
    auth.selectedSiteId.set(SITE2);
    live.setScope(scope(SITE2));
    await flush();
    expect(old.stop).toHaveBeenCalled();
    expect(hub.built.length).toBe(2);
    old.handlers['TaskStatusUpdated'](note({ taskId: 'TSK-OLD' }));
    expect(shown).toEqual([]);
  });

  it('a remote completion shows one toast, a repeated event none', async () => {
    const live = setup();
    live.setScope(scope());
    await flush();
    const on = hub.built[0].handlers['TaskStatusUpdated'];
    on(note());
    on(note());
    expect(shown).toEqual(['Task TSK-1 completed (MSCU1234567). Destination: A-01-02.']);
  });

  it('own completion and non-completion updates refresh without a toast', async () => {
    const live = setup();
    live.setScope(scope());
    await flush();
    const on = hub.built[0].handlers['TaskStatusUpdated'];
    const before = published;
    on(note({ changedBy: USER }));
    on(note({ status: 'IN_PROGRESS', previousStatus: 'ASSIGNED', updatedAt: 'x' }));
    on(note({ status: 'ASSIGNED', previousStatus: null as any, updatedAt: null as any }));
    expect(shown).toEqual([]);
    expect(published).toBe(before + 3);
  });

  it('malformed or other-site payloads are ignored', async () => {
    const live = setup();
    live.setScope(scope());
    await flush();
    const on = hub.built[0].handlers['TaskStatusUpdated'];
    const before = published;
    on(note({ siteId: SITE2 }));
    on({ taskId: 5 } as any);
    on(null as any);
    expect(shown).toEqual([]);
    expect(published).toBe(before);
  });

  it('disconnect (null) dismisses live toasts and stops the connection', async () => {
    const live = setup();
    live.setScope(scope());
    await flush();
    hub.built[0].handlers['TaskStatusUpdated'](note());
    live.setScope(null);
    expect(dismissed).toEqual([1]);
    expect(hub.built[0].stop).toHaveBeenCalled();
    expect(live.connectionStatus()).toBe('Disconnected');
  });

  it('reconnect publishes an invalidation', async () => {
    const live = setup();
    live.setScope(scope());
    await flush();
    const before = published;
    hub.built[0].reconnected!();
    expect(published).toBe(before + 1);
  });

  it('a failed start retries at most five times, 30 s apart, and timers clear on disconnect', async () => {
    vi.useFakeTimers();
    const live = setup();
    hub.setFailStart(true);
    live.setScope(scope());
    await vi.advanceTimersByTimeAsync(0);
    expect(hub.built.length).toBe(1);
    for (let i = 0; i < 7; i++) await vi.advanceTimersByTimeAsync(30_000);
    expect(hub.built.length).toBe(6); // first try + 5 retries
    live.setScope(null);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(hub.built.length).toBe(6);
  });
});
