import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  CategoryMasterRecord,
  YardZoneRecord,
  ZONE_COLOR_PRESETS,
  categoryCodeOf,
  nextZoneId,
  zoneHasSlot,
} from './zone-category-master.models';
import { ZoneStore } from './zone-store.service';
import { ZonePreviewMapComponent } from './zone-preview-map.component';
import { stackOf } from '../utilization-heatmap/utilization-heatmap.models';
import { YardMapService } from '../../yard-map.service';

import {
  DeleteConfirmationModalComponent,
  PaginationComponent,
  SuccessNotificationModalComponent,
} from 'shared/components/molecules';
import { TranslatePipe } from 'shared/pipes';
import { LocalizationService } from 'app/core/services/localization.service';

/** Unique record id (two saves in the same millisecond must not share one). */
const byName = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

@Component({
  selector: 'app-zone-category-master',
  standalone: true,
  imports: [CommonModule, FormsModule, PaginationComponent, DeleteConfirmationModalComponent, SuccessNotificationModalComponent, ZonePreviewMapComponent, TranslatePipe],
  templateUrl: './zone-category-master.component.html',
  styleUrls: ['./zone-category-master.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ZoneCategoryMasterComponent {
  public readonly viewOnMap = output<YardZoneRecord>();

  public readonly store = inject(ZoneStore);
  private readonly yard = inject(YardMapService);
  private readonly i18n = inject(LocalizationService);

  public readonly colorPresets = ZONE_COLOR_PRESETS;

  // Sub Tab Selection: 'yard-zones' | 'category-master'
  public readonly activeSubTab = signal<'yard-zones' | 'category-master'>('yard-zones');

  public readonly zonesList = computed(() => [...this.store.zones()].sort((a, b) => byName(a.zoneId, b.zoneId)));
  public readonly categoriesList = this.store.categories;
  public readonly activeCategories = computed(() => this.categoriesList().filter((c) => c.status === 'Active'));

  /** Yard blocks and their stacks, from the parking spots on the map. */
  public readonly yardSlots = computed(() => this.yard.placedSlots());
  /** Zones other than the one in the form (drawn dashed on the form map). */
  public readonly otherZones = computed(() => this.store.zones().filter((z) => z.id !== this.editingZoneId()));
  public readonly blockOptions = computed(() =>
    [...new Set(this.yardSlots().map((s) => (s.block ?? '').trim().toUpperCase()).filter(Boolean))].sort(byName),
  );

  /** Slots covered by each zone (Slots column). */
  public readonly slotCount = computed(() => {
    const slots = this.yardSlots();
    return new Map(this.store.zones().map((z) => [z.id, slots.filter((s) => zoneHasSlot(z, s)).length]));
  });

  public categoryColor(name: string): string {
    return this.categoriesList().find((c) => c.categoryName === name)?.colorHex ?? '#94a3b8';
  }

  public zonesInCategory(name: string): number {
    const id = this.categoriesList().find((c) => c.categoryName === name)?.id;
    return this.store.zones().filter((z) => (id && z.categoryId === id) || z.category === name).length;
  }

  /** A save or delete is on its way to the API. */
  public readonly saving = signal(false);
  /** A delete the API refused (e.g. 409: category still used by zones). */
  public readonly errorBanner = signal('');

  constructor() {
    this.store.load();
  }

  public reload(): void {
    this.errorBanner.set('');
    this.store.ensureLoaded(true);
  }

  // Pagination options
  public readonly pageSizeOptions = [5, 10, 20, 50];

  // Yard Zones Pagination
  public readonly currentZonesPage = signal<number>(1);
  public readonly zonesPageSize = signal<number>(10);
  public readonly paginatedZones = computed(() => {
    const start = (this.currentZonesPage() - 1) * this.zonesPageSize();
    return this.zonesList().slice(start, start + this.zonesPageSize());
  });

  public setZonesPage(page: number | string): void {
    if (typeof page !== 'number') return;
    this.currentZonesPage.set(page);
  }

  public onZonesPageSizeChange(newSize: any): void {
    this.zonesPageSize.set(Number(newSize));
    this.currentZonesPage.set(1);
  }

  // Category Master Pagination
  public readonly currentCategoriesPage = signal<number>(1);
  public readonly categoriesPageSize = signal<number>(10);
  public readonly paginatedCategories = computed(() => {
    const start = (this.currentCategoriesPage() - 1) * this.categoriesPageSize();
    return this.categoriesList().slice(start, start + this.categoriesPageSize());
  });

  public setCategoriesPage(page: number | string): void {
    if (typeof page !== 'number') return;
    this.currentCategoriesPage.set(page);
  }

  public onCategoriesPageSizeChange(newSize: any): void {
    this.categoriesPageSize.set(Number(newSize));
    this.currentCategoriesPage.set(1);
  }

  // Action popover state
  public readonly openActionId = signal<string | null>(null);

  // Toast feedback message
  public readonly toastMessage = signal<string>('');
  public readonly formError = signal<string>('');

  // Delete Confirmation State
  public readonly zoneToDelete = signal<YardZoneRecord | null>(null);
  public readonly categoryToDelete = signal<CategoryMasterRecord | null>(null);
  public readonly deleteSuccessItem = signal<{ name: string; type: string } | null>(null);

  // Zone Modal State (Add / Edit)
  public readonly isZoneModalOpen = signal<boolean>(false);
  public readonly editingZoneId = signal<string | null>(null);
  public readonly modalZoneName = signal<string>('');
  public readonly modalCategory = signal<string>('');
  public readonly modalBlocks = signal<string[]>([]);
  public readonly modalStacks = signal<number[]>([]);
  public readonly modalShowColor = signal<boolean>(true);
  public readonly modalColorHex = signal<string>('#1976D2');
  public readonly modalStatus = signal<'Active' | 'Inactive'>('Active');
  /** Zone ID kept while editing (unless its first block changes); a new zone gets the next one of its first block. */
  private readonly originalZoneId = signal<string>('');
  private readonly originalFirstBlock = signal<string>('');

  /** Zone ID: the first selected block + the next free number (A-01, A-02 ...). */
  public readonly modalZoneId = computed(() => {
    const first = this.modalBlocks()[0] ?? '';
    if (!first) return '';
    if (this.editingZoneId() && first === this.originalFirstBlock()) return this.originalZoneId();
    return nextZoneId(first, this.store.zones(), this.editingZoneId());
  });

  /** Stack numbers of the selected blocks, 1, 3, 5 ... (a zone may cover only some stacks of a block). */
  public readonly stackOptions = computed(() => {
    const blocks = this.modalBlocks();
    const stacks = this.yardSlots().filter((s) => blocks.includes((s.block ?? '').trim().toUpperCase())).map((s) => stackOf(s));
    return [...new Set(stacks.filter((n): n is number => n != null))].sort((a, b) => a - b);
  });

  /** Slots the zone in the form will cover. */
  public readonly modalSlotCount = computed(() => {
    const zone = { blocks: this.modalBlocks(), stacks: this.modalStacks() };
    return this.yardSlots().filter((s) => zoneHasSlot(zone, s)).length;
  });

  // Category Modal State (Add / Edit)
  public readonly isCategoryModalOpen = signal<boolean>(false);
  public readonly editingCategoryId = signal<string | null>(null);
  public readonly modalCatCode = signal<string>('');
  public readonly modalCatName = signal<string>('');
  public readonly modalCatDesc = signal<string>('');
  public readonly modalCatColor = signal<string>('#1976D2');
  public readonly modalCatPriority = signal<'High' | 'Normal' | 'Low'>('Normal');
  public readonly modalCatStatus = signal<'Active' | 'Inactive'>('Active');

  public toggleActionMenu(id: string): void {
    this.openActionId.set(this.openActionId() === id ? null : id);
  }

  public closeActionMenu(): void {
    this.openActionId.set(null);
  }

  public viewZoneOnMap(zone: YardZoneRecord): void {
    this.closeActionMenu();
    this.viewOnMap.emit(zone);
  }

  /** Empty Yard Zones list: add a zone, or a category first when there is none. */
  public startFromEmpty(): void {
    if (this.activeCategories().length) return this.openAddZoneModal();
    this.activeSubTab.set('category-master');
    this.openAddCategoryModal();
  }

  // --- Zone Modal Handling ---
  public openAddZoneModal(): void {
    this.closeActionMenu();
    this.formError.set('');
    const firstCat = this.activeCategories()[0];
    this.editingZoneId.set(null);
    this.originalZoneId.set('');
    this.originalFirstBlock.set('');
    this.modalZoneName.set('');
    this.modalCategory.set(firstCat?.categoryName ?? '');
    this.modalBlocks.set([]);
    this.modalStacks.set([]);
    this.modalShowColor.set(true);
    this.modalColorHex.set(firstCat?.colorHex ?? ZONE_COLOR_PRESETS[0]);
    this.modalStatus.set('Active');
    this.isZoneModalOpen.set(true);
  }

  public editZone(zone: YardZoneRecord): void {
    this.closeActionMenu();
    this.formError.set('');
    this.editingZoneId.set(zone.id);
    this.originalZoneId.set(zone.zoneId);
    this.originalFirstBlock.set(zone.blocks[0] ?? '');
    this.modalZoneName.set(zone.zoneName);
    this.modalCategory.set(zone.category);
    this.modalBlocks.set([...zone.blocks]);
    this.modalStacks.set([...(zone.stacks ?? [])]);
    this.modalShowColor.set(!!zone.colorHex);
    this.modalColorHex.set(zone.colorHex || this.categoryColor(zone.category));
    this.modalStatus.set(zone.status);
    this.isZoneModalOpen.set(true);
  }

  /** Picking a category suggests its colour for the zone. */
  public onCategoryChange(name: string): void {
    this.modalCategory.set(name);
    const c = this.categoriesList().find((x) => x.categoryName === name);
    if (c?.colorHex) this.modalColorHex.set(c.colorHex);
  }

  public toggleBlock(block: string): void {
    const has = this.modalBlocks().includes(block);
    this.modalBlocks.set(has ? this.modalBlocks().filter((b) => b !== block) : [...this.modalBlocks(), block]);
    // Stacks that no longer belong to a selected block are dropped.
    const stacks = new Set(this.stackOptions());
    this.modalStacks.set(this.modalStacks().filter((n) => stacks.has(n)));
  }

  public toggleStack(stack: number): void {
    const has = this.modalStacks().includes(stack);
    this.modalStacks.set(has ? this.modalStacks().filter((n) => n !== stack) : [...this.modalStacks(), stack].sort((a, b) => a - b));
  }

  public saveZoneModal(): void {
    const name = this.modalZoneName().trim();
    if (!this.modalCategory()) return this.formError.set(this.i18n.translate('YARD.PICK_CATEGORY_FIRST'));
    if (!this.modalBlocks().length) return this.formError.set(this.i18n.translate('YARD.PICK_AT_LEAST_ONE_BLOCK'));
    if (!name) return this.formError.set(this.i18n.translate('YARD.ENTER_ZONE_NAME'));
    const color = this.modalColorHex().trim();
    if (this.modalShowColor() && !/^#[0-9a-f]{6}$/i.test(color)) return this.formError.set(this.i18n.translate('YARD.COLOUR_HEX_ERROR'));

    const cat = this.categoriesList().find((c) => c.categoryName === this.modalCategory());
    if (!cat) return this.formError.set(this.i18n.translate('YARD.PICK_CATEGORY_FIRST'));
    if (this.saving()) return;

    const editing = this.store.zones().find((z) => z.id === this.editingZoneId());
    const rec: YardZoneRecord = {
      id: editing?.id ?? '',
      zoneId: this.modalZoneId(),
      zoneName: name,
      categoryId: cat.id,
      category: cat.categoryName,
      colorHex: this.modalShowColor() ? color.toUpperCase() : '',
      blocks: [...this.modalBlocks()],
      stacks: [...this.modalStacks()],
      status: this.modalStatus(),
      createdAt: editing?.createdAt ?? Date.now(),
    };
    this.formError.set('');
    this.saving.set(true);
    this.store.saveZone(rec).subscribe({
      next: (saved) => {
        this.saving.set(false);
        this.showToast(this.i18n.translate(editing ? 'YARD.ZONE_UPDATED' : 'YARD.ZONE_CREATED', { id: saved.zoneId }));
        this.isZoneModalOpen.set(false);
      },
      error: (e: Error) => {
        this.saving.set(false);
        this.formError.set(e.message);
      },
    });
  }

  public deleteZone(id: string): void {
    this.closeActionMenu();
    const zone = this.store.zones().find((z) => z.id === id);
    if (zone) this.zoneToDelete.set(zone);
  }

  public cancelDeleteZone(): void {
    this.zoneToDelete.set(null);
  }

  public confirmDeleteZone(): void {
    const zone = this.zoneToDelete();
    if (!zone) return;
    if (this.saving()) return;
    this.saving.set(true);
    this.store.deleteZone(zone.id).subscribe({
      next: () => {
        this.saving.set(false);
        this.zoneToDelete.set(null);
        this.deleteSuccessItem.set({ name: zone.zoneId, type: this.i18n.translate('YARD.ZONE_SINGLE') });
      },
      error: (e: Error) => {
        this.saving.set(false);
        this.zoneToDelete.set(null);
        this.errorBanner.set(this.i18n.translate('YARD.ZONE_NOT_DELETED', { id: zone.zoneId, error: e.message }));
      },
    });
  }

  // --- Category Modal Handling ---
  public openAddCategoryModal(): void {
    this.closeActionMenu();
    this.formError.set('');
    this.editingCategoryId.set(null);
    this.modalCatCode.set('');
    this.modalCatName.set('');
    this.modalCatDesc.set('');
    this.modalCatColor.set(ZONE_COLOR_PRESETS[this.categoriesList().length % ZONE_COLOR_PRESETS.length]);
    this.modalCatPriority.set('Normal');
    this.modalCatStatus.set('Active');
    this.isCategoryModalOpen.set(true);
  }

  public editCategory(cat: CategoryMasterRecord): void {
    this.closeActionMenu();
    this.formError.set('');
    this.editingCategoryId.set(cat.id);
    this.modalCatCode.set(cat.categoryCode);
    this.modalCatName.set(cat.categoryName);
    this.modalCatDesc.set(cat.description);
    this.modalCatColor.set(cat.colorHex);
    this.modalCatPriority.set(cat.priority);
    this.modalCatStatus.set(cat.status);
    this.isCategoryModalOpen.set(true);
  }

  /** Typing the name fills the code (CAT-IMP for Import) until the code is typed by hand. */
  public onCategoryNameChange(name: string): void {
    const autoCode = categoryCodeOf(this.modalCatName());
    this.modalCatName.set(name);
    if (!this.modalCatCode() || this.modalCatCode() === autoCode) this.modalCatCode.set(categoryCodeOf(name));
  }

  public saveCategoryModal(): void {
    const name = this.modalCatName().trim();
    const code = this.modalCatCode().trim().toUpperCase();
    if (!name) return this.formError.set(this.i18n.translate('YARD.ENTER_CATEGORY_NAME'));
    if (!code) return this.formError.set(this.i18n.translate('YARD.ENTER_CATEGORY_CODE'));
    if (!/^#[0-9a-f]{6}$/i.test(this.modalCatColor().trim())) return this.formError.set(this.i18n.translate('YARD.COLOUR_HEX_ERROR'));
    const others = this.categoriesList().filter((c) => c.id !== this.editingCategoryId());
    if (others.some((c) => c.categoryName.toLowerCase() === name.toLowerCase())) return this.formError.set(this.i18n.translate('YARD.CATEGORY_NAME_EXISTS', { name }));
    if (others.some((c) => c.categoryCode === code)) return this.formError.set(this.i18n.translate('YARD.CATEGORY_CODE_USED', { code }));

    if (this.saving()) return;
    const editing = this.categoriesList().find((c) => c.id === this.editingCategoryId());
    const rec: CategoryMasterRecord = {
      id: editing?.id ?? '',
      categoryCode: code,
      categoryName: name,
      description: this.modalCatDesc().trim(),
      colorHex: this.modalCatColor().trim().toUpperCase(),
      priority: this.modalCatPriority(),
      status: this.modalCatStatus(),
    };
    this.formError.set('');
    this.saving.set(true);
    this.store.saveCategory(rec).subscribe({
      next: () => {
        this.saving.set(false);
        this.showToast(this.i18n.translate(editing ? 'YARD.CATEGORY_UPDATED' : 'YARD.CATEGORY_ADDED', { name }));
        this.isCategoryModalOpen.set(false);
      },
      error: (e: Error) => {
        this.saving.set(false);
        this.formError.set(e.message);
      },
    });
  }

  public deleteCategory(id: string): void {
    this.closeActionMenu();
    const cat = this.categoriesList().find((c) => c.id === id);
    if (!cat) return;
    const used = this.zonesInCategory(cat.categoryName);
    if (used) {
      this.showToast(
        this.i18n.translate(used > 1 ? 'YARD.CATEGORY_IN_USE_PLURAL' : 'YARD.CATEGORY_IN_USE_SINGULAR', {
          name: cat.categoryName,
          count: used,
        })
      );
      return;
    }
    this.categoryToDelete.set(cat);
  }

  public cancelDeleteCategory(): void {
    this.categoryToDelete.set(null);
  }

  public confirmDeleteCategory(): void {
    const cat = this.categoryToDelete();
    if (!cat) return;
    if (this.saving()) return;
    this.saving.set(true);
    this.store.deleteCategory(cat.id).subscribe({
      next: () => {
        this.saving.set(false);
        this.categoryToDelete.set(null);
        this.deleteSuccessItem.set({ name: cat.categoryName, type: this.i18n.translate('YARD.CATEGORY_SINGLE') });
      },
      error: (e: Error) => {
        this.saving.set(false);
        this.categoryToDelete.set(null);
        this.errorBanner.set(this.i18n.translate('YARD.CATEGORY_NOT_DELETED', { name: cat.categoryName, error: e.message }));
      },
    });
  }

  private showToast(msg: string): void {
    this.toastMessage.set(msg);
    setTimeout(() => this.toastMessage.set(''), 3000);
  }
}
