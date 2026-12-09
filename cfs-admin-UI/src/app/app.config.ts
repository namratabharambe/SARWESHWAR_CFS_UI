import { ApplicationConfig, provideZoneChangeDetection } from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideRouter, withNavigationErrorHandler } from '@angular/router';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { routes } from './app.routes';
import { apiInterceptor } from 'core/interceptors/api.interceptor';
import { exceptionInterceptor } from 'core/interceptors/exception-interceptor';
import { reloadOnChunkError } from 'core/services/chunk-reload';

export const appConfig: ApplicationConfig = {
  providers: [
    // Re-render after any async result (HTTP, timers), so pages update without a manual browser refresh.
    provideZoneChangeDetection({ eventCoalescing: true }),
    // A page file from an older deployment is gone (404): load the clicked page in full, which gets the new build.
    provideRouter(routes, withNavigationErrorHandler((e) => reloadOnChunkError(e))),
    provideHttpClient(withInterceptors([apiInterceptor, exceptionInterceptor])),
    provideAnimationsAsync(),
  ],
};
