import { Routes } from '@angular/router';

export const CUSTOMS_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./customs-holds.component').then((m) => m.CustomsHoldsComponent),
  },
];
