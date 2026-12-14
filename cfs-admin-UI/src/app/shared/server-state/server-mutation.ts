import { Observable, tap } from 'rxjs';
import { ServerStateClient } from './server-state.client';
import { ServerMutationOptions } from './server-state.types';

/**
 * Executes an HTTP mutation and invalidates matching cached query prefixes upon success.
 */
export function executeServerMutation<T>(
  client: ServerStateClient,
  mutation$: Observable<T>,
  options: ServerMutationOptions = {},
): Observable<T> {
  return mutation$.pipe(
    tap(() => {
      const prefixes = options.invalidatePrefixes;
      if (!prefixes || prefixes.length === 0) {
        return;
      }
      for (const prefix of prefixes) {
        client.invalidate(prefix);
      }
    }),
  );
}
