import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { ContainerSearch } from '../../container-search';
import { CascadingPlannerComponent } from './cascading.component';

describe('Cascading Planner opened from Create Task', () => {
  it('passes the task type picked on Create Task to the container-move lookup', () => {
    const loads: unknown[] = [];
    const hit = { no: 'MSMU7425425', location: 'B-2-A-G' };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({ container: 'MSMU7425425', type: 'Pickup' }) } } },
        { provide: ContainerSearch, useValue: { search: () => of([hit]), searchInYard: () => of([]), load: (_: unknown, opts: unknown) => (loads.push(opts), of(undefined)) } },
      ],
    });
    TestBed.createComponent(CascadingPlannerComponent);
    expect(loads).toEqual([{ taskType: 'Pickup' }]); // TaskApi.containerMove sends it as task_type "Export"
  });

  it('POST /tasks/linked main task: Source = source_location, Destination = target_location, Type = the Create Task label', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({ type: 'Pickup', dest: 'gate out' }) } } },
        { provide: ContainerSearch, useValue: { search: () => of([]), searchInYard: () => of([]), load: () => of(undefined) } },
      ],
    });
    const c = TestBed.createComponent(CascadingPlannerComponent).componentInstance;
    const t = {
      no: 'MSMU7425425', location: 'B-2-A', sizeType: '40', suggested: { slot: 'C-1-A' }, alternatives: [],
      cascade: { target: 'GATE OUT', source: 'B-2-A-G', targetLocation: 'GATE OUT', steps: [] }, moveRequest: { container_number: 'MSMU7425425', size: 40, source_location: 'B-2-A-G' },
    } as any;
    const main = c.linkedBody(t).Tasks.at(-1)!;
    expect([main.Type, main.Source, main.Destination]).toEqual(['EXPORT', 'B-2-A-G', 'GATE OUT']); // Pickup picked on Create Task
    expect(c.linkedBody(t).Tasks.slice(0, -1).every((x) => x.Type === 'REHANDLE')).toBe(true);
  });
});
