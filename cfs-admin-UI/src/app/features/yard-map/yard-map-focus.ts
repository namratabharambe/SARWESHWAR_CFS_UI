import { Injectable, signal } from '@angular/core';
import { EquipmentRecord } from './Components/equipment-master/equipment-master.models';
import { GateMasterRecord } from './Components/gate-master/gate-master.models';

export type YardMapFocusRequest = { kind: 'gate'; gate: GateMasterRecord } | { kind: 'equipment'; equipment: EquipmentRecord };

/**
 * "View on map" from a screen outside the Yard Map (the Equipment module's Gate Master / Equipment Master): the
 * request waits here while the Yard Map opens, which then shows it exactly as its own tabs do.
 */
@Injectable({ providedIn: 'root' })
export class YardMapFocus {
  private readonly request = signal<YardMapFocusRequest | null>(null);
  readonly pending = this.request.asReadonly();
  set(r: YardMapFocusRequest): void {
    this.request.set(r);
  }
  /** The waiting request, cleared so it is shown once. */
  take(): YardMapFocusRequest | null {
    const r = this.request();
    this.request.set(null);
    return r;
  }
}
