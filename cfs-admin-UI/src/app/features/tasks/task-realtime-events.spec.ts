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

  it('forwards optional taskId and status metadata when provided', () => {
    const bus = new TaskRealtimeEvents();
    const got: any[] = [];
    bus.invalidations$.subscribe((e) => got.push(e));
    const epoch = bus.reset();
    bus.publish(epoch, { taskId: 'TSK-1', status: 'COMPLETED' });
    expect(got).toEqual([{ epoch, taskId: 'TSK-1', status: 'COMPLETED' }]);
  });
});
