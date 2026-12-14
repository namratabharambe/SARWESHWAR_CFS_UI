import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { Task } from 'app/features/tasks/task-store';
import { OperatorStore } from '../operator.store';
import { TasksComponent } from './tasks.component';
import { OperatorPrefs } from '../operator-prefs';
import { setActiveTask } from '../active-task';

const task = (id: string, status: Task['status'], operator = 'Unassigned', extra: Partial<Task> = {}): Task =>
  ({ id, type: 'Rehandle', priority: 'Medium', status, container: id + 'C', source: 'A-1-A', dest: 'B-1-B', equipment: '', operator, due: 0, sla: 'On Track', created: 0, site: '', ...extra }) as Task;

/** GET /tasks shape: the linked Main task carries its Subs, and the Subs are also listed on their own. */
function setup(tab?: string) {
  const sub1 = task('TSK-001013', 'Unassigned');
  const sub2 = task('TSK-001014', 'Waiting', 'Ravi');
  const tasks = signal<Task[]>([
    task('TSK-001015', 'Waiting', 'Ravi', { type: 'Pickup', subTasks: [sub1, sub2] }),
    sub2,
    sub1,
    task('TSK-001012', 'Unassigned'),
    task('TSK-001008', 'Completed', 'Ravi'),
    task('TSK-001007', 'Assigned', 'Someone Else'),
  ]);
  const canOpen = (t: Task) => t.status === 'Unassigned' || t.operator === 'Ravi';
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: ActivatedRoute, useValue: { queryParamMap: of(convertToParamMap(tab ? { tab } : {})) } },
      { provide: OperatorStore, useValue: { tasks, task: (id: string) => tasks().find((x) => x.id === id), myTasks: computed(() => tasks().filter(canOpen)), canOpen, mine: (t: Task) => t.operator === 'Ravi', deny: () => true, waitingFor: () => undefined, finishFirst: () => undefined, stepName: (x: Task) => x.id, loading: signal(false), refresh: () => {}, start: () => {}, key: () => 'u1' } },
    ],
  });
  const f = TestBed.createComponent(TasksComponent);
  f.detectChanges();
  return f;
}

describe('Stacker operator task tabs', () => {
  it('counts a cascading task (Main + Subs) as ONE task in every tab', () => {
    const f = setup();
    const c = f.componentInstance;
    // Assigned: the cascading group = 1. Unassigned: the group (its Unassigned Sub brings it) + TSK-001012 = 2.
    // Completed: TSK-001008. All: group + 012 + 008 + 007 = 4 (not 6 rows).
    expect(c.counts()).toEqual({ assigned: 1, unassigned: 2, completed: 1, all: 4 });
    for (const tab of ['assigned', 'unassigned', 'completed', 'all'] as const) {
      const g = TestBed.resetTestingModule() && setup(tab);
      expect(g.componentInstance.shownCount()).toBe(g.componentInstance.counts()[tab]);
      expect((g.nativeElement as HTMLElement).textContent).toContain(`${g.componentInstance.counts()[tab]} of ${g.componentInstance.counts()[tab]} tasks`);
    }
  });

  it('opens Assigned when there are assigned tasks, else Unassigned', () => {
    expect(setup().componentInstance.tab()).toBe('assigned');
  });

  it('first column: Start when not started yet, Resume when started and left in between', () => {
    const c = setup().componentInstance;
    expect(c.go(task('A', 'Unassigned'))).toBe('Start');
    expect(c.go(task('B', 'Assigned', 'Ravi'))).toBe('Start');
    setActiveTask('u1', 'B'); // Start pressed on B, then back / logout: still Assigned, now Resume
    expect(c.go(task('B', 'Assigned', 'Ravi'))).toBe('Resume');
    expect(c.go(task('B2', 'Assigned', 'Ravi'))).toBe('Start');
    setActiveTask('u1', null);
    expect(c.go(task('C', 'In Progress', 'Ravi'))).toBe('Resume');
    expect(c.go(task('D', 'Pickup Done', 'Ravi'))).toBe('Resume');
    expect(c.go(task('E', 'Completed', 'Ravi'))).toBe('');
    expect(c.go(task('F', 'Assigned', 'Someone Else'))).toBe('');
    TestBed.resetTestingModule();
    const f = setup('unassigned');
    // The unassigned TSK-001012 row: Start comes first, before the Task ID.
    const row = Array.from((f.nativeElement as HTMLElement).querySelectorAll('tbody tr.trow')).find((r) => r.textContent?.includes('TSK-001012'))!;
    expect(row.querySelector('td')?.textContent).toContain('Start');
  });

  it('shows a cascading group the same merged way in the Unassigned tab (Main, Sub, Sub)', () => {
    const c = setup('unassigned').componentInstance;
    expect(c.lines().map((l) => `${l.t.id} ${l.role} ${l.span}`)).toEqual(['TSK-001015 Main 3', 'TSK-001013 Sub 0', 'TSK-001014 Sub 0', 'TSK-001012  1']);
  });

  it('a column switched off in Operator Settings leaves the task list; Reset brings it back', () => {
    const f = setup('all');
    const prefs = TestBed.inject(OperatorPrefs);
    const heads = () => Array.from((f.nativeElement as HTMLElement).querySelectorAll('thead th')).map((h) => h.textContent?.trim());
    prefs.set('columns', 'equipment', false);
    f.detectChanges();
    expect(heads()).not.toContain('Equipment');
    prefs.reset();
    f.detectChanges();
    expect(heads()).toContain('Equipment');
  });

  it('Completed lists a cascading task only when its Main and all Sub tasks are completed', () => {
    const done = (id: string) => task(id, 'Completed', 'Ravi');
    const partSub = done('S1');
    const openSub = task('S2', 'In Progress', 'Ravi');
    const allSubs = [done('S3'), done('S4')];
    const tasks = signal<Task[]>([
      task('M1', 'Completed', 'Ravi', { subTasks: [partSub, openSub] }), partSub, openSub, // one Sub still open
      task('M2', 'Completed', 'Ravi', { subTasks: allSubs }), ...allSubs, // all done
    ]);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { queryParamMap: of(convertToParamMap({ tab: 'completed' })) } },
        { provide: OperatorStore, useValue: { tasks, task: (id: string) => tasks().find((x) => x.id === id), myTasks: tasks, canOpen: () => true, mine: () => true, deny: () => true, waitingFor: () => undefined, finishFirst: () => undefined, stepName: (x: Task) => x.id, loading: signal(false), refresh: () => {}, start: () => {}, key: () => 'u1' } },
      ],
    });
    const f = TestBed.createComponent(TasksComponent);
    f.detectChanges();
    expect(f.componentInstance.lines().map((l) => l.t.id)).toEqual(['M2', 'S3', 'S4']);
    expect(f.componentInstance.counts().completed).toBe(1);
    expect(f.componentInstance.counts().assigned).toBe(1); // the unfinished chain stays with the open work
  });

  it('a cascading task is one block: same colour group, and a click on any of its rows opens the step to work on', () => {
    const s1 = task('TSK-001013', 'Completed', 'Ravi');
    const s2 = task('TSK-001014', 'Assigned', 'Ravi', { dependsOn: ['TSK-001013'] });
    const main = task('TSK-001015', 'Waiting', 'Ravi', { dependsOn: ['TSK-001014'], subTasks: [s1, s2] });
    const tasks = signal<Task[]>([main, s2, s1, task('TSK-001012', 'Unassigned')]);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { queryParamMap: of(convertToParamMap({ tab: 'all' })) } },
        { provide: OperatorStore, useValue: { tasks, task: (id: string) => tasks().find((x) => x.id === id), myTasks: tasks, canOpen: () => true, mine: () => true, deny: () => true, waitingFor: () => undefined, finishFirst: () => undefined, stepName: (x: Task) => x.id, loading: signal(false), refresh: () => {}, start: () => {}, key: () => 'u1' } },
      ],
    });
    const f = TestBed.createComponent(TasksComponent);
    f.detectChanges();
    // Group 0 = Main + its Subs; Sub 1 is done, so every row of the group opens Sub 2 (TSK-001014). TSK-001012 is group 1.
    expect(f.componentInstance.lines().map((l) => `${l.t.id}:${l.gi}:${l.open.id}`)).toEqual([
      'TSK-001015:0:TSK-001014', 'TSK-001014:0:TSK-001014', 'TSK-001013:0:TSK-001014', 'TSK-001012:1:TSK-001012',
    ]);
  });
});
