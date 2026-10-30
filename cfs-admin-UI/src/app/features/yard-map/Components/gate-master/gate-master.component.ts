import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  EXACT_GATE_MASTER_DATA,
  GateDirection,
  GateMasterRecord,
  GateStatus,
} from './gate-master.models';

import { DeleteConfirmationModalComponent, SuccessNotificationModalComponent } from 'shared/components/molecules';

@Component({
  selector: 'app-gate-master',
  standalone: true,
  imports: [CommonModule, FormsModule, DeleteConfirmationModalComponent, SuccessNotificationModalComponent],
  templateUrl: './gate-master.component.html',
  styleUrls: ['./gate-master.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GateMasterComponent {
  public readonly back = output<void>();
  public readonly viewOnMap = output<GateMasterRecord>();

  // Gate list
  public readonly gates = signal<GateMasterRecord[]>([...EXACT_GATE_MASTER_DATA]);

  // Toast feedback
  public readonly toastMessage = signal<string>('');

  // Actions Dropdown Menu
  public readonly activeActionMenuId = signal<string | null>(null);

  // Modal State (Add / Edit)
  public readonly isModalOpen = signal<boolean>(false);
  public readonly modalMode = signal<'add' | 'edit'>('add');
  public readonly editingGateId = signal<string | null>(null);

  // Modal Form State
  public readonly formGateId = signal<string>('');
  public readonly formDirection = signal<GateDirection>('IN');
  public readonly formLane = signal<string>('Lane 1');
  public readonly formOcrDevices = signal<string>('2 devices');
  public readonly formDigitalBoard = signal<string>('DB-01');
  public readonly formAlarm = signal<boolean>(true);
  public readonly formStatus = signal<GateStatus>('Active');
  public readonly gateToDelete = signal<GateMasterRecord | null>(null);
  public readonly deleteSuccessItem = signal<{ name: string; type: string } | null>(null);

  @HostListener('document:click', ['$event'])
  public onDocumentClick(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    if (!target.closest('.action-menu-trigger') && !target.closest('.action-dropdown-box')) {
      this.activeActionMenuId.set(null);
    }
  }

  public triggerToast(msg: string): void {
    this.toastMessage.set(msg);
    setTimeout(() => {
      if (this.toastMessage() === msg) {
        this.toastMessage.set('');
      }
    }, 3000);
  }

  // Toggle Alarm directly via switch
  public toggleAlarm(gate: GateMasterRecord, event: Event): void {
    event.stopPropagation();
    const newAlarmState = !gate.alarm;
    this.gates.update((list) =>
      list.map((g) => (g.id === gate.id ? { ...g, alarm: newAlarmState } : g))
    );
    this.triggerToast(
      `Alarm ${newAlarmState ? 'ENABLED' : 'DISABLED'} for Gate ${gate.gateId}`
    );
  }

  // Action Menu toggler
  public toggleActionMenu(id: string, event: Event): void {
    event.stopPropagation();
    if (this.activeActionMenuId() === id) {
      this.activeActionMenuId.set(null);
    } else {
      this.activeActionMenuId.set(id);
    }
  }

  public closeActionMenu(): void {
    this.activeActionMenuId.set(null);
  }

  // Open Add Modal
  public openAddModal(): void {
    this.modalMode.set('add');
    this.editingGateId.set(null);
    const nextNum = (this.gates().length + 1).toString().padStart(2, '0');
    this.formGateId.set(`G${nextNum}`);
    this.formDirection.set('IN');
    this.formLane.set('Lane 1');
    this.formOcrDevices.set('2 devices');
    this.formDigitalBoard.set(`DB-${nextNum}`);
    this.formAlarm.set(true);
    this.formStatus.set('Active');
    this.isModalOpen.set(true);
  }

  // Open Edit Modal
  public openEditModal(gate: GateMasterRecord): void {
    this.modalMode.set('edit');
    this.editingGateId.set(gate.id);
    this.formGateId.set(gate.gateId);
    this.formDirection.set(gate.direction);
    this.formLane.set(gate.lane);
    this.formOcrDevices.set(gate.ocrDevices);
    this.formDigitalBoard.set(gate.digitalBoard);
    this.formAlarm.set(gate.alarm);
    this.formStatus.set(gate.status);
    this.activeActionMenuId.set(null);
    this.isModalOpen.set(true);
  }

  public closeModal(): void {
    this.isModalOpen.set(false);
  }

  // Save Modal Form
  public saveGate(): void {
    const gateIdVal = this.formGateId().trim().toUpperCase();
    if (!gateIdVal) {
      this.triggerToast('Please provide a valid Gate ID');
      return;
    }

    if (this.modalMode() === 'add') {
      const newGate: GateMasterRecord = {
        id: Date.now().toString(),
        gateId: gateIdVal,
        direction: this.formDirection(),
        lane: this.formLane().trim() || 'Lane 1',
        ocrDevices: this.formOcrDevices().trim() || '2 devices',
        digitalBoard: this.formDigitalBoard().trim() || 'DB-01',
        alarm: this.formAlarm(),
        status: this.formStatus(),
        lat: 18.9048,
        lng: 73.0452,
      };
      this.gates.update((list) => [...list, newGate]);
      this.triggerToast(`New Gate ${gateIdVal} added successfully`);
    } else {
      const editId = this.editingGateId();
      this.gates.update((list) =>
        list.map((g) =>
          g.id === editId
            ? {
                ...g,
                gateId: gateIdVal,
                direction: this.formDirection(),
                lane: this.formLane().trim(),
                ocrDevices: this.formOcrDevices().trim(),
                digitalBoard: this.formDigitalBoard().trim(),
                alarm: this.formAlarm(),
                status: this.formStatus(),
              }
            : g
        )
      );
      this.triggerToast(`Gate ${gateIdVal} updated successfully`);
    }

    this.isModalOpen.set(false);
  }

  // Toggle Status
  public toggleGateStatus(gate: GateMasterRecord): void {
    const nextStatus: GateStatus = gate.status === 'Active' ? 'Inactive' : 'Active';
    this.gates.update((list) =>
      list.map((g) => (g.id === gate.id ? { ...g, status: nextStatus } : g))
    );
    this.activeActionMenuId.set(null);
    this.triggerToast(`Gate ${gate.gateId} marked as ${nextStatus}`);
  }

  // Delete Gate
  public deleteGate(gate: GateMasterRecord): void {
    this.gateToDelete.set(gate);
    this.activeActionMenuId.set(null);
  }

  public cancelDeleteGate(): void {
    this.gateToDelete.set(null);
  }

  public confirmDeleteGate(): void {
    const gate = this.gateToDelete();
    if (!gate) return;

    this.gates.update((list) => list.filter((g) => g.id !== gate.id));
    this.gateToDelete.set(null);
    this.deleteSuccessItem.set({ name: gate.gateId, type: 'Gate' });
  }

  // Navigate / View on Map
  public onGateClick(gate: GateMasterRecord): void {
    this.viewOnMap.emit(gate);
  }
}
