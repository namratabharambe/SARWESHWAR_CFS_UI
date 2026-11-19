import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { TaskApi } from './task-api';
import { TaskRef, TaskStore } from './task-store';
import { Task } from './task-models';

describe('TaskStore.completeThrough', () => {
  let calls: string[];
  const setup = (refuse: string[] = []) => {
    calls = [];
    const api = {
      listTasks: () => of([]),
      setStatus: (id: string, s: string, oid?: string) => (calls.push(s + (oid ? `(${oid})` : '')), refuse.includes(s) ? throwError(() => ({ status: 400 })) : of({})),
      complete: () => (calls.push('Completed'), of({})),
    };
    TestBed.configureTestingModule({ providers: [{ provide: TaskApi, useValue: api }, { provide: TaskRef, useValue: { operatorId: () => undefined } }] });
    return TestBed.inject(TaskStore);
  };
  const task = (status: string, operator = 'Unassigned') => ({ id: 'TSK-1', status, operator }) as unknown as Task;

  it('walks an unassigned task through every step, assigning the operator first', () => {
    setup().completeThrough(task('Unassigned'), 'OP-01').subscribe();
    expect(calls).toEqual(['Assigned(OP-01)', 'In Progress', 'Arrived at Pickup', 'Pickup Done', 'Completed']);
  });

  it('only sends the steps still to do', () => {
    setup().completeThrough(task('Arrived at Pickup', 'OP-01')).subscribe();
    expect(calls).toEqual(['Pickup Done', 'Completed']);
  });

  it('refuses an unassigned task with no operator', () => {
    let err = '';
    setup().completeThrough(task('Unassigned')).subscribe({ error: (e) => (err = e.error.message) });
    expect(calls).toEqual([]);
    expect(err).toContain('Assign an operator');
  });

  it('a board drag to Completed goes through the steps too', () => {
    const store = setup();
    store.everyTask.set([task('In Progress', 'OP-01')]);
    store.setStatus('TSK-1', 'Completed').subscribe();
    expect(calls).toEqual(['Arrived at Pickup', 'Pickup Done', 'Completed']);
  });

  it('sends the operator name as operatorId when GET /operators does not list it (the API needs an id)', () => {
    setup().setStatus('TSK-1', 'In Progress', 'Ravi Patil').subscribe();
    expect(calls).toEqual(['In Progress(Ravi Patil)']);
  });

  it('still completes when the server does not know the pickup statuses', () => {
    setup(['Arrived at Pickup', 'Pickup Done']).completeThrough(task('In Progress', 'OP-01')).subscribe();
    expect(calls).toEqual(['Arrived at Pickup', 'Pickup Done', 'Completed']);
  });
});
