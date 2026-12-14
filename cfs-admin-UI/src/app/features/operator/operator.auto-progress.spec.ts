import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { TaskStore } from 'app/features/tasks/task-store';
import { Task } from 'app/features/tasks/task-models';
import { TaskApi } from 'app/features/tasks/task-api';
import { AuthService } from 'core/services/auth/auth.service';
import { OperatorStore } from './operator.store';
import { TaskNotifier } from 'app/features/tasks/task-notifier';

const T0 = Date.parse('2026-11-28T10:00:00Z');
const task = (id: string, container: string, status: Task['status']): Task => ({ id, container, status, operator: 'Ravi', created: T0, dest: `${id}-DEST` }) as Task;
const ev = (container: string, kind: 'PICK' | 'DROP', at: string) => ({ containerNumber: container, eventStatus: kind, pickupDetected: kind === 'PICK', dropDetected: kind === 'DROP', eventTimestamp: at });

describe('Stacker operator: tasks move on by themselves from GET /yard-events/recent', () => {
  it('pick after creation -> In Progress; a drop never completes the task (only Confirm Drop does); older events ignored; one call per change of open tasks', () => {
    localStorage.clear();
    const calls: string[] = [];
    const latest = signal<Task[]>([task('A', 'MSKU1111111', 'Assigned'), task('B', 'MSKU2222222', 'Assigned'), task('C', 'MSKU3333333', 'Assigned')]);
    const store = {
      latest, loading: signal(false), error: signal(''),
      setStatus: (id: string, s: string) => (calls.push(`${id} ${s}`), of({})),
      completeThrough: (t: Task) => (calls.push(`${t.id} Completed`), of({})),
    };
    const recentYardEvents = vi.fn(() => of([
      ev('msku 1111111', 'PICK', '2026-11-28T10:05:00Z'),
      ev('MSKU2222222', 'PICK', '2026-11-28T10:05:00Z'), ev('MSKU2222222', 'DROP', '2026-11-28T10:09:00Z'),
      ev('MSKU3333333', 'PICK', '2026-11-28T09:00:00Z'), // before C was created: not this task's pick
    ]));
    TestBed.configureTestingModule({ providers: [
      { provide: TaskStore, useValue: store }, { provide: TaskApi, useValue: { recentYardEvents } },
      { provide: AuthService, useValue: { userName: signal('Ravi'), getUserId: () => '' } },
    ] });
    const shown = vi.spyOn(TestBed.inject(TaskNotifier), 'show');
    TestBed.inject(OperatorStore);
    TestBed.flushEffects();
    expect(recentYardEvents).toHaveBeenCalledTimes(1);
    expect(recentYardEvents).toHaveBeenCalledWith(50);
    expect(calls).toEqual(['A In Progress', 'B In Progress']); // B's drop does not complete it
    // The operator is told what happened, in plain words
    expect(shown.mock.calls.map((c) => c[0])).toEqual([
      'MSKU1111111: the yard reported the pickup. Task A is now In Progress. Next: drop it at A-DEST.',
      'MSKU2222222: the yard reported the pickup. Task B is now In Progress. Next: drop it at B-DEST.',
    ]);

    latest.update((l) => l.map((t) => ({ ...t }))); // same open tasks reloaded: no new call
    TestBed.flushEffects();
    expect(recentYardEvents).toHaveBeenCalledTimes(1);
    latest.update((l) => [...l, task('D', 'MSKU4444444', 'Assigned')]); // a new task arrives: checked again
    TestBed.flushEffects();
    expect(recentYardEvents).toHaveBeenCalledTimes(2);
  });
});
