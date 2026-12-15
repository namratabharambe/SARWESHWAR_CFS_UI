import { TestBed } from '@angular/core/testing';
import { Subject, of } from 'rxjs';
import { TaskApi } from './task-api';
import { TaskRealtimeEvents } from './task-realtime-events';
import { TaskRef, TaskStore } from './task-store';
import { Task } from './task-models';

describe('TaskStore.watchLive', () => {
  let listCalls: number;
  let pending: Subject<Task[]>[];
  const setup = (deferred = false) => {
    listCalls = 0;
    pending = [];
    const api = {
      listTasks: () => {
        listCalls++;
        if (!deferred) return of([]);
        const s = new Subject<Task[]>();
        pending.push(s);
        return s;
      },
    };
    TestBed.configureTestingModule({ providers: [{ provide: TaskApi, useValue: api }, { provide: TaskRef, useValue: { operatorId: () => undefined } }] });
    return { store: TestBed.inject(TaskStore), bus: TestBed.inject(TaskRealtimeEvents) };
  };
  const answer = (s: Subject<Task[]>, rows: Task[]) => (s.next(rows), s.complete());
  const row = (id: string) => ({ id }) as unknown as Task;

  // Live refreshes run only while signed in (LiveRefreshService); one refresh per burst after 400 ms.
  beforeEach(() => (vi.useFakeTimers(), sessionStorage.setItem('cfs_admin_token', 'test')));
  afterEach(() => (vi.useRealTimers(), sessionStorage.removeItem('cfs_admin_token')));

  it('a burst seen by two subscribers bumps `changed` once', () => {
    const { store, bus } = setup();
    const a = store.watchLive().subscribe();
    const b = store.watchLive().subscribe();
    const e = bus.reset();
    const before = store.changed();
    bus.publish(e);
    bus.publish(e);
    vi.advanceTimersByTime(500);
    expect(store.changed()).toBe(before + 1);
    a.unsubscribe();
    b.unsubscribe();
  });

  it('drops an invalidation when the scope changes within 250 ms', () => {
    const { store, bus } = setup();
    const sub = store.watchLive().subscribe();
    const before = store.changed();
    bus.publish(bus.reset());
    bus.reset();
    vi.advanceTimersByTime(500);
    expect(store.changed()).toBe(before);
    sub.unsubscribe();
  });

  it('does not fetch the full lists when no screen loaded them', () => {
    const { store, bus } = setup();
    const sub = store.watchLive().subscribe();
    bus.publish(bus.reset());
    vi.advanceTimersByTime(500);
    expect(listCalls).toBe(0);
    sub.unsubscribe();
  });

  it('reloads quietly once started, and the latest request wins', async () => {
    const { store, bus } = setup(true);
    store.refresh(); // starts the full load (microtask)
    await vi.advanceTimersByTimeAsync(0);
    const [slowAll, slowLatest] = pending;
    const sub = store.watchLive().subscribe();
    bus.publish(bus.reset());
    vi.advanceTimersByTime(500);
    expect(store.loading()).toBe(true); // the first (non-quiet) load was replaced, not finished
    const [, , newAll, newLatest] = pending;
    answer(newAll, [row('NEW')]);
    answer(newLatest, [row('NEW')]);
    answer(slowAll, [row('OLD')]);
    answer(slowLatest, [row('OLD')]);
    expect(store.everyTask().map((t) => t.id)).toEqual(['NEW']);
    expect(store.loading()).toBe(false);
    sub.unsubscribe();
  });

  it('no refresh after the screens unsubscribe', () => {
    const { store, bus } = setup();
    const sub = store.watchLive().subscribe();
    sub.unsubscribe();
    const before = store.changed();
    bus.publish(bus.reset());
    vi.advanceTimersByTime(500);
    expect(store.changed()).toBe(before);
  });
});
