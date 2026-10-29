/**
 * Independent gate-out check (PN120 board M09, screen 9; pins 3 and 4): compares what the system expects for a
 * visit (its gate-in record) with what was scanned at the gate-out. Missing evidence is a STOP, never a pass.
 * Only container and truck can be checked today; seal, holds, task, documents, driver and alerts have no API yet.
 */
export interface DepartureCheck {
  expected: { container: string; truck: string; sizeType: string };
  /** Values read at the gate-out; null when that scan has no value. */
  scanned: { container: string | null; truck: string | null };
  /** true = match, false = mismatch, null = nothing to compare. */
  containerOk: boolean | null;
  truckOk: boolean | null;
  match: 'MATCH' | 'MISMATCH' | 'INCOMPLETE';
  result: 'PASS' | 'STOP';
  /** Why the result is STOP (empty on PASS). */
  reasons: string[];
}

/** Checks the board lists that no API reports yet; shown so a PASS is never read as a full clearance. */
export const UNCHECKED_ITEMS = ['Seal', 'Holds', 'Task', 'Documents', 'Driver', 'Alerts'];

const norm = (v: unknown) => String(v ?? '').replace(/[\s-]/g, '').toUpperCase();
const typeOf = (e: any) => String(e?.eventType ?? e?.EventType ?? '').toUpperCase();

export function checkDeparture(visit: any): DepartureCheck {
  const events: any[] = visit?.events ?? visit?.Events ?? [];
  const inEv = events.find((e) => /IN|ENTER/.test(typeOf(e)));
  const outEv = events.find((e) => /OUT|EXIT/.test(typeOf(e)));

  const expected = {
    container: String(inEv?.detectedContainerNumber ?? visit?.containerNumber ?? ''),
    truck: String(inEv?.detectedTruckNumber ?? visit?.truckNumber ?? ''),
    sizeType: String(inEv?.detectedContainerSize ?? visit?.containerSize ?? ''),
  };
  // Scanned values come only from the gate-out record: falling back to visit fields would compare gate-in with itself.
  const scanned = {
    container: outEv?.detectedContainerNumber ? String(outEv.detectedContainerNumber) : null,
    truck: outEv?.detectedTruckNumber ? String(outEv.detectedTruckNumber) : null,
  };

  const compare = (exp: string, got: string | null) => (got === null || !exp ? null : norm(exp) === norm(got));
  const containerOk = compare(expected.container, scanned.container);
  const truckOk = compare(expected.truck, scanned.truck);

  const reasons: string[] = [];
  if (!outEv) reasons.push('No gate-out scan for this visit');
  if (!expected.container) reasons.push('No expected container number');
  if (!expected.truck) reasons.push('No expected truck number');
  if (outEv && scanned.container === null) reasons.push('Container not read at gate-out');
  if (outEv && scanned.truck === null) reasons.push('Truck not read at gate-out');
  if (containerOk === false) reasons.push(`Container mismatch: expected ${expected.container}, scanned ${scanned.container}`);
  if (truckOk === false) reasons.push(`Truck mismatch: expected ${expected.truck}, scanned ${scanned.truck}`);

  const match = containerOk === false || truckOk === false ? 'MISMATCH' : containerOk && truckOk ? 'MATCH' : 'INCOMPLETE';
  return { expected, scanned, containerOk, truckOk, match, result: reasons.length ? 'STOP' : 'PASS', reasons };
}
