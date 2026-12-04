import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ScheduledComponent, nextRun } from './scheduled.component';

describe('Scheduled Reports', () => {
  beforeEach(() => localStorage.removeItem('rp.schedules'));

  it('works out the next run', () => {
    const from = new Date(2026, 11, 4, 10, 30); // Fri 4 Dec 2026, 10:30
    expect(nextRun({ frequency: 'Hourly', time: '00:15', day: 1 }, from)).toEqual(new Date(2026, 11, 4, 11, 15));
    expect(nextRun({ frequency: 'Daily', time: '08:00', day: 1 }, from)).toEqual(new Date(2026, 11, 5, 8, 0));
    expect(nextRun({ frequency: 'Daily', time: '18:00', day: 1 }, from)).toEqual(new Date(2026, 11, 4, 18, 0));
    expect(nextRun({ frequency: 'Weekly', time: '08:00', day: 1 }, from)).toEqual(new Date(2026, 11, 7, 8, 0)); // Monday
    expect(nextRun({ frequency: 'Monthly', time: '08:00', day: 4 }, from)).toEqual(new Date(2027, 0, 4, 8, 0));
  });

  it('adds an inbuilt schedule through the two steps, checks e-mails and keeps it', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const c = TestBed.createComponent(ScheduledComponent).componentInstance;
    c.open();
    c.pickKind('Inbuilt');
    expect(c.step()).toBe(2);
    c.pickReport('containers/dwell-aging');
    expect(c.draft()!.name).toBe('Dwell Time & Aging');
    c.set({ recipients: 'ops@x.com, nope' });
    expect(c.problem()).toContain('"nope"');
    c.set({ recipients: 'ops@x.com; boss@x.com' });
    c.save();

    expect(c.all()).toEqual([expect.objectContaining({ name: 'Dwell Time & Aging', kind: 'Inbuilt', recipients: 'ops@x.com, boss@x.com', active: true })]);
    TestBed.flushEffects();
    expect(JSON.parse(localStorage.getItem('rp.schedules')!)).toHaveLength(1);
  });

  it('exports the schedules that match the search as CSV', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const c = TestBed.createComponent(ScheduledComponent).componentInstance;
    const add = (name: string) => { c.open(); c.pickKind('Inbuilt'); c.pickReport('containers/dwell-aging'); c.set({ name, recipients: 'ops@x.com', frequency: 'Weekly', day: 1 }); c.save(); };
    add('Dwell weekly');
    add('Other report');
    c.query.set('dwell');
    let blob: Blob | undefined;
    const create = vi.spyOn(URL, 'createObjectURL').mockImplementation((b) => ((blob = b as Blob), 'blob:x'));
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    c.export();

    expect(create).toHaveBeenCalled();
    expect(click).toHaveBeenCalled();
    const text = await blob!.text();
    expect(text).toContain('"Report Name","Type","Frequency","Format","Recipients","Last Run","Next Run","Status"');
    expect(text).toContain('"Dwell weekly","Inbuilt","Weekly, Monday 08:00","PDF","ops@x.com","—"');
    expect(text).not.toContain('Other report');
    vi.restoreAllMocks();
  });
});
