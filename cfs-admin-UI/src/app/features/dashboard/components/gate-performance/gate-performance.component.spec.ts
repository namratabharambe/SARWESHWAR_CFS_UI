import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { GatePerformanceComponent, chartAxis } from './gate-performance.component';
import { GateActivityItem } from 'shared/types/dashboard/dashboard.interface';

const HOUR = 3_600_000;
const item = (type: 'IN' | 'OUT', ts: number) =>
  ({ id: String(ts), type, timestamp: ts, time: '', truckNo: '', containerNo: '', sizeType: '', direction: 'Import', ocrResult: '', ocrConfidence: 0, status: 'Verified' }) as GateActivityItem;

describe('GatePerformanceComponent (Container Movement Trend)', () => {
  it('buckets a past day by hour and takes In Yard from the supplied function at each bucket end', () => {
    TestBed.configureTestingModule({ imports: [GatePerformanceComponent] });
    const fixture = TestBed.createComponent(GatePerformanceComponent);
    const start = new Date(2026, 0, 10).getTime(); // a past day, so every bucket has an In Yard point
    fixture.componentRef.setInput('start', start);
    fixture.componentRef.setInput('end', start + 24 * HOUR);
    fixture.componentRef.setInput('inYardAt', (t: number) => (t <= start + 4 * HOUR ? 4 : 7));
    fixture.componentRef.setInput('activities', [
      item('IN', start + 1 * HOUR + 5),
      item('IN', start + 1 * HOUR + 10),
      item('OUT', start + 3 * HOUR),
    ]);
    const c = fixture.componentInstance;
    const b = c.buckets();

    expect(b.length).toBe(24);
    expect(b[1]).toMatchObject({ inCount: 2, outCount: 0 });
    expect(b[3]).toMatchObject({ inCount: 0, outCount: 1 });
    expect(b[3].inYard).toBe(4); // bucket 3 ends at hour 4
    expect(b[4].inYard).toBe(7); // bucket 4 ends at hour 5
    expect(b.filter((x) => x.showLabel).length).toBe(6);
    // One axis for bars and line: highest value 7 -> 0, 5, 10.
    expect(c.axis()).toEqual({ max: 10, ticks: [10, 5, 0] });
  });

  it('draws no In Yard line (and ignores it for the axis) unless showInYard is on', () => {
    TestBed.configureTestingModule({ imports: [GatePerformanceComponent] });
    const fixture = TestBed.createComponent(GatePerformanceComponent);
    const start = new Date(2026, 0, 10).getTime();
    fixture.componentRef.setInput('start', start);
    fixture.componentRef.setInput('end', start + 24 * HOUR);
    fixture.componentRef.setInput('inYardAt', () => 40);
    fixture.componentRef.setInput('activities', [item('IN', start + 1 * HOUR)]);
    fixture.componentRef.setInput('showInYard', false);
    fixture.detectChanges();
    const c = fixture.componentInstance;
    expect(c.buckets().every((b) => b.inYard === null)).toBe(true);
    expect(c.axis().max).toBe(5); // only the bars count
    expect((fixture.nativeElement as HTMLElement).querySelector('polyline')).toBeNull();
    expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('In Yard');

    fixture.componentRef.setInput('showInYard', true);
    fixture.detectChanges();
    expect(c.axis().max).toBe(40);
    expect((fixture.nativeElement as HTMLElement).querySelector('polyline')).not.toBeNull();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('In Yard');
  });

  it('Y axis moves in steps of 5 and only widens the step when there would be more than five intervals', () => {
    expect(chartAxis(0)).toEqual({ max: 5, ticks: [5, 0] });
    expect(chartAxis(5)).toEqual({ max: 5, ticks: [5, 0] });
    expect(chartAxis(18)).toEqual({ max: 20, ticks: [20, 15, 10, 5, 0] });
    expect(chartAxis(25)).toEqual({ max: 25, ticks: [25, 20, 15, 10, 5, 0] });
    expect(chartAxis(26)).toEqual({ max: 30, ticks: [30, 20, 10, 0] });
    expect(chartAxis(120)).toEqual({ max: 125, ticks: [125, 100, 75, 50, 25, 0] });
    expect(chartAxis(300)).toEqual({ max: 300, ticks: [300, 200, 100, 0] });
  });
});
