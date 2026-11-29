import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { TaskWorkbenchComponent } from './workbench.component';
import { typeName } from '../../task-models';

describe('Tasks dashboard: By Task Type donut', () => {
  it('shows only Import, Export, Rehandle, Empty (Export counts Export + Pickup)', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    const c = TestBed.createComponent(TaskWorkbenchComponent).componentInstance as any;
    c.summary.set({ total: 10, byType: { EXPORT: 2, PICKUP: 1, DROP: 3, REHANDLE: 4 } });
    const byType = c.donuts().find((d: any) => d.key === 'byType');
    expect(byType.data.map((s: any) => typeName(s.label))).toEqual(['Import', 'Export', 'Rehandle', 'Empty']);
    expect(byType.data.map((s: any) => s.value)).toEqual([3, 3, 4, 0]);
  });
});
