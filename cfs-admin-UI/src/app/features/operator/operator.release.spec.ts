import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { of } from 'rxjs';
import { TaskStore } from 'app/features/tasks/task-store';
import { Task } from 'app/features/tasks/task-models';
import { TaskApi } from 'app/features/tasks/task-api';
import { AuthService } from 'core/services/auth/auth.service';
import { OperatorStore } from './operator.store';

const setup = (user: string, tasks: Task[]) => {
  const calls: string[] = [];
  const store = {
    latest: signal<Task[]>(tasks), loading: signal(false), error: signal(''),
    setStatus: (id: string, s: string, op?: string) => (calls.push(`${id} ${s}${op ? `(${op})` : ''}`), of({})),
    assign: (ids: string[], op: string) => (calls.push(`assign ${ids.join(',')}(${op})`), of({})),
  };
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({ providers: [
    { provide: TaskStore, useValue: store }, { provide: TaskApi, useValue: { yardEvents: () => of({ items: [], total: 0 }) } },
    { provide: AuthService, useValue: { userName: signal(user), getUserId: () => '' } },
  ] });
  return { s: TestBed.inject(OperatorStore), calls, store };
};

describe('Stacker operator: Cancel Task makes the task Unassigned for everyone', () => {
  it('a started task goes back to Unassigned (no operator); another operator can then open and Start it', () => {
    localStorage.clear();
    const { s, calls } = setup('Ravi', []);
    s.release({ id: 'T1', status: 'In Progress', operator: 'Ravi' } as Task);
    expect(calls).toEqual(['T1 Unassigned']);

    // The server may still carry Ravi's name: status Unassigned means nobody's, so Amit can open it and Start takes it.
    const back = { id: 'T1', status: 'Unassigned', operator: 'Ravi' } as Task;
    const amit = setup('Amit', [back]);
    expect(amit.s.canOpen(back)).toBe(true);
    amit.s.start(back);
    expect(amit.calls).toEqual(['T1 In Progress(Amit)']);
  });

  it('started (Assigned) is released too; nothing to do for a task never started', () => {
    const { s, calls } = setup('Ravi', []);
    s.release({ id: 'T2', status: 'Assigned', operator: 'Ravi' } as Task);
    s.release({ id: 'T3', status: 'Unassigned', operator: 'Unassigned' } as Task);
    expect(calls).toEqual(['T2 Unassigned']);
  });
});
