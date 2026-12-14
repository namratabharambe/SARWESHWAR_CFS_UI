import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnDestroy, input, output, signal } from '@angular/core';
import { TranslatePipe } from 'shared/pipes';
import { TaskItem, TaskStatus } from 'shared/types/task/task.interface';

@Component({
  selector: 'app-task-detail-panel',
  standalone: true,
  imports: [CommonModule, TranslatePipe],
  templateUrl: './task-detail-panel.component.html',
  styleUrls: ['./task-detail-panel.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TaskDetailPanelComponent implements OnDestroy {
  public readonly task = input<TaskItem | null>(null);
  public readonly isCollapsed = signal<boolean>(false);
  public readonly copiedField = signal<string | null>(null);
  public readonly isFullDetailsOpen = signal<boolean>(false);

  public readonly statusChange = output<{ id: string; status: TaskStatus }>();
  public readonly closePanel = output<void>();

  public toggleCollapse(): void {
    this.isCollapsed.update((v) => !v);
  }

  public copyToClipboard(text: string, fieldName: string): void {
    navigator.clipboard.writeText(text);
    this.copiedField.set(fieldName);
    setTimeout(() => {
      if (this.copiedField() === fieldName) {
        this.copiedField.set(null);
      }
    }, 2000);
  }

  public setStatus(newStatus: TaskStatus): void {
    const current = this.task();
    if (current) {
      this.statusChange.emit({ id: current.id, status: newStatus });
    }
  }

  public openFullDetails(): void {
    this.isFullDetailsOpen.set(true);
    document.body.classList.add('modal-open');
  }

  public closeFullDetails(): void {
    this.isFullDetailsOpen.set(false);
    document.body.classList.remove('modal-open');
  }

  public ngOnDestroy(): void {
    document.body.classList.remove('modal-open');
  }

  public statusKey(status: string): string {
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

  public typeKey(type: string): string {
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

  public priorityKey(priority: string): string {
    switch (priority) {
      case 'Critical': return 'COMMON.CRITICAL';
      case 'High': return 'COMMON.HIGH';
      case 'Medium': return 'COMMON.MEDIUM';
      case 'Low': return 'COMMON.LOW';
      default: return priority;
    }
  }
}
