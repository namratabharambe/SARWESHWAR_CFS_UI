import { AfterViewInit, ChangeDetectionStrategy, Component, ViewChild, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { PageHeaderComponent } from 'shared/components/organisms/page-header/page-header.component';
import { EquipmentMasterComponent } from '../yard-map/components/equipment-master/equipment-master.component';
import { TranslatePipe } from 'shared/pipes';

/**
 * Admin > Equipment: where all equipment is registered. The task screens link here
 * ("+ Create new equipment") with ?add=1, which opens the Add Equipment form straight away.
 */
@Component({
  selector: 'app-admin-equipment',
  standalone: true,
  imports: [PageHeaderComponent, EquipmentMasterComponent, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col gap-5">
      <app-page-header [back]="true" [title]="'ADMIN.CARD_EQUIPMENT_TITLE' | translate" [subtitle]="'ADMIN.EQUIPMENT_SUBTITLE' | translate" />
      <app-equipment-master [adminMode]="true" />
    </div>
  `,
})
export class AdminEquipmentComponent implements AfterViewInit {
  private readonly route = inject(ActivatedRoute);
  @ViewChild(EquipmentMasterComponent) private master?: EquipmentMasterComponent;

  ngAfterViewInit(): void {
    if (this.route.snapshot.queryParamMap.get('add')) setTimeout(() => this.master?.openAddModal());
  }
}
