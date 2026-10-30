import { CommonModule, DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  CategoryMasterRecord,
  EXACT_CATEGORY_MASTER_DATA,
  EXACT_YARD_ZONES_DATA,
  YardZoneRecord,
} from './zone-category-master.models';

import {
  DeleteConfirmationModalComponent,
  PaginationComponent,
  SuccessNotificationModalComponent,
} from 'shared/components/molecules';

@Component({
  selector: 'app-zone-category-master',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    DecimalPipe,
    PaginationComponent,
    DeleteConfirmationModalComponent,
    SuccessNotificationModalComponent,
  ],
  templateUrl: './zone-category-master.component.html',
  styleUrls: ['./zone-category-master.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ZoneCategoryMasterComponent {
  public readonly viewOnMap = output<YardZoneRecord>();

  // Sub Tab Selection: 'yard-zones' | 'category-master'
  public readonly activeSubTab = signal<'yard-zones' | 'category-master'>('yard-zones');

  // Zones list state
  public readonly zonesList = signal<YardZoneRecord[]>([...EXACT_YARD_ZONES_DATA]);

  // Categories list state
  public readonly categoriesList = signal<CategoryMasterRecord[]>([...EXACT_CATEGORY_MASTER_DATA]);

  // Pagination options
  public readonly pageSizeOptions = [5, 10, 20, 50];

  // Yard Zones Pagination
  public readonly currentZonesPage = signal<number>(1);
  public readonly zonesPageSize = signal<number>(10);
  public readonly paginatedZones = computed(() => {
    const list = this.zonesList();
    const p = this.currentZonesPage();
    const s = this.zonesPageSize();
    const start = (p - 1) * s;
    return list.slice(start, start + s);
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
    const list = this.categoriesList();
    const p = this.currentCategoriesPage();
    const s = this.categoriesPageSize();
    const start = (p - 1) * s;
    return list.slice(start, start + s);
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

  // Zone Modal State (Add / Edit)
  public readonly isZoneModalOpen = signal<boolean>(false);

  // Delete Confirmation State
  public readonly zoneToDelete = signal<YardZoneRecord | null>(null);
  public readonly categoryToDelete = signal<CategoryMasterRecord | null>(null);
  public readonly deleteSuccessItem = signal<{ name: string; type: string } | null>(null);
  public readonly editingZoneId = signal<string | null>(null);
  public readonly modalZoneId = signal<string>('');
  public readonly modalZoneName = signal<string>('');
  public readonly modalCategory = signal<string>('Import');
  public readonly modalColorHex = signal<string>('#1976D2');
  public readonly modalArea = signal<number>(45000);
  public readonly modalBlocks = signal<string>('A-01, A-02');
  public readonly modalStatus = signal<'Active' | 'Inactive'>('Active');

  // Category Modal State (Add / Edit)
  public readonly isCategoryModalOpen = signal<boolean>(false);
  public readonly editingCategoryId = signal<string | null>(null);
  public readonly modalCatCode = signal<string>('');
  public readonly modalCatName = signal<string>('');
  public readonly modalCatDesc = signal<string>('');
  public readonly modalCatColor = signal<string>('#1976D2');
  public readonly modalCatPriority = signal<'High' | 'Normal' | 'Low'>('Normal');
  public readonly modalCatStatus = signal<'Active' | 'Inactive'>('Active');

  // Available categories for dropdown
  public readonly categoryOptions = [
    { name: 'Import', color: '#1e88e5', bar: '#1976D2' },
    { name: 'Export', color: '#fbc02d', bar: '#fbc02d' },
    { name: 'Empty', color: '#e53935', bar: '#e53935' },
    { name: 'Hazard', color: '#f57c00', bar: '#f57c00' },
    { name: 'Reefer', color: '#29b6f6', bar: '#29b6f6' },
    { name: 'Hold', color: '#8e24aa', bar: '#8e24aa' },
    { name: 'Inspection', color: '#ec407a', bar: '#ec407a' },
    { name: 'Customs', color: '#fbc02d', bar: '#fbc02d' },
    { name: 'Dedicated', color: '#7b1fa2', bar: '#7b1fa2' },
  ];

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

  public viewZoneOnMap(zone: YardZoneRecord): void {
    this.closeActionMenu();
    this.viewOnMap.emit(zone);
  }

  // --- Zone Modal Handling ---
  public openAddZoneModal(): void {
    this.closeActionMenu();
    this.editingZoneId.set(null);
    this.modalZoneId.set('Z-' + Math.floor(100 + Math.random() * 900));
    this.modalZoneName.set('');
    this.modalCategory.set('Import');
    this.modalColorHex.set('#1976D2');
    this.modalArea.set(20000);
    this.modalBlocks.set('E-01');
    this.modalStatus.set('Active');
    this.isZoneModalOpen.set(true);
  }

  public editZone(zone: YardZoneRecord): void {
    this.closeActionMenu();
    this.editingZoneId.set(zone.id);
    this.modalZoneId.set(zone.zoneId);
    this.modalZoneName.set(zone.zoneName);
    this.modalCategory.set(zone.category);
    this.modalColorHex.set(zone.colorBarHex);
    this.modalArea.set(zone.area);
    this.modalBlocks.set(zone.blocks);
    this.modalStatus.set(zone.status);
    this.isZoneModalOpen.set(true);
  }

  public saveZoneModal(): void {
    const matchedCat = this.categoryOptions.find((c) => c.name === this.modalCategory()) || {
      name: this.modalCategory(),
      color: this.modalColorHex(),
      bar: this.modalColorHex(),
    };

    if (this.editingZoneId()) {
      // Edit existing
      const updated = this.zonesList().map((z) => {
        if (z.id === this.editingZoneId()) {
          return {
            ...z,
            zoneId: this.modalZoneId(),
            zoneName: this.modalZoneName() || this.modalZoneId(),
            category: this.modalCategory(),
            categoryDotColor: matchedCat.color,
            colorBarHex: this.modalColorHex(),
            area: this.modalArea(),
            blocks: this.modalBlocks(),
            status: this.modalStatus(),
          };
        }
        return z;
      });
      this.zonesList.set(updated);
      this.showToast(`Zone ${this.modalZoneId()} updated successfully`);
    } else {
      // Create new
      const newRec: YardZoneRecord = {
        id: String(Date.now()),
        zoneId: this.modalZoneId(),
        zoneName: this.modalZoneName() || this.modalZoneId(),
        category: this.modalCategory(),
        categoryDotColor: matchedCat.color,
        colorBarHex: this.modalColorHex(),
        area: this.modalArea(),
        blocks: this.modalBlocks(),
        status: this.modalStatus(),
      };
      this.zonesList.set([...this.zonesList(), newRec]);
      this.showToast(`New zone ${newRec.zoneId} created successfully`);
    }

    this.isZoneModalOpen.set(false);
  }

  public deleteZone(id: string): void {
    this.closeActionMenu();
    const zone = this.zonesList().find((z) => z.id === id);
    if (zone) {
      this.zoneToDelete.set(zone);
    }
  }

  public cancelDeleteZone(): void {
    this.zoneToDelete.set(null);
  }

  public confirmDeleteZone(): void {
    const zone = this.zoneToDelete();
    if (!zone) return;

    this.zonesList.update((list) => list.filter((z) => z.id !== zone.id));
    this.zoneToDelete.set(null);
    this.deleteSuccessItem.set({ name: zone.zoneId, type: 'Zone' });
  }

  // --- Category Modal Handling ---
  public openAddCategoryModal(): void {
    this.closeActionMenu();
    this.editingCategoryId.set(null);
    this.modalCatCode.set('CAT-' + Math.floor(100 + Math.random() * 900));
    this.modalCatName.set('');
    this.modalCatDesc.set('');
    this.modalCatColor.set('#1976D2');
    this.modalCatPriority.set('Normal');
    this.modalCatStatus.set('Active');
    this.isCategoryModalOpen.set(true);
  }

  public editCategory(cat: CategoryMasterRecord): void {
    this.closeActionMenu();
    this.editingCategoryId.set(cat.id);
    this.modalCatCode.set(cat.categoryCode);
    this.modalCatName.set(cat.categoryName);
    this.modalCatDesc.set(cat.description);
    this.modalCatColor.set(cat.colorHex);
    this.modalCatPriority.set(cat.priority);
    this.modalCatStatus.set(cat.status);
    this.isCategoryModalOpen.set(true);
  }

  public saveCategoryModal(): void {
    if (this.editingCategoryId()) {
      const updated = this.categoriesList().map((c) => {
        if (c.id === this.editingCategoryId()) {
          return {
            ...c,
            categoryCode: this.modalCatCode(),
            categoryName: this.modalCatName(),
            description: this.modalCatDesc(),
            colorHex: this.modalCatColor(),
            priority: this.modalCatPriority(),
            status: this.modalCatStatus(),
          };
        }
        return c;
      });
      this.categoriesList.set(updated);
      this.showToast(`Category ${this.modalCatName()} updated`);
    } else {
      const newCat: CategoryMasterRecord = {
        id: 'cat_' + Date.now(),
        categoryCode: this.modalCatCode(),
        categoryName: this.modalCatName(),
        description: this.modalCatDesc(),
        colorHex: this.modalCatColor(),
        priority: this.modalCatPriority(),
        associatedZonesCount: 0,
        status: this.modalStatus(),
      };
      this.categoriesList.set([...this.categoriesList(), newCat]);
      this.showToast(`Category ${newCat.categoryName} added`);
    }
    this.isCategoryModalOpen.set(false);
  }

  public deleteCategory(id: string): void {
    this.closeActionMenu();
    const cat = this.categoriesList().find((c) => c.id === id);
    if (cat) {
      this.categoryToDelete.set(cat);
    }
  }

  public cancelDeleteCategory(): void {
    this.categoryToDelete.set(null);
  }

  public confirmDeleteCategory(): void {
    const cat = this.categoryToDelete();
    if (!cat) return;

    this.categoriesList.update((list) => list.filter((c) => c.id !== cat.id));
    this.categoryToDelete.set(null);
    this.deleteSuccessItem.set({ name: cat.categoryName, type: 'Category' });
  }

  private showToast(msg: string): void {
    this.toastMessage.set(msg);
    setTimeout(() => {
      this.toastMessage.set('');
    }, 3000);
  }
}
