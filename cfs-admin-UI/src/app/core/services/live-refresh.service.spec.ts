import { TestBed } from '@angular/core/testing';
import { DestroyRef } from '@angular/core';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { of } from 'rxjs';
import { LIVE_POLL_MS, LiveRefreshService, LiveTick } from './live-refresh.service';
import { liveRefreshInterceptor } from 'core/interceptors/live-refresh.interceptor';
import { ServerStateClient } from 'shared/server-state/server-state.client';
import { TaskRealtimeEvents } from 'app/features/tasks/task-realtime-events';

describe('LiveRefreshService', () => {
  let ticks: LiveTick[];
  let http: HttpClient;
  let backend: HttpTestingController;
  let live: LiveRefreshService;
  const destroy = { onDestroy: () => () => undefined } as unknown as DestroyRef;

  beforeEach(() => {
    vi.useFakeTimers();
    sessionStorage.setItem('cfs_admin_token', 'test');
    TestBed.configureTestingModule({ providers: [provideHttpClient(withInterceptors([liveRefreshInterceptor])), provideHttpClientTesting()] });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
    live = TestBed.inject(LiveRefreshService);
    ticks = [];
    live.watch(destroy).subscribe((t) => ticks.push(t));
  });
  afterEach(() => {
    vi.useRealTimers();
    sessionStorage.removeItem('cfs_admin_token');
  });

  it('a successful save reloads every screen once (a burst is one refresh) and drops cached yard data', () => {
    const cache = TestBed.inject(ServerStateClient);
    cache.query('inventory:counts', () => of(1)).subscribe();
    cache.query('i18n:en', () => of(2), { tenantScoped: false }).subscribe();
    http.post('/yardops/api/tasks', {}).subscribe();
    http.patch('/yardops/api/tasks/T-1', {}).subscribe();
    backend.match(() => true).forEach((r) => r.flush({}));
    vi.advanceTimersByTime(500);
    expect(ticks).toEqual([{ timer: false, savedOnly: true }]);
    let refetched = 0;
    cache.query('inventory:counts', () => (refetched++, of(1))).subscribe();
    cache.query('i18n:en', () => (refetched++, of(2)), { tenantScoped: false }).subscribe();
    expect(refetched).toBe(1); // yard data asked again, translations kept
  });

  it('reads, failed saves and read-only POSTs do not refresh', () => {
    http.get('/yardops/api/tasks').subscribe();
    http.post('/yardops/api/tasks/linked', {}).subscribe();
    http.post('/yardops/api/tasks/recommendations', {}).subscribe();
    http.put('/yardops/api/display-settings/tasks', {}).subscribe();
    http.post('/yardops/api/tasks', {}).subscribe({ error: () => undefined });
    for (const r of backend.match(() => true)) {
      if (r.request.url.endsWith('/tasks') && r.request.method === 'POST') r.flush('no', { status: 400, statusText: 'Bad Request' });
      else r.flush({});
    }
    vi.advanceTimersByTime(500);
    expect(ticks).toEqual([]);
  });

  it('refreshes on the timer while signed in, marked as a timer refresh; not when signed out', () => {
    vi.advanceTimersByTime(LIVE_POLL_MS + 500);
    expect(ticks).toEqual([{ timer: true, savedOnly: false }]);
    sessionStorage.removeItem('cfs_admin_token');
    vi.advanceTimersByTime(LIVE_POLL_MS + 500);
    expect(ticks.length).toBe(1);
  });

  it('a task event refreshes, unless the client / site changed before it was handled', () => {
    const bus = TestBed.inject(TaskRealtimeEvents);
    bus.publish(bus.reset());
    vi.advanceTimersByTime(500);
    expect(ticks).toEqual([{ timer: false, savedOnly: false }]);
    bus.publish(bus.reset());
    bus.reset(); // site switched within the batching window
    vi.advanceTimersByTime(500);
    expect(ticks.length).toBe(1);
  });
});
