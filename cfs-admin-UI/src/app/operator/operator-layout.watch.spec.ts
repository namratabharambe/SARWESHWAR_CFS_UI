import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { OperatorLayoutComponent } from './operator-layout.component';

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
});
