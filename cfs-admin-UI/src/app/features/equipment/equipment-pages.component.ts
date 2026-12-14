import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { EquipmentMasterComponent } from 'app/features/yard-map/Components/equipment-master/equipment-master.component';
import { EquipmentRecord } from 'app/features/yard-map/Components/equipment-master/equipment-master.models';
import { GateMasterComponent } from 'app/features/yard-map/Components/gate-master/gate-master.component';
import { GateMasterRecord } from 'app/features/yard-map/Components/gate-master/gate-master.models';
import { YardMapFocus } from 'app/features/yard-map/yard-map-focus';

/** "View on map": opens the Yard Map, which flies to the gate / equipment as from its own tabs. */
abstract class OpensYardMap {
  private readonly router = inject(Router);
  private readonly focus = inject(YardMapFocus);
  protected showGate(gate: GateMasterRecord): void {
    this.focus.set({ kind: 'gate', gate });
    void this.router.navigate(['/yard-map']);
  }
  protected showEquipment(equipment: EquipmentRecord): void {
    this.focus.set({ kind: 'equipment', equipment });
    void this.router.navigate(['/yard-map']);
  }
}

/** Equipment > Equipment Master: the Yard Map's Equipment Master screen, as it is. */
@Component({
  selector: 'app-equipment-master-page',
  standalone: true,
  imports: [EquipmentMasterComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<app-equipment-master (viewOnMap)="showEquipment($event)" />`,
})
export class EquipmentMasterPageComponent extends OpensYardMap {}

/** Equipment > Gate Master: the Yard Map's Gate Master screen, as it is. */
@Component({
  selector: 'app-gate-master-page',
  standalone: true,
  imports: [GateMasterComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<app-gate-master (viewOnMap)="showGate($event)" />`,
})
export class GateMasterPageComponent extends OpensYardMap {}
