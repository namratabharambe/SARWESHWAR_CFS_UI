import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { EscalationStep, EscalationTimelineEvent } from './escalation-workflow.models';

@Component({
  selector: 'app-escalation-workflow',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './escalation-workflow.component.html',
  styleUrls: ['./escalation-workflow.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EscalationWorkflowComponent {
  private readonly router = inject(Router);

  // Top Alert Metadata
  public readonly alertId = signal<string>('AL-0013485');
  public readonly alertType = signal<string>('Gate Tamper');
  public readonly severity = signal<string>('High');
  public readonly assignedRole = signal<string>('Site Admin');
  public readonly immediateInstruction = signal<string>(
    'Immediately escalate to Operations Manager if not acknowledged within 5 minutes.',
  );
  public readonly sourceDevice = signal<string>('WS-07');
  public readonly site = signal<string>('Port Klang');
  public readonly detectedTime = signal<string>('23 Apr 2024 10:24:18');
  public readonly currentStatus = signal<string>('In Progress');

  // Overall Progress
  public readonly totalSteps = signal<number>(5);
  public readonly currentStepIndex = signal<number>(3); // 3 of 5 Steps (60%)
  public readonly progressPercent = signal<number>(60);

  // Workflow Details (Right Column Card 1)
  public readonly module = signal<string>('Gate Operations');
  public readonly slaRule = signal<string>('≤ 30 minutes');
  public readonly startedAt = signal<string>('23 Apr 2024 10:24:18');
  public readonly targetCompletion = signal<string>('23 Apr 2024 10:54:18 (30 minutes)');
  public readonly currentDelay = signal<string>('On Track (-25m 26s)');

  // Escalation Steps matching the mockup
  public readonly steps = signal<EscalationStep[]>([
    {
      stepNumber: 1,
      role: 'Site Admin',
      description: 'Immediately acknowledge the alert and verify on-site.',
      notificationChannels: 'Notified via In-App, SMS',
      time: '10:24:18',
      status: 'Completed',
      completedTime: '10:24:56',
      duration: '(38s)',
    },
    {
      stepNumber: 2,
      role: 'Operations Manager',
      description: 'Escalate via Email, SMS and take operational action.',
      notificationChannels: 'Notified via Email, SMS',
      time: '10:26:00',
      status: 'In Progress',
      elapsed: 'Elapsed: 4m 32s',
      sla: 'SLA: 5m',
    },
    {
      stepNumber: 3,
      role: 'Maintenance Team',
      description: 'Investigate and resolve on-site issue.',
      notificationChannels: 'Notify maintenance team',
      status: 'Pending',
      dueIn: 'Due in: 15m',
    },
    {
      stepNumber: 4,
      role: 'Super Admin',
      description: 'Review escalation, approve resolution and close.',
      notificationChannels: 'Escalate to super admin',
      status: 'Pending',
      dueIn: 'Due in: 30m',
    },
    {
      stepNumber: 5,
      role: 'Close Alert',
      description: 'Confirm resolution and update alert status.',
      notificationChannels: 'Auto-close upon verification',
      status: 'Pending',
    },
  ]);

  // Timeline Events matching the mockup
  public readonly timeline = signal<EscalationTimelineEvent[]>([
    {
      title: 'Alert detected',
      description: 'Gate tamper event at Gate-03 (WS-07)',
      timestamp: '23 Apr 2024 10:24:18',
      status: 'completed',
    },
    {
      title: 'Notified Site Admin',
      description: 'Sent via In-App, SMS',
      timestamp: '23 Apr 2024 10:24:18',
      status: 'completed',
    },
    {
      title: 'Acknowledged by Site Admin',
      description: 'Acknowledged by John Doe',
      timestamp: '23 Apr 2024 10:24:56',
      status: 'completed',
    },
    {
      title: 'Escalated to Operations Manager',
      description: 'Sent via Email, SMS',
      timestamp: '23 Apr 2024 10:26:00',
      status: 'in-progress',
    },
    {
      title: 'Awaiting Operations Manager action',
      description: 'Pending acknowledgment (SLA: 5 minutes)',
      timestamp: '—',
      status: 'pending',
    },
  ]);

  // Toast
  public readonly toastMessage = signal<string>('');

  public acknowledgeStep(stepNumber: number): void {
    if (stepNumber === 2) {
      this.steps.update((items) =>
        items.map((s) => {
          if (s.stepNumber === 2) {
            return {
              ...s,
              status: 'Completed',
              completedTime: '10:30:32',
              duration: '(4m 32s)',
            };
          }
          if (s.stepNumber === 3) {
            return { ...s, status: 'In Progress', elapsed: 'Elapsed: 0m 10s', sla: 'SLA: 15m' };
          }
          return s;
        }),
      );
      this.currentStepIndex.set(4);
      this.progressPercent.set(80);
      this.showToast('Operations Manager step acknowledged. Escalation advanced.');
    }
  }

  public copyAlertId(): void {
    navigator.clipboard?.writeText(this.alertId());
    this.showToast(`Alert ID ${this.alertId()} copied to clipboard.`);
  }

  public backToAlerts(): void {
    this.router.navigate(['/alerts']);
  }

  private showToast(msg: string): void {
    this.toastMessage.set(msg);
    setTimeout(() => this.toastMessage.set(''), 3000);
  }
}
