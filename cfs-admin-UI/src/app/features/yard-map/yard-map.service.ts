import { Injectable, computed, signal, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, catchError, finalize, map, of, shareReplay, tap } from 'rxjs';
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
import { CFS_GPS_SLOTS, CFS_GEO_BOUNDS, CfsGpsSlot, GpsCoordinate, RAW_CFS_GEOFENCES } from './yard-map-data';
import { AuthService } from 'core/auth/auth.service';
import { DropLocation, TaskApi } from '../tasks/task-api';
import { forkJoin } from 'rxjs';
import { InventoryApiService, rowsOf } from 'shared/services/inventory-api.service';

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
    occupied: { label: 'OCCUPIED', color: '#ef4444' },
    partial: { label: 'PARTIALLY USED', color: '#f59e0b' },
    reserved: { label: 'RESERVED', color: '#7c3aed' },
    maintenance: { label: 'UNDER MAINTENANCE', color: '#64748b' },
    available: { label: 'AVAILABLE', color: '#10b981' },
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
function hull(points: GpsPoint[]): GpsPoint[] {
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
    const tiers = [...(a.tiers ?? []), ...(b.tiers ?? []).filter((t) => !(a.tiers ?? []).some((x) => x.containerNo === t.containerNo && x.tier === t.tier))].sort((x, y) => x.tier - y.tier);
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

// Canonical survey coordinates for ground strips & special horizontal pads
const CANONICAL_HORIZONTAL_PADS: Record<string, { coords: number[][]; angle?: number }> = {
  // EX-3 pad (Image 3: 2 horizontal containers on concrete ground strip)
  'ex-3-a': {
    coords: [
      [18.902427906631754, 73.04628149455395],
      [18.90240633735457, 73.04628417676297],
      [18.9024101436978, 73.04633379762974],
      [18.902431959118264, 73.04633181837121],
    ],
    angle: -4.6,
  },
  'ex-3-b': {
    coords: [
      [18.902431528460333, 73.04633311760374],
      [18.902411227964667, 73.04633445870824],
      [18.90241376552676, 73.04637603294798],
      [18.902434521501444, 73.04637506604195],
    ],
    angle: -3.7,
  },
  // EX-1 pad (Image 5: 2 horizontal containers on concrete ground strip)
  'ex-1-a': {
    coords: [
      [18.90310441925212, 73.04621837321604],
      [18.90309943167887, 73.04615996579976],
      [18.90307396863015, 73.04616338793123],
      [18.903079015731617, 73.04622032524921],
    ],
    angle: -5.2,
  },
  'ex-1-b': {
    coords: [
      [18.90307878998288, 73.04622248595562],
      [18.903104165500842, 73.04621980374661],
      [18.90310924060397, 73.04627881234494],
      [18.903083865086774, 73.04628149455395],
    ],
    angle: -5.2,
  },
  // E-31 pad (Image 4: horizontal containers between Block E rows)
  'e-31-a': {
    coords: [
      [18.902682135599477, 73.04623441514798],
      [18.90268721071541, 73.04628805932828],
      [18.902660566355042, 73.04629074153729],
      [18.902655363221797, 73.04623771438541],
    ],
    angle: -9.5,
  },
  'e-31-b': {
    coords: [
      [18.90268721071541, 73.04628940043278],
      [18.902694823389016, 73.04633768019505],
      [18.90266691025076, 73.04634036240407],
      [18.902660364345646, 73.04629057645798],
    ],
    angle: -9.5,
  },
};

function isHorizontalSlotName(name: string, block: string, bay: string): boolean {
  const n = (name || '').toUpperCase();
  if (n.startsWith('EX') || n.startsWith('BX') || n.startsWith('CX')) return true;
  if (n.startsWith('E-31') || n.startsWith('E-33') || n.startsWith('E-35') || n.startsWith('E-45') || n.startsWith('E-47')) return true;
  if (block === 'G' && ['37', '39', '45', '47', '49', '51'].includes(bay)) return true;
  if (block === 'H') return true;
  if (block === 'F' || block === '14') return true;
  if (block === 'B' && ['15', '17'].includes(bay)) return true;
  if (block === 'I' && bay === '55') return true;
  return false;
}

// Build quick lookup map for pre-surveyed coordinates from Geofences dataset & GPS slots
const geofenceLookup = new Map<string, { coords: number[][]; angle?: number }>();
if (typeof RAW_CFS_GEOFENCES !== 'undefined' && Array.isArray(RAW_CFS_GEOFENCES)) {
  for (const gf of RAW_CFS_GEOFENCES) {
    if (gf && gf.name) {
      const clean = gf.name.trim().toLowerCase();
      geofenceLookup.set(clean, gf);
      const withoutSuffix = clean.replace(/-\d+$/, '');
      if (!geofenceLookup.has(withoutSuffix)) {
        geofenceLookup.set(withoutSuffix, gf);
      }
    }
  }
}

if (typeof CFS_GPS_SLOTS !== 'undefined' && Array.isArray(CFS_GPS_SLOTS)) {
  for (const s of CFS_GPS_SLOTS) {
    if (s && s.code && s.polygon && s.polygon.length >= 4) {
      const coords = s.polygon.map((p: any) => [p.lat, p.lng]);
      const clean = s.code.trim().toLowerCase();
      const entry = { coords, angle: s.orientationAngle };
      geofenceLookup.set(clean, entry);
      const withoutSuffix = clean.replace(/-\d+$/, '');
      if (!geofenceLookup.has(withoutSuffix)) {
        geofenceLookup.set(withoutSuffix, entry);
      }
    }
  }
}

// Canonical horizontal pads take precedence
for (const [key, val] of Object.entries(CANONICAL_HORIZONTAL_PADS)) {
  geofenceLookup.set(key, val);
  geofenceLookup.set(`${key}-1`, val);
}
geofenceLookup.set('ex-2-a', CANONICAL_HORIZONTAL_PADS['ex-3-a']);
geofenceLookup.set('ex-2-a-1', CANONICAL_HORIZONTAL_PADS['ex-3-a']);

/**
 * Maps a ParkingSpotDto from api/parking-spots to a full ParkingSlot model
 */
function mapApiParkingSpotToParkingSlot(dto: any): ParkingSlot {
  const id = String(dto.id || dto.Id || `spot-${Math.random().toString(36).substring(2, 9)}`);
  const name = String(dto.name || dto.Name || '').trim();
  const code = name;
  const lat = Number(dto.centerLatitude ?? dto.CenterLatitude ?? 0);
  const lng = Number(dto.centerLongitude ?? dto.CenterLongitude ?? 0);

  // Extract block from name (e.g. "A-1-A" -> "A", "ED-1" -> "ED", "B-25-F" -> "B")
  const parts = name.split(/[-\s]+/);
  let block = (parts[0] || 'A').toUpperCase();
  if (name.startsWith('ED')) block = 'ED';
  else if (name.startsWith('HS')) block = 'HS';
  else if (name.startsWith('14')) block = '14';
  else if (name.startsWith('BX')) block = 'BX';
  else if (name.startsWith('CX')) block = 'CX';
  else if (name.startsWith('EX')) block = 'EX';
  else if (name.startsWith('E9')) block = 'E';

  const bay = dto.bay !== undefined ? String(dto.bay) : dto.Bay !== undefined ? String(dto.Bay) : parts[1] || '';
  const row = dto.row !== undefined ? String(dto.row) : dto.Row !== undefined ? String(dto.Row) : parts[2] || '';
  const stack = dto.stackNumber !== undefined ? String(dto.stackNumber) : dto.StackNumber !== undefined ? String(dto.StackNumber) : dto.stack !== undefined ? String(dto.stack) : '';
  const stackNumber = dto.stackNumber != null ? Number(dto.stackNumber) : dto.StackNumber != null ? Number(dto.StackNumber) : undefined;
  const activeContainers = Number(dto.activeContainers ?? dto.ActiveContainers ?? 0);
  const status: ParkingSlotStatus = activeContainers > 0 ? 'occupied' : 'available';

  let zone: YardZoneType = 'truck-parking';
  let zoneLabel = `Block ${block} (General Yard)`;
  let cycle = 'General Staging Cycle';

  if (block === 'A') {
    zone = 'stacking-import';
    zoneLabel = 'Block A (Import Stacking)';
    cycle = 'Import Clearance Cycle';
  } else if (block === 'B' || block === 'BX') {
    zone = 'stacking-export';
    zoneLabel = block === 'BX' ? 'Block BX (Export Extension)' : 'Block B (Export Staging)';
    cycle = 'Export Buffer Cycle';
  } else if (block === 'C' || block === 'CX' || block === 'ED') {
    zone = 'empty-depot';
    zoneLabel = block === 'ED' ? 'Empty Depot (ED-1)' : 'Block C (Empty Depot)';
    cycle = 'Empty Storage Cycle';
  } else if (block === 'D') {
    zone = 'truck-parking';
    zoneLabel = 'Block D (General Yard)';
    cycle = 'General Staging Cycle';
  } else if (block === 'E' || block === 'EX' || block === 'E9') {
    zone = 'stacking-export';
    zoneLabel = block === 'EX' ? 'Block EX (Export Staging Extension)' : 'Block E (Export Staging)';
    cycle = 'Export Buffer Cycle';
  } else if (block === 'F' || block === '14') {
    zone = 'truck-parking';
    zoneLabel = block === '14' ? 'Bay 14 Marshalling' : 'Block F (Trailer Parking)';
    cycle = 'Trailer Marshalling Cycle';
  } else if (block === 'G') {
    zone = 'truck-parking';
    zoneLabel = 'Block G (Heavy Ground Storage)';
    cycle = 'General Staging Cycle';
  } else if (block === 'H') {
    zone = 'reefer-parking';
    zoneLabel = 'Block H (Reefer Grid)';
    cycle = 'Reefer Cold Chain Cycle';
  } else if (block === 'I' || block === 'HS') {
    zone = 'inspection-bay';
    zoneLabel = block === 'HS' ? 'Hazardous Grid (HS)' : 'Block I (Customs Shed)';
    cycle = block === 'HS' ? 'Hazardous Cargo Cycle' : 'Customs Examination Cycle';
  }

  // Check if an exact surveyed geofence polygon exists for this slot name
  let polygonPoints: GpsPoint[] = [];
  const cleanLower = name.toLowerCase();
  const matchedGf = geofenceLookup.get(cleanLower) || geofenceLookup.get(cleanLower.replace(/-\d+$/, ''));

  if (matchedGf && matchedGf.coords && matchedGf.coords.length >= 4) {
    polygonPoints = [
      { lat: matchedGf.coords[0][0], lng: matchedGf.coords[0][1] },
      { lat: matchedGf.coords[1][0], lng: matchedGf.coords[1][1] },
      { lat: matchedGf.coords[2][0], lng: matchedGf.coords[2][1] },
      { lat: matchedGf.coords[3][0], lng: matchedGf.coords[3][1] },
    ];
  } else {
    // Generate container boundary polygon around center coordinate
    const isHoriz = isHorizontalSlotName(name, block, bay);
    if (isHoriz) {
      // Horizontal 20ft container: length along longitude ~6.05m (halfLng ~0.000027), width along latitude ~2.44m (halfLat ~0.000012)
      const halfLat = 0.000012;
      const halfLng = 0.000027;
      polygonPoints = [
        { lat: lat + halfLat, lng: lng - halfLng },
        { lat: lat + halfLat, lng: lng + halfLng },
        { lat: lat - halfLat, lng: lng + halfLng },
        { lat: lat - halfLat, lng: lng - halfLng },
      ];
    } else {
      // Standard vertical 20ft container: length along latitude ~6.05m (halfLat ~0.000025), width along longitude ~2.44m (halfLng ~0.000012)
      const halfLat = 0.000025;
      const halfLng = 0.000012;
      polygonPoints = [
        { lat: lat + halfLat, lng: lng - halfLng },
        { lat: lat - halfLat, lng: lng - halfLng },
        { lat: lat - halfLat, lng: lng + halfLng },
        { lat: lat + halfLat, lng: lng + halfLng },
      ];
    }
  }

  const centerPos = projectGpsToCanvas(lat, lng);
  const svgPoints = polygonPoints
    .map((p) => {
      const pt = projectGpsToCanvas(p.lat, p.lng);
      return `${pt.x},${pt.y}`;
    })
    .join(' ');

  // Calculate orientation angle along container long axis
  let orientationAngle = 0;
  if (matchedGf && typeof (matchedGf as any).angle === 'number') {
    orientationAngle = (matchedGf as any).angle;
  } else if (isHorizontalSlotName(name, block, bay)) {
    orientationAngle = -6.0;
  } else if (polygonPoints && polygonPoints.length >= 3) {
    const p1 = polygonPoints[0];
    const p2 = polygonPoints[1];
    const p3 = polygonPoints[2];

    const dx12 = (p2.lng - p1.lng) * 104900;
    const dy12 = -(p2.lat - p1.lat) * 111000;
    const len12 = Math.hypot(dx12, dy12);

    const dx23 = (p3.lng - p2.lng) * 104900;
    const dy23 = -(p3.lat - p2.lat) * 111000;
    const len23 = Math.hypot(dx23, dy23);

    const dx = len12 >= len23 ? dx12 : dx23;
    const dy = len12 >= len23 ? dy12 : dy23;

    let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
    while (angle < -45) angle += 180;
    while (angle > 135) angle -= 180;
    orientationAngle = Math.round(angle * 10) / 10;
  }

  const isReefer = block === 'H';
  const isHazardous = block === 'HS';
  const isEmpty = block === 'C' || block === 'CX' || block === 'ED';
  let cargoType: CargoCategory = 'Dry';
  if (isReefer) cargoType = 'Reefer';
  else if (isHazardous) cargoType = 'Hazardous';
  else if (isEmpty) cargoType = 'Empty';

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
    tierLevel: activeContainers,
    maxTiers: Number(dto.maxTier ?? dto.MaxTier ?? 3),
    cargoType,
    // The API sends only a COUNT of containers per slot (activeContainers); a number appears only when it sends one.
    containerNumber: dto.containerNumber || undefined,
  };
}

function mapGpsSlotToParkingSlot(g: CfsGpsSlot): ParkingSlot {
  const centerPos = projectGpsToCanvas(g.center.lat, g.center.lng);
  const svgPoints = g.polygon
    .map((p: GpsCoordinate) => {
      const pt = projectGpsToCanvas(p.lat, p.lng);
      return `${pt.x},${pt.y}`;
    })
    .join(' ');

  let zone: YardZoneType = 'truck-parking';
  if (g.block === 'A') zone = 'stacking-import';
  else if (g.block === 'B' || g.block === 'BX') zone = 'stacking-export';
  else if (g.block === 'C' || g.block === 'CX' || g.block === 'ED') zone = 'empty-depot';
  else if (g.block === 'D') zone = 'truck-parking';
  else if (g.block === 'E' || g.block === 'EX' || g.block === 'E9') zone = 'stacking-export';
  else if (g.block === 'F') zone = 'truck-parking';
  else if (g.block === 'G') zone = 'truck-parking';
  else if (g.block === 'H') zone = 'reefer-parking';
  else if (g.block === 'I' || g.block === 'HS') zone = 'inspection-bay';

  return {
    id: g.id,
    code: g.code,
    name: g.name,
    block: g.block,
    row: g.row,
    bay: g.bay,
    zone,
    zoneLabel: g.zoneType,
    cycle: g.cycle || 'General Staging Cycle',
    status: g.status,
    lat: g.center.lat,
    lng: g.center.lng,
    xPercent: centerPos.x,
    yPercent: centerPos.y,
    widthPercent: 4.5,
    heightPercent: 3.5,
    polygonPoints: g.polygon,
    svgPoints,
    truckNumber: g.truckNumber,
    driverName: g.driverName,
    driverPhone: g.driverPhone,
    transporter: g.transporter,
    containerNumber: g.containerNumber,
    isoCode: g.isoCode,
    shippingLine: g.shippingLine,
    cargoType: g.cargoType,
    temperature: g.temperature,
    sealNumber: g.sealNumber,
    grossWeightKg: g.grossWeightKg,
    dwellTime: g.dwellTime,
    entryTime: g.entryTime,
    assignedTask: g.assignedTask,
    tierLevel: g.tierLevel,
    maxTiers: g.maxTiers,
    priority: g.priority,
    orientationAngle: g.orientationAngle,
  };
}

@Injectable({
  providedIn: 'root',
})
export class YardMapService {
  private readonly http = inject(HttpClient);
  private readonly apiUrlService = inject(ApiUrlService);
  private readonly auth = inject(AuthService, { optional: true });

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

  // Master Parking & Yard Slots projected from real survey GPS coordinates
  private readonly _slots = signal<ParkingSlot[]>(CFS_GPS_SLOTS.map(mapGpsSlotToParkingSlot));
  private readonly taskApi = inject(TaskApi);
  private readonly inventoryApi = inject(InventoryApiService);
  /** Real size of each placed container (inventory API, i.e. what the gate recorded), by container number. */
  private readonly sizes = signal<Map<string, 20 | 40>>(new Map());

  /** Looks up, once each, the size of placed containers not known yet (one small search per container). */
  private loadSizes(containerNos: string[]): void {
    const known = this.sizes();
    const todo = [...new Set(containerNos.filter((n) => n && !known.has(n)))];
    if (!todo.length) return;
    forkJoin(
      todo.map((no) =>
        this.inventoryApi.containers({ search: no, page: 1, pageSize: 5 }).pipe(
          map((r) => [no, footOf(rowsOf(r).find((x: any) => String(x.containerNo ?? '').toUpperCase() === no)?.sizeType)] as const),
          catchError(() => of([no, undefined] as const)),
        ),
      ),
    ).subscribe((pairs) => {
      const next = new Map(this.sizes());
      for (const [no, ft] of pairs) if (ft) next.set(no, ft);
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
    const moving = new Set(open.map((d) => d.containerNo));
    return this.place([...this.completedDrops().filter((d) => !moving.has(d.containerNo)), ...open]);
  });

  /**
   * Map view: only containers whose task is COMPLETED, at its destination. An open drop task (Unassigned, Assigned,
   * In Progress) shows nothing on the map until it is completed. Used by the Yard Map, the dashboard yard overview and
   * the Location Master.
   */
  public readonly placedSlots = computed<ParkingSlot[]>(() => this.place(this.completedDrops()));

  private place(drops: DropLocation[]): ParkingSlot[] {
    const base = this._slots();
    const byName = new Map<string, import('./yard-map.models').SlotTier[]>();
    // Stack in the order containers were put down: each lands on top of what is already under it. A 40 ft container
    // rests on the higher of its two 20 ft slots and covers both. (The API sends tierNo 1 for every drop, so its
    // tier cannot be trusted: three containers at F-1-A would all sit on tier 1.)
    const placements = drops
      .filter((d) => d.containerNo && !/cancel|fail/i.test(d.status))
      // Size: the container's own (inventory / gate), else what drop-locations says, else the slot number decides.
      .map((d) => ({ d, at: dropSlots(d.location, this.sizes().get(d.containerNo) ?? footOf(d.containerSize)) }))
      .filter((p): p is { d: DropLocation; at: NonNullable<ReturnType<typeof dropSlots>> } => !!p.at)
      // Containers already in the yard first, in the order they were put down; drops still to happen go on top of them
      // (an old open task must not slide under containers that have since been placed).
      .sort((a, b) => Number(!/complet/i.test(a.d.status)) - Number(!/complet/i.test(b.d.status)) || (a.d.createdAt || 0) - (b.d.createdAt || 0));
    const height = new Map<string, number>();
    for (const { d, at } of placements) {
      const keys = at.names.map((n) => slotKey(n).toLowerCase());
      // The tier given in the destination (A-1-A-2) wins; without one the container goes on the lowest free level:
      // G (ground) when the slot is empty, else the first free tier above the highest container.
      const tier = at.tier ?? Math.max(-1, ...keys.map((k) => height.get(k) ?? -1)) + 1;
      const entry = { tier, containerNo: d.containerNo, size: at.size, taskId: d.taskId, cycle: d.cycle, status: d.status, location: at.block };
      for (const k of keys) {
        height.set(k, Math.max(height.get(k) ?? -1, tier));
        byName.set(k, [...(byName.get(k) ?? []), entry]);
      }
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
    this.loadDrops();
  }

  /** Reloads the containers placed in the yard. */
  public loadDrops(): void {
    this.taskApi.dropLocations().subscribe({ next: (r) => { this.drops.set(r); this.loadSizes(r.map((d) => d.containerNo)); }, error: (e) => console.error('Failed to load drop locations:', e) });
    this.taskApi.listTasks({ status: 'COMPLETED' }).subscribe({
      next: (tasks) => {
        const latest = new Map<string, (typeof tasks)[number]>();
        const at = (t: (typeof tasks)[number]) => t.completedAt ?? t.updated ?? t.created ?? 0;
        for (const t of tasks) {
          if (!t.container || !t.dest) continue;
          const seen = latest.get(t.container);
          if (!seen || at(t) > at(seen)) latest.set(t.container, t);
        }
        this.completedDrops.set(
          [...latest.values()].map((t) => ({
            taskId: t.id, containerNo: t.container, cycle: '', location: t.dest, taskType: t.type, status: 'Completed', priority: t.priority,
            source: t.source, equipmentId: t.equipmentId ?? '', operatorName: t.operator, due: t.due, createdAt: t.completedAt ?? t.updated ?? t.created,
          })),
        );
        this.loadSizes(this.completedDrops().map((d) => d.containerNo));
      },
      error: (e) => console.error('Failed to load completed tasks:', e),
    });
  }

  public startSimulationLoop(): void {
    if (this.animationInterval) {
      clearInterval(this.animationInterval);
    }

    this.animationInterval = setInterval(() => {
      if (!this.simulationActive()) return;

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
    }, 400);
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
  public loadYardSummary(): Observable<YardSummaryCardData | null> {
    this.yardSummaryLoading.set(true);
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
              : [];

        if (!rawList || rawList.length === 0) {
          return this._slots();
        }

        return rawList.map((item: any) => mapApiParkingSpotToParkingSlot(item));
      }),
      tap((slots) => {
        if (slots && slots.length > 0) {
          this._slots.set(slots);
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
