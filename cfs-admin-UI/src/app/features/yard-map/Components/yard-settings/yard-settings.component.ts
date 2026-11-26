import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  effect,
  input,
  output,
  inject,
  signal,
} from '@angular/core';
import { YARD_KPIS, YardPrefs } from '../../yard-prefs';
import { FormsModule } from '@angular/forms';
import {
  DEFAULT_CASCADING_MOVE_CONFIG,
  DEFAULT_TASK_AUTO_ASSIGNMENT_CONFIG,
} from './yard-settings.models';

export type SettingsSection = 'auto-assignment' | 'cascading-moves' | 'display';

@Component({
  selector: 'app-yard-settings',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './yard-settings.component.html',
  styleUrls: ['./yard-settings.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class YardSettingsComponent {
  // Can be controlled externally or navigated internally
  public readonly initialSection = input<SettingsSection>('auto-assignment');
  public readonly activeSection = signal<SettingsSection>('auto-assignment');
  public readonly closed = output<void>();
  /** Display: the Yard Map KPI cards (on / off). */
  public readonly prefs = inject(YardPrefs);
  public readonly kpis = YARD_KPIS;

  // Feedback toast
  public readonly toastMessage = signal<string>('');

  // --- Task Auto-Assignment Settings ---
  public readonly enableAutoAssignment = signal<boolean>(
    DEFAULT_TASK_AUTO_ASSIGNMENT_CONFIG.enableAutoAssignment,
  );
  public readonly assignmentStrategy = signal<
    'Nearest Operator' | 'Broadcast Mode' | 'Capacity Balancing' | 'Skill-based Assignment'
  >(DEFAULT_TASK_AUTO_ASSIGNMENT_CONFIG.assignmentStrategy);
  public readonly maxTaskPerOperator = signal<number>(
    DEFAULT_TASK_AUTO_ASSIGNMENT_CONFIG.maxTaskPerOperator,
  );
  public readonly reassignmentTimeoutMinutes = signal<number>(
    DEFAULT_TASK_AUTO_ASSIGNMENT_CONFIG.reassignmentTimeoutMinutes,
  );
  public readonly considerOperatorEquipmentType = signal<boolean>(
    DEFAULT_TASK_AUTO_ASSIGNMENT_CONFIG.considerOperatorEquipmentType,
  );

  public readonly strategyOptions = [
    {
      id: 'Nearest Operator' as const,
      title: 'Nearest Operator',
      description: 'Assign to the nearest available operator based on location and distance.',
    },
    {
      id: 'Broadcast Mode' as const,
      title: 'Broadcast Mode',
      description: 'Broadcast the task to multiple eligible operators.',
    },
    {
      id: 'Capacity Balancing' as const,
      title: 'Capacity Balancing',
      description: 'Distribute tasks based on current operator workload and capacity.',
    },
    {
      id: 'Skill-based Assignment' as const,
      title: 'Skill-based Assignment',
      description: 'Assign to operators with the required equipment type and skills.',
    },
  ];

  // --- Cascading Move Settings ---
  public readonly enableCascadingMoves = signal<boolean>(
    DEFAULT_CASCADING_MOVE_CONFIG.enableCascadingMoves,
  );
  public readonly maxContainersAbove = signal<number>(
    DEFAULT_CASCADING_MOVE_CONFIG.maxContainersAbove,
  );
  public readonly rehandleStrategy = signal<string>(
    DEFAULT_CASCADING_MOVE_CONFIG.rehandleStrategy,
  );
  public readonly temporarySlotStrategy = signal<string>(
    DEFAULT_CASCADING_MOVE_CONFIG.temporarySlotStrategy,
  );
  public readonly escalationRules = signal<string>(
    DEFAULT_CASCADING_MOVE_CONFIG.escalationRules,
  );

  public readonly rehandleOptions = [
    'Move to nearest available slot',
    'Move to same tier in adjacent row',
    'Stack in temporary buffer staging',
  ];

  public readonly temporarySlotOptions = [
    'Use same block if available',
    'Use designated buffer area',
    'Any available slot',
  ];

  public readonly escalationOptions = [
    'Stop and alert supervisor',
    'Auto-reassign to senior operator',
    'Bypass and place in hold queue',
  ];

  constructor() {
    effect(() => {
      const init = this.initialSection();
      if (init) {
        this.activeSection.set(init);
      }
    });
  }

  public setSection(section: SettingsSection): void {
    this.activeSection.set(section);
  }

  public onCancel(): void {
    this.closed.emit();
  }

  public saveAutoAssignmentSettings(): void {
    this.showToast('Task Auto-Assignment Settings saved successfully');
  }

  public saveCascadingMoveSettings(): void {
    this.showToast('Cascading Move Settings saved successfully');
  }

  private showToast(msg: string): void {
    this.toastMessage.set(msg);
    setTimeout(() => {
      this.toastMessage.set('');
    }, 3000);
  }
}
