import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  HostListener,
  inject,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  LocationMasterRecord,
  generateLocationMasterData,
} from './location-master.models';
import { LocationEditComponent } from '../location-edit/location-edit.component';
import { PaginationComponent } from 'shared/components/molecules/pagination/pagination.component';
import { DeleteConfirmationModalComponent, SuccessNotificationModalComponent } from 'shared/components/molecules';
import { YardMapService } from '../../yard-map.service';
import { ParkingSlot } from '../../yard-map.models';

function mapParkingSlotToLocationRecord(slot: ParkingSlot): LocationMasterRecord {
  return {
    id: slot.id,
    location: slot.name || slot.code,
    block: slot.block || 'A',
    bay: slot.bay || '-',
    row: slot.row || '-',
    stack: slot.stackNumber != null ? slot.stackNumber : (slot.stack != null && slot.stack !== '' ? slot.stack : '-'),
    tier: '-',
    slotType: '-',
    capacity: '1 × 20',
    status: '-',
    occupied: '-',
    assignedContainer: slot.containerNumber,
    centerLat: slot.lat,
    centerLng: slot.lng,
    maxTier: slot.maxTiers || 3,
    reeferSupport: slot.cargoType === 'Reefer',
    hazardSupport: slot.cargoType === 'Hazardous',
    laneRestriction: 'None',
    sizeCompatibility: { c20: true, c40: true, c45: false },
    area: 30,
    elevation: 0,
    vertices: (slot.polygonPoints || []).map((p, idx) => ({ id: idx + 1, lat: p.lat, lng: p.lng })),
    adjacentNorth: '',
    adjacentSouth: '',
    adjacentEast: '',
    adjacentWest: '',
  };
}

@Component({
  selector: 'app-location-master',
  standalone: true,
  imports: [
    FormsModule,
    LocationEditComponent,
    PaginationComponent,
    DeleteConfirmationModalComponent,
    SuccessNotificationModalComponent,
  ],
  templateUrl: './location-master.component.html',
  styleUrls: ['./location-master.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LocationMasterComponent {
  // Output event to notify parent (YardMapComponent) to focus on a location
  public readonly viewOnMap = output<LocationMasterRecord>();

  private readonly yardService = inject(YardMapService);

  // View state: 'list' (Location Master Table) | 'edit' (Location Create / Edit)
  public readonly activeView = signal<'list' | 'edit'>('list');
  public readonly selectedLocation = signal<LocationMasterRecord | null>(null);

  // Full dataset of locations from API
  public readonly allData = signal<LocationMasterRecord[]>([]);

  // Dropdown filter options
  public blockOptions: string[] = ['All Blocks', 'A', 'B', 'BX', 'C', 'CX', 'ED', 'D', 'E', 'EX', 'F', '14', 'G', 'H', 'I', 'HS'];
  public bayOptions: string[] = ['All Bays', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', '01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12', '13', '14', '15', '16', '17', '18'];
  public rowOptions: string[] = ['All', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', '01', '02', '03', '04', '05', '06'];
  public readonly tierOptions = ['All', '-'];
  public readonly slotTypeOptions = ['All Types', '-'];
  public readonly capacityOptions = ['All', '1 × 20'];
  public readonly statusOptions = ['All', '-'];
  public readonly occupiedOptions = ['All', '-'];

  // Collapsible Filters Panel State & Export Menu
  public readonly showFilters = signal<boolean>(false);
  public readonly showExportMenu = signal<boolean>(false);
  public readonly toastMessage = signal<string>('');

  // Row Action Dropdown Menu & Delete Confirmation Modal State
  public readonly openActionMenuId = signal<string | null>(null);
  public readonly locationToDelete = signal<LocationMasterRecord | null>(null);
  public readonly deleteSuccessItem = signal<{ name: string; type: string } | null>(null);

  // Modals for Actions: View Details, Assign Container, Block Location, View History
  public readonly viewingLocation = signal<LocationMasterRecord | null>(null);
  public readonly assigningLocation = signal<LocationMasterRecord | null>(null);
  public readonly assignForm = signal<{
    containerNo: string;
    containerType: string;
    weight: number;
    shippingLine: string;
  }>({
    containerNo: '',
    containerType: "1 x 40'",
    weight: 24.5,
    shippingLine: 'Maersk Line',
  });

  public readonly blockingLocation = signal<LocationMasterRecord | null>(null);
  public readonly blockReasonInput = signal<string>('Maintenance Required');
  public readonly blockNotesInput = signal<string>('');

  public readonly historyLocation = signal<LocationMasterRecord | null>(null);
  public readonly historyEvents = signal<
    Array<{
      id: string;
      timestamp: string;
      action: string;
      details: string;
      user: string;
      icon: string;
      badgeColor: string;
    }>
  >([]);

  // Active filter signals (Committed)
  public readonly filterBlock = signal<string>('All Blocks');
  public readonly filterBay = signal<string>('All Bays');
  public readonly filterRow = signal<string>('All');
  public readonly filterTier = signal<string>('All');
  public readonly filterSlotType = signal<string>('All Types');
  public readonly filterCapacity = signal<string>('All');
  public readonly filterStatus = signal<string>('All');
  public readonly filterOccupied = signal<string>('All');

  // Draft filter signals (Inside Collapsible Filters Panel)
  public readonly draftBlock = signal<string>('All Blocks');
  public readonly draftBay = signal<string>('All Bays');
  public readonly draftRow = signal<string>('All');
  public readonly draftTier = signal<string>('All');
  public readonly draftSlotType = signal<string>('All Types');
  public readonly draftCapacity = signal<string>('All');
  public readonly draftStatus = signal<string>('All');
  public readonly draftOccupied = signal<string>('All');

  // Active filter count for badge indicator
  public readonly activeFilterCount = computed<number>(() => {
    let count = 0;
    if (this.filterBlock() !== 'All Blocks') count++;
    if (this.filterBay() !== 'All Bays') count++;
    if (this.filterRow() !== 'All') count++;
    if (this.filterTier() !== 'All') count++;
    if (this.filterSlotType() !== 'All Types') count++;
    if (this.filterCapacity() !== 'All') count++;
    if (this.filterStatus() !== 'All') count++;
    if (this.filterOccupied() !== 'All') count++;
    return count;
  });

  // Search input & active search filter
  public readonly searchQuery = signal<string>('');
  public readonly appliedSearch = signal<string>('');

  // Column sorting
  public readonly sortField = signal<keyof LocationMasterRecord | null>(null);
  public readonly sortAsc = signal<boolean>(true);

  // Pagination
  public readonly currentPage = signal<number>(1);
  public readonly pageSize = signal<number>(10);
  public readonly pageSizeOptions = [10, 20, 50, 100];

  // Selection
  public readonly selectedIds = signal<Set<string>>(new Set<string>());

  // Computed filtered list
  public readonly filteredData = computed<LocationMasterRecord[]>(() => {
    let list = this.allData();

    const blk = this.filterBlock();
    if (blk && blk !== 'All Blocks') {
      list = list.filter((r) => r.block === blk);
    }

    const bay = this.filterBay();
    if (bay && bay !== 'All Bays') {
      list = list.filter((r) => r.bay === bay);
    }

    const row = this.filterRow();
    if (row && row !== 'All') {
      list = list.filter((r) => r.row === row);
    }

    const tier = this.filterTier();
    if (tier && tier !== 'All') {
      list = list.filter((r) => r.tier === tier);
    }

    const slotType = this.filterSlotType();
    if (slotType && slotType !== 'All Types') {
      list = list.filter((r) => r.slotType === slotType);
    }

    const cap = this.filterCapacity();
    if (cap && cap !== 'All') {
      list = list.filter((r) => r.capacity === cap);
    }

    const stat = this.filterStatus();
    if (stat && stat !== 'All') {
      list = list.filter((r) => r.status === stat);
    }

    const occ = this.filterOccupied();
    if (occ && occ !== 'All') {
      list = list.filter((r) => r.occupied === occ);
    }

    const search = this.appliedSearch().trim().toLowerCase();
    if (search) {
      list = list.filter(
        (r) =>
          r.location.toLowerCase().includes(search) ||
          r.block.toLowerCase().includes(search) ||
          r.bay.toLowerCase().includes(search) ||
          r.row.toLowerCase().includes(search) ||
          (r.stack != null && String(r.stack).toLowerCase().includes(search)) ||
          r.slotType.toLowerCase().includes(search) ||
          r.capacity.toLowerCase().includes(search)
      );
    }

    const sort = this.sortField();
    if (sort) {
      const isAsc = this.sortAsc();
      list = [...list].sort((a, b) => {
        const valA = a[sort];
        const valB = b[sort];
        return isAsc
          ? String(valA ?? '').localeCompare(String(valB ?? ''), undefined, { numeric: true })
          : String(valB ?? '').localeCompare(String(valA ?? ''), undefined, { numeric: true });
      });
    }

    return list;
  });

  public readonly totalCount = computed<number>(() => this.filteredData().length);

  public readonly totalPages = computed<number>(() => {
    const total = this.totalCount();
    const size = this.pageSize();
    return Math.max(1, Math.ceil(total / size));
  });

  public readonly pagedData = computed<LocationMasterRecord[]>(() => {
    const page = this.currentPage();
    const size = this.pageSize();
    const start = (page - 1) * size;
    return this.filteredData().slice(start, start + size);
  });

  public readonly startItemIndex = computed<number>(() => {
    if (this.totalCount() === 0) return 0;
    return (this.currentPage() - 1) * this.pageSize() + 1;
  });

  public readonly endItemIndex = computed<number>(() => {
    return Math.min(this.currentPage() * this.pageSize(), this.totalCount());
  });

  public readonly isAllCurrentPageSelected = computed<boolean>(() => {
    const paged = this.pagedData();
    if (paged.length === 0) return false;
    const set = this.selectedIds();
    return paged.every((r) => set.has(r.id));
  });

  public readonly paginationRange = computed<(number | string)[]>(() => {
    const current = this.currentPage();
    const total = this.totalPages();

    if (total <= 7) {
      return Array.from({ length: total }, (_, i) => i + 1);
    }

    if (current <= 4) {
      return [1, 2, 3, 4, 5, '...', total];
    }

    if (current >= total - 3) {
      return [1, '...', total - 4, total - 3, total - 2, total - 1, total];
    }

    return [1, '...', current - 1, current, current + 1, '...', total];
  });

  constructor() {
    const existing = this.yardService.placedSlots();
    if (existing && existing.length > 0) {
      this.populateDataFromSlots(existing);
    } else {
      this.allData.set(
        generateLocationMasterData().map((d) => ({
          ...d,
          stack: '-',
          tier: '-',
          slotType: '-',
          capacity: '1 × 20',
          status: '-',
          occupied: '-',
        }))
      );
    }

    // Reactively update whenever yardService.slots() emits
    effect(() => {
      const slots = this.yardService.placedSlots();
      if (slots && slots.length > 0) {
        this.populateDataFromSlots(slots);
      }
    });

    // Ensure API endpoint api/parking-spots is called
    this.yardService.loadParkingSpots().subscribe({
      next: (slots) => {
        if (slots && slots.length > 0) {
          this.populateDataFromSlots(slots);
        }
      },
    });
  }

  private populateDataFromSlots(slots: ParkingSlot[]): void {
    const mapped = slots.map(mapParkingSlotToLocationRecord);
    this.allData.set(mapped);

    const blocks = new Set<string>();
    const bays = new Set<string>();
    const rows = new Set<string>();
    for (const r of mapped) {
      if (r.block && r.block !== '-') blocks.add(r.block);
      if (r.bay && r.bay !== '-') bays.add(r.bay);
      if (r.row && r.row !== '-') rows.add(r.row);
    }
    if (blocks.size > 0) {
      this.blockOptions = ['All Blocks', ...Array.from(blocks).sort()];
    }
    if (bays.size > 0) {
      this.bayOptions = ['All Bays', ...Array.from(bays).sort()];
    }
    if (rows.size > 0) {
      this.rowOptions = ['All', ...Array.from(rows).sort()];
    }
  }

  public onSearchChange(val: string): void {
    this.searchQuery.set(val);
    this.appliedSearch.set(val);
    this.currentPage.set(1);
  }

  public toggleFilters(): void {
    if (!this.showFilters()) {
      // Sync drafts when opening
      this.draftBlock.set(this.filterBlock());
      this.draftBay.set(this.filterBay());
      this.draftRow.set(this.filterRow());
      this.draftTier.set(this.filterTier());
      this.draftSlotType.set(this.filterSlotType());
      this.draftCapacity.set(this.filterCapacity());
      this.draftStatus.set(this.filterStatus());
      this.draftOccupied.set(this.filterOccupied());
    }
    this.showFilters.update((v) => !v);
  }

  public applyFilters(): void {
    this.filterBlock.set(this.draftBlock());
    this.filterBay.set(this.draftBay());
    this.filterRow.set(this.draftRow());
    this.filterTier.set(this.draftTier());
    this.filterSlotType.set(this.draftSlotType());
    this.filterCapacity.set(this.draftCapacity());
    this.filterStatus.set(this.draftStatus());
    this.filterOccupied.set(this.draftOccupied());
    this.appliedSearch.set(this.searchQuery());
    this.currentPage.set(1);
  }

  public resetFilters(): void {
    this.draftBlock.set('All Blocks');
    this.draftBay.set('All Bays');
    this.draftRow.set('All');
    this.draftTier.set('All');
    this.draftSlotType.set('All Types');
    this.draftCapacity.set('All');
    this.draftStatus.set('All');
    this.draftOccupied.set('All');
    this.searchQuery.set('');

    this.filterBlock.set('All Blocks');
    this.filterBay.set('All Bays');
    this.filterRow.set('All');
    this.filterTier.set('All');
    this.filterSlotType.set('All Types');
    this.filterCapacity.set('All');
    this.filterStatus.set('All');
    this.filterOccupied.set('All');
    this.appliedSearch.set('');
    this.currentPage.set(1);
  }

  public exportData(scope: 'page' | 'all' = 'all'): void {
    this.showExportMenu.set(false);
    const selected = this.selectedIds();
    const hasSelection = selected.size > 0;
    const data = hasSelection
      ? this.allData().filter((r) => selected.has(r.id))
      : scope === 'page'
        ? this.pagedData()
        : this.filteredData();

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      ['Location,Block,Bay,Row,Tier,Slot Type,Capacity,Status,Occupied']
        .concat(
          data.map(
            (r) =>
              `"${r.location}","${r.block}","${r.bay}","${r.row}","${r.tier}","${r.slotType}","${r.capacity}","${r.status}","${r.occupied}"`,
          ),
        )
        .join('\n');

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    const downloadName = hasSelection
      ? `location-master-selected-${selected.size}-${new Date().toISOString().slice(0, 10)}.csv`
      : `location-master-${scope === 'page' ? 'current-page' : 'all'}-${new Date().toISOString().slice(0, 10)}.csv`;
    link.setAttribute('download', downloadName);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    this.showToast(
      hasSelection
        ? `Exported ${selected.size} selected location records.`
        : `Exported ${data.length} location records (${scope === 'page' ? 'current page' : 'all data'}) to CSV.`
    );
  }

  public showToast(msg: string): void {
    this.toastMessage.set(msg);
    setTimeout(() => {
      if (this.toastMessage() === msg) {
        this.toastMessage.set('');
      }
    }, 4000);
  }

  @HostListener('document:click', ['$event'])
  public onDocClick(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    if (this.showExportMenu() && !(target.closest('.export-container-relative') || target.closest('[aria-haspopup="menu"]') || target.closest('[role="menu"]'))) {
      this.showExportMenu.set(false);
    }
    if (this.openActionMenuId() && !target.closest('.action-cell')) {
      this.openActionMenuId.set(null);
    }
  }

  public toggleActionMenu(id: string): void {
    this.openActionMenuId.update((current) => (current === id ? null : id));
  }

  public closeActionMenu(): void {
    this.openActionMenuId.set(null);
  }

  public promptDeleteLocation(record: LocationMasterRecord): void {
    this.locationToDelete.set(record);
    this.openActionMenuId.set(null);
  }

  public cancelDeleteLocation(): void {
    this.locationToDelete.set(null);
  }

  public confirmDeleteLocation(): void {
    const target = this.locationToDelete();
    if (!target) return;

    this.allData.update((list) => list.filter((item) => item.id !== target.id));
    this.selectedIds.update((set) => {
      const next = new Set(set);
      next.delete(target.id);
      return next;
    });

    this.locationToDelete.set(null);
    this.deleteSuccessItem.set({ name: target.location, type: 'Location' });
  }

  public closeDeleteSuccess(): void {
    this.deleteSuccessItem.set(null);
  }

  // --- ACTION HANDLERS ---

  public openViewDetails(record: LocationMasterRecord): void {
    this.viewingLocation.set(record);
    this.openActionMenuId.set(null);
  }

  public closeViewDetails(): void {
    this.viewingLocation.set(null);
  }

  public openViewOnMap(record: LocationMasterRecord): void {
    this.openActionMenuId.set(null);
    this.viewOnMap.emit(record);
  }

  public openAssignContainer(record: LocationMasterRecord): void {
    const randomNum = Math.floor(100000 + Math.random() * 900000);
    const checkDigit = Math.floor(Math.random() * 9);
    this.assignForm.set({
      containerNo: `MSKU-${randomNum}-${checkDigit}`,
      containerType: record.capacity || "1 x 40'",
      weight: 22.4,
      shippingLine: 'Maersk Line',
    });
    this.assigningLocation.set(record);
    this.openActionMenuId.set(null);
  }

  public confirmAssignContainer(): void {
    const target = this.assigningLocation();
    if (!target) return;

    const form = this.assignForm();
    this.allData.update((list) =>
      list.map((item) =>
        item.id === target.id
          ? {
            ...item,
            status: 'Occupied',
            occupied: 'Yes',
            assignedContainer: form.containerNo,
          }
          : item
      )
    );

    this.showToast(`Container ${form.containerNo} assigned to location ${target.location}`);
    this.assigningLocation.set(null);
  }

  public closeAssignContainer(): void {
    this.assigningLocation.set(null);
  }

  public toggleBlockLocation(record: LocationMasterRecord): void {
    this.openActionMenuId.set(null);
    if (record.status === 'Blocked' || record.isBlocked) {
      // Unblock directly
      this.allData.update((list) =>
        list.map((item) =>
          item.id === record.id
            ? {
              ...item,
              status: 'Available',
              occupied: 'No',
              isBlocked: false,
              blockReason: undefined,
            }
            : item
        )
      );
      this.showToast(`Location ${record.location} has been unblocked and set to Available`);
    } else {
      // Open Block confirmation modal
      this.blockReasonInput.set('Maintenance Required');
      this.blockNotesInput.set('');
      this.blockingLocation.set(record);
    }
  }

  public confirmBlockLocation(): void {
    const target = this.blockingLocation();
    if (!target) return;

    const reason = this.blockReasonInput();
    this.allData.update((list) =>
      list.map((item) =>
        item.id === target.id
          ? {
            ...item,
            status: 'Blocked',
            isBlocked: true,
            blockReason: reason,
          }
          : item
      )
    );

    this.showToast(`Location ${target.location} has been blocked (${reason})`);
    this.blockingLocation.set(null);
  }

  public closeBlockLocation(): void {
    this.blockingLocation.set(null);
  }

  public openHistory(record: LocationMasterRecord): void {
    this.openActionMenuId.set(null);
    const assigned = record.assignedContainer || (record.status === 'Occupied' ? 'MSKU-894102-3' : 'None');
    this.historyEvents.set([
      {
        id: '1',
        timestamp: '29 Oct 2026 14:15',
        action: 'Status Verification',
        details: `Slot status verified as ${record.status}. Operational check passed.`,
        user: 'YardOps Inspector',
        icon: 'verified',
        badgeColor: 'emerald',
      },
      {
        id: '2',
        timestamp: '28 Oct 2026 18:30',
        action: 'Container Movement',
        details: record.status === 'Occupied' ? `Placed container ${assigned}` : `Relocated container from slot`,
        user: 'RTG Crane 02',
        icon: 'swap_horiz',
        badgeColor: 'blue',
      },
      {
        id: '3',
        timestamp: '26 Oct 2026 09:45',
        action: 'Slot Inspection',
        details: `Periodic bay slot structural and surface inspection verified.`,
        user: 'Safety Engineer (Prasad K.)',
        icon: 'fact_check',
        badgeColor: 'purple',
      },
      {
        id: '4',
        timestamp: '23 Oct 2026 11:20',
        action: 'Slot Allocation',
        details: `Slot registered in Yard Block ${record.block}, Bay ${record.bay}.`,
        user: 'Yard Administrator',
        icon: 'add_task',
        badgeColor: 'slate',
      },
    ]);
    this.historyLocation.set(record);
  }

  public closeHistory(): void {
    this.historyLocation.set(null);
  }

  public toggleSort(field: keyof LocationMasterRecord): void {
    if (this.sortField() === field) {
      this.sortAsc.update((asc) => !asc);
    } else {
      this.sortField.set(field);
      this.sortAsc.set(true);
    }
  }

  public setPage(page: number | string): void {
    if (typeof page !== 'number') return;
    if (page >= 1 && page <= this.totalPages()) {
      this.currentPage.set(page);
    }
  }

  public onPageSizeChange(newSize: any): void {
    this.pageSize.set(Number(newSize));
    this.currentPage.set(1);
  }

  public toggleSelectAll(event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    const currentPaged = this.pagedData();
    const newSet = new Set(this.selectedIds());
    if (checked) {
      currentPaged.forEach((r) => newSet.add(r.id));
    } else {
      currentPaged.forEach((r) => newSet.delete(r.id));
    }
    this.selectedIds.set(newSet);
  }

  public toggleSelectRow(id: string): void {
    const newSet = new Set(this.selectedIds());
    if (newSet.has(id)) {
      newSet.delete(id);
    } else {
      newSet.add(id);
    }
    this.selectedIds.set(newSet);
  }

  public isRowSelected(id: string): boolean {
    return this.selectedIds().has(id);
  }

  public onLocationClick(record: LocationMasterRecord): void {
    this.selectedLocation.set(record);
    this.activeView.set('edit');
  }

  public onEditCancelled(): void {
    this.activeView.set('list');
  }

  public onEditSaved(updated: LocationMasterRecord): void {
    const list = this.allData().map((item) => (item.id === updated.id ? updated : item));
    this.allData.set(list);
    this.activeView.set('list');
  }
}
