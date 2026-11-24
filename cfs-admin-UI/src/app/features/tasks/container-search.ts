import { Injectable, inject } from '@angular/core';
import { Observable, catchError, forkJoin, map, of, switchMap } from 'rxjs';
import { GateEventService } from 'shared/services/gate-event.service';
import { ContainerMoveRequest, DropLocation, TaskApi, containerTypeOf } from './task-api';

/** Destination of the container's most recent COMPLETED drop task, or undefined when it has none. */
export function lastDrop(drops: DropLocation[], containerNo: string): string | undefined {
  const no = containerNo.trim().toUpperCase();
  const done = drops.filter((d) => d.containerNo.trim().toUpperCase() === no && /complet/i.test(d.status) && d.location.trim());
  return done.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))[0]?.location.trim();
}
import { InventoryApiService } from 'shared/services/inventory-api.service';
import { Container } from './task-models';

const EMPTY_CONTAINER = { sizeType: '', location: '', detail: '', suggested: { slot: '', score: 0, tags: [] }, alternatives: [] };

/** A container found by search: a yard record and/or a gate event. */
export interface Found extends Container {
  hint?: string; // short location shown in the suggestion list
  gate?: { status: string; truck?: string; driver?: string; at?: string };
  /** the containers stacked above, with their yard locations (dig-out order) */
  aboveDetail?: Container[];
  /** True when the container's latest gate event is a Gate Out: it has left the yard. */
  gatedOut?: boolean;
  /** ISO type code read at the gate (22G1, 45R1...). */
  isoCode?: string;
  /** Container type from the inventory record (Dry, Reefer, Tank...), else from the ISO code. */
  containerType?: string;
  /** The Parking AI container-move request the suggestions came from (Re-run Optimization sends it again). */
  moveRequest?: ContainerMoveRequest;
}

/**
 * Size as the Gate Events page shows it for this container: the size of that container on the visit, else the
 * visit's size, else what the camera detected. Empty when the gate recorded none.
 */
function gateSize(v: any, no: string): { size: string; iso?: string } {
  const list: any[] = v.containers ?? v.Containers ?? [];
  const c = list.find((x) => String(x.containerNumber ?? x.ContainerNumber ?? '').replace(/\s+/g, '').toUpperCase() === no) ?? (list.length === 1 ? list[0] : undefined);
  const ev = (v.events ?? v.Events ?? []).find((e: any) => e.detectedContainerSize ?? e.DetectedContainerSize);
  const size = c?.size ?? c?.Size ?? v.containerSize ?? v.ContainerSize ?? ev?.detectedContainerSize ?? ev?.DetectedContainerSize ?? '';
  const iso = c?.isoCode ?? c?.IsoCode ?? ev?.detectedContainerIsoCode ?? ev?.DetectedContainerIsoCode;
  return { size: String(size), iso: iso ? String(iso) : undefined };
}

/** DRY / OPEN_TOP / reefer -> Dry / Open Top / Reefer. */
const typeLabel = (t: unknown): string | undefined =>
  t ? String(t).replace(/_/g, ' ').toLowerCase().replace(/\w/g, (ch) => ch.toUpperCase()) : undefined;

const OUT_STATUS = /depart|exit|gate.?out|left/i;
const evTime = (e: any): number => Date.parse(e?.capturedAt ?? e?.CapturedAt ?? '') || 0;

/** Time of a visit's latest gate event (falls back to the visit's own dates). */
function visitTime(v: any): number {
  const events: any[] = v.events ?? v.Events ?? [];
  const latest = Math.max(0, ...events.map(evTime));
  return latest || Date.parse(v.departedAt ?? v.arrivedAt ?? v.createdAt ?? '') || 0;
}

/** A visit that ended in a Gate Out: its status says so, or its latest event is an OUT / EXIT. */
function visitIsOut(v: any): boolean {
  if (OUT_STATUS.test(String(v.status ?? v.Status ?? ''))) return true;
  const events: any[] = [...(v.events ?? v.Events ?? [])].sort((a, b) => evTime(a) - evTime(b));
  const last = events[events.length - 1];
  return /OUT|EXIT/i.test(String(last?.eventType ?? last?.EventType ?? ''));
}

/** A task can be created only for a container that is gated in and has not gated out since. */
export const isGatedOut = (h: Found): boolean => !!h.gatedOut || OUT_STATUS.test(h.gate?.status ?? '');

/**
 * One container lookup for every task screen (Create Task, Manual Move, Cascading, task list filter):
 * the YardOps containers API (prefix search, container 360, holds, AI recommendation) plus gate events by container number.
 */
@Injectable({ providedIn: 'root' })
export class ContainerSearch {
  private readonly gateApi = inject(GateEventService);
  private readonly api = inject(TaskApi);
  private readonly inventory = inject(InventoryApiService, { optional: true });

  /** Type-ahead: yard containers and gate-event visits for the typed prefix (2+ characters). */
  search(q: string): Observable<Found[]> {
    const query = q.trim().toUpperCase();
    if (query.length < 2) return of([]);
    return forkJoin({
      yard: this.api.searchContainers(query).pipe(catchError(() => of([] as Container[]))),
      visits: this.gateApi.getVisits({ containerNumber: query, pageSize: 8 }).pipe(map((r) => r.items ?? []), catchError(() => of([] as any[]))),
    }).pipe(map(({ yard, visits }) => this.merge(query, yard, visits)));
  }

  /** Type-ahead for screens that create tasks: only containers still in the yard (gated in, not gated out). */
  searchInYard(q: string): Observable<Found[]> {
    return this.search(q).pipe(map((list) => list.filter((h) => !isGatedOut(h))));
  }

  /**
   * One container by number, as Create Task saw it: its gate visit (gate-recorded size, truck, gate status) merged
   * with the yard record. Task records carry no size, so Task Detail reads it here instead of from the yard alone.
   */
  lookup(no: string): Observable<Found> {
    const q = no.trim().toUpperCase();
    return this.search(q).pipe(switchMap((hits) => this.load(hits.find((h) => h.no === q) ?? ({ ...EMPTY_CONTAINER, no: q } as Found))));
  }

  /** Everything the task screens need for one container: location, holds, containers above, and the AI recommendation. */
  load(base: Found): Observable<Found> {
    return forkJoin({
      c: this.api.container(base.no).pipe(catchError(() => of(undefined))),
      holds: this.api.holds(base.no).pipe(catchError(() => of([] as { type: string }[]))),
      inv: (this.inventory?.containerDetail(base.no) ?? of(undefined)).pipe(catchError(() => of(undefined))),
      drops: this.api.dropLocations().pipe(catchError(() => of([] as DropLocation[]))),
    }).pipe(
      switchMap(({ c, holds, inv, drops }) => {
        // Where the container is now: its latest COMPLETED drop task's destination (GET /tasks/drop-locations). The yard
        // record still holds the place before that move, so a new task for the same container would start from the old slot.
        // Only the shown location / task source change; the AI request below is built exactly as before.
        const moved = base.gatedOut ? undefined : lastDrop(drops, base.no);
        const above = c?.above ?? base.above ?? [];
        const detail$ = above.length
          ? forkJoin(above.map((no) => this.api.container(no).pipe(catchError(() => of({ ...EMPTY_CONTAINER, no, location: '' } as Container)))))
          : of([] as Container[]);
        // AI suggestions: Parking AI container-move only (best slot + the other slots it returns).
        const size = (base.gate && base.sizeType) || String(inv?.sizeType ?? '') || c?.sizeType || base.sizeType;
        const cargo = containerTypeOf(base.isoCode || inv?.isoCode, size) ?? 'DRY';
        const hold = holds[0]?.type || c?.hold || base.hold;
        const weight = Number(inv?.grossWeightKg);
        const moveRequest: ContainerMoveRequest = {
            container_number: base.no,
            size: /4[05]/.test(size) ? 40 : 20,
            source_location: c?.location || base.location || 'GATE',
            ...(weight > 0 ? { weight_kg: weight } : {}),
            cargo_type: cargo,
            is_reefer: cargo === 'REEFER',
            requires_power: cargo === 'REEFER',
            hold_type: hold ? hold.toUpperCase() : 'NONE',
            top_k: 3,
          };
        const move$ = this.api.containerMove(moveRequest).pipe(catchError(() => of(undefined)));
        return forkJoin({ aboveDetail: detail$, move: move$ }).pipe(
          map(({ aboveDetail, move }): Found => {
            return {
            ...base,
            ...(c ?? {}),
            // Size, most trusted first: what the gate recorded (as on the Gate Events page), then the inventory API, then the
            // yard record. The yard record can disagree (BSIU2885666: gate and inventory say 20, the yard record says 40' Dry).
            sizeType: (base.gate && base.sizeType) || (inv?.sizeType ? String(inv.sizeType) : '') || c?.sizeType || base.sizeType,
            // ISO type code (gives the container type): the gate's, else the inventory record's.
            isoCode: base.isoCode || (inv?.isoCode ? String(inv.isoCode) : undefined),
            containerType: typeLabel(inv?.containerType ?? inv?.type ?? containerTypeOf(base.isoCode || inv?.isoCode, inv?.sizeType || c?.sizeType || base.sizeType)),
            hold,
            suggested: move?.suggested ?? base.suggested,
            alternatives: move?.suggested ? move.alternatives : base.alternatives,
            gate: base.gate,
            ...(moved ? { location: moved } : {}),
            hint: moved || c?.location || base.hint,
            aboveDetail,
            moveRequest,
            };
          }),
        );
      }),
    );
  }

  /**
   * Gate-event visits first, then yard containers not already listed. A container's Gate In and Gate Out can be
   * separate visits, so each container keeps its NEWEST visit: that one says whether it is still in the yard.
   */
  private merge(q: string, yard: Container[], visits: any[]): Found[] {
    const out = new Map<string, Found>();
    const empty = { slot: '', score: 0, tags: [] };
    const newest = new Map<string, any>();
    for (const v of visits) {
      const no = String(v.containerNumber ?? v.containers?.[0]?.containerNumber ?? '').toUpperCase();
      if (!no || !no.includes(q)) continue;
      const seen = newest.get(no);
      if (!seen || visitTime(v) > visitTime(seen)) newest.set(no, v);
    }
    for (const [no, v] of newest) {
      const y = yard.find((x) => x.no === no);
      const at = v.createdAt ? new Date(v.createdAt).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }) : undefined;
      out.set(no, {
        ...(y ?? { no, sizeType: '', location: 'GATE', detail: 'At gate (not yet placed in yard)', suggested: empty, alternatives: [] }),
        sizeType: gateSize(v, no).size || (y?.sizeType ?? ''),
        isoCode: gateSize(v, no).iso,
        hint: y?.location ?? 'At gate',
        gate: { status: String(v.status ?? ''), truck: v.truckNumber ?? undefined, driver: v.driverName ?? undefined, at },
        gatedOut: visitIsOut(v),
      });
    }
    for (const y of yard) if (!out.has(y.no)) out.set(y.no, { ...y, hint: y.location });
    return [...out.values()].slice(0, 10);
  }
}
