import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ImageViewerComponent } from 'shared/components/molecules/image-viewer/image-viewer.component';
import type { GateEventItem } from '../../gate-events.component';
import { laneFromDevice, stableHash } from '../../gate-events.util';

interface OcrRow {
  label: string;
  value: string;
  /** OCR confidence %, null when the API doesn't send one for this field. */
  conf: number | null;
}

const TRANSPORTERS = ['Shree Logistics', 'OM Trans', 'Patel Transport', 'VRL Logistics', 'SafeMove'];

/** HTML-escapes text, then colors JSON keys and string values (Tailwind classes, so they apply inside innerHTML). */
function highlightJson(json: string): string {
  const esc = json.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return esc.replace(/("(?:\\.|[^"\\])*")(\s*:)?/g, (_m, str: string, colon?: string) =>
    colon
      ? `<span class="text-[#0f2851] dark:text-blue-200">${str}</span>${colon}`
      : `<span class="text-rose-600 dark:text-rose-300">${str}</span>`,
  );
}

/**
 * Arrival Event Details (PN120 board M09, screen 3) for one inbound event: images, OCR results, additional info,
 * the visit record as JSON, notes, Reject Arrival and Validate & Queue Task. ‹ › step through the Truck Queue order.
 * Validate / Reject only update the screen until the task API exists (board pin 1: the backend must validate first).
 */
@Component({
  selector: 'app-arrival-details',
  standalone: true,
  imports: [RouterLink, ImageViewerComponent],
  templateUrl: './arrival-details.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ArrivalDetailsComponent {
  public readonly event = input.required<GateEventItem>();
  public readonly prevId = input<string | null>(null);
  public readonly nextId = input<string | null>(null);

  public readonly back = output<void>();
  public readonly validate = output<GateEventItem>();
  public readonly reject = output<GateEventItem>();
  public readonly reRunOcr = output<GateEventItem>();
  public readonly toast = output<string>();

  public readonly jsonView = signal<'formatted' | 'raw'>('formatted');
  public readonly notes = signal('');
  public readonly menuOpen = signal(false);
  public readonly viewerIndex = signal<number | null>(null);

  private readonly inEvent = computed<any>(() => {
    const events: any[] = this.event().rawVisit?.events ?? [];
    return events.find((x) => /IN|ENTER/i.test(String(x.eventType ?? x.EventType ?? ''))) ?? events[0];
  });

  public readonly eventId = computed(() => String(this.inEvent()?.sourceEventId ?? this.event().rawVisit?.visitId ?? this.event().id));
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
        ? e.containers.map((x) => ({ label: `Container ${x.index}`, value: x.containerNo, conf: x.confidence }))
        : [{ label: 'Container No.', value: e.containerNo, conf: c?.confidence ?? e.confidence }];
    const seal = c?.sealNo1 && c.sealNo1 !== '-' ? c.sealNo1 : '—';
    return [
      ...containerRows,
      { label: 'Truck No.', value: e.truckNo || '—', conf: pct(truckConf) },
      { label: 'Size / Type', value: e.size || c?.size || '—', conf: c?.confidence ?? null },
      { label: 'Seal No.', value: seal, conf: null },
      { label: 'Condition', value: e.damageFlag ? 'Damaged' : c?.condition || 'Good', conf: null },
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
      { label: 'Driver Name', value: driver, demo: false },
      { label: 'Mobile No.', value: '98' + String(h % 100_000_000).padStart(8, '0'), demo: true },
      { label: 'Transporter', value: TRANSPORTERS[h % TRANSPORTERS.length], demo: true },
      { label: 'Appointment ID', value: `APT${ymd}${String(h % 1000).padStart(3, '0')}`, demo: true },
      { label: 'Documents', value: '3 / 3 Verified', demo: true },
    ];
  });

  /** The gate visit record from the API, as the board's "Port Authority JSON" panel. */
  private readonly record = computed(() => this.event().rawVisit ?? this.event().rawDto ?? {});
  public readonly jsonFormatted = computed(() => highlightJson(JSON.stringify(this.record(), null, 2)));
  public readonly jsonRaw = computed(() => JSON.stringify(this.record()));

  public confClass(conf: number): string {
    if (conf >= 90) return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300';
    if (conf >= 80) return 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300';
    return 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300';
  }

  public copyEventId(): void {
    this.menuOpen.set(false);
    navigator.clipboard?.writeText(this.eventId()).then(
      () => this.toast.emit(`Event ID ${this.eventId()} copied.`),
      () => this.toast.emit('Could not copy the event ID.'),
    );
  }

  public onReRunOcr(): void {
    this.menuOpen.set(false);
    this.reRunOcr.emit(this.event());
  }
}
