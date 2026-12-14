import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { LocalizationService } from 'app/core/services/localization.service';
import { TranslatePipe } from 'shared/pipes';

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
  imports: [CommonModule, FormsModule, TranslatePipe],
  templateUrl: './notification-rules.component.html',
  styleUrls: ['./notification-rules.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotificationRulesComponent {
  private readonly router = inject(Router);
  private readonly i18n = inject(LocalizationService);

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

  public tabKey(tab: string): string {
    const m: Record<string, string> = {
      'Event Rules': 'ALERTS.TAB_EVENT_RULES',
      Channels: 'ALERTS.TAB_CHANNELS',
      Recipients: 'ALERTS.TAB_RECIPIENTS',
      Escalation: 'ALERTS.TITLE_ESCALATION',
      'Quiet Hours': 'ALERTS.TAB_QUIET_HOURS',
    };
    return m[tab] ?? '';
  }

  public optionKey(value: string): string {
    const m: Record<string, string> = {
      Critical: 'ALERTS.SEVERITY_CRITICAL',
      High: 'ALERTS.SEVERITY_HIGH',
      Medium: 'ALERTS.SEVERITY_MEDIUM',
      Low: 'ALERTS.SEVERITY_LOW',
      'Always Trigger': 'ALERTS.COND_ALWAYS',
      'Trigger on repeat (>3)': 'ALERTS.COND_REPEAT',
      'Trigger after business hours': 'ALERTS.COND_AFTER_HOURS',
    };
    return m[value] ?? '';
  }

  public addRecipient(): void {
    const nextRecipient = prompt(this.i18n.translate('ALERTS.ENTER_RECIPIENT_PROMPT'), this.i18n.translate('ALERTS.SHIFT_SUPERVISOR'));
    if (nextRecipient && nextRecipient.trim()) {
      this.recipients.update((list) => [...list, nextRecipient.trim()]);
    }
  }

  public testRule(): void {
    this.showToast(this.i18n.translate('ALERTS.TEST_NOTIFICATION_SENT'));
  }

  public saveRule(): void {
    this.showToast(this.i18n.translate('ALERTS.RULE_SAVED'));
    setTimeout(() => {
      this.backToDashboard();
    }, 900);
  }

  private showToast(msg: string): void {
    this.toastMessage.set(msg);
    setTimeout(() => this.toastMessage.set(''), 3000);
  }
}
