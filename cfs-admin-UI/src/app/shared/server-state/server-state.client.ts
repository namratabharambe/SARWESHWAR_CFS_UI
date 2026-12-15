import { Injectable } from '@angular/core';
import { Observable, finalize, of, shareReplay, tap } from 'rxjs';
import { CacheEntry, HttpQueryOptions } from './server-state.types';

/**
 * Centralized server-state query cache & in-flight request deduplicator.
 * Automatically scopes entries by active clientId/siteId so switching tenant context
 * never leaks stale cached responses across sites or clients.
 */
@Injectable({ providedIn: 'root' })
export class ServerStateClient {
  private readonly inFlight = new Map<string, Observable<unknown>>();
  private readonly cache = new Map<string, CacheEntry<unknown>>();
  private readonly maxEntries = 200;

  public query<T>(key: string, fetcher: () => Observable<T>, options: HttpQueryOptions = {}): Observable<T> {
    const ttlMs = options.ttlMs ?? 20_000;
    const scopedKey = (options.tenantScoped ?? true) ? this.withTenantScope(key) : key;

    if (ttlMs > 0) {
      const cached = this.cache.get(scopedKey) as CacheEntry<T> | undefined;
      if (cached && cached.expiresAt > Date.now()) {
        return of(cached.data);
      }
      if (cached) {
        this.cache.delete(scopedKey);
      }
    }

    const active = this.inFlight.get(scopedKey) as Observable<T> | undefined;
    if (active) {
      return active;
    }

    const stream$ = fetcher().pipe(
      tap((data) => {
        if (ttlMs > 0) {
          this.setCache(scopedKey, data, ttlMs);
        }
      }),
      finalize(() => {
        this.inFlight.delete(scopedKey);
      }),
      shareReplay({ bufferSize: 1, refCount: true }),
    );

    this.inFlight.set(scopedKey, stream$);
    return stream$;
  }

  public invalidate(prefix?: string): void {
    if (!prefix) {
      this.inFlight.clear();
      this.cache.clear();
      return;
    }
    for (const key of this.cache.keys()) {
      if (this.stripScope(key).startsWith(prefix)) {
        this.cache.delete(key);
      }
    }
    for (const key of this.inFlight.keys()) {
      if (this.stripScope(key).startsWith(prefix)) {
        this.inFlight.delete(key);
      }
    }
  }

  /** Drops cached answers whose key (without the tenant scope) matches; in-flight requests are left to finish. */
  public invalidateWhere(match: (key: string) => boolean): void {
    for (const key of [...this.cache.keys()]) {
      if (match(this.stripScope(key))) {
        this.cache.delete(key);
      }
    }
  }

  private setCache<T>(key: string, data: T, ttlMs: number): void {
    if (this.cache.size >= this.maxEntries) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) {
        this.cache.delete(oldestKey);
      }
    }
    this.cache.set(key, { data, expiresAt: Date.now() + ttlMs });
  }

  private withTenantScope(key: string): string {
    const clientId = typeof sessionStorage !== 'undefined' ? (sessionStorage.getItem('cfs_selected_client_id') ?? '') : '';
    const siteId = typeof sessionStorage !== 'undefined' ? (sessionStorage.getItem('cfs_selected_site_id') ?? '') : '';
    return `[${clientId}|${siteId}]::${key}`;
  }

  private stripScope(scopedKey: string): string {
    const idx = scopedKey.indexOf('::');
    return idx >= 0 ? scopedKey.slice(idx + 2) : scopedKey;
  }
}
