import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { Subscription } from 'rxjs';
import { TaskApi } from '../../task-api';
import { apiError } from '../../task-store';
import { PaginationComponent } from 'shared/components/molecules/pagination/pagination.component';
import { ImageViewerComponent } from 'shared/components/molecules/image-viewer/image-viewer.component';
import { GateCameraPhoto } from 'shared/components/molecules/gate-photo-strip/gate-photo-strip.component';
import { TranslatePipe } from 'shared/pipes';
import { LocalizationService } from 'app/core/services/localization.service';

/** One row of GET /yard-events, as the table shows it. */
export interface YardEvent {
  id: string;
  at: string; // eventTimestamp (else capturedAt)
  type: string; // STACKER_PICK / STACKER_DROP
  status: string; // PICK / DROP
  container: string;
  size: string;
  spot: string;
  device: string;
  sensor: string;
  distanceMm: number | null;
  pickup: boolean;
  drop: boolean;
  lat: number | null;
  lng: number | null;
  /** Tier exactly as the API sends it (`tier`); empty when null. */
  tier: string;
  image: string;
  /** Every camera image of the event (the first is the thumbnail). */
  images: { url: string; camera: string; at: string }[];
}

const num = (v: unknown): number | null => (v == null || v === '' || isNaN(Number(v)) ? null : Number(v));

export function mapYardEvent(e: any): YardEvent {
  const gps = e?.gps ?? {};
  return {
    id: String(e?.id ?? ''),
    at: String(e?.eventTimestamp ?? e?.capturedAt ?? e?.createdAt ?? ''),
    type: String(e?.eventType ?? ''),
    status: String(e?.eventStatus ?? ''),
    container: String(e?.containerNumber ?? e?.containerNo ?? ''),
    size: String(e?.containerSize ?? ''),
    spot: String(e?.parkingSpotName ?? ''),
    device: String(e?.deviceId ?? ''),
    sensor: [e?.sensorType, e?.sensorId].filter(Boolean).join(' · '),
    distanceMm: num(e?.distanceMm ?? e?.sensors?.[0]?.distanceMm),
    pickup: e?.pickupDetected === true,
    drop: e?.dropDetected === true,
    lat: num(e?.latitude ?? gps.latitude),
    lng: num(e?.longitude ?? gps.longitude),
    tier: e?.tier == null ? '' : typeof e.tier === 'object' ? JSON.stringify(e.tier) : String(e.tier),
    image: String(e?.images?.[0]?.url ?? e?.images?.[0]?.imageUrl ?? ''),
    images: (Array.isArray(e?.images) ? e.images : [])
      .map((i: any) => ({ url: String(i?.url ?? i?.imageUrl ?? ''), camera: String(i?.cameraId ?? i?.imageType ?? 'Camera'), at: String(i?.capturedAt ?? '') }))
      .filter((i: { url: string }) => i.url),
  };
}

const fmt = (iso: string) => {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '—' : d.toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).replace(',', '');
};

/** Tasks > Yard Events: the stacker's pick / drop events from GET /yard-events, one page at a time. */
@Component({
  selector: 'app-yard-events',
  standalone: true,
  imports: [PaginationComponent, ImageViewerComponent, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: block; }
      th, td { border: 1px solid #e2e8f0; }
      :host-context(.dark) th, :host-context(.dark) td { border-color: #334155; }
      .btn { height: 32px; border: 1px solid #cbd5e1; border-radius: 8px; background: #fff; padding: 0 10px; font-size: 13px; font-weight: 600; color: #0f172a; cursor: pointer; }
      .btn:disabled { opacity: 0.4; cursor: not-allowed; }
      :host-context(.dark) .btn { background: #111a2e; border-color: #334155; color: #e2e8f0; }
    `,
  ],
  template: `
    <div class="task-page flex flex-col gap-3">
      <section class="t-card overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111a2e]">
        <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
          <!-- Search: any text in the list (container, spot, event, time) -->
          <div class="relative flex min-w-[240px] max-w-md flex-1 items-center">
            <span class="material-icons-outlined pointer-events-none absolute left-3 text-base text-slate-400">search</span>
            <input type="text" [value]="q()" (input)="setQuery($any($event.target).value)" [placeholder]="'TASKS.SEARCH_YARD_EVENTS' | translate" [attr.aria-label]="'TASKS.SEARCH_YARD_EVENTS_ARIA' | translate"
              class="h-9 w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-9 pr-8 text-xs font-medium text-slate-800 outline-none focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200" />
            @if (q()) {<button type="button" class="absolute right-2.5 cursor-pointer text-xs text-slate-400 hover:text-slate-600" (click)="setQuery('')" [attr.aria-label]="'TASKS.CLEAR_SEARCH' | translate">✕</button>}
          </div>
          <div class="flex items-center gap-2">
            <!-- Filter: Detected = Pick / Drop -->
            <label class="flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300">{{ 'TASKS.DETECTED' | translate }}
              <select class="h-9 cursor-pointer rounded-xl border px-3 text-xs font-semibold outline-none" [value]="detected()" (change)="setDetected($any($event.target).value)"
                [class]="detected() ? 'border-brand bg-brand/10 text-brand' : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'">
                <option value="">{{ 'COMMON.ALL' | translate }}</option><option value="PICK">PICK</option><option value="DROP">DROP</option>
              </select>
            </label>
            @if (q() || detected()) {
              <button type="button" (click)="setQuery(''); setDetected('')" class="flex h-9 cursor-pointer items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-100">✕ {{ 'COMMON.CLEAR' | translate }}</button>
            }
            <button type="button" class="btn flex items-center gap-1" (click)="reload()" [title]="'COMMON.REFRESH' | translate"><span class="material-icons text-base" [class.animate-spin]="loading()">refresh</span>{{ 'COMMON.REFRESH' | translate }}</button>
          </div>
        </div>

        @if (error()) {<p class="px-4 py-3 text-sm font-semibold text-red-600">{{ error() }}</p>}

        <div class="overflow-x-auto">
          <table class="w-full text-left text-[13px] text-slate-800 dark:text-slate-200">
            <thead class="bg-slate-100 text-[13px] font-bold text-[#0f2851] dark:bg-slate-800/60 dark:text-slate-100">
              <tr>
                <th class="whitespace-nowrap px-3 py-3">{{ 'TASKS.GOOGLE_MAP' | translate }}</th><th class="whitespace-nowrap px-3 py-3">{{ 'TABLE.TIME' | translate }}</th><th class="whitespace-nowrap px-3 py-3">{{ 'TASKS.EVENT' | translate }}</th><th class="whitespace-nowrap px-3 py-3">{{ 'TABLE.CONTAINER_NO' | translate }}</th>
                <th class="whitespace-nowrap px-3 py-3">{{ 'TASKS.SIZE' | translate }}</th><th class="whitespace-nowrap px-3 py-3">{{ 'TASKS.PARKING_SPOT' | translate }}</th><th class="whitespace-nowrap px-3 py-3">{{ 'TASKS.DETECTED' | translate }}</th>
                <th class="whitespace-nowrap px-3 py-3">{{ 'YARD.GPS' | translate }}</th><th class="whitespace-nowrap px-3 py-3">{{ 'YARD.TIER' | translate }}</th><th class="whitespace-nowrap px-3 py-3">{{ 'TASKS.IMAGE' | translate }}</th>
              </tr>
            </thead>
            <tbody>
              @for (e of rows(); track e.id; let i = $index) {
                <tr [class]="i % 2 ? 'bg-slate-50 dark:bg-slate-800/30' : ''">
                  <td class="whitespace-nowrap px-3 py-2.5">
                    <!-- The event's GPS point on Google Maps, in a new tab -->
                    @if (mapUrl(e); as url) {
                      <a [href]="url" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1 font-semibold text-brand hover:underline" [title]="'Open ' + e.lat + ', ' + e.lng + ' on Google Maps'">
                        <span class="material-icons-outlined text-base">location_on</span>{{ 'TASKS.VIEW_ON_MAP' | translate }}
                      </a>
                    } @else {<span class="text-slate-400">—</span>}
                  </td>
                  <td class="whitespace-nowrap px-3 py-2.5">{{ fmt(e.at) }}</td>
                  <td class="whitespace-nowrap px-3 py-2.5 font-semibold" [class]="e.status === 'DROP' ? 'text-amber-600' : 'text-sky-600'">{{ e.status || e.type }}</td>
                  <td class="whitespace-nowrap px-3 py-2.5 font-mono font-bold">{{ e.container && e.container !== 'UNKNOWN' ? e.container : ('COMMON.UNKNOWN' | translate) }}</td>
                  <td class="whitespace-nowrap px-3 py-2.5">{{ e.size || '—' }}</td>
                  <td class="whitespace-nowrap px-3 py-2.5 font-mono">{{ e.spot || '—' }}</td>
                  <td class="whitespace-nowrap px-3 py-2.5">{{ (e.pickup ? 'TASKS.TYPE_PICKUP' : e.drop ? 'TASKS.TYPE_DROP' : '') ? ((e.pickup ? 'TASKS.TYPE_PICKUP' : 'TASKS.TYPE_DROP') | translate) : '—' }}</td>
                  <td class="whitespace-nowrap px-3 py-2.5 font-mono text-xs">{{ e.lat != null && e.lng != null ? e.lat.toFixed(6) + ', ' + e.lng.toFixed(6) : '—' }}</td>
                  <td class="whitespace-nowrap px-3 py-2.5">{{ e.tier || '—' }}</td>
                  <td class="px-3 py-2">
                    @if (e.image) {
                      <!-- Opens in the image viewer on this page, as on Gate Events -->
                      <button type="button" class="relative block cursor-zoom-in" (click)="openImages(e)" [title]="(e.images.length === 1 ? 'TASKS.VIEW_IMAGE_ONE' : 'TASKS.VIEW_IMAGES_MANY') | translate:{ count: e.images.length }">
                        <img [src]="e.image" [alt]="'TASKS.STACKER_CAMERA' | translate" class="h-10 w-16 rounded object-cover" loading="lazy" />
                        @if (e.images.length > 1) {<span class="absolute -right-1 -top-1 rounded-full bg-slate-900/80 px-1 text-[9px] font-bold text-white">{{ e.images.length }}</span>}
                      </button>
                    } @else {<span class="text-slate-400">—</span>}
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="10" class="py-12 text-center text-slate-500">{{ (loading() ? 'TASKS.LOADING_YARD_EVENTS' : q() || detected() ? 'TASKS.NO_YARD_EVENTS_MATCH' : 'TASKS.NO_YARD_EVENTS') | translate }}</td></tr>
              }
            </tbody>
          </table>
        </div>

        @if (viewer(); as v) {
          <app-image-viewer [photos]="v.photos" [startIndex]="0" [title]="v.title" (closed)="viewer.set(null)" />
        }

        <!-- Same pager as the other lists: "Showing 1 to 30 of 5402 events", page numbers, Rows per page -->
        <app-pagination [totalItems]="totalItems()" [currentPage]="page()" [pageSize]="pageSize()" [pageSizeOptions]="[10, 30, 50, 100]"
          [itemLabel]="'TASKS.EVENTS_LOWER' | translate" (pageChange)="page.set($event)" (pageSizeChange)="setPageSize($event)" />
      </section>
    </div>
  `,
})
export class YardEventsComponent {
  private readonly api = inject(TaskApi);
  private readonly i18n = inject(LocalizationService);
  readonly fmt = fmt;
  /** Google Maps at the event's GPS point (null without coordinates). */
  mapUrl(e: YardEvent): string | null {
    return e.lat != null && e.lng != null ? `https://www.google.com/maps/search/?api=1&query=${e.lat},${e.lng}` : null;
  }
  /** Rows per page (30 by default): page 1 = events 1-30, page 2 = 31-60, ... */
  readonly pageSize = signal(30);
  readonly page = signal(1);
  /** The page the API sent (when it pages on the server). */
  private readonly pageRows = signal<YardEvent[]>([]);
  /**
   * Every event, when the API ignores Page / PageSize and sends them all at once: the screen then pages them itself,
   * so the table still shows one page (30) at a time and page 2 the next 30.
   */
  private readonly all = signal<YardEvent[] | null>(null);
  /** The rows on screen: exactly one page. */
  /** Search text and the Detected filter ('' = all, PICK, DROP). */
  readonly q = signal('');
  readonly detected = signal<'' | 'PICK' | 'DROP'>('');
  setQuery(v: string): void {
    this.q.set(v);
    this.page.set(1);
  }
  setDetected(v: string): void {
    this.detected.set(v === 'PICK' || v === 'DROP' ? v : '');
    this.page.set(1);
  }
  /** Events matching the search and the Detected filter (the whole list when the API sent it all, else this page). */
  private readonly matching = computed(() => {
    const q = this.q().trim().toLowerCase();
    const d = this.detected();
    return (this.all() ?? this.pageRows()).filter(
      (e) =>
        (!d || (d === 'PICK' ? e.pickup || e.status === 'PICK' : e.drop || e.status === 'DROP')) &&
        (!q || [e.container, e.spot, e.status, e.type, e.size, fmt(e.at)].some((v) => v.toLowerCase().includes(q))),
    );
  });
  /** The rows on screen: exactly one page of the matching events. */
  readonly rows = computed(() => (this.all() ? this.matching().slice((this.page() - 1) * this.pageSize(), this.page() * this.pageSize()) : this.matching()));
  /** Total from the API (or the full list's length), or null when it sends no count. */
  private readonly apiTotal = signal<number | null>(null);
  readonly total = computed(() => (this.all() ? this.matching().length : this.q() || this.detected() ? this.matching().length : this.apiTotal()));
  readonly loading = signal(false);
  readonly error = signal('');
  /**
   * Total for the pager: the API's count; without one, the events seen so far plus one more page while the current
   * page is full (so Next stays available).
   * ponytail: without a count from the API the "of N" grows page by page; ask the backend for totalCount.
   */
  readonly totalItems = computed(() => this.total() ?? (this.page() - 1) * this.pageSize() + this.rows().length + (this.rows().length === this.pageSize() ? this.pageSize() : 0));
  setPageSize(n: number): void {
    this.pageSize.set(n);
    this.page.set(1);
  }
  private readonly tick = signal(0);
  private sub?: Subscription;

  constructor() {
    // One page of GET /yard-events (Page / PageSize); reloads on page change or Refresh.
    effect(() => {
      const page = this.page();
      const size = this.pageSize();
      this.tick();
      untracked(() => {
        if (this.all()) return; // the whole list is already here: the page is cut from it, no new call
        this.sub?.unsubscribe();
        this.loading.set(true);
        this.error.set('');
        this.sub = this.api.yardEvents(page, size).subscribe({
          next: (r) => {
            const list = r.items.map(mapYardEvent);
            // More than one page came back: the API sent everything, so keep it and page it here.
            if (list.length > size) this.all.set(list);
            else { this.pageRows.set(list); this.apiTotal.set(r.total); }
            this.loading.set(false);
          },
          error: (e) => { this.pageRows.set([]); this.loading.set(false); this.error.set(apiError(e, this.i18n.translate('TASKS.YARD_EVENTS_LOAD_FAILED'))); },
        });
      });
    });
    inject(DestroyRef).onDestroy(() => this.sub?.unsubscribe());
  }

  /** The event whose images are open in the viewer. */
  readonly viewer = signal<{ photos: GateCameraPhoto[]; title: string } | null>(null);
  openImages(e: YardEvent): void {
    const title = `${e.status || e.type}${e.spot ? ' · ' + e.spot : ''}${e.container && e.container !== 'UNKNOWN' ? ' · ' + e.container : ''}`;
    this.viewer.set({
      title,
      photos: e.images.map((i) => ({ label: i.camera, color: '#0ea5e9', tag: e.status || 'STACKER', url: i.url, createdAt: i.at, formattedCreatedAt: i.at ? fmt(i.at) : undefined })),
    });
  }

  reload(): void {
    this.all.set(null); // fetch again
    this.tick.update((n) => n + 1);
  }
}
