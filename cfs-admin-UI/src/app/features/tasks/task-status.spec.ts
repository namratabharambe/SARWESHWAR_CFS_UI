import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TaskApi } from './task-api';

describe('TaskApi.taskStatus (GET /tasks/{id}/status)', () => {
  it('reads the status from { status }, { data: { status } } or plain text', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const api = TestBed.inject(TaskApi);
    const http = TestBed.inject(HttpTestingController);
    const got: string[] = [];
    for (const body of [{ status: 'IN_PROGRESS' }, { data: { taskStatus: 'COMPLETED' } }, 'COMPLETED']) {
      api.taskStatus('TSK-1').subscribe((s) => got.push(s));
      http.expectOne((r) => r.method === 'GET' && r.url.endsWith('/tasks/TSK-1/status')).flush(body);
    }
    expect(got).toEqual(['In Progress', 'Completed', 'Completed']);
  });
});
