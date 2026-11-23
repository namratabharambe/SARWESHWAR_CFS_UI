import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { of } from 'rxjs';
import { TaskStore } from 'app/features/tasks/task-store';
import { Task } from 'app/features/tasks/task-models';
import { AuthService } from 'core/auth/auth.service';
import { OperatorStore } from './operator.store';
import { activeTask } from './active-task';

describe('OperatorStore.start', () => {
  it('Start on an unassigned task assigns it to me, then sets In Progress, and remembers it for the next login', () => {
    localStorage.clear();
    const calls: string[] = [];
    const store = { latest: signal<Task[]>([]), loading: signal(false), error: signal(''), setStatus: (_: string, s: string, op?: string) => (calls.push(`${s}(${op})`), of({})) };
    TestBed.configureTestingModule({ providers: [{ provide: TaskStore, useValue: store }, { provide: AuthService, useValue: { userName: signal('Ravi') } }] });
    TestBed.inject(OperatorStore).start({ id: 'TSK-1', status: 'Unassigned', operator: 'Unassigned' } as Task);
    expect(calls).toEqual(['Assigned(Ravi)', 'In Progress(Ravi)']);
    expect(activeTask('Ravi')).toBe('TSK-1');
    expect(activeTask('Someone else')).toBeNull();
  });
});

describe('OperatorStore: own tasks only', () => {
  it('shows an operator their assigned / completed tasks plus unassigned ones; others cannot be opened', () => {
    const tasks = [
      { id: 'T1', status: 'Assigned', operator: 'Ravi' },
      { id: 'T2', status: 'Assigned', operator: 'Amit' },
      { id: 'T3', status: 'Completed', operator: 'ravi ' },
      { id: 'T4', status: 'Completed', operator: 'Amit' },
      { id: 'T5', status: 'Unassigned', operator: 'Unassigned' },
      { id: 'T6', status: 'In Progress', operator: 'Someone', operatorId: 'u-9' },
    ] as Task[];
    const store = { latest: signal<Task[]>(tasks), loading: signal(false), error: signal('') };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: TaskStore, useValue: store }, { provide: AuthService, useValue: { userName: signal('Ravi'), getUserId: () => 'u-9' } }] });
    const s = TestBed.inject(OperatorStore);
    expect(s.myTasks().map((t) => t.id)).toEqual(['T1', 'T3', 'T5', 'T6']);
    expect(s.tasks().length).toBe(6);
    expect(s.canOpen(tasks[3])).toBe(false);
  });
});
