import { HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { tap } from 'rxjs';
import { LiveRefreshService } from 'core/services/live-refresh.service';

/**
 * POST calls that only read or plan (nothing is saved), sign-in calls, and per-user display settings: these must not
 * make every screen reload.
 */
const NOT_A_CHANGE =
  /\/auth\/|\/hub|\/negotiate|\/tasks\/linked|\/cascading\/plan|\/optimization\/score|\/recommendations|\/planning\/|\/notifications\/|\/saved-filters|\/display-settings\//i;

/** After a successful save / edit / delete, tells every open screen to reload its data (LiveRefreshService). */
export const liveRefreshInterceptor: HttpInterceptorFn = (request, next) => {
  if (request.method === 'GET' || request.method === 'HEAD' || request.method === 'OPTIONS' || NOT_A_CHANGE.test(request.url)) {
    return next(request);
  }
  const live = inject(LiveRefreshService);
  return next(request).pipe(
    tap((event) => {
      if (event instanceof HttpResponse && event.ok) live.notifyChange();
    }),
  );
};
