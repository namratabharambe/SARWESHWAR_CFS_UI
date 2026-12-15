import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { TaskRealtimeEvents } from 'app/features/tasks/task-realtime-events';
import { OperatorLayoutComponent } from './operator-layout.component';

// Signed in: live refreshes (LiveRefreshService) run only with a session.
beforeEach(() => sessionStorage.setItem('cfs_admin_token', 'test'));
afterEach(() => sessionStorage.removeItem('cfs_admin_token'));

describe('Stacker Operator: no timed task calls', () => {
  it('never re-asks GET /tasks on a timer (the backend keeps the status; the list loads once)', async () => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    const http = TestBed.inject(HttpTestingController);
    TestBed.createComponent(OperatorLayoutComponent);
    await vi.advanceTimersByTimeAsync(0);
    http.match(() => true).forEach((r) => r.flush({ items: [], totalCount: 0 })); // whatever loads on open
    await vi.advanceTimersByTimeAsync(5 * 60_000); // 5 minutes later
    expect(http.match((q) => /\/tasks(\/[^/]+\/status)?$/.test(q.url)).length).toBe(0);
    vi.useRealTimers();
  });

  it('reloads TaskStore when a SignalR invalidation event is published', async () => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    const http = TestBed.inject(HttpTestingController);
    const bus = TestBed.inject(TaskRealtimeEvents);
    TestBed.createComponent(OperatorLayoutComponent);
    await vi.advanceTimersByTimeAsync(0);
    http.match(() => true).forEach((r) => r.flush({ items: [], totalCount: 0 }));

    bus.publish(bus.reset(), { taskId: 'TSK-99', status: 'ASSIGNED' });
    await vi.advanceTimersByTimeAsync(500); // live refreshes are batched for 400 ms

    const reloaded = http.match((q) => /\/tasks$/.test(q.url));
    expect(reloaded.length).toBe(2); // all + latest quiet reload
    reloaded.forEach((r) => r.flush({ items: [], totalCount: 0 }));
    vi.useRealTimers();
  });
});
