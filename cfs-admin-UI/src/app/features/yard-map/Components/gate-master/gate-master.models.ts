import { YardGate } from '../../gate-layer';

export type GateDirection = 'IN' | 'OUT';

/** A gate as Gate Master shows it: one of the yard's real gates from api/yard/geofences (one Gate In, one Gate Out). */
export interface GateMasterRecord {
  id: string;
  gateId: string;
  name: string;
  direction: GateDirection;
  lat: number;
  lng: number;
  /** Corners of the gate area on the map. */
  points: number;
  /** Today's / all-time movements through this gate (GET /gate/counts); null until loaded. */
  today: number | null;
  total: number | null;
}

/** Turns a geofence gate into a Gate Master row (GATE_IN → IN, GATE_OUT → OUT). */
export function toGateRecord(g: YardGate): GateMasterRecord {
  const direction: GateDirection = g.type === 'GATE_IN' ? 'IN' : 'OUT';
  return {
    id: g.type,
    gateId: direction === 'IN' ? 'GATE-IN' : 'GATE-OUT',
    name: g.name,
    direction,
    lat: g.center.lat,
    lng: g.center.lng,
    points: g.points.length,
    today: null,
    total: null,
  };
}
