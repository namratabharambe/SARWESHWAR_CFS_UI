import { Route, Routes } from '@angular/router';
import { builtCount, CATALOG_DOMAINS } from './reports-demo.data';

/** Report screens by key. A domain's tabs point at these; the screen lives at /reports/<domain>/<key>. */
const SCREENS: Record<string, NonNullable<Route['loadComponent']>> = {
  executive: () => import('./screens/executive.component').then((m) => m.ExecutiveComponent),
  'gate-operations': () => import('./reports.component').then((m) => m.ReportsComponent),
  'yard-utilization': () => import('./screens/yard-utilization.component').then((m) => m.YardUtilizationComponent),
  'movement-trend': () => import('./screens/movement-trend.component').then((m) => m.MovementTrendComponent),
  'equipment-register': () => import('./screens/equipment-register.component').then((m) => m.EquipmentRegisterComponent),
  'gate-pass-list': () => import('./screens/gate-pass-list.component').then((m) => m.GatePassListComponent),
  'gate-passes': () => import('./screens/gate-passes-report.component').then((m) => m.GatePassesReportComponent),
  'dwell-aging': () => import('./screens/dwell-aging.component').then((m) => m.DwellAgingComponent),
  'customs-cha': () => import('./screens/customs-cha.component').then((m) => m.CustomsChaComponent),
  holds: () => import('./screens/holds.component').then((m) => m.HoldsComponent),
};

const domainRoutes: Routes = CATALOG_DOMAINS.map((d) => {
  const built = d.reports.filter((r) => r.built);
  return {
    path: d.id,
    data: { domain: d.id },
    loadComponent: () => import('./screens/domain-shell.component').then((m) => m.DomainShellComponent),
    children: builtCount(d)
      ? [{ path: '', pathMatch: 'full', redirectTo: built[0].key }, ...built.map((r) => ({ path: r.key, loadComponent: SCREENS[r.key] }))]
      : [],
  };
});

/** /reports is the Report Catalog; each domain opens its own tabbed page. Builder and Scheduled are standalone tools. */
export const REPORTS_ROUTES: Routes = [
  { path: '', loadComponent: () => import('./screens/catalog.component').then((m) => m.CatalogComponent) },
  { path: 'builder', loadComponent: () => import('./screens/builder.component').then((m) => m.BuilderComponent) },
  { path: 'scheduled', loadComponent: () => import('./screens/scheduled.component').then((m) => m.ScheduledComponent) },
  ...domainRoutes,
  { path: '**', redirectTo: '' },
];
