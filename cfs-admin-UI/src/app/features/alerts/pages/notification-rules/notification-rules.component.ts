import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';

export interface EscalationRow {
  level: number;
  role: string;
  roleIcon: 'critical' | 'warning' | 'team' | 'admin';
  delay: string;
  channel: string;
}

@Component({
  selector: 'app-notification-rules',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './notification-rules.component.html',
  styleUrls: ['./notification-rules.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotificationRulesComponent {
  private readonly router = inject(Router);

  // Active navigation tab
  public readonly activeTab = signal<'Event Rules' | 'Channels' | 'Recipients' | 'Escalation' | 'Quiet Hours'>('Event Rules');
  public readonly tabs: ('Event Rules' | 'Channels' | 'Recipients' | 'Escalation' | 'Quiet Hours')[] = [
    'Event Rules',
    'Channels',
    'Recipients',
    'Escalation',
    'Quiet Hours',
  ];

  // Rule metadata
  public readonly isRuleEnabled = signal<boolean>(true);
  public readonly ruleName = signal<string>('Gate Tamper Critical Alert');
  public readonly description = signal<string>('Notify and escalate when gate is tampered or forced open');

  // Event trigger
  public readonly selectedModule = signal<string>('Gate');
  public readonly selectedEventType = signal<string>('Gate Tamper');
  public readonly selectedSeverity = signal<string>('Critical');
  public readonly selectedCondition = signal<string>('Always Trigger');

  public readonly moduleOptions = ['Gate', 'OCR', 'Yard Sensor', 'Telematics', 'Device', 'Integration'];
  public readonly eventTypeOptions = ['Gate Tamper', 'Unmatched OCR', 'Sensor Mismatch', 'GPS Low Confidence', 'Wrong Departure'];
  public readonly severityOptions = ['Critical', 'High', 'Medium', 'Low'];
  public readonly conditionOptions = ['Always Trigger', 'Trigger on repeat (>3)', 'Trigger after business hours'];

  // Channels
  public readonly channelInApp = signal<boolean>(true);
  public readonly channelEmail = signal<boolean>(true);
  public readonly channelSms = signal<boolean>(true);
  public readonly channelWhatsApp = signal<boolean>(false);
  public readonly channelTeams = signal<boolean>(false);

  // Recipients
  public readonly recipients = signal<string[]>(['Site Admin', 'Operations Manager', 'Maintenance Team']);

  // Escalation Matrix
  public readonly escalationRows: EscalationRow[] = [
    { level: 1, role: 'Site Admin', roleIcon: 'critical', delay: 'Immediately', channel: 'In-App, SMS' },
    { level: 2, role: 'Operations Manager', roleIcon: 'warning', delay: '5 minutes', channel: 'Email, SMS' },
    { level: 3, role: 'Maintenance Team', roleIcon: 'team', delay: '15 minutes', channel: 'Email, Teams' },
    { level: 4, role: 'Super Admin', roleIcon: 'admin', delay: '30 minutes', channel: 'Email, SMS' },
  ];

  // Quiet Hours
  public readonly quietHoursEnabled = signal<boolean>(true);
  public readonly quietFromTime = signal<string>('22:00');
  public readonly quietToTime = signal<string>('06:00');
  public readonly useBusinessHoursOnly = signal<boolean>(false);

  // Repeat Reminders
  public readonly repeatRemindersEnabled = signal<boolean>(true);
  public readonly repeatEveryChecked = signal<boolean>(false);
  public readonly repeatEveryMinutes = signal<number>(10);
  public readonly upToTimes = signal<number>(6);

  // Toast feedback
  public readonly toastMessage = signal<string>('');

  public backToDashboard(): void {
    this.router.navigate(['/alerts']);
  }

  public removeRecipient(index: number): void {
    this.recipients.update((list) => list.filter((_, i) => i !== index));
  }

  public addRecipient(): void {
    const nextRecipient = prompt('Enter recipient name or role:', 'Shift Supervisor');
    if (nextRecipient && nextRecipient.trim()) {
      this.recipients.update((list) => [...list, nextRecipient.trim()]);
    }
  }

  public testRule(): void {
    this.showToast('Test notification dispatched via configured channels.');
  }

  public saveRule(): void {
    this.showToast('Notification rule saved successfully.');
    setTimeout(() => {
      this.backToDashboard();
    }, 900);
  }

  private showToast(msg: string): void {
    this.toastMessage.set(msg);
    setTimeout(() => this.toastMessage.set(''), 3000);
  }
}
