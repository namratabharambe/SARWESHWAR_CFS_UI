import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { of } from 'rxjs';
import { TaskStore } from 'app/features/tasks/task-store';
import { Task } from 'app/features/tasks/task-models';
import { AuthService } from 'core/services/auth/auth.service';
import { OperatorStore } from './operator.store';
import { activeTask } from './active-task';

describe('OperatorStore.start', () => {
  it('Start on an unassigned task sets In Progress under my name, and remembers it for the next login', () => {
    localStorage.clear();
    const calls: string[] = [];
    const store = { latest: signal<Task[]>([]), loading: signal(false), error: signal(''), setStatus: (_: string, s: string, op?: string) => (calls.push(`${s}(${op})`), of({})) };
    TestBed.configureTestingModule({ providers: [{ provide: TaskStore, useValue: store }, { provide: AuthService, useValue: { userName: signal('Ravi'), getUserId: () => '' } }] });
    TestBed.inject(OperatorStore).start({ id: 'TSK-1', status: 'Unassigned', operator: 'Unassigned' } as Task);
    expect(calls).toEqual(['In Progress(Ravi)']);
    expect(activeTask('Ravi')).toBe('TSK-1');
    expect(activeTask('Someone else')).toBeNull();
  });

  it('Pickup (step 2) sets In Progress; Drop (step 3) sets Completed straight from In Progress', () => {
    const calls: string[] = [];
    const store = {
      latest: signal<Task[]>([]), loading: signal(false), error: signal(''),
      setStatus: (_: string, s: string, op?: string) => (calls.push(`${s}(${op})`), of({})),
      completeThrough: (t: Task) => (calls.push(`complete from ${t.status}`), of({})),
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: TaskStore, useValue: store }, { provide: AuthService, useValue: { userName: signal('Ravi'), getUserId: () => '' } }] });
    const s = TestBed.inject(OperatorStore);
    s.start({ id: 'T', status: 'In Progress', operator: 'Ravi' } as Task); // already In Progress: no call
    s.pickup({ id: 'T', status: 'Assigned', operator: 'Ravi' } as Task); // the yard reported the pickup: In Progress
    s.pickup({ id: 'T', status: 'In Progress', operator: 'Ravi' } as Task); // never backwards / twice
    s.complete({ id: 'T', status: 'In Progress', operator: 'Ravi' } as Task);
    expect(calls).toEqual(['In Progress(Ravi)', 'complete from In Progress']);
  });
});

describe('OperatorStore.start (Start button)', () => {
  it('sends In Progress with the signed-in operator; Confirm Drop then sends Completed', () => {
    localStorage.clear();
    const calls: string[] = [];
    const store = {
      latest: signal<Task[]>([]), loading: signal(false), error: signal(''),
      setStatus: (_: string, s: string, op?: string) => (calls.push(`${s}(${op})`), of({})),
      completeThrough: (t: Task, op: string) => (calls.push(`Completed(${op})`), of({})),
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: TaskStore, useValue: store }, { provide: AuthService, useValue: { userName: signal('Ravi'), getUserId: () => '' } }] });
    const s = TestBed.inject(OperatorStore);
    s.start({ id: 'T', status: 'Unassigned', operator: 'Unassigned' } as Task);
    expect(activeTask('Ravi')).toBe('T'); // reopens here after the next login
    s.complete({ id: 'T', status: 'In Progress', operator: 'Ravi' } as Task);
    expect(calls).toEqual(['In Progress(Ravi)', 'Completed(Ravi)']);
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

describe('OperatorStore: remembered task across logout', () => {
  it('keeps the started task while the list still says Assigned, and forgets it once completed', () => {
    localStorage.clear();
    const latest = signal<Task[]>([{ id: 'TSK-7', status: 'Assigned', operator: 'Ravi' } as Task]);
    const store = { latest, loading: signal(false), error: signal(''), setStatus: () => of({}) };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: TaskStore, useValue: store }, { provide: AuthService, useValue: { userName: signal('Ravi'), getUserId: () => 'u-1' } }] });
    const s = TestBed.inject(OperatorStore);
    s.start(latest()[0]);
    TestBed.tick();
    expect(activeTask('u-1')).toBe('TSK-7'); // keyed by user id, not cleared by the stale "Assigned"
    latest.set([{ id: 'TSK-7', status: 'Completed', operator: 'Ravi' } as Task]);
    TestBed.tick();
    expect(activeTask('u-1')).toBeNull();
  });
});

describe('OperatorStore: a cascading task is one job for one operator', () => {
  const chain = (subOp: string, subStatus: Task['status']) => {
    const s1 = { id: 'S1', status: subStatus, operator: subOp } as Task;
    const s2 = { id: 'S2', status: 'Unassigned', operator: 'Unassigned' } as Task;
    return [{ id: 'M', status: 'Waiting', operator: 'Unassigned', subTasks: [s1, s2] } as Task, s1, s2];
  };
  const setup = (tasks: Task[], calls: string[] = []) => {
    TestBed.resetTestingModule();
    const store = { latest: signal<Task[]>(tasks), loading: signal(false), error: signal(''), setStatus: (id: string, st: string, op?: string) => (calls.push(`${id} ${st}(${op})`), of({})), assign: (ids: string[], op: string) => (calls.push(`assign ${ids.join(',')}(${op})`), of({})) };
    TestBed.configureTestingModule({ providers: [{ provide: TaskStore, useValue: store }, { provide: AuthService, useValue: { userName: signal('Ravi'), getUserId: () => '' } }] });
    return TestBed.inject(OperatorStore);
  };

  it('Start on one step assigns the other unassigned steps (Main + Subs) to the same operator', () => {
    localStorage.clear();
    const calls: string[] = [];
    const tasks = chain('Unassigned', 'Unassigned');
    setup(tasks, calls).start(tasks[1]);
    // Main (Waiting, no operator) and the other Sub go to the same operator; the started step goes In Progress.
    expect(calls).toEqual(['assign M,S2(Ravi)', 'S1 In Progress(Ravi)']);
  });

  it('once another operator has a step, no step of that chain can be opened by me', () => {
    const tasks = chain('Amit', 'In Progress');
    const s = setup(tasks);
    expect(tasks.map((t) => s.canOpen(t))).toEqual([false, false, false]);
  });

  it('a step is locked (view only) until the step before it is completed: Sub 1, then Sub 2, then Main', () => {
    const s1 = { id: 'S1', status: 'In Progress', operator: 'Ravi' } as Task;
    const s2 = { id: 'S2', status: 'Assigned', operator: 'Ravi', dependsOn: ['S1'] } as Task;
    const main = { id: 'M', status: 'Waiting', operator: 'Ravi', dependsOn: ['S2'], subTasks: [s2, s1] } as Task;
    const s = setup([main, s2, s1]);
    expect([s.waitingFor(s1)?.id, s.waitingFor(s2)?.id, s.waitingFor(main)?.id]).toEqual([undefined, 'S1', 'S1']);
    expect([s1, s2, main].map((x) => s.stepName(x))).toEqual(['Sub 1', 'Sub 2', 'Main']);
    const done = setup([main, s2, { ...s1, status: 'Completed' } as Task]);
    expect([done.waitingFor(s2)?.id, done.waitingFor(main)?.id]).toEqual([undefined, 'S2']);
  });

  it('after a step, the next step is the same cascading task; other tasks wait until its Main is done', () => {
    const s1 = { id: 'S1', status: 'Completed', operator: 'Ravi' } as Task;
    const s2 = { id: 'S2', status: 'Assigned', operator: 'Ravi', dependsOn: ['S1'] } as Task;
    const main = { id: 'M', status: 'Waiting', operator: 'Ravi', dependsOn: ['S2'], subTasks: [s2, s1] } as Task;
    const other = { id: 'X', status: 'Unassigned', operator: 'Unassigned' } as Task;
    const s = setup([main, s2, s1, other]);
    expect(s.stepsAfter(s1).map((x) => x.id)).toEqual(['S2', 'M']); // Continue: Sub 2, never another task
    expect(s.unfinishedChain().map((x) => x.id)).toEqual(['S2', 'M']);
    expect(s.finishFirst(other)?.id).toBe('S2'); // cannot start X yet
    expect(s.finishFirst(s2)).toBeUndefined();
    const done = setup([{ ...main, status: 'Completed' } as Task, { ...s2, status: 'Completed' } as Task, s1, other]);
    expect(done.finishFirst(other)).toBeUndefined(); // whole cascading task done: free to start others
  });
});
