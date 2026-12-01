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
  // Incident, Alarm Center and Escalation pages were removed: old links open the alert list.
  { path: 'incident', redirectTo: 'list' },
  { path: 'incident/:id', redirectTo: 'list' },
  { path: 'exceptions', redirectTo: 'list' },
  { path: 'exception-queue', redirectTo: 'list' },
  { path: 'alarms', redirectTo: 'list' },
  { path: 'alarm-center', redirectTo: 'list' },
  { path: 'inbox', loadComponent: loadAlertCenter },
  { path: 'notification-inbox', loadComponent: loadAlertCenter },
  { path: 'escalation', redirectTo: 'list' },
  { path: 'escalation-workflow', redirectTo: 'list' },
  { path: 'device-health', redirectTo: 'list' },
  { path: 'device-health-alerts', redirectTo: 'list' },
];
