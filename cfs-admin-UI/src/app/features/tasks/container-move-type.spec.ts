import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TaskApi } from './task-api';

describe('Parking AI container-move: task_type', () => {
  it('sends Pickup as Export and Drop as Import; Rehandle / Empty as they are', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const api = TestBed.inject(TaskApi);
    const http = TestBed.inject(HttpTestingController);
    const sent = (task_type: string) => {
      api.containerMove({ container_number: 'WHSU8801281', size: 40, task_type } as any).subscribe();
      const r = http.expectOne((q) => q.url.endsWith('/planning/container-move'));
      r.flush({});
      return r.request.body.task_type;
    };
    expect([sent('Pickup'), sent('Drop'), sent('Rehandle'), sent('Empty')]).toEqual(['Export', 'Import', 'Rehandle', 'Empty']);
  });
});
