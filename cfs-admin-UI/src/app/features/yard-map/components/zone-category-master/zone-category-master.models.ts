import type { GpsPoint } from '../../yard-map.models';
import { hull } from '../../yard-map.service';
import { stackOf } from '../utilization-heatmap/utilization-heatmap.models';

/** A yard zone: part of one or more blocks (optionally only some stacks), with a category and an optional map colour. */
export interface YardZoneRecord {
  id: string;
  /** Block name + running number, e.g. A-01, A-02, HS-01. */
  zoneId: string;
  zoneName: string;
  /** The category's id on the server (zone-categories). */
  categoryId: string;
  /** Category name, for display. */
  category: string;
  /** Map colour; '' = no colour, the zone is not tinted on the map. */
  colorHex: string;
  /** Yard blocks the zone covers, e.g. ['A'] or ['B', 'BX']. */
  blocks: string[];
  /** Stack numbers of those blocks (1, 3, 5 ...); empty = every stack. */
  stacks: number[];
  status: 'Active' | 'Inactive';
  createdAt: number;
}

export interface CategoryMasterRecord {
  id: string;
  categoryCode: string;
  categoryName: string;
  description: string;
  colorHex: string;
  priority: 'High' | 'Normal' | 'Low';
  status: 'Active' | 'Inactive';
  /** Zones using it, as GET /zone-categories counts them. */
  zoneCount?: number;
}

/** Colours offered first in the pickers (any colour can still be typed or picked). */
export const ZONE_COLOR_PRESETS = ['#1976D2', '#0EA5E9', '#10B981', '#84CC16', '#FBC02D', '#F57C00', '#E53935', '#EC407A', '#8E24AA', '#64748B'];

/**
 * Next zone ID for a block: the block name and the next free number, two digits (A-01, A-02 ...). Numbers already used
 * by other zones of that block are skipped; `exceptId` leaves the zone being edited out of the count.
 */
export function nextZoneId(block: string, zones: readonly YardZoneRecord[], exceptId?: string | null): string {
  const b = block.trim().toUpperCase();
  if (!b) return '';
  const re = new RegExp(`^${b.replace(/[^A-Z0-9]/g, '')}-(\\d+)$`);
  const used = new Set(zones.filter((z) => z.id !== exceptId).map((z) => re.exec(z.zoneId)?.[1]).filter(Boolean).map(Number));
  let n = 1;
  while (used.has(n)) n++;
  return `${b}-${String(n).padStart(2, '0')}`;
}

type ZoneArea = Pick<YardZoneRecord, 'blocks' | 'stacks'>;
type SlotLike = { block?: string; name?: string; stackNumber?: number; stack?: string | number };

/** True when the slot (by its block and stack number) lies in the zone. */
export function zoneHasSlot(zone: ZoneArea, slot: SlotLike): boolean {
  const block = (slot.block ?? '').trim().toUpperCase();
  if (!block || !zone.blocks.includes(block)) return false;
  if (!zone.stacks?.length) return true;
  const stack = stackOf(slot as any);
  return stack != null && zone.stacks.includes(stack);
}

/**
 * Boundary of a zone on the map: one outline per block, or per run of neighbouring selected stacks when the zone covers
 * only some stacks (stacks 1, 3 and 7 of a block = one outline around 1–3 and one around 7, as 5 is left out). Each
 * outline is the convex hull of the corners of its slots.
 */
export function zoneOutlines(
  zone: ZoneArea,
  slots: readonly (SlotLike & { polygonPoints?: GpsPoint[]; lat: number; lng: number })[],
): GpsPoint[][] {
  const out: GpsPoint[][] = [];
  for (const block of zone.blocks) {
    const inBlock = slots.filter((s) => (s.block ?? '').trim().toUpperCase() === block);
    const all = [...new Set(inBlock.map((s) => stackOf(s as any)).filter((n): n is number => n != null))].sort((a, b) => a - b);
    // Runs of neighbouring stacks that belong to the zone (all stacks = one run).
    const runs: number[][] = [];
    let run: number[] = [];
    for (const n of all) {
      if (!zone.stacks?.length || zone.stacks.includes(n)) run.push(n);
      else if (run.length) (runs.push(run), (run = []));
    }
    if (run.length) runs.push(run);
    for (const stacks of runs) {
      const pts = inBlock
        .filter((s) => stacks.includes(stackOf(s as any) ?? -1))
        .flatMap((s) => (s.polygonPoints?.length ? s.polygonPoints : [{ lat: s.lat, lng: s.lng }]))
        .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
      const h = hull(pts);
      if (h.length >= 3) out.push(h);
    }
  }
  return out;
}

/** Short category code from its name: CAT- + the first three letters (CAT-IMP for Import). */
export function categoryCodeOf(name: string): string {
  const letters = name.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 3);
  return letters ? `CAT-${letters}` : '';
}
