import { Injectable, computed, signal } from '@angular/core';
import { EquipmentRecord, EXACT_EQUIPMENT_MASTER_DATA } from './equipment-master.models';

/**
 * The one list of registered equipment. Admin > Equipment edits it, and the task screens
 * (Create Task, Manual Move, task filters) read their equipment choices from it.
 */
@Injectable({ providedIn: 'root' })
export class EquipmentStore {
  readonly equipmentList = signal<EquipmentRecord[]>([...EXACT_EQUIPMENT_MASTER_DATA]);

  /** Every registered piece of equipment, as offered by the task screens. */
  readonly registered = computed(() => this.equipmentList().map((e) => ({ id: e.equipmentId, type: e.type, status: e.status })));
}
