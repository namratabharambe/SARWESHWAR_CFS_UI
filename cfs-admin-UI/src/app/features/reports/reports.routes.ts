import { Routes } from '@angular/router';

const screen = <T>(load: () => Promise<T>) => ({ loadComponent: load });

/** /reports is the Report Catalog; every report screen lives beneath it. The Gate Operations report keeps its original page. */
export const REPORTS_ROUTES: Routes = [
  { path: '', ...screen(() => import('./screens/catalog.component').then((m) => m.CatalogComponent)) },
  { path: 'gate-operations', ...screen(() => import('./reports.component').then((m) => m.ReportsComponent)) },
  { path: 'executive', ...screen(() => import('./screens/executive.component').then((m) => m.ExecutiveComponent)) },
  { path: 'builder', ...screen(() => import('./screens/builder.component').then((m) => m.BuilderComponent)) },
  { path: 'scheduled', ...screen(() => import('./screens/scheduled.component').then((m) => m.ScheduledComponent)) },
  { path: 'yard-utilization', ...screen(() => import('./screens/yard-utilization.component').then((m) => m.YardUtilizationComponent)) },
  { path: 'dwell-aging', ...screen(() => import('./screens/dwell-aging.component').then((m) => m.DwellAgingComponent)) },
  { path: 'gate-throughput', ...screen(() => import('./screens/gate-throughput.component').then((m) => m.GateThroughputComponent)) },
  { path: 'task-productivity', ...screen(() => import('./screens/task-productivity.component').then((m) => m.TaskProductivityComponent)) },
  { path: 'customs-cha', ...screen(() => import('./screens/customs-cha.component').then((m) => m.CustomsChaComponent)) },
  { path: 'holds', ...screen(() => import('./screens/holds.component').then((m) => m.HoldsComponent)) },
  { path: 'movement-trend', ...screen(() => import('./screens/movement-trend.component').then((m) => m.MovementTrendComponent)) },
  { path: '**', redirectTo: '' },
];
