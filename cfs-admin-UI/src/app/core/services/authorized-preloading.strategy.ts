import { inject, Injectable } from '@angular/core';
import { PreloadingStrategy, Route } from '@angular/router';
import { Observable, of, timer } from 'rxjs';
import { switchMap } from 'rxjs/operators';
import { AuthService } from 'core/services/auth/auth.service';

/**
 * Preloads authenticated feature bundles in the background once the browser is idle,
 * keeping the /login initial load lean while making post-login navigation instantaneous.
 */
@Injectable({ providedIn: 'root' })
export class AuthorizedIdlePreloadingStrategy implements PreloadingStrategy {
  private readonly auth = inject(AuthService);

  public preload(route: Route, load: () => Observable<unknown>): Observable<unknown> {
    if (!this.auth.authenticated()) {
      return of(null);
    }
    if (route.path === 'super-admin' && !this.auth.isSystemAdmin()) {
      return of(null);
    }
    if (route.path === 'login' || route.path === 'maintenance') {
      return of(null);
    }

    return new Observable<void>((subscriber) => {
      const win = typeof window !== 'undefined' ? (window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void }) : undefined;
      if (win?.requestIdleCallback) {
        const id = win.requestIdleCallback(
          () => {
            subscriber.next();
            subscriber.complete();
          },
          { timeout: 2500 },
        );
        return () => win.cancelIdleCallback?.(id);
      }
      const t = setTimeout(() => {
        subscriber.next();
        subscriber.complete();
      }, 1200);
      return () => clearTimeout(t);
    }).pipe(switchMap(() => (this.auth.authenticated() ? load() : timer(0).pipe(switchMap(() => of(null))))));
  }
}
