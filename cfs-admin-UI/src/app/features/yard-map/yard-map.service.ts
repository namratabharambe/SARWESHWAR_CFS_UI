import { Injectable, DestroyRef, NgZone, computed, signal, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, Subscription, catchError, finalize, from, last, map, of, shareReplay, tap } from 'rxjs';
import { LiveRefreshService } from 'core/services/live-refresh.service';
import { DEFAULT_GATES, type YardGate } from './gate-layer';
import { ApiUrlService } from 'core/services/api.url.service';
import {
  ParkingSlot,
  YardZoneSummary,
  YardEquipmentItem,
  MovingVehicle,
  YardMapTelemetry,
  ParkingSlotStatus,
  YardZoneType,
  YardSummaryCardData,
  ParkingSpotDto,
  GpsPoint,
  CargoCategory,
} from './yard-map.models';
import { AuthService } from 'core/services/auth/auth.service';
import { DropLocation, TaskApi } from '../tasks/task-api';
import { InventoryApiService, rowsOf } from 'shared/services/inventory-api.service';
import { mapYardEvent } from '../tasks/pages/yard-events/yard-events.component';

/** How many recent stacker events the map reads (GET /yard-events/recent?Count=). */
export const RECENT_YARD_EVENTS = 2500;
/** The yard screens' timed live refresh of GET /yard-events/recent: at most this often (saves / task events: at once). */
export const YARD_TIMER_REFRESH_MS = 120_000;

/** 40 for a 40 / 45 ft size text ("40", "40FT", "45' HC"), 20 for a 20 ft one, undefined when unknown. */
export const footOf = (size: unknown): 20 | 40 | undefined => (/^\s*4[05]/.test(String(size ?? '')) ? 40 : /^\s*20/.test(String(size ?? '')) ? 20 : undefined);

/**
 * Location = Bay-Stack-Row-Tier (e.g. A-2-A-1). Slots exist for odd stacks (20 ft). An even stack is a 40 ft container
 * lying across the two odd stacks beside it (A-2-A covers A-1-A and A-3-A). Returns the slot names a drop occupies.
 */
export function dropSlots(location: string, containerSize?: 20 | 40): { names: string[]; size: 20 | 40; tier?: number; block: string } | null {
  const m = /^([A-Z0-9]+)-(\d+)-([A-Z])(?:-(G|\d+))?$/i.exec(location.trim());
  if (!m) return null;
  const [bay, stack, row] = [m[1].toUpperCase(), Number(m[2]), m[3].toUpperCase()];
  // Tier typed after the slot: G = ground (0), else the number (A-1-A-2 = tier 2).
  const tier = !m[4] ? undefined : /^g$/i.test(m[4]) ? 0 : Number(m[4]);
  const name = (n: number) => `${bay}-${n}-${row}`;
  // An even stack is a 40 ft position: the two 20 ft slots either side (B-24-F = B-23-F + B-25-F).
  if (stack % 2 === 0) return { names: [name(stack - 1), name(stack + 1)], size: 40, tier, block: name(stack) };
  // A 40 ft container given an odd slot takes that slot and the next one (B-23-F + B-25-F, shown as B-24-F).
  if (containerSize === 40) return { names: [name(stack), name(stack + 2)], size: 40, tier, block: name(stack + 1) };
  return { names: [name(stack)], size: 20, tier, block: name(stack) };
}

/** Stack levels shown, bottom up: G (ground, 0), then tiers 1, 2, 3. */
export const TOP_TIER = 3;
/** A tier as shown: 0 is the ground level "G", the rest their number. */
export const tierName = (tier: number): string => (tier === 0 ? 'G' : String(tier));

export interface TierRow { level: number; name: string; label: string; items: { no: string; size: 20 | 40 }[]; halves: { name: string; no: string }[] }
/**
 * Level / Tier panel of a slot, top level first, from its real tiers. A 40 ft container fills a whole level of its
 * block; 20 ft containers on a 40 ft block share a level, each on its own half (e.g. B-23-F, B-25-F).
 * Used by the Yard Map slot popup and the task's Stack Details tab.
 */
export function tierRowsOf(s: Pick<ParkingSlot, 'name' | 'isoCode' | 'tiers'> | null | undefined): TierRow[] {
  if (!s) return [];
  const tiers = s.tiers ?? [];
  const halves = s.isoCode === '40FT' ? (dropSlots(s.name)?.names ?? []) : [];
  // Levels G, 1, 2, 3 (more when a container sits higher), top first.
  const max = Math.max(TOP_TIER, ...tiers.map((t) => t.tier));
  return Array.from({ length: max + 1 }, (_, i) => max - i).map((level) => {
    const at = tiers.filter((t) => t.tier === level);
    const twenty = at.filter((t) => t.size === 20);
    return {
      level,
      name: tierName(level),
      label: level === 0 ? 'Ground' : level === max ? 'Top' : 'Stack',
      items: at.filter((t) => t.size === 40).map((t) => ({ no: t.containerNo, size: t.size })),
      // Shared level: each half of the 40 ft block with the 20 ft container on it (— when that half is empty).
      halves: twenty.length && halves.length ? halves.map((name) => ({ name, no: twenty.find((t) => t.location === name)?.containerNo ?? '—' })) : [],
      ...(twenty.length && !halves.length ? { items: twenty.map((t) => ({ no: t.containerNo, size: t.size })) } : {}),
    };
  });
}

/** Default map view of the yard (Yard Map, rules map): Block A on top, warehouse level, whole yard at zoom 19. */
export const YARD_VIEW = { center: [18.90299, 73.04634] as [number, number], zoom: 19, bearing: 276 };

/** Tiers a slot holds: G, 1, 2, 3. */
export const SLOT_TIERS = TOP_TIER + 1;

/**
 * Legend state of a slot on the map: all 4 tiers used = Occupied, 1–3 = Partially Used, none = Available.
 * Reserved / Under Maintenance come from the slot status and win when the slot is empty.
 */
export const slotUsage = (slot: Pick<ParkingSlot, 'status' | 'tiers'>) => {
  const used = new Set((slot.tiers ?? []).map((t) => t.tier)).size;
  const state =
    used >= SLOT_TIERS ? 'occupied'
    : used > 0 ? 'partial'
    : slot.status === 'reserved' || slot.status === 'incoming' ? 'reserved'
    : slot.status === 'maintenance' ? 'maintenance'
    : 'available';
  const look = {
    occupied: { label: 'OCCUPIED', color: '#10b981' }, // green
    partial: { label: 'PARTIALLY USED', color: '#f59e0b' },
    reserved: { label: 'RESERVED', color: '#7c3aed' },
    maintenance: { label: 'UNDER MAINTENANCE', color: '#64748b' },
    available: { label: 'AVAILABLE', color: '#56B4E9' }, // the yard map's sky-blue slot colour, shown as the slot boundary
  }[state];
  return { state, used, ...look };
};

/** A location as the yard map and the AI suggestion show it: a 40 ft container stored on odd slot B-1-B-G reads B-2-B-G. Display only, the backend keeps the odd slot. */
export const slotLabel = (location: string | undefined, containerSize?: unknown): string => {
  const d = location ? dropSlots(location, footOf(containerSize)) : null;
  return d?.size === 40 ? d.block + (d.tier == null ? '' : `-${tierName(d.tier)}`) : location ?? '';
};

/** Slot name without a tier suffix: the offline survey data says B-23-F-1, the parking-spots API says B-23-F. */
const slotKey = (name: string): string => name.trim().toUpperCase().replace(/^([A-Z0-9]+-\d+-[A-Z])-\d+$/, '$1');

/** Convex hull (monotone chain) of GPS points: the outline of two neighbouring slots drawn as one block. */
export function hull(points: GpsPoint[]): GpsPoint[] {
  const p = [...points].sort((a, b) => a.lng - b.lng || a.lat - b.lat);
  if (p.length < 3) return p;
  const cross = (o: GpsPoint, a: GpsPoint, b: GpsPoint) => (a.lng - o.lng) * (b.lat - o.lat) - (a.lat - o.lat) * (b.lng - o.lng);
  const half = (list: GpsPoint[]) => {
    const out: GpsPoint[] = [];
    for (const q of list) {
      while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], q) <= 0) out.pop();
      out.push(q);
    }
    out.pop();
    return out;
  };
  return [...half(p), ...half([...p].reverse())];
}

/**
 * 20 / 40 ft rule (docs "logic of 20-40ft"): every slot on the map is a 20 ft slot on an ODD stack (B-23-F, B-25-F).
 * A 40 ft container sits on the EVEN stack between two of them, takes both 20 ft slots, and is drawn as ONE block
 * labelled with the even name (B-23-F + B-25-F = B-24-F). A pair whose two slots are not both on the map is left as is.
 */
export function mergeFortyFootSlots(slots: ParkingSlot[]): ParkingSlot[] {
  const byName = new Map(slots.map((s) => [slotKey(s.name), s]));
  const blockOf = new Map<ParkingSlot, ParkingSlot | null>(); // first slot of a pair -> merged block; second -> null (dropped)
  for (const s of slots) {
    const forty = s.tiers?.find((x) => x.size === 40);
    if (!forty || blockOf.has(s)) continue;
    const at = dropSlots(forty.location, 40);
    const m = /^([A-Z0-9]+)-(\d+)-([A-Z])/i.exec(forty.location.trim());
    if (!at || at.names.length !== 2 || !m) continue;
    const [a, b] = at.names.map((n) => byName.get(slotKey(n)));
    if (!a || !b || blockOf.has(a) || blockOf.has(b)) continue;
    const name = `${m[1].toUpperCase()}-${m[2]}-${m[3].toUpperCase()}`;
    // Only this block's own 40 ft containers (a 40 ft of the neighbouring pair, e.g. B-26-F on B-25-F, is not in B-24-F),
    // plus the 20 ft containers on its two halves.
    const own = (t: import('./yard-map.models').SlotTier) => t.size === 20 || slotKey(t.location) === slotKey(name);
    const tiers = [...(a.tiers ?? []).filter(own), ...(b.tiers ?? []).filter((t) => own(t) && !(a.tiers ?? []).some((x) => x.containerNo === t.containerNo && x.tier === t.tier))].sort((x, y) => x.tier - y.tier);
    blockOf.set(a, {
      ...a,
      id: `${a.id}+${b.id}`,
      name,
      code: name,
      stack: Number(m[2]),
      stackNumber: Number(m[2]),
      lat: (a.lat + b.lat) / 2,
      lng: (a.lng + b.lng) / 2,
      polygonPoints: a.polygonPoints?.length && b.polygonPoints?.length ? hull([...a.polygonPoints, ...b.polygonPoints]) : a.polygonPoints,
      tiers,
      status: 'occupied',
      containerNumber: tiers[tiers.length - 1]?.containerNo ?? forty.containerNo,
      tierLevel: tiers[tiers.length - 1]?.tier ?? forty.tier,
      isoCode: '40FT',
    });
    blockOf.set(b, null);
  }
  if (!blockOf.size) return slots;
  return slots.flatMap((s) => (blockOf.has(s) ? (blockOf.get(s) ? [blockOf.get(s)!] : []) : [s]));
}

function projectGpsToCanvas(lat: number, lng: number): { x: number; y: number } {
  const minLat = 18.9016;
  const maxLat = 18.904;
  const minLng = 73.0454;
  const maxLng = 73.0474;

  const normX = (lng - minLng) / (maxLng - minLng);
  const normY = (maxLat - lat) / (maxLat - minLat); // inverted for canvas/screen Y

  const x = Math.max(4, Math.min(96, 6 + normX * 88));
  const y = Math.max(6, Math.min(94, 8 + normY * 84));
  return { x: +x.toFixed(2), y: +y.toFixed(2) };
}

const DYNAMIC_BLOCK_META: Record<string, { zone: YardZoneType; zoneLabel: string; cycle: string }> = {
  A: { zone: 'stacking-import', zoneLabel: 'Block A (Import Stacking)', cycle: 'Import Clearance Cycle' },
  B: { zone: 'stacking-export', zoneLabel: 'Block B (Export Staging)', cycle: 'Export Buffer Cycle' },
  BX: { zone: 'stacking-export', zoneLabel: 'Block BX (Export Extension)', cycle: 'Export Buffer Cycle' },
  C: { zone: 'empty-depot', zoneLabel: 'Block C (Empty Depot)', cycle: 'Empty Storage Cycle' },
  CX: { zone: 'empty-depot', zoneLabel: 'Block C (Empty Depot)', cycle: 'Empty Storage Cycle' },
  ED: { zone: 'empty-depot', zoneLabel: 'Empty Depot (ED-1)', cycle: 'Empty Storage Cycle' },
  D: { zone: 'truck-parking', zoneLabel: 'Block D (General Yard)', cycle: 'General Staging Cycle' },
  E: { zone: 'stacking-export', zoneLabel: 'Block E (Export Staging)', cycle: 'Export Buffer Cycle' },
  EX: { zone: 'stacking-export', zoneLabel: 'Block EX (Export Staging Extension)', cycle: 'Export Buffer Cycle' },
  E9: { zone: 'stacking-export', zoneLabel: 'Block E9 (Export Staging)', cycle: 'Export Buffer Cycle' },
  F: { zone: 'truck-parking', zoneLabel: 'Block F (Trailer Parking)', cycle: 'Trailer Marshalling Cycle' },
  '14': { zone: 'truck-parking', zoneLabel: 'Bay 14 Marshalling', cycle: 'Trailer Marshalling Cycle' },
  G: { zone: 'truck-parking', zoneLabel: 'Block G (Heavy Ground Storage)', cycle: 'General Staging Cycle' },
  H: { zone: 'reefer-parking', zoneLabel: 'Block H (Reefer Grid)', cycle: 'Reefer Cold Chain Cycle' },
  I: { zone: 'inspection-bay', zoneLabel: 'Block I (Customs Shed)', cycle: 'Customs Examination Cycle' },
  HS: { zone: 'inspection-bay', zoneLabel: 'Hazardous Grid (HS)', cycle: 'Hazardous Cargo Cycle' },
};

function parsePolygonPoint(raw: any, geoJsonOrder: boolean): GpsPoint | null {
  if (Array.isArray(raw) && raw.length >= 2) {
    const first = Number(raw[0]);
    const second = Number(raw[1]);
    const lat = geoJsonOrder ? second : first;
    const lng = geoJsonOrder ? first : second;
    return Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0) ? { lat, lng } : null;
  }
  if (raw && typeof raw === 'object') {
    const lat = Number(raw.lat ?? raw.Lat ?? raw.latitude ?? raw.Latitude ?? raw.y);
    const lng = Number(raw.lng ?? raw.Lng ?? raw.lon ?? raw.Lon ?? raw.longitude ?? raw.Longitude ?? raw.x);
    return Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0) ? { lat, lng } : null;
  }
  return null;
}

/** Extracts dynamic polygon vertices sent by the API (array of points/tuples, JSON string, or GeoJSON). */
function extractPolygonPoints(dto: any): GpsPoint[] {
  const geoCoords = dto?.geometry?.coordinates ?? dto?.Geometry?.Coordinates;
  let candidate: any =
    dto?.polygonPoints ??
    dto?.PolygonPoints ??
    dto?.polygon ??
    dto?.Polygon ??
    dto?.vertices ??
    dto?.Vertices ??
    dto?.boundary ??
    dto?.Boundary ??
    dto?.coordinates ??
    dto?.Coordinates ??
    geoCoords;

  let isGeoJson = !!geoCoords;
  if (typeof candidate === 'string') {
    try {
      candidate = JSON.parse(candidate);
    } catch {
      return [];
    }
  }
  if (candidate && !Array.isArray(candidate) && typeof candidate === 'object' && Array.isArray(candidate.coordinates)) {
    isGeoJson = isGeoJson || String(candidate.type ?? '').toLowerCase() === 'polygon';
    candidate = candidate.coordinates;
  }
  if (!Array.isArray(candidate) || candidate.length === 0) return [];

  // Unwrap GeoJSON outer ring [[[lng, lat], ...]]
  const ring = Array.isArray(candidate[0]) && Array.isArray(candidate[0][0]) ? candidate[0] : candidate;
  if (!Array.isArray(ring)) return [];

  const points = ring
    .map((pt: any) => parsePolygonPoint(pt, isGeoJson))
    .filter((pt: GpsPoint | null): pt is GpsPoint => pt !== null);

  if (points.length > 3) {
    const first = points[0];
    const last = points[points.length - 1];
    if (Math.abs(first.lat - last.lat) < 1e-9 && Math.abs(first.lng - last.lng) < 1e-9) {
      points.pop();
    }
  }
  return points.length >= 3 ? points : [];
}

/** Generates a container footprint rectangle rotated by `angleDeg` around `(lat, lng)`. */
function buildDynamicSlotPolygon(lat: number, lng: number, lengthMeters: number, widthMeters: number, angleDeg: number): GpsPoint[] {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) return [];
  const halfL = Math.max(1, lengthMeters) / 2;
  const halfW = Math.max(1, widthMeters) / 2;
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const mPerDegLat = 111000;
  const mPerDegLng = 111320 * Math.max(0.1, Math.cos((lat * Math.PI) / 180));

  const localCorners: [number, number][] = [
    [-halfL, -halfW],
    [halfL, -halfW],
    [halfL, halfW],
    [-halfL, halfW],
  ];

  return localCorners.map(([u, v]) => {
    const dx = u * cos - v * sin;
    const dy = u * sin + v * cos;
    return {
      lat: lat - dy / mPerDegLat,
      lng: lng + dx / mPerDegLng,
    };
  });
}

function normalizeZoneType(rawZone: unknown, fallbackZone: YardZoneType): YardZoneType {
  const z = String(rawZone ?? '').trim().toLowerCase();
  if (!z) return fallbackZone;
  if (z.includes('import')) return 'stacking-import';
  if (z.includes('export')) return 'stacking-export';
  if (z.includes('empty')) return 'empty-depot';
  if (z.includes('reefer') || z.includes('cold')) return 'reefer-parking';
  if (z.includes('inspect') || z.includes('custom') || z.includes('exam') || z.includes('hazard')) return 'inspection-bay';
  if (z.includes('weigh')) return 'weighbridge';
  if (z.includes('gate')) return 'gate-lane';
  if (z.includes('truck') || z.includes('trailer') || z.includes('park') || z.includes('general')) return 'truck-parking';
  return fallbackZone;
}

function normalizeSlotStatus(dto: any): ParkingSlotStatus {
  const raw = String(dto?.status ?? dto?.Status ?? '').trim().toLowerCase();
  if (dto?.isMaintenance || raw === 'maintenance' || raw === 'blocked' || raw === 'disabled') {
    return 'maintenance';
  }
  return 'available';
}

function finiteNumber(...values: any[]): number | undefined {
  for (const v of values) {
    if (v !== null && v !== undefined && v !== '') {
      const n = Number(v);
      if (Number.isFinite(n)) return n;
    }
  }
  return undefined;
}

/**
 * Maps a ParkingSpotDto from api/parking-spots to a full ParkingSlot model using strictly API-supplied data.
 */
function mapApiParkingSpotToParkingSlot(dto: any): ParkingSlot {
  const id = String(dto.id ?? dto.Id ?? `spot-${Math.random().toString(36).substring(2, 9)}`);
  const name = String(dto.name ?? dto.Name ?? dto.slotName ?? dto.SlotName ?? dto.code ?? dto.Code ?? '').trim();
  const code = String(dto.code ?? dto.Code ?? name).trim() || name;

  let polygonPoints = extractPolygonPoints(dto);
  const rawLat = finiteNumber(dto.centerLatitude, dto.CenterLatitude, dto.lat, dto.Lat, dto.latitude, dto.Latitude);
  const rawLng = finiteNumber(dto.centerLongitude, dto.CenterLongitude, dto.lng, dto.Lng, dto.longitude, dto.Longitude);
  const lat =
    rawLat !== undefined && (rawLat !== 0 || polygonPoints.length === 0)
      ? rawLat
      : polygonPoints.reduce((acc, p) => acc + p.lat, 0) / (polygonPoints.length || 1);
  const lng =
    rawLng !== undefined && (rawLng !== 0 || polygonPoints.length === 0)
      ? rawLng
      : polygonPoints.reduce((acc, p) => acc + p.lng, 0) / (polygonPoints.length || 1);

  const parts = name.split(/[-\s]+/).filter(Boolean);
  const explicitBlock = dto.block ?? dto.Block ?? dto.blockName ?? dto.BlockName ?? dto.yardBlock ?? dto.YardBlock;
  const fallbackBayAsBlock = dto.bay != null && !/^\d+$/.test(String(dto.bay).trim()) ? String(dto.bay).trim() : '';
  const block = (
    explicitBlock != null && String(explicitBlock).trim()
      ? String(explicitBlock).trim()
      : parts[0] || fallbackBayAsBlock || 'YARD'
  ).toUpperCase();

  const bay = dto.bay !== undefined ? String(dto.bay) : dto.Bay !== undefined ? String(dto.Bay) : parts[1] || '';
  const row = dto.row !== undefined ? String(dto.row) : dto.Row !== undefined ? String(dto.Row) : parts[2] || '';
  const stack =
    dto.stackNumber !== undefined
      ? String(dto.stackNumber)
      : dto.StackNumber !== undefined
        ? String(dto.StackNumber)
        : dto.stack !== undefined
          ? String(dto.stack)
          : parts[3] || '';
  const stackNumber = finiteNumber(dto.stackNumber, dto.StackNumber, dto.stack);
  // Base slots from api/parking-spots carry geometry/metadata only; yard occupancy comes strictly from /yard-events/recent.
  const status = normalizeSlotStatus(dto);

  const defaults = DYNAMIC_BLOCK_META[block];
  const zone = normalizeZoneType(dto.zoneType ?? dto.ZoneType ?? dto.zone ?? dto.Zone, defaults?.zone ?? 'truck-parking');
  const zoneLabel =
    String(dto.zoneLabel ?? dto.ZoneLabel ?? dto.zoneName ?? dto.ZoneName ?? dto.blockLabel ?? dto.BlockLabel ?? dto.description ?? dto.Description ?? '').trim() ||
    defaults?.zoneLabel ||
    `Block ${block}`;
  const cycle =
    String(dto.cycle ?? dto.Cycle ?? dto.operationCycle ?? dto.OperationCycle ?? '').trim() ||
    defaults?.cycle ||
    'General Staging Cycle';

  const isoRaw = dto.isoCode ?? dto.IsoCode ?? dto.containerSize ?? dto.ContainerSize ?? dto.sizeType ?? dto.SizeType ?? dto.size ?? dto.Size;
  const isoStr = isoRaw != null ? String(isoRaw).trim().toUpperCase() : '';
  const isFortyFoot = isoStr.startsWith('40') || isoStr.startsWith('45');
  const lengthMeters = finiteNumber(dto.lengthMeters, dto.LengthMeters, dto.length, dto.Length) ?? (isFortyFoot ? 12.19 : 6.06);
  const widthMeters = finiteNumber(dto.widthMeters, dto.WidthMeters, dto.width, dto.Width) ?? 2.44;

  const explicitAngle = finiteNumber(dto.orientationAngle, dto.OrientationAngle, dto.angle, dto.Angle, dto.rotation, dto.Rotation, dto.heading, dto.Heading);
  const orientationRaw = String(dto.orientation ?? dto.Orientation ?? '').trim().toLowerCase();
  const requestedAngle = explicitAngle ?? (orientationRaw.startsWith('h') ? 0 : 90);

  if (polygonPoints.length < 3) {
    polygonPoints = buildDynamicSlotPolygon(lat, lng, lengthMeters, widthMeters, requestedAngle);
  }

  const centerPos = projectGpsToCanvas(lat, lng);
  const svgPoints = polygonPoints
    .map((p) => {
      const pt = projectGpsToCanvas(p.lat, p.lng);
      return `${pt.x},${pt.y}`;
    })
    .join(' ');

  let orientationAngle = explicitAngle ?? 0;
  if (explicitAngle === undefined) {
    if (polygonPoints.length >= 3) {
      const p1 = polygonPoints[0];
      const p2 = polygonPoints[1];
      const p3 = polygonPoints[2];

      const mPerDegLng = 111320 * Math.max(0.1, Math.cos((lat * Math.PI) / 180));
      const dx12 = (p2.lng - p1.lng) * mPerDegLng;
      const dy12 = -(p2.lat - p1.lat) * 111000;
      const len12 = Math.hypot(dx12, dy12);

      const dx23 = (p3.lng - p2.lng) * mPerDegLng;
      const dy23 = -(p3.lat - p2.lat) * 111000;
      const len23 = Math.hypot(dx23, dy23);

      const dx = len12 >= len23 ? dx12 : dx23;
      const dy = len12 >= len23 ? dy12 : dy23;

      let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
      while (angle < -45) angle += 180;
      while (angle > 135) angle -= 180;
      orientationAngle = Math.round(angle * 10) / 10;
    } else {
      orientationAngle = requestedAngle;
    }
  }

  const rawCargo = String(dto.cargoType ?? dto.CargoType ?? '').trim();
  let cargoType: CargoCategory = 'Dry';
  if (rawCargo === 'Dry' || rawCargo === 'Reefer' || rawCargo === 'Hazardous' || rawCargo === 'Over-Dimensional' || rawCargo === 'Empty') {
    cargoType = rawCargo;
  } else if (zone === 'reefer-parking' || block === 'H') {
    cargoType = 'Reefer';
  } else if (block === 'HS') {
    cargoType = 'Hazardous';
  } else if (zone === 'empty-depot' || block === 'C' || block === 'CX' || block === 'ED') {
    cargoType = 'Empty';
  }

  const rawColor = dto.color ?? dto.Color;
  const strokeColor = String(dto.strokeColor ?? dto.StrokeColor ?? dto.borderColor ?? dto.BorderColor ?? rawColor ?? '').trim() || undefined;
  const fillColor = String(dto.fillColor ?? dto.FillColor ?? dto.backgroundColor ?? dto.BackgroundColor ?? rawColor ?? '').trim() || undefined;

  return {
    id,
    code,
    name,
    block,
    row,
    bay,
    stack,
    stackNumber,
    zone,
    zoneLabel,
    status,
    lat,
    lng,
    xPercent: centerPos.x,
    yPercent: centerPos.y,
    widthPercent: 4.5,
    heightPercent: 3.5,
    polygonPoints,
    svgPoints,
    orientationAngle,
    cycle,
    tierLevel: 0,
    maxTiers: finiteNumber(dto.maxTier, dto.MaxTier, dto.maxTiers, dto.MaxTiers) ?? 3,
    cargoType,
    isoCode: isoStr || undefined,
    shippingLine: String(dto.shippingLine ?? dto.ShippingLine ?? '').trim() || undefined,
    strokeColor,
    fillColor,
    lengthMeters,
    widthMeters,
    containerNumber: undefined,
  };
}

@Injectable({
  providedIn: 'root',
})
export class YardMapService {
  private readonly http = inject(HttpClient);
  private readonly apiUrlService = inject(ApiUrlService);
  private readonly auth = inject(AuthService, { optional: true });
  private readonly ngZone = inject(NgZone);
  private readonly destroyRef = inject(DestroyRef);

  // Yard Summary KPI Cards State (purely from API, no dummy data)
  public readonly yardSummary = signal<YardSummaryCardData | null>(null);
  public readonly yardSummaryLoading = signal<boolean>(false);
  public readonly parkingSpotsLoading = signal<boolean>(false);

  // Filter signals
  public readonly selectedZoneFilter = signal<string>('all');
  public readonly selectedStatusFilter = signal<string>('all');
  public readonly searchQuery = signal<string>('');
  public readonly simulationActive = signal<boolean>(true);
  public readonly selectedSlot = signal<ParkingSlot | null>(null);

  // Map mode: 'satellite' | 'hybrid' | 'blueprint' | 'vector'
  public readonly mapDisplayMode = signal<'satellite' | 'hybrid' | 'blueprint' | 'vector'>('hybrid');

  // Master Parking & Yard Slots populated strictly from api/parking-spots
  private readonly _slots = signal<ParkingSlot[]>([]);
  private readonly taskApi = inject(TaskApi);
  private readonly inventoryApi = inject(InventoryApiService);
  /** Real size of each placed container (inventory API, i.e. what the gate recorded), by container number. */
  private readonly sizes = signal<Map<string, 20 | 40>>(new Map());

  /**
   * Sizes of the containers in the yard, loaded ONCE per session: GET /inventory/containers for In Yard + Overstay
   * (pages of 200, about 11 calls for 2,100 containers) instead of one search per placed container, which re-asked
   * every container it could not find each time a yard screen opened. A container placed after this load is drawn
   * from the size its task / yard event sends (or as a 20 ft) until the next sign-in.
   */
  private sizesAsked = false;
  private loadSizes(containerNos: string[]): void {
    const known = this.sizes();
    if (this.sizesAsked || !containerNos.some((n) => n && !known.has(n))) return;
    this.sizesAsked = true;
    this.inventoryApi.allContainers({ yardStatus: ['In Yard', 'Overstay'] }).pipe(
      last(), // allContainers sends page 1 first, then the whole list
      catchError(() => of([] as any[])),
    ).subscribe((rows) => {
      const next = new Map(this.sizes());
      for (const r of rows) {
        const no = String(r?.containerNo ?? '').trim().toUpperCase();
        const ft = footOf(r?.sizeType);
        if (no && ft) next.set(no, ft);
      }
      this.sizes.set(next);
    });
  }
  /** Containers and their locations (GET /tasks/drop-locations). */
  public readonly drops = signal<DropLocation[]>([]);
  /**
   * Containers put down by COMPLETED tasks (GET /tasks?status=COMPLETED): each container at the destination of its
   * latest completed task. drop-locations lists only open drop tasks, so without these a finished move vanished from the map.
   */
  public readonly completedDrops = signal<DropLocation[]>([]);
  /**
   * Containers the stacker put down (GET /yard-events/recent?Count=2500): the backend already sends only DROP events
   * with a known container and location, so nothing is filtered here; each container sits at its latest drop.
   */
  public readonly eventDrops = signal<DropLocation[]>([]);

  /**
   * Containers currently in the yard for map placement: strictly from GET /yard-events/recent?Count=2500.
   * Each container sits once at its latest DROP event.
   */
  private readonly inYard = computed<DropLocation[]>(() => {
    const byNo = new Map<string, DropLocation>();
    for (const d of this.eventDrops()) {
      const key = d.containerNo.trim().toUpperCase();
      if (!key || key === 'UNKNOWN') continue;
      const seen = byNo.get(key);
      if (!seen || (d.createdAt || 0) > (seen.createdAt || 0)) byNo.set(key, d);
    }
    return [...byNo.values()];
  });

  // Live Equipment Tracking (Empty by default until real hardware connects)
  public readonly equipment = signal<YardEquipmentItem[]>([]);

  // Moving Vehicles State (Empty when no live trucks are moving in yard)
  public readonly movingVehicles = signal<MovingVehicle[]>([]);

  // Read-only accessors
  /**
   * The yard slots with containers placed on them, in stacking order (40 ft ones on both odd slots).
   * Planning view: what is IN the yard (completed tasks) plus what open drop tasks have reserved, so Create Task and
   * Rules never offer a slot that is already promised.
   */
  public readonly slots = computed<ParkingSlot[]>(() => {
    // One place per container. drop-locations also lists COMPLETED drops, which completedDrops already holds: adding both
    // stacked every finished container twice (a ghost copy higher up made free tiers look taken). A container with an
    // open drop is on its way somewhere else, so its reservation replaces where it was.
    const open = this.drops().filter((d) => !/complet|cancel|fail/i.test(d.status));
    const moving = new Set(open.map((d) => d.containerNo.trim().toUpperCase()));
    return this.place([...this.inYard().filter((d) => !moving.has(d.containerNo.trim().toUpperCase())), ...open]);
  });

  /**
   * Map view: only containers reported by GET /yard-events/recent?Count=2500.
   * Used by the Yard Map, the dashboard yard overview and the Location Master.
   */
  public readonly placedSlots = computed<ParkingSlot[]>(() => this.place(this.inYard()));

  private place(drops: DropLocation[]): ParkingSlot[] {
    const base = this._slots();
    const byName = new Map<string, import('./yard-map.models').SlotTier[]>();
    // Stack in the order containers were put down: each lands on top of what is already under it. A 40 ft container
    // rests on the higher of its two 20 ft slots and covers both. (The API sends tierNo 1 for every drop, so its
    // tier cannot be trusted: three containers at F-1-A would all sit on tier 1.)
    const placements = drops
      .filter((d) => d.containerNo && !/cancel|fail/i.test(d.status))
      // Size: the container's own (inventory / gate), else what drop-locations says, else the slot number decides.
      .map((d) => ({ d, at: dropSlots(d.location, this.sizes().get(d.containerNo.trim().toUpperCase()) ?? footOf(d.containerSize)) }))
      .filter((p): p is { d: DropLocation; at: NonNullable<ReturnType<typeof dropSlots>> } => !!p.at)
      // Containers already in the yard first, in the order they were put down; drops still to happen go on top of them
      // (an old open task must not slide under containers that have since been placed).
      .sort((a, b) => Number(!/complet/i.test(a.d.status)) - Number(!/complet/i.test(b.d.status)) || (a.d.createdAt || 0) - (b.d.createdAt || 0));
    type Entry = import('./yard-map.models').SlotTier;
    // Who holds each (20 ft slot, tier): one container only. A 40 ft container holds the same tier on both its slots.
    const holder = new Map<string, { entry: Entry; keys: string[]; inYard: boolean }>();
    const cell = (k: string, tier: number) => `${k}|${tier}`;
    const heightOf = (k: string) => {
      let h = -1;
      for (const [c, v] of holder) if (c.startsWith(`${k}|`)) h = Math.max(h, v.entry.tier);
      return h;
    };
    for (const { d, at } of placements) {
      const keys = at.names.map((n) => slotKey(n).toLowerCase());
      const inYard = /complet/i.test(d.status);
      // The tier given in the destination (A-1-A-2) wins; without one the container goes on the lowest free level:
      // G (ground) when the slot is empty, else the first free tier above the highest container.
      const tier = at.tier ?? Math.max(-1, ...keys.map(heightOf)) + 1;
      const entry: Entry = { tier, containerNo: d.containerNo, size: at.size, taskId: d.taskId, cycle: d.cycle, status: d.status, location: at.block };
      // A newer in-yard container on a place another in-yard container held means that one has moved on (its later
      // event is not in the recent list): drop the stale one from every slot it covered, so a 40 ft block never
      // shows two containers on one tier. An open drop task never evicts a container that is really there.
      for (const k of keys) {
        const prev = holder.get(cell(k, tier));
        if (!prev) continue;
        if (!inYard && prev.inYard) continue;
        for (const pk of prev.keys) if (holder.get(cell(pk, prev.entry.tier)) === prev) holder.delete(cell(pk, prev.entry.tier));
      }
      const held = { entry, keys, inYard };
      for (const k of keys) holder.set(cell(k, tier), held);
    }
    for (const [c, { entry }] of holder) {
      const k = c.slice(0, c.lastIndexOf('|'));
      byName.set(k, [...(byName.get(k) ?? []), entry]);
    }
    if (!byName.size) return base;
    return base.map((s) => {
      const tiers = byName.get(slotKey(s.name).toLowerCase());
      if (!tiers) return s;
      tiers.sort((a, b) => a.tier - b.tier);
      const top = tiers[tiers.length - 1];
      return { ...s, tiers, status: 'occupied', containerNumber: top.containerNo, tierLevel: top.tier, isoCode: tiers.some((x) => x.size === 40) ? '40FT' : '20FT', cycle: top.cycle || s.cycle };
    });
  }

  // Zone Summaries
  public readonly zoneSummaries = computed<YardZoneSummary[]>(() => {
    const all = this.placedSlots();
    const zones: {
      id: YardZoneType;
      name: string;
      shortCode: string;
      badgeColor: string;
      bgRgba: string;
      borderColor: string;
    }[] = [
        {
          id: 'truck-parking',
          name: 'Block D & F (Parking & Staging)',
          shortCode: 'TRK',
          badgeColor: 'text-sky-700 dark:text-sky-300 bg-sky-100 dark:bg-sky-950/70',
          bgRgba: 'rgba(14, 165, 233, 0.12)',
          borderColor: 'border-sky-500/50',
        },
        {
          id: 'stacking-import',
          name: 'Block A (Import Stacking)',
          shortCode: 'IMP',
          badgeColor: 'text-blue-700 dark:text-blue-300 bg-blue-100 dark:bg-blue-950/70',
          bgRgba: 'rgba(59, 130, 246, 0.12)',
          borderColor: 'border-blue-500/50',
        },
        {
          id: 'stacking-export',
          name: 'Block B (Export Stacking)',
          shortCode: 'EXP',
          badgeColor: 'text-emerald-700 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-950/70',
          bgRgba: 'rgba(16, 185, 129, 0.12)',
          borderColor: 'border-emerald-500/50',
        },
        {
          id: 'empty-depot',
          name: 'Block C (Empty Depot)',
          shortCode: 'EMP',
          badgeColor: 'text-indigo-700 dark:text-indigo-300 bg-indigo-100 dark:bg-indigo-950/70',
          bgRgba: 'rgba(99, 102, 241, 0.12)',
          borderColor: 'border-indigo-500/50',
        },
        {
          id: 'reefer-parking',
          name: 'Block H (Reefer / Transit)',
          shortCode: 'RFR',
          badgeColor: 'text-cyan-700 dark:text-cyan-300 bg-cyan-100 dark:bg-cyan-950/70',
          bgRgba: 'rgba(6, 182, 212, 0.14)',
          borderColor: 'border-cyan-500/50',
        },
        {
          id: 'inspection-bay',
          name: 'Block I (Customs Shed)',
          shortCode: 'INSP',
          badgeColor: 'text-amber-700 dark:text-amber-300 bg-amber-100 dark:bg-amber-950/70',
          bgRgba: 'rgba(245, 158, 11, 0.12)',
          borderColor: 'border-amber-500/50',
        },
      ];

    return zones.map((z) => {
      const zoneSlots = all.filter((s) => s.zone === z.id);
      const total = zoneSlots.length;
      const occupied = zoneSlots.filter((s) => s.status === 'occupied' || s.status === 'incoming').length;
      const utilization = total > 0 ? Math.round((occupied / total) * 100) : 0;
      return {
        id: z.id,
        name: z.name,
        shortCode: z.shortCode,
        badgeColor: z.badgeColor,
        bgRgba: z.bgRgba,
        borderColor: z.borderColor,
        totalSlots: total,
        occupiedSlots: occupied,
        utilization,
      };
    });
  });

  // Telemetry KPIs
  public readonly telemetry = computed<YardMapTelemetry>(() => {
    const all = this.placedSlots();
    const occupiedSlots = all.filter((s) => s.status === 'occupied' || s.status === 'incoming').length;
    const totalSlots = all.length;
    const reeferOccupied = all.filter(
      (s) => s.cargoType === 'Reefer' || (s.zone === 'reefer-parking' && s.status === 'occupied'),
    ).length;

    return {
      totalParkingBays: totalSlots,
      occupiedParkingBays: occupiedSlots,
      parkingUtilization: totalSlots > 0 ? Math.round((occupiedSlots / totalSlots) * 100) : 0,
      totalContainerSlots: totalSlots,
      occupiedContainerSlots: occupiedSlots,
      teuCapacity: 1200,
      currentTeu: occupiedSlots * 2,
      liveTrucksInYard: all.filter((s) => !!s.truckNumber).length + this.movingVehicles().length,
      avgTurnaroundMinutes: 0,
      activeEquipment: this.equipment().filter((e) => e.status === 'active').length,
      reeferActiveCount: reeferOccupied,
      gateLanesActive: 0,
    };
  });

  // Filtered Slots
  public readonly filteredSlots = computed<ParkingSlot[]>(() => {
    let result = this.placedSlots();
    const zone = this.selectedZoneFilter();
    const status = this.selectedStatusFilter();
    const q = this.searchQuery().trim().toLowerCase();

    if (zone !== 'all') {
      result = result.filter((s) => s.zone === zone);
    }

    if (status !== 'all') {
      result = result.filter((s) => s.status === status);
    }

    if (q) {
      result = result.filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          s.code.toLowerCase().includes(q) ||
          (s.truckNumber && s.truckNumber.toLowerCase().includes(q)) ||
          (s.containerNumber && s.containerNumber.toLowerCase().includes(q)) ||
          (s.driverName && s.driverName.toLowerCase().includes(q)) ||
          (s.shippingLine && s.shippingLine.toLowerCase().includes(q)) ||
          (s.assignedTask && s.assignedTask.toLowerCase().includes(q)),
      );
    }

    return result;
  });

  private animationInterval: any = null;

  constructor() {
    this.startSimulationLoop();
    this.loadParkingSpots().subscribe();
    this.destroyRef.onDestroy(() => {
      if (this.animationInterval) {
        clearInterval(this.animationInterval);
        this.animationInterval = null;
      }
    });
    // No loadDrops() here: the screens that show containers in slots (yard map, create task, location master, rules,
    // tier view) load them, so the Dashboard skips GET /tasks/drop-locations and GET /tasks?status=COMPLETED.
  }

  /** Reloads open task reservations (for task planning) and live yard-event container drops. */
  public loadDrops(): void {
    this.completedDrops.set([]);
    this.taskApi.dropLocations().subscribe({ next: (r) => { this.drops.set(r); this.loadSizes(r.map((d) => d.containerNo)); }, error: (e) => console.error('Failed to load drop locations:', e) });
    this.loadEventDrops();
  }

  private eventsSub?: Subscription;
  /** When GET /yard-events/recent was last asked (live refresh throttle). */
  private eventsLoadedAt = 0;
  private readonly liveRefresh = inject(LiveRefreshService);

  /**
   * Live data for a yard screen: reloads the placed containers and the summary whenever data may have changed (a save,
   * a task event, every 30 s while visible), until the screen is destroyed. Call in the screen's constructor.
   */
  public watchLive(destroyRef: DestroyRef = inject(DestroyRef)): void {
    this.liveRefresh.watch(destroyRef).subscribe((tick) => {
      // GET /yard-events/recent is a heavy call on the server: the 30 s timer asks again at most every 2 minutes;
      // a save, a task event or coming back to the tab reloads at once.
      if (tick.timer && Date.now() - this.eventsLoadedAt < YARD_TIMER_REFRESH_MS) return;
      this.loadEventDrops();
      this.loadYardSummary(true).subscribe({ error: () => undefined });
    });
  }

  /** Reads the latest stacker events and keeps each container's latest DROP event that has a placeable slot (and tier). */
  public loadEventDrops(force = false): void {
    // A slow answer is not stacked up: while one load is running, another request waits for it (live refresh, other
    // screens). `force` (site / client switch) drops the running one: its answer is for the old site.
    if (force) this.eventsSub?.unsubscribe();
    else if (this.eventsSub && !this.eventsSub.closed) return;
    this.eventsLoadedAt = Date.now();
    this.eventsSub = this.taskApi.recentYardEvents(RECENT_YARD_EVENTS).subscribe({
      next: (items) => {
        const time = (at: string) => { const t = Date.parse(at); return Number.isNaN(t) ? 0 : t; };
        const latest = new Map<string, ReturnType<typeof mapYardEvent>>();
        // No event / container / location filter: the backend does that. One place per container (its newest drop).
        for (const e of items.map(mapYardEvent)) {
          const no = e.container.replace(/\s+/g, '').toUpperCase();
          if (!no || no === 'UNKNOWN') continue;
          const seen = latest.get(no);
          if (!seen || time(e.at) > time(seen.at)) latest.set(no, e);
        }
        const drops: DropLocation[] = [];
        for (const [no, e] of latest) {
          const spot = e.spot.trim().toUpperCase();
          // The event's tier goes on the slot (G = ground) unless the spot name already carries one.
          const tier = e.tier.trim().toUpperCase();
          const location = spot.split('-').length === 3 && /^(G|\d+)$/.test(tier) ? `${spot}-${tier}` : spot;
          if (!dropSlots(location, footOf(e.size))) continue; // a location that is not a slot cannot be drawn
          drops.push({
            taskId: '', containerNo: no, cycle: '', location, taskType: 'YARD_EVENT', status: 'Completed', priority: '',
            source: 'Yard event', equipmentId: e.device, operatorName: '', due: 0, createdAt: time(e.at), containerSize: e.size,
          });
        }
        // Unchanged since the last load (most live refreshes): keep the same list, so the map is not redrawn.
        const same = (a: DropLocation[], b: DropLocation[]) =>
          a.length === b.length && a.every((d, i) => d.containerNo === b[i].containerNo && d.location === b[i].location && d.createdAt === b[i].createdAt && d.containerSize === b[i].containerSize);
        if (!same(drops, this.eventDrops())) this.eventDrops.set(drops);
        // The yard event already says the size (20 / 40): look up only the containers it does not.
        this.loadSizes(drops.filter((d) => !footOf(d.containerSize)).map((d) => d.containerNo));
      },
      error: (e) => console.error('Failed to load yard events:', e),
    });
  }

  public startSimulationLoop(): void {
    if (this.animationInterval) {
      clearInterval(this.animationInterval);
    }

    this.ngZone.runOutsideAngular(() => {
      this.animationInterval = setInterval(() => {
        if (!this.simulationActive()) return;
        if (typeof document !== 'undefined' && document.hidden) return;
        const hasVehicles = this.movingVehicles().length > 0;
        const hasEquipment = this.equipment().length > 0;
        if (!hasVehicles && !hasEquipment) return;

        this.ngZone.run(() => {
          if (hasVehicles) {
            // Increment vehicle movement progress
            this.movingVehicles.update((list) =>
              list.map((mv) => {
                let nextProgress = mv.progressPercent + 2;
                if (nextProgress > 100) {
                  nextProgress = 0;
                }
                return { ...mv, progressPercent: nextProgress };
              }),
            );
          }

          if (hasEquipment) {
            // Subtle reach stacker drift for lively animation
            this.equipment.update((eqs) =>
              eqs.map((e, idx) => {
                if (idx === 0) {
                  const shift = Math.sin(Date.now() / 3500) * 1.5;
                  return { ...e, xPercent: 52 + shift };
                }
                return e;
              }),
            );
          }
        });
      }, 400);
    });
  }

  public toggleSimulation(): void {
    this.simulationActive.update((val) => !val);
  }

  public selectSlot(slot: ParkingSlot | null): void {
    this.selectedSlot.set(slot);
  }

  public updateSlotStatus(slotId: string, newStatus: ParkingSlotStatus): void {
    this._slots.update((slots) =>
      slots.map((s) => {
        if (s.id === slotId) {
          return {
            ...s,
            status: newStatus,
            truckNumber: newStatus === 'available' ? undefined : s.truckNumber,
            driverName: newStatus === 'available' ? undefined : s.driverName,
          };
        }
        return s;
      }),
    );

    const current = this.selectedSlot();
    if (current && current.id === slotId) {
      this.selectedSlot.set(this.placedSlots().find((s) => s.id === slotId) || null);
    }
  }

  /**
   * Fetches actual Yard Summary KPI Card metrics from the API endpoint:
   * e.g. https://api.smartyard.prosperinfotech.com/yardops/api/yard/summary
   */
  public loadYardSummary(quiet = false): Observable<YardSummaryCardData | null> {
    if (!quiet) this.yardSummaryLoading.set(true);
    const baseUrl = this.apiUrlService.yardOpsApiUrl;
    const endpoint = baseUrl.endsWith('/yard/summary') ? baseUrl : `${baseUrl}/yard/summary`;

    return this.http.get<any>(endpoint).pipe(
      tap((res) => {
        const payload =
          res && typeof res === 'object' && 'data' in res && res.data
            ? res.data
            : res && typeof res === 'object' && 'result' in res && res.result
              ? res.result
              : res;

        if (payload && typeof payload === 'object') {
          this.yardSummary.set({
            totalBlocks: Number(payload.totalBlocks ?? payload.TotalBlocks ?? 0),
            totalSlots: Number(payload.totalSlots ?? payload.TotalSlots ?? 0),
            occupied: Number(payload.occupied ?? payload.Occupied ?? 0),
            available: Number(payload.available ?? payload.Available ?? 0),
            occupiedPercentage: Number(payload.occupiedPercentage ?? payload.OccupiedPercentage ?? 0),
            availablePercentage: Number(payload.availablePercentage ?? payload.AvailablePercentage ?? 0),
            blocks: Array.isArray(payload.blocks)
              ? payload.blocks
              : Array.isArray(payload.Blocks)
                ? payload.Blocks
                : [],
          });
        }
      }),
      catchError((err) => {
        // Fallback: If /yard/summary returned 404, try baseUrl directly
        if (err?.status === 404 && !baseUrl.endsWith('/yard/summary')) {
          return this.http.get<any>(baseUrl).pipe(
            tap((res) => {
              const payload =
                res && typeof res === 'object' && 'data' in res && res.data
                  ? res.data
                  : res && typeof res === 'object' && 'result' in res && res.result
                    ? res.result
                    : res;

              if (payload && typeof payload === 'object') {
                this.yardSummary.set({
                  totalBlocks: Number(payload.totalBlocks ?? payload.TotalBlocks ?? 0),
                  totalSlots: Number(payload.totalSlots ?? payload.TotalSlots ?? 0),
                  occupied: Number(payload.occupied ?? payload.Occupied ?? 0),
                  available: Number(payload.available ?? payload.Available ?? 0),
                  occupiedPercentage: Number(payload.occupiedPercentage ?? payload.OccupiedPercentage ?? 0),
                  availablePercentage: Number(payload.availablePercentage ?? payload.AvailablePercentage ?? 0),
                  blocks: Array.isArray(payload.blocks)
                    ? payload.blocks
                    : Array.isArray(payload.Blocks)
                      ? payload.Blocks
                      : [],
                });
              }
            }),
            catchError((fallbackErr) => {
              console.error('Failed to fetch yard summary from API:', fallbackErr);
              return of(null);
            }),
          );
        }
        console.error('Failed to fetch yard summary from API:', err);
        return of(null);
      }),
      finalize(() => this.yardSummaryLoading.set(false)),
    );
  }

  /**
   * Fetches actual yard parking slots from the yardmap API:
   * GET api/parking-spots
   * e.g. https://api.smartyard.prosperinfotech.com/yardops/api/parking-spots
   */
  public loadParkingSpots(): Observable<ParkingSlot[]> {
    this.parkingSpotsLoading.set(true);
    const base = this.apiUrlService.yardOpsApiUrl.replace(/\/+$/, '');
    const endpoint = base.endsWith('/api') ? `${base}/parking-spots` : `${base}/api/parking-spots`;

    return this.http.get<any>(endpoint).pipe(
      map((res) => {
        const rawList: any[] = Array.isArray(res)
          ? res
          : Array.isArray(res?.data)
            ? res.data
            : Array.isArray(res?.result)
              ? res.result
              : Array.isArray(res?.items)
                ? res.items
                : [];

        return rawList.map((item: any) => mapApiParkingSpotToParkingSlot(item));
      }),
      tap((slots) => {
        this._slots.set(slots);
        const current = this.selectedSlot();
        if (current) {
          const updated = this.placedSlots().find((s) => s.id === current.id || (s.name && s.name === current.name)) ?? null;
          this.selectedSlot.set(updated);
        }
      }),
      catchError((err) => {
        console.error('Failed to load parking spots from yardmap api/parking-spots:', err);
        return of(this._slots());
      }),
      finalize(() => this.parkingSpotsLoading.set(false)),
    );
  }

  /** Gate In / Gate Out areas: the surveyed ones until the API answers (and if it fails or returns none). */
  public readonly gates = signal<YardGate[]>(DEFAULT_GATES);
  private gates$?: Observable<YardGate[]>;

  /** GET api/yard/geofences: only the GATE_IN / GATE_OUT areas. Called once and shared by every map. */
  public loadGates(): Observable<YardGate[]> {
    const base = this.apiUrlService.yardOpsApiUrl.replace(/\/+$/, '');
    const endpoint = base.endsWith('/api') ? `${base}/yard/geofences` : `${base}/api/yard/geofences`;
    return (this.gates$ ??= this.http.get<any>(endpoint).pipe(
      map((res) => (Array.isArray(res) ? res : Array.isArray(res?.data) ? res.data : []) as any[]),
      map((list) =>
        list
          .filter((g) => g?.locationType === 'GATE_IN' || g?.locationType === 'GATE_OUT')
          .map((g) => ({
            name: g.name || (g.locationType === 'GATE_IN' ? 'Gate In' : 'Gate Out'),
            type: g.locationType,
            points: (g.coordinates ?? []).filter((p: any) => Number.isFinite(p?.lat) && Number.isFinite(p?.lng)),
            center: g.centerPoint ?? { lat: g.centerLatitude, lng: g.centerLongitude },
          }))
          .filter((g) => Number.isFinite(g.center?.lat) && Number.isFinite(g.center?.lng)),
      ),
      catchError((err) => {
        console.error('Failed to load gates from api/yard/geofences:', err);
        return of([] as YardGate[]);
      }),
      map((g) => (g.length ? g : DEFAULT_GATES)),
      tap((g) => this.gates.set(g)),
      shareReplay(1),
    ));
  }
}
