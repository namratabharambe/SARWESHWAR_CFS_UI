import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { BaseApiService } from 'shared/services/base-api.service';
import { ServerStateClient, executeServerMutation } from 'shared/server-state';
import { ApiUrlService } from 'core/services/api.url.service';
import { Client, ClientDetail, ClientFields, CreateClientRequest, UpdateClientRequest } from 'shared/types/client/client.interface';

@Injectable({ providedIn: 'root' })
export class ClientService extends BaseApiService<Client[], Client, CreateClientRequest | UpdateClientRequest> {
  private readonly serverState = inject(ServerStateClient, { optional: true }) ?? new ServerStateClient();

  constructor(http: HttpClient) {
    super(http, inject(ApiUrlService).apiUrl);
  }

  public override controllerName(): string {
    return 'clients';
  }

  public listClients(): Observable<Client[]> {
    return this.serverState.query('clients:list', () => this.get(), { ttlMs: 30_000, tenantScoped: false });
  }

  public createClient(request: CreateClientRequest): Observable<Client> {
    const payload = {
      Name: request.Name ?? request.name,
    };
    return executeServerMutation(this.serverState, this.http.post<Client>(this.endpointUrl, payload), {
      invalidatePrefixes: ['clients:'],
    });
  }

  public updateClient(id: string, request: UpdateClientRequest): Observable<Client> {
    const payload = {
      Name: request.Name ?? request.name,
    };
    return executeServerMutation(this.serverState, this.http.put<Client>(`${this.endpointUrl}/${id}`, payload), {
      invalidatePrefixes: ['clients:'],
    });
  }

  /** Paged list with full details (plan, contact, subscription, site and user counts). */
  public listDetails(pageSize = 500): Observable<{ items: ClientDetail[]; total: number }> {
    return this.serverState.query(
      `clients:details:${pageSize}`,
      () => this.http.get<{ items: ClientDetail[]; total: number }>(this.endpointUrl, { params: { page: 1, pageSize } }),
      { ttlMs: 30_000, tenantScoped: false },
    );
  }

  public createDetailed(body: ClientFields): Observable<Client> {
    return executeServerMutation(this.serverState, this.http.post<Client>(this.endpointUrl, body), {
      invalidatePrefixes: ['clients:'],
    });
  }

  public updateDetailed(id: string, body: ClientFields): Observable<void> {
    return executeServerMutation(this.serverState, this.http.put<void>(`${this.endpointUrl}/${id}`, body), {
      invalidatePrefixes: ['clients:'],
    });
  }

  public setStatus(id: string, status: string): Observable<void> {
    return executeServerMutation(this.serverState, this.http.patch<void>(`${this.endpointUrl}/${id}/status`, { status }), {
      invalidatePrefixes: ['clients:'],
    });
  }

  public uploadLogo(id: string, file: Blob, name: string): Observable<unknown> {
    const form = new FormData();
    form.append('file', file, name);
    return executeServerMutation(this.serverState, this.http.post(`${this.endpointUrl}/${id}/logo`, form), {
      invalidatePrefixes: ['clients:'],
    });
  }

  public setActive(id: string, active: boolean): Observable<void> {
    return executeServerMutation(this.serverState, this.http.patch<void>(`${this.endpointUrl}/${id}/active/${active}`, {}), {
      invalidatePrefixes: ['clients:'],
    });
  }
}
