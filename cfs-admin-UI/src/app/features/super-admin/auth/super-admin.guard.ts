import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from 'core/services/auth/auth.service';
import { SuperAdminAuthService } from './super-admin-auth.service';

/** Allows the demo Super Admin session, or a real (non-bypass) SystemAdmin session from the CFS login. */
export const superAdminGuard: CanActivateFn = () => {
  const cfs = inject(AuthService);
  const realSuperAdmin = cfs.authenticated() && cfs.isSystemAdmin() && !cfs.isBypassMode();
  return inject(SuperAdminAuthService).isLoggedIn() || realSuperAdmin ? true : inject(Router).createUrlTree(['/login']);
};
