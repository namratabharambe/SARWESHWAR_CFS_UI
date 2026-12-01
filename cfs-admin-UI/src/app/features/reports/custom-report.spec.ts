import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { ReportSources, Row, applyFilters, groupCounts, sortRows, sourceOf, toCsv } from './custom-report';
import { BuilderComponent } from './screens/builder.component';

const NOW = new Date('2026-12-01T15:00:00').getTime();
const DAY = 86_400_000;
const tasks: Row[] = [
  { id: 'T1', type: 'Import', status: 'Completed', operator: 'Ravi', created: NOW - 1 * DAY },
  { id: 'T2', type: 'Export', status: 'Assigned', operator: 'Asha', created: NOW - 2 * DAY },
  { id: 'T3', type: 'Import', status: 'Assigned', operator: '', created: NOW - 40 * DAY },
];

describe('Custom report logic', () => {
  const src = sourceOf('tasks');
  it('filters by period and by every condition', () => {
    expect(applyFilters(tasks, src, [], '30d', NOW).map((r) => r.id)).toEqual(['T1', 'T2']);
    expect(applyFilters(tasks, src, [{ field: 'type', op: 'is', value: 'import' }], 'all', NOW).map((r) => r.id)).toEqual(['T1', 'T3']);
    expect(applyFilters(tasks, src, [{ field: 'operator', op: 'empty', value: '' }], 'all', NOW).map((r) => r.id)).toEqual(['T3']);
    expect(applyFilters(tasks, src, [{ field: 'status', op: 'not', value: 'Completed' }, { field: 'type', op: 'contains', value: 'port' }], '30d', NOW).map((r) => r.id)).toEqual(['T2']);
    expect(applyFilters(tasks, src, [{ field: 'type', op: 'is', value: '' }], 'all', NOW)).toHaveLength(3); // unfinished condition: ignored
  });
  it('sorts (blanks last), groups by count, writes CSV with labels', () => {
    expect(sortRows(tasks, 'operator', true).map((r) => r.id)).toEqual(['T2', 'T1', 'T3']);
    expect(groupCounts(tasks, 'type')).toEqual([{ label: 'Import', count: 2 }, { label: 'Export', count: 1 }]);
    expect(toCsv([tasks[0]], [src.fields[0], src.fields[3]])).toBe('"Task ID","Status"\n"T1","Completed"');
  });
});

describe('Custom Report Builder screen', () => {
  it('pick Tasks -> preview shows real rows; filter; group; save to My Reports and reopen', () => {
    localStorage.clear();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    const load = vi.spyOn(TestBed.inject(ReportSources), 'load').mockReturnValue(of(tasks));
    const c = TestBed.createComponent(BuilderComponent).componentInstance;
    c.pick('tasks');
    expect(load).toHaveBeenCalledWith('tasks');
    c.period.set('all');
    expect(c.result()).toHaveLength(3);
    c.addRule();
    c.setRule(0, { field: 'status', op: 'is', value: 'Assigned' });
    expect(c.result().map((r) => r.id)).toEqual(['T2', 'T3']);
    c.groupBy.set('type');
    expect(c.groups()).toEqual([{ label: 'Export', count: 1 }, { label: 'Import', count: 1 }].sort((a, b) => b.count - a.count || 0));

    c.save();
    expect(c.nameError()).toBe('Give the report a name.');
    c.name.set('Open tasks by type');
    c.save();
    expect(c.saved().map((r) => r.name)).toEqual(['Open tasks by type']);
    expect(JSON.parse(localStorage.getItem('custom-reports-v1')!)[0]).toMatchObject({ source: 'tasks', groupBy: 'type', rules: [{ field: 'status', op: 'is', value: 'Assigned' }] });

    c.startNew();
    expect(c.source()).toBeNull();
    c.open(c.saved()[0]);
    expect([c.source(), c.name(), c.result().length]).toEqual(['tasks', 'Open tasks by type', 2]);
    c.remove(c.saved()[0]);
    expect(c.saved()).toEqual([]);
    localStorage.clear();
  });
});
