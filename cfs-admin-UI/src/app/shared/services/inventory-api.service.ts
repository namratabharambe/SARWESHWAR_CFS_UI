import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams, HttpResponse } from '@angular/common/http';
import { Observable, concat, finalize, from, map, mergeMap, of, shareReplay, switchMap, tap, toArray } from 'rxjs';
import { environment } from 'environment/environment';
import { ContainerInventoryItem } from 'shared/types/inventory/inventory.interface';
import { fmtDateTime } from 'shared/types/inventory/inventory-view';

/** Reads a field whichever casing the backend uses (camelCase or PascalCase). */
export const pick = (r: any, ...keys: string[]): any => {
  for (const k of keys) {
    const v = r?.[k] ?? r?.[k.charAt(0).toUpperCase() + k.slice(1)];
    if (v !== undefined && v !== null && v !== '') return v;
  }
  return undefined;
};
const str = (r: any, ...keys: string[]): string | undefined => {
  const v = pick(r, ...keys);
  return v === undefined ? undefined : String(v);
};

/** Container Type, Movement Category, Special Handling: those with a real value ("-" / empty means none). */
/**
 * A real value, or '' for "no value": empty, "-", and the placeholders the API sends for a null in the database
 * ("string", "null", "undefined", "n/a").
 */
export const realValue = (v: unknown): string => {
  const s = v == null ? '' : String(v).trim();
  return /^(-|string|null|undefined|n\/a)$/i.test(s) ? '' : s;
};
const details = (r: any): { label: string; value: string }[] =>
  ([['Container Type', 'containerType'], ['Movement', 'movementCategory'], ['Special Handling', 'specialHandling']] as const)
    .map(([label, k]) => ({ label, value: realValue(pick(r, k)) }))
    .filter((d) => d.value);

/** Rows of a list response: a bare array, or the array under items/data/results. */
export const rowsOf = (res: any): any[] => (Array.isArray(res) ? res : (pick(res, 'items', 'data', 'results', 'containers', 'records') ?? []));

/**
 * Total rows of a paged list: the total count wherever the API puts it (body, `pagination` / `meta` / `pageInfo`, or
 * total pages x page size). When it sends none, a full page means there is at least one more page, so Next still works.
 */
export function pagedTotal(res: any, page: number, pageSize: number): number {
  const keys = ['totalCount', 'total', 'totalRecords', 'totalItems', 'recordCount', 'recordsTotal'];
  for (const at of [res, ...['pagination', 'meta', 'pageInfo', 'paging'].map((k) => pick(res, k))]) {
    const n = Number(pick(at, ...keys));
    if (at && !Array.isArray(at) && Number.isFinite(n) && n >= 0) return n;
    const pages = Number(pick(at, 'totalPages', 'pageCount'));
    if (at && Number.isFinite(pages) && pages > 0) return pages * pageSize;
  }
  const got = rowsOf(res).length;
  return (page - 1) * pageSize + got + (got >= pageSize ? 1 : 0);
}

/** Query of GET /inventory/containers (and /containers/export). */
export interface ContainerQuery {
  page?: number;
  pageSize?: number;
  search?: string;
  status?: string;
  size?: string;
  type?: string;
  line?: string;
  block?: string;
  hold?: string;
  location?: string;
  gateInFrom?: string;
  gateInTo?: string;
  gateOutFrom?: string;
  gateOutTo?: string;
  dwellMin?: number | string;
  dwellMax?: number | string;
  hazardous?: string;
  reefer?: string;
  sort?: string;
  /** yardStatus filter: "In Yard", "Overstay", "Gate Out"; a list is sent as repeated params (yardStatus=In Yard&yardStatus=Overstay). */
  yardStatus?: string | string[];
}

/** Maps one row of GET /inventory/containers to the item the inventory screens use. */
export function toInventoryItem(r: any): ContainerInventoryItem {
  const containerNo = String(pick(r, 'containerNo', 'containerNumber') ?? '-').toUpperCase();
  // yardSlot: the API sets it only once the container's task is Completed.
  const slot = pick(r, 'yardSlot', 'slot') ?? r;
  // yardStatus ("In Yard" / "Gate Out") when the API sends it: it changes only when the container is gated out.
  const status = str(r, 'yardStatus', 'status') ?? '';
  const fullEmpty = /empty/i.test(str(r, 'fullEmpty', 'fullOrEmpty') ?? '') ? 'Empty' : 'Full';
  const location = str(r, 'location', 'currentLocation') ?? '';
  const gateIn = str(r, 'gateInAt', 'gateIn', 'gateInTime', 'arrivalDate');
  const gateOut = str(r, 'gateOutAt', 'gateOut', 'gateOutTime');
  // Gone only once it is gated out (the status says so, or a gate-out time is recorded). A task that drops it at the
  // "GATE OUT" location does not gate it out: yardStatus stays In Yard and the location is shown as its yard location.
  const out = /gate.?out/i.test(status) || !!gateOut;
  const days = Number(pick(r, 'dwellDays', 'daysInYard', 'dwell') ?? 0) || 0;
  const activeHolds = Number(pick(r, 'activeHoldCount', 'activeHolds') ?? 0);
  const types = pick(r, 'activeHoldTypes');
  // activeHoldTypes (["Customs Hold"]) is the most exact; then holds ("Customs Hold" / "None"); then the count.
  const h = (Array.isArray(types) && types.length ? types : undefined) ?? pick(r, 'holds', 'holdType', 'hold') ?? (activeHolds > 0 ? `${activeHolds} active` : undefined);
  const holds = Array.isArray(h) ? h.map((x) => x?.type ?? x).join(', ') || '-' : typeof h === 'boolean' ? (h ? 'Hold' : '-') : h ? String(h) : '-';
  const held = /special hold/i.test(status) || (holds !== '-' && !/^(none|no|n\/a)$/i.test(holds));
  const rawCargo = str(r, 'cargoType') ?? str(r, 'status') ?? status;
  const cargoType = /export/i.test(rawCargo) ? 'Export' : /empty/i.test(rawCargo) || fullEmpty === 'Empty' ? 'Empty' : 'Import';
  const damaged = pick(r, 'damageFlag') === true || /damag/i.test(str(r, 'condition') ?? '');
  const damage = damaged ? (str(r, 'conditionNote') ?? str(r, 'condition') ?? 'Damaged') : undefined;
  return {
    id: str(r, 'id') ?? containerNo,
    containerNo,
    sizeType: str(r, 'sizeType', 'size') ?? '-',
    line: str(r, 'line', 'shippingLine') ?? '-',
    fullEmpty,
    cargoType,
    currentLocation: out ? 'Gate Out' : 'In Yard',
    // Only a task's drop at GATE OUT is shown as the yard location (while still In Yard); other location texts are not.
    ...(!out && /gate.?out/i.test(location) ? { yardLocation: 'GATE OUT' } : {}),
    block: str(slot, 'block') ?? '-',
    row: str(slot, 'row') ?? '-',
    bay: str(slot, 'bay') ?? '-',
    tier: str(slot, 'tier') ?? '-',
    yardStatus: out ? 'Gate Out' : /outbound/i.test(status) ? 'Ready Out' : held ? 'Hold' : /overstay/i.test(status) || days > 7 ? 'Overstay' : 'In Yard',
    lastAction: out ? 'Gated Out' : 'Gated In',
    arrivalDate: gateIn,
    gateOutDate: out ? gateOut : undefined,
    lastUpdated: fmtDateTime(out ? (gateOut ?? gateIn) : gateIn),
    daysInYard: days,
    holds: held && holds === '-' ? 'Hold' : holds,
    isStarred: !!pick(r, 'starred', 'isStarred'),
    hasWarning: damaged,
    warningText: damage,
    hazardous: pick(r, 'hazardous') === true,
    customerName: str(r, 'customerName', 'customer'),
    cha: str(r, 'cha'),
    bookingNo: str(r, 'bookingNo'),
    blNumber: str(r, 'boeNo', 'blNumber'),
    cargoDescription: str(r, 'cargoDescription'),
    grossWeightKg: pick(r, 'grossWeightKg') == null ? undefined : Number(pick(r, 'grossWeightKg')),
    sealNo: str(r, 'sealNo'),
    isoCode: str(r, 'isoCode'),
    tareWeight: str(r, 'tareWeightKg', 'tareWeight'),
    gateLocation: str(r, 'gateLocation'),
    details: details(r),
  };
}

/** Typed wrapper over every /inventory endpoint. Auth and X-Site-Id / X-Client-Id headers are added by apiInterceptor. */
@Injectable({ providedIn: 'root' })
export class InventoryApiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${String((environment as any).inventoryApiBaseUrl || 'https://api.smartyard.prosperinfotech.com/inventory/api/v1').replace(/\/+$/, '')}/inventory`;

  private params(q: Record<string, unknown> = {}): HttpParams {
    let p = new HttpParams();
    for (const [k, v] of Object.entries(q))
      if (Array.isArray(v)) for (const x of v) p = p.append(k, String(x));
      else if (v !== undefined && v !== null && v !== '') p = p.set(k, String(v));
    return p;
  }
  private container(no: string): string {
    return `${this.base}/containers/${encodeURIComponent(no)}`;
  }

  private readonly inFlightContainers = new Map<string, Observable<any[]>>();
  private readonly cachedContainers = new Map<string, { data: any[]; expiresAt: number }>();
  private readonly inFlightSummary = new Map<string, Observable<any>>();
  private readonly cachedSummary = new Map<string, { data: any; expiresAt: number }>();
  private readonly inFlightDwellSummary = new Map<string, Observable<any>>();
  private readonly cachedDwellSummary = new Map<string, { data: any; expiresAt: number }>();

  // 1. Overview & lookups
  public summary(from?: string, to?: string): Observable<any> {
    const key = `${from || ''}_${to || ''}`;
    const cached = this.cachedSummary.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      return of(cached.data);
    }
    const inFlight = this.inFlightSummary.get(key);
    if (inFlight) {
      return inFlight;
    }
    const obs = this.http.get(`${this.base}/summary`, { params: this.params({ from, to }) }).pipe(
      tap((data) => this.cachedSummary.set(key, { data, expiresAt: Date.now() + 20_000 })),
      finalize(() => this.inFlightSummary.delete(key)),
      shareReplay({ bufferSize: 1, refCount: true }),
    );
    this.inFlightSummary.set(key, obs);
    return obs;
  }
  /**
   * GET /inventory/summary/by-line: containers per shipping line and size, counted by the server (any yard size).
   * Defaults: location "In Yard", the top 8 lines, the rest as "Others".
   */
  public byLine(q: { location?: string; top?: number; from?: string; to?: string } = {}): Observable<{ line: string; total: number; size20: number; size40: number; size45: number }[]> {
    return this.http.get<any>(`${this.base}/summary/by-line`, { params: this.params({ location: 'In Yard', top: 8, ...q }) }).pipe(
      map((r) => rowsOf(pick(r, 'byLine') ?? r).map((x) => ({
        line: String(pick(x, 'line', 'shippingLine', 'name') ?? '-'),
        total: Number(pick(x, 'total', 'count') ?? 0) || 0,
        size20: Number(pick(x, 'size20') ?? 0) || 0,
        size40: Number(pick(x, 'size40') ?? 0) || 0,
        size45: Number(pick(x, 'size45') ?? 0) || 0,
      }))),
    );
  }

  /** GET /inventory/counts: totalContainers, byCargo and byType ({ items: [{ type, count, percentage }] }). */
  public counts(): Observable<any> {
    return this.http.get(`${this.base}/counts`);
  }
  public lookups(): Observable<any> {
    return this.http.get(`${this.base}/lookups`);
  }

  // 2. Containers
  /**
   * GET /inventory/containers/records: one page of containers filtered on the server by the Advanced Search fields.
   * Every filter the screen leaves open is sent as its "All" value (see recordsParams).
   */
  public records(q: Record<string, string | number | boolean | undefined>): Observable<any> {
    // The X-Total-Count header (when sent) is copied onto a list body as totalCount, so pagedTotal finds it.
    return this.http.get<any>(`${this.base}/containers/records`, { params: this.params(q), observe: 'response' }).pipe(
      map((res) => {
        const h = Number(res.headers.get('X-Total-Count'));
        return res.headers.has('X-Total-Count') && Number.isFinite(h) && Array.isArray(res.body) ? { items: res.body, totalCount: h } : res.body;
      }),
    );
  }

  /** GET /inventory/containers/export: the whole filtered list (same filters as /containers, no paging) as a CSV file. */
  public exportContainers(q: ContainerQuery = {}): Observable<HttpResponse<Blob>> {
    return this.http.get(`${this.base}/containers/export`, { params: this.params({ ...q }), responseType: 'blob', observe: 'response' });
  }
  public containers(q: ContainerQuery = {}): Observable<any> {
    return this.http.get(`${this.base}/containers`, { params: this.params({ ...q }) });
  }
  /** Every page of /containers (the server caps pageSize at 200). Emits page 1 immediately for instant visuals, then full list. */
  public allContainers(q: ContainerQuery = {}): Observable<any[]> {
    const key = JSON.stringify(q);
    const cached = this.cachedContainers.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      return of(cached.data);
    }
    const inFlight = this.inFlightContainers.get(key);
    if (inFlight) {
      return inFlight;
    }

    const pageSize = 200;
    // The response carries `items` and `total` (no page number), so the page count comes from the first page.
    const obs = this.containers({ ...q, page: 1, pageSize }).pipe(
      switchMap((first: any) => {
        const rows = rowsOf(first);
        const pages = Math.ceil(Number(pick(first, 'totalCount', 'total') ?? rows.length) / pageSize);
        if (!rows.length || pages <= 1) return of(rows);
        const rest$ = from(Array.from({ length: pages - 1 }, (_, i) => i + 2)).pipe(
          mergeMap((p) => this.containers({ ...q, page: p, pageSize }).pipe(map((r) => ({ p, rows: rowsOf(r) }))), 4),
          toArray(),
          map((more) => rows.concat(...more.sort((a, b) => a.p - b.p).map((m) => m.rows))),
        );
        // Emit page 1 rows immediately for instant UI display, then full list when completed
        return concat(of(rows), rest$);
      }),
      tap((data) => this.cachedContainers.set(key, { data, expiresAt: Date.now() + 20_000 })),
      finalize(() => this.inFlightContainers.delete(key)),
      shareReplay({ bufferSize: 1, refCount: true }),
    );

    this.inFlightContainers.set(key, obs);
    return obs;
  }
  public containerDetail(no: string): Observable<any> {
    return this.http.get(this.container(no));
  }
  public addContainer(body: Record<string, unknown>): Observable<any> {
    return this.http.post(`${this.base}/containers`, body);
  }
  /** POST /inventory/containers/bulk: up to 500 containers in one request; 200 with a result per row (rowNo, ok, error). */
  public addContainersBulk(body: { fileName?: string; items: Record<string, unknown>[] }): Observable<any> {
    return this.http.post(`${this.base}/containers/bulk`, body);
  }
  /** PUT /inventory/containers/{no}: edit a container's basic data; a new containerNo renames it everywhere (atomic). */
  public updateContainer(no: string, body: Record<string, unknown>): Observable<any> {
    return this.http.put(this.container(no), body);
  }
  public star(no: string, starred: boolean): Observable<any> {
    return this.http.put(`${this.container(no)}/star`, { starred });
  }
  public exportCsv(q: ContainerQuery = {}): Observable<Blob> {
    return this.http.get(`${this.base}/containers/export`, { params: this.params({ ...q }), responseType: 'blob' });
  }

  // 3. Yard movements
  public movements(no: string): Observable<any> {
    return this.http.get(`${this.container(no)}/movements`);
  }
  public move(no: string, body: { toBlock: string; toRow: string; toBay: string; toTier: string; reason?: string; operator?: string; equipment?: string }): Observable<any> {
    return this.http.post(`${this.container(no)}/moves`, body);
  }

  // 4. Holds
  /** All holds at the site, filtered and paged: { items, total, page, pageSize }. */
  public listHolds(q: { status?: string; search?: string; type?: string; from?: string; to?: string; page?: number; pageSize?: number; sort?: string } = {}): Observable<any> {
    return this.http.get(`${this.base}/holds`, { params: this.params({ ...q }) });
  }
  /** On hold / held over 48h / held today / released today, and on-hold counts by type. */
  public holdsSummary(tz?: string): Observable<any> {
    return this.http.get(`${this.base}/holds/summary`, { params: this.params({ tz }) });
  }
  /** One container's holds, active and released. */
  public holds(no: string): Observable<any> {
    return this.http.get(`${this.container(no)}/holds`);
  }
  public createHold(no: string, body: { ref: string; type: string; reason: string; remarks?: string; material?: string; notes?: string }): Observable<any> {
    return this.http.post(`${this.container(no)}/holds`, body);
  }
  /** Releases a hold by its id or its reference (HOLD20261208-001). */
  public releaseHold(holdId: string, note?: string): Observable<any> {
    return this.http.post(`${this.base}/holds/${encodeURIComponent(holdId)}/release`, note ? { note, remarks: note } : {});
  }

  // 5. Dwell analytics
  /**
   * GET /inventory/yard/summary?at&tz: the containers in the yard at `at` (Gate In <= at, no Gate Out <= at):
   * { at, inYard, avgDwell: { value, unit }, byCargo: { import, export, empty, hazardousBreakdown } }.
   */
  public yardSummary(at?: string, tz = 'Asia/Kolkata'): Observable<any> {
    let params = new HttpParams().set('tz', tz);
    if (at) params = params.set('at', at);
    return this.http.get(`${this.base}/yard/summary`, { params });
  }
  public dwellSummary(tierDays: number[] = [3, 7, 15, 30], from?: string, to?: string): Observable<any> {
    const key = `${tierDays.join(',')}|${from ?? ''}|${to ?? ''}`;
    const cached = this.cachedDwellSummary.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      return of(cached.data);
    }
    const inFlight = this.inFlightDwellSummary.get(key);
    if (inFlight) {
      return inFlight;
    }
    let params = this.tiers(tierDays);
    if (from) params = params.set('from', from);
    if (to) params = params.set('to', to);
    const obs = this.http.get(`${this.base}/dwell/summary`, { params }).pipe(
      tap((data) => this.cachedDwellSummary.set(key, { data, expiresAt: Date.now() + 20_000 })),
      finalize(() => this.inFlightDwellSummary.delete(key)),
      shareReplay({ bufferSize: 1, refCount: true }),
    );
    this.inFlightDwellSummary.set(key, obs);
    return obs;
  }
  private tiers(days: number[]): HttpParams {
    return days.reduce((p, d) => p.append('tierDays', d), new HttpParams());
  }

  // 6. Documents & customs
  public documents(no: string): Observable<any> {
    return this.http.get(`${this.container(no)}/documents`);
  }
  public uploadDocument(no: string, file: File, type: string): Observable<any> {
    const form = new FormData();
    form.append('file', file);
    form.append('type', type);
    return this.http.post(`${this.container(no)}/documents`, form);
  }
  public documentFile(documentId: string): Observable<Blob> {
    return this.http.get(`${this.base}/documents/${encodeURIComponent(documentId)}/file`, { responseType: 'blob' });
  }
  public deleteDocument(documentId: string): Observable<any> {
    return this.http.delete(`${this.base}/documents/${encodeURIComponent(documentId)}`);
  }
  public customs(no: string): Observable<any> {
    return this.http.get(`${this.container(no)}/customs`);
  }

  // 7. Photos, alerts, audit
  public photos(no: string): Observable<any> {
    return this.http.get(`${this.container(no)}/photos`);
  }
  public alerts(no: string): Observable<any> {
    return this.http.get(`${this.container(no)}/alerts`);
  }
  public audit(no: string): Observable<any> {
    return this.http.get(`${this.container(no)}/audit`);
  }

  // 8. Saved filters
  public savedFilters(): Observable<any> {
    return this.http.get(`${this.base}/saved-filters`);
  }
  public saveFilter(body: { name: string; isDefault?: boolean; search?: string; quick?: unknown; advanced?: unknown }): Observable<any> {
    return this.http.post(`${this.base}/saved-filters`, body);
  }
  public deleteFilter(id: string): Observable<any> {
    return this.http.delete(`${this.base}/saved-filters/${encodeURIComponent(id)}`);
  }
}
