import { Routes } from '@angular/router';
import { InventoryShellComponent } from './inventory-shell.component';
import { InventoryComponent } from './inventory.component';

/** Containers and Dwell Monitoring share the tabbed shell; search and container details are full pages. */
export const INVENTORY_ROUTES: Routes = [
  {
    path: '',
    component: InventoryShellComponent,
    children: [
      { path: '', component: InventoryComponent },
      { path: 'dwell', loadComponent: () => import('./screens/dwell-monitoring.component').then((m) => m.DwellMonitoringComponent) },
    ],
  },
  { path: 'search', loadComponent: () => import('./screens/advanced-search.component').then((m) => m.AdvancedSearchComponent) },
  { path: 'container/:no', loadComponent: () => import('./screens/container-detail.component').then((m) => m.ContainerDetailComponent) },
];
