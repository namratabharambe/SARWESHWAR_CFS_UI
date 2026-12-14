import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TaskService } from 'shared/services/task.service';
import { CreateTaskFormData, TaskItem, TaskPriority, TaskStatus, TaskType } from 'shared/types/task/task.interface';
import { CreateTaskModalComponent } from './components/create-task-modal/create-task-modal.component';
import { TaskDetailPanelComponent } from './components/task-detail-panel/task-detail-panel.component';
import { TaskQueueViewComponent } from './components/task-queue-view/task-queue-view.component';

import { DatePickerComponent } from 'shared/components/molecules/date-picker/date-picker.component';
import { DropdownComponent } from 'shared/components/molecules/dropdown/dropdown.component';
import { PaginationComponent } from 'shared/components/molecules/pagination/pagination.component';
import { LocalizationService } from 'app/core/services/localization.service';
import { TranslatePipe } from 'shared/pipes';

@Component({
  selector: 'app-tasks',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    TaskDetailPanelComponent,
    CreateTaskModalComponent,
    TaskQueueViewComponent,
    DatePickerComponent,
    DropdownComponent,
    PaginationComponent,
    TranslatePipe,
  ],
  templateUrl: './tasks.component.html',
  styleUrls: ['./tasks.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TasksComponent {
  public readonly taskService = inject(TaskService);
  private readonly i18n = inject(LocalizationService);

  // Status options for filter
  public readonly statusOptions = computed(() => [
    { value: 'All', label: this.i18n.translate('TASKS.ALL_STATUSES') },
    { value: 'New', label: this.i18n.translate('TASKS.STATUS_NEW') },
    { value: 'Assigned', label: this.i18n.translate('TASKS.STATUS_ASSIGNED') },
    { value: 'In Progress', label: this.i18n.translate('TASKS.STATUS_IN_PROGRESS') },
    { value: 'Awaiting Confirmation', label: this.i18n.translate('TASKS.STATUS_AWAITING_CONFIRMATION') },
    { value: 'Completed', label: this.i18n.translate('TASKS.STATUS_COMPLETED') },
    { value: 'Exception', label: this.i18n.translate('TASKS.STATUS_EXCEPTIONS') },
  ]);

  public readonly typeOptions = computed(() => [
    { value: 'All', label: this.i18n.translate('TASKS.ALL_TYPES') },
    { value: 'Import', label: this.i18n.translate('TASKS.TYPE_IMPORT') },
    { value: 'Export', label: this.i18n.translate('TASKS.TYPE_EXPORT') },
    { value: 'Yard Move', label: this.i18n.translate('TASKS.TYPE_YARD_MOVE') },
    { value: 'Stack', label: this.i18n.translate('TASKS.TYPE_STACK') },
    { value: 'Gate Out', label: this.i18n.translate('TASKS.TYPE_GATE_OUT') },
    { value: 'Inspection', label: this.i18n.translate('TASKS.TYPE_INSPECTION') },
  ]);

  public readonly priorityOptions = computed(() => [
    { value: 'All', label: this.i18n.translate('TASKS.ALL_PRIORITIES') },
    { value: 'High', label: this.i18n.translate('TASKS.PRIORITY_HIGH') },
    { value: 'Medium', label: this.i18n.translate('TASKS.PRIORITY_MEDIUM') },
    { value: 'Low', label: this.i18n.translate('TASKS.PRIORITY_LOW') },
    { value: 'Critical', label: this.i18n.translate('TASKS.PRIORITY_CRITICAL') },
  ]);

  public readonly equipmentOptions = computed(() => [
    { value: 'All', label: this.i18n.translate('TASKS.ALL_EQUIPMENT') },
    { value: 'RS-07', label: this.i18n.translate('TASKS.EQ_RS07') },
    { value: 'RS-05', label: this.i18n.translate('TASKS.EQ_RS05') },
    { value: 'RS-01', label: this.i18n.translate('TASKS.EQ_RS01') },
    { value: 'RTG-01', label: this.i18n.translate('TASKS.EQ_RTG01') },
    { value: 'RTG-02', label: this.i18n.translate('TASKS.EQ_RTG02') },
    { value: 'RTG-03', label: this.i18n.translate('TASKS.EQ_RTG03') },
    { value: 'FLT-01', label: this.i18n.translate('TASKS.EQ_FLT01') },
    { value: 'FLT-02', label: this.i18n.translate('TASKS.EQ_FLT02') },
  ]);

  public readonly pageSizeOptions = computed(() => [
    { value: 10, label: this.i18n.translate('COMMON.PER_PAGE', { count: 10 }) },
    { value: 25, label: this.i18n.translate('COMMON.PER_PAGE', { count: 25 }) },
    { value: 50, label: this.i18n.translate('COMMON.PER_PAGE', { count: 50 }) },
  ]);

  // Pagination display range
  public readonly displayRangeText = computed<string>(() => {
    const total = this.taskService.filteredTasks().length;
    if (total === 0) return this.i18n.translate('TASKS.ZERO_TASKS');
    const page = this.taskService.currentPage();
    const size = this.taskService.pageSize();
    const start = (page - 1) * size + 1;
    const end = Math.min(page * size, total);
    const overallTotal = this.taskService.kpiMetrics().allTasks;
    return this.i18n.translate('TASKS.SHOWING_RANGE', { start, end, total: overallTotal });
  });

  // Selected row count
  public readonly selectedCount = computed<number>(() => this.taskService.selectedTaskIds().size);

  // Export dropdown open state
  public readonly isExportMenuOpen = signal<boolean>(false);

  // Filter dropdowns collapse/expand toggle
  public readonly isFilterVisible = signal<boolean>(false);

  // Active filter count
  public readonly activeFilterCount = computed<number>(() => {
    let count = 0;
    if (this.taskService.statusFilter() !== 'All') count++;
    if (this.taskService.typeFilter() !== 'All') count++;
    if (this.taskService.priorityFilter() !== 'All') count++;
    if (this.taskService.equipmentFilter() !== 'All') count++;
    return count;
  });

  // Active KPI card filter helper
  public selectKpiCard(kpi: 'All' | 'Pickup' | 'Drop' | 'Completed' | 'Exception'): void {
    this.taskService.setKpiFilter(kpi);
  }

  public selectKpiStatus(status: string): void {
    if (this.taskService.statusFilter() === status) {
      this.taskService.setStatusFilter('All');
    } else {
      this.taskService.setStatusFilter(status);
    }
  }

  public openCreateModal(): void {
    this.taskService.isCreateModalOpen.set(true);
  }

  public closeCreateModal(): void {
    this.taskService.isCreateModalOpen.set(false);
  }

  public handleTaskCreated(data: CreateTaskFormData): void {
    this.taskService.createTask(data);
  }

  public toggleViewMode(): void {
    const current = this.taskService.viewMode();
    this.taskService.viewMode.set(current === 'table' ? 'queue' : 'table');
  }

  public refreshTasks(): void {
    this.taskService.showToast(this.i18n.translate('TASKS.REFRESHED_TOAST'));
  }

  public toggleSelectAll(event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    this.taskService.selectAllOnPage(checked);
  }

  public toggleTaskSelect(id: string, event: Event): void {
    event.stopPropagation();
    this.taskService.toggleTaskSelection(id);
  }

  public resetAllFilters(): void {
    this.taskService.setKpiFilter('All');
    this.taskService.setStatusFilter('All');
    this.taskService.setTypeFilter('All');
    this.taskService.setPriorityFilter('All');
    this.taskService.setEquipmentFilter('All');
    this.taskService.setSearchQuery('');
    this.taskService.showToast(this.i18n.translate('TASKS.FILTERS_CLEARED_TOAST'));
  }

  public taskStatusKey(status: string): string {
    switch (status) {
      case 'New': return 'TASKS.STATUS_NEW';
      case 'Assigned': return 'TASKS.STATUS_ASSIGNED';
      case 'In Progress': return 'TASKS.STATUS_IN_PROGRESS';
      case 'Awaiting Confirmation': return 'TASKS.STATUS_AWAITING_CONFIRMATION';
      case 'Completed': return 'TASKS.STATUS_COMPLETED';
      case 'Exception': return 'TASKS.STATUS_EXCEPTION';
      default: return status;
    }
  }

  public taskTypeKey(type: string): string {
    switch (type) {
      case 'Pickup': return 'TASKS.TYPE_PICKUP';
      case 'Drop': return 'TASKS.TYPE_DROP';
      case 'Import': return 'TASKS.TYPE_IMPORT';
      case 'Export': return 'TASKS.TYPE_EXPORT';
      case 'Yard Move': return 'TASKS.TYPE_YARD_MOVE';
      case 'Stack': return 'TASKS.TYPE_STACK';
      case 'Gate Out': return 'TASKS.TYPE_GATE_OUT';
      case 'Inspection': return 'TASKS.TYPE_INSPECTION';
      default: return type;
    }
  }

  public hasActiveFilters(): boolean {
    return (
      this.taskService.kpiFilter() !== 'All' ||
      this.taskService.statusFilter() !== 'All' ||
      this.taskService.typeFilter() !== 'All' ||
      this.taskService.priorityFilter() !== 'All' ||
      this.taskService.equipmentFilter() !== 'All' ||
      this.taskService.searchQuery().trim().length > 0
    );
  }
}
