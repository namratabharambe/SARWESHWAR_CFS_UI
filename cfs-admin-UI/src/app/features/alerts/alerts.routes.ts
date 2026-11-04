import { Routes } from '@angular/router';

const loadAlertCenter = () =>
  import('./pages/alert-center-dashboard/alert-center-dashboard.component').then(
    (m) => m.AlertCenterDashboardComponent,
  );

export const ALERTS_ROUTES: Routes = [
  { path: '', loadComponent: loadAlertCenter },
  { path: 'dashboard', redirectTo: 'list' },
  { path: 'list', loadComponent: loadAlertCenter },
  { path: 'grid', loadComponent: loadAlertCenter },
  { path: 'rules', redirectTo: 'list' },
  { path: 'notification-rules', redirectTo: 'list' },
  { path: 'incident', loadComponent: loadAlertCenter },
  { path: 'incident/:id', loadComponent: loadAlertCenter },
  { path: 'exceptions', redirectTo: 'list' },
  { path: 'exception-queue', redirectTo: 'list' },
  { path: 'alarms', loadComponent: loadAlertCenter },
  { path: 'alarm-center', loadComponent: loadAlertCenter },
  { path: 'inbox', loadComponent: loadAlertCenter },
  { path: 'notification-inbox', loadComponent: loadAlertCenter },
  { path: 'escalation', loadComponent: loadAlertCenter },
  { path: 'escalation-workflow', loadComponent: loadAlertCenter },
  { path: 'device-health', redirectTo: 'list' },
  { path: 'device-health-alerts', redirectTo: 'list' },
];
