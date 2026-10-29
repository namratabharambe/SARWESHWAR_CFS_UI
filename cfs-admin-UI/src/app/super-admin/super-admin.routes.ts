import { Routes } from '@angular/router';
import { superAdminGuard } from './auth/super-admin.guard';
import { SuperAdminLayoutComponent } from './layout/super-admin-layout.component';

export const SUPER_ADMIN_ROUTES: Routes = [
  { path: 'login', redirectTo: '/login' },
  {
    path: '',
    component: SuperAdminLayoutComponent,
    canActivate: [superAdminGuard],
    children: [
      {
        path: 'dashboard',
        loadComponent: () => import('./dashboard/dashboard.component').then((m) => m.DashboardComponent),
      },
      {
        path: 'tenants',
        loadComponent: () => import('./tenants/tenants.component').then((m) => m.TenantsComponent),
      },
      {
        path: 'subscription-plans',
        loadComponent: () => import('./plans/plans.component').then((m) => m.PlansComponent),
      },
      {
        path: 'sites',
        loadComponent: () => import('./sites/sites.component').then((m) => m.SitesComponent),
      },
      {
        path: 'users',
        loadComponent: () => import('./users/users.component').then((m) => m.UsersComponent),
      },
      {
        path: 'roles-permissions',
        loadComponent: () => import('./roles/roles.component').then((m) => m.RolesComponent),
      },
      {
        path: ':page',
        loadComponent: () => import('./placeholder/placeholder.component').then((m) => m.PlaceholderComponent),
      },
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
    ],
  },
];
