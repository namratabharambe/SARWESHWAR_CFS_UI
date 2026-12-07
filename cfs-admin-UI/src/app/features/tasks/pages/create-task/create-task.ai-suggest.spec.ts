import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { CreateTaskComponent } from './create-task.component';

/** Answers every waiting request: the inventory search finds the container in the yard, the rest answer empty. */
const answerAll = (http: HttpTestingController, seen: string[], ai: object | null = null) => {
  for (const r of http.match(() => true)) {
    const u = r.request.url;
    seen.push(`${r.request.method} ${u.replace(/^https?:\/\/[^/]+/, '')}`);
    if (u.endsWith('/inventory/containers') && r.request.params.get('search'))
      r.flush({ items: [{ containerNo: 'GESU1234567', yardStatus: 'In Yard', gateInTime: '2026-12-01T00:00:00Z', yardSlot: { block: 'B', row: 'A', bay: '1', tier: '1' } }] });
    else if (u.includes('/planning/container-move')) ai ? r.flush(ai) : r.flush({ message: 'down' }, { status: 503, statusText: 'Unavailable' });
    else r.flush([]);
  }
};

describe('Create Task > AI Suggestion button', () => {
  let http: HttpTestingController;
  const setup = () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    const f = TestBed.createComponent(CreateTaskComponent);
    f.detectChanges();
    http = TestBed.inject(HttpTestingController);
    answerAll(http, []); // the screen's own start-up loads
    const btn = () => (f.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('[data-ai-suggest]')!;
    return { f, c: f.componentInstance as any, btn };
  };

  it('is clickable before the form is filled and says what is missing instead of doing nothing', () => {
    const { f, c, btn } = setup();
    expect(btn().disabled).toBe(false);
    btn().click();
    f.detectChanges();
    expect(f.nativeElement.textContent).toContain('Select a task type first');
    c.type = 'Rehandle';
    btn().click();
    f.detectChanges();
    expect(f.nativeElement.textContent).toContain('Type a container number');
  });

  it('with a task type and container: searches inventory, loads the container, then asks Parking AI', () => {
    const { f, c, btn } = setup();
    c.type = 'Rehandle';
    c.onType('GESU1234567');
    f.detectChanges();
    btn().click();
    const seen: string[] = [];
    for (let i = 0; i < 4; i++) (f.detectChanges(), answerAll(http, seen));
    expect(seen).toEqual(expect.arrayContaining([
      'GET /gate/api/v1/inventory/containers',
      'GET /yardops/api/containers/GESU1234567',
      'GET /yardops/api/containers/GESU1234567/holds',
      'POST /parking-ai/api/v2/planning/container-move',
    ]));
    f.detectChanges();
    // Parking AI failed (503): the screen says so.
    expect(c.error()).toContain('Parking AI gave no slot suggestion for GESU1234567');
    expect(btn().disabled).toBe(false);
  });
});
