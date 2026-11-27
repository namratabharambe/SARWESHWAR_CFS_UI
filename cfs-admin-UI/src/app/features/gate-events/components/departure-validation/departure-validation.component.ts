import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ImageViewerComponent } from 'shared/components/molecules/image-viewer/image-viewer.component';
import type { GateEventItem } from '../../gate-events.component';
import { demoBookingNo, demoGatePass, laneFromDevice } from '../../gate-events.util';
import { checkDeparture } from './departure-check';

/**
 * Departure Gate Validation (PN120 board M09, screen 9) for one outbound event, laid out like Arrival Event Details:
 * event images, and the expected container / truck / size with ✎ Edit (PATCH /gate/visits/{visitId}).
 */
@Component({
  selector: 'app-departure-validation',
  standalone: true,
  imports: [RouterLink, ImageViewerComponent],
  templateUrl: './departure-validation.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DepartureValidationComponent {
  public readonly event = input.required<GateEventItem>();

  public readonly back = output<void>();
  public readonly photos = computed(() => this.event().photos ?? []);
  public readonly viewerIndex = signal<number | null>(null);

  private readonly check = computed(() => checkDeparture(this.event().rawVisit));
  private readonly outEvent = computed<any>(() =>
    (this.event().rawVisit?.events ?? []).find((x: any) => /OUT|EXIT/i.test(String(x.eventType ?? x.EventType ?? ''))),
  );
  public readonly visitId = computed(() => this.event().rawVisit?.visitId ?? this.event().id);
  public readonly lane = computed(() => laneFromDevice(String(this.outEvent()?.deviceId ?? this.outEvent()?.DeviceId ?? '')));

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
}
