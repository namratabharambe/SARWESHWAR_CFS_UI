import { TestBed } from '@angular/core/testing';
import { rangeEndMs, rangeStartMs } from 'shared/utility/date-filter.util';
import { TimeRangePickerComponent, timeOf, timedRange, withTime } from './time-range-picker.component';

describe('Date range time (hh:mm AM/PM)', () => {
  it('a range without time covers whole days; with time it starts / ends at that minute', () => {
    expect(new Date(rangeStartMs('2026-12-01')!).getHours()).toBe(0);
    expect(new Date(rangeEndMs('2026-12-01')!).toTimeString().slice(0, 8)).toBe('23:59:59');
    expect(new Date(rangeStartMs('2026-12-01T09:30')!).toTimeString().slice(0, 5)).toBe('09:30');
    expect(new Date(rangeEndMs('2026-12-01T18:15')!).toTimeString().slice(0, 8)).toBe('18:15:59');
    expect([withTime('2026-12-01', '14:05'), withTime('2026-12-01T09:00', ''), timeOf('2026-12-01T14:05')]).toEqual(['2026-12-01T14:05', '2026-12-01', '14:05']);
  });

  it('the separate Time range goes on the dates: From time on the first day, To time on the last (today if none)', () => {
    expect(timedRange('', '2026-12-01', '2026-12-03', '09:30', '18:00')).toEqual({ from: '2026-12-01T09:30', to: '2026-12-03T18:00' });
    expect(timedRange('2026-12-05', '', '', '08:00', '')).toEqual({ from: '2026-12-05T08:00', to: '2026-12-05' });
    expect(timedRange('', '2026-12-01', '2026-12-03', '', '')).toBeNull(); // no time: dates as before
    const n = new Date();
    const today = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
    expect(timedRange('', '', '', '10:00', '11:00')).toEqual({ from: `${today}T10:00`, to: `${today}T11:00` });
  });

  it('hour / minute / AM-PM picks give 24-hour HH:mm and show as AM/PM', () => {
    const c = TestBed.createComponent(TimeRangePickerComponent).componentInstance;
    c.pick('from', 'h', '09'); // rest defaults: 09:00 AM
    c.pick('from', 'm', '30');
    c.pick('to', 'h', '06');
    c.pick('to', 'ap', 'PM');
    c.pick('to', 'm', '00');
    expect([c.from(), c.to(), c.text()]).toEqual(['09:30', '18:00', '09:30 AM – 06:00 PM']);
    c.pick('from', 'h', '12'); // 12 AM is midnight
    expect(c.from()).toBe('00:30');
    c.clear(new Event('click'));
    expect([c.from(), c.to(), c.text()]).toEqual(['', '', 'From – To']);
  });
});
