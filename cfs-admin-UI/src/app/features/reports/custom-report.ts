import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { GateEventService } from 'shared/services/gate-event.service';
import { InventoryApiService, rowsOf, toInventoryItem } from 'shared/services/inventory-api.service';
import { isVisitDeparture, parseAnyDate } from 'shared/utility/date-filter.util';
import { TaskApi } from 'app/features/tasks/task-api';
import { typeName } from 'app/features/tasks/task-models';
import { mapYardEvent } from 'app/features/tasks/pages/yard-events/yard-events.component';

/** Custom Report Builder: the data a user can report on, and the pure logic (filter, sort, group, CSV) over it. */

export type Cell = string | number | null;
export type Row = Record<string, Cell>;
export type Kind = 'text' | 'number' | 'date';
export interface Field { key: string; label: string; kind: Kind }
export interface Source { id: SourceId; label: string; icon: string; blurb: string; dateKey: string; fields: Field[]; defaults: string[] }
export type SourceId = 'gate' | 'inventory' | 'tasks' | 'yard';

export type Op = 'contains' | 'is' | 'not' | 'empty' | 'gt' | 'lt' | 'after' | 'before';
export interface Rule { field: string; op: Op; value: string }
export type Period = 'all' | 'today' | '7d' | '30d';
export type Chart = 'none' | 'bar' | 'donut';

/** A saved report: everything the builder needs to run it again. */
export interface SavedReport {
  id: string;
  name: string;
  description: string;
  source: SourceId;
  cols: string[];
  rules: Rule[];
  period: Period;
  groupBy: string;
  chart: Chart;
  sortBy: string;
  asc: boolean;
  format: 'csv' | 'xlsx' | 'pdf';
  schedule: '' | 'Daily' | 'Weekly' | 'Monthly';
  recipients: string[];
  savedAt: number;
}

const f = (key: string, label: string, kind: Kind = 'text'): Field => ({ key, label, kind });

export const SOURCES: Source[] = [
  {
    id: 'gate', label: 'Gate Events', icon: 'local_shipping', blurb: 'Trucks and containers in and out of the gate', dateKey: 'at',
    fields: [f('at', 'Date & Time', 'date'), f('direction', 'Direction'), f('container', 'Container No.'), f('size', 'Size'), f('truck', 'Truck No.'), f('driver', 'Driver'), f('status', 'Status'), f('ocr', 'OCR Confidence (%)', 'number'), f('visit', 'Visit ID')],
    defaults: ['at', 'direction', 'container', 'size', 'truck', 'status'],
  },
  {
    id: 'inventory', label: 'Yard Inventory', icon: 'inventory_2', blurb: 'Containers in the yard: where, how long, holds', dateKey: 'gateIn',
    fields: [f('container', 'Container No.'), f('size', 'Size / Type'), f('cargo', 'Cargo (Import / Export / Empty)'), f('fullEmpty', 'Full / Empty'), f('yardStatus', 'Yard Status'), f('block', 'Block'), f('line', 'Shipping Line'), f('customer', 'Customer'), f('cha', 'CHA'), f('holds', 'Holds'), f('days', 'Days in Yard', 'number'), f('gateIn', 'Gate In', 'date')],
    defaults: ['container', 'size', 'cargo', 'yardStatus', 'block', 'days'],
  },
  {
    id: 'tasks', label: 'Tasks', icon: 'assignment', blurb: 'Container moves: who, what, where and status', dateKey: 'created',
    fields: [f('id', 'Task ID'), f('type', 'Task Type'), f('priority', 'Priority'), f('status', 'Status'), f('container', 'Container No.'), f('source', 'From'), f('dest', 'To'), f('equipment', 'Equipment'), f('operator', 'Operator'), f('sla', 'SLA'), f('created', 'Created', 'date'), f('due', 'Due', 'date')],
    defaults: ['id', 'type', 'status', 'container', 'source', 'dest', 'operator'],
  },
  {
    id: 'yard', label: 'Yard Events', icon: 'sensors', blurb: "The stacker's pick and drop events", dateKey: 'at',
    fields: [f('at', 'Date & Time', 'date'), f('action', 'Pick / Drop'), f('container', 'Container No.'), f('size', 'Size'), f('spot', 'Spot'), f('device', 'Device')],
    defaults: ['at', 'action', 'container', 'spot', 'device'],
  },
];
export const sourceOf = (id: string): Source => SOURCES.find((s) => s.id === id) ?? SOURCES[0];

const ms = (v: unknown): number | null => parseAnyDate(v as string)?.getTime() ?? null;
const human = (v: unknown): string => String(v ?? '').replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

/** Rows of one source. ponytail: the latest 200 records (one page) per source; page through when reports need more. */
@Injectable({ providedIn: 'root' })
export class ReportSources {
  private readonly gate = inject(GateEventService);
  private readonly inventory = inject(InventoryApiService);
  private readonly tasks = inject(TaskApi);

  load(id: SourceId): Observable<Row[]> {
    switch (id) {
      case 'gate':
        return this.gate.getVisits({ page: 1, pageSize: 200 }).pipe(map((r: any) => (r?.items ?? []).map((v: any): Row => ({
          at: ms(v.createdAt), direction: isVisitDeparture(v) ? 'Gate Out' : 'Gate In', container: v.containerNumber || '',
          size: v.containerSize ? `${v.containerSize}` : '', truck: v.truckNumber || '', driver: v.driverName || '', status: human(v.status),
          ocr: v.containerConfidence == null ? null : Math.round(v.containerConfidence > 1 ? v.containerConfidence : v.containerConfidence * 100), visit: v.visitId || '',
        }))));
      case 'inventory':
        return this.inventory.containers({ page: 1, pageSize: 200 }).pipe(map((r) => rowsOf(r).map(toInventoryItem).map((c): Row => ({
          container: c.containerNo, size: c.sizeType, cargo: c.cargoType ?? '', fullEmpty: c.fullEmpty, yardStatus: c.yardStatus, block: c.block,
          line: c.line, customer: c.customerName ?? '', cha: c.cha ?? '', holds: c.holds === '-' ? '' : c.holds, days: c.daysInYard, gateIn: ms(c.arrivalDate),
        }))));
      case 'tasks':
        return this.tasks.listPage({ view: 'latest', sort: '-updatedAt', page: 1, pageSize: 200 }).pipe(map((r) => r.items.map((t): Row => ({
          id: t.id, type: typeName(t.type), priority: t.priority, status: t.status, container: t.container, source: t.source, dest: t.dest,
          equipment: t.equipment, operator: t.operator, sla: t.sla, created: t.created || null, due: t.due || null,
        }))));
      case 'yard':
        return this.tasks.yardEvents(1, 200).pipe(map((r) => r.items.map(mapYardEvent).map((e): Row => ({
          at: ms(e.at), action: e.status === 'PICK' || e.pickup ? 'Pick' : e.status === 'DROP' || e.drop ? 'Drop' : human(e.status),
          container: e.container, size: e.size, spot: e.spot, device: e.device,
        }))));
    }
  }
}

export const OPS: Record<Kind, { op: Op; label: string }[]> = {
  text: [{ op: 'contains', label: 'contains' }, { op: 'is', label: 'is' }, { op: 'not', label: 'is not' }, { op: 'empty', label: 'is empty' }],
  number: [{ op: 'is', label: '=' }, { op: 'gt', label: 'more than' }, { op: 'lt', label: 'less than' }, { op: 'empty', label: 'is empty' }],
  date: [{ op: 'after', label: 'on or after' }, { op: 'before', label: 'on or before' }, { op: 'empty', label: 'is empty' }],
};

const DAY = 86_400_000;
export function periodStart(p: Period, now = Date.now()): number {
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  return p === 'today' ? midnight : p === '7d' ? midnight - 6 * DAY : p === '30d' ? midnight - 29 * DAY : -Infinity;
}

/** Keeps the rows that match the period (on the source's date) and every rule. */
export function applyFilters(rows: Row[], src: Source, rules: Rule[], period: Period, now = Date.now()): Row[] {
  const from = periodStart(period, now);
  const kind = (k: string) => src.fields.find((x) => x.key === k)?.kind ?? 'text';
  const ok = (r: Row, rule: Rule): boolean => {
    const v = r[rule.field];
    if (rule.op === 'empty') return v == null || v === '';
    const want = rule.value.trim();
    if (!want) return true; // an unfinished condition does not hide rows
    if (kind(rule.field) === 'date') {
      const at = typeof v === 'number' ? v : null;
      const day = new Date(want).setHours(0, 0, 0, 0);
      if (at == null || isNaN(day)) return false;
      return rule.op === 'after' ? at >= day : at < day + DAY;
    }
    if (kind(rule.field) === 'number') {
      const n = Number(v), w = Number(want);
      return v != null && v !== '' && (rule.op === 'gt' ? n > w : rule.op === 'lt' ? n < w : n === w);
    }
    const s = String(v ?? '').toLowerCase(), w = want.toLowerCase();
    return rule.op === 'is' ? s === w : rule.op === 'not' ? s !== w : s.includes(w);
  };
  return rows.filter((r) => {
    if (period !== 'all') {
      const at = r[src.dateKey];
      if (typeof at !== 'number' || at < from) return false;
    }
    return rules.every((rule) => ok(r, rule));
  });
}

export function sortRows(rows: Row[], key: string, asc: boolean): Row[] {
  if (!key) return rows;
  const dir = asc ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = a[key], y = b[key];
    if (x == null || x === '') return 1; // blanks last
    if (y == null || y === '') return -1;
    return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true })) * dir;
  });
}

/** Records per value of `key`, biggest first (blanks as "(blank)"). */
export function groupCounts(rows: Row[], key: string): { label: string; count: number }[] {
  const m = new Map<string, number>();
  for (const r of rows) {
    const label = r[key] == null || r[key] === '' ? '(blank)' : String(r[key]);
    m.set(label, (m.get(label) ?? 0) + 1);
  }
  return [...m].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count);
}

export function cellText(v: Cell, kind: Kind): string {
  if (v == null || v === '') return '—';
  if (kind === 'date' && typeof v === 'number') return new Date(v).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).replace(',', '');
  return String(v);
}

export function toCsv(rows: Row[], fields: Field[]): string {
  const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
  return [fields.map((x) => esc(x.label)), ...rows.map((r) => fields.map((x) => esc(cellText(r[x.key], x.kind) === '—' ? '' : cellText(r[x.key], x.kind))))].map((l) => l.join(',')).join('\n');
}

const STORE = 'custom-reports-v1';
/** Saved reports, in this browser. ponytail: per browser; save them on the server when a report API exists. */
export const savedReports = {
  list(): SavedReport[] {
    try { return JSON.parse(localStorage.getItem(STORE) ?? '[]'); } catch { return []; }
  },
  write(list: SavedReport[]): void {
    try { localStorage.setItem(STORE, JSON.stringify(list)); } catch { /* storage blocked: kept for this visit only */ }
  },
};
