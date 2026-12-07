import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { InventoryComponent } from './inventory.component';
import { InventoryService } from 'shared/services/inventory.service';
import { InventoryApiService } from 'shared/services/inventory-api.service';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

describe('InventoryComponent', () => {
  let component: InventoryComponent;
  let fixture: ComponentFixture<InventoryComponent>;
  let inventoryService: InventoryService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [InventoryComponent],
      providers: [provideRouter([]), InventoryService],
    }).compileComponents();

    fixture = TestBed.createComponent(InventoryComponent);
    component = fixture.componentInstance;
    inventoryService = TestBed.inject(InventoryService);
    fixture.detectChanges();
  });

  it('should create InventoryComponent', () => {
    expect(component).toBeTruthy();
  });

  it('should filter containers by line', () => {
    inventoryService.updateFilter('shippingLine', 'MSK');
    const filtered = inventoryService.filteredContainers();
    expect(filtered.every((c) => c.line === 'MSK')).toBe(true);
  });

  it('adds a container through POST /inventory/containers, then reloads the table and cards', () => {
    const api = TestBed.inject(InventoryApiService);
    const post = vi.spyOn(api, 'addContainer').mockReturnValue(of({}));
    const page = vi.spyOn(inventoryService, 'loadPage').mockImplementation(() => {});
    const cards = vi.spyOn(inventoryService, 'loadOverview').mockImplementation(() => {});
    inventoryService.addInventory({ containerNo: 'MSCU1234567', sizeType: "40' HC", line: 'MSK', fullEmpty: 'Full', block: 'A', row: 'A', bay: '01', tier: 'G', yardStatus: 'In Yard' }).subscribe();
    expect(post).toHaveBeenCalledWith({ containerNo: 'MSCU1234567', sizeType: "40' HC", line: 'MSK', fullEmpty: 'Full', yardStatus: 'In Yard', yardSlot: { block: 'A', row: 'A', bay: '01', tier: 'G' } });
    expect(page).toHaveBeenCalled();
    expect(cards).toHaveBeenCalled();
  });

  it('has no selection checkboxes in the list', () => {
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('table input[type="checkbox"]')).toBeNull();
  });

  it('should filter containers when KPI card is selected', () => {
    inventoryService.containers.set([
      { id: 'c-1', containerNo: 'MSKU 123456 1', sizeType: "40' HC", line: 'MSK', fullEmpty: 'Full', cargoType: 'Import', currentLocation: 'In Yard', block: 'A', row: '01', bay: '01', tier: '01', yardStatus: 'In Yard', lastAction: 'Gated In', arrivalDate: new Date().toISOString(), lastUpdated: 'Today', daysInYard: 2, holds: '-' },
      { id: 'c-2', containerNo: 'MSKU 654321 2', sizeType: "20' GP", line: 'MSK', fullEmpty: 'Full', cargoType: 'Export', currentLocation: 'Gate Out', block: 'B', row: '02', bay: '02', tier: '02', yardStatus: 'Gate Out', lastAction: 'Gated Out', arrivalDate: new Date().toISOString(), lastUpdated: 'Today', daysInYard: 1, holds: '-' },
    ]);

    component.selectKpiCard('Total Gate In');
    expect(inventoryService.selectedKpiFilter()).toBe('Total Gate In');
    expect(inventoryService.filteredContainers().every((c) => c.lastAction === 'Gated In' || c.currentLocation !== 'Gate Out')).toBe(true);

    component.selectKpiCard('Total Gate In'); // Toggle off back to All
    expect(inventoryService.selectedKpiFilter()).toBe('All');
  });

  it('should include In Yard in status filter options and filter containers by In Yard', () => {
    const statusFilter = component.quickFilters().find((f) => f.key === 'status');
    expect(statusFilter).toBeDefined();
    expect(statusFilter?.options).toContain('In Yard');

    inventoryService.containers.set([
      { id: 'c-1', containerNo: 'MSKU 123456 1', sizeType: "40' HC", line: 'MSK', fullEmpty: 'Full', cargoType: 'Import', currentLocation: 'In Yard', block: 'A', row: '01', bay: '01', tier: '01', yardStatus: 'In Yard', lastAction: 'Gated In', arrivalDate: new Date().toISOString(), lastUpdated: 'Today', daysInYard: 2, holds: '-' },
      { id: 'c-2', containerNo: 'MSKU 654321 2', sizeType: "20' GP", line: 'MSK', fullEmpty: 'Full', cargoType: 'Export', currentLocation: 'Gate Out', block: 'B', row: '02', bay: '02', tier: '02', yardStatus: 'Gate Out', lastAction: 'Gated Out', arrivalDate: new Date().toISOString(), lastUpdated: 'Today', daysInYard: 1, holds: '-' },
    ]);

    inventoryService.setQuick('status', 'In Yard');
    const filtered = inventoryService.filteredContainers();
    expect(filtered.length).toBe(1);
    expect(filtered[0].id).toBe('c-1');
  });
});