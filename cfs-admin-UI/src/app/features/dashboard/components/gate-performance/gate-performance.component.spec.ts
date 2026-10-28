import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { GatePerformanceComponent, niceMax } from './gate-performance.component';
import { GateActivityItem } from 'shared/types/dashboard/dashboard.interface';

const HOUR = 3_600_000;
const item = (type: 'IN' | 'OUT', ts: number) =>
  ({ id: String(ts), type, timestamp: ts, time: '', truckNo: '', containerNo: '', sizeType: '', direction: 'Import', ocrResult: '', ocrConfidence: 0, status: 'Verified' }) as GateActivityItem;

describe('GatePerformanceComponent (Container Movement Trend)', () => {
  it('buckets a past day by hour and works In Yard back from the current count', () => {
    TestBed.configureTestingModule({ imports: [GatePerformanceComponent] });
    const fixture = TestBed.createComponent(GatePerformanceComponent);
    const start = new Date(2026, 0, 10).getTime(); // a past day, so every bucket has an In Yard point
    fixture.componentRef.setInput('start', start);
    fixture.componentRef.setInput('end', start + 24 * HOUR);
    fixture.componentRef.setInput('inYardNow', 10);
    fixture.componentRef.setInput('activities', [
      item('IN', start + 1 * HOUR + 5),
      item('IN', start + 1 * HOUR + 10),
      item('OUT', start + 3 * HOUR),
      item('IN', start + 30 * HOUR), // after the range: still counts toward working back In Yard
    ]);
    const b = fixture.componentInstance.buckets();

    expect(b.length).toBe(24);
    expect(b[1]).toMatchObject({ inCount: 2, outCount: 0 });
    expect(b[3]).toMatchObject({ inCount: 0, outCount: 1 });
    // After hour 3 ends only the later gate-in remains: 10 - 1 = 9. Before hour 1: 10 - (1 + 2 - 1) = 8.
    expect(b[3].inYard).toBe(9);
    expect(b[0].inYard).toBe(8);
    expect(b.filter((x) => x.showLabel).length).toBe(6);
  });

  it('rounds axis tops to readable values', () => {
    expect(niceMax(0)).toBe(2);
    expect(niceMax(3)).toBe(5);
    expect(niceMax(130)).toBe(200);
  });
});
