import { Task, TStatus } from 'app/features/tasks/task-store';
import { Scan } from './operator.data';

/**
 * Dummy tasks in the main Tasks module's shape (Task). Shown only while the real task list is empty, so the screens can be
 * reviewed before the data is bound. Remove this file (and its use in operator.store.ts) once the real data is flowing.
 */
const now = Date.now();
const min = 60_000;
type Row = [string, Task['type'], Task['priority'], Task['status'], string, string, string, number, Task['sla']];

const rows: Row[] = [
  ['GESU1234567', 'Pickup', 'High', 'Assigned', 'A-12-03', 'C-03-02', 'RS-03', 35, 'On Track'],
  ['TCNU9876543', 'Drop', 'High', 'Assigned', 'B-06-01', 'Truck Lane T2', 'RS-03', 50, 'On Track'],
  ['TCNU8765432', 'Rehandle', 'High', 'On Hold', 'C-03-02', 'B-04-01', 'RS-03', 65, 'Overdue'],
  ['MSKU7654321', 'Pickup', 'Medium', 'In Progress', 'Truck Lane T1', 'D-04-02', 'RS-03', 70, 'On Track'],
  ['CMAU1234123', 'Rehandle', 'Medium', 'Assigned', 'C-10-04', 'A-08-02', 'RS-03', 85, 'In Time'],
  ['OOLU2233445', 'Pickup', 'Medium', 'Unassigned', 'D-02-01', 'A-03-05', 'RS-03', 100, 'In Time'],
  ['MRKU5566778', 'Drop', 'Medium', 'Assigned', 'A-05-02', 'Truck Lane T3', 'RS-03', 115, 'In Time'],
  ['TEMU7788990', 'Cascading', 'Medium', 'Waiting', 'B-01-03', 'B-09-01', 'RS-03', 130, 'In Time'],
  ['CAIU3344556', 'Empty', 'Medium', 'Assigned', 'C-07-02', 'D-01-06', 'RS-03', 140, 'In Time'],
  ['HMMU9988776', 'Rehandle', 'Low', 'Assigned', 'B-04-02', 'C-06-03', 'RS-03', 160, 'In Time'],
  ['FCIU8899001', 'Pickup', 'Low', 'Assigned', 'D-06-01', 'D-08-02', 'RS-03', 180, 'In Time'],
  ['NYKU4455667', 'Drop', 'Medium', 'Completed', 'A-12-01', 'C-02-04', 'RS-03', -90, 'On Track'],
];

/** Statuses a task went through before reaching its current one. */
const PATH: Record<string, TStatus[]> = {
  Unassigned: [],
  Assigned: ['Assigned'],
  'In Progress': ['Assigned', 'In Progress'],
  Waiting: ['Assigned', 'Waiting'],
  'On Hold': ['Assigned', 'In Progress', 'On Hold'],
  Completed: ['Assigned', 'In Progress', 'Completed'],
};
const logOf = (status: string, from: number) =>
  PATH[status].map((to, i, l) => ({ at: from + (i + 1) * 12 * min, from: i ? l[i - 1] : ('Unassigned' as TStatus), to, by: i === 0 ? 'Dispatcher' : 'John Doe' }));

export const DUMMY_TASKS: Task[] = rows.map(([container, type, priority, status, source, dest, equipment, dueIn, sla], i) => ({
  id: `TSK-${String(1248 - i).padStart(6, '0')}`,
  type, priority, status, container, source, dest, equipment,
  operator: status === 'Unassigned' ? 'Unassigned' : 'John Doe',
  due: now + dueIn * min,
  sla,
  created: now - (200 - i * 10) * min,
  updated: now - (30 + i) * min,
  site: 'Main Yard',
  notes: status === 'On Hold' ? 'Customs inspection (HOLD-20240423-001)' : undefined,
  log: logOf(status, now - (200 - i * 10) * min),
  completedAt: status === 'Completed' ? now - 80 * min : undefined,
}));

/** Scans of the dummy tasks that have started (shown under each task's Scans tab). */
export const DUMMY_SCANS: Scan[] = [
  { time: '10:02', container: 'MSKU7654321', type: 'Pickup', action: 'Pick Up', ok: true },
  { time: '09:48', container: 'TCNU8765432', type: 'Rehandle', action: 'Pick Up', ok: false },
  { time: '09:30', container: 'TCNU8765432', type: 'Rehandle', action: 'Manual', ok: true },
];
