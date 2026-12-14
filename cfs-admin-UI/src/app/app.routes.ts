import { inject } from '@angular/core';
import { Router, Routes } from '@angular/router';
import { AuthService } from 'core/services/auth/auth.service';
import { loginGuard } from 'core/guards/login.guard';
import { maintenanceGuard } from 'core/guards/maintenance-guard';
import { RootGuard } from 'core/guards/root.guard';
import { AppRoutes } from 'shared/constants/routes.const';
import { ShellComponent } from './core/layout/shell/shell.component';

/**
 * Functional guard ensuring the active user has access to a specific operational module.
 * Redirects to the user's default accessible module if permission is missing.
 */
const moduleGuard = (moduleKey: string) => () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (!auth.hasModuleAccess(moduleKey)) {
    const fallback = auth.getDefaultModuleRoute();
    return router.createUrlTree([fallback.startsWith('/') ? fallback : `/${fallback}`]);
  }
  return true;
};

export const routes: Routes = [
  {
    path: AppRoutes.LOGIN,
    canActivate: [loginGuard],
    loadChildren: () => import('app/features/auth/login/login.routes').then((m) => m.LOGIN_ROUTES),
  },
  {
    path: AppRoutes.MAINTENANCE,
    loadComponent: () => import('core/maintenance/maintenance.component').then((m) => m.MaintenanceComponent),
  },
  {
    // Prosper SmartYard 2.0 Super Admin (mock-data prototype, isolated from the CFS shell)
    path: 'super-admin',
    loadChildren: () => import('app/features/super-admin/super-admin.routes').then((m) => m.SUPER_ADMIN_ROUTES),
  },
  {
    path: '',
    component: ShellComponent,
    canActivate: [maintenanceGuard, RootGuard],
    children: [
      {
        path: AppRoutes.DASHBOARD,
        canActivate: [moduleGuard('dashboard')],
        loadChildren: () => import('app/features/dashboard/dashboard.routes').then((m) => m.DASHBOARD_ROUTES),
      },
      {
        path: AppRoutes.ADMIN,
        loadChildren: () => import('app/features/admin/admin.routes').then((m) => m.ADMIN_ROUTES),
      },
      {
        path: AppRoutes.CLIENTS,
        loadChildren: () => import('app/features/clients/clients.routes').then((m) => m.CLIENTS_ROUTES),
      },
      {
        path: AppRoutes.SITES,
        loadChildren: () => import('app/features/sites/sites.routes').then((m) => m.SITES_ROUTES),
      },
      {
        path: AppRoutes.USERS,
        loadChildren: () => import('app/features/users/users.routes').then((m) => m.USERS_ROUTES),
      },
      {
        path: AppRoutes.ROLES,
        loadChildren: () => import('app/features/roles/roles.routes').then((m) => m.ROLES_ROUTES),
      },
      {
        path: AppRoutes.GATE_EVENTS,
        canActivate: [moduleGuard('gate-events')],
        loadChildren: () => import('app/features/gate-events/gate-events.routes').then((m) => m.GATE_EVENTS_ROUTES),
      },
      {
        path: AppRoutes.TASKS,
        canActivate: [moduleGuard('tasks')],
        loadChildren: () => import('app/features/tasks/tasks.routes').then((m) => m.TASKS_ROUTES),
      },
      {
        path: AppRoutes.INVENTORY,
        canActivate: [moduleGuard('inventory')],
        loadChildren: () => import('app/features/inventory/inventory.routes').then((m) => m.INVENTORY_ROUTES),
      },
      {
        path: AppRoutes.REPORTS,
        canActivate: [moduleGuard('reports')],
        loadChildren: () => import('app/features/reports/reports.routes').then((m) => m.REPORTS_ROUTES),
      },
      {
        path: AppRoutes.ALERTS,
        canActivate: [moduleGuard('alerts')],
        loadChildren: () => import('app/features/alerts/alerts.routes').then((m) => m.ALERTS_ROUTES),
      },
      {
        path: AppRoutes.YARD_MAP,
        canActivate: [moduleGuard('yard-map')],
        loadChildren: () => import('app/features/yard-map/yard-map.routes').then((m) => m.YARD_MAP_ROUTES),
      },
      {
        // Equipment module: Equipment Master and Gate Master
        path: AppRoutes.EQUIPMENT,
        canActivate: [moduleGuard('equipment')],
        loadChildren: () => import('app/features/equipment/equipment.routes').then((m) => m.EQUIPMENT_ROUTES),
      },
      {
        // Customs Holds (customs officers)
        path: AppRoutes.CUSTOMS_HOLDS,
        canActivate: [moduleGuard('customs-holds')],
        loadChildren: () => import('app/features/customs/customs.routes').then((m) => m.CUSTOMS_ROUTES),
      },
      {
        // Stacker Operator module
        path: AppRoutes.STACKER_OPERATOR,
        canActivate: [moduleGuard('stacker-operator')],
        loadChildren: () => import('app/features/operator/operator.routes').then((m) => m.OPERATOR_ROUTES),
      },
      {
        path: '',
        pathMatch: 'full',
        redirectTo: () => inject(AuthService).getDefaultModuleRoute(),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
