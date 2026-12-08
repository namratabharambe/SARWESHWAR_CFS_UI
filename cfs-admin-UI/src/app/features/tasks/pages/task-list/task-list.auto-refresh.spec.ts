import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { TaskListComponent } from './task-list.component';

describe('Task List: loads once, no timed calls', () => {
  it('asks for the tasks when opened, then never again on a timer (only Refresh or a live event reloads)', async () => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    const http = TestBed.inject(HttpTestingController);
    const f = TestBed.createComponent(TaskListComponent);
    f.detectChanges();
    await vi.advanceTimersByTimeAsync(0);
    const opened = http.match((q) => /\/tasks$/.test(q.url));
    expect(opened.length).toBeGreaterThan(0); // the list on open
    opened.forEach((r) => r.flush({ items: [], totalCount: 0 }));
    await vi.advanceTimersByTimeAsync(5 * 60_000); // 5 minutes later
    expect(http.match((q) => /\/tasks$/.test(q.url)).length).toBe(0);
    vi.useRealTimers();
  });
});
