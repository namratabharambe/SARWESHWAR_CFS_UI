import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { forkJoin, map, of, switchMap } from 'rxjs';
import { AuthService } from 'core/auth/auth.service';
import { DashboardService } from '../dashboard/services/dashboard.service';
import { GateEventService } from 'shared/services/gate-event.service';
import { InventoryService } from 'shared/services/inventory.service';
import { VisitsPagedResponse } from 'shared/types/gate-event/gate-event.interface';
import { parseAnyDate, uniqueVisits } from 'shared/utils/date-filter.util';

const DAY_MS = 86_400_000;
const IN_EVENT = /IN|ENTER/;
const OUT_EVENT = /OUT|EXIT/;
const evType = (e: any): string => String(e?.eventType ?? e?.EventType ?? '').toUpperCase();
const evTime = (e: any): number | null => parseAnyDate(e?.capturedAt ?? e?.CapturedAt)?.getTime() ?? null;

/** Dwell buckets (whole days), light to severe. */
export const DWELL_BUCKETS = [
  { label: '0-3', min: 0, max: 3, color: '#15803d' },
  { label: '4-7', min: 4, max: 7, color: '#facc15' },
  { label: '8-15', min: 8, max: 15, color: '#f97316' },
  { label: '16+', min: 16, max: Infinity, color: '#b91c1c' },
] as const;

/**
 * Dwell time for the Inventory page, from the same gate visits as the Gate Events page: a container is in the yard when
 * its latest gate event is a Gate In, and its dwell is the time since that Gate In. The in-yard total comes from the
 * Dashboard's In Yard KPI logic, evaluated at the date picked on the Inventory page (now when none is picked).
 */
@Injectable({ providedIn: 'root' })
export class InventoryDwellService {
  private readonly gate = inject(GateEventService);
  private readonly auth = inject(AuthService);
  private readonly dashboard = inject(DashboardService);
  private readonly inventory = inject(InventoryService);

  private readonly visits = signal<any[]>([]);

  constructor() {
    effect(() => this.load(this.auth.selectedSiteId() || undefined, this.auth.selectedClientId() || undefined));
  }

  private load(siteId?: string, clientId?: string): void {
    const q = { siteId: siteId || this.auth.getActiveSiteId() || undefined, clientId: clientId || this.auth.getActiveClientId() || undefined };
    this.gate
      .getVisits({ ...q, page: 1, pageSize: 200 })
      .pipe(
        switchMap((res: VisitsPagedResponse) => {
          const first: any[] = res?.items ?? (Array.isArray(res) ? (res as any) : []);
          const total = typeof res?.totalCount === 'number' ? res.totalCount : first.length;
          if (!first.length || total <= first.length) return of(first);
          const size = first.length; // the server may cap the page size
          const rest = Array.from({ length: Math.ceil(total / size) - 1 }, (_, i) => this.gate.getVisits({ ...q, page: i + 2, pageSize: size }));
          return forkJoin(rest).pipe(map((pages) => first.concat(...pages.map((p) => p?.items ?? []))));
        }),
      )
      .subscribe({ next: (items) => this.visits.set(uniqueVisits(items)), error: () => this.visits.set([]) });
  }

  /** Per container: its gate events in time order. */
  private readonly timelines = computed(() => {
    const map = new Map<string, { t: number; type: 'IN' | 'OUT' }[]>();
    const add = (no: string, t: number | null, type: 'IN' | 'OUT') => {
      if (t === null) return;
      const list = map.get(no) ?? [];
      list.push({ t, type });
      map.set(no, list);
    };
    for (const v of this.visits()) {
      const events: any[] = v.events ?? v.Events ?? [];
      const inAt = evTime(events.find((e) => IN_EVENT.test(evType(e)))) ?? (events.length ? null : parseAnyDate(v.arrivedAt ?? v.ArrivedAt)?.getTime() ?? null);
      const outAt = evTime(events.find((e) => OUT_EVENT.test(evType(e)))) ?? (events.length ? null : parseAnyDate(v.departedAt ?? v.DepartedAt)?.getTime() ?? null);
      const raw = v.containers ?? v.Containers;
      const nos: unknown[] = Array.isArray(raw) && raw.length ? raw.map((c: any) => c.containerNumber ?? c.ContainerNumber ?? v.containerNumber ?? v.ContainerNumber) : [v.containerNumber ?? v.ContainerNumber];
      for (const n of nos) {
        const no = String(n ?? '').replace(/\s+/g, '').toUpperCase();
        if (!no || no === '-' || no === 'MSCU0000000' || no.includes('PENDING') || no.includes('UNKNOWN')) continue;
        add(no, inAt, 'IN');
        add(no, outAt, 'OUT');
      }
    }
    for (const list of map.values()) list.sort((a, b) => a.t - b.t || (a.type === b.type ? 0 : a.type === 'IN' ? -1 : 1));
    return map;
  });

  /** Moment the yard is looked at: end of the date picked on the Inventory page, capped at now. */
  public readonly at = computed<number>(() => {
    const d = parseAnyDate(this.inventory.rangeTo()) ?? parseAnyDate(this.inventory.dateFilter());
    return d ? Math.min(new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999).getTime(), Date.now()) : Date.now();
  });

  /** In-yard total (Dashboard In Yard KPI logic) and the containers per dwell bucket. */
  public readonly dwell = computed(() => {
    const at = this.at();
    const total = this.dashboard.inYardAt(at);
    const counts: number[] = DWELL_BUCKETS.map(() => 0);
    for (const events of this.timelines().values()) {
      let last: (typeof events)[number] | undefined;
      for (const e of events) if (e.t <= at) last = e;
      if (last?.type !== 'IN') continue;
      const days = Math.floor((at - last.t) / DAY_MS);
      const i = DWELL_BUCKETS.findIndex((b) => days >= b.min && days <= b.max);
      if (i >= 0) counts[i]++;
    }
    const bars = DWELL_BUCKETS.map((b, i) => ({ ...b, count: counts[i], percent: total ? Math.min(100, +((counts[i] / total) * 100).toFixed(1)) : 0 }));
    return { total, bars };
  });
}
