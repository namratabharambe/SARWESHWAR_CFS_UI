import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { TaskWorkbenchComponent } from './workbench.component';
import { typeName } from '../../task-models';

describe('Tasks dashboard: By Task Type donut', () => {
  it('shows Export once, counting both Export and Pickup tasks', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    const c = TestBed.createComponent(TaskWorkbenchComponent).componentInstance as any;
    c.summary.set({ total: 10, byType: { EXPORT: 2, PICKUP: 1, DROP: 3, REHANDLE: 4 } });
    const byType = c.donuts().find((d: any) => d.key === 'byType');
    const labels = byType.data.map((s: any) => typeName(s.label));
    expect(labels).toEqual(['Export', 'Import', 'Rehandle', 'Cascading', 'Empty']);
    expect(byType.data[0].value).toBe(3);
  });
});
