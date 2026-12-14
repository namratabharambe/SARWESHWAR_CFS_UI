import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, map, tap } from 'rxjs';
import { EquipmentDto, TaskApi, pick } from 'app/features/tasks/task-api';
import { EquipmentRecord, EquipmentStatus, EquipmentType, deviceHealth } from './equipment-master.models';

const STATUS_IN: Record<string, EquipmentStatus> = { AVAILABLE: 'Active', ACTIVE: 'Active', IN_SERVICE: 'In Service', MAINTENANCE: 'Maintenance', OFFLINE: 'Offline' };
const STATUS_OUT: Record<EquipmentStatus, string> = { Active: 'Active', 'In Service': 'Active', Maintenance: 'Maintenance', Offline: 'Offline' };
const fmt = (v?: string) => (v && !Number.isNaN(Date.parse(v)) ? new Date(v).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).replace(',', '') : (v ?? ''));

const ms = (v: unknown): number | undefined => {
  const t = typeof v === 'string' || typeof v === 'number' ? new Date(v).getTime() : NaN;
  return Number.isNaN(t) ? undefined : t;
};
const num = (v: unknown): number | undefined => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? undefined : Number(v));

const toRecord = (d: EquipmentDto): EquipmentRecord => {
  const status = STATUS_IN[d.status] ?? 'Active';
  const batteryLevel = num(pick(d.raw, 'batteryLevel', 'battery'));
  // Device signal time only: updatedAt is when the record was edited, not when the device last reported.
  const lastSeenAt = ms(pick(d.raw, 'lastSeenAt', 'lastHeartbeatAt', 'lastHeartbeat', 'lastUpdate'));
  const apiHealth = String(pick(d.raw, 'deviceHealth', 'healthStatus', 'health') ?? '');
  const h = deviceHealth({ status, batteryLevel, lastSeenAt, apiHealth });
  return {
    id: d.id,
    equipmentId: d.code || d.name,
    type: (d.type || 'Reach Stacker') as EquipmentType,
    makeModel: String(pick(d.raw, 'makeModel', 'model', 'make') ?? ''),
    status,
    currentLocation: String(pick(d.raw, 'currentLocation', 'location') ?? ''),
    lastUpdate: fmt(pick(d.raw, 'lastUpdate', 'updatedAt', 'lastSeenAt')),
    batteryLevel,
    assignedOperator: String(pick(d.raw, 'assignedOperator', 'operatorName', 'operator') ?? '') || undefined,
    serialNumber: String(pick(d.raw, 'serialNumber', 'serialNo') ?? '') || undefined,
    health: h.health,
    healthNote: h.note,
  };
};

/**
 * Registered equipment, kept on the server (GET / POST / PUT / DELETE /equipment). The Equipment screen pages it on the
 * server (`page`); the task screens' dropdowns (Create Task, Manual Move, task filters) read the full list, which loads
 * once, only when one of them first reads `equipmentList`.
 */
@Injectable({ providedIn: 'root' })
export class EquipmentStore {
  private readonly api = inject(TaskApi);
  private readonly all = signal<EquipmentRecord[]>([]);
  private started = false;
  /** Every registered piece of equipment (dropdowns). Reading it starts the one full load. */
  readonly equipmentList = computed(() => (this.ensure(), this.all()));
  readonly loading = signal(false);
  readonly error = signal('');
  /** Bumped after every add / edit / delete, so the Equipment screen reloads its page. */
  readonly changed = signal(0);

  /** Every registered piece of equipment, as offered by the task screens. */
  readonly registered = computed(() => this.equipmentList().map((e) => ({ id: e.equipmentId, type: e.type, status: e.status })));

  private ensure(): void {
    if (this.started) return;
    this.started = true;
    queueMicrotask(() => this.load()); // not inside the computed that asked
  }

  /** One page for the Equipment screen (GET /equipment?Page=&PageSize=). */
  page(page: number, pageSize: number): Observable<{ items: EquipmentRecord[]; total: number }> {
    return this.api.equipmentPage(page, pageSize).pipe(map((r) => ({ items: r.items.map(toRecord), total: r.total || r.items.length })));
  }

  load(): void {
    this.loading.set(true);
    this.api.equipment().subscribe({
      next: (list) => {
        this.all.set(list.map(toRecord));
        this.error.set('');
        this.loading.set(false);
      },
      error: () => {
        this.error.set('Equipment could not be loaded.');
        this.loading.set(false);
      },
    });
  }

  private body(r: Partial<EquipmentRecord>) {
    return {
      code: r.equipmentId, name: r.equipmentId, type: r.type, status: r.status ? STATUS_OUT[r.status] : undefined,
      raw: { makeModel: r.makeModel, currentLocation: r.currentLocation, assignedOperator: r.assignedOperator, serialNumber: r.serialNumber },
    };
  }

  /** After a change: the Equipment screen reloads its page; the full list reloads only if a dropdown already loaded it. */
  private done = () => {
    this.changed.update((n) => n + 1);
    if (this.started) this.load();
  };
  add(r: Partial<EquipmentRecord>): Observable<unknown> {
    return this.api.createEquipment(this.body(r)).pipe(tap(this.done));
  }
  save(id: string, r: Partial<EquipmentRecord>): Observable<unknown> {
    return this.api.updateEquipment(id, this.body(r)).pipe(tap(this.done));
  }
  remove(id: string): Observable<unknown> {
    return this.api.deleteEquipment(id).pipe(tap(this.done));
  }
}
