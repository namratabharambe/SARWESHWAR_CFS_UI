import { describe, expect, it } from 'vitest';
import { checkDeparture } from './departure-check';

const visit = (out: Record<string, unknown> | null, inEv: Record<string, unknown> = {}) => ({
  visitId: 'V-1',
  containerNumber: 'MSKU3456789',
  truckNumber: 'KA05EF7890',
  containerSize: '40',
  events: [
    { eventType: 'GATE_IN', detectedContainerNumber: 'MSKU3456789', detectedTruckNumber: 'KA05EF7890', ...inEv },
    ...(out ? [{ eventType: 'GATE_OUT', ...out }] : []),
  ],
});

describe('checkDeparture (gate-out validation)', () => {
  it('passes only when container and truck read at gate-out match the gate-in record', () => {
    const c = checkDeparture(visit({ detectedContainerNumber: 'MSKU 345678-9', detectedTruckNumber: 'ka05ef7890' }));
    expect(c).toMatchObject({ containerOk: true, truckOk: true, match: 'MATCH', result: 'PASS', reasons: [] });
  });

  it('stops on a mismatch', () => {
    const c = checkDeparture(visit({ detectedContainerNumber: 'TCLU9876543', detectedTruckNumber: 'KA05EF7890' }));
    expect(c.match).toBe('MISMATCH');
    expect(c.result).toBe('STOP');
    expect(c.reasons).toContain('Container mismatch: expected MSKU3456789, scanned TCLU9876543');
  });

  it('stops when gate-out evidence is missing, never filling it from the gate-in record', () => {
    const c = checkDeparture(visit({ detectedTruckNumber: 'KA05EF7890' }));
    expect(c.scanned.container).toBeNull();
    expect(c.match).toBe('INCOMPLETE');
    expect(c.result).toBe('STOP');
    expect(c.reasons).toContain('Container not read at gate-out');
  });

  it('stops when there is no gate-out scan at all', () => {
    const c = checkDeparture(visit(null));
    expect(c.result).toBe('STOP');
    expect(c.reasons).toContain('No gate-out scan for this visit');
  });
});
