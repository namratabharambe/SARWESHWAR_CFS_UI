import { ChangeDetectionStrategy, Component, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ModalComponent } from 'shared/components/molecules/modal/modal.component';
import { EquipmentStore } from '../../yard-map/components/equipment-master/equipment.store';
import { EquipmentStatus, EquipmentType } from '../../yard-map/components/equipment-master/equipment-master.models';
import { apiError } from '../task-store';
import { TranslatePipe } from 'shared/pipes';
import { LocalizationService } from 'app/core/services/localization.service';

const FIELD = 'h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-slate-600 dark:bg-[#111a2e] dark:text-slate-200';

/** "Create new equipment" from a task screen: registers the equipment (POST /equipment) and hands its id back to be selected. */
@Component({
  selector: 'app-new-equipment',
  standalone: true,
  imports: [ModalComponent, FormsModule, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal [title]="'TASKS.CREATE_NEW_EQUIPMENT' | translate" icon="🚜" size="sm" (closed)="closed.emit()">
      <div class="space-y-3 text-sm">
        <label class="block"><span class="mb-1 block font-semibold text-slate-700 dark:text-slate-300">{{ 'YARD.EQUIPMENT_ID' | translate }} *</span>
          <input [class]="field" [(ngModel)]="id" placeholder="e.g. RS-05" maxlength="40" [attr.aria-label]="'YARD.EQUIPMENT_ID' | translate" /></label>
        <div class="grid grid-cols-2 gap-3">
          <label class="block"><span class="mb-1 block font-semibold text-slate-700 dark:text-slate-300">{{ 'COMMON.TYPE' | translate }} *</span>
            <select [class]="field" [(ngModel)]="type" [attr.aria-label]="'COMMON.TYPE' | translate">@for (t of types; track t) {<option [value]="t">{{ t }}</option>}</select></label>
          <label class="block"><span class="mb-1 block font-semibold text-slate-700 dark:text-slate-300">{{ 'COMMON.STATUS' | translate }}</span>
            <select [class]="field" [(ngModel)]="status" [attr.aria-label]="'COMMON.STATUS' | translate">@for (s of statuses; track s) {<option [value]="s">{{ statusKey(s) | translate }}</option>}</select></label>
        </div>
        <label class="block"><span class="mb-1 block font-semibold text-slate-700 dark:text-slate-300">{{ 'YARD.MAKE_SLASH_MODEL' | translate }}</span>
          <input [class]="field" [(ngModel)]="makeModel" [attr.aria-label]="'YARD.MAKE_SLASH_MODEL' | translate" /></label>
        <label class="block"><span class="mb-1 block font-semibold text-slate-700 dark:text-slate-300">{{ 'TASKS.SERIAL_NUMBER' | translate }}</span>
          <input [class]="field" [(ngModel)]="serial" [attr.aria-label]="'TASKS.SERIAL_NUMBER' | translate" /></label>
        @if (error()) {<p class="rounded-lg border border-red-200 bg-red-50 px-3 py-2 font-semibold text-red-700">{{ error() }}</p>}
        <div class="flex justify-end gap-2 pt-1">
          <button type="button" class="h-10 cursor-pointer rounded-lg border border-slate-300 px-4 font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800" (click)="closed.emit()">{{ 'COMMON.CANCEL' | translate }}</button>
          <button type="button" class="h-10 cursor-pointer rounded-lg bg-amber-400 px-4 font-bold text-slate-900 hover:bg-amber-300 disabled:opacity-50" [disabled]="saving()" (click)="save()">{{ (saving() ? 'COMMON.SAVING' : 'COMMON.CREATE') | translate }}</button>
        </div>
      </div>
    </app-modal>
  `,
})
export class NewEquipmentComponent {
  private readonly store = inject(EquipmentStore);
  private readonly i18n = inject(LocalizationService);
  readonly field = FIELD;
  readonly types: EquipmentType[] = ['Reach Stacker', 'RTG', 'Forklift', 'Tablet', 'EdgeBox', 'GPS Device', 'OCR Camera'];
  readonly statuses: EquipmentStatus[] = ['Active', 'In Service', 'Maintenance', 'Offline'];
  id = '';
  type: EquipmentType = 'Reach Stacker';
  status: EquipmentStatus = 'Active';
  makeModel = '';
  serial = '';
  readonly saving = signal(false);
  readonly error = signal('');
  readonly closed = output<void>();
  /** The id of the equipment just created. */
  readonly created = output<string>();

  statusKey(s: string): string {
    switch (s) {
      case 'Active': return 'STATUS.ACTIVE';
      case 'In Service': return 'YARD.STATUS_IN_SERVICE';
      case 'Maintenance': return 'YARD.STATUS_MAINTENANCE';
      default: return 'STATUS.OFFLINE';
    }
  }

  save(): void {
    const id = this.id.trim().toUpperCase();
    if (!id) return void this.error.set(this.i18n.translate('TASKS.ENTER_EQUIP_ID'));
    if (this.store.equipmentList().some((e) => e.equipmentId.toUpperCase() === id)) return void this.error.set(this.i18n.translate('TASKS.EQUIP_EXISTS', { id }));
    this.saving.set(true);
    this.error.set('');
    this.store.add({ equipmentId: id, type: this.type, status: this.status, makeModel: this.makeModel.trim(), serialNumber: this.serial.trim() || undefined }).subscribe({
      next: () => { this.saving.set(false); this.created.emit(id); this.closed.emit(); },
      error: (err) => { this.saving.set(false); this.error.set(apiError(err, this.i18n.translate('TASKS.EQUIP_CREATE_FAILED'))); },
    });
  }
}
