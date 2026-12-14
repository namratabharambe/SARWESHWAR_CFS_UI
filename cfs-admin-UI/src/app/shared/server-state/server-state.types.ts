export interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

export interface HttpQueryOptions {
  /** Cache time-to-live in milliseconds. Defaults to 20,000 ms (20s). Pass 0 to skip caching and only deduplicate in-flight requests. */
  ttlMs?: number;
  /** Whether to scope the cache key by active clientId + siteId from sessionStorage. Defaults to true. */
  tenantScoped?: boolean;
}

export interface ServerMutationOptions {
  /** Cache key prefixes to invalidate after a successful mutation. */
  invalidatePrefixes?: string[];
}
