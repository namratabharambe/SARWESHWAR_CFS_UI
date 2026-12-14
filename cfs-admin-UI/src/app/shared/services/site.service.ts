import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, catchError, of } from 'rxjs';
import { BaseApiService } from 'shared/services/base-api.service';
import { ServerStateClient, executeServerMutation } from 'shared/server-state';
import { ApiUrlService } from 'core/services/api.url.service';
import { Site, SiteDetail, SiteFields, CreateSiteRequest, UpdateSiteRequest } from 'shared/types/site/site.interface';

@Injectable({ providedIn: 'root' })
export class SiteService extends BaseApiService<Site[], Site, CreateSiteRequest | UpdateSiteRequest> {
  private readonly serverState = inject(ServerStateClient, { optional: true }) ?? new ServerStateClient();

  constructor(http: HttpClient) {
    super(http, inject(ApiUrlService).apiUrl);
  }

  public override controllerName(): string {
    return 'sites';
  }

  public listSites(clientId?: string): Observable<Site[]> {
    const trimmed = clientId?.trim() ?? '';
    return this.serverState.query(
      `sites:list:${trimmed}`,
      () => {
        if (trimmed.length > 0) {
          const params = new HttpParams().set('ClientId', trimmed);
          return this.get({ params }).pipe(catchError(() => this.get().pipe(catchError(() => of([])))));
        }
        return this.get().pipe(catchError(() => of([])));
      },
      { ttlMs: 30_000, tenantScoped: false },
    );
  }

  public createSite(request: CreateSiteRequest): Observable<Site> {
    const payload = {
      ClientId: request.ClientId ?? request.clientId,
      Name: request.Name ?? request.name,
      Code: (request.Code ?? request.code ?? '').toUpperCase(),
    };
    return executeServerMutation(this.serverState, this.http.post<Site>(this.endpointUrl, payload), {
      invalidatePrefixes: ['sites:', 'clients:details:'],
    });
  }

  public updateSite(id: string, request: UpdateSiteRequest): Observable<Site> {
    const payload = {
      ClientId: request.ClientId ?? request.clientId,
      Name: request.Name ?? request.name,
      Code: (request.Code ?? request.code ?? '').toUpperCase(),
    };
    return executeServerMutation(this.serverState, this.http.put<Site>(`${this.endpointUrl}/${id}`, payload), {
      invalidatePrefixes: ['sites:'],
    });
  }

  /** Paged list with full details, drawer counts and locations. */
  public listDetails(pageSize = 500): Observable<{ items: SiteDetail[]; total: number }> {
    return this.serverState.query(
      `sites:details:${pageSize}`,
      () => this.http.get<{ items: SiteDetail[]; total: number }>(this.endpointUrl, { params: { page: 1, pageSize } }),
      { ttlMs: 30_000, tenantScoped: false },
    );
  }

  public createDetailed(body: SiteFields): Observable<unknown> {
    return executeServerMutation(this.serverState, this.http.post<Site>(this.endpointUrl, body), {
      invalidatePrefixes: ['sites:', 'clients:details:'],
    });
  }

  public updateDetailed(id: string, body: SiteFields): Observable<unknown> {
    return executeServerMutation(this.serverState, this.http.put<void>(`${this.endpointUrl}/${id}`, body), {
      invalidatePrefixes: ['sites:'],
    });
  }

  public setStatus(id: string, status: string): Observable<void> {
    return executeServerMutation(this.serverState, this.http.patch<void>(`${this.endpointUrl}/${id}/status`, { status }), {
      invalidatePrefixes: ['sites:'],
    });
  }

  public addLocation(id: string, body: { name: string; code: string; type: string; status: string }): Observable<unknown> {
    return executeServerMutation(this.serverState, this.http.post(`${this.endpointUrl}/${id}/locations`, body), {
      invalidatePrefixes: ['sites:'],
    });
  }

  public setActive(id: string, active: boolean): Observable<void> {
    return executeServerMutation(this.serverState, this.http.patch<void>(`${this.endpointUrl}/${id}/active/${active}`, {}), {
      invalidatePrefixes: ['sites:'],
    });
  }
}
