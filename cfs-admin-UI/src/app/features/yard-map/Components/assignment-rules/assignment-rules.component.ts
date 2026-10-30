import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  AssignmentRule,
  EXACT_ASSIGNMENT_RULES_DATA,
} from './assignment-rules.models';

import { DeleteConfirmationModalComponent, SuccessNotificationModalComponent } from 'shared/components/molecules';

@Component({
  selector: 'app-assignment-rules',
  standalone: true,
  imports: [CommonModule, FormsModule, DeleteConfirmationModalComponent, SuccessNotificationModalComponent],
  templateUrl: './assignment-rules.component.html',
  styleUrls: ['./assignment-rules.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AssignmentRulesComponent {
  // Rules List
  public readonly rulesList = signal<AssignmentRule[]>([...EXACT_ASSIGNMENT_RULES_DATA]);

  // Delete Confirmation State
  public readonly ruleToDelete = signal<AssignmentRule | null>(null);
  public readonly deleteSuccessItem = signal<{ name: string; type: string } | null>(null);

  // Selected Rule for Configuration panel (Default Rule #1: Nearest Available Slot)
  public readonly selectedRuleId = signal<string>('1');

  // Toggle Reorder Priority Mode
  public readonly isReorderMode = signal<boolean>(false);

  // Action popover state
  public readonly openActionId = signal<string | null>(null);

  // Toast feedback
  public readonly toastMessage = signal<string>('');

  // Add Rule Modal State
  public readonly isAddModalOpen = signal<boolean>(false);
  public readonly newRuleName = signal<string>('');
  public readonly newRuleDescription = signal<string>('');
  public readonly newRuleWeight = signal<number>(50);
  public readonly newRuleRadius = signal<number>(500);

  public readonly selectedRule = () => {
    return this.rulesList().find((r) => r.id === this.selectedRuleId()) || this.rulesList()[0];
  };

  public selectRule(id: string): void {
    this.selectedRuleId.set(id);
  }

  public toggleRuleEnabled(id: string, event: Event): void {
    event.stopPropagation();
    const updated = this.rulesList().map((r) => {
      if (r.id === id) {
        return { ...r, enabled: !r.enabled };
      }
      return r;
    });
    this.rulesList.set(updated);
  }

  public updateSelectedWeight(newWeight: number): void {
    const cur = this.selectedRule();
    if (!cur) return;
    const updated = this.rulesList().map((r) => {
      if (r.id === cur.id) {
        return { ...r, weight: newWeight };
      }
      return r;
    });
    this.rulesList.set(updated);
  }

  public updateSelectedRadius(newRadius: number): void {
    const cur = this.selectedRule();
    if (!cur) return;
    const updated = this.rulesList().map((r) => {
      if (r.id === cur.id) {
        return { ...r, maxSearchRadius: newRadius };
      }
      return r;
    });
    this.rulesList.set(updated);
  }

  public toggleApplyTo(key: 'import' | 'export' | 'empty' | 'reefer' | 'hazard' | 'hold'): void {
    const cur = this.selectedRule();
    if (!cur) return;
    const updated = this.rulesList().map((r) => {
      if (r.id === cur.id) {
        return {
          ...r,
          applyTo: {
            ...r.applyTo,
            [key]: !r.applyTo[key],
          },
        };
      }
      return r;
    });
    this.rulesList.set(updated);
  }

  public toggleActionMenu(id: string, event: Event): void {
    event.stopPropagation();
    if (this.openActionId() === id) {
      this.openActionId.set(null);
    } else {
      this.openActionId.set(id);
    }
  }

  public closeActionMenu(): void {
    this.openActionId.set(null);
  }

  public moveRule(index: number, direction: 'up' | 'down', event: Event): void {
    event.stopPropagation();
    const list = [...this.rulesList()];
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= list.length) return;

    const temp = list[index];
    list[index] = list[targetIdx];
    list[targetIdx] = temp;

    // re-assign orders
    list.forEach((r, idx) => (r.order = idx + 1));
    this.rulesList.set(list);
    this.showToast(`Priority updated for ${temp.name}`);
  }

  public openAddModal(): void {
    this.newRuleName.set('');
    this.newRuleDescription.set('');
    this.newRuleWeight.set(60);
    this.newRuleRadius.set(400);
    this.isAddModalOpen.set(true);
  }

  public saveNewRule(): void {
    const name = this.newRuleName().trim();
    if (!name) return;

    const list = this.rulesList();
    const newRule: AssignmentRule = {
      id: 'rule_' + Date.now(),
      order: list.length + 1,
      name,
      description: this.newRuleDescription().trim() || 'Dynamic yard allocation optimization rule.',
      weight: this.newRuleWeight(),
      enabled: true,
      toggleColor: 'green',
      maxSearchRadius: this.newRuleRadius(),
      applyTo: {
        import: true,
        export: true,
        empty: false,
        reefer: false,
        hazard: false,
        hold: false,
      },
    };

    this.rulesList.set([...list, newRule]);
    this.selectedRuleId.set(newRule.id);
    this.isAddModalOpen.set(false);
    this.showToast(`Rule "${name}" added to assignment engine`);
  }

  public deleteRule(id: string, event: Event): void {
    event.stopPropagation();
    this.closeActionMenu();
    const target = this.rulesList().find((r) => r.id === id);
    if (target) {
      this.ruleToDelete.set(target);
    }
  }

  public cancelDeleteRule(): void {
    this.ruleToDelete.set(null);
  }

  public confirmDeleteRule(): void {
    const target = this.ruleToDelete();
    if (!target) return;

    const id = target.id;
    const updated = this.rulesList().filter((r) => r.id !== id);
    updated.forEach((r, idx) => (r.order = idx + 1));
    this.rulesList.set(updated);
    if (this.selectedRuleId() === id && updated.length > 0) {
      this.selectedRuleId.set(updated[0].id);
    }
    this.ruleToDelete.set(null);
    this.deleteSuccessItem.set({ name: target.name, type: 'Assignment Rule' });
  }

  public resetToDefaults(): void {
    this.rulesList.set([...EXACT_ASSIGNMENT_RULES_DATA]);
    this.selectedRuleId.set('1');
    this.showToast('Reset assignment rules to factory defaults');
  }

  private showToast(msg: string): void {
    this.toastMessage.set(msg);
    setTimeout(() => {
      this.toastMessage.set('');
    }, 3000);
  }
}
