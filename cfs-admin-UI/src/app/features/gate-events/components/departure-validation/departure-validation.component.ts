import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LocalizationService } from 'core/services/localization.service';
import { ImageViewerComponent } from 'shared/components/molecules/image-viewer/image-viewer.component';
import type { GateEventItem } from '../../gate-events.component';
import { demoBookingNo, demoGatePass, laneFromDevice } from '../../gate-events.util';
import { checkDeparture } from './departure-check';
import { TranslatePipe } from 'shared/pipes';

/**
 * Departure Gate Validation (PN120 board M09, screen 9) for one outbound event, laid out like Arrival Event Details:
 * event images, and the expected container / truck / size with ✎ Edit (PATCH /gate/visits/{visitId}).
 */
@Component({
  selector: 'app-departure-validation',
  standalone: true,
  imports: [RouterLink, ImageViewerComponent, TranslatePipe],
  templateUrl: './departure-validation.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DepartureValidationComponent {
  private readonly i18n = inject(LocalizationService);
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
      { label: this.i18n.translate('TABLE.CONTAINER_NO'), value: exp.container || '—', demo: false },
      { label: this.i18n.translate('TABLE.TRUCK_NO'), value: exp.truck || '—', demo: false },
      { label: this.i18n.translate('GATE_EVENTS.COL_SIZE_TYPE'), value: exp.sizeType ? `${exp.sizeType}${/^\d+$/.test(exp.sizeType) ? "'" : ''}` : this.event().size || '—', demo: false },
      { label: this.i18n.translate('TASKS.BOOKING_NO'), value: demoBookingNo(this.visitId()), demo: true },
      { label: this.i18n.translate('GATE_EVENTS.COL_GATE_PASS_NO'), value: demoGatePass(this.visitId()), demo: true },
    ];
  });
}
