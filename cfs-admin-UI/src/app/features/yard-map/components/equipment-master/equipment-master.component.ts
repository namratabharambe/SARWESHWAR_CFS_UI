import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { Subscription } from 'rxjs';
import { FormsModule } from '@angular/forms';
import { EquipmentStore } from './equipment.store';
import { apiError } from 'app/features/tasks/task-store';
import {
  EquipmentRecord,
  DeviceHealth,
  EquipmentStatus,
  EquipmentType,
  EXACT_EQUIPMENT_MASTER_DATA,
} from './equipment-master.models';

import { PaginationComponent } from 'shared/components/molecules/pagination/pagination.component';
import { DeleteConfirmationModalComponent, SuccessNotificationModalComponent } from 'shared/components/molecules';
import { TranslatePipe } from 'shared/pipes';
import { LocalizationService } from 'app/core/services/localization.service';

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
    TranslatePipe,
  ],
  templateUrl: './equipment-master.component.html',
  styleUrls: ['./equipment-master.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EquipmentMasterComponent {
  public readonly viewOnMap = output<EquipmentRecord>();

  /** Admin > Equipment: a plain register, so the map-related columns and View on Map are hidden. */
  public readonly adminMode = input(false);


  // The page on screen: GET /equipment?Page=N&PageSize=10 (reloads on page / size change and after add / edit / delete).
  private readonly store = inject(EquipmentStore);
  private readonly i18n = inject(LocalizationService);
  public readonly equipmentList = signal<EquipmentRecord[]>([]);
  public readonly total = signal(0);
  private pageSub?: Subscription;
  private readonly unsub = inject(DestroyRef).onDestroy(() => this.pageSub?.unsubscribe());
  private readonly loadPage = effect(() => {
    const page = this.currentPage();
    const size = this.pageSize();
    this.store.changed();
    untracked(() => {
      this.pageSub?.unsubscribe();
      this.pageSub = this.store.page(page, size).subscribe({
        next: (r) => (this.equipmentList.set(r.items), this.total.set(r.total)),
        error: (err) => this.showToast(apiError(err, this.i18n.translate('YARD.EQUIP_LOAD_FAILED'))),
      });
    });
  });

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

  // The server already sent just this page; sorting applies within it.
  // ponytail: sort is per page; pass a sort param if the API gets one.
  public readonly paginatedEquipment = this.displayedEquipment;

  public selectTab(tab: FilterTabKey): void {
    this.selectedTab.set(tab);
    this.currentPage.set(1);
  }

  public healthClass(h?: DeviceHealth): string {
    const base = 'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ';
    return base + (h === 'Good' ? 'bg-emerald-50 border-emerald-200/70 text-emerald-700 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-300'
      : h === 'Warning' ? 'bg-amber-50 border-amber-200/70 text-amber-700 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-300'
      : h === 'Critical' ? 'bg-rose-50 border-rose-200/70 text-rose-700 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-300'
      : 'bg-slate-100 border-slate-200 text-slate-600 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300');
  }

  public healthIcon(h?: DeviceHealth): string {
    return h === 'Good' ? 'check_circle' : h === 'Warning' ? 'warning' : h === 'Critical' ? 'error' : 'help_outline';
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
    const rec: Partial<EquipmentRecord> = {
      equipmentId: this.modalEquipmentId(),
      type: this.modalType(),
      makeModel: this.modalMakeModel(),
      status: this.modalStatus(),
      currentLocation: this.modalCurrentLocation(),
      assignedOperator: this.modalOperator() || undefined,
    };
    const editing = this.editingId();
    const call = editing ? this.store.save(editing, rec) : this.store.add(rec);
    call.subscribe({
      next: () => {
        this.showToast(
          this.i18n.translate(editing ? 'YARD.EQUIP_UPDATED' : 'YARD.EQUIP_ADDED', { id: rec.equipmentId ?? '' })
        );
        this.isModalOpen.set(false);
      },
      error: (err) => this.showToast(apiError(err, this.i18n.translate('YARD.EQUIP_SAVE_FAILED'))),
    });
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
    this.store.remove(target.id).subscribe({
      next: () => {
        this.equipmentToDelete.set(null);
        this.deleteSuccessItem.set({ name: target.equipmentId, type: this.i18n.translate('YARD.EQUIPMENT_SINGLE') });
      },
      error: (err) => {
        this.equipmentToDelete.set(null);
        this.showToast(apiError(err, this.i18n.translate('YARD.EQUIP_REMOVE_FAILED')));
      },
    });
  }

  public equipStatusKey(status: string): string {
    switch (status) {
      case 'Active': return 'STATUS.ACTIVE';
      case 'In Service': return 'YARD.STATUS_IN_SERVICE';
      case 'Maintenance': return 'YARD.STATUS_MAINTENANCE';
      default: return 'STATUS.OFFLINE';
    }
  }

  public healthKey(health?: string): string {
    switch (health) {
      case 'Good': return 'YARD.HEALTH_GOOD';
      case 'Warning': return 'YARD.HEALTH_WARNING';
      case 'Critical': return 'YARD.HEALTH_CRITICAL';
      default: return 'YARD.HEALTH_UNKNOWN';
    }
  }

  private showToast(msg: string): void {
    this.toastMessage.set(msg);
    setTimeout(() => {
      this.toastMessage.set('');
    }, 3000);
  }
}
