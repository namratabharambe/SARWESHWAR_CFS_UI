import { Type } from '@angular/core';
import { Route, Routes } from '@angular/router';
import { OperatorLayoutComponent } from './operator-layout.component';

/**
 * Reach Stacker Operator module (spec: Stacker Tablet Specification, Rev 5 | PN120).
 * No login screen and no guard yet; access control is added later.
 */
const page = (path: string, loadComponent: () => Promise<Type<unknown>>): Route => ({ path, loadComponent });

export const OPERATOR_ROUTES: Routes = [
  {
    path: '',
    component: OperatorLayoutComponent,
    children: [
      page('', () => import('./pages/home.component').then((m) => m.HomeComponent)),
      page('tasks', () => import('./pages/tasks.component').then((m) => m.TasksComponent)),
      page('task/:id', () => import('./pages/task-exec.component').then((m) => m.TaskExecComponent)),
      page('blocked/:id', () => import('./pages/blocked.component').then((m) => m.BlockedComponent)),
      page('manual-move', () => import('./pages/manual-move.component').then((m) => m.ManualMoveComponent)),
      page('alerts', () => import('./pages/scan-alerts.component').then((m) => m.AlertsComponent)),
      page('search', () => import('./pages/search.component').then((m) => m.SearchComponent)),
      page('history', () => import('./pages/history.component').then((m) => m.HistoryComponent)),
      page('profile', () => import('./pages/profile.component').then((m) => m.ProfileComponent)),
      page('sync', () => import('./pages/sync.component').then((m) => m.SyncComponent)),
      page('navigation', () => import('./pages/navigation.component').then((m) => m.NavigationComponent)),
      page('yard-map', () => import('./pages/yard-map.component').then((m) => m.OpYardMapComponent)),
      page('twin', () => import('./pages/twin.component').then((m) => m.TwinComponent)),
      page('stack', () => import('./pages/stack.component').then((m) => m.StackComponent)),
      page('settings', () => import('./pages/settings.component').then((m) => m.SettingsComponent)),
      page('sessions', () => import('./pages/sessions.component').then((m) => m.SessionsComponent)),
      { path: '**', redirectTo: '' },
    ],
  },
];
