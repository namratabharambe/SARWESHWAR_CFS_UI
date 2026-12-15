import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, catchError, from, map, mergeMap, of, shareReplay, switchMap, tap, throwError, toArray } from 'rxjs';
import { AuthService } from 'core/services/auth/auth.service';
import { InventoryApiService, pick, rowsOf } from 'shared/services/inventory-api.service';
import { EMPTY_ADVANCED, recordsParams } from 'shared/types/inventory/inventory-view';

/** One hold put on a container (customs or other), with why, what is inside and how it was released. */
export interface CustomsHold {
  /** The API's id for the hold. */
  id?: string;
  /** Reference, e.g. HOLD20261208-001. */
  ref: string;
  containerNo: string;
  type: string;
  /** Why the container is held. */
  reason: string;
  /** What is in the container (cargo / material). */
  material: string;
  /** Free notes (BOE no., officer instructions, ...). */
  notes: string;
  createdBy: string;
  /** ISO time. */
  createdAt: string;
  status: 'Active' | 'Released';
  releasedAt?: string;
  releasedBy?: string;
  /** Optional note given on release. */
  releaseNote?: string;
  size?: string;
  line?: string;
  location?: string;
  cargo?: string;
  /** Known only from the container row (it is on hold, of this type), not from a hold record: no ref, so no release here. */
  partial?: boolean;
}

export interface NewCustomsHold {
  containerNo: string;
  type: string;
  reason: string;
  material: string;
  notes: string;
}

/** GET /inventory/holds query. */
export interface HoldQuery {
  status?: 'Active' | 'Released';
  search?: string;
  type?: string;
  /** yyyy-mm-dd */
  from?: string;
  to?: string;
  page: number;
  pageSize: number;
  sort: 'createdDesc' | 'createdAsc';
}

/** GET /inventory/holds/summary. */
export interface HoldSummary {
  onHold: number;
  heldOver48h: number;
  heldToday: number;
  releasedToday: number;
  byType: { type: string; count: number }[];
}

export const CUSTOMS_HOLD_TYPE = 'Customs Hold';
/** Where holds were kept in the browser before the API had a hold list; cleared on start. */
const OLD_REGISTER_KEY = 'cfs.customs.holds.v1';

const s = (r: any, ...k: string[]): string => {
  const v = pick(r, ...k);
  return v === null || v === undefined ? '' : String(v);
};

/** A hold as the API returns it (list, history, create and release all use this shape). */
export function toCustomsHold(r: any): CustomsHold {
  const c = r?.container ?? {};
  const released = /release/i.test(s(r, 'status')) || (!s(r, 'status') && !!s(r, 'releasedAt'));
  return {
    id: s(r, 'id', 'holdId') || undefined,
    ref: s(r, 'ref', 'holdRef'),
    containerNo: s(r, 'containerNo').toUpperCase(),
    type: s(r, 'type') || CUSTOMS_HOLD_TYPE,
    reason: s(r, 'reason'),
    material: s(r, 'material'),
    notes: s(r, 'notes') || s(r, 'remarks'),
    createdBy: s(r, 'createdBy', 'createdByName') || '—',
    createdAt: s(r, 'createdAt', 'createdOn'),
    status: released ? 'Released' : 'Active',
    releasedAt: s(r, 'releasedAt', 'releasedOn') || undefined,
    releasedBy: s(r, 'releasedBy') || undefined,
    releaseNote: s(r, 'releaseNote') || undefined,
    size: s(c, 'sizeType') || undefined,
    line: s(c, 'shippingLine') || undefined,
    location: s(c, 'location') || undefined,
    cargo: s(c, 'cargoDescription') || undefined,
  };
}

/** The API's own message for a failed call ({ message } body), or a plain fallback by status. */
export function holdError(e: unknown, fallback = 'The request failed. Please try again.'): string {
  const err = e as HttpErrorResponse;
  const body = err?.error;
  const msg = typeof body === 'string' ? body : body?.message || body?.title;
  if (msg) return String(msg);
  if (err?.status === 0) return 'The server could not be reached. Check your connection and try again.';
  if (err?.status === 403) return 'You do not have permission to do this.';
  return fallback;
}

/** Today as yyyymmdd, for hold references. */
const today = (d = new Date()): string => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;

const isNotFound = (e: unknown) => (e as { status?: number })?.status === 404;
const dayOf = (iso: string) => {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '' : d.toDateString();
};

/**
 * Container holds, all from the inventory API (CFS.Gate):
 *   GET  /inventory/holds                          list, filtered and paged (Customs Holds screen)
 *   GET  /inventory/holds/summary                  counts (KPIs, dashboard)
 *   GET  /inventory/containers/{no}/holds          one container's history
 *   POST /inventory/containers/{no}/holds          create (customs officers)
 *   POST /inventory/holds/{id-or-ref}/release      release (customs officers)
 *
 * Fallback while the server has no GET /inventory/holds or /holds/summary (they answer 404): the holds of every
 * container on hold (GET /containers/records?holdStatus=Yes, then each container's GET .../holds), filtered, paged and
 * counted here. It covers every active hold, and the released holds of containers that are still held. Once those two
 * endpoints answer, they are used again (on the next page load).
 */
@Injectable({ providedIn: 'root' })
export class CustomsHoldService {
  private readonly api = inject(InventoryApiService);
  private readonly auth = inject(AuthService);

  /** Only customs officers may create or release holds; everyone else sees them read-only. */
  public readonly canManage = computed(() => this.auth.isCustomsOfficer());

  // ---- The list the Customs Holds screen shows
  public readonly query = signal<HoldQuery>({ status: 'Active', page: 1, pageSize: 25, sort: 'createdDesc' });
  public readonly holds = signal<CustomsHold[]>([]);
  public readonly total = signal(0);
  public readonly loading = signal(false);
  public readonly error = signal('');
  public readonly summary = signal<HoldSummary | null>(null);
  /** True while the list / counts come from the fallback (the hold list endpoints are not on the server yet). */
  public readonly usingFallback = signal(false);
  private seq = 0;
  private listApiMissing = false;
  private summaryApiMissing = false;
  private fallback$: Observable<CustomsHold[]> | null = null;
  private fallbackAt = 0;

  constructor() {
    try {
      localStorage.removeItem(OLD_REGISTER_KEY);
    } catch {
      /* no storage */
    }
  }

  /** Loads a page of holds (the given changes on top of the current query; a new filter goes back to page 1). */
  public load(change: Partial<HoldQuery> = {}, quiet = false): void {
    const filterChanged = Object.keys(change).some((k) => k !== 'page');
    const q = { ...this.query(), ...change, ...(filterChanged && change.page === undefined ? { page: 1 } : {}) };
    this.query.set(q);
    const n = ++this.seq;
    if (!quiet) {
      this.loading.set(true); // quiet (live refresh): the list stays on screen while the new page loads
      this.error.set('');
    }
    this.list(q).subscribe({
      next: (r) => {
        if (n !== this.seq) return;
        this.holds.set(r.items);
        this.total.set(r.total);
        this.loading.set(false);
      },
      error: (e) => {
        if (n !== this.seq) return;
        this.loading.set(false);
        if (quiet) return; // a failed live refresh keeps what is shown
        this.holds.set([]);
        this.total.set(0);
        this.loading.set(false);
        this.error.set(holdError(e, 'Holds could not be loaded.'));
      },
    });
  }

  public loadSummary(): void {
    this.getSummary().subscribe({ next: (r) => this.summary.set(r), error: () => this.summary.set(null) });
  }

  /** GET /inventory/holds */
  public list(q: Partial<HoldQuery>): Observable<{ items: CustomsHold[]; total: number; page: number; pageSize: number }> {
    if (this.listApiMissing) return this.fallbackList(q);
    return this.api.listHolds(q).pipe(
      map((r) => {
        const items = rowsOf(r).map(toCustomsHold);
        return { items, total: Number(pick(r ?? {}, 'total', 'totalCount') ?? items.length), page: Number(pick(r ?? {}, 'page') ?? q.page ?? 1), pageSize: Number(pick(r ?? {}, 'pageSize') ?? q.pageSize ?? items.length) };
      }),
      tap(() => this.usingFallback.set(false)),
      catchError((e) => {
        if (!isNotFound(e)) return throwError(() => e);
        this.listApiMissing = true;
        return this.fallbackList(q);
      }),
    );
  }

  /** The hold list built from held containers (see the class note), then filtered, sorted and paged like the API would. */
  private fallbackList(q: Partial<HoldQuery>): Observable<{ items: CustomsHold[]; total: number; page: number; pageSize: number }> {
    this.usingFallback.set(true);
    return this.heldContainerHolds().pipe(
      map((all) => {
        const text = (q.search ?? '').trim().toLowerCase();
        const from = q.from ? Date.parse(q.from) : NaN;
        const to = q.to ? Date.parse(q.to) + 86_400_000 : NaN;
        const list = all
          .filter((h) => !q.status || h.status === q.status)
          .filter((h) => !q.type || h.type.toLowerCase() === q.type.toLowerCase())
          .filter((h) => !text || [h.containerNo, h.ref, h.type, h.reason, h.material, h.notes].some((v) => (v ?? '').toLowerCase().includes(text)))
          .filter((h) => (isNaN(from) || Date.parse(h.createdAt) >= from) && (isNaN(to) || Date.parse(h.createdAt) < to))
          .sort((a, b) => (q.sort === 'createdAsc' ? a.createdAt.localeCompare(b.createdAt) : b.createdAt.localeCompare(a.createdAt)));
        const page = q.page ?? 1;
        const pageSize = q.pageSize ?? 25;
        return { items: list.slice((page - 1) * pageSize, page * pageSize), total: list.length, page, pageSize };
      }),
    );
  }

  /**
   * Every hold of the containers on hold: GET /containers/records?holdStatus=Yes (up to 200), then each container's
   * GET .../holds (6 at a time). A held container whose history is empty still shows, from its row's hold types.
   * Kept for 20 s so the list and the counts share one load; cleared after a create or release.
   */
  private heldContainerHolds(): Observable<CustomsHold[]> {
    if (this.fallback$ && Date.now() - this.fallbackAt < 20_000) return this.fallback$;
    this.fallbackAt = Date.now();
    this.fallback$ = this.api.records(recordsParams({ ...EMPTY_ADVANCED, hold: 'Yes' }, 1, 200)).pipe(
      map((r) => rowsOf(r)),
      switchMap((rows) =>
        from(rows).pipe(
          mergeMap(
            (row: any) => {
              const no = s(row, 'containerNo').toUpperCase();
              const info = { size: s(row, 'sizeType', 'size') || undefined, line: s(row, 'line', 'shippingLine') || undefined, location: s(row, 'location', 'currentLocation', 'yardSlot') || undefined };
              const types: string[] = Array.isArray(row?.activeHoldTypes) ? row.activeHoldTypes.map(String) : s(row, 'holds') && !/^(none|no|-)$/i.test(s(row, 'holds')) ? s(row, 'holds').split(/\s*,\s*/) : [];
              return this.api.holds(no).pipe(
                map((h) =>
                  rowsOf(h).map((x) => {
                    const hold = toCustomsHold({ containerNo: no, ...x });
                    // container facts from the row where the hold record has none
                    return { ...hold, size: hold.size ?? info.size, line: hold.line ?? info.line, location: hold.location ?? info.location };
                  }),
                ),
                catchError(() => of([] as CustomsHold[])),
                map((list) => {
                  const missing = types.filter((t) => !list.some((h) => h.status === 'Active' && h.type.toLowerCase() === t.toLowerCase()));
                  const since = s(row, 'gateInAt', 'gateIn', 'arrivalDate');
                  return [...list, ...missing.map((t): CustomsHold => ({ ref: '', containerNo: no, type: t, reason: '', material: '', notes: '', createdBy: '—', createdAt: since, status: 'Active', partial: true, ...info }))];
                }),
              );
            },
            6,
          ),
          toArray(),
          map((lists) => lists.flat()),
        ),
      ),
      catchError((e) => {
        this.fallback$ = null;
        return throwError(() => e);
      }),
      shareReplay(1),
    );
    return this.fallback$;
  }

  /** After a create or release: the next list / counts load fresh. */
  private invalidate(): void {
    this.fallback$ = null;
  }

  /** GET /inventory/holds/summary (counted in the viewer's time zone). */
  public getSummary(): Observable<HoldSummary> {
    let tz: string | undefined;
    try {
      tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    } catch {
      tz = undefined;
    }
    if (this.summaryApiMissing) return this.fallbackSummary();
    return this.api.holdsSummary(tz).pipe(
      map((r: any) => ({
        onHold: Number(r?.onHold ?? 0),
        heldOver48h: Number(r?.heldOver48h ?? 0),
        heldToday: Number(r?.heldToday ?? 0),
        releasedToday: Number(r?.releasedToday ?? 0),
        byType: Array.isArray(r?.byType) ? r.byType.map((x: any) => ({ type: String(x?.type ?? ''), count: Number(x?.count ?? 0) })) : [],
      })),
      catchError((e) => {
        if (!isNotFound(e)) return throwError(() => e);
        this.summaryApiMissing = true;
        return this.fallbackSummary();
      }),
    );
  }

  /** The summary counted from the fallback hold list (local day). */
  private fallbackSummary(): Observable<HoldSummary> {
    return this.heldContainerHolds().pipe(
      map((all) => {
        const now = Date.now();
        const today = new Date().toDateString();
        const active = all.filter((h) => h.status === 'Active');
        const byType = new Map<string, number>();
        for (const h of active) byType.set(h.type, (byType.get(h.type) ?? 0) + 1);
        return {
          onHold: active.length,
          heldOver48h: active.filter((h) => h.createdAt && now - Date.parse(h.createdAt) > 48 * 3_600_000).length,
          heldToday: all.filter((h) => !h.partial && dayOf(h.createdAt) === today).length,
          releasedToday: all.filter((h) => h.releasedAt && dayOf(h.releasedAt) === today).length,
          byType: [...byType].map(([type, count]) => ({ type, count })),
        };
      }),
    );
  }

  /** GET /inventory/containers/{no}/holds, newest first. */
  public history(containerNo: string): Observable<CustomsHold[]> {
    return this.api.holds(containerNo).pipe(map((r) => rowsOf(r).map(toCustomsHold).sort((a, b) => b.createdAt.localeCompare(a.createdAt))));
  }

  /**
   * POST /inventory/containers/{no}/holds. The reference is HOLD{yyyymmdd}-{nnn}, numbered after today's holds at the
   * site; the API's answer (201, the new hold) is what is returned. Errors carry the API's message (see holdError).
   */
  public create(d: NewCustomsHold): Observable<CustomsHold> {
    const no = d.containerNo.trim().toUpperCase();
    return this.getSummary().pipe(
      map((sum) => sum.heldToday),
      catchError(() => of(Math.floor(Math.random() * 900))),
      switchMap((n) => {
        const notes = d.notes.trim();
        const body = {
          ref: `HOLD${today()}-${String(n + 1).padStart(3, '0')}`,
          type: d.type || CUSTOMS_HOLD_TYPE,
          reason: d.reason.trim(),
          material: d.material.trim() || undefined,
          notes: notes || undefined,
          remarks: notes || undefined,
        };
        return this.api.createHold(no, body);
      }),
      map((r) => toCustomsHold({ containerNo: no, ...r })),
      tap(() => this.invalidate()),
    );
  }

  /** POST /inventory/holds/{id or ref}/release with an optional note; returns the released hold. */
  public release(h: { id?: string; ref: string; containerNo?: string }, note = ''): Observable<CustomsHold> {
    return this.api.releaseHold(h.id || h.ref, note.trim() || undefined).pipe(
      map((r) => toCustomsHold({ containerNo: h.containerNo, ...r })),
      tap(() => this.invalidate()),
    );
  }
}
