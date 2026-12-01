import { Injectable, computed, inject, signal } from '@angular/core';
import { DashboardService } from 'app/features/dashboard/services/dashboard.service';
import { AuthService } from 'core/auth/auth.service';
import { DateRangeValue, presetRange } from 'shared/components/molecules/date-picker/date-range-preset-picker.component';
import { GateEventService } from 'shared/services/gate-event.service';
import { GateActivityItem } from 'shared/types/dashboard/dashboard.interface';
import { GateCountsResponse, VisitListItemDto } from 'shared/types/gate-event/gate-event.interface';
import { isVisitDeparture, parseAnyDate } from 'shared/utils/date-filter.util';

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

  /** Date range shared by the report screens (defaults to Last 24 Hours). */
  public readonly range = signal<DateRangeValue>(presetRange('Last 24 Hours'));

  /** Live counts from GET /gate/counts for the active filter range. */
  public readonly gateCounts = signal<GateCountsResponse | null>(null);

  /** Range-filtered activities & visits loaded from GET /gate/visits. */
  private readonly _activities = signal<GateActivityItem[]>([]);
  private readonly _visits = signal<VisitListItemDto[]>([]);
  private readonly _hasLoadedVisits = signal<boolean>(false);

  public loadGateCounts(): void {
    this.loadForRange();
  }

  public loadForRange(): void {
    if (!this.gateEventService) return;
    const siteId = this.auth?.getActiveSiteId() || undefined;
    const clientId = this.auth?.getActiveClientId() || undefined;
    const { start, end } = this.range();
    const fromIso = new Date(start).toISOString();
    const toIso = new Date(end).toISOString();
    const seq = ++this.loadSeq;

    this.gateEventService.getGateCounts(siteId, clientId, fromIso, toIso).subscribe({
      next: (counts) => {
        if (seq !== this.loadSeq) return;
        if (counts) {
          this.gateCounts.set(counts);
        }
      },
      error: () => {},
    });

    this.gateEventService.getAllVisits({ siteId, clientId, from: fromIso, to: toIso }).subscribe({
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
        this._hasLoadedVisits.set(true);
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

    for (const visit of items) {
      const events = visit.events ?? [];
      const outEvent = events.find((ev: any) => String(ev.eventType ?? '').toUpperCase().includes('OUT'));
      const inEvent = events.find((ev: any) => String(ev.eventType ?? '').toUpperCase().includes('IN'));

      if (inEvent && outEvent) {
        mapped.push(buildItem(visit, 'OUT', outEvent, `${visit.visitId}-out`));
        mapped.push(buildItem(visit, 'IN', inEvent, `${visit.visitId}-in`));
      } else if (outEvent || isVisitDeparture(visit)) {
        mapped.push(buildItem(visit, 'OUT', outEvent || events[0]));
      } else {
        mapped.push(buildItem(visit, 'IN', inEvent || events[0]));
      }
    }
    return mapped;
  }

  private readonly activities = computed(() =>
    this._hasLoadedVisits() ? this._activities() : this.dashboard.gateActivities(),
  );

  private readonly inRange = computed(() => {
    const { start, end } = this.range();
    return this.activities().filter((a) => (a.timestamp ?? 0) >= start && (a.timestamp ?? 0) < end);
  });

  /** Gate events in the selected range (the Executive page's Container Movement Trend, same chart as the Dashboard). */
  public readonly rangeActivities = this.inRange;
  public readonly gateIn = computed(() => this.inRange().filter((a) => a.type === 'IN').length);
  public readonly gateOut = computed(() => this.inRange().filter((a) => a.type === 'OUT').length);
  public readonly hasGateData = computed(() => this.gateIn() + this.gateOut() > 0);

  /** Gate In / Gate Out per day across the selected range. */
  public readonly daily = computed(() => {
    const { start, end } = this.range();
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
      const { start, end } = this.range();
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
