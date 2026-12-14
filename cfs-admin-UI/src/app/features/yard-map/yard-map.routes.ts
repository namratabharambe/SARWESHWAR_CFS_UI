import { Routes } from '@angular/router';

export const YARD_MAP_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./yard-map.component').then((m) => m.YardMapComponent),
  },
];
