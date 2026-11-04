import { ApplicationConfig, provideZoneChangeDetection } from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { routes } from './app.routes';
import { apiInterceptor } from 'core/interceptors/api.interceptor';
import { exceptionInterceptor } from 'core/interceptors/exception-interceptor';

export const appConfig: ApplicationConfig = {
  providers: [
    // Re-render after any async result (HTTP, timers), so pages update without a manual browser refresh.
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(routes),
    provideHttpClient(withInterceptors([apiInterceptor, exceptionInterceptor])),
    provideAnimationsAsync(),
  ],
};
