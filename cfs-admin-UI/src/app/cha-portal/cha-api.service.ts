import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from 'environment/environment';
import { Observable } from 'rxjs';

export interface ChaListQuery { search?: string; status?: string; type?: string; page?: number; pageSize?: number }
export interface ChaCreateBody { containerNo: string; boeNo?: string; requestType: string; preferredSlot?: string; remarks?: string }

/** Typed wrapper over the Admin API's /cha/requests endpoints. Auth and tenant headers are added by apiInterceptor. */
@Injectable({ providedIn: 'root' })
export class ChaApiService {
  private readonly http = inject(HttpClient);
  private readonly root = String(environment.apiBaseUrl).replace(/\/+$/, '');
  private readonly base = `${this.root}/cha/requests`;

  list(q: ChaListQuery = {}): Observable<any> {
    let params = new HttpParams();
    for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== '') params = params.set(k, String(v));
    return this.http.get(this.base, { params });
  }
  /** Counts per status plus "All". */
  summary(): Observable<Record<string, number>> {
    return this.http.get<Record<string, number>>(`${this.base}/summary`);
  }
  /** Holds across containers (served by the Admin API's /inventory/holds). */
  holds(q: { status?: string; type?: string; search?: string; page?: number; pageSize?: number } = {}): Observable<any> {
    let params = new HttpParams();
    for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== '') params = params.set(k, String(v));
    return this.http.get(`${this.root}/inventory/holds`, { params });
  }
  /** Places a hold on a container (any signed-in user at a site). */
  placeHold(containerNo: string, body: { type: string; reason: string; remarks?: string }): Observable<any> {
    return this.http.post(`${this.root}/inventory/containers/${encodeURIComponent(containerNo)}/holds`, body);
  }
  /** Releases a hold: allowed for whoever placed it, or site staff (403 otherwise). */
  releaseHold(id: string): Observable<any> {
    return this.http.post(`${this.root}/inventory/holds/${encodeURIComponent(id)}/release`, {});
  }
  get(idOrNumber: string): Observable<any> {
    return this.http.get(`${this.base}/${encodeURIComponent(idOrNumber)}`);
  }
  create(body: ChaCreateBody): Observable<any> {
    return this.http.post(this.base, body);
  }
  cancel(idOrNumber: string): Observable<any> {
    return this.http.post(`${this.base}/${encodeURIComponent(idOrNumber)}/cancel`, {});
  }
}

/** A readable message from an API error (validation problem, conflict, or plain status). */
export function apiMessage(err: any): string {
  const e = err?.error;
  const list = Array.isArray(e?.errors) ? e.errors : e?.errors && typeof e.errors === 'object' ? Object.values(e.errors).flat() : [];
  const text = list.map(String).filter(Boolean).join(' ') || e?.title || e?.detail;
  if (text) return text;
  if (err?.status === 404) return 'The requests service is not available yet.';
  if (err?.status === 403) return 'You do not have permission to do that.';
  return 'Something went wrong. Please try again.';
}
