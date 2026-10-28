import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { GateEventItem } from '../../gate-events.component';
import { laneFromDevice } from '../../gate-events.util';

export interface OcrCorrection {
  container: string;
  truck: string;
  sizeType: string;
  seal: string;
  needsReview: boolean;
  notes: string;
}

const SIZE_TYPES = ["20' DRY", "20' HC", "20' RF", "40' DRY", "40' HC", "40' RF", "45' HC"];

/**
 * Gate Camera Review & Manual Correction (PN120 board M09, screen 6), used by Inbound and Outbound for that
 * direction's event. The form starts from the OCR values and resets whenever the event changes.
 * Board pin 2: an unread or unmatched value stays in review, never a silent entry.
 * Save only updates the screen until a correction API exists.
 */
@Component({
  selector: 'app-review-correction',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './review-correction.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReviewCorrectionComponent {
  public readonly event = input.required<GateEventItem>();
  public readonly direction = input<'in' | 'out'>('in');
  public readonly prevId = input<string | null>(null);
  public readonly nextId = input<string | null>(null);

  public readonly back = output<void>();
  public readonly save = output<OcrCorrection>();
  public readonly toast = output<string>();

  private readonly sourceEvent = computed<any>(() => {
    const pattern = this.direction() === 'out' ? /OUT|EXIT/i : /IN|ENTER/i;
    const events: any[] = this.event().rawVisit?.events ?? [];
    return events.find((x) => pattern.test(String(x.eventType ?? x.EventType ?? ''))) ?? events[0];
  });
  public readonly camera = computed(() => String(this.sourceEvent()?.deviceId ?? this.sourceEvent()?.DeviceId ?? '') || '—');
  public readonly lane = computed(() => laneFromDevice(this.camera() === '—' ? '' : this.camera()));
  public readonly capturedAt = computed(() => {
    const t = this.event().timestamp;
    return t ? new Date(t).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—';
  });

  /** OCR confidence per field; null when the API doesn't send one. */
  public readonly conf = computed(() => {
    const e = this.event();
    const c = e.containers?.[0]?.confidence ?? e.confidence;
    const t = e.rawVisit?.truckConfidence;
    return { container: c, truck: typeof t === 'number' ? Math.round(t > 1 ? t : t * 100) : null, size: c, seal: null as number | null };
  });

  private readonly initial = computed<OcrCorrection>(() => {
    const e = this.event();
    const c = e.containers?.[0];
    const conf = this.conf();
    return {
      container: e.containerNo === 'MSCU 000000 0' ? '' : e.containerNo,
      truck: e.truckNo,
      sizeType: e.size || c?.size || '',
      seal: c?.sealNo1 && c.sealNo1 !== '-' ? c.sealNo1 : '',
      needsReview: e.status === 'Review' || [conf.container, conf.truck].some((v) => typeof v === 'number' && v < 90),
      notes: '',
    };
  });

  /** Editable form: starts from the OCR values and resets when the event changes. */
  public readonly form = linkedSignal<OcrCorrection>(() => ({ ...this.initial() }));
  /** Selected camera view; back to the first one for each new event. */
  public readonly photoIndex = linkedSignal<GateEventItem, number>({ source: this.event, computation: () => 0 });
  public readonly basePath = computed(() => `/gate-events/${this.direction()}/review`);
  public readonly photos = computed(() => this.event().photos ?? []);
  public readonly sizeOptions = computed(() => {
    const cur = this.form().sizeType;
    return cur && !SIZE_TYPES.includes(cur) ? [cur, ...SIZE_TYPES] : SIZE_TYPES;
  });
  public readonly changed = computed(() => JSON.stringify(this.form()) !== JSON.stringify(this.initial()));

  public set<K extends keyof OcrCorrection>(key: K, value: OcrCorrection[K]): void {
    this.form.update((f) => ({ ...f, [key]: value }));
  }

  public confClass(v: number): string {
    if (v >= 90) return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300';
    if (v >= 80) return 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300';
    return 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300';
  }

  public reset(): void {
    this.form.set({ ...this.initial() });
  }

  public reRunOcr(): void {
    this.toast.emit('Re-run OCR requested (preview: the OCR service is not connected yet).');
  }

  public onSave(): void {
    const f = this.form();
    // Pin 2: no container number means the event stays in review.
    const corrected = { ...f, container: f.container.trim().toUpperCase(), truck: f.truck.trim().toUpperCase(), seal: f.seal.trim().toUpperCase() };
    if (!corrected.container) corrected.needsReview = true;
    this.form.set(corrected);
    this.save.emit(corrected);
  }
}
