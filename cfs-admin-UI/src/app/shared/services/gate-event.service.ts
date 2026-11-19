import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable, catchError, from, map, mergeMap, of, switchMap, toArray } from 'rxjs';
import { BaseApiService } from 'shared/services/base-api.service';
import { ApiUrlService } from 'core/services/api.url.service';
import { environment } from 'environment/environment';
import {
  GateEventsResponse,
  GateEventDetailDto,
  GateEventCaptureRequest,
  GateEventCaptureResponse,
  VisitsPagedResponse,
  VisitListItemDto,
  GateCountsResponse,
  normalizeGateCounts,
  DEFAULT_FALLBACK_GATE_COUNTS,
} from 'shared/types/gate-event/gate-event.interface';

const DEFAULT_FALLBACK_SITE_ID = '01a07fd0-d69a-7998-bd0c-48b96d3b8a88';
const DEFAULT_FALLBACK_CLIENT_ID = '01a07fcf-041d-74be-8d8f-14e12d9e471b';

@Injectable({ providedIn: 'root' })
export class GateEventService extends BaseApiService<GateEventsResponse, GateEventDetailDto, GateEventCaptureRequest> {
  private readonly gateBaseUrl: string;

  public static getResolvedGateBaseUrl(): string {
    let url = String((environment as any).gateApiBaseUrl || 'https://api.smartyard.prosperinfotech.com/gate/api/v1')
      .trim()
      .replace(/\/+$/, '');
    if (url.endsWith('/api')) {
      url = `${url}/v1`;
    }
    return url;
  }

  constructor(http: HttpClient) {
    const resolvedUrl = GateEventService.getResolvedGateBaseUrl();
    super(http, resolvedUrl);
    this.gateBaseUrl = resolvedUrl;
  }

  public override controllerName(): string {
    return 'gate/events';
  }

  /**
   * Every visit matching the filters: page 1, then the other pages at most 2 at a time, so a screen's own small
   * request (e.g. Gate Events page 1 of 10) is not queued behind dozens of 200-row pages. Pages are joined in order.
   */
  public getAllVisits(q: Omit<NonNullable<Parameters<GateEventService['getVisits']>[0]>, 'page' | 'pageSize'> = {}): Observable<{ items: VisitListItemDto[]; totalCount: number }> {
    return this.getVisits({ ...q, page: 1, pageSize: 200 }).pipe(
      switchMap((res) => {
        const first: VisitListItemDto[] = res?.items ?? (Array.isArray(res) ? (res as any) : []);
        const totalCount = typeof res?.totalCount === 'number' ? res.totalCount : first.length;
        if (!first.length || totalCount <= first.length) return of({ items: first, totalCount });
        const size = first.length; // the server may cap the page size
        const pages = Array.from({ length: Math.ceil(totalCount / size) - 1 }, (_, i) => i + 2);
        return from(pages).pipe(
          mergeMap((p) => this.getVisits({ ...q, page: p, pageSize: size }).pipe(map((r) => ({ p, items: r?.items ?? [] }))), 2),
          toArray(),
          map((rest) => ({ items: first.concat(...rest.sort((a, b) => a.p - b.p).map((r) => r.items)), totalCount })),
        );
      }),
    );
  }

  /**
   * Fetches paginated gate visits from GET /api/v1/gate/visits
   * e.g. https://localhost:7248/api/v1/gate/visits?page=1&pageSize=25
   */
  public getVisits(options?: {
    page?: number;
    pageSize?: number;
    visitNumber?: string;
    containerNumber?: string;
    truckNumber?: string;
    status?: string;
    from?: string;
    to?: string;
    siteId?: string;
    clientId?: string;
    createdByUserId?: string;
    userId?: string;
    eventType?: string;
  }): Observable<VisitsPagedResponse> {
    const effectiveSiteId =
      options?.siteId ||
      (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('cfs_selected_site_id') : '') ||
      DEFAULT_FALLBACK_SITE_ID;

    const effectiveClientId =
      options?.clientId ||
      (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('cfs_selected_client_id') : '') ||
      DEFAULT_FALLBACK_CLIENT_ID;

    // The gateway only routes GET /gate/visits when IncludeImages=true is sent (404 without it).
    let params = new HttpParams().set('page', options?.page ?? 1).set('pageSize', options?.pageSize ?? 25).set('IncludeImages', 'true');

    if (options?.eventType) {
      const dir = options.eventType.includes('OUT') ? 'OUT' : 'IN';
      params = params
        .set('eventType', options.eventType)
        .set('EventType', options.eventType)
        .set('type', options.eventType)
        .set('Type', options.eventType)
        .set('direction', dir)
        .set('Direction', dir)
        .set('cycle', dir)
        .set('Cycle', dir);
    }

    if (options?.visitNumber) {
      params = params.set('visitNumber', options.visitNumber);
    }
    if (options?.containerNumber) {
      params = params.set('containerNumber', options.containerNumber);
    }
    if (options?.truckNumber) {
      params = params.set('truckNumber', options.truckNumber);
    }
    if (options?.status) {
      params = params.set('status', options.status);
    }
    if (options?.from) {
      params = params.set('from', options.from);
      params = params.set('fromDate', options.from);
      params = params.set('startDate', options.from);
    }
    if (options?.to) {
      params = params.set('to', options.to);
      params = params.set('toDate', options.to);
      params = params.set('endDate', options.to);
    }
    if (effectiveSiteId) {
      params = params.set('siteId', effectiveSiteId);
    }
    if (effectiveClientId) {
      params = params.set('clientId', effectiveClientId);
    }
    if (options?.createdByUserId) {
      params = params.set('createdByUserId', options.createdByUserId);
      params = params.set('userId', options.createdByUserId);
    } else if (options?.userId) {
      params = params.set('createdByUserId', options.userId);
      params = params.set('userId', options.userId);
    }

    let headers = new HttpHeaders()
      .set('X-Site-Id', effectiveSiteId);
    if (effectiveClientId) {
      headers = headers.set('X-Client-Id', effectiveClientId);
    }

    const url = `${this.gateBaseUrl}/gate/visits`;
    return this.http.get<VisitsPagedResponse>(url, { params, headers }).pipe(
      catchError((error) => {
        console.error('Failed to fetch gate visits from API:', url, error);
        return of({
          items: [],
          page: options?.page ?? 1,
          pageSize: options?.pageSize ?? 25,
          totalCount: 0,
          totalPages: 0,
        });
      }),
    );
  }

  public getVisitById(visitId: string, siteId?: string): Observable<VisitListItemDto | null> {
    const effectiveSiteId =
      siteId ||
      (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('cfs_selected_site_id') : '') ||
      DEFAULT_FALLBACK_SITE_ID;

    const headers = new HttpHeaders()
      .set('X-Site-Id', effectiveSiteId);

    const url = `${this.gateBaseUrl}/gate/visits/${encodeURIComponent(visitId)}`;
    return this.http.get<VisitListItemDto>(url, { headers }).pipe(catchError(() => of(null as any)));
  }

  public getGateEvents(options?: {
    visitId?: string;
    eventType?: string;
    containerNumber?: string;
    truckNumber?: string;
    siteId?: string;
    page?: number;
    pageSize?: number;
  }): Observable<GateEventsResponse> {
    const effectiveSiteId =
      options?.siteId ||
      (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('cfs_selected_site_id') : '') ||
      DEFAULT_FALLBACK_SITE_ID;

    const headers = new HttpHeaders()
      .set('X-Site-Id', effectiveSiteId);

    let params = new HttpParams().set('Page', options?.page ?? 1).set('PageSize', options?.pageSize ?? 20);

    if (options?.visitId) {
      params = params.set('VisitId', options.visitId);
    }
    if (options?.eventType) {
      params = params.set('EventType', options.eventType);
    }
    if (options?.containerNumber) {
      params = params.set('ContainerNumber', options.containerNumber);
    }
    if (options?.truckNumber) {
      params = params.set('TruckNumber', options.truckNumber);
    }

    return this.get({ params, headers });
  }

  public getGateEventById(id: string): Observable<GateEventDetailDto> {
    return this.getById(id);
  }

  public getGateEventsByVisitId(visitId: string): Observable<GateEventDetailDto[]> {
    return this.http.get<GateEventDetailDto[]>(`${this.endpointUrl}/visit/${encodeURIComponent(visitId)}`);
  }

  public captureGateEvent(request: GateEventCaptureRequest): Observable<GateEventCaptureResponse> {
    return this.http.post<GateEventCaptureResponse>(this.endpointUrl, request);
  }

  /**
   * Manual Entry dropdowns: GET /gate/reference/movement-types and /gate/reference/container-types.
   * Each item may be a string or an object; `direction` (IN / OUT) is kept when the API gives it.
   */
  public getReferenceList(kind: 'movement-types' | 'container-types'): Observable<{ code: string; label: string; direction?: string }[]> {
    return this.http.get<any>(`${this.gateBaseUrl}/gate/reference/${kind}`).pipe(
      map((res) => {
        const r = res?.data ?? res?.result ?? res;
        const list: any[] = Array.isArray(r) ? r : Array.isArray(r?.items) ? r.items : [];
        return list
          .map((x) => {
            if (typeof x !== 'object' || x === null) return { code: String(x ?? ''), label: String(x ?? '') };
            const code = String(x.code ?? x.value ?? x.name ?? x.id ?? '');
            const dir = String(x.direction ?? x.eventType ?? '').toUpperCase();
            return { code, label: String(x.label ?? x.name ?? x.description ?? code), direction: dir === 'IN' || dir === 'OUT' ? dir : undefined };
          })
          .filter((x) => x.code);
      }),
    );
  }

  /**
   * Fetches gate activity counts from GET /gate/counts
   * Headers: X-Site-Id, X-Client-Id
   */
  public getGateCounts(siteId?: string, clientId?: string): Observable<GateCountsResponse> {
    const effectiveSiteId =
      siteId ||
      (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('cfs_selected_site_id') : '') ||
      DEFAULT_FALLBACK_SITE_ID;

    const effectiveClientId =
      clientId ||
      (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('cfs_selected_client_id') : '') ||
      DEFAULT_FALLBACK_CLIENT_ID;

    const headers = new HttpHeaders()
      .set('X-Site-Id', effectiveSiteId)
      .set('X-Client-Id', effectiveClientId);

    const url = `${this.gateBaseUrl}/gate/counts`;
    return this.http.get<GateCountsResponse>(url, { headers }).pipe(
      map((res) => normalizeGateCounts(res)),
      catchError((error) => {
        console.warn('Failed to fetch gate counts from API, falling back to cached counts:', url, error);
        return of(DEFAULT_FALLBACK_GATE_COUNTS);
      }),
    );
  }
}
