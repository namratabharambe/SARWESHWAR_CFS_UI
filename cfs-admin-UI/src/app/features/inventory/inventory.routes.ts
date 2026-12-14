import { Routes } from '@angular/router';

/** Containers and Dwell Monitoring share the tabbed shell; search and container details are full pages. */
export const INVENTORY_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./inventory-shell.component').then((m) => m.InventoryShellComponent),
    children: [
      { path: '', loadComponent: () => import('./inventory.component').then((m) => m.InventoryComponent) },
      { path: 'dwell', loadComponent: () => import('./screens/dwell-monitoring.component').then((m) => m.DwellMonitoringComponent) },
    ],
  },
  { path: 'search', loadComponent: () => import('./screens/advanced-search.component').then((m) => m.AdvancedSearchComponent) },
  { path: 'container/:no', loadComponent: () => import('./screens/container-detail.component').then((m) => m.ContainerDetailComponent) },
];
