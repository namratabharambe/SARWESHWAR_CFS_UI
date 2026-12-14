import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { ApiUrlService } from 'core/services/api.url.service';
import { catchError, concatMap, forkJoin, from, map, Observable, of, shareReplay, tap, throwError, toArray } from 'rxjs';
import { CategoryMasterRecord, YardZoneRecord, zoneHasSlot } from './zone-category-master.models';

/** Where zones and categories were kept before the API existed; uploaded once, then cleared. */
export const OLD_ZONES_KEY = 'cfs.yard.zones.v1';
export const OLD_CATEGORIES_KEY = 'cfs.yard.zone-categories.v1';

/** GET may answer a plain array or { data: [...] } (or { items: [...] }). */
function listOf(r: unknown): any[] {
  if (Array.isArray(r)) return r;
  const o = r as { data?: unknown; items?: unknown } | null;
  if (Array.isArray(o?.data)) return o.data;
  if (Array.isArray(o?.items)) return o.items;
  return [];
}

function readOld(key: string): any[] {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

const time = (v: unknown): number => (typeof v === 'number' ? v : Date.parse(String(v ?? '')) || 0);
const status = (v: unknown): 'Active' | 'Inactive' => (String(v).toLowerCase() === 'inactive' ? 'Inactive' : 'Active');
const priority = (v: unknown): 'High' | 'Normal' | 'Low' => {
  const p = String(v ?? '').toLowerCase();
  return p === 'high' ? 'High' : p === 'low' ? 'Low' : 'Normal';
};

export function toCategory(d: any): CategoryMasterRecord {
  return {
    id: String(d?.id ?? ''),
    categoryCode: String(d?.categoryCode ?? '').toUpperCase(),
    categoryName: String(d?.categoryName ?? ''),
    description: String(d?.description ?? ''),
    colorHex: String(d?.colorHex ?? ''),
    priority: priority(d?.priority),
    status: status(d?.status),
    ...(typeof d?.zoneCount === 'number' ? { zoneCount: d.zoneCount } : {}),
  };
}

export function toZone(d: any, categories: readonly CategoryMasterRecord[] = []): YardZoneRecord {
  const categoryId = String(d?.categoryId ?? '');
  return {
    id: String(d?.id ?? ''),
    zoneId: String(d?.zoneId ?? '').toUpperCase(),
    zoneName: String(d?.zoneName ?? ''),
    categoryId,
    category: String(d?.categoryName || categories.find((c) => c.id === categoryId)?.categoryName || ''),
    colorHex: String(d?.colorHex ?? ''),
    blocks: (Array.isArray(d?.blocks) ? d.blocks : []).map((b: unknown) => String(b).trim().toUpperCase()).filter(Boolean),
    stacks: (Array.isArray(d?.stacks) ? d.stacks : []).map(Number).filter((n: number) => Number.isFinite(n)),
    status: status(d?.status),
    createdAt: time(d?.createdAt),
  };
}

const categoryBody = (c: CategoryMasterRecord) => ({
  categoryCode: c.categoryCode,
  categoryName: c.categoryName,
  description: c.description,
  colorHex: c.colorHex,
  priority: c.priority,
  status: c.status,
});

const zoneBody = (z: YardZoneRecord) => ({
  zoneId: z.zoneId,
  zoneName: z.zoneName,
  categoryId: z.categoryId,
  colorHex: z.colorHex,
  blocks: z.blocks,
  stacks: z.stacks,
  status: z.status,
});

/** The API's message for a failed call, for the screen to show as is. */
export function zoneApiError(err: unknown): string {
  const e = err as HttpErrorResponse;
  const body = e?.error;
  const firstField = body?.errors && typeof body.errors === 'object' ? Object.values(body.errors as Record<string, string[]>).flat()[0] : '';
  const msg = typeof body === 'string' ? body : body?.message || firstField || body?.title;
  if (msg && typeof msg === 'string' && msg.length < 300) return msg;
  if (e?.status === 0) return 'Cannot reach the server. Check the connection and try again.';
  if (e?.status === 401) return 'Your session has expired. Sign in again.';
  if (e?.status === 403) return 'You do not have permission to change zones (yard-maps.manage).';
  if (e?.status === 404) return 'Not found: it may have been deleted by someone else. The list has been reloaded.';
  if (e?.status === 409) return 'It clashes with an existing record (duplicate code, name or zone ID, or a category still used by zones).';
  return `Could not save (error ${e?.status ?? '?'}). Try again.`;
}

/**
 * Yard zones and zone categories, shared by the Zone & Category page, the Yard Map and the heatmap. Stored on the
 * server: /yardops/api/zone-categories and /yardops/api/zones (site from X-Site-Id, added by the API interceptor).
 * The lists load once when first asked for; every save goes to the API and the list takes its answer.
 */
@Injectable({ providedIn: 'root' })
export class ZoneStore {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject(ApiUrlService);

  public readonly zones = signal<YardZoneRecord[]>([]);
  public readonly categories = signal<CategoryMasterRecord[]>([]);
  public readonly loading = signal(false);
  public readonly loaded = signal(false);
  /** Set when the lists could not be loaded. */
  public readonly loadError = signal('');
  private loading$?: Observable<void>;

  /** Active zones that have a map colour: these tint their slots on the Yard Map. */
  public readonly colouredZones = computed(() => this.zones().filter((z) => z.status === 'Active' && !!z.colorHex));

  private get base(): string {
    return this.apiUrl.yardOpsApiUrl.replace(/\/+$/, '').replace(/\/api$/, '') + '/api';
  }
  private get catUrl(): string {
    return `${this.base}/zone-categories`;
  }
  private get zoneUrl(): string {
    return `${this.base}/zones`;
  }

  /** Loads both lists (one request however many screens ask); `force` reloads. Never errors: see `loadError`. */
  public ensureLoaded(force = false): Observable<void> {
    if (this.loading$ && !force) return this.loading$;
    this.loading.set(true);
    this.loadError.set('');
    this.loading$ = forkJoin([this.http.get<unknown>(this.catUrl), this.http.get<unknown>(this.zoneUrl)]).pipe(
      tap(([cats, zones]) => {
        const categories = listOf(cats).map(toCategory);
        this.categories.set(categories);
        this.zones.set(listOf(zones).map((z) => toZone(z, categories)));
        this.loaded.set(true);
        this.loading.set(false);
      }),
      concatMap(() => this.uploadOldLocal()),
      catchError((err) => {
        this.loading.set(false);
        this.loadError.set(zoneApiError(err));
        this.loading$ = undefined; // the next screen tries again
        return of(undefined);
      }),
      shareReplay(1),
    );
    this.loading$.subscribe();
    return this.loading$;
  }

  /** Loads the lists unless they are in or on their way. */
  public load(): void {
    if (!this.loaded() && !this.loading$) this.ensureLoaded();
  }

  /** The zone a slot belongs to on the map (the newest active zone that covers it). */
  public zoneOf(slot: Parameters<typeof zoneHasSlot>[1]): YardZoneRecord | undefined {
    let hit: YardZoneRecord | undefined;
    for (const z of this.zones()) {
      if (z.status === 'Active' && zoneHasSlot(z, slot) && (!hit || z.createdAt > hit.createdAt)) hit = z;
    }
    return hit;
  }

  /** Zones in a category (by its id). */
  public zonesInCategory(categoryId: string): number {
    return this.zones().filter((z) => z.categoryId === categoryId).length;
  }

  // ---- Zones ----

  /** POST /zones (a new zone: `id` empty) or PUT /zones/{id}; the list takes the API's answer. */
  public saveZone(zone: YardZoneRecord): Observable<YardZoneRecord> {
    const body = zoneBody(zone);
    const req$ = zone.id ? this.http.put<unknown>(`${this.zoneUrl}/${encodeURIComponent(zone.id)}`, body) : this.http.post<unknown>(this.zoneUrl, body);
    return req$.pipe(
      // An empty answer (204) keeps what was sent.
      map((r) => toZone({ ...body, id: zone.id, createdAt: zone.createdAt || Date.now(), ...(r && typeof r === 'object' ? r : {}) }, this.categories())),
      tap((saved) => {
        const list = this.zones();
        const at = list.findIndex((z) => z.id === (zone.id || saved.id));
        this.zones.set(at >= 0 ? list.map((z, i) => (i === at ? saved : z)) : [...list, saved]);
      }),
      catchError((err) => this.failed(err)),
    );
  }

  public deleteZone(id: string): Observable<void> {
    return this.http.delete(`${this.zoneUrl}/${encodeURIComponent(id)}`).pipe(
      map(() => undefined),
      tap(() => this.zones.set(this.zones().filter((z) => z.id !== id))),
      catchError((err) => this.failed(err)),
    );
  }

  // ---- Categories ----

  /** POST /zone-categories (a new category: `id` empty) or PUT /zone-categories/{id}. */
  public saveCategory(cat: CategoryMasterRecord): Observable<CategoryMasterRecord> {
    const body = categoryBody(cat);
    const req$ = cat.id ? this.http.put<unknown>(`${this.catUrl}/${encodeURIComponent(cat.id)}`, body) : this.http.post<unknown>(this.catUrl, body);
    return req$.pipe(
      map((r) => toCategory({ ...body, id: cat.id, ...(r && typeof r === 'object' ? r : {}) })),
      tap((saved) => {
        const list = this.categories();
        const at = list.findIndex((c) => c.id === (cat.id || saved.id));
        this.categories.set(at >= 0 ? list.map((c, i) => (i === at ? saved : c)) : [...list, saved]);
        // A renamed category keeps its zones (they point to it by id): show the new name on them.
        this.zones.set(this.zones().map((z) => (z.categoryId === saved.id ? { ...z, category: saved.categoryName } : z)));
      }),
      catchError((err) => this.failed(err)),
    );
  }

  public deleteCategory(id: string): Observable<void> {
    return this.http.delete(`${this.catUrl}/${encodeURIComponent(id)}`).pipe(
      map(() => undefined),
      tap(() => this.categories.set(this.categories().filter((c) => c.id !== id))),
      catchError((err) => this.failed(err)),
    );
  }

  /** A failed save: a 404 means the list is stale, so it reloads; the error goes on with a readable message. */
  private failed(err: unknown): Observable<never> {
    if ((err as HttpErrorResponse)?.status === 404) this.ensureLoaded(true);
    return throwError(() => new Error(zoneApiError(err)));
  }

  /**
   * Zones and categories made before the API existed (kept in this browser) are uploaded once: categories first (each
   * one the server does not have by code or name), then zones with the new categoryId (skipping zone IDs the server
   * has). The browser copy is cleared once all of it is in; after a failure it stays for the next visit.
   */
  private uploadOldLocal(): Observable<void> {
    const oldCats = readOld(OLD_CATEGORIES_KEY);
    const oldZones = readOld(OLD_ZONES_KEY);
    if (!oldCats.length && !oldZones.length) return of(undefined);
    let failed = false;
    const fail = () => ((failed = true), of(null));
    const hasCat = (c: any) =>
      this.categories().some((x) => x.categoryCode === String(c?.categoryCode ?? '').toUpperCase() || x.categoryName.toLowerCase() === String(c?.categoryName ?? '').toLowerCase());

    const cats$ = from(oldCats).pipe(
      concatMap((c) => (hasCat(c) ? of(null) : this.saveCategory({ ...toCategory(c), id: '' }).pipe(catchError(fail)))),
      toArray(),
    );
    const zones$ = from(oldZones).pipe(
      concatMap((z) => {
        if (this.zones().some((x) => x.zoneId === String(z?.zoneId ?? '').toUpperCase())) return of(null);
        const cat = this.categories().find((c) => c.categoryName === z?.category);
        if (!cat) return fail();
        return this.saveZone({ ...toZone({ ...z, categoryId: cat.id, categoryName: cat.categoryName }), id: '', createdAt: 0 }).pipe(catchError(fail));
      }),
      toArray(),
    );
    return cats$.pipe(
      concatMap(() => zones$),
      map(() => {
        if (failed) return;
        localStorage.removeItem(OLD_CATEGORIES_KEY);
        localStorage.removeItem(OLD_ZONES_KEY);
      }),
    );
  }
}
