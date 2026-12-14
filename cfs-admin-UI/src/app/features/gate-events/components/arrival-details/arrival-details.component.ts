import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ImageViewerComponent } from 'shared/components/molecules/image-viewer/image-viewer.component';
import type { GateEventItem } from '../../gate-events.component';
import { laneFromDevice, stableHash } from '../../gate-events.util';
import { LocalizationService } from 'core/services/localization.service';
import { TranslatePipe } from 'shared/pipes';

interface OcrRow {
  label: string;
  value: string;
  /** OCR confidence %, null when the API doesn't send one for this field. */
  conf: number | null;
}

const TRANSPORTERS = ['Shree Logistics', 'OM Trans', 'Patel Transport', 'VRL Logistics', 'SafeMove'];

/**
 * Arrival Event Details (PN120 board M09, screen 3) for one inbound event: images, OCR results (✎ Edit opens the
 * correction form) and additional info, plus Create Task.
 */
@Component({
  selector: 'app-arrival-details',
  standalone: true,
  imports: [RouterLink, ImageViewerComponent, TranslatePipe],
  templateUrl: './arrival-details.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ArrivalDetailsComponent {
  private readonly i18n = inject(LocalizationService);
  public readonly event = input.required<GateEventItem>();

  public readonly back = output<void>();

  public readonly viewerIndex = signal<number | null>(null);

  private readonly inEvent = computed<any>(() => {
    const events: any[] = this.event().rawVisit?.events ?? [];
    return events.find((x) => /IN|ENTER/i.test(String(x.eventType ?? x.EventType ?? ''))) ?? events[0];
  });

  public readonly lane = computed(() => laneFromDevice(String(this.inEvent()?.deviceId ?? this.inEvent()?.DeviceId ?? '')));
  public readonly capturedAt = computed(() => {
    const t = this.event().timestamp;
    return t
      ? new Date(t).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })
      : this.event().eventTime;
  });

  public readonly photos = computed(() => this.event().photos ?? []);

  public readonly ocrRows = computed<OcrRow[]>(() => {
    const e = this.event();
    const c = e.containers?.[0];
    const truckConf = e.rawVisit?.truckConfidence;
    const pct = (v: number | null | undefined) => (typeof v === 'number' ? Math.round(v > 1 ? v : v * 100) : null);
    const containerRows: OcrRow[] =
      e.isDualContainer && e.containers.length > 1
        ? e.containers.map((x) => ({ label: this.i18n.translate('GATE_EVENTS.CONTAINER_INDEX', { index: x.index }), value: x.containerNo, conf: x.confidence }))
        : [{ label: this.i18n.translate('TABLE.CONTAINER_NO'), value: e.containerNo, conf: c?.confidence ?? e.confidence }];
    const seal = c?.sealNo1 && c.sealNo1 !== '-' ? c.sealNo1 : '—';
    const conditionValue = e.damageFlag ? this.i18n.translate('STATUS.DAMAGED') : c?.condition || this.i18n.translate('GATE_EVENTS.CONDITION_GOOD');
    return [
      ...containerRows,
      { label: this.i18n.translate('TABLE.TRUCK_NO'), value: e.truckNo || '—', conf: pct(truckConf) },
      { label: this.i18n.translate('GATE_EVENTS.COL_SIZE_TYPE'), value: e.size || c?.size || '—', conf: c?.confidence ?? null },
      { label: this.i18n.translate('GATE_EVENTS.SEAL_NO'), value: seal, conf: null },
      { label: this.i18n.translate('GATE_EVENTS.CONDITION'), value: conditionValue, conf: null },
    ];
  });

  /** Driver comes from the visit; the rest has no API yet (Demo). */
  public readonly additionalInfo = computed(() => {
    const e = this.event();
    const h = stableHash(e.id);
    const driver = e.driver && !e.driver.includes('Unassigned') ? e.driver : '—';
    const d = new Date(e.timestamp || Date.now());
    const ymd = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    return [
      { label: this.i18n.translate('GATE_EVENTS.DRIVER_NAME'), value: driver, demo: false },
      { label: this.i18n.translate('GATE_EVENTS.MOBILE_NO'), value: '98' + String(h % 100_000_000).padStart(8, '0'), demo: true },
      { label: this.i18n.translate('GATE_EVENTS.TRANSPORTER'), value: TRANSPORTERS[h % TRANSPORTERS.length], demo: true },
      { label: this.i18n.translate('GATE_EVENTS.APPOINTMENT_ID'), value: `APT${ymd}${String(h % 1000).padStart(3, '0')}`, demo: true },
      { label: this.i18n.translate('GATE_EVENTS.DOCUMENTS'), value: this.i18n.translate('GATE_EVENTS.DOCS_VERIFIED'), demo: true },
    ];
  });

  public confClass(conf: number): string {
    if (conf >= 90) return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300';
    if (conf >= 80) return 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300';
    return 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300';
  }
}
