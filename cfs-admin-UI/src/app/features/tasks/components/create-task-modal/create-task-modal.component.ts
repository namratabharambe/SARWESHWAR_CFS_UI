import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LocalizationService } from 'app/core/services/localization.service';
import { DropdownComponent, DropdownOption } from 'shared/components/molecules/dropdown/dropdown.component';
import { TranslatePipe } from 'shared/pipes';
import { CreateTaskFormData, TaskPriority, TaskType } from 'shared/types/task/task.interface';

@Component({
  selector: 'app-create-task-modal',
  standalone: true,
  imports: [CommonModule, FormsModule, DropdownComponent, TranslatePipe],
  templateUrl: './create-task-modal.component.html',
  styleUrls: ['./create-task-modal.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CreateTaskModalComponent {
  private readonly i18n = inject(LocalizationService);
  public readonly isOpen = input<boolean>(false);
  public readonly close = output<void>();
  public readonly taskCreated = output<CreateTaskFormData>();

  // Form Signals
  public readonly selectedTaskType = signal<TaskType>('Pickup');
  public readonly containerNo = signal<string>('');
  public readonly sizeType = signal<string>("40' HC");
  public readonly fromLocation = signal<string>('GATE-01');
  public readonly toLocation = signal<string>('BLOCK C / 04-02');
  public readonly equipment = signal<string>('RS-07');
  public readonly operator = signal<string>('Ramesh Kumar');
  public readonly bookingNo = signal<string>('');
  public readonly priority = signal<TaskPriority>('High');
  public readonly slaMinutes = signal<number>(45);
  public readonly cargoType = signal<string>('General Cargo');
  public readonly grossWeight = signal<string>('24,500 KG');
  public readonly sealNo = signal<string>('');
  public readonly isHazardous = signal<boolean>(false);
  public readonly notes = signal<string>('');

  // Form validation error signal
  public readonly errorMessage = signal<string>('');

  public readonly taskTypes = computed<{ type: TaskType; icon: string; label: string }[]>(() => [
    { type: 'Pickup', icon: 'local_shipping', label: this.i18n.translate('TASKS.TYPE_PICKUP') },
    { type: 'Drop', icon: 'inventory_2', label: this.i18n.translate('TASKS.TYPE_DROP') },
  ]);

  public readonly sizeOptions = computed(() => [
    { value: "20' GP", label: this.i18n.translate('TASKS.SIZE_20_GP') },
    { value: "40' GP", label: this.i18n.translate('TASKS.SIZE_40_GP') },
    { value: "40' HC", label: this.i18n.translate('TASKS.SIZE_40_HC') },
    { value: "45' HC", label: this.i18n.translate('TASKS.SIZE_45_HC') },
    { value: "20' OT", label: this.i18n.translate('TASKS.SIZE_20_OT') },
    { value: "40' RF", label: this.i18n.translate('TASKS.SIZE_40_RF') },
  ]);

  public readonly locationOptions = computed(() => [
    { value: 'GATE-01', label: this.i18n.translate('TASKS.LOC_GATE_01') },
    { value: 'GATE-02', label: this.i18n.translate('TASKS.LOC_GATE_02') },
    { value: 'GATE-03', label: this.i18n.translate('TASKS.LOC_GATE_03') },
    { value: 'BLOCK A / 02-05', label: this.i18n.translate('TASKS.LOC_BLOCK_A') },
    { value: 'BLOCK B / 06-03', label: this.i18n.translate('TASKS.LOC_BLOCK_B') },
    { value: 'BLOCK C / 04-02', label: this.i18n.translate('TASKS.LOC_BLOCK_C') },
    { value: 'BLOCK D / 01-04', label: this.i18n.translate('TASKS.LOC_BLOCK_D') },
    { value: 'BLOCK E / 03-06', label: this.i18n.translate('TASKS.LOC_BLOCK_E') },
    { value: 'BLOCK F / 01-01', label: this.i18n.translate('TASKS.LOC_BLOCK_F') },
    { value: 'INSPECT-BAY-1', label: this.i18n.translate('TASKS.LOC_INSPECT_BAY_1') },
    { value: 'RAIL-SIDING-01', label: this.i18n.translate('TASKS.LOC_RAIL_SIDING_01') },
  ]);

  public readonly equipmentOptions = computed(() => [
    { value: 'RS-07', label: this.i18n.translate('TASKS.EQ_OPT_RS07') },
    { value: 'RS-05', label: this.i18n.translate('TASKS.EQ_OPT_RS05') },
    { value: 'RS-01', label: this.i18n.translate('TASKS.EQ_OPT_RS01') },
    { value: 'RTG-01', label: this.i18n.translate('TASKS.EQ_OPT_RTG01') },
    { value: 'RTG-02', label: this.i18n.translate('TASKS.EQ_OPT_RTG02') },
    { value: 'RTG-03', label: this.i18n.translate('TASKS.EQ_OPT_RTG03') },
    { value: 'FLT-01', label: this.i18n.translate('TASKS.EQ_OPT_FLT01') },
    { value: 'FLT-02', label: this.i18n.translate('TASKS.EQ_OPT_FLT02') },
  ]);

  public readonly operatorOptions = computed(() => [
    { value: 'Ramesh Kumar', label: this.i18n.translate('TASKS.OP_RAMESH') },
    { value: 'Suresh Patel', label: this.i18n.translate('TASKS.OP_SURESH') },
    { value: 'Vikram Singh', label: this.i18n.translate('TASKS.OP_VIKRAM') },
    { value: 'Anil Deshmukh', label: this.i18n.translate('TASKS.OP_ANIL') },
    { value: 'Deepak Sharma', label: this.i18n.translate('TASKS.OP_DEEPAK') },
  ]);

  public readonly priorityOptions = computed<DropdownOption[]>(() => [
    { value: 'Critical', label: this.i18n.translate('TASKS.PRIO_OPT_CRITICAL') },
    { value: 'High', label: this.i18n.translate('TASKS.PRIO_OPT_HIGH') },
    { value: 'Medium', label: this.i18n.translate('TASKS.PRIO_OPT_MEDIUM') },
    { value: 'Low', label: this.i18n.translate('TASKS.PRIO_OPT_LOW') },
  ]);

  public readonly slaOptions = computed<DropdownOption[]>(() => [
    { value: 15, label: this.i18n.translate('TASKS.SLA_15_URGENT') },
    { value: 30, label: this.i18n.translate('TASKS.SLA_MINUTES', { min: 30 }) },
    { value: 45, label: this.i18n.translate('TASKS.SLA_45_STANDARD') },
    { value: 60, label: this.i18n.translate('TASKS.SLA_MINUTES', { min: 60 }) },
    { value: 90, label: this.i18n.translate('TASKS.SLA_MINUTES', { min: 90 }) },
  ]);

  public selectTaskType(type: TaskType): void {
    this.selectedTaskType.set(type);

    // Auto-populate sensible defaults based on task type
    if (type === 'Pickup' || type === 'Import') {
      this.fromLocation.set('GATE-01');
      this.toLocation.set('BLOCK C / 04-02');
      this.equipment.set('RS-07');
    } else if (type === 'Drop' || type === 'Export') {
      this.fromLocation.set('BLOCK A / 02-05');
      this.toLocation.set('GATE-02');
      this.equipment.set('RTG-03');
    } else if (type === 'Yard Move') {
      this.fromLocation.set('BLOCK B / 06-03');
      this.toLocation.set('BLOCK D / 01-04');
      this.equipment.set('FLT-02');
    } else if (type === 'Stack') {
      this.fromLocation.set('BLOCK D / 02-02');
      this.toLocation.set('BLOCK D / 05-03');
      this.equipment.set('RS-02');
    } else if (type === 'Gate Out') {
      this.fromLocation.set('BLOCK F / 01-01');
      this.toLocation.set('GATE-02');
      this.equipment.set('RS-01');
    } else if (type === 'Inspection') {
      this.fromLocation.set('BLOCK C / 02-01');
      this.toLocation.set('INSPECT-BAY-1');
      this.equipment.set('RS-07');
    }
  }

  public onBackdropClick(event: MouseEvent): void {
    if ((event.target as HTMLElement).classList.contains('modal-backdrop')) {
      this.close.emit();
    }
  }

  public submitTask(): void {
    const cNo = this.containerNo().trim().toUpperCase();
    if (!cNo) {
      this.errorMessage.set(this.i18n.translate('TASKS.CONTAINER_NO_REQUIRED'));
      return;
    }

    if (this.fromLocation() === this.toLocation()) {
      this.errorMessage.set(this.i18n.translate('TASKS.ORIGIN_DEST_DIFFERENT'));
      return;
    }

    this.errorMessage.set('');

    const formData: CreateTaskFormData = {
      taskType: this.selectedTaskType(),
      containerNo: cNo,
      sizeType: this.sizeType(),
      fromLocation: this.fromLocation(),
      toLocation: this.toLocation(),
      equipment: this.equipment(),
      operator: this.operator(),
      bookingNo: this.bookingNo().trim() || `BKGS-${Math.floor(100000 + Math.random() * 900000)}`,
      priority: this.priority(),
      slaMinutes: Number(this.slaMinutes()),
      cargoType: this.cargoType(),
      grossWeight: this.grossWeight(),
      sealNo: this.sealNo(),
      isHazardous: this.isHazardous(),
      notes: this.notes(),
    };

    this.taskCreated.emit(formData);
    this.resetForm();
    this.close.emit();
  }

  public resetForm(): void {
    this.containerNo.set('');
    this.bookingNo.set('');
    this.sealNo.set('');
    this.notes.set('');
    this.isHazardous.set(false);
    this.errorMessage.set('');
    this.selectTaskType('Pickup');
  }
}
