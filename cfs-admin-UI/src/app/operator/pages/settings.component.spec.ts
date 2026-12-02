import { TestBed } from '@angular/core/testing';
import { SettingsComponent } from './settings.component';
import { OperatorPrefs } from '../operator-prefs';

describe('Operator Display Settings', () => {
  it('has a Task screen card whose switches turn task-screen parts off and on', () => {
    localStorage.clear();
    const f = TestBed.createComponent(SettingsComponent);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect(Array.from(el.querySelectorAll('h3')).map((h) => h.textContent?.trim())).toEqual(['Home summary cards', 'Home tiles', 'Task list columns', 'Task screen']);
    const prefs = TestBed.inject(OperatorPrefs);
    const sw = Array.from(el.querySelectorAll<HTMLButtonElement>('[role=switch]')).find((b) => b.textContent?.includes('Yard map'))!;
    sw.click();
    expect(prefs.shows('task', 'map')).toBe(false);
    sw.click();
    expect(prefs.shows('task', 'map')).toBe(true);
  });

  it('Task card details opens a list of its rows, each with its own switch; the Scans tab is gone', () => {
    localStorage.clear();
    const f = TestBed.createComponent(SettingsComponent);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    const labels = () => Array.from(el.querySelectorAll<HTMLButtonElement>('[role=switch]')).map((b) => b.textContent?.trim() ?? '');
    expect(labels().filter((l) => l.endsWith('tab'))).toEqual([]); // Task / History / Stack Details tabs are now strip buttons
    expect(labels().filter((l) => l === 'History button' || l === 'Stack Details button')).toEqual(['History button', 'Stack Details button']);
    expect(labels()).not.toContain('Task x of y');
    (el.querySelector<HTMLButtonElement>('[aria-expanded]'))!.click(); // the arrow next to "Task card details"
    f.detectChanges();
    expect(labels()).toEqual(expect.arrayContaining(['Task x of y', 'Priority', 'Task ID · Type · Due', 'Equipment', 'Operator', 'Site', 'SLA', 'Status', 'Notes']));
    Array.from(el.querySelectorAll<HTMLButtonElement>('[role=switch]')).find((b) => b.textContent?.trim() === 'Site')!.click();
    expect(TestBed.inject(OperatorPrefs).shows('task', 'd.site')).toBe(false);
  });
});
