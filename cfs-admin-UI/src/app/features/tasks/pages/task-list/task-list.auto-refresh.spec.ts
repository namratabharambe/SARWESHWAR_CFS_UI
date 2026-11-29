import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { TaskStore } from '../../task-store';
import { TaskListComponent } from './task-list.component';

describe('Task List: auto refresh', () => {
  it('checks 1 row every 15 s; a new task elsewhere reloads the lists and the page, nothing new does not', async () => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    const http = TestBed.inject(HttpTestingController);
    const store = TestBed.inject(TaskStore);
    const refresh = vi.spyOn(store, 'refresh').mockImplementation(() => undefined);
    TestBed.createComponent(TaskListComponent);
    const check = (id: string, total: number) => {
      const r = http.match((q) => /\/tasks$/.test(q.url) && q.params.get('pageSize') === '1');
      expect(r.length).toBe(1);
      r[0].flush({ items: [{ id, status: 'UNASSIGNED' }], totalCount: total });
    };
    await vi.advanceTimersByTimeAsync(0);
    check('TSK-1', 5); // on open: the baseline
    await vi.advanceTimersByTimeAsync(15_000);
    check('TSK-1', 5);
    expect(refresh).not.toHaveBeenCalled();
    const before = store.changed();
    await vi.advanceTimersByTimeAsync(15_000);
    check('TSK-2', 6); // created on another screen / device
    expect(refresh).toHaveBeenCalledWith(true);
    expect(store.changed()).toBe(before + 1); // the server-paged table reloads its page
    vi.useRealTimers();
  });
});
