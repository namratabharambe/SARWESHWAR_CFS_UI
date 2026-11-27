import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { CreateTaskComponent } from './create-task.component';

describe('Create Task: Source / Destination list', () => {
  it('offers GATE IN and GATE OUT first, then the yard slots; a gate is accepted as typed', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    const c = TestBed.createComponent(CreateTaskComponent).componentInstance as any;
    const opts = c.yardOptions().map((o: { value: string }) => o.value);
    expect(opts.slice(0, 2)).toEqual(['GATE IN', 'GATE OUT']);
    expect(opts.length).toBeGreaterThan(2); // then the slots, block by block
    expect(opts[2]).toMatch(/^[A-Z]/);
    expect(c.yardSlot('gate  out')).toBe('GATE OUT');
    expect(c.yardSlot('Gate In')).toBe('GATE IN');
  });

  it('labels the task types Drop = Import, Pickup = Export (values sent stay Drop / Pickup)', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    const f = TestBed.createComponent(CreateTaskComponent);
    f.detectChanges();
    const opts = [...(f.nativeElement as HTMLElement).querySelectorAll('option')].map((o) => [o.value, o.textContent!.trim()]);
    expect(opts).toEqual(expect.arrayContaining([['Drop', 'Import'], ['Pickup', 'Export'], ['Rehandle', 'Rehandle'], ['Empty', 'Empty']]));
  });
});
