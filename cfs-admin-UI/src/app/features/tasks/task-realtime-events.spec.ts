import { TaskRealtimeEvents } from './task-realtime-events';

describe('TaskRealtimeEvents', () => {
  it('publishes only for the current epoch', () => {
    const bus = new TaskRealtimeEvents();
    const got: number[] = [];
    bus.invalidations$.subscribe((e) => got.push(e.epoch));
    const first = bus.reset();
    bus.publish(first);
    const second = bus.reset();
    bus.publish(first); // stale scope: dropped
    bus.publish(second);
    expect(got).toEqual([first, second]);
    expect(bus.snapshot()).toBe(second);
  });

  it('isCurrent is false after a reset', () => {
    const bus = new TaskRealtimeEvents();
    const e = { epoch: bus.reset() };
    expect(bus.isCurrent(e)).toBe(true);
    bus.reset();
    expect(bus.isCurrent(e)).toBe(false);
  });
});
