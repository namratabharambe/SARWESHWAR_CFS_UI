import { Routes } from '@angular/router';
import { ChaLayoutComponent } from './cha-layout.component';
import { chaGuard } from './cha.store';

export const CHA_ROUTES: Routes = [
  {
    path: '',
    component: ChaLayoutComponent,
    canActivate: [chaGuard],
    children: [
      { path: 'dashboard', loadComponent: () => import('./pages/dashboard.component').then((m) => m.DashboardComponent) },
      { path: 'containers', loadComponent: () => import('./pages/containers.component').then((m) => m.ContainersComponent) },
      { path: 'containers/:no', loadComponent: () => import('./pages/container-detail.component').then((m) => m.ContainerDetailComponent) },
      { path: 'requests', loadComponent: () => import('./pages/requests.component').then((m) => m.RequestsComponent) },
      { path: 'requests/new', loadComponent: () => import('./pages/requests.component').then((m) => m.RequestNewComponent) },
      { path: 'requests/:id', loadComponent: () => import('./pages/requests.component').then((m) => m.RequestDetailComponent) },
      { path: 'holds', loadComponent: () => import('./pages/operations.component').then((m) => m.HoldsComponent) },
      { path: 'documents', loadComponent: () => import('./pages/operations.component').then((m) => m.DocumentsComponent) },
      { path: 'appointments', loadComponent: () => import('./pages/operations.component').then((m) => m.AppointmentsComponent) },
      { path: 'payments', loadComponent: () => import('./pages/operations.component').then((m) => m.PaymentsComponent) },
      { path: 'alerts', loadComponent: () => import('./pages/operations.component').then((m) => m.AlertsComponent) },
      { path: 'audit', loadComponent: () => import('./pages/operations.component').then((m) => m.AuditComponent) },
      { path: 'reports', loadComponent: () => import('./pages/operations.component').then((m) => m.ReportsComponent) },
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      { path: '**', redirectTo: 'dashboard' },
    ],
  },
];
