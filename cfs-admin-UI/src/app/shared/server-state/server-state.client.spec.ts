import { TestBed } from '@angular/core/testing';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { of } from 'rxjs';
import { ServerStateClient } from './server-state.client';

describe('ServerStateClient', () => {
  let client: ServerStateClient;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    client = TestBed.inject(ServerStateClient);
    sessionStorage.clear();
  });

  afterEach(() => {
    sessionStorage.clear();
  });

  it('deduplicates concurrent in-flight requests and caches responses within TTL', () => {
    let calls = 0;
    const fetch = () => {
      calls++;
      return of({ count: calls });
    };

    let first: { count: number } | undefined;
    let second: { count: number } | undefined;
    client.query('summary', fetch, { ttlMs: 10_000 }).subscribe((v) => (first = v));
    client.query('summary', fetch, { ttlMs: 10_000 }).subscribe((v) => (second = v));

    expect(calls).toBe(1);
    expect(first).toEqual({ count: 1 });
    expect(second).toEqual({ count: 1 });
  });

  it('scopes cached entries by active clientId and siteId', () => {
    let calls = 0;
    const fetch = () => {
      calls++;
      return of({ site: sessionStorage.getItem('cfs_selected_site_id'), calls });
    };

    sessionStorage.setItem('cfs_selected_site_id', 'site-a');
    let a: unknown;
    client.query('summary', fetch).subscribe((v) => (a = v));

    sessionStorage.setItem('cfs_selected_site_id', 'site-b');
    let b: unknown;
    client.query('summary', fetch).subscribe((v) => (b = v));

    expect(calls).toBe(2);
    expect(a).toEqual({ site: 'site-a', calls: 1 });
    expect(b).toEqual({ site: 'site-b', calls: 2 });
  });

  it('invalidates cached entries by prefix', () => {
    let calls = 0;
    const fetch = () => {
      calls++;
      return of(calls);
    };

    client.query('inventory:summary', fetch).subscribe();
    client.query('gate:counts', fetch).subscribe();
    client.invalidate('inventory:');

    let nextInv = 0;
    let cachedGate = 0;
    client.query('inventory:summary', fetch).subscribe((v) => (nextInv = v));
    client.query('gate:counts', fetch).subscribe((v) => (cachedGate = v));

    expect(calls).toBe(3);
    expect(nextInv).toBe(3);
    expect(cachedGate).toBe(2);
  });
});
