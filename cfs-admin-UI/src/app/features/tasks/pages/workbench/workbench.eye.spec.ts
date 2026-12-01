import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { TaskWorkbenchComponent } from './workbench.component';

describe('Task Workbench: the eye hides the title with the cards and charts', () => {
  it('eye off: no "Task Workbench Dashboard" title; eye on again: it is back', () => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    const f = TestBed.createComponent(TaskWorkbenchComponent);
    const el = f.nativeElement as HTMLElement;
    const title = () => el.querySelector('h1')?.textContent?.trim() ?? '';
    f.detectChanges();
    expect(title()).toBe('Task Workbench Dashboard');
    f.componentInstance.flipAll();
    f.detectChanges();
    expect(title()).toBe('');
    expect(el.querySelector('button.eye')).not.toBeNull(); // still there to switch them back on
    f.componentInstance.flipAll();
    f.detectChanges();
    expect(title()).toBe('Task Workbench Dashboard');
    localStorage.clear();
  });
});
