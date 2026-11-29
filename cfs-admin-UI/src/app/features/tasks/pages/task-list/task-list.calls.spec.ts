import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { TaskListComponent } from './task-list.component';

describe('Task List: GET /tasks calls', () => {
  it('asks once for page 1 of 10 (latest), with no 100-row full load; auto refresh only sends the 1-row check', async () => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    const http = TestBed.inject(HttpTestingController);
    const f = TestBed.createComponent(TaskListComponent);
    f.detectChanges();
    await vi.advanceTimersByTimeAsync(0);
    TestBed.tick();
    const check = (r: { params: { get(k: string): string | null } }) => r.params.get('pageSize') === '1'; // auto refresh: 1 row
    const tasks = () => http.match((r) => /\/tasks$/.test(r.url) && !check(r));
    const checks = () => http.match((r) => /\/tasks$/.test(r.url) && check(r)).forEach((r) => r.flush({ items: [{ id: 'TSK-1' }], totalCount: 1 }));
    checks();
    const first = tasks();
    expect(first.length).toBe(1);
    expect(first[0].request.params.get('page')).toBe('1');
    expect(first[0].request.params.get('pageSize')).toBe('10');
    expect(first[0].request.params.get('view')).toBe('latest');
    first[0].flush({ items: [], total: 0 });
    for (let i = 0; i < 4; i++) {
      await vi.advanceTimersByTimeAsync(15_000);
      checks(); // nothing changed on the server
    }
    TestBed.tick();
    expect(tasks().length).toBe(0); // so the page is not loaded again
    vi.useRealTimers();
  });
});
