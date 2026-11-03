import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AlarmDevice, EmergencyContact, GatekeeperAction } from './alarm-center.models';

@Component({
  selector: 'app-alarm-center',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './alarm-center.component.html',
  styleUrls: ['./alarm-center.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AlarmCenterComponent {
  private readonly router = inject(Router);

  // Site selector
  public readonly selectedSite = signal<string>('Singapore');
  public readonly siteOptions = ['Singapore', 'Malaysia - PKL', 'HQ - Regional'];

  // Siren Status
  public readonly isSirenActive = signal<boolean>(true);
  public readonly isAcknowledged = signal<boolean>(false);
  public readonly sirenStartTime = signal<string>('23 Apr 2024 10:24:18');

  // Alarm Devices matching the mockup
  public readonly devices = signal<AlarmDevice[]>([
    {
      id: 'dev-01',
      name: 'Yard Siren-01',
      type: 'siren',
      status: 'Active',
      lastTest: '23 Apr 09:15',
    },
    {
      id: 'dev-02',
      name: 'Strobe Light-01',
      type: 'strobe',
      status: 'Active',
      lastTest: '23 Apr 09:15',
    },
    {
      id: 'dev-03',
      name: 'Speaker-01',
      type: 'speaker',
      status: 'Online',
      lastTest: '23 Apr 09:15',
    },
    {
      id: 'dev-04',
      name: 'Gate Siren-03',
      type: 'gate',
      status: 'Offline',
      lastTest: '22 Apr 18:30',
    },
  ]);

  // Gatekeeper Actions
  public readonly gatekeeperActions: GatekeeperAction[] = [
    { id: 'lock-gates', title: 'Lock All Gates', icon: 'lock' },
    { id: 'emergency-gate', title: 'Open Emergency Gate', icon: 'gate' },
    { id: 'broadcast', title: 'Broadcast Message', icon: 'broadcast' },
    { id: 'stop-movement', title: 'Stop All Movement', icon: 'stop' },
  ];

  // Emergency Contacts
  public readonly emergencyContacts: EmergencyContact[] = [
    { id: 'c-1', role: 'Site Security', phone: '+65 8123 4567', icon: 'security' },
    { id: 'c-2', role: 'Operations Manager', phone: '+65 8123 7788', icon: 'manager' },
    { id: 'c-3', role: 'Maintenance Lead', phone: '+65 8123 1122', icon: 'maintenance' },
    { id: 'c-4', role: 'Site Admin', phone: '+65 8123 0000', icon: 'admin' },
  ];

  // Toast feedback
  public readonly toastMessage = signal<string>('');

  public acknowledgeAlarm(): void {
    this.isAcknowledged.set(true);
    this.showToast('Alarm acknowledged. Responding team alerted.');
  }

  public resetAlarm(): void {
    this.isSirenActive.set(false);
    this.devices.update((items) =>
      items.map((d) => (d.status === 'Active' ? { ...d, status: 'Online' } : d)),
    );
    this.showToast('Yard Siren & Strobe Lights reset. All devices back to nominal.');
  }

  public handleGatekeeperAction(action: GatekeeperAction): void {
    switch (action.id) {
      case 'lock-gates':
        this.showToast('Command executed: All entry and exit gates locked.');
        break;
      case 'emergency-gate':
        this.showToast('Command executed: Emergency bypass gate opened.');
        break;
      case 'broadcast':
        this.showToast('Opening emergency audio broadcast transmitter...');
        break;
      case 'stop-movement':
        this.showToast('ALERT: Yard hold issued. All container movements halted.');
        break;
    }
  }

  public callContact(contact: EmergencyContact): void {
    this.showToast(`Dialing ${contact.role} (${contact.phone})...`);
    window.location.href = `tel:${contact.phone.replace(/\s+/g, '')}`;
  }

  public backToDashboard(): void {
    this.router.navigate(['/alerts']);
  }

  private showToast(msg: string): void {
    this.toastMessage.set(msg);
    setTimeout(() => this.toastMessage.set(''), 3500);
  }
}
