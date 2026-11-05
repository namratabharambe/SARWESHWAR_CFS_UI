import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { TaskApi, pick } from '../../../tasks/task-api';
import { EquipmentRecord, EquipmentStatus, EquipmentType } from './equipment-master.models';

const STATUS_IN: Record<string, EquipmentStatus> = { AVAILABLE: 'Active', ACTIVE: 'Active', IN_SERVICE: 'In Service', MAINTENANCE: 'Maintenance', OFFLINE: 'Offline' };
const STATUS_OUT: Record<EquipmentStatus, string> = { Active: 'AVAILABLE', 'In Service': 'AVAILABLE', Maintenance: 'MAINTENANCE', Offline: 'OFFLINE' };
const fmt = (v?: string) => (v && !Number.isNaN(Date.parse(v)) ? new Date(v).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).replace(',', '') : (v ?? ''));

/**
 * The one list of registered equipment, kept on the server (GET / POST / PUT / DELETE /equipment). Admin > Equipment
 * edits it, and the task screens (Create Task, Manual Move, task filters) read their equipment choices from it.
 */
@Injectable({ providedIn: 'root' })
export class EquipmentStore {
  private readonly api = inject(TaskApi);
  readonly equipmentList = signal<EquipmentRecord[]>([]);
  readonly loading = signal(false);
  readonly error = signal('');

  /** Every registered piece of equipment, as offered by the task screens. */
  readonly registered = computed(() => this.equipmentList().map((e) => ({ id: e.equipmentId, type: e.type, status: e.status })));

  constructor() {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.api.equipment().subscribe({
      next: (list) => {
        this.equipmentList.set(
          list.map((d): EquipmentRecord => ({
            id: d.id,
            equipmentId: d.code || d.name,
            type: (d.type || 'Reach Stacker') as EquipmentType,
            makeModel: String(pick(d.raw, 'makeModel', 'model', 'make') ?? ''),
            status: STATUS_IN[d.status] ?? 'Active',
            currentLocation: String(pick(d.raw, 'currentLocation', 'location') ?? ''),
            lastUpdate: fmt(pick(d.raw, 'lastUpdate', 'updatedAt', 'lastSeenAt')),
            batteryLevel: pick(d.raw, 'batteryLevel', 'battery') as number | undefined,
            assignedOperator: String(pick(d.raw, 'assignedOperator', 'operatorName', 'operator') ?? '') || undefined,
            serialNumber: String(pick(d.raw, 'serialNumber', 'serialNo') ?? '') || undefined,
          })),
        );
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

  add(r: Partial<EquipmentRecord>): Observable<unknown> {
    return this.api.createEquipment(this.body(r)).pipe(tap(() => this.load()));
  }
  save(id: string, r: Partial<EquipmentRecord>): Observable<unknown> {
    return this.api.updateEquipment(id, this.body(r)).pipe(tap(() => this.load()));
  }
  remove(id: string): Observable<unknown> {
    return this.api.deleteEquipment(id).pipe(tap(() => this.load()));
  }
}
