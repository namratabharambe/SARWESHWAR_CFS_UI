import { Observable } from 'rxjs';
import { ServerStateClient } from './server-state.client';
import { HttpQueryOptions } from './server-state.types';

/**
 * Executes a deduplicated, TTL-cached HTTP query through ServerStateClient.
 */
export function createHttpQuery<T>(
  client: ServerStateClient,
  key: string,
  fetcher: () => Observable<T>,
  options?: HttpQueryOptions,
): Observable<T> {
  return client.query(key, fetcher, options);
}
