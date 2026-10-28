import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from 'core/auth/auth.service';
import type { GateEventItem } from '../../gate-events.component';
import { demoBookingNo, demoGatePass, laneFromDevice } from '../../gate-events.util';
import { UNCHECKED_ITEMS, checkDeparture } from './departure-check';

type SirenMode = 'normal' | 'siren' | 'alarm';

/**
 * Departure Gate Validation (PN120 board M09, screen 9) for one outbound event: expected vs scanned, match result,
 * PASS / STOP, siren / alarm control, gatekeeper acknowledgement and incident notes. ‹ › follow the Departure
 * Requests order. Siren, acknowledgement and notes only update the screen until an API exists for them.
 */
@Component({
  selector: 'app-departure-validation',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './departure-validation.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DepartureValidationComponent {
  public readonly auth = inject(AuthService);

  public readonly event = input.required<GateEventItem>();
  public readonly prevId = input<string | null>(null);
  public readonly nextId = input<string | null>(null);

  public readonly back = output<void>();
  public readonly toast = output<string>();

  public readonly siren = signal<SirenMode>('normal');
  public readonly acknowledgedAt = signal<number | null>(null);
  public readonly incident = signal('');
  public readonly menuOpen = signal(false);
  public readonly unchecked = UNCHECKED_ITEMS;

  public readonly check = computed(() => checkDeparture(this.event().rawVisit));

  private readonly outEvent = computed<any>(() =>
    (this.event().rawVisit?.events ?? []).find((x: any) => /OUT|EXIT/i.test(String(x.eventType ?? x.EventType ?? ''))),
  );
  public readonly visitId = computed(() => this.event().rawVisit?.visitId ?? this.event().id);
  public readonly eventId = computed(() => String(this.outEvent()?.sourceEventId ?? this.visitId()));
  public readonly lane = computed(() => laneFromDevice(String(this.outEvent()?.deviceId ?? this.outEvent()?.DeviceId ?? '')));
  public readonly checkedAt = computed(() => {
    const t = this.event().timestamp;
    return t
      ? new Date(t).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })
      : '—';
  });

  /** Expected from System: container / truck / size from the gate-in record; booking and gate pass are demo. */
  public readonly expectedRows = computed(() => {
    const exp = this.check().expected;
    return [
      { label: 'Container No.', value: exp.container || '—', demo: false },
      { label: 'Truck No.', value: exp.truck || '—', demo: false },
      { label: 'Size / Type', value: exp.sizeType ? `${exp.sizeType}${/^\d+$/.test(exp.sizeType) ? "'" : ''}` : this.event().size || '—', demo: false },
      { label: 'Booking No.', value: demoBookingNo(this.visitId()), demo: true },
      { label: 'Gate Pass No.', value: demoGatePass(this.visitId()), demo: true },
    ];
  });

  public setSiren(mode: SirenMode): void {
    this.siren.set(mode);
    const label = mode === 'normal' ? 'Normal' : mode === 'siren' ? 'Siren on' : 'Alarm raised';
    this.toast.emit(`${label} at ${this.lane()} (preview: no gate hardware connected).`);
  }

  public acknowledge(): void {
    this.acknowledgedAt.set(Date.now());
    this.toast.emit(`Validation acknowledged by ${this.auth.userName()} (preview: not saved yet).`);
  }

  public ackTime(): string {
    const t = this.acknowledgedAt();
    return t ? new Date(t).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Not acknowledged';
  }

  public copyEventId(): void {
    this.menuOpen.set(false);
    navigator.clipboard?.writeText(this.eventId()).then(
      () => this.toast.emit(`Event ID ${this.eventId()} copied.`),
      () => this.toast.emit('Could not copy the event ID.'),
    );
  }
}
