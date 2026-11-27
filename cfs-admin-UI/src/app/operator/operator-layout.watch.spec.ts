import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { TaskStore } from 'app/features/tasks/task-store';
import { OperatorLayoutComponent } from './operator-layout.component';

describe('Stacker Operator: new tasks show without a reload', () => {
  it('checks 1 row every 15 s and reloads the task list only when the newest task changes', async () => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    const http = TestBed.inject(HttpTestingController);
    const refresh = vi.spyOn(TestBed.inject(TaskStore), 'refresh').mockImplementation(() => undefined);
    TestBed.createComponent(OperatorLayoutComponent);
    const check = (id: string, total: number) => {
      const r = http.match((q) => /\/tasks$/.test(q.url) && q.params.get('pageSize') === '1');
      expect(r.length).toBe(1);
      r[0].flush({ items: [{ id, status: 'UNASSIGNED' }], totalCount: total });
    };
    await vi.advanceTimersByTimeAsync(0);
    check('TSK-1', 5); // on open: the baseline
    await vi.advanceTimersByTimeAsync(15_000);
    check('TSK-1', 5); // nothing new
    expect(refresh).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(15_000);
    check('TSK-2', 6); // a task was created
    expect(refresh).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});
