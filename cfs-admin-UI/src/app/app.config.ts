import { ApplicationConfig, provideZoneChangeDetection } from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideRouter, withNavigationErrorHandler, withPreloading } from '@angular/router';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { routes } from './app.routes';
import { apiInterceptor } from 'core/interceptors/api.interceptor';
import { exceptionInterceptor } from 'core/interceptors/exception-interceptor';
import { liveRefreshInterceptor } from 'core/interceptors/live-refresh.interceptor';
import { AuthorizedIdlePreloadingStrategy } from 'core/services/authorized-preloading.strategy';
import { reloadOnChunkError } from 'core/services/chunk-reload';

export const appConfig: ApplicationConfig = {
  providers: [
    // Coalesce DOM events and microtasks per animation frame to avoid redundant change detection cycles.
    provideZoneChangeDetection({ eventCoalescing: true, runCoalescing: true }),
    // Preload authorized feature chunks while idle; reload on stale chunk errors after deployments.
    provideRouter(
      routes,
      withPreloading(AuthorizedIdlePreloadingStrategy),
      withNavigationErrorHandler((e) => reloadOnChunkError(e)),
    ),
    // liveRefreshInterceptor: after any successful save, every open screen reloads its data (no Refresh click needed).
    provideHttpClient(withInterceptors([apiInterceptor, exceptionInterceptor, liveRefreshInterceptor])),
    provideAnimationsAsync(),
  ],
};
