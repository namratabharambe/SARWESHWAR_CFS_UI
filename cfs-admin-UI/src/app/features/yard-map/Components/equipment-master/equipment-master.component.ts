import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { EquipmentStore } from './equipment.store';
import {
  EquipmentRecord,
  EquipmentStatus,
  EquipmentType,
  EXACT_EQUIPMENT_MASTER_DATA,
} from './equipment-master.models';

import { PaginationComponent } from 'shared/components/molecules/pagination/pagination.component';
import { DeleteConfirmationModalComponent, SuccessNotificationModalComponent } from 'shared/components/molecules';

type FilterTabKey =
  | 'All'
  | 'Reach Stackers'
  | 'RTGs'
  | 'Forklifts'
  | 'Tablets'
  | 'EdgeBox'
  | 'GPS Devices'
  | 'OCR Cameras';

@Component({
  selector: 'app-equipment-master',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    PaginationComponent,
    DeleteConfirmationModalComponent,
    SuccessNotificationModalComponent,
  ],
  templateUrl: './equipment-master.component.html',
  styleUrls: ['./equipment-master.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EquipmentMasterComponent {
  public readonly viewOnMap = output<EquipmentRecord>();

  /** Admin > Equipment: a plain register, so the map-related columns and View on Map are hidden. */
  public readonly adminMode = input(false);


  // Full equipment master list
  public readonly equipmentList = inject(EquipmentStore).equipmentList;

  // Delete Confirmation & Success State
  public readonly equipmentToDelete = signal<EquipmentRecord | null>(null);
  public readonly deleteSuccessItem = signal<{ name: string; type: string } | null>(null);

  // Selected filter tab
  public readonly selectedTab = signal<FilterTabKey>('All');

  // Sorting
  public readonly sortColumn = signal<keyof EquipmentRecord>('lastUpdate');
  public readonly sortDirection = signal<'asc' | 'desc'>('desc');

  // Pagination matching Gate Events
  public readonly currentPage = signal<number>(1);
  public readonly pageSize = signal<number>(10);
  public readonly pageSizeOptions = [10, 20, 50, 100];

  // Action popover state
  public readonly openActionId = signal<string | null>(null);

  // Toast feedback
  public readonly toastMessage = signal<string>('');

  // Add / Edit Modal State
  public readonly isModalOpen = signal<boolean>(false);
  public readonly editingId = signal<string | null>(null);
  public readonly modalEquipmentId = signal<string>('');
  public readonly modalType = signal<EquipmentType>('Reach Stacker');
  public readonly modalMakeModel = signal<string>('');
  public readonly modalStatus = signal<EquipmentStatus>('Active');
  public readonly modalCurrentLocation = signal<string>('A-01');
  public readonly modalOperator = signal<string>('');

  // Available Equipment Types & Statuses
  public readonly typeOptions: EquipmentType[] = [
    'Reach Stacker',
    'RTG',
    'Forklift',
    'Tablet',
    'EdgeBox',
    'GPS Device',
    'OCR Camera',
  ];

  public readonly statusOptions: EquipmentStatus[] = ['Active', 'In Service', 'Maintenance', 'Offline'];

  // Category counts computed dynamically
  public readonly tabCounts = computed(() => {
    const list = this.equipmentList();
    return {
      all: list.length,
      reachStackers: list.filter((e) => e.type === 'Reach Stacker').length,
      rtgs: list.filter((e) => e.type === 'RTG').length,
      forklifts: list.filter((e) => e.type === 'Forklift').length,
      tablets: list.filter((e) => e.type === 'Tablet').length,
      edgeBox: list.filter((e) => e.type === 'EdgeBox').length,
      gpsDevices: list.filter((e) => e.type === 'GPS Device').length,
      ocrCameras: list.filter((e) => e.type === 'OCR Camera').length,
    };
  });

  // Filtered and sorted equipment
  public readonly displayedEquipment = computed(() => {
    const tab = this.selectedTab();
    let list = this.equipmentList();

    if (tab === 'Reach Stackers') list = list.filter((e) => e.type === 'Reach Stacker');
    else if (tab === 'RTGs') list = list.filter((e) => e.type === 'RTG');
    else if (tab === 'Forklifts') list = list.filter((e) => e.type === 'Forklift');
    else if (tab === 'Tablets') list = list.filter((e) => e.type === 'Tablet');
    else if (tab === 'EdgeBox') list = list.filter((e) => e.type === 'EdgeBox');
    else if (tab === 'GPS Devices') list = list.filter((e) => e.type === 'GPS Device');
    else if (tab === 'OCR Cameras') list = list.filter((e) => e.type === 'OCR Camera');

    const col = this.sortColumn();
    const dir = this.sortDirection();

    return [...list].sort((a, b) => {
      const valA = (a[col] ?? '').toString().toLowerCase();
      const valB = (b[col] ?? '').toString().toLowerCase();
      const cmp = valA.localeCompare(valB, undefined, { numeric: true });
      return dir === 'asc' ? cmp : -cmp;
    });
  });

  // Paginated equipment slice
  public readonly paginatedEquipment = computed(() => {
    const list = this.displayedEquipment();
    const page = this.currentPage();
    const size = this.pageSize();
    const start = (page - 1) * size;
    return list.slice(start, start + size);
  });

  public selectTab(tab: FilterTabKey): void {
    this.selectedTab.set(tab);
    this.currentPage.set(1);
  }

  public setSort(column: keyof EquipmentRecord): void {
    if (this.sortColumn() === column) {
      this.sortDirection.set(this.sortDirection() === 'asc' ? 'desc' : 'asc');
    } else {
      this.sortColumn.set(column);
      this.sortDirection.set('asc');
    }
    this.currentPage.set(1);
  }

  public setPage(page: number | string): void {
    if (typeof page !== 'number') return;
    this.currentPage.set(page);
  }

  public onPageSizeChange(newSize: any): void {
    this.pageSize.set(Number(newSize));
    this.currentPage.set(1);
  }

  public toggleActionMenu(id: string): void {
    if (this.openActionId() === id) {
      this.openActionId.set(null);
    } else {
      this.openActionId.set(id);
    }
  }

  public closeActionMenu(): void {
    this.openActionId.set(null);
  }

  public onViewOnMap(equip: EquipmentRecord): void {
    this.closeActionMenu();
    this.viewOnMap.emit(equip);
  }

  public openAddModal(): void {
    this.closeActionMenu();
    this.editingId.set(null);
    this.modalEquipmentId.set('EQ-' + Math.floor(100 + Math.random() * 900));
    this.modalType.set('Reach Stacker');
    this.modalMakeModel.set('Kalmar DRG450');
    this.modalStatus.set('Active');
    this.modalCurrentLocation.set('A-01');
    this.modalOperator.set('');
    this.isModalOpen.set(true);
  }

  public editEquipment(equip: EquipmentRecord): void {
    this.closeActionMenu();
    this.editingId.set(equip.id);
    this.modalEquipmentId.set(equip.equipmentId);
    this.modalType.set(equip.type);
    this.modalMakeModel.set(equip.makeModel);
    this.modalStatus.set(equip.status);
    this.modalCurrentLocation.set(equip.currentLocation);
    this.modalOperator.set(equip.assignedOperator || '');
    this.isModalOpen.set(true);
  }

  public saveModal(): void {
    const now = new Date();
    const formattedDate = `${now.getDate()} ${now.toLocaleString('default', { month: 'short' })} ${now.getFullYear()} ${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;

    if (this.editingId()) {
      const updated = this.equipmentList().map((e) => {
        if (e.id === this.editingId()) {
          return {
            ...e,
            equipmentId: this.modalEquipmentId(),
            type: this.modalType(),
            makeModel: this.modalMakeModel(),
            status: this.modalStatus(),
            currentLocation: this.modalCurrentLocation(),
            assignedOperator: this.modalOperator() || e.assignedOperator,
            lastUpdate: formattedDate,
          };
        }
        return e;
      });
      this.equipmentList.set(updated);
      this.showToast(`Equipment ${this.modalEquipmentId()} updated successfully`);
    } else {
      const newRec: EquipmentRecord = {
        id: 'eq_' + Date.now(),
        equipmentId: this.modalEquipmentId(),
        type: this.modalType(),
        makeModel: this.modalMakeModel(),
        status: this.modalStatus(),
        currentLocation: this.modalCurrentLocation(),
        assignedOperator: this.modalOperator(),
        lastUpdate: formattedDate,
      };
      this.equipmentList.set([newRec, ...this.equipmentList()]);
      this.showToast(`New equipment ${newRec.equipmentId} added successfully`);
    }

    this.isModalOpen.set(false);
  }

  public deleteEquipment(id: string): void {
    this.closeActionMenu();
    const target = this.equipmentList().find((e) => e.id === id);
    if (target) {
      this.equipmentToDelete.set(target);
    }
  }

  public cancelDeleteEquipment(): void {
    this.equipmentToDelete.set(null);
  }

  public confirmDeleteEquipment(): void {
    const target = this.equipmentToDelete();
    if (!target) return;

    this.equipmentList.update((list) => list.filter((e) => e.id !== target.id));
    this.equipmentToDelete.set(null);
    this.deleteSuccessItem.set({ name: target.equipmentId, type: 'Equipment' });
  }

  private showToast(msg: string): void {
    this.toastMessage.set(msg);
    setTimeout(() => {
      this.toastMessage.set('');
    }, 3000);
  }
}
