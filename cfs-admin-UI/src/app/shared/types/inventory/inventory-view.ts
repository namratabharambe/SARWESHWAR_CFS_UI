import { parseAnyDate } from 'shared/utility/date-filter.util';
import { ContainerInventoryItem } from './inventory.interface';

/** Pill shown in the Status column of the Master Terminal View (Screen 01). */
export type RowStatus = 'In Yard' | 'Import' | 'Export' | 'Gate-Out' | 'Outbound' | 'Special Hold';

export const hasHold = (c: ContainerInventoryItem): boolean => !!c.holds && !/^(none|no|-|n\/a)$/i.test(c.holds.trim());

export const isGateOut = (c: ContainerInventoryItem): boolean => c.currentLocation === 'Gate Out' || c.lastAction === 'Gated Out';

const DAY = 86_400_000;
const ms = (s?: string): number => {
  const n = Date.parse(s ?? '');
  return Number.isNaN(n) ? 0 : n;
};
/**
 * One row per stay: a container's gate-in row is UPDATED by its later gate-out (status Gate Out, gate-out time, days
 * between the two) instead of a second "Gate Out" row being listed. A gate-out with no earlier gate-in stays as it is.
 * Containers still in the yard keep their In Yard row.
 */
export function oneRowPerStay(list: ContainerInventoryItem[]): ContainerInventoryItem[] {
  const groups = new Map<string, ContainerInventoryItem[]>();
  for (const c of list) if (c.containerNo && c.containerNo !== '-') groups.set(c.containerNo, [...(groups.get(c.containerNo) ?? []), c]);
  const replace = new Map<ContainerInventoryItem, ContainerInventoryItem | null>(); // null = dropped (merged into its gate-in row)
  for (const rows of groups.values()) {
    const ins = rows.filter((c) => !isGateOut(c)).sort((a, b) => ms(a.arrivalDate) - ms(b.arrivalDate));
    const outs = rows.filter(isGateOut).sort((a, b) => ms(a.gateOutDate ?? a.arrivalDate) - ms(b.gateOutDate ?? b.arrivalDate));
    if (!ins.length || !outs.length) continue;
    for (const out of outs) {
      const outAt = out.gateOutDate ?? out.arrivalDate;
      // the latest gate-in before this gate-out that is still open
      const open = ins.filter((i) => !replace.has(i) && ms(i.arrivalDate) <= ms(outAt));
      const inRow = open[open.length - 1];
      if (!inRow) continue;
      const fill = (k: keyof ContainerInventoryItem) => (inRow[k] && inRow[k] !== '-' ? inRow[k] : out[k]);
      replace.set(inRow, {
        ...out, ...inRow,
        line: fill('line') as string, isoCode: fill('isoCode') as string | undefined, sealNo: fill('sealNo') as string | undefined,
        customerName: fill('customerName') as string | undefined, cha: fill('cha') as string | undefined, bookingNo: fill('bookingNo') as string | undefined,
        currentLocation: 'Gate Out', lastAction: 'Gated Out', yardStatus: 'Gate Out',
        block: '-', row: '-', bay: '-', tier: '-',
        gateOutDate: outAt, lastUpdated: out.lastUpdated,
        daysInYard: ms(inRow.arrivalDate) && ms(outAt) ? Math.max(0, Math.floor((ms(outAt) - ms(inRow.arrivalDate)) / DAY)) : inRow.daysInYard,
      });
      replace.set(out, null);
    }
  }
  if (!replace.size) return list;
  return list.flatMap((c) => (replace.has(c) ? (replace.get(c) ? [replace.get(c)!] : []) : [c]));
}

export function statusOf(c: ContainerInventoryItem): RowStatus {
  if (isGateOut(c)) return 'Gate-Out';
  if (c.yardStatus === 'Ready Out') return 'Outbound';
  if (c.yardStatus === 'Hold') return 'Special Hold';
  return c.cargoType === 'Export' ? 'Export' : 'Import';
}

export const sizeOf = (c: ContainerInventoryItem): string => /^\s*(\d+)/.exec(c.sizeType)?.[1] ?? '';

/** "40' HC" -> "HC", "20' Reefer" -> "Reefer"; plain dry boxes with no suffix read as "Dry". */
export const typeOf = (c: ContainerInventoryItem): string => c.sizeType.replace(/^\s*\d+\s*['’′"]?\s*(ft)?\s*/i, '').trim() || 'Dry';

/** Rainbow palette for the Inventory-by-Type donut, in display order. */
export const KIND_COLORS: Record<string, string> = {
  Reefer: '#b91c1c', Dry: '#f97316', 'Open Top': '#facc15', Flatbed: '#15803d', 'Side Dump': '#06b6d4',
  Curtainside: '#2563eb', Livestock: '#7c3aed', Tanker: '#c026d3', Hopper: '#ec4899',
};
const KIND_PATTERNS: [string, RegExp][] = [
  ['Reefer', /reefer|rf|re/i], ['Open Top', /open\s*top|ot/i], ['Flatbed', /flat\s*(bed|rack)?|fr/i],
  ['Side Dump', /side\s*dump/i], ['Curtainside', /curtain/i], ['Livestock', /live\s*stock/i], ['Tanker', /tank/i], ['Hopper', /hopper/i],
];
/** Container kind from the size/type text; anything not recognised (GP, HC, plain boxes) is Dry. */
export const kindOf = (c: ContainerInventoryItem): string => KIND_PATTERNS.find(([, re]) => re.test(c.sizeType))?.[0] ?? 'Dry';

/**
 * Containers per kind from GET /inventory/summary, keyed by lower-case kind (reefer, dry, ...). Accepts
 * `byType` / `byContainerType` / `types` as { Reefer: 3 } or [{ type: 'Reefer', count: 3 }]. Null when the summary has none.
 */
export function typeCounts(summary: unknown): Record<string, number> | null {
  const s = summary as Record<string, unknown> | null;
  let raw: any = s && (s['byType'] ?? s['byContainerType'] ?? s['types'] ?? s['containerTypes']);
  if (!raw || typeof raw !== 'object') return null;
  // GET /inventory/counts: byType = { total, reefer: { count }, ..., items: [{ type: 'Open Top', count }] }.
  if (Array.isArray(raw.items)) raw = raw.items;
  const pairs: [string, unknown][] = Array.isArray(raw)
    ? raw.map((r: any) => [String(r?.type ?? r?.name ?? r?.label ?? r?.key ?? ''), r?.count ?? r?.value ?? r?.total])
    : Object.entries(raw);
  const out: Record<string, number> = {};
  for (const [k, v] of pairs) if (k && !isNaN(Number(v))) out[k.trim().toLowerCase()] = (out[k.trim().toLowerCase()] ?? 0) + Number(v);
  return Object.keys(out).length ? out : null;
}

/** Where the container is in its journey, shown in the Status column. */
export type Lifecycle = 'Gate In' | 'In Yard' | 'Overstay' | 'Location Updated' | 'Gate Out';
export function lifecycleOf(c: ContainerInventoryItem): Lifecycle {
  if (isGateOut(c)) return 'Gate Out';
  // The API's yardStatus "Overstay" (in the yard more than 7 days) is shown as it is.
  if (c.yardStatus === 'Overstay') return 'Overstay';
  if (/moved|relocat|location|restack|shift/i.test(c.lastAction)) return 'Location Updated';
  return c.block ? 'In Yard' : 'Gate In';
}

/** Matches status for quick and advanced filters, including 'In Yard' container lifecycle/yard status. */
export function statusMatches(c: ContainerInventoryItem, targetStatus: string): boolean {
  if (!targetStatus || targetStatus === 'All') return true;
  // Overstay: still in the yard after more than 7 days (the same rule as the list's Overstay yard status).
  if (targetStatus === 'Overstay') return !isGateOut(c) && c.daysInYard > 7;
  if (targetStatus === 'In Yard') {
    return (
      lifecycleOf(c) === 'In Yard' ||
      c.yardStatus === 'In Yard' ||
      (!isGateOut(c) && (c.currentLocation === 'In Yard' || (!!c.block && c.block !== '-')))
    );
  }
  return statusOf(c) === targetStatus || (targetStatus === 'Gate-Out' && isGateOut(c)) || (targetStatus === 'Gate Out' && isGateOut(c));
}

/** "40' HC" -> "40 FT"; "20' Reefer" -> "20 FT". */
export const sizeLabel = (c: ContainerInventoryItem): string => (sizeOf(c) ? `${sizeOf(c)} FT` : '—');

/** Full container type name: HC -> High Cube, GP / Dry / nothing -> Standard Dry, and so on. */
export function typeLabel(c: ContainerInventoryItem): string {
  const t = typeOf(c);
  const map: [RegExp, string][] = [
    [/^(hc|hq|high\s*cube)/i, 'High Cube'], [/reefer|^rf|^re$/i, 'Reefer'], [/open\s*top|^ot$/i, 'Open Top'], [/flat|^fr$/i, 'Flat Rack'],
    [/tank/i, 'Tank'], [/platform/i, 'Platform'], [/vent/i, 'Ventilated'], [/insul/i, 'Insulated'], [/bulk|hopper/i, 'Bulk'],
    [/^(dry|dc|gp|st|std|standard)/i, 'Standard Dry'],
  ];
  return map.find(([re]) => re.test(t))?.[1] ?? t;
}

export const conditionOf = (c: ContainerInventoryItem): 'Good' | 'Damaged' => (c.hasWarning ? 'Damaged' : 'Good');

/** Yard slot as Block-Row-Bay (A-12-03), falling back to the free-text location. */
/** Yard slot as Block-Row-Bay (A-12-03); '—' when no slot is recorded (gate-only containers carry '-' placeholders). */
/** Yard location as the API gives it: Block-Row-Bay-Tier, e.g. B-2-B-3 (the tier is left off only when there is none). */
export const locationCode = (c: ContainerInventoryItem): string => [c.block, c.row, c.bay, c.tier].filter((v) => v && v !== '-').join('-') || c.yardLocation || '—';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function fmtDateTime(raw?: string): string {
  const d = parseAnyDate(raw);
  if (!d || isNaN(d.getTime())) return raw ?? '—';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())} ${MONTHS[d.getMonth()]} ${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Quick filter bar of Screen 01. 'All' means no filter. */
export interface QuickFilters {
  status: string;
  size: string;
  type: string;
  line: string;
  block: string;
  hold: string;
  /** By Cargo: Import, Export, Empty or Hazardous. Optional so saved filters made before it still load. */
  cargo?: string;
}
export const NO_QUICK: QuickFilters = { status: 'All', size: 'All', type: 'All', line: 'All', block: 'All', hold: 'All', cargo: 'All' };

export function matchesQuick(c: ContainerInventoryItem, q: QuickFilters): boolean {
  return (
    (q.status === 'All' || statusMatches(c, q.status)) &&
    (q.size === 'All' || sizeOf(c) === q.size) &&
    (q.type === 'All' || typeOf(c).toLowerCase() === q.type.toLowerCase()) &&
    (q.line === 'All' || c.line === q.line) &&
    (q.block === 'All' || c.block === q.block) &&
    (q.hold === 'All' || hasHold(c) === (q.hold === 'Yes')) &&
    (!q.cargo || q.cargo === 'All' || (q.cargo === 'Hazardous' ? !!c.hazardous : c.cargoType === q.cargo))
  );
}

/** Screen 02 form. Empty string = not set. Truck number is collected but the inventory API has no truck field to match. */
export interface AdvancedQuery {
  containerNo: string;
  size: string;
  type: string;
  status: string;
  line: string;
  customer: string;
  boe: string;
  booking: string;
  truck: string;
  gateInFrom: string;
  gateInTo: string;
  gateOutFrom: string;
  gateOutTo: string;
  dwellMin: string;
  dwellMax: string;
  block: string;
  hazardous: string;
  reefer: string;
  hold: string;
}
/**
 * Advanced Search -> GET /inventory/containers/records query. Dropdowns left open go as "All" (location "All locations"),
 * empty text / date fields are left out; Yes / No become true / false. Truck Number has no API filter, so it is not sent.
 * includeNullYardLocation=true: every record, containers without a yard slot too.
 */
/**
 * A date range bound as the API needs it: the user's local time (the site's, IST) as a UTC instant, like Gate Events
 * sends. The server reads a date without a zone as UTC, so "7 Dec" used to mean 05:30 7 Dec to 05:29 8 Dec IST, and
 * a bare To day ended at its midnight (a one-day range returned 0).
 * - "2026-12-07" → From 2026-12-06T18:30:00Z, To 2026-12-07T18:29:59Z (the whole local day)
 * - "2026-12-07T10:30" (local, no seconds) → that minute; To runs to its :59 second
 * - a value with a zone (Z / +05:30) is sent as it is
 */
export function rangeBound(v: string | undefined, end: boolean): string | undefined {
  const t = (v ?? '').trim();
  if (!t) return undefined;
  if (/(Z|[+-]\d{2}:?\d{2})$/i.test(t)) return t;
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(t);
  if (!m) return t;
  const [, y, mo, d, hh, mm, ss] = m;
  const local = hh === undefined
    ? new Date(+y, +mo - 1, +d, end ? 23 : 0, end ? 59 : 0, end ? 59 : 0)
    : new Date(+y, +mo - 1, +d, +hh, +mm, ss !== undefined ? +ss : end ? 59 : 0);
  return local.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export function recordsParams(a: AdvancedQuery, page: number, pageSize: number): Record<string, string | number | boolean | undefined> {
  const all = (v: string) => v || 'All';
  const yesNo = (v: string) => (v === 'Yes' ? true : v === 'No' ? false : undefined);
  const text = (v: string) => v.trim() || undefined;
  return {
    page, pageSize, includeNullYardLocation: true, sort: 'date_desc',
    status: all(a.status), byCargo: 'All', size: all(a.size), type: all(a.type), shippingLine: all(a.line), yardBlock: all(a.block),
    holdStatus: all(a.hold), location: 'All locations', dwell: 'All',
    containerNo: text(a.containerNo), customer: text(a.customer), booking: text(a.booking), boe: text(a.boe),
    gateInFrom: rangeBound(a.gateInFrom, false), gateInTo: rangeBound(a.gateInTo, true), gateOutFrom: rangeBound(a.gateOutFrom, false), gateOutTo: rangeBound(a.gateOutTo, true),
    dwellMin: text(a.dwellMin), dwellMax: text(a.dwellMax), hazardous: yesNo(a.hazardous), reefer: yesNo(a.reefer),
  };
}

export const EMPTY_ADVANCED: AdvancedQuery = {
  containerNo: '', size: '', type: '', status: '', line: '', customer: '', boe: '', booking: '', truck: '',
  gateInFrom: '', gateInTo: '', gateOutFrom: '', gateOutTo: '', dwellMin: '', dwellMax: '', block: '', hazardous: '', reefer: '', hold: '',
};

const has = (hay: string | undefined, needle: string): boolean => !needle || (hay ?? '').toLowerCase().replace(/\s+/g, '').includes(needle.toLowerCase().replace(/\s+/g, ''));
const day = (s: string, end: boolean): number | undefined => {
  const d = parseAnyDate(s);
  return d ? new Date(d.getFullYear(), d.getMonth(), d.getDate(), end ? 23 : 0, end ? 59 : 0, end ? 59 : 0, end ? 999 : 0).getTime() : undefined;
};

export function matchesAdvanced(c: ContainerInventoryItem, a: AdvancedQuery): boolean {
  const inAt = parseAnyDate(c.arrivalDate || c.lastUpdated)?.getTime();
  const outAt = isGateOut(c) ? parseAnyDate(c.lastUpdated)?.getTime() : undefined;
  const within = (t: number | undefined, from: string, to: string): boolean => {
    const lo = day(from, false);
    const hi = day(to, true);
    return (lo === undefined && hi === undefined) || (t !== undefined && (lo === undefined || t >= lo) && (hi === undefined || t <= hi));
  };
  const min = a.dwellMin === '' ? undefined : Number(a.dwellMin);
  const max = a.dwellMax === '' ? undefined : Number(a.dwellMax);
  return (
    has(c.containerNo, a.containerNo) &&
    (!a.size || sizeOf(c) === a.size) &&
    (!a.type || typeOf(c).toLowerCase() === a.type.toLowerCase()) &&
    (!a.status || statusMatches(c, a.status)) &&
    (!a.line || c.line === a.line) &&
    has(c.customerName, a.customer) &&
    has(c.blNumber, a.boe) &&
    has(c.bookingNo, a.booking) &&
    within(inAt, a.gateInFrom, a.gateInTo) &&
    within(outAt, a.gateOutFrom, a.gateOutTo) &&
    (min === undefined || c.daysInYard >= min) &&
    (max === undefined || c.daysInYard <= max) &&
    (!a.block || c.block === a.block) &&
    (!a.reefer || (typeOf(c).toLowerCase() === 'reefer') === (a.reefer === 'Yes')) &&
    (!a.hold || hasHold(c) === (a.hold === 'Yes'))
  );
}

export const advancedIsEmpty = (a: AdvancedQuery): boolean => (Object.keys(a) as (keyof AdvancedQuery)[]).every((k) => !a[k]);
