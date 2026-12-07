import type { ParkingSlot } from '../../yard-map.models';
import { SLOT_TIERS, hull } from '../../yard-map.service';

/** One heatmap cell: a stack of a block (A-1, A-3, A-5 ...), i.e. every row of that stack number. */
export interface BlockHeatmapRecord {
  /** Block + stack, e.g. A-1. */
  key: string;
  block: string;
  /** Stack number as on the slots: 1, 3, 5, 7, 9 ... */
  stack: number;
  /** Ground slots in the stack (one per row). */
  slots: number;
  /** Container positions: slots x tiers (G, 1, 2, 3). */
  totalCapacity: number;
  occupied: number;
  available: number;
  /** Positions of slots under maintenance or reserved. */
  blocked: number;
  occupancyPercent: number;
  category: string;
  centerLat: number;
  centerLng: number;
  bounds: [number, number][];
}

export interface YardCapacitySummary {
  totalCapacity: number;
  occupied: number;
  occupiedPercent: number;
  available: number;
  availablePercent: number;
  blocked: number;
  blockedPercent: number;
}

/** Stack number of a slot: its stackNumber, else the number in its name (A-3-B -> 3). */
export function stackOf(s: Pick<ParkingSlot, 'name' | 'stackNumber' | 'stack'>): number | null {
  const n = Number(s.stackNumber ?? s.stack);
  if (Number.isFinite(n) && n > 0) return n;
  const m = /^[A-Z0-9]+-(\d+)-/i.exec(s.name ?? '');
  return m ? Number(m[1]) : null;
}

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0);

/**
 * Heatmap cells from the yard slots: one per block + stack (A-1, A-3 ...), sorted by block then stack. Occupancy counts
 * the tiers in use in each slot of the stack; `categoryOf` names the category (e.g. the zone the slot is in).
 */
export function buildStackHeatmap(slots: readonly ParkingSlot[], categoryOf: (s: ParkingSlot) => string = () => ''): BlockHeatmapRecord[] {
  const groups = new Map<string, ParkingSlot[]>();
  const seen = new Set<string>();
  for (const s of slots) {
    const block = (s.block ?? '').trim().toUpperCase();
    const stack = stackOf(s);
    const id = (s.name || s.code || s.id).trim().toUpperCase();
    if (!block || stack == null || seen.has(id)) continue;
    seen.add(id);
    const key = `${block}-${stack}`;
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  const out: BlockHeatmapRecord[] = [];
  for (const [key, list] of groups) {
    const block = (list[0].block ?? '').trim().toUpperCase();
    const stack = stackOf(list[0])!;
    const totalCapacity = list.length * SLOT_TIERS;
    const occupied = list.reduce((t, s) => t + Math.min(SLOT_TIERS, new Set((s.tiers ?? []).map((x) => x.tier)).size), 0);
    const blocked = list.reduce((t, s) => t + (!s.tiers?.length && (s.status === 'maintenance' || s.status === 'reserved') ? SLOT_TIERS : 0), 0);
    const pts = list.flatMap((s) => (s.polygonPoints?.length ? s.polygonPoints : [{ lat: s.lat, lng: s.lng }])).filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
    const outline = hull(pts);
    const categories = [...new Set(list.map(categoryOf).filter(Boolean))];
    out.push({
      key,
      block,
      stack,
      slots: list.length,
      totalCapacity,
      occupied,
      available: Math.max(0, totalCapacity - occupied - blocked),
      blocked,
      occupancyPercent: Math.round(pct(occupied, totalCapacity)),
      category: categories.join(', '),
      centerLat: list.reduce((t, s) => t + s.lat, 0) / list.length,
      centerLng: list.reduce((t, s) => t + s.lng, 0) / list.length,
      bounds: (outline.length >= 3 ? outline : pts).map((p) => [p.lat, p.lng] as [number, number]),
    });
  }
  return out.sort((a, b) => a.block.localeCompare(b.block, undefined, { numeric: true }) || a.stack - b.stack);
}

export function summarize(records: readonly BlockHeatmapRecord[]): YardCapacitySummary {
  const totalCapacity = records.reduce((t, r) => t + r.totalCapacity, 0);
  const occupied = records.reduce((t, r) => t + r.occupied, 0);
  const blocked = records.reduce((t, r) => t + r.blocked, 0);
  const available = records.reduce((t, r) => t + r.available, 0);
  return {
    totalCapacity,
    occupied,
    occupiedPercent: pct(occupied, totalCapacity),
    available,
    availablePercent: pct(available, totalCapacity),
    blocked,
    blockedPercent: pct(blocked, totalCapacity),
  };
}
