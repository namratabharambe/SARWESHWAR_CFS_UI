import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { TaskWorkbenchComponent } from './workbench.component';

describe('Task Workbench: the eye hides the title with the cards and charts', () => {
  it('starts hidden (header says Task List); eye on: dashboard title; eye off again: Task List', () => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    const f = TestBed.createComponent(TaskWorkbenchComponent);
    const el = f.nativeElement as HTMLElement;
    const title = () => el.querySelector('h1')?.textContent?.trim() ?? '';
    f.detectChanges();
    expect(title()).toBe('Task List'); // cards and charts off by default: the header row names the list
    expect(el.querySelector('button.eye')).not.toBeNull(); // the eye is there to switch them on
    f.componentInstance.flipAll();
    f.detectChanges();
    expect(title()).toBe('Task Workbench Dashboard');
    f.componentInstance.flipAll();
    f.detectChanges();
    expect(title()).toBe('Task List');
    localStorage.clear();
  });
});
