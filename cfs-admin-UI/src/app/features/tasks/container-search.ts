import { Injectable, inject } from '@angular/core';
import { Observable, catchError, forkJoin, map, of, switchMap } from 'rxjs';
import { GateEventService } from 'shared/services/gate-event.service';
import { TaskApi } from './task-api';
import { Container } from './task-models';

const EMPTY_CONTAINER = { sizeType: '', location: '', detail: '', suggested: { slot: '', score: 0, tags: [] }, alternatives: [] };

/** A container found by search: a yard record and/or a gate event. */
export interface Found extends Container {
  hint?: string; // short location shown in the suggestion list
  gate?: { status: string; truck?: string; driver?: string; at?: string };
  /** the containers stacked above, with their yard locations (dig-out order) */
  aboveDetail?: Container[];
}

/**
 * One container lookup for every task screen (Create Task, Manual Move, Cascading, task list filter):
 * the YardOps containers API (prefix search, container 360, holds, AI recommendation) plus gate events by container number.
 */
@Injectable({ providedIn: 'root' })
export class ContainerSearch {
  private readonly gateApi = inject(GateEventService);
  private readonly api = inject(TaskApi);

  /** Type-ahead: yard containers and gate-event visits for the typed prefix (2+ characters). */
  search(q: string): Observable<Found[]> {
    const query = q.trim().toUpperCase();
    if (query.length < 2) return of([]);
    return forkJoin({
      yard: this.api.searchContainers(query).pipe(catchError(() => of([] as Container[]))),
      visits: this.gateApi.getVisits({ containerNumber: query, pageSize: 8 }).pipe(map((r) => r.items ?? []), catchError(() => of([] as any[]))),
    }).pipe(map(({ yard, visits }) => this.merge(query, yard, visits)));
  }

  /** Everything the task screens need for one container: location, holds, containers above, and the AI recommendation. */
  load(base: Found): Observable<Found> {
    return forkJoin({
      c: this.api.container(base.no).pipe(catchError(() => of(undefined))),
      rec: this.api.recommend(base.no).pipe(catchError(() => of(undefined))),
      holds: this.api.holds(base.no).pipe(catchError(() => of([] as { type: string }[]))),
    }).pipe(
      switchMap(({ c, rec, holds }) => {
        const above = c?.above ?? base.above ?? [];
        const detail$ = above.length
          ? forkJoin(above.map((no) => this.api.container(no).pipe(catchError(() => of({ ...EMPTY_CONTAINER, no, location: '' } as Container)))))
          : of([] as Container[]);
        return detail$.pipe(
          map((aboveDetail): Found => ({
            ...base,
            ...(c ?? {}),
            sizeType: c?.sizeType || base.sizeType,
            hold: holds[0]?.type || rec?.hold || c?.hold || base.hold,
            suggested: rec?.suggested ?? base.suggested,
            alternatives: rec?.alternatives ?? base.alternatives,
            gate: base.gate,
            hint: c?.location || base.hint,
            aboveDetail,
          })),
        );
      }),
    );
  }

  /** Gate-event visits first, then yard containers not already listed. */
  private merge(q: string, yard: Container[], visits: any[]): Found[] {
    const out = new Map<string, Found>();
    const empty = { slot: '', score: 0, tags: [] };
    for (const v of visits) {
      const no = String(v.containerNumber ?? v.containers?.[0]?.containerNumber ?? '').toUpperCase();
      if (!no || !no.includes(q)) continue;
      const y = yard.find((x) => x.no === no);
      const at = v.createdAt ? new Date(v.createdAt).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }) : undefined;
      out.set(no, {
        ...(y ?? { no, sizeType: '', location: 'GATE', detail: 'At gate (not yet placed in yard)', suggested: empty, alternatives: [] }),
        sizeType: v.containerSize ? String(v.containerSize) : (y?.sizeType ?? ''),
        hint: y?.location ?? 'At gate',
        gate: { status: String(v.status ?? ''), truck: v.truckNumber ?? undefined, driver: v.driverName ?? undefined, at },
      });
    }
    for (const y of yard) if (!out.has(y.no)) out.set(y.no, { ...y, hint: y.location });
    return [...out.values()].slice(0, 10);
  }
}
