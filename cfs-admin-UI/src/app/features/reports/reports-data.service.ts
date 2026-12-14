import { Injectable, computed, inject, signal } from '@angular/core';
import { DashboardService } from 'app/features/dashboard/services/dashboard.service';
import { AuthService } from 'core/services/auth/auth.service';
import { DateRangeValue, presetRange } from 'shared/components/molecules/date-picker/date-range-preset-picker.component';
import { fmtAmPm } from 'shared/components/molecules/date-picker/time-range-picker.component';
import { GateEventService } from 'shared/services/gate-event.service';
import { GateActivityItem } from 'shared/types/dashboard/dashboard.interface';
import { GateCountsResponse, VisitListItemDto } from 'shared/types/gate-event/gate-event.interface';
import { parseAnyDate, uniqueVisits } from 'shared/utility/date-filter.util';

const DAY_MS = 86_400_000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayStart = (t: number): number => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};
export const dayLabel = (t: number): string => `${String(new Date(t).getDate()).padStart(2, '0')} ${MONTHS[new Date(t).getMonth()]}`;

/**
 * Live numbers for the report screens. Loads /gate/counts and /gate/visits for the selected date range and site/client
 * context, falling back to DashboardService or demo values when unavailable.
 */
@Injectable({ providedIn: 'root' })
export class ReportsDataService {
  private readonly dashboard = inject(DashboardService);
  private readonly gateEventService = inject(GateEventService, { optional: true });
  private readonly auth = inject(AuthService, { optional: true });
  private loadSeq = 0;

  /** Dates picked on the report screens (defaults to Last 24 Hours). The numbers use `window`, which adds the time range. */
  public readonly range = signal<DateRangeValue>(presetRange('Last 24 Hours'));
  /** Time range from the same picker ("HH:mm", '' = none): From time on the first day, To time on the last (as Gate Events). */
  public readonly timeFrom = signal('');
  public readonly timeTo = signal('');

  /** The window every report number covers: the dates with the time range on them; [start, end) in epoch ms. */
  public readonly window = computed<DateRangeValue>(() => {
    const { start, end, label } = this.range();
    const from = this.timeFrom();
    const to = this.timeTo();
    if (!from && !to) return { start, end, label };
    const day = (t: number) => new Date(new Date(t).getFullYear(), new Date(t).getMonth(), new Date(t).getDate()).getTime();
    const ms = (hhmm: string) => (+hhmm.slice(0, 2) * 60 + +hhmm.slice(3, 5)) * 60_000;
    return {
      start: from ? day(start) + ms(from) : start,
      end: to ? day(end - 1) + ms(to) + 60_000 : end, // the To minute is included
      label: `${label} · ${fmtAmPm(from) || '…'} – ${fmtAmPm(to) || '…'}`,
    };
  });

  /** Gate events of the last 24 hours up to now (GateEventService.last24hGateCounts): the Dashboard / Gate Events count. */
  public readonly last24 = signal<{ gateIn: number | null; gateOut: number | null } | null>(null);

  /**
   * On the default view (Last 24 Hours, no time range) Gate In / Gate Out are that count, so they match the Dashboard,
   * Gate Events and Gate Operations "(24 Hrs)" cards. (The preset itself runs to the next whole hour.)
   */
  public readonly gate24 = computed<{ gateIn: number; gateOut: number } | null>(() => {
    const n = this.last24();
    if (this.range().label !== 'Last 24 Hours' || this.timeFrom() || this.timeTo() || n?.gateIn == null || n?.gateOut == null) return null;
    return { gateIn: n.gateIn, gateOut: n.gateOut };
  });

  /** Live counts from GET /gate/counts for the active filter range. */
  public readonly gateCounts = signal<GateCountsResponse | null>(null);

  /** Range-filtered activities & visits loaded from GET /gate/visits. */
  private readonly _activities = signal<GateActivityItem[]>([]);
  private readonly _visits = signal<VisitListItemDto[]>([]);
  private readonly _hasLoadedVisits = signal<boolean>(false);
  /** True once the window's gate events came back: gateIn / gateOut are then counted as Gate Events counts them. */
  public readonly eventsLoaded = this._hasLoadedVisits.asReadonly();

  public loadGateCounts(): void {
    this.loadForRange();
  }

  public loadForRange(): void {
    if (!this.gateEventService) return;
    const siteId = this.auth?.getActiveSiteId() || undefined;
    const clientId = this.auth?.getActiveClientId() || undefined;
    const { start, end } = this.window();
    const fromIso = new Date(start).toISOString();
    const toIso = new Date(end).toISOString();
    const seq = ++this.loadSeq;

    this.gateEventService.last24hGateCounts(siteId, clientId).subscribe((n) => {
      if (seq === this.loadSeq) this.last24.set(n);
    });

    this.gateEventService.getGateCounts(siteId, clientId, fromIso, toIso).subscribe({
      next: (counts) => {
        if (seq !== this.loadSeq) return;
        if (counts) {
          this.gateCounts.set(counts);
        }
      },
      error: () => {},
    });

    // Same query as Gate Events with a date range: events whose capturedAt is in the window (eventFrom / eventTo).
    this.gateEventService.getAllVisits({ siteId, clientId, eventFrom: fromIso, eventTo: new Date(end - 1).toISOString() }).subscribe({
      next: ({ items }) => {
        if (seq !== this.loadSeq) return;
        const list = Array.isArray(items) ? items : [];
        this._visits.set(list);
        this._activities.set(this.mapVisitsToActivities(list));
        this._hasLoadedVisits.set(true);
      },
      error: () => {
        if (seq !== this.loadSeq) return;
        this._visits.set([]);
        this._activities.set([]);
        this._hasLoadedVisits.set(false);
      },
    });
  }

  private mapVisitsToActivities(items: VisitListItemDto[]): GateActivityItem[] {
    const mapped: GateActivityItem[] = [];
    const buildItem = (visit: any, type: 'IN' | 'OUT', ev: any, customId?: string): GateActivityItem => {
      const conf = visit.containerConfidence ?? ev?.detectedContainerConfidence ?? 0.95;
      const dateObj =
        parseAnyDate(
          ev?.capturedAt ?? (type === 'OUT' ? (visit.departedAt ?? visit.createdAt) : (visit.arrivedAt ?? visit.createdAt)),
        ) || new Date();
      const containerCode = visit.containerNumber || ev?.detectedContainerNumber || 'Pending OCR';
      return {
        id: customId || visit.visitId,
        time: dateObj.toISOString(),
        type,
        truckNo: visit.truckNumber || ev?.detectedTruckNumber || '',
        containerNo: containerCode,
        sizeType: visit.containerSize ? `${visit.containerSize}' FT` : "40' FT",
        direction: type === 'OUT' ? 'Export' : 'Import',
        ocrResult: containerCode,
        ocrConfidence: Math.round(conf > 1 ? conf : conf * 100),
        status: visit.status === 'IN_YARD' || visit.status === 'DEPARTED' ? 'Verified' : 'Review',
        imageUrl: '',
        timestamp: dateObj.getTime(),
      };
    };

    // As Gate Events lists them: a visit with both events is two rows; one event is its own direction. A visit sent once per
    // event (event-time paging) gives the same rows twice over, so rows are kept once by visit and direction.
    const seen = new Set<string>();
    const add = (visit: any, type: 'IN' | 'OUT', ev: any) => {
      const id = `${visit.visitId ?? visit.id}-${type.toLowerCase()}`;
      if (seen.has(id)) return;
      seen.add(id);
      mapped.push(buildItem(visit, type, ev, id));
    };
    for (const visit of uniqueVisits(items)) {
      const events: any[] = visit.events ?? [];
      const type = (ev: any) => String(ev?.eventType ?? '').toUpperCase();
      const outEvent = events.find((ev) => /OUT|EXIT/.test(type(ev)));
      const inEvent = events.find((ev) => /IN|ENTER/.test(type(ev)) && !/OUT|EXIT/.test(type(ev)));
      if (outEvent) add(visit, 'OUT', outEvent);
      if (inEvent) add(visit, 'IN', inEvent);
      if (!inEvent && !outEvent) add(visit, /DEPART/i.test(String(visit.status ?? '')) ? 'OUT' : 'IN', events[0]);
    }
    return mapped;
  }

  private readonly activities = computed(() =>
    this._hasLoadedVisits() ? this._activities() : this.dashboard.gateActivities(),
  );

  private readonly inRange = computed(() => {
    const { start, end } = this.window();
    return this.activities().filter((a) => (a.timestamp ?? 0) >= start && (a.timestamp ?? 0) < end);
  });

  /** Gate events in the selected range (the Executive page's Container Movement Trend, same chart as the Dashboard). */
  public readonly rangeActivities = this.inRange;
  public readonly gateIn = computed(() => this.inRange().filter((a) => a.type === 'IN').length);
  public readonly gateOut = computed(() => this.inRange().filter((a) => a.type === 'OUT').length);
  public readonly hasGateData = computed(() => this.gateIn() + this.gateOut() > 0);

  /** Gate In / Gate Out per day across the selected range. */
  public readonly daily = computed(() => {
    const { start, end } = this.window();
    const days: number[] = [];
    for (let t = dayStart(start); t < end; t += DAY_MS) days.push(t);
    const rows = days.slice(-31);
    const index = new Map(rows.map((t, i) => [t, i]));
    const gateIn = rows.map(() => 0);
    const gateOut = rows.map(() => 0);
    for (const a of this.inRange()) {
      const i = index.get(dayStart(a.timestamp ?? 0));
      if (i !== undefined) (a.type === 'IN' ? gateIn : gateOut)[i]++;
    }
    return { days: rows, labels: rows.map(dayLabel), gateIn, gateOut };
  });

  /** Containers in the yard split Import / Export / Empty for the active range (or dashboard fallback). */
  public readonly yard = computed(() => {
    if (this._hasLoadedVisits()) {
      const { start, end } = this.window();
      const inYard = new Map<string, 'Import' | 'Export' | 'Empty'>();
      for (const v of this._visits() as any[]) {
        const events: any[] = v.events ?? v.Events ?? [];
        const inEv = events.find((e) => /IN|ENTER/.test(String(e.eventType ?? e.EventType ?? '').toUpperCase()));
        const outEv = events.find((e) => /OUT|EXIT/.test(String(e.eventType ?? e.EventType ?? '').toUpperCase()));
        const inAt = parseAnyDate(inEv?.capturedAt ?? v.arrivedAt ?? v.createdAt)?.getTime() ?? null;
        const outAt = parseAnyDate(outEv?.capturedAt ?? v.departedAt)?.getTime() ?? null;
        if (inAt !== null && inAt >= start && inAt < end && (!outAt || outAt >= end)) {
          const c = v.containers?.[0];
          const cargoRaw = String(c?.cargoType ?? '').toLowerCase();
          const fullEmpty = String(c?.fullOrEmpty ?? '').toLowerCase();
          const cargo: 'Import' | 'Export' | 'Empty' = cargoRaw.includes('export')
            ? 'Export'
            : cargoRaw.includes('empty') || fullEmpty.includes('empty')
              ? 'Empty'
              : 'Import';
          const no = String(v.containerNumber ?? c?.containerNumber ?? v.visitId ?? '').toUpperCase();
          if (no) inYard.set(no, cargo);
        }
      }
      if (inYard.size > 0) {
        const vals = Array.from(inYard.values());
        const importCount = vals.filter((x) => x === 'Import').length;
        const exportCount = vals.filter((x) => x === 'Export').length;
        const emptyCount = vals.filter((x) => x === 'Empty').length;
        return { importCount, exportCount, emptyCount, hazardousCount: 0, total: vals.length };
      }
    }
    return this.dashboard.yardBreakdown();
  });

  public readonly activeAlerts = this.dashboard.activeAlertCount;
  public readonly avgTurnaroundMinutes = this.dashboard.avgTurnaroundMinutes;
  public readonly totalContainers = computed(
    () => this.gateCounts()?.totalCount ?? this.dashboard.gateCounts()?.totalCount ?? 0,
  );
}
