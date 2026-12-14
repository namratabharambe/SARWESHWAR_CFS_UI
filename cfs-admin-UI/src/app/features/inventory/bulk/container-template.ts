import { AddInventoryFormData, ContainerFullEmpty, ContainerYardStatus } from 'shared/types/inventory/inventory.interface';
import { SheetSpec, writeXlsx } from 'shared/utility/xlsx';

/** Size / type values offered in the template and the Add Container form. */
export const SIZE_TYPES = ["20' GP", "40' GP", "40' HC", "45' HC", "20' OT", "40' Reefer"];
export const FULL_EMPTY: ContainerFullEmpty[] = ['Full', 'Empty'];
export const YARD_STATUSES: ContainerYardStatus[] = ['In Yard', 'Hold', 'Ready Out', 'Overstay'];

type Key = keyof AddInventoryFormData;

/** Template columns, in order. `*` = required. Other header spellings are accepted too (aliases). */
export const TEMPLATE_COLUMNS: { key: Key; header: string; width: number; example: string | number; help: string; aliases?: string[] }[] = [
  { key: 'containerNo', header: 'Container No *', width: 18, example: 'MSCU1234567', help: '4 letters + 7 digits, e.g. MSCU1234567', aliases: ['container', 'container number', 'containerno'] },
  { key: 'isoCode', header: 'ISO Code', width: 10, example: '45G1', help: 'Optional, 4 characters, e.g. 22G1, 42G1, 45G1, 45R1 (fills Size/Type when that is empty)', aliases: ['iso', 'iso type', 'isocode'] },
  { key: 'sizeType', header: 'Size/Type *', width: 14, example: "40' HC", help: SIZE_TYPES.join(', '), aliases: ['size', 'size type', 'type'] },
  { key: 'line', header: 'Shipping Line *', width: 16, example: 'MSK', help: 'Line code, e.g. MSK, OOCL, HMM', aliases: ['line', 'shipping line', 'carrier'] },
  { key: 'fullEmpty', header: 'Full/Empty *', width: 12, example: 'Full', help: 'Full or Empty', aliases: ['full empty', 'status fe', 'laden'] },
  { key: 'yardStatus', header: 'Yard Status', width: 13, example: 'In Yard', help: `${YARD_STATUSES.join(', ')} (empty = In Yard)` },
  { key: 'block', header: 'Block', width: 8, example: 'A', help: 'Yard block, e.g. A' },
  { key: 'row', header: 'Row', width: 7, example: 'A', help: 'Row in the block' },
  { key: 'bay', header: 'Bay', width: 7, example: '01', help: 'Bay / stack number' },
  { key: 'tier', header: 'Tier', width: 7, example: 'G', help: 'G, 1, 2 or 3' },
  { key: 'customerName', header: 'Customer Name', width: 22, example: 'ABC Exports Pvt Ltd', help: 'Optional' },
  { key: 'bookingNo', header: 'Booking No', width: 16, example: 'BKG123456', help: 'Optional' },
  { key: 'sealNo', header: 'Seal No', width: 14, example: 'SL998877', help: 'Optional' },
  { key: 'grossWeightKg', header: 'Gross Weight (kg)', width: 17, example: 24500, help: 'Optional, number in kg' },
  { key: 'isHazardous', header: 'Hazardous', width: 11, example: 'No', help: 'Yes or No (empty = No)', aliases: ['hazard', 'haz', 'dg'] },
];

const LISTS: Partial<Record<Key, string[]>> = { sizeType: SIZE_TYPES, fullEmpty: FULL_EMPTY, yardStatus: YARD_STATUSES, isHazardous: ['Yes', 'No'] };

/** The Excel template: an empty Containers sheet (headers + drop-downs) and an Instructions sheet with an example. */
export function buildTemplate(): Uint8Array {
  const lists: Record<number, string[]> = {};
  TEMPLATE_COLUMNS.forEach((c, i) => LISTS[c.key] && (lists[i] = LISTS[c.key]!));
  const containers: SheetSpec = {
    name: 'Containers',
    header: true,
    rows: [TEMPLATE_COLUMNS.map((c) => c.header)],
    widths: TEMPLATE_COLUMNS.map((c) => c.width),
    lists,
  };
  const instructions: SheetSpec = {
    name: 'Instructions',
    header: true,
    widths: [20, 48, 22],
    rows: [
      ['Column', 'What to enter', 'Example'],
      ...TEMPLATE_COLUMNS.map((c) => [c.header, c.help, c.example]),
      [],
      ['How to use', 'Fill one container per row in the Containers sheet (from row 2). Columns with * are required.', ''],
      ['', 'Save the file, then Inventory > Add Containers > Bulk upload > Upload Excel.', ''],
    ],
  };
  return writeXlsx([containers, instructions]);
}

const norm = (v: string) => v.toLowerCase().replace(/\*/g, '').replace(/[^a-z0-9]/g, '');

/** ISO 6346 size-type code: length, height, type group, detail (22G1, 45G1, L5G1, 45R1). */
export const ISO_CODE = /^[0-9A-Z]{2}[A-Z][0-9A-Z]$/;

/** The Size/Type a known ISO code stands for (22G1 -> 20' GP, 45G1 -> 40' HC, 45R1 -> 40' Reefer); '' when not one of ours. */
export function isoSizeType(iso: string): string {
  const c = (iso ?? '').replace(/\s+/g, '').toUpperCase();
  if (!ISO_CODE.test(c)) return '';
  const [len, height, type] = c;
  if (type === 'R' && len === '4') return "40' Reefer";
  if (type === 'U' && len === '2') return "20' OT";
  if (type !== 'G') return '';
  if (len === '2') return "20' GP";
  if (len === 'L') return "45' HC";
  if (len === '4') return height === '5' ? "40' HC" : "40' GP";
  return '';
}

/** A container number tidied: spaces and dashes removed, upper case. */
export const tidyContainerNo = (v: string) => v.replace(/[\s-]+/g, '').toUpperCase();
/** 4 letters (owner + category) and 7 digits. */
export const CONTAINER_NO = /^[A-Z]{4}\d{7}$/;

/** Checks one container's fields; returns the cleaned data and the problems found. */
export function checkContainer(raw: Partial<Record<Key, string>>): { data: AddInventoryFormData | null; errors: string[] } {
  const errors: string[] = [];
  const containerNo = tidyContainerNo(raw.containerNo ?? '');
  if (!containerNo) errors.push('Container No is required');
  else if (!CONTAINER_NO.test(containerNo)) errors.push(`Container No ${containerNo} must be 4 letters + 7 digits`);

  const isoCode = (raw.isoCode ?? '').replace(/\s+/g, '').toUpperCase();
  if (isoCode && !ISO_CODE.test(isoCode)) errors.push(`ISO Code ${isoCode} must be 4 characters, e.g. 45G1`);
  const sizeRaw = (raw.sizeType ?? '').trim();
  const sizeType = SIZE_TYPES.find((s) => norm(s) === norm(sizeRaw)) ?? (sizeRaw || isoSizeType(isoCode) || '');
  if (!sizeType) errors.push('Size/Type is required');

  const line = (raw.line ?? '').trim().toUpperCase();
  if (!line) errors.push('Shipping Line is required');

  const fe = norm(raw.fullEmpty ?? '');
  const fullEmpty: ContainerFullEmpty | '' = ['full', 'f', 'laden', 'l'].includes(fe) ? 'Full' : ['empty', 'e', 'mt'].includes(fe) ? 'Empty' : '';
  if (!fe) errors.push('Full/Empty is required');
  else if (!fullEmpty) errors.push(`Full/Empty must be Full or Empty (got "${raw.fullEmpty}")`);

  const ys = (raw.yardStatus ?? '').trim();
  const yardStatus = ys ? YARD_STATUSES.find((s) => norm(s) === norm(ys)) : 'In Yard';
  if (!yardStatus) errors.push(`Yard Status must be one of ${YARD_STATUSES.join(', ')}`);

  const w = (raw.grossWeightKg ?? '').toString().replace(/[,\s]|kg/gi, '');
  const grossWeightKg = w ? Number(w) : undefined;
  if (w && !(Number.isFinite(grossWeightKg) && grossWeightKg! > 0)) errors.push('Gross Weight must be a number in kg');

  const hz = norm(raw.isHazardous ?? '');
  const isHazardous = ['yes', 'y', 'true', '1'].includes(hz);
  if (hz && !isHazardous && !['no', 'n', 'false', '0'].includes(hz)) errors.push('Hazardous must be Yes or No');

  if (errors.length) return { data: null, errors };
  const text = (k: Key) => (raw[k] ?? '').toString().trim();
  return {
    data: {
      containerNo,
      ...(isoCode ? { isoCode } : {}),
      sizeType,
      line,
      fullEmpty: fullEmpty as ContainerFullEmpty,
      yardStatus: yardStatus as ContainerYardStatus,
      block: text('block').toUpperCase(),
      row: text('row').toUpperCase(),
      bay: text('bay'),
      tier: text('tier').toUpperCase(),
      customerName: text('customerName') || undefined,
      bookingNo: text('bookingNo') || undefined,
      sealNo: text('sealNo') || undefined,
      grossWeightKg,
      isHazardous,
    },
    errors,
  };
}

export interface ParsedRow {
  /** Row number in the Excel sheet (header = 1). */
  line: number;
  containerNo: string;
  data: AddInventoryFormData | null;
  errors: string[];
}

/** Turns the sheet's rows (header first) into checked containers. Empty rows are skipped; repeated numbers are flagged. */
export function parseContainerRows(rows: string[][]): ParsedRow[] {
  const headerAt = rows.findIndex((r) => r.some((c) => c?.trim()));
  if (headerAt < 0) throw new Error('The file is empty.');
  const header = rows[headerAt].map((h) => norm(h ?? ''));
  const index = new Map<Key, number>();
  for (const col of TEMPLATE_COLUMNS) {
    const names = [col.header, ...(col.aliases ?? [])].map(norm);
    const at = header.findIndex((h) => names.includes(h));
    if (at >= 0) index.set(col.key, at);
  }
  if (!index.has('containerNo')) throw new Error('The file has no "Container No" column. Please use the downloaded template.');

  const seen = new Map<string, number>();
  const out: ParsedRow[] = [];
  rows.slice(headerAt + 1).forEach((r, i) => {
    if (!r.some((c) => c?.trim())) return;
    const raw: Partial<Record<Key, string>> = {};
    for (const [k, at] of index) raw[k] = r[at] ?? '';
    const { data, errors } = checkContainer(raw);
    const containerNo = tidyContainerNo(raw.containerNo ?? '');
    const line = headerAt + i + 2;
    if (containerNo && seen.has(containerNo)) errors.push(`Same container as row ${seen.get(containerNo)}`);
    else if (containerNo) seen.set(containerNo, line);
    out.push({ line, containerNo, data: errors.length ? null : data, errors });
  });
  return out;
}

/** POST /inventory/containers body for one container. */
export function containerBody(d: AddInventoryFormData): Record<string, unknown> {
  const slot = { block: d.block, row: d.row, bay: d.bay, tier: d.tier };
  return {
    containerNo: d.containerNo,
    ...(d.isoCode ? { isoCode: d.isoCode } : {}),
    sizeType: d.sizeType,
    line: d.line,
    fullEmpty: d.fullEmpty,
    yardStatus: d.yardStatus,
    ...(Object.values(slot).some(Boolean) ? { yardSlot: slot } : {}),
    ...(d.customerName ? { customerName: d.customerName } : {}),
    ...(d.bookingNo ? { bookingNo: d.bookingNo } : {}),
    ...(d.sealNo ? { sealNo: d.sealNo } : {}),
    ...(d.grossWeightKg ? { grossWeightKg: d.grossWeightKg } : {}),
    ...(d.isHazardous ? { isHazardous: true } : {}),
  };
}

/** A readable reason from a failed save (the API's message when it sends one). */
export function saveError(err: any, action: 'add' | 'edit' = 'add'): string {
  const e = err?.error;
  const fromErrors = e?.errors && typeof e.errors === 'object' ? Object.values(e.errors).flat().filter(Boolean).join(' ') : '';
  const msg = (typeof e === 'string' ? e : e?.message || e?.detail || e?.title || fromErrors) || '';
  if (msg) return String(msg);
  if (err?.status === 409) return action === 'edit' ? 'That container number is already in the inventory.' : 'This container is already in the inventory.';
  if (err?.status === 401 || err?.status === 403) return `You do not have permission to ${action} containers.`;
  if (err?.status === 0) return 'The server could not be reached.';
  return `The container could not be ${action === 'edit' ? 'saved' : 'added'}${err?.status ? ` (error ${err.status})` : ''}.`;
}
