import { Injectable, inject } from '@angular/core';
import { Observable, map, of } from 'rxjs';
import { GateEventService } from 'shared/services/gate-event.service';
import { CONTAINERS, Container } from './task-store';

/** A container found by search: a yard record and/or a gate event. */
export interface Found extends Container {
  hint?: string; // short location shown in the suggestion list
  gate?: { status: string; truck?: string; driver?: string; at?: string };
}

/**
 * One container lookup for every task screen (Create Task and the task list filter):
 * gate events from the API, matched by container number, plus the yard containers.
 */
@Injectable({ providedIn: 'root' })
export class ContainerSearch {
  private readonly gateApi = inject(GateEventService);

  /** Instant yard-only matches (no network). */
  local(q: string): Found[] {
    return this.merge(q.trim().toUpperCase(), []);
  }

  /** Gate-event matches merged with yard matches. Needs 2+ characters before it calls the API. */
  search(q: string): Observable<Found[]> {
    const query = q.trim().toUpperCase();
    if (query.length < 2) return of(this.merge(query, []));
    return this.gateApi.getVisits({ containerNumber: query, pageSize: 8 }).pipe(map((r) => this.merge(query, r.items ?? [])));
  }

  /** Gate-event visits first, then yard containers not already listed. */
  private merge(q: string, visits: any[]): Found[] {
    const out = new Map<string, Found>();
    const defaults = CONTAINERS[0];
    for (const v of visits) {
      const no = String(v.containerNumber ?? v.containers?.[0]?.containerNumber ?? '').toUpperCase();
      if (!no || !no.includes(q)) continue;
      const yard = CONTAINERS.find((x) => x.no === no);
      const at = v.createdAt ? new Date(v.createdAt).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }) : undefined;
      out.set(no, {
        ...(yard ?? { ...defaults, no, location: 'GATE', detail: 'At gate (not yet placed in yard)', hold: undefined, above: undefined }),
        sizeType: v.containerSize ? String(v.containerSize) : yard?.sizeType ?? defaults.sizeType,
        hint: yard?.location ?? 'At gate',
        gate: { status: String(v.status ?? ''), truck: v.truckNumber ?? undefined, driver: v.driverName ?? undefined, at },
      });
    }
    for (const y of CONTAINERS) if (y.no.includes(q) && !out.has(y.no)) out.set(y.no, { ...y, hint: y.location });
    return [...out.values()].slice(0, 10);
  }
}
