import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { BaseApiService } from 'shared/services/base-api.service';
import { ApiUrlService } from 'core/services/api.url.service';
import { Client, ClientDetail, ClientFields, CreateClientRequest, UpdateClientRequest } from 'shared/types/client/client.interface';

@Injectable({ providedIn: 'root' })
export class ClientService extends BaseApiService<Client[], Client, CreateClientRequest | UpdateClientRequest> {
  constructor(http: HttpClient) {
    super(http, inject(ApiUrlService).apiUrl);
  }

  public override controllerName(): string {
    return 'clients';
  }

  public listClients(): Observable<Client[]> {
    return this.get();
  }

  public createClient(request: CreateClientRequest): Observable<Client> {
    const payload = {
      Name: request.Name ?? request.name,
    };
    return this.http.post<Client>(this.endpointUrl, payload);
  }

  public updateClient(id: string, request: UpdateClientRequest): Observable<Client> {
    const payload = {
      Name: request.Name ?? request.name,
    };
    return this.http.put<Client>(`${this.endpointUrl}/${id}`, payload);
  }

  /** Paged list with full details (plan, contact, subscription, site and user counts). */
  public listDetails(pageSize = 500): Observable<{ items: ClientDetail[]; total: number }> {
    return this.http.get<{ items: ClientDetail[]; total: number }>(this.endpointUrl, { params: { page: 1, pageSize } });
  }

  public createDetailed(body: ClientFields): Observable<Client> {
    return this.http.post<Client>(this.endpointUrl, body);
  }

  public updateDetailed(id: string, body: ClientFields): Observable<void> {
    return this.http.put<void>(`${this.endpointUrl}/${id}`, body);
  }

  public setStatus(id: string, status: string): Observable<void> {
    return this.http.patch<void>(`${this.endpointUrl}/${id}/status`, { status });
  }

  public uploadLogo(id: string, file: Blob, name: string): Observable<unknown> {
    const form = new FormData();
    form.append('file', file, name);
    return this.http.post(`${this.endpointUrl}/${id}/logo`, form);
  }

  public setActive(id: string, active: boolean): Observable<void> {
    return this.http.patch<void>(`${this.endpointUrl}/${id}/active/${active}`, {});
  }
}
