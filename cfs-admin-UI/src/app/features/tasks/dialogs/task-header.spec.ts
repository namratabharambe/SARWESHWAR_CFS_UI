import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TaskActionsComponent } from './task-header';

describe('Create Task menu', () => {
  it('offers Create Task and Cascading Planner (no Manual Move)', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const f = TestBed.createComponent(TaskActionsComponent);
    f.componentInstance.open.set(true);
    f.detectChanges();
    const items = [...(f.nativeElement as HTMLElement).querySelectorAll('[role="menuitem"]')].map((a) => a.textContent!.replace(a.querySelector('.material-icons')?.textContent ?? '', '').trim()); // label without the icon name
    expect(items).toEqual(['Create Task', 'Cascading Planner']);
  });
});
