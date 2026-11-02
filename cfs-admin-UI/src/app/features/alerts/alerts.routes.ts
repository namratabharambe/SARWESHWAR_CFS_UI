import { Routes } from '@angular/router';

const loadAlertCenter = () =>
  import('./pages/alert-center-dashboard/alert-center-dashboard.component').then(
    (m) => m.AlertCenterDashboardComponent,
  );

export const ALERTS_ROUTES: Routes = [
  { path: '', loadComponent: loadAlertCenter },
  { path: 'dashboard', loadComponent: loadAlertCenter },
  { path: 'list', loadComponent: loadAlertCenter },
  { path: 'grid', loadComponent: loadAlertCenter },
  { path: 'rules', loadComponent: loadAlertCenter },
  { path: 'notification-rules', loadComponent: loadAlertCenter },
  { path: 'incident', loadComponent: loadAlertCenter },
  { path: 'incident/:id', loadComponent: loadAlertCenter },
  { path: 'exceptions', loadComponent: loadAlertCenter },
  { path: 'exception-queue', loadComponent: loadAlertCenter },
  { path: 'alarms', loadComponent: loadAlertCenter },
  { path: 'alarm-center', loadComponent: loadAlertCenter },
  { path: 'inbox', loadComponent: loadAlertCenter },
  { path: 'notification-inbox', loadComponent: loadAlertCenter },
  { path: 'escalation', loadComponent: loadAlertCenter },
  { path: 'escalation-workflow', loadComponent: loadAlertCenter },
  { path: 'device-health', loadComponent: loadAlertCenter },
  { path: 'device-health-alerts', loadComponent: loadAlertCenter },
];
