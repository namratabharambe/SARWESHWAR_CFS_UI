import { AfterViewInit, ChangeDetectionStrategy, Component, ViewChild, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { PageHeaderComponent } from 'shared/components/organisms/page-header/page-header.component';
import { EquipmentMasterComponent } from '../yard-map/Components/equipment-master/equipment-master.component';

/**
 * Admin > Equipment: where all equipment is registered. The task screens link here
 * ("+ Create new equipment") with ?add=1, which opens the Add Equipment form straight away.
 */
@Component({
  selector: 'app-admin-equipment',
  standalone: true,
  imports: [PageHeaderComponent, EquipmentMasterComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col gap-5">
      <app-page-header [back]="true" title="Equipment" subtitle="Register and manage all equipment. Everything registered here is available when creating tasks." />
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
