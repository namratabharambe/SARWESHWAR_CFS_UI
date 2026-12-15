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
import { LocationMasterRecord } from './location-master.models';
import { LocationEditComponent } from '../location-edit/location-edit.component';
import { PaginationComponent } from 'shared/components/molecules/pagination/pagination.component';
import { TranslatePipe } from 'shared/pipes';
import { LocalizationService } from 'app/core/services/localization.service';
import { dropSlots, slotUsage, SLOT_TIERS, tierName, YardMapService } from '../../yard-map.service';
import { ParkingSlot } from '../../yard-map.models';

/** Status of a slot from its tiers: all of G, 1, 2, 3 used = Occupied, some = Partially Occupied, none = Available. */
export function slotStatus(slot: Pick<ParkingSlot, 'status' | 'tiers'>): 'Occupied' | 'Partially Occupied' | 'Available' {
  const state = slotUsage(slot).state;
  return state === 'occupied' ? 'Occupied' : state === 'partial' ? 'Partially Occupied' : 'Available';
}

/**
 * The 40 ft slot a 20 ft slot belongs to, named as the yard map draws it: a 40 ft container lies on the even stack
 * between two odd slots (A-1-A + A-3-A = A-2-A). A slot holding a 40 ft container shows the one it is in; otherwise the
 * slot pairs with the next odd slot (as the map does for a 40 ft drop on an odd slot), or the previous one at the end of
 * the row. '-' when neither neighbour is on the map.
 */
export function fortyFootSlotOf(slot: Pick<ParkingSlot, 'name' | 'tiers'>, names: Set<string>): { block: string; pair: string; inUse: boolean } | null {
  const forty = slot.tiers?.find((x) => x.size === 40);
  const used = forty ? dropSlots(forty.location, 40) : null;
  if (used?.names.length === 2) return { block: used.block, pair: used.names.join(' + '), inUse: true };
  const own = dropSlots(slot.name ?? '');
  const m = /^([A-Z0-9]+)-(\d+)-([A-Z])/i.exec(slot.name ?? '');
  if (!own || !m || own.size !== 20) return null;
  const [bay, stack, row] = [m[1].toUpperCase(), Number(m[2]), m[3].toUpperCase()];
  const name = (n: number) => `${bay}-${n}-${row}`;
  for (const other of [stack + 2, stack - 2]) {
    if (other > 0 && names.has(name(other))) {
      const [lo, hi] = [Math.min(stack, other), Math.max(stack, other)];
      return { block: name(lo + 1), pair: `${name(lo)} + ${name(hi)}`, inUse: false };
    }
  }
  return null;
}

function mapParkingSlotToLocationRecord(slot: ParkingSlot, names: Set<string> = new Set()): LocationMasterRecord {
  const forty = fortyFootSlotOf(slot, names);
  const tiers = slot.tiers ?? [];
  const tierUse = Array.from({ length: SLOT_TIERS }, (_, level) => ({
    name: tierName(level),
    no: tiers.filter((x) => x.tier === level).map((x) => x.containerNo).join(', '),
  }));
  const used = tierUse.filter((x) => x.no);
  return {
    id: slot.id,
    location: slot.name || slot.code,
    block: slot.block || 'A',
    bay: slot.bay || '-',
    row: slot.row || '-',
    stack: slot.stackNumber != null ? slot.stackNumber : (slot.stack != null && slot.stack !== '' ? slot.stack : '-'),
    tier: used.length ? used.map((x) => x.name).join(', ') : '-',
    tierUse,
    fortySlot: forty?.block ?? '-',
    fortyPair: forty?.pair ?? '',
    fortyInUse: forty?.inUse ?? false,
    slotType: '-',
    capacity: '1 × 20',
    status: slotStatus(slot),
    occupied: used.length ? 'Yes' : 'No',
    assignedContainer: used.map((x) => x.no).join(', ') || undefined,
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
    TranslatePipe,
  ],
  templateUrl: './location-master.component.html',
  styleUrls: ['./location-master.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LocationMasterComponent {
  // Output event to notify parent (YardMapComponent) to focus on a location
  public readonly viewOnMap = output<LocationMasterRecord>();

  private readonly yardService = inject(YardMapService);
  private readonly i18n = inject(LocalizationService);

  // View state: 'list' (Location Master Table) | 'edit' (Location Create / Edit)
  public readonly activeView = signal<'list' | 'edit'>('list');
  public readonly selectedLocation = signal<LocationMasterRecord | null>(null);

  // Full dataset of locations from API
  public readonly allData = signal<LocationMasterRecord[]>([]);

  // Dropdown filter options populated dynamically from API slots
  public blockOptions: string[] = ['All Blocks'];
  public bayOptions: string[] = ['All Bays'];
  public rowOptions: string[] = ['All'];
  /** Tier filter: slots with a container on that tier. */
  public readonly tierOptions = ['All', 'G', '1', '2', '3'];
  public readonly capacityOptions = ['All', '1 × 20'];
  public readonly statusOptions = ['All', 'Occupied', 'Partially Occupied', 'Available'];

  // Collapsible Filters Panel State & Export Menu
  public readonly showFilters = signal<boolean>(false);
  public readonly showExportMenu = signal<boolean>(false);
  public readonly toastMessage = signal<string>('');

  // Row action menu: View Details, Edit Location, View on Yard Map
  public readonly openActionMenuId = signal<string | null>(null);
  public readonly viewingLocation = signal<LocationMasterRecord | null>(null);

  // Active filter signals (Committed)
  public readonly filterBlock = signal<string>('All Blocks');
  public readonly filterBay = signal<string>('All Bays');
  public readonly filterRow = signal<string>('All');
  public readonly filterTier = signal<string>('All');
  public readonly filterCapacity = signal<string>('All');
  public readonly filterStatus = signal<string>('All');

  // Draft filter signals (Inside Collapsible Filters Panel)
  public readonly draftBlock = signal<string>('All Blocks');
  public readonly draftBay = signal<string>('All Bays');
  public readonly draftRow = signal<string>('All');
  public readonly draftTier = signal<string>('All');
  public readonly draftCapacity = signal<string>('All');
  public readonly draftStatus = signal<string>('All');

  // Active filter count for badge indicator
  public readonly activeFilterCount = computed<number>(() => {
    let count = 0;
    if (this.filterBlock() !== 'All Blocks') count++;
    if (this.filterBay() !== 'All Bays') count++;
    if (this.filterRow() !== 'All') count++;
    if (this.filterTier() !== 'All') count++;
    if (this.filterCapacity() !== 'All') count++;
    if (this.filterStatus() !== 'All') count++;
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
      list = list.filter((r) => r.tierUse?.some((x) => x.name === tier && x.no));
    }

    const cap = this.filterCapacity();
    if (cap && cap !== 'All') {
      list = list.filter((r) => r.capacity === cap);
    }

    const stat = this.filterStatus();
    if (stat && stat !== 'All') {
      list = list.filter((r) => r.status === stat);
    }

    const search = this.appliedSearch().trim().toLowerCase();
    if (search) {
      list = list.filter(
        (r) =>
          r.location.toLowerCase().includes(search) ||
          (r.fortySlot ?? '').toLowerCase().includes(search) ||
          r.block.toLowerCase().includes(search) ||
          r.bay.toLowerCase().includes(search) ||
          r.row.toLowerCase().includes(search) ||
          (r.stack != null && String(r.stack).toLowerCase().includes(search)) ||
          r.capacity.toLowerCase().includes(search) ||
          r.status.toLowerCase().includes(search) ||
          (r.assignedContainer ?? '').toLowerCase().includes(search)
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
    this.yardService.watchLive?.(); // live data: reloads when containers are placed / moved, no Refresh click
    if (this.yardService.loadEventDrops) {
      this.yardService.loadEventDrops();
    } else {
      this.yardService.loadDrops();
    }
    this.populateDataFromSlots(this.yardService.placedSlots());

    // Reactively update whenever yardService.placedSlots() emits
    effect(() => {
      this.populateDataFromSlots(this.yardService.placedSlots());
    });

    // Ensure API endpoint api/parking-spots is called without wiping live yard-event placements
    this.yardService.loadParkingSpots().subscribe({
      next: () => {
        this.populateDataFromSlots(this.yardService.placedSlots());
      },
    });
  }

  private populateDataFromSlots(slots: ParkingSlot[]): void {
    const names = new Set((slots ?? []).map((s) => (s.name ?? '').trim().toUpperCase()));
    const mapped = (slots ?? []).map((s) => mapParkingSlotToLocationRecord(s, names));
    this.allData.set(mapped);

    const blocks = new Set<string>();
    const bays = new Set<string>();
    const rows = new Set<string>();
    for (const r of mapped) {
      if (r.block && r.block !== '-') blocks.add(r.block);
      if (r.bay && r.bay !== '-') bays.add(r.bay);
      if (r.row && r.row !== '-') rows.add(r.row);
    }
    this.blockOptions = ['All Blocks', ...Array.from(blocks).sort()];
    this.bayOptions = ['All Bays', ...Array.from(bays).sort()];
    this.rowOptions = ['All', ...Array.from(rows).sort()];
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
      this.draftCapacity.set(this.filterCapacity());
      this.draftStatus.set(this.filterStatus());
    }
    this.showFilters.update((v) => !v);
  }

  public applyFilters(): void {
    this.filterBlock.set(this.draftBlock());
    this.filterBay.set(this.draftBay());
    this.filterRow.set(this.draftRow());
    this.filterTier.set(this.draftTier());
    this.filterCapacity.set(this.draftCapacity());
    this.filterStatus.set(this.draftStatus());
    this.appliedSearch.set(this.searchQuery());
    this.currentPage.set(1);
  }

  public resetFilters(): void {
    this.draftBlock.set('All Blocks');
    this.draftBay.set('All Bays');
    this.draftRow.set('All');
    this.draftTier.set('All');
    this.draftCapacity.set('All');
    this.draftStatus.set('All');
    this.searchQuery.set('');

    this.filterBlock.set('All Blocks');
    this.filterBay.set('All Bays');
    this.filterRow.set('All');
    this.filterTier.set('All');
    this.filterCapacity.set('All');
    this.filterStatus.set('All');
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
      ['Location,40ft Slot,Block,Bay,Stack,Row,Tier,Capacity,Status,Containers']
        .concat(
          data.map(
            (r) =>
              `"${r.location}","${r.fortySlot ?? ''}","${r.block}","${r.bay}","${r.stack ?? ''}","${r.row}","${r.tier}","${r.capacity}","${r.status}","${r.assignedContainer ?? ''}"`,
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
        ? this.i18n.translate('YARD.EXPORTED_SELECTED_LOCATIONS', { count: selected.size })
        : this.i18n.translate('YARD.EXPORTED_LOCATIONS_CSV', {
            count: data.length,
            scope: this.i18n.translate(scope === 'page' ? 'COMMON.CURRENT_PAGE' : 'COMMON.ALL_DATA'),
          })
    );
  }

  public locationStatusKey(status: string): string {
    switch (status) {
      case 'All': return 'COMMON.ALL';
      case 'Occupied': return 'YARD.OCCUPIED';
      case 'Partially Occupied': return 'YARD.PARTIALLY_OCCUPIED';
      default: return 'YARD.AVAILABLE';
    }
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
